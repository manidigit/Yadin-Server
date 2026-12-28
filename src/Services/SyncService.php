<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\Uuid;
use Yadin\Support\V5CutoverConfig;
use Yadin\Validation\Validator;

/**
 * Per-user personal learning and state synchronization engine.
 * Preserves full Android Room v11 semantics:
 * - NORMAL and REVERSE directions remain strictly independent.
 * - Leitner, SM-2, and FSRS fields are stored faithfully without loss.
 * - review_history is strictly append-only and deduplicated by (user_id, review_attempt_id).
 * - Client local reviewedDay (YYYY-MM-DD) is preserved verbatim.
 * - Global vocabulary writes are strictly rejected; concept references are ownership-checked.
 */
final class SyncService
{
    public const MAX_BATCH_OPERATIONS = 200;

    private const FORBIDDEN_GLOBAL_TYPES = [
        'concept',
        'global_concept',
        'category',
        'global_category',
        'content',
        'vocabulary_revision',
        'vocabulary_change',
    ];

    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];
    private const ALLOWED_STAGES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_REVIEW_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED', 'RANDOM', 'SM2', 'FSRS'];
    private const ALLOWED_MODES = ['FLASHCARD', 'QUIZ'];
    private const ALLOWED_QUIZ_LEVELS = ['BEGINNER', 'NORMAL', 'PROFESSIONAL'];
    private const ALLOWED_SESSION_STATUSES = ['ACTIVE', 'COMPLETED', 'ABANDONED'];
    private const ALLOWED_ITEM_STATES = ['PENDING', 'ANSWERED', 'SKIPPED'];
    private const ALLOWED_RELATION_TYPES = ['USED_IN', 'INFLECTED_FORM', 'SYNONYM', 'ANTONYM', 'CONTRAST', 'EXAMPLE_OF', 'RELATED_TO', 'DERIVED_FROM', 'NEGATIVE_FORM'];
    private const DEVICE_ONLY_SETTING_KEYS = ['seedImported', 'seedVersion', 'seedRevision'];
    private ?bool $hasHistoryQuotaColumns = null;
    private ?bool $hasUserCardStateTable = null;
    private ?bool $hasUserCardStatePromptCols = null;
    private bool $inPushBatch = false;
    /** @var array<string, array{entity_type: string, entity_id: string, status: string, result_json: ?string}> */
    private array $prefetchedOps = [];
    /** @var array<string, ?int> */
    private array $conceptIdCache = [];
    /** @var array<int, ?string> */
    private array $conceptLangCache = [];

    public function __construct(
        private readonly PDO $pdo,
        private readonly PersonalVocabularyService $personalVocabularyService
    ) {}

    /**
     * Pulls monotonic per-user changes strictly scoped to $userId.
     * Deduplicates intermediate updates by selecting only MAX(seq) per (entity_type, entity_id) after $cursor.
     *
     * @return array<string, mixed>
     */
    public function pull(int $userId, int $cursor, int $limit): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT l.seq, l.entity_type, l.entity_id, l.operation, l.payload_json, l.version, l.created_at
             FROM sync_change_log l
             INNER JOIN (
                 SELECT MAX(seq) AS max_seq
                 FROM sync_change_log
                 WHERE user_id = :uid_inner AND seq > :cursor_inner
                 GROUP BY entity_type, entity_id
             ) latest ON l.seq = latest.max_seq
             WHERE l.user_id = :uid AND l.seq > :cursor
             ORDER BY l.seq ASC
             LIMIT :limit'
        );
        $stmt->bindValue(':uid_inner', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':cursor_inner', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $changes = [];
        foreach ($rows as $r) {
            $changes[] = [
                'seq' => (int) $r['seq'],
                'entityType' => (string) $r['entity_type'],
                'entityId' => (string) $r['entity_id'],
                'operation' => (string) $r['operation'],
                'version' => (int) $r['version'],
                'payload' => is_string($r['payload_json']) ? json_decode($r['payload_json'], true) : null,
                'createdAt' => str_replace(' ', 'T', (string) $r['created_at']) . 'Z',
            ];
        }

        $nextCursor = $rows !== [] ? (string) $rows[count($rows) - 1]['seq'] : (string) $cursor;

        // Detect expired pull cursors without false positives from in-place mutable entity deduplication.
        $cursorExpired = false;
        $cursorExpiredReason = null;
        $earliestAvailableCursor = '0';
        $latestCursor = '0';
        try {
            $boundsStmt = $this->pdo->prepare(
                'SELECT COALESCE(MIN(seq), 0) AS min_seq, COALESCE(MAX(seq), 0) AS max_seq
                 FROM sync_change_log
                 WHERE user_id = :uid'
            );
            $boundsStmt->execute(['uid' => $userId]);
            $bounds = $boundsStmt->fetch(PDO::FETCH_ASSOC) ?: [];
            $minSeq = (int) ($bounds['min_seq'] ?? 0);
            $maxSeq = (int) ($bounds['max_seq'] ?? 0);
            $earliestAvailableCursor = (string) $minSeq;
            $latestCursor = (string) $maxSeq;

            if ($cursor > 0 && $cursor > $maxSeq) {
                $cursorExpired = true;
                $cursorExpiredReason = 'CURSOR_AHEAD_OF_SERVER';
            } elseif ($cursor > 0) {
                $histLogStmt = $this->pdo->prepare(
                    "SELECT COUNT(*) AS cnt, MIN(seq) AS oldest_seq
                     FROM sync_change_log
                     WHERE user_id = :uid AND entity_type = 'review_history'"
                );
                $histLogStmt->execute(['uid' => $userId]);
                $histLog = $histLogStmt->fetch(PDO::FETCH_ASSOC) ?: [];
                $logHistoryCount = (int) ($histLog['cnt'] ?? 0);
                $oldestHistorySeq = $histLog['oldest_seq'] !== null ? (int) $histLog['oldest_seq'] : null;

                $histTotalStmt = $this->pdo->prepare('SELECT COUNT(*) FROM user_review_history WHERE user_id = :uid');
                $histTotalStmt->execute(['uid' => $userId]);
                $totalHistoryCount = (int) ($histTotalStmt->fetchColumn() ?: 0);

                $isHistoryPrunedForCursor = false;
                if ($totalHistoryCount > 0 && $logHistoryCount < $totalHistoryCount) {
                    if ($oldestHistorySeq !== null && $cursor < ($oldestHistorySeq - 1)) {
                        $isHistoryPrunedForCursor = true;
                    } elseif ($oldestHistorySeq === null && $minSeq > 0) {
                        if ($cursor < $minSeq) {
                            $isHistoryPrunedForCursor = true;
                        } else {
                            // When all review_history log entries are pruned but older non-history rows remain,
                            // compare cursor timestamp against latest review_history timestamp to avoid both
                            // false negatives (cursor behind pruned history) and false positives (caught-up users).
                            $cursorTsStmt = $this->pdo->prepare(
                                'SELECT MAX(created_at) FROM sync_change_log WHERE user_id = :uid AND seq <= :cursor'
                            );
                            $cursorTsStmt->execute(['uid' => $userId, 'cursor' => $cursor]);
                            $cursorTs = $cursorTsStmt->fetchColumn();

                            $histTsStmt = $this->pdo->prepare(
                                'SELECT MAX(created_at) FROM user_review_history WHERE user_id = :uid'
                            );
                            $histTsStmt->execute(['uid' => $userId]);
                            $latestHistTs = $histTsStmt->fetchColumn();

                            if (
                                is_string($cursorTs) && $cursorTs !== ''
                                && is_string($latestHistTs) && $latestHistTs !== ''
                                && $cursorTs < $latestHistTs
                            ) {
                                $isHistoryPrunedForCursor = true;
                            }
                        }
                    }
                }

                if ($isHistoryPrunedForCursor) {
                    $cursorExpired = true;
                    $cursorExpiredReason = 'HISTORY_LOG_PRUNED';
                }
            }
        } catch (\Throwable) {
            // Keep pull operational if optional bounds inspection fails.
        }

        $response = [
            'changes' => $changes,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
            'cursorExpired' => $cursorExpired,
            'cursorExpiredReason' => $cursorExpiredReason,
            'earliestAvailableCursor' => $earliestAvailableCursor,
            'latestCursor' => $latestCursor,
            'serverTime' => gmdate(DATE_ATOM),
        ];
        if ($cursorExpired) {
            $response['recommendedResetCursor'] = '0';
        }
        return $response;
    }

    /**
     * Applies an idempotent batch of per-user sync operations.
     *
     * @param list<mixed> $operations
     * @return array<string, mixed>
     */
    public function push(int $userId, ?int $deviceId, array $operations): array
    {
        if ($operations === []) {
            throw new ApiException('VALIDATION_ERROR', 'operations array must not be empty.', 422, ['field' => 'operations']);
        }
        if (count($operations) > self::MAX_BATCH_OPERATIONS) {
            throw new ApiException(
                'VALIDATION_ERROR',
                'operations batch exceeds maximum of ' . self::MAX_BATCH_OPERATIONS . ' items.',
                422,
                ['field' => 'operations']
            );
        }

        $now = gmdate('Y-m-d H:i:s');
        $results = [];

        $preSeqStmt = $this->pdo->prepare('SELECT COALESCE(MAX(seq), 0) FROM sync_change_log WHERE user_id = :uid');
        $preSeqStmt->execute(['uid' => $userId]);
        $prePushSeq = (int) ($preSeqStmt->fetchColumn() ?: 0);

        $this->inPushBatch = true;
        $this->prefetchedOps = [];
        $this->conceptIdCache = [];
        $this->conceptLangCache = [];

        try {
            // Prefetch existing idempotency records in batches to eliminate per-op SELECT N+1 round-trips (ACT-03).
            $validOpIds = [];
            foreach ($operations as $rawOp) {
                if (!is_array($rawOp)) {
                    continue;
                }
                $candidateId = is_string($rawOp['operationId'] ?? null) ? strtolower(trim($rawOp['operationId'])) : '';
                if (Uuid::isValid($candidateId)) {
                    $validOpIds[$candidateId] = $candidateId;
                }
            }
            if ($validOpIds !== []) {
                foreach (array_chunk(array_values($validOpIds), 100) as $idChunk) {
                    $placeholders = implode(', ', array_fill(0, count($idChunk), '?'));
                    $dupStmt = $this->pdo->prepare(
                        "SELECT operation_id, entity_type, entity_id, status, result_json
                         FROM sync_operations
                         WHERE user_id = ? AND operation_id IN ({$placeholders})"
                    );
                    $dupStmt->execute(array_merge([$userId], $idChunk));
                    foreach ($dupStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $dupRow) {
                        $key = strtolower((string) ($dupRow['operation_id'] ?? ''));
                        if ($key !== '') {
                            $this->prefetchedOps[$key] = [
                                'entity_type' => (string) ($dupRow['entity_type'] ?? ''),
                                'entity_id' => (string) ($dupRow['entity_id'] ?? ''),
                                'status' => (string) ($dupRow['status'] ?? ''),
                                'result_json' => is_string($dupRow['result_json'] ?? null) ? $dupRow['result_json'] : null,
                            ];
                        }
                    }
                }
            }

            foreach ($operations as $idx => $rawOp) {
                if (!is_array($rawOp)) {
                    $results[] = [
                        'index' => $idx,
                        'operationId' => null,
                        'status' => 'rejected',
                        'code' => 'VALIDATION_ERROR',
                        'message' => 'Operation entry must be a JSON object.',
                    ];
                    continue;
                }

                $opIdRaw = is_string($rawOp['operationId'] ?? null) ? strtolower(trim($rawOp['operationId'])) : '';
                if (!Uuid::isValid($opIdRaw)) {
                    $results[] = [
                        'index' => $idx,
                        'operationId' => $opIdRaw !== '' ? $opIdRaw : null,
                        'status' => 'rejected',
                        'code' => 'VALIDATION_ERROR',
                        'message' => 'operationId must be a valid UUID.',
                    ];
                    continue;
                }

                $entityType = is_string($rawOp['entityType'] ?? null) ? strtolower(trim($rawOp['entityType'])) : '';
                $entityId = is_string($rawOp['entityId'] ?? null) ? trim($rawOp['entityId']) : '';
                $operation = is_string($rawOp['operation'] ?? null) ? strtolower(trim($rawOp['operation'])) : 'upsert';
                $baseVersion = array_key_exists('baseVersion', $rawOp) && $rawOp['baseVersion'] !== null
                    ? (is_int($rawOp['baseVersion']) ? $rawOp['baseVersion'] : -1)
                    : null;
                $payload = is_array($rawOp['payload'] ?? null) ? $rawOp['payload'] : [];

                // Idempotency check by (user_id, operation_id) from batched prefetch cache
                if (isset($this->prefetchedOps[$opIdRaw])) {
                    $existingOp = $this->prefetchedOps[$opIdRaw];
                    $cached = is_string($existingOp['result_json']) && $existingOp['result_json'] !== ''
                        ? json_decode($existingOp['result_json'], true)
                        : null;
                    if (!is_array($cached)) {
                        $cached = [
                            'entityType' => (string) $existingOp['entity_type'],
                            'entityId' => (string) $existingOp['entity_id'],
                        ];
                    }
                    $results[] = array_merge(
                        $cached,
                        [
                            'index' => $idx,
                            'operationId' => $opIdRaw,
                            'status' => 'duplicate',
                        ]
                    );
                    continue;
                }

                if (in_array($entityType, self::FORBIDDEN_GLOBAL_TYPES, true)) {
                    $res = [
                        'index' => $idx,
                        'operationId' => $opIdRaw,
                        'entityType' => $entityType,
                        'entityId' => $entityId,
                        'status' => 'rejected',
                        'code' => 'FORBIDDEN_ENTITY_TYPE',
                        'message' => 'Global vocabulary cannot be modified through personal sync.',
                    ];
                    $this->recordOperation($userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                    $this->cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                    $results[] = $res;
                    continue;
                }

                if ($entityId === '' || strlen($entityId) > 64) {
                    $safeEntityId = substr($entityId, 0, 64);
                    $res = [
                        'index' => $idx,
                        'operationId' => $opIdRaw,
                        'entityType' => $entityType,
                        'entityId' => $entityId,
                        'status' => 'rejected',
                        'code' => 'VALIDATION_ERROR',
                        'message' => 'entityId must be between 1 and 64 characters.',
                    ];
                    $this->recordOperation($userId, $deviceId, $opIdRaw, $entityType, $safeEntityId, $operation, 'rejected', $res, $now);
                    $this->cachePrefetchedOp($opIdRaw, $entityType, $safeEntityId, 'rejected', $res);
                    $results[] = $res;
                    continue;
                }

                if ($baseVersion !== null && $baseVersion < 0) {
                    $res = [
                        'index' => $idx,
                        'operationId' => $opIdRaw,
                        'entityType' => $entityType,
                        'entityId' => $entityId,
                        'status' => 'rejected',
                        'code' => 'VALIDATION_ERROR',
                        'message' => 'baseVersion must be a non-negative integer.',
                    ];
                    $this->recordOperation($userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                    $this->cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                    $results[] = $res;
                    continue;
                }

                $this->pdo->beginTransaction();
                try {
                    $res = match ($entityType) {
                        'personal_category' => $this->applyPersonalCategory($userId, $idx, $opIdRaw, $entityId, $operation, $payload),
                        'personal_concept' => $this->applyPersonalConcept($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload),
                        'focus_concept' => $this->applyFocusConcept($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'personal_relation' => $this->applyPersonalRelation($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'learning_state' => $this->applyLearningState($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'difficulty_state' => $this->applyDifficultyState($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'user_card_state' => $this->applyUserCardState($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now, $deviceId),
                        'review_session' => $this->applyReviewSession($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'review_session_item' => $this->applyReviewSessionItem($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        'review_history' => $this->applyReviewHistory($userId, $idx, $opIdRaw, $entityId, $operation, $payload, $now, $deviceId),
                        'achievement' => $this->applyAchievement($userId, $idx, $opIdRaw, $entityId, $operation, $payload, $now),
                        'user_setting' => $this->applyUserSetting($userId, $idx, $opIdRaw, $entityId, $operation, $baseVersion, $payload, $now),
                        default => [
                            'index' => $idx,
                            'operationId' => $opIdRaw,
                            'entityType' => $entityType,
                            'entityId' => $entityId,
                            'status' => 'rejected',
                            'code' => 'UNSUPPORTED_ENTITY_TYPE',
                            'message' => "Unsupported sync entityType: {$entityType}.",
                        ],
                    };

                    $status = (string) $res['status'];
                    $this->recordOperation($userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, $status, $res, $now);
                    $this->pdo->commit();
                    $this->cachePrefetchedOp($opIdRaw, $entityType, $entityId, $status, $res);
                    if ($entityType === 'personal_concept' && $status === 'applied') {
                        $this->conceptIdCache = [];
                    }
                    $results[] = $res;
                } catch (ApiException $e) {
                    if ($this->pdo->inTransaction()) {
                        $this->pdo->rollBack();
                    }
                    $res = [
                        'index' => $idx,
                        'operationId' => $opIdRaw,
                        'entityType' => $entityType,
                        'entityId' => $entityId,
                        'status' => 'rejected',
                        'code' => $e->errorCode,
                        'message' => $e->getMessage(),
                    ];
                    $this->recordOperation($userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                    $this->cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                    $results[] = $res;
                } catch (\Throwable $e) {
                    if ($this->pdo->inTransaction()) {
                        $this->pdo->rollBack();
                    }
                    throw $e;
                }
            }
        } finally {
            $this->inPushBatch = false;
            $this->prefetchedOps = [];
            $this->conceptIdCache = [];
            $this->conceptLangCache = [];
        }

        if ($deviceId !== null) {
            $this->pdo->prepare('UPDATE devices SET last_sync_at = :now, last_seen_at = :now2 WHERE id = :did AND user_id = :uid')
                ->execute(['now' => $now, 'now2' => $now, 'did' => $deviceId, 'uid' => $userId]);
        }

        // Automatically prune expired short-lived idempotency cache (> 48h) so sync_operations never accumulates
        try {
            $opCutoff = gmdate('Y-m-d H:i:s', time() - 172800);
            $isMysql = ((string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
            $pruneSql = $isMysql
                ? 'DELETE FROM sync_operations WHERE user_id = :uid AND created_at < :cutoff LIMIT 1000'
                : 'DELETE FROM sync_operations WHERE user_id = :uid AND created_at < :cutoff';
            $this->pdo->prepare($pruneSql)->execute(['uid' => $userId, 'cutoff' => $opCutoff]);
        } catch (\Throwable) {
            // Non-fatal background cache eviction
        }

        $seqStmt = $this->pdo->prepare('SELECT COALESCE(MAX(seq), 0) FROM sync_change_log WHERE user_id = :uid');
        $seqStmt->execute(['uid' => $userId]);
        $latestSeq = (int) ($seqStmt->fetchColumn() ?: 0);

        return [
            'results' => $results,
            'prePushCursor' => (string) $prePushSeq,
            'latestCursor' => (string) $latestSeq,
            'serverTime' => gmdate(DATE_ATOM),
        ];
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyLearningState(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? ''), 'payload.conceptId');
        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);

        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'learning_state', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $this->pdo->prepare(
            'SELECT * FROM user_learning_states
             WHERE user_id = :uid AND concept_id = :cid AND direction = :dir
             LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'learning_state', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $this->pdo->prepare(
                'UPDATE user_learning_states SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
            }
            $this->dualWriteSoftDeleteUserCardState($userId, $conceptInternalId, $direction, $now);
            $this->appendChangeLog($userId, 'learning_state', (string) $existing['public_id'], 'delete', ['id' => (string) $existing['public_id'], 'conceptId' => $conceptPubId, 'direction' => $direction, 'deleted' => true], $newVersion, $now);
            return $this->applied($idx, $opId, 'learning_state', (string) $existing['public_id'], $newVersion);
        }

        $stage = Validator::requiredEnum($payload, 'stage', self::ALLOWED_STAGES);
        $nextReviewDay = Validator::optionalDayString(isset($payload['nextReviewDay']) ? (string) $payload['nextReviewDay'] : null, 'nextReviewDay');
        $lastReviewedDay = Validator::optionalDayString(isset($payload['lastReviewedDay']) ? (string) $payload['lastReviewedDay'] : null, 'lastReviewedDay');

        $sm2Reps = isset($payload['sm2Repetitions']) ? max(0, (int) $payload['sm2Repetitions']) : 0;
        $sm2Ef = isset($payload['sm2EasinessFactor']) ? max(1.3, (float) $payload['sm2EasinessFactor']) : 2.5;
        $sm2Interval = isset($payload['sm2IntervalDays']) ? max(0, (int) $payload['sm2IntervalDays']) : 0;

        $fsrsStability = isset($payload['fsrsStability']) ? max(0.0, (float) $payload['fsrsStability']) : 0.0;
        $fsrsDifficulty = isset($payload['fsrsDifficulty']) ? min(10.0, max(0.0, (float) $payload['fsrsDifficulty'])) : 5.0;
        $fsrsReps = isset($payload['fsrsReps']) ? max(0, (int) $payload['fsrsReps']) : 0;
        $fsrsLapses = isset($payload['fsrsLapses']) ? max(0, (int) $payload['fsrsLapses']) : 0;
        $fsrsState = isset($payload['fsrsState']) ? min(3, max(0, (int) $payload['fsrsState'])) : 0;

        $clientCreatedAt = isset($payload['clientCreatedAt']) ? max(0, (int) $payload['clientCreatedAt']) : 0;
        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;

        $incomingIsPracticed = (
            $lastReviewedDay !== null ||
            $stage !== 'DAILY' ||
            $sm2Reps > 0 ||
            $fsrsReps > 0
        );

        if ($nextReviewDay === null && $stage !== 'LEARNED' && $incomingIsPracticed) {
            if ($existing !== false && $existing['next_review_day'] !== null) {
                $nextReviewDay = (string) $existing['next_review_day'];
            } else {
                $baseDay = $lastReviewedDay ?? substr($now, 0, 10);
                $daysToAdd = max(1, $sm2Interval);
                $dt = \DateTimeImmutable::createFromFormat('Y-m-d', $baseDay, new \DateTimeZone('UTC'));
                $nextReviewDay = $dt ? $dt->modify('+' . $daysToAdd . ' days')->format('Y-m-d') : $baseDay;
            }
        }

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
            }
            $existingIsPracticed = (
                $existing['last_reviewed_day'] !== null ||
                (string) $existing['stage'] !== 'DAILY' ||
                (int) $existing['sm2_repetitions'] > 0 ||
                (int) $existing['fsrs_reps'] > 0
            );
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existing['deleted_at'] !== null && (!$incomingIsPracticed || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
            }
            if ($existingIsPracticed) {
                if (!$incomingIsPracticed) {
                    return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
                }
                if ($existingClientUpdatedAt > 0 && ($clientUpdatedAt === 0 || $clientUpdatedAt < $existingClientUpdatedAt)) {
                    return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
                }
                if (
                    $existingClientUpdatedAt > 0 &&
                    $clientUpdatedAt === $existingClientUpdatedAt &&
                    $existing['next_review_day'] !== null &&
                    ($nextReviewDay === null || $nextReviewDay < (string) $existing['next_review_day'])
                ) {
                    return $this->conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, $this->formatLearningState($existing));
                }
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $updStmt = $this->pdo->prepare(
                'UPDATE user_learning_states
                 SET stage = :stage,
                     next_review_day = :next_day,
                     last_reviewed_day = :last_day,
                     sm2_repetitions = :sm2_reps,
                     sm2_easiness_factor = :sm2_ef,
                     sm2_interval_days = :sm2_int,
                     fsrs_stability = :fsrs_stab,
                     fsrs_difficulty = :fsrs_diff,
                     fsrs_reps = :fsrs_reps,
                     fsrs_lapses = :fsrs_lapses,
                     fsrs_state = :fsrs_state,
                     version = :ver,
                     client_updated_at = :cuat,
                     deleted_at = NULL,
                     updated_at = :now
                 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $updStmt->execute([
                'stage' => $stage,
                'next_day' => $nextReviewDay,
                'last_day' => $lastReviewedDay,
                'sm2_reps' => $sm2Reps,
                'sm2_ef' => $sm2Ef,
                'sm2_int' => $sm2Interval,
                'fsrs_stab' => $fsrsStability,
                'fsrs_diff' => $fsrsDifficulty,
                'fsrs_reps' => $fsrsReps,
                'fsrs_lapses' => $fsrsLapses,
                'fsrs_state' => $fsrsState,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
                'expected_ver' => $expectedVer,
            ]);
            if ($updStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'learning_state', $effectivePubId, $expectedVer, $this->formatLearningState($existing));
            }
        } else {
            // AUD-16: When record does not exist yet on server, accept the insert even if client had incremented local version offline or after backup restore
            $newVersion = 1;
            $effectivePubId = $pubId;
            $this->pdo->prepare(
                'INSERT INTO user_learning_states
                    (public_id, user_id, concept_id, concept_public_id, direction, stage, next_review_day, last_reviewed_day,
                     sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
                     fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
                     version, client_created_at, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :stage, :next_day, :last_day,
                     :sm2_reps, :sm2_ef, :sm2_int,
                     :fsrs_stab, :fsrs_diff, :fsrs_reps, :fsrs_lapses, :fsrs_state,
                     1, :ccat, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'stage' => $stage,
                'next_day' => $nextReviewDay,
                'last_day' => $lastReviewedDay,
                'sm2_reps' => $sm2Reps,
                'sm2_ef' => $sm2Ef,
                'sm2_int' => $sm2Interval,
                'fsrs_stab' => $fsrsStability,
                'fsrs_diff' => $fsrsDifficulty,
                'fsrs_reps' => $fsrsReps,
                'fsrs_lapses' => $fsrsLapses,
                'fsrs_state' => $fsrsState,
                'ccat' => $clientCreatedAt,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'conceptId' => $conceptPubId,
            'direction' => $direction,
            'stage' => $stage,
            'nextReviewDay' => $nextReviewDay,
            'lastReviewedDay' => $lastReviewedDay,
            'sm2Repetitions' => $sm2Reps,
            'sm2EasinessFactor' => $sm2Ef,
            'sm2IntervalDays' => $sm2Interval,
            'fsrsStability' => $fsrsStability,
            'fsrsDifficulty' => $fsrsDifficulty,
            'fsrsReps' => $fsrsReps,
            'fsrsLapses' => $fsrsLapses,
            'fsrsState' => $fsrsState,
            'version' => $newVersion,
            'clientCreatedAt' => $clientCreatedAt,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        $this->dualWriteUserCardStateFromLearning(
            $userId,
            $conceptInternalId,
            $conceptPubId,
            $effectivePubId,
            $direction,
            $stage,
            $nextReviewDay,
            $lastReviewedDay,
            $sm2Reps,
            $sm2Ef,
            $sm2Interval,
            $fsrsStability,
            $fsrsDifficulty,
            $fsrsReps,
            $fsrsLapses,
            $fsrsState,
            $clientUpdatedAt,
            $now
        );
        $this->appendChangeLog($userId, 'learning_state', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'learning_state', $effectivePubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyDifficultyState(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? ''), 'payload.conceptId');
        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);

        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'difficulty_state', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $this->pdo->prepare(
            'SELECT * FROM user_difficulty_states
             WHERE user_id = :uid AND concept_id = :cid AND direction = :dir
             LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'difficulty_state', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, $this->formatDifficultyState($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $this->pdo->prepare(
                'UPDATE user_difficulty_states SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, $this->formatDifficultyState($existing));
            }
            $this->dualWriteSoftDeleteUserCardState($userId, $conceptInternalId, $direction, $now);
            $this->appendChangeLog($userId, 'difficulty_state', (string) $existing['public_id'], 'delete', ['id' => (string) $existing['public_id'], 'conceptId' => $conceptPubId, 'direction' => $direction, 'deleted' => true], $newVersion, $now);
            return $this->applied($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $newVersion);
        }

        $diffField = array_key_exists('currentDifficulty', $payload) ? 'currentDifficulty' : 'current';
        $currentDifficulty = Validator::requiredEnum($payload, $diffField, self::ALLOWED_DIFFICULTIES);
        $consecutiveCorrect = isset($payload['consecutiveCorrect']) ? max(0, (int) $payload['consecutiveCorrect']) : 0;
        $consecutiveWrong = isset($payload['consecutiveWrong']) ? max(0, (int) $payload['consecutiveWrong']) : 0;
        $hasReachedVeryHard = !empty($payload['hasReachedVeryHard']) ? 1 : 0;
        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, $this->formatDifficultyState($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            $incomingIsUntouched = (
                $currentDifficulty === 'EASY'
                && $consecutiveCorrect === 0
                && $consecutiveWrong === 0
                && $hasReachedVeryHard === 0
            );
            if ($existing['deleted_at'] !== null && ($incomingIsUntouched || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                return $this->conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, $this->formatDifficultyState($existing));
            }
            if ($existingClientUpdatedAt > 0 && ($clientUpdatedAt === 0 || $clientUpdatedAt < $existingClientUpdatedAt)) {
                return $this->conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, $this->formatDifficultyState($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            // Preserve has_reached_very_hard monotonically once reached
            $effectiveReached = ($hasReachedVeryHard === 1 || ((int) $existing['has_reached_very_hard']) === 1) ? 1 : 0;

            $updStmt = $this->pdo->prepare(
                'UPDATE user_difficulty_states
                 SET current_difficulty = :diff,
                     consecutive_correct = :cc,
                     consecutive_wrong = :cw,
                     has_reached_very_hard = :vh,
                     version = :ver,
                     client_updated_at = :cuat,
                     deleted_at = NULL,
                     updated_at = :now
                 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $updStmt->execute([
                'diff' => $currentDifficulty,
                'cc' => $consecutiveCorrect,
                'cw' => $consecutiveWrong,
                'vh' => $effectiveReached,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
                'expected_ver' => $expectedVer,
            ]);
            if ($updStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'difficulty_state', $effectivePubId, $expectedVer, $this->formatDifficultyState($existing));
            }
            $hasReachedVeryHard = $effectiveReached;
        } else {
            // AUD-16: Accept insert when record does not exist yet on server
            $newVersion = 1;
            $effectivePubId = $pubId;
            $this->pdo->prepare(
                'INSERT INTO user_difficulty_states
                    (public_id, user_id, concept_id, concept_public_id, direction, current_difficulty,
                     consecutive_correct, consecutive_wrong, has_reached_very_hard, version, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :diff, :cc, :cw, :vh, 1, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'diff' => $currentDifficulty,
                'cc' => $consecutiveCorrect,
                'cw' => $consecutiveWrong,
                'vh' => $hasReachedVeryHard,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'conceptId' => $conceptPubId,
            'direction' => $direction,
            'currentDifficulty' => $currentDifficulty,
            'consecutiveCorrect' => $consecutiveCorrect,
            'consecutiveWrong' => $consecutiveWrong,
            'hasReachedVeryHard' => $hasReachedVeryHard === 1,
            'version' => $newVersion,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        $this->dualWriteUserCardStateFromDifficulty(
            $userId,
            $conceptInternalId,
            $conceptPubId,
            $effectivePubId,
            $direction,
            $currentDifficulty,
            $consecutiveCorrect,
            $consecutiveWrong,
            $hasReachedVeryHard,
            $clientUpdatedAt,
            $now
        );
        $this->appendChangeLog($userId, 'difficulty_state', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'difficulty_state', $effectivePubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyReviewSession(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');

        $stmt = $this->pdo->prepare(
            'SELECT * FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'review_session', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'review_session', $pubId, $expectedVer, $this->formatReviewSession($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $this->pdo->prepare(
                'UPDATE user_review_sessions SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'review_session', $pubId, $expectedVer, $this->formatReviewSession($existing));
            }
            $this->purgeSessionItems($userId, (int) $existing['id']);
            $this->appendChangeLog($userId, 'review_session', $pubId, 'delete', ['id' => $pubId, 'deleted' => true], $newVersion, $now);
            return $this->applied($idx, $opId, 'review_session', $pubId, $newVersion);
        }

        $startedAt = Validator::requiredInt($payload, 'startedAt', 0);
        $endedAt = isset($payload['endedAt']) && $payload['endedAt'] !== null ? max(0, (int) $payload['endedAt']) : null;
        $reviewType = Validator::requiredEnum($payload, 'reviewType', self::ALLOWED_REVIEW_TYPES);
        $mode = Validator::requiredEnum($payload, 'mode', self::ALLOWED_MODES);
        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);
        $quizLevel = isset($payload['quizLevel']) && $payload['quizLevel'] !== null && $payload['quizLevel'] !== ''
            ? Validator::requiredEnum($payload, 'quizLevel', self::ALLOWED_QUIZ_LEVELS)
            : null;
        $status = Validator::requiredEnum($payload, 'status', self::ALLOWED_SESSION_STATUSES);
        $currentPosition = isset($payload['currentPosition']) ? max(0, (int) $payload['currentPosition']) : 0;
        $totalItems = isset($payload['totalItems']) ? max(0, (int) $payload['totalItems']) : 0;

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'review_session', $pubId, $expectedVer, $this->formatReviewSession($existing));
            }
            // AUD-23: Skip redundant version bump and change_log bloat if session fields are identical
            $existingEnded = $existing['ended_at'] !== null ? (int) $existing['ended_at'] : null;
            if (
                $existing['deleted_at'] === null
                && (int) $existing['started_at'] === $startedAt
                && $existingEnded === $endedAt
                && (string) $existing['review_type'] === $reviewType
                && (string) $existing['mode'] === $mode
                && (string) $existing['direction'] === $direction
                && ($existing['quiz_level'] !== null ? (string) $existing['quiz_level'] : null) === $quizLevel
                && (string) $existing['status'] === $status
                && (int) $existing['current_position'] === $currentPosition
                && (int) $existing['total_items'] === $totalItems
            ) {
                return $this->applied($idx, $opId, 'review_session', $pubId, $expectedVer);
            }

            $newVersion = $expectedVer + 1;
            $updStmt = $this->pdo->prepare(
                'UPDATE user_review_sessions
                 SET started_at = :sat, ended_at = :eat, review_type = :rtype, mode = :mode, direction = :dir,
                     quiz_level = :qlevel, status = :status, current_position = :pos, total_items = :total,
                     version = :ver, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $updStmt->execute([
                'sat' => $startedAt,
                'eat' => $endedAt,
                'rtype' => $reviewType,
                'mode' => $mode,
                'dir' => $direction,
                'qlevel' => $quizLevel,
                'status' => $status,
                'pos' => $currentPosition,
                'total' => $totalItems,
                'ver' => $newVersion,
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
                'expected_ver' => $expectedVer,
            ]);
            if ($updStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'review_session', $pubId, $expectedVer, $this->formatReviewSession($existing));
            }
            $sessionInternalId = (int) $existing['id'];
        } else {
            $newVersion = 1;
            $this->pdo->prepare(
                'INSERT INTO user_review_sessions
                    (public_id, user_id, started_at, ended_at, review_type, mode, direction, quiz_level,
                     status, current_position, total_items, version, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :sat, :eat, :rtype, :mode, :dir, :qlevel, :status, :pos, :total, 1, NULL, :now, :now2)'
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'sat' => $startedAt,
                'eat' => $endedAt,
                'rtype' => $reviewType,
                'mode' => $mode,
                'dir' => $direction,
                'qlevel' => $quizLevel,
                'status' => $status,
                'pos' => $currentPosition,
                'total' => $totalItems,
                'now' => $now,
                'now2' => $now,
            ]);
            $sessionInternalId = (int) $this->pdo->lastInsertId();
        }

        if ($status !== 'ACTIVE') {
            $this->purgeSessionItems($userId, $sessionInternalId);
        }

        $record = [
            'id' => $pubId,
            'startedAt' => $startedAt,
            'endedAt' => $endedAt,
            'reviewType' => $reviewType,
            'mode' => $mode,
            'direction' => $direction,
            'quizLevel' => $quizLevel,
            'status' => $status,
            'currentPosition' => $currentPosition,
            'totalItems' => $totalItems,
            'version' => $newVersion,
        ];
        $this->appendChangeLog($userId, 'review_session', $pubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'review_session', $pubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyReviewSessionItem(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $sessionPubId = Validator::requiredUuid((string) ($payload['sessionId'] ?? ''), 'payload.sessionId');
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? ''), 'payload.conceptId');

        $sessionStmt = $this->pdo->prepare('SELECT id, status FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $sessionStmt->execute(['uid' => $userId, 'pub' => $sessionPubId]);
        $sessionRow = $sessionStmt->fetch(PDO::FETCH_ASSOC);
        if ($sessionRow === false) {
            return $this->rejected($idx, $opId, 'review_session_item', $pubId, 'SESSION_NOT_FOUND', 'Referenced review session not found for this user.');
        }
        $sessionInternalId = (int) $sessionRow['id'];

        // Temporary queue items for COMPLETED or ABANDONED sessions carry no durable value; accept without persisting bloat
        if ($operation === 'delete' || (string) $sessionRow['status'] !== 'ACTIVE') {
            $this->pdo->prepare('DELETE FROM user_review_session_items WHERE user_id = :uid AND public_id = :pub')
                ->execute(['uid' => $userId, 'pub' => $pubId]);
            $this->pdo->prepare("DELETE FROM sync_change_log WHERE user_id = :uid AND entity_type = 'review_session_item' AND entity_id = :eid")
                ->execute(['uid' => $userId, 'eid' => $pubId]);
            return $this->applied($idx, $opId, 'review_session_item', $pubId, 1);
        }

        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'review_session_item', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $position = Validator::requiredInt($payload, 'position', 0);
        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);
        $state = Validator::requiredEnum($payload, 'state', self::ALLOWED_ITEM_STATES);

        $stmt = $this->pdo->prepare('SELECT * FROM user_review_session_items WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $stmt->execute(['uid' => $userId, 'pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'review_session_item', $pubId, $expectedVer, [
                    'id' => (string) $existing['public_id'],
                    'sessionId' => (string) $existing['session_public_id'],
                    'conceptId' => (string) $existing['concept_public_id'],
                    'position' => (int) $existing['position'],
                    'direction' => (string) $existing['direction'],
                    'state' => (string) $existing['state'],
                    'version' => $expectedVer,
                ]);
            }
            // AUD-23: Skip redundant version bump and change_log bloat if item fields are identical
            if (
                (int) $existing['position'] === $position
                && (string) $existing['direction'] === $direction
                && (string) $existing['state'] === $state
            ) {
                return $this->applied($idx, $opId, 'review_session_item', $pubId, $expectedVer);
            }
            $newVersion = $expectedVer + 1;
            $updStmt = $this->pdo->prepare(
                'UPDATE user_review_session_items
                 SET position = :pos, direction = :dir, state = :state, version = :ver, updated_at = :now
                 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $updStmt->execute([
                'pos' => $position,
                'dir' => $direction,
                'state' => $state,
                'ver' => $newVersion,
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
                'expected_ver' => $expectedVer,
            ]);
            if ($updStmt->rowCount() === 0) {
                return $this->conflict($idx, $opId, 'review_session_item', $pubId, $expectedVer, [
                    'id' => (string) $existing['public_id'],
                    'sessionId' => (string) $existing['session_public_id'],
                    'conceptId' => (string) $existing['concept_public_id'],
                    'position' => (int) $existing['position'],
                    'direction' => (string) $existing['direction'],
                    'state' => (string) $existing['state'],
                    'version' => $expectedVer,
                ]);
            }
        } else {
            $newVersion = 1;
            $this->pdo->prepare(
                'INSERT INTO user_review_session_items
                    (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state, version, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :sid, :spub, :pos, :cid, :cpub, :dir, :state, 1, :now, :now2)'
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'sid' => (int) $sessionInternalId,
                'spub' => $sessionPubId,
                'pos' => $position,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'state' => $state,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $pubId,
            'sessionId' => $sessionPubId,
            'conceptId' => $conceptPubId,
            'position' => $position,
            'direction' => $direction,
            'state' => $state,
            'version' => $newVersion,
        ];
        $this->appendChangeLog($userId, 'review_session_item', $pubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'review_session_item', $pubId, $newVersion);
    }

    /**
     * Strictly append-only review history deduplicated by (user_id, review_attempt_id).
     * Never overwrites or deletes existing history rows; preserves local reviewedDay verbatim.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyReviewHistory(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload,
        string $now,
        ?int $deviceId = null
    ): array {
        if ($operation === 'delete') {
            return $this->rejected($idx, $opId, 'review_history', $entityId, 'APPEND_ONLY_ENTITY', 'Review history is strictly append-only and cannot be deleted.');
        }

        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $rawAttemptId = isset($payload['reviewAttemptId']) && is_string($payload['reviewAttemptId']) && trim($payload['reviewAttemptId']) !== ''
            ? Validator::requiredString($payload, 'reviewAttemptId', 1, 191)
            : $pubId;
        $attemptId = Uuid::fromDeterministicString($rawAttemptId);

        // Deduplicate strictly by (user_id, review_attempt_id) or (user_id, public_id)
        $dupStmt = $this->pdo->prepare(
            'SELECT public_id FROM user_review_history
             WHERE user_id = :uid AND (review_attempt_id = :aid OR public_id = :pub)
             LIMIT 1'
        );
        $dupStmt->execute(['uid' => $userId, 'aid' => $attemptId, 'pub' => $pubId]);
        if ($dupStmt->fetchColumn() !== false) {
            return [
                'index' => $idx,
                'operationId' => $opId,
                'entityType' => 'review_history',
                'entityId' => $pubId,
                'reviewAttemptId' => $rawAttemptId,
                'status' => 'duplicate',
                'version' => 1,
            ];
        }

        $sessionPubId = Validator::requiredUuid((string) ($payload['sessionId'] ?? ''), 'payload.sessionId');
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? ''), 'payload.conceptId');

        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'review_history', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);
        $reviewedAt = Validator::requiredInt($payload, 'reviewedAt', 0);
        $reviewedDay = Validator::optionalDayString((string) ($payload['reviewedDay'] ?? ''), 'reviewedDay');
        if ($reviewedDay === null) {
            throw new ApiException('VALIDATION_ERROR', 'reviewedDay (YYYY-MM-DD) is required.', 422);
        }
        $isCorrect = Validator::requiredBool($payload, 'isCorrect') ? 1 : 0;
        $reviewType = Validator::requiredEnum($payload, 'reviewType', self::ALLOWED_REVIEW_TYPES);
        $mode = Validator::requiredEnum($payload, 'mode', self::ALLOWED_MODES);
        $attemptMode = isset($payload['attemptMode']) && $payload['attemptMode'] !== null && $payload['attemptMode'] !== ''
            ? Validator::requiredEnum($payload, 'attemptMode', self::ALLOWED_MODES)
            : null;
        $stageBefore = Validator::requiredEnum($payload, 'stageBefore', self::ALLOWED_STAGES);
        $quizLevel = isset($payload['quizLevel']) && $payload['quizLevel'] !== null && $payload['quizLevel'] !== ''
            ? Validator::requiredEnum($payload, 'quizLevel', self::ALLOWED_QUIZ_LEVELS)
            : null;

        $sessionStmt = $this->pdo->prepare('SELECT id FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $sessionStmt->execute(['uid' => $userId, 'pub' => $sessionPubId]);
        $sessionInternalId = $sessionStmt->fetchColumn();
        if ($sessionInternalId === false) {
            // Auto-create placeholder parent session if history arrived before session
            $this->pdo->prepare(
                'INSERT INTO user_review_sessions
                    (public_id, user_id, started_at, ended_at, review_type, mode, direction, quiz_level,
                     status, current_position, total_items, version, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :sat, :eat, :rtype, :mode, :dir, :qlevel, :status, 1, 1, 1, NULL, :now, :now2)'
            )->execute([
                'pub' => $sessionPubId,
                'uid' => $userId,
                'sat' => $reviewedAt,
                'eat' => $reviewedAt,
                'rtype' => $reviewType,
                'mode' => $mode,
                'dir' => $direction,
                'qlevel' => $quizLevel,
                'status' => 'COMPLETED',
                'now' => $now,
                'now2' => $now,
            ]);
            $sessionInternalId = (int) $this->pdo->lastInsertId();
            $this->appendChangeLog($userId, 'review_session', $sessionPubId, 'upsert', [
                'id' => $sessionPubId,
                'startedAt' => $reviewedAt,
                'endedAt' => $reviewedAt,
                'reviewType' => $reviewType,
                'mode' => $mode,
                'direction' => $direction,
                'quizLevel' => $quizLevel,
                'status' => 'COMPLETED',
                'currentPosition' => 1,
                'totalItems' => 1,
                'version' => 1,
            ], 1, $now);
        }

        $optionsJson = null;
        if (isset($payload['optionsJson'])) {
            $optionsJson = is_string($payload['optionsJson'])
                ? $payload['optionsJson']
                : json_encode($payload['optionsJson'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        } elseif (isset($payload['options']) && is_array($payload['options'])) {
            $optionsJson = json_encode($payload['options'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        }

        $selectedIndex = array_key_exists('selectedIndex', $payload) && $payload['selectedIndex'] !== null ? (int) $payload['selectedIndex'] : null;
        $correctIndex = array_key_exists('correctIndex', $payload) && $payload['correctIndex'] !== null ? (int) $payload['correctIndex'] : null;

        $quotaDay = isset($payload['quotaDay']) && is_string($payload['quotaDay']) && trim($payload['quotaDay']) !== ''
            ? Validator::optionalDayString($payload['quotaDay'], 'quotaDay')
            : null;
        $entitlementTier = isset($payload['entitlementTier']) && is_string($payload['entitlementTier']) && trim($payload['entitlementTier']) !== ''
            ? Validator::requiredEnum($payload, 'entitlementTier', ['FULL', 'BASIC'])
            : null;

        if ($this->historyHasQuotaColumns()) {
            $this->pdo->prepare(
                'INSERT INTO user_review_history
                    (public_id, user_id, session_id, session_public_id, review_attempt_id, concept_id, concept_public_id,
                     direction, reviewed_at, reviewed_day, quota_day, entitlement_tier, is_correct, review_type, mode,
                     attempt_mode, stage_before, quiz_level, options_json, selected_index, correct_index, created_at)
                 VALUES
                    (:pub, :uid, :sid, :spub, :aid, :cid, :cpub, :dir, :rat, :rday, :qday, :etier, :ok, :rtype, :mode,
                     :amode, :stage, :qlevel, :ojson, :sidx, :cidx, :now)'
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'sid' => (int) $sessionInternalId,
                'spub' => $sessionPubId,
                'aid' => $attemptId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'rat' => $reviewedAt,
                'rday' => $reviewedDay,
                'qday' => $quotaDay,
                'etier' => $entitlementTier,
                'ok' => $isCorrect,
                'rtype' => $reviewType,
                'mode' => $mode,
                'amode' => $attemptMode,
                'stage' => $stageBefore,
                'qlevel' => $quizLevel,
                'ojson' => null,
                'sidx' => $selectedIndex,
                'cidx' => $correctIndex,
                'now' => $now,
            ]);
        } else {
            $this->pdo->prepare(
                'INSERT INTO user_review_history
                    (public_id, user_id, session_id, session_public_id, review_attempt_id, concept_id, concept_public_id,
                     direction, reviewed_at, reviewed_day, is_correct, review_type, mode, attempt_mode, stage_before,
                     quiz_level, options_json, selected_index, correct_index, created_at)
                 VALUES
                    (:pub, :uid, :sid, :spub, :aid, :cid, :cpub, :dir, :rat, :rday, :ok, :rtype, :mode, :amode, :stage,
                     :qlevel, :ojson, :sidx, :cidx, :now)'
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'sid' => (int) $sessionInternalId,
                'spub' => $sessionPubId,
                'aid' => $attemptId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'rat' => $reviewedAt,
                'rday' => $reviewedDay,
                'ok' => $isCorrect,
                'rtype' => $reviewType,
                'mode' => $mode,
                'amode' => $attemptMode,
                'stage' => $stageBefore,
                'qlevel' => $quizLevel,
                'ojson' => null,
                'sidx' => $selectedIndex,
                'cidx' => $correctIndex,
                'now' => $now,
            ]);
        }

        $this->recordReviewAggregate(
            $userId, $deviceId, $attemptId, $reviewedAt, $reviewedDay, $direction,
            $isCorrect, $mode, $quotaDay, $entitlementTier, $now
        );
        $this->recordUserCardStateAttempt(
            $userId, $conceptInternalId, $conceptPubId, $direction, $isCorrect,
            $reviewedAt, $deviceId ?? 0, $now
        );

        $record = [
            'id' => $pubId,
            'sessionId' => $sessionPubId,
            'reviewAttemptId' => $rawAttemptId,
            'conceptId' => $conceptPubId,
            'direction' => $direction,
            'reviewedAt' => $reviewedAt,
            'reviewedDay' => $reviewedDay,
            'quotaDay' => $quotaDay,
            'entitlementTier' => $entitlementTier,
            'isCorrect' => $isCorrect === 1,
            'reviewType' => $reviewType,
            'mode' => $mode,
            'attemptMode' => $attemptMode,
            'stageBefore' => $stageBefore,
            'quizLevel' => $quizLevel,
            'optionsJson' => $optionsJson,
            'selectedIndex' => $selectedIndex,
            'correctIndex' => $correctIndex,
        ];
        $this->appendChangeLog($userId, 'review_history', $pubId, 'append', $record, 1, $now);

        return $this->applied($idx, $opId, 'review_history', $pubId, 1);
    }

    private ?bool $hasAggregateTables = null;

    private function aggregateTablesExist(): bool
    {
        if ($this->hasAggregateTables !== null) {
            return $this->hasAggregateTables;
        }
        try {
            $this->pdo->query('SELECT 1 FROM user_daily_stats LIMIT 0');
            $this->pdo->query('SELECT 1 FROM user_review_attempts LIMIT 0');
            return $this->hasAggregateTables = true;
        } catch (\Throwable) {
            // Migration 015 not applied yet: history keeps working exactly as before.
            return $this->hasAggregateTables = false;
        }
    }

    private function userCardStateTableExists(): bool
    {
        if ($this->hasUserCardStateTable !== null) {
            return $this->hasUserCardStateTable;
        }
        try {
            $this->pdo->query('SELECT 1 FROM user_card_state LIMIT 0');
            return $this->hasUserCardStateTable = true;
        } catch (\Throwable) {
            return $this->hasUserCardStateTable = false;
        }
    }

    private function userCardStateHasPromptColumns(): bool
    {
        if ($this->hasUserCardStatePromptCols !== null) {
            return $this->hasUserCardStatePromptCols;
        }
        try {
            $this->pdo->query('SELECT prompt_entry_id, prompt_language FROM user_card_state LIMIT 0');
            return $this->hasUserCardStatePromptCols = true;
        } catch (\Throwable) {
            return $this->hasUserCardStatePromptCols = false;
        }
    }

    private function lookupConceptLanguage(int $conceptInternalId): ?string
    {
        if ($this->inPushBatch && array_key_exists($conceptInternalId, $this->conceptLangCache)) {
            return $this->conceptLangCache[$conceptInternalId];
        }
        try {
            $stmt = $this->pdo->prepare('SELECT language_code FROM concepts WHERE id = :cid LIMIT 1');
            $stmt->execute(['cid' => $conceptInternalId]);
            $val = $stmt->fetchColumn();
            $lang = is_string($val) && trim($val) !== '' ? strtolower(trim($val)) : null;
            if ($this->inPushBatch) {
                $this->conceptLangCache[$conceptInternalId] = $lang;
            }
            return $lang;
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Resolves an explicit language pair (promptLanguage, targetLanguage) while keeping
     * backward compatibility with legacy NORMAL (es->fa) and REVERSE (fa->es) requests.
     *
     * @return array{direction: string, promptLanguage: string, targetLanguage: string}
     */
    private function resolveLanguagePair(
        string $rawDirection,
        ?string $rawPromptLang = null,
        ?string $rawTargetLang = null,
        ?string $conceptLanguage = null
    ): array {
        $dir = strtoupper(trim($rawDirection));
        if (!in_array($dir, self::ALLOWED_DIRECTIONS, true)) {
            $dir = 'NORMAL';
        }
        $legacyPair = match ($dir) {
            'REVERSE' => ['fa', 'es'],
            default => ['es', 'fa'],
        };
        $normLang = static function (?string $v): ?string {
            if ($v === null) {
                return null;
            }
            $c = strtolower(trim($v));
            return preg_match('/^[a-z]{2,12}(?:-[a-z0-9]{2,8})?$/', $c) === 1 ? $c : null;
        };

        $explicitPrompt = $normLang($rawPromptLang);
        $explicitTarget = $normLang($rawTargetLang);
        $normConcept = $normLang($conceptLanguage);

        if ($explicitPrompt !== null || $explicitTarget !== null) {
            $promptLang = $explicitPrompt ?? $normConcept ?? ($explicitTarget === 'es' ? 'fa' : ($explicitTarget === 'fa' ? 'es' : $legacyPair[0]));
            $targetLang = $explicitTarget ?? ($promptLang === 'fa' ? 'es' : ($promptLang === 'es' ? 'fa' : $legacyPair[1]));
        } elseif ($normConcept !== null && $normConcept !== 'es' && $normConcept !== 'fa') {
            $promptLang = $normConcept;
            $targetLang = $legacyPair[1];
        } else {
            // For legacy NORMAL (es->fa) and REVERSE (fa->es) requests without explicit language fields,
            // never let concepts.language_code='es' collapse REVERSE into NORMAL (es->fa) or es->es.
            $promptLang = $legacyPair[0];
            $targetLang = $legacyPair[1];
        }

        return [
            'direction' => $dir,
            'promptLanguage' => $promptLang,
            'targetLanguage' => $targetLang,
        ];
    }

    /**
     * Architecture v5 Step 5: exposes current reversible cutover configuration and schema readiness.
     *
     * @return array<string, mixed>
     */
    public function getCutoverStatus(): array
    {
        $status = V5CutoverConfig::statusSnapshot($this->userCardStateTableExists());
        $status['reconciliationSummary'] = $this->readReconciliationSummaryCounts();
        return $status;
    }

    /**
     * Read-only non-PII aggregate counts from user_card_state_reconciliation for cutover monitoring.
     *
     * @return array<string, int>|null
     */
    private function readReconciliationSummaryCounts(): ?array
    {
        try {
            $stmt = $this->pdo->query(
                'SELECT reconciliation_status, COUNT(*) AS cnt FROM user_card_state_reconciliation GROUP BY reconciliation_status'
            );
            if ($stmt === false) {
                return null;
            }
            $summary = ['total' => 0];
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $statusKey = (string) ($row['reconciliation_status'] ?? 'UNKNOWN');
                $count = (int) ($row['cnt'] ?? 0);
                $summary[$statusKey] = $count;
                $summary['total'] += $count;
            }
            return $summary;
        } catch (\Throwable) {
            return null;
        }
    }

    /**
     * Looks up a user_card_state row by multilingual prompt key first when columns exist,
     * falling back to the legacy (user_id, concept_id, direction) rollback-safe unique key.
     *
     * @return array<string, mixed>|false
     */
    private function findUserCardStateRow(
        int $userId,
        int $conceptInternalId,
        string $direction,
        string $targetLang,
        string $columns = 'id, rev, client_updated_at'
    ): array|false {
        if ($this->userCardStateHasPromptColumns()) {
            $sel = $this->pdo->prepare(
                "SELECT {$columns} FROM user_card_state WHERE user_id = :uid AND prompt_entry_id = :peid AND target_language = :tlang LIMIT 1"
            );
            $sel->execute(['uid' => $userId, 'peid' => $conceptInternalId, 'tlang' => $targetLang]);
            $row = $sel->fetch(PDO::FETCH_ASSOC);
            if ($row !== false) {
                return $row;
            }
        }
        $legacySel = $this->pdo->prepare(
            "SELECT {$columns} FROM user_card_state WHERE user_id = :uid AND concept_id = :cid AND direction = :dir LIMIT 1"
        );
        $legacySel->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        return $legacySel->fetch(PDO::FETCH_ASSOC);
    }

    /**
     * Reads lazy merged user_card_state rows only when V5_LAZY_CARD_STATE_READS=true and table exists.
     * Returns null in legacy/rollback mode so callers fall back seamlessly to legacy state tables.
     *
     * @return array<string, array<string, mixed>>|null
     */
    public function readUserCardStateMap(int $userId): ?array
    {
        if (!V5CutoverConfig::isLazyCardStateReadsEnabled() || !$this->userCardStateTableExists()) {
            return null;
        }
        $promptCols = $this->userCardStateHasPromptColumns() ? ', prompt_entry_id, prompt_language' : '';
        $stmt = $this->pdo->prepare(
            "SELECT public_id, concept_public_id, direction, target_language{$promptCols}, stage, next_review_day, last_reviewed_day,
                    sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
                    fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
                    difficulty, difficulty_consecutive_correct, difficulty_consecutive_wrong, has_reached_very_hard,
                    total_reviews, total_correct, lapses, last_attempt_at, last_device_id, rev, client_updated_at
             FROM user_card_state
             WHERE user_id = :uid AND deleted_at IS NULL"
        );
        $stmt->execute(['uid' => $userId]);
        $map = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $key = (string) $row['concept_public_id'] . ':' . (string) $row['direction'];
            $map[$key] = $row;
        }
        return $map;
    }

    private function dualWriteUserCardStateFromLearning(
        int $userId,
        int $conceptInternalId,
        string $conceptPubId,
        string $fallbackPubId,
        string $direction,
        string $stage,
        ?string $nextReviewDay,
        ?string $lastReviewedDay,
        int $sm2Reps,
        float $sm2Ef,
        int $sm2Interval,
        float $fsrsStability,
        float $fsrsDifficulty,
        int $fsrsReps,
        int $fsrsLapses,
        int $fsrsState,
        int $clientUpdatedAt,
        string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        // Preserve lazy creation: skip completely untouched defaults when no row exists yet.
        $isUntouched = ($lastReviewedDay === null || $lastReviewedDay === '')
            && $stage === 'DAILY'
            && $sm2Reps === 0
            && $fsrsReps === 0;
        $pair = $this->resolveLanguagePair($direction, null, null, $this->lookupConceptLanguage($conceptInternalId));
        $targetLang = $pair['targetLanguage'];
        $promptLang = $pair['promptLanguage'];
        $hasPromptCols = $this->userCardStateHasPromptColumns();
        $selectCols = $hasPromptCols
            ? 'id, rev, client_updated_at, deleted_at, prompt_entry_id, prompt_language'
            : 'id, rev, client_updated_at, deleted_at';
        $existing = $this->findUserCardStateRow($userId, $conceptInternalId, $direction, $targetLang, $selectCols);
        if ($existing === false && $isUntouched) {
            return;
        }
        if ($existing !== false) {
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            $isDeleted = $existing['deleted_at'] !== null;
            if ($isDeleted && ($isUntouched || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                // Prevent stale or untouched legacy upserts from resurrecting a soft-deleted card state.
                return;
            }
            $promptSet = '';
            $updParams = [
                'stage' => $stage,
                'next_day' => $nextReviewDay,
                'last_day' => $lastReviewedDay,
                'sm2_reps' => $sm2Reps,
                'sm2_ef' => $sm2Ef,
                'sm2_int' => $sm2Interval,
                'fsrs_stab' => $fsrsStability,
                'fsrs_diff' => $fsrsDifficulty,
                'fsrs_reps' => $fsrsReps,
                'fsrs_lapses' => $fsrsLapses,
                'fsrs_state' => $fsrsState,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ];
            if ($hasPromptCols) {
                $existingPromptEntryId = $existing['prompt_entry_id'] !== null ? (int) $existing['prompt_entry_id'] : null;
                if ($existingPromptEntryId === null || $existingPromptEntryId === $conceptInternalId) {
                    $promptSet = ', prompt_entry_id = :peid, prompt_language = :plang';
                    $updParams['peid'] = $conceptInternalId;
                    $updParams['plang'] = $promptLang;
                }
            }
            $this->pdo->prepare(
                "UPDATE user_card_state
                 SET stage = :stage, next_review_day = :next_day, last_reviewed_day = :last_day,
                     sm2_repetitions = :sm2_reps, sm2_easiness_factor = :sm2_ef, sm2_interval_days = :sm2_int,
                     fsrs_stability = :fsrs_stab, fsrs_difficulty = :fsrs_diff, fsrs_reps = :fsrs_reps,
                     fsrs_lapses = :fsrs_lapses, fsrs_state = :fsrs_state{$promptSet},
                     rev = rev + 1, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid"
            )->execute($updParams);
        } else {
            $hasPromptCols = $this->userCardStateHasPromptColumns();
            $extraCol = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
            $extraVal = $hasPromptCols ? ', :peid, :plang' : '';
            $params = [
                'pub' => $fallbackPubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'tlang' => $targetLang,
                'stage' => $stage,
                'next_day' => $nextReviewDay,
                'last_day' => $lastReviewedDay,
                'sm2_reps' => $sm2Reps,
                'sm2_ef' => $sm2Ef,
                'sm2_int' => $sm2Interval,
                'fsrs_stab' => $fsrsStability,
                'fsrs_diff' => $fsrsDifficulty,
                'fsrs_reps' => $fsrsReps,
                'fsrs_lapses' => $fsrsLapses,
                'fsrs_state' => $fsrsState,
                'lapses' => $fsrsLapses,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ];
            if ($hasPromptCols) {
                $params['peid'] = $conceptInternalId;
                $params['plang'] = $promptLang;
            }
            $this->pdo->prepare(
                "INSERT INTO user_card_state
                    (public_id, user_id, concept_id, concept_public_id, direction, target_language{$extraCol},
                     stage, next_review_day, last_reviewed_day,
                     sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
                     fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
                     difficulty, difficulty_consecutive_correct, difficulty_consecutive_wrong, has_reached_very_hard,
                     total_reviews, total_correct, lapses, last_attempt_at, last_device_id,
                     rev, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :tlang{$extraVal},
                     :stage, :next_day, :last_day,
                     :sm2_reps, :sm2_ef, :sm2_int,
                     :fsrs_stab, :fsrs_diff, :fsrs_reps, :fsrs_lapses, :fsrs_state,
                     'EASY', 0, 0, 0,
                     0, 0, :lapses, 0, 0,
                     1, :cuat, NULL, :now, :now2)"
            )->execute($params);
        }
    }

    private function dualWriteUserCardStateFromDifficulty(
        int $userId,
        int $conceptInternalId,
        string $conceptPubId,
        string $fallbackPubId,
        string $direction,
        string $currentDifficulty,
        int $consecutiveCorrect,
        int $consecutiveWrong,
        int $hasReachedVeryHard,
        int $clientUpdatedAt,
        string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        $isUntouched = $currentDifficulty === 'EASY'
            && $consecutiveCorrect === 0
            && $consecutiveWrong === 0
            && $hasReachedVeryHard === 0;
        $pair = $this->resolveLanguagePair($direction, null, null, $this->lookupConceptLanguage($conceptInternalId));
        $targetLang = $pair['targetLanguage'];
        $promptLang = $pair['promptLanguage'];
        $hasPromptCols = $this->userCardStateHasPromptColumns();
        $selectCols = $hasPromptCols
            ? 'id, has_reached_very_hard, client_updated_at, deleted_at, prompt_entry_id, prompt_language'
            : 'id, has_reached_very_hard, client_updated_at, deleted_at';
        $existing = $this->findUserCardStateRow($userId, $conceptInternalId, $direction, $targetLang, $selectCols);
        if ($existing === false && $isUntouched) {
            return;
        }
        if ($existing !== false) {
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            $existingVh = (int) $existing['has_reached_very_hard'];
            $effectiveVh = ($hasReachedVeryHard === 1 || $existingVh === 1) ? 1 : 0;
            $isDeleted = $existing['deleted_at'] !== null;
            if ($isDeleted && ($isUntouched || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                if ($effectiveVh !== $existingVh) {
                    $this->pdo->prepare(
                        'UPDATE user_card_state SET has_reached_very_hard = :vh, rev = rev + 1, updated_at = :now WHERE id = :id AND user_id = :uid'
                    )->execute([
                        'vh' => $effectiveVh,
                        'now' => $now,
                        'id' => (int) $existing['id'],
                        'uid' => $userId,
                    ]);
                }
                return;
            }
            $promptSet = '';
            $updParams = [
                'diff' => $currentDifficulty,
                'cc' => $consecutiveCorrect,
                'cw' => $consecutiveWrong,
                'vh' => $effectiveVh,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ];
            if ($hasPromptCols) {
                $existingPromptEntryId = $existing['prompt_entry_id'] !== null ? (int) $existing['prompt_entry_id'] : null;
                if ($existingPromptEntryId === null || $existingPromptEntryId === $conceptInternalId) {
                    $promptSet = ', prompt_entry_id = :peid, prompt_language = :plang';
                    $updParams['peid'] = $conceptInternalId;
                    $updParams['plang'] = $promptLang;
                }
            }
            $this->pdo->prepare(
                "UPDATE user_card_state
                 SET difficulty = :diff, difficulty_consecutive_correct = :cc, difficulty_consecutive_wrong = :cw,
                     has_reached_very_hard = :vh{$promptSet}, rev = rev + 1, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid"
            )->execute($updParams);
        } else {
            $hasPromptCols = $this->userCardStateHasPromptColumns();
            $extraCol = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
            $extraVal = $hasPromptCols ? ', :peid, :plang' : '';
            $params = [
                'pub' => $fallbackPubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'tlang' => $targetLang,
                'diff' => $currentDifficulty,
                'cc' => $consecutiveCorrect,
                'cw' => $consecutiveWrong,
                'vh' => $hasReachedVeryHard,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ];
            if ($hasPromptCols) {
                $params['peid'] = $conceptInternalId;
                $params['plang'] = $promptLang;
            }
            $this->pdo->prepare(
                "INSERT INTO user_card_state
                    (public_id, user_id, concept_id, concept_public_id, direction, target_language{$extraCol},
                     stage, next_review_day, last_reviewed_day,
                     sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
                     fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
                     difficulty, difficulty_consecutive_correct, difficulty_consecutive_wrong, has_reached_very_hard,
                     total_reviews, total_correct, lapses, last_attempt_at, last_device_id,
                     rev, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :tlang{$extraVal},
                     'DAILY', NULL, NULL,
                     0, 2.5, 0,
                     0.0, 5.0, 0, 0, 0,
                     :diff, :cc, :cw, :vh,
                     0, 0, 0, 0, 0,
                     1, :cuat, NULL, :now, :now2)"
            )->execute($params);
        }
    }

    /**
     * Propagates soft deletes from legacy state tables into user_card_state during Dual-Write
     * without removing rows or breaking legacy client compatibility.
     */
    private function dualWriteSoftDeleteUserCardState(
        int $userId,
        int $conceptInternalId,
        string $direction,
        string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        $pair = $this->resolveLanguagePair($direction, null, null, $this->lookupConceptLanguage($conceptInternalId));
        $existing = $this->findUserCardStateRow($userId, $conceptInternalId, $direction, $pair['targetLanguage'], 'id, deleted_at');
        if ($existing === false || $existing['deleted_at'] !== null) {
            return;
        }
        $this->pdo->prepare(
            'UPDATE user_card_state
             SET deleted_at = :now, rev = rev + 1, updated_at = :now2
             WHERE id = :id AND user_id = :uid AND deleted_at IS NULL'
        )->execute([
            'now' => $now,
            'now2' => $now,
            'id' => (int) $existing['id'],
            'uid' => $userId,
        ]);
    }

    private function recordUserCardStateAttempt(
        int $userId,
        int $conceptInternalId,
        string $conceptPubId,
        string $direction,
        int $isCorrect,
        int $reviewedAt,
        int $deviceId,
        string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        $pair = $this->resolveLanguagePair($direction, null, null, $this->lookupConceptLanguage($conceptInternalId));
        $existing = $this->findUserCardStateRow($userId, $conceptInternalId, $direction, $pair['targetLanguage'], 'id, last_attempt_at, last_device_id');
        $lapseInc = $isCorrect === 1 ? 0 : 1;
        if ($existing !== false) {
            $prevAt = (int) $existing['last_attempt_at'];
            $prevDev = (int) $existing['last_device_id'];
            $isNewer = ($reviewedAt > $prevAt) || ($reviewedAt === $prevAt && $deviceId > $prevDev);
            $this->pdo->prepare(
                'UPDATE user_card_state
                 SET total_reviews = total_reviews + 1,
                     total_correct = total_correct + :ok,
                     lapses = lapses + :lap,
                     last_attempt_at = :lat,
                     last_device_id = :ldev,
                     rev = rev + 1,
                     updated_at = :now
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'ok' => $isCorrect,
                'lap' => $lapseInc,
                'lat' => $isNewer ? $reviewedAt : $prevAt,
                'ldev' => $isNewer ? $deviceId : $prevDev,
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $hasPromptCols = $this->userCardStateHasPromptColumns();
            $extraCol = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
            $extraVal = $hasPromptCols ? ', :peid, :plang' : '';
            $params = [
                'pub' => Uuid::v4(),
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'dir' => $direction,
                'tlang' => $pair['targetLanguage'],
                'ok' => $isCorrect,
                'lap' => $lapseInc,
                'lat' => $reviewedAt,
                'ldev' => $deviceId,
                'cuat' => $reviewedAt,
                'now' => $now,
                'now2' => $now,
            ];
            if ($hasPromptCols) {
                $params['peid'] = $conceptInternalId;
                $params['plang'] = $pair['promptLanguage'];
            }
            $this->pdo->prepare(
                "INSERT INTO user_card_state
                    (public_id, user_id, concept_id, concept_public_id, direction, target_language{$extraCol},
                     total_reviews, total_correct, lapses, last_attempt_at, last_device_id,
                     rev, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :tlang{$extraVal},
                     1, :ok, :lap, :lat, :ldev,
                     1, :cuat, NULL, :now, :now2)"
            )->execute($params);
        }
    }

    /**
     * Architecture v5: direct upsert of merged lazy user_card_state keyed by (user_id, concept_id, direction).
     * Additive counters are never overwritten by client snapshots; only review attempts advance them.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyUserCardState(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now,
        ?int $deviceId
    ): array {
        if (!$this->userCardStateTableExists()) {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'MIGRATION_REQUIRED', 'user_card_state table is not available yet.');
        }
        if ($operation !== 'upsert') {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'UNSUPPORTED_OPERATION', 'user_card_state supports upsert only.');
        }
        $promptEntryPubId = is_string($payload['promptEntryId'] ?? null) ? trim($payload['promptEntryId']) : '';
        $conceptPubId = $promptEntryPubId !== '' ? $promptEntryPubId : (is_string($payload['conceptId'] ?? null) ? trim($payload['conceptId']) : '');
        if ($conceptPubId === '') {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'VALIDATION_ERROR', 'conceptId or promptEntryId is required.');
        }
        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'CONCEPT_NOT_FOUND', 'Concept not found or inaccessible.');
        }
        $direction = strtoupper(trim((string) ($payload['direction'] ?? 'NORMAL')));
        if (!in_array($direction, ['NORMAL', 'REVERSE'], true)) {
            $direction = 'NORMAL';
        }
        $stage = strtoupper(trim((string) ($payload['stage'] ?? 'DAILY')));
        if (!in_array($stage, self::ALLOWED_STAGES, true)) {
            $stage = 'DAILY';
        }
        $difficulty = strtoupper(trim((string) ($payload['difficulty'] ?? 'EASY')));
        if (!in_array($difficulty, self::ALLOWED_DIFFICULTIES, true)) {
            $difficulty = 'EASY';
        }
        $rawPromptLang = is_string($payload['promptLanguage'] ?? null) ? $payload['promptLanguage'] : null;
        $rawTargetLang = is_string($payload['targetLanguage'] ?? null) ? $payload['targetLanguage'] : null;
        $pair = $this->resolveLanguagePair($direction, $rawPromptLang, $rawTargetLang, $this->lookupConceptLanguage($conceptInternalId));
        $promptLang = $pair['promptLanguage'];
        $targetLang = $pair['targetLanguage'];
        if ($promptLang === $targetLang) {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'VALIDATION_ERROR', 'promptLanguage and targetLanguage must be distinct.');
        }
        $nextReviewDay = is_string($payload['nextReviewDay'] ?? null) && $payload['nextReviewDay'] !== '' ? substr(trim($payload['nextReviewDay']), 0, 10) : null;
        $lastReviewedDay = is_string($payload['lastReviewedDay'] ?? null) && $payload['lastReviewedDay'] !== '' ? substr(trim($payload['lastReviewedDay']), 0, 10) : null;
        $sm2Reps = max(0, (int) ($payload['sm2Repetitions'] ?? 0));
        $sm2Ef = (float) ($payload['sm2EasinessFactor'] ?? 2.5);
        $sm2Int = max(0, (int) ($payload['sm2IntervalDays'] ?? 0));
        $fsrsStab = (float) ($payload['fsrsStability'] ?? 0.0);
        $fsrsDiff = (float) ($payload['fsrsDifficulty'] ?? 5.0);
        $fsrsReps = max(0, (int) ($payload['fsrsReps'] ?? 0));
        $fsrsLapses = max(0, (int) ($payload['fsrsLapses'] ?? 0));
        $fsrsState = max(0, (int) ($payload['fsrsState'] ?? 0));
        $cc = max(0, (int) ($payload['difficultyConsecutiveCorrect'] ?? 0));
        $cw = max(0, (int) ($payload['difficultyConsecutiveWrong'] ?? 0));
        $vh = !empty($payload['hasReachedVeryHard']) ? 1 : 0;
        $clientUpdatedAt = max(0, (int) ($payload['clientUpdatedAt'] ?? 0));
        $attemptAt = max(0, (int) ($payload['lastAttemptAt'] ?? $clientUpdatedAt));
        $devId = $deviceId ?? 0;

        $hasPromptCols = $this->userCardStateHasPromptColumns();
        if ($hasPromptCols) {
            $sel = $this->pdo->prepare(
                'SELECT * FROM user_card_state WHERE user_id = :uid AND prompt_entry_id = :peid AND target_language = :tlang LIMIT 1'
            );
            $sel->execute(['uid' => $userId, 'peid' => $conceptInternalId, 'tlang' => $targetLang]);
            $existing = $sel->fetch(PDO::FETCH_ASSOC);
            if ($existing === false) {
                $legacySel = $this->pdo->prepare(
                    'SELECT * FROM user_card_state WHERE user_id = :uid AND concept_id = :cid AND direction = :dir LIMIT 1'
                );
                $legacySel->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
                $existing = $legacySel->fetch(PDO::FETCH_ASSOC);
            }
        } else {
            $sel = $this->pdo->prepare(
                'SELECT * FROM user_card_state WHERE user_id = :uid AND concept_id = :cid AND direction = :dir LIMIT 1'
            );
            $sel->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
            $existing = $sel->fetch(PDO::FETCH_ASSOC);
        }

        if ($existing !== false) {
            $effectivePubId = (string) $existing['public_id'];
            $prevAt = (int) $existing['last_attempt_at'];
            $prevDev = (int) $existing['last_device_id'];
            $existingVh = (int) $existing['has_reached_very_hard'];
            $effectiveVh = ($vh === 1 || $existingVh === 1) ? 1 : 0;
            $effectiveClientUpdatedAt = max($clientUpdatedAt, (int) $existing['client_updated_at']);
            $totalReviews = (int) $existing['total_reviews'];
            $totalCorrect = (int) $existing['total_correct'];
            $lapses = (int) $existing['lapses'];

            // Only advance scheduling fields if incoming attempt timestamp wins tie-breaker (or matches).
            $existingDeletedAt = $existing['deleted_at'] ?? null;
            $allowResurrect = $existingDeletedAt === null
                || $attemptAt > $prevAt
                || $clientUpdatedAt > (int) $existing['client_updated_at'];
            $acceptSchedule = $allowResurrect && (($attemptAt > $prevAt) || ($attemptAt === $prevAt && $devId >= $prevDev) || $prevAt === 0);
            if ($acceptSchedule) {
                $newRev = ((int) $existing['rev']) + 1;
                $this->pdo->prepare(
                    'UPDATE user_card_state
                     SET stage = :stage, next_review_day = :next_day, last_reviewed_day = :last_day,
                         sm2_repetitions = :sm2_reps, sm2_easiness_factor = :sm2_ef, sm2_interval_days = :sm2_int,
                         fsrs_stability = :fsrs_stab, fsrs_difficulty = :fsrs_diff, fsrs_reps = :fsrs_reps,
                         fsrs_lapses = :fsrs_lapses, fsrs_state = :fsrs_state,
                         difficulty = :diff, difficulty_consecutive_correct = :cc, difficulty_consecutive_wrong = :cw,
                         has_reached_very_hard = :vh, last_attempt_at = :lat, last_device_id = :ldev,
                         rev = :rev, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                     WHERE id = :id AND user_id = :uid'
                )->execute([
                    'stage' => $stage, 'next_day' => $nextReviewDay, 'last_day' => $lastReviewedDay,
                    'sm2_reps' => $sm2Reps, 'sm2_ef' => $sm2Ef, 'sm2_int' => $sm2Int,
                    'fsrs_stab' => $fsrsStab, 'fsrs_diff' => $fsrsDiff, 'fsrs_reps' => $fsrsReps,
                    'fsrs_lapses' => $fsrsLapses, 'fsrs_state' => $fsrsState,
                    'diff' => $difficulty, 'cc' => $cc, 'cw' => $cw, 'vh' => $effectiveVh,
                    'lat' => $attemptAt, 'ldev' => $devId,
                    'rev' => $newRev, 'cuat' => $effectiveClientUpdatedAt,
                    'now' => $now, 'id' => (int) $existing['id'], 'uid' => $userId,
                ]);
                $record = [
                    'id' => $effectivePubId,
                    'conceptId' => $conceptPubId,
                    'promptEntryId' => $conceptPubId,
                    'promptLanguage' => $promptLang,
                    'direction' => $direction,
                    'targetLanguage' => $targetLang,
                    'stage' => $stage,
                    'nextReviewDay' => $nextReviewDay,
                    'lastReviewedDay' => $lastReviewedDay,
                    'sm2Repetitions' => $sm2Reps,
                    'sm2EasinessFactor' => $sm2Ef,
                    'sm2IntervalDays' => $sm2Int,
                    'fsrsStability' => $fsrsStab,
                    'fsrsDifficulty' => $fsrsDiff,
                    'fsrsReps' => $fsrsReps,
                    'fsrsLapses' => $fsrsLapses,
                    'fsrsState' => $fsrsState,
                    'difficulty' => $difficulty,
                    'difficultyConsecutiveCorrect' => $cc,
                    'difficultyConsecutiveWrong' => $cw,
                    'hasReachedVeryHard' => $effectiveVh === 1,
                    'totalReviews' => $totalReviews,
                    'totalCorrect' => $totalCorrect,
                    'lapses' => $lapses,
                    'lastAttemptAt' => $attemptAt,
                    'lastDeviceId' => $devId,
                    'rev' => $newRev,
                    'clientUpdatedAt' => $effectiveClientUpdatedAt,
                ];
                $this->appendChangeLog($userId, 'user_card_state', $effectivePubId, 'upsert', $record, $newRev, $now);
            } elseif ($effectiveVh !== $existingVh) {
                $newRev = ((int) $existing['rev']) + 1;
                $this->pdo->prepare(
                    'UPDATE user_card_state
                     SET has_reached_very_hard = :vh, rev = :rev, client_updated_at = :cuat, updated_at = :now
                     WHERE id = :id AND user_id = :uid'
                )->execute([
                    'vh' => $effectiveVh,
                    'rev' => $newRev,
                    'cuat' => $effectiveClientUpdatedAt,
                    'now' => $now,
                    'id' => (int) $existing['id'],
                    'uid' => $userId,
                ]);
                $record = [
                    'id' => $effectivePubId,
                    'conceptId' => $conceptPubId,
                    'promptEntryId' => $conceptPubId,
                    'promptLanguage' => $promptLang,
                    'direction' => $direction,
                    'targetLanguage' => (string) $existing['target_language'],
                    'stage' => (string) $existing['stage'],
                    'nextReviewDay' => $existing['next_review_day'] !== null ? (string) $existing['next_review_day'] : null,
                    'lastReviewedDay' => $existing['last_reviewed_day'] !== null ? (string) $existing['last_reviewed_day'] : null,
                    'sm2Repetitions' => (int) $existing['sm2_repetitions'],
                    'sm2EasinessFactor' => (float) $existing['sm2_easiness_factor'],
                    'sm2IntervalDays' => (int) $existing['sm2_interval_days'],
                    'fsrsStability' => (float) $existing['fsrs_stability'],
                    'fsrsDifficulty' => (float) $existing['fsrs_difficulty'],
                    'fsrsReps' => (int) $existing['fsrs_reps'],
                    'fsrsLapses' => (int) $existing['fsrs_lapses'],
                    'fsrsState' => (int) $existing['fsrs_state'],
                    'difficulty' => (string) $existing['difficulty'],
                    'difficultyConsecutiveCorrect' => (int) $existing['difficulty_consecutive_correct'],
                    'difficultyConsecutiveWrong' => (int) $existing['difficulty_consecutive_wrong'],
                    'hasReachedVeryHard' => $effectiveVh === 1,
                    'totalReviews' => $totalReviews,
                    'totalCorrect' => $totalCorrect,
                    'lapses' => $lapses,
                    'lastAttemptAt' => $prevAt,
                    'lastDeviceId' => $prevDev,
                    'rev' => $newRev,
                    'clientUpdatedAt' => $effectiveClientUpdatedAt,
                ];
                $this->appendChangeLog($userId, 'user_card_state', $effectivePubId, 'upsert', $record, $newRev, $now);
            } else {
                $newRev = (int) $existing['rev'];
            }
        } else {
            $effectivePubId = Uuid::isValid($entityId) ? strtolower($entityId) : Uuid::v4();
            $newRev = 1;
            $extraCol = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
            $extraVal = $hasPromptCols ? ', :peid, :plang' : '';
            $insParams = [
                'pub' => $effectivePubId, 'uid' => $userId, 'cid' => $conceptInternalId, 'cpub' => $conceptPubId,
                'dir' => $direction, 'tlang' => $targetLang,
                'stage' => $stage, 'next_day' => $nextReviewDay, 'last_day' => $lastReviewedDay,
                'sm2_reps' => $sm2Reps, 'sm2_ef' => $sm2Ef, 'sm2_int' => $sm2Int,
                'fsrs_stab' => $fsrsStab, 'fsrs_diff' => $fsrsDiff, 'fsrs_reps' => $fsrsReps,
                'fsrs_lapses' => $fsrsLapses, 'fsrs_state' => $fsrsState,
                'diff' => $difficulty, 'cc' => $cc, 'cw' => $cw, 'vh' => $vh,
                'fsrs_lapses2' => $fsrsLapses, 'lat' => $attemptAt, 'ldev' => $devId,
                'cuat' => $clientUpdatedAt, 'now' => $now, 'now2' => $now,
            ];
            if ($hasPromptCols) {
                $insParams['peid'] = $conceptInternalId;
                $insParams['plang'] = $promptLang;
            }
            $this->pdo->prepare(
                "INSERT INTO user_card_state
                    (public_id, user_id, concept_id, concept_public_id, direction, target_language{$extraCol},
                     stage, next_review_day, last_reviewed_day,
                     sm2_repetitions, sm2_easiness_factor, sm2_interval_days,
                     fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state,
                     difficulty, difficulty_consecutive_correct, difficulty_consecutive_wrong, has_reached_very_hard,
                     total_reviews, total_correct, lapses, last_attempt_at, last_device_id,
                     rev, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :dir, :tlang{$extraVal},
                     :stage, :next_day, :last_day,
                     :sm2_reps, :sm2_ef, :sm2_int,
                     :fsrs_stab, :fsrs_diff, :fsrs_reps, :fsrs_lapses, :fsrs_state,
                     :diff, :cc, :cw, :vh,
                     0, 0, :fsrs_lapses2, :lat, :ldev,
                     1, :cuat, NULL, :now, :now2)"
            )->execute($insParams);
            $record = [
                'id' => $effectivePubId,
                'conceptId' => $conceptPubId,
                'promptEntryId' => $conceptPubId,
                'promptLanguage' => $promptLang,
                'direction' => $direction,
                'targetLanguage' => $targetLang,
                'stage' => $stage,
                'nextReviewDay' => $nextReviewDay,
                'lastReviewedDay' => $lastReviewedDay,
                'sm2Repetitions' => $sm2Reps,
                'sm2EasinessFactor' => $sm2Ef,
                'sm2IntervalDays' => $sm2Int,
                'fsrsStability' => $fsrsStab,
                'fsrsDifficulty' => $fsrsDiff,
                'fsrsReps' => $fsrsReps,
                'fsrsLapses' => $fsrsLapses,
                'fsrsState' => $fsrsState,
                'difficulty' => $difficulty,
                'difficultyConsecutiveCorrect' => $cc,
                'difficultyConsecutiveWrong' => $cw,
                'hasReachedVeryHard' => $vh === 1,
                'totalReviews' => 0,
                'totalCorrect' => 0,
                'lapses' => $fsrsLapses,
                'lastAttemptAt' => $attemptAt,
                'lastDeviceId' => $devId,
                'rev' => $newRev,
                'clientUpdatedAt' => $clientUpdatedAt,
            ];
            $this->appendChangeLog($userId, 'user_card_state', $effectivePubId, 'upsert', $record, $newRev, $now);
        }

        return $this->applied($idx, $opId, 'user_card_state', $effectivePubId, $newRev);
    }

    /**
     * Phase 1 dual write: compact daily totals and the de-duplication/quota attempt record.
     * Called only for a brand-new attempt (duplicates return earlier), so totals never double count.
     */
    private function recordReviewAggregate(
        int $userId,
        ?int $deviceId,
        string $attemptId,
        int $reviewedAt,
        string $reviewedDay,
        string $direction,
        int $isCorrect,
        string $mode,
        ?string $quotaDay,
        ?string $entitlementTier,
        string $now
    ): void {
        if (!$this->aggregateTablesExist()) {
            return;
        }
        $isMysql = ((string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
        $device = $deviceId ?? 0;
        $flash = $mode === 'FLASHCARD' ? 1 : 0;
        $quiz = $mode === 'QUIZ' ? 1 : 0;

        // Record the attempt first. If it already exists the review was counted before: count nothing.
        $attempt = $this->pdo->prepare(
            ($isMysql ? 'INSERT IGNORE' : 'INSERT OR IGNORE') . ' INTO user_review_attempts
                (user_id, attempt_id, device_id, reviewed_at, quota_day, entitlement_tier, created_at)
             VALUES (:uid, :aid, :dev, :rat, :qday, :etier, :now)'
        );
        $attempt->execute([
            'uid' => $userId, 'aid' => $attemptId, 'dev' => $device, 'rat' => $reviewedAt,
            'qday' => $quotaDay, 'etier' => $entitlementTier, 'now' => $now,
        ]);
        if ($attempt->rowCount() < 1) {
            return;
        }

        $upsert = $isMysql
            ? 'ON DUPLICATE KEY UPDATE'
            : 'ON CONFLICT(user_id, stat_day, direction, device_id) DO UPDATE SET';
        $this->pdo->prepare(
            'INSERT INTO user_daily_stats
                (user_id, stat_day, direction, device_id, reviewed, correct, flashcard_count, quiz_count, updated_at)
             VALUES (:uid, :day, :dir, :dev, 1, :ok, :fc, :qc, :now)
             ' . $upsert . ' reviewed = reviewed + 1, correct = correct + :ok2,
                flashcard_count = flashcard_count + :fc2, quiz_count = quiz_count + :qc2, updated_at = :now2'
        )->execute([
            'uid' => $userId, 'day' => $reviewedDay, 'dir' => $direction, 'dev' => $device,
            'ok' => $isCorrect, 'fc' => $flash, 'qc' => $quiz, 'now' => $now,
            'ok2' => $isCorrect, 'fc2' => $flash, 'qc2' => $quiz, 'now2' => $now,
        ]);
    }

    private function historyHasQuotaColumns(): bool
    {
        if ($this->hasHistoryQuotaColumns !== null) {
            return $this->hasHistoryQuotaColumns;
        }
        try {
            $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $stmt = $this->pdo->query('PRAGMA table_info(user_review_history)');
                $cols = $stmt !== false ? ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
                foreach ($cols as $col) {
                    if (($col['name'] ?? '') === 'quota_day') {
                        $this->hasHistoryQuotaColumns = true;
                        return true;
                    }
                }
                $this->hasHistoryQuotaColumns = false;
                return false;
            }
            $stmt = $this->pdo->prepare(
                'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c LIMIT 1'
            );
            $stmt->execute(['t' => 'user_review_history', 'c' => 'quota_day']);
            $this->hasHistoryQuotaColumns = $stmt->fetchColumn() !== false;
            return $this->hasHistoryQuotaColumns;
        } catch (\Throwable) {
            $this->hasHistoryQuotaColumns = false;
            return false;
        }
    }

    /**
     * Achievement merge: preserves max progress and earliest unlock timestamp.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyAchievement(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload,
        string $now
    ): array {
        if ($operation === 'delete') {
            return $this->rejected($idx, $opId, 'achievement', $entityId, 'APPEND_ONLY_ENTITY', 'Achievements cannot be deleted via sync.');
        }

        $achId = trim((string) ($payload['achievementId'] ?? $entityId));
        if ($achId === '' || strlen($achId) > 64 || preg_match('/^[a-zA-Z0-9._-]+$/', $achId) !== 1) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid achievementId.', 422);
        }

        $incomingProgress = isset($payload['progress']) ? max(0, (int) $payload['progress']) : 0;
        $incomingUnlockedAt = isset($payload['unlockedAt']) && $payload['unlockedAt'] !== null ? max(0, (int) $payload['unlockedAt']) : null;

        $stmt = $this->pdo->prepare('SELECT * FROM user_achievements WHERE user_id = :uid AND achievement_id = :aid LIMIT 1');
        $stmt->execute(['uid' => $userId, 'aid' => $achId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false) {
            $mergedProgress = max((int) $existing['progress'], $incomingProgress);
            $existingUnlocked = $existing['unlocked_at'] !== null ? (int) $existing['unlocked_at'] : null;
            if ($existingUnlocked !== null && $incomingUnlockedAt !== null) {
                $mergedUnlocked = min($existingUnlocked, $incomingUnlockedAt);
            } else {
                $mergedUnlocked = $existingUnlocked ?? $incomingUnlockedAt;
            }
            $currentVersion = (int) $existing['version'];
            if ($mergedProgress === (int) $existing['progress'] && $mergedUnlocked === $existingUnlocked) {
                return $this->applied($idx, $opId, 'achievement', $achId, $currentVersion);
            }
            $newVersion = $currentVersion + 1;

            $this->pdo->prepare(
                'UPDATE user_achievements SET progress = :prog, unlocked_at = :uat, version = :ver, updated_at = :now
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'prog' => $mergedProgress,
                'uat' => $mergedUnlocked,
                'ver' => $newVersion,
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $mergedProgress = $incomingProgress;
            $mergedUnlocked = $incomingUnlockedAt;
            $newVersion = 1;
            $this->pdo->prepare(
                'INSERT INTO user_achievements (user_id, achievement_id, unlocked_at, progress, version, updated_at)
                 VALUES (:uid, :aid, :uat, :prog, 1, :now)'
            )->execute([
                'uid' => $userId,
                'aid' => $achId,
                'uat' => $mergedUnlocked,
                'prog' => $mergedProgress,
                'now' => $now,
            ]);
        }

        $record = [
            'achievementId' => $achId,
            'progress' => $mergedProgress,
            'unlockedAt' => $mergedUnlocked,
            'version' => $newVersion,
        ];
        $this->appendChangeLog($userId, 'achievement', $achId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'achievement', $achId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyUserSetting(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $key = trim((string) ($payload['key'] ?? $entityId));
        if ($key === '' || strlen($key) > 120 || preg_match('/^[a-zA-Z0-9._-]+$/', $key) !== 1) {
            throw new ApiException('VALIDATION_ERROR', "Invalid setting key: {$key}.", 422);
        }
        if (in_array($key, self::DEVICE_ONLY_SETTING_KEYS, true)) {
            return $this->rejected($idx, $opId, 'user_setting', $key, 'DEVICE_ONLY_SETTING', "Setting '{$key}' is device-local and cannot be synced.");
        }

        $stmt = $this->pdo->prepare('SELECT value_json, version FROM user_settings WHERE user_id = :uid AND setting_key = :k LIMIT 1');
        $stmt->execute(['uid' => $userId, 'k' => $key]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'user_setting', $key, 0);
            }
            $currentVersion = (int) $existing['version'];
            if ($baseVersion !== null && $currentVersion !== $baseVersion) {
                return $this->conflict($idx, $opId, 'user_setting', $key, $currentVersion, [
                    'key' => $key,
                    'value' => json_decode((string) $existing['value_json'], true),
                    'version' => $currentVersion,
                ]);
            }
            $newVersion = $currentVersion + 1;
            $delStmt = $this->pdo->prepare('DELETE FROM user_settings WHERE user_id = :uid AND setting_key = :k AND version = :expected_ver');
            $delStmt->execute(['uid' => $userId, 'k' => $key, 'expected_ver' => $currentVersion]);
            if ($delStmt->rowCount() === 0) {
                throw new ApiException('CONFLICT', 'Concurrent setting modification detected.', 409);
            }
            $this->appendChangeLog($userId, 'user_setting', $key, 'delete', ['key' => $key, 'deleted' => true], $newVersion, $now);
            return $this->applied($idx, $opId, 'user_setting', $key, $newVersion);
        }

        if (!array_key_exists('value', $payload)) {
            throw new ApiException('VALIDATION_ERROR', 'Setting payload must include value.', 422);
        }
        $encoded = json_encode($payload['value'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded === false || strlen($encoded) > SettingsService::MAX_VALUE_BYTES) {
            throw new ApiException('VALIDATION_ERROR', "Setting '{$key}' exceeds maximum value size.", 422);
        }

        if ($existing !== false) {
            $currentVersion = (int) $existing['version'];
            if ($baseVersion !== null && $currentVersion !== $baseVersion) {
                return $this->conflict($idx, $opId, 'user_setting', $key, $currentVersion, [
                    'key' => $key,
                    'value' => json_decode((string) $existing['value_json'], true),
                    'version' => $currentVersion,
                ]);
            }
            if ((string) $existing['value_json'] === $encoded) {
                return $this->applied($idx, $opId, 'user_setting', $key, $currentVersion);
            }
            $newVersion = $currentVersion + 1;
            $updStmt = $this->pdo->prepare(
                'UPDATE user_settings SET value_json = :val, version = :ver, updated_at = :now
                 WHERE user_id = :uid AND setting_key = :k AND version = :expected_ver'
            );
            $updStmt->execute([
                'val' => $encoded,
                'ver' => $newVersion,
                'now' => $now,
                'uid' => $userId,
                'k' => $key,
                'expected_ver' => $currentVersion,
            ]);
            if ($updStmt->rowCount() === 0) {
                throw new ApiException('CONFLICT', 'Concurrent setting modification detected.', 409);
            }
        } else {
            $newVersion = 1;
            $this->pdo->prepare('INSERT INTO user_settings (user_id, setting_key, value_json, version, updated_at) VALUES (:uid, :k, :val, 1, :now)')
                ->execute(['uid' => $userId, 'k' => $key, 'val' => $encoded, 'now' => $now]);
        }

        $this->appendChangeLog($userId, 'user_setting', $key, 'upsert', ['key' => $key, 'value' => $payload['value']], $newVersion, $now);
        return $this->applied($idx, $opId, 'user_setting', $key, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyPersonalConcept(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload
    ): array {
        try {
            $pubId = Validator::requiredUuid($entityId, 'entityId');
            $stmt = $this->pdo->prepare('SELECT owner_user_id, version, language_code FROM concepts WHERE public_id = :pub LIMIT 1');
            $stmt->execute(['pub' => $pubId]);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId || ($existing['language_code'] ?? 'es') !== 'es')) {
                return $this->rejected($idx, $opId, 'personal_concept', $pubId, 'FORBIDDEN_ENTITY', 'Concept is not owned by this user.');
            }

            if ($operation === 'delete') {
                if ($existing === false) {
                    return $this->applied($idx, $opId, 'personal_concept', $pubId, 0);
                }
                if ($baseVersion !== null && (int) $existing['version'] !== $baseVersion) {
                    return $this->conflict($idx, $opId, 'personal_concept', $pubId, (int) $existing['version'], $this->personalVocabularyService->getOwned($userId, $pubId));
                }
                $this->personalVocabularyService->delete($userId, $pubId);
                return $this->applied($idx, $opId, 'personal_concept', $pubId, ((int) $existing['version']) + 1);
            }

            if ($existing !== false) {
                if ($baseVersion !== null && (int) $existing['version'] !== $baseVersion) {
                    return $this->conflict($idx, $opId, 'personal_concept', $pubId, (int) $existing['version'], $this->personalVocabularyService->getOwned($userId, $pubId));
                }
                $updated = $this->personalVocabularyService->update($userId, $pubId, $payload, true);
                return $this->applied($idx, $opId, 'personal_concept', $pubId, (int) $updated['version']);
            }

            $payload['id'] = $pubId;
            $created = $this->personalVocabularyService->create($userId, $payload, true);
            return $this->applied($idx, $opId, 'personal_concept', $pubId, (int) $created['version']);
        } catch (ApiException $e) {
            return $this->rejected($idx, $opId, 'personal_concept', $entityId, $e->errorCode, $e->getMessage());
        }
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyPersonalCategory(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload
    ): array {
        try {
            $pubId = Validator::requiredUuid($entityId, 'entityId');
            $stmt = $this->pdo->prepare('SELECT owner_user_id, is_default FROM categories WHERE public_id = :pub LIMIT 1');
            $stmt->execute(['pub' => $pubId]);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId)) {
                return $this->rejected($idx, $opId, 'personal_category', $pubId, 'FORBIDDEN_ENTITY', 'Category is not owned by this user.');
            }
            if ($existing !== false && (int) $existing['is_default'] === 1) {
                return $this->rejected($idx, $opId, 'personal_category', $pubId, 'FORBIDDEN_ENTITY', 'Default category cannot be modified via sync.');
            }

            if ($operation === 'delete') {
                if ($existing === false) {
                    return $this->applied($idx, $opId, 'personal_category', $pubId, 0);
                }
                $this->personalVocabularyService->deleteCategory($userId, $pubId);
                return $this->applied($idx, $opId, 'personal_category', $pubId, 1);
            }

            $name = Validator::requiredString($payload, 'name', 1, 160);
            $sortOrder = array_key_exists('sortOrder', $payload) && is_numeric($payload['sortOrder'])
                ? (int) $payload['sortOrder']
                : 100;

            if ($existing !== false) {
                $this->personalVocabularyService->updateCategory($userId, $pubId, $name, $sortOrder);
            } else {
                $this->personalVocabularyService->createCategory($userId, $name, $pubId, $sortOrder);
            }
            return $this->applied($idx, $opId, 'personal_category', $pubId, 1);
        } catch (ApiException $e) {
            return $this->rejected($idx, $opId, 'personal_category', $entityId, $e->errorCode, $e->getMessage());
        }
    }

    /**
     * Syncs per-user Priority / Focus Pool membership for any accessible concept.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyFocusConcept(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? $entityId), 'conceptId');
        $conceptInternalId = $this->resolveAccessibleConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return $this->rejected($idx, $opId, 'focus_concept', $conceptPubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $this->pdo->prepare(
            'SELECT * FROM user_focus_concepts WHERE user_id = :uid AND concept_id = :cid LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;
        $isFocused = ($operation !== 'delete') && (!array_key_exists('isFocused', $payload) || !empty($payload['isFocused']));

        if (!$isFocused) {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'focus_concept', $conceptPubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, $this->formatFocusConcept($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existingClientUpdatedAt > 0 && $clientUpdatedAt > 0 && $clientUpdatedAt < $existingClientUpdatedAt) {
                return $this->conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, $this->formatFocusConcept($existing));
            }
            $newVersion = $expectedVer + 1;
            $this->pdo->prepare(
                'UPDATE user_focus_concepts SET deleted_at = :now, version = :ver, client_updated_at = :cuat, updated_at = :now2
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'now' => $now,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now2' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
            $this->appendChangeLog($userId, 'focus_concept', $conceptPubId, 'delete', [
                'id' => (string) $existing['public_id'],
                'conceptId' => $conceptPubId,
                'isFocused' => false,
                'deleted' => true,
                'clientUpdatedAt' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'version' => $newVersion,
            ], $newVersion, $now);
            return $this->applied($idx, $opId, 'focus_concept', $conceptPubId, $newVersion);
        }

        $priority = isset($payload['priority']) ? min(5, max(1, (int) $payload['priority'])) : 1;
        $note = isset($payload['note']) && is_string($payload['note']) && trim($payload['note']) !== ''
            ? mb_substr(trim($payload['note']), 0, 250, 'UTF-8')
            : null;
        $pubId = isset($payload['id']) && is_string($payload['id']) && Uuid::isValid(trim($payload['id']))
            ? strtolower(trim($payload['id']))
            : $conceptPubId;

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, $this->formatFocusConcept($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existingClientUpdatedAt > 0 && $clientUpdatedAt > 0 && $clientUpdatedAt < $existingClientUpdatedAt) {
                return $this->conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, $this->formatFocusConcept($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $this->pdo->prepare(
                'UPDATE user_focus_concepts
                 SET priority = :prio, note = :note, version = :ver, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'prio' => $priority,
                'note' => $note,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $this->pdo->prepare(
                'INSERT INTO user_focus_concepts
                    (public_id, user_id, concept_id, concept_public_id, priority, note, version, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :prio, :note, 1, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'prio' => $priority,
                'note' => $note,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'conceptId' => $conceptPubId,
            'isFocused' => true,
            'priority' => $priority,
            'note' => $note,
            'version' => $newVersion,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        $this->appendChangeLog($userId, 'focus_concept', $conceptPubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'focus_concept', $conceptPubId, $newVersion);
    }

    /**
     * Syncs per-user directed or symmetric personal concept relations.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function applyPersonalRelation(
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');

        $stmt = $this->pdo->prepare(
            'SELECT * FROM concept_relations WHERE public_id = :pub LIMIT 1'
        );
        $stmt->execute(['pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId)) {
            return $this->rejected($idx, $opId, 'personal_relation', $pubId, 'FORBIDDEN_ENTITY', 'Relation is not owned by this user.');
        }

        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;

        if ($operation === 'delete') {
            if ($existing === false) {
                return $this->applied($idx, $opId, 'personal_relation', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'personal_relation', $pubId, $expectedVer, $this->formatPersonalRelation($existing));
            }
            $newVersion = $expectedVer + 1;
            $this->pdo->prepare(
                'UPDATE concept_relations SET deleted_at = :now, version = :ver, client_updated_at = :cuat, updated_at = :now2
                 WHERE id = :id AND owner_user_id = :uid'
            )->execute([
                'now' => $now,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, (int) $existing['client_updated_at']),
                'now2' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
            $this->appendChangeLog($userId, 'personal_relation', $pubId, 'delete', [
                'id' => $pubId,
                'sourceConceptId' => (string) $existing['source_concept_public_id'],
                'targetConceptId' => (string) $existing['target_concept_public_id'],
                'relationType' => (string) $existing['relation_type'],
                'deleted' => true,
            ], $newVersion, $now);
            return $this->applied($idx, $opId, 'personal_relation', $pubId, $newVersion);
        }

        $srcPubId = Validator::requiredUuid((string) ($payload['sourceConceptId'] ?? ''), 'payload.sourceConceptId');
        $tgtPubId = Validator::requiredUuid((string) ($payload['targetConceptId'] ?? ''), 'payload.targetConceptId');
        if ($srcPubId === $tgtPubId) {
            return $this->rejected($idx, $opId, 'personal_relation', $pubId, 'VALIDATION_ERROR', 'Self-referential relation is not allowed.');
        }
        $relationType = Validator::requiredEnum($payload, 'relationType', self::ALLOWED_RELATION_TYPES);
        $isBidirectional = !empty($payload['isBidirectional']) ? 1 : 0;
        $confidence = isset($payload['confidence']) ? max(0.0, min(1.0, (float) $payload['confidence'])) : 1.0;
        $note = isset($payload['note']) && is_string($payload['note']) && trim($payload['note']) !== ''
            ? mb_substr(trim($payload['note']), 0, 250, 'UTF-8')
            : null;

        $srcInternalId = $this->resolveAccessibleConceptId($userId, $srcPubId);
        $tgtInternalId = $this->resolveAccessibleConceptId($userId, $tgtPubId);
        if ($srcInternalId === null || $tgtInternalId === null) {
            return $this->rejected($idx, $opId, 'personal_relation', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $canon = \Yadin\Support\BilingualCatalogHelper::canonicalizeRelationEndpoints(
            $srcInternalId,
            $srcPubId,
            $tgtInternalId,
            $tgtPubId,
            $relationType,
            $isBidirectional
        );
        $effSrcId = $canon['sourceId'];
        $effSrcPub = $canon['sourcePubId'];
        $effTgtId = $canon['targetId'];
        $effTgtPub = $canon['targetPubId'];
        $isBidirectional = $canon['isBidirectional'];

        if ($existing === false) {
            $edgeStmt = $this->pdo->prepare(
                'SELECT * FROM concept_relations
                 WHERE owner_user_id = :uid AND relation_type = :rtype
                   AND ((source_concept_id = :sid AND target_concept_id = :tid)
                        OR (:is_sym = 1 AND source_concept_id = :tid2 AND target_concept_id = :sid2))
                 LIMIT 1'
            );
            $edgeStmt->execute([
                'uid' => $userId,
                'rtype' => $relationType,
                'sid' => $effSrcId,
                'tid' => $effTgtId,
                'is_sym' => \Yadin\Support\BilingualCatalogHelper::isSymmetricRelationType($relationType) ? 1 : 0,
                'tid2' => $effTgtId,
                'sid2' => $effSrcId,
            ]);
            $existing = $edgeStmt->fetch(PDO::FETCH_ASSOC);
        }

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return $this->conflict($idx, $opId, 'personal_relation', (string) $existing['public_id'], $expectedVer, $this->formatPersonalRelation($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $this->pdo->prepare(
                'UPDATE concept_relations
                 SET source_concept_id = :sid, source_concept_public_id = :spub,
                     target_concept_id = :tid, target_concept_public_id = :tpub,
                     is_bidirectional = :bi, confidence = :conf, note = :note, version = :ver, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND owner_user_id = :uid'
            )->execute([
                'sid' => $effSrcId,
                'spub' => $effSrcPub,
                'tid' => $effTgtId,
                'tpub' => $effTgtPub,
                'bi' => $isBidirectional,
                'conf' => $confidence,
                'note' => $note,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, (int) $existing['client_updated_at']),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $this->pdo->prepare(
                'INSERT INTO concept_relations
                    (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id,
                     relation_type, is_bidirectional, confidence, source, note, version, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :sid, :spub, :tid, :tpub, :rtype, :bi, :conf, :src, :note, 1, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'sid' => $effSrcId,
                'spub' => $effSrcPub,
                'tid' => $effTgtId,
                'tpub' => $effTgtPub,
                'rtype' => $relationType,
                'bi' => $isBidirectional,
                'conf' => $confidence,
                'src' => 'USER',
                'note' => $note,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'sourceConceptId' => $effSrcPub,
            'targetConceptId' => $effTgtPub,
            'relationType' => $relationType,
            'isBidirectional' => $isBidirectional === 1,
            'confidence' => $confidence,
            'source' => 'USER',
            'note' => $note,
            'version' => $newVersion,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        $this->appendChangeLog($userId, 'personal_relation', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return $this->applied($idx, $opId, 'personal_relation', $effectivePubId, $newVersion);
    }

    /**
     * Resolves a concept UUID only if it is global (owner_user_id IS NULL) or owned by $userId.
     */
    private function resolveAccessibleConceptId(int $userId, string $conceptPubId): ?int
    {
        $cacheKey = $userId . ':' . strtolower($conceptPubId);
        if ($this->inPushBatch && array_key_exists($cacheKey, $this->conceptIdCache)) {
            return $this->conceptIdCache[$cacheKey];
        }
        $stmt = $this->pdo->prepare(
            'SELECT id FROM concepts
             WHERE public_id = :pub AND (owner_user_id IS NULL OR owner_user_id = :uid)
             LIMIT 1'
        );
        $stmt->execute(['pub' => $conceptPubId, 'uid' => $userId]);
        $id = $stmt->fetchColumn();
        $resolved = $id === false ? null : (int) $id;
        if ($this->inPushBatch) {
            $this->conceptIdCache[$cacheKey] = $resolved;
        }
        return $resolved;
    }

    /**
     * @param array<string, mixed> $result
     */
    private function cachePrefetchedOp(
        string $opId,
        string $entityType,
        string $entityId,
        string $status,
        array $result
    ): void {
        if (!$this->inPushBatch) {
            return;
        }
        $allowedStatuses = ['applied', 'duplicate', 'conflict', 'rejected'];
        $safeStatus = in_array($status, $allowedStatuses, true) ? $status : 'rejected';
        $this->prefetchedOps[strtolower($opId)] = [
            'entity_type' => substr($entityType, 0, 64),
            'entity_id' => substr($entityId, 0, 64),
            'status' => $safeStatus,
            'result_json' => $safeStatus === 'applied'
                ? null
                : json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ];
    }

    private function purgeSessionItems(int $userId, int $sessionInternalId): void
    {
        $itemStmt = $this->pdo->prepare(
            'SELECT public_id FROM user_review_session_items WHERE user_id = :uid AND session_id = :sid'
        );
        $itemStmt->execute(['uid' => $userId, 'sid' => $sessionInternalId]);
        $pubIds = $itemStmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
        if ($pubIds === []) {
            return;
        }
        foreach (array_chunk($pubIds, 200) as $chunk) {
            $placeholders = implode(', ', array_fill(0, count($chunk), '?'));
            $delLog = $this->pdo->prepare(
                "DELETE FROM sync_change_log WHERE user_id = ? AND entity_type = 'review_session_item' AND entity_id IN ({$placeholders})"
            );
            $delLog->execute(array_merge([$userId], array_map('strval', $chunk)));
        }
        $this->pdo->prepare(
            'DELETE FROM user_review_session_items WHERE user_id = :uid AND session_id = :sid'
        )->execute(['uid' => $userId, 'sid' => $sessionInternalId]);
    }

    /**
     * Stores only the latest snapshot per mutable entity in sync_change_log (with a fresh monotonic seq),
     * while preserving append-only semantics for review_history.
     *
     * @param array<string, mixed> $payload
     */
    private function appendChangeLog(
        int $userId,
        string $entityType,
        string $entityId,
        string $operation,
        array $payload,
        int $version,
        string $now
    ): void {
        if ($entityType === 'review_history' && isset($payload['optionsJson'])) {
            unset($payload['optionsJson']);
        }

        if ($entityType !== 'review_history') {
            $this->pdo->prepare(
                'DELETE FROM sync_change_log
                 WHERE user_id = :uid AND entity_type = :etype AND entity_id = :eid'
            )->execute([
                'uid' => $userId,
                'etype' => $entityType,
                'eid' => $entityId,
            ]);
        }

        $this->pdo->prepare(
            'INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
             VALUES (:uid, :etype, :eid, :op, :payload, :ver, :now)'
        )->execute([
            'uid' => $userId,
            'etype' => $entityType,
            'eid' => $entityId,
            'op' => $operation,
            'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'ver' => $version,
            'now' => $now,
        ]);
    }

    /**
     * @param array<string, mixed> $result
     */
    private function recordOperation(
        int $userId,
        ?int $deviceId,
        string $opId,
        string $entityType,
        string $entityId,
        string $operation,
        string $status,
        array $result,
        string $now
    ): void {
        $allowedStatuses = ['applied', 'duplicate', 'conflict', 'rejected'];
        $safeStatus = in_array($status, $allowedStatuses, true) ? $status : 'rejected';
        $resultJson = $safeStatus === 'applied'
            ? null
            : json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

        $this->pdo->prepare(
            'INSERT INTO sync_operations (user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json, created_at)
             VALUES (:uid, :did, :opid, :etype, :eid, :op, :status, :rjson, :now)'
        )->execute([
            'uid' => $userId,
            'did' => $deviceId,
            'opid' => $opId,
            'etype' => substr($entityType, 0, 64),
            'eid' => substr($entityId, 0, 64),
            'op' => substr($operation, 0, 32),
            'status' => $safeStatus,
            'rjson' => $resultJson,
            'now' => $now,
        ]);
    }

    /**
     * @return array<string, mixed>
     */
    private function applied(int $idx, string $opId, string $entityType, string $entityId, int $version): array
    {
        return [
            'index' => $idx,
            'operationId' => $opId,
            'entityType' => $entityType,
            'entityId' => $entityId,
            'status' => 'applied',
            'version' => $version,
        ];
    }

    /**
     * @param array<string, mixed>|null $serverRecord
     * @return array<string, mixed>
     */
    private function conflict(
        int $idx,
        string $opId,
        string $entityType,
        string $entityId,
        int $serverVersion,
        ?array $serverRecord
    ): array {
        return [
            'index' => $idx,
            'operationId' => $opId,
            'entityType' => $entityType,
            'entityId' => $entityId,
            'status' => 'conflict',
            'code' => 'VERSION_CONFLICT',
            'serverVersion' => $serverVersion,
            'serverRecord' => $serverRecord,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function rejected(int $idx, string $opId, string $entityType, string $entityId, string $code, string $message): array
    {
        return [
            'index' => $idx,
            'operationId' => $opId,
            'entityType' => $entityType,
            'entityId' => $entityId,
            'status' => 'rejected',
            'code' => $code,
            'message' => $message,
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatLearningState(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'conceptId' => (string) $row['concept_public_id'],
            'direction' => (string) $row['direction'],
            'stage' => (string) $row['stage'],
            'nextReviewDay' => $row['next_review_day'] !== null ? (string) $row['next_review_day'] : null,
            'lastReviewedDay' => $row['last_reviewed_day'] !== null ? (string) $row['last_reviewed_day'] : null,
            'sm2Repetitions' => (int) $row['sm2_repetitions'],
            'sm2EasinessFactor' => (float) $row['sm2_easiness_factor'],
            'sm2IntervalDays' => (int) $row['sm2_interval_days'],
            'fsrsStability' => (float) $row['fsrs_stability'],
            'fsrsDifficulty' => (float) $row['fsrs_difficulty'],
            'fsrsReps' => (int) $row['fsrs_reps'],
            'fsrsLapses' => (int) $row['fsrs_lapses'],
            'fsrsState' => (int) $row['fsrs_state'],
            'version' => (int) $row['version'],
            'clientCreatedAt' => (int) $row['client_created_at'],
            'clientUpdatedAt' => (int) $row['client_updated_at'],
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatDifficultyState(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'conceptId' => (string) $row['concept_public_id'],
            'direction' => (string) $row['direction'],
            'currentDifficulty' => (string) $row['current_difficulty'],
            'consecutiveCorrect' => (int) $row['consecutive_correct'],
            'consecutiveWrong' => (int) $row['consecutive_wrong'],
            'hasReachedVeryHard' => ((int) $row['has_reached_very_hard']) === 1,
            'version' => (int) $row['version'],
            'clientUpdatedAt' => (int) $row['client_updated_at'],
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatReviewSession(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'startedAt' => (int) $row['started_at'],
            'endedAt' => $row['ended_at'] !== null ? (int) $row['ended_at'] : null,
            'reviewType' => (string) $row['review_type'],
            'mode' => (string) $row['mode'],
            'direction' => (string) $row['direction'],
            'quizLevel' => $row['quiz_level'] !== null ? (string) $row['quiz_level'] : null,
            'status' => (string) $row['status'],
            'currentPosition' => (int) $row['current_position'],
            'totalItems' => (int) $row['total_items'],
            'version' => (int) $row['version'],
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatFocusConcept(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'conceptId' => (string) $row['concept_public_id'],
            'isFocused' => $row['deleted_at'] === null,
            'priority' => (int) $row['priority'],
            'note' => $row['note'] !== null ? (string) $row['note'] : null,
            'version' => (int) $row['version'],
            'clientUpdatedAt' => (int) $row['client_updated_at'],
        ];
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatPersonalRelation(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'sourceConceptId' => (string) $row['source_concept_public_id'],
            'targetConceptId' => (string) $row['target_concept_public_id'],
            'relationType' => (string) $row['relation_type'],
            'isBidirectional' => ((int) $row['is_bidirectional']) === 1,
            'confidence' => (float) $row['confidence'],
            'source' => (string) $row['source'],
            'note' => $row['note'] !== null ? (string) $row['note'] : null,
            'version' => (int) $row['version'],
            'clientUpdatedAt' => (int) $row['client_updated_at'],
        ];
    }
}

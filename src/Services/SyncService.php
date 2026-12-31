<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\Uuid;
use Yadin\Support\V5CutoverConfig;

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
    private ?bool $hasHistoryQuotaColumns = null;
    private ?bool $hasAggregateTables = null;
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
        $bounds = SyncPayloadFormatters::detectPullCursorExpiration($this->pdo, $userId, $cursor);
        $cursorExpired = $bounds['cursorExpired'];

        $response = [
            'changes' => $changes,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
            'cursorExpired' => $cursorExpired,
            'cursorExpiredReason' => $bounds['cursorExpiredReason'],
            'earliestAvailableCursor' => $bounds['earliestAvailableCursor'],
            'latestCursor' => $bounds['latestCursor'],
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
            $batchResult = SyncPushBatchHelper::executeOperations(
                $this->pdo,
                $userId,
                $deviceId,
                $operations,
                self::FORBIDDEN_GLOBAL_TYPES,
                $now,
                fn(int $idx, string $opIdRaw, string $entityType, string $entityId, string $operation, ?int $baseVersion, array $payload): array =>
                    $this->dispatchOperation($userId, $deviceId, $idx, $opIdRaw, $entityType, $entityId, $operation, $baseVersion, $payload, $now),
                $this->cachePrefetchedOp(...),
                function (): void {
                    $this->conceptIdCache = [];
                }
            );
            $this->prefetchedOps = $batchResult['prefetchedOps'];
            $results = $batchResult['results'];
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
        SyncPayloadFormatters::pruneExpiredOperations($this->pdo, $userId);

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

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function dispatchOperation(
        int $userId,
        ?int $deviceId,
        int $idx,
        string $opIdRaw,
        string $entityType,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        return match ($entityType) {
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
        return SyncUserCardStateHelper::readUserCardStateMap($this->pdo, $this->userCardStateHasPromptColumns(), $userId);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyLearningState(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncReviewApplierHelper::applyLearningState(
            $this->pdo, $this->resolveAccessibleConceptId(...), $this->dualWriteSoftDeleteUserCardState(...), $this->dualWriteUserCardStateFromLearning(...),
            $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now
        );
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyDifficultyState(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncReviewApplierHelper::applyDifficultyState(
            $this->pdo, $this->resolveAccessibleConceptId(...), $this->dualWriteSoftDeleteUserCardState(...), $this->dualWriteUserCardStateFromDifficulty(...),
            $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now
        );
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyReviewSession(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncReviewApplierHelper::applyReviewSession($this->pdo, $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyReviewSessionItem(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncReviewApplierHelper::applyReviewSessionItem($this->pdo, $this->resolveAccessibleConceptId(...), $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyReviewHistory(int $userId, int $idx, string $opId, string $entityId, string $operation, array $payload, string $now, ?int $deviceId = null): array
    {
        return SyncReviewApplierHelper::applyReviewHistory(
            $this->pdo, $this->resolveAccessibleConceptId(...), $this->recordReviewAggregate(...), $this->recordUserCardStateAttempt(...),
            $this->historyHasQuotaColumns(), $userId, $idx, $opId, $entityId, $operation, $payload, $now, $deviceId
        );
    }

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
     * @return array{direction: string, promptLanguage: string, targetLanguage: string}
     */
    private function resolveLanguagePair(
        string $rawDirection,
        ?string $rawPromptLang = null,
        ?string $rawTargetLang = null,
        ?string $conceptLanguage = null
    ): array {
        return SyncPayloadFormatters::resolveLanguagePair($rawDirection, $rawPromptLang, $rawTargetLang, $conceptLanguage);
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

    private function dualWriteUserCardStateFromLearning(
        int $userId, int $conceptInternalId, string $conceptPubId, string $fallbackPubId, string $direction,
        string $stage, ?string $nextReviewDay, ?string $lastReviewedDay, int $sm2Reps, float $sm2Ef, int $sm2Interval,
        float $fsrsStability, float $fsrsDifficulty, int $fsrsReps, int $fsrsLapses, int $fsrsState, int $clientUpdatedAt, string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        SyncUserCardStateHelper::dualWriteUserCardStateFromLearning(
            $this->pdo, $this->userCardStateHasPromptColumns(), $this->lookupConceptLanguage($conceptInternalId),
            $userId, $conceptInternalId, $conceptPubId, $fallbackPubId, $direction, $stage, $nextReviewDay,
            $lastReviewedDay, $sm2Reps, $sm2Ef, $sm2Interval, $fsrsStability, $fsrsDifficulty, $fsrsReps,
            $fsrsLapses, $fsrsState, $clientUpdatedAt, $now
        );
    }

    private function dualWriteUserCardStateFromDifficulty(
        int $userId, int $conceptInternalId, string $conceptPubId, string $fallbackPubId, string $direction,
        string $currentDifficulty, int $consecutiveCorrect, int $consecutiveWrong, int $hasReachedVeryHard, int $clientUpdatedAt, string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        SyncUserCardStateHelper::dualWriteUserCardStateFromDifficulty(
            $this->pdo, $this->userCardStateHasPromptColumns(), $this->lookupConceptLanguage($conceptInternalId),
            $userId, $conceptInternalId, $conceptPubId, $fallbackPubId, $direction, $currentDifficulty,
            $consecutiveCorrect, $consecutiveWrong, $hasReachedVeryHard, $clientUpdatedAt, $now
        );
    }

    /**
     * Propagates soft deletes from legacy state tables into user_card_state during Dual-Write.
     */
    private function dualWriteSoftDeleteUserCardState(int $userId, int $conceptInternalId, string $direction, string $now): void
    {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        SyncUserCardStateHelper::dualWriteSoftDeleteUserCardState(
            $this->pdo, $this->userCardStateHasPromptColumns(), $this->lookupConceptLanguage($conceptInternalId),
            $userId, $conceptInternalId, $direction, $now
        );
    }

    private function recordUserCardStateAttempt(
        int $userId, int $conceptInternalId, string $conceptPubId, string $direction,
        int $isCorrect, int $reviewedAt, int $deviceId, string $now
    ): void {
        if (!$this->userCardStateTableExists()) {
            return;
        }
        SyncUserCardStateHelper::recordUserCardStateAttempt(
            $this->pdo, $this->userCardStateHasPromptColumns(), $this->lookupConceptLanguage($conceptInternalId),
            $userId, $conceptInternalId, $conceptPubId, $direction, $isCorrect, $reviewedAt, $deviceId, $now
        );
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
        $f = SyncUserCardStateApplierHelper::normalizeFields($payload);
        $direction = $f['direction'];
        $stage = $f['stage'];
        $difficulty = $f['difficulty'];
        $nextReviewDay = $f['nextReviewDay'];
        $lastReviewedDay = $f['lastReviewedDay'];
        $sm2Reps = $f['sm2Reps'];
        $sm2Ef = $f['sm2Ef'];
        $sm2Int = $f['sm2Int'];
        $fsrsStab = $f['fsrsStab'];
        $fsrsDiff = $f['fsrsDiff'];
        $fsrsReps = $f['fsrsReps'];
        $fsrsLapses = $f['fsrsLapses'];
        $fsrsState = $f['fsrsState'];
        $cc = $f['cc'];
        $cw = $f['cw'];
        $vh = $f['vh'];
        $clientUpdatedAt = $f['clientUpdatedAt'];
        $attemptAt = $f['attemptAt'];
        $rawPromptLang = is_string($payload['promptLanguage'] ?? null) ? $payload['promptLanguage'] : null;
        $rawTargetLang = is_string($payload['targetLanguage'] ?? null) ? $payload['targetLanguage'] : null;
        $pair = $this->resolveLanguagePair($direction, $rawPromptLang, $rawTargetLang, $this->lookupConceptLanguage($conceptInternalId));
        $promptLang = $pair['promptLanguage'];
        $targetLang = $pair['targetLanguage'];
        if ($promptLang === $targetLang) {
            return $this->rejected($idx, $opId, 'user_card_state', $entityId, 'VALIDATION_ERROR', 'promptLanguage and targetLanguage must be distinct.');
        }
        $devId = $deviceId ?? 0;

        $hasPromptCols = $this->userCardStateHasPromptColumns();
        $existing = SyncUserCardStateApplierHelper::fetchExistingRow(
            $this->pdo,
            $hasPromptCols,
            $userId,
            $conceptInternalId,
            $direction,
            $targetLang
        );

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

            $existingDeletedAt = $existing['deleted_at'] ?? null;
            $allowResurrect = $existingDeletedAt === null
                || $attemptAt > $prevAt
                || $clientUpdatedAt > (int) $existing['client_updated_at'];
            $acceptSchedule = $allowResurrect && (($attemptAt > $prevAt) || ($attemptAt === $prevAt && $devId >= $prevDev) || $prevAt === 0);
            if ($acceptSchedule) {
                $newRev = ((int) $existing['rev']) + 1;
                SyncUserCardStateApplierHelper::updateScheduledRow(
                    $this->pdo, $userId, (int) $existing['id'], $f, $effectiveVh, $devId, $newRev, $effectiveClientUpdatedAt, $now
                );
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
                $record = SyncUserCardStateHelper::formatExistingChangeRecord(
                    $existing, $effectivePubId, $conceptPubId, $promptLang, $direction,
                    $effectiveVh, $totalReviews, $totalCorrect, $lapses, $prevAt, $prevDev, $newRev, $effectiveClientUpdatedAt
                );
                $this->appendChangeLog($userId, 'user_card_state', $effectivePubId, 'upsert', $record, $newRev, $now);
            } else {
                $newRev = (int) $existing['rev'];
            }
        } else {
            $effectivePubId = SyncUserCardStateApplierHelper::insertNewRow(
                $this->pdo, $hasPromptCols, $userId, $conceptInternalId, $conceptPubId, $entityId,
                $promptLang, $targetLang, $f, $devId, $now
            );
            $newRev = 1;
            $record = [
                'id' => $effectivePubId, 'conceptId' => $conceptPubId, 'promptEntryId' => $conceptPubId,
                'promptLanguage' => $promptLang, 'direction' => $direction, 'targetLanguage' => $targetLang,
                'stage' => $stage, 'nextReviewDay' => $nextReviewDay, 'lastReviewedDay' => $lastReviewedDay,
                'sm2Repetitions' => $sm2Reps, 'sm2EasinessFactor' => $sm2Ef, 'sm2IntervalDays' => $sm2Int,
                'fsrsStability' => $fsrsStab, 'fsrsDifficulty' => $fsrsDiff, 'fsrsReps' => $fsrsReps,
                'fsrsLapses' => $fsrsLapses, 'fsrsState' => $fsrsState, 'difficulty' => $difficulty,
                'difficultyConsecutiveCorrect' => $cc, 'difficultyConsecutiveWrong' => $cw,
                'hasReachedVeryHard' => $vh === 1, 'totalReviews' => 0, 'totalCorrect' => 0,
                'lapses' => $fsrsLapses, 'lastAttemptAt' => $attemptAt, 'lastDeviceId' => $devId,
                'rev' => $newRev, 'clientUpdatedAt' => $clientUpdatedAt,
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
        int $userId, ?int $deviceId, string $attemptId, int $reviewedAt, string $reviewedDay,
        string $direction, int $isCorrect, string $mode, ?string $quotaDay, ?string $entitlementTier, string $now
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

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyAchievement(int $userId, int $idx, string $opId, string $entityId, string $operation, array $payload, string $now): array
    {
        return SyncPersonalApplierHelper::applyAchievement($this->pdo, $userId, $idx, $opId, $entityId, $operation, $payload, $now);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyUserSetting(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncPersonalApplierHelper::applyUserSetting($this->pdo, $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyPersonalConcept(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload): array
    {
        return SyncPersonalApplierHelper::applyPersonalConcept($this->pdo, $this->personalVocabularyService, $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyPersonalCategory(int $userId, int $idx, string $opId, string $entityId, string $operation, array $payload): array
    {
        return SyncPersonalApplierHelper::applyPersonalCategory($this->pdo, $this->personalVocabularyService, $userId, $idx, $opId, $entityId, $operation, $payload);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyFocusConcept(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncPersonalApplierHelper::applyFocusConcept($this->pdo, $this->resolveAccessibleConceptId(...), $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now);
    }

    /** @param array<string, mixed> $payload @return array<string, mixed> */
    private function applyPersonalRelation(int $userId, int $idx, string $opId, string $entityId, string $operation, ?int $baseVersion, array $payload, string $now): array
    {
        return SyncPersonalApplierHelper::applyPersonalRelation($this->pdo, $this->resolveAccessibleConceptId(...), $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now);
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
        $stmt = $this->pdo->prepare('SELECT id FROM concepts WHERE public_id = :pub AND (owner_user_id IS NULL OR owner_user_id = :uid) LIMIT 1');
        $stmt->execute(['pub' => $conceptPubId, 'uid' => $userId]);
        $id = $stmt->fetchColumn();
        $resolved = $id === false ? null : (int) $id;
        if ($this->inPushBatch) {
            $this->conceptIdCache[$cacheKey] = $resolved;
        }
        return $resolved;
    }

    /** @param array<string, mixed> $result */
    private function cachePrefetchedOp(string $opId, string $entityType, string $entityId, string $status, array $result): void
    {
        if (!$this->inPushBatch) {
            return;
        }
        $allowedStatuses = ['applied', 'duplicate', 'conflict', 'rejected'];
        $safeStatus = in_array($status, $allowedStatuses, true) ? $status : 'rejected';
        $this->prefetchedOps[strtolower($opId)] = [
            'entity_type' => substr($entityType, 0, 64),
            'entity_id' => substr($entityId, 0, 64),
            'status' => $safeStatus,
            'result_json' => $safeStatus === 'applied' ? null : json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ];
    }

    /** @param array<string, mixed> $payload */
    private function appendChangeLog(int $userId, string $entityType, string $entityId, string $operation, array $payload, int $version, string $now): void
    {
        SyncPayloadFormatters::appendChangeLog($this->pdo, $userId, $entityType, $entityId, $operation, $payload, $version, $now);
    }

    /** @param array<string, mixed> $result */
    private function recordOperation(int $userId, ?int $deviceId, string $opId, string $entityType, string $entityId, string $operation, string $status, array $result, string $now): void
    {
        SyncPayloadFormatters::recordOperation($this->pdo, $userId, $deviceId, $opId, $entityType, $entityId, $operation, $status, $result, $now);
    }

    /** @return array<string, mixed> */
    private function applied(int $idx, string $opId, string $entityType, string $entityId, int $version): array
    {
        return SyncPayloadFormatters::applied($idx, $opId, $entityType, $entityId, $version);
    }

    /** @return array<string, mixed> */
    private function rejected(int $idx, string $opId, string $entityType, string $entityId, string $code, string $message): array
    {
        return SyncPayloadFormatters::rejected($idx, $opId, $entityType, $entityId, $code, $message);
    }
}

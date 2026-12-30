<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

/**
 * Pure payload formatters, sync response builders, language-pair resolver,
 * session-item purger, and sync_change_log / sync_operations writers extracted from SyncService.
 */
final class SyncPayloadFormatters
{
    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];

    /**
     * @return array{direction: string, promptLanguage: string, targetLanguage: string}
     */
    public static function resolveLanguagePair(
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
            $promptLang = $legacyPair[0];
            $targetLang = $legacyPair[1];
        }

        return [
            'direction' => $dir,
            'promptLanguage' => $promptLang,
            'targetLanguage' => $targetLang,
        ];
    }

    public static function purgeSessionItems(PDO $pdo, int $userId, int $sessionInternalId): void
    {
        $itemStmt = $pdo->prepare(
            'SELECT public_id FROM user_review_session_items WHERE user_id = :uid AND session_id = :sid'
        );
        $itemStmt->execute(['uid' => $userId, 'sid' => $sessionInternalId]);
        $pubIds = $itemStmt->fetchAll(PDO::FETCH_COLUMN) ?: [];
        if ($pubIds === []) {
            return;
        }
        foreach (array_chunk($pubIds, 200) as $chunk) {
            $placeholders = implode(', ', array_fill(0, count($chunk), '?'));
            $delLog = $pdo->prepare(
                "DELETE FROM sync_change_log WHERE user_id = ? AND entity_type = 'review_session_item' AND entity_id IN ({$placeholders})"
            );
            $delLog->execute(array_merge([$userId], array_map('strval', $chunk)));
        }
        $pdo->prepare(
            'DELETE FROM user_review_session_items WHERE user_id = :uid AND session_id = :sid'
        )->execute(['uid' => $userId, 'sid' => $sessionInternalId]);
    }

    /**
     * @param array<string, mixed> $payload
     */
    public static function appendChangeLog(
        PDO $pdo,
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
            $pdo->prepare(
                'DELETE FROM sync_change_log
                 WHERE user_id = :uid AND entity_type = :etype AND entity_id = :eid'
            )->execute([
                'uid' => $userId,
                'etype' => $entityType,
                'eid' => $entityId,
            ]);
        }

        $pdo->prepare(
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
    public static function recordOperation(
        PDO $pdo,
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

        $pdo->prepare(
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
     * Detects expired pull cursors without false positives from in-place mutable entity deduplication.
     *
     * @return array{cursorExpired: bool, cursorExpiredReason: ?string, earliestAvailableCursor: string, latestCursor: string}
     */
    public static function detectPullCursorExpiration(PDO $pdo, int $userId, int $cursor): array
    {
        $cursorExpired = false;
        $cursorExpiredReason = null;
        $earliestAvailableCursor = '0';
        $latestCursor = '0';
        try {
            $boundsStmt = $pdo->prepare(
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
                $histLogStmt = $pdo->prepare(
                    "SELECT COUNT(*) AS cnt, MIN(seq) AS oldest_seq
                     FROM sync_change_log
                     WHERE user_id = :uid AND entity_type = 'review_history'"
                );
                $histLogStmt->execute(['uid' => $userId]);
                $histLog = $histLogStmt->fetch(PDO::FETCH_ASSOC) ?: [];
                $logHistoryCount = (int) ($histLog['cnt'] ?? 0);
                $oldestHistorySeq = $histLog['oldest_seq'] !== null ? (int) $histLog['oldest_seq'] : null;

                $histTotalStmt = $pdo->prepare('SELECT COUNT(*) FROM user_review_history WHERE user_id = :uid');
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
                            $cursorTsStmt = $pdo->prepare(
                                'SELECT MAX(created_at) FROM sync_change_log WHERE user_id = :uid AND seq <= :cursor'
                            );
                            $cursorTsStmt->execute(['uid' => $userId, 'cursor' => $cursor]);
                            $cursorTs = $cursorTsStmt->fetchColumn();

                            $histTsStmt = $pdo->prepare(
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

        return [
            'cursorExpired' => $cursorExpired,
            'cursorExpiredReason' => $cursorExpiredReason,
            'earliestAvailableCursor' => $earliestAvailableCursor,
            'latestCursor' => $latestCursor,
        ];
    }

    /**
     * Prefetches existing idempotency records in batches to eliminate per-op SELECT N+1 round-trips (ACT-03).
     *
     * @param list<mixed> $operations
     * @return array<string, array{entity_type: string, entity_id: string, status: string, result_json: ?string}>
     */
    public static function prefetchOperations(PDO $pdo, int $userId, array $operations): array
    {
        $validOpIds = [];
        foreach ($operations as $rawOp) {
            if (!is_array($rawOp)) {
                continue;
            }
            $candidateId = is_string($rawOp['operationId'] ?? null) ? strtolower(trim($rawOp['operationId'])) : '';
            if (\Yadin\Support\Uuid::isValid($candidateId)) {
                $validOpIds[$candidateId] = $candidateId;
            }
        }
        $prefetched = [];
        if ($validOpIds !== []) {
            foreach (array_chunk(array_values($validOpIds), 100) as $idChunk) {
                $placeholders = implode(', ', array_fill(0, count($idChunk), '?'));
                $dupStmt = $pdo->prepare(
                    "SELECT operation_id, entity_type, entity_id, status, result_json
                     FROM sync_operations
                     WHERE user_id = ? AND operation_id IN ({$placeholders})"
                );
                $dupStmt->execute(array_merge([$userId], $idChunk));
                foreach ($dupStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $dupRow) {
                    $key = strtolower((string) ($dupRow['operation_id'] ?? ''));
                    if ($key !== '') {
                        $prefetched[$key] = [
                            'entity_type' => (string) ($dupRow['entity_type'] ?? ''),
                            'entity_id' => (string) ($dupRow['entity_id'] ?? ''),
                            'status' => (string) ($dupRow['status'] ?? ''),
                            'result_json' => is_string($dupRow['result_json'] ?? null) ? $dupRow['result_json'] : null,
                        ];
                    }
                }
            }
        }
        return $prefetched;
    }

    /**
     * Automatically prunes expired short-lived idempotency cache (> 48h).
     */
    public static function pruneExpiredOperations(PDO $pdo, int $userId): void
    {
        try {
            $opCutoff = gmdate('Y-m-d H:i:s', time() - 172800);
            $isMysql = ((string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
            $pruneSql = $isMysql
                ? 'DELETE FROM sync_operations WHERE user_id = :uid AND created_at < :cutoff LIMIT 1000'
                : 'DELETE FROM sync_operations WHERE user_id = :uid AND created_at < :cutoff';
            $pdo->prepare($pruneSql)->execute(['uid' => $userId, 'cutoff' => $opCutoff]);
        } catch (\Throwable) {
            // Non-fatal background cache eviction
        }
    }

    /**
     * @return array<string, mixed>
     */
    public static function applied(int $idx, string $opId, string $entityType, string $entityId, int $version): array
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
    public static function conflict(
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
    public static function rejected(int $idx, string $opId, string $entityType, string $entityId, string $code, string $message): array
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
    public static function formatLearningState(array $row): array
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
    public static function formatDifficultyState(array $row): array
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
    public static function formatReviewSession(array $row): array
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
    public static function formatFocusConcept(array $row): array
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
    public static function formatPersonalRelation(array $row): array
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

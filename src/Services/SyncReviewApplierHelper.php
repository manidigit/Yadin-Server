<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Validation\Validator;

/**
 * Extracted learning-state and difficulty-state sync operation appliers for SyncService,
 * with forwarding facades for review session and history appliers without any behavior change.
 */
final class SyncReviewApplierHelper
{
    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];
    private const ALLOWED_STAGES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyLearningState(
        PDO $pdo,
        \Closure $resolveConceptId,
        \Closure $dualWriteSoftDelete,
        \Closure $dualWriteFromLearning,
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

        $conceptInternalId = $resolveConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'learning_state', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $pdo->prepare(
            'SELECT * FROM user_learning_states
             WHERE user_id = :uid AND concept_id = :cid AND direction = :dir
             LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'learning_state', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $pdo->prepare(
                'UPDATE user_learning_states SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
            }
            $dualWriteSoftDelete($userId, $conceptInternalId, $direction, $now);
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'learning_state', (string) $existing['public_id'], 'delete', ['id' => (string) $existing['public_id'], 'conceptId' => $conceptPubId, 'direction' => $direction, 'deleted' => true], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'learning_state', (string) $existing['public_id'], $newVersion);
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
            }
            $existingIsPracticed = (
                $existing['last_reviewed_day'] !== null ||
                (string) $existing['stage'] !== 'DAILY' ||
                (int) $existing['sm2_repetitions'] > 0 ||
                (int) $existing['fsrs_reps'] > 0
            );
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existing['deleted_at'] !== null && (!$incomingIsPracticed || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
            }
            if ($existingIsPracticed) {
                if (!$incomingIsPracticed) {
                    return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
                }
                if ($existingClientUpdatedAt > 0 && ($clientUpdatedAt === 0 || $clientUpdatedAt < $existingClientUpdatedAt)) {
                    return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
                }
                if (
                    $existingClientUpdatedAt > 0 &&
                    $clientUpdatedAt === $existingClientUpdatedAt &&
                    $existing['next_review_day'] !== null &&
                    ($nextReviewDay === null || $nextReviewDay < (string) $existing['next_review_day'])
                ) {
                    return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
                }
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $updStmt = $pdo->prepare(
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'learning_state', $effectivePubId, $expectedVer, SyncPayloadFormatters::formatLearningState($existing));
            }
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $pdo->prepare(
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
        $dualWriteFromLearning(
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
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'learning_state', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'learning_state', $effectivePubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyDifficultyState(
        PDO $pdo,
        \Closure $resolveConceptId,
        \Closure $dualWriteSoftDelete,
        \Closure $dualWriteFromDifficulty,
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

        $conceptInternalId = $resolveConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'difficulty_state', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $pdo->prepare(
            'SELECT * FROM user_difficulty_states
             WHERE user_id = :uid AND concept_id = :cid AND direction = :dir
             LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'difficulty_state', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $pdo->prepare(
                'UPDATE user_difficulty_states SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            $dualWriteSoftDelete($userId, $conceptInternalId, $direction, $now);
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'difficulty_state', (string) $existing['public_id'], 'delete', ['id' => (string) $existing['public_id'], 'conceptId' => $conceptPubId, 'direction' => $direction, 'deleted' => true], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $newVersion);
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            $incomingIsUntouched = (
                $currentDifficulty === 'EASY'
                && $consecutiveCorrect === 0
                && $consecutiveWrong === 0
                && $hasReachedVeryHard === 0
            );
            if ($existing['deleted_at'] !== null && ($incomingIsUntouched || $clientUpdatedAt <= $existingClientUpdatedAt)) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            if ($existingClientUpdatedAt > 0 && ($clientUpdatedAt === 0 || $clientUpdatedAt < $existingClientUpdatedAt)) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $effectiveReached = ($hasReachedVeryHard === 1 || ((int) $existing['has_reached_very_hard']) === 1) ? 1 : 0;

            $updStmt = $pdo->prepare(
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'difficulty_state', $effectivePubId, $expectedVer, SyncPayloadFormatters::formatDifficultyState($existing));
            }
            $hasReachedVeryHard = $effectiveReached;
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $pdo->prepare(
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
        $dualWriteFromDifficulty(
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
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'difficulty_state', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'difficulty_state', $effectivePubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyReviewSession(
        PDO $pdo,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        return SyncReviewHistoryApplierHelper::applyReviewSession(
            $pdo, $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now
        );
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyReviewSessionItem(
        PDO $pdo,
        \Closure $resolveConceptId,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        return SyncReviewHistoryApplierHelper::applyReviewSessionItem(
            $pdo, $resolveConceptId, $userId, $idx, $opId, $entityId, $operation, $baseVersion, $payload, $now
        );
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyReviewHistory(
        PDO $pdo,
        \Closure $resolveConceptId,
        \Closure $recordReviewAggregate,
        \Closure $recordUserCardStateAttempt,
        bool $historyHasQuotaCols,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload,
        string $now,
        ?int $deviceId = null
    ): array {
        return SyncReviewHistoryApplierHelper::applyReviewHistory(
            $pdo, $resolveConceptId, $recordReviewAggregate, $recordUserCardStateAttempt,
            $historyHasQuotaCols, $userId, $idx, $opId, $entityId, $operation, $payload, $now, $deviceId
        );
    }
}

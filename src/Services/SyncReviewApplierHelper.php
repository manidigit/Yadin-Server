<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\Uuid;
use Yadin\Validation\Validator;

/**
 * Extracted review-state, review-session, session-item, and append-only review-history
 * sync operation appliers for SyncService without any behavior change.
 */
final class SyncReviewApplierHelper
{
    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];
    private const ALLOWED_STAGES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_REVIEW_TYPES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED', 'RANDOM', 'SM2', 'FSRS'];
    private const ALLOWED_MODES = ['FLASHCARD', 'QUIZ'];
    private const ALLOWED_QUIZ_LEVELS = ['BEGINNER', 'NORMAL', 'PROFESSIONAL'];
    private const ALLOWED_SESSION_STATUSES = ['ACTIVE', 'COMPLETED', 'ABANDONED'];
    private const ALLOWED_ITEM_STATES = ['PENDING', 'ANSWERED', 'SKIPPED'];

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
        $pubId = Validator::requiredUuid($entityId, 'entityId');

        $stmt = $pdo->prepare(
            'SELECT * FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'review_session', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session', $pubId, $expectedVer, SyncPayloadFormatters::formatReviewSession($existing));
            }
            $newVersion = $expectedVer + 1;
            $delStmt = $pdo->prepare(
                'UPDATE user_review_sessions SET deleted_at = :now, version = :ver, updated_at = :now2 WHERE id = :id AND user_id = :uid AND version = :expected_ver'
            );
            $delStmt->execute(['now' => $now, 'ver' => $newVersion, 'now2' => $now, 'id' => (int) $existing['id'], 'uid' => $userId, 'expected_ver' => $expectedVer]);
            if ($delStmt->rowCount() === 0) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session', $pubId, $expectedVer, SyncPayloadFormatters::formatReviewSession($existing));
            }
            SyncPayloadFormatters::purgeSessionItems($pdo, $userId, (int) $existing['id']);
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'review_session', $pubId, 'delete', ['id' => $pubId, 'deleted' => true], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'review_session', $pubId, $newVersion);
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session', $pubId, $expectedVer, SyncPayloadFormatters::formatReviewSession($existing));
            }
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
                return SyncPayloadFormatters::applied($idx, $opId, 'review_session', $pubId, $expectedVer);
            }

            $newVersion = $expectedVer + 1;
            $updStmt = $pdo->prepare(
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session', $pubId, $expectedVer, SyncPayloadFormatters::formatReviewSession($existing));
            }
            $sessionInternalId = (int) $existing['id'];
        } else {
            $newVersion = 1;
            $pdo->prepare(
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
            $sessionInternalId = (int) $pdo->lastInsertId();
        }

        if ($status !== 'ACTIVE') {
            SyncPayloadFormatters::purgeSessionItems($pdo, $userId, $sessionInternalId);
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
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'review_session', $pubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'review_session', $pubId, $newVersion);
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
        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $sessionPubId = Validator::requiredUuid((string) ($payload['sessionId'] ?? ''), 'payload.sessionId');
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? ''), 'payload.conceptId');

        $sessionStmt = $pdo->prepare('SELECT id, status FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $sessionStmt->execute(['uid' => $userId, 'pub' => $sessionPubId]);
        $sessionRow = $sessionStmt->fetch(PDO::FETCH_ASSOC);
        if ($sessionRow === false) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'review_session_item', $pubId, 'SESSION_NOT_FOUND', 'Referenced review session not found for this user.');
        }
        $sessionInternalId = (int) $sessionRow['id'];

        if ($operation === 'delete' || (string) $sessionRow['status'] !== 'ACTIVE') {
            $pdo->prepare('DELETE FROM user_review_session_items WHERE user_id = :uid AND public_id = :pub')
                ->execute(['uid' => $userId, 'pub' => $pubId]);
            $pdo->prepare("DELETE FROM sync_change_log WHERE user_id = :uid AND entity_type = 'review_session_item' AND entity_id = :eid")
                ->execute(['uid' => $userId, 'eid' => $pubId]);
            return SyncPayloadFormatters::applied($idx, $opId, 'review_session_item', $pubId, 1);
        }

        $conceptInternalId = $resolveConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'review_session_item', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $position = Validator::requiredInt($payload, 'position', 0);
        $direction = Validator::requiredEnum($payload, 'direction', self::ALLOWED_DIRECTIONS);
        $state = Validator::requiredEnum($payload, 'state', self::ALLOWED_ITEM_STATES);

        $stmt = $pdo->prepare('SELECT * FROM user_review_session_items WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $stmt->execute(['uid' => $userId, 'pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session_item', $pubId, $expectedVer, [
                    'id' => (string) $existing['public_id'],
                    'sessionId' => (string) $existing['session_public_id'],
                    'conceptId' => (string) $existing['concept_public_id'],
                    'position' => (int) $existing['position'],
                    'direction' => (string) $existing['direction'],
                    'state' => (string) $existing['state'],
                    'version' => $expectedVer,
                ]);
            }
            if (
                (int) $existing['position'] === $position
                && (string) $existing['direction'] === $direction
                && (string) $existing['state'] === $state
            ) {
                return SyncPayloadFormatters::applied($idx, $opId, 'review_session_item', $pubId, $expectedVer);
            }
            $newVersion = $expectedVer + 1;
            $updStmt = $pdo->prepare(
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
                return SyncPayloadFormatters::conflict($idx, $opId, 'review_session_item', $pubId, $expectedVer, [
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
            $pdo->prepare(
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
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'review_session_item', $pubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'review_session_item', $pubId, $newVersion);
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
        if ($operation === 'delete') {
            return SyncPayloadFormatters::rejected($idx, $opId, 'review_history', $entityId, 'APPEND_ONLY_ENTITY', 'Review history is strictly append-only and cannot be deleted.');
        }

        $pubId = Validator::requiredUuid($entityId, 'entityId');
        $rawAttemptId = isset($payload['reviewAttemptId']) && is_string($payload['reviewAttemptId']) && trim($payload['reviewAttemptId']) !== ''
            ? Validator::requiredString($payload, 'reviewAttemptId', 1, 191)
            : $pubId;
        $attemptId = Uuid::fromDeterministicString($rawAttemptId);

        $dupStmt = $pdo->prepare(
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

        $conceptInternalId = $resolveConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'review_history', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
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

        $sessionStmt = $pdo->prepare('SELECT id FROM user_review_sessions WHERE user_id = :uid AND public_id = :pub LIMIT 1');
        $sessionStmt->execute(['uid' => $userId, 'pub' => $sessionPubId]);
        $sessionInternalId = $sessionStmt->fetchColumn();
        if ($sessionInternalId === false) {
            $pdo->prepare(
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
            $sessionInternalId = (int) $pdo->lastInsertId();
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'review_session', $sessionPubId, 'upsert', [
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

        if ($historyHasQuotaCols) {
            $pdo->prepare(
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
            $pdo->prepare(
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

        $recordReviewAggregate(
            $userId,
            $deviceId,
            $attemptId,
            $reviewedAt,
            $reviewedDay,
            $direction,
            $isCorrect,
            $mode,
            $quotaDay,
            $entitlementTier,
            $now
        );
        $recordUserCardStateAttempt(
            $userId,
            $conceptInternalId,
            $conceptPubId,
            $direction,
            $isCorrect,
            $reviewedAt,
            $deviceId ?? 0,
            $now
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
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'review_history', $pubId, 'append', $record, 1, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'review_history', $pubId, 1);
    }
}

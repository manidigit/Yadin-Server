<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Support\Uuid;

/**
 * Extracted user_card_state lookup and dual-write persistence helpers for SyncService.
 */
final class SyncUserCardStateHelper
{
    /**
     * @return array<string, mixed>|false
     */
    public static function findUserCardStateRow(
        PDO $pdo,
        bool $hasPromptCols,
        int $userId,
        int $conceptInternalId,
        string $direction,
        string $targetLang,
        string $columns = 'id, rev, client_updated_at'
    ): array|false {
        if ($hasPromptCols) {
            $sel = $pdo->prepare(
                "SELECT {$columns} FROM user_card_state WHERE user_id = :uid AND prompt_entry_id = :peid AND target_language = :tlang LIMIT 1"
            );
            $sel->execute(['uid' => $userId, 'peid' => $conceptInternalId, 'tlang' => $targetLang]);
            $row = $sel->fetch(PDO::FETCH_ASSOC);
            if ($row !== false) {
                return $row;
            }
        }
        $legacySel = $pdo->prepare(
            "SELECT {$columns} FROM user_card_state WHERE user_id = :uid AND concept_id = :cid AND direction = :dir LIMIT 1"
        );
        $legacySel->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        return $legacySel->fetch(PDO::FETCH_ASSOC);
    }

    /**
     * @return array<string, array<string, mixed>>
     */
    public static function readUserCardStateMap(PDO $pdo, bool $hasPromptCols, int $userId): array
    {
        $promptCols = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
        $stmt = $pdo->prepare(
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

    public static function dualWriteUserCardStateFromLearning(
        PDO $pdo,
        bool $hasPromptCols,
        ?string $conceptLanguage,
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
        $isUntouched = ($lastReviewedDay === null || $lastReviewedDay === '')
            && $stage === 'DAILY'
            && $sm2Reps === 0
            && $fsrsReps === 0;
        $pair = SyncPayloadFormatters::resolveLanguagePair($direction, null, null, $conceptLanguage);
        $targetLang = $pair['targetLanguage'];
        $promptLang = $pair['promptLanguage'];
        $selectCols = $hasPromptCols
            ? 'id, rev, client_updated_at, deleted_at, prompt_entry_id, prompt_language'
            : 'id, rev, client_updated_at, deleted_at';
        $existing = self::findUserCardStateRow($pdo, $hasPromptCols, $userId, $conceptInternalId, $direction, $targetLang, $selectCols);
        if ($existing === false && $isUntouched) {
            return;
        }
        if ($existing !== false) {
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            $isDeleted = $existing['deleted_at'] !== null;
            if ($isDeleted && ($isUntouched || $clientUpdatedAt <= $existingClientUpdatedAt)) {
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
            $pdo->prepare(
                "UPDATE user_card_state
                 SET stage = :stage, next_review_day = :next_day, last_reviewed_day = :last_day,
                     sm2_repetitions = :sm2_reps, sm2_easiness_factor = :sm2_ef, sm2_interval_days = :sm2_int,
                     fsrs_stability = :fsrs_stab, fsrs_difficulty = :fsrs_diff, fsrs_reps = :fsrs_reps,
                     fsrs_lapses = :fsrs_lapses, fsrs_state = :fsrs_state{$promptSet},
                     rev = rev + 1, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid"
            )->execute($updParams);
        } else {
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
            $pdo->prepare(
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

    public static function dualWriteUserCardStateFromDifficulty(
        PDO $pdo,
        bool $hasPromptCols,
        ?string $conceptLanguage,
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
        $isUntouched = $currentDifficulty === 'EASY'
            && $consecutiveCorrect === 0
            && $consecutiveWrong === 0
            && $hasReachedVeryHard === 0;
        $pair = SyncPayloadFormatters::resolveLanguagePair($direction, null, null, $conceptLanguage);
        $targetLang = $pair['targetLanguage'];
        $promptLang = $pair['promptLanguage'];
        $selectCols = $hasPromptCols
            ? 'id, has_reached_very_hard, client_updated_at, deleted_at, prompt_entry_id, prompt_language'
            : 'id, has_reached_very_hard, client_updated_at, deleted_at';
        $existing = self::findUserCardStateRow($pdo, $hasPromptCols, $userId, $conceptInternalId, $direction, $targetLang, $selectCols);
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
                    $pdo->prepare(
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
            $pdo->prepare(
                "UPDATE user_card_state
                 SET difficulty = :diff, difficulty_consecutive_correct = :cc, difficulty_consecutive_wrong = :cw,
                     has_reached_very_hard = :vh{$promptSet}, rev = rev + 1, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid"
            )->execute($updParams);
        } else {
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
            $pdo->prepare(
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

    public static function dualWriteSoftDeleteUserCardState(
        PDO $pdo,
        bool $hasPromptCols,
        ?string $conceptLanguage,
        int $userId,
        int $conceptInternalId,
        string $direction,
        string $now
    ): void {
        $pair = SyncPayloadFormatters::resolveLanguagePair($direction, null, null, $conceptLanguage);
        $existing = self::findUserCardStateRow($pdo, $hasPromptCols, $userId, $conceptInternalId, $direction, $pair['targetLanguage'], 'id, deleted_at');
        if ($existing === false || $existing['deleted_at'] !== null) {
            return;
        }
        $pdo->prepare(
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

    public static function recordUserCardStateAttempt(
        PDO $pdo,
        bool $hasPromptCols,
        ?string $conceptLanguage,
        int $userId,
        int $conceptInternalId,
        string $conceptPubId,
        string $direction,
        int $isCorrect,
        int $reviewedAt,
        int $deviceId,
        string $now
    ): void {
        $pair = SyncPayloadFormatters::resolveLanguagePair($direction, null, null, $conceptLanguage);
        $existing = self::findUserCardStateRow($pdo, $hasPromptCols, $userId, $conceptInternalId, $direction, $pair['targetLanguage'], 'id, last_attempt_at, last_device_id');
        $lapseInc = $isCorrect === 1 ? 0 : 1;
        if ($existing !== false) {
            $prevAt = (int) $existing['last_attempt_at'];
            $prevDev = (int) $existing['last_device_id'];
            $isNewer = ($reviewedAt > $prevAt) || ($reviewedAt === $prevAt && $deviceId > $prevDev);
            $pdo->prepare(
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
            $pdo->prepare(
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
     * @param array<string, mixed> $existing
     * @return array<string, mixed>
     */
    public static function formatExistingChangeRecord(
        array $existing,
        string $effectivePubId,
        string $conceptPubId,
        string $promptLang,
        string $direction,
        int $effectiveVh,
        int $totalReviews,
        int $totalCorrect,
        int $lapses,
        int $prevAt,
        int $prevDev,
        int $newRev,
        int $effectiveClientUpdatedAt
    ): array {
        return [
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
    }
}

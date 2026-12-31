<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Support\Uuid;

/**
 * Low-level normalization and SQL persistence helpers for direct user_card_state upserts in SyncService.
 */
final class SyncUserCardStateApplierHelper
{
    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];
    private const ALLOWED_STAGES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function normalizeFields(array $payload): array
    {
        $direction = strtoupper(trim((string) ($payload['direction'] ?? 'NORMAL')));
        if (!in_array($direction, self::ALLOWED_DIRECTIONS, true)) {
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
        $clientUpdatedAt = max(0, (int) ($payload['clientUpdatedAt'] ?? 0));

        return [
            'direction' => $direction,
            'stage' => $stage,
            'difficulty' => $difficulty,
            'nextReviewDay' => is_string($payload['nextReviewDay'] ?? null) && $payload['nextReviewDay'] !== '' ? substr(trim($payload['nextReviewDay']), 0, 10) : null,
            'lastReviewedDay' => is_string($payload['lastReviewedDay'] ?? null) && $payload['lastReviewedDay'] !== '' ? substr(trim($payload['lastReviewedDay']), 0, 10) : null,
            'sm2Reps' => max(0, (int) ($payload['sm2Repetitions'] ?? 0)),
            'sm2Ef' => (float) ($payload['sm2EasinessFactor'] ?? 2.5),
            'sm2Int' => max(0, (int) ($payload['sm2IntervalDays'] ?? 0)),
            'fsrsStab' => (float) ($payload['fsrsStability'] ?? 0.0),
            'fsrsDiff' => (float) ($payload['fsrsDifficulty'] ?? 5.0),
            'fsrsReps' => max(0, (int) ($payload['fsrsReps'] ?? 0)),
            'fsrsLapses' => max(0, (int) ($payload['fsrsLapses'] ?? 0)),
            'fsrsState' => max(0, (int) ($payload['fsrsState'] ?? 0)),
            'cc' => max(0, (int) ($payload['difficultyConsecutiveCorrect'] ?? 0)),
            'cw' => max(0, (int) ($payload['difficultyConsecutiveWrong'] ?? 0)),
            'vh' => !empty($payload['hasReachedVeryHard']) ? 1 : 0,
            'clientUpdatedAt' => $clientUpdatedAt,
            'attemptAt' => max(0, (int) ($payload['lastAttemptAt'] ?? $clientUpdatedAt)),
        ];
    }

    /**
     * @return array<string, mixed>|false
     */
    public static function fetchExistingRow(
        PDO $pdo,
        bool $hasPromptCols,
        int $userId,
        int $conceptInternalId,
        string $direction,
        string $targetLang
    ): array|false {
        if ($hasPromptCols) {
            $sel = $pdo->prepare(
                'SELECT * FROM user_card_state WHERE user_id = :uid AND prompt_entry_id = :peid AND target_language = :tlang LIMIT 1'
            );
            $sel->execute(['uid' => $userId, 'peid' => $conceptInternalId, 'tlang' => $targetLang]);
            $existing = $sel->fetch(PDO::FETCH_ASSOC);
            if ($existing !== false) {
                return $existing;
            }
        }
        $sel = $pdo->prepare(
            'SELECT * FROM user_card_state WHERE user_id = :uid AND concept_id = :cid AND direction = :dir LIMIT 1'
        );
        $sel->execute(['uid' => $userId, 'cid' => $conceptInternalId, 'dir' => $direction]);
        return $sel->fetch(PDO::FETCH_ASSOC);
    }

    /**
     * @param array<string, mixed> $f
     */
    public static function updateScheduledRow(
        PDO $pdo,
        int $userId,
        int $rowId,
        array $f,
        int $effectiveVh,
        int $devId,
        int $newRev,
        int $effectiveClientUpdatedAt,
        string $now
    ): void {
        $pdo->prepare(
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
            'stage' => $f['stage'], 'next_day' => $f['nextReviewDay'], 'last_day' => $f['lastReviewedDay'],
            'sm2_reps' => $f['sm2Reps'], 'sm2_ef' => $f['sm2Ef'], 'sm2_int' => $f['sm2Int'],
            'fsrs_stab' => $f['fsrsStab'], 'fsrs_diff' => $f['fsrsDiff'], 'fsrs_reps' => $f['fsrsReps'],
            'fsrs_lapses' => $f['fsrsLapses'], 'fsrs_state' => $f['fsrsState'],
            'diff' => $f['difficulty'], 'cc' => $f['cc'], 'cw' => $f['cw'], 'vh' => $effectiveVh,
            'lat' => $f['attemptAt'], 'ldev' => $devId,
            'rev' => $newRev, 'cuat' => $effectiveClientUpdatedAt,
            'now' => $now, 'id' => $rowId, 'uid' => $userId,
        ]);
    }

    /**
     * @param array<string, mixed> $f
     */
    public static function insertNewRow(
        PDO $pdo,
        bool $hasPromptCols,
        int $userId,
        int $conceptInternalId,
        string $conceptPubId,
        string $entityId,
        string $promptLang,
        string $targetLang,
        array $f,
        int $devId,
        string $now
    ): string {
        $effectivePubId = Uuid::isValid($entityId) ? strtolower($entityId) : Uuid::v4();
        $extraCol = $hasPromptCols ? ', prompt_entry_id, prompt_language' : '';
        $extraVal = $hasPromptCols ? ', :peid, :plang' : '';
        $insParams = [
            'pub' => $effectivePubId, 'uid' => $userId, 'cid' => $conceptInternalId, 'cpub' => $conceptPubId,
            'dir' => $f['direction'], 'tlang' => $targetLang,
            'stage' => $f['stage'], 'next_day' => $f['nextReviewDay'], 'last_day' => $f['lastReviewedDay'],
            'sm2_reps' => $f['sm2Reps'], 'sm2_ef' => $f['sm2Ef'], 'sm2_int' => $f['sm2Int'],
            'fsrs_stab' => $f['fsrsStab'], 'fsrs_diff' => $f['fsrsDiff'], 'fsrs_reps' => $f['fsrsReps'],
            'fsrs_lapses' => $f['fsrsLapses'], 'fsrs_state' => $f['fsrsState'],
            'diff' => $f['difficulty'], 'cc' => $f['cc'], 'cw' => $f['cw'], 'vh' => $f['vh'],
            'fsrs_lapses2' => $f['fsrsLapses'], 'lat' => $f['attemptAt'], 'ldev' => $devId,
            'cuat' => $f['clientUpdatedAt'], 'now' => $now, 'now2' => $now,
        ];
        if ($hasPromptCols) {
            $insParams['peid'] = $conceptInternalId;
            $insParams['plang'] = $promptLang;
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
                 :diff, :cc, :cw, :vh,
                 0, 0, :fsrs_lapses2, :lat, :ldev,
                 1, :cuat, NULL, :now, :now2)"
        )->execute($insParams);

        return $effectivePubId;
    }
}

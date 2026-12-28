<?php
declare(strict_types=1);

namespace Yadin\Services;

/**
 * Pure, stateless translator from legacy sync operations (`learning_state`,
 * `difficulty_state`) into canonical `user_card_state` patch payloads.
 *
 * IMPORTANT: Intentionally NOT activated in live SyncService::push() during
 * Phase 2 (`ACTIVATED = false`). Dual-Write remains enabled until cutover gates pass.
 */
final class LegacyIngressTranslator
{
    public const ACTIVATED = false;

    private const ALLOWED_DIRECTIONS = ['NORMAL', 'REVERSE'];
    private const ALLOWED_STAGES = ['DAILY', 'WEEKLY', 'MONTHLY', 'LEARNED'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];

    /**
     * Translates a legacy `learning_state` or `difficulty_state` sync operation into a
     * canonical `user_card_state` patch descriptor. Returns null for unsupported types.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>|null
     */
    public static function translate(
        string $entityType,
        string $entityId,
        string $operation,
        array $payload,
        ?string $conceptLanguage = null
    ): ?array {
        $type = strtolower(trim($entityType));
        $op = strtolower(trim($operation));
        if (!in_array($type, ['learning_state', 'difficulty_state'], true)) {
            return null;
        }
        if (!in_array($op, ['upsert', 'delete'], true)) {
            return null;
        }

        $conceptId = trim((string) ($payload['conceptId'] ?? ''));
        if ($conceptId === '') {
            return null;
        }

        $direction = strtoupper(trim((string) ($payload['direction'] ?? 'NORMAL')));
        if (!in_array($direction, self::ALLOWED_DIRECTIONS, true)) {
            return null;
        }

        $normConceptLang = $conceptLanguage !== null ? strtolower(trim($conceptLanguage)) : '';
        $targetLang = $direction === 'REVERSE' ? 'es' : 'fa';
        $promptLang = ($normConceptLang !== '' && $normConceptLang !== 'es' && $normConceptLang !== 'fa')
            ? $normConceptLang
            : ($direction === 'REVERSE' ? 'fa' : 'es');
        $clientUpdatedAt = max(0, (int) ($payload['clientUpdatedAt'] ?? 0));

        if ($op === 'delete') {
            return [
                'entityType' => 'user_card_state',
                'sourceEntityType' => $type,
                'sourceEntityId' => trim($entityId),
                'operation' => 'delete',
                'patch' => [
                    'conceptId' => $conceptId,
                    'promptEntryId' => $conceptId,
                    'direction' => $direction,
                    'promptLanguage' => $promptLang,
                    'targetLanguage' => $targetLang,
                    'deleted' => true,
                    'clientUpdatedAt' => $clientUpdatedAt,
                ],
            ];
        }

        if ($type === 'learning_state') {
            $stage = strtoupper(trim((string) ($payload['stage'] ?? 'DAILY')));
            if (!in_array($stage, self::ALLOWED_STAGES, true)) {
                $stage = 'DAILY';
            }
            $lastReviewedDay = isset($payload['lastReviewedDay']) && trim((string) $payload['lastReviewedDay']) !== ''
                ? substr(trim((string) $payload['lastReviewedDay']), 0, 10)
                : null;
            $nextReviewDay = isset($payload['nextReviewDay']) && trim((string) $payload['nextReviewDay']) !== ''
                ? substr(trim((string) $payload['nextReviewDay']), 0, 10)
                : null;

            $sm2Reps = max(0, (int) ($payload['sm2Repetitions'] ?? 0));
            $sm2Ef = max(1.3, (float) ($payload['sm2EasinessFactor'] ?? 2.5));
            $sm2Interval = max(0, (int) ($payload['sm2IntervalDays'] ?? 0));
            $fsrsStability = max(0.0, (float) ($payload['fsrsStability'] ?? 0.0));
            $fsrsDifficulty = min(10.0, max(0.0, (float) ($payload['fsrsDifficulty'] ?? 5.0)));
            $fsrsReps = max(0, (int) ($payload['fsrsReps'] ?? 0));
            $fsrsLapses = max(0, (int) ($payload['fsrsLapses'] ?? 0));
            $fsrsState = min(3, max(0, (int) ($payload['fsrsState'] ?? 0)));

            $isPracticed = $lastReviewedDay !== null || $stage !== 'DAILY' || $sm2Reps > 0 || $fsrsReps > 0;

            return [
                'entityType' => 'user_card_state',
                'sourceEntityType' => 'learning_state',
                'sourceEntityId' => trim($entityId),
                'operation' => 'upsert',
                'isUntouched' => !$isPracticed,
                'patch' => [
                    'conceptId' => $conceptId,
                    'promptEntryId' => $conceptId,
                    'direction' => $direction,
                    'promptLanguage' => $promptLang,
                    'targetLanguage' => $targetLang,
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
                    'clientUpdatedAt' => $clientUpdatedAt,
                ],
            ];
        }

        $rawDiff = array_key_exists('currentDifficulty', $payload)
            ? (string) $payload['currentDifficulty']
            : (string) ($payload['current'] ?? 'EASY');
        $difficulty = strtoupper(trim($rawDiff));
        if (!in_array($difficulty, self::ALLOWED_DIFFICULTIES, true)) {
            $difficulty = 'EASY';
        }
        $cc = max(0, (int) ($payload['consecutiveCorrect'] ?? 0));
        $cw = max(0, (int) ($payload['consecutiveWrong'] ?? 0));
        $vh = !empty($payload['hasReachedVeryHard']) || $difficulty === 'VERY_HARD';
        $isUntouched = ($difficulty === 'EASY' && $cc === 0 && $cw === 0 && !$vh);

        return [
            'entityType' => 'user_card_state',
            'sourceEntityType' => 'difficulty_state',
            'sourceEntityId' => trim($entityId),
            'operation' => 'upsert',
            'isUntouched' => $isUntouched,
            'patch' => [
                'conceptId' => $conceptId,
                'promptEntryId' => $conceptId,
                'direction' => $direction,
                'promptLanguage' => $promptLang,
                'targetLanguage' => $targetLang,
                'difficulty' => $difficulty,
                'difficultyConsecutiveCorrect' => $cc,
                'difficultyConsecutiveWrong' => $cw,
                'hasReachedVeryHard' => $vh,
                'clientUpdatedAt' => $clientUpdatedAt,
            ],
        ];
    }

    /**
     * Merges a translated patch into an existing canonical `user_card_state` snapshot while
     * preserving monotonic `hasReachedVeryHard`, soft-delete safety, practiced schedule
     * protection, and additive counters.
     *
     * @param array<string, mixed>|null $existing
     * @param array<string, mixed> $translated
     * @return array{action: string, state: array<string, mixed>|null, reason: string}
     */
    public static function mergeIntoCardState(?array $existing, array $translated): array
    {
        $op = (string) ($translated['operation'] ?? 'upsert');
        $patch = is_array($translated['patch'] ?? null) ? $translated['patch'] : [];
        $incomingUpdatedAt = max(0, (int) ($patch['clientUpdatedAt'] ?? 0));
        $isUntouched = !empty($translated['isUntouched']);

        if ($op === 'delete') {
            if ($existing === null) {
                return ['action' => 'noop', 'state' => null, 'reason' => 'NOT_FOUND'];
            }
            if (!empty($existing['deletedAt'])) {
                return ['action' => 'noop', 'state' => $existing, 'reason' => 'ALREADY_DELETED'];
            }
            $next = $existing;
            $next['deletedAt'] = 'SOFT_DELETED';
            $next['clientUpdatedAt'] = max((int) ($existing['clientUpdatedAt'] ?? 0), $incomingUpdatedAt);
            return ['action' => 'soft_delete', 'state' => $next, 'reason' => 'SOFT_DELETED'];
        }

        if ($existing === null) {
            if ($isUntouched) {
                return ['action' => 'skip', 'state' => null, 'reason' => 'LAZY_SKIP_UNTOUCHED'];
            }
            $initial = array_merge([
                'stage' => 'DAILY',
                'nextReviewDay' => null,
                'lastReviewedDay' => null,
                'sm2Repetitions' => 0,
                'sm2EasinessFactor' => 2.5,
                'sm2IntervalDays' => 0,
                'fsrsStability' => 0.0,
                'fsrsDifficulty' => 5.0,
                'fsrsReps' => 0,
                'fsrsLapses' => 0,
                'fsrsState' => 0,
                'difficulty' => 'EASY',
                'difficultyConsecutiveCorrect' => 0,
                'difficultyConsecutiveWrong' => 0,
                'hasReachedVeryHard' => false,
                'totalReviews' => 0,
                'totalCorrect' => 0,
                'lapses' => 0,
                'deletedAt' => null,
            ], $patch);
            return ['action' => 'insert', 'state' => $initial, 'reason' => 'CREATED'];
        }

        $existingUpdatedAt = max(0, (int) ($existing['clientUpdatedAt'] ?? 0));
        $isDeleted = !empty($existing['deletedAt']);
        $next = $existing;

        // Always preserve monotonic hasReachedVeryHard even if a stale/deleted patch arrives.
        if (!empty($patch['hasReachedVeryHard']) || !empty($existing['hasReachedVeryHard'])) {
            $next['hasReachedVeryHard'] = true;
        }

        if ($isDeleted && ($isUntouched || $incomingUpdatedAt <= $existingUpdatedAt)) {
            return ['action' => 'skip', 'state' => $next, 'reason' => 'BLOCK_RESURRECTION'];
        }

        $source = (string) ($translated['sourceEntityType'] ?? '');
        $existingPracticed = !empty($existing['lastReviewedDay'])
            || ((string) ($existing['stage'] ?? 'DAILY') !== 'DAILY')
            || ((int) ($existing['sm2Repetitions'] ?? 0) > 0)
            || ((int) ($existing['fsrsReps'] ?? 0) > 0);

        if ($source === 'learning_state' && $existingPracticed && $isUntouched) {
            return ['action' => 'skip', 'state' => $next, 'reason' => 'BLOCK_UNTOUCHED_DOWNGRADE'];
        }
        if ($existingUpdatedAt > 0 && $incomingUpdatedAt < $existingUpdatedAt) {
            return ['action' => 'skip', 'state' => $next, 'reason' => 'STALE_TIMESTAMP'];
        }

        if ($source === 'learning_state') {
            foreach ([
                'stage', 'nextReviewDay', 'lastReviewedDay',
                'sm2Repetitions', 'sm2EasinessFactor', 'sm2IntervalDays',
                'fsrsStability', 'fsrsDifficulty', 'fsrsReps', 'fsrsLapses', 'fsrsState',
            ] as $field) {
                if (array_key_exists($field, $patch)) {
                    $next[$field] = $patch[$field];
                }
            }
        } elseif ($source === 'difficulty_state') {
            foreach (['difficulty', 'difficultyConsecutiveCorrect', 'difficultyConsecutiveWrong'] as $field) {
                if (array_key_exists($field, $patch)) {
                    $next[$field] = $patch[$field];
                }
            }
        }

        // Preserve additive counters strictly (only review_history attempts advance them).
        $next['totalReviews'] = (int) ($existing['totalReviews'] ?? 0);
        $next['totalCorrect'] = (int) ($existing['totalCorrect'] ?? 0);
        $next['lapses'] = (int) ($existing['lapses'] ?? 0);
        $next['clientUpdatedAt'] = max($existingUpdatedAt, $incomingUpdatedAt);
        $next['deletedAt'] = null;

        return ['action' => 'update', 'state' => $next, 'reason' => 'MERGED'];
    }
}

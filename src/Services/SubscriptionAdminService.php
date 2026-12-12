<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\Uuid;
use Yadin\Validation\Validator;

/**
 * Transactional, idempotent, optimistic-locked admin management for user subscriptions and central policy.
 */
final class SubscriptionAdminService
{
    public const ALLOWED_ACTIONS = [
        'set_plan',
        'extend_days',
        'gift_days',
        'set_expires_at',
        'set_started_at',
        'pause',
        'resume',
        'expire_now',
        'make_unlimited',
        'make_free',
        'set_timezone',
    ];

    public function __construct(
        private readonly PDO $pdo,
        private readonly SubscriptionEvaluator $evaluator,
        private readonly UserService $userService
    ) {}

    /**
     * Executes an atomic, idempotent subscription mutation on a user account.
     *
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    public function mutateUserSubscription(
        int $actorAdminId,
        string $userIdentifier,
        array $body,
        string $ipAddress,
        ?int $nowTs = null
    ): array {
        if (!$this->evaluator->isSchemaReady()) {
            throw new ApiException(
                'MIGRATION_REQUIRED',
                'Subscription schema migration 006 has not been applied yet.',
                503
            );
        }

        $action = strtolower(Validator::requiredEnum($body, 'action', self::ALLOWED_ACTIONS, false));
        $idempotencyKey = Validator::requiredString($body, 'idempotencyKey', 1, 120);
        $expectedVersion = Validator::requiredInt($body, 'expectedVersion', 1);
        $reason = Validator::requiredString($body, 'reason', 1, 500);
        $confirmDowngrade = array_key_exists('confirmDowngrade', $body)
            ? Validator::requiredBool($body, 'confirmDowngrade')
            : false;

        $hasNote = array_key_exists('note', $body);
        $note = $hasNote ? Validator::optionalString($body, 'note', 500) : null;

        // Parse & validate action-specific inputs before opening lock/transaction
        $days = null;
        $targetPlan = null;
        $targetExpiresTs = null;
        $start = null;
        $targetTimeZone = null;

        if ($action === 'set_plan') {
            $targetPlan = strtolower(Validator::requiredEnum(
                $body,
                'plan',
                SubscriptionEvaluator::TIMED_PLANS,
                false
            ));
            if (array_key_exists('days', $body) && $body['days'] !== null) {
                $days = Validator::requiredInt($body, 'days', 1, 36500);
            } else {
                $days = $this->evaluator->defaultDaysForPlan($targetPlan) ?? 30;
            }
        } elseif ($action === 'extend_days' || $action === 'gift_days') {
            $days = Validator::requiredInt($body, 'days', 1, 36500);
            if ($action === 'gift_days' && array_key_exists('plan', $body) && $body['plan'] !== null) {
                $targetPlan = strtolower(Validator::requiredEnum(
                    $body,
                    'plan',
                    SubscriptionEvaluator::TIMED_PLANS,
                    false
                ));
            }
        } elseif ($action === 'set_started_at') {
            $raw = Validator::requiredString($body,'startedAt',10,64);
            $start = SubscriptionEvaluator::parseUtcTimestamp($raw);
            if ($start === null || !preg_match('/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d{1,6})?Z$/D',$raw)
                || gmdate('Y-m-d\TH:i:s',$start) !== substr($raw,0,19)) throw new ApiException('VALIDATION_ERROR','Invalid UTC start.',422);
        } elseif ($action === 'set_expires_at') {
            $expiresRaw = Validator::requiredString($body, 'expiresAt', 10, 64);
            $targetExpiresTs = SubscriptionEvaluator::parseUtcTimestamp($expiresRaw);
            if ($targetExpiresTs === null) {
                throw new ApiException('VALIDATION_ERROR', 'expiresAt must be a valid UTC ISO-8601 timestamp.', 422, ['field' => 'expiresAt']);
            }
            if (array_key_exists('plan', $body) && $body['plan'] !== null) {
                $targetPlan = strtolower(Validator::requiredEnum(
                    $body,
                    'plan',
                    SubscriptionEvaluator::TIMED_PLANS,
                    false
                ));
            }
        } elseif ($action === 'set_timezone') {
            if (array_key_exists('timeZone', $body) && $body['timeZone'] !== null && trim((string) $body['timeZone']) !== '') {
                $tzRaw = Validator::requiredString($body, 'timeZone', 1, 64);
                $normalizedTz = SubscriptionEvaluator::normalizeTimeZone($tzRaw);
                if ($normalizedTz === null) {
                    throw new ApiException('VALIDATION_ERROR', 'timeZone must be a valid IANA time zone identifier.', 422, ['field' => 'timeZone']);
                }
                $targetTimeZone = $normalizedTz;
            }
        }

        $canonicalHash = hash(
            'sha256',
            json_encode([
                'action' => $action,
                'expectedVersion' => $expectedVersion,
                'reason' => $reason,
                'confirmDowngrade' => $confirmDowngrade,
                'hasNote' => $hasNote,
                'note' => $note,
                'days' => $days,
                'plan' => $targetPlan,
                'expiresAt' => $targetExpiresTs,
                ...($action === 'set_started_at' ? ['startedAt'=>$start] : []),
                'timeZone' => $targetTimeZone,
            ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR)
        );

        $nowTs ??= time();
        $nowStr = gmdate('Y-m-d H:i:s', $nowTs);
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $forUpdate = ($driver === 'mysql') ? ' FOR UPDATE' : '';

        $this->pdo->beginTransaction();
        try {
            $userRow = $this->findUserForUpdate($userIdentifier, $forUpdate);
            if ($userRow === null) {
                throw new ApiException('NOT_FOUND', 'User not found.', 404);
            }
            $targetUserId = (int) $userRow['id'];
            $targetPublicId = (string) $userRow['public_id'];

            // 1. Check idempotency ledger
            $reqStmt = $this->pdo->prepare(
                'SELECT request_hash, response_json
                 FROM subscription_admin_requests
                 WHERE target_user_id = :uid AND request_id = :rid
                 LIMIT 1' . $forUpdate
            );
            $reqStmt->execute(['uid' => $targetUserId, 'rid' => $idempotencyKey]);
            $existingReq = $reqStmt->fetch(PDO::FETCH_ASSOC);
            if ($existingReq !== false) {
                if (!hash_equals((string) $existingReq['request_hash'], $canonicalHash)) {
                    throw new ApiException(
                        'IDEMPOTENCY_CONFLICT',
                        'This idempotencyKey has already been used with a different subscription payload.',
                        409
                    );
                }
                $decoded = json_decode((string) $existingReq['response_json'], true);
                $this->pdo->commit();
                return is_array($decoded) ? $decoded : [];
            }

            // 2. Optimistic locking check
            $currentVersion = max(1, (int) ($userRow['subscription_version'] ?? 1));
            if ($expectedVersion !== $currentVersion) {
                throw new ApiException(
                    'VERSION_CONFLICT',
                    'User subscription record was modified concurrently. Refresh and retry.',
                    409,
                    ['expectedVersion' => $expectedVersion, 'actualVersion' => $currentVersion]
                );
            }

            $beforeEval = $this->evaluator->evaluateUserRow($userRow, $nowTs);
            $isActiveAdmin = ((string) $userRow['role'] === 'admin') && ((string) $userRow['status'] === 'active');
            $currentPlan = strtolower(trim((string) ($userRow['subscription_plan'] ?? SubscriptionEvaluator::PLAN_FREE)));
            $currentExpiresTs = SubscriptionEvaluator::parseUtcTimestamp(isset($userRow['subscription_expires_at']) ? (string) $userRow['subscription_expires_at'] : null);
            $currentPausedTs = SubscriptionEvaluator::parseUtcTimestamp(isset($userRow['subscription_paused_at']) ? (string) $userRow['subscription_paused_at'] : null);
            $currentPausedRem = $userRow['subscription_paused_remaining_seconds'] !== null
                ? max(0, (int) $userRow['subscription_paused_remaining_seconds'])
                : null;
            $currentEffectiveExpiresTs = $this->effectiveExpiryTimestamp($userRow, $nowTs);

            $newPlan = $currentPlan;
            $newStartedAt = $userRow['subscription_started_at'] !== null ? (string) $userRow['subscription_started_at'] : null;
            $newExpiresAt = $userRow['subscription_expires_at'] !== null ? (string) $userRow['subscription_expires_at'] : null;
            $newPausedAt = $userRow['subscription_paused_at'] !== null ? (string) $userRow['subscription_paused_at'] : null;
            $newPausedRem = $currentPausedRem;
            $newNote = $hasNote ? $note : ($userRow['subscription_note'] !== null ? (string) $userRow['subscription_note'] : null);
            $newTimeZone = $userRow['time_zone'] !== null ? (string) $userRow['time_zone'] : null;

            if ($isActiveAdmin && in_array($action, ['set_plan', 'extend_days', 'gift_days', 'set_expires_at', 'set_started_at', 'pause', 'resume', 'expire_now', 'make_free'], true)) {
                throw new ApiException(
                    'ADMIN_SUBSCRIPTION_PROTECTED',
                    'Active administrator accounts always retain unlimited access.',
                    409
                );
            }

            switch ($action) {
                case 'set_plan':
                    assert($targetPlan !== null && $days !== null);
                    $newExpiresTs = $nowTs + ($days * SubscriptionEvaluator::SECONDS_PER_DAY);
                    if ($currentPlan === SubscriptionEvaluator::PLAN_UNLIMITED || ($currentEffectiveExpiresTs !== null && $newExpiresTs < $currentEffectiveExpiresTs)) {
                        if (!$confirmDowngrade) {
                            throw new ApiException(
                                'DOWNGRADE_CONFIRMATION_REQUIRED',
                                'Reducing subscription validity or leaving unlimited requires confirmDowngrade=true.',
                                409
                            );
                        }
                    }
                    $newPlan = $targetPlan;
                    $newStartedAt = $nowStr;
                    $newExpiresAt = gmdate('Y-m-d H:i:s', $newExpiresTs);
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'extend_days':
                    assert($days !== null);
                    if ($currentPlan === SubscriptionEvaluator::PLAN_UNLIMITED) {
                        throw new ApiException(
                            'VALIDATION_ERROR',
                            'Cannot extend an unlimited subscription by numeric days.',
                            422,
                            ['field' => 'days']
                        );
                    }
                    $addSeconds = $days * SubscriptionEvaluator::SECONDS_PER_DAY;
                    if ($currentPausedTs !== null) {
                        $newPausedRem = max(0, (int) ($currentPausedRem ?? 0)) + $addSeconds;
                    } else {
                        $baseTs = ($currentExpiresTs !== null && $currentExpiresTs > $nowTs) ? $currentExpiresTs : $nowTs;
                        $newExpiresTs = $baseTs + $addSeconds;
                        if ($currentPlan === SubscriptionEvaluator::PLAN_FREE || !in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true)) {
                            $newPlan = $days <= 7 ? SubscriptionEvaluator::PLAN_TRIAL : SubscriptionEvaluator::PLAN_1M;
                            $newStartedAt = $nowStr;
                        } elseif ($newStartedAt === null) {
                            $newStartedAt = $nowStr;
                        }
                        $newExpiresAt = gmdate('Y-m-d H:i:s', $newExpiresTs);
                        $newPausedAt = null;
                        $newPausedRem = null;
                    }
                    break;

                case 'gift_days':
                    assert($days !== null);
                    if ($currentPlan === SubscriptionEvaluator::PLAN_UNLIMITED) {
                        throw new ApiException(
                            'VALIDATION_ERROR',
                            'Cannot gift numeric days to an unlimited subscription.',
                            422,
                            ['field' => 'days']
                        );
                    }
                    $addSeconds = $days * SubscriptionEvaluator::SECONDS_PER_DAY;
                    if ($currentPausedTs !== null) {
                        $newPausedRem = max(0, (int) ($currentPausedRem ?? 0)) + $addSeconds;
                    } else {
                        $baseTs = ($currentExpiresTs !== null && $currentExpiresTs > $nowTs) ? $currentExpiresTs : $nowTs;
                        $newExpiresTs = $baseTs + $addSeconds;
                        if ($targetPlan !== null) {
                            $newPlan = $targetPlan;
                        } elseif ($currentPlan === SubscriptionEvaluator::PLAN_FREE || !in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true)) {
                            $newPlan = $days <= 7 ? SubscriptionEvaluator::PLAN_TRIAL : SubscriptionEvaluator::PLAN_1M;
                            $newStartedAt = $nowStr;
                        } elseif ($newStartedAt === null) {
                            $newStartedAt = $nowStr;
                        }
                        $newExpiresAt = gmdate('Y-m-d H:i:s', $newExpiresTs);
                        $newPausedAt = null;
                        $newPausedRem = null;
                    }
                    break;

                case 'set_started_at':
                    if (!in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true) || $currentPausedTs !== null
                        || $start === null || $start > $nowTs || $currentExpiresTs === null || $start >= $currentExpiresTs) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE','Start must be in the past and before expiry on an unpaused timed plan.',422);
                    }
                    $newStartedAt = gmdate('Y-m-d H:i:s', $start);
                    break;
                case 'set_expires_at':
                    assert($targetExpiresTs !== null);
                    if ($currentPlan === SubscriptionEvaluator::PLAN_UNLIMITED || ($currentEffectiveExpiresTs !== null && $targetExpiresTs < $currentEffectiveExpiresTs)) {
                        if (!$confirmDowngrade) {
                            throw new ApiException(
                                'DOWNGRADE_CONFIRMATION_REQUIRED',
                                'Shortening validity or leaving unlimited requires confirmDowngrade=true.',
                                409
                            );
                        }
                    }
                    if ($targetPlan !== null) {
                        $newPlan = $targetPlan;
                    } elseif (!in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true)) {
                        $newPlan = SubscriptionEvaluator::PLAN_1M;
                    }
                    if ($newStartedAt === null) {
                        $newStartedAt = $nowStr;
                    }
                    $newExpiresAt = gmdate('Y-m-d H:i:s', $targetExpiresTs);
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'pause':
                    if (!in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true)) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE', 'Only active timed subscriptions can be paused.', 422);
                    }
                    if ($currentPausedTs !== null) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE', 'Subscription is already paused.', 422);
                    }
                    if ($currentExpiresTs === null || $currentExpiresTs <= $nowTs) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE', 'Cannot pause an already expired subscription.', 422);
                    }
                    $newPausedAt = $nowStr;
                    $newPausedRem = max(1, $currentExpiresTs - $nowTs);
                    break;

                case 'resume':
                    if ($currentPausedTs === null) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE', 'Subscription is not currently paused.', 422);
                    }
                    $rem = max(0, (int) ($currentPausedRem ?? 0));
                    if ($rem <= 0) {
                        throw new ApiException('INVALID_SUBSCRIPTION_STATE', 'Paused subscription has zero remaining seconds.', 422);
                    }
                    $newExpiresAt = gmdate('Y-m-d H:i:s', $nowTs + $rem);
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'expire_now':
                    if (!$confirmDowngrade) {
                        throw new ApiException(
                            'DOWNGRADE_CONFIRMATION_REQUIRED',
                            'Immediate expiration requires confirmDowngrade=true.',
                            409
                        );
                    }
                    if (!in_array($currentPlan, SubscriptionEvaluator::TIMED_PLANS, true)) {
                        $newPlan = SubscriptionEvaluator::PLAN_1M;
                    }
                    if ($newStartedAt === null) {
                        $newStartedAt = $nowStr;
                    }
                    $newExpiresAt = $nowStr;
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'make_unlimited':
                    $newPlan = SubscriptionEvaluator::PLAN_UNLIMITED;
                    if ($newStartedAt === null) {
                        $newStartedAt = $nowStr;
                    }
                    $newExpiresAt = null;
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'make_free':
                    $hasPaidOrActiveRemaining = $currentPlan === SubscriptionEvaluator::PLAN_UNLIMITED
                        || ($currentEffectiveExpiresTs !== null && $currentEffectiveExpiresTs > $nowTs)
                        || ($currentPausedTs !== null && ($currentPausedRem ?? 0) > 0);
                    if ($hasPaidOrActiveRemaining && !$confirmDowngrade) {
                        throw new ApiException(
                            'DOWNGRADE_CONFIRMATION_REQUIRED',
                            'Downgrading an active subscription to free requires confirmDowngrade=true.',
                            409
                        );
                    }
                    $newPlan = SubscriptionEvaluator::PLAN_FREE;
                    $newStartedAt = $nowStr;
                    $newExpiresAt = null;
                    $newPausedAt = null;
                    $newPausedRem = null;
                    break;

                case 'set_timezone':
                    $newTimeZone = $targetTimeZone;
                    break;
            }

            $newVersion = $currentVersion + 1;

            $upd = $this->pdo->prepare(
                'UPDATE users
                 SET subscription_plan = :plan,
                     subscription_started_at = :started_at,
                     subscription_expires_at = :expires_at,
                     subscription_paused_at = :paused_at,
                     subscription_paused_remaining_seconds = :paused_rem,
                     subscription_note = :note,
                     subscription_version = :sub_ver,
                     time_zone = :tz,
                     updated_at = :updated_at
                 WHERE id = :id'
            );
            $upd->execute([
                'plan' => $newPlan,
                'started_at' => $newStartedAt,
                'expires_at' => $newExpiresAt,
                'paused_at' => $newPausedAt,
                'paused_rem' => $newPausedRem,
                'note' => $newNote,
                'sub_ver' => $newVersion,
                'tz' => $newTimeZone,
                'updated_at' => $nowStr,
                'id' => $targetUserId,
            ]);

            $freshStmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
            $freshStmt->execute(['id' => $targetUserId]);
            $freshRow = $freshStmt->fetch(PDO::FETCH_ASSOC) ?: $userRow;

            $afterEval = $this->evaluator->evaluateUserRow($freshRow, $nowTs);
            $formattedUser = $this->userService->formatAdminUserRow($freshRow, $nowTs);

            $auditDetails = [
                'action' => $action,
                'requestId' => $idempotencyKey,
                'reason' => $reason,
                'expectedVersion' => $expectedVersion,
                'newVersion' => $newVersion,
                'before' => [
                    'plan' => $beforeEval['plan'],
                    'status' => $beforeEval['status'],
                    'startedAt' => $beforeEval['startedAt'],
                    'expiresAt' => $beforeEval['expiresAt'],
                    'pausedAt' => $beforeEval['pausedAt'],
                    'pausedRemainingSeconds' => $beforeEval['pausedRemainingSeconds'],
                    'timeZone' => $beforeEval['timeZone'],
                ],
                'after' => [
                    'plan' => $afterEval['plan'],
                    'status' => $afterEval['status'],
                    'startedAt' => $afterEval['startedAt'],
                    'expiresAt' => $afterEval['expiresAt'],
                    'pausedAt' => $afterEval['pausedAt'],
                    'pausedRemainingSeconds' => $afterEval['pausedRemainingSeconds'],
                    'timeZone' => $afterEval['timeZone'],
                ],
            ];

            $this->pdo->prepare(
                'INSERT INTO audit_logs
                    (actor_user_id, device_id, event_type, target_type, target_id, ip_address, details_json, created_at)
                 VALUES
                    (:actor, NULL, :etype, :ttype, :tid, :ip, :details, :now)'
            )->execute([
                'actor' => $actorAdminId,
                'etype' => 'admin_subscription_' . $action,
                'ttype' => 'user',
                'tid' => $targetPublicId,
                'ip' => $ipAddress,
                'details' => json_encode($auditDetails, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                'now' => $nowStr,
            ]);

            $responsePayload = ['user' => $formattedUser];

            $this->pdo->prepare(
                'INSERT INTO subscription_admin_requests
                    (target_user_id, request_id, request_hash, response_json, created_at)
                 VALUES
                    (:uid, :rid, :rhash, :rjson, :now)'
            )->execute([
                'uid' => $targetUserId,
                'rid' => $idempotencyKey,
                'rhash' => $canonicalHash,
                'rjson' => json_encode($responsePayload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                'now' => $nowStr,
            ]);

            $this->pdo->commit();
            return $responsePayload;
        } catch (ApiException $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Updates central subscription policy settings with validation, version bump, and next-day cap scheduling.
     *
     * @param array<string, mixed> $body
     * @return array<string, mixed>
     */
    public function updatePolicy(
        int $actorAdminId,
        array $body,
        string $ipAddress,
        ?int $nowTs = null
    ): array {
        if (!$this->evaluator->isSchemaReady()) {
            throw new ApiException(
                'MIGRATION_REQUIRED',
                'Subscription schema migration 006 has not been applied yet.',
                503
            );
        }

        $nowTs ??= time();
        $nowStr = gmdate('Y-m-d H:i:s', $nowTs);
        $current = $this->evaluator->getPolicy();

        $enforcementEnabled = array_key_exists('enforcementEnabled', $body)
            ? Validator::requiredBool($body, 'enforcementEnabled')
            : $current['enforcementEnabled'];
        $dailyFreeCap = array_key_exists('dailyFreeCap', $body)
            ? Validator::requiredInt($body, 'dailyFreeCap', 1, 1000)
            : $current['dailyFreeCap'];
        $maxFreeStage = array_key_exists('maxFreeStage', $body)
            ? Validator::requiredInt($body, 'maxFreeStage', 1, 20)
            : $current['maxFreeStage'];
        $trialDays = array_key_exists('trialDays', $body)
            ? Validator::requiredInt($body, 'trialDays', 1, 365)
            : $current['trialDays'];
        $expiringSoonHours = array_key_exists('expiringSoonHours', $body)
            ? Validator::requiredInt($body, 'expiringSoonHours', 1, 720)
            : $current['expiringSoonHours'];
        $offlineLeaseDays = array_key_exists('offlineLeaseDays', $body)
            ? Validator::requiredInt($body, 'offlineLeaseDays', 1, 90)
            : $current['offlineLeaseDays'];

        // Daily quota changes apply from the next UTC calendar day so mid-day cap flips don't disrupt active users.
        $prevCap = $current['previousDailyFreeCap'];
        $effectiveFromDay = $current['dailyCapEffectiveFromDay'];
        if ($dailyFreeCap !== $current['dailyFreeCap']) {
            $todayUtc = gmdate('Y-m-d', $nowTs);
            $currentlyEffective = ($prevCap !== null && $effectiveFromDay !== null && strcmp($todayUtc, $effectiveFromDay) < 0)
                ? $prevCap
                : $current['dailyFreeCap'];
            $prevCap = $currentlyEffective;
            $effectiveFromDay = gmdate('Y-m-d', $nowTs + SubscriptionEvaluator::SECONDS_PER_DAY);
        }

        $newPolicyVersion = $current['policyVersion'] + 1;

        $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare(
                'UPDATE subscription_policies
                 SET policy_version = :ver,
                     enforcement_enabled = :enf,
                     daily_free_cap = :cap,
                     previous_daily_free_cap = :prev_cap,
                     daily_cap_effective_from_day = :eff_day,
                     max_free_stage = :stage,
                     trial_days = :trial,
                     expiring_soon_hours = :exp_hours,
                     offline_lease_days = :lease_days,
                     updated_by = :uid,
                     updated_at = :now
                 WHERE id = 1'
            )->execute([
                'ver' => $newPolicyVersion,
                'enf' => $enforcementEnabled ? 1 : 0,
                'cap' => $dailyFreeCap,
                'prev_cap' => $prevCap,
                'eff_day' => $effectiveFromDay,
                'stage' => $maxFreeStage,
                'trial' => $trialDays,
                'exp_hours' => $expiringSoonHours,
                'lease_days' => $offlineLeaseDays,
                'uid' => $actorAdminId,
                'now' => $nowStr,
            ]);

            $updated = $this->evaluator->getPolicy();

            $this->pdo->prepare(
                'INSERT INTO audit_logs
                    (actor_user_id, device_id, event_type, target_type, target_id, ip_address, details_json, created_at)
                 VALUES
                    (:actor, NULL, :etype, :ttype, :tid, :ip, :details, :now)'
            )->execute([
                'actor' => $actorAdminId,
                'etype' => 'admin_subscription_policy_updated',
                'ttype' => 'subscription_policy',
                'tid' => '1',
                'ip' => $ipAddress,
                'details' => json_encode([
                    'before' => $current,
                    'after' => $updated,
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_THROW_ON_ERROR),
                'now' => $nowStr,
            ]);

            $this->pdo->commit();
            return $updated;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Lists audit history of subscription changes for a target user.
     *
     * @return list<array<string, mixed>>
     */
    public function getUserHistory(string $userIdentifier, int $limit = 50): array
    {
        $target = $this->findUserForUpdate($userIdentifier, '');
        if ($target === null) {
            throw new ApiException('NOT_FOUND', 'User not found.', 404);
        }

        $stmt = $this->pdo->prepare(
            "SELECT a.id, a.event_type, a.ip_address, a.details_json, a.created_at,
                    actor.username AS actor_username, actor.display_name AS actor_display_name
             FROM audit_logs a
             LEFT JOIN users actor ON actor.id = a.actor_user_id
             WHERE a.target_type = 'user'
               AND a.target_id = :pid
               AND a.event_type LIKE 'admin_subscription_%'
             ORDER BY a.id DESC
             LIMIT :lim"
        );
        $stmt->bindValue(':pid', (string) $target['public_id'], PDO::PARAM_STR);
        $stmt->bindValue(':lim', max(1, min($limit, 200)), PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        return array_map(static function (array $r): array {
            $details = is_string($r['details_json']) ? json_decode($r['details_json'], true) : null;
            return [
                'id' => (int) $r['id'],
                'eventType' => (string) $r['event_type'],
                'actorUsername' => $r['actor_username'] !== null ? (string) $r['actor_username'] : null,
                'actorDisplayName' => $r['actor_display_name'] !== null ? (string) $r['actor_display_name'] : null,
                'details' => is_array($details) ? $details : null,
                'createdAt' => str_replace(' ', 'T', (string) $r['created_at']) . 'Z',
            ];
        }, $rows);
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findUserForUpdate(string $identifier, string $forUpdate): ?array
    {
        if (ctype_digit($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1' . $forUpdate);
            $stmt->execute(['id' => (int) $identifier]);
        } elseif (Uuid::isValid($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE public_id = :pid LIMIT 1' . $forUpdate);
            $stmt->execute(['pid' => strtolower($identifier)]);
        } else {
            return null;
        }
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /**
     * @param array<string, mixed> $row
     */
    private function effectiveExpiryTimestamp(array $row, int $nowTs): ?int
    {
        $pausedAt = SubscriptionEvaluator::parseUtcTimestamp(isset($row['subscription_paused_at']) ? (string) $row['subscription_paused_at'] : null);
        if ($pausedAt !== null) {
            $rem = max(0, (int) ($row['subscription_paused_remaining_seconds'] ?? 0));
            return $nowTs + $rem;
        }
        return SubscriptionEvaluator::parseUtcTimestamp(isset($row['subscription_expires_at']) ? (string) $row['subscription_expires_at'] : null);
    }
}

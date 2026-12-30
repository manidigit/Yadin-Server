<?php
declare(strict_types=1);

namespace Yadin\Services;

use DateTimeImmutable;
use DateTimeZone;
use PDO;
use Yadin\Http\ApiException;

/**
 * Single authoritative server-side evaluator for user subscription status and feature entitlements.
 * All time comparisons use UTC seconds precision.
 */
final class SubscriptionEvaluator
{
    public const PLAN_FREE = 'free';
    public const PLAN_TRIAL = 'trial';
    public const PLAN_1M = '1m';
    public const PLAN_3M = '3m';
    public const PLAN_6M = '6m';
    public const PLAN_12M = '12m';
    public const PLAN_UNLIMITED = 'unlimited';

    public const ALLOWED_PLANS = [
        self::PLAN_FREE,
        self::PLAN_TRIAL,
        self::PLAN_1M,
        self::PLAN_3M,
        self::PLAN_6M,
        self::PLAN_12M,
        self::PLAN_UNLIMITED,
    ];

    public const TIMED_PLANS = [
        self::PLAN_TRIAL,
        self::PLAN_1M,
        self::PLAN_3M,
        self::PLAN_6M,
        self::PLAN_12M,
    ];

    public const FIXED_PLAN_DAYS = [
        self::PLAN_1M => 30,
        self::PLAN_3M => 90,
        self::PLAN_6M => 180,
        self::PLAN_12M => 365,
    ];

    public const SECONDS_PER_DAY = 86400;

    /**
     * Single server-side fallback policy (mirrors web/js/domain/subscriptionEntitlement.js DEFAULT_POLICY).
     * Active values are loaded from subscription_policies row id=1 when schema migration 006 is present.
     */
    public const DEFAULT_POLICY = [
        'policyVersion' => 1,
        'enforcementEnabled' => true,
        'dailyFreeCap' => 20,
        'previousDailyFreeCap' => null,
        'dailyCapEffectiveFromDay' => null,
        'maxFreeStage' => 3,
        'trialDays' => 7,
        'expiringSoonHours' => 72,
        'offlineLeaseDays' => 7,
        'updatedAt' => null,
    ];

    private ?bool $cachedSchemaReady = null;
    private bool $loggedUnreadySchemaWarning = false;

    public function __construct(private readonly PDO $pdo) {}

    /**
     * Checks read-only whether migration 006 schema is present. Never executes DDL.
     */
    public function isSchemaReady(): bool
    {
        if ($this->cachedSchemaReady !== null) {
            return $this->cachedSchemaReady;
        }

        try {
            $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
            if ($driver === 'sqlite') {
                $tblStmt = $this->pdo->query("SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'subscription_policies' LIMIT 1");
                $hasPolicyTbl = $tblStmt !== false && $tblStmt->fetchColumn() !== false;
                $colsStmt = $this->pdo->query('PRAGMA table_info(users)');
                $cols = $colsStmt !== false ? ($colsStmt->fetchAll(PDO::FETCH_ASSOC) ?: []) : [];
                $hasUserCol = false;
                foreach ($cols as $col) {
                    if (($col['name'] ?? '') === 'subscription_plan') {
                        $hasUserCol = true;
                        break;
                    }
                }
                $this->cachedSchemaReady = $hasPolicyTbl && $hasUserCol;
                return $this->cachedSchemaReady;
            }

            $tblStmt = $this->pdo->prepare(
                'SELECT 1 FROM information_schema.TABLES WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t LIMIT 1'
            );
            $tblStmt->execute(['t' => 'subscription_policies']);
            $hasPolicyTbl = $tblStmt->fetchColumn() !== false;

            $colStmt = $this->pdo->prepare(
                'SELECT 1 FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = :t AND COLUMN_NAME = :c LIMIT 1'
            );
            $colStmt->execute(['t' => 'users', 'c' => 'subscription_plan']);
            $hasUserCol = $colStmt->fetchColumn() !== false;

            $this->cachedSchemaReady = $hasPolicyTbl && $hasUserCol;
            if (!$this->cachedSchemaReady) {
                $this->logUnreadySchemaWarning();
            }
            return $this->cachedSchemaReady;
        } catch (\Throwable) {
            $this->cachedSchemaReady = false;
            $this->logUnreadySchemaWarning();
            return false;
        }
    }

    private function logUnreadySchemaWarning(): void
    {
        if ($this->loggedUnreadySchemaWarning) {
            return;
        }
        $this->loggedUnreadySchemaWarning = true;
        error_log('SubscriptionEvaluator WARNING: migration 006 schema is not ready; enforcement is disabled and fallback UNLIMITED access is active to prevent lockout.');
    }

    /**
     * @return array{
     *   policyVersion: int,
     *   enforcementEnabled: bool,
     *   dailyFreeCap: int,
     *   previousDailyFreeCap: ?int,
     *   dailyCapEffectiveFromDay: ?string,
     *   maxFreeStage: int,
     *   trialDays: int,
     *   expiringSoonHours: int,
     *   offlineLeaseDays: int,
     *   updatedAt: ?string
     * }
     */
    public function getPolicy(): array
    {
        $defaults = self::DEFAULT_POLICY;

        if (!$this->isSchemaReady()) {
            $defaults['enforcementEnabled'] = false;
            return $defaults;
        }

        $row = $this->pdo->query('SELECT * FROM subscription_policies WHERE id = 1 LIMIT 1')->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            return $defaults;
        }

        $updatedAtTs = self::parseUtcTimestamp(isset($row['updated_at']) ? (string) $row['updated_at'] : null);

        return [
            'policyVersion' => max(1, (int) ($row['policy_version'] ?? $defaults['policyVersion'])),
            'enforcementEnabled' => ((int) ($row['enforcement_enabled'] ?? ($defaults['enforcementEnabled'] ? 1 : 0))) === 1,
            'dailyFreeCap' => max(1, (int) ($row['daily_free_cap'] ?? $defaults['dailyFreeCap'])),
            'previousDailyFreeCap' => $row['previous_daily_free_cap'] !== null ? max(1, (int) $row['previous_daily_free_cap']) : null,
            'dailyCapEffectiveFromDay' => $row['daily_cap_effective_from_day'] !== null ? (string) $row['daily_cap_effective_from_day'] : null,
            'maxFreeStage' => max(1, min(20, (int) ($row['max_free_stage'] ?? $defaults['maxFreeStage']))),
            'trialDays' => max(1, (int) ($row['trial_days'] ?? $defaults['trialDays'])),
            'expiringSoonHours' => max(1, (int) ($row['expiring_soon_hours'] ?? $defaults['expiringSoonHours'])),
            'offlineLeaseDays' => max(1, (int) ($row['offline_lease_days'] ?? $defaults['offlineLeaseDays'])),
            'updatedAt' => $updatedAtTs !== null ? gmdate('Y-m-d\TH:i:s\Z', $updatedAtTs) : null,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function getPolicyForTimeZone(?string $timeZone, ?int $nowTs = null, ?array $policy = null): array
    {
        $nowTs ??= time();
        $policy ??= $this->getPolicy();
        $tz = self::normalizeTimeZone($timeZone) ?? 'UTC';
        $todayDay = self::quotaDayForTimestamp($nowTs, $tz);

        $effectiveCap = $policy['dailyFreeCap'];
        if (
            $policy['previousDailyFreeCap'] !== null
            && $policy['dailyCapEffectiveFromDay'] !== null
            && strcmp($todayDay, $policy['dailyCapEffectiveFromDay']) < 0
        ) {
            $effectiveCap = $policy['previousDailyFreeCap'];
        }

        $policy['effectiveDailyFreeCap'] = $effectiveCap;
        return $policy;
    }

    /**
     * Resolves default duration in days (fixed 24h periods) for a timed plan.
     */
    public function defaultDaysForPlan(string $plan): ?int
    {
        if ($plan === self::PLAN_TRIAL) {
            return $this->getPolicy()['trialDays'];
        }
        return self::FIXED_PLAN_DAYS[$plan] ?? null;
    }

    /**
     * Evaluates subscription status and entitlements strictly from UTC server time.
     *
     * @param array<string, mixed> $userRow
     * @return array<string, mixed>
     */
    public function evaluateUserRow(array $userRow, ?int $nowTs = null, ?array $policy = null): array
    {
        $nowTs ??= time();
        $rawTimeZone = isset($userRow['time_zone']) ? trim((string) $userRow['time_zone']) : '';
        $validTimeZone = self::normalizeTimeZone($rawTimeZone !== '' ? $rawTimeZone : null);
        $evalTimeZone = $validTimeZone ?? 'UTC';
        $policy = $this->getPolicyForTimeZone($evalTimeZone, $nowTs, $policy);

        if (!$this->isSchemaReady()) {
            return [
                'plan' => self::PLAN_UNLIMITED,
                'status' => 'UNLIMITED',
                'isActive' => true,
                'isUnlimited' => true,
                'startedAt' => null,
                'expiresAt' => null,
                'pausedAt' => null,
                'pausedRemainingSeconds' => null,
                'serverNow' => gmdate('Y-m-d\TH:i:s\Z', $nowTs),
                'daysRemaining' => null,
                'offlineValidUntil' => gmdate('Y-m-d\TH:i:s\Z', $nowTs + ($policy['offlineLeaseDays'] * self::SECONDS_PER_DAY)),
                'policyVersion' => $policy['policyVersion'],
                'enforcementEnabled' => false,
                'timeZone' => $validTimeZone,
                'policy' => [
                    'policyVersion' => $policy['policyVersion'],
                    'enforcementEnabled' => false,
                    'dailyFreeCap' => $policy['dailyFreeCap'],
                    'previousDailyFreeCap' => $policy['previousDailyFreeCap'],
                    'dailyCapEffectiveFromDay' => $policy['dailyCapEffectiveFromDay'],
                    'effectiveDailyFreeCap' => $policy['effectiveDailyFreeCap'],
                    'maxFreeStage' => $policy['maxFreeStage'],
                    'trialDays' => $policy['trialDays'],
                    'expiringSoonHours' => $policy['expiringSoonHours'],
                    'offlineLeaseDays' => $policy['offlineLeaseDays'],
                ],
                'entitlements' => [
                    'maxDailyReviews' => null,
                    'maxNewPublicStage' => 20,
                    'canActivateFsrs' => true,
                    'canContinueFsrs' => true,
                    'canSync' => true,
                    'canBatchImport' => true,
                ],
            ];
        }

        $role = (string) ($userRow['role'] ?? 'member');
        $userStatus = (string) ($userRow['status'] ?? 'active');
        $plan = strtolower(trim((string) ($userRow['subscription_plan'] ?? self::PLAN_FREE)));
        $startedTs = self::parseUtcTimestamp(isset($userRow['subscription_started_at']) ? (string) $userRow['subscription_started_at'] : null);
        $expiresTs = self::parseUtcTimestamp(isset($userRow['subscription_expires_at']) ? (string) $userRow['subscription_expires_at'] : null);
        $pausedTs = self::parseUtcTimestamp(isset($userRow['subscription_paused_at']) ? (string) $userRow['subscription_paused_at'] : null);
        $pausedRemainingRaw = $userRow['subscription_paused_remaining_seconds'] ?? null;
        $pausedRemainingSeconds = $pausedRemainingRaw !== null ? max(0, (int) $pausedRemainingRaw) : null;

        $status = 'FREE';
        $effectivePlan = $plan;
        $isActive = false;
        $isUnlimited = false;
        $daysRemaining = 0;
        $offlineValidUntilTs = null;

        // Evaluation priority matches docs/SUBSCRIPTION_FEATURE_ROADMAP.md Section 2 exactly:
        // 1a. Active admin -> UNLIMITED (fully exempt from offline lease and clock-drift restrictions)
        if ($role === 'admin' && $userStatus === 'active') {
            $effectivePlan = self::PLAN_UNLIMITED;
            $status = 'UNLIMITED';
            $isActive = true;
            $isUnlimited = true;
            $daysRemaining = null;
            $offlineValidUntilTs = null;
        } elseif ($plan === self::PLAN_UNLIMITED) {
            // 1b. Regular unlimited plan -> UNLIMITED with offline lease verification
            $status = 'UNLIMITED';
            $isActive = true;
            $isUnlimited = true;
            $daysRemaining = null;
            $offlineValidUntilTs = $nowTs + ($policy['offlineLeaseDays'] * self::SECONDS_PER_DAY);
        } elseif ($pausedTs !== null) {
            // 2. Paused timed subscription
            $status = 'PAUSED';
            $isActive = false;
            $isUnlimited = false;
            $rem = $pausedRemainingSeconds ?? 0;
            $daysRemaining = $rem > 0 ? (int) ceil($rem / self::SECONDS_PER_DAY) : 0;
            $offlineValidUntilTs = null;
        } elseif ($plan === self::PLAN_FREE) {
            // 3. Free plan (no expiration date, basic access)
            $status = 'FREE';
            $isActive = false;
            $isUnlimited = false;
            $daysRemaining = 0;
            $offlineValidUntilTs = null;
        } elseif (!in_array($plan, self::TIMED_PLANS, true) || $expiresTs === null) {
            // 4. Timed plan missing expires_at or corrupted plan -> INVALID (Basic + logged error)
            $userIdent = (string) ($userRow['public_id'] ?? $userRow['id'] ?? 'unknown');
            error_log("SubscriptionEvaluator INVALID state: user={$userIdent}, plan={$plan}");
            $status = 'INVALID';
            $isActive = false;
            $isUnlimited = false;
            $daysRemaining = 0;
            $offlineValidUntilTs = null;
        } else {
            // 5. Timed plan second-precision comparison in UTC
            $remainingSeconds = $expiresTs - $nowTs;
            if ($remainingSeconds <= 0) {
                $status = 'EXPIRED';
                $isActive = false;
                $isUnlimited = false;
                $daysRemaining = 0;
                $offlineValidUntilTs = null;
            } else {
                $expiringSoonSeconds = ((int) $policy['expiringSoonHours']) * 3600;
                $status = ($remainingSeconds <= $expiringSoonSeconds) ? 'EXPIRING_SOON' : 'ACTIVE';
                $isActive = true;
                $isUnlimited = false;
                $daysRemaining = (int) ceil($remainingSeconds / self::SECONDS_PER_DAY);
                $offlineValidUntilTs = min($expiresTs, $nowTs + ($policy['offlineLeaseDays'] * self::SECONDS_PER_DAY));
            }
        }

        if (!$policy['enforcementEnabled'] || $isActive) {
            $entitlements = [
                'maxDailyReviews' => null,
                'maxNewPublicStage' => 20,
                'canActivateFsrs' => true,
                'canContinueFsrs' => true,
                'canSync' => true,
                'canBatchImport' => true,
            ];
        } else {
            $entitlements = [
                'maxDailyReviews' => (int) $policy['effectiveDailyFreeCap'],
                'maxNewPublicStage' => (int) $policy['maxFreeStage'],
                'canActivateFsrs' => false,
                'canContinueFsrs' => true,
                'canSync' => true,
                'canBatchImport' => false,
            ];
        }

        return [
            'plan' => $effectivePlan,
            'status' => $status,
            'isActive' => $isActive,
            'isUnlimited' => $isUnlimited,
            'startedAt' => $startedTs !== null ? gmdate('Y-m-d\TH:i:s\Z', $startedTs) : null,
            'expiresAt' => $expiresTs !== null ? gmdate('Y-m-d\TH:i:s\Z', $expiresTs) : null,
            'pausedAt' => $pausedTs !== null ? gmdate('Y-m-d\TH:i:s\Z', $pausedTs) : null,
            'pausedRemainingSeconds' => $status === 'PAUSED' ? ($pausedRemainingSeconds ?? 0) : null,
            'serverNow' => gmdate('Y-m-d\TH:i:s\Z', $nowTs),
            'daysRemaining' => $daysRemaining,
            'offlineValidUntil' => $offlineValidUntilTs !== null ? gmdate('Y-m-d\TH:i:s\Z', $offlineValidUntilTs) : null,
            'policyVersion' => $policy['policyVersion'],
            'enforcementEnabled' => $policy['enforcementEnabled'],
            'timeZone' => $validTimeZone,
            'policy' => [
                'policyVersion' => $policy['policyVersion'],
                'enforcementEnabled' => $policy['enforcementEnabled'],
                'dailyFreeCap' => $policy['dailyFreeCap'],
                'previousDailyFreeCap' => $policy['previousDailyFreeCap'],
                'dailyCapEffectiveFromDay' => $policy['dailyCapEffectiveFromDay'],
                'effectiveDailyFreeCap' => $policy['effectiveDailyFreeCap'],
                'maxFreeStage' => $policy['maxFreeStage'],
                'trialDays' => $policy['trialDays'],
                'expiringSoonHours' => $policy['expiringSoonHours'],
                'offlineLeaseDays' => $policy['offlineLeaseDays'],
            ],
            'entitlements' => $entitlements,
        ];
    }

    /**
     * Fetches fresh user row by internal ID and builds the public subscription payload.
     *
     * @return array<string, mixed>
     */
    public function evaluateUserById(int $userId, ?int $nowTs = null): array
    {
        if (!$this->isSchemaReady()) {
            return $this->evaluateUserRow(['id' => $userId, 'role' => 'member', 'status' => 'active'], $nowTs);
        }

        $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            throw new ApiException('NOT_FOUND', 'User not found.', 404);
        }
        return $this->evaluateUserRow($row, $nowTs);
    }

    /**
     * Enforces an entitlement flag on a restricted server endpoint.
     */
    public function requireEntitlement(
        int $userId,
        string $entitlementKey,
        string $message = 'This feature requires an active subscription.',
        ?int $nowTs = null
    ): void {
        $eval = $this->evaluateUserById($userId, $nowTs);
        if (!($eval['enforcementEnabled'] ?? true)) {
            return;
        }
        $allowed = (bool) ($eval['entitlements'][$entitlementKey] ?? false);
        if (!$allowed) {
            throw new ApiException(
                'FEATURE_REQUIRES_SUBSCRIPTION',
                $message,
                403,
                [
                    'feature' => $entitlementKey,
                    'subscriptionStatus' => $eval['status'],
                ]
            );
        }
    }

    public static function normalizeTimeZone(?string $tz): ?string
    {
        if ($tz === null) {
            return null;
        }
        $trimmed = trim($tz);
        if ($trimmed === '' || strlen($trimmed) > 64) {
            return null;
        }
        if ($trimmed === 'UTC' || $trimmed === 'Z') {
            return 'UTC';
        }
        static $validZones = null;
        if ($validZones === null) {
            $validZones = array_flip(DateTimeZone::listIdentifiers());
        }
        return isset($validZones[$trimmed]) ? $trimmed : null;
    }

    public static function quotaDayForTimestamp(int $timestampSeconds, ?string $timeZone): string
    {
        $tzName = self::normalizeTimeZone($timeZone) ?? 'UTC';
        $dt = (new DateTimeImmutable('@' . $timestampSeconds))->setTimezone(new DateTimeZone($tzName));
        return $dt->format('Y-m-d');
    }

    public static function parseUtcTimestamp(?string $value): ?int
    {
        if ($value === null) {
            return null;
        }
        $trimmed = trim($value);
        if ($trimmed === '') {
            return null;
        }
        try {
            $dt = new DateTimeImmutable($trimmed, new DateTimeZone('UTC'));
            return $dt->getTimestamp();
        } catch (\Throwable) {
            return null;
        }
    }
}

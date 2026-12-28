<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Validation\Validator;

/** Admin-only reads and writes. Never join private fields onto the sync payload. */
trait AdminDirectory
{
    // ISO 3166-1 alpha-2, independent of optional PHP intl.
    private const COUNTRIES = 'AD AE AF AG AI AL AM AO AQ AR AS AT AU AW AX AZ BA BB BD BE BF BG BH BI BJ BL BM BN BO BQ BR BS BT BV BW BY BZ '
        .'CA CC CD CF CG CH CI CK CL CM CN CO CR CU CV CW CX CY CZ DE DJ DK DM DO DZ EC EE EG EH ER ES ET FI FJ FK FM FO FR '
        .'GA GB GD GE GF GG GH GI GL GM GN GP GQ GR GS GT GU GW GY HK HM HN HR HT HU ID IE IL IM IN IO IQ IR IS IT JE JM JO JP '
        .'KE KG KH KI KM KN KP KR KW KY KZ LA LB LC LI LK LR LS LT LU LV LY MA MC MD ME MF MG MH MK ML MM MN MO MP MQ MR MS MT MU MV MW MX MY MZ '
        .'NA NC NE NF NG NI NL NO NP NR NU NZ OM PA PE PF PG PH PK PL PM PN PR PS PT PW PY QA RE RO RS RU RW '
        .'SA SB SC SD SE SG SH SI SJ SK SL SM SN SO SR SS ST SV SX SY SZ TC TD TF TG TH TJ TK TL TM TN TO TR TT TV TW TZ UA UG UM US UY UZ '
        .'VA VC VE VG VI VN VU WF WS YE YT ZA ZM ZW';

    private const PROFILE = [
        'firstName' => 'first_name', 'lastName' => 'last_name', 'phone' => 'phone_e164',
        'birthDate' => 'birth_date', 'countryCode' => 'country_code', 'privateNote' => 'private_note',
    ];

    public function profilesReady(): bool
    {
        try {
            $this->pdo->query('SELECT u.admin_profile_version,p.private_note FROM users u LEFT JOIN admin_user_profiles p ON p.user_id=u.id WHERE 1=0');
            return true;
        } catch (\PDOException $e) {
            if (in_array($e->getCode(), ['42S02', '42S22'], true) || str_contains($e->getMessage(), 'no such')) {
                return false;
            }
            throw $e;
        }
    }

    private function profileTarget(string $id): array
    {
        if (!$this->profilesReady()) {
            throw new ApiException('MIGRATION_REQUIRED', 'Apply admin profile migration first.', 503);
        }
        return $this->findUserByIdOrPublicId($id) ?? throw new ApiException('NOT_FOUND', 'User not found.', 404);
    }

    public function directory(array $query, int $limit): array
    {
        if (!$this->profilesReady()) {
            throw new ApiException('MIGRATION_REQUIRED', 'Admin profiles not ready.', 503);
        }
        $page = isset($query['page']) ? filter_var($query['page'], FILTER_VALIDATE_INT) : 1;
        $sort = $query['sort'] ?? 'createdAt';
        $order = $query['order'] ?? 'desc';
        if ($page < 1 || $page > 10000000 || !in_array($sort, ['createdAt','lastLoginAt','displayName','expiresAt'], true)
            || !in_array($order, ['asc','desc'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid page or sort.', 422);
        }
        $needle = trim(Validator::optionalString($query, 'q', 150) ?? '');
        $filter = strtoupper(Validator::optionalString($query, 'subscriptionFilter', 32) ?? 'ALL');
        $summary = ['total'=>0, 'activeAccounts'=>0, 'expiringSoon'=>0, 'expired'=>0];
        $now = time();
        $items = [];
        $policy = $this->evaluator->getPolicy();
        $sql = 'SELECT u.id,u.public_id,u.username,u.email,u.display_name,u.role,u.status,u.created_at,
            u.updated_at,u.last_login_at,u.time_zone,u.subscription_plan,u.subscription_started_at,
            u.subscription_expires_at,u.subscription_paused_at,u.subscription_paused_remaining_seconds,
            u.subscription_version,p.first_name,p.last_name,p.phone_e164
            FROM users u LEFT JOIN admin_user_profiles p ON p.user_id=u.id';
        foreach ($this->pdo->query($sql, PDO::FETCH_ASSOC) as $row) {
            $item = $this->formatAdminUserRow($row, $now, $policy);
            $status = $item['subscription']['status'];
            $summary['total']++;
            $summary['activeAccounts'] += (int) ($row['status'] === 'active');
            $summary['expiringSoon'] += (int) ($status === 'EXPIRING_SOON');
            $summary['expired'] += (int) ($status === 'EXPIRED');
            if (($query['role'] ?? '') !== '' && $query['role'] !== $row['role']) continue;
            if (($query['status'] ?? '') !== '' && $query['status'] !== $row['status']) continue;
            if ($filter !== '' && $filter !== 'ALL' && $filter !== $status
                && !($filter === 'ACTIVE' && $status === 'EXPIRING_SOON')) continue;
            $haystack = implode(' ', [$row['display_name'],$row['username'],$row['email'],$row['first_name'],$row['last_name'],$row['phone_e164']]);
            if ($needle !== '' && mb_stripos($haystack, $needle) === false) continue;
            unset($item['subscription']['policy'], $item['subscription']['entitlements'], $item['subscriptionNote']);
            $items[] = $item;
        }
        usort($items, static function ($a, $b) use ($sort, $order) {
            $x = $sort === 'expiresAt' ? $a['subscription']['expiresAt'] : $a[$sort];
            $y = $sort === 'expiresAt' ? $b['subscription']['expiresAt'] : $b[$sort];
            if (($x === null) !== ($y === null)) return $x === null ? 1 : -1;
            return (($order === 'asc' ? 1 : -1) * strcasecmp((string)$x, (string)$y)) ?: strcmp($a['id'], $b['id']);
        });
        $filteredTotal = count($items);
        $page = min($page, max(1, (int)ceil($filteredTotal / $limit)));
        $items = array_slice($items, ($page - 1) * $limit, $limit);
        return compact('items','page','limit','filteredTotal','summary') + ['asOf'=>gmdate('c',$now)];
    }

    public function profileDetails(string $id): array
    {
        $row = $this->profileTarget($id);
        $st = $this->pdo->prepare('SELECT * FROM admin_user_profiles WHERE user_id=?');
        $st->execute([$row['id']]);
        $data = $st->fetch(PDO::FETCH_ASSOC) ?: [];
        $profile = [];
        foreach (self::PROFILE as $key => $column) $profile[$key] = $data[$column] ?? null;
        return $this->formatAdminUserRow($row) + ['profile'=>$profile,'profileVersion'=>(int)$row['admin_profile_version']];
    }

    private function writeProfile(int $id, mixed $input): void
    {
        if (!is_array($input) || array_diff_key($input, self::PROFILE)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid profile.', 422);
        }
        if (!$input) return;
        $values = [];
        foreach ($input as $key => $raw) {
            $value = Validator::optionalString($input, $key, $key === 'privateNote' ? 2000 : 120);
            if ($value !== null && $value !== '') {
                if ($key === 'countryCode') $value = strtoupper($value);
                if ($key === 'phone') $value = preg_replace('/[\s()-]+/', '', $value);
                $valid = match ($key) {
                    'phone' => preg_match('/^\+[1-9][0-9]{1,14}$/D', $value),
                    'countryCode' => preg_match('/^[A-Z]{2}$/D', $value)
                        && in_array($value, explode(' ', self::COUNTRIES), true),
                    'birthDate' => preg_match('/^[1-9]\d{3}-\d\d-\d\d$/D', $value)
                        && \DateTimeImmutable::createFromFormat('!Y-m-d', $value)?->format('Y-m-d') === $value
                        && $value <= gmdate('Y-m-d'),
                    default => true,
                };
                if (!$valid) throw new ApiException('VALIDATION_ERROR', 'Invalid '.$key, 422, ['field'=>$key]);
            }
            $values[self::PROFILE[$key]] = $value === '' ? null : $value;
        }
        $now = gmdate('Y-m-d H:i:s');
        $check = $this->pdo->prepare('SELECT user_id FROM admin_user_profiles WHERE user_id=?');
        $check->execute([$id]);
        if (!$check->fetchColumn()) {
            $this->pdo->prepare('INSERT INTO admin_user_profiles (user_id,created_at,updated_at) VALUES (?,?,?)')->execute([$id,$now,$now]);
        }
        $values['updated_at'] = $now;
        $set = implode('=?, ', array_keys($values)).'=?';
        $this->pdo->prepare("UPDATE admin_user_profiles SET $set WHERE user_id=?")->execute([...array_values($values),$id]);
    }

    public function adminTransaction(int $actor, callable $work): array
    {
        $this->pdo->beginTransaction();
        try {
            $lock = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? '' : ' FOR UPDATE';
            $admins = $this->pdo->query("SELECT id FROM users WHERE role='admin' AND status='active' ORDER BY id".$lock)->fetchAll(PDO::FETCH_COLUMN);
            if (!in_array($actor, array_map('intval',$admins), true)) throw new ApiException('FORBIDDEN','Administrator required.',403);
            $result = $work();
            $this->pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) $this->pdo->rollBack();
            if ($e instanceof \PDOException && ($e->errorInfo[1] ?? null) === 1062) {
                throw new ApiException('USER_EXISTS','Username or email is already in use.',409);
            }
            throw $e;
        }
    }

    public function createProfile(array $user, mixed $input): array
    {
        $row = $this->profileTarget($user['id']);
        $this->writeProfile((int)$row['id'], $input);
        return $this->profileDetails($user['id']);
    }

    public function editAccount(int $actor, string $id, array $body, string $ip): array
    {
        $row = $this->profileTarget($id);
        if (array_diff_key($body, array_flip(['username','email','displayName','status','role','expectedProfileVersion','profile']))) {
            throw new ApiException('VALIDATION_ERROR','Unsupported account field.',422);
        }
        if (array_intersect(['username','email','profile','expectedProfileVersion'],array_keys($body))
            && Validator::requiredInt($body,'expectedProfileVersion',1) !== (int)$row['admin_profile_version']) {
            throw new ApiException('PROFILE_CONFLICT','Profile changed. Reload before saving.',409);
        }
        $username = array_key_exists('username',$body) ? strtolower(Validator::requiredUsername($body,'username')) : $row['username'];
        $email = array_key_exists('email',$body) ? Validator::optionalEmail($body,'email') : $row['email'];
        $email = $email === null ? null : strtolower($email);
        $check = $this->pdo->prepare('SELECT id FROM users WHERE id<>? AND (username=? OR email=? OR username=? OR email=?) LIMIT 1');
        $check->execute([$row['id'],$username,$email,$email,$username]);
        if ($check->fetchColumn()) throw new ApiException('USER_EXISTS','Username or email is already in use.',409);
        $this->pdo->prepare('UPDATE users SET username=?,email=?,admin_profile_version=admin_profile_version+1 WHERE id=?')
            ->execute([$username,$email,$row['id']]);
        if (array_key_exists('profile',$body)) $this->writeProfile((int)$row['id'],$body['profile']);
        $this->updateUser($actor,$id,$body['displayName'] ?? null,$body['status'] ?? null,$body['role'] ?? null,$ip);
        $this->auditLogger->log('admin_profile_saved',$actor,null,'user',$row['public_id'],$ip,
            ['fields'=>array_keys($body),'profileFields'=>array_keys($body['profile'] ?? [])]);
        return $this->profileDetails($id);
    }

    public function adminDevices(string $id): array
    {
        $row = $this->profileTarget($id);
        $st = $this->pdo->prepare('SELECT id,device_name,platform,last_seen_at,last_sync_at,revoked_at FROM devices WHERE user_id=? ORDER BY last_seen_at DESC');
        $st->execute([$row['id']]);
        return $st->fetchAll(PDO::FETCH_ASSOC);
    }

    public function removeDevice(int $actor, string $id, int $device, string $ip): void
    {
        $row = $this->profileTarget($id);
        if (!$this->tokenService->revokeDeviceForUser((int)$row['id'],$device)) {
            throw new ApiException('NOT_FOUND','Device not found.',404);
        }
        $this->auditLogger->log('admin_device_revoked',$actor,null,'user',$row['public_id'],$ip,['deviceId'=>$device]);
    }

    public function learningSummary(string $id, string $direction): array
    {
        if (!in_array($direction, ['NORMAL', 'REVERSE'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid direction.', 422);
        }
        $row = $this->profileTarget($id);
        $uid = (int) $row['id'];
        $tz = (string) ($row['time_zone'] ?? 'UTC');

        $useUcs = \Yadin\Support\V5CutoverConfig::isLazyCardStateReadsEnabled() && $this->hasUserCardStateTable();
        if ($useUcs) {
            return $this->buildLearningSummaryFromSource($uid, $direction, $tz, 'user_card_state');
        }
        return $this->buildLearningSummaryFromSource($uid, $direction, $tz, 'user_learning_states');
    }

    /**
     * Compares legacy user_learning_states summary against user_card_state summary
     * for a single user and learning direction without mutating any data.
     *
     * @return array<string, mixed>
     */
    public function compareLearningSummary(string $id, string $direction): array
    {
        if (!in_array($direction, ['NORMAL', 'REVERSE'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid direction.', 422);
        }
        $row = $this->profileTarget($id);
        $uid = (int) $row['id'];
        $tz = (string) ($row['time_zone'] ?? 'UTC');

        $legacy = $this->buildLearningSummaryFromSource($uid, $direction, $tz, 'user_learning_states');
        $ucsAvailable = $this->hasUserCardStateTable();
        $ucs = $ucsAvailable
            ? $this->buildLearningSummaryFromSource($uid, $direction, $tz, 'user_card_state')
            : null;

        $diff = null;
        $matches = false;
        if ($ucs !== null) {
            $diff = [
                'practicedCount' => (int) $ucs['practicedCount'] - (int) $legacy['practicedCount'],
                'learnedCount' => (int) $ucs['learnedCount'] - (int) $legacy['learnedCount'],
                'streakDays' => (int) $ucs['streakDays'] - (int) $legacy['streakDays'],
            ];
            $matches = $diff['practicedCount'] === 0
                && $diff['learnedCount'] === 0
                && $diff['streakDays'] === 0;
        }

        return [
            'direction' => $direction,
            'userCardStateAvailable' => $ucsAvailable,
            'matches' => $matches,
            'diff' => $diff,
            'legacy' => $legacy,
            'userCardState' => $ucs,
        ];
    }

    private function hasUserCardStateTable(): bool
    {
        try {
            $this->pdo->query('SELECT 1 FROM user_card_state LIMIT 0');
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    /**
     * @return array<string, mixed>
     */
    private function buildLearningSummaryFromSource(int $uid, string $direction, string $timeZone, string $source): array
    {
        $isUcs = ($source === 'user_card_state');
        $table = $isUcs ? 'user_card_state' : 'user_learning_states';
        $practicedExpr = $isUcs
            ? "last_reviewed_day IS NOT NULL OR stage <> 'DAILY' OR sm2_repetitions > 0 OR fsrs_reps > 0 OR total_reviews > 0"
            : "last_reviewed_day IS NOT NULL OR stage <> 'DAILY' OR sm2_repetitions > 0 OR fsrs_reps > 0";

        $st = $this->pdo->prepare(
            "SELECT COUNT(DISTINCT CASE WHEN {$practicedExpr} THEN concept_id END) practiced,
                    COUNT(DISTINCT CASE WHEN stage = 'LEARNED' THEN concept_id END) learned
             FROM {$table} s
             JOIN concepts c ON c.id = s.concept_id
             WHERE s.user_id = ? AND s.direction = ? AND s.deleted_at IS NULL
               AND c.active = 1 AND c.deleted_at IS NULL
               AND ((c.owner_user_id IS NULL AND c.status = 'published') OR c.owner_user_id = s.user_id)"
        );
        $st->execute([$uid, $direction]);
        $counts = $st->fetch(PDO::FETCH_ASSOC) ?: ['practiced' => 0, 'learned' => 0];

        $st = $this->pdo->prepare('SELECT COUNT(*) FROM user_achievements WHERE user_id = ? AND unlocked_at IS NOT NULL');
        $st->execute([$uid]);
        $achievements = (int) $st->fetchColumn();

        $st = $this->pdo->prepare('SELECT MAX(last_sync_at) FROM devices WHERE user_id = ?');
        $st->execute([$uid]);
        $sync = $st->fetchColumn();

        $st = $this->pdo->prepare('SELECT reviewed_day, MAX(reviewed_at) latest FROM user_review_history WHERE user_id = ? GROUP BY reviewed_day ORDER BY reviewed_day DESC');
        $st->execute([$uid]);
        $days = $st->fetchAll(PDO::FETCH_KEY_PAIR) ?: [];
        $latest = $days ? (int) max($days) : null;

        $st = $this->pdo->prepare(
            "SELECT DISTINCT last_reviewed_day
             FROM {$table} s
             JOIN concepts c ON c.id = s.concept_id
             WHERE s.user_id = ? AND s.deleted_at IS NULL
               AND c.active = 1 AND c.deleted_at IS NULL
               AND ((c.owner_user_id IS NULL AND c.status = 'published') OR c.owner_user_id = s.user_id)
               AND last_reviewed_day IS NOT NULL"
        );
        $st->execute([$uid]);
        foreach ($st->fetchAll(PDO::FETCH_COLUMN) ?: [] as $day) {
            $days[(string) $day] = true;
        }

        $today = new \DateTimeImmutable(SubscriptionEvaluator::quotaDayForTimestamp(time(), $timeZone !== '' ? $timeZone : 'UTC'));
        $cursor = isset($days[$today->format('Y-m-d')]) ? $today : $today->modify('-1 day');
        $streak = 0;
        while (isset($days[$cursor->format('Y-m-d')])) {
            $streak++;
            $cursor = $cursor->modify('-1 day');
        }

        return [
            'direction' => $direction,
            'source' => $source,
            'practicedCount' => (int) ($counts['practiced'] ?? 0),
            'learnedCount' => (int) ($counts['learned'] ?? 0),
            'achievementCount' => $achievements,
            'learningStage' => min(20, 1 + $achievements),
            'streakDays' => $streak,
            'lastActivityAt' => $latest,
            'lastSyncAt' => $sync ? str_replace(' ', 'T', (string) $sync) . 'Z' : null,
            'asOf' => gmdate('c'),
        ];
    }
}

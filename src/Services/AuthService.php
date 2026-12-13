<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\Env;
use Yadin\Support\Uuid;

final class AuthService
{
    private readonly SubscriptionEvaluator $evaluator;
    private readonly GoogleIdTokenVerifier $googleVerifier;

    public function __construct(
        private readonly PDO $pdo,
        private readonly TokenService $tokenService,
        private readonly AuditLogger $auditLogger,
        ?SubscriptionEvaluator $evaluator = null,
        ?GoogleIdTokenVerifier $googleVerifier = null
    ) {
        $this->evaluator = $evaluator ?? new SubscriptionEvaluator($pdo);
        $this->googleVerifier = $googleVerifier ?? new GoogleIdTokenVerifier();
    }

    public static function hashPassword(string $plainPassword): string
    {
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
        return password_hash($plainPassword, $algo);
    }

    /**
     * Public authentication capability flags for Web and Android clients.
     *
     * @return array{googleEnabled: bool, googleClientId: ?string}
     */
    public function getAuthConfig(): array
    {
        $webClientId = $this->googleVerifier->getWebClientId();
        $allowed = $this->googleVerifier->getAllowedClientIds();
        $enabled = $allowed !== [] && $webClientId !== null;
        return [
            'googleEnabled' => $enabled,
            'googleClientId' => $enabled ? $webClientId : null,
        ];
    }

    /**
     * Authenticates a user by email or username + password and registers/updates the device.
     * Never leaks whether the identifier exists.
     *
     * @return array<string, mixed>
     */
    public function login(
        string $identifier,
        string $password,
        string $deviceUuid,
        ?string $deviceName,
        ?string $platform,
        string $ipAddress,
        ?string $clientTimeZone = null
    ): array {
        $normalized = strtolower(trim($identifier));
        if ($normalized === '' || $password === '') {
            throw new ApiException('INVALID_CREDENTIALS', 'Invalid credentials.', 401);
        }

        $stmt = $this->pdo->prepare(
            'SELECT *
             FROM users
             WHERE email = :email_id OR username = :user_id
             LIMIT 1'
        );
        $stmt->execute([
            'email_id' => $normalized,
            'user_id' => $normalized,
        ]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);

        // Constant-time mitigation when user is not found or has no password (Google-only account)
        $storedHash = is_array($user) ? ($user['password_hash'] ?? null) : null;
        if ($user === false || !is_string($storedHash) || $storedHash === '') {
            password_verify($password, '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');
            if ($user === false) {
                $this->auditLogger->log('login_failed', null, null, 'user', null, $ipAddress, ['reason' => 'unknown_account']);
            } else {
                $this->auditLogger->log('login_failed', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress, ['reason' => 'passwordless_account']);
            }
            throw new ApiException('INVALID_CREDENTIALS', 'Invalid credentials.', 401);
        }

        if (!password_verify($password, $storedHash)) {
            $this->auditLogger->log('login_failed', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress, ['reason' => 'wrong_password']);
            throw new ApiException('INVALID_CREDENTIALS', 'Invalid credentials.', 401);
        }

        if ($user['status'] !== 'active') {
            $this->auditLogger->log('login_blocked_disabled', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress);
            throw new ApiException('ACCOUNT_DISABLED', 'Account is disabled.', 403);
        }

        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
        $rehashPassword = password_needs_rehash($storedHash, $algo) ? $password : null;

        return $this->completeDeviceLogin(
            user: $user,
            deviceUuid: $deviceUuid,
            deviceName: $deviceName,
            platform: $platform,
            ipAddress: $ipAddress,
            clientTimeZone: $clientTimeZone,
            auditEvent: 'login_success',
            rehashPlainPassword: $rehashPassword,
            isNewUser: false
        );
    }

    /**
     * Authenticates or self-registers a free-tier user using a verified Google ID token.
     *
     * @return array<string, mixed>
     */
    public function loginWithGoogle(
        string $idToken,
        string $deviceUuid,
        ?string $deviceName,
        ?string $platform,
        string $ipAddress,
        ?string $clientTimeZone = null
    ): array {
        $claims = $this->googleVerifier->verify($idToken);
        if (!$this->hasGoogleSubColumn()) {
            throw new ApiException('MIGRATION_REQUIRED', 'Google Sign-In database migration (011) has not been applied yet.', 503);
        }

        $now = gmdate('Y-m-d H:i:s');
        $schemaReady = $this->evaluator->isSchemaReady();
        $isNewUser = false;

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE google_sub = :sub LIMIT 1');
            $stmt->execute(['sub' => $claims['sub']]);
            $user = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($user === false) {
                $emailStmt = $this->pdo->prepare('SELECT * FROM users WHERE LOWER(email) = :email LIMIT 1');
                $emailStmt->execute(['email' => $claims['email']]);
                $user = $emailStmt->fetch(PDO::FETCH_ASSOC);

                if ($user !== false) {
                    if ($user['status'] !== 'active') {
                        $this->pdo->rollBack();
                        $this->auditLogger->log('login_blocked_disabled', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress);
                        throw new ApiException('ACCOUNT_DISABLED', 'Account is disabled.', 403);
                    }
                    $existingSub = is_string($user['google_sub'] ?? null) ? trim((string) $user['google_sub']) : '';
                    if ($existingSub !== '' && $existingSub !== $claims['sub']) {
                        $this->pdo->rollBack();
                        throw new ApiException('GOOGLE_ACCOUNT_CONFLICT', 'This email is already linked to a different Google account.', 409);
                    }
                    $this->pdo->prepare('UPDATE users SET google_sub = :sub, updated_at = :now WHERE id = :id')
                        ->execute(['sub' => $claims['sub'], 'now' => $now, 'id' => (int) $user['id']]);
                    $user['google_sub'] = $claims['sub'];
                    $this->auditLogger->log('google_account_linked', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress);
                } else {
                    $isNewUser = true;
                    $publicId = Uuid::v4();
                    $username = $this->generateUniqueUsername($claims['email']);
                    $normTz = ($clientTimeZone !== null && trim($clientTimeZone) !== '')
                        ? SubscriptionEvaluator::normalizeTimeZone($clientTimeZone)
                        : null;

                    if ($schemaReady) {
                        $ins = $this->pdo->prepare(
                            'INSERT INTO users (
                                public_id, username, email, google_sub, password_hash, display_name, role, status,
                                subscription_plan, subscription_started_at, subscription_expires_at,
                                subscription_paused_at, subscription_paused_remaining_seconds,
                                subscription_note, subscription_version, time_zone, created_at, updated_at
                             ) VALUES (
                                :public_id, :username, :email, :google_sub, NULL, :display_name, :role, :status,
                                :sub_plan, :sub_started, NULL, NULL, NULL,
                                NULL, 1, :tz, :created_at, :updated_at
                             )'
                        );
                        $ins->execute([
                            'public_id' => $publicId,
                            'username' => $username,
                            'email' => $claims['email'],
                            'google_sub' => $claims['sub'],
                            'display_name' => $claims['name'],
                            'role' => 'member',
                            'status' => 'active',
                            'sub_plan' => SubscriptionEvaluator::PLAN_FREE,
                            'sub_started' => $now,
                            'tz' => $normTz,
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    } else {
                        $ins = $this->pdo->prepare(
                            'INSERT INTO users (
                                public_id, username, email, google_sub, password_hash, display_name, role, status, created_at, updated_at
                             ) VALUES (
                                :public_id, :username, :email, :google_sub, NULL, :display_name, :role, :status, :created_at, :updated_at
                             )'
                        );
                        $ins->execute([
                            'public_id' => $publicId,
                            'username' => $username,
                            'email' => $claims['email'],
                            'google_sub' => $claims['sub'],
                            'display_name' => $claims['name'],
                            'role' => 'member',
                            'status' => 'active',
                            'created_at' => $now,
                            'updated_at' => $now,
                        ]);
                    }

                    $newId = (int) $this->pdo->lastInsertId();
                    $fetchStmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
                    $fetchStmt->execute(['id' => $newId]);
                    $user = $fetchStmt->fetch(PDO::FETCH_ASSOC);
                    if ($user === false) {
                        throw new ApiException('INTERNAL_ERROR', 'Failed to load newly created Google account.', 500);
                    }
                    $this->auditLogger->log('google_signup', $newId, null, 'user', $publicId, $ipAddress, ['plan' => 'free']);
                }
            } elseif ($user['status'] !== 'active') {
                $this->pdo->rollBack();
                $this->auditLogger->log('login_blocked_disabled', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress);
                throw new ApiException('ACCOUNT_DISABLED', 'Account is disabled.', 403);
            }

            $result = $this->completeDeviceLoginInTransaction(
                user: $user,
                deviceUuid: $deviceUuid,
                deviceName: $deviceName,
                platform: $platform,
                ipAddress: $ipAddress,
                clientTimeZone: $clientTimeZone,
                auditEvent: 'google_login_success',
                rehashPlainPassword: null,
                isNewUser: $isNewUser
            );
            $this->pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @param array<string, mixed> $user
     * @return array<string, mixed>
     */
    private function completeDeviceLogin(
        array $user,
        string $deviceUuid,
        ?string $deviceName,
        ?string $platform,
        string $ipAddress,
        ?string $clientTimeZone,
        string $auditEvent,
        ?string $rehashPlainPassword,
        bool $isNewUser
    ): array {
        $this->pdo->beginTransaction();
        try {
            $result = $this->completeDeviceLoginInTransaction(
                user: $user,
                deviceUuid: $deviceUuid,
                deviceName: $deviceName,
                platform: $platform,
                ipAddress: $ipAddress,
                clientTimeZone: $clientTimeZone,
                auditEvent: $auditEvent,
                rehashPlainPassword: $rehashPlainPassword,
                isNewUser: $isNewUser
            );
            $this->pdo->commit();
            return $result;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @param array<string, mixed> $user
     * @return array<string, mixed>
     */
    private function completeDeviceLoginInTransaction(
        array $user,
        string $deviceUuid,
        ?string $deviceName,
        ?string $platform,
        string $ipAddress,
        ?string $clientTimeZone,
        string $auditEvent,
        ?string $rehashPlainPassword,
        bool $isNewUser
    ): array {
        $userId = (int) $user['id'];
        $now = gmdate('Y-m-d H:i:s');
        $schemaReady = $this->evaluator->isSchemaReady();

        if ($rehashPlainPassword !== null) {
            $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
            $this->pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id')
                ->execute(['hash' => password_hash($rehashPlainPassword, $algo), 'id' => $userId]);
        }

        if ($schemaReady && ($user['time_zone'] ?? null) === null && $clientTimeZone !== null) {
            $normTz = SubscriptionEvaluator::normalizeTimeZone($clientTimeZone);
            if ($normTz !== null) {
                $this->pdo->prepare('UPDATE users SET last_login_at = :now, time_zone = :tz WHERE id = :id')
                    ->execute(['now' => $now, 'tz' => $normTz, 'id' => $userId]);
                $user['time_zone'] = $normTz;
            } else {
                $this->pdo->prepare('UPDATE users SET last_login_at = :now WHERE id = :id')
                    ->execute(['now' => $now, 'id' => $userId]);
            }
        } else {
            $this->pdo->prepare('UPDATE users SET last_login_at = :now WHERE id = :id')
                ->execute(['now' => $now, 'id' => $userId]);
        }

        $devStmt = $this->pdo->prepare(
            'SELECT id FROM devices WHERE user_id = :uid AND device_uuid = :duuid LIMIT 1'
        );
        $devStmt->execute(['uid' => $userId, 'duuid' => $deviceUuid]);
        $existingDeviceId = $devStmt->fetchColumn();

        if ($existingDeviceId === false) {
            $insDev = $this->pdo->prepare(
                'INSERT INTO devices (user_id, device_uuid, device_name, platform, last_seen_at, revoked_at, created_at)
                 VALUES (:uid, :duuid, :dname, :platform, :last_seen, NULL, :created_at)'
            );
            $insDev->execute([
                'uid' => $userId,
                'duuid' => $deviceUuid,
                'dname' => $deviceName,
                'platform' => $platform,
                'last_seen' => $now,
                'created_at' => $now,
            ]);
            $deviceId = (int) $this->pdo->lastInsertId();
        } else {
            $deviceId = (int) $existingDeviceId;
            $this->pdo->prepare(
                'UPDATE devices
                 SET device_name = COALESCE(:dname, device_name),
                     platform = COALESCE(:platform, platform),
                     last_seen_at = :last_seen,
                     revoked_at = NULL
                 WHERE id = :did'
            )->execute([
                'dname' => $deviceName,
                'platform' => $platform,
                'last_seen' => $now,
                'did' => $deviceId,
            ]);
        }

        $pair = $this->tokenService->issueTokenPair($userId, $deviceId);
        $this->auditLogger->log($auditEvent, $userId, $deviceId, 'device', $deviceUuid, $ipAddress);

        return [
            'accessToken' => $pair['accessToken'],
            'refreshToken' => $pair['refreshToken'],
            'tokenType' => $pair['tokenType'],
            'expiresIn' => $pair['expiresIn'],
            'refreshExpiresIn' => $pair['refreshExpiresIn'],
            'isNewUser' => $isNewUser,
            'user' => $this->formatPublicUserRow($user),
            'device' => [
                'id' => $deviceId,
                'uuid' => $deviceUuid,
                'name' => $deviceName,
                'platform' => $platform,
            ],
        ];
    }

    private function generateUniqueUsername(string $email): string
    {
        $local = strtolower(explode('@', $email, 2)[0] ?? '');
        $base = preg_replace('/[^a-z0-9._-]/', '', $local) ?? '';
        $base = trim($base, '._-');
        if (strlen($base) < 3) {
            $base = 'user';
        }
        $base = substr($base, 0, 48);

        $candidate = $base;
        $check = $this->pdo->prepare('SELECT id FROM users WHERE username = :u LIMIT 1');
        for ($i = 0; $i < 12; $i++) {
            $check->execute(['u' => $candidate]);
            if ($check->fetchColumn() === false) {
                return $candidate;
            }
            $suffix = '_' . bin2hex(random_bytes(3));
            $candidate = substr($base, 0, 56) . $suffix;
        }
        return 'user_' . bin2hex(random_bytes(6));
    }

    private function hasGoogleSubColumn(): bool
    {
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        if ($driver === 'sqlite') {
            $cols = $this->pdo->query("PRAGMA table_info('users')")->fetchAll(PDO::FETCH_ASSOC) ?: [];
            foreach ($cols as $col) {
                if (($col['name'] ?? null) === 'google_sub') {
                    return true;
                }
            }
            return false;
        }
        $stmt = $this->pdo->query(
            "SELECT COUNT(*) FROM information_schema.COLUMNS
             WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = 'users' AND COLUMN_NAME = 'google_sub'"
        );
        return (int) $stmt->fetchColumn() > 0;
    }

    /**
     * Fetches the unified authenticated user profile (with fresh subscription evaluation, without admin private notes).
     *
     * @return array<string, mixed>
     */
    public function getAuthenticatedUserProfile(int $userId): array
    {
        $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $stmt->execute(['id' => $userId]);
        $user = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($user === false) {
            throw new ApiException('UNAUTHORIZED', 'User account not found.', 401);
        }
        return $this->formatPublicUserRow($user);
    }

    /**
     * Allows an authenticated user to set their fixed quota time zone (validated IANA ID).
     *
     * @return array<string, mixed>
     */
    public function updateOwnTimeZone(int $userId, string $timeZone): array
    {
        $normTz = SubscriptionEvaluator::normalizeTimeZone($timeZone);
        if ($normTz === null) {
            throw new ApiException('VALIDATION_ERROR', 'timeZone must be a valid IANA time zone identifier.', 422, ['field' => 'timeZone']);
        }
        if ($this->evaluator->isSchemaReady()) {
            $this->pdo->prepare('UPDATE users SET time_zone = :tz, updated_at = :now WHERE id = :id')
                ->execute(['tz' => $normTz, 'now' => gmdate('Y-m-d H:i:s'), 'id' => $userId]);
        }
        return $this->getAuthenticatedUserProfile($userId);
    }

    /**
     * @param array<string, mixed> $user
     * @return array<string, mixed>
     */
    public function formatPublicUserRow(array $user): array
    {
        return [
            'id' => (string) $user['public_id'],
            'username' => (string) $user['username'],
            'email' => $user['email'] !== null ? (string) $user['email'] : null,
            'displayName' => (string) $user['display_name'],
            'role' => (string) $user['role'],
            'status' => (string) ($user['status'] ?? 'active'),
            'subscription' => $this->evaluator->evaluateUserRow($user),
        ];
    }

    /**
     * One-time guarded first-admin bootstrap for shared hosting without SSH.
     * Permanently disabled once an admin account exists or if ADMIN_BOOTSTRAP_TOKEN is not configured.
     *
     * @return array<string, mixed>
     */
    public function bootstrapFirstAdmin(
        string $providedToken,
        string $username,
        ?string $email,
        string $password,
        string $displayName,
        string $ipAddress
    ): array {
        $expectedToken = trim((string) (Env::get('ADMIN_BOOTSTRAP_TOKEN', '') ?? ''));
        if (strlen($expectedToken) < 32) {
            throw new ApiException('BOOTSTRAP_DISABLED', 'First-admin bootstrap is not enabled.', 403);
        }
        if ($providedToken === '' || !hash_equals($expectedToken, $providedToken)) {
            $this->auditLogger->log('admin_bootstrap_invalid_token', null, null, 'admin', null, $ipAddress);
            throw new ApiException('FORBIDDEN', 'Invalid bootstrap token.', 403);
        }

        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $forUpdate = ($driver === 'mysql') ? ' FOR UPDATE' : '';
        $schemaReady = $this->evaluator->isSchemaReady();

        $this->pdo->beginTransaction();
        try {
            $adminCount = (int) $this->pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'" . $forUpdate)->fetchColumn();
            if ($adminCount > 0) {
                $this->pdo->rollBack();
                throw new ApiException('BOOTSTRAP_DISABLED', 'Admin account has already been bootstrapped.', 409);
            }

            $publicId = Uuid::v4();
            $now = gmdate('Y-m-d H:i:s');
            if ($schemaReady) {
                $stmt = $this->pdo->prepare(
                    'INSERT INTO users (
                        public_id, username, email, password_hash, display_name, role, status,
                        subscription_plan, subscription_started_at, subscription_expires_at,
                        subscription_version, created_at, updated_at
                     ) VALUES (
                        :public_id, :username, :email, :password_hash, :display_name, :role, :status,
                        :sub_plan, :sub_started, NULL, 1, :created_at, :updated_at
                     )'
                );
                $stmt->execute([
                    'public_id' => $publicId,
                    'username' => strtolower(trim($username)),
                    'email' => $email !== null ? strtolower(trim($email)) : null,
                    'password_hash' => self::hashPassword($password),
                    'display_name' => trim($displayName),
                    'role' => 'admin',
                    'status' => 'active',
                    'sub_plan' => SubscriptionEvaluator::PLAN_UNLIMITED,
                    'sub_started' => $now,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            } else {
                $stmt = $this->pdo->prepare(
                    'INSERT INTO users (public_id, username, email, password_hash, display_name, role, status, created_at, updated_at)
                     VALUES (:public_id, :username, :email, :password_hash, :display_name, :role, :status, :created_at, :updated_at)'
                );
                $stmt->execute([
                    'public_id' => $publicId,
                    'username' => strtolower(trim($username)),
                    'email' => $email !== null ? strtolower(trim($email)) : null,
                    'password_hash' => self::hashPassword($password),
                    'display_name' => trim($displayName),
                    'role' => 'admin',
                    'status' => 'active',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
            }
            $newId = (int) $this->pdo->lastInsertId();

            $this->auditLogger->log('admin_bootstrapped', $newId, null, 'user', $publicId, $ipAddress);
            $this->pdo->commit();

            return $this->getAuthenticatedUserProfile($newId);
        } catch (ApiException $e) {
            throw $e;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return list<array<string, mixed>>
     */
    public function listUserDevices(int $userId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT id, device_uuid, device_name, platform, last_synced_revision, last_sync_at, last_seen_at, revoked_at, created_at
             FROM devices
             WHERE user_id = :uid
             ORDER BY created_at DESC'
        );
        $stmt->execute(['uid' => $userId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        return array_map(static fn(array $r): array => [
            'id' => (int) $r['id'],
            'deviceUuid' => (string) $r['device_uuid'],
            'deviceName' => $r['device_name'] !== null ? (string) $r['device_name'] : null,
            'platform' => $r['platform'] !== null ? (string) $r['platform'] : null,
            'lastSyncedRevision' => (int) $r['last_synced_revision'],
            'lastSyncAt' => $r['last_sync_at'] !== null ? str_replace(' ', 'T', (string) $r['last_sync_at']) . 'Z' : null,
            'lastSeenAt' => $r['last_seen_at'] !== null ? str_replace(' ', 'T', (string) $r['last_seen_at']) . 'Z' : null,
            'revokedAt' => $r['revoked_at'] !== null ? str_replace(' ', 'T', (string) $r['revoked_at']) . 'Z' : null,
            'createdAt' => str_replace(' ', 'T', (string) $r['created_at']) . 'Z',
        ], $rows);
    }
}

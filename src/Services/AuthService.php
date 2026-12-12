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

    public function __construct(
        private readonly PDO $pdo,
        private readonly TokenService $tokenService,
        private readonly AuditLogger $auditLogger,
        ?SubscriptionEvaluator $evaluator = null
    ) {
        $this->evaluator = $evaluator ?? new SubscriptionEvaluator($pdo);
    }

    public static function hashPassword(string $plainPassword): string
    {
        $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
        return password_hash($plainPassword, $algo);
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

        // Constant-time mitigation when user is not found
        if ($user === false) {
            password_verify($password, '$2y$10$usesomesillystringfore7hnbRJHxXVLeakoG8K30oukPsA.ztMG');
            $this->auditLogger->log('login_failed', null, null, 'user', null, $ipAddress, ['reason' => 'unknown_account']);
            throw new ApiException('INVALID_CREDENTIALS', 'Invalid credentials.', 401);
        }

        if (!password_verify($password, (string) $user['password_hash'])) {
            $this->auditLogger->log('login_failed', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress, ['reason' => 'wrong_password']);
            throw new ApiException('INVALID_CREDENTIALS', 'Invalid credentials.', 401);
        }

        if ($user['status'] !== 'active') {
            $this->auditLogger->log('login_blocked_disabled', (int) $user['id'], null, 'user', (string) $user['public_id'], $ipAddress);
            throw new ApiException('ACCOUNT_DISABLED', 'Account is disabled.', 403);
        }

        $userId = (int) $user['id'];
        $now = gmdate('Y-m-d H:i:s');
        $schemaReady = $this->evaluator->isSchemaReady();

        $this->pdo->beginTransaction();
        try {
            $algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
            if (password_needs_rehash((string) $user['password_hash'], $algo)) {
                $this->pdo->prepare('UPDATE users SET password_hash = :hash WHERE id = :id')
                    ->execute(['hash' => password_hash($password, $algo), 'id' => $userId]);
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
            $this->auditLogger->log('login_success', $userId, $deviceId, 'device', $deviceUuid, $ipAddress);

            $this->pdo->commit();

            return [
                'accessToken' => $pair['accessToken'],
                'refreshToken' => $pair['refreshToken'],
                'tokenType' => $pair['tokenType'],
                'expiresIn' => $pair['expiresIn'],
                'refreshExpiresIn' => $pair['refreshExpiresIn'],
                'user' => $this->formatPublicUserRow($user),
                'device' => [
                    'id' => $deviceId,
                    'uuid' => $deviceUuid,
                    'name' => $deviceName,
                    'platform' => $platform,
                ],
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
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

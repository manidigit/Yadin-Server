<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\Uuid;

final class TokenService
{
    public const ACCESS_TTL_SECONDS = 900;       // 15 minutes
    public const REFRESH_TTL_SECONDS = 2592000;  // 30 days
    public const REFRESH_RETRY_GRACE_SECONDS = 45; // Idempotent retry window for dropped refresh responses

    private readonly SubscriptionEvaluator $evaluator;

    public function __construct(
        private readonly PDO $pdo,
        private readonly AuditLogger $auditLogger,
        ?SubscriptionEvaluator $evaluator = null
    ) {
        $this->evaluator = $evaluator ?? new SubscriptionEvaluator($pdo);
    }

    /**
     * Issues a new refresh + access token pair inside the caller's or own transaction.
     *
     * @return array{
     *   accessToken: string,
     *   refreshToken: string,
     *   tokenType: string,
     *   expiresIn: int,
     *   refreshExpiresIn: int,
     *   accessTokenId: int,
     *   refreshTokenId: int,
     *   familyId: string
     * }
     */
    public function issueTokenPair(
        int $userId,
        int $deviceId,
        ?string $familyId = null,
        ?int $rotatedFromId = null
    ): array {
        $rawAccess = bin2hex(random_bytes(32));  // 32 random bytes = 64 hex chars
        $rawRefresh = bin2hex(random_bytes(64)); // 64 random bytes = 128 hex chars

        $accessHash = hash('sha256', $rawAccess);
        $refreshHash = hash('sha256', $rawRefresh);
        $family = $familyId ?? Uuid::v4();

        $nowTs = time();
        $now = gmdate('Y-m-d H:i:s', $nowTs);
        $accessExpiresAt = gmdate('Y-m-d H:i:s', $nowTs + self::ACCESS_TTL_SECONDS);
        $refreshExpiresAt = gmdate('Y-m-d H:i:s', $nowTs + self::REFRESH_TTL_SECONDS);

        $insRefresh = $this->pdo->prepare(
            'INSERT INTO refresh_tokens (user_id, device_id, family_id, token_hash, rotated_from_id, expires_at, created_at)
             VALUES (:user_id, :device_id, :family_id, :token_hash, :rotated_from_id, :expires_at, :created_at)'
        );
        $insRefresh->execute([
            'user_id' => $userId,
            'device_id' => $deviceId,
            'family_id' => $family,
            'token_hash' => $refreshHash,
            'rotated_from_id' => $rotatedFromId,
            'expires_at' => $refreshExpiresAt,
            'created_at' => $now,
        ]);
        $refreshId = (int) $this->pdo->lastInsertId();

        $insAccess = $this->pdo->prepare(
            'INSERT INTO access_tokens (user_id, device_id, refresh_token_id, token_hash, expires_at, created_at)
             VALUES (:user_id, :device_id, :refresh_token_id, :token_hash, :expires_at, :created_at)'
        );
        $insAccess->execute([
            'user_id' => $userId,
            'device_id' => $deviceId,
            'refresh_token_id' => $refreshId,
            'token_hash' => $accessHash,
            'expires_at' => $accessExpiresAt,
            'created_at' => $now,
        ]);
        $accessId = (int) $this->pdo->lastInsertId();

        return [
            'accessToken' => $rawAccess,
            'refreshToken' => $rawRefresh,
            'tokenType' => 'Bearer',
            'expiresIn' => self::ACCESS_TTL_SECONDS,
            'refreshExpiresIn' => self::REFRESH_TTL_SECONDS,
            'accessTokenId' => $accessId,
            'refreshTokenId' => $refreshId,
            'familyId' => $family,
        ];
    }

    /**
     * Validates an opaque bearer access token and returns authenticated principal context.
     *
     * @return array<string, mixed>
     */
    public function validateAccessToken(string $rawAccessToken): array
    {
        if (strlen($rawAccessToken) < 32) {
            throw new ApiException('UNAUTHORIZED', 'Invalid access token.', 401);
        }

        $hash = hash('sha256', $rawAccessToken);
        $stmt = $this->pdo->prepare(
            'SELECT
                at.id AS access_token_id,
                at.expires_at AS access_expires_at,
                at.revoked_at AS access_revoked_at,
                u.id AS user_id,
                u.public_id AS user_public_id,
                u.username AS username,
                u.email AS email,
                u.display_name AS display_name,
                u.role AS role,
                u.status AS user_status,
                d.id AS device_id,
                d.device_uuid AS device_uuid,
                d.device_name AS device_name,
                d.platform AS platform,
                d.revoked_at AS device_revoked_at
             FROM access_tokens at
             INNER JOIN users u ON u.id = at.user_id
             INNER JOIN devices d ON d.id = at.device_id
             WHERE at.token_hash = :hash
             LIMIT 1'
        );
        $stmt->execute(['hash' => $hash]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($row === false) {
            throw new ApiException('UNAUTHORIZED', 'Invalid access token.', 401);
        }
        if ($row['access_revoked_at'] !== null || $row['device_revoked_at'] !== null) {
            throw new ApiException('UNAUTHORIZED', 'Session has been revoked.', 401);
        }
        if ($row['user_status'] !== 'active') {
            throw new ApiException('UNAUTHORIZED', 'Account is disabled.', 401);
        }

        $expiresTs = strtotime((string) $row['access_expires_at'] . ' UTC') ?: 0;
        if ($expiresTs <= time()) {
            throw new ApiException('TOKEN_EXPIRED', 'Access token has expired.', 401);
        }

        return [
            'userId' => (int) $row['user_id'],
            'userPublicId' => (string) $row['user_public_id'],
            'username' => (string) $row['username'],
            'email' => $row['email'] !== null ? (string) $row['email'] : null,
            'displayName' => (string) $row['display_name'],
            'role' => (string) $row['role'],
            'deviceId' => (int) $row['device_id'],
            'deviceUuid' => (string) $row['device_uuid'],
            'accessTokenId' => (int) $row['access_token_id'],
        ];
    }

    /**
     * Atomically rotates a one-time-use refresh token.
     * Reusing a previously rotated/revoked refresh token immediately revokes the device's token family,
     * unless a matching refreshAttemptId retry arrives within REFRESH_RETRY_GRACE_SECONDS while the
     * issued successor token remains completely unused.
     *
     * @return array<string, mixed>
     */
    public function rotateRefreshToken(string $rawRefreshToken, string $ipAddress, ?string $refreshAttemptId = null): array
    {
        if (strlen($rawRefreshToken) < 32) {
            throw new ApiException('INVALID_REFRESH_TOKEN', 'Invalid refresh token.', 401);
        }

        $hash = hash('sha256', $rawRefreshToken);
        $now = gmdate('Y-m-d H:i:s');
        $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        $forUpdate = ($driver === 'mysql') ? ' FOR UPDATE' : '';

        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare(
                'SELECT
                    rt.id, rt.user_id, rt.device_id, rt.family_id, rt.expires_at, rt.used_at, rt.revoked_at, rt.replaced_by_id,
                    u.public_id AS user_public_id, u.username, u.email, u.display_name, u.role, u.status AS user_status,
                    d.device_uuid, d.revoked_at AS device_revoked_at
                 FROM refresh_tokens rt
                 INNER JOIN users u ON u.id = rt.user_id
                 INNER JOIN devices d ON d.id = rt.device_id
                 WHERE rt.token_hash = :hash
                 LIMIT 1' . $forUpdate
            );
            $stmt->execute(['hash' => $hash]);
            $row = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($row === false) {
                $this->pdo->rollBack();
                throw new ApiException('INVALID_REFRESH_TOKEN', 'Invalid refresh token.', 401);
            }

            $userId = (int) $row['user_id'];
            $deviceId = (int) $row['device_id'];
            $familyId = (string) $row['family_id'];
            $tokenId = (int) $row['id'];

            // Reuse detection: any already-used, replaced, or revoked refresh token triggers family revocation,
            // except an idempotent network-dropout retry with matching refreshAttemptId while successor is unused.
            if ($row['used_at'] !== null || $row['revoked_at'] !== null || $row['replaced_by_id'] !== null) {
                $recoveredPair = $this->tryRecoverGracefulRefreshRetry(
                    $row,
                    $tokenId,
                    $userId,
                    $deviceId,
                    $familyId,
                    $refreshAttemptId,
                    $ipAddress,
                    $now,
                    $forUpdate
                );
                if ($recoveredPair !== null) {
                    $this->pdo->prepare('UPDATE devices SET last_seen_at = :now WHERE id = :device_id')
                        ->execute(['now' => $now, 'device_id' => $deviceId]);
                    $this->pdo->commit();
                    return $this->buildRefreshResponse($recoveredPair, $row, $userId);
                }

                $this->revokeFamilyTokens($familyId, $deviceId, $now);
                $this->auditLogger->log(
                    'refresh_token_reuse_detected',
                    $userId,
                    $deviceId,
                    'refresh_token_family',
                    $familyId,
                    $ipAddress,
                    ['tokenId' => $tokenId]
                );
                $this->pdo->commit();
                throw new ApiException('REFRESH_TOKEN_REUSED', 'Refresh token reuse detected; session revoked.', 401);
            }

            if ($row['device_revoked_at'] !== null || $row['user_status'] !== 'active') {
                $this->revokeDeviceTokens($userId, $deviceId, $now);
                $this->pdo->commit();
                throw new ApiException('UNAUTHORIZED', 'Account or device is disabled.', 401);
            }

            $expiresTs = strtotime((string) $row['expires_at'] . ' UTC') ?: 0;
            if ($expiresTs <= time()) {
                $this->pdo->prepare('UPDATE refresh_tokens SET revoked_at = :now WHERE id = :id')
                    ->execute(['now' => $now, 'id' => $tokenId]);
                $this->pdo->commit();
                throw new ApiException('REFRESH_TOKEN_EXPIRED', 'Refresh token has expired.', 401);
            }

            // Issue replacement pair inside the same token family
            $pair = $this->issueTokenPair($userId, $deviceId, $familyId, $tokenId);

            $this->pdo->prepare(
                'UPDATE refresh_tokens
                 SET used_at = :used_at, revoked_at = :revoked_at, replaced_by_id = :replaced_by_id
                 WHERE id = :id'
            )->execute([
                'used_at' => $now,
                'revoked_at' => $now,
                'replaced_by_id' => $pair['refreshTokenId'],
                'id' => $tokenId,
            ]);

            $this->pdo->prepare(
                'UPDATE access_tokens SET revoked_at = :now WHERE refresh_token_id = :old_rt AND revoked_at IS NULL'
            )->execute([
                'now' => $now,
                'old_rt' => $tokenId,
            ]);

            if ($refreshAttemptId !== null) {
                $this->auditLogger->log(
                    'refresh_rotation',
                    $userId,
                    $deviceId,
                    'refresh_token',
                    (string) $tokenId,
                    $ipAddress,
                    [
                        'attemptHash' => hash('sha256', $refreshAttemptId),
                        'replacedById' => $pair['refreshTokenId'],
                    ]
                );
            }

            $this->pdo->prepare('UPDATE devices SET last_seen_at = :now WHERE id = :device_id')
                ->execute(['now' => $now, 'device_id' => $deviceId]);

            $this->pdo->commit();

            return $this->buildRefreshResponse($pair, $row, $userId);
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
     * @param array<string, mixed> $row
     * @return array<string, mixed>|null
     */
    private function tryRecoverGracefulRefreshRetry(
        array $row,
        int $tokenId,
        int $userId,
        int $deviceId,
        string $familyId,
        ?string $refreshAttemptId,
        string $ipAddress,
        string $now,
        string $forUpdate
    ): ?array {
        if ($refreshAttemptId === null || $refreshAttemptId === '') {
            return null;
        }
        if ($row['device_revoked_at'] !== null || $row['user_status'] !== 'active') {
            return null;
        }
        if ($row['used_at'] === null || $row['replaced_by_id'] === null) {
            return null;
        }

        $usedTs = strtotime((string) $row['used_at'] . ' UTC') ?: 0;
        $expiresTs = strtotime((string) $row['expires_at'] . ' UTC') ?: 0;
        if ($usedTs <= 0 || (time() - $usedTs) > self::REFRESH_RETRY_GRACE_SECONDS || $expiresTs <= time()) {
            return null;
        }

        $auditStmt = $this->pdo->prepare(
            "SELECT details_json
             FROM audit_logs
             WHERE event_type = 'refresh_rotation'
               AND target_type = 'refresh_token'
               AND target_id = :target_id
               AND actor_user_id = :uid
               AND device_id = :did
             ORDER BY id DESC
             LIMIT 1"
        );
        $auditStmt->execute([
            'target_id' => (string) $tokenId,
            'uid' => $userId,
            'did' => $deviceId,
        ]);
        $detailsJson = $auditStmt->fetchColumn();
        if (!is_string($detailsJson) || $detailsJson === '') {
            return null;
        }
        $details = json_decode($detailsJson, true);
        if (!is_array($details) || !is_string($details['attemptHash'] ?? null)) {
            return null;
        }
        if (!hash_equals((string) $details['attemptHash'], hash('sha256', $refreshAttemptId))) {
            return null;
        }

        $successorId = (int) $row['replaced_by_id'];
        $succStmt = $this->pdo->prepare(
            'SELECT id, used_at, revoked_at, replaced_by_id
             FROM refresh_tokens
             WHERE id = :id AND family_id = :family AND device_id = :did
             LIMIT 1' . $forUpdate
        );
        $succStmt->execute([
            'id' => $successorId,
            'family' => $familyId,
            'did' => $deviceId,
        ]);
        $succ = $succStmt->fetch(PDO::FETCH_ASSOC);
        if (
            $succ === false ||
            $succ['used_at'] !== null ||
            $succ['revoked_at'] !== null ||
            $succ['replaced_by_id'] !== null
        ) {
            return null;
        }

        // Revoke the unacknowledged successor pair and issue a fresh pair without extending used_at.
        $this->pdo->prepare(
            'UPDATE refresh_tokens SET revoked_at = :now WHERE id = :id AND revoked_at IS NULL'
        )->execute(['now' => $now, 'id' => $successorId]);
        $this->pdo->prepare(
            'UPDATE access_tokens SET revoked_at = :now WHERE refresh_token_id = :rt_id AND revoked_at IS NULL'
        )->execute(['now' => $now, 'rt_id' => $successorId]);

        $pair = $this->issueTokenPair($userId, $deviceId, $familyId, $tokenId);
        $this->pdo->prepare(
            'UPDATE refresh_tokens SET replaced_by_id = :replaced_by_id WHERE id = :id'
        )->execute([
            'replaced_by_id' => $pair['refreshTokenId'],
            'id' => $tokenId,
        ]);

        $this->auditLogger->log(
            'refresh_retry_recovered',
            $userId,
            $deviceId,
            'refresh_token',
            (string) $tokenId,
            $ipAddress,
            [
                'supersededId' => $successorId,
                'replacementId' => $pair['refreshTokenId'],
            ]
        );

        return $pair;
    }

    /**
     * @param array<string, mixed> $pair
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function buildRefreshResponse(array $pair, array $row, int $userId): array
    {
        $userStmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
        $userStmt->execute(['id' => $userId]);
        $freshUser = $userStmt->fetch(PDO::FETCH_ASSOC);

        return [
            'accessToken' => $pair['accessToken'],
            'refreshToken' => $pair['refreshToken'],
            'tokenType' => $pair['tokenType'],
            'expiresIn' => $pair['expiresIn'],
            'refreshExpiresIn' => $pair['refreshExpiresIn'],
            'user' => [
                'id' => (string) $row['user_public_id'],
                'username' => (string) $row['username'],
                'email' => $row['email'] !== null ? (string) $row['email'] : null,
                'displayName' => (string) $row['display_name'],
                'role' => (string) $row['role'],
                'status' => (string) $row['user_status'],
                'subscription' => $this->evaluator->evaluateUserRow($freshUser !== false ? $freshUser : [
                    'id' => $userId,
                    'public_id' => $row['user_public_id'],
                    'role' => $row['role'],
                    'status' => $row['user_status'],
                ]),
            ],
            'device' => [
                'uuid' => (string) $row['device_uuid'],
            ],
        ];
    }

    public function revokeCurrentSession(int $userId, int $deviceId, int $accessTokenId): void
    {
        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();
        try {
            $stmt = $this->pdo->prepare('SELECT refresh_token_id FROM access_tokens WHERE id = :id AND user_id = :uid LIMIT 1');
            $stmt->execute(['id' => $accessTokenId, 'uid' => $userId]);
            $refreshTokenId = $stmt->fetchColumn();

            $this->pdo->prepare(
                'UPDATE access_tokens SET revoked_at = :now WHERE user_id = :uid AND device_id = :did AND revoked_at IS NULL'
            )->execute(['now' => $now, 'uid' => $userId, 'did' => $deviceId]);

            $this->pdo->prepare(
                'UPDATE refresh_tokens SET revoked_at = :now WHERE user_id = :uid AND device_id = :did AND revoked_at IS NULL'
            )->execute(['now' => $now, 'uid' => $userId, 'did' => $deviceId]);

            if ($refreshTokenId !== false && $refreshTokenId !== null) {
                $this->pdo->prepare(
                    'UPDATE refresh_tokens SET revoked_at = :now WHERE id = :id AND revoked_at IS NULL'
                )->execute(['now' => $now, 'id' => (int) $refreshTokenId]);
            }

            $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function revokeAllUserSessions(int $userId): void
    {
        $now = gmdate('Y-m-d H:i:s');
        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) $this->pdo->beginTransaction();
        try {
            $this->pdo->prepare('UPDATE access_tokens SET revoked_at = :now WHERE user_id = :uid AND revoked_at IS NULL')
                ->execute(['now' => $now, 'uid' => $userId]);
            $this->pdo->prepare('UPDATE refresh_tokens SET revoked_at = :now WHERE user_id = :uid AND revoked_at IS NULL')
                ->execute(['now' => $now, 'uid' => $userId]);
            $this->pdo->prepare('UPDATE devices SET revoked_at = :now WHERE user_id = :uid AND revoked_at IS NULL')
                ->execute(['now' => $now, 'uid' => $userId]);
            if ($ownsTransaction) $this->pdo->commit();
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    public function revokeDeviceForUser(int $userId, int $deviceId): bool
    {
        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();
        try {
            $check = $this->pdo->prepare('SELECT id FROM devices WHERE id = :did AND user_id = :uid LIMIT 1');
            $check->execute(['did' => $deviceId, 'uid' => $userId]);
            if ($check->fetchColumn() === false) {
                $this->pdo->rollBack();
                return false;
            }

            $this->revokeDeviceTokens($userId, $deviceId, $now);
            $this->pdo->prepare('UPDATE devices SET revoked_at = :now WHERE id = :did AND user_id = :uid')
                ->execute(['now' => $now, 'did' => $deviceId, 'uid' => $userId]);
            $this->pdo->commit();
            return true;
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    private function revokeFamilyTokens(string $familyId, int $deviceId, string $now): void
    {
        $this->pdo->prepare('UPDATE refresh_tokens SET revoked_at = :now WHERE family_id = :family AND revoked_at IS NULL')
            ->execute(['now' => $now, 'family' => $familyId]);
        $this->pdo->prepare('UPDATE access_tokens SET revoked_at = :now WHERE device_id = :did AND revoked_at IS NULL')
            ->execute(['now' => $now, 'did' => $deviceId]);
    }

    private function revokeDeviceTokens(int $userId, int $deviceId, string $now): void
    {
        $this->pdo->prepare(
            'UPDATE refresh_tokens SET revoked_at = :now WHERE user_id = :uid AND device_id = :did AND revoked_at IS NULL'
        )->execute(['now' => $now, 'uid' => $userId, 'did' => $deviceId]);
        $this->pdo->prepare(
            'UPDATE access_tokens SET revoked_at = :now WHERE user_id = :uid AND device_id = :did AND revoked_at IS NULL'
        )->execute(['now' => $now, 'uid' => $userId, 'did' => $deviceId]);
    }
}

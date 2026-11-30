<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\Uuid;

final class UserService
{
    public function __construct(
        private readonly PDO $pdo,
        private readonly TokenService $tokenService,
        private readonly AuditLogger $auditLogger
    ) {}

    /**
     * @return array<string, mixed>
     */
    public function createUser(
        int $actorAdminId,
        string $username,
        ?string $email,
        string $password,
        string $displayName,
        string $role,
        string $ipAddress
    ): array {
        $normUser = strtolower(trim($username));
        $normEmail = $email !== null && trim($email) !== '' ? strtolower(trim($email)) : null;

        $dup = $this->pdo->prepare(
            'SELECT id FROM users WHERE username = :username' . ($normEmail !== null ? ' OR email = :email' : '') . ' LIMIT 1'
        );
        $params = ['username' => $normUser];
        if ($normEmail !== null) {
            $params['email'] = $normEmail;
        }
        $dup->execute($params);
        if ($dup->fetchColumn() !== false) {
            throw new ApiException('CONFLICT', 'Username or email is already in use.', 409);
        }

        $publicId = Uuid::v4();
        $now = gmdate('Y-m-d H:i:s');

        $stmt = $this->pdo->prepare(
            'INSERT INTO users (public_id, username, email, password_hash, display_name, role, status, created_at, updated_at)
             VALUES (:public_id, :username, :email, :password_hash, :display_name, :role, :status, :created_at, :updated_at)'
        );
        $stmt->execute([
            'public_id' => $publicId,
            'username' => $normUser,
            'email' => $normEmail,
            'password_hash' => AuthService::hashPassword($password),
            'display_name' => trim($displayName),
            'role' => $role,
            'status' => 'active',
            'created_at' => $now,
            'updated_at' => $now,
        ]);
        $newId = (int) $this->pdo->lastInsertId();

        $this->auditLogger->log(
            'admin_user_created',
            $actorAdminId,
            null,
            'user',
            $publicId,
            $ipAddress,
            ['role' => $role]
        );

        return $this->formatUserRow([
            'id' => $newId,
            'public_id' => $publicId,
            'username' => $normUser,
            'email' => $normEmail,
            'display_name' => trim($displayName),
            'role' => $role,
            'status' => 'active',
            'last_login_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ]);
    }

    /**
     * @return array{items: list<array<string, mixed>>, nextCursor: ?string, total: int}
     */
    public function listUsers(int $cursor, int $limit): array
    {
        $total = (int) $this->pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
        $stmt = $this->pdo->prepare(
            'SELECT id, public_id, username, email, display_name, role, status, last_login_at, created_at, updated_at
             FROM users
             WHERE id > :cursor
             ORDER BY id ASC
             LIMIT :limit'
        );
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $items = array_map(fn(array $r): array => $this->formatUserRow($r), $rows);
        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

        return [
            'items' => $items,
            'nextCursor' => $nextCursor,
            'total' => $total,
        ];
    }

    /**
     * @return array<string, mixed>
     */
    public function updateUser(
        int $actorAdminId,
        string $userIdentifier,
        ?string $displayName,
        ?string $status,
        ?string $role,
        string $ipAddress
    ): array {
        $target = $this->findUserByIdOrPublicId($userIdentifier);
        if ($target === null) {
            throw new ApiException('NOT_FOUND', 'User not found.', 404);
        }

        $targetId = (int) $target['id'];
        $newDisplay = $displayName !== null ? trim($displayName) : (string) $target['display_name'];
        $newStatus = $status ?? (string) $target['status'];
        $newRole = $role ?? (string) $target['role'];
        $now = gmdate('Y-m-d H:i:s');

        $wasActiveAdmin = ((string) $target['role'] === 'admin') && ((string) $target['status'] === 'active');
        $willRemainActiveAdmin = ($newRole === 'admin') && ($newStatus === 'active');
        if ($wasActiveAdmin && !$willRemainActiveAdmin) {
            $otherAdminsStmt = $this->pdo->prepare(
                "SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active' AND id != :id"
            );
            $otherAdminsStmt->execute(['id' => $targetId]);
            $otherActiveAdmins = (int) $otherAdminsStmt->fetchColumn();
            if ($otherActiveAdmins < 1) {
                throw new ApiException(
                    'LAST_ADMIN_PROTECTED',
                    'Cannot demote or disable the last active administrator account.',
                    409
                );
            }
        }

        $this->pdo->prepare(
            'UPDATE users SET display_name = :display_name, status = :status, role = :role, updated_at = :updated_at WHERE id = :id'
        )->execute([
            'display_name' => $newDisplay,
            'status' => $newStatus,
            'role' => $newRole,
            'updated_at' => $now,
            'id' => $targetId,
        ]);

        if ($newStatus === 'disabled') {
            $this->tokenService->revokeAllUserSessions($targetId);
        }

        $this->auditLogger->log(
            'admin_user_updated',
            $actorAdminId,
            null,
            'user',
            (string) $target['public_id'],
            $ipAddress,
            ['status' => $newStatus, 'role' => $newRole]
        );

        $updated = $this->findUserByIdOrPublicId((string) $target['public_id']);
        return $this->formatUserRow($updated ?? $target);
    }

    public function resetPassword(
        int $actorAdminId,
        string $userIdentifier,
        string $newPassword,
        string $ipAddress
    ): void {
        $target = $this->findUserByIdOrPublicId($userIdentifier);
        if ($target === null) {
            throw new ApiException('NOT_FOUND', 'User not found.', 404);
        }

        $targetId = (int) $target['id'];
        $now = gmdate('Y-m-d H:i:s');

        $this->pdo->prepare('UPDATE users SET password_hash = :hash, updated_at = :now WHERE id = :id')
            ->execute([
                'hash' => AuthService::hashPassword($newPassword),
                'now' => $now,
                'id' => $targetId,
            ]);

        $this->tokenService->revokeAllUserSessions($targetId);
        $this->auditLogger->log(
            'admin_password_reset',
            $actorAdminId,
            null,
            'user',
            (string) $target['public_id'],
            $ipAddress
        );
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findUserByIdOrPublicId(string $identifier): ?array
    {
        if (ctype_digit($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1');
            $stmt->execute(['id' => (int) $identifier]);
        } elseif (Uuid::isValid($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE public_id = :pid LIMIT 1');
            $stmt->execute(['pid' => strtolower($identifier)]);
        } else {
            return null;
        }

        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /**
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    private function formatUserRow(array $row): array
    {
        return [
            'id' => (string) $row['public_id'],
            'username' => (string) $row['username'],
            'email' => $row['email'] !== null ? (string) $row['email'] : null,
            'displayName' => (string) $row['display_name'],
            'role' => (string) $row['role'],
            'status' => (string) $row['status'],
            'lastLoginAt' => $row['last_login_at'] !== null ? str_replace(' ', 'T', (string) $row['last_login_at']) . 'Z' : null,
            'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
            'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
        ];
    }
}

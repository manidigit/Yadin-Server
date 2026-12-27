<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\Uuid;

final class UserService
{
    use AdminDirectory;
    private readonly SubscriptionEvaluator $evaluator;

    public function __construct(
        private readonly PDO $pdo,
        private readonly TokenService $tokenService,
        private readonly AuditLogger $auditLogger,
        ?SubscriptionEvaluator $evaluator = null
    ) {
        $this->evaluator = $evaluator ?? new SubscriptionEvaluator($pdo);
    }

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
        string $ipAddress,
        ?string $subscriptionPlan = null,
        ?int $subscriptionDays = null,
        ?string $subscriptionNote = null,
        ?string $timeZone = null,
        ?int $nowTs = null
    ): array {
        $normUser = strtolower(trim($username));
        $normEmail = $email !== null && trim($email) !== '' ? strtolower(trim($email)) : null;

        $dup = $this->pdo->prepare(
            'SELECT id FROM users WHERE username = :username OR email = :login' . ($normEmail !== null ? ' OR email = :email OR username = :mailLogin' : '') . ' LIMIT 1'
        );
        $params = ['username' => $normUser, 'login' => $normUser];
        if ($normEmail !== null) {
            $params['email'] = $normEmail;
            $params['mailLogin'] = $normEmail;
        }
        $dup->execute($params);
        if ($dup->fetchColumn() !== false) {
            throw new ApiException('CONFLICT', 'Username or email is already in use.', 409);
        }

        $publicId = Uuid::v4();
        $nowTs ??= time();
        $now = gmdate('Y-m-d H:i:s', $nowTs);
        $schemaReady = $this->evaluator->isSchemaReady();

        $normalizedTz = null;
        if ($timeZone !== null && trim($timeZone) !== '') {
            $normalizedTz = SubscriptionEvaluator::normalizeTimeZone($timeZone);
            if ($normalizedTz === null) {
                throw new ApiException('VALIDATION_ERROR', 'timeZone must be a valid IANA time zone identifier.', 422, ['field' => 'timeZone']);
            }
        }

        $resolvedPlan = SubscriptionEvaluator::PLAN_UNLIMITED;
        $startedAt = $now;
        $expiresAt = null;
        $cleanNote = $subscriptionNote !== null && trim($subscriptionNote) !== '' ? trim($subscriptionNote) : null;

        if ($schemaReady) {
            if ($role === 'admin') {
                $resolvedPlan = SubscriptionEvaluator::PLAN_UNLIMITED;
                $expiresAt = null;
            } else {
                $resolvedPlan = $subscriptionPlan !== null && trim($subscriptionPlan) !== ''
                    ? strtolower(trim($subscriptionPlan))
                    : SubscriptionEvaluator::PLAN_TRIAL;

                if (!in_array($resolvedPlan, SubscriptionEvaluator::ALLOWED_PLANS, true)) {
                    throw new ApiException('VALIDATION_ERROR', 'Invalid subscriptionPlan.', 422, ['field' => 'subscriptionPlan']);
                }

                if ($resolvedPlan === SubscriptionEvaluator::PLAN_FREE || $resolvedPlan === SubscriptionEvaluator::PLAN_UNLIMITED) {
                    $expiresAt = null;
                } else {
                    $days = $subscriptionDays ?? $this->evaluator->defaultDaysForPlan($resolvedPlan) ?? 7;
                    if ($days < 1 || $days > 36500) {
                        throw new ApiException('VALIDATION_ERROR', 'subscriptionDays must be between 1 and 36500.', 422, ['field' => 'subscriptionDays']);
                    }
                    $expiresAt = gmdate('Y-m-d H:i:s', $nowTs + ($days * SubscriptionEvaluator::SECONDS_PER_DAY));
                }
            }

            $stmt = $this->pdo->prepare(
                'INSERT INTO users (
                    public_id, username, email, password_hash, display_name, role, status,
                    subscription_plan, subscription_started_at, subscription_expires_at,
                    subscription_paused_at, subscription_paused_remaining_seconds,
                    subscription_note, subscription_version, time_zone, created_at, updated_at
                 ) VALUES (
                    :public_id, :username, :email, :password_hash, :display_name, :role, :status,
                    :sub_plan, :sub_started, :sub_expires, NULL, NULL,
                    :sub_note, 1, :tz, :created_at, :updated_at
                 )'
            );
            $stmt->execute([
                'public_id' => $publicId,
                'username' => $normUser,
                'email' => $normEmail,
                'password_hash' => AuthService::hashPassword($password),
                'display_name' => trim($displayName),
                'role' => $role,
                'status' => 'active',
                'sub_plan' => $resolvedPlan,
                'sub_started' => $startedAt,
                'sub_expires' => $expiresAt,
                'sub_note' => $cleanNote,
                'tz' => $normalizedTz,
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
                'username' => $normUser,
                'email' => $normEmail,
                'password_hash' => AuthService::hashPassword($password),
                'display_name' => trim($displayName),
                'role' => $role,
                'status' => 'active',
                'created_at' => $now,
                'updated_at' => $now,
            ]);
        }
        $newId = (int) $this->pdo->lastInsertId();

        $this->auditLogger->log(
            'admin_user_created',
            $actorAdminId,
            null,
            'user',
            $publicId,
            $ipAddress,
            ['role' => $role, 'subscriptionPlan' => $resolvedPlan]
        );

        $createdRow = $this->findUserByIdOrPublicId((string) $newId);
        return $this->formatAdminUserRow($createdRow ?? [
            'id' => $newId,
            'public_id' => $publicId,
            'username' => $normUser,
            'email' => $normEmail,
            'display_name' => trim($displayName),
            'role' => $role,
            'status' => 'active',
            'subscription_plan' => $resolvedPlan,
            'subscription_started_at' => $startedAt,
            'subscription_expires_at' => $expiresAt,
            'subscription_paused_at' => null,
            'subscription_paused_remaining_seconds' => null,
            'subscription_note' => $cleanNote,
            'subscription_version' => 1,
            'time_zone' => $normalizedTz,
            'last_login_at' => null,
            'created_at' => $now,
            'updated_at' => $now,
        ], $nowTs);
    }

    /**
     * @return array{items: list<array<string, mixed>>, nextCursor: ?string, total: int}
     */
    public function listUsers(int $cursor, int $limit, ?string $subscriptionFilter = null, ?int $nowTs = null): array
    {
        $nowTs ??= time();
        $filter = $subscriptionFilter !== null ? strtoupper(trim($subscriptionFilter)) : '';

        if ($filter === '' || $filter === 'ALL') {
            $total = (int) $this->pdo->query('SELECT COUNT(*) FROM users')->fetchColumn();
            $stmt = $this->pdo->prepare(
                'SELECT *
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

            $items = array_map(fn(array $r): array => $this->formatAdminUserRow($r, $nowTs), $rows);
            $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

            return [
                'items' => $items,
                'nextCursor' => $nextCursor,
                'total' => $total,
            ];
        }

        // Evaluate all users matching cursor so UTC threshold filters (e.g. EXPIRING_SOON) match evaluator exactly
        $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id > :cursor ORDER BY id ASC');
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->execute();
        $allAfterCursor = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $matchedItems = [];
        $matchedIds = [];
        foreach ($allAfterCursor as $row) {
            $formatted = $this->formatAdminUserRow($row, $nowTs);
            $subStatus = strtoupper((string) ($formatted['subscription']['status'] ?? ''));
            $matches = match ($filter) {
                'EXPIRING_SOON' => $subStatus === 'EXPIRING_SOON',
                'EXPIRED' => $subStatus === 'EXPIRED',
                'PAUSED' => $subStatus === 'PAUSED',
                'FREE' => $subStatus === 'FREE',
                'UNLIMITED' => $subStatus === 'UNLIMITED',
                'ACTIVE' => in_array($subStatus, ['ACTIVE', 'EXPIRING_SOON'], true),
                'INVALID' => $subStatus === 'INVALID',
                'BASIC' => in_array($subStatus, ['FREE', 'EXPIRED', 'PAUSED', 'INVALID'], true),
                default => true,
            };
            if ($matches) {
                $matchedItems[] = $formatted;
                $matchedIds[] = (int) $row['id'];
            }
        }

        $totalMatched = count($matchedItems);
        $pageItems = array_slice($matchedItems, 0, $limit);
        $hasMore = $totalMatched > $limit;
        $nextCursor = ($hasMore && $pageItems !== []) ? (string) $matchedIds[count($pageItems) - 1] : null;

        return [
            'items' => $pageItems,
            'nextCursor' => $nextCursor,
            'total' => $totalMatched,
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
        $startedTx = !$this->pdo->inTransaction();
        if ($startedTx) {
            $this->pdo->beginTransaction();
        }
        try {
            $lock = $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME) === 'sqlite' ? '' : ' FOR UPDATE';
            $target = $this->findUserByIdOrPublicId($userIdentifier, $lock !== '');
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
                    "SELECT id FROM users WHERE role = 'admin' AND status = 'active' AND id != :id ORDER BY id" . $lock
                );
                $otherAdminsStmt->execute(['id' => $targetId]);
                $otherActiveAdmins = $otherAdminsStmt->fetchAll(PDO::FETCH_COLUMN);
                if (count($otherActiveAdmins) < 1) {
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

            if ($newStatus === 'disabled' || $newRole !== $target['role']) {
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
            if ($startedTx) {
                $this->pdo->commit();
            }
            return $this->formatAdminUserRow($updated ?? $target);
        } catch (\Throwable $e) {
            if ($startedTx && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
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
     * @param array<string, mixed> $row
     * @return array<string, mixed>
     */
    public function formatAdminUserRow(array $row, ?int $nowTs = null, ?array $policy = null): array
    {
        $subscription = $this->evaluator->evaluateUserRow($row, $nowTs, $policy);
        return [
            'id' => (string) $row['public_id'],
            'username' => (string) $row['username'],
            'email' => $row['email'] !== null ? (string) $row['email'] : null,
            'displayName' => (string) $row['display_name'],
            'role' => (string) $row['role'],
            'status' => (string) $row['status'],
            'subscription' => $subscription,
            'subscriptionNote' => isset($row['subscription_note']) && $row['subscription_note'] !== null
                ? (string) $row['subscription_note']
                : null,
            'subscriptionVersion' => max(1, (int) ($row['subscription_version'] ?? 1)),
            'lastLoginAt' => $row['last_login_at'] !== null ? str_replace(' ', 'T', (string) $row['last_login_at']) . 'Z' : null,
            'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
            'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
        ];
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findUserByIdOrPublicId(string $identifier, bool $forUpdate = false): ?array
    {
        $lock = $forUpdate ? ' FOR UPDATE' : '';
        if (ctype_digit($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE id = :id LIMIT 1' . $lock);
            $stmt->execute(['id' => (int) $identifier]);
        } elseif (Uuid::isValid($identifier)) {
            $stmt = $this->pdo->prepare('SELECT * FROM users WHERE public_id = :pid LIMIT 1' . $lock);
            $stmt->execute(['pid' => strtolower($identifier)]);
        } else {
            return null;
        }

        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }
}

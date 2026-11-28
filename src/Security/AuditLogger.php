<?php
declare(strict_types=1);

namespace Yadin\Security;

use PDO;

final class AuditLogger
{
    public function __construct(private readonly PDO $pdo) {}

    /**
     * Records security and administrative events. Never pass passwords, raw tokens, or Authorization headers here.
     *
     * @param array<string, mixed> $details
     */
    public function log(
        string $eventType,
        ?int $actorUserId = null,
        ?int $deviceId = null,
        ?string $targetType = null,
        ?string $targetId = null,
        ?string $ipAddress = null,
        array $details = []
    ): void {
        try {
            $stmt = $this->pdo->prepare(
                'INSERT INTO audit_logs (actor_user_id, device_id, event_type, target_type, target_id, ip_address, details_json, created_at)
                 VALUES (:actor_user_id, :device_id, :event_type, :target_type, :target_id, :ip_address, :details_json, :created_at)'
            );
            $stmt->execute([
                'actor_user_id' => $actorUserId,
                'device_id' => $deviceId,
                'event_type' => $eventType,
                'target_type' => $targetType,
                'target_id' => $targetId,
                'ip_address' => $ipAddress,
                'details_json' => $details === [] ? null : json_encode($details, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                'created_at' => gmdate('Y-m-d H:i:s'),
            ]);
        } catch (\Throwable $e) {
            error_log('AuditLogger write failed: ' . $e->getMessage());
        }
    }
}

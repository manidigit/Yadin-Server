<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;

final class SettingsService
{
    public const MAX_SETTINGS_KEYS = 100;
    public const MAX_VALUE_BYTES = 8192;

    /** Device-local keys that must never be synced as account preferences (D99). */
    private const DEVICE_ONLY_KEYS = [
        'seedImported',
        'seedVersion',
        'seedRevision',
    ];

    public function __construct(private readonly PDO $pdo) {}

    /**
     * @return array<string, array{value: mixed, version: int, updatedAt: string}>
     */
    public function getAll(int $userId): array
    {
        $stmt = $this->pdo->prepare(
            'SELECT setting_key, value_json, version, updated_at
             FROM user_settings
             WHERE user_id = :uid
             ORDER BY setting_key ASC'
        );
        $stmt->execute(['uid' => $userId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $out = [];
        foreach ($rows as $row) {
            $decoded = json_decode((string) $row['value_json'], true);
            $out[(string) $row['setting_key']] = [
                'value' => $decoded,
                'version' => (int) $row['version'],
                'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
            ];
        }
        return $out;
    }

    /**
     * Validates and upserts account settings strictly for $userId.
     *
     * @param array<string, mixed> $settings
     * @return array<string, array{value: mixed, version: int, updatedAt: string}>
     */
    public function upsertSettings(int $userId, array $settings): array
    {
        if (count($settings) > self::MAX_SETTINGS_KEYS) {
            throw new ApiException('VALIDATION_ERROR', 'Too many setting keys in a single request.', 422);
        }

        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();

        try {
            foreach ($settings as $key => $value) {
                if (!is_string($key)) {
                    throw new ApiException('VALIDATION_ERROR', 'Setting keys must be strings.', 422);
                }
                $cleanKey = trim($key);
                if ($cleanKey === '' || strlen($cleanKey) > 120 || preg_match('/^[a-zA-Z0-9._-]+$/', $cleanKey) !== 1) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid setting key: {$key}.", 422);
                }
                if (in_array($cleanKey, self::DEVICE_ONLY_KEYS, true)) {
                    throw new ApiException('VALIDATION_ERROR', "Setting '{$cleanKey}' is device-local and cannot be synced to account settings.", 422);
                }

                $encoded = json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                if ($encoded === false || strlen($encoded) > self::MAX_VALUE_BYTES) {
                    throw new ApiException('VALIDATION_ERROR', "Setting '{$cleanKey}' exceeds maximum value size.", 422);
                }

                $existingStmt = $this->pdo->prepare(
                    'SELECT version FROM user_settings WHERE user_id = :uid AND setting_key = :k LIMIT 1'
                );
                $existingStmt->execute(['uid' => $userId, 'k' => $cleanKey]);
                $existingVer = $existingStmt->fetchColumn();

                if ($existingVer === false) {
                    $newVersion = 1;
                    $this->pdo->prepare(
                        'INSERT INTO user_settings (user_id, setting_key, value_json, version, updated_at)
                         VALUES (:uid, :k, :val, 1, :now)'
                    )->execute([
                        'uid' => $userId,
                        'k' => $cleanKey,
                        'val' => $encoded,
                        'now' => $now,
                    ]);
                } else {
                    $newVersion = ((int) $existingVer) + 1;
                    $this->pdo->prepare(
                        'UPDATE user_settings SET value_json = :val, version = :ver, updated_at = :now
                         WHERE user_id = :uid AND setting_key = :k'
                    )->execute([
                        'val' => $encoded,
                        'ver' => $newVersion,
                        'now' => $now,
                        'uid' => $userId,
                        'k' => $cleanKey,
                    ]);
                }

                $this->pdo->prepare(
                    "DELETE FROM sync_change_log
                     WHERE user_id = :uid AND entity_type = 'user_setting' AND entity_id = :eid"
                )->execute([
                    'uid' => $userId,
                    'eid' => $cleanKey,
                ]);

                $this->pdo->prepare(
                    'INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
                     VALUES (:uid, :etype, :eid, :op, :payload, :ver, :now)'
                )->execute([
                    'uid' => $userId,
                    'etype' => 'user_setting',
                    'eid' => $cleanKey,
                    'op' => 'upsert',
                    'payload' => json_encode(['key' => $cleanKey, 'value' => $value], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
                    'ver' => $newVersion,
                    'now' => $now,
                ]);
            }

            $this->pdo->commit();
            return $this->getAll($userId);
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
}

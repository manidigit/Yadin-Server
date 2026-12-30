<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\BilingualCatalogHelper;
use Yadin\Support\Uuid;
use Yadin\Validation\Validator;

/**
 * Extracted achievement, user_setting, personal_concept, personal_category,
 * focus_concept, and personal_relation sync appliers for SyncService.
 */
final class SyncPersonalApplierHelper
{
    private const DEVICE_ONLY_SETTING_KEYS = ['seedImported', 'seedVersion', 'seedRevision'];
    private const ALLOWED_RELATION_TYPES = [
        'USED_IN',
        'INFLECTED_FORM',
        'SYNONYM',
        'ANTONYM',
        'CONTRAST',
        'EXAMPLE_OF',
        'RELATED_TO',
        'DERIVED_FROM',
        'NEGATIVE_FORM',
    ];

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyAchievement(
        PDO $pdo,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload,
        string $now
    ): array {
        if ($operation === 'delete') {
            return SyncPayloadFormatters::rejected($idx, $opId, 'achievement', $entityId, 'APPEND_ONLY_ENTITY', 'Achievements cannot be deleted via sync.');
        }

        $achId = trim((string) ($payload['achievementId'] ?? $entityId));
        if ($achId === '' || strlen($achId) > 64 || preg_match('/^[a-zA-Z0-9._-]+$/', $achId) !== 1) {
            throw new ApiException('VALIDATION_ERROR', 'Invalid achievementId.', 422);
        }

        $incomingProgress = isset($payload['progress']) ? max(0, (int) $payload['progress']) : 0;
        $incomingUnlockedAt = isset($payload['unlockedAt']) && $payload['unlockedAt'] !== null ? max(0, (int) $payload['unlockedAt']) : null;

        $stmt = $pdo->prepare('SELECT * FROM user_achievements WHERE user_id = :uid AND achievement_id = :aid LIMIT 1');
        $stmt->execute(['uid' => $userId, 'aid' => $achId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false) {
            $mergedProgress = max((int) $existing['progress'], $incomingProgress);
            $existingUnlocked = $existing['unlocked_at'] !== null ? (int) $existing['unlocked_at'] : null;
            if ($existingUnlocked !== null && $incomingUnlockedAt !== null) {
                $mergedUnlocked = min($existingUnlocked, $incomingUnlockedAt);
            } else {
                $mergedUnlocked = $existingUnlocked ?? $incomingUnlockedAt;
            }
            $currentVersion = (int) $existing['version'];
            if ($mergedProgress === (int) $existing['progress'] && $mergedUnlocked === $existingUnlocked) {
                return SyncPayloadFormatters::applied($idx, $opId, 'achievement', $achId, $currentVersion);
            }
            $newVersion = $currentVersion + 1;

            $pdo->prepare(
                'UPDATE user_achievements SET progress = :prog, unlocked_at = :uat, version = :ver, updated_at = :now
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'prog' => $mergedProgress,
                'uat' => $mergedUnlocked,
                'ver' => $newVersion,
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $mergedProgress = $incomingProgress;
            $mergedUnlocked = $incomingUnlockedAt;
            $newVersion = 1;
            $pdo->prepare(
                'INSERT INTO user_achievements (user_id, achievement_id, unlocked_at, progress, version, updated_at)
                 VALUES (:uid, :aid, :uat, :prog, 1, :now)'
            )->execute([
                'uid' => $userId,
                'aid' => $achId,
                'uat' => $mergedUnlocked,
                'prog' => $mergedProgress,
                'now' => $now,
            ]);
        }

        $record = [
            'achievementId' => $achId,
            'progress' => $mergedProgress,
            'unlockedAt' => $mergedUnlocked,
            'version' => $newVersion,
        ];
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'achievement', $achId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'achievement', $achId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyUserSetting(
        PDO $pdo,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $key = trim((string) ($payload['key'] ?? $entityId));
        if ($key === '' || strlen($key) > 120 || preg_match('/^[a-zA-Z0-9._-]+$/', $key) !== 1) {
            throw new ApiException('VALIDATION_ERROR', "Invalid setting key: {$key}.", 422);
        }
        if (in_array($key, self::DEVICE_ONLY_SETTING_KEYS, true)) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'user_setting', $key, 'DEVICE_ONLY_SETTING', "Setting '{$key}' is device-local and cannot be synced.");
        }

        $stmt = $pdo->prepare('SELECT value_json, version FROM user_settings WHERE user_id = :uid AND setting_key = :k LIMIT 1');
        $stmt->execute(['uid' => $userId, 'k' => $key]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($operation === 'delete') {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'user_setting', $key, 0);
            }
            $currentVersion = (int) $existing['version'];
            if ($baseVersion !== null && $currentVersion !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'user_setting', $key, $currentVersion, [
                    'key' => $key,
                    'value' => json_decode((string) $existing['value_json'], true),
                    'version' => $currentVersion,
                ]);
            }
            $newVersion = $currentVersion + 1;
            $delStmt = $pdo->prepare('DELETE FROM user_settings WHERE user_id = :uid AND setting_key = :k AND version = :expected_ver');
            $delStmt->execute(['uid' => $userId, 'k' => $key, 'expected_ver' => $currentVersion]);
            if ($delStmt->rowCount() === 0) {
                throw new ApiException('CONFLICT', 'Concurrent setting modification detected.', 409);
            }
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'user_setting', $key, 'delete', ['key' => $key, 'deleted' => true], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'user_setting', $key, $newVersion);
        }

        if (!array_key_exists('value', $payload)) {
            throw new ApiException('VALIDATION_ERROR', 'Setting payload must include value.', 422);
        }
        $encoded = json_encode($payload['value'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        if ($encoded === false || strlen($encoded) > SettingsService::MAX_VALUE_BYTES) {
            throw new ApiException('VALIDATION_ERROR', "Setting '{$key}' exceeds maximum value size.", 422);
        }

        if ($existing !== false) {
            $currentVersion = (int) $existing['version'];
            if ($baseVersion !== null && $currentVersion !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'user_setting', $key, $currentVersion, [
                    'key' => $key,
                    'value' => json_decode((string) $existing['value_json'], true),
                    'version' => $currentVersion,
                ]);
            }
            if ((string) $existing['value_json'] === $encoded) {
                return SyncPayloadFormatters::applied($idx, $opId, 'user_setting', $key, $currentVersion);
            }
            $newVersion = $currentVersion + 1;
            $updStmt = $pdo->prepare(
                'UPDATE user_settings SET value_json = :val, version = :ver, updated_at = :now
                 WHERE user_id = :uid AND setting_key = :k AND version = :expected_ver'
            );
            $updStmt->execute([
                'val' => $encoded,
                'ver' => $newVersion,
                'now' => $now,
                'uid' => $userId,
                'k' => $key,
                'expected_ver' => $currentVersion,
            ]);
            if ($updStmt->rowCount() === 0) {
                throw new ApiException('CONFLICT', 'Concurrent setting modification detected.', 409);
            }
        } else {
            $newVersion = 1;
            $pdo->prepare('INSERT INTO user_settings (user_id, setting_key, value_json, version, updated_at) VALUES (:uid, :k, :val, 1, :now)')
                ->execute(['uid' => $userId, 'k' => $key, 'val' => $encoded, 'now' => $now]);
        }

        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'user_setting', $key, 'upsert', ['key' => $key, 'value' => $payload['value']], $newVersion, $now);
        return SyncPayloadFormatters::applied($idx, $opId, 'user_setting', $key, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyPersonalConcept(
        PDO $pdo,
        PersonalVocabularyService $personalVocabularyService,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload
    ): array {
        try {
            $pubId = Validator::requiredUuid($entityId, 'entityId');
            $stmt = $pdo->prepare('SELECT owner_user_id, version, language_code FROM concepts WHERE public_id = :pub LIMIT 1');
            $stmt->execute(['pub' => $pubId]);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId || ($existing['language_code'] ?? 'es') !== 'es')) {
                return SyncPayloadFormatters::rejected($idx, $opId, 'personal_concept', $pubId, 'FORBIDDEN_ENTITY', 'Concept is not owned by this user.');
            }

            if ($operation === 'delete') {
                if ($existing === false) {
                    return SyncPayloadFormatters::applied($idx, $opId, 'personal_concept', $pubId, 0);
                }
                if ($baseVersion !== null && (int) $existing['version'] !== $baseVersion) {
                    return SyncPayloadFormatters::conflict($idx, $opId, 'personal_concept', $pubId, (int) $existing['version'], $personalVocabularyService->getOwned($userId, $pubId));
                }
                $personalVocabularyService->delete($userId, $pubId);
                return SyncPayloadFormatters::applied($idx, $opId, 'personal_concept', $pubId, ((int) $existing['version']) + 1);
            }

            if ($existing !== false) {
                if ($baseVersion !== null && (int) $existing['version'] !== $baseVersion) {
                    return SyncPayloadFormatters::conflict($idx, $opId, 'personal_concept', $pubId, (int) $existing['version'], $personalVocabularyService->getOwned($userId, $pubId));
                }
                $updated = $personalVocabularyService->update($userId, $pubId, $payload, true);
                return SyncPayloadFormatters::applied($idx, $opId, 'personal_concept', $pubId, (int) $updated['version']);
            }

            $payload['id'] = $pubId;
            $created = $personalVocabularyService->create($userId, $payload, true);
            return SyncPayloadFormatters::applied($idx, $opId, 'personal_concept', $pubId, (int) $created['version']);
        } catch (ApiException $e) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'personal_concept', $entityId, $e->errorCode, $e->getMessage());
        }
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyPersonalCategory(
        PDO $pdo,
        PersonalVocabularyService $personalVocabularyService,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        array $payload
    ): array {
        try {
            $pubId = Validator::requiredUuid($entityId, 'entityId');
            $stmt = $pdo->prepare('SELECT owner_user_id, is_default FROM categories WHERE public_id = :pub LIMIT 1');
            $stmt->execute(['pub' => $pubId]);
            $existing = $stmt->fetch(PDO::FETCH_ASSOC);

            if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId)) {
                return SyncPayloadFormatters::rejected($idx, $opId, 'personal_category', $pubId, 'FORBIDDEN_ENTITY', 'Category is not owned by this user.');
            }
            if ($existing !== false && (int) $existing['is_default'] === 1) {
                return SyncPayloadFormatters::rejected($idx, $opId, 'personal_category', $pubId, 'FORBIDDEN_ENTITY', 'Default category cannot be modified via sync.');
            }

            if ($operation === 'delete') {
                if ($existing === false) {
                    return SyncPayloadFormatters::applied($idx, $opId, 'personal_category', $pubId, 0);
                }
                $personalVocabularyService->deleteCategory($userId, $pubId);
                return SyncPayloadFormatters::applied($idx, $opId, 'personal_category', $pubId, 1);
            }

            $name = Validator::requiredString($payload, 'name', 1, 160);
            $sortOrder = array_key_exists('sortOrder', $payload) && is_numeric($payload['sortOrder'])
                ? (int) $payload['sortOrder']
                : 100;

            if ($existing !== false) {
                $personalVocabularyService->updateCategory($userId, $pubId, $name, $sortOrder);
            } else {
                $personalVocabularyService->createCategory($userId, $name, $pubId, $sortOrder);
            }
            return SyncPayloadFormatters::applied($idx, $opId, 'personal_category', $pubId, 1);
        } catch (ApiException $e) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'personal_category', $entityId, $e->errorCode, $e->getMessage());
        }
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyFocusConcept(
        PDO $pdo,
        \Closure $resolveConceptId,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $conceptPubId = Validator::requiredUuid((string) ($payload['conceptId'] ?? $entityId), 'conceptId');
        $conceptInternalId = $resolveConceptId($userId, $conceptPubId);
        if ($conceptInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'focus_concept', $conceptPubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $stmt = $pdo->prepare(
            'SELECT * FROM user_focus_concepts WHERE user_id = :uid AND concept_id = :cid LIMIT 1'
        );
        $stmt->execute(['uid' => $userId, 'cid' => $conceptInternalId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;
        $isFocused = ($operation !== 'delete') && (!array_key_exists('isFocused', $payload) || !empty($payload['isFocused']));

        if (!$isFocused) {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'focus_concept', $conceptPubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, SyncPayloadFormatters::formatFocusConcept($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existingClientUpdatedAt > 0 && $clientUpdatedAt > 0 && $clientUpdatedAt < $existingClientUpdatedAt) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, SyncPayloadFormatters::formatFocusConcept($existing));
            }
            $newVersion = $expectedVer + 1;
            $pdo->prepare(
                'UPDATE user_focus_concepts SET deleted_at = :now, version = :ver, client_updated_at = :cuat, updated_at = :now2
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'now' => $now,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now2' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'focus_concept', $conceptPubId, 'delete', [
                'id' => (string) $existing['public_id'],
                'conceptId' => $conceptPubId,
                'isFocused' => false,
                'deleted' => true,
                'clientUpdatedAt' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'version' => $newVersion,
            ], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'focus_concept', $conceptPubId, $newVersion);
        }

        $priority = isset($payload['priority']) ? min(5, max(1, (int) $payload['priority'])) : 1;
        $note = isset($payload['note']) && is_string($payload['note']) && trim($payload['note']) !== ''
            ? mb_substr(trim($payload['note']), 0, 250, 'UTF-8')
            : null;
        $pubId = isset($payload['id']) && is_string($payload['id']) && Uuid::isValid(trim($payload['id']))
            ? strtolower(trim($payload['id']))
            : $conceptPubId;

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, SyncPayloadFormatters::formatFocusConcept($existing));
            }
            $existingClientUpdatedAt = (int) $existing['client_updated_at'];
            if ($existingClientUpdatedAt > 0 && $clientUpdatedAt > 0 && $clientUpdatedAt < $existingClientUpdatedAt) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'focus_concept', $conceptPubId, $expectedVer, SyncPayloadFormatters::formatFocusConcept($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $pdo->prepare(
                'UPDATE user_focus_concepts
                 SET priority = :prio, note = :note, version = :ver, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND user_id = :uid'
            )->execute([
                'prio' => $priority,
                'note' => $note,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, $existingClientUpdatedAt),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $pdo->prepare(
                'INSERT INTO user_focus_concepts
                    (public_id, user_id, concept_id, concept_public_id, priority, note, version, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :cid, :cpub, :prio, :note, 1, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'cid' => $conceptInternalId,
                'cpub' => $conceptPubId,
                'prio' => $priority,
                'note' => $note,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'conceptId' => $conceptPubId,
            'isFocused' => true,
            'priority' => $priority,
            'note' => $note,
            'version' => $newVersion,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'focus_concept', $conceptPubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'focus_concept', $conceptPubId, $newVersion);
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function applyPersonalRelation(
        PDO $pdo,
        \Closure $resolveConceptId,
        int $userId,
        int $idx,
        string $opId,
        string $entityId,
        string $operation,
        ?int $baseVersion,
        array $payload,
        string $now
    ): array {
        $pubId = Validator::requiredUuid($entityId, 'entityId');

        $stmt = $pdo->prepare(
            'SELECT * FROM concept_relations WHERE public_id = :pub LIMIT 1'
        );
        $stmt->execute(['pub' => $pubId]);
        $existing = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($existing !== false && ($existing['owner_user_id'] === null || (int) $existing['owner_user_id'] !== $userId)) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'personal_relation', $pubId, 'FORBIDDEN_ENTITY', 'Relation is not owned by this user.');
        }

        $clientUpdatedAt = isset($payload['clientUpdatedAt']) ? max(0, (int) $payload['clientUpdatedAt']) : 0;

        if ($operation === 'delete') {
            if ($existing === false) {
                return SyncPayloadFormatters::applied($idx, $opId, 'personal_relation', $pubId, 0);
            }
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'personal_relation', $pubId, $expectedVer, SyncPayloadFormatters::formatPersonalRelation($existing));
            }
            $newVersion = $expectedVer + 1;
            $pdo->prepare(
                'UPDATE concept_relations SET deleted_at = :now, version = :ver, client_updated_at = :cuat, updated_at = :now2
                 WHERE id = :id AND owner_user_id = :uid'
            )->execute([
                'now' => $now,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, (int) $existing['client_updated_at']),
                'now2' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
            SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'personal_relation', $pubId, 'delete', [
                'id' => $pubId,
                'sourceConceptId' => (string) $existing['source_concept_public_id'],
                'targetConceptId' => (string) $existing['target_concept_public_id'],
                'relationType' => (string) $existing['relation_type'],
                'deleted' => true,
            ], $newVersion, $now);
            return SyncPayloadFormatters::applied($idx, $opId, 'personal_relation', $pubId, $newVersion);
        }

        $srcPubId = Validator::requiredUuid((string) ($payload['sourceConceptId'] ?? ''), 'payload.sourceConceptId');
        $tgtPubId = Validator::requiredUuid((string) ($payload['targetConceptId'] ?? ''), 'payload.targetConceptId');
        if ($srcPubId === $tgtPubId) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'personal_relation', $pubId, 'VALIDATION_ERROR', 'Self-referential relation is not allowed.');
        }
        $relationType = Validator::requiredEnum($payload, 'relationType', self::ALLOWED_RELATION_TYPES);
        $isBidirectional = !empty($payload['isBidirectional']) ? 1 : 0;
        $confidence = isset($payload['confidence']) ? max(0.0, min(1.0, (float) $payload['confidence'])) : 1.0;
        $note = isset($payload['note']) && is_string($payload['note']) && trim($payload['note']) !== ''
            ? mb_substr(trim($payload['note']), 0, 250, 'UTF-8')
            : null;

        $srcInternalId = $resolveConceptId($userId, $srcPubId);
        $tgtInternalId = $resolveConceptId($userId, $tgtPubId);
        if ($srcInternalId === null || $tgtInternalId === null) {
            return SyncPayloadFormatters::rejected($idx, $opId, 'personal_relation', $pubId, 'CONCEPT_NOT_ACCESSIBLE', 'Referenced concept is not accessible.');
        }

        $canon = BilingualCatalogHelper::canonicalizeRelationEndpoints(
            $srcInternalId,
            $srcPubId,
            $tgtInternalId,
            $tgtPubId,
            $relationType,
            $isBidirectional
        );
        $effSrcId = $canon['sourceId'];
        $effSrcPub = $canon['sourcePubId'];
        $effTgtId = $canon['targetId'];
        $effTgtPub = $canon['targetPubId'];
        $isBidirectional = $canon['isBidirectional'];

        if ($existing === false) {
            $edgeStmt = $pdo->prepare(
                'SELECT * FROM concept_relations
                 WHERE owner_user_id = :uid AND relation_type = :rtype
                   AND ((source_concept_id = :sid AND target_concept_id = :tid)
                        OR (:is_sym = 1 AND source_concept_id = :tid2 AND target_concept_id = :sid2))
                 LIMIT 1'
            );
            $edgeStmt->execute([
                'uid' => $userId,
                'rtype' => $relationType,
                'sid' => $effSrcId,
                'tid' => $effTgtId,
                'is_sym' => BilingualCatalogHelper::isSymmetricRelationType($relationType) ? 1 : 0,
                'tid2' => $effTgtId,
                'sid2' => $effSrcId,
            ]);
            $existing = $edgeStmt->fetch(PDO::FETCH_ASSOC);
        }

        if ($existing !== false) {
            $expectedVer = (int) $existing['version'];
            if ($baseVersion !== null && $expectedVer !== $baseVersion) {
                return SyncPayloadFormatters::conflict($idx, $opId, 'personal_relation', (string) $existing['public_id'], $expectedVer, SyncPayloadFormatters::formatPersonalRelation($existing));
            }
            $newVersion = $expectedVer + 1;
            $effectivePubId = (string) $existing['public_id'];
            $pdo->prepare(
                'UPDATE concept_relations
                 SET source_concept_id = :sid, source_concept_public_id = :spub,
                     target_concept_id = :tid, target_concept_public_id = :tpub,
                     is_bidirectional = :bi, confidence = :conf, note = :note, version = :ver, client_updated_at = :cuat, deleted_at = NULL, updated_at = :now
                 WHERE id = :id AND owner_user_id = :uid'
            )->execute([
                'sid' => $effSrcId,
                'spub' => $effSrcPub,
                'tid' => $effTgtId,
                'tpub' => $effTgtPub,
                'bi' => $isBidirectional,
                'conf' => $confidence,
                'note' => $note,
                'ver' => $newVersion,
                'cuat' => max($clientUpdatedAt, (int) $existing['client_updated_at']),
                'now' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
            ]);
        } else {
            $newVersion = 1;
            $effectivePubId = $pubId;
            $pdo->prepare(
                'INSERT INTO concept_relations
                    (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id,
                     relation_type, is_bidirectional, confidence, source, note, version, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES
                    (:pub, :uid, :sid, :spub, :tid, :tpub, :rtype, :bi, :conf, :src, :note, 1, :cuat, NULL, :now, :now2)'
            )->execute([
                'pub' => $effectivePubId,
                'uid' => $userId,
                'sid' => $effSrcId,
                'spub' => $effSrcPub,
                'tid' => $effTgtId,
                'tpub' => $effTgtPub,
                'rtype' => $relationType,
                'bi' => $isBidirectional,
                'conf' => $confidence,
                'src' => 'USER',
                'note' => $note,
                'cuat' => $clientUpdatedAt,
                'now' => $now,
                'now2' => $now,
            ]);
        }

        $record = [
            'id' => $effectivePubId,
            'sourceConceptId' => $effSrcPub,
            'targetConceptId' => $effTgtPub,
            'relationType' => $relationType,
            'isBidirectional' => $isBidirectional === 1,
            'confidence' => $confidence,
            'source' => 'USER',
            'note' => $note,
            'version' => $newVersion,
            'clientUpdatedAt' => $clientUpdatedAt,
        ];
        SyncPayloadFormatters::appendChangeLog($pdo, $userId, 'personal_relation', $effectivePubId, 'upsert', $record, $newVersion, $now);

        return SyncPayloadFormatters::applied($idx, $opId, 'personal_relation', $effectivePubId, $newVersion);
    }
}

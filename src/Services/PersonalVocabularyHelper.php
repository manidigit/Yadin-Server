<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\TextNormalizer;
use Yadin\Support\Uuid;

/**
 * Extracted personal-category CRUD, concept payload validation, and relational mutation helpers
 * for PersonalVocabularyService without any behavior change.
 */
final class PersonalVocabularyHelper
{
    private const ALLOWED_ENTRY_TYPES = ['WORD', 'PHRASE', 'SENTENCE', 'IDIOM', 'COLLOCATION', 'STRUCTURE'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_CONTENT_TYPES = ['term', 'translation', 'note', 'example', 'pronunciation'];
    private const ALLOWED_GRAMMAR_ROLES = ['VERB', 'NOUN', 'ADJECTIVE', 'ADVERB', 'EXPRESSION', 'OTHER'];

    /**
     * @return list<array<string, mixed>>
     */
    public static function listCategories(PDO $pdo, int $userId): array
    {
        $stmt = $pdo->prepare(
            'SELECT public_id, slug, name, sort_order, is_default, owner_user_id
             FROM categories
             WHERE owner_user_id IS NULL OR owner_user_id = :uid
             ORDER BY owner_user_id IS NOT NULL ASC, sort_order ASC, name ASC'
        );
        $stmt->execute(['uid' => $userId]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        return array_map(static fn(array $r): array => [
            'id' => (string) $r['public_id'],
            'slug' => (string) $r['slug'],
            'name' => (string) $r['name'],
            'sortOrder' => (int) $r['sort_order'],
            'isDefault' => ((int) $r['is_default']) === 1,
            'scope' => $r['owner_user_id'] === null ? 'global' : 'personal',
        ], $rows);
    }

    /**
     * @return array<string, mixed>
     */
    public static function createCategory(PDO $pdo, int $userId, string $name, ?string $publicId = null, int $sortOrder = 100): array
    {
        $cleanName = trim($name);
        if ($cleanName === '' || mb_strlen($cleanName, 'UTF-8') > 160) {
            throw new ApiException('VALIDATION_ERROR', 'Category name must be between 1 and 160 characters.', 422);
        }
        $pubId = ($publicId !== null && trim($publicId) !== '') ? strtolower(trim($publicId)) : Uuid::v4();
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Category id must be a valid UUID.', 422);
        }

        $now = gmdate('Y-m-d H:i:s');
        $dup = $pdo->prepare('SELECT id FROM categories WHERE public_id = :pub LIMIT 1');
        $dup->execute(['pub' => $pubId]);
        if ($dup->fetchColumn() !== false) {
            throw new ApiException('CONFLICT', 'Category ID already exists.', 409);
        }

        $payload = [
            'id' => $pubId,
            'name' => $cleanName,
            'sortOrder' => $sortOrder,
            'isDefault' => false,
            'scope' => 'personal',
        ];

        $ownsTransaction = !$pdo->inTransaction();
        if ($ownsTransaction) {
            $pdo->beginTransaction();
        }
        try {
            $pdo->prepare(
                'INSERT INTO categories (public_id, owner_user_id, slug, name, sort_order, is_default, created_at, updated_at)
                 VALUES (:pub, :uid, :slug, :name, :sort, 0, :now, :now2)'
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'slug' => 'u' . $userId . '_' . $pubId,
                'name' => $cleanName,
                'sort' => $sortOrder,
                'now' => $now,
                'now2' => $now,
            ]);

            self::appendChangeLog($pdo, $userId, 'personal_category', $pubId, 'upsert', $payload, 1, $now);

            if ($ownsTransaction) {
                $pdo->commit();
            }
            return $payload;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return array<string, mixed>
     */
    public static function updateCategory(PDO $pdo, int $userId, string $publicId, ?string $name = null, ?int $sortOrder = null): array
    {
        $pubId = strtolower(trim($publicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Category id must be a valid UUID.', 422);
        }

        $stmt = $pdo->prepare(
            'SELECT id, public_id, owner_user_id, name, sort_order, is_default
             FROM categories
             WHERE public_id = :pub
             LIMIT 1'
        );
        $stmt->execute(['pub' => $pubId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            throw new ApiException('NOT_FOUND', 'Personal category not found.', 404);
        }
        if ($row['owner_user_id'] === null || (int) $row['owner_user_id'] !== $userId) {
            throw new ApiException('FORBIDDEN', 'Category is not owned by this user.', 403);
        }
        if ((int) $row['is_default'] === 1) {
            throw new ApiException('FORBIDDEN', 'Default category cannot be modified.', 403);
        }

        $newName = $name !== null ? trim($name) : (string) $row['name'];
        if ($newName === '' || mb_strlen($newName, 'UTF-8') > 160) {
            throw new ApiException('VALIDATION_ERROR', 'Category name must be between 1 and 160 characters.', 422);
        }
        $newSort = $sortOrder ?? (int) $row['sort_order'];

        $payload = [
            'id' => $pubId,
            'name' => $newName,
            'sortOrder' => $newSort,
            'isDefault' => false,
            'scope' => 'personal',
        ];

        if ($newName === (string) $row['name'] && $newSort === (int) $row['sort_order']) {
            return $payload;
        }

        $now = gmdate('Y-m-d H:i:s');
        $ownsTransaction = !$pdo->inTransaction();
        if ($ownsTransaction) {
            $pdo->beginTransaction();
        }
        try {
            $pdo->prepare(
                'UPDATE categories
                 SET name = :name, sort_order = :sort, updated_at = :now
                 WHERE id = :id AND owner_user_id = :uid AND is_default = 0'
            )->execute([
                'name' => $newName,
                'sort' => $newSort,
                'now' => $now,
                'id' => (int) $row['id'],
                'uid' => $userId,
            ]);

            self::appendChangeLog($pdo, $userId, 'personal_category', $pubId, 'upsert', $payload, 1, $now);

            if ($ownsTransaction) {
                $pdo->commit();
            }
            return $payload;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    public static function deleteCategory(PDO $pdo, int $userId, string $publicId): void
    {
        $pubId = strtolower(trim($publicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Category id must be a valid UUID.', 422);
        }

        $stmt = $pdo->prepare(
            'SELECT id, owner_user_id, is_default
             FROM categories
             WHERE public_id = :pub
             LIMIT 1'
        );
        $stmt->execute(['pub' => $pubId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            throw new ApiException('NOT_FOUND', 'Personal category not found.', 404);
        }
        if ($row['owner_user_id'] === null || (int) $row['owner_user_id'] !== $userId) {
            throw new ApiException('FORBIDDEN', 'Category is not owned by this user.', 403);
        }
        if ((int) $row['is_default'] === 1) {
            throw new ApiException('FORBIDDEN', 'Default category cannot be deleted.', 403);
        }

        $catInternalId = (int) $row['id'];
        $now = gmdate('Y-m-d H:i:s');
        $ownsTransaction = !$pdo->inTransaction();
        if ($ownsTransaction) {
            $pdo->beginTransaction();
        }
        try {
            $pdo->prepare('UPDATE concepts SET primary_category_id = NULL WHERE primary_category_id = :catid AND owner_user_id = :uid')
                ->execute(['catid' => $catInternalId, 'uid' => $userId]);
            $pdo->prepare('DELETE FROM concept_categories WHERE category_id = :catid')
                ->execute(['catid' => $catInternalId]);
            $pdo->prepare('DELETE FROM categories WHERE id = :id AND owner_user_id = :uid AND is_default = 0')
                ->execute(['id' => $catInternalId, 'uid' => $userId]);

            self::appendChangeLog($pdo, $userId, 'personal_category', $pubId, 'delete', ['id' => $pubId, 'deleted' => true], 1, $now);

            if ($ownsTransaction) {
                $pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($ownsTransaction && $pdo->inTransaction()) {
                $pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public static function validatePayload(array $payload, bool $isPatch): array
    {
        $pubId = isset($payload['id']) && is_string($payload['id']) && trim($payload['id']) !== ''
            ? strtolower(trim($payload['id']))
            : Uuid::v4();
        if (!$isPatch && !Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Concept id must be a valid UUID.', 422);
        }

        $entryType = null;
        if (array_key_exists('entryType', $payload)) {
            $entryType = strtoupper(trim((string) $payload['entryType']));
            if (!in_array($entryType, self::ALLOWED_ENTRY_TYPES, true)) {
                throw new ApiException('VALIDATION_ERROR', 'Invalid entryType.', 422);
            }
        } elseif (!$isPatch) {
            $entryType = 'WORD';
        }

        $defaultDiff = null;
        if (array_key_exists('defaultDifficulty', $payload)) {
            $defaultDiff = strtoupper(trim((string) $payload['defaultDifficulty']));
            if (!in_array($defaultDiff, self::ALLOWED_DIFFICULTIES, true)) {
                throw new ApiException('VALIDATION_ERROR', 'Invalid defaultDifficulty.', 422);
            }
        } elseif (!$isPatch) {
            $defaultDiff = 'EASY';
        }

        $hasCategoryChange = array_key_exists('categoryId', $payload) || array_key_exists('categoryIds', $payload);
        $categoryId = null;
        if (array_key_exists('categoryId', $payload) && $payload['categoryId'] !== null && $payload['categoryId'] !== '') {
            if (!is_string($payload['categoryId']) || !Uuid::isValid(trim($payload['categoryId']))) {
                throw new ApiException('VALIDATION_ERROR', 'categoryId must be a valid UUID.', 422);
            }
            $categoryId = strtolower(trim($payload['categoryId']));
        }

        $categoryIds = [];
        if (isset($payload['categoryIds']) && is_array($payload['categoryIds'])) {
            if (count($payload['categoryIds']) > 20) {
                throw new ApiException('VALIDATION_ERROR', 'Too many categories on a single concept (max 20).', 422);
            }
            foreach ($payload['categoryIds'] as $cid) {
                if (!is_string($cid) || !Uuid::isValid(trim($cid))) {
                    throw new ApiException('VALIDATION_ERROR', 'All categoryIds must be valid UUIDs.', 422);
                }
                $categoryIds[] = strtolower(trim($cid));
            }
        }

        $categoryName = null;
        if (isset($payload['categoryName']) && is_string($payload['categoryName']) && trim($payload['categoryName']) !== '') {
            $categoryName = mb_substr(trim($payload['categoryName']), 0, 160, 'UTF-8');
        }

        $contents = null;
        if (array_key_exists('contents', $payload)) {
            if (!is_array($payload['contents']) || $payload['contents'] === []) {
                throw new ApiException('VALIDATION_ERROR', 'contents must be a non-empty array.', 422);
            }
            if (count($payload['contents']) > 30) {
                throw new ApiException('VALIDATION_ERROR', 'Too many content rows on a single concept (max 30).', 422);
            }
            $contents = [];
            foreach ($payload['contents'] as $idx => $ct) {
                if (!is_array($ct)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid content item at index {$idx}.", 422);
                }
                $ctPub = isset($ct['id']) && is_string($ct['id']) && trim($ct['id']) !== ''
                    ? strtolower(trim($ct['id']))
                    : Uuid::v4();
                if (!Uuid::isValid($ctPub)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid content UUID at index {$idx}.", 422);
                }
                $lang = strtolower(trim((string) ($ct['languageCode'] ?? '')));
                if ($lang === '' || strlen($lang) > 12) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid languageCode at index {$idx}.", 422);
                }
                $text = trim((string) ($ct['text'] ?? ''));
                if ($text === '' || mb_strlen($text, 'UTF-8') > 4000) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid content text at index {$idx}.", 422);
                }
                $canonical = isset($ct['canonicalKey']) && is_string($ct['canonicalKey']) && trim($ct['canonicalKey']) !== ''
                    ? trim($ct['canonicalKey'])
                    : TextNormalizer::canonicalKey($text);
                $note = isset($ct['note']) && is_string($ct['note']) && trim($ct['note']) !== '' ? trim($ct['note']) : null;
                $tidx = isset($ct['translationIndex']) ? (int) $ct['translationIndex'] : (int) $idx;
                $ctype = isset($ct['contentType']) && is_string($ct['contentType'])
                    ? strtolower(trim($ct['contentType']))
                    : ($lang === 'fa' ? 'translation' : 'term');
                if (!in_array($ctype, self::ALLOWED_CONTENT_TYPES, true)) {
                    $ctype = ($lang === 'fa') ? 'translation' : 'term';
                }

                $contents[] = [
                    'id' => $ctPub,
                    'languageCode' => $lang,
                    'contentType' => $ctype,
                    'text' => $text,
                    'canonicalKey' => $canonical,
                    'note' => $note,
                    'translationIndex' => $tidx,
                ];
            }
        } elseif (!$isPatch) {
            throw new ApiException('VALIDATION_ERROR', 'contents is required when creating a concept.', 422);
        }

        $active = array_key_exists('active', $payload) ? (bool) $payload['active'] : null;

        $hasGrammarRoleChange = array_key_exists('grammarRole', $payload);
        $grammarRole = null;
        if ($hasGrammarRoleChange && $payload['grammarRole'] !== null && $payload['grammarRole'] !== '') {
            $role = strtoupper(trim((string) $payload['grammarRole']));
            if (!in_array($role, self::ALLOWED_GRAMMAR_ROLES, true)) {
                throw new ApiException('VALIDATION_ERROR', 'Invalid grammarRole.', 422);
            }
            $grammarRole = $role;
        }
        $isNegative = array_key_exists('isNegative', $payload) ? (bool) $payload['isNegative'] : ($isPatch ? null : false);

        return [
            'id' => $pubId,
            'entryType' => $entryType,
            'hasGrammarRoleChange' => $hasGrammarRoleChange,
            'grammarRole' => $grammarRole,
            'isNegative' => $isNegative,
            'defaultDifficulty' => $defaultDiff,
            'hasCategoryChange' => $hasCategoryChange,
            'categoryId' => $categoryId,
            'categoryIds' => array_values(array_unique($categoryIds)),
            'categoryName' => $categoryName,
            'contents' => $contents,
            'active' => $active,
            'clientCreatedAt' => isset($payload['clientCreatedAt']) && is_int($payload['clientCreatedAt']) ? $payload['clientCreatedAt'] : null,
            'clientUpdatedAt' => isset($payload['clientUpdatedAt']) && is_int($payload['clientUpdatedAt']) ? $payload['clientUpdatedAt'] : null,
        ];
    }

    /**
     * @param list<string> $categoryPubIds
     * @return array{0: ?int, 1: list<int>}
     */
    public static function resolveAllowedCategories(
        PDO $pdo,
        int $userId,
        ?string $primaryPubId,
        array $categoryPubIds,
        bool $allowAutoCreate = false,
        ?string $fallbackCategoryName = null
    ): array {
        $allPubs = $categoryPubIds;
        if ($primaryPubId !== null && !in_array($primaryPubId, $allPubs, true)) {
            $allPubs[] = $primaryPubId;
        }
        if ($allPubs === []) {
            return [null, []];
        }

        $placeholders = implode(',', array_fill(0, count($allPubs), '?'));
        $stmt = $pdo->prepare(
            "SELECT id, public_id, owner_user_id FROM categories
             WHERE public_id IN ({$placeholders})"
        );
        $stmt->execute($allPubs);

        $map = [];
        $foreignOwned = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
            $pub = strtolower((string) $r['public_id']);
            if ($r['owner_user_id'] === null || (int) $r['owner_user_id'] === $userId) {
                $map[$pub] = (int) $r['id'];
            } else {
                $foreignOwned[$pub] = true;
            }
        }

        $now = gmdate('Y-m-d H:i:s');
        foreach ($allPubs as $pub) {
            if (isset($map[$pub])) {
                continue;
            }
            if ($allowAutoCreate && !isset($foreignOwned[$pub])) {
                $autoName = ($fallbackCategoryName !== null && trim($fallbackCategoryName) !== '')
                    ? trim($fallbackCategoryName)
                    : 'دسته‌بندی شخصی';
                $pdo->prepare(
                    'INSERT INTO categories (public_id, owner_user_id, slug, name, sort_order, is_default, created_at, updated_at)
                     VALUES (:pub, :uid, :slug, :name, 100, 0, :now, :now2)'
                )->execute([
                    'pub' => $pub,
                    'uid' => $userId,
                    'slug' => 'u' . $userId . '_' . $pub,
                    'name' => $autoName,
                    'now' => $now,
                    'now2' => $now,
                ]);
                $map[$pub] = (int) $pdo->lastInsertId();
                continue;
            }
            throw new ApiException('VALIDATION_ERROR', "Category {$pub} not found or not accessible.", 422);
        }

        $primaryInternal = ($primaryPubId !== null && isset($map[$primaryPubId])) ? $map[$primaryPubId] : null;
        return [$primaryInternal, array_values($map)];
    }

    /**
     * @param list<array<string, mixed>> $contents
     */
    public static function replaceContents(PDO $pdo, int $conceptInternalId, array $contents, string $now): void
    {
        $pdo->prepare('DELETE FROM contents WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
        $ins = $pdo->prepare(
            'INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index, created_at, updated_at)
             VALUES (:pub, :cid, :lang, :ctype, :text, :ckey, :note, :tidx, :now, :now2)'
        );
        foreach ($contents as $ct) {
            $ins->execute([
                'pub' => $ct['id'],
                'cid' => $conceptInternalId,
                'lang' => $ct['languageCode'],
                'ctype' => $ct['contentType'],
                'text' => $ct['text'],
                'ckey' => $ct['canonicalKey'],
                'note' => $ct['note'],
                'tidx' => $ct['translationIndex'],
                'now' => $now,
                'now2' => $now,
            ]);
        }
    }

    /**
     * @param list<int> $categoryInternalIds
     */
    public static function replaceCategories(PDO $pdo, int $conceptInternalId, array $categoryInternalIds): void
    {
        $pdo->prepare('DELETE FROM concept_categories WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
        $ins = $pdo->prepare('INSERT INTO concept_categories (concept_id, category_id) VALUES (:cid, :catid)');
        foreach (array_unique($categoryInternalIds) as $catId) {
            $ins->execute(['cid' => $conceptInternalId, 'catid' => $catId]);
        }
    }

    /**
     * @param array<string, mixed> $payload
     */
    public static function appendChangeLog(
        PDO $pdo,
        int $userId,
        string $entityType,
        string $entityId,
        string $operation,
        array $payload,
        int $version,
        string $now
    ): void {
        $pdo->prepare(
            'DELETE FROM sync_change_log
             WHERE user_id = :uid AND entity_type = :etype AND entity_id = :eid'
        )->execute([
            'uid' => $userId,
            'etype' => $entityType,
            'eid' => $entityId,
        ]);

        $pdo->prepare(
            'INSERT INTO sync_change_log (user_id, entity_type, entity_id, operation, payload_json, version, created_at)
             VALUES (:uid, :etype, :eid, :op, :payload, :ver, :now)'
        )->execute([
            'uid' => $userId,
            'etype' => $entityType,
            'eid' => $entityId,
            'op' => $operation,
            'payload' => json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
            'ver' => $version,
            'now' => $now,
        ]);
    }
}

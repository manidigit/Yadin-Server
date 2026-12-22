<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\BilingualCatalogHelper;
use Yadin\Support\TextNormalizer;
use Yadin\Support\Uuid;

final class PersonalVocabularyService
{
    private const ALLOWED_ENTRY_TYPES = ['WORD', 'PHRASE', 'SENTENCE', 'IDIOM', 'COLLOCATION', 'STRUCTURE'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_CONTENT_TYPES = ['term', 'translation', 'note', 'example', 'pronunciation'];
    private const ALLOWED_GRAMMAR_ROLES = ['VERB', 'NOUN', 'ADJECTIVE', 'ADVERB', 'EXPRESSION', 'OTHER'];

    public function __construct(
        private readonly PDO $pdo,
        private readonly VocabularyQueryService $queryService
    ) {}

    /**
     * Lists ONLY the authenticated user's private vocabulary (owner_user_id = $userId).
     *
     * @return array<string, mixed>
     */
    public function list(int $userId, int $cursor, int $limit, ?string $search = null, bool $includeDeleted = false): array
    {
        $sql = 'SELECT
                    c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                    c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                    cat.public_id AS primary_category_public_id
                FROM concepts c
                LEFT JOIN categories cat ON cat.id = c.primary_category_id
                    AND (cat.owner_user_id IS NULL OR cat.owner_user_id = :cat_uid)
                WHERE c.owner_user_id = :uid
                  AND c.language_code = \'es\'
                  AND c.id > :cursor';

        if (!$includeDeleted) {
            $sql .= ' AND c.active = 1 AND c.deleted_at IS NULL';
        }

        if ($search !== null && trim($search) !== '') {
            $sql .= ' AND (
                c.full_text LIKE :q0
                OR EXISTS (
                    SELECT 1 FROM contents cnt
                    WHERE cnt.concept_id = c.id
                      AND (cnt.content_text LIKE :q1 OR cnt.canonical_key LIKE :q2 OR cnt.note LIKE :q3)
                )
                OR EXISTS (
                    SELECT 1 FROM translations tr
                    INNER JOIN concepts fa_c ON fa_c.id = tr.fa_id
                    WHERE tr.es_id = c.id AND tr.deleted_at IS NULL
                      AND (fa_c.full_text LIKE :q4 OR tr.note LIKE :q5)
                )
            )';
        }

        $sql .= ' ORDER BY c.id ASC LIMIT :limit';

        $stmt = $this->pdo->prepare($sql);
        $stmt->bindValue(':cat_uid', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);

        if ($search !== null && trim($search) !== '') {
            $like = '%' . trim($search) . '%';
            $stmt->bindValue(':q0', $like, PDO::PARAM_STR);
            $stmt->bindValue(':q1', $like, PDO::PARAM_STR);
            $stmt->bindValue(':q2', '%' . TextNormalizer::canonicalKey($search) . '%', PDO::PARAM_STR);
            $stmt->bindValue(':q3', $like, PDO::PARAM_STR);
            $stmt->bindValue(':q4', $like, PDO::PARAM_STR);
            $stmt->bindValue(':q5', $like, PDO::PARAM_STR);
        }

        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $diagCtx = null;
        $items = $this->queryService->hydrateConcepts(
            $rows,
            $diagCtx,
            VocabularyQueryService::RELATION_SCOPE_PERSONAL,
            $userId,
            null
        );
        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

        return [
            'items' => $items,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Fetches a single private concept strictly owned by $userId.
     *
     * @return array<string, mixed>
     */
    public function getOwned(int $userId, string $publicId): array
    {
        $row = $this->findOwnedConceptRow($userId, strtolower(trim($publicId)));
        if ($row === null) {
            throw new ApiException('NOT_FOUND', 'Private vocabulary concept not found.', 404);
        }
        $diagCtx = null;
        return $this->queryService->hydrateConcepts(
            [$row],
            $diagCtx,
            VocabularyQueryService::RELATION_SCOPE_PERSONAL,
            $userId,
            null
        )[0];
    }

    /**
     * Creates a new private concept owned strictly by $userId. Never publishes globally.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function create(int $userId, array $payload, bool $allowAutoCreateCategory = false): array
    {
        $validated = $this->validatePayload($payload, false);
        $pubId = $validated['id'];
        $now = gmdate('Y-m-d H:i:s');

        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $dup = $this->pdo->prepare('SELECT id FROM concepts WHERE public_id = :pub LIMIT 1');
            $dup->execute(['pub' => $pubId]);
            if ($dup->fetchColumn() !== false) {
                throw new ApiException('CONFLICT', 'A concept with this ID already exists.', 409);
            }

            $conceptLang = is_string($payload['languageCode'] ?? null) && preg_match('/^[a-z]{2,12}$/', strtolower(trim($payload['languageCode'])))
                ? strtolower(trim($payload['languageCode']))
                : 'es';
            $esFullText = $conceptLang === 'es'
                ? BilingualCatalogHelper::extractEsFullText($validated['contents'])
                : null;
            if ($esFullText === null && $conceptLang !== 'es') {
                foreach ($validated['contents'] as $ct) {
                    if (strtolower((string) ($ct['languageCode'] ?? '')) === $conceptLang && trim((string) ($ct['text'] ?? '')) !== '') {
                        $esFullText = BilingualCatalogHelper::cleanCatalogText((string) $ct['text']);
                        break;
                    }
                }
            }
            if ($esFullText !== null && BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
                $isMysql = ((string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
                $textCond = $isMysql ? 'CAST(full_text AS BINARY) = CAST(:ft AS BINARY)' : 'full_text = :ft';
                $dupTextStmt = $this->pdo->prepare(
                    "SELECT public_id FROM concepts
                     WHERE owner_user_id = :uid AND language_code = :lang AND active = 1 AND deleted_at IS NULL AND {$textCond}
                     LIMIT 1"
                );
                $dupTextStmt->execute(['uid' => $userId, 'lang' => $conceptLang, 'ft' => $esFullText]);
                $dupEsPub = $dupTextStmt->fetchColumn();
                if ($dupEsPub !== false) {
                    throw new ApiException(
                        'DUPLICATE_CONCEPT',
                        'A personal concept with this term already exists.',
                        409,
                        ['existingConceptId' => (string) $dupEsPub]
                    );
                }
            }

            [$primaryCatId, $catInternalIds] = $this->resolveAllowedCategories(
                $userId,
                $validated['categoryId'],
                $validated['categoryIds'],
                $allowAutoCreateCategory,
                $validated['categoryName'] ?? null
            );

            $this->pdo->prepare(
                "INSERT INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, status, active, version, client_created_at, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES (:pub, :uid, :lang, :ft, :etype, :grole, :isneg, :pcat, :diff, 'published', 1, 1, :ccat, :cuat, NULL, :now, :now2)"
            )->execute([
                'pub' => $pubId,
                'uid' => $userId,
                'lang' => $conceptLang,
                'ft' => $esFullText,
                'etype' => $validated['entryType'],
                'grole' => $validated['grammarRole'],
                'isneg' => !empty($validated['isNegative']) ? 1 : 0,
                'pcat' => $primaryCatId,
                'diff' => $validated['defaultDifficulty'],
                'ccat' => $validated['clientCreatedAt'],
                'cuat' => $validated['clientUpdatedAt'],
                'now' => $now,
                'now2' => $now,
            ]);
            $conceptInternalId = (int) $this->pdo->lastInsertId();

            $this->replaceContents($conceptInternalId, $validated['contents'], $now);
            $this->replaceCategories($conceptInternalId, $catInternalIds);
            BilingualCatalogHelper::syncConceptTranslations(
                $this->pdo,
                $conceptInternalId,
                $pubId,
                $userId,
                'published',
                1,
                $validated['entryType'],
                $validated['contents'],
                $now,
                'USER'
            );

            $hydrated = $this->getOwnedInsideTransaction($userId, $pubId);
            $this->appendChangeLog($userId, 'personal_concept', $pubId, 'upsert', $hydrated, 1, $now);

            if ($ownsTransaction) {
                $this->pdo->commit();
            }
            return $hydrated;
        } catch (ApiException $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Updates a private concept strictly owned by $userId.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function update(int $userId, string $publicId, array $payload, bool $allowAutoCreateCategory = false): array
    {
        $pubId = strtolower(trim($publicId));
        $existing = $this->findOwnedConceptRow($userId, $pubId);
        if ($existing === null) {
            throw new ApiException('NOT_FOUND', 'Private vocabulary concept not found.', 404);
        }

        $validated = $this->validatePayload($payload, true);
        $now = gmdate('Y-m-d H:i:s');
        $conceptInternalId = (int) $existing['id'];

        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $newEntryType = $validated['entryType'] ?? (string) $existing['entry_type'];
            $newGrammarRole = $validated['hasGrammarRoleChange'] ? $validated['grammarRole'] : ($existing['grammar_role'] ?? null);
            $newIsNegative = $validated['isNegative'] ?? (((int) ($existing['is_negative'] ?? 0)) === 1);
            $newDiff = $validated['defaultDifficulty'] ?? (string) $existing['default_difficulty'];
            $newActive = $validated['active'] ?? (((int) $existing['active']) === 1);
            $newDeletedAt = $newActive ? null : $now;
            $newStatus = $newActive ? 'published' : 'archived';
            $expectedVersion = (int) $existing['version'];
            $newVersion = $expectedVersion + 1;

            $primaryCatId = $existing['primary_category_id'] !== null ? (int) $existing['primary_category_id'] : null;
            $updateCats = $validated['hasCategoryChange'];
            $catInternalIds = [];

            if ($updateCats) {
                [$primaryCatId, $catInternalIds] = $this->resolveAllowedCategories(
                    $userId,
                    $validated['categoryId'],
                    $validated['categoryIds'],
                    $allowAutoCreateCategory,
                    $validated['categoryName'] ?? null
                );
            }

            $existingLang = strtolower(trim((string) ($existing['language_code'] ?? 'es')));
            if ($existingLang === '') {
                $existingLang = 'es';
            }
            $esFullText = $validated['contents'] !== null
                ? ($existingLang === 'es' ? BilingualCatalogHelper::extractEsFullText($validated['contents']) : null)
                : null;
            if ($esFullText === null && $validated['contents'] !== null && $existingLang !== 'es') {
                foreach ($validated['contents'] as $ct) {
                    if (strtolower((string) ($ct['languageCode'] ?? '')) === $existingLang && trim((string) ($ct['text'] ?? '')) !== '') {
                        $esFullText = BilingualCatalogHelper::cleanCatalogText((string) $ct['text']);
                        break;
                    }
                }
            }
            if ($esFullText !== null && $newActive && BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
                $isMysql = ((string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME)) === 'mysql';
                $textCond = $isMysql ? 'CAST(full_text AS BINARY) = CAST(:ft AS BINARY)' : 'full_text = :ft';
                $dupTextStmt = $this->pdo->prepare(
                    "SELECT public_id FROM concepts
                     WHERE owner_user_id = :uid AND language_code = :lang AND active = 1 AND deleted_at IS NULL AND id <> :id AND {$textCond}
                     LIMIT 1"
                );
                $dupTextStmt->execute(['uid' => $userId, 'lang' => $existingLang, 'id' => $conceptInternalId, 'ft' => $esFullText]);
                $dupEsPub = $dupTextStmt->fetchColumn();
                if ($dupEsPub !== false) {
                    throw new ApiException(
                        'DUPLICATE_CONCEPT',
                        'A personal concept with this term already exists.',
                        409,
                        ['existingConceptId' => (string) $dupEsPub]
                    );
                }
            }

            $updStmt = $this->pdo->prepare(
                'UPDATE concepts
                 SET full_text = COALESCE(:ft, full_text),
                     entry_type = :etype,
                     grammar_role = :grole,
                     is_negative = :isneg,
                     primary_category_id = :pcat,
                     default_difficulty = :diff,
                     status = :status,
                     active = :active,
                     deleted_at = :deleted_at,
                     version = :version,
                     client_updated_at = COALESCE(:cuat, client_updated_at),
                     updated_at = :now
                 WHERE id = :id AND owner_user_id = :uid AND version = :expected_ver'
            );
            $updStmt->execute([
                'ft' => $esFullText,
                'etype' => $newEntryType,
                'grole' => $newGrammarRole,
                'isneg' => $newIsNegative ? 1 : 0,
                'pcat' => $primaryCatId,
                'diff' => $newDiff,
                'status' => $newStatus,
                'active' => $newActive ? 1 : 0,
                'deleted_at' => $newDeletedAt,
                'version' => $newVersion,
                'cuat' => $validated['clientUpdatedAt'],
                'now' => $now,
                'id' => $conceptInternalId,
                'uid' => $userId,
                'expected_ver' => $expectedVersion,
            ]);
            if ($updStmt->rowCount() === 0) {
                throw new ApiException('VERSION_CONFLICT', 'Concept was concurrently modified.', 409);
            }

            if ($validated['contents'] !== null) {
                $this->replaceContents($conceptInternalId, $validated['contents'], $now);
                BilingualCatalogHelper::syncConceptTranslations(
                    $this->pdo,
                    $conceptInternalId,
                    $pubId,
                    $userId,
                    $newStatus,
                    $newActive ? 1 : 0,
                    $newEntryType,
                    $validated['contents'],
                    $now,
                    'USER'
                );
            } elseif (!$newActive) {
                BilingualCatalogHelper::markConceptTranslationsDeleted($this->pdo, $conceptInternalId, $now);
            }

            if ($updateCats) {
                $this->replaceCategories($conceptInternalId, $catInternalIds);
            }

            $hydrated = $this->getOwnedInsideTransaction($userId, $pubId);
            $this->appendChangeLog($userId, 'personal_concept', $pubId, $newActive ? 'upsert' : 'delete', $hydrated, $newVersion, $now);

            if ($ownsTransaction) {
                $this->pdo->commit();
            }
            return $hydrated;
        } catch (ApiException $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Soft-deletes (tombstones) a private concept strictly owned by $userId.
     */
    public function delete(int $userId, string $publicId): void
    {
        $pubId = strtolower(trim($publicId));
        $existing = $this->findOwnedConceptRow($userId, $pubId);
        if ($existing === null) {
            throw new ApiException('NOT_FOUND', 'Private vocabulary concept not found.', 404);
        }

        $now = gmdate('Y-m-d H:i:s');
        $expectedVersion = (int) $existing['version'];
        $newVersion = $expectedVersion + 1;

        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $delStmt = $this->pdo->prepare(
                "UPDATE concepts
                 SET status = 'archived', active = 0, deleted_at = :now, version = :version, updated_at = :now2
                 WHERE id = :id AND owner_user_id = :uid AND version = :expected_ver"
            );
            $delStmt->execute([
                'now' => $now,
                'version' => $newVersion,
                'now2' => $now,
                'id' => (int) $existing['id'],
                'uid' => $userId,
                'expected_ver' => $expectedVersion,
            ]);
            if ($delStmt->rowCount() === 0) {
                throw new ApiException('VERSION_CONFLICT', 'Concept was concurrently modified.', 409);
            }

            BilingualCatalogHelper::markConceptTranslationsDeleted($this->pdo, (int) $existing['id'], $now);
            $this->appendChangeLog($userId, 'personal_concept', $pubId, 'delete', ['id' => $pubId, 'deleted' => true], $newVersion, $now);
            if ($ownsTransaction) {
                $this->pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Incremental change feed for authenticated user's private vocabulary only.
     *
     * @return array<string, mixed>
     */
    public function changes(int $userId, int $cursor, int $limit): array
    {
        $stmt = $this->pdo->prepare(
            "SELECT seq, entity_id, operation, payload_json, version, created_at
             FROM sync_change_log
             WHERE user_id = :uid
               AND entity_type = 'personal_concept'
               AND seq > :cursor
             ORDER BY seq ASC
             LIMIT :limit"
        );
        $stmt->bindValue(':uid', $userId, PDO::PARAM_INT);
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $changes = array_map(static fn(array $r): array => [
            'seq' => (int) $r['seq'],
            'conceptId' => (string) $r['entity_id'],
            'operation' => (string) $r['operation'],
            'version' => (int) $r['version'],
            'concept' => is_string($r['payload_json']) ? json_decode($r['payload_json'], true) : null,
            'createdAt' => str_replace(' ', 'T', (string) $r['created_at']) . 'Z',
        ], $rows);

        $nextCursor = ($rows !== []) ? (string) $rows[count($rows) - 1]['seq'] : (string) $cursor;

        return [
            'changes' => $changes,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Lists user's personal categories (in addition to global categories).
     *
     * @return list<array<string, mixed>>
     */
    public function listCategories(int $userId): array
    {
        $stmt = $this->pdo->prepare(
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
     * Creates a private category owned by $userId.
     *
     * @return array<string, mixed>
     */
    public function createCategory(int $userId, string $name, ?string $publicId = null, int $sortOrder = 100): array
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
        $dup = $this->pdo->prepare('SELECT id FROM categories WHERE public_id = :pub LIMIT 1');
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

        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $this->pdo->prepare(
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

            $this->appendChangeLog($userId, 'personal_category', $pubId, 'upsert', $payload, 1, $now);

            if ($ownsTransaction) {
                $this->pdo->commit();
            }
            return $payload;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Updates a private category strictly owned by $userId (never global or default categories).
     *
     * @return array<string, mixed>
     */
    public function updateCategory(int $userId, string $publicId, ?string $name = null, ?int $sortOrder = null): array
    {
        $pubId = strtolower(trim($publicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Category id must be a valid UUID.', 422);
        }

        $stmt = $this->pdo->prepare(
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
        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $this->pdo->prepare(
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

            $this->appendChangeLog($userId, 'personal_category', $pubId, 'upsert', $payload, 1, $now);

            if ($ownsTransaction) {
                $this->pdo->commit();
            }
            return $payload;
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Deletes a private category strictly owned by $userId (never global or default categories).
     */
    public function deleteCategory(int $userId, string $publicId): void
    {
        $pubId = strtolower(trim($publicId));
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', 'Category id must be a valid UUID.', 422);
        }

        $stmt = $this->pdo->prepare(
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
        $ownsTransaction = !$this->pdo->inTransaction();
        if ($ownsTransaction) {
            $this->pdo->beginTransaction();
        }
        try {
            $this->pdo->prepare('UPDATE concepts SET primary_category_id = NULL WHERE primary_category_id = :catid AND owner_user_id = :uid')
                ->execute(['catid' => $catInternalId, 'uid' => $userId]);
            $this->pdo->prepare('DELETE FROM concept_categories WHERE category_id = :catid')
                ->execute(['catid' => $catInternalId]);
            $this->pdo->prepare('DELETE FROM categories WHERE id = :id AND owner_user_id = :uid AND is_default = 0')
                ->execute(['id' => $catInternalId, 'uid' => $userId]);

            $this->appendChangeLog($userId, 'personal_category', $pubId, 'delete', ['id' => $pubId, 'deleted' => true], 1, $now);

            if ($ownsTransaction) {
                $this->pdo->commit();
            }
        } catch (\Throwable $e) {
            if ($ownsTransaction && $this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    private function findOwnedConceptRow(int $userId, string $pubId): ?array
    {
        if (!Uuid::isValid($pubId)) {
            return null;
        }
        $stmt = $this->pdo->prepare(
            'SELECT
                c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                cat.public_id AS primary_category_public_id
             FROM concepts c
             LEFT JOIN categories cat ON cat.id = c.primary_category_id
                 AND (cat.owner_user_id IS NULL OR cat.owner_user_id = :cat_uid)
             WHERE c.public_id = :pub AND c.owner_user_id = :uid AND c.language_code = \'es\'
             LIMIT 1'
        );
        $stmt->execute(['cat_uid' => $userId, 'pub' => $pubId, 'uid' => $userId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        return $row === false ? null : $row;
    }

    /**
     * @return array<string, mixed>
     */
    private function getOwnedInsideTransaction(int $userId, string $pubId): array
    {
        $row = $this->findOwnedConceptRow($userId, $pubId);
        if ($row === null) {
            throw new ApiException('INTERNAL_ERROR', 'Failed to reload created concept.', 500);
        }
        $diagCtx = null;
        return $this->queryService->hydrateConcepts(
            [$row],
            $diagCtx,
            VocabularyQueryService::RELATION_SCOPE_PERSONAL,
            $userId,
            null
        )[0];
    }

    /**
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    private function validatePayload(array $payload, bool $isPatch): array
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
     * Resolves category UUIDs verifying each belongs either to global taxonomy or the authenticated user (prevents cross-user category linking).
     * When $allowAutoCreate is true (e.g. during sync push from Android/Web offline), if a category UUID is not yet in `categories` (and not owned by another user), it is auto-created as a personal category for $userId so personal concepts are never rejected/lost.
     *
     * @param list<string> $categoryPubIds
     * @return array{0: ?int, 1: list<int>}
     */
    private function resolveAllowedCategories(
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
        $stmt = $this->pdo->prepare(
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
                $this->pdo->prepare(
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
                $map[$pub] = (int) $this->pdo->lastInsertId();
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
    private function replaceContents(int $conceptInternalId, array $contents, string $now): void
    {
        $this->pdo->prepare('DELETE FROM contents WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
        $ins = $this->pdo->prepare(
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
    private function replaceCategories(int $conceptInternalId, array $categoryInternalIds): void
    {
        $this->pdo->prepare('DELETE FROM concept_categories WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
        $ins = $this->pdo->prepare('INSERT INTO concept_categories (concept_id, category_id) VALUES (:cid, :catid)');
        foreach (array_unique($categoryInternalIds) as $catId) {
            $ins->execute(['cid' => $conceptInternalId, 'catid' => $catId]);
        }
    }

    /**
     * @param array<string, mixed> $payload
     */
    private function appendChangeLog(
        int $userId,
        string $entityType,
        string $entityId,
        string $operation,
        array $payload,
        int $version,
        string $now
    ): void {
        $this->pdo->prepare(
            'DELETE FROM sync_change_log
             WHERE user_id = :uid AND entity_type = :etype AND entity_id = :eid'
        )->execute([
            'uid' => $userId,
            'etype' => $entityType,
            'eid' => $entityId,
        ]);

        $this->pdo->prepare(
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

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
        return PersonalVocabularyHelper::listCategories($this->pdo, $userId);
    }

    /**
     * Creates a private category owned by $userId.
     *
     * @return array<string, mixed>
     */
    public function createCategory(int $userId, string $name, ?string $publicId = null, int $sortOrder = 100): array
    {
        return PersonalVocabularyHelper::createCategory($this->pdo, $userId, $name, $publicId, $sortOrder);
    }

    /**
     * Updates a private category strictly owned by $userId (never global or default categories).
     *
     * @return array<string, mixed>
     */
    public function updateCategory(int $userId, string $publicId, ?string $name = null, ?int $sortOrder = null): array
    {
        return PersonalVocabularyHelper::updateCategory($this->pdo, $userId, $publicId, $name, $sortOrder);
    }

    /**
     * Deletes a private category strictly owned by $userId (never global or default categories).
     */
    public function deleteCategory(int $userId, string $publicId): void
    {
        PersonalVocabularyHelper::deleteCategory($this->pdo, $userId, $publicId);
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
        return PersonalVocabularyHelper::validatePayload($payload, $isPatch);
    }

    /**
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
        return PersonalVocabularyHelper::resolveAllowedCategories(
            $this->pdo,
            $userId,
            $primaryPubId,
            $categoryPubIds,
            $allowAutoCreate,
            $fallbackCategoryName
        );
    }

    /**
     * @param list<array<string, mixed>> $contents
     */
    private function replaceContents(int $conceptInternalId, array $contents, string $now): void
    {
        PersonalVocabularyHelper::replaceContents($this->pdo, $conceptInternalId, $contents, $now);
    }

    /**
     * @param list<int> $categoryInternalIds
     */
    private function replaceCategories(int $conceptInternalId, array $categoryInternalIds): void
    {
        PersonalVocabularyHelper::replaceCategories($this->pdo, $conceptInternalId, $categoryInternalIds);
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
        PersonalVocabularyHelper::appendChangeLog($this->pdo, $userId, $entityType, $entityId, $operation, $payload, $version, $now);
    }
}

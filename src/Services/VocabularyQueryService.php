<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

final class VocabularyQueryService
{
    public const BUNDLED_BASELINE_REVISION = 126;
    public const RELATION_SCOPE_GLOBAL = 'global';
    public const RELATION_SCOPE_PERSONAL = 'personal';
    public const DEFAULT_GLOBAL_LANGUAGE = 'es';

    public function __construct(private readonly PDO $pdo) {}

    public function pdo(): PDO
    {
        return $this->pdo;
    }

    /**
     * Builds the shared, language-independent relation validity SQL contract.
     * Language filtering is strictly parameterized (never hardcoded inside this core helper)
     * so both global Spanish and independent Persian catalogs can reuse the exact same rules.
     *
     * @return array{joins: string, where: string, params: list<array{value: int|string, type: int}>}
     */
    public static function buildRelationValidityClause(
        string $scope = self::RELATION_SCOPE_GLOBAL,
        ?int $ownerUserId = null,
        ?string $languageCode = null,
        string $relAlias = 'r',
        string $srcAlias = 'sc',
        string $tgtAlias = 'tc'
    ): array {
        if (!in_array($scope, [self::RELATION_SCOPE_GLOBAL, self::RELATION_SCOPE_PERSONAL], true)) {
            throw new \InvalidArgumentException("Unsupported relation scope: {$scope}");
        }

        $normalizedLang = null;
        if ($languageCode !== null && trim($languageCode) !== '') {
            $normalizedLang = strtolower(trim($languageCode));
            if (preg_match('/^[a-z]{2,8}$/', $normalizedLang) !== 1) {
                throw new \InvalidArgumentException("Invalid languageCode: {$languageCode}");
            }
        }

        $joins = "INNER JOIN concepts {$srcAlias} ON {$srcAlias}.id = {$relAlias}.source_concept_id
                  INNER JOIN concepts {$tgtAlias} ON {$tgtAlias}.id = {$relAlias}.target_concept_id";

        $clauses = ["{$relAlias}.deleted_at IS NULL"];
        $params = [];

        if ($scope === self::RELATION_SCOPE_GLOBAL) {
            $clauses[] = "{$relAlias}.owner_user_id IS NULL";
            $clauses[] = "{$srcAlias}.owner_user_id IS NULL";
            $clauses[] = "{$srcAlias}.status = 'published'";
            $clauses[] = "{$srcAlias}.active = 1";
            $clauses[] = "{$srcAlias}.deleted_at IS NULL";
            $clauses[] = "{$tgtAlias}.owner_user_id IS NULL";
            $clauses[] = "{$tgtAlias}.status = 'published'";
            $clauses[] = "{$tgtAlias}.active = 1";
            $clauses[] = "{$tgtAlias}.deleted_at IS NULL";
        } else {
            if ($ownerUserId === null || $ownerUserId <= 0) {
                throw new \InvalidArgumentException('Personal relation scope requires a positive ownerUserId.');
            }
            $clauses[] = "(
                (
                    {$relAlias}.owner_user_id IS NULL
                    AND {$srcAlias}.owner_user_id IS NULL
                    AND {$srcAlias}.status = 'published'
                    AND {$tgtAlias}.owner_user_id IS NULL
                    AND {$tgtAlias}.status = 'published'
                )
                OR
                (
                    {$relAlias}.owner_user_id = ?
                    AND ({$srcAlias}.owner_user_id = ? OR ({$srcAlias}.owner_user_id IS NULL AND {$srcAlias}.status = 'published'))
                    AND ({$tgtAlias}.owner_user_id = ? OR ({$tgtAlias}.owner_user_id IS NULL AND {$tgtAlias}.status = 'published'))
                )
            )";
            $params[] = ['value' => $ownerUserId, 'type' => PDO::PARAM_INT];
            $params[] = ['value' => $ownerUserId, 'type' => PDO::PARAM_INT];
            $params[] = ['value' => $ownerUserId, 'type' => PDO::PARAM_INT];
            $clauses[] = "{$srcAlias}.active = 1";
            $clauses[] = "{$srcAlias}.deleted_at IS NULL";
            $clauses[] = "{$tgtAlias}.active = 1";
            $clauses[] = "{$tgtAlias}.deleted_at IS NULL";
        }

        if ($normalizedLang !== null) {
            $clauses[] = "{$srcAlias}.language_code = ?";
            $params[] = ['value' => $normalizedLang, 'type' => PDO::PARAM_STR];
            $clauses[] = "{$tgtAlias}.language_code = ?";
            $params[] = ['value' => $normalizedLang, 'type' => PDO::PARAM_STR];
        }

        return [
            'joins' => $joins,
            'where' => implode(' AND ', $clauses),
            'params' => $params,
        ];
    }

    /**
     * Returns current published global vocabulary manifest.
     *
     * @return array<string, mixed>
     */
    public function getManifest(string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE): array
    {
        $revStmt = $this->pdo->query(
            'SELECT revision_number, seed_version, concept_count, snapshot_sha256, snapshot_size_bytes, changelog_fa, changelog_en, published_at
             FROM vocabulary_revisions
             ORDER BY revision_number DESC
             LIMIT 1'
        );
        $rev = $revStmt->fetch(PDO::FETCH_ASSOC);

        $liveStmt = $this->pdo->prepare(
            "SELECT COUNT(*) FROM concepts
             WHERE owner_user_id IS NULL
               AND language_code = ?
               AND status = 'published'
               AND active = 1
               AND deleted_at IS NULL"
        );
        $liveStmt->bindValue(1, strtolower(trim($languageCode)), PDO::PARAM_STR);
        $liveStmt->execute();
        $livePublishedCount = (int) $liveStmt->fetchColumn();

        $categoriesCount = (int) $this->pdo->query(
            'SELECT COUNT(*) FROM categories WHERE owner_user_id IS NULL'
        )->fetchColumn();

        $persianConceptCount = null;
        $translationCount = null;
        $catalogModelVersion = 1;
        if (\Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            $catalogModelVersion = 2;
            $persianConceptCount = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'fa' AND status = 'published' AND active = 1 AND deleted_at IS NULL"
            )->fetchColumn();
            $translationCount = (int) $this->pdo->query(
                'SELECT COUNT(*) FROM translations WHERE owner_user_id IS NULL AND deleted_at IS NULL'
            )->fetchColumn();
        }

        // Older installations can still read the manifest before applying migration 005.
        $relationsCount = null;
        try {
            $contract = self::buildRelationValidityClause(self::RELATION_SCOPE_GLOBAL, null, $languageCode, 'r', 'sc', 'tc');
            $relCountStmt = $this->pdo->prepare(
                "SELECT COUNT(*) FROM concept_relations r
                 {$contract['joins']}
                 WHERE {$contract['where']}"
            );
            $this->bindTypedParams($relCountStmt, $contract['params'], 0);
            $relCountStmt->execute();
            $relationsCount = (int) $relCountStmt->fetchColumn();
        } catch (\PDOException $error) {
            if ($error->getCode() !== '42S02' && !str_contains($error->getMessage(), 'no such table: concept_relations')) {
                throw $error;
            }
        }

        if ($rev === false) {
            return [
                'schemaVersion' => 1,
                'catalogModelVersion' => $catalogModelVersion,
                'revisionNumber' => 0,
                'seedRevision' => 0,
                'seedVersion' => null,
                'bundledBaselineRevision' => self::BUNDLED_BASELINE_REVISION,
                'conceptCount' => $livePublishedCount,
                'persianConceptCount' => $persianConceptCount,
                'translationCount' => $translationCount,
                'categoriesCount' => $categoriesCount,
                'relationsCount' => $relationsCount,
                'sha256' => null,
                'sizeBytes' => 0,
                'changelogFa' => null,
                'changelogEn' => null,
                'publishedAt' => null,
            ];
        }

        $publishedAt = str_replace(' ', 'T', (string) $rev['published_at']) . 'Z';

        return [
            'schemaVersion' => 1,
            'catalogModelVersion' => $catalogModelVersion,
            'revisionNumber' => (int) $rev['revision_number'],
            'seedRevision' => (int) $rev['revision_number'],
            'seedVersion' => $rev['seed_version'] !== null ? (string) $rev['seed_version'] : null,
            'bundledBaselineRevision' => self::BUNDLED_BASELINE_REVISION,
            'conceptCount' => $livePublishedCount > 0 ? $livePublishedCount : (int) $rev['concept_count'],
            'persianConceptCount' => $persianConceptCount,
            'translationCount' => $translationCount,
            'categoriesCount' => $categoriesCount,
            'relationsCount' => $relationsCount,
            'sha256' => $rev['snapshot_sha256'] !== null ? (string) $rev['snapshot_sha256'] : null,
            'sizeBytes' => (int) ($rev['snapshot_size_bytes'] ?? 0),
            'changelogFa' => $rev['changelog_fa'] !== null ? (string) $rev['changelog_fa'] : null,
            'changelogEn' => $rev['changelog_en'] !== null ? (string) $rev['changelog_en'] : null,
            'publishedAt' => $publishedAt,
        ];
    }

    /**
     * Returns all global categories sorted by sortOrder ASC, name ASC.
     *
     * @return list<array<string, mixed>>
     */
    public function getGlobalCategories(): array
    {
        $stmt = $this->pdo->query(
            'SELECT public_id, slug, name, sort_order, is_default
             FROM categories
             WHERE owner_user_id IS NULL
             ORDER BY sort_order ASC, name ASC'
        );
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        return array_map(static fn(array $r): array => [
            'id' => (string) $r['public_id'],
            'slug' => (string) $r['slug'],
            'name' => (string) $r['name'],
            'sortOrder' => (int) $r['sort_order'],
            'isDefault' => ((int) $r['is_default']) === 1,
        ], $rows);
    }

    /**
     * Paginated initial snapshot of published global vocabulary.
     * Strictly excludes draft, archived, and user-owned private concepts.
     *
     * @param array<string, mixed>|null $diagCtx Optional mutable diagnostic cursor (stage, conceptId, conceptPublicId).
     * @return array<string, mixed>
     */
    public function getSnapshot(
        int $cursor,
        int $limit,
        ?array &$diagCtx = null,
        string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getSnapshot:latest_revision';
            $diagCtx['conceptId'] = null;
            $diagCtx['conceptPublicId'] = null;
            $diagCtx['relatedPublicId'] = null;
        }
        $latestRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getSnapshot:select_concepts';
        }
        $stmt = $this->pdo->prepare(
            "SELECT
                c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                cat.public_id AS primary_category_public_id
             FROM concepts c
             LEFT JOIN categories cat ON cat.id = c.primary_category_id AND cat.owner_user_id IS NULL
             WHERE c.owner_user_id IS NULL
               AND c.language_code = :lang
               AND c.status = 'published'
               AND c.active = 1
               AND c.deleted_at IS NULL
               AND c.id > :cursor
             ORDER BY c.id ASC
             LIMIT :limit"
        );
        $stmt->bindValue(':lang', strtolower(trim($languageCode)), PDO::PARAM_STR);
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $items = $this->hydrateConcepts($rows, $diagCtx, self::RELATION_SCOPE_GLOBAL, null, $languageCode);
        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

        $response = [
            'revisionNumber' => $latestRev,
            'items' => $items,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];

        if ($cursor === 0) {
            if (is_array($diagCtx)) {
                $diagCtx['stage'] = 'getSnapshot:global_categories';
                $diagCtx['conceptId'] = null;
                $diagCtx['conceptPublicId'] = null;
                $diagCtx['relatedPublicId'] = null;
            }
            $response['categories'] = $this->getGlobalCategories();
        }

        return $response;
    }

    /**
     * Compact, paginated feed of global active Persian (`fa`) concepts that have
     * independent educational metadata customized by administrators.
     * Unclassified default rows (`priority_stage IS NULL`, `grammar_role IS NULL`,
     * `primary_category_id IS NULL`, `is_negative = 0`, `default_difficulty = 'EASY'`)
     * are omitted so Web and Android clients avoid downloading all 25k+ rows.
     *
     * @return array<string, mixed>
     */
    public function getCustomizedPersianMetadata(int $cursor = 0, int $limit = 500): array
    {
        $safeCursor = max(0, $cursor);
        $safeLimit = max(1, min(1000, $limit));
        $latestRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (!\Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            return [
                'revisionNumber' => $latestRev,
                'schemaReady' => false,
                'items' => [],
                'nextCursor' => null,
                'hasMore' => false,
            ];
        }

        $stmt = $this->pdo->prepare(
            "SELECT
                fa.id,
                fa.public_id,
                fa.full_text,
                fa.entry_type,
                fa.grammar_role,
                fa.is_negative,
                fa.priority_stage,
                fa.default_difficulty,
                cat.public_id AS primary_category_public_id,
                fa.version,
                fa.updated_at
             FROM concepts fa
             LEFT JOIN categories cat ON cat.id = fa.primary_category_id AND cat.owner_user_id IS NULL
             WHERE fa.owner_user_id IS NULL
               AND fa.language_code = 'fa'
               AND fa.status = 'published'
               AND fa.active = 1
               AND fa.deleted_at IS NULL
               AND fa.id > :cursor
               AND (
                   fa.priority_stage IS NOT NULL
                   OR fa.grammar_role IS NOT NULL
                   OR fa.primary_category_id IS NOT NULL
                   OR fa.is_negative = 1
                   OR fa.default_difficulty != 'EASY'
               )
             ORDER BY fa.id ASC
             LIMIT :limit"
        );
        $stmt->bindValue(':cursor', $safeCursor, PDO::PARAM_INT);
        $stmt->bindValue(':limit', $safeLimit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $safeLimit;
        if ($hasMore) {
            array_pop($rows);
        }

        $items = [];
        foreach ($rows as $row) {
            $primaryCatPub = $row['primary_category_public_id'] !== null ? (string) $row['primary_category_public_id'] : null;
            $items[] = [
                'id' => (string) $row['public_id'],
                'languageCode' => 'fa',
                'fullText' => (string) ($row['full_text'] ?? ''),
                'entryType' => (string) ($row['entry_type'] ?? 'WORD'),
                'grammarRole' => $row['grammar_role'] !== null ? (string) $row['grammar_role'] : null,
                'isNegative' => ((int) ($row['is_negative'] ?? 0)) === 1,
                'priorityStage' => $row['priority_stage'] !== null ? (int) $row['priority_stage'] : null,
                'defaultDifficulty' => (string) ($row['default_difficulty'] ?? 'EASY'),
                'categoryId' => $primaryCatPub,
                'categoryIds' => $primaryCatPub !== null ? [$primaryCatPub] : [],
                'version' => (int) ($row['version'] ?? 1),
                'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
            ];
        }

        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

        return [
            'revisionNumber' => $latestRev,
            'schemaReady' => true,
            'items' => $items,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Incremental revision changes since a given revision number, with tombstones for deleted/obsolete concepts.
     *
     * @param array<string, mixed>|null $diagCtx Optional mutable diagnostic cursor.
     * @return array<string, mixed>
     */
    public function getChanges(int $sinceRevision, int $cursor, int $limit, ?array &$diagCtx = null, string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE): array
    {
        $lang = strtolower(trim($languageCode));
        if ($lang === '' || !preg_match('/^[a-z]{2,12}(?:-[a-z0-9]{2,8})?$/', $lang)) {
            $lang = self::DEFAULT_GLOBAL_LANGUAGE;
        }
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getChanges:latest_revision';
            $diagCtx['conceptId'] = null;
            $diagCtx['conceptPublicId'] = null;
            $diagCtx['relatedPublicId'] = null;
        }
        $latestRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getChanges:select_changes';
        }
        $stmt = $this->pdo->prepare(
            'SELECT
                vc.id AS change_id,
                vr.revision_number,
                vc.concept_id,
                vc.concept_public_id,
                vc.operation,
                vc.payload_json,
                vc.created_at
             FROM vocabulary_changes vc
             INNER JOIN vocabulary_revisions vr ON vr.id = vc.revision_id
             LEFT JOIN concepts c ON c.id = vc.concept_id
             WHERE vr.revision_number > :since_rev
               AND vc.id > :cursor
               AND (c.id IS NULL OR (c.owner_user_id IS NULL AND c.language_code = :lang))
             ORDER BY vr.revision_number ASC, vc.id ASC
             LIMIT :limit'
        );
        $stmt->bindValue(':since_rev', $sinceRevision, PDO::PARAM_INT);
        $stmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $stmt->bindValue(':lang', $lang, PDO::PARAM_STR);
        $stmt->bindValue(':limit', $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        // Batch hydrate concepts referenced by upsert changes if payload_json was not pre-stored
        $conceptIdsToLoad = [];
        foreach ($rows as $row) {
            if ($row['operation'] === 'upsert' && $row['payload_json'] === null && $row['concept_id'] !== null) {
                $conceptIdsToLoad[] = (int) $row['concept_id'];
            }
        }
        $hydratedByPublicId = [];
        if ($conceptIdsToLoad !== []) {
            $placeholders = implode(',', array_fill(0, count($conceptIdsToLoad), '?'));
            $cStmt = $this->pdo->prepare(
                "SELECT
                    c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                    c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                    cat.public_id AS primary_category_public_id
                 FROM concepts c
                 LEFT JOIN categories cat ON cat.id = c.primary_category_id AND cat.owner_user_id IS NULL
                 WHERE c.id IN ({$placeholders}) AND c.owner_user_id IS NULL AND c.language_code = ? AND c.status = 'published' AND c.deleted_at IS NULL"
            );
            if (is_array($diagCtx)) {
                $diagCtx['stage'] = 'getChanges:select_upsert_concepts';
            }
            $this->bindIntList($cStmt, $conceptIdsToLoad);
            $cStmt->bindValue(count($conceptIdsToLoad) + 1, $lang, PDO::PARAM_STR);
            $cStmt->execute();
            $cRows = $cStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
            foreach ($this->hydrateConcepts($cRows, $diagCtx, self::RELATION_SCOPE_GLOBAL, null, $lang) as $hc) {
                $hydratedByPublicId[$hc['id']] = $hc;
            }
        }

        $changes = [];
        foreach ($rows as $row) {
            $pubId = (string) $row['concept_public_id'];
            $op = (string) $row['operation'];
            $conceptPayload = null;
            if ($op === 'upsert') {
                if (is_string($row['payload_json']) && $row['payload_json'] !== '') {
                    $decoded = json_decode($row['payload_json'], true);
                    if (is_array($decoded)) {
                        $payloadLang = isset($decoded['languageCode']) && is_string($decoded['languageCode'])
                            ? strtolower(trim($decoded['languageCode']))
                            : 'es';
                        if ($payloadLang !== $lang) {
                            continue;
                        }
                        $conceptPayload = $decoded;
                    } else {
                        $conceptPayload = null;
                    }
                } else {
                    $conceptPayload = $hydratedByPublicId[$pubId] ?? null;
                    if ($conceptPayload === null) {
                        continue;
                    }
                }
            }

            $changes[] = [
                'changeId' => (int) $row['change_id'],
                'revisionNumber' => (int) $row['revision_number'],
                'conceptId' => $pubId,
                'operation' => $op,
                'concept' => $conceptPayload,
                'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
            ];
        }

        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['change_id'] : null;

        return [
            'sinceRevision' => $sinceRevision,
            'latestRevision' => $latestRev,
            'changes' => $changes,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Hydrates a batch of concept rows with ordered contents and category UUID lists.
     *
     * @param list<array<string, mixed>> $conceptRows
     * @param array<string, mixed>|null $diagCtx Optional mutable diagnostic cursor.
     * @return list<array<string, mixed>>
     */
    public function hydrateConcepts(
        array $conceptRows,
        ?array &$diagCtx = null,
        string $relationScope = self::RELATION_SCOPE_GLOBAL,
        ?int $ownerUserId = null,
        ?string $languageCode = null
    ): array {
        if ($conceptRows === []) {
            return [];
        }

        $ids = array_map(static fn(array $r): int => (int) $r['id'], $conceptRows);
        $publicIdByConceptId = [];
        foreach ($conceptRows as $cr) {
            $publicIdByConceptId[(int) $cr['id']] = (string) ($cr['public_id'] ?? '');
        }
        $placeholders = implode(',', array_fill(0, count($ids), '?'));

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:select_contents';
            $diagCtx['conceptId'] = $ids[0] ?? null;
            $diagCtx['conceptPublicId'] = isset($ids[0]) ? ($publicIdByConceptId[$ids[0]] ?? null) : null;
            $diagCtx['relatedPublicId'] = null;
        }
        $contentsStmt = $this->pdo->prepare(
            "SELECT public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index
             FROM contents
             WHERE concept_id IN ({$placeholders})
             ORDER BY concept_id ASC, language_code ASC, translation_index ASC, id ASC"
        );
        $contentsStmt->execute($ids);
        $contentsByConcept = [];
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:map_contents';
        }
        foreach ($contentsStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $ct) {
            $cid = (int) $ct['concept_id'];
            if (is_array($diagCtx)) {
                $diagCtx['conceptId'] = $cid;
                $diagCtx['conceptPublicId'] = $publicIdByConceptId[$cid] ?? null;
                $diagCtx['relatedPublicId'] = isset($ct['public_id']) ? (string) $ct['public_id'] : null;
            }
            $contentsByConcept[$cid][] = [
                'id' => (string) $ct['public_id'],
                'languageCode' => (string) $ct['language_code'],
                'contentType' => (string) $ct['content_type'],
                'text' => (string) $ct['content_text'],
                'canonicalKey' => (string) $ct['canonical_key'],
                'note' => $ct['note'] !== null ? (string) $ct['note'] : null,
                'translationIndex' => (int) $ct['translation_index'],
            ];
        }

        // Synthesize missing contents cleanly from v5 translations + FA concepts when a concept lacks legacy FA contents
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:check_bilingual_schema';
            $diagCtx['relatedPublicId'] = null;
        }
        if (($languageCode === null || strtolower(trim($languageCode)) !== 'fa') && \Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            if (is_array($diagCtx)) {
                $diagCtx['stage'] = 'hydrateConcepts:select_translations';
                $diagCtx['conceptId'] = $ids[0] ?? null;
                $diagCtx['conceptPublicId'] = isset($ids[0]) ? ($publicIdByConceptId[$ids[0]] ?? null) : null;
            }
            $trStmt = $this->pdo->prepare(
                "SELECT t.public_id, t.es_id, t.es_order, t.note, fa.full_text
                 FROM translations t
                 INNER JOIN concepts fa ON fa.id = t.fa_id
                 WHERE t.es_id IN ({$placeholders})
                   AND t.deleted_at IS NULL
                   AND fa.full_text IS NOT NULL
                 ORDER BY t.es_id ASC, t.es_order ASC, t.id ASC"
            );
            $trStmt->execute($ids);
            $trByConcept = [];
            foreach ($trStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $tr) {
                $trByConcept[(int) $tr['es_id']][] = $tr;
            }
            if (is_array($diagCtx)) {
                $diagCtx['stage'] = 'hydrateConcepts:synthesize_translation_row';
            }
            foreach ($trByConcept as $cid => $trRows) {
                if (is_array($diagCtx)) {
                    $diagCtx['conceptId'] = (int) $cid;
                    $diagCtx['conceptPublicId'] = $publicIdByConceptId[(int) $cid] ?? null;
                    $diagCtx['relatedPublicId'] = null;
                }
                $existingRows = $contentsByConcept[$cid] ?? [];
                $hasFa = false;
                foreach ($existingRows as $er) {
                    if (($er['languageCode'] ?? '') === 'fa') {
                        $hasFa = true;
                        break;
                    }
                }
                if (!$hasFa) {
                    foreach ($trRows as $tr) {
                        if (is_array($diagCtx)) {
                            $diagCtx['relatedPublicId'] = isset($tr['public_id']) ? (string) $tr['public_id'] : null;
                        }
                        $faText = (string) $tr['full_text'];
                        $contentsByConcept[$cid][] = [
                            'id' => (string) $tr['public_id'],
                            'languageCode' => 'fa',
                            'contentType' => 'translation',
                            'text' => $faText,
                            'canonicalKey' => \Yadin\Support\TextNormalizer::canonicalKey($faText),
                            'note' => $tr['note'] !== null ? (string) $tr['note'] : null,
                            'translationIndex' => (int) $tr['es_order'],
                        ];
                    }
                }
            }
        }

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:select_categories';
            $diagCtx['conceptId'] = $ids[0] ?? null;
            $diagCtx['conceptPublicId'] = isset($ids[0]) ? ($publicIdByConceptId[$ids[0]] ?? null) : null;
            $diagCtx['relatedPublicId'] = null;
        }
        $catsStmt = $this->pdo->prepare(
            "SELECT cc.concept_id, cat.public_id AS category_public_id
             FROM concept_categories cc
             INNER JOIN categories cat ON cat.id = cc.category_id
             WHERE cc.concept_id IN ({$placeholders})
             ORDER BY cat.sort_order ASC, cat.name ASC"
        );
        $catsStmt->execute($ids);
        $catsByConcept = [];
        foreach ($catsStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $cc) {
            $catsByConcept[(int) $cc['concept_id']][] = (string) $cc['category_public_id'];
        }

        // Split OR filter across two independent queries with explicit PDO::PARAM_INT bindings.
        // On MariaDB 10.6.28 with native prepared statements (ATTR_EMULATE_PREPARES = false),
        // the combined OR + ORDER BY id ASC query over source_concept_id/target_concept_id triggered:
        // SQLSTATE[HY000] 5: Out of memory (Needed 4294967264 bytes / 0xFFFFFFE0 uint32 underflow).
        // Both branches apply the shared, language-independent relation validity contract (both endpoints joined via PK).
        $relContract = self::buildRelationValidityClause($relationScope, $ownerUserId, $languageCode, 'r', 'sc', 'tc');
        $uniqueRelationsById = [];
        $selectRelationCols = 'r.id, r.public_id, r.source_concept_id, r.source_concept_public_id,
                    r.target_concept_id, r.target_concept_public_id,
                    r.relation_type, r.is_bidirectional, r.confidence, r.source, r.note';

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:select_relations_source';
            $diagCtx['conceptId'] = $ids[0] ?? null;
            $diagCtx['conceptPublicId'] = isset($ids[0]) ? ($publicIdByConceptId[$ids[0]] ?? null) : null;
            $diagCtx['relatedPublicId'] = null;
        }
        $relSourceStmt = $this->pdo->prepare(
            "SELECT {$selectRelationCols}
             FROM concept_relations r
             {$relContract['joins']}
             WHERE r.source_concept_id IN ({$placeholders})
               AND {$relContract['where']}"
        );
        $this->bindIntList($relSourceStmt, $ids);
        $this->bindTypedParams($relSourceStmt, $relContract['params'], count($ids));
        $relSourceStmt->execute();
        foreach ($relSourceStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $rel) {
            $uniqueRelationsById[(int) $rel['id']] = $rel;
        }

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:select_relations_target';
            $diagCtx['conceptId'] = $ids[0] ?? null;
            $diagCtx['conceptPublicId'] = isset($ids[0]) ? ($publicIdByConceptId[$ids[0]] ?? null) : null;
            $diagCtx['relatedPublicId'] = null;
        }
        $relTargetStmt = $this->pdo->prepare(
            "SELECT {$selectRelationCols}
             FROM concept_relations r
             {$relContract['joins']}
             WHERE r.target_concept_id IN ({$placeholders})
               AND r.is_bidirectional = 1
               AND {$relContract['where']}"
        );
        $this->bindIntList($relTargetStmt, $ids);
        $this->bindTypedParams($relTargetStmt, $relContract['params'], count($ids));
        $relTargetStmt->execute();
        foreach ($relTargetStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $rel) {
            $uniqueRelationsById[(int) $rel['id']] = $rel;
        }

        // Preserve deterministic ORDER BY id ASC without triggering MariaDB filesort buffers.
        ksort($uniqueRelationsById, SORT_NUMERIC);

        $idSet = array_fill_keys($ids, true);
        $relsBySourceConcept = [];
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:map_relations';
        }
        foreach ($uniqueRelationsById as $rel) {
            $srcId = (int) $rel['source_concept_id'];
            $tgtId = (int) $rel['target_concept_id'];
            if (is_array($diagCtx)) {
                $diagCtx['conceptId'] = isset($idSet[$srcId]) ? $srcId : $tgtId;
                $diagCtx['conceptPublicId'] = $publicIdByConceptId[$diagCtx['conceptId']] ?? null;
                $diagCtx['relatedPublicId'] = isset($rel['public_id']) ? (string) $rel['public_id'] : null;
            }
            $isBi = ((int) $rel['is_bidirectional']) === 1;
            $item = [
                'id' => (string) $rel['public_id'],
                'sourceConceptId' => (string) $rel['source_concept_public_id'],
                'targetConceptId' => (string) $rel['target_concept_public_id'],
                'relationType' => (string) $rel['relation_type'],
                'isBidirectional' => $isBi,
                'confidence' => (float) $rel['confidence'],
                'source' => (string) $rel['source'],
                'note' => $rel['note'] !== null ? (string) $rel['note'] : null,
            ];
            if (isset($idSet[$srcId])) {
                $relsBySourceConcept[$srcId][] = $item;
            }
            if ($isBi && $tgtId !== $srcId && isset($idSet[$tgtId])) {
                $relsBySourceConcept[$tgtId][] = $item;
            }
        }

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'hydrateConcepts:assemble_concept';
            $diagCtx['relatedPublicId'] = null;
        }
        $result = [];
        foreach ($conceptRows as $row) {
            $cid = (int) $row['id'];
            if (is_array($diagCtx)) {
                $diagCtx['conceptId'] = $cid;
                $diagCtx['conceptPublicId'] = $publicIdByConceptId[$cid] ?? null;
            }
            $catIds = $catsByConcept[$cid] ?? [];
            $primaryCatPub = $row['primary_category_public_id'] !== null ? (string) $row['primary_category_public_id'] : null;
            if ($primaryCatPub !== null && !in_array($primaryCatPub, $catIds, true)) {
                array_unshift($catIds, $primaryCatPub);
            }

            $result[] = [
                'id' => (string) $row['public_id'],
                'entryType' => (string) $row['entry_type'],
                'grammarRole' => isset($row['grammar_role']) && $row['grammar_role'] !== null ? (string) $row['grammar_role'] : null,
                'isNegative' => ((int) ($row['is_negative'] ?? 0)) === 1,
                'categoryId' => $primaryCatPub,
                'categoryIds' => $catIds,
                'defaultDifficulty' => (string) $row['default_difficulty'],
                'priorityStage' => isset($row['priority_stage']) && $row['priority_stage'] !== null ? (int) $row['priority_stage'] : null,
                'active' => ((int) $row['active']) === 1,
                'version' => (int) $row['version'],
                'contents' => $contentsByConcept[$cid] ?? [],
                'relations' => $relsBySourceConcept[$cid] ?? [],
                'clientCreatedAt' => $row['client_created_at'] !== null ? (int) $row['client_created_at'] : null,
                'clientUpdatedAt' => $row['client_updated_at'] !== null ? (int) $row['client_updated_at'] : null,
                'createdAt' => str_replace(' ', 'T', (string) $row['created_at']) . 'Z',
                'updatedAt' => str_replace(' ', 'T', (string) $row['updated_at']) . 'Z',
            ];
        }

        return $result;
    }

    /**
     * Paginated list of active global relations (owner_user_id IS NULL), optionally filtered by conceptId.
     *
     * @return array<string, mixed>
     */
    public function getGlobalRelations(
        int $cursor,
        int $limit,
        ?string $conceptId = null,
        string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        $latestRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        $contract = self::buildRelationValidityClause(self::RELATION_SCOPE_GLOBAL, null, $languageCode, 'r', 'sc', 'tc');
        $hasConceptFilter = $conceptId !== null && trim($conceptId) !== '';
        $where = "WHERE {$contract['where']} AND r.id > ?";
        if ($hasConceptFilter) {
            $where .= ' AND (r.source_concept_public_id = ? OR (r.target_concept_public_id = ? AND r.is_bidirectional = 1))';
        }

        $stmt = $this->pdo->prepare(
            "SELECT r.id, r.public_id, r.source_concept_public_id, r.target_concept_public_id,
                    r.relation_type, r.is_bidirectional, r.confidence, r.source, r.note
             FROM concept_relations r
             {$contract['joins']}
             {$where}
             ORDER BY r.id ASC
             LIMIT ?"
        );
        $offset = 0;
        $this->bindTypedParams($stmt, $contract['params'], $offset);
        $offset += count($contract['params']);
        $stmt->bindValue(++$offset, $cursor, PDO::PARAM_INT);
        if ($hasConceptFilter) {
            $cid = strtolower(trim($conceptId));
            $stmt->bindValue(++$offset, $cid, PDO::PARAM_STR);
            $stmt->bindValue(++$offset, $cid, PDO::PARAM_STR);
        }
        $stmt->bindValue(++$offset, $limit + 1, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $hasMore = count($rows) > $limit;
        if ($hasMore) {
            array_pop($rows);
        }

        $items = array_map(static fn(array $r): array => [
            'id' => (string) $r['public_id'],
            'sourceConceptId' => (string) $r['source_concept_public_id'],
            'targetConceptId' => (string) $r['target_concept_public_id'],
            'relationType' => (string) $r['relation_type'],
            'isBidirectional' => ((int) $r['is_bidirectional']) === 1,
            'confidence' => (float) $r['confidence'],
            'source' => (string) $r['source'],
            'note' => $r['note'] !== null ? (string) $r['note'] : null,
        ], $rows);

        $nextCursor = ($hasMore && $rows !== []) ? (string) $rows[count($rows) - 1]['id'] : null;

        return [
            'revisionNumber' => $latestRev,
            'items' => $items,
            'nextCursor' => $nextCursor,
            'hasMore' => $hasMore,
        ];
    }

    /**
     * Read-only diagnostic probe for the two independent concept_relations hydration branches.
     * Never alters or skips data; returns per-branch execution status, row counts, timings,
     * query plans (EXPLAIN), column types, and safe MariaDB optimizer variables for admins.
     *
     * @return array<string, mixed>
     */
    public function probeRelationsForCursor(
        int $cursor,
        int $limit,
        string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        $driver = 'unknown';
        try {
            $driver = (string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        } catch (\Throwable) {
            $driver = 'unknown';
        }
        $emulatePrepares = null;
        if ($driver === 'mysql') {
            try {
                $emulatePrepares = (bool) $this->pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES);
            } catch (\Throwable) {
                $emulatePrepares = null;
            }
        }

        $normalizedLang = strtolower(trim($languageCode));
        $cStmt = $this->pdo->prepare(
            "SELECT c.id, c.public_id
             FROM concepts c
             WHERE c.owner_user_id IS NULL
               AND c.language_code = :lang
               AND c.status = 'published'
               AND c.active = 1
               AND c.deleted_at IS NULL
               AND c.id > :cursor
             ORDER BY c.id ASC
             LIMIT :limit"
        );
        $cStmt->bindValue(':lang', $normalizedLang, PDO::PARAM_STR);
        $cStmt->bindValue(':cursor', $cursor, PDO::PARAM_INT);
        $cStmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $cStmt->execute();
        $conceptRows = $cStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $ids = array_map(static fn(array $r): int => (int) $r['id'], $conceptRows);

        $schemaInfo = [];
        $dbVars = [];
        if ($driver === 'mysql') {
            try {
                $colRows = $this->pdo->query('SHOW COLUMNS FROM concept_relations')->fetchAll(PDO::FETCH_ASSOC) ?: [];
                foreach ($colRows as $col) {
                    $schemaInfo[] = [
                        'field' => (string) ($col['Field'] ?? ''),
                        'type' => (string) ($col['Type'] ?? ''),
                        'nullable' => (string) ($col['Null'] ?? ''),
                        'key' => (string) ($col['Key'] ?? ''),
                    ];
                }
            } catch (\Throwable $e) {
                $schemaInfo = [['error' => $e::class . ': ' . substr($e->getMessage(), 0, 180)]];
            }

            try {
                $varRows = $this->pdo->query(
                    "SHOW VARIABLES WHERE Variable_name IN (
                        'version', 'version_compile_machine',
                        'sort_buffer_size', 'read_buffer_size',
                        'read_rnd_buffer_size', 'join_buffer_size',
                        'tmp_table_size', 'max_heap_table_size',
                        'optimizer_switch'
                    )"
                )->fetchAll(PDO::FETCH_ASSOC) ?: [];
                foreach ($varRows as $vr) {
                    $name = (string) ($vr['Variable_name'] ?? '');
                    $val = (string) ($vr['Value'] ?? '');
                    $dbVars[$name] = strlen($val) > 512 ? substr($val, 0, 512) . '…' : $val;
                }
            } catch (\Throwable $e) {
                $dbVars = ['error' => $e::class . ': ' . substr($e->getMessage(), 0, 180)];
            }
        }

        if ($ids === []) {
            return [
                'ok' => true,
                'languageCode' => $normalizedLang,
                'cursor' => $cursor,
                'limit' => $limit,
                'conceptCount' => 0,
                'conceptIds' => [],
                'firstConceptPublicId' => null,
                'dbDriver' => $driver,
                'emulatePrepares' => $emulatePrepares,
                'uniqueRelationCount' => 0,
                'branches' => [
                    'source' => ['ok' => true, 'skipped' => true, 'rowCount' => 0, 'elapsedMs' => 0.0, 'explain' => []],
                    'target' => ['ok' => true, 'skipped' => true, 'rowCount' => 0, 'elapsedMs' => 0.0, 'explain' => []],
                ],
                'columns' => $schemaInfo,
                'dbVariables' => $dbVars,
            ];
        }

        $contract = self::buildRelationValidityClause(self::RELATION_SCOPE_GLOBAL, null, $normalizedLang, 'r', 'sc', 'tc');
        $placeholders = implode(',', array_fill(0, count($ids), '?'));
        $selectCols = 'r.id, r.public_id, r.source_concept_id, r.source_concept_public_id, r.target_concept_id, r.target_concept_public_id, r.relation_type, r.is_bidirectional, r.confidence, r.source, r.note';
        $branchSql = [
            'source' => "SELECT {$selectCols} FROM concept_relations r {$contract['joins']} WHERE r.source_concept_id IN ({$placeholders}) AND {$contract['where']}",
            'target' => "SELECT {$selectCols} FROM concept_relations r {$contract['joins']} WHERE r.target_concept_id IN ({$placeholders}) AND r.is_bidirectional = 1 AND {$contract['where']}",
        ];

        $branchResults = [];
        $uniqueIds = [];
        $allOk = true;

        foreach ($branchSql as $name => $sql) {
            $started = microtime(true);
            $explain = [];
            try {
                if ($driver === 'mysql') {
                    try {
                        $exStmt = $this->pdo->prepare('EXPLAIN ' . $sql);
                        $this->bindIntList($exStmt, $ids);
                        $this->bindTypedParams($exStmt, $contract['params'], count($ids));
                        $exStmt->execute();
                        foreach ($exStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $er) {
                            $explain[] = [
                                'selectType' => $er['select_type'] ?? null,
                                'table' => $er['table'] ?? null,
                                'type' => $er['type'] ?? null,
                                'possibleKeys' => $er['possible_keys'] ?? null,
                                'key' => $er['key'] ?? null,
                                'keyLen' => $er['key_len'] ?? null,
                                'rows' => isset($er['rows']) ? (int) $er['rows'] : null,
                                'extra' => $er['Extra'] ?? null,
                            ];
                        }
                    } catch (\Throwable $exErr) {
                        $explain[] = ['error' => $exErr::class . ': ' . substr($exErr->getMessage(), 0, 180)];
                    }
                } elseif ($driver === 'sqlite') {
                    try {
                        $exStmt = $this->pdo->prepare('EXPLAIN QUERY PLAN ' . $sql);
                        $this->bindIntList($exStmt, $ids);
                        $this->bindTypedParams($exStmt, $contract['params'], count($ids));
                        $exStmt->execute();
                        foreach ($exStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $er) {
                            $explain[] = ['detail' => (string) ($er['detail'] ?? '')];
                        }
                    } catch (\Throwable $exErr) {
                        $explain[] = ['error' => $exErr::class . ': ' . substr($exErr->getMessage(), 0, 180)];
                    }
                }

                $stmt = $this->pdo->prepare($sql);
                $this->bindIntList($stmt, $ids);
                $this->bindTypedParams($stmt, $contract['params'], count($ids));
                $stmt->execute();
                $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
                foreach ($rows as $row) {
                    $uniqueIds[(int) $row['id']] = true;
                }
                $branchResults[$name] = [
                    'ok' => true,
                    'skipped' => false,
                    'rowCount' => count($rows),
                    'elapsedMs' => round((microtime(true) - $started) * 1000.0, 2),
                    'explain' => $explain,
                ];
            } catch (\Throwable $e) {
                $allOk = false;
                $sqlState = null;
                $driverCode = null;
                if ($e instanceof \PDOException) {
                    $rawState = $e->errorInfo[0] ?? $e->getCode();
                    $sqlState = is_scalar($rawState) ? substr((string) $rawState, 0, 16) : null;
                    if (isset($e->errorInfo[1]) && is_scalar($e->errorInfo[1])) {
                        $driverCode = (int) $e->errorInfo[1];
                    }
                }
                $branchResults[$name] = [
                    'ok' => false,
                    'skipped' => false,
                    'rowCount' => 0,
                    'elapsedMs' => round((microtime(true) - $started) * 1000.0, 2),
                    'explain' => $explain,
                    'exceptionClass' => $e::class,
                    'sqlState' => $sqlState,
                    'driverCode' => $driverCode,
                    'message' => substr($e->getMessage(), 0, 260),
                ];
            }
        }

        return [
            'ok' => $allOk,
            'languageCode' => $normalizedLang,
            'cursor' => $cursor,
            'limit' => $limit,
            'conceptCount' => count($ids),
            'conceptIds' => array_slice($ids, 0, 20),
            'firstConceptPublicId' => (string) ($conceptRows[0]['public_id'] ?? ''),
            'dbDriver' => $driver,
            'emulatePrepares' => $emulatePrepares,
            'uniqueRelationCount' => count($uniqueIds),
            'branches' => $branchResults,
            'columns' => $schemaInfo,
            'dbVariables' => $dbVars,
        ];
    }

    /**
     * Strictly read-only diagnostic breakdown explaining exact counts behind any discrepancy
     * between legacy Manifest, legacy unfiltered hydrateConcepts(), and the canonical contract.
     * Never deletes or modifies any database row and exposes zero personal data or text content.
     *
     * @return array<string, mixed>
     */
    public function auditGlobalRelationsBreakdown(string $languageCode = self::DEFAULT_GLOBAL_LANGUAGE): array
    {
        $normalizedLang = strtolower(trim($languageCode));
        if (preg_match('/^[a-z]{2,8}$/', $normalizedLang) !== 1) {
            throw new \InvalidArgumentException("Invalid languageCode: {$languageCode}");
        }

        $isCanonical = static fn(?array $c, string $lang): bool =>
            $c !== null
            && $c['owner_user_id'] === null
            && (string) $c['status'] === 'published'
            && ((int) $c['active']) === 1
            && $c['deleted_at'] === null
            && (string) $c['language_code'] === $lang;

        $isLegacyActiveGlobal = static fn(?array $c): bool =>
            $c !== null
            && $c['owner_user_id'] === null
            && ((int) $c['active']) === 1;

        $stmt = $this->pdo->query(
            'SELECT
                r.id AS rel_id,
                r.public_id AS rel_public_id,
                r.owner_user_id AS rel_owner_user_id,
                r.relation_type,
                r.is_bidirectional,
                r.source_concept_id,
                r.source_concept_public_id,
                r.target_concept_id,
                r.target_concept_public_id,
                sc.id AS sc_exists,
                sc.public_id AS sc_public_id,
                sc.owner_user_id AS sc_owner_user_id,
                sc.language_code AS sc_language_code,
                sc.status AS sc_status,
                sc.active AS sc_active,
                sc.deleted_at AS sc_deleted_at,
                tc.id AS tc_exists,
                tc.public_id AS tc_public_id,
                tc.owner_user_id AS tc_owner_user_id,
                tc.language_code AS tc_language_code,
                tc.status AS tc_status,
                tc.active AS tc_active,
                tc.deleted_at AS tc_deleted_at
             FROM concept_relations r
             LEFT JOIN concepts sc ON sc.id = r.source_concept_id
             LEFT JOIN concepts tc ON tc.id = r.target_concept_id
             WHERE r.deleted_at IS NULL
             ORDER BY r.id ASC'
        );

        $symmetricTypes = ['SYNONYM' => true, 'ANTONYM' => true, 'CONTRAST' => true, 'RELATED_TO' => true];
        $manifestLegacyActiveOnlyCount = 0;
        $snapshotLegacyUnfilteredCount = 0;
        $canonicalValidCount = 0;
        $relationsWithAnyInvalidEndpoint = 0;
        $symmetricWithoutBidirectionalCount = 0;
        $reasons = [
            'relationOwnerNotNull' => 0,
            'endpointMissingRow' => 0,
            'endpointOwnerNotNull' => 0,
            'endpointInactive' => 0,
            'endpointNotPublished' => 0,
            'endpointSoftDeleted' => 0,
            'endpointWrongLanguage' => 0,
        ];
        $invalidEndpoints = [];
        $sampleInvalidRelations = [];

        while (($row = $stmt->fetch(PDO::FETCH_ASSOC)) !== false) {
            $sc = $row['sc_exists'] !== null ? [
                'id' => (int) $row['sc_exists'],
                'public_id' => (string) $row['sc_public_id'],
                'owner_user_id' => $row['sc_owner_user_id'],
                'language_code' => (string) $row['sc_language_code'],
                'status' => (string) $row['sc_status'],
                'active' => (int) $row['sc_active'],
                'deleted_at' => $row['sc_deleted_at'],
            ] : null;
            $tc = $row['tc_exists'] !== null ? [
                'id' => (int) $row['tc_exists'],
                'public_id' => (string) $row['tc_public_id'],
                'owner_user_id' => $row['tc_owner_user_id'],
                'language_code' => (string) $row['tc_language_code'],
                'status' => (string) $row['tc_status'],
                'active' => (int) $row['tc_active'],
                'deleted_at' => $row['tc_deleted_at'],
            ] : null;

            $relIsGlobal = $row['rel_owner_user_id'] === null;
            $isBi = ((int) $row['is_bidirectional']) === 1;
            $srcCanon = $isCanonical($sc, $normalizedLang);
            $tgtCanon = $isCanonical($tc, $normalizedLang);

            if ($relIsGlobal && $isLegacyActiveGlobal($sc) && $isLegacyActiveGlobal($tc)) {
                $manifestLegacyActiveOnlyCount++;
            }

            // Old hydrateConcepts() attached any non-deleted relation where source was in Snapshot OR (isBi && target was in Snapshot)
            $legacyIncludedInSnapshot = $srcCanon || ($isBi && $tgtCanon);
            if ($legacyIncludedInSnapshot) {
                $snapshotLegacyUnfilteredCount++;
            }

            if ($relIsGlobal && $srcCanon && $tgtCanon) {
                $canonicalValidCount++;
                if (isset($symmetricTypes[(string) $row['relation_type']]) && !$isBi) {
                    $symmetricWithoutBidirectionalCount++;
                }
                continue;
            }

            // Only classify discrepancies that actually touch the target catalog's canonical concepts
            if (!$legacyIncludedInSnapshot && !($relIsGlobal && $isLegacyActiveGlobal($sc) && $isLegacyActiveGlobal($tc))) {
                continue;
            }

            $relationsWithAnyInvalidEndpoint++;
            $relReasons = [];
            if (!$relIsGlobal) {
                $reasons['relationOwnerNotNull']++;
                $relReasons[] = 'relationOwnerNotNull';
            }

            $inspectEndpoint = static function (?array $ep, int $epId, string $epPubId, string $role) use (
                $normalizedLang,
                &$reasons,
                &$relReasons,
                &$invalidEndpoints
            ): void {
                if ($ep === null) {
                    $relReasons[] = "{$role}:missingRow";
                    $key = "missing:{$epId}";
                    if (!isset($invalidEndpoints[$key])) {
                        $invalidEndpoints[$key] = [
                            'conceptId' => $epId,
                            'publicId' => $epPubId,
                            'exists' => false,
                            'ownerIsNull' => null,
                            'languageCode' => null,
                            'status' => null,
                            'active' => null,
                            'isDeleted' => null,
                            'relationCount' => 0,
                        ];
                    }
                    $invalidEndpoints[$key]['relationCount']++;
                    return;
                }
                $bad = false;
                if ($ep['owner_user_id'] !== null) {
                    $relReasons[] = "{$role}:ownerNotNull";
                    $bad = true;
                }
                if ($ep['active'] !== 1) {
                    $relReasons[] = "{$role}:inactive";
                    $bad = true;
                }
                if ($ep['status'] !== 'published') {
                    $relReasons[] = "{$role}:notPublished";
                    $bad = true;
                }
                if ($ep['deleted_at'] !== null) {
                    $relReasons[] = "{$role}:softDeleted";
                    $bad = true;
                }
                if ($ep['language_code'] !== $normalizedLang) {
                    $relReasons[] = "{$role}:wrongLanguage";
                    $bad = true;
                }
                if ($bad) {
                    $key = "id:{$epId}";
                    if (!isset($invalidEndpoints[$key])) {
                        $invalidEndpoints[$key] = [
                            'conceptId' => $epId,
                            'publicId' => $ep['public_id'],
                            'exists' => true,
                            'ownerIsNull' => $ep['owner_user_id'] === null,
                            'languageCode' => $ep['language_code'],
                            'status' => $ep['status'],
                            'active' => $ep['active'] === 1,
                            'isDeleted' => $ep['deleted_at'] !== null,
                            'relationCount' => 0,
                        ];
                    }
                    $invalidEndpoints[$key]['relationCount']++;
                }
            };

            $hasMissingErr = ($sc === null) || ($tc === null);
            $hasOwnerErr = ($sc !== null && $sc['owner_user_id'] !== null) || ($tc !== null && $tc['owner_user_id'] !== null);
            $hasInactiveErr = ($sc !== null && $sc['active'] !== 1) || ($tc !== null && $tc['active'] !== 1);
            $hasUnpubErr = ($sc !== null && $sc['status'] !== 'published') || ($tc !== null && $tc['status'] !== 'published');
            $hasDelErr = ($sc !== null && $sc['deleted_at'] !== null) || ($tc !== null && $tc['deleted_at'] !== null);
            $hasLangErr = ($sc !== null && $sc['language_code'] !== $normalizedLang) || ($tc !== null && $tc['language_code'] !== $normalizedLang);
            if ($hasMissingErr) $reasons['endpointMissingRow']++;
            if ($hasOwnerErr) $reasons['endpointOwnerNotNull']++;
            if ($hasInactiveErr) $reasons['endpointInactive']++;
            if ($hasUnpubErr) $reasons['endpointNotPublished']++;
            if ($hasDelErr) $reasons['endpointSoftDeleted']++;
            if ($hasLangErr) $reasons['endpointWrongLanguage']++;

            $inspectEndpoint($sc, (int) $row['source_concept_id'], (string) $row['source_concept_public_id'], 'source');
            $inspectEndpoint($tc, (int) $row['target_concept_id'], (string) $row['target_concept_public_id'], 'target');

            if (count($sampleInvalidRelations) < 50) {
                $sampleInvalidRelations[] = [
                    'relationId' => (int) $row['rel_id'],
                    'relationPublicId' => (string) $row['rel_public_id'],
                    'relationOwnerIsNull' => $relIsGlobal,
                    'relationType' => (string) $row['relation_type'],
                    'isBidirectional' => $isBi,
                    'sourceConceptId' => (int) $row['source_concept_id'],
                    'targetConceptId' => (int) $row['target_concept_id'],
                    'reasons' => $relReasons,
                ];
            }
        }

        $endpointsList = array_values($invalidEndpoints);
        usort($endpointsList, static fn(array $a, array $b): int => $b['relationCount'] <=> $a['relationCount']);

        return [
            'ok' => true,
            'readOnly' => true,
            'noDataDeleted' => true,
            'languageCode' => $normalizedLang,
            'counts' => [
                'canonicalValidCount' => $canonicalValidCount,
                'manifestLegacyActiveOnlyCount' => $manifestLegacyActiveOnlyCount,
                'snapshotLegacyUnfilteredCount' => $snapshotLegacyUnfilteredCount,
                'legacySnapshotMinusManifest' => $snapshotLegacyUnfilteredCount - $manifestLegacyActiveOnlyCount,
                'manifestLegacyMinusCanonical' => $manifestLegacyActiveOnlyCount - $canonicalValidCount,
                'legacySnapshotMinusCanonical' => $snapshotLegacyUnfilteredCount - $canonicalValidCount,
                'relationsWithAnyInvalidEndpoint' => $relationsWithAnyInvalidEndpoint,
                'symmetricWithoutBidirectionalCount' => $symmetricWithoutBidirectionalCount,
            ],
            'overlappingReasons' => true,
            'reasons' => $reasons,
            'distinctInvalidEndpointIdsCount' => count($endpointsList),
            'invalidEndpointsSample' => array_slice($endpointsList, 0, 50),
            'sampleInvalidRelations' => $sampleInvalidRelations,
            'dualIdIntegrity' => (new DualIdIntegrityAuditService($this->pdo))->summarizeConceptRelations(),
        ];
    }

    /**
     * Strictly read-only dual-ID integrity audit across concept_relations, translations,
     * and all other dual-ID tables.
     *
     * @return array<string, mixed>
     */
    public function auditDualIdIntegrity(): array
    {
        return (new DualIdIntegrityAuditService($this->pdo))->run();
    }

    /**
     * Binds positional integer parameters explicitly as PDO::PARAM_INT so native prepared
     * statements (ATTR_EMULATE_PREPARES = false) transmit binary integers instead of strings.
     *
     * @param list<int> $ids
     */
    private function bindIntList(\PDOStatement $stmt, array $ids): void
    {
        foreach (array_values($ids) as $idx => $id) {
            $stmt->bindValue($idx + 1, (int) $id, PDO::PARAM_INT);
        }
    }

    /**
     * Binds positional typed parameters after an optional offset (used by the shared relation contract).
     *
     * @param list<array{value: int|string, type: int}> $params
     */
    private function bindTypedParams(\PDOStatement $stmt, array $params, int $offset): void
    {
        foreach (array_values($params) as $idx => $param) {
            $stmt->bindValue($offset + $idx + 1, $param['value'], $param['type']);
        }
    }
}

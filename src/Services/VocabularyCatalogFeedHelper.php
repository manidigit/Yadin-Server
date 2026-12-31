<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

/**
 * Extracted catalog feed query helpers (manifest, global categories, snapshot,
 * customized Persian metadata, and uncached upsert concept loading) for VocabularyQueryService.
 */
final class VocabularyCatalogFeedHelper
{
    /**
     * @return array<string, mixed>
     */
    public static function getManifest(PDO $pdo, string $languageCode = VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE): array
    {
        $revStmt = $pdo->query(
            'SELECT revision_number, seed_version, concept_count, snapshot_sha256, snapshot_size_bytes, changelog_fa, changelog_en, published_at
             FROM vocabulary_revisions
             ORDER BY revision_number DESC
             LIMIT 1'
        );
        $rev = $revStmt->fetch(PDO::FETCH_ASSOC);

        $liveStmt = $pdo->prepare(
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

        $categoriesCount = (int) $pdo->query(
            'SELECT COUNT(*) FROM categories WHERE owner_user_id IS NULL'
        )->fetchColumn();

        $persianConceptCount = null;
        $translationCount = null;
        $catalogModelVersion = 1;
        if (\Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($pdo)) {
            $catalogModelVersion = 2;
            $persianConceptCount = (int) $pdo->query(
                "SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'fa' AND status = 'published' AND active = 1 AND deleted_at IS NULL"
            )->fetchColumn();
            $translationCount = (int) $pdo->query(
                'SELECT COUNT(*) FROM translations WHERE owner_user_id IS NULL AND deleted_at IS NULL'
            )->fetchColumn();
        }

        // Older installations can still read the manifest before applying migration 005.
        $relationsCount = null;
        try {
            $contract = VocabularyQueryService::buildRelationValidityClause(
                VocabularyQueryService::RELATION_SCOPE_GLOBAL,
                null,
                $languageCode,
                'r',
                'sc',
                'tc'
            );
            $relCountStmt = $pdo->prepare(
                "SELECT COUNT(*) FROM concept_relations r
                 {$contract['joins']}
                 WHERE {$contract['where']}"
            );
            foreach (array_values($contract['params']) as $idx => $param) {
                $relCountStmt->bindValue($idx + 1, $param['value'], $param['type']);
            }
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
                'bundledBaselineRevision' => VocabularyQueryService::BUNDLED_BASELINE_REVISION,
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
            'bundledBaselineRevision' => VocabularyQueryService::BUNDLED_BASELINE_REVISION,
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
     * @return list<array<string, mixed>>
     */
    public static function getGlobalCategories(PDO $pdo): array
    {
        $stmt = $pdo->query(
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
     * @param array<string, mixed>|null $diagCtx
     * @return array<string, mixed>
     */
    public static function getSnapshot(
        PDO $pdo,
        VocabularyQueryService $service,
        int $cursor,
        int $limit,
        ?array &$diagCtx = null,
        string $languageCode = VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getSnapshot:latest_revision';
            $diagCtx['conceptId'] = null;
            $diagCtx['conceptPublicId'] = null;
            $diagCtx['relatedPublicId'] = null;
        }
        $latestRev = (int) ($pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (is_array($diagCtx)) {
            $diagCtx['stage'] = 'getSnapshot:select_concepts';
        }
        $stmt = $pdo->prepare(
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

        $items = $service->hydrateConcepts($rows, $diagCtx, VocabularyQueryService::RELATION_SCOPE_GLOBAL, null, $languageCode);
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
            $response['categories'] = self::getGlobalCategories($pdo);
        }

        return $response;
    }

    /**
     * @return array<string, mixed>
     */
    public static function getCustomizedPersianMetadata(PDO $pdo, int $cursor = 0, int $limit = 500): array
    {
        $safeCursor = max(0, $cursor);
        $safeLimit = max(1, min(1000, $limit));
        $latestRev = (int) ($pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (!\Yadin\Support\BilingualCatalogHelper::hasBilingualSchema($pdo)) {
            return [
                'revisionNumber' => $latestRev,
                'schemaReady' => false,
                'items' => [],
                'nextCursor' => null,
                'hasMore' => false,
            ];
        }

        $stmt = $pdo->prepare(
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
     * @param list<int> $conceptIds
     * @param array<string, mixed>|null $diagCtx
     * @return array<string, array<string, mixed>>
     */
    public static function loadHydratedUpsertConcepts(
        PDO $pdo,
        VocabularyQueryService $service,
        array $conceptIds,
        string $lang,
        ?array &$diagCtx = null
    ): array {
        if ($conceptIds === []) {
            return [];
        }
        $placeholders = implode(',', array_fill(0, count($conceptIds), '?'));
        $cStmt = $pdo->prepare(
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
        foreach (array_values($conceptIds) as $idx => $id) {
            $cStmt->bindValue($idx + 1, (int) $id, PDO::PARAM_INT);
        }
        $cStmt->bindValue(count($conceptIds) + 1, $lang, PDO::PARAM_STR);
        $cStmt->execute();
        $cRows = $cStmt->fetchAll(PDO::FETCH_ASSOC) ?: [];
        $hydratedByPublicId = [];
        foreach ($service->hydrateConcepts($cRows, $diagCtx, VocabularyQueryService::RELATION_SCOPE_GLOBAL, null, $lang) as $hc) {
            $hydratedByPublicId[$hc['id']] = $hc;
        }
        return $hydratedByPublicId;
    }
}

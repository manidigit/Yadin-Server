<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\BilingualCatalogHelper;
use Yadin\Support\Uuid;

/**
 * Independent Persian (fa) global catalog management service.
 *
 * Strictly enforces:
 * - Only global, published, active, non-deleted Persian concepts (`language_code = 'fa'`, `owner_user_id IS NULL`).
 * - Never copies priority_stage, default_difficulty, category, or grammar_role from Spanish entries.
 * - Leaves unreviewed entries as UNCLASSIFIED (priority_stage = NULL).
 * - Supports dry-run preview, atomic transactional updates, single revision bump, and audit logging.
 * - Uses strictly parameterized PDO statements with explicit PDO::PARAM_INT for MariaDB native prepares.
 */
final class PersianCatalogAdminService
{
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_GRAMMAR_ROLES = ['VERB', 'NOUN', 'ADJECTIVE', 'ADVERB', 'EXPRESSION', 'OTHER'];
    private const MAX_BATCH_UPDATE = 100;

    public function __construct(
        private readonly PDO $pdo,
        private readonly AuditLogger $auditLogger
    ) {}

    /**
     * @param array<string, mixed> $query
     * @return array<string, mixed>
     */
    public function listEntries(array $query): array
    {
        $cursorRaw = $query['cursor'] ?? 0;
        $limitRaw = $query['limit'] ?? 30;
        $cursor = (is_numeric($cursorRaw) ? max(0, (int) $cursorRaw) : 0);
        $limit = (is_numeric($limitRaw) ? max(1, min(100, (int) $limitRaw)) : 30);

        $search = isset($query['q']) && is_string($query['q']) ? trim($query['q']) : '';
        if (mb_strlen($search, 'UTF-8') > 120) {
            $search = mb_substr($search, 0, 120, 'UTF-8');
        }

        $classification = strtolower(trim((string) ($query['classification'] ?? 'all')));
        if (!in_array($classification, ['all', 'unclassified', 'classified'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'classification must be all, unclassified, or classified.', 422, ['field' => 'classification']);
        }

        $stageFilter = null;
        if (isset($query['stage']) && $query['stage'] !== '' && $query['stage'] !== null) {
            if (!is_numeric($query['stage']) || (int) $query['stage'] < 1 || (int) $query['stage'] > 20) {
                throw new ApiException('VALIDATION_ERROR', 'stage must be an integer between 1 and 20.', 422, ['field' => 'stage']);
            }
            $stageFilter = (int) $query['stage'];
        }

        $difficultyFilter = null;
        if (isset($query['difficulty']) && is_string($query['difficulty']) && trim($query['difficulty']) !== '') {
            $diffRaw = strtoupper(trim($query['difficulty']));
            if (!in_array($diffRaw, self::ALLOWED_DIFFICULTIES, true)) {
                throw new ApiException('VALIDATION_ERROR', 'Invalid difficulty filter.', 422, ['field' => 'difficulty']);
            }
            $difficultyFilter = $diffRaw;
        }

        $ambiguity = strtolower(trim((string) ($query['ambiguity'] ?? 'all')));
        if (!in_array($ambiguity, ['all', 'compound', 'multi_equivalent'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'ambiguity must be all, compound, or multi_equivalent.', 422, ['field' => 'ambiguity']);
        }

        $categories = $this->loadGlobalCategories();
        $latestRevision = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        if (!BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            return [
                'ok' => true,
                'schemaReady' => false,
                'latestRevision' => $latestRevision,
                'summary' => [
                    'totalFa' => 0,
                    'classifiedFa' => 0,
                    'unclassifiedFa' => 0,
                    'easyCount' => 0,
                    'mediumCount' => 0,
                    'hardCount' => 0,
                    'veryHardCount' => 0,
                    'multiEquivalentFa' => 0,
                ],
                'categories' => $categories,
                'items' => [],
                'filteredTotal' => 0,
                'cursor' => $cursor,
                'limit' => $limit,
                'nextCursor' => null,
                'hasMore' => false,
            ];
        }

        $summary = $this->loadSummary();

        $where = [
            'fa.owner_user_id IS NULL',
            "fa.language_code = 'fa'",
            "fa.status = 'published'",
            'fa.active = 1',
            'fa.deleted_at IS NULL',
        ];
        $params = [];

        if ($classification === 'unclassified') {
            $where[] = 'fa.priority_stage IS NULL';
        } elseif ($classification === 'classified') {
            $where[] = 'fa.priority_stage IS NOT NULL';
        }

        if ($stageFilter !== null) {
            $where[] = 'fa.priority_stage = :stage';
            $params[':stage'] = [$stageFilter, PDO::PARAM_INT];
        }

        if ($difficultyFilter !== null) {
            $where[] = 'fa.default_difficulty = :difficulty';
            $params[':difficulty'] = [$difficultyFilter, PDO::PARAM_STR];
        }

        if ($ambiguity === 'compound') {
            $where[] = "(fa.full_text LIKE '%/%' OR fa.full_text LIKE '%،%' OR fa.full_text LIKE '%,%')";
        } elseif ($ambiguity === 'multi_equivalent') {
            $where[] = "EXISTS (
                SELECT 1
                FROM translations tx
                INNER JOIN concepts esx ON esx.id = tx.es_id
                WHERE tx.fa_id = fa.id
                  AND tx.owner_user_id IS NULL
                  AND tx.deleted_at IS NULL
                  AND esx.owner_user_id IS NULL
                  AND esx.language_code = 'es'
                  AND esx.status = 'published'
                  AND esx.active = 1
                  AND esx.deleted_at IS NULL
                GROUP BY tx.fa_id
                HAVING COUNT(DISTINCT tx.es_id) > 1
            )";
        }

        if ($search !== '') {
            $like = '%' . $this->escapeLike($search) . '%';
            $where[] = "(fa.full_text LIKE :q_fa ESCAPE '\\\\' OR EXISTS (
                SELECT 1
                FROM translations tq
                INNER JOIN concepts esq ON esq.id = tq.es_id
                WHERE tq.fa_id = fa.id
                  AND tq.owner_user_id IS NULL
                  AND tq.deleted_at IS NULL
                  AND esq.owner_user_id IS NULL
                  AND esq.language_code = 'es'
                  AND esq.status = 'published'
                  AND esq.active = 1
                  AND esq.deleted_at IS NULL
                  AND esq.full_text LIKE :q_es ESCAPE '\\\\'
            ))";
            $params[':q_fa'] = [$like, PDO::PARAM_STR];
            $params[':q_es'] = [$like, PDO::PARAM_STR];
        }

        $whereSql = implode(' AND ', $where);

        $countSql = "SELECT COUNT(*) FROM concepts fa WHERE {$whereSql}";
        $countStmt = $this->pdo->prepare($countSql);
        foreach ($params as $key => [$val, $type]) {
            $countStmt->bindValue($key, $val, $type);
        }
        $countStmt->execute();
        $filteredTotal = (int) ($countStmt->fetchColumn() ?: 0);

        $dataSql = "SELECT
                fa.id,
                fa.public_id,
                fa.full_text,
                fa.entry_type,
                fa.grammar_role,
                fa.is_negative,
                fa.priority_stage,
                fa.default_difficulty,
                fa.primary_category_id,
                cat.public_id AS primary_category_public_id,
                cat.name AS primary_category_name,
                fa.version,
                fa.updated_at
            FROM concepts fa
            LEFT JOIN categories cat ON cat.id = fa.primary_category_id AND cat.owner_user_id IS NULL
            WHERE {$whereSql}
            ORDER BY (CASE WHEN fa.priority_stage IS NULL THEN 0 ELSE 1 END) ASC,
                     fa.priority_stage ASC,
                     fa.id ASC
            LIMIT :limit OFFSET :offset";

        $stmt = $this->pdo->prepare($dataSql);
        foreach ($params as $key => [$val, $type]) {
            $stmt->bindValue($key, $val, $type);
        }
        $stmt->bindValue(':limit', $limit, PDO::PARAM_INT);
        $stmt->bindValue(':offset', $cursor, PDO::PARAM_INT);
        $stmt->execute();
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC) ?: [];

        $faIds = array_map(static fn(array $r): int => (int) $r['id'], $rows);
        $equivalentsByFaId = $this->loadEquivalentsForFaIds($faIds);

        $items = [];
        foreach ($rows as $row) {
            $internalId = (int) $row['id'];
            $items[] = [
                'id' => (string) $row['public_id'],
                'text' => (string) ($row['full_text'] ?? ''),
                'entryType' => (string) ($row['entry_type'] ?? 'WORD'),
                'grammarRole' => $row['grammar_role'] !== null ? (string) $row['grammar_role'] : null,
                'isNegative' => ((int) ($row['is_negative'] ?? 0)) === 1,
                'priorityStage' => $row['priority_stage'] !== null ? (int) $row['priority_stage'] : null,
                'defaultDifficulty' => (string) ($row['default_difficulty'] ?? 'EASY'),
                'primaryCategoryId' => $row['primary_category_public_id'] !== null ? (string) $row['primary_category_public_id'] : null,
                'primaryCategoryName' => $row['primary_category_name'] !== null ? (string) $row['primary_category_name'] : null,
                'equivalents' => $equivalentsByFaId[$internalId] ?? [],
                'version' => (int) ($row['version'] ?? 1),
                'updatedAt' => $row['updated_at'] !== null ? (string) $row['updated_at'] : null,
            ];
        }

        $nextCursor = ($cursor + count($items) < $filteredTotal) ? ($cursor + count($items)) : null;

        return [
            'ok' => true,
            'schemaReady' => true,
            'latestRevision' => $latestRevision,
            'summary' => $summary,
            'categories' => $categories,
            'items' => $items,
            'filteredTotal' => $filteredTotal,
            'cursor' => $cursor,
            'limit' => $limit,
            'nextCursor' => $nextCursor,
            'hasMore' => $nextCursor !== null,
        ];
    }

    /**
     * Atomically updates independent educational metadata for one or more global Persian concepts.
     * Supports `dryRun: true` for preview before committing any database writes.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function updateEntries(int $adminUserId, array $payload, string $ipAddress): array
    {
        if (!BilingualCatalogHelper::hasBilingualSchema($this->pdo)) {
            throw new ApiException('MIGRATION_REQUIRED', 'Bilingual schema (021+) is required before editing Persian catalog entries.', 409);
        }

        $rawItems = $payload['items'] ?? null;
        if (!is_array($rawItems) || $rawItems === []) {
            throw new ApiException('VALIDATION_ERROR', 'items must be a non-empty array.', 422, ['field' => 'items']);
        }
        if (count($rawItems) > self::MAX_BATCH_UPDATE) {
            throw new ApiException('VALIDATION_ERROR', 'Maximum ' . self::MAX_BATCH_UPDATE . ' Persian entries per update batch.', 422, ['field' => 'items']);
        }

        $dryRun = !empty($payload['dryRun']);
        $note = isset($payload['note']) && is_string($payload['note']) ? trim($payload['note']) : '';
        if (mb_strlen($note, 'UTF-8') > 300) {
            $note = mb_substr($note, 0, 300, 'UTF-8');
        }

        $categoriesByPubId = [];
        foreach ($this->loadGlobalCategories() as $cat) {
            $categoriesByPubId[strtolower($cat['id'])] = $cat;
        }

        $catInternalStmt = $this->pdo->prepare(
            'SELECT id FROM categories WHERE public_id = :pub AND owner_user_id IS NULL LIMIT 1'
        );
        $conceptStmt = $this->pdo->prepare(
            "SELECT id, public_id, full_text, priority_stage, default_difficulty, grammar_role, is_negative, primary_category_id, version
             FROM concepts
             WHERE public_id = :pub
               AND owner_user_id IS NULL
               AND language_code = 'fa'
               AND deleted_at IS NULL
             LIMIT 1"
        );

        $seenIds = [];
        $validated = [];
        foreach ($rawItems as $idx => $item) {
            if (!is_array($item)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid item at index {$idx}.", 422, ['index' => $idx]);
            }
            $rawId = isset($item['id']) && is_string($item['id']) ? strtolower(trim($item['id'])) : '';
            if (!Uuid::isValid($rawId)) {
                throw new ApiException('VALIDATION_ERROR', "Valid Persian concept UUID is required at index {$idx}.", 422, ['index' => $idx, 'field' => 'id']);
            }
            if (isset($seenIds[$rawId])) {
                throw new ApiException('VALIDATION_ERROR', "Duplicate concept UUID {$rawId} in update batch.", 422, ['index' => $idx, 'field' => 'id']);
            }
            $seenIds[$rawId] = true;

            $conceptStmt->execute([':pub' => $rawId]);
            $existing = $conceptStmt->fetch(PDO::FETCH_ASSOC);
            if ($existing === false) {
                throw new ApiException('NOT_FOUND', "Global active Persian concept {$rawId} was not found.", 404, ['index' => $idx, 'id' => $rawId]);
            }

            $fields = [];
            $diff = [];

            if (array_key_exists('priorityStage', $item)) {
                $rawStage = $item['priorityStage'];
                if ($rawStage === null || $rawStage === '') {
                    $newStage = null;
                } elseif (is_int($rawStage) || (is_string($rawStage) && ctype_digit(trim($rawStage)))) {
                    $newStage = (int) $rawStage;
                    if ($newStage < 1 || $newStage > 20) {
                        throw new ApiException('VALIDATION_ERROR', "priorityStage must be null or 1..20 at index {$idx}.", 422, ['index' => $idx, 'field' => 'priorityStage']);
                    }
                } else {
                    throw new ApiException('VALIDATION_ERROR', "priorityStage must be null or integer 1..20 at index {$idx}.", 422, ['index' => $idx, 'field' => 'priorityStage']);
                }
                $oldStage = $existing['priority_stage'] !== null ? (int) $existing['priority_stage'] : null;
                if ($newStage !== $oldStage) {
                    $fields['priority_stage'] = [$newStage, $newStage === null ? PDO::PARAM_NULL : PDO::PARAM_INT];
                    $diff['priorityStage'] = ['from' => $oldStage, 'to' => $newStage];
                }
            }

            if (array_key_exists('defaultDifficulty', $item)) {
                $rawDiff = is_string($item['defaultDifficulty']) ? strtoupper(trim($item['defaultDifficulty'])) : '';
                if (!in_array($rawDiff, self::ALLOWED_DIFFICULTIES, true)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid defaultDifficulty at index {$idx}.", 422, ['index' => $idx, 'field' => 'defaultDifficulty']);
                }
                $oldDiff = (string) ($existing['default_difficulty'] ?? 'EASY');
                if ($rawDiff !== $oldDiff) {
                    $fields['default_difficulty'] = [$rawDiff, PDO::PARAM_STR];
                    $diff['defaultDifficulty'] = ['from' => $oldDiff, 'to' => $rawDiff];
                }
            }

            if (array_key_exists('grammarRole', $item)) {
                $rawRole = $item['grammarRole'];
                if ($rawRole === null || (is_string($rawRole) && trim($rawRole) === '')) {
                    $newRole = null;
                } elseif (is_string($rawRole)) {
                    $newRole = strtoupper(trim($rawRole));
                    if (!in_array($newRole, self::ALLOWED_GRAMMAR_ROLES, true)) {
                        throw new ApiException('VALIDATION_ERROR', "Invalid grammarRole at index {$idx}.", 422, ['index' => $idx, 'field' => 'grammarRole']);
                    }
                } else {
                    throw new ApiException('VALIDATION_ERROR', "Invalid grammarRole at index {$idx}.", 422, ['index' => $idx, 'field' => 'grammarRole']);
                }
                $oldRole = $existing['grammar_role'] !== null ? (string) $existing['grammar_role'] : null;
                if ($newRole !== $oldRole) {
                    $fields['grammar_role'] = [$newRole, $newRole === null ? PDO::PARAM_NULL : PDO::PARAM_STR];
                    $diff['grammarRole'] = ['from' => $oldRole, 'to' => $newRole];
                }
            }

            if (array_key_exists('isNegative', $item)) {
                if (!is_bool($item['isNegative'])) {
                    throw new ApiException('VALIDATION_ERROR', "isNegative must be boolean at index {$idx}.", 422, ['index' => $idx, 'field' => 'isNegative']);
                }
                $newNeg = $item['isNegative'] ? 1 : 0;
                $oldNeg = ((int) ($existing['is_negative'] ?? 0)) === 1 ? 1 : 0;
                if ($newNeg !== $oldNeg) {
                    $fields['is_negative'] = [$newNeg, PDO::PARAM_INT];
                    $diff['isNegative'] = ['from' => $oldNeg === 1, 'to' => $newNeg === 1];
                }
            }

            if (array_key_exists('primaryCategoryId', $item)) {
                $rawCat = $item['primaryCategoryId'];
                if ($rawCat === null || (is_string($rawCat) && trim($rawCat) === '')) {
                    $newCatInternal = null;
                    $newCatPub = null;
                } elseif (is_string($rawCat) && Uuid::isValid(strtolower(trim($rawCat)))) {
                    $newCatPub = strtolower(trim($rawCat));
                    if (!isset($categoriesByPubId[$newCatPub])) {
                        throw new ApiException('VALIDATION_ERROR', "Global category {$newCatPub} not found at index {$idx}.", 422, ['index' => $idx, 'field' => 'primaryCategoryId']);
                    }
                    $catInternalStmt->execute([':pub' => $newCatPub]);
                    $foundCatId = $catInternalStmt->fetchColumn();
                    if ($foundCatId === false) {
                        throw new ApiException('VALIDATION_ERROR', "Global category {$newCatPub} not found at index {$idx}.", 422, ['index' => $idx, 'field' => 'primaryCategoryId']);
                    }
                    $newCatInternal = (int) $foundCatId;
                } else {
                    throw new ApiException('VALIDATION_ERROR', "Invalid primaryCategoryId at index {$idx}.", 422, ['index' => $idx, 'field' => 'primaryCategoryId']);
                }

                $oldCatInternal = $existing['primary_category_id'] !== null ? (int) $existing['primary_category_id'] : null;
                if ($newCatInternal !== $oldCatInternal) {
                    $oldCatPub = null;
                    if ($oldCatInternal !== null) {
                        $oldCatStmt = $this->pdo->prepare('SELECT public_id FROM categories WHERE id = :id LIMIT 1');
                        $oldCatStmt->bindValue(':id', $oldCatInternal, PDO::PARAM_INT);
                        $oldCatStmt->execute();
                        $fetchedOldPub = $oldCatStmt->fetchColumn();
                        $oldCatPub = is_string($fetchedOldPub) && $fetchedOldPub !== '' ? $fetchedOldPub : null;
                    }
                    $fields['primary_category_id'] = [$newCatInternal, $newCatInternal === null ? PDO::PARAM_NULL : PDO::PARAM_INT];
                    $diff['primaryCategoryId'] = ['from' => $oldCatPub, 'to' => $newCatPub];
                }
            }

            if ($fields !== []) {
                $validated[] = [
                    'internalId' => (int) $existing['id'],
                    'publicId' => (string) $existing['public_id'],
                    'text' => (string) ($existing['full_text'] ?? ''),
                    'fields' => $fields,
                    'diff' => $diff,
                ];
            }
        }

        if ($dryRun) {
            return [
                'ok' => true,
                'dryRun' => true,
                'wouldUpdateCount' => count($validated),
                'revisionNumber' => null,
                'changes' => array_map(static fn(array $v): array => [
                    'id' => $v['publicId'],
                    'text' => $v['text'],
                    'diff' => $v['diff'],
                ], $validated),
            ];
        }

        if ($validated === []) {
            $currentRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);
            return [
                'ok' => true,
                'dryRun' => false,
                'updatedCount' => 0,
                'revisionNumber' => $currentRev,
                'changes' => [],
            ];
        }

        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();
        try {
            $maxRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);
            $nextRevision = VocabularyPublisherService::nextRevisionNumber($maxRev);
            $publishedEsCount = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND status = 'published' AND active = 1"
            )->fetchColumn();

            $changelogFa = $note !== ''
                ? "به‌روزرسانی مستقل {$this->faCount(count($validated))} مدخل فارسی: {$note}"
                : 'به‌روزرسانی مستقل فراداده آموزشی ' . count($validated) . ' مدخل فارسی از پنل مدیریت.';
            $changelogEn = 'Independent Persian catalog metadata update for ' . count($validated) . ' entries.';

            $this->pdo->prepare(
                'INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at, created_by)
                 VALUES (:rev, :ver, :cnt, :cfa, :cen, :now, :by)'
            )->execute([
                ':rev' => $nextRevision,
                ':ver' => 'rev_fa_' . $nextRevision,
                ':cnt' => $publishedEsCount,
                ':cfa' => $changelogFa,
                ':cen' => $changelogEn,
                ':now' => $now,
                ':by' => $adminUserId,
            ]);
            $revisionId = (int) $this->pdo->lastInsertId();

            foreach ($validated as $entry) {
                $sets = [];
                $execParams = [];
                foreach ($entry['fields'] as $col => [$val, $type]) {
                    $sets[] = "{$col} = :{$col}";
                    $execParams[":{$col}"] = [$val, $type];
                }
                $sets[] = 'version = version + 1';
                $sets[] = 'updated_at = :updated_at';
                $execParams[':updated_at'] = [$now, PDO::PARAM_STR];
                $execParams[':id'] = [$entry['internalId'], PDO::PARAM_INT];

                $sql = "UPDATE concepts SET " . implode(', ', $sets) . " WHERE id = :id AND owner_user_id IS NULL AND language_code = 'fa' AND deleted_at IS NULL";
                $updStmt = $this->pdo->prepare($sql);
                foreach ($execParams as $k => [$v, $t]) {
                    $updStmt->bindValue($k, $v, $t);
                }
                $updStmt->execute();

                $fullStmt = $this->pdo->prepare(
                    "SELECT fa.public_id, fa.full_text, fa.entry_type, fa.grammar_role, fa.is_negative,
                            fa.priority_stage, fa.default_difficulty, fa.active, fa.version, fa.updated_at,
                            cat.public_id AS primary_category_public_id
                     FROM concepts fa
                     LEFT JOIN categories cat ON cat.id = fa.primary_category_id AND cat.owner_user_id IS NULL
                     WHERE fa.id = :id LIMIT 1"
                );
                $fullStmt->bindValue(':id', $entry['internalId'], PDO::PARAM_INT);
                $fullStmt->execute();
                $freshRow = $fullStmt->fetch(PDO::FETCH_ASSOC) ?: [];
                $primaryCatPub = isset($freshRow['primary_category_public_id']) && $freshRow['primary_category_public_id'] !== null
                    ? (string) $freshRow['primary_category_public_id']
                    : null;

                $payloadJson = json_encode([
                    'id' => (string) ($freshRow['public_id'] ?? $entry['publicId']),
                    'languageCode' => 'fa',
                    'fullText' => (string) ($freshRow['full_text'] ?? $entry['text']),
                    'entryType' => (string) ($freshRow['entry_type'] ?? 'WORD'),
                    'grammarRole' => isset($freshRow['grammar_role']) && $freshRow['grammar_role'] !== null ? (string) $freshRow['grammar_role'] : null,
                    'isNegative' => ((int) ($freshRow['is_negative'] ?? 0)) === 1,
                    'priorityStage' => isset($freshRow['priority_stage']) && $freshRow['priority_stage'] !== null ? (int) $freshRow['priority_stage'] : null,
                    'defaultDifficulty' => (string) ($freshRow['default_difficulty'] ?? 'EASY'),
                    'categoryId' => $primaryCatPub,
                    'categoryIds' => $primaryCatPub !== null ? [$primaryCatPub] : [],
                    'active' => ((int) ($freshRow['active'] ?? 1)) === 1,
                    'version' => (int) ($freshRow['version'] ?? 1),
                    'updatedAt' => str_replace(' ', 'T', (string) ($freshRow['updated_at'] ?? $now)) . 'Z',
                ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);

                $this->pdo->prepare(
                    'DELETE FROM vocabulary_changes WHERE revision_id = :rid AND concept_public_id = :pub'
                )->execute([':rid' => $revisionId, ':pub' => $entry['publicId']]);

                $this->pdo->prepare(
                    'INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
                     VALUES (:rid, :cid, :pub, :op, :payload, :now)'
                )->execute([
                    ':rid' => $revisionId,
                    ':cid' => $entry['internalId'],
                    ':pub' => $entry['publicId'],
                    ':op' => 'upsert',
                    ':payload' => $payloadJson,
                    ':now' => $now,
                ]);
            }

            $this->auditLogger->log(
                'admin_persian_catalog_updated',
                $adminUserId,
                null,
                'vocabulary_revision',
                (string) $nextRevision,
                $ipAddress,
                [
                    'updatedCount' => count($validated),
                    'note' => $note !== '' ? $note : null,
                    'conceptIds' => array_map(static fn(array $v): string => $v['publicId'], $validated),
                ]
            );

            $this->pdo->commit();

            return [
                'ok' => true,
                'dryRun' => false,
                'updatedCount' => count($validated),
                'revisionNumber' => $nextRevision,
                'changes' => array_map(static fn(array $v): array => [
                    'id' => $v['publicId'],
                    'text' => $v['text'],
                    'diff' => $v['diff'],
                ], $validated),
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * @return array<string, int>
     */
    private function loadSummary(): array
    {
        $row = $this->pdo->query(
            "SELECT
                COUNT(*) AS total_fa,
                SUM(CASE WHEN priority_stage IS NOT NULL THEN 1 ELSE 0 END) AS classified_fa,
                SUM(CASE WHEN priority_stage IS NULL THEN 1 ELSE 0 END) AS unclassified_fa,
                SUM(CASE WHEN default_difficulty = 'EASY' THEN 1 ELSE 0 END) AS easy_count,
                SUM(CASE WHEN default_difficulty = 'MEDIUM' THEN 1 ELSE 0 END) AS medium_count,
                SUM(CASE WHEN default_difficulty = 'HARD' THEN 1 ELSE 0 END) AS hard_count,
                SUM(CASE WHEN default_difficulty = 'VERY_HARD' THEN 1 ELSE 0 END) AS very_hard_count
             FROM concepts
             WHERE owner_user_id IS NULL
               AND language_code = 'fa'
               AND status = 'published'
               AND active = 1
               AND deleted_at IS NULL"
        )->fetch(PDO::FETCH_ASSOC) ?: [];

        $multiEq = (int) ($this->pdo->query(
            "SELECT COUNT(*) FROM (
                SELECT t.fa_id
                FROM translations t
                INNER JOIN concepts fa ON fa.id = t.fa_id
                INNER JOIN concepts es ON es.id = t.es_id
                WHERE t.owner_user_id IS NULL
                  AND t.deleted_at IS NULL
                  AND fa.owner_user_id IS NULL AND fa.language_code = 'fa' AND fa.status = 'published' AND fa.active = 1 AND fa.deleted_at IS NULL
                  AND es.owner_user_id IS NULL AND es.language_code = 'es' AND es.status = 'published' AND es.active = 1 AND es.deleted_at IS NULL
                GROUP BY t.fa_id
                HAVING COUNT(DISTINCT t.es_id) > 1
            ) m"
        )->fetchColumn() ?: 0);

        return [
            'totalFa' => (int) ($row['total_fa'] ?? 0),
            'classifiedFa' => (int) ($row['classified_fa'] ?? 0),
            'unclassifiedFa' => (int) ($row['unclassified_fa'] ?? 0),
            'easyCount' => (int) ($row['easy_count'] ?? 0),
            'mediumCount' => (int) ($row['medium_count'] ?? 0),
            'hardCount' => (int) ($row['hard_count'] ?? 0),
            'veryHardCount' => (int) ($row['very_hard_count'] ?? 0),
            'multiEquivalentFa' => $multiEq,
        ];
    }

    /**
     * @return array<int, array{id: string, name: string}>
     */
    private function loadGlobalCategories(): array
    {
        $rows = $this->pdo->query(
            'SELECT public_id, name FROM categories WHERE owner_user_id IS NULL ORDER BY sort_order ASC, name ASC'
        )->fetchAll(PDO::FETCH_ASSOC) ?: [];
        return array_map(static fn(array $r): array => [
            'id' => (string) $r['public_id'],
            'name' => (string) $r['name'],
        ], $rows);
    }

    /**
     * @param array<int, int> $faIds
     * @return array<int, array<int, array{id: string, text: string, note: ?string, order: int}>>
     */
    private function loadEquivalentsForFaIds(array $faIds): array
    {
        if ($faIds === []) {
            return [];
        }
        $placeholders = [];
        foreach ($faIds as $i => $_) {
            $placeholders[] = ':id_' . $i;
        }
        $sql = "SELECT t.fa_id, t.fa_order, t.note, es.public_id AS es_public_id, es.full_text AS es_text
                FROM translations t
                INNER JOIN concepts es ON es.id = t.es_id
                WHERE t.fa_id IN (" . implode(',', $placeholders) . ")
                  AND t.owner_user_id IS NULL
                  AND t.deleted_at IS NULL
                  AND es.owner_user_id IS NULL
                  AND es.language_code = 'es'
                  AND es.status = 'published'
                  AND es.active = 1
                  AND es.deleted_at IS NULL
                ORDER BY t.fa_id ASC, t.fa_order ASC, t.id ASC";
        $stmt = $this->pdo->prepare($sql);
        foreach ($faIds as $i => $id) {
            $stmt->bindValue(':id_' . $i, (int) $id, PDO::PARAM_INT);
        }
        $stmt->execute();

        $out = [];
        $seen = [];
        foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
            $faId = (int) $row['fa_id'];
            $esPub = (string) $row['es_public_id'];
            if (isset($seen[$faId][$esPub])) {
                continue;
            }
            $seen[$faId][$esPub] = true;
            $out[$faId][] = [
                'id' => $esPub,
                'text' => (string) ($row['es_text'] ?? ''),
                'note' => $row['note'] !== null ? (string) $row['note'] : null,
                'order' => (int) ($row['fa_order'] ?? 0),
            ];
        }
        return $out;
    }

    private function escapeLike(string $value): string
    {
        return str_replace(['\\', '%', '_'], ['\\\\', '\\%', '\\_'], $value);
    }

    private function faCount(int $count): string
    {
        return (string) $count;
    }
}

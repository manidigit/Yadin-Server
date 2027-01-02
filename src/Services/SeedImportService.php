<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use RuntimeException;
use Yadin\Support\BilingualCatalogHelper;
use Yadin\Support\StageClassifier;
use Yadin\Support\TextNormalizer;
use Yadin\Support\Uuid;

final class SeedImportService
{
    private const ALLOWED_ENTRY_TYPES = ['WORD', 'PHRASE', 'SENTENCE', 'IDIOM', 'COLLOCATION', 'STRUCTURE'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_GRAMMAR_ROLES = ['VERB', 'NOUN', 'ADJECTIVE', 'ADVERB', 'EXPRESSION', 'OTHER'];
    private const ALLOWED_RELATION_TYPES = ['USED_IN', 'INFLECTED_FORM', 'SYNONYM', 'ANTONYM', 'CONTRAST', 'EXAMPLE_OF', 'RELATED_TO', 'DERIVED_FROM', 'NEGATIVE_FORM'];

    public function __construct(private readonly PDO $pdo) {}

    /**
     * Imports a verified gzipped or plain JSON canonical vocabulary seed idempotently.
     * Preserves all concept UUIDs, content UUIDs, multiple translations per language,
     * translationIndex, canonicalKey, note, category sortOrder/isDefault, and default difficulties.
     * Never modifies user-owned private concepts (owner_user_id IS NOT NULL).
     *
     * @return array{
     *   alreadyImported: bool,
     *   seedRevision: int,
     *   seedVersion: string,
     *   sha256: string,
     *   categoriesImported: int,
     *   conceptsImported: int,
     *   contentsImported: int,
     *   conceptCategoriesImported: int,
     *   obsoleteIdsRecorded: int
     * }
     */
    public function importFromManifestAndPackage(string $manifestPath, string $packagePath, ?int $actorUserId = null, bool $relationsOnly = false): array
    {
        if (!is_file($manifestPath) || !is_readable($manifestPath)) {
            throw new RuntimeException('Seed manifest file not found.');
        }
        if (!is_file($packagePath) || !is_readable($packagePath)) {
            throw new RuntimeException('Seed package file not found.');
        }

        $manifestRaw = file_get_contents($manifestPath);
        if ($manifestRaw === false) {
            throw new RuntimeException('Unable to read seed manifest.');
        }
        $manifest = json_decode($manifestRaw, true, 16, JSON_THROW_ON_ERROR);
        if (!is_array($manifest)) {
            throw new RuntimeException('Invalid seed manifest JSON.');
        }

        $expectedSha = strtolower(trim((string) ($manifest['sha256'] ?? '')));
        if (preg_match('/^[0-9a-f]{64}$/', $expectedSha) !== 1) {
            throw new RuntimeException('Manifest missing valid SHA-256 checksum.');
        }

        $actualSha = hash_file('sha256', $packagePath);
        if (!is_string($actualSha) || !hash_equals($expectedSha, strtolower($actualSha))) {
            throw new RuntimeException('Seed package SHA-256 checksum verification failed.');
        }

        $seedRevision = (int) ($manifest['seedRevision'] ?? 0);
        $seedVersion = trim((string) ($manifest['seedVersion'] ?? ''));
        $changelogFa = isset($manifest['changelogFa']) ? (string) $manifest['changelogFa'] : null;
        $changelogEn = isset($manifest['changelogEn']) ? (string) $manifest['changelogEn'] : null;
        $sizeBytes = (int) (filesize($packagePath) ?: 0);

        if ($seedRevision <= 0 || $seedVersion === '') {
            throw new RuntimeException('Manifest missing seedRevision or seedVersion.');
        }

        $rawBytes = file_get_contents($packagePath);
        if ($rawBytes === false) {
            throw new RuntimeException('Unable to read seed package.');
        }

        $isGzip = ($manifest['compressed'] ?? true) === true || str_ends_with(strtolower($packagePath), '.gz');
        $jsonText = $isGzip ? gzdecode($rawBytes) : $rawBytes;
        unset($rawBytes);

        if (!is_string($jsonText) || $jsonText === '') {
            throw new RuntimeException('Failed to decompress seed JSON payload.');
        }

        $decoded = json_decode($jsonText, true, 64, JSON_THROW_ON_ERROR);
        unset($jsonText);

        $metadata = is_array($decoded['metadata'] ?? null) ? $decoded['metadata'] : [];
        $schemaVersion = (int) ($metadata['schemaVersion'] ?? $metadata['catalogSchemaVersion'] ?? $manifest['schemaVersion'] ?? $manifest['catalogSchemaVersion'] ?? 1);

        $data = $decoded['data'] ?? $decoded['payloads']['VOCABULARY'] ?? null;
        unset($decoded);

        if (!is_array($data)) {
            throw new RuntimeException('Seed payload missing data object.');
        }

        if ($relationsOnly) {
            $relations = $data['relations'] ?? null;
            if (!is_array($relations) || $relations === []) {
                throw new RuntimeException('Seed payload contains no relations.');
            }
            return $this->addExistingVocabularyRelations($relations, $seedRevision, $expectedSha);
        }

        if ($schemaVersion >= 2) {
            return $this->importUnifiedV2Data(
                $data,
                $seedRevision,
                $seedVersion,
                $expectedSha,
                $sizeBytes,
                $changelogFa,
                $changelogEn,
                $actorUserId
            );
        }

        return $this->importParsedData(
            $data,
            $seedRevision,
            $seedVersion,
            $expectedSha,
            $sizeBytes,
            $changelogFa,
            $changelogEn,
            $actorUserId
        );
    }

    /**
     * Adds only missing seed edges between currently published global concepts.
     * Existing edges, including tombstones, are retained.
     */
    private function addExistingVocabularyRelations(array $relations, int $seedRevision, string $sha256): array
    {
        $this->pdo->beginTransaction();
        try {
            $concepts = $this->pdo->query(
                "SELECT public_id, id FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND active = 1 AND status = 'published'"
            )->fetchAll(PDO::FETCH_KEY_PAIR);
            $knownIds = [];
            $knownEdges = [];
            $rows = $this->pdo->query('SELECT public_id, owner_user_id, source_concept_id, target_concept_id, relation_type FROM concept_relations');
            while ($row = $rows->fetch(PDO::FETCH_ASSOC)) {
                $knownIds[$row['public_id']] = true;
                if ($row['owner_user_id'] === null) {
                    $knownEdges[$row['source_concept_id'] . ':' . $row['target_concept_id'] . ':' . $row['relation_type']] = true;
                }
            }

            $insert = $this->pdo->prepare(
                "INSERT INTO concept_relations
                    (public_id, owner_user_id, source_concept_id, source_concept_public_id,
                     target_concept_id, target_concept_public_id, relation_type, is_bidirectional,
                     confidence, source, note)
                 VALUES (:pub, NULL, :sid, :spub, :tid, :tpub, :type, :bi, :confidence, 'SEED', :note)"
            );
            $inserted = 0;
            foreach ($relations as $relation) {
                if (!is_array($relation)) {
                    continue;
                }
                $id = strtolower(trim((string) ($relation['id'] ?? '')));
                $source = strtolower(trim((string) ($relation['sourceConceptId'] ?? '')));
                $target = strtolower(trim((string) ($relation['targetConceptId'] ?? '')));
                $type = strtoupper(trim((string) ($relation['relationType'] ?? '')));
                if (!Uuid::isValid($id) || isset($knownIds[$id]) || $source === $target ||
                    !isset($concepts[$source], $concepts[$target]) || !in_array($type, self::ALLOWED_RELATION_TYPES, true)) {
                    continue;
                }
                $canon = BilingualCatalogHelper::canonicalizeRelationEndpoints(
                    (int) $concepts[$source],
                    $source,
                    (int) $concepts[$target],
                    $target,
                    $type,
                    !empty($relation['isBidirectional']) ? 1 : 0
                );
                $key = $canon['sourceId'] . ':' . $canon['targetId'] . ':' . $type;
                $revKey = $canon['targetId'] . ':' . $canon['sourceId'] . ':' . $type;
                if (isset($knownEdges[$key]) || (BilingualCatalogHelper::isSymmetricRelationType($type) && isset($knownEdges[$revKey]))) {
                    continue;
                }

                $insert->execute([
                    'pub' => $id,
                    'sid' => $canon['sourceId'],
                    'spub' => $canon['sourcePubId'],
                    'tid' => $canon['targetId'],
                    'tpub' => $canon['targetPubId'],
                    'type' => $type,
                    'bi' => $canon['isBidirectional'],
                    'confidence' => max(0.0, min(1.0, (float) ($relation['confidence'] ?? 1))),
                    'note' => is_string($relation['note'] ?? null) ? mb_substr($relation['note'], 0, 250, 'UTF-8') : null,
                ]);
                $knownIds[$id] = true;
                $knownEdges[$key] = true;
                $inserted++;
            }
            $this->pdo->commit();
        } catch (\Throwable $error) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $error;
        }

        return [
            'seedRevision' => $seedRevision,
            'sha256' => $sha256,
            'alreadyImported' => $inserted === 0,
            'conceptsImported' => 0,
            'relationsImported' => $inserted,
            'relationsOnly' => true,
        ];
    }

    /**
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function importParsedData(
        array $data,
        int $seedRevision,
        string $seedVersion,
        string $sha256,
        int $sizeBytes,
        ?string $changelogFa = null,
        ?string $changelogEn = null,
        ?int $actorUserId = null
    ): array {
        $categories = is_array($data['categories'] ?? null) ? $data['categories'] : [];
        $concepts = is_array($data['concepts'] ?? null) ? $data['concepts'] : [];
        $contents = is_array($data['contents'] ?? null) ? $data['contents'] : [];
        $conceptCategories = is_array($data['conceptCategories'] ?? null) ? $data['conceptCategories'] : [];
        $difficultyStates = is_array($data['difficultyStates'] ?? null) ? $data['difficultyStates'] : [];
        $obsoleteIds = is_array($data['obsoleteConceptIds'] ?? null) ? $data['obsoleteConceptIds'] : [];
        $relations = is_array($data['relations'] ?? null) ? $data['relations'] : [];

        if ($concepts === [] || $contents === []) {
            throw new RuntimeException('Seed payload contains no concepts or contents.');
        }

        // Idempotency guard: if this exact revision and SHA-256 already exist with matching count, return cleanly without re-writing.
        $revStmt = $this->pdo->prepare('SELECT id, concept_count, snapshot_sha256 FROM vocabulary_revisions WHERE revision_number = :rev LIMIT 1');
        $revStmt->execute(['rev' => $seedRevision]);
        $existingRev = $revStmt->fetch(PDO::FETCH_ASSOC);
        if ($existingRev !== false) {
            $globalCount = (int) $this->pdo->query("SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND status = 'published'")->fetchColumn();
            $existingSha = strtolower(trim((string) ($existingRev['snapshot_sha256'] ?? '')));
            if ($globalCount >= count($concepts) && $existingSha === strtolower($sha256)) {
                return [
                    'alreadyImported' => true,
                    'seedRevision' => $seedRevision,
                    'seedVersion' => $seedVersion,
                    'sha256' => $sha256,
                    'categoriesImported' => count($categories),
                    'conceptsImported' => $globalCount,
                    'contentsImported' => count($contents),
                    'conceptCategoriesImported' => count($conceptCategories),
                    'relationsImported' => count($relations),
                    'obsoleteIdsRecorded' => count($obsoleteIds),
                ];
            }
        }

        // Build per-concept default difficulty map (NORMAL takes precedence, symmetric with REVERSE in seed)
        $difficultyByConceptPub = [];
        foreach ($difficultyStates as $ds) {
            if (!is_array($ds)) {
                continue;
            }
            $cid = strtolower(trim((string) ($ds['conceptId'] ?? '')));
            $dir = strtoupper(trim((string) ($ds['direction'] ?? 'NORMAL')));
            $curr = strtoupper(trim((string) ($ds['current'] ?? 'EASY')));
            if ($cid !== '' && in_array($curr, self::ALLOWED_DIFFICULTIES, true)) {
                if (!isset($difficultyByConceptPub[$cid]) || $dir === 'NORMAL') {
                    $difficultyByConceptPub[$cid] = $curr;
                }
            }
        }

        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();

        try {
            // 1. Upsert global categories preserving public_id, sort_order, is_default
            $catPublicToInternal = [];
            $existingCatsStmt = $this->pdo->query('SELECT id, public_id FROM categories WHERE owner_user_id IS NULL');
            foreach ($existingCatsStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $catPublicToInternal[strtolower((string) $row['public_id'])] = (int) $row['id'];
            }

            $insCat = $this->pdo->prepare(
                'INSERT INTO categories (public_id, owner_user_id, slug, name, sort_order, is_default, created_at, updated_at)
                 VALUES (:public_id, NULL, :slug, :name, :sort_order, :is_default, :created_at, :updated_at)'
            );
            $updCat = $this->pdo->prepare(
                'UPDATE categories SET name = :name, sort_order = :sort_order, is_default = :is_default, updated_at = :updated_at
                 WHERE id = :id AND owner_user_id IS NULL'
            );

            $catCount = 0;
            foreach ($categories as $idx => $cat) {
                if (!is_array($cat)) {
                    continue;
                }
                $catPub = strtolower(trim((string) ($cat['id'] ?? '')));
                $catName = trim((string) ($cat['name'] ?? ''));
                if (!Uuid::isValid($catPub) || $catName === '') {
                    continue;
                }
                $sortOrder = isset($cat['sortOrder']) ? (int) $cat['sortOrder'] : (int) $idx;
                $isDefault = !empty($cat['isDefault']) ? 1 : 0;

                if (isset($catPublicToInternal[$catPub])) {
                    $updCat->execute([
                        'name' => $catName,
                        'sort_order' => $sortOrder,
                        'is_default' => $isDefault,
                        'updated_at' => $now,
                        'id' => $catPublicToInternal[$catPub],
                    ]);
                } else {
                    $insCat->execute([
                        'public_id' => $catPub,
                        'slug' => $catPub,
                        'name' => $catName,
                        'sort_order' => $sortOrder,
                        'is_default' => $isDefault,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $catPublicToInternal[$catPub] = (int) $this->pdo->lastInsertId();
                }
                $catCount++;
            }

            // 2. Load existing global concepts map (NEVER touch concepts where owner_user_id IS NOT NULL)
            $conceptPublicToInternal = [];
            $existingConceptsStmt = $this->pdo->query('SELECT id, public_id, owner_user_id, priority_stage FROM concepts');
            foreach ($existingConceptsStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $conceptPublicToInternal[strtolower((string) $row['public_id'])] = [
                    'id' => (int) $row['id'],
                    'owner' => $row['owner_user_id'],
                    'priority_stage' => $row['priority_stage'] !== null ? (int) $row['priority_stage'] : null,
                ];
            }

            $esTextByConceptPub = [];
            $contentsByConceptPub = [];
            foreach ($contents as $ct) {
                if (!is_array($ct)) {
                    continue;
                }
                $ctConceptPub = strtolower(trim((string) ($ct['conceptId'] ?? '')));
                $lang = strtolower(trim((string) ($ct['languageCode'] ?? '')));
                if ($ctConceptPub !== '') {
                    $contentsByConceptPub[$ctConceptPub][] = [
                        'languageCode' => $lang,
                        'text' => (string) ($ct['text'] ?? ''),
                        'note' => isset($ct['note']) && is_string($ct['note']) ? $ct['note'] : null,
                        'translationIndex' => isset($ct['translationIndex']) ? (int) $ct['translationIndex'] : 0,
                    ];
                }
                if ($ctConceptPub !== '' && $lang === 'es' && !isset($esTextByConceptPub[$ctConceptPub])) {
                    $txt = TextNormalizer::cleanText((string) ($ct['text'] ?? ''));
                    if ($txt !== '') {
                        $esTextByConceptPub[$ctConceptPub] = $txt;
                    }
                }
            }

            $insConcept = $this->pdo->prepare(
                "INSERT INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, priority_stage, status, active, version, client_created_at, client_updated_at, deleted_at, created_at, updated_at)
                 VALUES (:public_id, NULL, 'es', :full_text, :entry_type, :grammar_role, :is_negative, :primary_category_id, :default_difficulty, :priority_stage, :status, :active, 1, :client_created_at, :client_updated_at, :deleted_at, :created_at, :updated_at)"
            );
            $updConcept = $this->pdo->prepare(
                "UPDATE concepts
                 SET language_code = 'es',
                     full_text = COALESCE(:full_text, full_text),
                     entry_type = :entry_type,
                     grammar_role = :grammar_role,
                     is_negative = :is_negative,
                     primary_category_id = :primary_category_id,
                     default_difficulty = :default_difficulty,
                     priority_stage = :priority_stage,
                     status = :status,
                     active = :active,
                     version = version + 1,
                     client_updated_at = :client_updated_at,
                     deleted_at = :deleted_at,
                     updated_at = :updated_at
                 WHERE id = :id AND owner_user_id IS NULL"
            );

            $importedConceptInternalIds = [];
            $importedConceptPublicIds = [];
            $conceptCount = 0;

            foreach ($concepts as $c) {
                if (!is_array($c)) {
                    continue;
                }
                $pubId = strtolower(trim((string) ($c['id'] ?? '')));
                if (!Uuid::isValid($pubId)) {
                    continue;
                }

                // Never overwrite a user's private concept if a public_id happens to collide
                if (isset($conceptPublicToInternal[$pubId]) && $conceptPublicToInternal[$pubId]['owner'] !== null) {
                    continue;
                }

                $entryType = strtoupper(trim((string) ($c['entryType'] ?? 'WORD')));
                if (!in_array($entryType, self::ALLOWED_ENTRY_TYPES, true)) {
                    $entryType = 'WORD';
                }

                $rawRole = isset($c['grammarRole']) && is_string($c['grammarRole']) ? strtoupper(trim($c['grammarRole'])) : null;
                $grammarRole = ($rawRole !== null && in_array($rawRole, self::ALLOWED_GRAMMAR_ROLES, true)) ? $rawRole : null;
                $isNegative = !empty($c['isNegative']) ? 1 : 0;

                $catPub = isset($c['categoryId']) && is_string($c['categoryId']) ? strtolower(trim($c['categoryId'])) : null;
                $primaryCatId = ($catPub !== null && isset($catPublicToInternal[$catPub])) ? $catPublicToInternal[$catPub] : null;
                $defaultDiff = $difficultyByConceptPub[$pubId] ?? 'EASY';
                $rawStage = $c['priorityStage'] ?? null;
                $existingStage = $conceptPublicToInternal[$pubId]['priority_stage'] ?? null;
                if (is_numeric($rawStage) && (float) $rawStage === (float) (int) $rawStage && (int) $rawStage >= 1 && (int) $rawStage <= 20) {
                    $priorityStage = (int) $rawStage;
                } elseif ($existingStage !== null) {
                    $priorityStage = $existingStage;
                } else {
                    $esText = $esTextByConceptPub[$pubId] ?? '';
                    $fallbackContents = $esText !== '' ? [['languageCode' => 'es', 'text' => $esText]] : [];
                    $priorityStage = StageClassifier::classify($fallbackContents, $entryType, $defaultDiff, $grammarRole);
                }
                $active = array_key_exists('active', $c) ? (!empty($c['active']) ? 1 : 0) : 1;
                $status = $active === 1 ? 'published' : 'archived';
                $deletedAt = $active === 1 ? null : $now;
                $cCreatedAt = isset($c['createdAt']) ? (int) $c['createdAt'] : null;
                $cUpdatedAt = isset($c['updatedAt']) ? (int) $c['updatedAt'] : null;

                $esFullText = isset($esTextByConceptPub[$pubId]) ? mb_substr($esTextByConceptPub[$pubId], 0, 1024, 'UTF-8') : null;
                if (isset($conceptPublicToInternal[$pubId])) {
                    $internalId = $conceptPublicToInternal[$pubId]['id'];
                    $updConcept->execute([
                        'full_text' => $esFullText,
                        'entry_type' => $entryType,
                        'grammar_role' => $grammarRole,
                        'is_negative' => $isNegative,
                        'primary_category_id' => $primaryCatId,
                        'default_difficulty' => $defaultDiff,
                        'priority_stage' => $priorityStage,
                        'status' => $status,
                        'active' => $active,
                        'client_updated_at' => $cUpdatedAt,
                        'deleted_at' => $deletedAt,
                        'updated_at' => $now,
                        'id' => $internalId,
                    ]);
                } else {
                    $insConcept->execute([
                        'public_id' => $pubId,
                        'full_text' => $esFullText,
                        'entry_type' => $entryType,
                        'grammar_role' => $grammarRole,
                        'is_negative' => $isNegative,
                        'primary_category_id' => $primaryCatId,
                        'default_difficulty' => $defaultDiff,
                        'priority_stage' => $priorityStage,
                        'status' => $status,
                        'active' => $active,
                        'client_created_at' => $cCreatedAt,
                        'client_updated_at' => $cUpdatedAt,
                        'deleted_at' => $deletedAt,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $internalId = (int) $this->pdo->lastInsertId();
                    $conceptPublicToInternal[$pubId] = ['id' => $internalId, 'owner' => null, 'priority_stage' => $priorityStage];
                }

                $importedConceptInternalIds[$internalId] = [
                    'pubId' => $pubId,
                    'status' => $status,
                    'active' => $active,
                    'entryType' => $entryType,
                ];
                $importedConceptPublicIds[$pubId] = $internalId;
                $conceptCount++;
            }

            // 3. Replace contents ONLY for imported global concepts (never deleting parent concepts rows so personal FKs remain intact!)
            $delContentsByConcept = $this->pdo->prepare('DELETE FROM contents WHERE concept_id = :cid');
            $delLinksByConcept = $this->pdo->prepare('DELETE FROM concept_categories WHERE concept_id = :cid');
            foreach (array_keys($importedConceptInternalIds) as $cid) {
                $delContentsByConcept->execute(['cid' => $cid]);
                $delLinksByConcept->execute(['cid' => $cid]);
            }

            $insContent = $this->pdo->prepare(
                'INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index, created_at, updated_at)
                 VALUES (:public_id, :concept_id, :language_code, :content_type, :content_text, :canonical_key, :note, :translation_index, :created_at, :updated_at)'
            );

            $contentCount = 0;
            foreach ($contents as $ct) {
                if (!is_array($ct)) {
                    continue;
                }
                $ctPub = strtolower(trim((string) ($ct['id'] ?? '')));
                $cPub = strtolower(trim((string) ($ct['conceptId'] ?? '')));
                if (!Uuid::isValid($ctPub) || !isset($importedConceptPublicIds[$cPub])) {
                    continue;
                }
                $lang = strtolower(trim((string) ($ct['languageCode'] ?? 'es')));
                $text = (string) ($ct['text'] ?? '');
                $canonical = trim((string) ($ct['canonicalKey'] ?? ''));
                if ($canonical === '') {
                    $canonical = TextNormalizer::canonicalKey($text);
                }
                $note = isset($ct['note']) && is_string($ct['note']) && $ct['note'] !== '' ? $ct['note'] : null;
                $transIdx = isset($ct['translationIndex']) ? (int) $ct['translationIndex'] : 0;
                $contentType = ($lang === 'fa') ? 'translation' : 'term';

                $insContent->execute([
                    'public_id' => $ctPub,
                    'concept_id' => $importedConceptPublicIds[$cPub],
                    'language_code' => $lang,
                    'content_type' => $contentType,
                    'content_text' => $text,
                    'canonical_key' => $canonical,
                    'note' => $note,
                    'translation_index' => $transIdx,
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                $contentCount++;
            }

            // 3b. Sync v5 FA concepts and bidirectional translations
            foreach ($importedConceptInternalIds as $cid => $meta) {
                $conceptContents = $contentsByConceptPub[$meta['pubId']] ?? [];
                BilingualCatalogHelper::syncConceptTranslations(
                    $this->pdo,
                    (int) $cid,
                    $meta['pubId'],
                    null,
                    $meta['status'],
                    $meta['active'],
                    $meta['entryType'],
                    $conceptContents,
                    $now,
                    'SEED'
                );
            }

            // 4. Re-insert concept_categories links preserving exact joins without duplicates
            $insLink = $this->pdo->prepare(
                'INSERT INTO concept_categories (concept_id, category_id) VALUES (:concept_id, :category_id)'
            );
            $seenLinks = [];
            $linkCount = 0;
            foreach ($conceptCategories as $cc) {
                if (!is_array($cc)) {
                    continue;
                }
                $cPub = strtolower(trim((string) ($cc['conceptId'] ?? '')));
                $catPub = strtolower(trim((string) ($cc['categoryId'] ?? '')));
                if (!isset($importedConceptPublicIds[$cPub]) || !isset($catPublicToInternal[$catPub])) {
                    continue;
                }
                $cid = $importedConceptPublicIds[$cPub];
                $catId = $catPublicToInternal[$catPub];
                $key = $cid . ':' . $catId;
                if (isset($seenLinks[$key])) {
                    continue;
                }
                $seenLinks[$key] = true;
                $insLink->execute(['concept_id' => $cid, 'category_id' => $catId]);
                $linkCount++;
            }

            // 4b. Replace global SEED relations cleanly (preserving ADMIN & USER relations)
            $relationsCount = 0;
            if ($relations !== []) {
                $this->pdo->exec("DELETE FROM concept_relations WHERE owner_user_id IS NULL AND source = 'SEED'");
                $existingAdminEdges = [];
                $adminEdgeStmt = $this->pdo->query("SELECT source_concept_id, target_concept_id, relation_type FROM concept_relations WHERE owner_user_id IS NULL AND source <> 'SEED'");
                foreach ($adminEdgeStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $er) {
                    $existingAdminEdges[$er['source_concept_id'] . ':' . $er['target_concept_id'] . ':' . $er['relation_type']] = true;
                }
                $insRel = $this->pdo->prepare(
                    'INSERT INTO concept_relations (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id, relation_type, is_bidirectional, confidence, source, note, version, created_at, updated_at)
                     VALUES (:pub, NULL, :sid, :spub, :tid, :tpub, :rtype, :bi, :conf, :src, :note, 1, :created_at, :updated_at)'
                );
                $seenRelKeys = [];
                foreach ($relations as $rel) {
                    if (!is_array($rel)) {
                        continue;
                    }
                    $relPub = strtolower(trim((string) ($rel['id'] ?? '')));
                    $srcPub = strtolower(trim((string) ($rel['sourceConceptId'] ?? '')));
                    $tgtPub = strtolower(trim((string) ($rel['targetConceptId'] ?? '')));
                    $rtype = strtoupper(trim((string) ($rel['relationType'] ?? '')));
                    if (
                        !Uuid::isValid($relPub) ||
                        !isset($importedConceptPublicIds[$srcPub]) ||
                        !isset($importedConceptPublicIds[$tgtPub]) ||
                        $srcPub === $tgtPub ||
                        !in_array($rtype, self::ALLOWED_RELATION_TYPES, true)
                    ) {
                        continue;
                    }
                    $sid = $importedConceptPublicIds[$srcPub];
                    $tid = $importedConceptPublicIds[$tgtPub];
                    $canon = BilingualCatalogHelper::canonicalizeRelationEndpoints(
                        (int) $sid,
                        $srcPub,
                        (int) $tid,
                        $tgtPub,
                        $rtype,
                        !empty($rel['isBidirectional']) ? 1 : 0
                    );
                    $edgeKey = $canon['sourceId'] . ':' . $canon['targetId'] . ':' . $rtype;
                    $revKey = $canon['targetId'] . ':' . $canon['sourceId'] . ':' . $rtype;
                    if (
                        isset($seenRelKeys[$edgeKey]) ||
                        isset($existingAdminEdges[$edgeKey]) ||
                        (BilingualCatalogHelper::isSymmetricRelationType($rtype) && isset($existingAdminEdges[$revKey]))
                    ) {
                        continue;
                    }
                    $seenRelKeys[$edgeKey] = true;
                    $insRel->execute([
                        'pub' => $relPub,
                        'sid' => $canon['sourceId'],
                        'spub' => $canon['sourcePubId'],
                        'tid' => $canon['targetId'],
                        'tpub' => $canon['targetPubId'],
                        'rtype' => $rtype,
                        'bi' => $canon['isBidirectional'],
                        'conf' => isset($rel['confidence']) ? max(0.0, min(1.0, (float) $rel['confidence'])) : 1.0,
                        'src' => 'SEED',
                        'note' => isset($rel['note']) && is_string($rel['note']) && $rel['note'] !== '' ? mb_substr($rel['note'], 0, 250, 'UTF-8') : null,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $relationsCount++;
                }
            }

            // 5. Record obsolete concept IDs (idempotent)
            $existingObs = [];
            foreach ($this->pdo->query('SELECT public_id FROM vocabulary_obsolete_ids')->fetchAll(PDO::FETCH_COLUMN) ?: [] as $obs) {
                $existingObs[strtolower((string) $obs)] = true;
            }
            $insObs = $this->pdo->prepare(
                'INSERT INTO vocabulary_obsolete_ids (public_id, merged_into_public_id, revision_number, created_at)
                 VALUES (:pub, NULL, :rev, :created_at)'
            );
            $obsCount = 0;
            foreach ($obsoleteIds as $obsRaw) {
                $obsPub = strtolower(trim((string) $obsRaw));
                if (!Uuid::isValid($obsPub)) {
                    continue;
                }
                if (!isset($existingObs[$obsPub])) {
                    $insObs->execute([
                        'pub' => $obsPub,
                        'rev' => $seedRevision,
                        'created_at' => $now,
                    ]);
                    $existingObs[$obsPub] = true;
                }
                $obsCount++;
            }

            // 6. Create/update revision record & record change journal
            if ($existingRev === false) {
                $insRev = $this->pdo->prepare(
                    'INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, snapshot_sha256, snapshot_size_bytes, changelog_fa, changelog_en, published_at, created_by)
                     VALUES (:rev, :ver, :cnt, :sha, :size, :cfa, :cen, :pub_at, :by)'
                );
                $insRev->execute([
                    'rev' => $seedRevision,
                    'ver' => $seedVersion,
                    'cnt' => $conceptCount,
                    'sha' => $sha256,
                    'size' => $sizeBytes,
                    'cfa' => $changelogFa,
                    'cen' => $changelogEn,
                    'pub_at' => $now,
                    'by' => $actorUserId,
                ]);
                $revId = (int) $this->pdo->lastInsertId();
            } else {
                $revId = (int) $existingRev['id'];
                $this->pdo->prepare(
                    'UPDATE vocabulary_revisions
                     SET seed_version = :ver, concept_count = :cnt, snapshot_sha256 = :sha, snapshot_size_bytes = :size,
                         changelog_fa = :cfa, changelog_en = :cen, published_at = :pub_at
                     WHERE id = :id'
                )->execute([
                    'ver' => $seedVersion,
                    'cnt' => $conceptCount,
                    'sha' => $sha256,
                    'size' => $sizeBytes,
                    'cfa' => $changelogFa,
                    'cen' => $changelogEn,
                    'pub_at' => $now,
                    'id' => $revId,
                ]);
                $this->pdo->prepare('DELETE FROM vocabulary_changes WHERE revision_id = :rid')->execute(['rid' => $revId]);
            }

            // Record tombstones for obsolete concept IDs in vocabulary_changes so delta consumers see them
            $insChange = $this->pdo->prepare(
                'INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
                 VALUES (:rid, :cid, :pub, :op, :payload, :created_at)'
            );
            foreach (array_keys($existingObs) as $obsPub) {
                if (isset($importedConceptPublicIds[$obsPub])) {
                    continue;
                }
                $insChange->execute([
                    'rid' => $revId,
                    'cid' => null,
                    'pub' => $obsPub,
                    'op' => 'delete',
                    'payload' => null,
                    'created_at' => $now,
                ]);
            }

            $this->pdo->commit();

            return [
                'alreadyImported' => false,
                'seedRevision' => $seedRevision,
                'seedVersion' => $seedVersion,
                'sha256' => $sha256,
                'categoriesImported' => $catCount,
                'conceptsImported' => $conceptCount,
                'contentsImported' => $contentCount,
                'conceptCategoriesImported' => $linkCount,
                'relationsImported' => $relationsCount,
                'obsoleteIdsRecorded' => $obsCount,
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }

    /**
     * Imports a Shared Data Contract v2 unified catalog (`schemaVersion >= 2`):
     * - Independent ES and FA rows in `concepts` (with `default_difficulty`, `priority_stage`, `note`).
     * - Normalized bidirectional `translations` (`es_order`, `fa_order`, `note`, `example`).
     * - Legacy-to-canonical mapping in `catalog_id_aliases`.
     * - Rejects downgrades and same-revision SHA-256 conflicts.
     * - Never touches user-owned private concepts (`owner_user_id IS NOT NULL`).
     *
     * @param array<string, mixed> $data
     * @return array<string, mixed>
     */
    public function importUnifiedV2Data(
        array $data,
        int $seedRevision,
        string $seedVersion,
        string $sha256,
        int $sizeBytes,
        ?string $changelogFa = null,
        ?string $changelogEn = null,
        ?int $actorUserId = null
    ): array {
        $categories = is_array($data['categories'] ?? null) ? $data['categories'] : [];
        $concepts = is_array($data['concepts'] ?? null) ? $data['concepts'] : [];
        $translations = is_array($data['translations'] ?? null) ? $data['translations'] : [];
        $conceptCategories = is_array($data['conceptCategories'] ?? null) ? $data['conceptCategories'] : [];
        $relations = is_array($data['relations'] ?? null) ? $data['relations'] : [];
        $idAliases = is_array($data['idAliases'] ?? null) ? $data['idAliases'] : [];
        $retiredGlobalIds = is_array($data['retiredGlobalIds'] ?? null) ? $data['retiredGlobalIds'] : [];

        if ($concepts === [] || $translations === []) {
            throw new RuntimeException('Unified v2 catalog payload contains no concepts or translations.');
        }

        // Downgrade guard
        $maxRevStmt = $this->pdo->query('SELECT MAX(revision_number) FROM vocabulary_revisions');
        $maxExistingRev = (int) ($maxRevStmt ? $maxRevStmt->fetchColumn() : 0);
        if ($maxExistingRev > 0 && $seedRevision < $maxExistingRev) {
            throw new RuntimeException("Refusing catalog downgrade from rev {$maxExistingRev} to rev {$seedRevision}.");
        }

        // Idempotency & conflict guard
        $revStmt = $this->pdo->prepare('SELECT id, concept_count, snapshot_sha256 FROM vocabulary_revisions WHERE revision_number = :rev LIMIT 1');
        $revStmt->execute(['rev' => $seedRevision]);
        $existingRev = $revStmt->fetch(PDO::FETCH_ASSOC);
        if ($existingRev !== false) {
            $existingSha = strtolower(trim((string) ($existingRev['snapshot_sha256'] ?? '')));
            if ($existingSha !== '' && $existingSha !== strtolower($sha256)) {
                throw new RuntimeException("Catalog revision {$seedRevision} conflict: SHA-256 mismatch.");
            }
            $globalCount = (int) $this->pdo->query("SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND status = 'published'")->fetchColumn();
            if ($globalCount > 0 && $existingSha === strtolower($sha256)) {
                return [
                    'alreadyImported' => true,
                    'schemaVersion' => 2,
                    'seedRevision' => $seedRevision,
                    'seedVersion' => $seedVersion,
                    'sha256' => $sha256,
                    'categoriesImported' => count($categories),
                    'conceptsImported' => count($concepts),
                    'translationsImported' => count($translations),
                    'conceptCategoriesImported' => count($conceptCategories),
                    'relationsImported' => count($relations),
                    'idAliasesImported' => count($idAliases),
                    'retiredIdsRecorded' => count($retiredGlobalIds),
                ];
            }
        }

        $now = gmdate('Y-m-d H:i:s');
        $retiredSet = [];
        foreach ($retiredGlobalIds as $rid) {
            $clean = strtolower(trim((string) $rid));
            if (Uuid::isValid($clean)) {
                $retiredSet[$clean] = true;
            }
        }
        $aliasMap = [];
        foreach ($idAliases as $al) {
            if (!is_array($al)) {
                continue;
            }
            $leg = strtolower(trim((string) ($al['legacyId'] ?? '')));
            $can = strtolower(trim((string) ($al['canonicalId'] ?? '')));
            if (Uuid::isValid($leg) && Uuid::isValid($can) && $leg !== $can) {
                $aliasMap[$leg] = $can;
            }
        }

        $hasConceptsNote = false;
        try {
            $this->pdo->query('SELECT note FROM concepts LIMIT 0');
            $hasConceptsNote = true;
        } catch (\Throwable) {
            $hasConceptsNote = false;
        }

        $hasAliasTable = false;
        try {
            $this->pdo->query('SELECT 1 FROM catalog_id_aliases LIMIT 0');
            $hasAliasTable = true;
        } catch (\Throwable) {
            $hasAliasTable = false;
        }

        $this->pdo->beginTransaction();
        try {
            // 1. Upsert categories
            $catPublicToInternal = [];
            foreach ($this->pdo->query('SELECT id, public_id FROM categories WHERE owner_user_id IS NULL')->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $catPublicToInternal[strtolower((string) $row['public_id'])] = (int) $row['id'];
            }
            $insCat = $this->pdo->prepare(
                'INSERT INTO categories (public_id, owner_user_id, slug, name, sort_order, is_default, created_at, updated_at)
                 VALUES (:public_id, NULL, :slug, :name, :sort_order, :is_default, :created_at, :updated_at)'
            );
            $updCat = $this->pdo->prepare(
                'UPDATE categories SET name = :name, sort_order = :sort_order, is_default = :is_default, updated_at = :updated_at
                 WHERE id = :id AND owner_user_id IS NULL'
            );
            $catCount = 0;
            foreach ($categories as $idx => $cat) {
                if (!is_array($cat)) {
                    continue;
                }
                $catPub = strtolower(trim((string) ($cat['id'] ?? '')));
                $catName = trim((string) ($cat['name'] ?? ''));
                if (!Uuid::isValid($catPub) || $catName === '') {
                    continue;
                }
                $sortOrder = isset($cat['sortOrder']) ? (int) $cat['sortOrder'] : (int) $idx;
                $isDefault = !empty($cat['isDefault']) ? 1 : 0;
                if (isset($catPublicToInternal[$catPub])) {
                    $updCat->execute(['name' => $catName, 'sort_order' => $sortOrder, 'is_default' => $isDefault, 'updated_at' => $now, 'id' => $catPublicToInternal[$catPub]]);
                } else {
                    $insCat->execute(['public_id' => $catPub, 'slug' => $catPub, 'name' => $catName, 'sort_order' => $sortOrder, 'is_default' => $isDefault, 'created_at' => $now, 'updated_at' => $now]);
                    $catPublicToInternal[$catPub] = (int) $this->pdo->lastInsertId();
                }
                $catCount++;
            }

            // 2. Load existing concepts (protecting user-owned rows)
            $conceptPublicToInternal = [];
            foreach ($this->pdo->query('SELECT id, public_id, owner_user_id FROM concepts')->fetchAll(PDO::FETCH_ASSOC) ?: [] as $row) {
                $conceptPublicToInternal[strtolower((string) $row['public_id'])] = [
                    'id' => (int) $row['id'],
                    'owner' => $row['owner_user_id'],
                ];
            }

            $insConcept = $hasConceptsNote
                ? $this->pdo->prepare(
                    'INSERT INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, priority_stage, note, status, active, version, client_created_at, client_updated_at, deleted_at, created_at, updated_at)
                     VALUES (:public_id, NULL, :lang, :full_text, :entry_type, :grammar_role, :is_negative, :primary_category_id, :default_difficulty, :priority_stage, :note, :status, :active, 1, :client_created_at, :client_updated_at, :deleted_at, :created_at, :updated_at)'
                )
                : $this->pdo->prepare(
                    'INSERT INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, priority_stage, status, active, version, client_created_at, client_updated_at, deleted_at, created_at, updated_at)
                     VALUES (:public_id, NULL, :lang, :full_text, :entry_type, :grammar_role, :is_negative, :primary_category_id, :default_difficulty, :priority_stage, :status, :active, 1, :client_created_at, :client_updated_at, :deleted_at, :created_at, :updated_at)'
                );
            $updConcept = $hasConceptsNote
                ? $this->pdo->prepare(
                    'UPDATE concepts SET language_code = :lang, full_text = COALESCE(:full_text, full_text), entry_type = :entry_type, grammar_role = :grammar_role, is_negative = :is_negative, primary_category_id = :primary_category_id, default_difficulty = :default_difficulty, priority_stage = :priority_stage, note = COALESCE(:note, note), status = :status, active = :active, version = version + 1, client_updated_at = :client_updated_at, deleted_at = :deleted_at, updated_at = :updated_at WHERE id = :id AND owner_user_id IS NULL'
                )
                : $this->pdo->prepare(
                    'UPDATE concepts SET language_code = :lang, full_text = COALESCE(:full_text, full_text), entry_type = :entry_type, grammar_role = :grammar_role, is_negative = :is_negative, primary_category_id = :primary_category_id, default_difficulty = :default_difficulty, priority_stage = :priority_stage, status = :status, active = :active, version = version + 1, client_updated_at = :client_updated_at, deleted_at = :deleted_at, updated_at = :updated_at WHERE id = :id AND owner_user_id IS NULL'
                );

            $importedConceptPublicIds = [];
            $conceptCount = 0;
            foreach ($concepts as $c) {
                if (!is_array($c)) {
                    continue;
                }
                $pubId = strtolower(trim((string) ($c['id'] ?? '')));
                if (!Uuid::isValid($pubId)) {
                    continue;
                }
                if (isset($conceptPublicToInternal[$pubId]) && $conceptPublicToInternal[$pubId]['owner'] !== null) {
                    continue;
                }
                $lang = strtolower(trim((string) ($c['languageCode'] ?? 'es')));
                if ($lang === '') {
                    $lang = 'es';
                }
                $text = TextNormalizer::cleanText((string) ($c['text'] ?? $c['fullText'] ?? ''));
                $fullText = $text !== '' ? mb_substr($text, 0, 1024, 'UTF-8') : null;
                $entryType = strtoupper(trim((string) ($c['entryType'] ?? 'WORD')));
                if (!in_array($entryType, self::ALLOWED_ENTRY_TYPES, true)) {
                    $entryType = 'WORD';
                }
                $rawRole = isset($c['grammarRole']) && is_string($c['grammarRole']) ? strtoupper(trim($c['grammarRole'])) : null;
                $grammarRole = ($rawRole !== null && in_array($rawRole, self::ALLOWED_GRAMMAR_ROLES, true)) ? $rawRole : null;
                $isNegative = !empty($c['isNegative']) ? 1 : 0;
                $catPub = isset($c['categoryId']) && is_string($c['categoryId']) ? strtolower(trim($c['categoryId'])) : null;
                $primaryCatId = ($catPub !== null && isset($catPublicToInternal[$catPub])) ? $catPublicToInternal[$catPub] : null;
                $defDiff = strtoupper(trim((string) ($c['defaultDifficulty'] ?? 'MEDIUM')));
                if (!in_array($defDiff, self::ALLOWED_DIFFICULTIES, true)) {
                    $defDiff = 'MEDIUM';
                }
                $rawStage = $c['priorityStage'] ?? null;
                $priorityStage = (is_numeric($rawStage) && (int) $rawStage >= 1 && (int) $rawStage <= 20) ? (int) $rawStage : null;
                $active = isset($retiredSet[$pubId]) ? 0 : (array_key_exists('active', $c) ? (!empty($c['active']) ? 1 : 0) : 1);
                $status = $active === 1 ? 'published' : 'archived';
                $deletedAt = $active === 1 ? null : $now;
                $note = isset($c['note']) && is_string($c['note']) && trim($c['note']) !== '' ? trim($c['note']) : null;
                $cCreatedAt = isset($c['createdAt']) ? (int) $c['createdAt'] : null;
                $cUpdatedAt = isset($c['updatedAt']) ? (int) $c['updatedAt'] : null;

                $params = [
                    'lang' => $lang,
                    'full_text' => $fullText,
                    'entry_type' => $entryType,
                    'grammar_role' => $grammarRole,
                    'is_negative' => $isNegative,
                    'primary_category_id' => $primaryCatId,
                    'default_difficulty' => $defDiff,
                    'priority_stage' => $priorityStage,
                    'status' => $status,
                    'active' => $active,
                    'client_updated_at' => $cUpdatedAt,
                    'deleted_at' => $deletedAt,
                    'updated_at' => $now,
                ];
                if ($hasConceptsNote) {
                    $params['note'] = $note;
                }
                if (isset($conceptPublicToInternal[$pubId])) {
                    $internalId = $conceptPublicToInternal[$pubId]['id'];
                    $params['id'] = $internalId;
                    $updConcept->execute($params);
                } else {
                    $params['public_id'] = $pubId;
                    $params['client_created_at'] = $cCreatedAt;
                    $params['created_at'] = $now;
                    $insConcept->execute($params);
                    $internalId = (int) $this->pdo->lastInsertId();
                    $conceptPublicToInternal[$pubId] = ['id' => $internalId, 'owner' => null];
                }
                $importedConceptPublicIds[$pubId] = $internalId;
                $conceptCount++;
            }

            // 3. Upsert catalog_id_aliases if table exists
            $aliasCount = 0;
            if ($hasAliasTable && $idAliases !== []) {
                $insAlias = $this->pdo->prepare(
                    'INSERT INTO catalog_id_aliases (legacy_id, canonical_id, language_code, reason, created_at)
                     VALUES (:legacy, :canonical, :lang, :reason, :created_at)
                     ON DUPLICATE KEY UPDATE canonical_id = VALUES(canonical_id), reason = VALUES(reason)'
                );
                foreach ($idAliases as $al) {
                    if (!is_array($al)) {
                        continue;
                    }
                    $leg = strtolower(trim((string) ($al['legacyId'] ?? '')));
                    $can = strtolower(trim((string) ($al['canonicalId'] ?? '')));
                    if (!Uuid::isValid($leg) || !Uuid::isValid($can) || $leg === $can) {
                        continue;
                    }
                    $insAlias->execute([
                        'legacy' => $leg,
                        'canonical' => $can,
                        'lang' => strtolower(trim((string) ($al['languageCode'] ?? 'fa'))),
                        'reason' => mb_substr((string) ($al['reason'] ?? 'seed150_faId_to_serverFaId'), 0, 128, 'UTF-8'),
                        'created_at' => $now,
                    ]);
                    $aliasCount++;
                }
            }

            // 4. Upsert normalized translations
            $insTr = $this->pdo->prepare(
                'INSERT INTO translations (public_id, owner_user_id, es_concept_id, fa_concept_id, es_order, fa_order, note, example, source, deleted_at, created_at, updated_at)
                 VALUES (:pub, NULL, :es_id, :fa_id, :es_order, :fa_order, :note, :example, :src, NULL, :created_at, :updated_at)
                 ON DUPLICATE KEY UPDATE es_order = VALUES(es_order), fa_order = VALUES(fa_order), note = VALUES(note), example = VALUES(example), deleted_at = NULL, updated_at = VALUES(updated_at)'
            );
            $translationCount = 0;
            foreach ($translations as $tr) {
                if (!is_array($tr)) {
                    continue;
                }
                $trPub = strtolower(trim((string) ($tr['id'] ?? '')));
                $esPub = strtolower(trim((string) ($tr['esId'] ?? '')));
                $faPub = strtolower(trim((string) ($tr['faId'] ?? '')));
                if (!Uuid::isValid($trPub) || !isset($importedConceptPublicIds[$esPub], $importedConceptPublicIds[$faPub])) {
                    continue;
                }
                $note = isset($tr['note']) && is_string($tr['note']) && trim($tr['note']) !== '' ? trim($tr['note']) : null;
                $example = isset($tr['example']) && is_string($tr['example']) && trim($tr['example']) !== '' ? trim($tr['example']) : null;
                $insTr->execute([
                    'pub' => $trPub,
                    'es_id' => $importedConceptPublicIds[$esPub],
                    'fa_id' => $importedConceptPublicIds[$faPub],
                    'es_order' => (int) ($tr['esOrder'] ?? 0),
                    'fa_order' => (int) ($tr['faOrder'] ?? 0),
                    'note' => $note,
                    'example' => $example,
                    'src' => 'SEED',
                    'created_at' => $now,
                    'updated_at' => $now,
                ]);
                $translationCount++;
            }

            // 5. Replace concept_categories for imported global concepts
            $delLinks = $this->pdo->prepare('DELETE FROM concept_categories WHERE concept_id = :cid');
            foreach ($importedConceptPublicIds as $cid) {
                $delLinks->execute(['cid' => $cid]);
            }
            $insLink = $this->pdo->prepare('INSERT INTO concept_categories (concept_id, category_id) VALUES (:concept_id, :category_id)');
            $seenLinks = [];
            $linkCount = 0;
            foreach ($conceptCategories as $cc) {
                if (!is_array($cc)) {
                    continue;
                }
                $cPub = strtolower(trim((string) ($cc['conceptId'] ?? '')));
                $catPub = strtolower(trim((string) ($cc['categoryId'] ?? '')));
                if (!isset($importedConceptPublicIds[$cPub], $catPublicToInternal[$catPub])) {
                    continue;
                }
                $cid = $importedConceptPublicIds[$cPub];
                $catId = $catPublicToInternal[$catPub];
                $key = $cid . ':' . $catId;
                if (isset($seenLinks[$key])) {
                    continue;
                }
                $seenLinks[$key] = true;
                $insLink->execute(['concept_id' => $cid, 'category_id' => $catId]);
                $linkCount++;
            }

            // 6. Replace global SEED relations (remapping legacy faId via aliasMap, preserving ADMIN/USER)
            $relationsCount = 0;
            if ($relations !== []) {
                $this->pdo->exec("DELETE FROM concept_relations WHERE owner_user_id IS NULL AND source = 'SEED'");
                $existingNonSeedEdges = [];
                foreach ($this->pdo->query("SELECT source_concept_id, target_concept_id, relation_type FROM concept_relations WHERE owner_user_id IS NULL AND source <> 'SEED'")->fetchAll(PDO::FETCH_ASSOC) ?: [] as $er) {
                    $existingNonSeedEdges[$er['source_concept_id'] . ':' . $er['target_concept_id'] . ':' . $er['relation_type']] = true;
                }
                $insRel = $this->pdo->prepare(
                    'INSERT INTO concept_relations (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id, relation_type, is_bidirectional, confidence, source, note, version, created_at, updated_at)
                     VALUES (:pub, NULL, :sid, :spub, :tid, :tpub, :rtype, :bi, :conf, :src, :note, 1, :created_at, :updated_at)'
                );
                $seenRelKeys = [];
                foreach ($relations as $rel) {
                    if (!is_array($rel)) {
                        continue;
                    }
                    $relPub = strtolower(trim((string) ($rel['id'] ?? '')));
                    $rawSrc = strtolower(trim((string) ($rel['sourceConceptId'] ?? '')));
                    $rawTgt = strtolower(trim((string) ($rel['targetConceptId'] ?? '')));
                    $srcPub = $aliasMap[$rawSrc] ?? $rawSrc;
                    $tgtPub = $aliasMap[$rawTgt] ?? $rawTgt;
                    $rtype = strtoupper(trim((string) ($rel['relationType'] ?? '')));
                    if (!Uuid::isValid($relPub) || !isset($importedConceptPublicIds[$srcPub], $importedConceptPublicIds[$tgtPub]) || $srcPub === $tgtPub || !in_array($rtype, self::ALLOWED_RELATION_TYPES, true)) {
                        continue;
                    }
                    $canon = BilingualCatalogHelper::canonicalizeRelationEndpoints(
                        (int) $importedConceptPublicIds[$srcPub],
                        $srcPub,
                        (int) $importedConceptPublicIds[$tgtPub],
                        $tgtPub,
                        $rtype,
                        !empty($rel['isBidirectional']) ? 1 : 0
                    );
                    $edgeKey = $canon['sourceId'] . ':' . $canon['targetId'] . ':' . $rtype;
                    $revKey = $canon['targetId'] . ':' . $canon['sourceId'] . ':' . $rtype;
                    if (isset($seenRelKeys[$edgeKey]) || isset($existingNonSeedEdges[$edgeKey]) || (BilingualCatalogHelper::isSymmetricRelationType($rtype) && isset($existingNonSeedEdges[$revKey]))) {
                        continue;
                    }
                    $seenRelKeys[$edgeKey] = true;
                    $insRel->execute([
                        'pub' => $relPub,
                        'sid' => $canon['sourceId'],
                        'spub' => $canon['sourcePubId'],
                        'tid' => $canon['targetId'],
                        'tpub' => $canon['targetPubId'],
                        'rtype' => $rtype,
                        'bi' => $canon['isBidirectional'],
                        'conf' => isset($rel['confidence']) ? max(0.0, min(1.0, (float) $rel['confidence'])) : 1.0,
                        'src' => 'SEED',
                        'note' => isset($rel['note']) && is_string($rel['note']) && $rel['note'] !== '' ? mb_substr($rel['note'], 0, 250, 'UTF-8') : null,
                        'created_at' => $now,
                        'updated_at' => $now,
                    ]);
                    $relationsCount++;
                }
            }

            // 7. Record revision
            if ($existingRev === false) {
                $this->pdo->prepare(
                    'INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, snapshot_sha256, snapshot_size_bytes, changelog_fa, changelog_en, published_at, created_by)
                     VALUES (:rev, :ver, :cnt, :sha, :size, :cfa, :cen, :pub_at, :by)'
                )->execute([
                    'rev' => $seedRevision,
                    'ver' => $seedVersion,
                    'cnt' => $conceptCount,
                    'sha' => $sha256,
                    'size' => $sizeBytes,
                    'cfa' => $changelogFa,
                    'cen' => $changelogEn,
                    'pub_at' => $now,
                    'by' => $actorUserId,
                ]);
            }

            $this->pdo->commit();
            return [
                'alreadyImported' => false,
                'schemaVersion' => 2,
                'seedRevision' => $seedRevision,
                'seedVersion' => $seedVersion,
                'sha256' => $sha256,
                'categoriesImported' => $catCount,
                'conceptsImported' => $conceptCount,
                'translationsImported' => $translationCount,
                'conceptCategoriesImported' => $linkCount,
                'relationsImported' => $relationsCount,
                'idAliasesImported' => $aliasCount,
                'retiredIdsRecorded' => count($retiredSet),
            ];
        } catch (\Throwable $e) {
            if ($this->pdo->inTransaction()) {
                $this->pdo->rollBack();
            }
            throw $e;
        }
    }
}

<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Security\AuditLogger;
use Yadin\Support\BilingualCatalogHelper;
use Yadin\Support\StageClassifier;
use Yadin\Support\TextNormalizer;
use Yadin\Support\Uuid;

final class VocabularyPublisherService
{
    private const ALLOWED_ENTRY_TYPES = ['WORD', 'PHRASE', 'SENTENCE', 'IDIOM', 'COLLOCATION', 'STRUCTURE'];
    private const ALLOWED_DIFFICULTIES = ['EASY', 'MEDIUM', 'HARD', 'VERY_HARD'];
    private const ALLOWED_CONTENT_TYPES = ['term', 'translation', 'note', 'example', 'pronunciation'];
    private const ALLOWED_GRAMMAR_ROLES = ['VERB', 'NOUN', 'ADJECTIVE', 'ADVERB', 'EXPRESSION', 'OTHER'];
    private const ALLOWED_RELATION_TYPES = ['USED_IN', 'INFLECTED_FORM', 'SYNONYM', 'ANTONYM', 'CONTRAST', 'EXAMPLE_OF', 'RELATED_TO', 'DERIVED_FROM', 'NEGATIVE_FORM'];

    public function __construct(
        private readonly PDO $pdo,
        private readonly VocabularyQueryService $queryService,
        private readonly AuditLogger $auditLogger
    ) {}

    public static function nextRevisionNumber(int $currentRevision): int
    {
        return max($currentRevision, VocabularyQueryService::BUNDLED_BASELINE_REVISION) + 1;
    }

    /**
     * Atomically validates and publishes a new global vocabulary revision.
     * Supports category upserts, concept upserts (with multiple ordered contents), and tombstone deletes.
     *
     * @param array<string, mixed> $payload
     * @return array<string, mixed>
     */
    public function publishRevision(int $adminUserId, array $payload, string $ipAddress, int $maxBatchSize = 500): array
    {
        $categoriesInput = is_array($payload['categories'] ?? null) ? $payload['categories'] : [];
        $upsertsInput = is_array($payload['upserts'] ?? null) ? $payload['upserts'] : [];
        $deletesInput = is_array($payload['deletes'] ?? null) ? $payload['deletes'] : [];
        $seedVersion = isset($payload['seedVersion']) && is_string($payload['seedVersion']) ? trim($payload['seedVersion']) : null;
        $changelogFa = isset($payload['changelogFa']) && is_string($payload['changelogFa']) ? trim($payload['changelogFa']) : null;
        $changelogEn = isset($payload['changelogEn']) && is_string($payload['changelogEn']) ? trim($payload['changelogEn']) : null;

        if ($categoriesInput === [] && $upsertsInput === [] && $deletesInput === []) {
            throw new ApiException('VALIDATION_ERROR', 'Publish payload must include at least one category, upsert, or delete.', 422);
        }
        $limit = max(1, min(2000, $maxBatchSize));
        if (count($upsertsInput) > $limit || count($deletesInput) > $limit || count($categoriesInput) > 100) {
            throw new ApiException('VALIDATION_ERROR', 'Publish batch size exceeds limit.', 422);
        }

        // Pre-validate all upserts and deletes before starting transaction
        $validatedUpserts = [];
        foreach ($upsertsInput as $idx => $item) {
            if (!is_array($item)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid upsert item at index {$idx}.", 422);
            }
            $validatedUpserts[] = $this->validateConceptPayload($item, $idx);
        }

        $validatedDeletes = [];
        foreach ($deletesInput as $idx => $delId) {
            if (!is_string($delId) || !Uuid::isValid(trim($delId))) {
                throw new ApiException('VALIDATION_ERROR', "Invalid delete concept UUID at index {$idx}.", 422);
            }
            $validatedDeletes[] = strtolower(trim($delId));
        }

        $now = gmdate('Y-m-d H:i:s');
        $this->pdo->beginTransaction();

        try {
            // 1. Upsert global categories
            $catPublicToInternal = [];
            foreach ($this->pdo->query('SELECT id, public_id FROM categories WHERE owner_user_id IS NULL')->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
                $catPublicToInternal[strtolower((string) $r['public_id'])] = (int) $r['id'];
            }

            foreach ($categoriesInput as $idx => $cat) {
                if (!is_array($cat)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid category item at index {$idx}.", 422);
                }
                $catPub = isset($cat['id']) && is_string($cat['id']) && trim($cat['id']) !== ''
                    ? strtolower(trim($cat['id']))
                    : Uuid::v4();
                if (!Uuid::isValid($catPub)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid category UUID at index {$idx}.", 422);
                }
                $name = trim((string) ($cat['name'] ?? ''));
                if ($name === '' || mb_strlen($name, 'UTF-8') > 160) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid category name at index {$idx}.", 422);
                }
                $sortOrder = isset($cat['sortOrder']) ? (int) $cat['sortOrder'] : (int) $idx;
                $isDefault = !empty($cat['isDefault']) ? 1 : 0;

                if (isset($catPublicToInternal[$catPub])) {
                    $this->pdo->prepare(
                        'UPDATE categories SET name = :name, sort_order = :sort_order, is_default = :is_default, updated_at = :now
                         WHERE id = :id AND owner_user_id IS NULL'
                    )->execute([
                        'name' => $name,
                        'sort_order' => $sortOrder,
                        'is_default' => $isDefault,
                        'now' => $now,
                        'id' => $catPublicToInternal[$catPub],
                    ]);
                } else {
                    $this->pdo->prepare(
                        'INSERT INTO categories (public_id, owner_user_id, slug, name, sort_order, is_default, created_at, updated_at)
                         VALUES (:pub, NULL, :slug, :name, :sort, :def, :now, :now2)'
                    )->execute([
                        'pub' => $catPub,
                        'slug' => $catPub,
                        'name' => $name,
                        'sort' => $sortOrder,
                        'def' => $isDefault,
                        'now' => $now,
                        'now2' => $now,
                    ]);
                    $catPublicToInternal[$catPub] = (int) $this->pdo->lastInsertId();
                }
            }

            // 2. Allocate next revision number
            $maxRev = (int) ($this->pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);
            $nextRevision = self::nextRevisionNumber($maxRev);
            $effectiveVersion = ($seedVersion !== null && $seedVersion !== '') ? $seedVersion : ('rev_' . $nextRevision);

            $this->pdo->prepare(
                'INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at, created_by)
                 VALUES (:rev, :ver, 0, :cfa, :cen, :now, :by)'
            )->execute([
                'rev' => $nextRevision,
                'ver' => $effectiveVersion,
                'cfa' => $changelogFa,
                'cen' => $changelogEn,
                'now' => $now,
                'by' => $adminUserId,
            ]);
            $revisionId = (int) $this->pdo->lastInsertId();

            $journaled = [];

            // 3. Apply upserts (preserving parent concepts rows for existing global concepts)
            foreach ($validatedUpserts as $item) {
                $pubId = $item['id'];

                $existingStmt = $this->pdo->prepare('SELECT id, owner_user_id, priority_stage FROM concepts WHERE public_id = :pub LIMIT 1');
                $existingStmt->execute(['pub' => $pubId]);
                $existing = $existingStmt->fetch(PDO::FETCH_ASSOC);

                if ($existing !== false && $existing['owner_user_id'] !== null) {
                    throw new ApiException('CONFLICT', "Concept {$pubId} belongs to a private user and cannot be modified globally.", 409);
                }

                $primaryCatId = null;
                if ($item['categoryId'] !== null) {
                    if (!isset($catPublicToInternal[$item['categoryId']])) {
                        throw new ApiException('VALIDATION_ERROR', "Unknown global categoryId: {$item['categoryId']}.", 422);
                    }
                    $primaryCatId = $catPublicToInternal[$item['categoryId']];
                }

                $resolvedCatIds = [];
                foreach ($item['categoryIds'] as $catPub) {
                    if (!isset($catPublicToInternal[$catPub])) {
                        throw new ApiException('VALIDATION_ERROR', "Unknown global categoryId: {$catPub}.", 422);
                    }
                    $resolvedCatIds[$catPublicToInternal[$catPub]] = true;
                }
                if ($primaryCatId !== null) {
                    $resolvedCatIds[$primaryCatId] = true;
                }

                $existingStage = ($existing !== false && $existing['priority_stage'] !== null)
                    ? (int) $existing['priority_stage']
                    : null;
                $effectivePriorityStage = $item['priorityStage']
                    ?? $existingStage
                    ?? StageClassifier::classify($item['contents'], $item['entryType'], $item['defaultDifficulty'], $item['grammarRole']);

                if ($existing === false) {
                    $this->pdo->prepare(
                        "INSERT INTO concepts (public_id, owner_user_id, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, priority_stage, status, active, version, deleted_at, created_at, updated_at)
                         VALUES (:pub, NULL, :etype, :grole, :isneg, :pcat, :diff, :pstage, 'published', 1, 1, NULL, :now, :now2)"
                    )->execute([
                        'pub' => $pubId,
                        'etype' => $item['entryType'],
                        'grole' => $item['grammarRole'],
                        'isneg' => $item['isNegative'] ? 1 : 0,
                        'pcat' => $primaryCatId,
                        'diff' => $item['defaultDifficulty'],
                        'pstage' => $effectivePriorityStage,
                        'now' => $now,
                        'now2' => $now,
                    ]);
                    $conceptInternalId = (int) $this->pdo->lastInsertId();
                } else {
                    $conceptInternalId = (int) $existing['id'];
                    $this->pdo->prepare(
                        "UPDATE concepts
                         SET entry_type = :etype,
                             grammar_role = COALESCE(:grole, grammar_role),
                             is_negative = :isneg,
                             primary_category_id = :pcat,
                             default_difficulty = :diff,
                             priority_stage = :pstage,
                             status = 'published',
                             active = 1,
                             deleted_at = NULL,
                             version = version + 1,
                             updated_at = :now
                         WHERE id = :id AND owner_user_id IS NULL"
                    )->execute([
                        'etype' => $item['entryType'],
                        'grole' => $item['grammarRole'],
                        'isneg' => $item['isNegative'] ? 1 : 0,
                        'pcat' => $primaryCatId,
                        'diff' => $item['defaultDifficulty'],
                        'pstage' => $effectivePriorityStage,
                        'now' => $now,
                        'id' => $conceptInternalId,
                    ]);
                }

                // Replace contents cleanly preserving multiple rows per language and translationIndex
                $this->pdo->prepare('DELETE FROM contents WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
                $insContent = $this->pdo->prepare(
                    'INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index, created_at, updated_at)
                     VALUES (:pub, :cid, :lang, :ctype, :text, :ckey, :note, :tidx, :now, :now2)'
                );
                foreach ($item['contents'] as $ct) {
                    $insContent->execute([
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

                $this->pdo->prepare('DELETE FROM concept_categories WHERE concept_id = :cid')->execute(['cid' => $conceptInternalId]);
                $insLink = $this->pdo->prepare('INSERT INTO concept_categories (concept_id, category_id) VALUES (:cid, :catid)');
                foreach (array_keys($resolvedCatIds) as $catInternalId) {
                    $insLink->execute(['cid' => $conceptInternalId, 'catid' => $catInternalId]);
                }

                BilingualCatalogHelper::syncConceptTranslations(
                    $this->pdo,
                    $conceptInternalId,
                    $pubId,
                    null,
                    'published',
                    1,
                    $item['entryType'],
                    $item['contents'],
                    $now,
                    'ADMIN'
                );

                if ($item['relations'] !== null) {
                    $this->replaceGlobalOutgoingRelations($conceptInternalId, $pubId, $item['relations'], $now);
                }

                // Snapshot hydrated payload into vocabulary_changes
                $hydrated = $this->loadSingleGlobalConcept($conceptInternalId);
                $this->writeChange($revisionId, $conceptInternalId, $pubId, 'upsert', $hydrated, $now);
                $journaled[$pubId] = 'upsert';
            }

            // 4. Apply deletes as tombstones (archived + active=0, NEVER hard-delete so history survives)
            foreach ($validatedDeletes as $delPubId) {
                $existingStmt = $this->pdo->prepare('SELECT id, owner_user_id FROM concepts WHERE public_id = :pub LIMIT 1');
                $existingStmt->execute(['pub' => $delPubId]);
                $existing = $existingStmt->fetch(PDO::FETCH_ASSOC);

                if ($existing !== false && $existing['owner_user_id'] !== null) {
                    throw new ApiException('CONFLICT', "Concept {$delPubId} belongs to a private user and cannot be deleted globally.", 409);
                }

                $conceptInternalId = null;
                if ($existing !== false) {
                    $conceptInternalId = (int) $existing['id'];
                    $this->pdo->prepare(
                        "UPDATE concepts SET status = 'archived', active = 0, deleted_at = :now, version = version + 1, updated_at = :now2
                         WHERE id = :id AND owner_user_id IS NULL"
                    )->execute([
                        'now' => $now,
                        'now2' => $now,
                        'id' => $conceptInternalId,
                    ]);
                    BilingualCatalogHelper::markConceptTranslationsDeleted($this->pdo, $conceptInternalId, $now);
                }

                // Record in vocabulary_obsolete_ids if not already present
                $obsCheck = $this->pdo->prepare('SELECT 1 FROM vocabulary_obsolete_ids WHERE public_id = :pub LIMIT 1');
                $obsCheck->execute(['pub' => $delPubId]);
                if ($obsCheck->fetchColumn() === false) {
                    $this->pdo->prepare(
                        'INSERT INTO vocabulary_obsolete_ids (public_id, merged_into_public_id, revision_number, created_at)
                         VALUES (:pub, NULL, :rev, :now)'
                    )->execute(['pub' => $delPubId, 'rev' => $nextRevision, 'now' => $now]);
                }

                $this->writeChange($revisionId, $conceptInternalId, $delPubId, 'delete', null, $now);
                $journaled[$delPubId] = 'delete';
            }

            $this->recoverLegacyChanges($revisionId, $now);

            // Archive global FA concepts orphaned by updated/merged/deleted ES translations
            BilingualCatalogHelper::archiveOrphanedGlobalFaConcepts($this->pdo, $now);

            // 5. Update concept_count on vocabulary_revisions (ES card concepts only)
            $publishedCount = (int) $this->pdo->query(
                "SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND language_code = 'es' AND status = 'published' AND active = 1"
            )->fetchColumn();
            $this->pdo->prepare('UPDATE vocabulary_revisions SET concept_count = :cnt WHERE id = :id')
                ->execute(['cnt' => $publishedCount, 'id' => $revisionId]);

            $this->auditLogger->log(
                'admin_vocabulary_published',
                $adminUserId,
                null,
                'vocabulary_revision',
                (string) $nextRevision,
                $ipAddress,
                [
                    'upserts' => count($validatedUpserts),
                    'deletes' => count($validatedDeletes),
                    'publishedCount' => $publishedCount,
                ]
            );

            $this->pdo->commit();

            return [
                'revisionNumber' => $nextRevision,
                'seedVersion' => $effectiveVersion,
                'conceptCount' => $publishedCount,
                'upsertedCount' => count($validatedUpserts),
                'deletedCount' => count($validatedDeletes),
                'publishedAt' => str_replace(' ', 'T', $now) . 'Z',
            ];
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

    /**
     * Public validation helper shared by AdminVocabularyDraftService so staged edits
     * obey the exact same schema rules as immediate publication.
     *
     * @param array<string, mixed> $item
     * @return array<string, mixed>
     */
    public function validateConceptInput(array $item, int $idx = 0): array
    {
        return $this->validateConceptPayload($item, $idx);
    }

    /**
     * @param array<string, mixed> $item
     * @return array<string, mixed>
     */
    private function validateConceptPayload(array $item, int $idx): array
    {
        $pubId = isset($item['id']) && is_string($item['id']) && trim($item['id']) !== ''
            ? strtolower(trim($item['id']))
            : Uuid::v4();
        if (!Uuid::isValid($pubId)) {
            throw new ApiException('VALIDATION_ERROR', "Invalid concept UUID at upsert index {$idx}.", 422);
        }

        $entryType = strtoupper(trim((string) ($item['entryType'] ?? 'WORD')));
        if (!in_array($entryType, self::ALLOWED_ENTRY_TYPES, true)) {
            throw new ApiException('VALIDATION_ERROR', "Invalid entryType at upsert index {$idx}.", 422);
        }

        $defaultDiff = strtoupper(trim((string) ($item['defaultDifficulty'] ?? 'EASY')));
        if (!in_array($defaultDiff, self::ALLOWED_DIFFICULTIES, true)) {
            throw new ApiException('VALIDATION_ERROR', "Invalid defaultDifficulty at upsert index {$idx}.", 422);
        }

        $categoryId = isset($item['categoryId']) && is_string($item['categoryId']) && trim($item['categoryId']) !== ''
            ? strtolower(trim($item['categoryId']))
            : null;
        if ($categoryId !== null && !Uuid::isValid($categoryId)) {
            throw new ApiException('VALIDATION_ERROR', "Invalid categoryId UUID at upsert index {$idx}.", 422);
        }

        $categoryIds = [];
        if (isset($item['categoryIds']) && is_array($item['categoryIds'])) {
            foreach ($item['categoryIds'] as $cid) {
                if (!is_string($cid) || !Uuid::isValid(trim($cid))) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid categoryIds entry at upsert index {$idx}.", 422);
                }
                $categoryIds[] = strtolower(trim($cid));
            }
        }

        if (!isset($item['contents']) || !is_array($item['contents']) || $item['contents'] === []) {
            throw new ApiException('VALIDATION_ERROR', "Concept at upsert index {$idx} must have at least one content row.", 422);
        }

        $validatedContents = [];
        foreach ($item['contents'] as $cIdx => $ct) {
            if (!is_array($ct)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid content row at upsert {$idx}.{$cIdx}.", 422);
            }
            $ctPub = isset($ct['id']) && is_string($ct['id']) && trim($ct['id']) !== ''
                ? strtolower(trim($ct['id']))
                : Uuid::v4();
            if (!Uuid::isValid($ctPub)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid content UUID at upsert {$idx}.{$cIdx}.", 422);
            }
            $lang = strtolower(trim((string) ($ct['languageCode'] ?? '')));
            if ($lang === '' || strlen($lang) > 12) {
                throw new ApiException('VALIDATION_ERROR', "Invalid languageCode at upsert {$idx}.{$cIdx}.", 422);
            }
            $rawText = trim((string) ($ct['text'] ?? ''));
            $text = trim(preg_replace('/^(?:\*+|_{2,})\s*|\s*(?:\*+|_{2,})$/u', '', $rawText) ?? $rawText);
            if ($text === '' || mb_strlen($text, 'UTF-8') > 4000) {
                throw new ApiException('VALIDATION_ERROR', "Invalid content text at upsert {$idx}.{$cIdx}.", 422);
            }
            $canonical = $text === $rawText && isset($ct['canonicalKey']) && is_string($ct['canonicalKey']) && trim($ct['canonicalKey']) !== ''
                ? trim($ct['canonicalKey'])
                : TextNormalizer::canonicalKey($text);
            $note = isset($ct['note']) && is_string($ct['note']) && trim($ct['note']) !== '' ? trim($ct['note']) : null;
            $translationIndex = isset($ct['translationIndex']) ? (int) $ct['translationIndex'] : (int) $cIdx;
            $contentType = isset($ct['contentType']) && is_string($ct['contentType'])
                ? strtolower(trim($ct['contentType']))
                : ($lang === 'fa' ? 'translation' : 'term');
            if (!in_array($contentType, self::ALLOWED_CONTENT_TYPES, true)) {
                $contentType = ($lang === 'fa') ? 'translation' : 'term';
            }

            $validatedContents[] = [
                'id' => $ctPub,
                'languageCode' => $lang,
                'contentType' => $contentType,
                'text' => $text,
                'canonicalKey' => $canonical,
                'note' => $note,
                'translationIndex' => $translationIndex,
            ];
        }

        $grammarRole = null;
        if (isset($item['grammarRole']) && is_string($item['grammarRole']) && trim($item['grammarRole']) !== '') {
            $role = strtoupper(trim($item['grammarRole']));
            if (!in_array($role, self::ALLOWED_GRAMMAR_ROLES, true)) {
                throw new ApiException('VALIDATION_ERROR', "Invalid grammarRole at upsert index {$idx}.", 422);
            }
            $grammarRole = $role;
        }
        $isNegative = !empty($item['isNegative']);

        $relations = null;
        if (array_key_exists('relations', $item) && is_array($item['relations'])) {
            $relations = [];
            foreach ($item['relations'] as $rIdx => $rel) {
                if (!is_array($rel)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid relation at upsert {$idx}.{$rIdx}.", 422);
                }
                $relPub = isset($rel['id']) && is_string($rel['id']) && trim($rel['id']) !== ''
                    ? strtolower(trim($rel['id']))
                    : Uuid::v4();
                $targetPub = strtolower(trim((string) ($rel['targetConceptId'] ?? '')));
                $rtype = strtoupper(trim((string) ($rel['relationType'] ?? '')));
                if (!Uuid::isValid($relPub) || !Uuid::isValid($targetPub) || $targetPub === $pubId || !in_array($rtype, self::ALLOWED_RELATION_TYPES, true)) {
                    throw new ApiException('VALIDATION_ERROR', "Invalid relation fields at upsert {$idx}.{$rIdx}.", 422);
                }
                $relations[] = [
                    'id' => $relPub,
                    'targetConceptId' => $targetPub,
                    'relationType' => $rtype,
                    'isBidirectional' => !empty($rel['isBidirectional']),
                    'confidence' => isset($rel['confidence']) ? max(0.0, min(1.0, (float) $rel['confidence'])) : 1.0,
                    'note' => isset($rel['note']) && is_string($rel['note']) && trim($rel['note']) !== '' ? mb_substr(trim($rel['note']), 0, 250, 'UTF-8') : null,
                ];
            }
        }

        $priorityStage = null;
        if (array_key_exists('priorityStage', $item) && $item['priorityStage'] !== null && $item['priorityStage'] !== '') {
            if (!is_numeric($item['priorityStage'])) {
                throw new ApiException('VALIDATION_ERROR', "Invalid priorityStage at upsert index {$idx}.", 422);
            }
            $parsedStage = (int) $item['priorityStage'];
            if ($parsedStage < 1 || $parsedStage > 20 || (float) $item['priorityStage'] !== (float) $parsedStage) {
                throw new ApiException('VALIDATION_ERROR', "priorityStage must be an integer between 1 and 20 at upsert index {$idx}.", 422);
            }
            $priorityStage = $parsedStage;
        }

        return [
            'id' => $pubId,
            'entryType' => $entryType,
            'grammarRole' => $grammarRole,
            'isNegative' => $isNegative,
            'defaultDifficulty' => $defaultDiff,
            'priorityStage' => $priorityStage,
            'categoryId' => $categoryId,
            'categoryIds' => array_values(array_unique($categoryIds)),
            'contents' => $validatedContents,
            'relations' => $relations,
        ];
    }

    /**
     * @param list<array<string, mixed>> $relations
     */
    private function replaceGlobalOutgoingRelations(int $sourceInternalId, string $sourcePubId, array $relations, string $now): void
    {
        $symList = implode(', ', array_map(
            static fn(string $t): string => "'" . $t . "'",
            BilingualCatalogHelper::SYMMETRIC_RELATION_TYPES
        ));
        // Delete directed outgoing relations owned by this source concept,
        // and symmetric relations touching either endpoint (since canonical rows store source_concept_id < target_concept_id).
        $this->pdo->prepare(
            "DELETE FROM concept_relations
             WHERE owner_user_id IS NULL
               AND (
                   (source_concept_id = :sid_dir AND relation_type NOT IN ({$symList}))
                   OR ((source_concept_id = :sid_sym1 OR target_concept_id = :sid_sym2) AND relation_type IN ({$symList}))
               )"
        )->execute([
            'sid_dir' => $sourceInternalId,
            'sid_sym1' => $sourceInternalId,
            'sid_sym2' => $sourceInternalId,
        ]);

        if ($relations === []) {
            return;
        }

        $targetStmt = $this->pdo->prepare("SELECT id FROM concepts WHERE public_id = :pub AND owner_user_id IS NULL LIMIT 1");
        $delDuplicateEdge = $this->pdo->prepare(
            'DELETE FROM concept_relations
             WHERE owner_user_id IS NULL AND relation_type = :rtype
               AND ((source_concept_id = :s1 AND target_concept_id = :t1) OR (source_concept_id = :t2 AND target_concept_id = :s2))'
        );
        $insRel = $this->pdo->prepare(
            'INSERT INTO concept_relations (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id, relation_type, is_bidirectional, confidence, source, note, version, created_at, updated_at)
             VALUES (:pub, NULL, :sid, :spub, :tid, :tpub, :rtype, :bi, :conf, :src, :note, 1, :now, :now2)'
        );
        $seen = [];
        foreach ($relations as $rel) {
            $targetStmt->execute(['pub' => $rel['targetConceptId']]);
            $tid = $targetStmt->fetchColumn();
            if ($tid === false) {
                continue;
            }
            $tidInt = (int) $tid;
            if ($tidInt === $sourceInternalId) {
                continue;
            }
            $canon = BilingualCatalogHelper::canonicalizeRelationEndpoints(
                $sourceInternalId,
                $sourcePubId,
                $tidInt,
                $rel['targetConceptId'],
                $rel['relationType'],
                $rel['isBidirectional'] ? 1 : 0
            );
            $edgeKey = $canon['sourceId'] . ':' . $canon['targetId'] . ':' . $rel['relationType'];
            if (isset($seen[$edgeKey])) {
                continue;
            }
            $seen[$edgeKey] = true;
            if (BilingualCatalogHelper::isSymmetricRelationType($rel['relationType'])) {
                $delDuplicateEdge->execute([
                    'rtype' => $rel['relationType'],
                    's1' => $canon['sourceId'],
                    't1' => $canon['targetId'],
                    't2' => $canon['targetId'],
                    's2' => $canon['sourceId'],
                ]);
            }
            $insRel->execute([
                'pub' => $rel['id'],
                'sid' => $canon['sourceId'],
                'spub' => $canon['sourcePubId'],
                'tid' => $canon['targetId'],
                'tpub' => $canon['targetPubId'],
                'rtype' => $rel['relationType'],
                'bi' => $canon['isBidirectional'],
                'conf' => $rel['confidence'],
                'src' => 'ADMIN',
                'note' => $rel['note'],
                'now' => $now,
                'now2' => $now,
            ]);
        }
    }

    /**
     * Carry forward online changes hidden by the bundled revision 126.
     * Read current public state and write only the delta journal, preserving stable concept IDs.
     */
    private function recoverLegacyChanges(int $revisionId, string $now): void
    {
        $collisionRevision = 126;
        $stmt = $this->pdo->prepare(
            "SELECT DISTINCT old_change.concept_public_id, c.id, c.status, c.active
             FROM vocabulary_changes old_change
             JOIN vocabulary_revisions old_revision ON old_revision.id = old_change.revision_id
             LEFT JOIN concepts c ON c.public_id = old_change.concept_public_id
             WHERE old_revision.revision_number <= :legacy_max
               AND old_revision.snapshot_sha256 IS NULL
               AND c.owner_user_id IS NULL
               AND c.language_code = 'es'
               AND NOT EXISTS (
                   SELECT 1
                   FROM vocabulary_changes newer_change
                   JOIN vocabulary_revisions newer_revision ON newer_revision.id = newer_change.revision_id
                   WHERE newer_change.concept_public_id = old_change.concept_public_id
                     AND newer_revision.revision_number > :client_baseline
               )"
        );
        $stmt->execute(['legacy_max' => $collisionRevision, 'client_baseline' => $collisionRevision]);
        $rows = $stmt->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $id = $row['id'] === null ? null : (int) $row['id'];
            $isPublished = $id !== null && $row['status'] === 'published' && (int) $row['active'] === 1;
            $this->writeChange(
                $revisionId,
                $id,
                (string) $row['concept_public_id'],
                $isPublished ? 'upsert' : 'delete',
                $isPublished ? $this->loadSingleGlobalConcept($id) : null,
                $now
            );
        }
    }

    /**
     * @return array<string, mixed>|null
     */
    private function loadSingleGlobalConcept(int $conceptInternalId): ?array
    {
        $stmt = $this->pdo->prepare(
            "SELECT
                c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                cat.public_id AS primary_category_public_id
             FROM concepts c
             LEFT JOIN categories cat ON cat.id = c.primary_category_id AND cat.owner_user_id IS NULL
             WHERE c.id = :id AND c.owner_user_id IS NULL
             LIMIT 1"
        );
        $stmt->execute(['id' => $conceptInternalId]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);
        if ($row === false) {
            return null;
        }
        return $this->queryService->hydrateConcepts([$row])[0] ?? null;
    }

    /**
     * @param array<string, mixed>|null $payload
     */
    private function writeChange(
        int $revisionId,
        ?int $conceptInternalId,
        string $conceptPublicId,
        string $operation,
        ?array $payload,
        string $now
    ): void {
        $this->pdo->prepare(
            'DELETE FROM vocabulary_changes WHERE revision_id = :rid AND concept_public_id = :pub'
        )->execute(['rid' => $revisionId, 'pub' => $conceptPublicId]);

        $this->pdo->prepare(
            'INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
             VALUES (:rid, :cid, :pub, :op, :payload, :now)'
        )->execute([
            'rid' => $revisionId,
            'cid' => $conceptInternalId,
            'pub' => $conceptPublicId,
            'op' => $operation,
            'payload' => $payload !== null ? json_encode($payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) : null,
            'now' => $now,
        ]);
    }
}

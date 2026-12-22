<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

/**
 * Strictly read-only integrity auditor comparing internal numeric foreign keys
 * against denormalized public_id UUID columns across concept_relations, translations,
 * and every other dual-ID table in the schema.
 *
 * Never mutates data, never alters schema, and never exposes personal user texts or PII.
 */
final class DualIdIntegrityAuditService
{
    /**
     * Expected canonical references derived from repository seed snapshots
     * (docs/learning-priority/priority-matches-20-stages.csv and migration 008)
     * for the 7 relations impacted by prefix-reconstructed UUIDs in migration 017 (L995-1001).
     *
     * Canonical INFLECTED_FORM direction (per migration 012 & review138-maria.php):
     *   source = conjugated verb form, target = infinitive, is_bidirectional = 0.
     *
     * @var list<array{
     *   relationPublicId: string,
     *   expectedSourcePublicId: string,
     *   expectedSourceWord: string,
     *   expectedTargetPublicId: string,
     *   expectedTargetWord: string
     * }>
     */
    public const KNOWN_MIGRATION_017_RELATIONS = [
        [
            'relationPublicId' => '0b0eb7c7-ff7d-435c-b013-34390bdaecaa',
            'expectedSourcePublicId' => '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0',
            'expectedSourceWord' => 'subió',
            'expectedTargetPublicId' => 'c516c941-e578-49cc-bc4b-be10f296a365',
            'expectedTargetWord' => 'Subir',
        ],
        [
            'relationPublicId' => 'af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7',
            'expectedSourcePublicId' => 'd8a3ee25-4814-4102-8c08-e55bd160b333',
            'expectedSourceWord' => 'dependen',
            'expectedTargetPublicId' => 'e66c2bb4-d8eb-5150-b2f9-b3100116a395',
            'expectedTargetWord' => 'depender',
        ],
        [
            'relationPublicId' => 'c71ed12c-bf08-412f-a37f-6ab227c10207',
            'expectedSourcePublicId' => '44895497-0513-470b-b5f5-a5f7d3028014',
            'expectedSourceWord' => 'indican',
            'expectedTargetPublicId' => 'b1388f06-f358-5abd-acc2-d98eef259b3e',
            'expectedTargetWord' => 'indicar',
        ],
        [
            'relationPublicId' => '61d7bd9c-7691-4e2d-ab47-62f1bfd5c872',
            'expectedSourcePublicId' => '78442270-f750-48da-befc-0bd4b89e4816',
            'expectedSourceWord' => 'participan',
            'expectedTargetPublicId' => '9d087181-73a4-5b43-9a87-658955043b43',
            'expectedTargetWord' => 'participar',
        ],
        [
            'relationPublicId' => 'e3c3747e-fd85-49f5-af4b-9a01db115a46',
            'expectedSourcePublicId' => '7c0f137d-74d6-40de-9392-24c99df9b1d3',
            'expectedSourceWord' => 'prometen',
            'expectedTargetPublicId' => '163333f1-3218-5c32-b911-64ffaf7cd9a2',
            'expectedTargetWord' => 'Prometer',
        ],
        [
            'relationPublicId' => '3fcea680-8976-48ea-bc76-10edcc58970a',
            'expectedSourcePublicId' => '0bf89355-94cc-41eb-920e-091bf054e501',
            'expectedSourceWord' => 'gustan',
            'expectedTargetPublicId' => 'e488edb6-4c0b-4e10-936d-de985079be3e',
            'expectedTargetWord' => 'Gustar',
        ],
        [
            'relationPublicId' => '7530540d-c40d-479c-978e-54cbc82fef40',
            'expectedSourcePublicId' => '18943996-57dd-4ba2-8da6-cc5585743443',
            'expectedSourceWord' => 'Quitan',
            'expectedTargetPublicId' => 'b27fbdf0-1089-5417-9b12-94503b06619e',
            'expectedTargetWord' => 'quitar',
        ],
    ];

    /**
     * @var list<array{
     *   label: string,
     *   table: string,
     *   fkCol: string,
     *   pubCol: string,
     *   refTable: string,
     *   nullableFk: bool
     * }>
     */
    private const OTHER_DUAL_ID_SPECS = [
        [
            'label' => 'vocabulary_changes.concept',
            'table' => 'vocabulary_changes',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => true,
        ],
        [
            'label' => 'catalog_id_mappings.legacy_content',
            'table' => 'catalog_id_mappings',
            'fkCol' => 'legacy_content_id',
            'pubCol' => 'legacy_content_public_id',
            'refTable' => 'contents',
            'nullableFk' => true,
        ],
        [
            'label' => 'catalog_id_mappings.es_concept',
            'table' => 'catalog_id_mappings',
            'fkCol' => 'es_concept_id',
            'pubCol' => 'es_concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => true,
        ],
        [
            'label' => 'catalog_id_mappings.fa_concept',
            'table' => 'catalog_id_mappings',
            'fkCol' => 'fa_concept_id',
            'pubCol' => 'fa_concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => true,
        ],
        [
            'label' => 'user_learning_states.concept',
            'table' => 'user_learning_states',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_difficulty_states.concept',
            'table' => 'user_difficulty_states',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_focus_concepts.concept',
            'table' => 'user_focus_concepts',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_review_session_items.concept',
            'table' => 'user_review_session_items',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_review_session_items.session',
            'table' => 'user_review_session_items',
            'fkCol' => 'session_id',
            'pubCol' => 'session_public_id',
            'refTable' => 'user_review_sessions',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_review_history.concept',
            'table' => 'user_review_history',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_review_history.session',
            'table' => 'user_review_history',
            'fkCol' => 'session_id',
            'pubCol' => 'session_public_id',
            'refTable' => 'user_review_sessions',
            'nullableFk' => false,
        ],
        [
            'label' => 'user_card_state.concept',
            'table' => 'user_card_state',
            'fkCol' => 'concept_id',
            'pubCol' => 'concept_public_id',
            'refTable' => 'concepts',
            'nullableFk' => false,
        ],
    ];

    public function __construct(private readonly PDO $pdo) {}

    /**
     * Runs the complete read-only dual-ID integrity audit.
     *
     * @return array<string, mixed>
     */
    public function run(): array
    {
        $relations = $this->auditConceptRelations();
        $translations = $this->auditTranslations();
        $otherTables = $this->auditOtherDualIdTables();

        $totalMismatches = (int) $relations['counts']['anyMismatch']
            + (int) ($translations['counts']['esPublicIdMismatch'] ?? 0)
            + (int) ($translations['counts']['faPublicIdMismatch'] ?? 0);
        foreach ($otherTables as $t) {
            if (!empty($t['present'])) {
                $totalMismatches += (int) ($t['publicIdMismatch'] ?? 0);
            }
        }

        return [
            'ok' => true,
            'readOnly' => true,
            'noDataDeleted' => true,
            'noDataModified' => true,
            'checkedAtUtc' => gmdate('Y-m-d\TH:i:s\Z'),
            'hasAnyDualIdMismatch' => $totalMismatches > 0,
            'totalPublicIdMismatches' => $totalMismatches,
            'conceptRelations' => $relations,
            'translations' => $translations,
            'otherDualIdTables' => $otherTables,
        ];
    }

    /**
     * Lightweight summary embedded inside auditGlobalRelationsBreakdown().
     *
     * @return array<string, mixed>
     */
    public function summarizeConceptRelations(): array
    {
        $full = $this->auditConceptRelations(25, false);
        return [
            'counts' => $full['counts'],
            'mismatchedRelationPublicIds' => array_slice(
                array_map(static fn(array $r): string => (string) $r['relationPublicId'], $full['mismatches']),
                0,
                25
            ),
            'sampleMismatches' => $full['mismatches'],
        ];
    }

    /**
     * @return array<string, mixed>
     */
    private function auditConceptRelations(int $sampleLimit = 100, bool $includeAffectedSeven = true): array
    {
        $hasFullText = $this->columnExists('concepts', 'full_text');
        $hasLanguageCode = $this->columnExists('concepts', 'language_code');
        $scTextExpr = $hasFullText ? 'sc.full_text' : 'NULL';
        $tcTextExpr = $hasFullText ? 'tc.full_text' : 'NULL';
        $scLangExpr = $hasLanguageCode ? 'sc.language_code' : 'NULL';
        $tcLangExpr = $hasLanguageCode ? 'tc.language_code' : 'NULL';

        $stmt = $this->pdo->query(
            "SELECT
                r.id AS rel_id,
                r.public_id AS rel_public_id,
                r.owner_user_id AS rel_owner_user_id,
                r.relation_type,
                r.is_bidirectional,
                r.source AS rel_source,
                r.version AS rel_version,
                r.note AS rel_note,
                r.deleted_at AS rel_deleted_at,
                r.source_concept_id,
                r.source_concept_public_id,
                r.target_concept_id,
                r.target_concept_public_id,
                sc.id AS sc_id,
                sc.public_id AS sc_public_id,
                sc.owner_user_id AS sc_owner_user_id,
                sc.status AS sc_status,
                sc.active AS sc_active,
                sc.deleted_at AS sc_deleted_at,
                {$scTextExpr} AS sc_full_text,
                {$scLangExpr} AS sc_language_code,
                tc.id AS tc_id,
                tc.public_id AS tc_public_id,
                tc.owner_user_id AS tc_owner_user_id,
                tc.status AS tc_status,
                tc.active AS tc_active,
                tc.deleted_at AS tc_deleted_at,
                {$tcTextExpr} AS tc_full_text,
                {$tcLangExpr} AS tc_language_code
             FROM concept_relations r
             LEFT JOIN concepts sc ON sc.id = r.source_concept_id
             LEFT JOIN concepts tc ON tc.id = r.target_concept_id
             ORDER BY r.id ASC"
        );

        $total = 0;
        $activeTotal = 0;
        $sourceMismatch = 0;
        $targetMismatch = 0;
        $anyMismatch = 0;
        $activeAnyMismatch = 0;
        $caseOnlyMismatch = 0;
        $missingEndpointRow = 0;
        $storedSrcNotInConcepts = 0;
        $storedTgtNotInConcepts = 0;
        $mismatches = [];
        $candidatePubIds = [];
        $rowsByRelPub = [];

        $knownMap = [];
        foreach (self::KNOWN_MIGRATION_017_RELATIONS as $spec) {
            $knownMap[strtolower($spec['relationPublicId'])] = $spec;
            $candidatePubIds[strtolower($spec['expectedSourcePublicId'])] = true;
            $candidatePubIds[strtolower($spec['expectedTargetPublicId'])] = true;
        }

        while (($row = $stmt->fetch(PDO::FETCH_ASSOC)) !== false) {
            $total++;
            $isDeleted = $row['rel_deleted_at'] !== null;
            if (!$isDeleted) {
                $activeTotal++;
            }

            $relPubLower = strtolower((string) $row['rel_public_id']);
            $scExists = $row['sc_id'] !== null;
            $tcExists = $row['tc_id'] !== null;
            $scPub = $scExists ? (string) $row['sc_public_id'] : null;
            $tcPub = $tcExists ? (string) $row['tc_public_id'] : null;
            $storedSrc = (string) $row['source_concept_public_id'];
            $storedTgt = (string) $row['target_concept_public_id'];

            $srcDiff = $scExists && strtolower($storedSrc) !== strtolower((string) $scPub);
            $tgtDiff = $tcExists && strtolower($storedTgt) !== strtolower((string) $tcPub);
            $srcCaseOnly = $scExists && !$srcDiff && $storedSrc !== (string) $scPub;
            $tgtCaseOnly = $tcExists && !$tgtDiff && $storedTgt !== (string) $tcPub;

            if (!$scExists || !$tcExists) {
                $missingEndpointRow++;
            }
            if ($srcDiff) {
                $sourceMismatch++;
                $candidatePubIds[strtolower($storedSrc)] = true;
            }
            if ($tgtDiff) {
                $targetMismatch++;
                $candidatePubIds[strtolower($storedTgt)] = true;
            }
            if ($srcCaseOnly || $tgtCaseOnly) {
                $caseOnlyMismatch++;
            }

            $hasKnownSpec = isset($knownMap[$relPubLower]);
            if ($hasKnownSpec) {
                $rowsByRelPub[$relPubLower] = $row;
                $candidatePubIds[strtolower($storedSrc)] = true;
                $candidatePubIds[strtolower($storedTgt)] = true;
            }

            if ($srcDiff || $tgtDiff || !$scExists || !$tcExists) {
                $anyMismatch++;
                if (!$isDeleted) {
                    $activeAnyMismatch++;
                }
                if (count($mismatches) < $sampleLimit) {
                    $isGlobal = $row['rel_owner_user_id'] === null;
                    $mismatches[] = [
                        'relationId' => (int) $row['rel_id'],
                        'relationPublicId' => (string) $row['rel_public_id'],
                        'isGlobal' => $isGlobal,
                        'isDeleted' => $isDeleted,
                        'relationType' => (string) $row['relation_type'],
                        'isBidirectional' => ((int) $row['is_bidirectional']) === 1,
                        'relationSource' => (string) $row['rel_source'],
                        'version' => (int) $row['rel_version'],
                        'note' => ($isGlobal && $row['rel_note'] !== null) ? (string) $row['rel_note'] : null,
                        'sourceMismatch' => $srcDiff,
                        'targetMismatch' => $tgtDiff,
                        'sourceMissingRow' => !$scExists,
                        'targetMissingRow' => !$tcExists,
                        'sourceNumericId' => (int) $row['source_concept_id'],
                        'sourceRealPublicId' => $scPub,
                        'sourceStoredPublicId' => $storedSrc,
                        'sourceRealText' => ($isGlobal && $scExists && $row['sc_owner_user_id'] === null) ? $row['sc_full_text'] : null,
                        'sourceLanguage' => $scExists ? $row['sc_language_code'] : null,
                        'sourceStatus' => $scExists ? (string) $row['sc_status'] : null,
                        'sourceActive' => $scExists ? ((int) $row['sc_active']) === 1 : null,
                        'targetNumericId' => (int) $row['target_concept_id'],
                        'targetRealPublicId' => $tcPub,
                        'targetStoredPublicId' => $storedTgt,
                        'targetRealText' => ($isGlobal && $tcExists && $row['tc_owner_user_id'] === null) ? $row['tc_full_text'] : null,
                        'targetLanguage' => $tcExists ? $row['tc_language_code'] : null,
                        'targetStatus' => $tcExists ? (string) $row['tc_status'] : null,
                        'targetActive' => $tcExists ? ((int) $row['tc_active']) === 1 : null,
                    ];
                }
            }
        }

        // Batch-resolve stored and expected public_ids (read-only lookup, global-safe)
        $conceptByPub = $this->loadConceptsByPublicIds(array_keys($candidatePubIds), $hasFullText, $hasLanguageCode);

        // Fallback to Spanish term in contents table when concepts.full_text is NULL (older rows)
        $fallbackConceptIds = [];
        foreach ($mismatches as $mm) {
            if ($mm['isGlobal'] && $mm['sourceRealText'] === null && $mm['sourceNumericId'] > 0) {
                $fallbackConceptIds[$mm['sourceNumericId']] = true;
            }
            if ($mm['isGlobal'] && $mm['targetRealText'] === null && $mm['targetNumericId'] > 0) {
                $fallbackConceptIds[$mm['targetNumericId']] = true;
            }
        }
        foreach ($rowsByRelPub as $r) {
            if ($r['rel_owner_user_id'] === null) {
                if ($r['sc_id'] !== null && $r['sc_full_text'] === null) {
                    $fallbackConceptIds[(int) $r['sc_id']] = true;
                }
                if ($r['tc_id'] !== null && $r['tc_full_text'] === null) {
                    $fallbackConceptIds[(int) $r['tc_id']] = true;
                }
            }
        }
        foreach ($conceptByPub as $c) {
            if ($c['ownerIsNull'] && $c['fullText'] === null) {
                $fallbackConceptIds[$c['id']] = true;
            }
        }
        $fallbackTexts = $this->loadFallbackSpanishTexts(array_keys($fallbackConceptIds));

        foreach ($mismatches as &$mm) {
            $storedSrcInfo = $conceptByPub[strtolower($mm['sourceStoredPublicId'])] ?? null;
            $storedTgtInfo = $conceptByPub[strtolower($mm['targetStoredPublicId'])] ?? null;
            $mm['sourceStoredExistsInConcepts'] = $storedSrcInfo !== null;
            $mm['targetStoredExistsInConcepts'] = $storedTgtInfo !== null;
            if ($mm['sourceMismatch'] && $storedSrcInfo === null) {
                $storedSrcNotInConcepts++;
            }
            if ($mm['targetMismatch'] && $storedTgtInfo === null) {
                $storedTgtNotInConcepts++;
            }
            if ($mm['isGlobal'] && $mm['sourceRealText'] === null && isset($fallbackTexts[$mm['sourceNumericId']])) {
                $mm['sourceRealText'] = $fallbackTexts[$mm['sourceNumericId']];
            }
            if ($mm['isGlobal'] && $mm['targetRealText'] === null && isset($fallbackTexts[$mm['targetNumericId']])) {
                $mm['targetRealText'] = $fallbackTexts[$mm['targetNumericId']];
            }
        }
        unset($mm);

        $affectedSeven = [];
        $directionSummary = [
            'ok' => 0,
            'reversed' => 0,
            'typeOrBidirMismatch' => 0,
            'missingRelationRow' => 0,
            'needsManualReview' => 0,
        ];
        if ($includeAffectedSeven) {
            foreach (self::KNOWN_MIGRATION_017_RELATIONS as $spec) {
                $relPubLower = strtolower($spec['relationPublicId']);
                $expSrcPub = strtolower($spec['expectedSourcePublicId']);
                $expTgtPub = strtolower($spec['expectedTargetPublicId']);
                $expSrcInfo = $conceptByPub[$expSrcPub] ?? null;
                $expTgtInfo = $conceptByPub[$expTgtPub] ?? null;
                $expSrcText = $expSrcInfo !== null ? ($expSrcInfo['fullText'] ?? ($fallbackTexts[$expSrcInfo['id']] ?? null)) : null;
                $expTgtText = $expTgtInfo !== null ? ($expTgtInfo['fullText'] ?? ($fallbackTexts[$expTgtInfo['id']] ?? null)) : null;

                if (!isset($rowsByRelPub[$relPubLower])) {
                    $directionSummary['missingRelationRow']++;
                    $affectedSeven[] = [
                        'relationPublicId' => $spec['relationPublicId'],
                        'presentInDatabase' => false,
                        'expectedSourcePublicId' => $spec['expectedSourcePublicId'],
                        'expectedSourceWord' => $spec['expectedSourceWord'],
                        'expectedSourceExistsInConcepts' => $expSrcInfo !== null,
                        'expectedSourceActualText' => $expSrcText,
                        'expectedTargetPublicId' => $spec['expectedTargetPublicId'],
                        'expectedTargetWord' => $spec['expectedTargetWord'],
                        'expectedTargetExistsInConcepts' => $expTgtInfo !== null,
                        'expectedTargetActualText' => $expTgtText,
                        'directionCheck' => [
                            'expectedRelationType' => 'INFLECTED_FORM',
                            'expectedBidirectional' => false,
                            'expectedDirection' => 'conjugated -> infinitive',
                            'status' => 'MISSING_RELATION_ROW',
                        ],
                    ];
                    continue;
                }

                $row = $rowsByRelPub[$relPubLower];
                $scExists = $row['sc_id'] !== null;
                $tcExists = $row['tc_id'] !== null;
                $scPubLower = $scExists ? strtolower((string) $row['sc_public_id']) : null;
                $tcPubLower = $tcExists ? strtolower((string) $row['tc_public_id']) : null;
                $storedSrcLower = strtolower((string) $row['source_concept_public_id']);
                $storedTgtLower = strtolower((string) $row['target_concept_public_id']);
                $isGlobal = $row['rel_owner_user_id'] === null;
                $scText = ($isGlobal && $scExists && $row['sc_owner_user_id'] === null)
                    ? ($row['sc_full_text'] ?? ($fallbackTexts[(int) $row['sc_id']] ?? null))
                    : null;
                $tcText = ($isGlobal && $tcExists && $row['tc_owner_user_id'] === null)
                    ? ($row['tc_full_text'] ?? ($fallbackTexts[(int) $row['tc_id']] ?? null))
                    : null;
                $isBi = ((int) $row['is_bidirectional']) === 1;
                $rtype = (string) $row['relation_type'];

                if ($rtype !== 'INFLECTED_FORM' || $isBi) {
                    $dirStatus = 'TYPE_OR_BIDIR_MISMATCH';
                    $directionSummary['typeOrBidirMismatch']++;
                } elseif ($scPubLower === $expSrcPub && $tcPubLower === $expTgtPub) {
                    $dirStatus = 'DIRECTION_OK';
                    $directionSummary['ok']++;
                } elseif ($scPubLower === $expTgtPub && $tcPubLower === $expSrcPub) {
                    $dirStatus = 'DIRECTION_REVERSED';
                    $directionSummary['reversed']++;
                } else {
                    $dirStatus = 'NEEDS_MANUAL_REVIEW';
                    $directionSummary['needsManualReview']++;
                }

                $affectedSeven[] = [
                    'relationPublicId' => (string) $row['rel_public_id'],
                    'presentInDatabase' => true,
                    'relationId' => (int) $row['rel_id'],
                    'relationType' => $rtype,
                    'isBidirectional' => $isBi,
                    'isDeleted' => $row['rel_deleted_at'] !== null,
                    'version' => (int) $row['rel_version'],
                    'note' => $isGlobal ? ($row['rel_note'] !== null ? (string) $row['rel_note'] : null) : null,
                    'source' => [
                        'numericId' => (int) $row['source_concept_id'],
                        'realPublicId' => $scExists ? (string) $row['sc_public_id'] : null,
                        'realText' => $scText,
                        'realLanguage' => $scExists ? $row['sc_language_code'] : null,
                        'realStatus' => $scExists ? (string) $row['sc_status'] : null,
                        'realActive' => $scExists ? ((int) $row['sc_active']) === 1 : null,
                        'storedPublicId' => (string) $row['source_concept_public_id'],
                        'storedMatchesReal' => $scPubLower !== null && $storedSrcLower === $scPubLower,
                        'storedExistsInConcepts' => isset($conceptByPub[$storedSrcLower]),
                        'expectedPublicId' => $spec['expectedSourcePublicId'],
                        'expectedWord' => $spec['expectedSourceWord'],
                        'expectedExistsInConcepts' => $expSrcInfo !== null,
                        'expectedNumericId' => $expSrcInfo['id'] ?? null,
                        'expectedActualText' => $expSrcText,
                        'numericMatchesExpectedSource' => $scPubLower === $expSrcPub,
                    ],
                    'target' => [
                        'numericId' => (int) $row['target_concept_id'],
                        'realPublicId' => $tcExists ? (string) $row['tc_public_id'] : null,
                        'realText' => $tcText,
                        'realLanguage' => $tcExists ? $row['tc_language_code'] : null,
                        'realStatus' => $tcExists ? (string) $row['tc_status'] : null,
                        'realActive' => $tcExists ? ((int) $row['tc_active']) === 1 : null,
                        'storedPublicId' => (string) $row['target_concept_public_id'],
                        'storedMatchesReal' => $tcPubLower !== null && $storedTgtLower === $tcPubLower,
                        'storedExistsInConcepts' => isset($conceptByPub[$storedTgtLower]),
                        'expectedPublicId' => $spec['expectedTargetPublicId'],
                        'expectedWord' => $spec['expectedTargetWord'],
                        'expectedExistsInConcepts' => $expTgtInfo !== null,
                        'expectedNumericId' => $expTgtInfo['id'] ?? null,
                        'expectedActualText' => $expTgtText,
                        'numericMatchesExpectedTarget' => $tcPubLower === $expTgtPub,
                    ],
                    'directionCheck' => [
                        'expectedRelationType' => 'INFLECTED_FORM',
                        'expectedBidirectional' => false,
                        'expectedDirection' => 'conjugated -> infinitive',
                        'status' => $dirStatus,
                    ],
                ];
            }
        }

        $result = [
            'counts' => [
                'totalRows' => $total,
                'activeRows' => $activeTotal,
                'sourcePublicIdMismatch' => $sourceMismatch,
                'targetPublicIdMismatch' => $targetMismatch,
                'anyMismatch' => $anyMismatch,
                'activeAnyMismatch' => $activeAnyMismatch,
                'caseOnlyMismatch' => $caseOnlyMismatch,
                'missingEndpointRow' => $missingEndpointRow,
                'storedSourceNotInConceptsSampled' => $storedSrcNotInConcepts,
                'storedTargetNotInConceptsSampled' => $storedTgtNotInConcepts,
            ],
            'mismatches' => $mismatches,
        ];
        if ($includeAffectedSeven) {
            $result['affectedSevenDirectionSummary'] = $directionSummary;
            $result['affectedSevenRelations'] = $affectedSeven;
        }
        return $result;
    }

    /**
     * @return array<string, mixed>
     */
    private function auditTranslations(): array
    {
        if (!$this->tableExists('translations')) {
            return ['present' => false, 'counts' => [], 'sampleMismatches' => []];
        }

        $hasLang = $this->columnExists('concepts', 'language_code');
        $esLangExpr = $hasLang ? 'es_c.language_code' : 'NULL';
        $faLangExpr = $hasLang ? 'fa_c.language_code' : 'NULL';

        $stmt = $this->pdo->query(
            "SELECT
                t.id,
                t.public_id,
                t.owner_user_id,
                t.es_id,
                t.es_public_id,
                t.fa_id,
                t.fa_public_id,
                t.deleted_at,
                es_c.id AS real_es_id,
                es_c.public_id AS real_es_pub,
                es_c.owner_user_id AS real_es_owner,
                {$esLangExpr} AS real_es_lang,
                fa_c.id AS real_fa_id,
                fa_c.public_id AS real_fa_pub,
                fa_c.owner_user_id AS real_fa_owner,
                {$faLangExpr} AS real_fa_lang
             FROM translations t
             LEFT JOIN concepts es_c ON es_c.id = t.es_id
             LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id
             ORDER BY t.id ASC"
        );

        $total = 0;
        $missingEndpoint = 0;
        $esMismatch = 0;
        $faMismatch = 0;
        $anyMismatch = 0;
        $wrongLang = 0;
        $scopeMismatch = 0;
        $samples = [];

        while (($row = $stmt->fetch(PDO::FETCH_ASSOC)) !== false) {
            $total++;
            $esExists = $row['real_es_id'] !== null;
            $faExists = $row['real_fa_id'] !== null;
            $esDiff = $esExists && strtolower((string) $row['es_public_id']) !== strtolower((string) $row['real_es_pub']);
            $faDiff = $faExists && strtolower((string) $row['fa_public_id']) !== strtolower((string) $row['real_fa_pub']);
            $badLang = $hasLang && (
                ($esExists && (string) $row['real_es_lang'] !== 'es')
                || ($faExists && (string) $row['real_fa_lang'] !== 'fa')
            );
            $ownerKey = $row['owner_user_id'] === null ? 0 : (int) $row['owner_user_id'];
            $badScope = ($esExists && ($row['real_es_owner'] === null ? 0 : (int) $row['real_es_owner']) !== $ownerKey)
                || ($faExists && ($row['real_fa_owner'] === null ? 0 : (int) $row['real_fa_owner']) !== $ownerKey);

            if (!$esExists || !$faExists) {
                $missingEndpoint++;
            }
            if ($esDiff) {
                $esMismatch++;
            }
            if ($faDiff) {
                $faMismatch++;
            }
            if ($badLang) {
                $wrongLang++;
            }
            if ($badScope) {
                $scopeMismatch++;
            }
            if ($esDiff || $faDiff || !$esExists || !$faExists || $badLang || $badScope) {
                $anyMismatch++;
                if (count($samples) < 50) {
                    $samples[] = [
                        'translationId' => (int) $row['id'],
                        'translationPublicId' => (string) $row['public_id'],
                        'isGlobal' => $row['owner_user_id'] === null,
                        'isDeleted' => $row['deleted_at'] !== null,
                        'esId' => (int) $row['es_id'],
                        'esStoredPublicId' => (string) $row['es_public_id'],
                        'esRealPublicId' => $esExists ? (string) $row['real_es_pub'] : null,
                        'esLanguage' => $esExists ? $row['real_es_lang'] : null,
                        'esMismatch' => $esDiff,
                        'faId' => (int) $row['fa_id'],
                        'faStoredPublicId' => (string) $row['fa_public_id'],
                        'faRealPublicId' => $faExists ? (string) $row['real_fa_pub'] : null,
                        'faLanguage' => $faExists ? $row['real_fa_lang'] : null,
                        'faMismatch' => $faDiff,
                        'wrongLanguage' => $badLang,
                        'ownerScopeMismatch' => $badScope,
                    ];
                }
            }
        }

        return [
            'present' => true,
            'counts' => [
                'totalRows' => $total,
                'missingEndpointRow' => $missingEndpoint,
                'esPublicIdMismatch' => $esMismatch,
                'faPublicIdMismatch' => $faMismatch,
                'anyIssue' => $anyMismatch,
                'wrongLanguage' => $wrongLang,
                'ownerScopeMismatch' => $scopeMismatch,
            ],
            'sampleMismatches' => $samples,
        ];
    }

    /**
     * Checks counts-only integrity for every other table that stores both a numeric FK and public_id.
     *
     * @return list<array<string, mixed>>
     */
    private function auditOtherDualIdTables(): array
    {
        $results = [];
        foreach (self::OTHER_DUAL_ID_SPECS as $spec) {
            if (!$this->tableExists($spec['table']) || !$this->tableExists($spec['refTable'])) {
                $results[] = [
                    'check' => $spec['label'],
                    'present' => false,
                ];
                continue;
            }
            if (!$this->columnExists($spec['table'], $spec['fkCol']) || !$this->columnExists($spec['table'], $spec['pubCol'])) {
                $results[] = [
                    'check' => $spec['label'],
                    'present' => false,
                ];
                continue;
            }

            $t = $spec['table'];
            $fk = $spec['fkCol'];
            $pub = $spec['pubCol'];
            $ref = $spec['refTable'];
            $missingCond = $spec['nullableFk']
                ? "t.{$fk} IS NOT NULL AND ref.id IS NULL"
                : "ref.id IS NULL";

            $sql = "SELECT
                        COUNT(*) AS total_rows,
                        SUM(CASE WHEN {$missingCond} THEN 1 ELSE 0 END) AS missing_fk_row,
                        SUM(CASE WHEN ref.id IS NOT NULL AND t.{$pub} IS NOT NULL AND LOWER(t.{$pub}) <> LOWER(ref.public_id) THEN 1 ELSE 0 END) AS public_id_mismatch
                    FROM {$t} t
                    LEFT JOIN {$ref} ref ON ref.id = t.{$fk}";
            $row = $this->pdo->query($sql)->fetch(PDO::FETCH_ASSOC) ?: [];

            $results[] = [
                'check' => $spec['label'],
                'present' => true,
                'totalRows' => (int) ($row['total_rows'] ?? 0),
                'missingFkRow' => (int) ($row['missing_fk_row'] ?? 0),
                'publicIdMismatch' => (int) ($row['public_id_mismatch'] ?? 0),
            ];
        }

        return $results;
    }

    /**
     * @param list<string> $publicIds
     * @return array<string, array{id: int, publicId: string, ownerIsNull: bool, languageCode: ?string, status: string, active: bool, isDeleted: bool, fullText: ?string}>
     */
    private function loadConceptsByPublicIds(array $publicIds, bool $hasFullText, bool $hasLanguageCode): array
    {
        $clean = [];
        foreach ($publicIds as $p) {
            $norm = strtolower(trim($p));
            if ($norm !== '') {
                $clean[$norm] = $norm;
            }
        }
        if ($clean === []) {
            return [];
        }

        $textExpr = $hasFullText ? 'full_text' : 'NULL';
        $langExpr = $hasLanguageCode ? 'language_code' : 'NULL';
        $result = [];
        foreach (array_chunk(array_values($clean), 200) as $chunk) {
            $ph = implode(',', array_fill(0, count($chunk), '?'));
            $stmt = $this->pdo->prepare(
                "SELECT id, public_id, owner_user_id, status, active, deleted_at, {$textExpr} AS full_text, {$langExpr} AS language_code
                 FROM concepts
                 WHERE public_id IN ({$ph})"
            );
            foreach ($chunk as $i => $val) {
                $stmt->bindValue($i + 1, $val, PDO::PARAM_STR);
            }
            $stmt->execute();
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
                $isGlobal = $r['owner_user_id'] === null;
                $result[strtolower((string) $r['public_id'])] = [
                    'id' => (int) $r['id'],
                    'publicId' => (string) $r['public_id'],
                    'ownerIsNull' => $isGlobal,
                    'languageCode' => $r['language_code'] !== null ? (string) $r['language_code'] : null,
                    'status' => (string) $r['status'],
                    'active' => ((int) $r['active']) === 1,
                    'isDeleted' => $r['deleted_at'] !== null,
                    'fullText' => ($isGlobal && $r['full_text'] !== null) ? (string) $r['full_text'] : null,
                ];
            }
        }
        return $result;
    }

    /**
     * @param list<int> $conceptIds
     * @return array<int, string>
     */
    private function loadFallbackSpanishTexts(array $conceptIds): array
    {
        if ($conceptIds === [] || !$this->tableExists('contents')) {
            return [];
        }
        $result = [];
        foreach (array_chunk(array_values($conceptIds), 200) as $chunk) {
            $ph = implode(',', array_fill(0, count($chunk), '?'));
            $stmt = $this->pdo->prepare(
                "SELECT concept_id, content_text
                 FROM contents
                 WHERE concept_id IN ({$ph}) AND language_code = 'es'
                 ORDER BY translation_index ASC, id ASC"
            );
            foreach ($chunk as $i => $cid) {
                $stmt->bindValue($i + 1, (int) $cid, PDO::PARAM_INT);
            }
            $stmt->execute();
            foreach ($stmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $r) {
                $cid = (int) $r['concept_id'];
                if (!isset($result[$cid])) {
                    $result[$cid] = (string) $r['content_text'];
                }
            }
        }
        return $result;
    }

    private function tableExists(string $table): bool
    {
        try {
            $this->pdo->query("SELECT 1 FROM {$table} LIMIT 0");
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    private function columnExists(string $table, string $column): bool
    {
        try {
            $this->pdo->query("SELECT {$column} FROM {$table} LIMIT 0");
            return true;
        } catch (\Throwable) {
            return false;
        }
    }
}

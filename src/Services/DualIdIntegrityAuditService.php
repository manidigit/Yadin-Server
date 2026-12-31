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

    public function __construct(private readonly PDO $pdo) {}

    /**
     * Runs the complete read-only dual-ID integrity audit.
     *
     * @return array<string, mixed>
     */
    public function run(): array
    {
        $relations = $this->auditConceptRelations();
        $translations = DualIdIntegrityTableHelper::auditTranslations($this->pdo);
        $otherTables = DualIdIntegrityTableHelper::auditOtherDualIdTables($this->pdo);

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
        $hasFullText = DualIdIntegrityTableHelper::columnExists($this->pdo, 'concepts', 'full_text');
        $hasLanguageCode = DualIdIntegrityTableHelper::columnExists($this->pdo, 'concepts', 'language_code');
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
        $conceptByPub = DualIdIntegrityTableHelper::loadConceptsByPublicIds(
            $this->pdo,
            array_keys($candidatePubIds),
            $hasFullText,
            $hasLanguageCode
        );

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
        $fallbackTexts = DualIdIntegrityTableHelper::loadFallbackSpanishTexts($this->pdo, array_keys($fallbackConceptIds));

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
                $affectedSeven[] = DualIdIntegrityTableHelper::buildAffectedSevenEntry(
                    $spec,
                    $rowsByRelPub,
                    $conceptByPub,
                    $fallbackTexts,
                    $directionSummary
                );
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
}

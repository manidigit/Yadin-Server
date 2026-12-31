<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

/**
 * Strictly read-only helper routines for DualIdIntegrityAuditService.
 * Contains zero mutating SQL statements.
 */
final class DualIdIntegrityTableHelper
{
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

    /**
     * @param array{relationPublicId: string, expectedSourcePublicId: string, expectedSourceWord: string, expectedTargetPublicId: string, expectedTargetWord: string} $spec
     * @param array<string, array<string, mixed>> $rowsByRelPub
     * @param array<string, array{id: int, publicId: string, ownerIsNull: bool, languageCode: ?string, status: string, active: bool, isDeleted: bool, fullText: ?string}> $conceptByPub
     * @param array<int, string> $fallbackTexts
     * @param array<string, int> $directionSummary
     * @return array<string, mixed>
     */
    public static function buildAffectedSevenEntry(
        array $spec,
        array $rowsByRelPub,
        array $conceptByPub,
        array $fallbackTexts,
        array &$directionSummary
    ): array {
        $relPubLower = strtolower($spec['relationPublicId']);
        $expSrcPub = strtolower($spec['expectedSourcePublicId']);
        $expTgtPub = strtolower($spec['expectedTargetPublicId']);
        $expSrcInfo = $conceptByPub[$expSrcPub] ?? null;
        $expTgtInfo = $conceptByPub[$expTgtPub] ?? null;
        $expSrcText = $expSrcInfo !== null ? ($expSrcInfo['fullText'] ?? ($fallbackTexts[$expSrcInfo['id']] ?? null)) : null;
        $expTgtText = $expTgtInfo !== null ? ($expTgtInfo['fullText'] ?? ($fallbackTexts[$expTgtInfo['id']] ?? null)) : null;

        if (!isset($rowsByRelPub[$relPubLower])) {
            $directionSummary['missingRelationRow']++;
            return [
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

        return [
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

    /**
     * @return array<string, mixed>
     */
    public static function auditTranslations(PDO $pdo): array
    {
        if (!self::tableExists($pdo, 'translations')) {
            return ['present' => false, 'counts' => [], 'sampleMismatches' => []];
        }

        $hasLang = self::columnExists($pdo, 'concepts', 'language_code');
        $esLangExpr = $hasLang ? 'es_c.language_code' : 'NULL';
        $faLangExpr = $hasLang ? 'fa_c.language_code' : 'NULL';

        $stmt = $pdo->query(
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
    public static function auditOtherDualIdTables(PDO $pdo): array
    {
        $results = [];
        foreach (self::OTHER_DUAL_ID_SPECS as $spec) {
            if (!self::tableExists($pdo, $spec['table']) || !self::tableExists($pdo, $spec['refTable'])) {
                $results[] = [
                    'check' => $spec['label'],
                    'present' => false,
                ];
                continue;
            }
            if (!self::columnExists($pdo, $spec['table'], $spec['fkCol']) || !self::columnExists($pdo, $spec['table'], $spec['pubCol'])) {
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
            $row = $pdo->query($sql)->fetch(PDO::FETCH_ASSOC) ?: [];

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
    public static function loadConceptsByPublicIds(PDO $pdo, array $publicIds, bool $hasFullText, bool $hasLanguageCode): array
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
            $stmt = $pdo->prepare(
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
    public static function loadFallbackSpanishTexts(PDO $pdo, array $conceptIds): array
    {
        if ($conceptIds === [] || !self::tableExists($pdo, 'contents')) {
            return [];
        }
        $result = [];
        foreach (array_chunk(array_values($conceptIds), 200) as $chunk) {
            $ph = implode(',', array_fill(0, count($chunk), '?'));
            $stmt = $pdo->prepare(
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

    public static function tableExists(PDO $pdo, string $table): bool
    {
        try {
            $pdo->query("SELECT 1 FROM {$table} LIMIT 0");
            return true;
        } catch (\Throwable) {
            return false;
        }
    }

    public static function columnExists(PDO $pdo, string $table, string $column): bool
    {
        try {
            $pdo->query("SELECT {$column} FROM {$table} LIMIT 0");
            return true;
        } catch (\Throwable) {
            return false;
        }
    }
}

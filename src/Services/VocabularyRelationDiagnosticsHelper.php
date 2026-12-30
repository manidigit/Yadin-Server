<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;

/**
 * Extracted global relation pagination, read-only branch probe, and relation breakdown diagnostics
 * for VocabularyQueryService without any behavior change.
 */
final class VocabularyRelationDiagnosticsHelper
{
    /**
     * @return array<string, mixed>
     */
    public static function getGlobalRelations(
        PDO $pdo,
        int $cursor,
        int $limit,
        ?string $conceptId = null,
        string $languageCode = VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        $latestRev = (int) ($pdo->query('SELECT COALESCE(MAX(revision_number), 0) FROM vocabulary_revisions')->fetchColumn() ?: 0);

        $contract = VocabularyQueryService::buildRelationValidityClause(
            VocabularyQueryService::RELATION_SCOPE_GLOBAL,
            null,
            $languageCode,
            'r',
            'sc',
            'tc'
        );
        $hasConceptFilter = $conceptId !== null && trim($conceptId) !== '';
        $where = "WHERE {$contract['where']} AND r.id > ?";
        if ($hasConceptFilter) {
            $where .= ' AND (r.source_concept_public_id = ? OR (r.target_concept_public_id = ? AND r.is_bidirectional = 1))';
        }

        $stmt = $pdo->prepare(
            "SELECT r.id, r.public_id, r.source_concept_public_id, r.target_concept_public_id,
                    r.relation_type, r.is_bidirectional, r.confidence, r.source, r.note
             FROM concept_relations r
             {$contract['joins']}
             {$where}
             ORDER BY r.id ASC
             LIMIT ?"
        );
        $offset = 0;
        self::bindTypedParams($stmt, $contract['params'], $offset);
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
     * @return array<string, mixed>
     */
    public static function probeRelationsForCursor(
        PDO $pdo,
        int $cursor,
        int $limit,
        string $languageCode = VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE
    ): array {
        $driver = 'unknown';
        try {
            $driver = (string) $pdo->getAttribute(PDO::ATTR_DRIVER_NAME);
        } catch (\Throwable) {
            $driver = 'unknown';
        }
        $emulatePrepares = null;
        if ($driver === 'mysql') {
            try {
                $emulatePrepares = (bool) $pdo->getAttribute(PDO::ATTR_EMULATE_PREPARES);
            } catch (\Throwable) {
                $emulatePrepares = null;
            }
        }

        $normalizedLang = strtolower(trim($languageCode));
        $cStmt = $pdo->prepare(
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
                $colRows = $pdo->query('SHOW COLUMNS FROM concept_relations')->fetchAll(PDO::FETCH_ASSOC) ?: [];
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
                $varRows = $pdo->query(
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

        $contract = VocabularyQueryService::buildRelationValidityClause(
            VocabularyQueryService::RELATION_SCOPE_GLOBAL,
            null,
            $normalizedLang,
            'r',
            'sc',
            'tc'
        );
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
                        $exStmt = $pdo->prepare('EXPLAIN ' . $sql);
                        self::bindIntList($exStmt, $ids);
                        self::bindTypedParams($exStmt, $contract['params'], count($ids));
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
                        $exStmt = $pdo->prepare('EXPLAIN QUERY PLAN ' . $sql);
                        self::bindIntList($exStmt, $ids);
                        self::bindTypedParams($exStmt, $contract['params'], count($ids));
                        $exStmt->execute();
                        foreach ($exStmt->fetchAll(PDO::FETCH_ASSOC) ?: [] as $er) {
                            $explain[] = ['detail' => (string) ($er['detail'] ?? '')];
                        }
                    } catch (\Throwable $exErr) {
                        $explain[] = ['error' => $exErr::class . ': ' . substr($exErr->getMessage(), 0, 180)];
                    }
                }

                $stmt = $pdo->prepare($sql);
                self::bindIntList($stmt, $ids);
                self::bindTypedParams($stmt, $contract['params'], count($ids));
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
     * @return array<string, mixed>
     */
    public static function auditGlobalRelationsBreakdown(
        PDO $pdo,
        string $languageCode = VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE
    ): array {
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

        $stmt = $pdo->query(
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
            'dualIdIntegrity' => (new DualIdIntegrityAuditService($pdo))->summarizeConceptRelations(),
        ];
    }

    /**
     * @param list<int> $ids
     */
    private static function bindIntList(\PDOStatement $stmt, array $ids): void
    {
        foreach (array_values($ids) as $idx => $id) {
            $stmt->bindValue($idx + 1, (int) $id, PDO::PARAM_INT);
        }
    }

    /**
     * @param list<array{value: int|string, type: int}> $params
     */
    private static function bindTypedParams(\PDOStatement $stmt, array $params, int $offset): void
    {
        foreach (array_values($params) as $idx => $param) {
            $stmt->bindValue($offset + $idx + 1, $param['value'], $param['type']);
        }
    }
}

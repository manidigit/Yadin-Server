<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';
require_once dirname(__DIR__) . '/database/MigrationRunner.php';

use Yadin\Database\MigrationRunner;
use Yadin\Services\DualIdIntegrityAuditService;
use Yadin\Services\VocabularyQueryService;

$port = (int) getenv('DB_PORT');
if (!$port) {
    throw new RuntimeException('DB_PORT environment variable is missing for MariaDB snapshot relations test.');
}

function assertRelSame(mixed $expected, mixed $actual, string $label): void
{
    if ($expected !== $actual) {
        throw new RuntimeException(sprintf(
            'Assertion failed for %s: expected %s, got %s',
            $label,
            json_encode($expected, JSON_UNESCAPED_UNICODE),
            json_encode($actual, JSON_UNESCAPED_UNICODE)
        ));
    }
}

$root = new PDO(
    "mysql:host=127.0.0.1;port=$port;charset=utf8mb4",
    'root',
    'fixture-only',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$dbName = 'yadin_snapshot_relations_test';
$root->exec("DROP DATABASE IF EXISTS {$dbName}");
$root->exec("CREATE DATABASE {$dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

try {
    // Match production Connection.php attributes exactly (native prepared statements!).
    $db = new PDO(
        "mysql:host=127.0.0.1;port=$port;dbname={$dbName};charset=utf8mb4",
        'root',
        'fixture-only',
        [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_PERSISTENT => false,
        ]
    );

    assertRelSame(false, (bool) $db->getAttribute(PDO::ATTR_EMULATE_PREPARES), 'emulatePrepares must be false');

    $runner = new MigrationRunner($db, dirname(__DIR__) . '/database/migrations');
    $applied = $runner->migratePending();
    if (!in_array('005_concept_relations_and_focus_pool.sql', $applied, true)
        || !in_array('021_bilingual_concepts_and_translations.sql', $applied, true)
    ) {
        throw new RuntimeException('Expected migrations 005 and 021 to apply cleanly.');
    }

    // Seed users 1 and 2 for personal ownership isolation checks
    $db->exec("
        INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
        VALUES
            (1, '10000000-0000-4000-8000-000000000001', 'rel_u1', 'rel_u1@example.com', 'x', 'Rel U1', 'member', 'active'),
            (2, '10000000-0000-4000-8000-000000000002', 'rel_u2', 'rel_u2@example.com', 'x', 'Rel U2', 'member', 'active')
    ");

    // Seed global valid ES (1..4), personal ES (10..11), invalid ES endpoints (20..22),
    // and valid global FA concepts (30..31) for language-independence testing.
    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (1,  '20000000-0000-4000-8000-000000000001', NULL, 'es', 'uno',      'WORD',  'published', 1, NULL),
            (2,  '20000000-0000-4000-8000-000000000002', NULL, 'es', 'dos',      'WORD',  'published', 1, NULL),
            (3,  '20000000-0000-4000-8000-000000000003', NULL, 'es', 'tres',     'WORD',  'published', 1, NULL),
            (4,  '20000000-0000-4000-8000-000000000004', NULL, 'es', 'cuatro',   'WORD',  'published', 1, NULL),
            (10, '20000000-0000-4000-8000-000000000010', 1,    'es', 'mio_a',    'WORD',  'published', 1, NULL),
            (11, '20000000-0000-4000-8000-000000000011', 1,    'es', 'mio_b',    'WORD',  'published', 1, NULL),
            (12, '20000000-0000-4000-8000-000000000012', 2,    'es', 'suyo_c',   'WORD',  'published', 1, NULL),
            (20, '20000000-0000-4000-8000-000000000020', NULL, 'es', 'inactivo', 'WORD',  'published', 0, NULL),
            (21, '20000000-0000-4000-8000-000000000021', NULL, 'es', 'borrador', 'WORD',  'draft',     1, NULL),
            (22, '20000000-0000-4000-8000-000000000022', NULL, 'es', 'borrado',  'WORD',  'published', 1, '2026-12-19 00:00:00'),
            (30, '20000000-0000-4000-8000-000000000030', NULL, 'fa', 'یک',       'WORD',  'published', 1, NULL),
            (31, '20000000-0000-4000-8000-000000000031', NULL, 'fa', 'دو',       'WORD',  'published', 1, NULL)
    ");

    $db->exec("
        INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, published_at)
        VALUES (1, 'fixture-v1', 4, '2026-12-21 00:00:00')
    ");

    // Seed relations:
    // Canonical valid ES global (4 total):
    //   101: 1 -> 3 directed (DERIVED_FROM, bi=0)
    //   102: 1 <-> 2 bidirectional (SYNONYM, bi=1)
    //   103: 4 <-> 1 bidirectional (RELATED_TO, bi=1)
    //   104: 2 <-> 2 self-loop bidirectional (RELATED_TO, bi=1)
    // Excluded everywhere:
    //   105: 1 -> 2 soft-deleted
    // Personal-only (user 1):
    //   106: 10 <-> 11 personal bidirectional (owner=1)
    //   111: 1 <-> 10 personal relation linking global concept 1 to personal concept 10 (owner=1)
    // Invalid global ES endpoints (must be excluded from ES manifest/snapshot/relations & counted in audit):
    //   107: 1 <-> 20 inactive endpoint (active=0)
    //   108: 1 <-> 21 draft endpoint (status='draft', active=1 — leaked by legacy manifest & snapshot!)
    //   109: 1 <-> 22 soft-deleted endpoint (deleted_at!=NULL, active=1, status='published' — leaked by legacy manifest & snapshot!)
    //   110: 1 <-> 30 wrong-language endpoint (fa, active=1, status='published' — leaked by legacy manifest & snapshot!)
    //   112: 1 <-> 10 global rel pointing to personal endpoint 10 (owner=NULL, target owner=1)
    // Canonical valid FA global (1 total — proves language independence!):
    //   113: 30 <-> 31 FA-to-FA global bidirectional
    $db->exec("
        INSERT INTO concept_relations (
            id, public_id, owner_user_id,
            source_concept_id, source_concept_public_id,
            target_concept_id, target_concept_public_id,
            relation_type, is_bidirectional, confidence, source, note, deleted_at
        ) VALUES
            (101, '50000000-0000-4000-8000-000000000101', NULL, 1,  '20000000-0000-4000-8000-000000000001', 3,  '20000000-0000-4000-8000-000000000003', 'DERIVED_FROM', 0, 0.9, 'SEED', 'dir',      NULL),
            (102, '50000000-0000-4000-8000-000000000102', NULL, 1,  '20000000-0000-4000-8000-000000000001', 2,  '20000000-0000-4000-8000-000000000002', 'SYNONYM',      1, 1.0, 'SEED', 'bi',       NULL),
            (103, '50000000-0000-4000-8000-000000000103', NULL, 4,  '20000000-0000-4000-8000-000000000004', 1,  '20000000-0000-4000-8000-000000000001', 'RELATED_TO',   1, 0.8, 'SEED', 'tgt',      NULL),
            (104, '50000000-0000-4000-8000-000000000104', NULL, 2,  '20000000-0000-4000-8000-000000000002', 2,  '20000000-0000-4000-8000-000000000002', 'RELATED_TO',   1, 0.7, 'SEED', 'self',     NULL),
            (105, '50000000-0000-4000-8000-000000000105', NULL, 1,  '20000000-0000-4000-8000-000000000001', 2,  '20000000-0000-4000-8000-000000000002', 'CONTRAST',     1, 0.5, 'SEED', 'del',      '2026-12-20 00:00:00'),
            (106, '50000000-0000-4000-8000-000000000106', 1,    10, '20000000-0000-4000-8000-000000000010', 11, '20000000-0000-4000-8000-000000000011', 'SYNONYM',      1, 1.0, 'USER', 'pers',     NULL),
            (107, '50000000-0000-4000-8000-000000000107', NULL, 1,  '20000000-0000-4000-8000-000000000001', 20, '20000000-0000-4000-8000-000000000020', 'RELATED_TO',   1, 0.6, 'SEED', 'inactive', NULL),
            (108, '50000000-0000-4000-8000-000000000108', NULL, 1,  '20000000-0000-4000-8000-000000000001', 21, '20000000-0000-4000-8000-000000000021', 'RELATED_TO',   1, 0.6, 'SEED', 'draft',    NULL),
            (109, '50000000-0000-4000-8000-000000000109', NULL, 1,  '20000000-0000-4000-8000-000000000001', 22, '20000000-0000-4000-8000-000000000022', 'RELATED_TO',   1, 0.6, 'SEED', 'softdel',  NULL),
            (110, '50000000-0000-4000-8000-000000000110', NULL, 1,  '20000000-0000-4000-8000-000000000001', 30, '20000000-0000-4000-8000-000000000030', 'RELATED_TO',   1, 0.6, 'SEED', 'wronglng', NULL),
            (111, '50000000-0000-4000-8000-000000000111', 1,    1,  '20000000-0000-4000-8000-000000000001', 10, '20000000-0000-4000-8000-000000000010', 'RELATED_TO',   1, 1.0, 'USER', 'pers_glb', NULL),
            (112, '50000000-0000-4000-8000-000000000112', NULL, 1,  '20000000-0000-4000-8000-000000000001', 10, '20000000-0000-4000-8000-000000000010', 'RELATED_TO',   1, 0.5, 'SEED', 'glb_pers', NULL),
            (113, '50000000-0000-4000-8000-000000000113', NULL, 30, '20000000-0000-4000-8000-000000000030', 31, '20000000-0000-4000-8000-000000000031', 'SYNONYM',      1, 1.0, 'SEED', 'fa_pair',  NULL),
            (114, '50000000-0000-4000-8000-000000000114', 2,    12, '20000000-0000-4000-8000-000000000012', 12, '20000000-0000-4000-8000-000000000012', 'RELATED_TO',   1, 1.0, 'USER', 'u2_pers',  NULL),
            (115, '50000000-0000-4000-8000-000000000115', 1,    10, '20000000-0000-4000-8000-000000000010', 12, '20000000-0000-4000-8000-000000000012', 'RELATED_TO',   1, 0.5, 'USER', 'cross_usr',NULL)
    ");

    $svc = new VocabularyQueryService($db);

    // 1. Canonical contract agreement across Manifest, Snapshot, and /vocabulary/relations for ES
    $manifestEs = $svc->getManifest('es');
    $globalRelsEs = $svc->getGlobalRelations(0, 500, null, 'es');
    assertRelSame(4, $manifestEs['conceptCount'], 'manifest(es) conceptCount');
    assertRelSame(4, $manifestEs['relationsCount'], 'manifest(es) relationsCount');
    assertRelSame(4, count($globalRelsEs['items']), 'getGlobalRelations(es) count');

    $diag0 = [];
    $snap0 = $svc->getSnapshot(0, 1, $diag0, 'es');
    assertRelSame(1, count($snap0['items']), 'snapshot(0,1) item count');
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000101',
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000103',
        ],
        array_column($snap0['items'][0]['relations'], 'id'),
        'snapshot(0,1) concept 1 strictly canonical ordered relations'
    );
    assertRelSame(
        '20000000-0000-4000-8000-000000000004',
        $snap0['items'][0]['relations'][2]['sourceConceptId'],
        'relation 103 sourceConceptId preserved'
    );
    assertRelSame(
        '20000000-0000-4000-8000-000000000001',
        $snap0['items'][0]['relations'][2]['targetConceptId'],
        'relation 103 targetConceptId preserved'
    );

    $diag1 = [];
    $snap1 = $svc->getSnapshot(1, 1, $diag1, 'es');
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000104',
        ],
        array_column($snap1['items'][0]['relations'], 'id'),
        'snapshot(1,1) concept 2 relations'
    );

    $diagAll = [];
    $snapAll = $svc->getSnapshot(0, 500, $diagAll, 'es');
    assertRelSame(4, count($snapAll['items']), 'snapshot(0,500) item count');
    $uniqueSnapRelIds = [];
    $byId = [];
    foreach ($snapAll['items'] as $it) {
        $byId[$it['id']] = array_column($it['relations'], 'id');
        foreach ($it['relations'] as $r) {
            $uniqueSnapRelIds[$r['id']] = true;
        }
    }
    ksort($uniqueSnapRelIds);
    $endpointRelIds = array_column($globalRelsEs['items'], 'id');
    sort($endpointRelIds);
    assertRelSame(4, count($uniqueSnapRelIds), 'unique snapshot ES relation count == 4');
    assertRelSame($endpointRelIds, array_keys($uniqueSnapRelIds), 'snapshot & relations endpoint exact set equality');
    assertRelSame([], $byId['20000000-0000-4000-8000-000000000003'], 'concept 3 excludes directed incoming');
    assertRelSame(['50000000-0000-4000-8000-000000000103'], $byId['20000000-0000-4000-8000-000000000004'], 'concept 4 exact');

    $diagEmpty = [];
    $snapEmpty = $svc->getSnapshot(5000, 1, $diagEmpty, 'es');
    assertRelSame([], $snapEmpty['items'], 'snapshot(5000,1) empty');

    // 2. Language independence: FA catalog reuses the exact same contract cleanly
    $manifestFa = $svc->getManifest('fa');
    assertRelSame(1, $manifestFa['relationsCount'], 'manifest(fa) relationsCount == 1 (113 only)');
    $diagFa = [];
    $snapFa = $svc->getSnapshot(0, 50, $diagFa, 'fa');
    assertRelSame(2, count($snapFa['items']), 'snapshot(fa) concept count');
    assertRelSame(['50000000-0000-4000-8000-000000000113'], array_column($snapFa['items'][0]['relations'], 'id'), 'FA concept 30 sees only FA relation 113');
    assertRelSame(['50000000-0000-4000-8000-000000000113'], array_column($snapFa['items'][1]['relations'], 'id'), 'FA concept 31 sees only FA relation 113');

    // 3. Personal scope isolation:
    //    - user 1 sees 106 & 111 on concept 10 (must strictly reject unowned mixed relation 112 & cross-user 115)
    //    - user 2 sees only own 114 on concept 12 (never 106, 111, 112, or 115)
    //    - global scope sees neither personal relation nor mixed relation 112 (and row 112 stays untouched in DB)
    assertRelSame(1, (int) $db->query('SELECT COUNT(*) FROM concept_relations WHERE id = 112')->fetchColumn(), 'row 112 remains physically stored');
    $pRows = $db->query(
        "SELECT c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                NULL AS primary_category_public_id
         FROM concepts c
         WHERE c.id IN (10, 11, 12)
         ORDER BY c.id ASC"
    )->fetchAll(PDO::FETCH_ASSOC);
    $nullDiag = null;
    $pUser1 = $svc->hydrateConcepts($pRows, $nullDiag, VocabularyQueryService::RELATION_SCOPE_PERSONAL, 1, null);
    assertRelSame(
        ['50000000-0000-4000-8000-000000000106', '50000000-0000-4000-8000-000000000111'],
        array_column($pUser1[0]['relations'], 'id'),
        'user 1 personal concept 10 sees own relations 106 and 111'
    );
    assertRelSame(
        ['50000000-0000-4000-8000-000000000106'],
        array_column($pUser1[1]['relations'], 'id'),
        'user 1 personal concept 11 sees own relation 106'
    );
    assertRelSame([], $pUser1[2]['relations'], 'user 1 cannot see user 2 relations or cross-user relation 115 on concept 12');

    $pUser2 = $svc->hydrateConcepts($pRows, $nullDiag, VocabularyQueryService::RELATION_SCOPE_PERSONAL, 2, null);
    assertRelSame([], $pUser2[0]['relations'], 'user 2 cannot see user 1 personal relations on concept 10');
    assertRelSame([], $pUser2[1]['relations'], 'user 2 cannot see user 1 personal relations on concept 11');
    assertRelSame(
        ['50000000-0000-4000-8000-000000000114'],
        array_column($pUser2[2]['relations'], 'id'),
        'user 2 sees only own relation 114 on concept 12 (rejects cross-user 115)'
    );

    // User 1 hydrating global concept 1 in personal scope ('es') sees canonical global (101,102,103) + own personal-to-global (111), NOT unowned mixed 112
    $g1Rows = $db->query(
        "SELECT c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                NULL AS primary_category_public_id
         FROM concepts c
         WHERE c.id = 1"
    )->fetchAll(PDO::FETCH_ASSOC);
    $g1User1 = $svc->hydrateConcepts($g1Rows, $nullDiag, VocabularyQueryService::RELATION_SCOPE_PERSONAL, 1, 'es');
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000101',
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000103',
            '50000000-0000-4000-8000-000000000111',
        ],
        array_column($g1User1[0]['relations'], 'id'),
        'user 1 personal scope on global concept 1 includes 111 and excludes unowned mixed 112'
    );

    $pGlobal = $svc->hydrateConcepts($pRows, $nullDiag, VocabularyQueryService::RELATION_SCOPE_GLOBAL, null, null);
    assertRelSame([], $pGlobal[0]['relations'], 'global scope hides personal concept 10 relations');
    assertRelSame([], $pGlobal[2]['relations'], 'global scope hides personal concept 12 relations');

    // 4. Read-only discrepancy audit breakdown matches seeded invalid relations exactly
    $audit = $svc->auditGlobalRelationsBreakdown('es');
    assertRelSame(true, $audit['ok'], 'auditGlobalRelationsBreakdown ok');
    assertRelSame(true, $audit['readOnly'], 'auditGlobalRelationsBreakdown readOnly');
    assertRelSame(4, $audit['counts']['canonicalValidCount'], 'audit canonicalValidCount');
    // Legacy manifest (owner NULL + active=1, without language filter): 4 canonical + 108(draft) + 109(softdel) + 110(1<->30 fa) + 113(30<->31 fa_pair) = 8
    assertRelSame(8, $audit['counts']['manifestLegacyActiveOnlyCount'], 'audit manifestLegacyActiveOnlyCount');
    // Legacy unfiltered snapshot (canonical ES source or bi-target): 4 canonical + 107(inactive) + 108(draft) + 109(softdel) + 110(fa) + 111(pers_glb) + 112(glb_pers) = 10
    assertRelSame(10, $audit['counts']['snapshotLegacyUnfilteredCount'], 'audit snapshotLegacyUnfilteredCount');
    // Net discrepancy: +3 in snapshot only (107,111,112) minus 1 in manifest only (113) = 2
    assertRelSame(2, $audit['counts']['legacySnapshotMinusManifest'], 'audit legacySnapshotMinusManifest');
    assertRelSame(7, $audit['counts']['relationsWithAnyInvalidEndpoint'], 'audit relationsWithAnyInvalidEndpoint (107..113)');
    assertRelSame(1, $audit['reasons']['relationOwnerNotNull'], 'audit reason relationOwnerNotNull (111)');
    assertRelSame(2, $audit['reasons']['endpointOwnerNotNull'], 'audit reason endpointOwnerNotNull (111,112)');
    assertRelSame(1, $audit['reasons']['endpointInactive'], 'audit reason endpointInactive (107)');
    assertRelSame(1, $audit['reasons']['endpointNotPublished'], 'audit reason endpointNotPublished (108)');
    assertRelSame(1, $audit['reasons']['endpointSoftDeleted'], 'audit reason endpointSoftDeleted (109)');
    assertRelSame(2, $audit['reasons']['endpointWrongLanguage'], 'audit reason endpointWrongLanguage (110,113)');
    assertRelSame(6, $audit['distinctInvalidEndpointIdsCount'], 'audit distinctInvalidEndpointIdsCount (10,20,21,22,30,31)');

    assertRelSame(0, $audit['dualIdIntegrity']['counts']['anyMismatch'], 'clean seeded relations have zero dual-ID mismatches');

    // 5. Verify independent branch diagnostic probe with EXPLAIN on MariaDB
    $probe0 = $svc->probeRelationsForCursor(0, 1, 'es');
    assertRelSame(true, $probe0['ok'], 'probeRelations(0,1) ok');
    assertRelSame(false, $probe0['emulatePrepares'], 'probeRelations(0,1) emulatePrepares');
    assertRelSame(2, $probe0['branches']['source']['rowCount'], 'probeRelations(0,1) source rowCount (101, 102)');
    assertRelSame(1, $probe0['branches']['target']['rowCount'], 'probeRelations(0,1) target rowCount (103)');
    assertRelSame(3, $probe0['uniqueRelationCount'], 'probeRelations(0,1) uniqueRelationCount');

    $probeAll = $svc->probeRelationsForCursor(0, 100, 'es');
    assertRelSame(true, $probeAll['ok'], 'probeRelations(0,100) ok');
    assertRelSame(4, $probeAll['uniqueRelationCount'], 'probeRelations(0,100) uniqueRelationCount (101..104)');
    if (empty($probeAll['branches']['source']['explain']) || empty($probeAll['branches']['target']['explain'])) {
        throw new RuntimeException('Expected non-empty EXPLAIN output from MariaDB probe.');
    }

    // 6. Dual-ID integrity regression tests (reproducing migration 017 prefix-mismatch + direction drift + translations + vocabulary_changes)
    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (40, '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0', NULL, 'es', 'subió',    'WORD', 'published', 1, NULL),
            (41, 'c516c941-e578-49cc-bc4b-be10f296a365', NULL, 'es', 'Subir',    'WORD', 'published', 1, NULL),
            (42, 'd8a3ee25-4814-4102-8c08-e55bd160b333', NULL, 'es', 'dependen', 'WORD', 'published', 1, NULL),
            (43, 'e66c2bb4-d8eb-5150-b2f9-b3100116a395', NULL, 'es', 'depender', 'WORD', 'published', 1, NULL)
    ");

    // 0b0eb7c7: numeric direction OK (subió -> Subir), source public_id drifted to fabricated 017 UUID
    // af0e25d4: numeric direction REVERSED (depender -> dependen), BOTH public_ids drifted to fabricated 017 UUIDs
    $db->exec("
        INSERT INTO concept_relations (
            id, public_id, owner_user_id,
            source_concept_id, source_concept_public_id,
            target_concept_id, target_concept_public_id,
            relation_type, is_bidirectional, confidence, source, note, deleted_at
        ) VALUES
            (201, '0b0eb7c7-ff7d-435c-b013-34390bdaecaa', NULL, 40, '2ee77e0b-bf8a-5fd5-bc8e-48269925a198', 41, 'c516c941-e578-49cc-bc4b-be10f296a365', 'INFLECTED_FORM', 0, 0.95, 'SEED', 'subio->subir', NULL),
            (202, 'af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7', NULL, 43, 'd8a3ee25-6052-514b-b658-c5812420092a', 42, 'e66c2bb4-621a-5fb3-9e92-e174576d72b1', 'INFLECTED_FORM', 0, 0.95, 'SEED', 'reversed', NULL)
    ");

    // Seed a translations row with drifted es_public_id and fa_public_id
    $db->exec("
        INSERT INTO translations (
            id, public_id, owner_user_id, es_id, fa_id, es_public_id, fa_public_id, es_order, fa_order, source
        ) VALUES (
            1, '60000000-0000-4000-8000-000000000001', NULL, 1, 30,
            '20000000-0000-5000-8000-999999999991',
            '20000000-0000-5000-8000-999999999992',
            0, 0, 'SEED'
        )
    ");

    // Seed a vocabulary_changes row with drifted concept_public_id
    $revId = (int) $db->query('SELECT id FROM vocabulary_revisions WHERE revision_number = 1')->fetchColumn();
    $db->prepare("
        INSERT INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json)
        VALUES (?, 1, '20000000-0000-5000-8000-999999999999', 'upsert', NULL)
    ")->execute([$revId]);

    $storedBefore = $db->query("SELECT source_concept_public_id FROM concept_relations WHERE id = 201")->fetchColumn();
    $dualAudit = (new DualIdIntegrityAuditService($db))->run();
    $storedAfter = $db->query("SELECT source_concept_public_id FROM concept_relations WHERE id = 201")->fetchColumn();

    assertRelSame($storedBefore, $storedAfter, 'DualIdIntegrityAuditService must never mutate rows');
    assertRelSame(true, $dualAudit['ok'], 'dualAudit ok');
    assertRelSame(true, $dualAudit['readOnly'], 'dualAudit readOnly');
    assertRelSame(true, $dualAudit['noDataModified'], 'dualAudit noDataModified');
    assertRelSame(true, $dualAudit['hasAnyDualIdMismatch'], 'dualAudit detects mismatches');
    assertRelSame(2, $dualAudit['conceptRelations']['counts']['anyMismatch'], 'dualAudit concept_relations anyMismatch == 2');
    assertRelSame(2, $dualAudit['conceptRelations']['counts']['sourcePublicIdMismatch'], 'dualAudit sourcePublicIdMismatch == 2');
    assertRelSame(1, $dualAudit['conceptRelations']['counts']['targetPublicIdMismatch'], 'dualAudit targetPublicIdMismatch == 1');
    assertRelSame(1, $dualAudit['translations']['counts']['esPublicIdMismatch'], 'dualAudit translations esPublicIdMismatch == 1');
    assertRelSame(1, $dualAudit['translations']['counts']['faPublicIdMismatch'], 'dualAudit translations faPublicIdMismatch == 1');

    $byRelPub = [];
    foreach ($dualAudit['conceptRelations']['affectedSevenRelations'] as $ar) {
        $byRelPub[$ar['relationPublicId']] = $ar;
    }
    assertRelSame('DIRECTION_OK', $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['directionCheck']['status'], '0b0eb7c7 direction OK');
    assertRelSame('subió', $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['source']['realText'], '0b0eb7c7 real src text');
    assertRelSame('2ee77e0b-c7e1-4a20-a837-7a42e7522ca0', $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['source']['realPublicId'], '0b0eb7c7 real src public_id');
    assertRelSame('2ee77e0b-bf8a-5fd5-bc8e-48269925a198', $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['source']['storedPublicId'], '0b0eb7c7 stored src public_id');
    assertRelSame(false, $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['source']['storedExistsInConcepts'], '0b0eb7c7 stored src absent in concepts');
    assertRelSame(true, $byRelPub['0b0eb7c7-ff7d-435c-b013-34390bdaecaa']['target']['storedMatchesReal'], '0b0eb7c7 target matches real');

    assertRelSame('DIRECTION_REVERSED', $byRelPub['af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7']['directionCheck']['status'], 'af0e25d4 reversed direction caught');
    assertRelSame('depender', $byRelPub['af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7']['source']['realText'], 'af0e25d4 actual src text is depender');
    assertRelSame('dependen', $byRelPub['af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7']['target']['realText'], 'af0e25d4 actual tgt text is dependen');

    $vcCheck = null;
    foreach ($dualAudit['otherDualIdTables'] as $ot) {
        if ($ot['check'] === 'vocabulary_changes.concept') {
            $vcCheck = $ot;
            break;
        }
    }
    assertRelSame(1, $vcCheck['publicIdMismatch'] ?? null, 'vocabulary_changes dual-ID mismatch caught');

    $auditAfterDrift = $svc->auditGlobalRelationsBreakdown('es');
    assertRelSame(2, $auditAfterDrift['dualIdIntegrity']['counts']['anyMismatch'], 'relations-audit embeds dualIdIntegrity mismatch count');

    echo "MariaDB snapshot relations regression test passed (shared contract, language-independent ES/FA, personal isolation, discrepancy audit, 2-branch PARAM_INT & EXPLAIN, dual-ID integrity audit).\n";
} finally {
    $root->exec("DROP DATABASE IF EXISTS {$dbName}");
}

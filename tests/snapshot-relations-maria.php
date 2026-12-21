<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';
require_once dirname(__DIR__) . '/database/MigrationRunner.php';

use Yadin\Database\MigrationRunner;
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

    // Seed global ES concepts (1..4) and personal ES concepts (10..11)
    $db->exec("
        INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
        VALUES (1, '10000000-0000-4000-8000-000000000001', 'rel_u1', 'rel_u1@example.com', 'x', 'Rel U1', 'member', 'active')
    ");

    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (1,  '20000000-0000-4000-8000-000000000001', NULL, 'es', 'uno',      'WORD', 'published', 1, NULL),
            (2,  '20000000-0000-4000-8000-000000000002', NULL, 'es', 'dos',      'WORD', 'published', 1, NULL),
            (3,  '20000000-0000-4000-8000-000000000003', NULL, 'es', 'tres',     'WORD', 'published', 1, NULL),
            (4,  '20000000-0000-4000-8000-000000000004', NULL, 'es', 'cuatro',   'WORD', 'published', 1, NULL),
            (10, '20000000-0000-4000-8000-000000000010', 1,    'es', 'mio_a',    'WORD', 'published', 1, NULL),
            (11, '20000000-0000-4000-8000-000000000011', 1,    'es', 'mio_b',    'WORD', 'published', 1, NULL)
    ");

    $db->exec("
        INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, published_at)
        VALUES (1, 'fixture-v1', 4, '2026-12-21 00:00:00')
    ");

    // Seed relations with explicit ascending IDs:
    // 101: 1 -> 3 directed (is_bidirectional=0) — must attach to 1 ONLY, NOT 3
    // 102: 1 <-> 2 bidirectional (both in [1,2] batch) — must attach ONCE to 1 and ONCE to 2, preserving src=1 tgt=2
    // 103: 4 <-> 1 bidirectional (only target 1 in cursor=0&limit=1 batch) — must attach to 1
    // 104: 2 <-> 2 self-loop bidirectional — must attach ONCE to 2 (not duplicated!)
    // 105: 1 -> 2 soft-deleted — must be excluded everywhere
    // 106: 10 <-> 11 personal bidirectional — must be preserved when hydrateConcepts() is called for personal rows
    $db->exec("
        INSERT INTO concept_relations (
            id, public_id, owner_user_id,
            source_concept_id, source_concept_public_id,
            target_concept_id, target_concept_public_id,
            relation_type, is_bidirectional, confidence, source, note, deleted_at
        ) VALUES
            (101, '50000000-0000-4000-8000-000000000101', NULL, 1,  '20000000-0000-4000-8000-000000000001', 3,  '20000000-0000-4000-8000-000000000003', 'DERIVED_FROM', 0, 0.9, 'SEED', 'dir',   NULL),
            (102, '50000000-0000-4000-8000-000000000102', NULL, 1,  '20000000-0000-4000-8000-000000000001', 2,  '20000000-0000-4000-8000-000000000002', 'SYNONYM',      1, 1.0, 'SEED', 'bi',    NULL),
            (103, '50000000-0000-4000-8000-000000000103', NULL, 4,  '20000000-0000-4000-8000-000000000004', 1,  '20000000-0000-4000-8000-000000000001', 'RELATED_TO',   1, 0.8, 'SEED', 'tgt',   NULL),
            (104, '50000000-0000-4000-8000-000000000104', NULL, 2,  '20000000-0000-4000-8000-000000000002', 2,  '20000000-0000-4000-8000-000000000002', 'RELATED_TO',   1, 0.7, 'SEED', 'self',  NULL),
            (105, '50000000-0000-4000-8000-000000000105', NULL, 1,  '20000000-0000-4000-8000-000000000001', 2,  '20000000-0000-4000-8000-000000000002', 'CONTRAST',     1, 0.5, 'SEED', 'del',   '2026-12-20 00:00:00'),
            (106, '50000000-0000-4000-8000-000000000106', 1,    10, '20000000-0000-4000-8000-000000000010', 11, '20000000-0000-4000-8000-000000000011', 'SYNONYM',      1, 1.0, 'USER', 'pers',  NULL)
    ");

    $svc = new VocabularyQueryService($db);

    // 1. Reproduce exact live failing calls: cursor=0&limit=1, cursor=1&limit=1, cursor=0&limit=500, cursor=5000&limit=1
    $diag0 = [];
    $snap0 = $svc->getSnapshot(0, 1, $diag0);
    assertRelSame(1, count($snap0['items']), 'snapshot(0,1) item count');
    $c1RelIds = array_column($snap0['items'][0]['relations'], 'id');
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000101',
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000103',
        ],
        $c1RelIds,
        'snapshot(0,1) concept 1 ordered relations (src + bi tgt, no deleted)'
    );
    // Direction of relation 103 must remain 4 -> 1 (not swapped!)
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
    $snap1 = $svc->getSnapshot(1, 1, $diag1);
    assertRelSame(1, count($snap1['items']), 'snapshot(1,1) item count');
    $c2RelIds = array_column($snap1['items'][0]['relations'], 'id');
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000104',
        ],
        $c2RelIds,
        'snapshot(1,1) concept 2 relations (bi target + single self-loop, no deleted)'
    );

    $diagAll = [];
    $snapAll = $svc->getSnapshot(0, 500, $diagAll);
    assertRelSame(4, count($snapAll['items']), 'snapshot(0,500) item count');
    $byId = [];
    foreach ($snapAll['items'] as $it) {
        $byId[$it['id']] = array_column($it['relations'], 'id');
    }
    // Concept 3 only had incoming directed relation 101 -> must NOT receive it
    assertRelSame([], $byId['20000000-0000-4000-8000-000000000003'], 'concept 3 excludes directed incoming');
    // Concept 1 & 2 BOTH receive 102 once, in ascending id order
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000101',
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000103',
        ],
        $byId['20000000-0000-4000-8000-000000000001'],
        'snapshot(0,500) concept 1 exact ordered relations'
    );
    assertRelSame(
        [
            '50000000-0000-4000-8000-000000000102',
            '50000000-0000-4000-8000-000000000104',
        ],
        $byId['20000000-0000-4000-8000-000000000002'],
        'snapshot(0,500) concept 2 exact ordered relations'
    );
    assertRelSame(
        ['50000000-0000-4000-8000-000000000103'],
        $byId['20000000-0000-4000-8000-000000000004'],
        'snapshot(0,500) concept 4 exact ordered relations'
    );

    $snapEmpty = $svc->getSnapshot(5000, 1);
    assertRelSame([], $snapEmpty['items'], 'snapshot(5000,1) empty');

    // 2. Verify personal relations still hydrate (hydrateConcepts must NOT filter owner_user_id IS NULL)
    $pRows = $db->query(
        "SELECT c.id, c.public_id, c.entry_type, c.grammar_role, c.is_negative, c.primary_category_id, c.default_difficulty,
                c.priority_stage, c.active, c.version, c.client_created_at, c.client_updated_at, c.created_at, c.updated_at,
                NULL AS primary_category_public_id
         FROM concepts c
         WHERE c.id IN (10, 11)
         ORDER BY c.id ASC"
    )->fetchAll(PDO::FETCH_ASSOC);
    $pHydrated = $svc->hydrateConcepts($pRows);
    assertRelSame(['50000000-0000-4000-8000-000000000106'], array_column($pHydrated[0]['relations'], 'id'), 'personal concept 10 relation');
    assertRelSame(['50000000-0000-4000-8000-000000000106'], array_column($pHydrated[1]['relations'], 'id'), 'personal concept 11 relation');

    // 3. Verify independent branch diagnostic probe with EXPLAIN on MariaDB
    $probe0 = $svc->probeRelationsForCursor(0, 1);
    assertRelSame(true, $probe0['ok'], 'probeRelations(0,1) ok');
    assertRelSame(false, $probe0['emulatePrepares'], 'probeRelations(0,1) emulatePrepares');
    assertRelSame(2, $probe0['branches']['source']['rowCount'], 'probeRelations(0,1) source rowCount (101, 102)');
    assertRelSame(1, $probe0['branches']['target']['rowCount'], 'probeRelations(0,1) target rowCount (103)');
    assertRelSame(3, $probe0['uniqueRelationCount'], 'probeRelations(0,1) uniqueRelationCount');

    $probeAll = $svc->probeRelationsForCursor(0, 100);
    assertRelSame(true, $probeAll['ok'], 'probeRelations(0,100) ok');
    assertRelSame(4, $probeAll['uniqueRelationCount'], 'probeRelations(0,100) uniqueRelationCount (101,102,103,104)');
    if (empty($probeAll['branches']['source']['explain']) || empty($probeAll['branches']['target']['explain'])) {
        throw new RuntimeException('Expected non-empty EXPLAIN output from MariaDB probe.');
    }

    echo "MariaDB snapshot relations regression test passed (emulatePrepares=false, 2-branch PARAM_INT, dedupe & order verified).\n";
} finally {
    $root->exec("DROP DATABASE IF EXISTS {$dbName}");
}

<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';
require_once dirname(__DIR__) . '/database/MigrationRunner.php';

use Yadin\Database\MigrationRunner;

$port = (int) getenv('DB_PORT');
if (!$port) {
    throw new RuntimeException('DB_PORT environment variable is missing for MariaDB Stage 2B migration test.');
}

function assertStage2bSame(mixed $expected, mixed $actual, string $label): void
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

$dbName = 'yadin_stage2b_migration_test';
$root->exec("DROP DATABASE IF EXISTS {$dbName}");
$root->exec("CREATE DATABASE {$dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

try {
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

    $migrationsDir = dirname(__DIR__) . '/database/migrations';
    $runner = new MigrationRunner($db, $migrationsDir);
    $applied = $runner->migratePending();
    if (
        !in_array('023_fix_migration017_dual_id_relations.sql', $applied, true)
        || !in_array('024_stage2b_multilingual_learning_state.sql', $applied, true)
    ) {
        throw new RuntimeException('Expected migrations 023 and 024 to apply cleanly.');
    }

    // -------------------------------------------------------------------------
    // PART A: Migration 023 — 7 dual-ID INFLECTED_FORM relations + prometen flip
    // -------------------------------------------------------------------------
    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (101, '2ee77e0b-c7e1-4a20-a837-7a42e7522ca0', NULL, 'es', 'subió',      'WORD', 'published', 1, NULL),
            (102, 'c516c941-e578-49cc-bc4b-be10f296a365', NULL, 'es', 'Subir',      'WORD', 'published', 1, NULL),
            (103, 'd8a3ee25-4814-4102-8c08-e55bd160b333', NULL, 'es', 'dependen',   'WORD', 'published', 1, NULL),
            (104, 'e66c2bb4-d8eb-5150-b2f9-b3100116a395', NULL, 'es', 'depender',   'WORD', 'published', 1, NULL),
            (105, '44895497-0513-470b-b5f5-a5f7d3028014', NULL, 'es', 'indican',    'WORD', 'published', 1, NULL),
            (106, 'b1388f06-f358-5abd-acc2-d98eef259b3e', NULL, 'es', 'indicar',    'WORD', 'published', 1, NULL),
            (107, '78442270-f750-48da-befc-0bd4b89e4816', NULL, 'es', 'participan', 'WORD', 'published', 1, NULL),
            (108, '9d087181-73a4-5b43-9a87-658955043b43', NULL, 'es', 'participar', 'WORD', 'published', 1, NULL),
            (109, '7c0f137d-74d6-40de-9392-24c99df9b1d3', NULL, 'es', 'prometen',   'WORD', 'published', 1, NULL),
            (110, '163333f1-3218-5c32-b911-64ffaf7cd9a2', NULL, 'es', 'Prometer',   'WORD', 'published', 1, NULL),
            (111, '0bf89355-94cc-41eb-920e-091bf054e501', NULL, 'es', 'gustan',     'WORD', 'published', 1, NULL),
            (112, 'e488edb6-4c0b-4e10-936d-de985079be3e', NULL, 'es', 'Gustar',     'WORD', 'published', 1, NULL),
            (113, '18943996-57dd-4ba2-8da6-cc5585743443', NULL, 'es', 'Quitan',     'WORD', 'published', 1, NULL),
            (114, 'b27fbdf0-1089-5417-9b12-94503b06619e', NULL, 'es', 'quitar',     'WORD', 'published', 1, NULL)
    ");

    $db->exec("
        INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, published_at)
        VALUES (144, 'fixture-base-144', 14, '2026-12-21 00:00:00')
    ");

    // Seed all 7 broken migration-017 rows with stale/wrong UUIDs and reversed Prometer->prometen direction.
    $db->exec("
        INSERT INTO concept_relations (
            public_id, owner_user_id,
            source_concept_id, source_concept_public_id,
            target_concept_id, target_concept_public_id,
            relation_type, is_bidirectional, confidence, source, note, version
        ) VALUES
            ('0b0eb7c7-ff7d-435c-b013-34390bdaecaa', NULL, 101, '2ee77e0b-bf8a-5fd5-bc8e-48269925a198', 102, 'c516c941-0000-4000-8000-000000000002', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1),
            ('af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7', NULL, 103, 'd8a3ee25-0000-4000-8000-000000000003', 104, 'e66c2bb4-0000-4000-8000-000000000004', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1),
            ('c71ed12c-bf08-412f-a37f-6ab227c10207', NULL, 105, '44895497-0000-4000-8000-000000000005', 106, 'b1388f06-0000-4000-8000-000000000006', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1),
            ('61d7bd9c-7691-4e2d-ab47-62f1bfd5c872', NULL, 107, '78442270-0000-4000-8000-000000000007', 108, '9d087181-0000-4000-8000-000000000008', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1),
            ('e3c3747e-fd85-49f5-af4b-9a01db115a46', NULL, 110, '163333f1-0000-4000-8000-000000000010', 109, '7c0f137d-0000-4000-8000-000000000009', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017_rev', 1),
            ('3fcea680-8976-48ea-bc76-10edcc58970a', NULL, 111, '0bf89355-0000-4000-8000-000000000011', 112, 'e488edb6-0000-4000-8000-000000000012', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1),
            ('7530540d-c40d-479c-978e-54cbc82fef40', NULL, 113, '18943996-0000-4000-8000-000000000013', 114, 'b27fbdf0-0000-4000-8000-000000000014', 'INFLECTED_FORM', 0, 1.0, 'SEED', 'm017', 1)
    ");

    $execSqlFile = static function (PDO $pdo, string $file): void {
        $raw = (string) file_get_contents($file);
        foreach (MigrationRunner::splitSqlStatements($raw) as $statement) {
            $pdo->exec($statement);
        }
    };

    $sql023 = $migrationsDir . '/023_fix_migration017_dual_id_relations.sql';
    $execSqlFile($db, $sql023);

    $mismatchCount = (int) $db->query("
        SELECT COUNT(*)
        FROM concept_relations r
        JOIN concepts cs ON cs.id = r.source_concept_id
        JOIN concepts ct ON ct.id = r.target_concept_id
        WHERE LOWER(r.source_concept_public_id) <> LOWER(cs.public_id)
           OR LOWER(r.target_concept_public_id) <> LOWER(ct.public_id)
    ")->fetchColumn();
    assertStage2bSame(0, $mismatchCount, 'zero dual-ID mismatches after migration 023');

    $prometenRow = $db->query("
        SELECT source_concept_id, target_concept_id, source_concept_public_id, target_concept_public_id, is_bidirectional, version
        FROM concept_relations
        WHERE public_id = 'e3c3747e-fd85-49f5-af4b-9a01db115a46'
    ")->fetch();
    assertStage2bSame(109, (int) $prometenRow['source_concept_id'], 'prometen must be source_concept_id');
    assertStage2bSame(110, (int) $prometenRow['target_concept_id'], 'Prometer must be target_concept_id');
    assertStage2bSame('7c0f137d-74d6-40de-9392-24c99df9b1d3', $prometenRow['source_concept_public_id'], 'prometen public_id synced');
    assertStage2bSame('163333f1-3218-5c32-b911-64ffaf7cd9a2', $prometenRow['target_concept_public_id'], 'Prometer public_id synced');
    assertStage2bSame(0, (int) $prometenRow['is_bidirectional'], 'prometen -> Prometer stays directed');
    assertStage2bSame(2, (int) $prometenRow['version'], 'version incremented once');

    $revCountAfterFirst = (int) $db->query("
        SELECT COUNT(*) FROM vocabulary_revisions WHERE seed_version = 'fix_023_dual_id_relations'
    ")->fetchColumn();
    assertStage2bSame(1, $revCountAfterFirst, 'exactly one fix_023_dual_id_relations revision created');

    $changesCount = (int) $db->query("
        SELECT COUNT(*)
        FROM vocabulary_changes vc
        JOIN vocabulary_revisions vr ON vr.id = vc.revision_id
        WHERE vr.seed_version = 'fix_023_dual_id_relations'
    ")->fetchColumn();
    assertStage2bSame(14, $changesCount, 'all 14 touched concepts logged in vocabulary_changes');

    // Idempotent re-run of 023 must NOT bump version or create a duplicate revision.
    $execSqlFile($db, $sql023);
    $revCountAfterRerun = (int) $db->query("
        SELECT COUNT(*) FROM vocabulary_revisions WHERE seed_version = 'fix_023_dual_id_relations'
    ")->fetchColumn();
    assertStage2bSame(1, $revCountAfterRerun, 're-running 023 keeps single revision');
    $versionAfterRerun = (int) $db->query("
        SELECT version FROM concept_relations WHERE public_id = 'e3c3747e-fd85-49f5-af4b-9a01db115a46'
    ")->fetchColumn();
    assertStage2bSame(2, $versionAfterRerun, 're-running 023 does not double-bump version');

    // -------------------------------------------------------------------------
    // PART B: Migration 024 — prompt_entry_id key, reconciliation & protection
    // -------------------------------------------------------------------------
    $db->exec("
        INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
        VALUES (10, '90000000-0000-4000-8000-000000000010', 's2b_u1', 's2b_u1@example.com', 'x', 'S2B U1', 'member', 'active')
    ");
    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (201, '80000000-0000-4000-8000-000000000201', NULL, 'es', 'casa',      'WORD', 'published', 1, NULL),
            (202, '80000000-0000-4000-8000-000000000202', NULL, 'es', 'hogar',     'WORD', 'published', 1, NULL),
            (203, '80000000-0000-4000-8000-000000000203', NULL, 'es', 'ambiguo',   'WORD', 'published', 1, NULL),
            (204, '80000000-0000-4000-8000-000000000204', NULL, 'es', 'sin_fa',    'WORD', 'published', 1, NULL),
            (205, '80000000-0000-4000-8000-000000000205', NULL, 'es', 'lang_err',  'WORD', 'published', 1, NULL),
            (301, '80000000-0000-4000-8000-000000000301', NULL, 'fa', 'خانه',      'WORD', 'published', 1, NULL),
            (302, '80000000-0000-4000-8000-000000000302', NULL, 'fa', 'معنای اول', 'WORD', 'published', 1, NULL),
            (303, '80000000-0000-4000-8000-000000000303', NULL, 'fa', 'معنای دوم', 'WORD', 'published', 1, NULL)
    ");
    $db->exec("
        INSERT INTO translations (public_id, es_id, es_public_id, fa_id, fa_public_id, owner_user_id, es_order, fa_order, source)
        VALUES
            ('81000000-0000-4000-8000-000000000001', 201, '80000000-0000-4000-8000-000000000201', 301, '80000000-0000-4000-8000-000000000301', NULL, 0, 0, 'SEED'),
            ('81000000-0000-4000-8000-000000000002', 202, '80000000-0000-4000-8000-000000000202', 301, '80000000-0000-4000-8000-000000000301', NULL, 0, 1, 'SEED'),
            ('81000000-0000-4000-8000-000000000003', 203, '80000000-0000-4000-8000-000000000203', 302, '80000000-0000-4000-8000-000000000302', NULL, 0, 0, 'SEED'),
            ('81000000-0000-4000-8000-000000000004', 203, '80000000-0000-4000-8000-000000000203', 303, '80000000-0000-4000-8000-000000000303', NULL, 1, 0, 'SEED')
    ");
    $db->exec("
        INSERT INTO user_card_state (
            public_id, user_id, concept_id, concept_public_id, direction, target_language,
            stage, next_review_day, last_reviewed_day, total_reviews, total_correct, lapses,
            rev, client_updated_at, created_at, updated_at
        ) VALUES
            ('82000000-0000-4000-8000-000000000001', 10, 201, '80000000-0000-4000-8000-000000000201', 'REVERSE', 'es', 'LEARNED', '2026-12-28', '2026-12-20', 5, 5, 0, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00'),
            ('82000000-0000-4000-8000-000000000002', 10, 202, '80000000-0000-4000-8000-000000000202', 'REVERSE', 'es', 'WEEKLY',  '2027-01-05', '2026-12-19', 2, 1, 1, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00'),
            ('82000000-0000-4000-8000-000000000003', 10, 203, '80000000-0000-4000-8000-000000000203', 'REVERSE', 'es', 'DAILY',   NULL,         NULL,         1, 1, 0, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00'),
            ('82000000-0000-4000-8000-000000000004', 10, 204, '80000000-0000-4000-8000-000000000204', 'REVERSE', 'es', 'DAILY',   NULL,         NULL,         1, 0, 1, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00'),
            ('82000000-0000-4000-8000-000000000005', 10, 301, '80000000-0000-4000-8000-000000000301', 'REVERSE', 'es', 'MONTHLY', '2027-01-10', '2026-12-20', 4, 4, 0, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00'),
            ('82000000-0000-4000-8000-000000000006', 10, 205, '80000000-0000-4000-8000-000000000205', 'REVERSE', 'fa', 'DAILY',   NULL,         NULL,         1, 1, 0, 1, 1000, '2026-12-20 10:00:00', '2026-12-20 10:00:00')
    ");

    $sql024 = $migrationsDir . '/024_stage2b_multilingual_learning_state.sql';
    $execSqlFile($db, $sql024);

    // Conservation: all 6 active REVERSE rows accounted for in reconciliation ledger.
    $reconRows = $db->query("
        SELECT legacy_concept_id, target_language, reconciliation_status, resolved_prompt_entry_id, protected_legacy_stage, preserved_due_day
        FROM user_card_state_reconciliation
        WHERE user_id = 10
        ORDER BY legacy_card_state_id ASC
    ")->fetchAll();
    assertStage2bSame(6, count($reconRows), 'reconciliation ledger must conserve 100% of active REVERSE rows');
    assertStage2bSame('CONFIRMATION_REVIEW', $reconRows[0]['reconciliation_status'], 'casa->خانه N-to-1 collision queued for confirmation');
    assertStage2bSame('LEARNED', $reconRows[0]['protected_legacy_stage'], 'casa LEARNED stage protected');
    assertStage2bSame('2026-12-28', $reconRows[0]['preserved_due_day'], 'casa future due date preserved');
    assertStage2bSame('CONFIRMATION_REVIEW', $reconRows[1]['reconciliation_status'], 'hogar->خانه N-to-1 collision queued for confirmation');
    assertStage2bSame('AMBIGUOUS_COMPOUND', $reconRows[2]['reconciliation_status'], '1->N row held as AMBIGUOUS_COMPOUND');
    assertStage2bSame('UNRESOLVED', $reconRows[3]['reconciliation_status'], 'no-FA row held as UNRESOLVED');
    assertStage2bSame('ALREADY_FA_KEYED', $reconRows[4]['reconciliation_status'], 'FA-keyed REVERSE preserved');
    assertStage2bSame(301, (int) $reconRows[4]['resolved_prompt_entry_id'], 'FA-keyed REVERSE resolves to FA concept 301');
    assertStage2bSame(205, (int) $reconRows[5]['legacy_concept_id'], 'INVALID_TARGET_LANGUAGE row uses dedicated concept 205');
    assertStage2bSame('INVALID_TARGET_LANGUAGE', $reconRows[5]['reconciliation_status'], 'REVERSE with target_language=fa flagged invalid');
    assertStage2bSame(null, $reconRows[5]['resolved_prompt_entry_id'], 'INVALID_TARGET_LANGUAGE must leave resolved_prompt_entry_id NULL');

    // Protected LEARNED row in user_card_state keeps stage=LEARNED & future due date=2026-12-28.
    $casaState = $db->query("
        SELECT prompt_entry_id, prompt_language, confirmation_status, protected_legacy_stage, confirmation_due_day, stage, next_review_day
        FROM user_card_state
        WHERE public_id = '82000000-0000-4000-8000-000000000001'
    ")->fetch();
    assertStage2bSame(201, (int) $casaState['prompt_entry_id'], 'prompt_entry_id backfilled from concept_id');
    assertStage2bSame('es', $casaState['prompt_language'], 'prompt_language backfilled from concepts.language_code');
    assertStage2bSame('PENDING_CONFIRMATION', $casaState['confirmation_status'], 'N-to-1 collision marked PENDING_CONFIRMATION');
    assertStage2bSame('LEARNED', $casaState['stage'], 'LEARNED stage must not be downgraded');
    assertStage2bSame('LEARNED', $casaState['protected_legacy_stage'], 'protected_legacy_stage recorded');
    assertStage2bSame('2026-12-28', $casaState['confirmation_due_day'], 'confirmation_due_day preserves future due date');
    assertStage2bSame('2026-12-28', $casaState['next_review_day'], 'next_review_day preserved');

    // Confirm prompt_language on concept 205 was backfilled from concepts.language_code (not guessed from direction).
    $invalidLangState = $db->query("
        SELECT prompt_entry_id, prompt_language, target_language
        FROM user_card_state
        WHERE public_id = '82000000-0000-4000-8000-000000000006'
    ")->fetch();
    assertStage2bSame(205, (int) $invalidLangState['prompt_entry_id'], 'concept 205 prompt_entry_id backfilled');
    assertStage2bSame('es', $invalidLangState['prompt_language'], 'concept 205 prompt_language read from concepts');
    assertStage2bSame('fa', $invalidLangState['target_language'], 'concept 205 target_language retained for audit');

    // Confirm both canonical and rollback-safe legacy unique keys remain intact during Stage 2B.
    $uqCount = (int) $db->query("
        SELECT COUNT(*)
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'user_card_state'
          AND INDEX_NAME = 'uq_user_card_state_prompt_target'
    ")->fetchColumn();
    assertStage2bSame(3, $uqCount, 'uq_user_card_state_prompt_target must cover 3 columns');
    $legacyUqCount = (int) $db->query("
        SELECT COUNT(*)
        FROM information_schema.STATISTICS
        WHERE TABLE_SCHEMA = DATABASE()
          AND TABLE_NAME = 'user_card_state'
          AND INDEX_NAME = 'uq_user_card_state_key'
    ")->fetchColumn();
    assertStage2bSame(3, $legacyUqCount, 'legacy uq_user_card_state_key remains intact during Stage 2B transition');

    // Idempotent re-run of 024 must succeed with zero duplicates.
    $execSqlFile($db, $sql024);
    $reconCountAfterRerun = (int) $db->query("SELECT COUNT(*) FROM user_card_state_reconciliation WHERE user_id = 10")->fetchColumn();
    assertStage2bSame(6, $reconCountAfterRerun, 're-running 024 keeps exact reconciliation conservation');

    require __DIR__.'/g23-merge.inc.php';
    echo "STAGE2B_MARIADB_OK\n";
} finally {
    $root->exec("DROP DATABASE IF EXISTS {$dbName}");
}

<?php
declare(strict_types=1);

require __DIR__ . '/../database/MigrationRunner.php';

use Yadin\Database\MigrationRunner;

$port = (int) getenv('DB_PORT');
if (!$port) {
    throw new RuntimeException('DB_PORT environment variable is missing for MariaDB Stage 2A audit test.');
}

$root = new PDO(
    "mysql:host=127.0.0.1;port=$port;charset=utf8mb4",
    'root',
    'fixture-only',
    [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
);

$dbName = 'yadin_stage2a_audit_test';
$root->exec("DROP DATABASE IF EXISTS {$dbName}");
$root->exec("CREATE DATABASE {$dbName} CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci");

$stage2aMigrationsDir = sys_get_temp_dir() . '/yadin_stage2a_migrations_' . bin2hex(random_bytes(6));
if (!mkdir($stage2aMigrationsDir, 0700, true) && !is_dir($stage2aMigrationsDir)) {
    throw new RuntimeException('Failed to create temporary Stage 2A migrations directory.');
}

try {
    $sourceMigrationsDir = __DIR__ . '/../database/migrations';
    $migrationFiles = glob($sourceMigrationsDir . '/*.sql') ?: [];
    sort($migrationFiles, SORT_STRING);
    foreach ($migrationFiles as $sourcePath) {
        $filename = basename($sourcePath);
        if (strcmp($filename, '023') >= 0) {
            continue;
        }
        if (!copy($sourcePath, $stage2aMigrationsDir . '/' . $filename)) {
            throw new RuntimeException("Failed to copy Stage 2A migration fixture: {$filename}");
        }
    }

    $db = new PDO(
        "mysql:host=127.0.0.1;port=$port;dbname={$dbName};charset=utf8mb4",
        'root',
        'fixture-only',
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]
    );

    $runner = new MigrationRunner($db, $stage2aMigrationsDir);
    $applied = $runner->migratePending();
    if (!in_array('021_bilingual_concepts_and_translations.sql', $applied, true)
        || !in_array('022_user_card_state_v5.sql', $applied, true)
    ) {
        throw new RuntimeException('Expected migrations 021 and 022 to be applied cleanly.');
    }

    // Stage 2A audit must execute exclusively against the pre-023/pre-024 baseline (001..022).
    // Migrations 023 and 024 are verified separately by tests/stage2b-migration-maria.php.
    foreach ($applied as $file) {
        if (strcmp($file, '023') >= 0) {
            throw new RuntimeException("Stage 2A baseline unexpectedly included migration: {$file}");
        }
    }

    // Seed two users
    $db->exec("
        INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
        VALUES
            (1, '10000000-0000-4000-8000-000000000001', 'audit_u1', 'audit_u1@example.com', 'x', 'Audit U1', 'member', 'active'),
            (2, '10000000-0000-4000-8000-000000000002', 'audit_u2', 'audit_u2@example.com', 'x', 'Audit U2', 'member', 'active')
    ");

    // Seed global + personal concepts covering valid, deleted, orphan FA, wrong-owner, and 1-to-N cases
    $db->exec("
        INSERT INTO concepts (id, public_id, owner_user_id, language_code, full_text, entry_type, status, active, deleted_at)
        VALUES
            (1,  '20000000-0000-4000-8000-000000000001', NULL, 'es', 'casa',     'WORD', 'published', 1, NULL),
            (2,  '20000000-0000-4000-8000-000000000002', NULL, 'es', 'hogar',    'WORD', 'published', 1, NULL),
            (3,  '20000000-0000-4000-8000-000000000003', NULL, 'fa', 'خانه',     'WORD', 'published', 1, NULL),
            (4,  '20000000-0000-4000-8000-000000000004', NULL, 'fa', 'منزل',     'WORD', 'archived',  0, '2026-12-01 00:00:00'),
            (5,  '20000000-0000-4000-8000-000000000005', NULL, 'es', 'vivienda', 'WORD', 'published', 1, NULL),
            (6,  '20000000-0000-4000-8000-000000000006', NULL, 'fa', 'یتیم',     'WORD', 'published', 1, NULL),
            (7,  '20000000-0000-4000-8000-000000000007', NULL, 'es', 'coche',    'WORD', 'published', 1, NULL),
            (8,  '20000000-0000-4000-8000-000000000008', NULL, 'fa', 'خودرو',    'WORD', 'published', 1, NULL),
            (9,  '20000000-0000-4000-8000-000000000009', 2,    'fa', 'شخصی',     'WORD', 'published', 1, NULL),
            (10, '20000000-0000-4000-8000-000000000010', 2,    'es', 'privado',  'WORD', 'published', 1, NULL),
            (11, '20000000-0000-4000-8000-000000000011', NULL, 'es', 'bajo',     'WORD', 'published', 1, NULL),
            (12, '20000000-0000-4000-8000-000000000012', NULL, 'fa', 'کوتاه',    'WORD', 'published', 1, NULL),
            (13, '20000000-0000-4000-8000-000000000013', NULL, 'fa', 'پایین',    'WORD', 'published', 1, NULL),
            (14, '20000000-0000-4000-8000-000000000014', NULL, 'es', 'rojo',     'WORD', 'published', 1, NULL),
            (15, '20000000-0000-4000-8000-000000000015', NULL, 'fa', 'قرمز',     'WORD', 'published', 1, NULL)
    ");

    // Seed translation links (including 1 link pointing to deleted FA concept 4)
    $db->exec("
        INSERT INTO translations (public_id, owner_user_id, es_id, fa_id, es_public_id, fa_public_id, source)
        VALUES
            ('30000000-0000-4000-8000-000000000001', NULL, 1,  3,  '20000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000003', 'SEED'),
            ('30000000-0000-4000-8000-000000000002', NULL, 2,  3,  '20000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000003', 'SEED'),
            ('30000000-0000-4000-8000-000000000003', NULL, 5,  4,  '20000000-0000-4000-8000-000000000005', '20000000-0000-4000-8000-000000000004', 'SEED'),
            ('30000000-0000-4000-8000-000000000004', NULL, 7,  8,  '20000000-0000-4000-8000-000000000007', '20000000-0000-4000-8000-000000000008', 'SEED'),
            ('30000000-0000-4000-8000-000000000005', 2,    10, 9,  '20000000-0000-4000-8000-000000000010', '20000000-0000-4000-8000-000000000009', 'USER'),
            ('30000000-0000-4000-8000-000000000006', NULL, 11, 12, '20000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000012', 'SEED'),
            ('30000000-0000-4000-8000-000000000007', NULL, 11, 13, '20000000-0000-4000-8000-000000000011', '20000000-0000-4000-8000-000000000013', 'SEED'),
            ('30000000-0000-4000-8000-000000000008', NULL, 14, 15, '20000000-0000-4000-8000-000000000014', '20000000-0000-4000-8000-000000000015', 'SEED')
    ");

    // Seed user_card_state covering:
    // - User 1 NORMAL valid + invalid target_language='es'
    // - User 1 REVERSE 3-way collision (2 legacy ES + 1 already FA) on FA 3 with 2 future due days & 1 LEARNED row
    // - User 1 REVERSE dead link (5->4 deleted), orphan FA (6), wrong target_language='fa' (8), wrong owner (9), 1-to-N (11)
    // - User 2 REVERSE 2-way collision on personal FA 9 / ES 10 with matching stages and future due days
    $db->exec("
        INSERT INTO user_card_state (public_id, user_id, concept_id, concept_public_id, direction, target_language, stage, next_review_day, total_reviews)
        VALUES
            ('40000000-0000-4000-8000-000000000001', 1, 1,  '20000000-0000-4000-8000-000000000001', 'NORMAL',  'fa', 'WEEKLY',  '2026-12-20', 3),
            ('40000000-0000-4000-8000-000000000002', 1, 14, '20000000-0000-4000-8000-000000000014', 'NORMAL',  'es', 'DAILY',   '2026-12-20', 1),
            ('40000000-0000-4000-8000-000000000003', 1, 1,  '20000000-0000-4000-8000-000000000001', 'REVERSE', 'es', 'LEARNED', '2099-06-01', 12),
            ('40000000-0000-4000-8000-000000000004', 1, 2,  '20000000-0000-4000-8000-000000000002', 'REVERSE', 'es', 'DAILY',   '2026-12-10', 2),
            ('40000000-0000-4000-8000-000000000005', 1, 3,  '20000000-0000-4000-8000-000000000003', 'REVERSE', 'es', 'MONTHLY', '2099-05-01', 6),
            ('40000000-0000-4000-8000-000000000006', 1, 5,  '20000000-0000-4000-8000-000000000005', 'REVERSE', 'es', 'DAILY',   '2026-12-15', 1),
            ('40000000-0000-4000-8000-000000000007', 1, 6,  '20000000-0000-4000-8000-000000000006', 'REVERSE', 'es', 'LEARNED', '2099-07-01', 9),
            ('40000000-0000-4000-8000-000000000008', 1, 8,  '20000000-0000-4000-8000-000000000008', 'REVERSE', 'fa', 'WEEKLY',  '2099-08-01', 4),
            ('40000000-0000-4000-8000-000000000009', 1, 9,  '20000000-0000-4000-8000-000000000009', 'REVERSE', 'es', 'DAILY',   '2026-12-15', 1),
            ('40000000-0000-4000-8000-000000000010', 1, 11, '20000000-0000-4000-8000-000000000011', 'REVERSE', 'es', 'WEEKLY',  '2026-12-18', 2),
            ('40000000-0000-4000-8000-000000000011', 2, 9,  '20000000-0000-4000-8000-000000000009', 'REVERSE', 'es', 'WEEKLY',  '2099-01-01', 3),
            ('40000000-0000-4000-8000-000000000012', 2, 10, '20000000-0000-4000-8000-000000000010', 'REVERSE', 'es', 'WEEKLY',  '2099-01-01', 3)
    ");

    $auditSql = file_get_contents(__DIR__ . '/../database/audits/stage2a_pre_migration_readonly_audit.sql');
    if ($auditSql === false) {
        throw new RuntimeException('Failed to read stage2a_pre_migration_readonly_audit.sql');
    }

    $statements = MigrationRunner::splitSqlStatements($auditSql);
    if (count($statements) !== 7) {
        throw new RuntimeException('Expected 7 SQL statements (1 SET READ ONLY + 6 SELECT), got ' . count($statements));
    }

    /** @var array<string, list<array<string, mixed>>> $sections */
    $sections = [];
    foreach ($statements as $idx => $stmt) {
        if ($idx === 0) {
            $db->exec($stmt);
            continue;
        }
        $rows = $db->query($stmt)->fetchAll(PDO::FETCH_ASSOC);
        foreach ($rows as $row) {
            $sec = (string) ($row['section'] ?? 'unknown');
            $sections[$sec][] = $row;
        }
    }

    // 1. Inventory summary
    $inv = $sections['inventory_summary'][0] ?? null;
    if ($inv === null) {
        throw new RuntimeException('Missing inventory_summary section');
    }
    assertEq((int) $inv['global_active_es_concepts'], 6, 'global_active_es_concepts');
    assertEq((int) $inv['global_active_fa_concepts'], 6, 'global_active_fa_concepts');
    assertEq((int) $inv['personal_active_es_concepts'], 1, 'personal_active_es_concepts');
    assertEq((int) $inv['personal_active_fa_concepts'], 1, 'personal_active_fa_concepts');
    assertEq((int) $inv['valid_active_translation_links'], 7, 'valid_active_translation_links');
    assertEq((int) $inv['invalid_or_orphan_translation_links'], 1, 'invalid_or_orphan_translation_links');
    assertEq((int) $inv['total_022_card_states'], 12, 'total_022_card_states');

    // 2. Per-user direction baseline flags invalid target_language & wrong owner scope
    $baselineKinds = [];
    foreach ($sections['user_direction_baseline'] ?? [] as $row) {
        $key = $row['user_id'] . ':' . $row['direction'] . ':' . $row['row_key_kind'];
        $baselineKinds[$key] = ($baselineKinds[$key] ?? 0) + (int) $row['card_state_rows'];
    }
    assertEq($baselineKinds['1:NORMAL:VALID_ES_KEYED_NORMAL'] ?? 0, 1, 'u1 normal valid');
    assertEq($baselineKinds['1:NORMAL:INVALID_TARGET_LANGUAGE'] ?? 0, 1, 'u1 normal invalid target_language');
    assertEq($baselineKinds['1:REVERSE:INVALID_TARGET_LANGUAGE'] ?? 0, 1, 'u1 reverse invalid target_language');
    assertEq($baselineKinds['1:REVERSE:WRONG_OWNER_SCOPE'] ?? 0, 1, 'u1 reverse wrong owner');
    assertEq($baselineKinds['1:REVERSE:ALREADY_FA_KEYED_REVERSE'] ?? 0, 2, 'u1 reverse already fa-keyed');
    assertEq($baselineKinds['1:REVERSE:LEGACY_ES_KEYED_REVERSE'] ?? 0, 4, 'u1 reverse legacy es-keyed');

    // 3. Reconciliation & cardinality per user/dir
    $recon = [];
    foreach ($sections['reconciliation_and_cardinality_by_user_dir'] ?? [] as $row) {
        $recon[$row['user_id'] . ':' . $row['direction']] = $row;
    }
    $u1n = $recon['1:NORMAL'] ?? throw new RuntimeException('Missing 1:NORMAL recon');
    assertEq((int) $u1n['total_input_rows'], 2, '1:NORMAL total');
    assertEq((int) $u1n['invalid_target_language_rows'], 1, '1:NORMAL invalid_target_language_rows');
    assertEq((int) $u1n['rows_with_filtered_invalid_links'], 0, '1:NORMAL rows_with_filtered_invalid_links');
    assertEq((int) $u1n['count_1_to_1'], 1, '1:NORMAL 1-to-1');
    assertEq((int) $u1n['count_no_target'], 1, '1:NORMAL 0-target');
    assertEq((int) $u1n['mapped_exact'], 1, '1:NORMAL mapped_exact');
    assertEq((int) $u1n['unresolved'], 1, '1:NORMAL unresolved');

    $u1r = $recon['1:REVERSE'] ?? throw new RuntimeException('Missing 1:REVERSE recon');
    assertEq((int) $u1r['total_input_rows'], 8, '1:REVERSE total');
    assertEq((int) $u1r['invalid_target_language_rows'], 1, '1:REVERSE invalid_target_language_rows');
    assertEq((int) $u1r['already_fa_keyed_reverse_rows'], 2, '1:REVERSE already_fa_keyed_reverse_rows');
    assertEq((int) $u1r['rows_with_filtered_invalid_links'], 1, '1:REVERSE rows_with_filtered_invalid_links');
    assertEq((int) $u1r['count_1_to_1'], 0, '1:REVERSE 1-to-1');
    assertEq((int) $u1r['count_n_to_1'], 3, '1:REVERSE n-to-1');
    assertEq((int) $u1r['count_1_to_n'], 1, '1:REVERSE 1-to-n');
    assertEq((int) $u1r['count_no_target'], 4, '1:REVERSE 0-target');
    assertEq((int) $u1r['mapped_conservative'], 3, '1:REVERSE mapped_conservative');
    assertEq((int) $u1r['ambiguous_compound'], 1, '1:REVERSE ambiguous_compound');
    assertEq((int) $u1r['unresolved'], 4, '1:REVERSE unresolved');

    $u2r = $recon['2:REVERSE'] ?? throw new RuntimeException('Missing 2:REVERSE recon');
    assertEq((int) $u2r['total_input_rows'], 2, '2:REVERSE total');
    assertEq((int) $u2r['invalid_target_language_rows'], 0, '2:REVERSE invalid_target_language_rows');
    assertEq((int) $u2r['rows_with_filtered_invalid_links'], 0, '2:REVERSE rows_with_filtered_invalid_links');
    assertEq((int) $u2r['already_fa_keyed_reverse_rows'], 1, '2:REVERSE already_fa_keyed_reverse_rows');
    assertEq((int) $u2r['count_n_to_1'], 2, '2:REVERSE n-to-1');
    assertEq((int) $u2r['mapped_conservative'], 2, '2:REVERSE mapped_conservative');

    // 4. Reverse target collisions
    $collisions = [];
    foreach ($sections['reverse_target_collisions_by_user'] ?? [] as $row) {
        $collisions[$row['user_id'] . ':' . $row['target_fa_id']] = $row;
    }
    assertEq(count($collisions), 2, 'total reverse collision groups');
    $c1 = $collisions['1:3'] ?? throw new RuntimeException('Missing collision 1:3');
    assertEq((int) $c1['colliding_card_rows'], 3, 'collision 1:3 rows');
    assertEq((int) $c1['already_fa_keyed_in_group'], 1, 'collision 1:3 already_fa');
    assertEq((int) $c1['legacy_es_keyed_in_group'], 2, 'collision 1:3 legacy_es');
    assertEq((string) $c1['legacy_stages'], 'DAILY,MONTHLY,LEARNED', 'collision 1:3 stages');

    // 5. Confirmation review workload & future due preservation (orphan FA 6 & wrong target_language 8 excluded)
    $workload = [];
    foreach ($sections['n_to_1_confirmation_review_workload_by_user'] ?? [] as $row) {
        $workload[(string) $row['user_id']] = $row;
    }
    $w1 = $workload['1'] ?? throw new RuntimeException('Missing workload for user 1');
    assertEq((int) $w1['n_to_1_fa_targets'], 1, 'u1 n_to_1_fa_targets');
    assertEq((int) $w1['affected_source_rows'], 3, 'u1 affected_source_rows');
    assertEq((int) $w1['rows_with_divergent_legacy_stages'], 3, 'u1 divergent stages');
    assertEq((int) $w1['learned_rows_protected_from_auto_downgrade'], 1, 'u1 learned protected');
    assertEq((int) $w1['rows_with_earlier_peer_due_day'], 2, 'u1 earlier peer due');
    assertEq((int) $w1['future_due_rows_preserved'], 2, 'u1 future_due_rows_preserved');

    $w2 = $workload['2'] ?? throw new RuntimeException('Missing workload for user 2');
    assertEq((int) $w2['n_to_1_fa_targets'], 1, 'u2 n_to_1_fa_targets');
    assertEq((int) $w2['affected_source_rows'], 2, 'u2 affected_source_rows');
    assertEq((int) $w2['rows_with_divergent_legacy_stages'], 0, 'u2 divergent stages');
    assertEq((int) $w2['learned_rows_protected_from_auto_downgrade'], 0, 'u2 learned protected');
    assertEq((int) $w2['future_due_rows_preserved'], 2, 'u2 future_due_rows_preserved');

    echo "MariaDB Stage 2A read-only SQL audit verification passed\n";
} finally {
    $root->exec("DROP DATABASE IF EXISTS {$dbName}");
    $tmpFiles = glob($stage2aMigrationsDir . '/*.sql') ?: [];
    foreach ($tmpFiles as $tmpFile) {
        @unlink($tmpFile);
    }
    @rmdir($stage2aMigrationsDir);
}

function assertEq(mixed $actual, mixed $expected, string $label): void
{
    if ($actual !== $expected) {
        throw new RuntimeException(sprintf(
            'Assertion failed for %s: expected %s, got %s',
            $label,
            var_export($expected, true),
            var_export($actual, true)
        ));
    }
}

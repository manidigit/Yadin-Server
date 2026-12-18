<?php
declare(strict_types=1);
require __DIR__.'/../database/MigrationRunner.php';
use Yadin\Database\MigrationRunner;
$port = (int)getenv('DB_PORT');
if (!$port) throw new RuntimeException('Fixture service port missing');
$db = new PDO("mysql:host=127.0.0.1;port=$port;dbname=fixture;charset=utf8mb4",'root','fixture-only',
    [PDO::ATTR_ERRMODE=>PDO::ERRMODE_EXCEPTION]);
$db->exec(file_get_contents(__DIR__.'/review138-fixture.sql'));
$sql = file_get_contents(__DIR__.'/../database/migrations/012_review138.sql');
for ($run=1;$run<=2;$run++) {
    foreach (MigrationRunner::splitSqlStatements($sql) as $i=>$stmt) {
        echo 'Statement ', $i+1, ' ', substr($stmt,0,50), PHP_EOL;
        $db->exec($stmt);
    }
    foreach (['concept_relations'=>7,'vocabulary_changes'=>8,'vocabulary_revisions'=>2] as $table=>$count) {
        if ((int)$db->query("SELECT COUNT(*) FROM $table")->fetchColumn()!==$count) throw new RuntimeException($table);
    }
}

verifyMigration017($port);
verifyMigration018($port);

if (!is_file('snapshot138.json')) exit;
$input=json_decode(file_get_contents('snapshot138.json'),true,512,JSON_THROW_ON_ERROR);
if ($input['revision']!==139) exit;
$sql = file_get_contents(__DIR__.'/../database/migrations/013_review139.sql');
foreach (['contents','concepts','concept_relations','vocabulary_changes','vocabulary_revisions'] as $table) {
    $db->exec("TRUNCATE TABLE $table");
}
$db->exec('ALTER TABLE contents ADD INDEX ix(concept_id, language_code, translation_index)');
$db->exec('ALTER TABLE concept_relations ADD INDEX src(owner_user_id,source_concept_id), ADD INDEX dst(owner_user_id,target_concept_id)');
$db->exec("INSERT INTO vocabulary_revisions(revision_number) VALUES(139)");
$ids=[];
$word=$db->prepare('INSERT INTO concepts(id,public_id) VALUES(?,?)');
$term=$db->prepare("INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(?,'es','term',?),(?,'fa','translation',?)");
$link=$db->prepare('INSERT INTO concept_relations(public_id,source_concept_id,source_concept_public_id,target_concept_id,target_concept_public_id,relation_type,is_bidirectional,source,note) VALUES(?,?,?,?,?,?,?,?,?)');
$db->beginTransaction();
foreach ($input['words'] as $i=>$w) {
    $ids[$w['id']]=$i+1;
    $word->execute([$i+1,$w['id']]);
    $term->execute([$i+1,$w['es'],$i+1,$w['fa'][0]??null]);
}
foreach ($input['links'] as $l) {
    $a=$l['sourceConceptId'];
    $b=$l['targetConceptId'];
    $link->execute([$l['id'],$ids[$a],$a,$ids[$b],$b,$l['relationType'],(int)$l['isBidirectional'],$l['source'],$l['note']??null]);
}
$db->commit();
foreach (MigrationRunner::splitSqlStatements($sql) as $i=>$stmt) {
    echo 'Statement ', $i+1, ' ', substr($stmt,0,50), PHP_EOL;
    if (str_starts_with($stmt,'UPDATE concept_relations')) {
        $summary = $db->query("SELECT COUNT(*) AS n,COUNT(special) AS curated FROM y139_forms")->fetch(PDO::FETCH_ASSOC);
        echo 'Projected ',json_encode($summary),PHP_EOL;
        if ($summary['n']!=1013 || $summary['curated']!=45) throw new RuntimeException('Scope mismatch');
    }
    $db->exec($stmt);
}
foreach (['concept_relations','vocabulary_changes','vocabulary_revisions'] as $table) {
    echo 'Projected ', $table,' ', $db->query("SELECT COUNT(*) FROM $table")->fetchColumn(),PHP_EOL;
}
echo 'Projected updated ', $db->query("SELECT COUNT(*) FROM concept_relations WHERE version=2")->fetchColumn(),PHP_EOL;
if ((int)$db->query('SELECT COUNT(*) FROM concept_relations WHERE version=2')->fetchColumn()!==1013) {
    throw new RuntimeException('Unexpected number of revised notes');
}

function verifyMigration017(int $port): void {
    $root = new PDO("mysql:host=127.0.0.1;port=$port;charset=utf8mb4", 'root', 'fixture-only',
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $root->exec('DROP DATABASE IF EXISTS yadin_m017_test');
    $root->exec('CREATE DATABASE yadin_m017_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    try {
        $db = new PDO("mysql:host=127.0.0.1;port=$port;dbname=yadin_m017_test;charset=utf8mb4", 'root', 'fixture-only',
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $runner = new MigrationRunner($db, __DIR__ . '/../database/migrations');
        $applied = $runner->migratePending();
        if (!in_array('017_vocabulary_audit_and_relations_fix.sql', $applied, true)) {
            throw new RuntimeException('017 was not applied cleanly on fresh MariaDB schema');
        }
        if ((int)$db->query('SELECT COUNT(*) FROM vocabulary_revisions')->fetchColumn() !== 0) {
            throw new RuntimeException('017 must be a no-op on empty database');
        }

        // Seed representative rev-140 live fixture exercising merges, ghost archival, contents, and relations
        $db->exec("INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
            VALUES (1, '10000000-0000-4000-8000-000000000001', 'm017', 'm017@example.com', 'x', 'M017', 'member', 'active')");
        $db->exec("INSERT INTO vocabulary_revisions (id, revision_number, seed_version, concept_count) VALUES (1, 140, 'rev_140', 14)");

        $concepts = [
            [1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'el ante'],
            [2, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6', 'El delantero'],
            [3, '00d283de-5b0a-404b-aef4-a6addad3e75c', 'mineria dup'],
            [4, 'a203e563-4586-55d5-b057-dbe4d733ea1c', 'Minería'],
            [5, '877c362e-8982-4a17-89eb-6336cffcb68f', 'ghost'],
            [6, '10a1eb04-7e7b-4b67-9f56-b96b630cec69', 'la cadera'],
            [7, '2ee77e0b-bf8a-5fd5-bc8e-48269925a198', 'subió'],
            [8, 'c516c941-e578-49cc-bc4b-be10f296a365', 'Subir'],
            [9, '99f647a2-72c0-5a09-8996-4a1c477379c9', 'nueve'],
            [10, '786bf28c-9780-4f07-ad6b-c4ed69c9efef', 'Nuevo'],
            [11, '743b7537-85ba-538e-94af-06a73d60be8f', 'noble'],
            [12, 'aeead18d-3ec3-461e-a50c-f16ad1971bad', 'Nube'],
            [13, 'f54d30d8-30e3-5f23-876f-8376a6c01aa0', 'mientras'],
            [14, 'e0ac880f-0ba7-4f14-973d-2462b6110d40', 'la mentira'],
        ];
        $insConcept = $db->prepare("INSERT INTO concepts (id, public_id, owner_user_id, entry_type, status, active) VALUES (?, ?, NULL, 'WORD', 'published', 1)");
        $insContent = $db->prepare("INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, translation_index) VALUES (?, ?, 'es', 'term', ?, LOWER(?), 0)");
        foreach ($concepts as [$id, $pub, $es]) {
            $insConcept->execute([$id, $pub]);
            $insContent->execute([sprintf('20000000-0000-4000-8000-%012d', $id), $id, $es, $es]);
        }
        // Content edit + delete fixture on concept 6
        $db->exec("INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, translation_index) VALUES
            ('036e0e09-b510-55a6-a893-40d63da7ebc6', 6, 'fa', 'translation', 'bad_old', 'bad_old', 0),
            ('0c26309c-f389-53f4-ac9e-3f6bfc3ba93a', 6, 'fa', 'translation', 'to_remove', 'to_remove', 1)");

        // User FKs on colliding (1 & 2) and non-colliding (1 REVERSE, 3 focus) concepts
        $db->exec("INSERT INTO user_learning_states (public_id, user_id, concept_id, concept_public_id, direction, stage) VALUES
            ('30000000-0000-4000-8000-000000000001', 1, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'NORMAL', 'DAILY'),
            ('30000000-0000-4000-8000-000000000002', 1, 2, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6', 'NORMAL', 'WEEKLY'),
            ('30000000-0000-4000-8000-000000000003', 1, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'REVERSE', 'MONTHLY')");
        $db->exec("INSERT INTO user_difficulty_states (public_id, user_id, concept_id, concept_public_id, direction, current_difficulty) VALUES
            ('40000000-0000-4000-8000-000000000001', 1, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'NORMAL', 'HARD'),
            ('40000000-0000-4000-8000-000000000002', 1, 2, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6', 'NORMAL', 'MEDIUM'),
            ('40000000-0000-4000-8000-000000000003', 1, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'REVERSE', 'HARD')");
        $db->exec("INSERT INTO user_focus_concepts (public_id, user_id, concept_id, concept_public_id, priority) VALUES
            ('50000000-0000-4000-8000-000000000001', 1, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 1),
            ('50000000-0000-4000-8000-000000000002', 1, 2, '40f912fa-92ef-5352-a5a5-ae2d8b8794c6', 2),
            ('50000000-0000-4000-8000-000000000003', 1, 3, '00d283de-5b0a-404b-aef4-a6addad3e75c', 1)");
        $db->exec("INSERT INTO user_review_sessions (id, public_id, user_id, started_at, review_type, mode, direction, status) VALUES
            (1, '60000000-0000-4000-8000-000000000001', 1, 1700000000000, 'DAILY', 'FLASHCARD', 'NORMAL', 'ACTIVE')");
        $db->exec("INSERT INTO user_review_session_items (public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction) VALUES
            ('61000000-0000-4000-8000-000000000001', 1, 1, '60000000-0000-4000-8000-000000000001', 0, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'NORMAL')");
        $db->exec("INSERT INTO user_review_history (public_id, user_id, session_id, session_public_id, review_attempt_id, concept_id, concept_public_id, direction, reviewed_at, reviewed_day, is_correct, review_type, mode, stage_before) VALUES
            ('62000000-0000-4000-8000-000000000001', 1, 1, '60000000-0000-4000-8000-000000000001', '63000000-0000-4000-8000-000000000001', 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 'NORMAL', 1700000001000, '2026-12-16', 1, 'DAILY', 'FLASHCARD', 'DAILY')");

        // Relations: delete, remap (1 -> 2), inflected CONTRAST -> INFLECTED_FORM
        $db->exec("INSERT INTO concept_relations (public_id, owner_user_id, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id, relation_type, is_bidirectional, source, note) VALUES
            ('00ceba27-ec09-4aee-b9da-e7359d4b02c9', NULL, 9, '99f647a2-72c0-5a09-8996-4a1c477379c9', 11, '743b7537-85ba-538e-94af-06a73d60be8f', 'CONTRAST', 1, 'SEED', 'bad'),
            ('ad3e2435-7096-460d-af80-c1698e67b454', NULL, 1, '27bc6876-2c5c-499b-86cd-3b9aad6bad5f', 11, '743b7537-85ba-538e-94af-06a73d60be8f', 'RELATED_TO', 0, 'SEED', 'remap'),
            ('0b0eb7c7-ff7d-435c-b013-34390bdaecaa', NULL, 7, '2ee77e0b-bf8a-5fd5-bc8e-48269925a198', 8, 'c516c941-e578-49cc-bc4b-be10f296a365', 'CONTRAST', 1, 'SEED', 'inflected')");

        $m017 = file_get_contents(__DIR__ . '/../database/migrations/017_vocabulary_audit_and_relations_fix.sql');
        for ($run = 1; $run <= 2; $run++) {
            foreach (MigrationRunner::splitSqlStatements($m017) as $stmt) {
                $db->exec($stmt);
            }
            if ((int)$db->query('SELECT MAX(revision_number) FROM vocabulary_revisions')->fetchColumn() !== 141) {
                throw new RuntimeException('Expected revision 141 after 017');
            }
            if ((int)$db->query("SELECT COUNT(*) FROM vocabulary_revisions WHERE seed_version = 'rev_audit_017'")->fetchColumn() !== 1) {
                throw new RuntimeException('Expected single rev_audit_017 row');
            }
        }

        if ((int)$db->query("SELECT COUNT(*) FROM concepts WHERE id IN (1,3,5) AND active = 0 AND status = 'archived'")->fetchColumn() !== 3) {
            throw new RuntimeException('Archived concepts mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM user_learning_states WHERE concept_id = 2")->fetchColumn() !== 2 ||
            (int)$db->query("SELECT COUNT(*) FROM user_learning_states WHERE concept_id = 1")->fetchColumn() !== 0) {
            throw new RuntimeException('Learning state merge mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM user_difficulty_states WHERE concept_id = 2")->fetchColumn() !== 2 ||
            (int)$db->query("SELECT COUNT(*) FROM user_difficulty_states WHERE concept_id = 1")->fetchColumn() !== 0) {
            throw new RuntimeException('Difficulty state merge mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM user_focus_concepts WHERE concept_id IN (2,4)")->fetchColumn() !== 2 ||
            (int)$db->query("SELECT COUNT(*) FROM user_focus_concepts WHERE concept_id IN (1,3)")->fetchColumn() !== 0) {
            throw new RuntimeException('Focus concept merge mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM user_review_session_items WHERE concept_id = 2")->fetchColumn() !== 1 ||
            (int)$db->query("SELECT COUNT(*) FROM user_review_session_items WHERE concept_id = 1")->fetchColumn() !== 0) {
            throw new RuntimeException('Review session item merge mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM user_review_history WHERE concept_id = 2")->fetchColumn() !== 1) {
            throw new RuntimeException('Review history merge mismatch');
        }
        if ((string)$db->query("SELECT content_text FROM contents WHERE public_id = '036e0e09-b510-55a6-a893-40d63da7ebc6'")->fetchColumn() !== 'لگن و پهلو') {
            throw new RuntimeException('Content update mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM contents WHERE public_id = '0c26309c-f389-53f4-ac9e-3f6bfc3ba93a'")->fetchColumn() !== 0) {
            throw new RuntimeException('Content delete mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM contents WHERE public_id = '3ebf7444-9b3e-5b49-933f-bc62d3b85c90' AND concept_id = 4")->fetchColumn() !== 1) {
            throw new RuntimeException('Content insert mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM concept_relations WHERE public_id = '00ceba27-ec09-4aee-b9da-e7359d4b02c9' AND deleted_at IS NOT NULL")->fetchColumn() !== 1) {
            throw new RuntimeException('Relation soft-delete mismatch');
        }
        if ((int)$db->query("SELECT source_concept_id FROM concept_relations WHERE public_id = 'ad3e2435-7096-460d-af80-c1698e67b454'")->fetchColumn() !== 2) {
            throw new RuntimeException('Relation remap mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM concept_relations WHERE public_id = '0b0eb7c7-ff7d-435c-b013-34390bdaecaa' AND relation_type = 'INFLECTED_FORM' AND is_bidirectional = 0")->fetchColumn() !== 1) {
            throw new RuntimeException('Inflected form relation update mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM concept_relations WHERE public_id IN ('5d3ab13a-62ac-591e-935e-40c407c71028','4733964b-475b-5bc7-b461-2b02198abd2a','5e30bb33-2dac-5567-959b-277f1d881d8b') AND relation_type = 'CONTRAST' AND deleted_at IS NULL")->fetchColumn() !== 3) {
            throw new RuntimeException('Curated CONTRAST insert mismatch');
        }
        echo "MariaDB 017 end-to-end verification passed\n";
    } finally {
        $root->exec('DROP DATABASE IF EXISTS yadin_m017_test');
    }
}

function verifyMigration018(int $port): void {
    $root = new PDO("mysql:host=127.0.0.1;port=$port;charset=utf8mb4", 'root', 'fixture-only',
        [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
    $root->exec('DROP DATABASE IF EXISTS yadin_m018_test');
    $root->exec('CREATE DATABASE yadin_m018_test CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci');
    try {
        $db = new PDO("mysql:host=127.0.0.1;port=$port;dbname=yadin_m018_test;charset=utf8mb4", 'root', 'fixture-only',
            [PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION]);
        $runner = new MigrationRunner($db, __DIR__ . '/../database/migrations');
        $applied = $runner->migratePending();
        if (!in_array('018_vocabulary_split_and_cleanup.sql', $applied, true)) {
            throw new RuntimeException('018 was not applied cleanly on fresh MariaDB schema');
        }
        if ((int)$db->query('SELECT COUNT(*) FROM vocabulary_revisions')->fetchColumn() !== 0) {
            throw new RuntimeException('018 must be a no-op on empty database');
        }

        $db->exec("INSERT INTO users (id, public_id, username, email, password_hash, display_name, role, status)
            VALUES (1, '10000000-0000-4000-8000-000000000001', 'm018', 'm018@example.com', 'x', 'M018', 'member', 'active')");
        $db->exec("INSERT INTO categories (id, public_id, slug, name) VALUES (1, 'cat-0000-4000-8000-000000000001', 'general', 'General')");
        $db->exec("INSERT INTO vocabulary_revisions (id, revision_number, seed_version, concept_count) VALUES (1, 141, 'rev_audit_017', 7)");

        $seedConcepts = [
            [1, 'd34e8e32-3541-5856-a29d-5af1f3b36173', 'Alerta amarilla / naranja', 'old split note', 'هشدار زرد و نارنجی'],
            [2, '5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', 'Buen día / Buenos días', null, 'روز بخیر / صبح بخیر'],
            [3, '517d74dd-453b-4eb7-bea7-d361f03346e7', '¡Buenos días!', null, 'صبح بخیر'],
            [4, 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2', 'Hora / Minuto / Segundo', null, 'ساعت / دقیقه / ثانیه'],
            [5, '8dbcea22-59ba-44b6-958e-000c44e3965f', 'la hora', null, 'ساعت'],
            [6, 'a1495605-c528-47d4-a9df-d8de8f5028fc', 'En seguida / Enseguida', 'keep spelling note', 'فوراً'],
            [7, 'da27e4d1-3a15-5dad-ae8d-176fe0a17751', 'already custom edited', 'keep custom', 'متن ویرایش‌شده'],
        ];
        $insConcept = $db->prepare("INSERT INTO concepts (id, public_id, owner_user_id, entry_type, primary_category_id, status, active) VALUES (?, ?, NULL, 'WORD', 1, 'published', 1)");
        $insTerm = $db->prepare("INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index) VALUES (?, ?, 'es', 'term', ?, LOWER(?), ?, 0)");
        $insFa = $db->prepare("INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, translation_index) VALUES (?, ?, 'fa', 'translation', ?, ?, 0)");
        foreach ($seedConcepts as [$id, $pub, $es, $note, $fa]) {
            $insConcept->execute([$id, $pub]);
            $insTerm->execute([sprintf('21000000-0000-4000-8000-%012d', $id), $id, $es, $es, $note]);
            $insFa->execute([sprintf('22000000-0000-4000-8000-%012d', $id), $id, $fa, $fa]);
        }
        $db->exec("INSERT INTO concept_categories (concept_id, category_id) VALUES (1, 1)");

        // User progress rows must stay untouched by 018
        $db->exec("INSERT INTO user_learning_states (public_id, user_id, concept_id, concept_public_id, direction, stage, sm2_repetitions) VALUES
            ('31000000-0000-4000-8000-000000000001', 1, 1, 'd34e8e32-3541-5856-a29d-5af1f3b36173', 'NORMAL', 'WEEKLY', 4),
            ('31000000-0000-4000-8000-000000000002', 1, 4, 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2', 'NORMAL', 'MONTHLY', 7)");
        $db->exec("INSERT INTO user_difficulty_states (public_id, user_id, concept_id, concept_public_id, direction, current_difficulty) VALUES
            ('41000000-0000-4000-8000-000000000001', 1, 1, 'd34e8e32-3541-5856-a29d-5af1f3b36173', 'NORMAL', 'HARD')");
        $db->exec("INSERT INTO user_focus_concepts (public_id, user_id, concept_id, concept_public_id, priority) VALUES
            ('51000000-0000-4000-8000-000000000001', 1, 1, 'd34e8e32-3541-5856-a29d-5af1f3b36173', 2)");

        $m018 = file_get_contents(__DIR__ . '/../database/migrations/018_vocabulary_split_and_cleanup.sql');
        $snapshot = null;
        for ($run = 1; $run <= 2; $run++) {
            foreach (MigrationRunner::splitSqlStatements($m018) as $stmt) {
                $db->exec($stmt);
            }
            $cur = [
                'rev' => (int)$db->query('SELECT MAX(revision_number) FROM vocabulary_revisions')->fetchColumn(),
                'rev018' => (int)$db->query("SELECT COUNT(*) FROM vocabulary_revisions WHERE seed_version = 'rev_split_018'")->fetchColumn(),
                'concepts' => (int)$db->query('SELECT COUNT(*) FROM concepts')->fetchColumn(),
                'contents' => (int)$db->query('SELECT COUNT(*) FROM contents')->fetchColumn(),
                'changes' => (int)$db->query('SELECT COUNT(*) FROM vocabulary_changes')->fetchColumn(),
                'obsolete' => (int)$db->query('SELECT COUNT(*) FROM vocabulary_obsolete_ids')->fetchColumn(),
            ];
            if ($cur['rev'] !== 142 || $cur['rev018'] !== 1) {
                throw new RuntimeException('Expected single rev_split_018 revision 142');
            }
            if ($snapshot === null) {
                $snapshot = $cur;
            } elseif ($cur !== $snapshot) {
                throw new RuntimeException('018 rerun was not idempotent');
            }
        }

        if ((string)$db->query("SELECT content_text FROM contents WHERE concept_id = 1 AND language_code = 'es' AND content_type = 'term'")->fetchColumn() !== 'la alerta amarilla') {
            throw new RuntimeException('018 op Spanish update mismatch');
        }
        if ($db->query("SELECT note FROM contents WHERE concept_id = 1 AND language_code = 'es' AND content_type = 'term'")->fetchColumn() !== null) {
            throw new RuntimeException('018 clear_note failed');
        }
        if ((string)$db->query("SELECT content_text FROM contents WHERE concept_id = 1 AND language_code = 'fa' AND content_type = 'translation'")->fetchColumn() !== 'هشدار زرد') {
            throw new RuntimeException('018 FA rewrite mismatch');
        }

        $newId = (int)$db->query("SELECT id FROM concepts WHERE public_id = '57dd5ede-43b9-5bee-ae22-29bac1ff730a' AND active = 1 AND status = 'published'")->fetchColumn();
        if ($newId <= 0) {
            throw new RuntimeException('018 split target 57dd5ede not created');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM concept_categories WHERE concept_id = $newId AND category_id = 1")->fetchColumn() !== 1) {
            throw new RuntimeException('018 split target category copy mismatch');
        }
        if ((string)$db->query("SELECT content_text FROM contents WHERE concept_id = $newId AND language_code = 'fa' AND content_type = 'translation'")->fetchColumn() !== 'هشدار نارنجی') {
            throw new RuntimeException('018 split target FA mismatch');
        }

        // Preserve FA & note when rewrite_fa = 0 and clear_note = 0
        if ((string)$db->query("SELECT content_text FROM contents WHERE concept_id = 6 AND language_code = 'es' AND content_type = 'term'")->fetchColumn() !== 'enseguida' ||
            (string)$db->query("SELECT note FROM contents WHERE concept_id = 6 AND language_code = 'es' AND content_type = 'term'")->fetchColumn() !== 'keep spelling note' ||
            (string)$db->query("SELECT content_text FROM contents WHERE concept_id = 6 AND language_code = 'fa' AND content_type = 'translation'")->fetchColumn() !== 'فوراً') {
            throw new RuntimeException('018 preserve note/fa mismatch on a1495605');
        }

        // Expected-text guard must skip custom-edited concept 7 and not create its split target
        if ((string)$db->query("SELECT content_text FROM contents WHERE concept_id = 7 AND language_code = 'es' AND content_type = 'term'")->fetchColumn() !== 'already custom edited' ||
            (int)$db->query("SELECT COUNT(*) FROM concepts WHERE public_id = '1a2aad75-2e76-5957-a76c-635353b0369a'")->fetchColumn() !== 0) {
            throw new RuntimeException('018 expected_es guard failed');
        }

        // Deactivated concept must set active = 0, status = 'archived', deleted_at != NULL, and populate vocabulary_obsolete_ids + vocabulary_changes
        if ((int)$db->query("SELECT COUNT(*) FROM concepts WHERE id = 4 AND active = 0 AND status = 'archived' AND deleted_at IS NOT NULL")->fetchColumn() !== 1) {
            throw new RuntimeException('018 archival mismatch on aca38c3c');
        }
        if ((string)$db->query("SELECT merged_into_public_id FROM vocabulary_obsolete_ids WHERE public_id = 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2'")->fetchColumn() !== '8dbcea22-59ba-44b6-958e-000c44e3965f') {
            throw new RuntimeException('018 vocabulary_obsolete_ids mismatch');
        }
        if ((int)$db->query("SELECT COUNT(*) FROM vocabulary_changes WHERE concept_public_id = 'aca38c3c-f6e3-4845-a48d-40b35ebbf2b2' AND operation = 'delete'")->fetchColumn() !== 1 ||
            (int)$db->query("SELECT COUNT(*) FROM vocabulary_changes WHERE concept_public_id = '57dd5ede-43b9-5bee-ae22-29bac1ff730a' AND operation = 'upsert'")->fetchColumn() !== 1) {
            throw new RuntimeException('018 vocabulary_changes mismatch');
        }

        // User progress tables untouched
        if ((int)$db->query("SELECT COUNT(*) FROM user_learning_states")->fetchColumn() !== 2 ||
            (int)$db->query("SELECT COUNT(*) FROM user_difficulty_states")->fetchColumn() !== 1 ||
            (int)$db->query("SELECT COUNT(*) FROM user_focus_concepts")->fetchColumn() !== 1) {
            throw new RuntimeException('018 unexpectedly modified user tables');
        }
        echo "MariaDB 018 end-to-end verification passed\n";
    } finally {
        $root->exec('DROP DATABASE IF EXISTS yadin_m018_test');
    }
}


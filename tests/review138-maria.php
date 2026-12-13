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

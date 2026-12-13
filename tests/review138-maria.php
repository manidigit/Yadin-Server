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

<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';
require_once dirname(__DIR__) . '/database/MigrationRunner.php';

use Yadin\Database\Connection;
use Yadin\Database\MigrationRunner;

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI only.\n");
}

$args = $argv;
array_shift($args);
$statusOnly = in_array('--status', $args, true);

$runner = new MigrationRunner(Connection::pdo(), YADIN_ROOT . '/database/migrations');

if ($statusOnly) {
    $status = $runner->status();
    echo json_encode($status, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . PHP_EOL;
    exit($status['ready'] ? 0 : 1);
}

$applied = $runner->migratePending();
echo json_encode([
    'applied' => $applied,
    'status' => $runner->status(),
], JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . PHP_EOL;

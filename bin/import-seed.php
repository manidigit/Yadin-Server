<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';

use Yadin\Database\Connection;
use Yadin\Services\SeedImportService;

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI only.\n");
}

$options = getopt('', ['manifest::', 'package::']);
$manifestPath = (string) ($options['manifest'] ?? (YADIN_ROOT . '/android-reference/seed/seed_manifest.json'));
$packagePath = (string) ($options['package'] ?? (YADIN_ROOT . '/android-reference/seed/vocabulary_seed.json.gz'));

$service = new SeedImportService(Connection::pdo());
$summary = $service->importFromManifestAndPackage($manifestPath, $packagePath);

echo json_encode($summary, JSON_PRETTY_PRINT | JSON_UNESCAPED_UNICODE) . PHP_EOL;

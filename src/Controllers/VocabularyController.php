<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\AuditLogger;
use Yadin\Services\SeedImportService;
use Yadin\Services\VocabularyPublisherService;
use Yadin\Services\VocabularyQueryService;
use Yadin\Support\Env;
use Yadin\Validation\Validator;

final class VocabularyController
{
    public function __construct(
        private readonly VocabularyQueryService $queryService,
        private readonly VocabularyPublisherService $publisherService,
        private readonly SeedImportService $seedImportService,
        private readonly AuditLogger $auditLogger
    ) {}

    public function manifest(Request $request): Response
    {
        return Response::json($this->queryService->getManifest());
    }

    public function categories(Request $request): Response
    {
        return Response::json([
            'items' => $this->queryService->getGlobalCategories(),
        ]);
    }

    public function snapshot(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 100, 500);
        return Response::json($this->queryService->getSnapshot($cursor, $limit));
    }

    public function changes(Request $request): Response
    {
        $sinceRaw = $request->query['sinceRevision'] ?? $request->query['since_revision'] ?? '0';
        if (!is_numeric($sinceRaw) || (int) $sinceRaw < 0) {
            throw new ApiException(
                'VALIDATION_ERROR',
                'Query parameter sinceRevision must be a non-negative integer.',
                422,
                ['field' => 'sinceRevision']
            );
        }
        $sinceRevision = (int) $sinceRaw;
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 100, 500);

        return Response::json($this->queryService->getChanges($sinceRevision, $cursor, $limit));
    }

    public function publish(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = $request->json(4194304); // 4 MiB max for curated publish batch
        $result = $this->publisherService->publishRevision($adminUserId, $body, $request->remoteIp);
        return Response::json($result, 201);
    }

    /**
     * Admin-only canonical seed import from verified local seed package.
     * Never accepts arbitrary filesystem paths from request input (prevents path traversal).
     */
    public function importSeed(Request $request): Response
    {
        $adminUserId = $request->userId();
        [$manifestPath, $packagePath] = $this->resolveTrustedSeedPaths();

        try {
            $result = $this->seedImportService->importFromManifestAndPackage(
                $manifestPath,
                $packagePath,
                $adminUserId
            );
        } catch (\RuntimeException|\JsonException $e) {
            throw new ApiException('SEED_IMPORT_FAILED', $e->getMessage(), 422);
        }

        $this->auditLogger->log(
            'admin_seed_imported',
            $adminUserId,
            $request->auth['deviceId'] ?? null,
            'vocabulary_revision',
            (string) $result['seedRevision'],
            $request->remoteIp,
            [
                'alreadyImported' => $result['alreadyImported'],
                'conceptsImported' => $result['conceptsImported'],
                'sha256' => $result['sha256'],
            ]
        );

        return Response::json($result, $result['alreadyImported'] ? 200 : 201);
    }

    /**
     * @return array{0: string, 1: string}
     */
    private function resolveTrustedSeedPaths(): array
    {
        $storageBase = trim((string) (Env::get('STORAGE_PATH', '') ?? ''));
        $candidates = [];
        if ($storageBase !== '') {
            $candidates[] = rtrim($storageBase, '/\\') . '/seed';
        }
        if (defined('YADIN_ROOT')) {
            $candidates[] = YADIN_ROOT . '/storage/seed';
            $candidates[] = YADIN_ROOT . '/android-reference/seed';
        }

        foreach ($candidates as $dir) {
            $realDir = realpath($dir);
            if ($realDir === false || !is_dir($realDir)) {
                continue;
            }
            $manifest = realpath($realDir . '/seed_manifest.json');
            $package = realpath($realDir . '/vocabulary_seed.json.gz');
            if (
                $manifest !== false
                && $package !== false
                && str_starts_with($manifest, $realDir . DIRECTORY_SEPARATOR)
                && str_starts_with($package, $realDir . DIRECTORY_SEPARATOR)
            ) {
                return [$manifest, $package];
            }
        }

        throw new ApiException(
            'SEED_NOT_FOUND',
            'Verified canonical seed files (seed_manifest.json and vocabulary_seed.json.gz) were not found in trusted storage.',
            404
        );
    }
}

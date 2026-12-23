<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\AuditLogger;
use Yadin\Services\AdminVocabularyDraftService;
use Yadin\Services\PersianCatalogAdminService;
use Yadin\Services\SeedImportService;
use Yadin\Services\VocabularyPublisherService;
use Yadin\Services\VocabularyQueryService;
use Yadin\Support\Env;
use Yadin\Support\SnapshotDiagnosticsLogger;
use Yadin\Validation\Validator;

final class VocabularyController
{
    public function __construct(
        private readonly VocabularyQueryService $queryService,
        private readonly VocabularyPublisherService $publisherService,
        private readonly SeedImportService $seedImportService,
        private readonly AuditLogger $auditLogger,
        private readonly ?AdminVocabularyDraftService $draftService = null,
        private readonly ?SnapshotDiagnosticsLogger $snapshotDiagnostics = null,
        private readonly ?PersianCatalogAdminService $persianAdminService = null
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

    public function persianMetadata(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 500, 1000);
        return Response::json($this->queryService->getCustomizedPersianMetadata($cursor, $limit));
    }

    /**
     * @param array<string, mixed> $query
     */
    private function parseCatalogLanguage(array $query): string
    {
        $raw = isset($query['lang']) && is_string($query['lang']) ? strtolower(trim($query['lang'])) : 'es';
        if ($raw === '') {
            return 'es';
        }
        if (!in_array($raw, ['es', 'fa'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'Query parameter lang must be es or fa.', 422, ['field' => 'lang']);
        }
        return $raw;
    }

    public function snapshot(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 100, 500);
        $lang = $this->parseCatalogLanguage($request->query);
        $diag = [
            'correlationId' => $request->correlationId,
            'endpoint' => '/api/v1/vocabulary/snapshot',
            'cursor' => $cursor,
            'limit' => $limit,
            'sinceRevision' => null,
            'stage' => 'snapshot:init',
            'conceptId' => null,
            'conceptPublicId' => null,
            'relatedPublicId' => null,
        ];

        try {
            $payload = $this->queryService->getSnapshot($cursor, $limit, $diag, $lang);
            $diag['stage'] = 'response:json_encode';
            $diag['conceptId'] = null;
            $diag['conceptPublicId'] = null;
            $diag['relatedPublicId'] = null;
            $encoded = json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
            );
            if ($encoded === false) {
                throw new \RuntimeException('Snapshot JSON encoding failed: ' . json_last_error_msg());
            }
            return new Response(200, [
                'Content-Type' => 'application/json; charset=utf-8',
                'Cache-Control' => 'no-store',
                'X-Content-Type-Options' => 'nosniff',
                'X-Frame-Options' => 'DENY',
                'Referrer-Policy' => 'no-referrer',
            ], $encoded);
        } catch (\Throwable $e) {
            if ($this->snapshotDiagnostics !== null && !($e instanceof ApiException && $e->statusCode < 500)) {
                $this->snapshotDiagnostics->recordFailure($e, $diag, $this->queryService->pdo());
            }
            throw $e;
        }
    }

    public function relations(Request $request): Response
    {
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 500, 1000);
        $conceptId = isset($request->query['conceptId']) && is_string($request->query['conceptId']) && trim($request->query['conceptId']) !== ''
            ? trim($request->query['conceptId'])
            : (isset($request->query['concept_id']) && is_string($request->query['concept_id']) ? trim($request->query['concept_id']) : null);
        $diag = [
            'correlationId' => $request->correlationId,
            'endpoint' => '/api/v1/vocabulary/relations',
            'cursor' => $cursor,
            'limit' => $limit,
            'sinceRevision' => null,
            'stage' => 'relations:query',
            'conceptId' => null,
            'conceptPublicId' => $conceptId,
            'relatedPublicId' => null,
        ];

        try {
            $payload = $this->queryService->getGlobalRelations($cursor, $limit, $conceptId);
            $diag['stage'] = 'response:json_encode';
            $diag['conceptPublicId'] = null;
            $encoded = json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
            );
            if ($encoded === false) {
                throw new \RuntimeException('Relations JSON encoding failed: ' . json_last_error_msg());
            }
            return new Response(200, [
                'Content-Type' => 'application/json; charset=utf-8',
                'Cache-Control' => 'no-store',
                'X-Content-Type-Options' => 'nosniff',
                'X-Frame-Options' => 'DENY',
                'Referrer-Policy' => 'no-referrer',
            ], $encoded);
        } catch (\Throwable $e) {
            if ($this->snapshotDiagnostics !== null && !($e instanceof ApiException && $e->statusCode < 500)) {
                $this->snapshotDiagnostics->recordFailure($e, $diag, $this->queryService->pdo());
            }
            throw $e;
        }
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
        $lang = $this->parseCatalogLanguage($request->query);
        $diag = [
            'correlationId' => $request->correlationId,
            'endpoint' => '/api/v1/vocabulary/changes',
            'cursor' => $cursor,
            'limit' => $limit,
            'sinceRevision' => $sinceRevision,
            'stage' => 'changes:init',
            'conceptId' => null,
            'conceptPublicId' => null,
            'relatedPublicId' => null,
        ];

        try {
            $payload = $this->queryService->getChanges($sinceRevision, $cursor, $limit, $diag, $lang);
            $diag['stage'] = 'response:json_encode';
            $diag['conceptId'] = null;
            $diag['conceptPublicId'] = null;
            $diag['relatedPublicId'] = null;
            $encoded = json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
            );
            if ($encoded === false) {
                throw new \RuntimeException('Changes JSON encoding failed: ' . json_last_error_msg());
            }
            return new Response(200, [
                'Content-Type' => 'application/json; charset=utf-8',
                'Cache-Control' => 'no-store',
                'X-Content-Type-Options' => 'nosniff',
                'X-Frame-Options' => 'DENY',
                'Referrer-Policy' => 'no-referrer',
            ], $encoded);
        } catch (\Throwable $e) {
            if ($this->snapshotDiagnostics !== null && !($e instanceof ApiException && $e->statusCode < 500)) {
                $this->snapshotDiagnostics->recordFailure($e, $diag, $this->queryService->pdo());
            }
            throw $e;
        }
    }

    /**
     * Admin-only read of bounded snapshot diagnostic entries (cPanel-friendly, zero SSH/log access needed).
     */
    public function snapshotDiagnostics(Request $request): Response
    {
        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        return Response::json($logger->readReport($this->queryService->pdo()));
    }

    /**
     * Admin-only read-only live probe for a specific (cursor, limit) page.
     * Never drops or alters concepts; returns exact sanitized failure stage/entry to authenticated admins.
     */
    public function probeSnapshot(Request $request): Response
    {
        $body = trim($request->body) !== '' ? $request->json(4096) : [];
        $cursorRaw = $body['cursor'] ?? 0;
        $limitRaw = $body['limit'] ?? 1;
        if (!is_int($cursorRaw) && !(is_string($cursorRaw) && ctype_digit($cursorRaw))) {
            throw new ApiException('VALIDATION_ERROR', 'cursor must be a non-negative integer.', 422, ['field' => 'cursor']);
        }
        if (!is_int($limitRaw) && !(is_string($limitRaw) && ctype_digit($limitRaw))) {
            throw new ApiException('VALIDATION_ERROR', 'limit must be a positive integer.', 422, ['field' => 'limit']);
        }
        $cursor = max(0, (int) $cursorRaw);
        $limit = max(1, min(100, (int) $limitRaw));

        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        $diag = [
            'correlationId' => $request->correlationId,
            'endpoint' => '/api/v1/admin/diagnostics/snapshot/probe',
            'cursor' => $cursor,
            'limit' => $limit,
            'sinceRevision' => null,
            'stage' => 'probe:init',
            'conceptId' => null,
            'conceptPublicId' => null,
            'relatedPublicId' => null,
        ];

        $started = microtime(true);
        try {
            $payload = $this->queryService->getSnapshot($cursor, $limit, $diag);
            $diag['stage'] = 'response:json_encode';
            $diag['conceptId'] = null;
            $diag['conceptPublicId'] = null;
            $diag['relatedPublicId'] = null;
            $encoded = json_encode(
                $payload,
                JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES | JSON_INVALID_UTF8_SUBSTITUTE
            );
            $jsonError = $encoded === false ? json_last_error_msg() : null;
            $elapsedMs = round((microtime(true) - $started) * 1000.0, 2);

            if ($encoded === false) {
                throw new \RuntimeException('Snapshot probe JSON encoding failed: ' . $jsonError);
            }

            $items = is_array($payload['items'] ?? null) ? $payload['items'] : [];
            $firstItem = $items[0] ?? null;
            return Response::json([
                'ok' => true,
                'cursor' => $cursor,
                'limit' => $limit,
                'revisionNumber' => (int) ($payload['revisionNumber'] ?? 0),
                'itemCount' => count($items),
                'hasMore' => (bool) ($payload['hasMore'] ?? false),
                'nextCursor' => $payload['nextCursor'] ?? null,
                'hasCategories' => array_key_exists('categories', $payload),
                'firstConceptPublicId' => is_array($firstItem) ? ($firstItem['id'] ?? null) : null,
                'firstConceptContentsCount' => is_array($firstItem) && is_array($firstItem['contents'] ?? null) ? count($firstItem['contents']) : 0,
                'firstConceptRelationsCount' => is_array($firstItem) && is_array($firstItem['relations'] ?? null) ? count($firstItem['relations']) : 0,
                'jsonBytes' => strlen($encoded),
                'elapsedMs' => $elapsedMs,
                'runtime' => $logger->probeRuntime($this->queryService->pdo()),
            ]);
        } catch (\Throwable $e) {
            $elapsedMs = round((microtime(true) - $started) * 1000.0, 2);
            $entry = $logger->recordFailure($e, $diag, $this->queryService->pdo(), true);
            return Response::json([
                'ok' => false,
                'cursor' => $cursor,
                'limit' => $limit,
                'elapsedMs' => $elapsedMs,
                'diagnosticsEnabled' => $logger->isEnabled(),
                'failure' => $entry,
            ]);
        }
    }

    /**
     * Admin-only read-only probe for both independent concept_relations hydration branches
     * (source_concept_id IN and target_concept_id IN with is_bidirectional = 1), including EXPLAIN plans.
     */
    public function probeRelations(Request $request): Response
    {
        $body = trim($request->body) !== '' ? $request->json(4096) : [];
        $cursorRaw = $body['cursor'] ?? 0;
        $limitRaw = $body['limit'] ?? 1;
        if (!is_int($cursorRaw) && !(is_string($cursorRaw) && ctype_digit($cursorRaw))) {
            throw new ApiException('VALIDATION_ERROR', 'cursor must be a non-negative integer.', 422, ['field' => 'cursor']);
        }
        if (!is_int($limitRaw) && !(is_string($limitRaw) && ctype_digit($limitRaw))) {
            throw new ApiException('VALIDATION_ERROR', 'limit must be a positive integer.', 422, ['field' => 'limit']);
        }
        $cursor = max(0, (int) $cursorRaw);
        $limit = max(1, min(100, (int) $limitRaw));
        $lang = $this->resolveDiagnosticLanguage($body['lang'] ?? null);

        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        $started = microtime(true);
        try {
            $report = $this->queryService->probeRelationsForCursor($cursor, $limit, $lang);
            $report['elapsedMs'] = round((microtime(true) - $started) * 1000.0, 2);
            $report['runtime'] = $logger->probeRuntime($this->queryService->pdo());
            return Response::json($report);
        } catch (\Throwable $e) {
            $elapsedMs = round((microtime(true) - $started) * 1000.0, 2);
            $diag = [
                'correlationId' => $request->correlationId,
                'endpoint' => '/api/v1/admin/diagnostics/snapshot/probe-relations',
                'cursor' => $cursor,
                'limit' => $limit,
                'sinceRevision' => null,
                'stage' => 'probeRelations:execute',
                'conceptId' => null,
                'conceptPublicId' => null,
                'relatedPublicId' => null,
            ];
            $entry = $logger->recordFailure($e, $diag, $this->queryService->pdo(), true);
            return Response::json([
                'ok' => false,
                'cursor' => $cursor,
                'limit' => $limit,
                'elapsedMs' => $elapsedMs,
                'diagnosticsEnabled' => $logger->isEnabled(),
                'failure' => $entry,
            ]);
        }
    }

    /**
     * Admin-only read-only breakdown explaining exact causes behind any Manifest/Snapshot
     * relation discrepancy. Never deletes or modifies any database row.
     */
    public function relationsAudit(Request $request): Response
    {
        $lang = $this->resolveDiagnosticLanguage($request->query['lang'] ?? null);
        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        $started = microtime(true);
        try {
            $report = $this->queryService->auditGlobalRelationsBreakdown($lang);
            $report['elapsedMs'] = round((microtime(true) - $started) * 1000.0, 2);
            $report['runtime'] = $logger->probeRuntime($this->queryService->pdo());
            return Response::json($report);
        } catch (\Throwable $e) {
            $elapsedMs = round((microtime(true) - $started) * 1000.0, 2);
            $diag = [
                'correlationId' => $request->correlationId,
                'endpoint' => '/api/v1/admin/diagnostics/snapshot/relations-audit',
                'cursor' => null,
                'limit' => null,
                'sinceRevision' => null,
                'stage' => 'relationsAudit:execute',
                'conceptId' => null,
                'conceptPublicId' => null,
                'relatedPublicId' => null,
            ];
            $entry = $logger->recordFailure($e, $diag, $this->queryService->pdo(), true);
            return Response::json([
                'ok' => false,
                'languageCode' => $lang,
                'elapsedMs' => $elapsedMs,
                'diagnosticsEnabled' => $logger->isEnabled(),
                'failure' => $entry,
            ]);
        }
    }

    /**
     * Admin-only read-only dual-ID integrity audit comparing numeric internal FKs
     * against stored public_id UUIDs across concept_relations, translations, and
     * all other dual-ID tables. Never deletes or modifies any database row.
     */
    public function dualIdAudit(Request $request): Response
    {
        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        $started = microtime(true);
        try {
            $report = $this->queryService->auditDualIdIntegrity();
            $report['elapsedMs'] = round((microtime(true) - $started) * 1000.0, 2);
            $report['runtime'] = $logger->probeRuntime($this->queryService->pdo());
            return Response::json($report);
        } catch (\Throwable $e) {
            $elapsedMs = round((microtime(true) - $started) * 1000.0, 2);
            $diag = [
                'correlationId' => $request->correlationId,
                'endpoint' => '/api/v1/admin/diagnostics/snapshot/dual-id-audit',
                'cursor' => null,
                'limit' => null,
                'sinceRevision' => null,
                'stage' => 'dualIdAudit:execute',
                'conceptId' => null,
                'conceptPublicId' => null,
                'relatedPublicId' => null,
            ];
            $entry = $logger->recordFailure($e, $diag, $this->queryService->pdo(), true);
            return Response::json([
                'ok' => false,
                'elapsedMs' => $elapsedMs,
                'diagnosticsEnabled' => $logger->isEnabled(),
                'failure' => $entry,
            ]);
        }
    }

    private function resolveDiagnosticLanguage(mixed $raw): string
    {
        if ($raw === null || (is_string($raw) && trim($raw) === '')) {
            return VocabularyQueryService::DEFAULT_GLOBAL_LANGUAGE;
        }
        if (!is_string($raw)) {
            throw new ApiException('VALIDATION_ERROR', 'lang must be a string language code.', 422, ['field' => 'lang']);
        }
        $lang = strtolower(trim($raw));
        if (!in_array($lang, ['es', 'fa'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'lang must be "es" or "fa".', 422, ['field' => 'lang']);
        }
        return $lang;
    }

    /**
     * Admin-only clear of the bounded snapshot diagnostic log buffer.
     */
    public function clearSnapshotDiagnostics(Request $request): Response
    {
        $logger = $this->snapshotDiagnostics ?? new SnapshotDiagnosticsLogger();
        return Response::json($logger->clear());
    }

    public function publish(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = $request->json(4194304); // 4 MiB max for curated publish batch
        $result = $this->publisherService->publishRevision($adminUserId, $body, $request->remoteIp);
        return Response::json($result, 201);
    }

    public function listDrafts(Request $request): Response
    {
        return Response::json($this->requireDraftService()->listDrafts());
    }

    public function stageDraft(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = $request->json(262144); // 256 KiB max per single concept draft
        $operation = strtolower(trim((string) ($body['operation'] ?? 'upsert')));
        if (!in_array($operation, ['upsert', 'delete'], true)) {
            throw new ApiException('VALIDATION_ERROR', 'operation must be "upsert" or "delete".', 422, ['field' => 'operation']);
        }

        if ($operation === 'delete') {
            $conceptId = Validator::requiredUuid((string) ($body['conceptId'] ?? ''), 'conceptId');
            $result = $this->requireDraftService()->stageDelete($adminUserId, $conceptId, $request->remoteIp);
            return Response::json($result, 200);
        }

        $concept = $body['concept'] ?? null;
        if (!is_array($concept)) {
            throw new ApiException('VALIDATION_ERROR', 'concept object is required for upsert drafts.', 422, ['field' => 'concept']);
        }
        $result = $this->requireDraftService()->stageUpsert($adminUserId, $concept, $request->remoteIp);
        return Response::json($result, 200);
    }

    public function stageDraftsBatch(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = $request->json(4194304); // 4 MiB max per batch of up to 500 drafts
        $concepts = $body['concepts'] ?? null;
        if (!is_array($concepts)) {
            throw new ApiException('VALIDATION_ERROR', 'concepts array is required for batch draft staging.', 422, ['field' => 'concepts']);
        }
        $result = $this->requireDraftService()->stageBatch($adminUserId, $concepts, $request->remoteIp);
        return Response::json($result, 200);
    }

    public function removeDraft(Request $request): Response
    {
        $adminUserId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        $result = $this->requireDraftService()->removeDraft($adminUserId, $publicId, $request->remoteIp);
        return Response::json($result, 200);
    }

    public function clearDrafts(Request $request): Response
    {
        $adminUserId = $request->userId();
        $result = $this->requireDraftService()->clearDrafts($adminUserId, $request->remoteIp);
        return Response::json($result, 200);
    }

    public function publishDrafts(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = trim($request->body) !== '' ? $request->json(65536) : [];
        $result = $this->requireDraftService()->publishAllDrafts($adminUserId, $body, $request->remoteIp);
        return Response::json($result, 201);
    }

    public function listPersianCatalog(Request $request): Response
    {
        return Response::json($this->requirePersianAdminService()->listEntries($request->query));
    }

    public function updatePersianCatalog(Request $request): Response
    {
        $adminUserId = $request->userId();
        $body = $request->json(524288); // 512 KiB max per Persian catalog batch update
        $result = $this->requirePersianAdminService()->updateEntries($adminUserId, $body, $request->remoteIp);
        return Response::json($result, 200);
    }

    private function requirePersianAdminService(): PersianCatalogAdminService
    {
        if ($this->persianAdminService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Persian catalog admin service is not configured.', 500);
        }
        return $this->persianAdminService;
    }

    private function requireDraftService(): AdminVocabularyDraftService
    {
        if ($this->draftService === null) {
            throw new ApiException('INTERNAL_ERROR', 'Vocabulary draft service is not configured.', 500);
        }
        return $this->draftService;
    }

    /**
     * Admin-only canonical seed import from verified local seed package.
     * Never accepts arbitrary filesystem paths from request input (prevents path traversal).
     */
    public function importSeed(Request $request): Response
    {
        $adminUserId = $request->userId();
        [$manifestPath, $packagePath] = $this->resolveTrustedSeedPaths();
        $relationsOnly = ($request->query['mode'] ?? null) === 'relations';

        try {
            $result = $this->seedImportService->importFromManifestAndPackage(
                $manifestPath,
                $packagePath,
                $adminUserId,
                $relationsOnly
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
                'relationsOnly' => $relationsOnly,
                'relationsImported' => $result['relationsImported'] ?? 0,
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

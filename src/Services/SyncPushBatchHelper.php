<?php
declare(strict_types=1);

namespace Yadin\Services;

use PDO;
use Yadin\Http\ApiException;
use Yadin\Support\Uuid;

/**
 * Orchestrates idempotent sync push batches, per-operation structural validation,
 * transaction boundaries, and error recording for SyncService without changing behavior.
 */
final class SyncPushBatchHelper
{
    /**
     * @param list<mixed> $operations
     * @param list<string> $forbiddenGlobalTypes
     * @param callable(int, string, string, string, ?int, array<string, mixed>, string): array<string, mixed> $dispatcher
     * @param callable(string, string, string, string, array<string, mixed>): void $cachePrefetchedOp
     * @param callable(): void $resetConceptIdCache
     * @return array{results: list<array<string, mixed>>, prefetchedOps: array<string, array{entity_type: string, entity_id: string, status: string, result_json: ?string}>}
     */
    public static function executeOperations(
        PDO $pdo,
        int $userId,
        ?int $deviceId,
        array $operations,
        array $forbiddenGlobalTypes,
        string $now,
        callable $dispatcher,
        callable $cachePrefetchedOp,
        callable $resetConceptIdCache
    ): array {
        $prefetchedOps = SyncPayloadFormatters::prefetchOperations($pdo, $userId, $operations);
        $results = [];

        foreach ($operations as $idx => $rawOp) {
            if (!is_array($rawOp)) {
                $results[] = [
                    'index' => $idx,
                    'operationId' => null,
                    'status' => 'rejected',
                    'code' => 'VALIDATION_ERROR',
                    'message' => 'Operation entry must be a JSON object.',
                ];
                continue;
            }

            $opIdRaw = is_string($rawOp['operationId'] ?? null) ? strtolower(trim($rawOp['operationId'])) : '';
            if (!Uuid::isValid($opIdRaw)) {
                $results[] = [
                    'index' => $idx,
                    'operationId' => $opIdRaw !== '' ? $opIdRaw : null,
                    'status' => 'rejected',
                    'code' => 'VALIDATION_ERROR',
                    'message' => 'operationId must be a valid UUID.',
                ];
                continue;
            }

            $entityType = is_string($rawOp['entityType'] ?? null) ? strtolower(trim($rawOp['entityType'])) : '';
            $entityId = is_string($rawOp['entityId'] ?? null) ? trim($rawOp['entityId']) : '';
            $operation = is_string($rawOp['operation'] ?? null) ? strtolower(trim($rawOp['operation'])) : 'upsert';
            $baseVersion = array_key_exists('baseVersion', $rawOp) && $rawOp['baseVersion'] !== null
                ? (is_int($rawOp['baseVersion']) ? $rawOp['baseVersion'] : -1)
                : null;
            $payload = is_array($rawOp['payload'] ?? null) ? $rawOp['payload'] : [];

            if (isset($prefetchedOps[$opIdRaw])) {
                $existingOp = $prefetchedOps[$opIdRaw];
                $cached = is_string($existingOp['result_json']) && $existingOp['result_json'] !== ''
                    ? json_decode($existingOp['result_json'], true)
                    : null;
                if (!is_array($cached)) {
                    $cached = [
                        'entityType' => (string) $existingOp['entity_type'],
                        'entityId' => (string) $existingOp['entity_id'],
                    ];
                }
                $results[] = array_merge(
                    $cached,
                    [
                        'index' => $idx,
                        'operationId' => $opIdRaw,
                        'status' => 'duplicate',
                    ]
                );
                continue;
            }

            if (in_array($entityType, $forbiddenGlobalTypes, true)) {
                $res = [
                    'index' => $idx,
                    'operationId' => $opIdRaw,
                    'entityType' => $entityType,
                    'entityId' => $entityId,
                    'status' => 'rejected',
                    'code' => 'FORBIDDEN_ENTITY_TYPE',
                    'message' => 'Global vocabulary cannot be modified through personal sync.',
                ];
                SyncPayloadFormatters::recordOperation($pdo, $userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                $cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                $prefetchedOps[$opIdRaw] = self::makePrefetchEntry($entityType, $entityId, 'rejected', $res);
                $results[] = $res;
                continue;
            }

            if ($entityId === '' || strlen($entityId) > 64) {
                $safeEntityId = substr($entityId, 0, 64);
                $res = [
                    'index' => $idx,
                    'operationId' => $opIdRaw,
                    'entityType' => $entityType,
                    'entityId' => $entityId,
                    'status' => 'rejected',
                    'code' => 'VALIDATION_ERROR',
                    'message' => 'entityId must be between 1 and 64 characters.',
                ];
                SyncPayloadFormatters::recordOperation($pdo, $userId, $deviceId, $opIdRaw, $entityType, $safeEntityId, $operation, 'rejected', $res, $now);
                $cachePrefetchedOp($opIdRaw, $entityType, $safeEntityId, 'rejected', $res);
                $prefetchedOps[$opIdRaw] = self::makePrefetchEntry($entityType, $safeEntityId, 'rejected', $res);
                $results[] = $res;
                continue;
            }

            if ($baseVersion !== null && $baseVersion < 0) {
                $res = [
                    'index' => $idx,
                    'operationId' => $opIdRaw,
                    'entityType' => $entityType,
                    'entityId' => $entityId,
                    'status' => 'rejected',
                    'code' => 'VALIDATION_ERROR',
                    'message' => 'baseVersion must be a non-negative integer.',
                ];
                SyncPayloadFormatters::recordOperation($pdo, $userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                $cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                $prefetchedOps[$opIdRaw] = self::makePrefetchEntry($entityType, $entityId, 'rejected', $res);
                $results[] = $res;
                continue;
            }

            $pdo->beginTransaction();
            try {
                $res = $dispatcher($idx, $opIdRaw, $entityType, $entityId, $operation, $baseVersion, $payload);
                $status = (string) $res['status'];
                SyncPayloadFormatters::recordOperation($pdo, $userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, $status, $res, $now);
                $pdo->commit();
                $cachePrefetchedOp($opIdRaw, $entityType, $entityId, $status, $res);
                $prefetchedOps[$opIdRaw] = self::makePrefetchEntry($entityType, $entityId, $status, $res);
                if ($entityType === 'personal_concept' && $status === 'applied') {
                    $resetConceptIdCache();
                }
                $results[] = $res;
            } catch (ApiException $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                $res = [
                    'index' => $idx,
                    'operationId' => $opIdRaw,
                    'entityType' => $entityType,
                    'entityId' => $entityId,
                    'status' => 'rejected',
                    'code' => $e->errorCode,
                    'message' => $e->getMessage(),
                ];
                SyncPayloadFormatters::recordOperation($pdo, $userId, $deviceId, $opIdRaw, $entityType, $entityId, $operation, 'rejected', $res, $now);
                $cachePrefetchedOp($opIdRaw, $entityType, $entityId, 'rejected', $res);
                $prefetchedOps[$opIdRaw] = self::makePrefetchEntry($entityType, $entityId, 'rejected', $res);
                $results[] = $res;
            } catch (\Throwable $e) {
                if ($pdo->inTransaction()) {
                    $pdo->rollBack();
                }
                throw $e;
            }
        }

        return [
            'results' => $results,
            'prefetchedOps' => $prefetchedOps,
        ];
    }

    /**
     * @param array<string, mixed> $result
     * @return array{entity_type: string, entity_id: string, status: string, result_json: ?string}
     */
    private static function makePrefetchEntry(string $entityType, string $entityId, string $status, array $result): array
    {
        $allowedStatuses = ['applied', 'duplicate', 'conflict', 'rejected'];
        $safeStatus = in_array($status, $allowedStatuses, true) ? $status : 'rejected';
        return [
            'entity_type' => substr($entityType, 0, 64),
            'entity_id' => substr($entityId, 0, 64),
            'status' => $safeStatus,
            'result_json' => $safeStatus === 'applied' ? null : json_encode($result, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES),
        ];
    }
}

<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Services\SyncService;
use Yadin\Validation\Validator;

final class SyncController
{
    public function __construct(
        private readonly SyncService $syncService
    ) {}

    public function pull(Request $request): Response
    {
        $userId = $request->userId();
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 100, 500);
        return Response::json($this->syncService->pull($userId, $cursor, $limit));
    }

    public function push(Request $request): Response
    {
        $userId = $request->userId();
        $deviceId = isset($request->auth['deviceId']) ? (int) $request->auth['deviceId'] : null;
        $body = $request->json(2097152); // 2 MiB max per sync batch

        $operations = $body['operations'] ?? null;
        if (!is_array($operations) || !array_is_list($operations)) {
            throw new ApiException(
                'VALIDATION_ERROR',
                'Field operations must be a JSON array.',
                422,
                ['field' => 'operations']
            );
        }

        return Response::json($this->syncService->push($userId, $deviceId, $operations));
    }
}

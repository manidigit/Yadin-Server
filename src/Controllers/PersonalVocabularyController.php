<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Services\PersonalVocabularyService;
use Yadin\Services\SubscriptionEvaluator;
use Yadin\Validation\Validator;

final class PersonalVocabularyController
{
    public function __construct(
        private readonly PersonalVocabularyService $service,
        private readonly ?SubscriptionEvaluator $subscriptionEvaluator = null
    ) {}

    public function list(Request $request): Response
    {
        $userId = $request->userId();
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 50, 200);
        $search = isset($request->query['q']) && is_string($request->query['q']) ? trim($request->query['q']) : null;
        if ($search !== null && mb_strlen($search, 'UTF-8') > 120) {
            throw new ApiException('VALIDATION_ERROR', 'Search query is too long.', 422, ['field' => 'q']);
        }
        $includeDeletedRaw = strtolower((string) ($request->query['includeDeleted'] ?? 'false'));
        $includeDeleted = in_array($includeDeletedRaw, ['1', 'true', 'yes'], true);

        return Response::json($this->service->list($userId, $cursor, $limit, $search, $includeDeleted));
    }

    public function get(Request $request): Response
    {
        $userId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        return Response::json(['concept' => $this->service->getOwned($userId, $publicId)]);
    }

    public function create(Request $request): Response
    {
        $userId = $request->userId();
        $body = $request->json(131072); // 128 KiB
        $created = $this->service->create($userId, $body);
        return Response::json(['concept' => $created], 201);
    }

    public function importBatch(Request $request): Response
    {
        $userId = $request->userId();
        if ($this->subscriptionEvaluator !== null) {
            $this->subscriptionEvaluator->requireEntitlement(
                $userId,
                'canBatchImport',
                'Batch vocabulary import requires an active subscription.'
            );
        }

        $body = $request->json(2097152); // 2 MiB max
        $items = $body['items'] ?? $body['concepts'] ?? null;
        if (!is_array($items) || !array_is_list($items) || $items === []) {
            throw new ApiException('VALIDATION_ERROR', 'Field items must be a non-empty JSON array.', 422, ['field' => 'items']);
        }
        if (count($items) > 200) {
            throw new ApiException('VALIDATION_ERROR', 'Batch import is limited to 200 items per request.', 422, ['field' => 'items']);
        }

        $created = [];
        foreach ($items as $idx => $entry) {
            if (!is_array($entry)) {
                throw new ApiException('VALIDATION_ERROR', "Item at index {$idx} must be an object.", 422, ['field' => 'items']);
            }
            $created[] = $this->service->create($userId, $entry, true);
        }

        return Response::json([
            'importedCount' => count($created),
            'concepts' => $created,
        ], 201);
    }

    public function update(Request $request): Response
    {
        $userId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        $body = $request->json(131072);
        $updated = $this->service->update($userId, $publicId, $body);
        return Response::json(['concept' => $updated]);
    }

    public function delete(Request $request): Response
    {
        $userId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        $this->service->delete($userId, $publicId);
        return Response::empty(204);
    }

    public function changes(Request $request): Response
    {
        $userId = $request->userId();
        $cursor = Validator::paginationCursor($request->query);
        $limit = Validator::paginationLimit($request->query, 100, 500);
        return Response::json($this->service->changes($userId, $cursor, $limit));
    }

    public function listCategories(Request $request): Response
    {
        $userId = $request->userId();
        return Response::json([
            'items' => $this->service->listCategories($userId),
        ]);
    }

    public function createCategory(Request $request): Response
    {
        $userId = $request->userId();
        $body = $request->json(16384);
        $name = Validator::requiredString($body, 'name', 1, 160);
        $publicId = Validator::optionalString($body, 'id', 36);
        $sortOrder = isset($body['sortOrder']) && is_int($body['sortOrder']) ? $body['sortOrder'] : 100;

        $category = $this->service->createCategory($userId, $name, $publicId, $sortOrder);
        return Response::json(['category' => $category], 201);
    }

    public function updateCategory(Request $request): Response
    {
        $userId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        $body = $request->json(16384);
        $name = Validator::optionalString($body, 'name', 160);
        $sortOrder = array_key_exists('sortOrder', $body) && is_numeric($body['sortOrder']) ? (int) $body['sortOrder'] : null;
        if ($name === null && $sortOrder === null) {
            throw new ApiException('VALIDATION_ERROR', 'At least one of name or sortOrder must be provided.', 422);
        }

        $category = $this->service->updateCategory($userId, $publicId, $name, $sortOrder);
        return Response::json(['category' => $category]);
    }

    public function deleteCategory(Request $request): Response
    {
        $userId = $request->userId();
        $publicId = Validator::requiredUuid((string) ($request->param('publicId') ?? ''), 'publicId');
        $this->service->deleteCategory($userId, $publicId);
        return Response::empty(204);
    }
}

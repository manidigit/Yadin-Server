<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Services\SettingsService;

final class SettingsController
{
    public function __construct(
        private readonly SettingsService $settingsService
    ) {}

    public function get(Request $request): Response
    {
        $userId = $request->userId();
        return Response::json([
            'settings' => $this->settingsService->getAll($userId),
        ]);
    }

    public function put(Request $request): Response
    {
        $userId = $request->userId();
        $body = $request->json(131072);

        $settings = $body['settings'] ?? null;
        if (!is_array($settings) || array_is_list($settings) || $settings === []) {
            throw new ApiException(
                'VALIDATION_ERROR',
                'Field settings must be a non-empty JSON object.',
                422,
                ['field' => 'settings']
            );
        }

        $updated = $this->settingsService->upsertSettings($userId, $settings);
        return Response::json(['settings' => $updated]);
    }
}

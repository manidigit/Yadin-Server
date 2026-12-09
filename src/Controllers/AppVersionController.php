<?php
declare(strict_types=1);

namespace Yadin\Controllers;

use Yadin\Http\ApiException;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Security\AuditLogger;
use Yadin\Services\AppVersionService;
use Yadin\Validation\Validator;

/**
 * Exposes public Android app release metadata (GET /api/v1/app/version)
 * and admin release publishing (PUT /api/v1/admin/app/version).
 */
final class AppVersionController
{
    public function __construct(
        private readonly AppVersionService $service,
        private readonly AuditLogger $auditLogger
    ) {}

    public function latest(Request $request): Response
    {
        return Response::json(
            $this->service->getLatestManifest(),
            200,
            ['Cache-Control' => 'no-cache, must-revalidate']
        );
    }

    public function update(Request $request): Response
    {
        $body = $request->json();

        if (!array_key_exists('versionCode', $body)) {
            throw new ApiException('VALIDATION_ERROR', "Field 'versionCode' is required.", 422, ['field' => 'versionCode']);
        }
        $versionCode = Validator::requiredInt($body, 'versionCode', 1, 9999999);
        $versionName = Validator::requiredString($body, 'versionName', 1, 32);
        $apkUrl = Validator::requiredString($body, 'apkUrl', 10, 500);

        $patch = [
            'versionCode' => $versionCode,
            'versionName' => $versionName,
            'apkUrl' => $apkUrl,
        ];

        if (array_key_exists('minSupportedVersionCode', $body) && $body['minSupportedVersionCode'] !== null) {
            $patch['minSupportedVersionCode'] = Validator::requiredInt($body, 'minSupportedVersionCode', 1, $versionCode);
        }
        if (array_key_exists('mandatory', $body)) {
            $patch['mandatory'] = (bool) $body['mandatory'];
        }
        if (array_key_exists('sha256', $body)) {
            $patch['sha256'] = Validator::optionalString($body, 'sha256', 64) ?? '';
        }
        if (array_key_exists('sizeBytes', $body) && $body['sizeBytes'] !== null) {
            $patch['sizeBytes'] = Validator::requiredInt($body, 'sizeBytes', 0, 1024 * 1024 * 1024);
        }
        if (array_key_exists('releaseNotesFa', $body)) {
            $patch['releaseNotesFa'] = Validator::optionalString($body, 'releaseNotesFa', 2000) ?? '';
        }
        if (array_key_exists('releaseNotesEn', $body)) {
            $patch['releaseNotesEn'] = Validator::optionalString($body, 'releaseNotesEn', 2000) ?? '';
        }

        $updated = $this->service->updateManifest($patch);

        $actorUserId = $request->userId();
        $deviceId = isset($request->auth['deviceId']) ? (int) $request->auth['deviceId'] : null;
        $this->auditLogger->log(
            'admin.app_version.updated',
            $actorUserId,
            $deviceId,
            'app_version',
            (string) $updated['versionCode'],
            $request->remoteIp,
            [
                'versionCode' => $updated['versionCode'],
                'versionName' => $updated['versionName'],
                'mandatory' => $updated['mandatory'],
            ]
        );

        return Response::json($updated);
    }
}

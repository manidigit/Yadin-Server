<?php
declare(strict_types=1);

use Yadin\App;
use Yadin\Database\Connection;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Support\SnapshotDiagnosticsLogger;
use Yadin\Support\Uuid;

$yadinCompleted = false;
$yadinHandledError = false;

$yadinEmitFallbackError = static function (string $correlationId, string $rawPath): void {
    if (headers_sent()) {
        return;
    }

    if (strpos($rawPath, '/api/') !== false) {
        if (class_exists(Response::class)) {
            Response::error('INTERNAL_ERROR', 'An unexpected internal error occurred.', 500, [], $correlationId)->send();
        } else {
            http_response_code(500);
            header('Content-Type: application/json; charset=utf-8');
            header('Cache-Control: no-store');
            echo json_encode([
                'error' => [
                    'code' => 'INTERNAL_ERROR',
                    'message' => 'An unexpected internal error occurred.',
                    'correlationId' => $correlationId,
                ],
            ]);
        }
    } else {
        http_response_code(500);
        header('Content-Type: text/plain; charset=utf-8');
        header('Cache-Control: no-store');
        echo 'Internal server error.';
    }
};

register_shutdown_function(static function () use (&$yadinCompleted, &$yadinHandledError, $yadinEmitFallbackError): void {
    if ($yadinCompleted || $yadinHandledError) {
        return;
    }

    $lastError = error_get_last();
    $fatalTypes = [
        E_ERROR,
        E_PARSE,
        E_CORE_ERROR,
        E_COMPILE_ERROR,
        E_USER_ERROR,
        E_RECOVERABLE_ERROR,
    ];
    $isFatal = is_array($lastError) && in_array((int) ($lastError['type'] ?? 0), $fatalTypes, true);

    $correlationId = class_exists(Uuid::class) ? Uuid::v4() : bin2hex(random_bytes(8));
    $rawPath = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');

    if ($isFatal) {
        error_log(sprintf(
            '[Yadin][%s][shutdown] PHP %s fatal(%d): %s in %s:%d',
            $correlationId,
            PHP_VERSION,
            (int) $lastError['type'],
            (string) ($lastError['message'] ?? 'unknown'),
            (string) ($lastError['file'] ?? 'unknown'),
            (int) ($lastError['line'] ?? 0)
        ));
    } else {
        error_log(sprintf(
            '[Yadin][%s][shutdown] PHP %s premature exit before response completed on %s',
            $correlationId,
            PHP_VERSION,
            substr($rawPath, 0, 120)
        ));
    }

    $yadinEmitFallbackError($correlationId, $rawPath);
});

try {
    require __DIR__ . '/bootstrap/app.php';

    $request = Request::fromGlobals();
    $router = App::createRouter(static fn(): \PDO => Connection::pdo());
    $router->dispatch($request)->send();
    $yadinCompleted = true;
} catch (\Throwable $e) {
    $yadinHandledError = true;
    $correlationId = class_exists(Uuid::class) ? Uuid::v4() : bin2hex(random_bytes(8));
    $rawPath = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
    error_log(sprintf(
        '[Yadin][%s][bootstrap] PHP %s %s: %s',
        $correlationId,
        PHP_VERSION,
        get_class($e),
        $e->getMessage()
    ));

    if (
        class_exists(SnapshotDiagnosticsLogger::class)
        && (strpos($rawPath, '/api/v1/vocabulary/snapshot') !== false
            || strpos($rawPath, '/api/v1/vocabulary/changes') !== false
            || strpos($rawPath, '/api/v1/vocabulary/relations') !== false)
    ) {
        try {
            (new SnapshotDiagnosticsLogger())->recordFailure($e, [
                'correlationId' => $correlationId,
                'endpoint' => substr($rawPath, 0, 80),
                'cursor' => isset($_GET['cursor']) && is_numeric($_GET['cursor']) ? (int) $_GET['cursor'] : null,
                'limit' => isset($_GET['limit']) && is_numeric($_GET['limit']) ? (int) $_GET['limit'] : null,
                'sinceRevision' => isset($_GET['sinceRevision']) && is_numeric($_GET['sinceRevision']) ? (int) $_GET['sinceRevision'] : null,
                'stage' => 'index:bootstrap',
            ], null, true);
        } catch (\Throwable $ignored) {
            // Never mask bootstrap fallback response.
        }
    }

    $yadinEmitFallbackError($correlationId, $rawPath);
}

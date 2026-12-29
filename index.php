<?php
declare(strict_types=1);

use Yadin\App;
use Yadin\Database\Connection;
use Yadin\Http\Request;
use Yadin\Http\Response;
use Yadin\Support\SnapshotDiagnosticsLogger;
use Yadin\Support\Uuid;

try {
    require __DIR__ . '/bootstrap/app.php';

    $request = Request::fromGlobals();
    $router = App::createRouter(static fn(): \PDO => Connection::pdo());
    $router->dispatch($request)->send();
} catch (\Throwable $e) {
    $correlationId = class_exists(Uuid::class) ? Uuid::v4() : bin2hex(random_bytes(8));
    $rawPath = (string) (parse_url((string) ($_SERVER['REQUEST_URI'] ?? '/'), PHP_URL_PATH) ?: '/');
    error_log(sprintf('[Yadin][%s][bootstrap] %s: %s', $correlationId, $e::class, $e->getMessage()));

    if (
        class_exists(SnapshotDiagnosticsLogger::class)
        && (str_contains($rawPath, '/api/v1/vocabulary/snapshot')
            || str_contains($rawPath, '/api/v1/vocabulary/changes')
            || str_contains($rawPath, '/api/v1/vocabulary/relations'))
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
        } catch (\Throwable) {
            // Never mask bootstrap fallback response.
        }
    }

    if (str_contains($rawPath, '/api/')) {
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
        echo 'Internal server error.';
    }
}


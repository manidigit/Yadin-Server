<?php
declare(strict_types=1);

require __DIR__ . '/bootstrap/app.php';

use Yadin\\Database\\Connection;
use Yadin\\Http\\Request;
use Yadin\\Http\\Router;
use Yadin\\Http\\Response;

$request = Request::fromGlobals();
$router = new Router();

// Liveness: confirms that PHP and the API front controller are running.
$router->get('/api/v1/health', static function (): Response {
    return Response::json([
        'status' => 'ok',
        'service' => 'yadin-api',
        'version' => '1.0.0',
        'timestamp' => gmdate(DATE_ATOM),
    ]);
});

// Readiness: verifies a real MariaDB connection without exposing credentials or errors.
$router->get('/api/v1/ready', static function (): Response {
    try {
        Connection::pdo()->query('SELECT 1');
        return Response::json([
            'status' => 'ready',
            'checks' => ['database' => 'ok'],
            'timestamp' => gmdate(DATE_ATOM),
        ]);
    } catch (\\Throwable $exception) {
        error_log('Yadin readiness check failed: ' . $exception::class);
        return Response::json([
            'status' => 'not_ready',
            'checks' => ['database' => 'unavailable'],
            'timestamp' => gmdate(DATE_ATOM),
        ], 503);
    }
});

$router->dispatch($request)->send();

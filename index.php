<?php
declare(strict_types=1);

require __DIR__ . '/bootstrap/app.php';

use Yadin\Http\Request;
use Yadin\Http\Router;
use Yadin\Http\Response;

$request = Request::fromGlobals();
$router = new Router();

$router->get('/api/v1/health', static function (): Response {
    return Response::json([
        'status' => 'ok',
        'service' => 'yadin-api',
        'version' => '1.0.0',
        'timestamp' => gmdate(DATE_ATOM),
    ]);
});

$router->dispatch($request)->send();

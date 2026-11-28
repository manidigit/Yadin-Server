<?php
declare(strict_types=1);

require __DIR__ . '/bootstrap/app.php';

use Yadin\App;
use Yadin\Database\Connection;
use Yadin\Http\Request;

$request = Request::fromGlobals();
$router = App::createRouter(static fn(): \PDO => Connection::pdo());
$router->dispatch($request)->send();

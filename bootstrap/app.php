<?php
declare(strict_types=1);

use Yadin\Support\Env;

if (!defined('YADIN_ROOT')) {
    define('YADIN_ROOT', dirname(__DIR__));
}

spl_autoload_register(static function (string $class): void {
    $prefix = 'Yadin\\';
    if (!str_starts_with($class, $prefix)) {
        return;
    }
    $relative = substr($class, strlen($prefix));
    $file = YADIN_ROOT . '/src/' . str_replace('\\', '/', $relative) . '.php';
    if (is_file($file)) {
        require_once $file;
    }
});

$vendorAutoload = YADIN_ROOT . '/vendor/autoload.php';
if (is_file($vendorAutoload) && is_readable($vendorAutoload)) {
    try {
        require_once $vendorAutoload;
    } catch (\Throwable) {
        // Direct Yadin\ PSR-4 autoloader above remains active as fallback.
    }
}

Env::load(YADIN_ROOT . '/.env');

$appTimezone = trim((string) (Env::get('APP_TIMEZONE', 'UTC') ?? 'UTC'));
if ($appTimezone === '' || !@date_default_timezone_set($appTimezone)) {
    date_default_timezone_set('UTC');
}

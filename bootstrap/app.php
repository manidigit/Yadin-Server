<?php
declare(strict_types=1);

use Yadin\Support\Env;

define('YADIN_ROOT', dirname(__DIR__));

$vendorAutoload = YADIN_ROOT . '/vendor/autoload.php';
if (is_file($vendorAutoload)) {
    require $vendorAutoload;
} else {
    spl_autoload_register(static function (string $class): void {
        $prefix = 'Yadin\\';
        if (!str_starts_with($class, $prefix)) {
            return;
        }
        $relative = substr($class, strlen($prefix));
        $file = YADIN_ROOT . '/src/' . str_replace('\\', '/', $relative) . '.php';
        if (is_file($file)) {
            require $file;
        }
    });
}

Env::load(YADIN_ROOT . '/.env');

date_default_timezone_set(Env::get('APP_TIMEZONE', 'UTC'));

<?php
declare(strict_types=1);

use Yadin\Support\Env;

define('YADIN_ROOT', dirname(__DIR__));

require YADIN_ROOT . '/vendor/autoload.php';

Env::load(YADIN_ROOT . '/.env');

date_default_timezone_set(Env::get('APP_TIMEZONE', 'UTC'));

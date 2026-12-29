<?php
declare(strict_types=1);

namespace Yadin\Database;

use PDO;
use RuntimeException;
use Yadin\Support\Env;

final class Connection
{
    private static ?PDO $pdo = null;

    public static function setPdo(?PDO $pdo): void
    {
        self::$pdo = $pdo;
    }

    public static function pdo(): PDO
    {
        if (self::$pdo instanceof PDO) {
            return self::$pdo;
        }

        $dsnOverride = Env::get('DB_DSN');
        if ($dsnOverride !== null && $dsnOverride !== '') {
            self::$pdo = new PDO(
                $dsnOverride,
                Env::get('DB_USERNAME'),
                Env::get('DB_PASSWORD'),
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                    PDO::ATTR_PERSISTENT => false,
                ]
            );
            return self::$pdo;
        }

        $host = Env::get('DB_HOST', 'localhost');
        $port = Env::get('DB_PORT', '3306');
        $database = Env::get('DB_DATABASE');
        $username = Env::get('DB_USERNAME');
        $password = Env::get('DB_PASSWORD');

        if (!$database || !$username || $password === null) {
            $storageDir = defined('YADIN_ROOT') ? YADIN_ROOT . '/storage' : dirname(__DIR__) . '/storage';
            if (!is_dir($storageDir)) {
                @mkdir($storageDir, 0755, true);
            }
            $sqlitePath = $storageDir . '/database.sqlite';
            self::$pdo = new PDO(
                'sqlite:' . $sqlitePath,
                null,
                null,
                [
                    PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
                    PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
                    PDO::ATTR_EMULATE_PREPARES => false,
                    PDO::ATTR_PERSISTENT => false,
                ]
            );
            self::$pdo->exec('PRAGMA foreign_keys = ON');

            $runnerPath = defined('YADIN_ROOT') ? YADIN_ROOT . '/database/MigrationRunner.php' : dirname(__DIR__) . '/database/MigrationRunner.php';
            $migrationsDir = defined('YADIN_ROOT') ? YADIN_ROOT . '/database/migrations' : dirname(__DIR__) . '/database/migrations';
            if (is_file($runnerPath) && is_dir($migrationsDir)) {
                require_once $runnerPath;
                try {
                    $runner = new MigrationRunner(self::$pdo, $migrationsDir);
                    $runner->migratePending();
                } catch (\Throwable) {
                    // Ignore migration errors if already up to date
                }
            }

            return self::$pdo;
        }

        $dsn = sprintf(
            'mysql:host=%s;port=%s;dbname=%s;charset=%s',
            $host,
            $port,
            $database,
            Env::get('DB_CHARSET', 'utf8mb4')
        );

        self::$pdo = new PDO($dsn, $username, $password, [
            PDO::ATTR_ERRMODE => PDO::ERRMODE_EXCEPTION,
            PDO::ATTR_DEFAULT_FETCH_MODE => PDO::FETCH_ASSOC,
            PDO::ATTR_EMULATE_PREPARES => false,
            PDO::ATTR_PERSISTENT => false,
        ]);

        return self::$pdo;
    }
}

<?php
declare(strict_types=1);

require dirname(__DIR__) . '/bootstrap/app.php';

use Yadin\Database\Connection;
use Yadin\Support\Uuid;

if (PHP_SAPI !== 'cli') {
    http_response_code(403);
    exit("CLI only.\n");
}

$options = getopt('', ['username:', 'email::', 'display-name:', 'password:', 'sql-only']);
$username = strtolower(trim((string) ($options['username'] ?? '')));
$email = isset($options['email']) ? strtolower(trim((string) $options['email'])) : null;
$displayName = trim((string) ($options['display-name'] ?? 'Administrator'));
$password = (string) ($options['password'] ?? '');
$sqlOnly = array_key_exists('sql-only', $options);

if ($username === '' || strlen($password) < 12) {
    fwrite(STDERR, "Usage: php bin/create-admin.php --username=<user> --password=<min12chars> [--email=<email>] [--display-name=<name>] [--sql-only]\n");
    exit(1);
}

$algo = defined('PASSWORD_ARGON2ID') ? PASSWORD_ARGON2ID : PASSWORD_DEFAULT;
$hash = password_hash($password, $algo);
$publicId = Uuid::v4();

if ($sqlOnly) {
    $pdoEmail = $email !== null && $email !== '' ? "'" . str_replace("'", "''", $email) . "'" : 'NULL';
    $sql = sprintf(
        "INSERT INTO users (public_id, username, email, password_hash, display_name, role, status) VALUES ('%s', '%s', %s, '%s', '%s', 'admin', 'active');",
        $publicId,
        str_replace("'", "''", $username),
        $pdoEmail,
        str_replace("'", "''", $hash),
        str_replace("'", "''", $displayName)
    );
    echo $sql . PHP_EOL;
    exit(0);
}

$pdo = Connection::pdo();
$pdo->beginTransaction();
try {
    $count = (int) $pdo->query("SELECT COUNT(*) FROM users WHERE role = 'admin'")->fetchColumn();
    if ($count > 0) {
        $pdo->rollBack();
        fwrite(STDERR, "An admin account already exists. Aborting bootstrap.\n");
        exit(1);
    }

    $stmt = $pdo->prepare(
        'INSERT INTO users (public_id, username, email, password_hash, display_name, role, status, created_at, updated_at)
         VALUES (:public_id, :username, :email, :password_hash, :display_name, :role, :status, :created_at, :updated_at)'
    );
    $now = gmdate('Y-m-d H:i:s');
    $stmt->execute([
        'public_id' => $publicId,
        'username' => $username,
        'email' => ($email !== null && $email !== '') ? $email : null,
        'password_hash' => $hash,
        'display_name' => $displayName,
        'role' => 'admin',
        'status' => 'active',
        'created_at' => $now,
        'updated_at' => $now,
    ]);
    $pdo->commit();
    echo json_encode(['status' => 'created', 'publicId' => $publicId, 'username' => $username], JSON_PRETTY_PRINT) . PHP_EOL;
} catch (\Throwable $e) {
    if ($pdo->inTransaction()) {
        $pdo->rollBack();
    }
    fwrite(STDERR, 'Failed to create admin: ' . $e->getMessage() . PHP_EOL);
    exit(1);
}

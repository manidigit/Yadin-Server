<?php
declare(strict_types=1);

namespace Yadin\Security;

use PDO;
use Yadin\Http\ApiException;

final class RateLimiter
{
    public function __construct(private readonly PDO $pdo) {}

    public function hit(string $bucket, string $subject, int $maxAttempts, int $windowSeconds, int $blockSeconds = 300): void
    {
        $rateKey = hash('sha256', $bucket . ':' . $subject);
        $nowTs = time();
        $now = gmdate('Y-m-d H:i:s', $nowTs);

        $stmt = $this->pdo->prepare('SELECT attempts, window_started_at, blocked_until FROM rate_limits WHERE rate_key = :key LIMIT 1');
        $stmt->execute(['key' => $rateKey]);
        $row = $stmt->fetch(PDO::FETCH_ASSOC);

        if ($row === false) {
            $driver = strtolower((string) $this->pdo->getAttribute(PDO::ATTR_DRIVER_NAME));
            if ($driver === 'sqlite') {
                $ins = $this->pdo->prepare(
                    'INSERT INTO rate_limits (rate_key, attempts, window_started_at, blocked_until, updated_at)
                     VALUES (:key, 1, :win, NULL, :now)
                     ON CONFLICT(rate_key) DO UPDATE SET
                         attempts = rate_limits.attempts + 1,
                         updated_at = excluded.updated_at'
                );
            } else {
                $ins = $this->pdo->prepare(
                    'INSERT INTO rate_limits (rate_key, attempts, window_started_at, blocked_until, updated_at)
                     VALUES (:key, 1, :win, NULL, :now)
                     ON DUPLICATE KEY UPDATE
                         attempts = attempts + 1,
                         updated_at = VALUES(updated_at)'
                );
            }
            $ins->execute(['key' => $rateKey, 'win' => $now, 'now' => $now]);
            return;
        }

        if (!empty($row['blocked_until'])) {
            $blockedUntilTs = strtotime((string) $row['blocked_until'] . ' UTC') ?: 0;
            if ($blockedUntilTs > $nowTs) {
                throw new ApiException(
                    'RATE_LIMITED',
                    'Too many requests. Please try again later.',
                    429,
                    ['retryAfterSeconds' => max(1, $blockedUntilTs - $nowTs)]
                );
            }
        }

        $windowStartTs = strtotime((string) $row['window_started_at'] . ' UTC') ?: 0;
        if (($nowTs - $windowStartTs) >= $windowSeconds) {
            $upd = $this->pdo->prepare(
                'UPDATE rate_limits SET attempts = 1, window_started_at = :win, blocked_until = NULL, updated_at = :now WHERE rate_key = :key'
            );
            $upd->execute(['win' => $now, 'now' => $now, 'key' => $rateKey]);
            return;
        }

        $attempts = ((int) $row['attempts']) + 1;
        if ($attempts > $maxAttempts) {
            $blockedUntil = gmdate('Y-m-d H:i:s', $nowTs + $blockSeconds);
            $upd = $this->pdo->prepare(
                'UPDATE rate_limits SET attempts = :attempts, blocked_until = :blocked, updated_at = :now WHERE rate_key = :key'
            );
            $upd->execute(['attempts' => $attempts, 'blocked' => $blockedUntil, 'now' => $now, 'key' => $rateKey]);
            throw new ApiException(
                'RATE_LIMITED',
                'Too many requests. Please try again later.',
                429,
                ['retryAfterSeconds' => $blockSeconds]
            );
        }

        $upd = $this->pdo->prepare(
            'UPDATE rate_limits SET attempts = :attempts, updated_at = :now WHERE rate_key = :key'
        );
        $upd->execute(['attempts' => $attempts, 'now' => $now, 'key' => $rateKey]);
    }

    public function clear(string $bucket, string $subject): void
    {
        $rateKey = hash('sha256', $bucket . ':' . $subject);
        $stmt = $this->pdo->prepare('DELETE FROM rate_limits WHERE rate_key = :key');
        $stmt->execute(['key' => $rateKey]);
    }
}

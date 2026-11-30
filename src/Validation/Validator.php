<?php
declare(strict_types=1);

namespace Yadin\Validation;

use Yadin\Http\ApiException;
use Yadin\Support\Uuid;

final class Validator
{
    public static function requiredString(array $data, string $field, int $minLen = 1, int $maxLen = 255): string
    {
        if (!array_key_exists($field, $data) || !is_string($data[$field])) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a string.", 422, ['field' => $field]);
        }
        $value = trim($data[$field]);
        $len = mb_strlen($value, 'UTF-8');
        if ($len < $minLen || $len > $maxLen) {
            throw new ApiException(
                'VALIDATION_ERROR',
                "Field '{$field}' must be between {$minLen} and {$maxLen} characters.",
                422,
                ['field' => $field]
            );
        }
        return $value;
    }

    public static function optionalString(array $data, string $field, int $maxLen = 255): ?string
    {
        if (!array_key_exists($field, $data) || $data[$field] === null) {
            return null;
        }
        if (!is_string($data[$field])) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a string or null.", 422, ['field' => $field]);
        }
        $value = trim($data[$field]);
        if ($value === '') {
            return null;
        }
        if (mb_strlen($value, 'UTF-8') > $maxLen) {
            throw new ApiException(
                'VALIDATION_ERROR',
                "Field '{$field}' exceeds maximum length of {$maxLen}.",
                422,
                ['field' => $field]
            );
        }
        return $value;
    }

    public static function requiredEmail(array $data, string $field = 'email'): string
    {
        $email = strtolower(self::requiredString($data, $field, 3, 254));
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a valid email address.", 422, ['field' => $field]);
        }
        return $email;
    }

    public static function optionalEmail(array $data, string $field = 'email'): ?string
    {
        $raw = self::optionalString($data, $field, 254);
        if ($raw === null) {
            return null;
        }
        $email = strtolower($raw);
        if (filter_var($email, FILTER_VALIDATE_EMAIL) === false) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a valid email address.", 422, ['field' => $field]);
        }
        return $email;
    }

    public static function requiredUsername(array $data, string $field = 'username'): string
    {
        $username = strtolower(self::requiredString($data, $field, 3, 64));
        if (preg_match('/^[a-z0-9._@-]{3,64}$/', $username) !== 1) {
            throw new ApiException(
                'VALIDATION_ERROR',
                "Field '{$field}' may only contain lowercase letters, numbers, '.', '_', '-', '@'.",
                422,
                ['field' => $field]
            );
        }
        return $username;
    }

    public static function requiredUuid(string $value, string $field = 'id'): string
    {
        $trimmed = trim($value);
        if (!Uuid::isValid($trimmed)) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a valid UUID.", 422, ['field' => $field]);
        }
        return strtolower($trimmed);
    }

    /**
     * @param list<string> $allowed
     */
    public static function requiredEnum(array $data, string $field, array $allowed, bool $uppercase = true): string
    {
        $val = self::requiredString($data, $field, 1, 64);
        if ($uppercase) {
            $val = strtoupper($val);
        }
        if (!in_array($val, $allowed, true)) {
            throw new ApiException(
                'VALIDATION_ERROR',
                "Field '{$field}' has an invalid value.",
                422,
                ['field' => $field, 'allowed' => $allowed]
            );
        }
        return $val;
    }

    public static function requiredInt(array $data, string $field, int $min = PHP_INT_MIN, int $max = PHP_INT_MAX): int
    {
        if (!array_key_exists($field, $data) || !is_int($data[$field])) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be an integer.", 422, ['field' => $field]);
        }
        $val = $data[$field];
        if ($val < $min || $val > $max) {
            throw new ApiException(
                'VALIDATION_ERROR',
                "Field '{$field}' must be between {$min} and {$max}.",
                422,
                ['field' => $field]
            );
        }
        return $val;
    }

    public static function requiredBool(array $data, string $field): bool
    {
        if (!array_key_exists($field, $data) || !is_bool($data[$field])) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a boolean.", 422, ['field' => $field]);
        }
        return $data[$field];
    }

    public static function paginationLimit(array $query, int $default = 50, int $max = 200): int
    {
        if (!isset($query['limit']) || $query['limit'] === '') {
            return $default;
        }
        if (!is_numeric($query['limit'])) {
            throw new ApiException('VALIDATION_ERROR', 'Query parameter limit must be an integer.', 422, ['field' => 'limit']);
        }
        $limit = (int) $query['limit'];
        if ($limit < 1) {
            return 1;
        }
        return min($limit, $max);
    }

    public static function paginationCursor(array $query): int
    {
        if (!isset($query['cursor']) || $query['cursor'] === '') {
            return 0;
        }
        if (!is_numeric($query['cursor']) || (int) $query['cursor'] < 0) {
            throw new ApiException('VALIDATION_ERROR', 'Query parameter cursor must be a non-negative integer.', 422, ['field' => 'cursor']);
        }
        return (int) $query['cursor'];
    }

    public static function optionalDayString(?string $value, string $field): ?string
    {
        if ($value === null || trim($value) === '') {
            return null;
        }
        $trimmed = trim($value);
        if (preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $trimmed, $m) !== 1 || !checkdate((int) $m[2], (int) $m[3], (int) $m[1])) {
            throw new ApiException('VALIDATION_ERROR', "Field '{$field}' must be a valid calendar date in YYYY-MM-DD format.", 422, ['field' => $field]);
        }
        return $trimmed;
    }
}

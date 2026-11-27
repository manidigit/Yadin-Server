# Yadin Server

PHP 8.3 backend for the Yadin language-learning platform.

## Current baseline

- Versioned API prefix: `/api/v1`
- Health endpoint: `GET /api/v1/health`
- MariaDB 10.6 target
- Environment-based configuration; credentials must never be committed
- Composer PSR-4 autoloading

## Initial setup

1. Install PHP 8.3 and extensions: PDO, pdo_mysql, JSON and mbstring.
2. Run `composer install --no-dev --optimize-autoloader`.
3. Create a server-side `.env` from `.env.example` and fill in database credentials.
4. Ensure the domain document root points to this project directory, or configure the hosting path accordingly.
5. Test `/api/v1/health`.

Do not commit `.env`, database passwords, FTP passwords, API tokens, backups or logs.

## Deployment

The GitHub Actions workflow deploys with explicit FTPS. Configure repository secrets:
- `FTP_HOST`
- `FTP_USER`
- `FTP_PASSWORD`
- `FTP_REMOTE_DIR`

Use the hosting provider's explicit FTPS mode on port 21. Confirm the FTP account's remote path mapping before the first deployment.

## Android reference and audit

Before implementing online accounts, vocabulary APIs or synchronization, read [`ANDROID_AUDIT_AND_GEMINI_INSTRUCTIONS.md`](./ANDROID_AUDIT_AND_GEMINI_INSTRUCTIONS.md) and the read-only [`android-reference/`](./android-reference/) snapshot. The canonical vocabulary seed is preserved under `android-reference/seed/`.

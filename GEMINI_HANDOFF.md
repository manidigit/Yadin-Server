# Yadin Backend — Gemini Handoff

The authoritative multi-user architecture and implementation contract is maintained in the Android repository:

**[docs/MULTI_USER_BACKEND_GEMINI_HANDOFF.md](https://github.com/manidigit/Yadin/blob/main/docs/MULTI_USER_BACKEND_GEMINI_HANDOFF.md)**

Gemini must read that document before changing this repository. It defines the backend and Android ownership model, authentication, admin-only account creation, token lifecycle, API routes, global vocabulary revisions, personal sync, Room migration, security, acceptance tests, and deployment constraints.

## Current production status

- API base: `https://yadin.manico.es/yadin/api/v1`
- `GET /health`: verified HTTP 200, `status=ok`
- `GET /ready`: verified HTTP 200, `status=ready`, database `ok`
- PHP 8.3, MariaDB 10.6, cPanel shared hosting, no SSH.
- Project web path: `/yadin/`; FTP account is jailed to project directory, so `FTP_REMOTE_DIR=/`.
- FTPS Explicit port 21; certificate hostname: `autumn.ourhosted.com`.

## Instructions

1. Audit the existing PHP router, request/response, env loading, PDO connection and SQL migrations before implementation.
2. Do not rewrite or destructively rerun the initial migration. Add forward-only migrations.
3. Implement Phase 1 (backend foundation and secure auth) first, with automated tests.
4. Never commit secrets, log credentials/tokens, disable TLS certificate verification, or deploy schema changes without backup and a verified migration plan.
5. Keep the existing health/readiness endpoints working.
6. Follow the authoritative handoff's API contract and Definition of Done. Do not claim tests or deployment succeeded unless actually run.

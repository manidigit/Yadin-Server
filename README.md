# Yadin Server & Web App

Multi-user PHP 8.3 + MariaDB 10.6 backend, zero-build RTL Web App (IndexedDB v3), and **Offline-First + Online Cloud Sync Android App** (`android-reference/`, Room v13, 13,307-concept canonical vocabulary seed, rev `126`) for the **Yadin** language-learning platform, deployed on cPanel shared hosting over explicit FTPS.

## Vocabulary relations

Android release **2.5.4** (version code **126**) and the web app share the educational group catalog and the opt-in related flashcard review. Related review changes the order of eligible cards within the current queue. See the [relations architecture](docs/LINGUISTIC_RELATIONS_ARCHITECTURE.md) and [changelog](CHANGELOG.md).

On an existing server, apply pending migrations and use **Add official relations only** in the admin panel to import missing links for already published concepts. The import checks the canonical package checksum and retains the current vocabulary revision, existing links and study history. Web caches refresh relations when the server reports a different relation count.

The Android in-app guide explains how to enable related flashcard review and where to see vocabulary links.

## Architecture Overview

- **Web App:** Served directly at `https://yadin.manico.es/yadin/` (zero Node build/runtime required on cPanel) with strict CSP (`script-src 'self'`), RTL Persian + LTR Spanish Material-3-inspired UI, IndexedDB v3 caching with `userId`-scoped isolation, Priority Focus Pool + free-practice drills, grammatical role/polarity badges & filters, interactive semantic concept relations, and exact algorithm parity with Android
- **Android App (`android-reference/`, Room v13):** 100% offline-first study/review engines (Leitner, SM-2, FSRS, Flashcards, Quiz, Library, Focus Word Pool, Concept Relations Graph, Statistics, local Backup/Restore v3) with non-destructive Room migrations (`MIGRATION_11_12`, `MIGRATION_12_13`), Android Keystore AES-256-GCM encrypted token storage, optional two-way cloud sync (`POST /sync/push`, `GET /sync/pull`), incremental global vocabulary delta updates (`GET /vocabulary/manifest`, `/vocabulary/changes`, `/vocabulary/relations`), and in-place APK update compatibility signed via GitHub Secret `ANDROID_DEBUG_KEYSTORE_BASE64`
- **Versioned API:** `/api/v1` (production base: `https://yadin.manico.es/yadin/api/v1`)
- **Database:** MariaDB 10.6+ (`InnoDB`, `utf8mb4_unicode_ci`) with forward-only, checksum-tracked migrations (`database/migrations/001` through `005`)
- **Authentication & Sessions:** Admin-provisioned accounts (no public self-registration), Argon2id/Bcrypt password hashing, short-lived revocable opaque access tokens (15m), rotating refresh tokens (30d) with token-family reuse revocation, per-device tracking, and rate limiting
- **Vocabulary Separation, Relations & Staged Releases:** Published global vocabulary (`owner_user_id IS NULL`) carries `grammarRole`, `isNegative`, and semantic `concept_relations` (`SYNONYM`, `ANTONYM`, `USED_IN`, `INFLECTED_FORM`, `CONTRAST`, `EXAMPLE_OF`, `RELATED_TO`, `DERIVED_FROM`, `NEGATIVE_FORM`) and is read-only for members; admins can stage global edits, difficulty calibrations, additions, and archives on the server (`admin_vocabulary_drafts`, singly or in 500-item batches via `PUT /api/v1/admin/vocabulary/drafts/batch`) and manually publish a whole batch as a single versioned revision (`revisionNumber + 1`). Personal vocabulary (`owner_user_id = user.id`), personal relations, and per-user Priority Focus Pool memberships are strictly isolated per user and cascade on user deletion
- **Multi-Device Sync:** Idempotent `POST /api/v1/sync/push` + monotonic `GET /api/v1/sync/pull` preserving `NORMAL`/`REVERSE` direction independence, Leitner + SM-2 + FSRS fields, append-only `review_history` deduplicated by `reviewAttemptId`, local `reviewedDay`, achievement merging, `focus_concept` priority/note sync, `personal_relation` bidirectional/directed edges, and optimistic version conflict detection

## Directory Structure

- `index.php` — API & Web App shell front controller
- `web/` — Zero-build Web App (`index.html`, `css/app.css`, `js/domain/`, `js/core/`, `js/ui/`, `favicon.svg`, `manifest.webmanifest`)
- `bootstrap/app.php` — Environment loader and PSR-4 autoloading
- `src/App.php` — Route registration, Web App shell rendering, and lazy dependency wiring
- `src/Http/` — `Router`, `Request`, `Response`, `ApiException`
- `src/Middleware/` — `AuthMiddleware`, `AdminMiddleware`, `RateLimitMiddleware`, `CorsMiddleware`
- `src/Security/` — `RateLimiter`, `AuditLogger`
- `src/Validation/` — `Validator`
- `src/Services/` — Auth, Token, User, SeedImport, VocabularyQuery, VocabularyPublisher, AdminVocabularyDraft, PersonalVocabulary, Settings, Sync services
- `src/Controllers/` — HTTP controllers for each API domain
- `database/migrations/` — Forward-only SQL migrations (`001`–`005`) and `MigrationRunner.php`
- `bin/` — CLI tools (`migrate.php`, `create-admin.php`, `import-seed.php`)
- `tests/` — Automated backend integration suite (`tests/run.php`) and Android-to-Web domain algorithm parity tests (`tests/domain-algorithms.test.mjs`)
- `docs/API_AND_DEPLOYMENT.md` — Full API specification, cPanel/phpMyAdmin migration runbook, seed import guide, and rollback checklist
- `docs/WEB_APP.md` — Web App architecture, algorithm parity, IndexedDB isolation, keyboard shortcuts, and security controls
- `docs/LINGUISTIC_RELATIONS_ARCHITECTURE.md` — Comprehensive linguistic relations taxonomy, cognitive word families, data sanitization pipeline, and intelligent quiz distractor engine specification
- `android-reference/` — Unified offline-first Android client (Kotlin/Compose, Room v13, Cloud Sync, incremental vocabulary updates, canonical seed `android-reference/seed/`)
- `.github/workflows/android.yml` — Automated Android JVM unit tests and canonical keystore-signed APK build (`ANDROID_DEBUG_KEYSTORE_BASE64`)

## Environment Variables

Copy `.env.example` to `.env` on the server (never commit `.env` or secrets):

- `DB_HOST`, `DB_PORT`, `DB_DATABASE`, `DB_USERNAME`, `DB_PASSWORD` — MariaDB connection settings (supports `base64:` encoded values)
- `APP_ENV`, `APP_DEBUG`, `APP_TIMEZONE` — Runtime environment (`production`, `false`, `UTC`)
- `ADMIN_BOOTSTRAP_TOKEN` — Temporary >=32-char high-entropy secret used once for `POST /api/v1/admin/bootstrap` (remove after creating the first admin)
- `CORS_ALLOWED_ORIGIN` — Comma-separated explicit origin allowlist (e.g. `https://yadin.manico.es`); wildcard `*` is intentionally ignored
- `STORAGE_PATH` — Optional server-side storage directory for verified seed packages (`<STORAGE_PATH>/seed/`)

## Local Verification

```bash
# PHP syntax check across all files
find . -path './vendor' -prune -o -name '*.php' -print0 | xargs -0 -n1 php -l

# Run full automated backend & web-shell test suite (including canonical 13,307-concept seed import)
php tests/run.php

# JavaScript syntax check & Android-to-Web domain algorithm parity tests
find web/js -name '*.js' -print0 | xargs -0 -n1 node --check
node --test tests/domain-algorithms.test.mjs

# Android JVM unit tests (Room v13 sync codecs, payload builders, SRS algorithms, seed updates, relations & focus pool)
gradle -p android-reference :app:testDebugUnitTest --no-daemon
```

## Documentation & Operations

- Read [`docs/API_AND_DEPLOYMENT.md`](./docs/API_AND_DEPLOYMENT.md) before running production database migrations, bootstrapping the first administrator, or importing the canonical vocabulary seed.
- Read [`docs/WEB_APP.md`](./docs/WEB_APP.md) for Web App features, offline caching, algorithm parity, and browser security details.

> **Important:** Production database migrations and seed imports are **never** executed automatically on push. Always back up the production MariaDB database before applying `002`–`005`.

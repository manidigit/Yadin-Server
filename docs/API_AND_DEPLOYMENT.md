# Yadin Backend — API Reference & Deployment Runbook

**Base URL (Production):** `https://yadin.manico.es/yadin/api/v1`  
**Target Runtime:** PHP 8.3, MariaDB 10.6+ (`InnoDB`, `utf8mb4_unicode_ci`), Apache/cPanel (no SSH, explicit FTPS deploy)

---

## 1. Error Envelope & Common Headers

All JSON responses include security headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).

Error responses use a consistent structure:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "details": {},
    "correlationId": "uuid-v4"
  }
}
```

Write endpoints (`POST`, `PUT`, `PATCH`) require `Content-Type: application/json`. Authenticated endpoints require `Authorization: Bearer <accessToken>`.

---

## 2. Endpoint Reference

### 2.1 System
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Liveness check (database-independent, returns HTTP `200`). |
| `GET` | `/api/v1/ready` | Public | Readiness check (`SELECT 1` + migration status: `up_to_date` or `pending`). Returns `200` when DB is reachable, `503` otherwise. |

### 2.2 Authentication & Devices
Public self-registration is intentionally disabled; accounts are created by an administrator.

| Method | Path | Auth | Description |
|---|---|---|---|
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Login with `email` or `username`, `password`, and `deviceUuid` (UUID v4). Returns `accessToken` (15m), `refreshToken` (30d), `user`, and `device`. |
| `POST` | `/api/v1/auth/refresh` | Public (rate-limited) | Rotates `refreshToken` atomically. Reusing an already-rotated refresh token immediately revokes the entire device token family (`REFRESH_TOKEN_REUSED`). |
| `POST` | `/api/v1/auth/logout` | Bearer | Revokes current device's active access and refresh tokens (`204`). |
| `POST` | `/api/v1/auth/logout-all` | Bearer | Revokes all active sessions across all devices for the user (`204`). |
| `GET` | `/api/v1/auth/me` (alias `/api/v1/me`) | Bearer | Returns authenticated user profile and current device metadata. |
| `GET` | `/api/v1/auth/devices` | Bearer | Lists devices registered to the authenticated user. |
| `DELETE` | `/api/v1/auth/devices/{deviceId}` | Bearer | Revokes a specific device owned by the authenticated user (`204`). |

### 2.3 Administration (Admin Role Required)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/admin/setup/status` | Public | Minimal readiness flags (`setupRequired`, `adminExists`, `migrationsReady`, `bootstrapEnabled`) used by the Web App one-time setup wizard. |
| `POST` | `/api/v1/admin/setup` | `X-Bootstrap-Token` | One-time guarded setup for cPanel without SSH: validates `ADMIN_BOOTSTRAP_TOKEN` before touching the DB, applies pending forward-only migrations (`001`–`003`), creates the first admin, and permanently locks (`409`). |
| `POST` | `/api/v1/admin/bootstrap` | `X-Bootstrap-Token` | One-time creation of the first administrator when zero admins exist (assumes migrations already applied). Returns `409` once any admin exists. |
| `POST` | `/api/v1/admin/users` | Admin | Creates a new `member` or `admin` account (`201`). |
| `GET` | `/api/v1/admin/users` | Admin | Paginated user listing (`cursor`, `limit`). |
| `PATCH` / `PUT` | `/api/v1/admin/users/{id}` | Admin | Updates `displayName`, `status` (`active`/`disabled`), or `role`. Setting `status=disabled` immediately revokes all tokens for that user. |
| `POST` | `/api/v1/admin/users/{id}/reset-password` | Admin | Resets user password and revokes all active sessions (`204`). |
| `POST` | `/api/v1/admin/vocabulary/publish` | Admin | Atomically publishes a new global vocabulary revision (`categories`, `upserts`, `deletes` as tombstones). Rejects touching private user concepts (`409`). |
| `GET` | `/api/v1/admin/vocabulary/drafts` | Admin | Lists all server-side staged global vocabulary edits, additions, and archive tombstones along with current `revisionNumber` and counts. |
| `PUT` | `/api/v1/admin/vocabulary/drafts` | Admin | Stages a single global `upsert` (`concept` object) or `delete` (`conceptId`) into `admin_vocabulary_drafts` without incrementing `revisionNumber`. Deduplicates repeated edits to the same concept and rejects private concepts (`409`). |
| `PUT` | `/api/v1/admin/vocabulary/drafts/batch` | Admin | Atomically validates and stages up to 500 global `upsert` drafts (`concepts` array) in a single transaction without incrementing `revisionNumber`. Rolls back cleanly (`409`) if any concept belongs to a private user. |
| `DELETE` | `/api/v1/admin/vocabulary/drafts/{publicId}` | Admin | Discards a single staged draft without modifying published vocabulary. |
| `DELETE` | `/api/v1/admin/vocabulary/drafts` | Admin | Clears the entire pending admin draft queue. |
| `POST` | `/api/v1/admin/vocabulary/drafts/publish` | Admin | Atomically publishes all pending drafts (up to 2,000 items) as **one single** `vocabulary_revisions` entry (`revisionNumber + 1`), clears the published drafts, and emits delta entries in `vocabulary_changes`. |
| `POST` | `/api/v1/admin/vocabulary/import-seed` | Admin | Imports the SHA-256 verified canonical seed from trusted server storage (`<STORAGE_PATH>/seed/` or `storage/seed/` or `android-reference/seed/`). Idempotent and safe against private user data. |

### 2.4 Global Vocabulary (Read-Only)
Strictly returns published global records (`owner_user_id IS NULL AND status = 'published' AND active = 1`). Draft, archived, and private user concepts are never exposed.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/vocabulary/manifest` | Public | Current global revision metadata (`revisionNumber`, `seedVersion`, `conceptCount`, `categoriesCount`, `sha256`, `publishedAt`). |
| `GET` | `/api/v1/vocabulary/categories` | Public | Global categories ordered by `sortOrder ASC, name ASC`. |
| `GET` | `/api/v1/vocabulary/snapshot` | Public | Cursor-paginated global concepts with all ordered `contents` (`translationIndex`, `canonicalKey`, `note`) and `categoryIds`. First page (`cursor=0`) also includes `categories`. |
| `GET` | `/api/v1/vocabulary/changes` | Public | Incremental delta feed (`sinceRevision`, `cursor`, `limit`) including both `upsert` payloads and `delete` tombstones. |

### 2.5 Personal Vocabulary & Categories (Strictly User-Isolated)
Every query and mutation enforces `owner_user_id = authenticatedUserId`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/me/vocabulary` | Bearer | Cursor-paginated list of the user's private concepts (`cursor`, `limit`, `q`, `includeDeleted`). |
| `GET` | `/api/v1/me/vocabulary/changes` | Bearer | Incremental change feed for the user's private concepts. |
| `POST` | `/api/v1/me/vocabulary` | Bearer | Creates a private concept (`201`) with multiple translations, notes, and global/personal categories. |
| `GET` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Retrieves a single owned private concept (`404` if missing or owned by another user). |
| `PATCH` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Updates an owned private concept and increments `version`. |
| `DELETE` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Soft-deletes (tombstones) an owned private concept (`204`). |
| `GET` | `/api/v1/me/categories` | Bearer | Lists global categories plus the user's own personal categories. |
| `POST` | `/api/v1/me/categories` | Bearer | Creates a personal category owned strictly by the user (`201`). |

### 2.6 Per-User Settings
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/me/settings` | Bearer | Returns all account settings for the user. |
| `PUT` | `/api/v1/me/settings` | Bearer | Upserts `{"settings": { "key": value }}`. Rejects device-local keys (`seedImported`, `seedVersion`, `seedRevision`) with HTTP `422`. |

### 2.7 Multi-Device Learning Sync
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/sync/pull` | Bearer | Pulls deduplicated monotonic per-user change log entries (`cursor`, `limit`), selecting only the latest `MAX(seq)` change per `(entity_type, entity_id)` after `cursor`. Strictly scoped to the authenticated user. |
| `POST` | `/api/v1/sync/push` | Bearer | Applies up to 200 operations per batch with `(user_id, operation_id)` idempotency, SQL-level optimistic concurrency (`AND version = :expected_ver`), no-op version stability, and returns both `prePushCursor` and `latestCursor` so clients can safely advance their pull cursor without Echo-Pulling their own batch when no foreign changes intervened. |

Supported `entityType` values in `sync/push`:
- `learning_state` — Independent per `(conceptId, direction)` (`NORMAL` vs `REVERSE`); preserves all Leitner (`stage`, `nextReviewDay`, `lastReviewedDay`), SM-2 (`sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`), and FSRS (`fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`) fields. Enforces practiced-state preservation, `clientUpdatedAt` last-write-wins conflict protection against stale multi-device pushes, and safe `nextReviewDay` recovery for practiced non-`LEARNED` states. Returns the canonical server `entityId` (`public_id`) and new `version`.
- `difficulty_state` — Independent per `(conceptId, direction)`; monotonically preserves `hasReachedVeryHard` and enforces `clientUpdatedAt` conflict protection against older updates. Returns the canonical server `entityId` and new `version`.
- `review_session` — Active, completed, or abandoned sessions (`DAILY`, `WEEKLY`, `MONTHLY`, `LEARNED`, `RANDOM`, `SM2`, `FSRS`; `FLASHCARD` / `QUIZ`; `quizLevel`). Identical re-pushes do not increment `version` or emit duplicate change log entries.
- `review_session_item` — Verifies session ownership (auto-creating a placeholder parent session on Android pull if items arrive before their parent session) and concept accessibility.
- `review_history` — **Strictly append-only.** Deduplicated by `(user_id, review_attempt_id)`. Accepts both standard UUIDs and composite Android `reviewAttemptId` strings (`${sessionId}_${conceptId}_${direction}_${index}`, hashed deterministically via UUID v5 `Uuid::fromDeterministicString`), auto-creating a placeholder parent `user_review_sessions` row if history arrives before its session. Rejects `delete`. Preserves client local `reviewedDay` (`YYYY-MM-DD`) verbatim.
- `achievement` — Merges monotonically (`max(progress)`, earliest non-null `unlockedAt`) and avoids version bumps on no-op re-pushes.
- `user_setting` — Same validation and device-local key guard as `PUT /api/v1/me/settings`, with no-op detection when value is unchanged.
- `personal_concept` — Creates, updates, or soft-deletes private concepts owned by the user inside the same atomic database transaction as `recordOperation()`, and automatically creates missing personal categories referenced by `categoryId`/`categoryIds` using `categoryName`/`categoryNames` supplied by Android or Web clients.

Global vocabulary entity types (`concept`, `global_concept`, `category`, `global_category`, `content`, `vocabulary_revision`) are strictly rejected (`FORBIDDEN_ENTITY_TYPE`). Referencing another user's private concept is rejected (`CONCEPT_NOT_ACCESSIBLE`).

---

## 3. Database Migrations (cPanel / phpMyAdmin — No SSH)

Migrations are **forward-only** and **non-destructive**:
1. `database/migrations/001_initial_schema.sql` — Baseline schema (never edited).
2. `database/migrations/002_android_compatibility_and_security.sql` — Adds `schema_migrations`, `users.public_id`/`username`, `access_tokens`, token family rotation columns, `rate_limits`, `audit_logs`, Android `categories`/`concepts`/`contents` fields, removes single-translation uniqueness on `contents`, fixes `concepts.owner_user_id` to `ON DELETE CASCADE`, fixes `vocabulary_changes.concept_id` to `ON DELETE SET NULL`, and adds `vocabulary_obsolete_ids`.
3. `database/migrations/003_personal_learning_and_sync.sql` — Creates `user_learning_states`, `user_difficulty_states`, `user_review_sessions`, `user_review_session_items`, `user_review_history`, `user_achievements`, `sync_operations`, and `sync_change_log`.
4. `database/migrations/004_admin_vocabulary_drafts.sql` — Additive table `admin_vocabulary_drafts` for server-side staged global vocabulary edits, additions, and archives prior to manual batch publication (also auto-created safely on first admin draft access via `MigrationRunner` on zero-SSH cPanel deployments).

### Production Migration Procedure (Manual & Safe)
1. **Full Backup First:** In cPanel -> **phpMyAdmin**, select the production database -> **Export** -> SQL (include structure & data) and save the `.sql.gz` backup offline before changing anything.
2. **Check Current Tables:** Verify whether `001_initial_schema.sql` tables already exist. If the database is empty, import `001_initial_schema.sql` first.
3. **Apply `002` then `003`:** In phpMyAdmin -> **SQL** or **Import**, run `002_android_compatibility_and_security.sql` first, verify zero errors, then run `003_personal_learning_and_sync.sql`.
4. **Record Applied Migrations:** Insert the filenames and SHA-256 checksums of `001`, `002`, and `003` into `schema_migrations` (or run `php bin/migrate.php` if CLI is available on staging/local) so `GET /api/v1/ready` reports `"migrations": "up_to_date"`.
5. **Verify Live Health:** Confirm `GET https://yadin.manico.es/yadin/api/v1/health` and `GET https://yadin.manico.es/yadin/api/v1/ready` return HTTP `200`.

### Rollback Procedure
If any issue occurs during migration:
1. Do **not** run partial ad-hoc `DROP` queries on live data.
2. Restore the pre-migration `.sql.gz` backup taken in Step 1 via phpMyAdmin (or cPanel Backup Wizard).
3. Revert the GitHub `main` branch commit to trigger FTPS redeploy of the previous code version.

---

## 4. First-Admin Setup Wizard & Canonical Seed Import

### Recommended Path (Zero-CLI Web Setup Wizard)
1. Ensure `ADMIN_BOOTSTRAP_TOKEN` (>=32-char random secret) is configured in GitHub Secrets and push to `main`. `.github/workflows/deploy.yml` automatically deploys the code, `.env`, and verified canonical seed files into `.htaccess`-protected `storage/seed/`.
2. Open `https://yadin.manico.es/yadin/` in your browser. When no administrator exists yet, the **Initial Setup Wizard** opens automatically.
3. Enter your `ADMIN_BOOTSTRAP_TOKEN`, verify username/email, use the built-in browser-local **Generate Strong Password & Copy** button, and click **Run Setup & Create Admin**.
   - Calls `POST /api/v1/admin/setup`, applies pending migrations (`001`–`003`) non-destructively, creates the first admin, and permanently locks the endpoint (`409`).
4. Click **Sign in directly**, then click the one-click **Import 13,307-Word Seed** banner on the dashboard (calls `POST /api/v1/admin/vocabulary/import-seed` against `storage/seed/` with SHA-256 verification).
5. Remove `ADMIN_BOOTSTRAP_TOKEN` from GitHub Secrets after setup is complete.

### CLI / `curl` Alternative
```bash
curl -X POST "https://yadin.manico.es/yadin/api/v1/admin/setup" \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Token: <YOUR_BOOTSTRAP_TOKEN>" \
  -d '{
    "username": "admin",
    "email": "admin@example.com",
    "displayName": "Yadin Admin",
    "password": "<STRONG_PASSWORD_MIN_12_CHARS>"
  }'
```

---

## 5. CI/CD Deployment (GitHub Actions + Explicit FTPS)

`.github/workflows/deploy.yml`:
- Runs `composer validate`, `php -l` across all `.php` files, `php tests/run.php`, `node --check`, and `node --test tests/domain-algorithms.test.mjs` on every push.
- Deploys `index.php`, `.htaccess`, `bootstrap/`, `database/`, `src/`, `vendor/`, `web/`, `.htaccess`-protected `storage/seed/` (canonical seed manifest + gzipped package), and runtime `.env` over explicit FTPS (`ssl:verify-certificate true`, `ftp:ssl-force true`, `ftp:ssl-protect-data true`).
- Probes `/yadin/`, `/api/v1/health`, `/api/v1/ready`, and `/api/v1/admin/setup/status` post-deploy and fails if `/yadin/`, `/health`, or `/ready` do not return HTTP `200`.
- Does **not** automatically alter the production database on push.

---

## 6. Android & Web Client Offline-First Sync & Feature Parity (`android-reference/` & `web/`)

The Android client (`com.manidigit.yadin`, **v2.5.1 / versionCode 123**) lives in `android-reference/` and connects directly to `https://yadin.manico.es/yadin/api/v1` while remaining 100% functional offline. The Web client (`web/`) shares the same domain logic, settings schema, backup format, and two-way sync protocol.

### 6.1 In-Place APK Update Guarantee
- `applicationId` (`com.manidigit.yadin`) is unchanged and `versionCode` increments monotonically (`122` → `123`).
- Room upgrades non-destructively from **v11 → v12** via `MIGRATION_11_12`, adding only `sync_outbox` and `sync_metadata` without modifying existing tables or user data.
- APK signing in `/.github/workflows/android.yml` uses the canonical keystore stored exclusively in the `ANDROID_DEBUG_KEYSTORE_BASE64` GitHub Actions secret (never committed to Git). The workflow validates the decoded keystore via `keytool -list -keystore debug.keystore -storepass android -alias androiddebugkey` and fails fast if missing or corrupted, preventing signature-mismatched APKs.

### 6.2 Client Sync & Security Architecture
- **Encrypted Token Storage (`CloudAuthStore`):** Access and refresh tokens are encrypted using an Android Keystore `AES/GCM/NoPadding` (256-bit) key before being written to private `SharedPreferences`.
- **Single-Flight Token Refresh & Socket Resilience (`CloudApiClient`):** All requests require HTTPS, send `Connection: close` to prevent shared-hosting Keep-Alive socket aborts, automatically retry transient socket/IO failures up to 3 times with backoff, and serialize `POST /api/v1/auth/refresh` via a coroutine `Mutex` so parallel calls cannot trigger server-side refresh-token reuse revocation.
- **Two-Way Offline-First Sync (`SyncOutboxRecorder` + `CloudSyncManager`):**
  - Captures local changes into `sync_outbox` with SQL-level referential push priority (`personal_concept` → `user_setting` → `review_session` → `review_session_item` → `review_history` → `learning_state` → `difficulty_state` → `achievement`).
  - Runs `CloudSyncManager.cleanUpOutboxQueue()` (`recoverHistoryAndSessionsFromOutbox()`, `SyncDao.pruneUntouchedSeedRows()`, `SyncDao.deduplicateOutbox()`, and `backfillMissingHistoryFromPracticedLearningStates()`) on startup and before seeding/pushing.
  - Snapshots all genuinely practiced/modified offline records (`cloud_snapshot_v2_seeded_<userId>`) via `SyncPayloadBuilder.isPracticedLearningState` and `isPracticedDifficultyState` (strictly excluding untouched bundled seed rows), and re-enqueues all local progress (`forceFullProgressEnqueue = true`) whenever the user explicitly taps **"همگام‌سازی الان"** ("Sync Now") so recovered review history, streaks, learning states, achievements, and settings are guaranteed to push to the server and Web app even if `pendingSyncCount` was `0`.
  - Paces multi-page push and pull loops (`50ms` inter-batch pause) with transient `IOException` retry/recovery so shared-hosting connection resets mid-pagination preserve progress instead of failing the sync.
  - Accepts both standard UUID and Android composite (`${sessionId}_${conceptId}_${direction}_${index}`) `reviewAttemptId` strings on `/api/v1/sync/push` via deterministic UUID v5 hashing (`Uuid::fromDeterministicString`), and uses non-cascading `ReviewSessionDao.upsertSessionSafe()` on `/api/v1/sync/pull` so updating a session never triggers SQLite `ON DELETE CASCADE` on `review_history`.
  - Excludes device-local settings (`seedImported`, `seedVersion`, `seedRevision`) from cloud push/pull while bidirectionally mapping all shared Android/Web settings (`themeId`, `isDark`, `reviewAlgorithm`, `fsrsDesiredRetention`, `difficultyThreshold`, `appLanguageDirection`, `defaultReviewMode`, `defaultQuizLevel`, `quizAutoAdvanceSeconds`, `showCategoryInReview`, `ttsEnabled`, `ttsAutoPlay`, `ttsSpeechRate`, `dailyGoal`).
- **Incremental Global Vocabulary Updates (`RemoteSeedUpdateRepository` & `CloudSyncManager`):**
  - Uses `GET /api/v1/vocabulary/manifest`, `GET /api/v1/vocabulary/categories`, and `GET /api/v1/vocabulary/changes?sinceRevision=...` (no login required) to apply only newly published global vocabulary edits and tombstones while preserving all local learning progress.
  - When incremental delta upserts update `ConceptEntity.defaultDifficulty`, `CloudSyncManager.resolveCalibratedDifficultyUpdate()` monotonically upgrades unpracticed `DifficultyStateEntity` rows (`consecutiveCorrect == 0 && consecutiveWrong == 0 && !hasReachedVeryHard && serverDefault.ordinal > localCurrent.ordinal`) for both `NORMAL` and `REVERSE` directions without ever downgrading existing difficulties or touching practiced cards.
  - On first launch of `v2.5.1`, `SeedImporter.shouldReimportForSeedUpgrade()` automatically detects devices that previously pulled `rev_124` via an older APK (where `installedRevision == 124` and `installedVersion != "13307_v2.5.0"`) and runs a one-time non-destructive bundled seed recalibration without overwriting `125+` online updates.



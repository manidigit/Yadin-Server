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
| `GET` | `/api/v1/app/version` | Public | Database-independent Android APK release manifest (`versionCode`, `versionName`, `minSupportedVersionCode`, `mandatory`, `apkUrl`, `sha256`, `sizeBytes`, `publishedAt`, `releaseNotesFa`, `releaseNotesEn`). Automatically computes `sizeBytes` and `sha256` from local `Yadin.apk` when present on disk. |

### 2.2 Authentication & Devices
Manual username/password public self-registration remains disabled (administrators create password-based accounts), while **Google Sign-In (`POST /api/v1/auth/google`)** automatically registers new users as free basic members (`role = 'member'`, `subscription_plan = 'free'`, `password_hash = NULL`) and safely links returning users via `google_sub` or verified `LOWER(email)` without touching existing learning history or active subscriptions.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/auth/config` | Public | Returns `{ googleEnabled, googleClientId }` (read from `GOOGLE_WEB_CLIENT_ID`) so both Web and Android clients enable Google Sign-In dynamically without hardcoding client IDs in builds. |
| `POST` | `/api/v1/auth/google` | Public (rate-limited, 20/300s) | Verifies a Google OIDC `idToken` (RS256 against Google public certs fetched with HTTP 2xx checks across `googleapis.com/oauth2/v3/certs`, `oauth2.googleapis.com/certs`, and `googleapis.com/oauth2/v1/certs`, cached & deploy-prewarmed in `<STORAGE_PATH>/cache/google_jwks.json`, validating `iss`, `aud`, `exp`, `iat`, `sub`, `email_verified`, and `email`), registers new free users or links/signs in existing accounts, and returns `accessToken`, `refreshToken`, `user`, `device`, `isNewUser`, and `linkedExistingAccount`. Rejects disabled users (`403 ACCOUNT_DISABLED`), conflicting `google_sub` ownership (`409 GOOGLE_ACCOUNT_CONFLICT`), invalid tokens (`401 INVALID_GOOGLE_TOKEN`), unconfigured servers (`503 GOOGLE_AUTH_DISABLED`), or unmigrated DBs (`503 MIGRATION_REQUIRED`). |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Login with `email` or `username`, `password`, and `deviceUuid` (UUID v4). Returns `accessToken` (15m), `refreshToken` (30d), `user`, and `device`. Accounts created exclusively via Google (`password_hash IS NULL`) must sign in with Google until an administrator sets a password. |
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
| `POST` | `/api/v1/admin/vocabulary/drafts/publish` | Admin | Atomically publishes all pending drafts (up to 2,000 items) as **one single** `vocabulary_revisions` entry (one above both the server revision and bundled Android baseline), clears the published drafts, and emits delta entries in `vocabulary_changes`. |
| `POST` | `/api/v1/admin/vocabulary/import-seed` | Admin | Imports the SHA-256 verified canonical seed from trusted server storage (`<STORAGE_PATH>/seed/` or `storage/seed/` or `android-reference/seed/`). Idempotent and safe against private user data. |
| `PUT` | `/api/v1/admin/app/version` | Admin | Publishes/updates the self-hosted Android APK release manifest (`versionCode`, `versionName`, `minSupportedVersionCode`, `mandatory`, `apkUrl`, optional `sha256`/`sizeBytes` auto-computed from `Yadin.apk`, `releaseNotesFa`/`En`) persisted to `<STORAGE_PATH>/app/version.json`. |

### 2.4 Global Vocabulary (Read-Only)
The first subsequent publish also carries forward missing journal entries from online releases at or below revision 126. It uses current public concept state, carries forward archives as tombstones, and skips IDs already covered by a later delta. Recovery and the new batch commit together. Android installations at revision 126 receive the result through their existing incremental updater.

Strictly returns published global records (`owner_user_id IS NULL AND status = 'published' AND active = 1`). Draft, archived, and private user concepts are never exposed.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/vocabulary/manifest` | Public | Current global revision metadata (`revisionNumber`, `seedVersion`, `bundledBaselineRevision`, `conceptCount`, `categoriesCount`, `sha256`, `publishedAt`). |
| `GET` | `/api/v1/vocabulary/categories` | Public | Global categories ordered by `sortOrder ASC, name ASC`. |
| `GET` | `/api/v1/vocabulary/snapshot` | Public | Cursor-paginated global concepts with `entryType`, `grammarRole`, `isNegative`, ordered `contents` (`translationIndex`, `canonicalKey`, `note`), `categoryIds`, and outgoing `relations`. First page (`cursor=0`) also includes `categories`. |
| `GET` | `/api/v1/vocabulary/relations` | Public | Cursor-paginated active global semantic relations (`id`, `sourceConceptId`, `targetConceptId`, `relationType`, `isBidirectional`, `confidence`, `source`, `note`), with optional `conceptId` filter. |
| `GET` | `/api/v1/vocabulary/changes` | Public | Incremental delta feed (`sinceRevision`, `cursor`, `limit`) including both `upsert` payloads (with `grammarRole`, `isNegative`, `relations`) and `delete` tombstones. |

### 2.5 Personal Vocabulary & Categories (Strictly User-Isolated)
Every query and mutation enforces `owner_user_id = authenticatedUserId`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/me/vocabulary` | Bearer | Cursor-paginated list of the user's private concepts (`cursor`, `limit`, `q`, `includeDeleted`). |
| `GET` | `/api/v1/me/vocabulary/changes` | Bearer | Incremental change feed for the user's private concepts. |
| `POST` | `/api/v1/me/vocabulary` | Bearer | Creates a private concept (`201`) with `entryType`, optional `grammarRole` (`VERB`, `NOUN`, `ADJECTIVE`, `ADVERB`, `EXPRESSION`, `OTHER`), `isNegative` boolean flag, multiple translations, notes, and global/personal categories. |
| `GET` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Retrieves a single owned private concept (`404` if missing or owned by another user). |
| `PATCH` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Updates an owned private concept (including `grammarRole` and `isNegative`) and increments `version`. |
| `DELETE` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Soft-deletes (tombstones) an owned private concept (`204`). |
| `GET` | `/api/v1/me/categories` | Bearer | Lists global categories plus the user's own personal categories. |
| `POST` | `/api/v1/me/categories` | Bearer | Creates a personal category owned strictly by the user (`201`). |
| `PATCH` | `/api/v1/me/categories/{publicId}` | Bearer | Updates an owned non-default personal category (`403` for global or foreign categories). |
| `DELETE` | `/api/v1/me/categories/{publicId}` | Bearer | Deletes an owned non-default personal category (`204`). |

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
- `personal_category` — Creates, renames, reorders, or deletes user-owned non-default personal categories while rejecting global or foreign category IDs (`FORBIDDEN_ENTITY`).
- `personal_concept` — Creates, updates, or soft-deletes private concepts owned by the user (preserving `grammarRole` and `isNegative`) inside the same atomic database transaction as `recordOperation()`, and automatically creates missing personal categories referenced by `categoryId`/`categoryIds` using `categoryName`/`categoryNames` supplied by Android or Web clients.
- `focus_concept` — Per-user Priority / Focus Word Pool membership keyed by `(user_id, concept_id)` with `isFocused`, `priority` (`1..5`), optional `note` (`<= 250` chars), `clientUpdatedAt` conflict protection, and soft-delete / unstar support. Accessible to any global or user-owned concept; foreign private concepts are rejected (`CONCEPT_NOT_ACCESSIBLE`).
- `personal_relation` — Per-user directed or symmetric semantic edges in `concept_relations` (`USED_IN`, `INFLECTED_FORM`, `SYNONYM`, `ANTONYM`, `CONTRAST`, `EXAMPLE_OF`, `RELATED_TO`, `DERIVED_FROM`, `NEGATIVE_FORM`) with `isBidirectional`, `confidence`, `source = 'USER'`, optional `note`, self-reference prevention (`VALIDATION_ERROR`), accessible concept verification, and strict owner isolation (`FORBIDDEN_ENTITY`).

Global vocabulary entity types (`concept`, `global_concept`, `category`, `global_category`, `content`, `vocabulary_revision`) are strictly rejected (`FORBIDDEN_ENTITY_TYPE`). Referencing another user's private concept is rejected (`CONCEPT_NOT_ACCESSIBLE`).

---

## 3. Database Migrations (cPanel / phpMyAdmin — No SSH)

Migrations are **forward-only** and **non-destructive**:
1. `database/migrations/001_initial_schema.sql` — Baseline schema (never edited).
2. `database/migrations/002_android_compatibility_and_security.sql` — Adds `schema_migrations`, `users.public_id`/`username`, `access_tokens`, token family rotation columns, `rate_limits`, `audit_logs`, Android `categories`/`concepts`/`contents` fields, removes single-translation uniqueness on `contents`, fixes `concepts.owner_user_id` to `ON DELETE CASCADE`, fixes `vocabulary_changes.concept_id` to `ON DELETE SET NULL`, and adds `vocabulary_obsolete_ids`.
3. `database/migrations/003_personal_learning_and_sync.sql` — Creates `user_learning_states`, `user_difficulty_states`, `user_review_sessions`, `user_review_session_items`, `user_review_history`, `user_achievements`, `sync_operations`, and `sync_change_log`.
4. `database/migrations/004_admin_vocabulary_drafts.sql` — Additive table `admin_vocabulary_drafts` for server-side staged global vocabulary edits, additions, and archives prior to manual batch publication (also auto-created safely on first admin draft access via `MigrationRunner` on zero-SSH cPanel deployments).
5. `database/migrations/005_concept_relations_and_focus_pool.sql` — Adds `concepts.grammar_role` and `concepts.is_negative` (+ index `idx_concepts_grammar_role`), creates `concept_relations` (supporting both global `owner_user_id IS NULL` seed/admin edges and private per-user edges via generated `owner_scope_key`), and creates `user_focus_concepts` for per-user Priority / Focus Word Pool tracking.
6. `database/migrations/011_google_auth.sql` — Makes `users.password_hash` nullable (`VARCHAR(255) NULL`) for passwordless Google users and adds `users.google_sub VARCHAR(64) NULL` with `UNIQUE KEY uq_users_google_sub (google_sub)`.

### Production Migration Procedure (Manual, Admin Panel, or Safe Backup)
1. **Full Backup First:** In cPanel -> **phpMyAdmin**, select the production database -> **Export** -> SQL (include structure & data) and save the `.sql.gz` backup offline before changing anything.
2. **Apply via Web Admin Panel (Recommended for incremental releases such as `011`):** Sign in to the Web Admin Panel; pending migrations are detected automatically via `/api/v1/admin/setup/status` (`migrationsReady: false`) and can be applied cleanly with the database update button without phpMyAdmin or SSH.
3. **Or Apply Manually in phpMyAdmin:** Verify `001`–`010` are applied, then run `011_google_auth.sql` sequentially in phpMyAdmin -> **SQL** and record the checksum in `schema_migrations` so `GET /api/v1/ready` reports `"migrations": "up_to_date"`.
4. **Verify Live Health:** Confirm `GET https://yadin.manico.es/yadin/api/v1/health` and `GET https://yadin.manico.es/yadin/api/v1/ready` return HTTP `200`.

### Google Sign-In Setup Guide (Backend + Web + Android)
Yadin verifies Google OIDC ID tokens directly on the PHP backend (`src/Services/GoogleIdTokenVerifier.php`) using Google's public JWKS keys (no Firebase required). To activate Google Sign-In in production:

1. **Google Cloud Console — OAuth Consent Screen:**
   - Open [Google Cloud Console](https://console.cloud.google.com/) -> **APIs & Services** -> **OAuth consent screen**.
   - Choose **External**, fill in App name (`یادین` / `Yadin`) and support email, keep scopes minimal (`email`, `profile`, `openid`), and publish the consent screen to **Production** so any Gmail user can sign up freely without test-user limits.
2. **Create Web Application OAuth Client ID (Shared Server Audience):**
   - Go to **Credentials** -> **Create Credentials** -> **OAuth client ID** -> **Web application**.
   - Under **Authorized JavaScript origins**, add `https://yadin.manico.es` (and `http://localhost` if testing locally). Leave Authorized redirect URIs empty (Yadin uses Google Identity Services token callback & Credential Manager).
   - Copy the generated Client ID (`*.apps.googleusercontent.com`). This is your **`GOOGLE_WEB_CLIENT_ID`**.
3. **Create Android OAuth Client ID (Same Google Cloud Project):**
   - Go to **Credentials** -> **Create Credentials** -> **OAuth client ID** -> **Android**.
   - Package name: `com.manidigit.yadin`.
   - SHA-1 certificate fingerprint: extract from the release/CI signing keystore (`keytool -list -v -keystore debug.keystore -alias androiddebugkey -storepass android`).
   - Note: Android's `GetSignInWithGoogleOption` still passes `GOOGLE_WEB_CLIENT_ID` (fetched dynamically from `GET /api/v1/auth/config`) as the `serverClientId`, so the issued ID token's `aud` claim matches the Web Client ID without needing an APK rebuild when rotating IDs.
4. **Configure GitHub Secrets / `.env`:**
   - Add `GOOGLE_WEB_CLIENT_ID` (and optionally comma-separated `GOOGLE_ALLOWED_CLIENT_IDS` if multiple client IDs are ever active) in GitHub **Settings -> Secrets and variables -> Actions** so `.github/workflows/deploy.yml` writes them into `.env` on deploy (or add them directly to `.env` for local/manual installs).
5. **Apply Migration `011`:**
   - Deploy and run `011_google_auth.sql` via the Web Admin Panel (or phpMyAdmin), then verify `GET /api/v1/auth/config` returns `"googleEnabled": true`.

### Rollback Procedure
If any issue occurs during migration:
1. Do **not** run partial ad-hoc `DROP` queries on live data.
2. Restore the pre-migration `.sql.gz` backup taken in Step 1 via phpMyAdmin (or cPanel Backup Wizard).
3. Revert the GitHub `main` branch commit to trigger FTPS redeploy of the previous code version.

---

## 4. First-Admin Setup Wizard & Canonical Seed Import

### Recommended Path (Zero-CLI Web Setup Wizard)
1. Ensure `ADMIN_BOOTSTRAP_TOKEN` (>=32-char random secret) is configured in GitHub Secrets and push to `main`. `.github/workflows/deploy.yml` automatically deploys the code and `.env` (and copies verified seed files to `.htaccess`-protected `storage/seed/` only if placed in `android-reference/seed/` locally).
2. Open `https://yadin.manico.es/yadin/` in your browser. When no administrator exists yet, the **Initial Setup Wizard** opens automatically.
3. Enter your `ADMIN_BOOTSTRAP_TOKEN`, verify username/email, use the built-in browser-local **Generate Strong Password & Copy** button, and click **Run Setup & Create Admin**.
   - Calls `POST /api/v1/admin/setup`, applies pending migrations (`001`–`003`) non-destructively, creates the first admin, and permanently locks the endpoint (`409`).
4. Click **Sign in directly**, then click the one-click **Import Seed** banner on the dashboard if bootstrapping a fresh host from `storage/seed/` (calls `POST /api/v1/admin/vocabulary/import-seed` with SHA-256 verification).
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
- Runs `composer validate`, `php -l` across all `.php` files, `php tests/run.php` (self-contained with a temporary SHA-256 seed fixture under `sys_get_temp_dir()`), `node --check`, and `node --test tests/domain-algorithms.test.mjs` on every push.
- Deploys `index.php`, `.htaccess`, `bootstrap/`, `database/`, `downloads/`, `src/`, `vendor/`, `web/`, and runtime `.env` over explicit FTPS (`ssl:verify-certificate true`, `ftp:ssl-force true`, `ftp:ssl-protect-data true`).
- Probes `/yadin/`, `/api/v1/health`, `/api/v1/ready`, and `/api/v1/admin/setup/status` post-deploy and fails if `/yadin/`, `/health`, or `/ready` do not return HTTP `200`.
- Does **not** automatically alter the production database on push.

---

## 6. Android & Web Client Offline-First Sync & Feature Parity (`android-reference/` & `web/`)

The Android client (`com.manidigit.yadin`, **Room v13**, bundled seed generated dynamically at build time from the live server into `BuildConfig.BUNDLED_SEED_*` & `assets/seed/seed_meta.json`, e.g., **`rev_135` / rev `135`**) lives in `android-reference/` and connects directly to `https://yadin.manico.es/yadin/api/v1` while remaining 100% functional offline. Static vocabulary database files are intentionally excluded from Git tracking so APKs never ship stale snapshots. The Web client (`web/`, **IndexedDB v3**) shares the same domain logic, 20-stage priority curriculum (`priorityPilot.js`), settings schema, backup format (`schemaVersion = 3`), relation metadata, Priority Focus Pool, and two-way sync protocol.

### 6.1 In-Place APK Update Guarantee
- `applicationId` (`com.manidigit.yadin`) is unchanged and existing user data is preserved across upgrades.
- Room upgrades non-destructively from **v11 → v12 → v13** (`MIGRATION_11_12` adds `sync_outbox` and `sync_metadata`; `MIGRATION_12_13` adds `concept_relations`, `focus_concepts`, and difficulty `updatedAt`) without modifying or deleting existing user tables or study progress.
- APK signing in `/.github/workflows/android.yml` first runs `python3 scripts/sync_live_seed.py` against `https://yadin.manico.es/yadin/api/v1` to bundle the latest published vocabulary offline, and signs with the canonical keystore stored exclusively in the `ANDROID_DEBUG_KEYSTORE_BASE64` GitHub Actions secret (never committed to Git). The workflow validates the decoded keystore via `keytool -list -keystore debug.keystore -storepass android -alias androiddebugkey` and fails fast if missing or corrupted, preventing signature-mismatched APKs.
- Android CI passes `versionCode = 127 + github.run_number`. Gradle and CI read the two-part display name from `android-reference/version-name.txt`. Advance the minor digit once per release, carrying 2.9 to 3.0. Check the installed and published codes before distributing a new APK.

### 6.2 Client Sync & Security Architecture
- **Encrypted Token Storage (`CloudAuthStore`):** Access and refresh tokens are encrypted using an Android Keystore `AES/GCM/NoPadding` (256-bit) key before being written to private `SharedPreferences`.
- **Single-Flight Token Refresh & Socket Resilience (`CloudApiClient`):** All requests require HTTPS, send `Connection: close` to prevent shared-hosting Keep-Alive socket aborts, automatically retry transient socket/IO failures up to 3 times with backoff, and serialize `POST /api/v1/auth/refresh` via a coroutine `Mutex` so parallel calls cannot trigger server-side refresh-token reuse revocation.
- **Two-Way Offline-First Sync (`SyncOutboxRecorder` + `CloudSyncManager`):**
  - Captures local changes into `sync_outbox` with SQL-level referential push priority (`personal_category` → `personal_concept` → `user_setting` → `review_session` → `review_session_item` → `review_history` → `learning_state` → `difficulty_state` → `achievement` → `focus_concept` → `personal_relation`).
  - Runs `CloudSyncManager.cleanUpOutboxQueue()` (`recoverHistoryAndSessionsFromOutbox()`, `SyncDao.pruneUntouchedSeedRows()`, `SyncDao.deduplicateOutbox()`, and `backfillMissingHistoryFromPracticedLearningStates()`) on startup and before seeding/pushing.
  - Snapshots all genuinely practiced/modified offline records (`cloud_snapshot_v2_seeded_<userId>`) via `SyncPayloadBuilder.isPracticedLearningState` and `isPracticedDifficultyState` (strictly excluding untouched bundled seed rows), and only enqueues genuine deltas or explicit repairs without regenerating duplicate queues.
  - Paces multi-page push and pull loops (`50ms` inter-batch pause) with transient `IOException` retry/recovery so shared-hosting connection resets mid-pagination preserve progress instead of failing the sync.
  - Accepts both standard UUID and Android composite (`${sessionId}_${conceptId}_${direction}_${index}`) `reviewAttemptId` strings on `/api/v1/sync/push` via deterministic UUID v5 hashing (`Uuid::fromDeterministicString`), and uses non-cascading `ReviewSessionDao.upsertSessionSafe()` on `/api/v1/sync/pull` so updating a session never triggers SQLite `ON DELETE CASCADE` on `review_history`.
  - Excludes device-local settings (`seedImported`, `seedVersion`, `seedRevision`) from cloud push/pull while bidirectionally mapping all shared Android/Web settings (`themeId`, `isDark`, `reviewAlgorithm`, `fsrsDesiredRetention`, `difficultyThreshold`, `appLanguageDirection`, `defaultReviewMode`, `defaultQuizLevel`, `quizAutoAdvanceSeconds`, `showCategoryInReview`, `ttsEnabled`, `ttsAutoPlay`, `ttsSpeechRate`, `dailyGoal`).
- **Incremental Global Vocabulary Updates (`RemoteSeedUpdateRepository` & `CloudSyncManager`):**
  - Uses `GET /api/v1/vocabulary/manifest`, `GET /api/v1/vocabulary/categories`, `GET /api/v1/vocabulary/relations`, and `GET /api/v1/vocabulary/changes?sinceRevision=...` (no login required) to apply only newly published global vocabulary edits, relations, and tombstones while preserving all local learning progress.
  - When incremental delta upserts update `ConceptEntity.defaultDifficulty`, `CloudSyncManager.resolveCalibratedDifficultyUpdate()` monotonically upgrades unpracticed `DifficultyStateEntity` rows (`consecutiveCorrect == 0 && consecutiveWrong == 0 && !hasReachedVeryHard && serverDefault.ordinal > localCurrent.ordinal`) for both `NORMAL` and `REVERSE` directions without ever downgrading existing difficulties or touching practiced cards.
  - Incremental seed updates cleanly pull only server revisions newer than the APK's bundled `seedRevision` (`135+`) while preserving legacy upgrades from `126` and keeping all `SEED`/`ADMIN` `concept_relations` synchronized.

### 6.3 Self-Hosted Android OTA Release & Auto-Update Workflow (Zero-Touch APK Inspection)
Yadin distributes and updates its Android APK directly from `https://yadin.manico.es/` without requiring users to visit GitHub or admins to manually edit version numbers after uploading:
- **Server Manifest (`AppVersionService` & `AppVersionController`):**
  - `GET /api/v1/app/version` serves the active release manifest (database-independent, `Cache-Control: no-cache, must-revalidate`) resolved from `<STORAGE_PATH>/app/version.json`, `downloads/version.json`, or `app-version.json` (preferring the administrator manifest in storage over redeployed defaults).
  - When a local APK file exists on disk matching `apkUrl` (`public_html/Yadin.apk`, `Yadin.apk`, or `downloads/Yadin.apk`), `AppVersionService` automatically parses `AndroidManifest.xml` inside the APK (via `ZipArchive` with a pure-PHP ZIP fallback + binary AXML parser) to extract `packageId`, `versionCode`, and `versionName`, recomputes `sizeBytes` and `sha256` whenever the file size or modification timestamp changes, and caches the metadata in `<STORAGE_PATH>/app/apk_meta_cache.json`.
  - `PUT /api/v1/admin/app/version` remains available for Admins who also want to set optional Persian/English release notes or toggle `mandatory` enforcement via the Web **Admin Panel -> مدیریت انتشار نسخه اندروید (OTA)** card.
- **Zero-Touch Release Steps:**
  1. Download the signed `app-debug.apk` from GitHub Actions (which automatically assigns `versionCode = 127 + github.run_number`) and upload it as `public_html/Yadin.apk` (or `downloads/Yadin.apk`) via cPanel File Manager or FTPS.
  2. Done — `GET /api/v1/app/version` immediately detects the new APK's `versionCode`, `versionName`, `sizeBytes`, and `sha256` automatically without requiring manual Admin Panel entry. *(Optional: Admins can still publish custom `releaseNotesFa` or `mandatory` flags in Admin Panel.)*
- **Android Client OTA Engine (`RemoteAppUpdateRepository`, `SettingsViewModel`, `AppUpdateComponents`):**
  - Silently checks `GET /api/v1/app/version` once database initialization finishes (`MainViewModel.initializeDatabase()`), cleaning up older cached APKs (`cleanupStaleApks`) and verifying cached files by length and SHA-256 (`getCachedApkIfValid`).
  - Surfaces a non-intrusive `AppUpdateTopPill` on `HomeScreen`, a subtle dot badge on the Settings bottom-navigation icon, an `AppUpdateSettingsBadge` on Settings' **درباره یادین** entry, an interactive status/check card in `AboutScreen`, and a Material 3 `AppUpdateBottomSheet` (`Downloading` progress, `Verifying`, `PermissionRequired` Unknown Sources guidance with automatic `ON_RESUME` installer continuation, `ReadyToInstall`, and non-dismissible `mandatory` / `< minSupportedVersionCode` enforcement).
  - Enforces HTTPS-only APK downloads, streaming progress updates, `PK` ZIP/APK header magic check, SHA-256 digest verification, and `FileProvider` (`cache-path="apk_updates/"`) installation intent via `REQUEST_INSTALL_PACKAGES` — preserving all Room data and study progress in-place.

## Web administration, migration 009

The redesigned directory becomes available after 009. Before applying it, verify a restorable backup, the current migration ledger, MariaDB compatibility and that no unrelated migrations are pending. Apply through the existing authenticated migration control only after release approval. A push whose head message contains `[hold deploy]` runs validation without deploying that push. Later normal pushes and manual deploys include these changes. Coordinate them with release approval.

All paths below are under /api/v1/admin with existing administrator middleware.

- GET /users?mode=directory&page=1&limit=50 returns items, summary, page, limit, filteredTotal and asOf. For search use POST /users/search with q, status, role, subscriptionFilter, sort, order, page and limit as JSON. Do not log request bodies. The old cursor contract remains available.
- GET /users/{id} returns user with profile and profileVersion. POST /users accepts profile. PATCH /users/{id} accepts a partial profile, email and username with expectedProfileVersion. Use null to clear optional values. A stale write returns 409. GET /users/{id}/devices and DELETE /users/{id}/devices/{deviceId} are scoped to the target account.
- GET /users/{id}/learning-summary?direction=NORMAL or REVERSE is read-only. Last activity uses epoch milliseconds. Other timestamps in the summary are ISO 8601 UTC. POST /users/{id}/subscription accepts set_started_at with startedAt in UTC, reason, idempotencyKey and expectedVersion. This only corrects a start date and never extends expiration.
- Run `php tests/admin-directory.php` in addition to the baseline suite. Production verification and rollout remain separate from implementation.

### توضیحات نسخهٔ اندروید

برای هر APK، در CHANGELOG.md ریشهٔ مخزن یک بخش مانند نمونهٔ 164:2.6 ثبت کنید. عدد اول versionCode و بخش بعدی versionName دقیق فایل است. برچسب‌های fa و en جدا هستند. هنگام انتشار، scripts/export_android_notes.py فقط متن علامت‌گذاری‌شده را به downloads/android-notes.json تبدیل می‌کند. یادداشت‌های داخلی خارج از این بخش‌ها منتشر نمی‌شوند.

پس از تشخیص APK، توضیح ذخیره‌شدهٔ مدیر برای همان کد و نام اولویت دارد. در غیر این صورت متن همان نسخه از فهرست خوانده می‌شود و در نبود آن فیلد خالی می‌ماند. تغییر کد یا نام در فرم، پیش‌نویس قبلی را کنار می‌گذارد و بازگشت به همان نسخه در همان فرم آن را بازیابی می‌کند. ذخیرهٔ عمدی متن خالی برای نسخهٔ فعلی، توضیح را پاک می‌کند.

هنگامی که کد APK بالاتر از کد فایل پایه باشد، تاریخ انتشار از زمان فایل APK به دست می‌آید، حتی اگر در استقرار وب فایل پایه دوباره کپی شده باشد.

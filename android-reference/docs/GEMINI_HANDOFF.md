# Yadin Server — Implementation Contract for Gemini Studio

**Read this file as the sole implementation brief available inside this repository backup.**
Gemini Studio is expected to receive a backup of **this repository only**. It does not have access to the Android repository and must not be instructed to browse, compare, or fetch it. All Android facts needed for backend compatibility are reproduced here from a direct source audit.

- Backend repo: `manidigit/Yadin-Server`
- Android repo: Unified inside `android-reference/` in `manidigit/Yadin-Server` (independent, zero dependency on legacy `manidigit/Yadin`)
- Production API base: `https://yadin.manico.es/yadin/api/v1`
- Host: cPanel shared hosting, PHP 8.3, MariaDB 10.6, no SSH, cron available.
- Project URL prefix: `/yadin/`
- FTP host: `autumn.ourhosted.com`, Explicit FTPS port 21, certificate verification ON.
- FTP account is jailed to project directory; deployment secret `FTP_REMOTE_DIR=/`.

---

## 1. Scope and responsibility

Implement the PHP backend for a multi-user Yadin Android app. The Android app remains Offline-First and continues to run locally without authentication/network. The backend must support:
1. administrator-created accounts (no public registration);
2. secure authentication and device/session management;
3. a centrally managed, shared, read-only published vocabulary;
4. private user vocabulary (never automatically public);
5. private per-user learning progress and settings;
6. reliable incremental synchronization for multiple devices;
7. admin management and safe operations.

Do not rewrite the Android app. Do not invent Android code or claim Android migrations are implemented. The Android schema facts in this brief are the integration contract the server must respect.

**Product decision override:** the old Android product spec says there is no account/backend. That statement is obsolete for the multi-user project. Preserve all learning algorithms, user-visible behavior and offline operation; add accounts and sync as an optional cloud layer.

## 2. Production baseline — verified

These endpoints are live and have been verified with HTTP 200:
- `GET https://yadin.manico.es/yadin/api/v1/health` → `{"status":"ok",...}`
- `GET https://yadin.manico.es/yadin/api/v1/ready` → `{"status":"ready","checks":{"database":"ok"},...}`

Keep them working throughout implementation. The project root `/yadin/` currently returns JSON 404 because no root route exists; this is not an API failure and is not an implementation priority.

Existing server files:
- `index.php` — only registers GET health and ready.
- `src/Http/Router.php` — only supports GET, exact path matching, no route parameters or middleware.
- `src/Http/Request.php` — method/path/query/headers/raw body; no parsed JSON, content-type validation or auth principal.
- `src/Http/Response.php` — JSON response helper, status and basic headers.
- `src/Database/Connection.php` — PDO, exceptions, native prepared statements, MariaDB DSN.
- `src/Support/Env.php` — loads `.env`; supports base64 values.
- `bootstrap/app.php` — Composer autoload, `.env`, timezone.
- `database/migrations/001_initial_schema.sql` — initial schema described below.
- `.github/workflows/deploy.yml` — PHP validation, Composer install, FTPS deploy, health/readiness smoke checks.

There is no auth, no admin endpoint, no token validation, no personal learning sync, no migration runner, no automated test suite and no API contract enforcement yet.

## 3. Exact Android compatibility audit (source audit, not assumptions)

The Android repository currently uses Kotlin/Room, schema version **11**, and these entities:

| Android table | Current columns / meaning | Ownership requirement |
|---|---|---|
| `concepts` | `id:String`, `entryType`, `categoryId?`, `active`, `createdAt`, `updatedAt` | Shared concepts and personal concepts must be distinguishable. |
| `contents` | `id`, `conceptId`, `languageCode`, `text`, `canonicalKey`, `note?`, `translationIndex` | Belongs to concept; multiple rows for same concept/language are supported. |
| `categories` | `id`, `name`, `sortOrder`, `isDefault` | Shared taxonomy plus personal categories needs explicit rules. |
| `concept_categories` | composite `conceptId + categoryId` | Inherits concept ownership. |
| `learning_states` | concept/direction, stage, review dates, SM-2 and FSRS fields | Per-user, per-concept, per-direction. |
| `difficulty_states` | concept/direction, current difficulty, consecutive correct/wrong, very-hard flag | Per-user, per-concept, per-direction. |
| `review_sessions` | id, start/end, reviewType, mode, direction, quizLevel, status, position, item count | Per-user. |
| `review_session_items` | sessionId, position, conceptId, direction, state | Inherits user through session; validate concept visibility. |
| `review_history` | sessionId, reviewAttemptId, conceptId, direction, reviewedAt/day, correctness, type/mode/stage, quiz fields | Per-user; append-only history. |
| `settings` | `key` primary key, `value` | Per-user, plus clearly separate pre-login local settings. |
| `achievements` | id, unlockedAt?, progress | Per-user progress; achievement definitions may be shared/static. |

Relevant source files:
- `app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt`
- `app/src/main/java/com/manidigit/yadin/data/local/entity/{ConceptEntity,ContentEntity,CategoryEntity,ConceptCategoryEntity,LearningStateEntity,DifficultyStateEntity,ReviewSessionEntity,ReviewSessionItemEntity,ReviewHistoryEntity,SettingEntity,AchievementEntity}.kt`
- `app/src/main/java/com/manidigit/yadin/data/local/dao/{ConceptDao,LearningDao,ReviewSessionDao,SettingsDao,AchievementDao}.kt`
- `app/src/main/java/com/manidigit/yadin/data/repository/{SeedImporter,RemoteSeedUpdateRepository,VocabularyRepository,BackupRepository}.kt`
- `docs/Yadin-Specification1-1.md`

Important exact behaviors:
- Learning and difficulty states are separate for NORMAL and REVERSE directions.
- Review history is the source for review statistics and streaks; do not collapse it into counters or overwrite it.
- Session answer processing is already designed to be transactional/idempotent locally; preserve that semantic in cloud sync.
- The current app supports multiple translations per concept/language via `translationIndex`.
- Vocabulary seed is currently bundled/static and the remote seed update is pull-only from GitHub files. Do not assume the server already replaces this mechanism.
- Backup/restore supports vocabulary, progress, settings and history. Cloud sync must not break local backup/restore.
- Existing custom vocabulary is currently stored in the same `concepts` table; the current Entity has no owner/source column. Server must not infer ownership of legacy local concepts.
- Existing DAO queries are not user-scoped because the app is single-user today. Android will need a separate migration and DAO scoping phase; backend must not trust a client-supplied userId.

**Critical migration risk found in Android source:** Room database is version 11 with `exportSchema=false`, and builder currently includes `fallbackToDestructiveMigration()` and `fallbackToDestructiveMigrationOnDowngrade()`. A missing migration can destroy local data. This must be removed/fixed in the Android workstream; do not copy this pattern into server migrations.

## 4. Existing MariaDB schema — current state and mismatches

Migration `001_initial_schema.sql` currently creates:

- `users`: id, email unique, password_hash, display_name, role enum(admin/member), status enum(active/disabled).
- `devices`: user_id, device_uuid unique per user, device_name, platform, last_seen_at, revoked_at.
- `refresh_tokens`: user_id, device_id, token_hash unique, expires_at, revoked_at.
- `user_settings`: user_id + setting_key primary key, value_json.
- `concepts`: public_id UUID, owner_user_id nullable, status(draft/published/archived).
- `contents`: concept_id, language_code, content_type enum(term/translation/note/example/pronunciation), content_text.
- `categories`: slug, name.
- `concept_categories`: concept_id + category_id.
- `vocabulary_revisions`, `vocabulary_changes`: revision and upsert/delete journal.

**Do not modify or rerun migration 001 on a live database.** Add forward-only migrations and an explicit, safe migration procedure.

### Schema mismatches to resolve before API implementation

1. **Multiple translations:** Android `ContentEntity` permits multiple rows with the same `conceptId + languageCode` and distinguishes them with `translationIndex`. Server migration 001 has unique `(concept_id, language_code, content_type)`, which can reject valid Android data. Change the future schema with a new migration: support ordered multiple contents; preserve `canonicalKey`, `note`, `translationIndex`; define how the old `content_type` maps to Android `languageCode`/content semantics. Do not silently drop duplicate translations.
2. **Content shape:** Android has `text`, `canonicalKey`, `note`, `translationIndex`; server currently has only `content_text` and `content_type`. The API payload and DB must represent all Android fields.
3. **Concept identity:** Android uses string IDs; server uses numeric internal id plus `public_id`. Use UUID `public_id` as the stable external ID. Keep numeric IDs internal. Preserve Android IDs only if they are valid stable UUIDs; otherwise maintain explicit mapping rather than silently changing references.
4. **Categories:** Android has `sortOrder` and `isDefault`; server currently only slug/name. Add fields or a deterministic API mapping. Preserve category IDs/slugs across revisions.
5. **Vocabulary ownership:** `owner_user_id=NULL` can represent global content; non-null means private owner. Enforce that members cannot publish/edit global vocabulary. Private concept, contents and category associations must all be owner-checked. A private concept must never be returned by global vocabulary endpoints.
6. **Learning data:** migration 001 has no server tables for learning states, difficulty states, review sessions/items/history or achievement progress. Add user-owned tables in a later migration.
7. **Access tokens:** migration 001 only has refresh tokens. Implement revocable access token storage or a secure alternative with server-side revocation semantics; do not claim immediate logout if access tokens remain valid.
8. **Idempotency:** no sync operation journal exists. Add unique per-user operation IDs and transactional cursor handling.
9. **User settings:** existing `user_settings` is suitable in principle; validate JSON and ensure only authenticated user can read/write their settings.

## 5. Ownership and authorization rules

Three distinct scopes:

### Global vocabulary
- `owner_user_id IS NULL` and `status='published'` only.
- Read-only to member devices.
- Changes are published by admin through revision transactions.
- Client pulls manifest/revisions; client never pushes global vocabulary mutations.
- Global tombstones must be retained long enough that offline devices cannot resurrect deleted concepts.

### Personal vocabulary
- `owner_user_id = authenticated_user_id`.
- Private by default; only owner can CRUD.
- Never implicitly publish or merge into global dictionary.
- Validate ownership for concept, contents, categories and all joins; prevent IDOR.
- No client-supplied owner ID is trusted.

### Personal learning data
- Every row is scoped to authenticated user.
- Derive user ID from validated access token, never from request JSON/query/path.
- Session item and history writes must verify session and concept belong to same user/visible scope.
- History is append-only; corrections must be represented explicitly rather than destructive overwrite.
- Settings and achievements are private per user.

A user can study global vocabulary and private vocabulary. The API must allow learning records to refer to either a published global concept or that same user's private concept, but never another user's private concept.

## 6. Authentication contract

### Accounts
- No public signup endpoint.
- Admin creates members, disables accounts and resets passwords.
- Normalize email using trim + lowercase.
- Use `password_hash` / `password_verify`; Argon2id when available, otherwise PASSWORD_DEFAULT.
- Login failure response must not reveal whether the email exists.
- Disabled accounts cannot login or refresh.
- Enforce rate limits for login and sensitive admin actions.

### Tokens
- Use opaque cryptographically secure random bearer tokens (no JWT requirement).
- Access token lifetime: 15 minutes.
- Refresh token lifetime: 30 days.
- Access token: at least 32 random bytes; refresh token: at least 64 random bytes.
- Store only SHA-256 token hashes in DB; never store raw tokens.
- Refresh rotation is mandatory and atomic; a refresh token is one-time-use.
- Reuse of a revoked/rotated refresh token triggers revocation of that device's token family and security logging.
- Logout revokes current access and refresh credentials.
- Logout-all revokes all devices/sessions.
- Device revocation invalidates its tokens.
- Never log Authorization header, access token, refresh token or password.
- Android stores tokens only in Keystore-backed secure storage; never Room/plain preferences/backup.

### First admin bootstrap
The host has no SSH, so do not make a permanent public bootstrap route.
Provide a one-time bootstrap method with a high-entropy secret stored only in server ENV, strict one-time state/lock, rate limiting, and immediate disable after first admin is created. If that cannot be made safe on shared hosting, provide a documented secure manual DB bootstrap using a precomputed password_hash generated locally. Never ship a default password or print credentials to CI logs.

## 7. API contract (all under /api/v1)

All responses JSON. Error envelope:
```json
{"error":{"code":"VALIDATION_ERROR","message":"Human-readable message","details":{}}}
```
Never expose SQL, stack traces, filesystem paths, secrets or internal exception messages.

### System / public
- `GET /health` — existing liveness.
- `GET /ready` — existing DB readiness, extend to schema/migration readiness without leaking internals.
- `GET /vocabulary/manifest` — current published revision, schema version, counts, timestamp.
- `GET /vocabulary/changes?since={revision}&limit={n}` — incremental revision changes with stable UUIDs and tombstones; bounded page size.
- `GET /vocabulary/snapshot?cursor={cursor}&limit={n}` — paginated initial snapshot/recovery. Never return the whole large vocabulary unbounded.

### Authentication
- `POST /auth/login`: email, password, deviceUuid, deviceName, platform.
- `POST /auth/refresh`: refresh token; rotate atomically.
- `POST /auth/logout`: revoke current session.
- `POST /auth/logout-all`: revoke every device/session.
- `GET /auth/me`: authenticated profile and role.
- `GET /auth/devices`: current user's devices.
- `DELETE /auth/devices/{deviceId}`: revoke only a device owned by current user.

### Admin
- `POST /admin/users`: create member.
- `GET /admin/users`: paginated list.
- `PATCH /admin/users/{id}`: display name/status.
- `POST /admin/users/{id}/reset-password`: set a new password.
- `POST /admin/vocabulary/publish`: validate and publish a new revision.
- Every admin endpoint checks role server-side. A member must get 403.

### Personal vocabulary
- `GET /me/vocabulary`
- `POST /me/vocabulary`
- `PATCH /me/vocabulary/{publicId}`
- `DELETE /me/vocabulary/{publicId}`
- `GET /me/vocabulary/changes?cursor=...`
All operations enforce owner identity; private data is never included in global endpoints.

### Personal sync (two-way)
- `GET /sync/pull?cursor={opaqueCursor}&limit={n}`
- `POST /sync/push`
Push operations include `operationId` UUID, `entityType`, `entityId`, operation, `baseVersion`, `updatedAt`, payload.
Response is per-operation: applied / duplicate / conflict / rejected.
Duplicate operationId for the same user must never apply twice.
Cursor advances only after successful transaction/commit.
Never accept global vocabulary writes through personal sync.

### User settings
- `GET /me/settings`
- `PUT /me/settings` (validated bounded payload)
Settings key/value must be per authenticated user.

### HTTP conventions
- 200 success, 201 created, 204 deleted/logout success, 400 malformed, 401 missing/invalid/expired token, 403 insufficient role/ownership, 404 missing, 409 conflict, 422 validation, 429 rate limit, 500 generic internal error, 503 unavailable.
- Request body max size; JSON Content-Type required for JSON routes.
- Pagination default 50, max 200.
- API timestamps UTC ISO-8601. Preserve local `reviewedDay` semantics sent by Android; do not recalculate historical local days on server.

## 8. Vocabulary data contract

The app's current content model is not a generic one-row-per-language translation table. Preserve:
- stable concept UUID;
- entryType;
- active/soft-delete status;
- primary category plus many-to-many categories;
- ordered content rows;
- languageCode;
- text;
- canonicalKey (normalization must match Android's existing normalization; do not invent a new one);
- note;
- translationIndex.

Global dictionary is pull-only on Android. A new published revision is atomic:
1. validate concepts and all related content/category references;
2. create revision number;
3. write upsert/delete journal;
4. mark snapshot state as published;
5. commit all together.
Never expose draft/archived concepts in normal manifest/snapshot/changes. Delete operations produce tombstones. Snapshot and changes must be revision-consistent under concurrent publishing.

Current Android seed constants at audited source:
- `CURRENT_SEED_VERSION = "13307_v2.5.0"`
- `CURRENT_BUNDLED_SEED_REVISION = 124`
The seed is currently imported locally; the backend must not assume every client starts at revision 0. Define an explicit mapping/upgrade path from bundled revision 124 to server revision. Until verified, preserve the current static GitHub seed updater as fallback and do not break first-run import.

## 9. Personal sync semantics

- Local Android DB remains source of truth for immediate UI/offline operations.
- Client queues local mutations in a durable outbox and retries via WorkManager; server supports idempotent push.
- Review history is append-only and deduplicated by operationId/reviewAttemptId. Never use last-write-wins to discard history.
- Learning state and difficulty state are separate records per direction; reconcile with version/baseVersion and deterministic conflict responses.
- Review session, session items and history must be committed consistently. If a batch fails, cursor must not advance and client must be able to retry safely.
- Deletion uses tombstones; do not hard-delete sync-visible entities until retention guarantees no offline resurrection.
- A user switching devices must not see another user's progress.
- A logout/login account switch must never expose the previous account's local rows.
- Initial legacy local data has no trustworthy account owner. Backend must not automatically assign it to whichever account logs in first. Android must ask the user before local legacy data is attached to an account.

## 10. Backend architecture and minimum implementation

Keep dependencies minimal for shared hosting. No daemon, queue server, shell access or long-running process may be assumed.

Recommended boundaries:
- Http: Router, Request, Response
- Middleware: authentication, role authorization, rate limiting
- Controllers: Auth, AdminUsers, Vocabulary, PersonalVocabulary, Sync, Settings
- Services: AuthService, TokenService, UserService, VocabularyPublisher, VocabularyQuery, SyncService
- Repositories: PDO query classes
- Validation: typed input validators
- Database: connection + forward-only migrations
- Tests: unit/integration tests using isolated test DB

Router requirements:
- GET/POST/PUT/PATCH/DELETE
- path parameters with strict decoding and validation
- middleware chain and typed handler contract
- JSON body parsing and content-type checks
- generic exception handling with correlation ID
- 404/405 distinction
- no direct route logic for SQL/authentication.

Database:
- PDO prepared statements only.
- transactions for refresh rotation, admin changes, vocabulary publish and sync batches.
- InnoDB foreign keys and indexes.
- migration table/version tracking; never auto-run unreviewed destructive DDL in production.
- migrations must be safe to run twice only if designed explicitly; never rely on CREATE TABLE IF NOT EXISTS to hide schema drift.
- backup DB before schema migration and test restore.
- add indexes for user_id, updated_at/version, revision and expiry queries.

## 11. Deployment constraints

- PHP 8.3; MariaDB 10.6.
- Shared cPanel hosting; no SSH. Cron exists but do not require a persistent worker.
- Use current GitHub Actions FTPS deploy and secrets; do not change certificate verification to false.
- FTP host must remain `autumn.ourhosted.com`; certificate verification remains enabled.
- FTP remote directory is `/` because FTP user is jailed to the project directory. Do not replace it with an absolute cPanel path.
- `.env` currently gets deployed into the project webroot and is denied by `.htaccess`. Improve by moving it outside webroot if hosting layout allows; otherwise keep deny rules and add an actual HTTP exposure test. Never output env values in diagnostics.
- Existing workflow currently performs syntax validation and live health/readiness smoke tests; extend CI with tests and schema checks.
- Never run production migration automatically from a push workflow without explicit backup and approval gate.

## 12. Prioritized execution plan

### Phase A — Audit and safety baseline
- Verify live schema against migration 001; inspect table definitions/indexes and row counts without exposing data.
- Add test harness and migration tracking.
- Harden Router/Request/Response and central error handling.
- Preserve health/ready endpoints.

### Phase B — Authentication and admin accounts
- Forward-only migrations for access tokens, security events/rate limits if needed.
- Auth endpoints, token rotation/reuse detection, device revocation.
- First-admin bootstrap and admin-only user CRUD.
- Tests for invalid credentials, disabled user, refresh reuse, logout, IDOR, role bypass.

### Phase C — Vocabulary schema compatibility and publication
- Fix content multiplicity and add Android-compatible content fields.
- Add category metadata mapping.
- Manifest, snapshot, changes, revision publishing and tombstones.
- Verify global endpoints exclude all private concepts.

### Phase D — Private vocabulary and user settings
- Owner-only CRUD and per-user settings.
- Verify every query has ownership enforcement.

### Phase E — Learning data sync
- Add user-owned learning/difficulty/session/history/achievement tables.
- Outbox idempotency journal, pull cursor, push transaction and conflict rules.
- Test multiple devices, duplicate batches, concurrent updates, retries and account isolation.

### Phase F — Production hardening
- Rate limiting, security event logging, privacy checks, backups/restore, endpoint contract tests, deployment rollback plan.
- Keep Android static seed fallback working until Android client migration is separately completed.

## 13. Acceptance criteria — do not claim Done without evidence

1. Existing production health and ready return HTTP 200.
2. No public registration endpoint exists.
3. Admin can create a member; member cannot create/manage accounts.
4. Disabled user cannot login or refresh.
5. Passwords and raw tokens are never stored/logged.
6. Refresh rotation, reuse detection, logout and device revoke are tested.
7. User A cannot read/change/delete User B's private vocabulary, settings, progress or devices (IDOR tests).
8. Global vocabulary endpoints never return draft/private concepts.
9. Multiple translations for same language survive round-trip without loss or reordering.
10. Android content fields (canonicalKey, note, translationIndex) round-trip exactly.
11. Global revision changes and tombstones are idempotent and recoverable by snapshot.
12. Personal sync duplicate operation is applied once; history is never lost.
13. All migrations tested on empty DB and a populated copy of the current schema.
14. No secrets in diff, logs or test fixtures.
15. CI green; production deploy only after backup, migration approval and smoke test.

At completion, report only: implemented endpoints, migrations, tests actually run and their results, remaining gaps, commit SHA, CI run link. Do not say Android is complete; it is a separate client workstream.

---

## 14. Explicit warning to Gemini Studio

You have only this server repository backup. You cannot inspect the Android repository in this Studio session. Do not claim to have compared both repositories or ask the owner to connect GitHub.

All required Android-side compatibility facts are stated in Sections 3, 8 and 9. Work against this contract. The owner will later apply the Android-side migration/integration separately.

Do not start by generating a generic architecture report. Inspect this PHP repository, implement the backend phases, run tests, and return a deployable result. Keep production credentials and all GitHub secrets out of the backup.


## Mandatory Android reference — read before implementation

The complete Android source/reference snapshot, Room schema/entities/DAOs, repositories, algorithms, tests and product specification are mirrored under `android-reference/`. The vocabulary seed manifest and verified compressed seed are under `android-reference/seed/`.

**Read these first:**
1. `ANDROID_AUDIT_AND_GEMINI_INSTRUCTIONS.md` — authoritative cross-repository audit, data model, incompatibilities, security findings, migration rules and implementation order.
2. `android-reference/README.md` — what was mirrored and how to use it.
3. `android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt` and the adjacent `entity/`, `dao/`, and `repository/` files.
4. `android-reference/seed/seed_manifest.json` and `android-reference/seed/vocabulary_seed.json.gz` — preserve the existing vocabulary; verify its SHA-256 before import.

Do not ask the project owner to connect or provide the Android repository. Do not rebuild Android or replace its learning logic. Implement the online/user/backend extension against the existing application and its actual data. Do not run destructive production migrations or deploy schema changes without a verified backup.

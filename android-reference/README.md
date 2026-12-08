# Yadin Android Client (Offline-First + Cloud Sync)

This folder contains the unified Android application (`com.manidigit.yadin`, **v2.5.4 / versionCode 126**, Room **v13**) inside the `manidigit/Yadin-Server` monorepo.

## In-app guide

Open **Settings → Comprehensive User Guide & Leitner Box** for instructions on enabling related flashcard review, choosing the order of cards in the same queue, and viewing links after revealing the answer.

## Key Capabilities

1. **100% Offline-First Core:** All study/review sessions (Leitner, SM-2, FSRS), Flashcards, Quiz, Library, Progress Statistics, Achievements, TTS, and local Backup/Restore operate directly on the on-device Room SQLite database without requiring internet connectivity.
2. **Non-Destructive Upgrade (`Room v11 → v12`):** `MIGRATION_11_12` adds `sync_outbox` and `sync_metadata` without dropping or altering any existing user vocabulary, learning progress, review history, or settings. Combined with preserved `applicationId` (`com.manidigit.yadin`) and canonical APK signing, existing users install v2.5.1 directly over v2.4.0/v2.5.0 without uninstalling or losing data.
3. **Encrypted Cloud Auth & Resilient Networking (`CloudAuthStore` & `CloudApiClient`):**
   - Connects strictly over HTTPS to `https://yadin.manico.es/yadin/api/v1` with `Connection: close` and automatic 3-attempt retry/backoff on transient socket drops (`SocketException`, `EOFException`, `SocketTimeoutException`, `SSLException`).
   - Encrypts access & refresh tokens with an **Android Keystore AES-256-GCM** hardware-backed key before persisting to private `SharedPreferences`.
   - Generates a persistent `deviceUuid` per installation and guards `POST /auth/refresh` behind a single-flight `Mutex` to prevent concurrent refresh-token reuse revocation.
4. **Two-Way Personal & Learning Sync (`SyncOutboxRecorder` & `CloudSyncManager`):**
   - Local mutations to settings, learning states (`NORMAL`/`REVERSE`, Leitner/SM-2/FSRS), difficulty states, review sessions/items, append-only `review_history` (`reviewAttemptId`), achievements, and personal vocabulary are recorded into `sync_outbox`.
   - Before syncing and on app startup, `CloudSyncManager.cleanUpOutboxQueue()` automatically restores any pending `review_session`, `review_session_item`, and `review_history` rows from `sync_outbox` (and backfills any missing review history from practiced `learning_states` / local backups), runs `SyncDao.pruneUntouchedSeedRows()`, and collapses duplicate outbox entries via `SyncDao.deduplicateOutbox()`.
   - On sign-in or upgrade (`cloud_snapshot_v2_seeded_<userId>`), and whenever the user manually taps **«همگام‌سازی الان»** (`forceFullProgressEnqueue = true`), `CloudSyncManager` enqueues all genuinely practiced/modified offline progress (`SyncPayloadBuilder.isPracticedLearningState` / `isPracticedDifficultyState`), `review_history`, `review_sessions`, `achievements`, and `settings` into `sync_outbox` (strictly excluding untouched bundled seed words).
   - Multi-page push and pull loops use `50ms` inter-batch pacing and graceful partial-progress recovery so shared-hosting connection limits cannot cause data loss or abort an in-progress sync.
   - `ReviewSessionDao.upsertSessionSafe()` performs non-destructive `INSERT OR IGNORE` + `UPDATE` on `review_sessions` so `ON DELETE CASCADE` on `review_history` and `review_session_items` is never triggered during sync pulls or backup restores.
   - Sync runs automatically in the background (silently ignoring offline errors) on app launch, session completion, and word save/delete, plus on demand from **Settings → حساب کاربری و همگام‌سازی ابری**.
   - Device-local keys (`seedImported`, `seedVersion`, `seedRevision`) are excluded from cloud sync.
5. **Incremental Global Vocabulary Updates (`RemoteSeedUpdateRepository` & `SeedImporter`):**
   - Checks `GET /api/v1/vocabulary/manifest` and applies only changed concepts/tombstones via `GET /api/v1/vocabulary/categories` and `GET /api/v1/vocabulary/changes?sinceRevision=...` (works without signing in, creates an automatic safety backup first, preserves all learning progress, and monotonically upgrades unpracticed difficulties via `CloudSyncManager.resolveCalibratedDifficultyUpdate`).
   - `SeedImporter.shouldReimportForSeedUpgrade()` automatically recalibrates devices that previously downloaded `rev_124` on an older APK (`installedRevision == 124 && installedVersion != "13307_v2.5.0"`) while never overwriting `125+` server revisions.
   - Preserves backwards-compatible static manifest/gzip parsing for legacy fallback and tests.

## Building & Signing (CI/CD)

- Root workflow: `/.github/workflows/android.yml`
- Runs `./gradlew testDebugUnitTest` and builds `android-reference/app/build/outputs/apk/debug/app-debug.apk`.
- **Canonical Keystore Security:** No keystore binary or Base64 secret is committed to Git (`*.keystore` and `debug.keystore*` are gitignored; `canonicalKeystoreBase64` in `app/build.gradle.kts` remains empty). CI decodes the `ANDROID_DEBUG_KEYSTORE_BASE64` GitHub Actions secret and verifies it with `keytool` before assembling the APK, failing fast if missing or invalid so a signature-mismatched APK can never be produced.

## Local Unit Testing

```bash
gradle -p android-reference :app:testDebugUnitTest --no-daemon
```

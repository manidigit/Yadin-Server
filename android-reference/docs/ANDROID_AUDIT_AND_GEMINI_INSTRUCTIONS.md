# Android ↔ Backend Audit and Implementation Notes

**Purpose:** This is the engineering review for the multi-user/online extension. Read this before changing the backend. The Android application already exists; do not rebuild or redesign it.

## 1. Audited source snapshot

- Android repository: https://github.com/manidigit/Yadin
- Audited branch: `main`
- Android Git tree SHA at audit: `93bdf96e325861b73619345a37e6db0df4341247`
- Server repository: https://github.com/manidigit/Yadin-Server
- Android reference files are mirrored under `android-reference/` in this repository.
- Kotlin source, Room entities/DAOs, repositories, algorithms, ViewModels, UI source, resources-as-text, tests, Gradle configuration, changelog and product specification have been copied.
- `app/build.gradle.kts` is intentionally sanitized: its embedded keystore material was not copied. The Android repository is public; treat the exposed signing material as compromised until the owner verifies whether it was used for a published release.
- Binary artwork/fonts and the large uncompressed asset JSON are not duplicated in this reference mirror. The canonical compressed vocabulary seed is downloaded into this repository by `.github/workflows/sync-android-seed.yml`. Do not treat absence of Android UI artwork/fonts as missing backend requirements.

## 2. Existing Android product — do not recreate

The Android app is an established offline-first Kotlin/Jetpack Compose application using Room. It already contains vocabulary management, import/backup, review sessions, learning algorithms, difficulty handling, statistics, achievements, categories, settings and UI.

Backend work is an extension of this product:
- Add accounts, authentication, user/device management and remote persistence.
- Add vocabulary publication and private vocabulary APIs.
- Add sync of personal learning data and settings.
- Later connect the Android client to those APIs without replacing its existing local-first behavior or algorithms.
- Do not rewrite Android screens, learning algorithms, import/export or local Room functionality as part of this backend task.

## 3. Canonical vocabulary seed — preserve exactly

The current bundled seed manifest states:

| Field | Value |
|---|---|
| seedVersion | `13307_v2.5.0` |
| seedRevision | `124` |
| conceptCount | `13307` |
| updatedAt | `2026-12-04` |
| compressed size | `3,917,372` bytes |
| SHA-256 of compressed file | `0964acbecdecf38959940b01d17da008ca1162401c5761f5a18b4caae1b6f244` |

Canonical source:
`https://raw.githubusercontent.com/manidigit/Yadin-Server/main/android-reference/seed/vocabulary_seed.json.gz`

The manifest is mirrored at `android-reference/seed/seed_manifest.json`. The compressed database package is materialized at `android-reference/seed/vocabulary_seed.json.gz` by the seed-sync workflow. Verify the SHA-256 before importing it. Never regenerate, simplify, translate again, or replace this seed with synthetic data.

The Android project documentation reports:
- 13,307 active concepts (calibrated baseline).
- 42,036 content records.
- 28,729 Persian meanings.
- 12,196 concept/category links.
- 26,614 difficulty-state records (both directions).
- 222 obsolete concept IDs (merged duplicates).

Treat these as source-reported counts and verify against the downloaded seed before committing an import. Do not silently force counts if actual parsed data differs.

### Seed import requirements

1. Preserve every concept's stable external ID/public ID and all content rows.
2. Preserve multiple translations for the same language; do not impose one-content-per-language uniqueness.
3. Preserve category relationships and ordering/default metadata.
4. Preserve source/seed revision and support repeatable, idempotent imports.
5. Seed data is global/public vocabulary. Do not assign it to the first user.
6. Never overwrite user-owned private concepts with a global seed update.
7. Do not delete concepts merely because they are absent from an incoming seed unless the publication protocol explicitly issues a tombstone.
8. Keep the existing Android GitHub seed updater as fallback until the new server manifest/snapshot/delta flow is implemented, tested and shipped in Android.

## 4. Android Room data model and behavior

See the mirrored files under:
- `android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/`
- `android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/`
- `android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt`
- `android-reference/app/src/main/java/com/manidigit/yadin/data/repository/`

Important entities:
- Concept, Content, Category, ConceptCategory
- LearningState, DifficultyState
- ReviewHistory, ReviewSession, ReviewSessionItem
- Achievement, Setting

Important compatibility rules:
- Android Room database version at the audited snapshot is **11**.
- `ContentEntity` supports multiple content rows/translations for a concept and language, including translation index and canonical key/note metadata.
- Category data includes ordering and default-category metadata.
- NORMAL and REVERSE learning/difficulty directions must remain independent.
- Review history is the source for review/streak statistics; preserve it as append-only history and deduplicate sync retries using stable operation IDs.
- Session records/items and achievement progress are personal learning data.
- Backup/restore currently covers vocabulary, progress, settings and review history. Online sync must not break local backup/restore.
- Settings are currently keyed only by `key`, not by account.
- Existing learning/progress tables do not carry a user ID because the app is currently single-user/local.
- Concepts currently do not fully distinguish global seed concepts from user-owned concepts in the Android model. Server ownership must therefore be explicit and enforced at the API boundary.
- Legacy local data must not be silently attached to whichever account logs in first. Account migration/claiming requires an explicit user-controlled flow.

## 5. Confirmed Android migration/data-loss risk

`YadinDatabase.kt` currently configures:
- `fallbackToDestructiveMigration()`
- `fallbackToDestructiveMigrationOnDowngrade()`

This can destroy local user data when a required Room migration is missing or on a downgrade. Do not introduce any Android schema change that relies on destructive fallback. A separate Android work item must replace this with explicit tested migrations and a backup/restore safety plan. Backend implementation must not change Android's Room schema implicitly.

## 6. Confirmed Server ↔ Android schema mismatches

The existing server migration is `database/migrations/001_initial_schema.sql`. It is only an initial foundation; it is not yet a complete Android-compatible backend.

### Vocabulary/content
- Server content uniqueness currently prevents multiple rows for the same concept/language/content type. This conflicts with Android's multiple translations/content rows. Add a forward-only migration; do not edit an already-applied production migration.
- Android content fields include language code, text, canonical key, note and translation index. Map these without data loss.
- Android uses string IDs in its local model; server has numeric internal IDs plus UUID public IDs. Use stable UUID/public IDs at the API boundary and keep numeric IDs internal.
- Android category has `sortOrder` and `isDefault`; server schema must add compatible fields/mapping.
- Preserve concept type and all category joins.

### Ownership and deletion
- Server `owner_user_id = NULL` is intended to mean global/public; non-NULL means private/user-owned.
- The current user-delete foreign key behavior that sets private concept `owner_user_id` to NULL is unsafe: it can turn private data into globally-owned data. Change the policy. Account deletion must not convert private vocabulary into public vocabulary.
- Vocabulary change history must survive concept deletion. Current cascade behavior from concepts to vocabulary changes risks destroying the audit/delta history. Use tombstones/retention instead of destructive deletion.
- Every private concept read/write/list/search/export endpoint must enforce owner scope server-side. Never trust a client-supplied owner ID.

## 7. Personal data model required on Server

Add user-owned tables/columns and API behavior for:
- learning state
- difficulty state
- review sessions and session items
- append-only review history
- achievement progress/unlock state
- user settings
- sync operation/idempotency journal
- device registration and revocation as appropriate

Rules:
1. Every personal record belongs to an authenticated user.
2. NORMAL and REVERSE state remain distinct.
3. Review history is append-only; do not resolve concurrent history with last-write-wins.
4. Use idempotent push batches and stable operation IDs.
5. Define conflict policy per data type; do not apply one generic last-write-wins rule to everything.
6. Use a durable client outbox/WorkManager on Android when client sync is implemented.
7. Test duplicate retries, interrupted uploads, two devices, account switching and cross-account IDOR.
8. Account data export/deletion must be scoped and must never leak to another account.

## 8. Security and production safety findings

- Android source is public and the audited Gradle file contains embedded keystore material. It was intentionally removed from the mirrored Gradle reference. Investigate exposure and rotate/reissue signing material if it was used for a published release, following the applicable app-store signing procedure.
- Do not copy secrets, API tokens, passwords, database credentials or private keys into Git.
- Keep FTPS certificate verification enabled. Do not disable TLS validation to make deployment pass.
- Production DB migrations must be forward-only, reviewed, backed up and run deliberately. Never run destructive migrations automatically during deployment.
- Implement authentication, refresh-token rotation/reuse detection, logout/revocation, device revocation, rate limiting and authorization tests before exposing account endpoints.
- First-admin bootstrap must work on the cPanel host without requiring SSH, but must be one-time, authenticated/guarded and not expose an unauthenticated public admin-creation endpoint.
- Validate JSON content type, request shape, payload size and error handling centrally.

## 9. Required implementation order for Gemini

1. Read this document, `GEMINI_HANDOFF.md`, the mirrored Android database/entities/DAOs/repositories, and `database/migrations/001_initial_schema.sql`.
2. Produce a concise schema/API gap checklist before coding. Do not ask the user to connect or provide the Android repository; its reference snapshot is in this repository.
3. Make forward-only DB migrations for content multiplicity, category compatibility, ownership safety and personal data tables.
4. Implement authentication, devices, admin/member management and authorization tests.
5. Implement idempotent global vocabulary import/publication from the verified seed package, preserving IDs and all records.
6. Implement private vocabulary and account settings with strict ownership checks.
7. Implement personal learning sync with append-only history, idempotency and conflict rules.
8. Add automated tests for data preservation, multi-user isolation, multiple translations, seed revision upgrades, duplicate sync, token revocation and account deletion.
9. Update API documentation and deployment notes. Do not claim Android integration is complete until Android code is actually changed and tested.
10. Do not deploy or run production migrations without explicit backup and verification.

## 10. Acceptance criteria

- Existing global seed imports exactly and repeatably with all concepts, content, translations and category links intact.
- A second import of the same seed creates no duplicates and no destructive changes.
- Multiple contents/translations for one concept and language are supported.
- Public vocabulary cannot expose private concepts.
- User A cannot read or modify User B's vocabulary, settings, progress, sessions, history or achievements.
- NORMAL/REVERSE states remain separate.
- Review history survives retries and concurrent device sync.
- Existing Android offline learning and GitHub seed fallback remain functional until a tested Android release switches to server sync.
- No destructive DB migration, silent legacy-data ownership transfer or production deploy without backup.

## 11. Scope boundary

This repository is the backend implementation workspace plus a read-only Android reference snapshot. Do not port Android UI code into PHP. Do not rewrite the Android app. Implement only the server-side online/user capabilities and maintain exact compatibility with the existing Android behavior.

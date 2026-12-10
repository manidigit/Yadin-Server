# Changelog

## 2.5.5 (2026-12-10)

- **Zero-Touch Android OTA & Automatic CI Versioning:**
  - Upgraded `AppVersionService` (`src/Services/AppVersionService.php`) to automatically parse `AndroidManifest.xml` (binary AXML via `ZipArchive` with a pure-PHP ZIP fallback) directly from the uploaded `Yadin.apk` on disk, automatically keeping `versionCode`, `versionName`, `sizeBytes`, `sha256`, and `publishedAt` live whenever a new APK is uploaded—without manual Admin Panel edits.
  - Added `<STORAGE_PATH>/app/apk_meta_cache.json` file-stat caching so unchanged APKs do not get re-hashed on every request while any replaced/updated APK immediately invalidates and refreshes metadata.
  - Updated `android-reference/app/build.gradle.kts` (`versionCode` baseline `127`, `versionName` `2.5.5`) and `.github/workflows/android.yml` to assign monotonically increasing CI `versionCode = 127 + github.run_number` (`2.5.5.<run_number>`) automatically on every GitHub Actions build.
  - Included `downloads/` in `.github/workflows/deploy.yml` deployment sync.
- **Completed Persian Strings, Web Guide & Documentation Sync:**
  - Synchronized `android-reference/app/src/main/res/values-fa/strings.xml` with the refreshed About Yadin (13,307 canonical words, Cloud Sync, Web App, Focus Pool, Semantic Relations) and 9-step Help Guide strings so Persian-locale devices display all updated guides.
  - Added an interactive step-by-step Quick Start & SRS/Sync/Focus Pool/OTA guide toggle inside Web Settings (`web/js/ui/views.js`) and updated `android-reference/README.md`, `android-reference/docs/RELEASE_ROUTINE_CHECKLIST.md`, `android-reference/docs/Yadin-Specification1-1.md`, and `docs/API_AND_DEPLOYMENT.md`.

## Unreleased (2026-12-09)

- Modernized and refreshed all in-app documentation, Help guides, and About Us sections across Android and Web:
  - Corrected vocabulary bank numbers to the actual 13,307 canonical standard Spanish words across 24 categories.
  - Added full coverage of two-way multi-device Cloud Sync and unified Web App parity (`yadin.manico.es`).
  - Added dedicated documentation and guide steps for Priority Focus Pool («مخزن کلمات مهم ★») and unrestricted Free Practice.
  - Added documentation and UI feature cards for linguistic semantic relations (Root Families, Derivatives, Collocations, and Synonyms).
  - Added documentation for Over-the-Air (OTA) automated in-app updates and version-aware installation management.
  - Updated Tech Specs in About Yadin (`AboutScreen.kt`) with word bank counts, cloud sync status, and direct Web App action button.
  - Added new Guide steps (Steps 7, 8, 9) in Help (`HelpScreen.kt`) and added a comprehensive About & Guide card to Web Settings (`web/js/ui/views.js`).
- Replaced full-page DOM tearing and re-renders during global vocabulary snapshot downloads with smooth in-place progress bar updates (`updateSyncProgressUI`), eliminating page flickering and jumping during initial sync.
- Upgraded the Android top install pill with version-aware memory (`versionCode`), adding a one-click «نصب دارم ✓» dismissal option and a Settings management card so users who already have the latest Android app installed are never repeatedly prompted.
- Fixed a web startup white-screen crash (`ReferenceError: mobileAndroidHomeBanner is not defined` in `renderHomeView`), added a fatal render/boot fallback UI with reload/home recovery in `web/js/main.js`, and included all `web/js/domain/*.js` modules in `App::renderWebShell()` asset cache-busting (`src/App.php`).
- Removed grammatical role (`فعل` / `اسم` / `عبارت` / ...) and negative (`منفی` / `فقط منفی‌ها`) filters, badges, and form inputs from Flashcards, Quizzes, Review Setup, Library, Word Detail, and Add/Edit screens in both Android and Web while keeping database/sync compatibility intact.

## 2.5.4

- Replaced the Android help entry with a guide to related flashcard review, queue ordering, and where links appear.
- Set Android version code to 126.

## 2.5.3

- Added Persian and English Android help for grammatical roles, negative entries, and combining review filters.
- Set Android version code to 125.

## 2.5.2

- Added 34 educational vocabulary groups and opt-in related flashcard review for web and Android.
- Fixed the admin schema check so existing servers can apply the pending relations migration.
- Added an admin action that inserts missing official links between published concepts without replacing vocabulary content or study history.
- Updated web synchronization to refresh cached relations when their count changes within the same vocabulary revision.
- Set Android version name to 2.5.2 and version code to 124.

## 2.5.1

- Previous Android release (version code 123).

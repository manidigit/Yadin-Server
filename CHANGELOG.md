# Changelog

## Unreleased (2026-12-09)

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

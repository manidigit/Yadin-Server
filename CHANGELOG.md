# Changelog

## Vocabulary 139–140, Android 2.9 and Web — 2026-12-13

- ۳۵۴ رابطهٔ تازه، اصلاح دو برچسب متناقض و ۱۰۱۵ توضیح مقایسه‌ای در بانک عمومی. اصلاحیهٔ ۱۴۰ متن‌های املایی و دستوری را بازبینی کرد.
- پوشش مستقیم از ۸۴٫۱۲٪ به ۸۶٫۶۹٪ رسید. چهار گروه تقویم، انگشت، درخواست و پرسش، آوردن و بردن به فهرست مشترک وب و اندروید اضافه شد.
- [گزارش نسخه ۱۳۸ تا ۱۴۰ و موارد باز](docs/review138/README.md). [آزمون مجدد MariaDB](https://github.com/manidigit/Yadin-Server/actions/runs/49169205748).

## Android 2.9 and Web — 2026-12-13

- دسته‌بندی ارتباطات پشت فلش‌کارت، ادغام براساس شناسه، حفظ برچسب‌ها و دسترسی به کل فهرست بدون محدودیت شش‌تایی وب.
- مطالعهٔ کلمات مرتبط و بازگشت چندسطحی، تلفظ و ستاره بدون ثبت پاسخ. در اندروید ویرایش و حذف در پیش‌نمایش غیرفعال است.
- «مرور کلمات مرتبط پشت سر هم» برای حساب‌های بدون انتخاب ذخیره‌شده روشن است. تنظیم محلی است. قوانین سررسید و جلوگیری از تداخل آموزشی تغییری نکرده‌اند.
- [قرارداد نمایش و سناریوهای آزمون](docs/LINGUISTIC_RELATIONS_ARCHITECTURE.md). شماره ساخت اندروید را گردش کار تعیین می‌کند.

## Unreleased — 2026-12-13

- **ورود و ثبت‌نام خودکار رایگان با گوگل (Google Sign-In) در سرور، وب و اندروید (بدون نیاز به Firebase):**
  - **بک‌اند PHP و پایگاه داده (`011_google_auth.sql`):** افزودن ستون یکتای `google_sub` و امکان `password_hash = NULL` برای کاربران گوگل، پیاده‌سازی سرویس مستقل اعتبارسنجی توکن `RS256` و کش کلیدهای عمومی گوگل (`src/Services/GoogleIdTokenVerifier.php` با کنترل اکید وضعیت `HTTP 2xx`، اولویت `IPv4`، مسیرهای پشتیبان `oauth2.googleapis.com/certs` و گواهی `oauth2/v1/certs` و مسیر کش پیش‌فرض `storage/cache/google_jwks.json`)، اندپوینت‌های `GET /api/v1/auth/config` و `POST /api/v1/auth/google` (محدودیت نرخ، ثبت‌نام خودکار کاربر جدید در سطح `free`، اتصال امن حساب‌های هم‌ایمیل بدون از دست رفتن سابقه یا اشتراک، مسدودسازی `403`/`409`)، به‌روزرسانی هدرهای CSP وب‌اپ (`src/Http/Response.php`)، تزریق متغیرهای `GOOGLE_WEB_CLIENT_ID`، `GOOGLE_ALLOWED_CLIENT_IDS` و `STORAGE_PATH` به همراه پیش‌بارگذاری کش کلیدهای گوگل در `.github/workflows/deploy.yml` و افزودن تست‌های یکپارچه، چرخش کلید RSA و پشتیبان کش در `tests/run.php`.
  - **نسخه وب (`/web/`):** بارگذاری تنبل اسکریپت رسمی Google Identity Services در کارت ورود (`web/js/ui/views.js`، `web/js/core/api.js`، `web/js/main.js` و `web/css/app.css`) با دکمه ورود/ثبت‌نام خودکار رایگان گوگل در کنار ورود نام کاربری/رمز و حفظ کامل قوانین بدون `innerHTML`.
  - **اپلیکیشن اندروید (`/android-reference/`):** افزودن ورود یک‌لمسی با جیمیل از طریق `CredentialManager` و `googleid` در بخش همگام‌سازی تنظیمات و پنجره ورود (`CloudApiClient.kt`، `CloudModels.kt`، `SettingsViewModel.kt`، `MainViewModel.kt`، `CloudSyncSection.kt`، `SettingsScreen.kt`، `MainActivity.kt` و رشته‌های سه‌زبانه `strings.xml`) به‌همراه تست واحد `CloudSyncUnitTest.kt`.
  - **مستندات:** افزودن راهنمای کامل تنظیم Google Cloud Console، Secrets گیت‌هاب و مهاجرت `011` در `docs/API_AND_DEPLOYMENT.md` و `docs/WEB_APP.md`.
- **رفع نمایش پیام اشتباه «واژه‌ای با این فیلتر برای مرور آماده نیست» روی دکمه شروع مرور در نسخه وب:**
  - اصلاح تابع `computeReviewSetupCounts()` در `web/js/ui/reviewViews.js` تا `classifyReviewStopReason` تنها زمانی که تعداد واژگان واجد شرایط (`eligibleTotal`) صفر باشد یا سهمیه روزانه به پایان رسیده باشد فراخوانی شود (مطابق منطق `reviewEngine.js` و نسخه اندروید)، و افزودن تست رگرسیون در `tests/domain-algorithms.test.mjs`.
- **رفع نمایش تکراری و اولویت‌بندی نمایش در بخش «واژگان مرتبط» (اندروید، وب و اسکریپت بذر):**
  - یکتاسازی پیوندهای هم‌مقصد بر اساس اولویت منبع (`USER > ADMIN > SEED`) و اولویت نمایش (`CONTRAST > SYNONYM > ANTONYM > NEGATIVE_FORM > INFLECTED_FORM > DERIVED_FROM > EXAMPLE_OF > USED_IN > RELATED_TO`) در `DomainModels.kt`، `VocabularyRepository.kt`، `ReviewRepository.kt`، `web/js/domain/relatedReview.js` و `web/js/main.js` (مستندشده در `docs/RELATION_CATEGORIZATION_AND_PRIORITIZATION.md`).
  - افزودن کنترل `areAlreadyLinked` به قواعد `USED_IN` / `EXAMPLE_OF` و متضاد پیشوندی در `scripts/enrich_seed_relations.mjs` برای جلوگیری از تولید پیوند تکراری روی یک جفت واژه.

## Vocabulary 137 — 2026-12-12

اصلاح نوع هشت رابطه و افزودن ۳۳ جفت واژهٔ مشابه. هر ۱۳۱ جفت مرجع در سرور تأیید شد. [گزارش آزمون و دامنهٔ بررسی](docs/review136/README.md)

## Android 2.8 (223) — 2026-12-12

<!-- android:223:2.8:fa -->
رفع مسدود شدن اشتباه مرور برای مدیر و مشترکان فعال. اصلاح پیام مصرف سهمیه، هشدار انقضا و به‌روزرسانی سهمیه در تغییر روز و اتصال مجدد.
<!-- /android -->

<!-- android:223:2.8:en -->
Restore review access for admins and active subscribers. Correct quota and expiry banners and refresh eligibility across midnight and reconnection.
<!-- /android -->

## Android 2.7 (222) — 2026-12-12

<!-- android:222:2.7:fa -->
رفع خطای شروع برنامه هنگام بررسی اتصال اینترنت. اگر اندروید اجازه بررسی شبکه را ندهد، یادین در حالت آفلاین شروع می‌شود.
<!-- /android -->

<!-- android:222:2.7:en -->
Handle restricted network access during startup and continue offline when Android denies the network status check.
<!-- /android -->

CI builds a new APK, logs its SHA-256 and launches that same artifact twice on Android 14. Removed the one-time comparison with 2.6. Application code is unchanged.

## Android 2.7 (220) — 2026-12-12

<!-- android:220:2.7:fa -->
رفع خطای شروع برنامه هنگام بررسی اتصال اینترنت. اگر اندروید اجازه بررسی شبکه را ندهد، یادین در حالت آفلاین شروع می‌شود.
<!-- /android -->

<!-- android:220:2.7:en -->
Handle restricted network access during startup and continue offline when Android denies the network status check.
<!-- /android -->

The subscription coordinator checks connectivity during construction and on network loss. Declare ACCESS_NETWORK_STATE and fall back to offline on SecurityException. No schema or history changes. Android CI checks cold start and relaunch on API 34 using scripts/android_startup.sh. Live vocabulary downloads retry transient 404 responses up to four attempts and still fail on persistent errors.

## Web — 2026-12-12

- رفع خطای جاوااسکریپت و ارور هنگام کلیک روی تب مرور (Review) در نسخهٔ وب با تکمیل پارامترهای اشتراک، سهمیه روزانه و وضعیت انباشت در نمایشگر تنظیمات مرور (`computeReviewSetupCounts`).
- حذف پیام تکراری دریافت کلمات و تعداد ثابت از صفحه اصلی، کاهش خواندن دوباره اطلاعات هنگام ورود و ساده‌تر شدن متن‌های فارسی.
- نمایش تأیید فارسی برای تغییر اشتراک نامحدود به مدت‌دار و حفظ بررسی سرور.

## Android 2.6 (180+) — 2026-12-12

- افزایش کد نسخه پایه اندروید به `180` در `build.gradle.kts`، `downloads/version.json` و گیت‌هاب اکشنز (`android.yml`) برای اطمینان از تریگر شدن صحیح بیلد جدید و شناسایی نسخهٔ بالاتر توسط اندروید.

<!-- android:164:2.6:en -->
New words follow your learning stage. More links between easily confused words help you tell them apart. The bundled vocabulary has been updated.
<!-- /android -->

Web and API now isolate release notes by APK version code and name and retain administrator edits for the matching build.

## در انتظار انتشار — پنل مدیریت وب

دو تب مدیریت، پروفایل اختیاری کاربران، کنترل تداخل ویرایش، نشست‌ها، آمار آموزشی و اصلاح تاریخ شروع اعتبار. نیازمند مهاجرت ۰۰۹. راهنما در docs/ADMIN_PANEL_REDESIGN.md است.

## Unreleased (2026-12-11)

- **Live-Server Seed Sync (Removed Static Seed DB from Git) & Full 20-Stage Documentation:**
  - Removed stale static vocabulary seed blobs (`vocabulary_seed.json`, `vocabulary_seed.json.gz`, `seed_manifest.json`, `seed_meta.json`) from Git tracking via `.gitignore` and `android-reference/.gitignore`, and deleted `.github/workflows/sync-android-seed.yml` so GitHub/Android builds never drift from the live database.
  - Added `scripts/sync_live_seed.py` and wired automatic build-time live-server seed generation (`https://yadin.manico.es/yadin/api/v1`) into `.github/workflows/android.yml`, `android-reference/build.gradle.kts`, `android-reference/app/build.gradle.kts` (`BuildConfig.BUNDLED_SEED_REVISION` / `VERSION` / `CONCEPT_COUNT`), and `SeedImporter.kt`.
  - Replaced static Git seed fixture dependencies in `tests/run.php` with a self-contained runtime temporary fixture, and aligned `RemoteSeedUpdateTest.kt` / `VocabularyAuditServiceTest.kt` with dynamic `seed_meta.json` validation.
  - Added complete level-by-level descriptions of all **4 CEFR phases and all 20 learning stages (`1`–`20`)**—covering CEFR range, word types, verb tenses/forms, grammar structures, and phrases—across `README.md`, `android-reference/README.md`, `docs/LEARNING_PRIORITY_PILOT.md`, `docs/WEB_APP.md`, `docs/API_AND_DEPLOYMENT.md`, Web In-App Help (`web/js/ui/views.js`), and Android In-App Help (`HelpScreen.kt` + localized `strings.xml` in `values/`, `values-fa/`, `values-en/`).

- **Full 20-Stage Database Priority Rollout (13,459 Concepts — Web & Android):**
  - Replaced the 512-word 4-stage pilot with the complete **20-stage Spanish-first learning progression** (`docs/20_STAGE_SPANISH_LEARNING_ROADMAP.md`) covering **all 13,459 unique concepts** from live vocabulary revision `135` (`scripts/classify_20_stages.py`, exported to `docs/learning-priority/priority-matches-20-stages.csv`).
  - Applied topic-agnostic survival & two-pass ceiling classification so essential phrases across categories (e.g., transport, medical symptoms, daily expressions) appear in Stages 1–3 while complex idioms, proverbs, and technical terms cascade cleanly through Stages 16–20.
  - Updated `web/js/domain/priorityPilot.js` (`MAX_PILOT_STAGE = 20`, `TOTAL_STAGED_CONCEPTS = 13459`) and `src/App.php` asset cache-busting so browsers pick up the updated catalog immediately.
  - Updated `PriorityPilot.kt` (split into 20 lazy `<= 700`-UUID string builders to stay within JVM bytecode/literal limits) and `ReviewRepository.kt` (`shuffled().chunked(250)` in `selectPilotCandidates` and `chunked(250)` in `promoteRelatedWithTolerance`) to stay safely under SQLite's 999 bind-variable limit across large stages (up to 2,230 items in Stage 11).
  - Updated regression suites (`tests/domain-algorithms.test.mjs`, `ReviewQueueLogicTest.kt`) and documentation (`docs/LEARNING_PRIORITY_PILOT.md`, `docs/learning-priority/README.md`).

- **Lock-Free Waterfall Learning Priority & 2-Stage Related Tolerance (Web & Android):**
  - Replaced achievement-gated stage locking with a continuous **waterfall priority** (`Stage 1 -> Stage 2 -> ... -> Stage 20 -> unclassified catalog`) in `web/js/core/reviewEngine.js`, `web/js/domain/priorityPilot.js`, `PriorityPilot.kt`, `LearningDao.kt`, and `ReviewRepository.kt` so sessions always fill up to the requested limit without blocking or truncating categories/new accounts.
  - Fixed the Review Setup UI count contradiction (`web/js/ui/reviewViews.js`, `LearningDao.kt`) where difficulty cards and the start button showed only Stage 1 while source cards showed all `13,459` words; full eligible counts are now preserved while priority strictly governs sampling order.
  - Prevented out-of-table practiced cards from hijacking staged words in `NORMAL` automatic sessions (`FSRS`, `SM2`, `DAILY`, `RANDOM`), while keeping explicit `PRACTICED` and Focus modes untouched and preserving `REVERSE` tier hierarchy (`NORMAL LEARNED > NORMAL PRACTICED > Waterfall NEW`).
  - Added **+2 stage tolerance** (`RELATED_STAGE_TOLERANCE = 2`) for flashcard `relatedReview` so eligible related words up to two stages ahead can be paired immediately after a staged anchor without pulling in higher-stage difficult entries or violating future SRS schedules (`nextReviewDay > today`, which remain visible on the card back).

## Unreleased (2026-12-10)

- Admin release queue: move changelog and publish controls above the list, constrain the list to a responsive internal scroll region, show separate new/edit/archive counts, and keep clear-all below the list. Publication behavior and existing 120-row preview limit are unchanged.

- Strip stray Markdown boundary stars and double underscores during web headword normalization, library audit and global vocabulary draft/publication validation. Recompute canonical keys when content changes; retain existing identifiers. Added regression cases. Existing records require an audit and publication.

- Fixed public vocabulary release numbering and carried forward online changes hidden by the bundled Android revision 126 on the next publish.

- **Web Library, Batch Import & Smart Audit Android Parity:**
  - **Library (`کتابخانه`):** Added diacritic/ZWNJ-insensitive search (`normalizeForSearch`), updated-timestamp descending sort, `INACTIVE` Soft-Delete Trash («سطل زباله») with one-click Restore («بازیابی واژه ♻️») and full two-way sync tombstone preservation, `REVERSE` card display orientation + 1-line note preview, desktop `entryType` filter selector, and a full **Personal Category Manager** modal (create, rename, delete with automatic local/cloud unlinking).
  - **Batch Import (`ورود گروهی`):** Ported `FieldValidationEngine` and `FileReaders` (`.txt`, `.csv`, `.tsv`, `.json`, `.xlsx` via browser `DecompressionStream` ZIP parser with Android full-backup rejection). Added a three-stage **Input → Manual Review → Result Summary** workflow (including confidence scores, inline editing, «انتقال متن دوم به یادداشت», inline `+ دسته جدید` creator, auto-creation of file categories, 4-tier plural/gender/accent duplicate matching, `REPLACE` policy, and live progress bars).
  - **Smart Audit & Merge (`پالایش و ادغام`):** Added `FieldValidation` record triage into the manual review queue, content-signature dismissal (`audit_dismissed_signatures`), cross-bank `PERSONAL` ↔ `GLOBAL` overlap banners, full `DifficultyState`, `FocusConcept`, and `PersonalRelations` preservation/repointing on merge, and soft-delete Trash retention for merged duplicates.
  - **Documentation & Guide:** Updated the Web in-app Help & Guide card (`web/js/ui/views.js`) with step-by-step instructions covering Smart Search, Trash recovery, Category Manager, File/Manual Review Batch Import, and Smart Audit.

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

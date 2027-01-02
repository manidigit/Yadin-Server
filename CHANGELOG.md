# تغییرات نسخه و تاریخچه توسعه یادین (Changelog)

مرجع مشترک تغییرات اندروید، وب و سرور. نام مسیرها در گزارش‌های قدیمی مربوط به زمان همان انتشار است.

## Android 8.4 — 2027-01-02

<!-- android:8.4:fa -->
معماری یکپارچه دیتابیس v2 (فاز B): کاتالوگ فشرده rev 151 (فقط .json.gz)، Room 20 با مهاجرت غیرمخرب 19->20، تک‌نویسی روی user_card_state و خواندن تنبل، و استقلال کامل بیلد اندروید از سرور.
<!-- /android -->

<!-- android:8.4:en -->
Unified Database v2 (Phase B): compact gzip-only catalog rev 151, Room 20 non-destructive migration 19->20, canonical single-write user_card_state with lazy reads, and offline-first Android CI.
<!-- /android -->

## Android 8.3 — 2027-01-02

<!-- android:8.3:fa -->
بستهٔ آفلاین ۱۵۰ با ترجمه‌های دوطرفه، مرحله و سطح مستقل فارسی و روابط هر دو زبان
<!-- /android -->

<!-- android:8.3:en -->
Bundle offline revision 150 with independent Persian ordering, stages, difficulty and bilingual relations.
<!-- /android -->

## Android 8.2 — 2027-01-01

<!-- android:8.2:fa -->
اصلاح خط قرمزهای زمان‌بندی مرور در اندروید و وب: افزودن قفل عدم تکرار در همان روز، فیلتر دقیق مرحله و کنترل تاریخ موعد برای جهت معکوس دوزبانه، آینه‌سازی امن وضعیت کارت همگام‌سازی‌شده به جدول وضعیت یادگیری، و بستن حفره موعد خالی روی کارت‌های تمرین‌شده.
<!-- /android -->

<!-- android:8.2:en -->
Fixed review scheduling red-lines on Android and Web: enforced same-day lock, exact stage matching, and future due-date filtering in bilingual REVERSE mode, safely mirrored winning user_card_state sync updates into learning_states, and closed null nextReviewDay gaps on practiced cards.
<!-- /android -->

- **اصلاح خط قرمزهای زمان‌بندی مرور در اندروید و وب (`D134` · `versionCode = 1006`):**
  - **مورد ۱ — مسیر `REVERSE` دوزبانه اندروید (`ReviewBilingualQueueHelper.kt`):** افزودن تابع `isLearningStateScheduleEligible` هم‌تراز با `LearningEligibilityQueryBuilder.kt` شامل قفل عدم تکرار در همان روز (`lastReviewedDay != today`)، فیلتر دقیق مرحله (`DAILY`/`WEEKLY`/`MONTHLY`/`LEARNED`) و حذف `LEARNED` در `RANDOM`، بررسی `nextReviewDay <= today` در همه حالت‌ها، و تقویت `isLearningStateUrgentDue` با رد کارت‌های مرور‌شده امروز.
  - **مورد ۲ — آینه‌سازی همگام‌سازی `user_card_state` به `learning_states` (`CloudSyncChangeApplier.kt` و `web/js/core/syncPushPullHelpers.js`):** پس از پذیرش نسخه برندهٔ `user_card_state`، فیلدهای زمان‌بندی فقط برای رکورد تمرین‌شده و دارای زمان جدیدتر (یا هم‌زمان بدون عقب‌گرد `nextReviewDay`) به‌صورت امن در `learning_states` / `learningStates` آینه می‌شوند تا قفل روز و موعد مرور هرگز کهنه نمانند.
  - **مورد ۳ — بستن حفره `nextReviewDay == null` روی کارت‌های تمرین‌شده (`LearningEligibilityQueryBuilder.kt`، `web/js/core/reviewEngine.js` و `web/js/core/reviewSetupCounts.js`):** الزام تاریخ موعد غیرخالی برای کارت‌های تمرین‌شده غیراز `LEARNED` در همه حالت‌های مرور و `isUrgentDue`، هم‌راستا کردن `exactStage == Stage.LEARNED` با شرط `sm2Repetitions = 0 AND fsrsReps = 0`، و trim کردن رشته‌های تاریخ روز در وب.
  - **تست‌ها:** افزودن تست‌های رگرسیون در `ReviewQueueRoomIntegrationTest.kt`، به‌روزرسانی `ReviewRepositoryQueueTest.kt` و افزودن/گسترش تست‌های `tests/bilingual-review.test.mjs`. (مورد ۴ مربوط به fallback ساعت UTC در سرور PHP بنا بر دستور کارفرما دست‌نخورده ماند.)

## Android 8.1 — 2027-01-01

<!-- android:8.1:fa -->
بازآرایی چیدمان صفحه پیشرفت در اندروید و نسخه موبایل وب در ۴ زبانه (خلاصه، فعالیت، تسلط، دستاوردها) با کلید دوحالته کل حساب/جهت فعال (پیش‌فرض کل حساب)، خلاصه‌سازی فهرست موضوعات با دکمه نمایش همه و شبکه ۲ستونه دستاوردها با جزئیات لمسی بدون هیچ تغییر رنگ یا حذفی.
<!-- /android -->

<!-- android:8.1:en -->
Reorganized the Progress screen layout on Android and Web mobile into 4 tabs (Summary, Activity, Mastery, Badges) with an Account/Active direction toggle defaulting to Account, collapsible category mastery list with Show all, and a 2-column achievements grid with tap-to-open details, preserving all colors, features, and logic.
<!-- /android -->

- **بازآرایی چیدمان صفحهٔ پیشرفت بدون تغییر رنگ، منطق یا حذف (`D133` · `versionCode = 1005`):**
  - **اندروید (`ProgressLayoutComponents.kt`، `ProgressScreen.kt`، `CategoryMasteryCard.kt` و `strings.xml` سه‌زبانه):** افزودن نوار ۴زبانهٔ `ProgressSegmentedTabs` (`خلاصه`، `فعالیت`، `تسلط`، `دستاوردها`)، انتقال دکمهٔ به‌روزرسانی به `trailingContent` سرآیند `YadinScreenHeader`، افزودن کلید دوحالتهٔ `ProgressScopeToggle` (پیش‌فرض: `کل حساب`) در زبانهٔ خلاصه، خلاصه‌سازی پیش‌فرض `CategoryMasteryCard` روی ۴ ردیف اول همراه با دکمهٔ `نمایش همه` / `نمایش کمتر` (`heightIn(min = 48.dp)`)، و شبکهٔ ۲ستونهٔ دستاوردها (`TieredAchievementGridTile`) با پنجرهٔ جزئیات کامل `TieredAchievementDetailDialog` (`AlertDialog` پایدار). تمام محاسبات، `ProgressScreenCards.kt` (از جمله `TieredAchievementCard`) و امضای `ProgressScreen` دست‌نخورده حفظ شدند.
  - **وب موبایل واکنش‌گرا (`web/js/ui/progressView.js` و `web/css/app.css`):** حفظ چیدمان کامل دسکتاپ (`>= 861px` با شبکهٔ ۳ستونهٔ دستاوردها) و نمایش ۴ زبانه، کلید دوحالتهٔ پیش‌فرض `کل حساب`، فهرست جمع‌شوندهٔ موضوعات (۴ مورد + `نمایش همه`) و شبکهٔ ۲ستونهٔ دستاوردها همراه با پنجرهٔ جزئیات لمسی و مدیریت فوکوس/`Escape` در موبایل (`<= 860px`). اصلاح متغیر `--surface-variant` به `--surface-var` در `.progress-tab-bar` برای تطابق با توکن واقعی تم.

## Android 8.0 — 2026-12-31

<!-- android:8.0:fa -->
رفع خطای کامپایل دسترسی به displayName و username در خلاصه حساب صفحه تنظیمات اندروید از طریق cloudAccount?.user و ساده‌سازی رشته کمکی راهنما بدون تغییر ظاهر یا رفتار.
<!-- /android -->

<!-- android:8.0:en -->
Fixed Kotlin compile error in Android Settings account summary by accessing cloudAccount?.user?.displayName and username, and simplified a redundant string template for the help summary.
<!-- /android -->

- **رفع خطای کامپایل `SettingsScreen.kt` (`D132` · `versionCode = 1004`):** اصلاح `cloudAccount?.displayName` و `cloudAccount?.username` به `cloudAccount?.user?.displayName` و `cloudAccount?.user?.username` (مطابق ساختار `CloudAccountSession` در `CloudModels.kt:26`) و ساده‌سازی قالب اضافی رشته در `helpSummary` (خط ۲۸۱).

## Android 7.9 — 2026-12-31

<!-- android:7.9:fa -->
بازآرایی چیدمان تنظیمات اندروید و وب در ۷ بخش منظم و فشرده با حفظ کامل رنگ‌ها و قابلیت‌ها، منوهای بازشوی تک‌ردیفی و کلیدهای استاندارد M3، رفع تودرتویی دکمه پوسته در وب و کادرهای بخش حساب، افزودن جایگزین CSS جداکننده‌ها و بهبود ناحیه لمس و دسترسی‌پذیری TalkBack.
<!-- /android -->

<!-- android:7.9:en -->
Reorganized Android and Web Settings into 7 compact sections preserving all colors and features with single-row dropdowns and M3 switches, flattened nested account/subscription cards, fixed nested button HTML in Web accordion header, added CSS divider fallbacks, and improved 48px touch targets and TalkBack switch semantics.
<!-- /android -->

- **بازآرایی چیدمان تنظیمات و اصلاحات دسترسی‌پذیری/ساختاری (`D131` · `versionCode = 1003`):**
  - **حفظ کامل رنگ‌ها، تم و منطق داخلی:** هیچ رنگ، پالت یا منطق سیستمی تغییر نکرد و هیچ قابلیتی حذف نشد؛ صرفاً چیدمان صفحهٔ تنظیمات فشرده، منظم و قابل‌اسکن شد.
  - **اندروید (`SettingsLayoutComponents.kt`، `SettingsScreen.kt`، `SettingsSeedUpdateCard.kt`، `CloudSyncSection.kt`، `SettingsScreenCards.kt` و `strings.xml` سه‌زبانه):** سازمان‌دهی در **۷ بخش تاشوی تک‌باز** (`حساب و اشتراک`، `مرور و آزمون`، `صدا`، `ظاهر و زبان`، `پیشرفته: الگوریتم و آستانه`، `داده‌ها` و `راهنما و درباره`) با خلاصهٔ زندهٔ یک‌خطی، منوهای بازشوی تک‌ردیفی (`SettingsDropdownRow` با نمایش شرطی هدف ماندگاری فقط در حالت `FSRS`)، کلیدهای استاندارد M3 (`SettingsSwitchRow` با `toggleable` و `Role.Switch` یکپارچه روی ردیف و `onCheckedChange = null` روی `Switch` برای TalkBack)، حالت `embedded = true` در `CloudSyncSection` و `SubscriptionStatusCard` برای حذف کادر تودرتوی `YadinCard` در بخش حساب، انتقال توضیحات فنی پشت آیکون علامت سؤال (`?`) و حفظ قفل/هشدار خروج از `FSRS` و نشان به‌روزرسانی برنامه.
  - **وب واکنش‌گرا (`web/js/ui/settingsView.js` و `web/css/app.css`):** استفاده صرف از متغیرهای CSS تم فعلی؛ **آکاردئون تک‌باز هم‌تراز اندروید در موبایل (`<= 860px`)** و **شبکهٔ ۲ستونهٔ فشرده در دسکتاپ (`>= 861px`)**، رفع قرارگیری نامعتبر `<button>` داخل `<button>` در سرآیند آکاردئون (جداسازی `settings-accordion-trigger` و دکمهٔ پوسته/شورون در `settings-accordion-trailing`)، افزودن fallback `border-top: 1px solid var(--outline)` پیش از `color-mix(...)` و افزایش ناحیهٔ لمس `.settings-help-btn` و `.settings-select` به حداقل `48px`، همراه با حفظ کامل دستگاه‌های متصل، پالت‌های ۵گانه، چک‌باکس‌های پشتیبان‌گیری و بخش راهنما/درباره/APK.

## یکپارچه‌سازی و هم‌ترازی مستندات پروژه — 2026-12-31

- **یکپارچه‌سازی بدون حذف و خلاصه‌سازی (`Zero-Loss`):** تجمیع بایت‌به‌بایت ۹ سند متنی پراکندهٔ `docs/` به پیوست‌های کامل [`docs/Yadin-Specification.md`](docs/Yadin-Specification.md#appendices)، انتقال راهنمای انتخاب سند و ماتریس مرجع به [`README.md`](README.md#docs-index)، و ساخت فهرست یکپارچه و دسته‌بندی‌شدهٔ کارهای باقی‌مانده در [`docs/REMAINING_TASKS.md`](docs/REMAINING_TASKS.md).
- **حذف ۹ فایل تکراری و گزارش ثابت از `docs/` (~۲٫۲ مگابایت):** حذف `CONFUSABLE_WORDS_ARCHITECTURE.md`، `V5_STAGE2A_PERSIAN_EVALUATION.md`، `V5_STAGE2A_PERSIAN_SAMPLES.json`، `V5_STAGE2A_MIGRATION_SIMULATION.json`، `V5_STEP2_AMBIGUITY_AUDIT.json`، `V5_STEP4_SHADOW_METRICS.json`، نسخهٔ تکراری `corrections_018.json` و دو فایل `learning-priority/*.csv` (و پوشهٔ خالی‌شدهٔ `docs/learning-priority/`). تصاویر `docs/screenshots/*.jpg` (مورد استفاده در `README.md`) دست‌نخورده باقی ماندند. آزمون‌های وابسته (`domain-algorithms.test.mjs`، `unified-library-audit.test.mjs`، `test_confusables.py`، `test_unified_library_audit_contract.py`، `test_v5_step2_catalog.py`، `test_stage2a_multilingual_audit.py` و `test_classification.py`) به منبع اصلی (`assets/corrections/018.json` و داده‌های سبک درون‌تستی یا اجرای زنده) متصل شدند، فایل `tests/test_v5_step4_shadow.py` حذف شد و پیش‌فرض خروجی `scripts/evaluate_persian_stage2a.py` به حالت بدون بازتولید فایل در `docs/` تغییر کرد.
- **تصحیح شماره‌ها و نمایه تصمیم‌ها:** انتقال تصمیم‌های `D126`، `D127`، `D129` و `D130` به جایگاه رسمی فصل ۲۰ مشخصات، افزودن تصمیم جاافتادهٔ `D128` (نسخه `7.6` / کد ساخت ثابت `1000`)، به‌روزرسانی آمار بذر رسمی (`149` / `13,834` مفهوم / `g23_apply`) و هم‌ترازی پیوندهای داخلی بدون شکستن نشانگرهای خودکار انتشار.

## Android 7.8 — 2026-12-31

<!-- android:7.8:fa -->
حذف وابستگی سنگین آیکون‌های گسترده و جایگزینی ۸۱ آیکون برداری محلی، فعال‌سازی R8 و ProGuard، فشرده‌سازی پشتیبان‌های ایمنی با GZIP و خوانش جریانی بدون فشار روی حافظه، تخلیه دوره‌ای WAL و VACUUM در SQLite، و افزودن فشرده‌سازی gzip، کش دارایی‌های نسخه‌دار و پیش‌بارگذاری ماژول‌های وب.
<!-- /android -->

<!-- android:7.8:en -->
Removed material-icons-extended in favor of 81 lightweight local vector icons, enabled R8/ProGuard shrinking on release builds, added .json.gz safety backups with streaming JsonReader recovery and SQLite WAL truncation/VACUUM compaction, and enabled gzip compression, versioned static caching, and web modulepreload.
<!-- /android -->

- **بهینه‌سازی‌های سرعت، حجم APK، حافظه و انتقال شبکه (`D130` · `versionCode = 1002`):**
  - **اندروید (حجم و کامپایل):** حذف کامل وابستگی `material-icons-extended` (`۱۱٬۱۰۶` کلاس)، نگه‌داشت ۲۲ آیکون پایه روی `material-icons-core` و جایگزینی دقیق ۸۱ آیکون گسترده با بردارهای محلی سبک در ۸ فایل ماژولار (`YadinVectorIconBuilder.kt` + `YadinExtendedIconsPart1..7.kt`) همراه با پیکربندی `proguard-rules.pro` و فعال‌سازی `R8` (`isMinifyEnabled` / `isShrinkResources`) در بیلد انتشار (`signingConfigs` بدون تغییر).
  - **اندروید (ذخیره‌سازی و RAM):** فشرده‌سازی اتمیک پشتیبان‌های اضطراری به قالب `.json.gz` در `BackupFileStorage.kt` با چرخش سازگار با فایل‌های قدیمی `.json` و بازگشایی شفاف در `BackupScreen.kt`، بازنویسی بازیابی پشتیبان با پارسر جریانی `SeedBackupRecoveryJsonParser.kt` (`JsonReader` + `GZIPInputStream`) بدون اشغال یکجای حافظه RAM، و افزودن `YadinDatabase.compactStorage(runVacuum)` (`PRAGMA wal_checkpoint(TRUNCATE)` و `VACUUM`).
  - **سرور PHP و وب:** فعال‌سازی `mod_deflate` و کش طولانی‌مدت فایل‌های دارایی دارای `?v=<hash>` (`YADIN_ASSET_IMMUTABLE`) در `.htaccess` با حفظ انسداد مسیرهای حساس، فشرده‌سازی شرطی `gzip` پاسخ‌های متنی بزرگ‌تر از `1KB` در `Response::send()` و پیش‌بارگذاری موازی ۹ ماژول آغازین هسته وب (`<link rel="modulepreload">`) در `web/index.html`.

## Android 7.7 — 2026-12-31

<!-- android:7.7:fa -->
ماژولارکردن موج نوزدهم در فایل‌های سنگین اندروید بدون تغییر رفتار: جداسازی PersianAuditFixHelper، PersianTextNormalizationHelper، SpanishPunctuationNormalizer، LearningDaoModels، SeedConceptMigrationPlanner، Screen، MainViewModelGraph، ReviewSetupSections و ProgressScreenCards
<!-- /android -->

<!-- android:7.7:en -->
Wave 19 principled modularization across 7 heavy Android files without behavior changes: extracted PersianAuditFixHelper, PersianTextNormalizationHelper, SpanishPunctuationNormalizer, LearningDaoModels, SeedConceptMigrationPlanner, Screen, MainViewModelGraph, ReviewSetupSections, and ProgressScreenCards
<!-- /android -->

- **موج نوزدهم استانداردسازی اصولی ۱۲ فایل سنگین اندروید و سرور PHP (`D129` · `versionCode = 1001` — بدون تغییر رفتار و بدون حذف فایل):**
  - **اندروید (۷ فایل به ۹ ماژول هم‌پکیج):** تفکیک `PersianLibraryAuditHelper.kt` (`←۳۵۸`، استخراج `PersianAuditFixHelper.kt` `۷۶۴` خط)، `TextUtilities.kt` (`←۳۰۴`، استخراج `SpanishPunctuationNormalizer.kt` `۱۴۱` خط و `PersianTextNormalizationHelper.kt` `۴۷۳` خط)، `LearningDao.kt` (`←۷۵۳`، استخراج `LearningDaoModels.kt` `۳۴` خط)، `SeedImporter.kt` (`←۵۶۹`، استخراج `SeedConceptMigrationPlanner.kt` `۴۹۰` خط)، `MainViewModel.kt` (`←۷۸۷`، استخراج `Screen.kt` `۳۱` خط و `MainViewModelDependencies.kt` `۱۷۰` خط)، `ReviewSetupScreen.kt` (`←۲۸۸`، استخراج `ReviewSetupSections.kt` `۷۶۹` خط) و `ProgressScreen.kt` (`←۲۴۱`، استخراج `ProgressScreenCards.kt` `۷۳۹` خط) با حفظ ۱۰۰٪ رابط‌های عمومی، پرس‌وجوهای Room و برچسب‌های `testTag`.
  - **سرور PHP (۵ فایل به ۶ هلپر PSR-4):** تفکیک `SyncService.php` (`←۷۹۷`، استخراج `SyncPushBatchHelper.php` `۲۰۲` خط و `SyncUserCardStateApplierHelper.php` `۱۷۹` خط)، `SyncReviewApplierHelper.php` (`←۴۹۸`، استخراج `SyncReviewHistoryApplierHelper.php` `۵۵۴` خط)، `AppVersionService.php` (`←۳۹۵`، استخراج `AppVersionApkInspectorHelper.php` `۵۱۸` خط)، `VocabularyQueryService.php` (`←۶۱۳`، استخراج `VocabularyCatalogFeedHelper.php` `۳۵۰` خط) و `DualIdIntegrityAuditService.php` (`←۳۸۸`، استخراج `DualIdIntegrityTableHelper.php` `۵۱۷` خط — ۱۰۰٪ فقط‌خواندنی).
  - **نسخه و راستی‌آزمایی:** هم‌ترازی نسخهٔ `7.7` (`versionCode = 1001`)، عبور `174/174` تست Node و `106/107` تست Python (مورد باقیمانده نیازمند `scripts/prepare_seed.py`)؛ اجرای بیلد Gradle و تست‌های CLI سرور در CI گیت‌هاب انجام می‌شود.

## Android 7.6 — 2026-12-30

<!-- android:7.6:fa -->
انتقال کد ساخت اندروید به منبع ثابت و افزایشی (versionCode = 1000)، حذف وابستگی به شمارنده گردش کار گیت‌هاب، کنترل خودکار نسخه و امضای APK در CI و یکدست‌سازی چیدمان کارت پیشرفت امروز در صفحه خانه وب
<!-- /android -->

<!-- android:7.6:en -->
Move Android versionCode to a persistent monotonic version-code.txt starting at 1000, remove GITHUB_RUN_NUMBER dependency, verify APK metadata and signing cert in CI via aapt2/apksigner, and polish the web Home daily goal card.
<!-- /android -->

- **رفع قطعی افت کد ساخت (`D128`):** ایجاد `android-reference/version-code.txt` با مقدار `1000` و حذف فرمول `180 + GITHUB_RUN_NUMBER` از `.github/workflows/android.yml` تا بازگشت `versionCode` (مثل `504 → 303` پس از تفکیک بیلد) دیگر هرگز رخ ندهد.
- **گاردهای ساخت و CI (`build.gradle.kts`، `bump_android_version.py`، `android.yml`):** الزام `versionCode >= 1000` در Gradle و عدم پذیرش override کمتر، افزودن بررسی `--check-live-version-code` و کاهش‌نیافتن `versionCode` در `--check-git-diff`، و راستی‌آزمایی واقعی APK خروجی با `aapt2` (تطبیق بسته، `versionCode` و `versionName`) و `apksigner` (تطبیق `SHA-256` امضا با کلید اصلی).
- **یکدست‌سازی کارت صفحه خانه وب (`web/js/ui/homeView.js` و `web/css/app.css`):** استفاده از `geminiSectionHead` با دایره پاستلی کهربایی برای کارت پیشرفت امروز حساب، تغییر متن به «هدف روزانه: X از Y مرور»، حذف نمایش تکراری بهترین رکورد وقتی برابر با رکورد فعلی نوار بالا است، و افزودن `flex-wrap: wrap` روی `.section-head` برای جلوگیری از فشرده‌شدن تیترها در موبایل.
- **تست و راستی‌آزمایی:** گسترش `tests/test_android_version_sync.py` برای پوشش `version-code.txt`، مسدودسازی افت کد نسخه و بررسی مانیفست زنده.

## Android 7.5 — 2026-12-30

<!-- android:7.5:fa -->
حذف کش هنگام بررسی نسخه جدید اندروید، نمایش علت دقیق وقتی نام نسخه جدیدتر است ولی کد ساخت بالاتر نیست و افزودن هشدار در پنل مدیریت وب
<!-- /android -->

<!-- android:7.5:en -->
Disable HTTP caching for Android OTA manifest checks, surface clear VersionCodeMismatch diagnostics when remote versionName is newer without a higher versionCode, and warn in the web admin OTA card.
<!-- /android -->

- **بهبود شفافیت و کش‌زدایی به‌روزرسانی خودکار اندروید (`D127`):**
- **اندروید (`RemoteAppUpdateRepository.kt`، `SettingsAppUpdateController.kt`، `AboutScreen.kt`، `AppUpdateComponents.kt` و `strings.xml`):** افزودن پارامتر حذف کش (`_t=...`)، `useCaches = false` و هدرهای `Cache-Control: no-cache, no-store, must-revalidate` و `Pragma: no-cache` فقط روی دریافت مانیفست `GET /api/v1/app/version`؛ افزودن `isVersionNameNewer` و `appendCacheBuster` در `AppVersionParser` و وضعیت `AppUpdateState.VersionCodeMismatch` تا اگر سرور نام نسخه جدیدتری مثل `7.4` را برگرداند اما `versionCode` از گوشی بالاتر نباشد، به‌جای پیام گمراه‌کننده «شما از آخرین نسخه استفاده می‌کنید»، مقایسه دقیق کد ساخت سرور و گوشی نمایش داده شود.
- **وب (`web/js/ui/adminStorageAndOtaCards.js`):** افزودن هشدار زنده در فرم مدیریت نسخه اندروید هنگام افزایش `versionName` بدون افزایش `versionCode` و یادآوری کد ساخت پایه (`<= 180`) در برابر بیلدهای گیت‌هاب.
- **تست و راستی‌آزمایی:** افزودن تست‌های واحد `isVersionNameNewer` و `appendCacheBuster` در `AppVersionParserTest.kt`، بررسی دقیق توازن آکولاد/پرانتز تمام ۵ فایل کاتلین و رشته‌های سه‌زبانه.

## Android 7.4 — 2026-12-30

<!-- android:7.4:fa -->
معافیت کامل مدیر فعال از محدودیت آفلاین و اختلاف ساعت، یکسان‌سازی متن سهمیه باقی‌مانده روزانه و افزودن تنظیم هدف روزانه و سقف پیش‌فرض کارت هر جلسه
<!-- /android -->

<!-- android:7.4:en -->
Exempt active admins from offline lease and clock drift, unify remaining daily quota wording, add dailyGoal and defaultSessionLimit parity, and wire missing SettingsRoute subscription/FSRS callbacks.
<!-- /android -->

- **اصلاح محدودیت‌های مدیر، سهمیه روزانه، تنظیمات مطالعه و هماهنگی وب/اندروید/سرور (`D126`):**
- **سرور (PHP):** در `src/Services/SubscriptionEvaluator.php` مدیر فعال (`role=admin && status=active`) از محدودیت مهلت آفلاین و اختلاف ساعت معاف شد و `plan='unlimited'` و `offlineValidUntil=null` برمی‌گرداند؛ کاربران نامحدود عادی همچنان مهلت آفلاین را نگه می‌دارند.
- **وب (JS):** هم‌ترازی `subscriptionEntitlement.js` با سرور؛ تکمیل `adminSubscriptionModal.js` (افزودن `set_timezone`، فیلتر ۹ اکشن ممنوعه برای مدیر فعال، فعال‌کردن دکمه ثبت، نمایش منطقه زمانی در پیش‌نمایش و رفع برچسب متناقض «رایگان» برای وضعیت نامحدود)؛ افزودن `defaultSessionLimit` به `reviewSettings.js` و تنظیمات/صفحه شروع مرور؛ بازنشانی فیلترهای قدیمی در شروع سریع/تمرکز؛ محدودسازی دکمه ورود گروهی در `libraryView.js` برای غیرمدیران بدون مجوز؛ و یکسان‌سازی متن سهمیه روزانه در قالب باقی‌مانده `X از Y`.
- **اندروید (Kotlin/Compose):** هم‌ترازی `SubscriptionEntitlement.kt` با سرور؛ اصلاح پرچم‌های وارونه آفلاین در `SubscriptionCoordinator.kt` و افزودن `offlineGraceDaysRemaining`؛ افزودن و همگام‌سازی `dailyGoal` و `defaultSessionLimit` در `SettingsRepository.kt`، `SyncPayloadBuilder.kt`، `SettingsViewModel.kt`، `MainViewModel.kt`، `SettingsPreferenceCards.kt`، `HomeScreen.kt` و `ReviewSetupScreen.kt`؛ اعمال سقف سهمیه روزانه باقی‌مانده روی تعداد کارت‌های جلسه در `ReviewViewModel.kt`، `ReviewRepository.kt` و `ReviewSessionSelectionHelper.kt`؛ اتصال کامل پارامترهای فراموش‌شده اشتراک و تایید خروج از FSRS در `AppRouteAdapters.kt` به `SettingsScreen`؛ و یکسان‌سازی متن سهمیه باقی‌مانده `X از Y` در `values`، `values-fa` و `values-en`.
- **راستی‌آزمایی:** افزودن `tests/subscription-and-settings-fixes.test.mjs` و گسترش `ReviewQuotaRegressionTest.kt` (همراه با اصلاح نام پارامترهای `OfflineClockAnchor` از `lastVerifiedWallMs`/`bootCount` به `lastVerifiedClientMs`/`lastVerifiedBootCount` بدون تغییر نسخه `7.4`). عبور **`174/174`** تست Node (شامل ESM) و **`103/103`** تست Python، کامپایل کامل کد اصلی اندروید در CI و بررسی استاتیک رشته‌ها و آیکون‌ها؛ اجرای نهایی تست واحد Gradle و PHP CLI به CI/هاست موکول است.

## Android 7.3 — 2026-12-30

<!-- android:7.3:fa -->
رفع خطای کامپایل مدل‌های وضعیت یادگیری و سختی در صفحه جزئیات کلمه
<!-- /android -->

<!-- android:7.3:en -->
Fix Kotlin compile errors in WordDetailComponents by using LearningState and DifficultyState.
<!-- /android -->

- **رفع خطای کامپایل کاتلین در `WordDetailComponents.kt` (`D125`):** جایگزینی مدل‌های نادرست `LearningProgress` و `DifficultyProgress` با مدل‌های واقعی `LearningState` و `DifficultyState` و بازنویسی شرط‌های صریح `if (learning != null)` و `if (difficulty != null)` برای `StageBadge` و `DifficultyBadge`، همراه با تایید بررسی ایستای کل importهای کاتلین، عبور **`170/170`** تست Node، **`103/103`** تست Python و همگام‌سازی نسخه `7.3`.

## به‌روزرسانی سرور (PHP) — 2026-12-30

- **موج هجدهم استانداردسازی و ماژولارسازی سه سرویس طولانی سرور (`D124` — بدون تغییر رفتار، بدون حذف فایل و بدون تغییر کد اندروید/نسخه `7.2`):**
  - `src/Services/PersonalVocabularyService.php` (`1,056` ← `639` خط): استخراج مدیریت دسته‌بندی‌های شخصی و اعتبارسنجی/جایگزینی ورودی‌ها به `src/Services/PersonalVocabularyHelper.php` (`522` خط) همراه با حفظ امضاهای عمومی و قرارداد `VocabularyQueryService::RELATION_SCOPE_PERSONAL`.
  - `src/Services/VocabularyQueryService.php` (`1,375` ← `881` خط): استخراج گزارش روابط عمومی، بررسی مکان‌نما و تفکیک وضعیت روابط به `src/Services/VocabularyRelationDiagnosticsHelper.php` (`573` خط) با حفظ `buildRelationValidityClause`، قراردادهای `getChanges()` / `hydrateConcepts()` و نشانگرهای ممیزی چندزبانه.
  - `src/Services/SyncService.php` (`3,232` ← `979` خط): استخراج قالب‌بندی پیام‌ها/تشخیص انقضای مکان‌نما/پیش‌بارگذاری عملیات به `src/Services/SyncPayloadFormatters.php` (`473` خط)، همگام‌سازی دوتایی `user_card_state` به `src/Services/SyncUserCardStateHelper.php` (`462` خط)، پردازش عملیات مرور/جلسه/تاریخچه به `src/Services/SyncReviewApplierHelper.php` (`969` خط)، و پردازش دستاوردها/تنظیمات/محتوای شخصی به `src/Services/SyncPersonalApplierHelper.php` (`626` خط) با حفظ قراردادهای `pull()`، `push()`، `applyUserCardState()`، `recordReviewAggregate()`، `getCutoverStatus()` و `readUserCardStateMap()`.
  - **تکمیل استانداردسازی فایل‌های طولانی:** اکنون تمامی فایل‌های `src/Services/*.php`، `web/js/**/*.js` و فایل‌های اصلی کاتلین اندروید زیر سقف `1,000` خط قرار دارند و تمام **`170/170`** تست Node و **`103/103`** تست Python با موفقیت سبز شدند (اجرای تست‌های PHP CLI در محیط فاقد باینری `php` به هاست/CI موکول است).

## Android 7.2 — 2026-12-30

<!-- android:7.2:fa -->
استانداردسازی و تفکیک هفت فایل طولانی وب و اندروید به ماژول‌های تخصصی کوچک‌تر بدون تغییر رفتار
<!-- /android -->

<!-- android:7.2:en -->
Modularize web main.js and six large Android repository and UI screen files into focused helpers with zero behavior change.
<!-- /android -->

- **موج هفدهم استانداردسازی و ماژولارسازی وب و اندروید (`D123` — بدون تغییر رفتار و بدون حذف هیچ فایلی):**
  - **وب:** تفکیک `web/js/main.js` (`1,032` ← `515` خط) با استخراج اکشن‌های هستهٔ ناوبری/احراز هویت/همگام‌سازی به `web/js/actions/appCoreActions.js` (`431` خط) و راه‌اندازی/شنونده‌های سراسری به `web/js/core/appBootstrap.js` (`191` خط) با حفظ قراردادهای `latestHydrateSeq`، `buildBilingualCatalogIndex(` و `faMetadata: faMetaList`.
  - **مخزن‌های اندروید:** تفکیک `ReviewRepository.kt` (`1,290` ← `795` خط) با استخراج `ReviewAnswerProcessor.kt` (`365` خط) و `ReviewSessionSelectionHelper.kt` (`280` خط) همراه با حفظ `loadDeduplicatedReversePromptQueue` و `createFilteredSession`؛ و تفکیک `VocabularyRepository.kt` (`1,007` ← `651` خط) با استخراج عملیات افزودن/ویرایش/بازیابی/حذف کلمه و سختی به `VocabularyWordCrudHelper.kt` (`465` خط).
  - **رابط کاربری اندروید:** تفکیک `FlashcardScreen.kt` (`1,016` ← `250` خط) به `FlashcardDialogs.kt` (`408` خط) و `FlashcardBottomControls.kt` (`483` خط)، تفکیک `LibraryAuditDialogs.kt` (`1,009` ← `513` خط) به `LibraryAuditReviewComponents.kt` (`541` خط)، تفکیک `MainActivity.kt` (`999` ← `609` خط) به `AppRouteAdapters.kt` (`439` خط) با حفظ `isCatalogReadyForDirection`، و تفکیک `WordDetailScreen.kt` (`980` ← `537` خط) به `WordDetailComponents.kt` (`448` خط) با حفظ `isReadOnlyConcept` و `word_readonly_bilingual_badge`.
  - **راستی‌آزمایی:** صفر چرخه وابستگی و صفر import بی‌مصرف در وب و اندروید، **`170/170`** تست Node (شامل بررسی ESM)، **`103/103`** تست Python و بررسی ایستای توازن کاتلین بدون خطا؛ اجرای `:app:testDebugUnitTest` به‌دلیل نبود کش آفلاین `com.android.application:8.5.2` به CI گیت‌هاب موکول است.

## Android 7.1 — 2026-12-30

<!-- android:7.1:fa -->
یکسان‌سازی ترتیب نمایش کلمات مرتبط با قرارداد مشترک و ماژولارسازی شش فایل طولانی اندروید بدون تغییر رفتار
<!-- /android -->

<!-- android:7.1:en -->
Unify related-word display ordering with shared contract tests and modularize six large Android Kotlin files with zero behavior change.
<!-- /android -->

- تثبیت منبع واحد رتبهٔ نمایش کلمات مرتبط در `DomainModels.kt` و `FlashcardFaces.kt` همراه با تست قرارداد `StudyRankTest.kt` (D118).
- تفکیک `ReviewRepository.kt`، `VocabularyRepository.kt`، `SeedImporter.kt`، `SettingsScreen.kt`، `SpanishMorphology.kt` و `BackupScreen.kt` به ۱۰ فایل تخصصی هم‌پکیج در موج شانزدهم (D122) بدون تغییر رفتار و بدون حذف فایل‌ها.

## انتشار وب — 2026-12-29

- برای رفع توقف FTPS و قطع اتصال HTTPS در GitHub Actions، اندازهٔ بسته‌های مسیر دو مقصد روی ماشین موقت محدود شد. شش بررسی زنده و اعتبارسنجی گواهی حفظ شدند. جزئیات در D117 ثبت شده است.

## Android 7.0 — 2026-12-29

<!-- android:7.0:fa -->
اصلاح تشخیص پسوند فعل‌های اسپانیایی در بررسی شباهت واژه‌ها و هماهنگی با نسخهٔ وب
<!-- /android -->

<!-- android:7.0:en -->
Match Spanish infinitive and gerund endings consistently with the web vocabulary audit.
<!-- /android -->

- در مرحلهٔ بررسی املای نزدیک، الگوی پسوند روی انتهای واژه اعمال می‌شود تا جفت‌هایی مثل anda و andar به اشتباه مشکوک گزارش نشوند.
- **اصلاح صفحه سفید وب و مقاوم‌سازی استقرار (`index.php`، `bootstrap/app.php`، `composer.json`، `.github/workflows/deploy.yml`):**
  - قرار دادن فراخوانی `bootstrap/app.php` داخل بلوک `try/catch` در `index.php`، افزودن `register_shutdown_function` برای ثبت خطاهای مرگبار PHP یا خروج زودهنگام پیش از ارسال پاسخ همراه با `PHP_VERSION` و بازگرداندن HTTP `500` ایمن به‌جای پاسخ خالی `200`، سازگارکردن سینتکس خود `index.php` با PHP 7.4+، ثبت دائمی بارگذار خودکار PSR-4 فضای نام `Yadin\` مستقل از وضعیت `vendor/autoload.php`، محافظت از `date_default_timezone_set`، غیرفعال‌کردن `platform-check` در `composer.json` و افزودن محافظ خواندن پوشه در `App::renderWebShell()`.
  - محدود کردن `umask 077` صرفاً به تولید `.env` و تنظیم صریح سطح دسترسی `755`/`644` روی فایل‌ها و پوشه‌های `deploy/` (از جمله رفع خطای `403` در `downloads/android-notes.json`) همراه با اعتبارسنجی غیرخالی‌بودن بدنه HTML صفحه وب و JSON سرویس‌های `health`/`ready` در `deploy.yml`.
  - **رفع خطای `421 Too many connections (8)` و حذف نیمه‌کاره `index.php` در استقرار FTPS (`.github/workflows/deploy.yml`):** محدودکردن `lftp` به تک‌اتصال هم‌زمان و هم‌گام (`net:connection-limit 1`، `mirror:parallel-transfer-count 1`، `mirror:parallel-directories no`، `ftp:sync-mode yes`)، افزایش زمان انتظار و تلاش مجدد با فاصله (`net:timeout 30`، `net:max-retries 5`، `net:reconnect-interval-base 5`)، فعال‌سازی آپلود اتمی با فایل موقت (`xfer:use-temp-file yes` و `*.yadin-tmp`) و حذف `SITE CHMOD` تکراری داخل `mirror` با `--no-perms` (همراه با حفظ `chmod 600 .env` و تایید کامل SSL/TLS).
  - **جداسازی دوباره پایپ‌لاین وب و اندروید و جایگزینی `lftp` با آپلودر تک‌اتصالی Python (`scripts/deploy_ftps.py`، `.github/workflows/deploy.yml`، `.github/workflows/android.yml`):** حذف `detect-changes` و `android-ci` از `deploy.yml` و افزودن `paths-ignore` برای `android-reference/**` و `docs/**` تا استقرار وب منتظر بیلد APK و شبیه‌ساز اندروید نماند؛ بازگرداندن تریگر مستقل `push` به `android.yml` و اصلاح شرط ساخت APK؛ جایگزینی کامل `lftp` با `scripts/deploy_ftps.py` (`FTP_TLS` با یک اتصال کنترلی واقعی، بازاستفاده نشست TLS روی کانال داده با تایید کامل گواهی، آپلود اتمی به `*.yadin-tmp` و `rename` بدون حذف قبلی `index.php`، و پرش ایمن از `vocabulary_seed.json.gz` هم‌حجم).
  - **اصلاح دو رگرسیون اجرای `#114` و `#325` (`android.yml` و `scripts/deploy_ftps.py`):** تغییر شرط `prepare-apk-seed`، `build` و `startup` به `format('{0}', inputs.build_apk) != 'false'` تا در `push`/`pull_request`/`workflow_dispatch` (وقتی `inputs.build_apk` برابر `null` است) APK دوباره ساخته و آزمایش شود؛ بازکردن تاپل `*ftplib.all_errors` در `main()`، تثبیت `create_ftps_ssl_context()` روی **TLS 1.2** با حفظ کامل تایید گواهی و `check_hostname` (جلوگیری از تایم‌اوت `ClientHello` بزرگ TLS 1.3 در OpenSSL 3.x/Python 3.14)، اتصال IPv4 با حفظ نام دامنه برای SNI و افزودن لاگ مرحله‌به‌مرحله اتصال.
  - **رفع تایم‌اوت `conn.unwrap()` روی `Pure-FTPd` در `scripts/deploy_ftps.py`:** بازنویسی `storbinary` در `ReusedSessionFTP_TLS` با تایم‌اوت ۲ ثانیه‌ای روی `conn.unwrap()` و ادامه با تایید پاسخ `226` از `voidresp()`، همراه با ثبت نام دقیق مرحله (`mkd_cwd`، `data_connect`، `data_tls`، `stor_send`، `stor_unwrap`، `stor_226`، `rename`) در لاگ خطا.
  - **مهاجرت `scripts/deploy_ftps.py` از `ftplib` پایتون به `curl` FTPS (`D115`):** پس از تأیید گیرکردن `ftplib` در مرحله `stor_226` روی `Pure-FTPd`، موتور انتقال با `curl --config -` (ارسال امن اطلاعات ورود فقط از stdin)، `--ssl-reqd --tlsv1.2 --tls-max 1.2 --ipv4 --ftp-pasv --ftp-create-dirs`، آپلود اتمی `*.yadin-tmp` با `-RNFR`/`-RNTO` (و بازگشت خودکار به `-*DELE`+`-RNFR`/`-RNTO` فقط در خطای `21`)، دسته‌بندی ۲۵تایی با `next` همراه با بازگشت تک‌فایلی، و پرش از `vocabulary_seed.json.gz` هم‌حجم جایگزین شد.
  - **مقاوم‌سازی تایم‌اوت، سقف `20` دقیقه و بازیابی دفاعی فایل موقت `*.yadin-tmp` (`D116`):** افزایش `timeout-minutes` job استقرار در `.github/workflows/deploy.yml` از `10` به `20` دقیقه، محدودکردن `batch_timeout` به حداکثر `240` ثانیه برای بازگشت سریع‌تر، افزایش `max-time` معتبر `curl` در تلاش‌های تکی به `120` ثانیه (به‌جای پرچم ناموجود `--ftp-response-timeout` که در `curl` CLI خطای `exit=2` می‌دهد)، افزودن بررسی `HEAD` و `RNFR`/`RNTO` بدون آپلود مجدد صرفاً زمانی که اندازهٔ `*.yadin-tmp` دقیقاً با فایل محلی (> 0 بایت) برابر باشد، و افزودن لاگ `verbose` پاک‌سازی‌شده (`USER`/`PASS`/`ACCT`) از تلاش دوم به بعد.
- **رفع هنگ مرورگر در جلسات مرور ۵۰ و ۱۰۰ تایی وب (`bilingualReview.js`، `quizDistractorScorer.js`، `quizBuilder.js`، `reviewSettings.js`):**
  - افزودن نمونه‌برداری هدفمند ۲۰۰تایی (۷۰ مورد هم‌دسته + ۱۳۰ مورد تصادفی) همراه با بازگشت خودکار به اسکن کامل صرفاً در صورت یافت‌نشدن ۳ گزینه گمراه‌کننده معتبر (حفظ کامل D44 و رفتار دترمینستیک در کاتالوگ‌های کوچک $\le 350$) در `buildBilingualQuizQuestion` و `quizBuilder.js`، تا از اسکن $O(\text{limit} \times N)$ کل ۲۵٬۰۰۵ گره جلوگیری شود.
  - افزودن کش کران‌دار برای `precomputeSemantic` و `normalizeQuiz` و بافر بازاستفاده‌پذیر + برش پیشوند/پسوند مشترک در `levenshteinSimilarity` (`QuizDistractorScorer`)، کش فهرست معکوس فارسی (`buildReverseFaPromptPool`)، کش متون استخراج‌شده کلمات (`extractConceptTexts`) و فراداده گزینه‌ها در `quizBuilder.js` که زمان ساخت آزمون ۱۰۰ سؤالی دوزبانه را از ~۱۰۸ ثانیه به زیر ۱ ثانیه کاهش داد.
- **استانداردسازی ترتیب نمایش کلمات مرتبط، ابزارهای اختیاری فنی و یکدست‌سازی وضعیت مستندات (`D118`):**
  - تعریف قرارداد واحد `tests/fixtures/related_order_contract.json` و یکسان‌سازی منبع رتبه در وب (`relatedReview.js` با حذف جدول تکراری `RELATION_DISPLAY_RANK` و ارجاع مستقیم به `sectionOf`) و اندروید (`relationDisplayRank` در `DomainModels.kt` با ارجاع `displaySpecificityRank()` و `FlashcardFaces.kt:studyRank()` به همان تابع) به‌همراه تست‌های خودکار `tests/related-order-parity.test.mjs` و `StudyRankTest.kt` (بند ۵ فصل ۱۷).
  - افزودن بنچمارک فقط‌خواندنی `BUG-07` (`scripts/benchmark_stage_classifier.mjs`: زمان ۳۰۰ مورد در وب برابر `26.55ms` سرد و `7.32ms` میانهٔ گرم با `14` مرحلهٔ متمایز) و کوئری‌های فقط‌خواندنی `SELECT` پیش‌پرواز `phpMyAdmin` / `DATA-01` (`database/audits/data01_and_v5_preflight_readonly.sql`).
  - یکدست‌سازی وضعیت مستندات (`Yadin-Specification.md` و `YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md`) با حفظ کامل تصمیم `D18` (عدم پاک‌سازی `ي/ى/ك` طبق دستور کارفرما) و نگهداشت ایمن `ARCH-02`.
- **موج سیزدهم استانداردسازی و ماژولارسازی وب (`D119` — بدون تغییر رفتار و بدون حذف هیچ فایلی):**
  - تفکیک `web/js/ui/libraryAuditModal.js` (`1,032` ← `667` خط، کاهش `365` خط) با استخراج توابع خالص به `web/js/ui/libraryAuditHelpers.js` (`134` خط) و سازنده‌های پیش‌نمایش و کارت بازبینی دستی به `web/js/ui/libraryAuditReviewCard.js` (`307` خط).
  - تفکیک `web/js/main.js` (`1,403` ← `1,032` خط، کاهش `371` خط) با استخراج وضعیت اولیه و بازنشانی نشست (با منبع واحد برای `adminPersianCatalogQuery` و `shadowStats`) به `web/js/core/appState.js` (`223` خط)، میان‌برهای صفحه‌کلید مطالعه به `web/js/core/studyShortcuts.js` (`37` خط)، رندر پوسته احرازشده به `web/js/ui/appLayoutRenderer.js` (`112` خط)، و حذف `27` import بی‌مصرف در `main.js`.
  - راستی‌آزمایی کامل: صفر چرخه وابستگی، صفر import بی‌مصرف در ماژول‌های لمس‌شده، **`170/170`** تست Node (شامل بررسی سخت‌گیرانه ESM)، **`103/103`** تست Python و همگام‌سازی نسخه `7.0`.
- **موج چهاردهم استانداردسازی و ماژولارسازی چندفایلی وب (`D120` — ۶ فایل طولانی، بدون تغییر رفتار و بدون حذف هیچ فایلی):**
  - `web/js/actions/auditActions.js` (`996` ← `529` خط): استخراج `web/js/actions/auditMergeHelpers.js` (`518` خط) و حذف ۲ import بی‌مصرف (`deduplicatePersianTranslations` و `extractConceptTexts`).
  - `web/js/domain/vocabularyAudit.js` (`924` ← `374` خط): استخراج `web/js/domain/vocabularyAuditGrouping.js` (`349` خط) و `web/js/domain/vocabularyAuditPlan.js` (`217` خط) همراه با حفظ کامل API عمومی (`export { buildAuditExecutionPlan }`).
  - `web/js/actions/adminActions.js` (`909` ← `292` خط): استخراج `web/js/actions/adminDiagnosticsActions.js` (`321` خط، همراه با تجمیع ۳ نسخه تکراری کپی کلیپ‌بورد در `copyJsonWithFallback`)، `web/js/actions/adminPersianCatalogActions.js` (`187` خط) و `web/js/actions/adminDraftActions.js` (`157` خط).
  - `web/js/ui/adminView.js` (`902` ← `256` خط): استخراج `web/js/ui/adminStagingCard.js` (`153` خط)، `web/js/ui/adminUsersAndPolicyCards.js` (`357` خط) و `web/js/ui/adminSnapshotDiagDetails.js` (`189` خط) با حفظ `export { subscriptionConfirmation, buildAdminSubscriptionModal }`.
  - `web/js/ui/batchImportModal.js` (`876` ← `599` خط): استخراج `web/js/ui/batchImportHelpers.js` (`78` خط) و `web/js/ui/batchImportSubViews.js` (`245` خط).
  - `web/js/ui/settingsView.js` (`803` ← `630` خط): استخراج داده مراحل ۲۰گانه و کارت درباره/راهنمای جامع به `web/js/ui/settingsGuideData.js` (`186` خط).
  - راستی‌آزمایی کامل: صفر چرخه وابستگی، صفر import بی‌مصرف در تمام ۱۸ فایل لمس‌شده/ساخته‌شده، **`170/170`** تست Node (شامل بررسی سخت‌گیرانه ESM)، **`103/103`** تست Python و همگام‌سازی نسخه `7.0`.
- **موج پانزدهم استانداردسازی و ماژولارسازی ۴ فایل طولانی بعدی وب (`D121` — بدون تغییر رفتار و بدون حذف هیچ فایلی):**
  - `web/js/core/reviewEngine.js` (`890` ← `543` خط): استخراج منطق ثبت پاسخ و به‌روزرسانی وضعیت کارت به `web/js/core/reviewAnswerProcessor.js` (`354` خط) با حفظ امضای API عمومی.
  - `web/js/domain/bilingualReview.js` (`813` ← `568` خط): استخراج ساخت گزینه‌های انحرافی به `web/js/domain/bilingualQuizDistractors.js` (`129` خط) و محاسبهٔ وضعیت کارت دوزبانه به `web/js/domain/bilingualCardState.js` (`179` خط).
  - `web/js/ui/globalWordModals.js` (`708` ← `217` خط): استخراج دیالوگ ارتقای کلمهٔ شخصی به `web/js/ui/promotePersonalModal.js` (`259` خط) و کالیبراسیون سختی به `web/js/ui/difficultyCalibrationModal.js` (`244` خط).
  - `web/js/domain/fileReaders.js` (`688` ← `458` خط): استخراج مبدل صفحات گستردهٔ اکسل (`XLSX`) به `web/js/domain/xlsxReader.js` (`250` خط).
  - راستی‌آزمایی کامل: صفر چرخه وابستگی، **`170/170`** تست Node و **`103/103`** تست Python سبز.
- **موج شانزدهم استانداردسازی و ماژولارسازی ۶ فایل طولانی اندروید (`D122` — کاتلین، بدون تغییر رفتار و بدون حذف هیچ فایلی):**
  - `data/repository/ReviewRepository.kt` (`1,951` ← `1,290` خط): استخراج صف معکوس دوزبانه به `ReviewBilingualQueueHelper.kt` (`271` خط)، بارگذاری کارت‌های جلسه به `ReviewSessionCardLoader.kt` (`342` خط) و نگاشت مرحلهٔ کاربر/جهانی به `ReviewStageResolver.kt` (`159` خط) با حفظ کامل قراردادهای `loadDeduplicatedReversePromptQueue` و `resolveV5CutoverConfig`.
  - `data/repository/VocabularyRepository.kt` (`1,616` ← `1,007` خط): استخراج بارگذاری تک‌مفهومی و دسته‌ای جزئیات به `VocabularyWordDetailLoader.kt` (`425` خط) و ذخیرهٔ مدیریتی به `VocabularyAdminRepository.kt` (`294` خط) همراه با پاک‌سازی importهای بی‌مصرف.
  - `data/repository/SeedImporter.kt` (`1,299` ← `884` خط): استخراج پارس جریانی JSON بذر به `SeedPayloadJsonParser.kt` (`332` خط) و همگام‌سازی کاتالوگ فارسی و ترجمه‌ها به `SeedBilingualCatalogSyncer.kt` (`161` خط).
  - `ui/screens/SettingsScreen.kt` (`1,114` ← `389` خط): استخراج کارت‌های ظاهر/الگوریتم/جهت/زبان/صوت/مرور به `SettingsPreferenceCards.kt` (`585` خط) و کارت و دیالوگ به‌روزرسانی بذر به `SettingsSeedUpdateCard.kt` (`346` خط).
  - `domain/text/SpanishMorphology.kt` (`1,098` ← `867` خط): استخراج جداول و مجموعه‌های ایستا به `SpanishMorphologyTables.kt` (`235` خط).
  - `ui/screens/BackupScreen.kt` (`1,023` ← `362` خط): استخراج تب خروجی، تب بازیابی و دیالوگ تأیید به `BackupScreenSections.kt` (`764` خط).
  - راستی‌آزمایی محلی و وضعیت بیلد: بررسی ایستای تراز کاتلین (توازن آکولاد/پرانتز، صفر import بی‌مصرف و یکتایی نمادهای پکیج در تمام ۱۷ فایل بدون خطا)، **`170/170`** تست Node، **`103/103`** تست Python و همگام‌سازی نسخه `7.0` سبز شدند؛ اجرای `:app:testDebugUnitTest` آفلاین به‌دلیل نبود کش محلی پلاگین `com.android.application:8.5.2` در کانتینر به پایپ‌لاین CI گیت‌هاب موکول است.

## Android 6.9 — 2026-12-29

<!-- android:6.9:fa -->
بستهٔ آفلاین نسخهٔ ۱۴۹ با ۱۳٬۸۳۴ واژهٔ اسپانیایی و ۱۹٬۱۳۹ رابطه برای نصب اولیه آماده شد.
<!-- /android -->

<!-- android:6.9:en -->
Bundle the verified offline revision 149 catalogue for first launch.
<!-- /android -->

- فایل فشرده و دو فایل مشخصات در مسیرهای مورد انتظار prepare_seed.py ثبت شدند. فایل خام در زمان ساخت تولید می‌شود.

## Android 6.8 — 2026-12-29

<!-- android:6.8:fa -->
جداسازی کامل تست‌های واحد از هاست زنده با بسته آفلاین و بررسی checksum، بهبود دقت تفکیک هم‌نگاره‌ها و جمع‌های واژه‌شده، و پایدارسازی پایپ‌لاین CI/CD
<!-- /android -->

<!-- android:6.8:en -->
Decouple JVM tests from live host using checksum-verified offline seed artifacts, harden homograph/lexicalized-plural audit boundaries, and stabilize CI/CD live probes
<!-- /android -->

- **تفکیک و پایدارسازی پایپ‌لاین (اندروید و GitHub Actions):** ثبت فایل‌های نسخه ۱۴۹ کلمات (`vocabulary_seed.json.gz`، `seed_manifest.json` و `seed_meta.json`) همراه با اسکریپت `scripts/prepare_seed.py` برای تولید و راستی‌آزمایی آفلاین SHA-256، حذف وابستگی تست‌های JVM به هاست زنده، انتقال artifact معتبر بین jobها و مقاوم‌سازی بررسی سلامت `deploy.yml` بدون غیرفعال‌سازی SSL.
- **اصلاح ریشه‌ای پالایش کلمات (اندروید و وب):** تفکیک دقیق هم‌نگاره‌های دارای حرف تعریف (`Pasa / la pasa`، `El valor / los valores`)، حفاظت از فرم‌های اسلش‌دار بدون حرف تعریف و جفت‌های غیرتکراری دستوری/صرفی (`anda / andar`، `ayuda / Ayudar`، `¡Tranquilo! / ¡Tranquila!`، `El perdón / perdone`، `patinazo / Patinar`، `El manual / Manuales`) و همگام‌سازی کامل تست‌های واحد.

## Android 6.7 — 2026-12-28

<!-- android:6.7:fa -->
پشتیبانی امن از cursor_expired و همگام‌سازی مجدد بدون از دست رفتن داده‌های آفلاین
<!-- /android -->

<!-- android:6.7:en -->
Add safe cursor_expired handling and resync recovery without losing offline data
<!-- /android -->

## Android 6.6 — 2026-12-28

<!-- android:6.6:fa -->
استانداردسازی هدر و نوار شماره‌دار اسکرول‌شونده جلسه مرور در اندروید و وب (فلش‌کارت و آزمون در هر دو جهت) همراه با پیمایش ایمن و فقط‌خواندنی موارد پاسخ‌داده‌شده.
<!-- /android -->

<!-- android:6.6:en -->
Standardized the review session header and auto-scrolling numbered strip across Android and Web (Flashcard and Quiz, both directions) with safe read-only navigation for answered items.
<!-- /android -->

## Android 6.5 — 2026-12-28

<!-- android:6.5:fa -->
نمایش همه معادل‌های معتبر در گزینه‌های آزمون چهارگزینه‌ای جهت برعکس (فارسی به اسپانیایی) در اندروید و وب، هم‌راستا با جهت عادی، همراه با حذف گزینه‌های تکراری و انحرافی.
<!-- /android -->

<!-- android:6.5:en -->
Display all valid equivalents in multiple-choice quiz options for REVERSE (fa-to-es) direction in Android and Web, matching NORMAL direction while blocking duplicate and colliding distractors.
<!-- /android -->

## Android 6.4 — 2026-12-28

<!-- android:6.4:fa -->
رفع نقص بازیابی دستاوردها در BackupJsonRestorer برای درج و همگام‌سازی کامل روی دیتابیس تازه یا مقداردهی‌نشده.
<!-- /android -->

<!-- android:6.4:en -->
Fixed achievement restore in BackupJsonRestorer to insert/replace merged achievement rows even on unseeded or fresh databases.
<!-- /android -->

## Android 6.3 — 2026-12-28

<!-- android:6.3:fa -->
تکمیل پوشش پشتیبان‌گیری و بازیابی در اندروید و وب: افزودن گزینه کلمات مهم، حفظ وضعیت حذف نرم کارت‌ها و تنظیمات کلمات مرتبط، و سازگاری دوطرفه فایل پشتیبان.
<!-- /android -->

<!-- android:6.3:en -->
Completed Android and Web backup/restore coverage: added Focus Words scope, preserved soft-deleted card states and related-words preferences, selective Web export toggles, and full two-way JSON compatibility.
<!-- /android -->

- افزودن گزینه مستقل کلمات مهم (`includeFocusWords` / `focusConcepts`) در پشتیبان‌گیری و رابط انتخابی تنظیمات وب و اندروید
- حفظ `deletedAt` در `userCardStates`، `createdAt` در `learningStates`، هم‌راستایی `reviewHistory`/`reviewSessions`/`achievements` با گزینه استریک و بازیابی `localPreferences.relatedReview`
- هم‌ترازی دوطرفه فرمت پشتیبان اندروید و وب (شامل پشتیبانی از `yadin-web` v4 در اندروید، درج اجتماع دستاوردها با `insertAchievement` حتی در دیتابیس مقداردهی‌نشده، استخراج دوزبانه اندروید در وب، فیلتر کلیدهای دستگاهی بذر و بازیابی کامل آیتم‌های جلسات و tombstone کلمات مهم)

## Android 6.2 — 2026-12-27

<!-- android:6.2:fa -->
موج ۱۲ ماژولارسازی: تفکیک نمایش جلسه مرور وب، کنترلرهای SettingsViewModel، منوهای کشویی دسته‌بندی و نوع مدخل، و کامپوننت‌های صفحه تنظیم مرور با حفظ کامل رفتار و رابط‌های عمومی.
<!-- /android -->

<!-- android:6.2:en -->
Modularization Wave 12: split web reviewViews session rendering, SettingsViewModel update/sync controllers, category/entry dropdowns, and ReviewSetupScreen components with full API and behavioral parity.
<!-- /android -->

## Android 6.1 — 2026-12-27

<!-- android:6.1:fa -->
ماژولارسازی موج یازدهم در بخش طبقه‌بندی سطح، بررسی کتابخانه، فلش‌کارت و تنظیمات
<!-- /android -->

<!-- android:6.1:en -->
Wave 11 modularization across stage classifier, library audit, flashcard, and settings
<!-- /android -->

- جداسازی فرهنگ‌های ثابت stageClassifier.js به stageClassifierLexicons.js
- تفکیک VocabularyAuditService.kt به VocabularyAuditPartitioner.kt و VocabularyAuditFixApplier.kt
- انتقال نماهای رو و پشت کارت، دکمه کیفیت و لیست کلمات مرتبط به FlashcardFaces.kt
- انتقال LanguageDirectionPill و SubscriptionStatusCard به SettingsScreenCards.kt

## Android 6.0 — 2026-12-27

<!-- android:6.0:fa -->
موج دهم ماژولارسازی: تفکیک موتور پالایش فارسی وب، واردکننده بذر و موتور همگام‌سازی ابری اندروید
<!-- /android -->

<!-- android:6.0:en -->
Wave 10 modularization: split Web Persian hygiene, Android seed importer, and cloud sync manager
<!-- /android -->

- وب: استخراج persianHygieneRules.js و persianAuditPlanner.js از persianHygiene.js با حفظ کامل API عمومی
- اندروید: تفکیک SeedImporter.kt به SeedCatalogRepairer.kt و SeedBackupRecovery.kt و تفکیک CloudSyncManager.kt به CloudSyncOutboxRecovery.kt و CloudSyncChangeApplier.kt

## Android 5.9 — 2026-12-27

<!-- android:5.9:fa -->
موج نهم ماژولارسازی: تفکیک پوسته وب، مخزن کلمات و دیالوگ‌های کتابخانه اندروید
<!-- /android -->

<!-- android:5.9:en -->
Wave 9 modularization: extract Web app shell chrome, Android vocabulary sub-repositories, and library dialogs
<!-- /android -->

- وب: استخراج ابزارهای پوسته، ناوبری و کنترل مودال از main.js به web/js/ui/appShellChrome.js
- اندروید: استخراج VocabularyRelationsRepository.kt، VocabularyStatisticsRepository.kt و VocabularyBatchImporter.kt از VocabularyRepository.kt، و تفکیک دیالوگ‌های LibraryScreen.kt به LibraryAuditDialogs.kt و LibraryWordCardComponents.kt

## Android 5.8 — 2026-12-27

<!-- android:5.8:fa -->
موج هشتم ماژولارسازی: استخراج آمار داشبورد وب و ماژول‌های تولید آزمون و بررسی دستاوردها در اندروید
<!-- /android -->

<!-- android:5.8:en -->
Wave 8 modularization: extract Web dashboard stats and Android quiz generator & achievement evaluator
<!-- /android -->

- وب: استخراج computeDashboardStats از reviewEngine.js به ماژول مستقل dashboardStats.js با بازصدور کامل
- اندروید: استخراج ReviewQuizGenerator.kt و ReviewAchievementEvaluator.kt، انتقال LoadedSessionCards به ReviewRepositoryModels.kt و حذف ارجاع بی‌مصرف sampleDistinctIndices از ReviewRepository.kt

## Android 5.7 — 2026-12-27

<!-- android:5.7:fa -->
تفکیک دقیق صف خالی واقعی، نبود کلمه با فیلتر فعال و نمایش خطای ساخت جلسه در وب و اندروید؛ هم‌ترازی پاک‌سازی اسلش پایانی و ستاره اضافی، و به‌روزرسانی مستندات معماری.
<!-- /android -->

<!-- android:5.7:en -->
Distinguished genuine empty review queue, filter-excluded results, and session errors across Web and Android; aligned trailing slash and inline bullet cleanup with shared tests, and updated architecture docs.
<!-- /android -->

- افزودن وضعیت `FILTER_EXCLUDED_ALL` در وب (موبایل و دسکتاپ) و اندروید و اتصال مستقیم پیام خطای ساخت جلسه (`reviewErrorMessage`) به `ReviewSetupScreen.kt` و toast خطای `reviewActions.js` بدون گزارش کاذب صف خالی.
- هم‌ترازی الگوی پاک‌سازی جداکننده‌های انتهایی شامل اسلش ترکیبی (`Tienda / ;`) و حفظ اسلش داخلی و URL، به‌همراه حذف ستاره بولت میانی (`Pasa — * عبور می‌کند`) در `textPrimitives.js` و `TextUtilities.kt`.
- به‌روزرسانی بخش ۴ `docs/MODULAR_LANGUAGE_AGNOSTIC_ARCHITECTURE.md` مطابق کشف پویا و کش‌باستینگ `importmap` در `src/App.php` و همگام‌سازی نسخه Room `19` در اسناد.
- **موج هفتم وب (گزینه ب — منبع واحد بدون تغییر رفتار اندروید):** حذف تعاریف تکراری `formatLocalDayOffset`، `persianDedupeKey` (هم‌ترازی کامل نرمال‌سازی حروف عربی در `vocabularyAuditCleaners.js`)، `isStrictGrammarPosTag` و `countDiacritics`، استخراج `computeReviewSetupCounts` به ماژول خالص `web/js/core/reviewSetupCounts.js`، افزودن `buildAddPersonalWordButton` در `viewConstants.js`، حذف CSS یتیم `.desktop-only-filters` و افزودن آزمون‌های محافظ تک‌منبعی در `tests/web-shell-parity.test.mjs`.

## Android 5.6 — 2026-12-27

<!-- android:5.6:fa -->
افزودن کش‌باسـتینگ ماژول‌های وب با importmap امن و رفع گیرکردن بارگذاری اولیه، یکپارچه‌سازی کنترل‌های موبایل و دسکتاپ وب، ایزوله‌سازی صف همگام‌سازی اندروید به تفکیک حساب کاربری و گزارش دقیق همگام‌سازی ناقص همراه با سخت‌سازی قفل آخرین مدیر فعال.
<!-- /android -->

<!-- android:5.6:en -->
Added CSP-hashed ES module importmap cache-busting and IndexedDB boot-hang protection on Web, unified mobile/desktop toolbar controls, isolated Android sync_outbox per userId with partial-sync UI feedback, and hardened atomic last-active-admin protection.
<!-- /android -->

- کشف پویا و کش‌باستینگ تمام ماژول‌های `web/js/` با `<script type="importmap">` و درج هش `'sha256-'` در CSP توسط `src/App.php`، همراه با مدیریت `onblocked`/تایم‌اوت در `web/js/core/db.js`.
- یکپارچه‌سازی دکمه‌های بازگشت و پنل مدیریت و نوار ابزار کتابخانه (`viewConstants.js` و `getLibraryToolbarActionSpecs` در `libraryView.js`) بین موبایل و دسکتاپ وب با شنونده زنده `matchMedia` در `main.js`.
- مهاجرت Room از نسخه ۱۸ به ۱۹ (`YadinMigration18To19.kt`) با افزودن `userId` به `SyncOutboxEntity`، ایزوله‌سازی کامل `SyncDao`/`SyncOutboxRecorder`/`CloudSyncManager` و نمایش پیام صریح همگام‌سازی ناقص (`settings_cloud_sync_partial_fmt`) در اندروید.
- سخت‌سازی اتمیک محافظت از آخرین مدیر فعال (`LAST_ADMIN_PROTECTED`) با قفل ردیف در `UserService::updateUser()` و افزودن تست‌های مربوطه در `tests/run.php`، `tests/web-shell-parity.test.mjs` و `CloudSyncOutboxIsolationTest.kt`.

## Android 5.5 — 2026-12-27

<!-- android:5.5:fa -->
رفع خطای سهمیه مرور تک‌کارتی (BUG-04) با هم‌ترازی بین‌پلتفرمی و اجرای موج ششم ماژولارسازی: حذف وابستگی چرخه‌ای وب، تفکیک ماژول‌های همگام‌سازی و ممیزی کلمات و جداسازی مهاجرت‌های دیتابیس و هسته بازیابی پشتیبان در اندروید.
<!-- /android -->

<!-- android:5.5:en -->
Fixed single-card priority split starvation (BUG-04) with cross-platform parity and shipped Wave 6 modularization: eliminated Web circular ESM dependency, split sync/audit helpers, and extracted Room migrations and backup JSON restore core on Android.
<!-- /android -->

- رفع BUG-04 در web/js/core/reviewSelection.js و ReviewPrioritySelection.kt به‌همراه تست‌های مرزی ظرفیت‌های ۰ تا ۲۰ و هم‌ترازی مشترک JSON.
- شکستن چرخه import در وب با textPrimitives.js و تفکیک sync.js و vocabularyAudit.js همراه با ثبت در src/App.php.
- استخراج مهاجرت‌های دیتابیس به migrations/*.kt در YadinDatabase.kt و هسته بازیابی پشتیبان به BackupJsonParser.kt، BackupJsonRestorer.kt و BackupDualCatalogRestorer.kt.

## Android 5.4 — 2026-12-26

<!-- android:5.4:fa -->
موج پنجم ماژولارسازی: جداسازی تحلیل‌های آمار، قالب‌بندی یادداشت‌ها، گراف روابط مرور، سازنده گزینه‌های آزمون و ماژول‌های مستقل وب بدون تغییر رفتار.
<!-- /android -->

<!-- android:5.4:en -->
Wave 5 modularization: extracted vocabulary analytics, note formatter, shared related-review graph builder, quiz distractor builder, and standalone web modules with zero behavior changes.
<!-- /android -->

## Android 5.3 — 2026-12-26

<!-- android:5.3:fa -->
ماژولارسازی موج چهارم: تفکیک کامل اکشن‌های main.js، صادرکننده JSON و فضای پشتیبان اضطراری و انتخاب اولویت مرور
<!-- /android -->

<!-- android:5.3:en -->
Wave 4 modularization: split main.js action modules, BackupJsonExporter/BackupFileStorage, and ReviewPrioritySelection
<!-- /android -->

- استخراج reviewActions.js، auditActions.js، wordActions.js و settingsActions.js از web/js/main.js (کاهش از ۵٬۲۸۷ به ۱٬۵۱۵ خط)
- استخراج BackupJsonExporter.kt و BackupFileStorage.kt از BackupRepository.kt (کاهش از ۲٬۳۶۲ به ۱٬۶۳۸ خط)
- استخراج ReviewPrioritySelection.kt از ReviewRepository.kt با حفظ کامل سازگاری امضاها و رفتار

## Android 5.2 — 2026-12-26

<!-- android:5.2:fa -->
ماژولارسازی موج سوم: طبقه‌بند مستقل فارسی روی وب همراه با تست قرارداد مشترک و تفکیک BackupRepository.kt
<!-- /android -->

<!-- android:5.2:en -->
Wave 3 modularization: independent Web Persian classifier with shared contract tests and BackupRepository.kt split
<!-- /android -->

- افزودن persianDifficultyClassifier.js و persianDifficultyLexicons.js هم‌تراز با اندروید و قرارداد tests/fixtures/persian_difficulty_contract.json
- تفکیک web/js/main.js به ماژول‌های adminActions.js، backupActions.js، batchImportActions.js، core/mainUtils.js و core/relationsIndex.js
- استخراج BackupModels.kt و BackupCsvExporter.kt از BackupRepository.kt با حفظ کامل سازگاری API

## Android 5.1 — 2026-12-26

<!-- android:5.1:fa -->
موج دوم بازساختاری ماژولار یادین: تکمیل تفکیک views.js به ماژول‌های مستقل (۶٬۱۳۹ → ۳۲ خط)، تفکیک reviewSettings.js و quizBuilder.js از reviewEngine.js، استخراج SpanishMorphology.kt از TextUtilities.kt برای هم‌ترازی ساختاری با وب، و همگام‌سازی کامل فهرست کش‌باستینگ App.php و تست‌ها.
<!-- /android -->

<!-- android:5.1:en -->
Wave 2 modular refactoring: finish splitting views.js into focused view modules (6139 -> 32 line barrel), extract reviewSettings.js and quizBuilder.js from reviewEngine.js, extract SpanishMorphology.kt from TextUtilities.kt for 1-to-1 structural parity with Web spanishMorphology.js, sync src/App.php cache-busting list (58/58 assets), and align static audit tests.
<!-- /android -->

- تکمیل تفکیک loginView، homeView، libraryView، progressView و settingsView و تبدیل views.js به barrel.
- استخراج reviewSettings.js و quizBuilder.js از reviewEngine.js.
- استخراج SpanishMorphology.kt از TextUtilities.kt با حفظ سازگاری کامل فراخوانی‌ها.

## Android 5.0 — 2026-12-26

<!-- android:5.0:fa -->
آغاز بازساختاری ماژولار و مستقل از زبان/جهت یادین: افزودن LanguageProfile و DirectionPair مشترک در وب و اندروید، قرارداد هم‌ترازی language_agnostic_core_contract.json، تفکیک algorithms.js به ماژول‌های تک‌مسئولیتی، تفکیک ۶ مودال بزرگ از views.js و همگام‌سازی کامل فهرست کش‌باستینگ App.php.
<!-- /android -->

<!-- android:5.0:en -->
Start language-agnostic modular refactoring: add shared LanguageProfile/DirectionPair registries in Web and Android, canonical language_agnostic_core_contract.json fixture with parity tests, split algorithms.js into focused modules, extract 6 large modals out of views.js (6139 -> 2880 lines), and sync src/App.php asset cache-busting list.
<!-- /android -->

- افزودن LanguageProfile و LanguageRegistry مشترک و تست هم‌ترازی وب و اندروید روی es، fa و زبان فرضی fr.
- تفکیک algorithms.js به ۷ ماژول مستقل و نگهداشت barrel سازگار با کدهای فعلی.
- تفکیک مودال‌های کتابخانه، ایمپورت گروهی، پالایش و مدیریت کلمات عمومی از views.js و کاهش حجم آن از ۶٬۱۳۹ به ۲٬۸۸۰ خط.
- ثبت کامل ماژول‌های جدید و حذف ارجاع کهنه quizAndAchievements.js در src/App.php.

## Android 4.9 — 2026-12-26

<!-- android:4.9:fa -->
رفع خطای کامپایل برچسب نقش گرامری در صفحه افزودن و ویرایش کلمه، اصلاح پارس JSON در تست واحد پشتیبان با SimpleJson برای اجرای پایدار تست‌های JVM در CI، و همگام‌سازی نسخه جدید.
<!-- /android -->

<!-- android:4.9:en -->
Fix GrammarRole label resolution in AddEditWordScreen, replace Android org.json stub calls with pure-Kotlin SimpleJson in BackupRepositoryTest for reliable JVM CI runs, and bump synced Android version to 4.9.
<!-- /android -->

- اصلاح فراخوانی stringResource(role.toStringRes()) در AddEditWordScreen.kt برای رفع خطای compileDebugKotlin.
- جایگزینی org.json.JSONObject با SimpleJson.parseObject در تست دوزبانه BackupRepositoryTest.kt برای رفع خطای not mocked در testDebugUnitTest.

## Android 4.8 — 2026-12-26

<!-- android:4.8:fa -->
رفع خطای درج برچسب فارسی/اسپانیایی و جابه‌جایی یادداشت در بازبینی پالایش، فعال‌سازی ویرایش عمومی کلمات صرفاً برای مدیر (ارسال به صف انتشار سرور و فراداده مستقل فارسی)، تصحیح دشواری «تو درس خواهی داد» و هم‌نویسه‌های «مُرد/مرد» و «(caminar وجه وصفی...)» همراه با مهاجرت 026، ارتقای صوت فارسی بومی همراه با فال‌بک شبکه‌ای کش‌شده و پشتیبانی صریح آرایه‌های persianConcepts و translations در فایل پشتیبان.
<!-- /android -->

<!-- android:4.8:en -->
Fix reversed audit field labels and broken note extraction, enable admin-only global catalog editing (ES draft queue + FA metadata), recalibrate Persian verb clause difficulty (تو درس خواهی داد) and whole-string parenthetical noise detection, add forward-only migration 026 separating مُرد from مرد and fixing mi móvil ha muerto sense, add native-first Persian TTS with disk-cached neural MP3 fallback, and export/restore explicit persianConcepts and translations arrays in JSON backups.
<!-- /android -->

- **اصلاح مودال پالایش، برچسب‌ها و یادداشت ترجمه‌ها:** اصلاح عنوان فیلد اسپانیایی/فارسی در بازبینی کلمات، استخراج تمیز یادداشت هر ترجمه در WordDetailScreen و FlashcardScreen و اصلاح کپی بدون پرانتز خراب در PersianLibraryAuditHelper.
- **ویرایش عمومی کلمات صرفاً برای مدیر (role == admin):** فعال‌سازی دکمه ویرایش کلمات عمومی در کتابخانه اندروید فقط برای مدیر (ارسال پیش‌نویس اسپانیایی به صف انتشار سرور و ثبت/به‌روزرسانی فراداده مستقل فارسی بدون امکان حذف سراسری).
- **اصلاح دشواری جملات فعلی فارسی، تشخیص پرانتز کامل خراب و مهاجرت 026:** جلوگیری از برچسب کاذب VERY_HARD برای «تو درس خواهی داد»، شناسایی پرانتز کامل شامل متن لاتین/گرامر، و افزودن database/migrations/026_persian_homograph_and_sense_cleanup.sql برای تفکیک «مُرد» (murió) از «مرد»، اصلاح «mi móvil ha muerto» به «گوشی‌ام خراب شد» و تصحیح «در حال راه رفتن».
- **صوت فارسی کم‌خطا و معماری صریح پشتیبان دوزبانه:** بررسی بومی فارسی با فال‌بک صوتی شبکه‌ای کش‌شده در TtsManager (بی‌صدا بودن خطا در پخش خودکار) و افزودن آرایه‌های persianConcepts و translations در BackupRepository با سازگاری کامل نسخه‌های قبلی.

## Android 4.7 — 2026-12-25

<!-- android:4.7:fa -->
رفع برخورد کاذب پرانتز در کلید نیم‌فاصله (مانند «تراشیدن (چوب یا سنگ)» و «تراشیدن چوب یا سنگ»)، نمایش برچسب دقیق تفاوت‌های پنهان در تکراری‌ها، رفع دوبارشماری دکمه اعمال پالایش فارسی، اتصال مستقیم پالایش عمومی فارسی وب به صف انتظار انتشار سرور همراه با بایگانی خودکار گره‌های فارسی بدون لینک و افزودن مهاجرت 025.
<!-- /android -->

<!-- android:4.7:en -->
Fix false ZWNJ collision across parenthetical vs non-parenthetical Persian entries, annotate hidden character/ZWNJ/space/Arabic differences in duplicate labels, fix double-counted Web audit apply CTA, stage global Persian audit edits directly into admin_vocabulary_drafts publish queue with orphan FA archival on publish, and add forward-only migration 025.
<!-- /android -->

- اصلاح buildZwnjCollapsedKey در اندروید و وب برای حفظ پرانتز و علائم نگارشی معنادار تا جفت‌های دارای توضیح پرانتزی با هم برخورد کاذب نکنند.
- افزودن برچسب‌های شفاف (کاراکتر مخفی، نیم‌فاصله اضافه، فاصله اضافه، حرف عربی) در formatDuplicateGroupLabel و هم‌ترازی کامل شمارنده دکمه اعمال پالایش وب.
- اتصال پالایش عمومی فارسی وب به صف انتظار انتشار سرور (PUT /api/v1/admin/vocabulary/drafts/batch)، افزودن archiveOrphanedGlobalFaConcepts در سرور و افزودن مهاجرت 025_persian_catalog_audit_cleanup.sql.

## Android 4.6 — 2026-12-25

<!-- android:4.6:fa -->
یکپارچه‌سازی کامل الگوریتم پالایش و ادغام سه‌لایه کلمات در اندروید و وب بر اساس جهت مطالعه (اسپانیایی/فارسی)، رفع نشت ۱۶٬۵۶۳ مورد بازبینی دستی کاذب در اندروید، اعمال تصمیم‌های معنایی نیم‌فاصله با نظارت هوشمند (ادغام باقی‌مانده، روبه‌رو، صاحب‌خانه، گواهی‌نامه رانندگی و تفکیک پاسخگو از پاسخ‌گو)، و نمایش شمارنده تکراری‌ها به‌جای «سلام ← سلام».
<!-- /android -->

<!-- android:4.6:en -->
Unify 3-tier library audit & merge pipeline across Android and Web routed strictly by direction (NORMAL -> es, REVERSE -> fa), fix Android mixing FA concepts into ES validation (16,563 false manual reviews), apply AI-supervised semantic ZWNJ decisions from shared JSON fixture, and format duplicate counts cleanly.
<!-- /android -->

- افزودن قرارداد مشترک tests/fixtures/unified_library_audit_contract.json و آزمون‌های هم‌ترازی اندروید، وب و پایتون.
- تفکیک دقیق VocabularyAuditService بر اساس جهت (NORMAL -> es، REVERSE -> fa)، به‌روزرسانی PersianHygieneEngine و PersianLibraryAuditHelper با قوانین سه‌لایه و جایگزینی برچسب‌های باقی‌مانده «واژه» با «کلمه».
- افزودن web/js/domain/persianHygiene.js و web/js/domain/unifiedLibraryAudit.js و اتصال کامل مودال پالایش و ادغام وب به حالت معکوس فارسی (خروجی JSON برای عمومی و اعمال واقعی روی IndexedDB برای شخصی).

## Android 4.5 — 2026-12-25

<!-- android:4.5:fa -->
سطح‌بندی مستقل دشواری کلمات فارسی بدون وابستگی به اسپانیایی، راه‌اندازی پالایش و ادغام ایمن کلمات فارسی داخل برنامه (عمومی و شخصی با تفکیک حوزه و صف بازبینی نیم‌فاصله)، و جایگزینی سراسری «کلمه/کلمات» در اندروید و وب.
<!-- /android -->

<!-- android:4.5:en -->
Add independent Persian difficulty classification (zero Spanish dependency) with unpracticed REVERSE backfill, in-app Persian library hygiene & scope-isolated deduplication audit (ZWNJ manual review & anti-resurrection), and global کلمه/کلمات terminology update across Android and Web.
<!-- /android -->

- PersianDifficultyClassifier و PersianDifficultyLexicons: سطح‌بندی مستقل دشواری و مرحله کلمات فارسی بدون وابستگی به کلمات اسپانیایی، به‌همراه تکمیل کلمات فارسی تمرین‌نشده در SeedImporter، CloudSyncManager، VocabularyRepository و ReviewRepository.
- PersianHygieneEngine و PersianLibraryAuditHelper: پالایش نگارش فارسی، انتقال برچسب‌های توضیحی به یادداشت، ادغام هم‌حوزه کلمات تکراری عمومی/شخصی، حفظ لینک‌های TranslationEntity و بازبینی دستی جفت‌های نیم‌فاصله در VocabularyAuditService.
- جایگزینی سراسری «کلمه/کلمات» در اندروید و وب، رفع خطای تست چندزبانه CI و افزودن آزمون‌های واحد و یکپارچه Room برای طبقه‌بندی و پالایش فارسی.

## Android 4.4 — 2026-12-25

<!-- android:4.4:fa -->
رفع کامل هنگ و انتظار طولانی هنگام شروع مرور دوزبانه در جهت معکوس (فارسی به اسپانیایی) با نمایه‌سازی ترجمه‌ها، حذف بارگذاری تکراری کاتالوگ و یکپارچه‌سازی کوئری‌های وضعیت و کارت‌ها.
<!-- /android -->

<!-- android:4.4:en -->
Fix UI hang and long loading delay when starting bilingual REVERSE (Persian-to-Spanish) review sessions by indexing translations in O(F+T), removing duplicate full-catalog SQLite loads, and batching state/translation queries.
<!-- /android -->

- BilingualReviewEngine.buildReversePromptQueue: pre-index active accessible translations by faId to eliminate O(F*T) scan.
- ReviewRepository: reuse single BilingualCatalogSnapshot across queue build and evaluation, replace 100+ chunked queries with single state reads, and batch getActiveEsForFaBatch calls.
- Added large-scale performance test and Room bilingual REVERSE flashcard/quiz integration test.

## Android 4.3 — 2026-12-24

<!-- android:4.3:fa -->
مرحله پنجم اصلاحات ممیزی: ممیزی کامل ارجاع اسکریپت‌های پوشه scripts (صفر اسکریپت رده A، بدون حذف ناامن)، استخراج مدل‌های ReviewRepository به فایل ReviewRepositoryModels.kt، استخراج خروجی CSV ضدتزریق فرمول به vocabularyCsv.js و استخراج مودال ویرایش پروفایل به profileModal.js.
<!-- /android -->

<!-- android:4.3:en -->
Stage 5 audit remediation: complete scripts/ reference audit (zero Category A files; no unsafe deletions), extract ReviewRepository data models to ReviewRepositoryModels.kt, extract formula-safe CSV export (8-F-97) to web/js/domain/vocabularyCsv.js, and extract profile modal to web/js/ui/profileModal.js.
<!-- /android -->

- استخراج SubmitResult، ReviewFilters و CandidateCountResult به ReviewRepositoryModels.kt.
- استخراج خروجی CSV با محافظ تزریق فرمول (۸-ف-۹۷) به web/js/domain/vocabularyCsv.js و استخراج مودال پروفایل به web/js/ui/profileModal.js.
- ممیزی کامل ۱۶ اسکریپت پوشه scripts (۱۲ رده E فعال، ۴ رده C تاریخی/نگهداری، ۰ رده A قابل حذف).

## Android 4.2 — 2026-12-24

<!-- android:4.2:fa -->
مرحله چهارم اصلاحات ممیزی: یکپارچه‌سازی منطق نمایه و ادغام ایمپورت گروهی وب در batchImportIndex.js (رفع باگ گم‌شدن ادغام اول، حفظ محتوای غیر es/fa و یادداشت در REPLACE و افزودن try/catch)، و تکرارپذیرسازی (hermetic) بیلد اندروید و CI با محدودکردن دریافت بذر زنده به پرچم صریح.
<!-- /android -->

<!-- android:4.2:en -->
Stage 4 audit remediation: unify Web global/personal batch import indexing and merging into batchImportIndex.js (fixing stale duplicate-merge loss, preserving non-es/fa rows and notes on REPLACE, and adding try/catch on personal writes), and make Android Gradle/CI builds hermetic by gating live seed sync behind explicit flags.
<!-- /android -->

- استخراج و اصلاح نمایه ۴سطحی و منطق ادغام ایمپورت گروهی در web/js/domain/batchImportIndex.js (۸-ف-۷۴، ۸-ف-۸۴، ۸-ف-۷۲، ۸-ف-۸۲).
- افزودن try/catch و مدیریت خطای ذخیره‌سازی محلی در ایمپورت گروهی شخصی وب (۸-ف-۸۱).
- محدودسازی اجرای خودکار sync_live_seed.py در build.gradle.kts و .github/workflows/android.yml به درخواست صریح (ACT-02 / YADIN-BUG-002).

## Android 4.1 — 2026-12-24

<!-- android:4.1:fa -->
مرحله سوم اصلاحات ممیزی: حذف فراخوانی‌های منسوخ updateConfiguration در MainActivity برای پایداری زبان و چیدمان RTL/LTR در اندروید ۱۳+، هم‌ترازی پشتیبان وب با userCardStates و محافظ پیشرفت جدیدتر، و حفظ دسته‌بندی‌های فرعی و ردیف‌های غیر es/fa هنگام ویرایش واژه شخصی در وب.
<!-- /android -->

<!-- android:4.1:en -->
Stage 3 audit remediation: remove deprecated resources.updateConfiguration calls in MainActivity for stable Android 13+ locale/RTL handling, add userCardStates and newer-progress guards to Web JSON backups, and preserve secondary categories and non-es/fa content rows when editing Web personal words.
<!-- /android -->

- حذف فراخوانی‌های منسوخ updateConfiguration در MainActivity.kt با حفظ createConfigurationContext و CompositionLocalProvider.
- افزودن پشتیبان‌گیری و بازیابی userCardStates و محافظ جلوگیری از بازنویسی پیشرفت جدیدتر در پشتیبان وب (web/js/domain/backupMerge.js و web/js/main.js).
- حفظ دسته‌بندی‌های فرعی و محتوای غیر از es/fa هنگام ویرایش واژه شخصی در وب (web/js/main.js و web/js/ui/views.js).

## Android 4.0 — 2026-12-24

<!-- android:4.0:fa -->
مرحله دوم اصلاحات ممیزی: حفاظت از پیشرفت در بازیابی پشتیبان واژگان‌محور (پشتیبانی کامل از user_card_state)، ادغام انتقالی واژگان با Union-Find و جلوگیری از باززایش واژه‌های ادغام‌شده، و هم‌ترازی کامل ریشه‌یابی فارسی و امتیازدهی گزینه‌های آزمون میان اندروید و وب.
<!-- /android -->

<!-- android:4.0:en -->
Stage 2 audit remediation: protect progress and v5 user_card_state during vocab-only backup REPLACE restores, switch duplicate partitioning to transitive Union-Find with anti-resurrection redirects across seed/sync, and align idempotent Persian stemming and quiz distractor ranking across Android and Web.
<!-- /android -->

- محافظت از پیشرفت و user_card_state در بازیابی پشتیبان واژگان‌محور (BackupRepository و UserCardStateDao) بدون پاک‌سازی ON DELETE CASCADE.
- ادغام انتقالی واژگان با Union-Find، اصلاح جابه‌جایی زبان در حالت معکوس و ذخیره local_merged_concept_redirects برای جلوگیری از باززایش در SeedImporter، CloudSyncManager و RemoteSeedUpdateRepository.
- یکسان‌سازی idempotent در stemPersian، حذف پردازش تکراری در extractContentTokens/precomputeSemantic، ارجاع BilingualReviewEngine به rankCandidatesByLevel و تقویت یکتایی Fallback 1 در ReviewRepository.

## Android 3.9 — 2026-12-24

<!-- android:3.9:fa -->
رفع آستانه بازنشانی بذر در ادغام‌های محلی (SeedImporter)، حذف کامل fallbackToDestructiveMigration در Room برای صیانت از دیتابیس (D50)، افزودن پنجره ارفاق ۴۵ ثانیه‌ای تلاش مجدد رفرش توکن با refreshAttemptId در سرور، اندروید و وب، و هم‌ترازی تست کاتالوگ پایتون.
<!-- /android -->

<!-- android:3.9:en -->
Removed the 13,300-word forced seed re-import threshold, removed destructive Room migration fallbacks (D50), added a 45s idempotent refresh-retry grace window keyed by refreshAttemptId across backend/Android/Web, and aligned the catalog Python test with live-synced seeds.
<!-- /android -->

- **حذف آستانه اجباری ۱۳۳۰۰ در `SeedImporter.kt` و `RemoteSeedUpdateTest.kt`:** بازنشانی بذر تنها در دیتابیس کاملاً خالی (`totalCount == 0`) یا تغییر نسخه/بازبینی بذر انجام می‌شود تا واژگان ادغام‌شده یا حذف‌شده محلی روی نسخه فعلی دوباره وارد نشوند.
- **حذف `fallbackToDestructiveMigration()` و `fallbackToDestructiveMigrationOnDowngrade()` (`YadinDatabase.kt`):** هم‌ترازی کامل کد پایگاه‌داده با تصمیم D50 برای جلوگیری از پاک‌شدن بی‌صدای پیشرفت یادگیری.
- **تاب‌آوری تمدید توکن در قطعی شبکه (`TokenService.php`، `AuthController.php`، `CloudApiClient.kt`، `web/js/core/api.js`، `tests/run.php`، `tests/api-refresh.test.mjs`):** افزودن `refreshAttemptId` و پنجره ارفاق ۴۵ ثانیه‌ای مشروط به استفاده‌نشدن توکن جایگزین در سرور، حفظ `REFRESH_TOKEN_REUSED` در بازپخش غیرهماهنگ، و جلوگیری از خروج خودکار وب در خطاهای شبکه/۵xx همراه با هم‌خوانی بین‌تب‌ها.
- **اصلاح آزمون `tests/test_v5_step2_catalog.py`:** محدود کردن بررسی دقیق ۴۳ رابطه متقارن معکوس به اسنپ‌شات تاریخی `rev 144` و پشتیبانی ایمن از بذرهای جدید همگام‌سازی‌شده.

## Android 3.8 — 2026-12-24

<!-- android:3.8:fa -->
رفع باگ خواندن کلید reviewMode در پاسخ آماده سرور (/api/v1/ready)، پیش‌فرض شدن حالت دوزبانه در جهت معکوس بدون نیاز به همگام‌سازی اولیه، ترمیم خودکار کاتالوگ فارسی و جدول translations در نصب‌های ارتقایافته، و همگام‌سازی عمومی تنظیمات دوزبانه و فراداده فارسی پیش از ورود به حساب.
<!-- /android -->

<!-- android:3.8:en -->
Fixed /api/v1/ready reviewMode key parsing, enabled bilingual reverse mode by default offline and before sync, added automatic catalog/translation repair for upgraded devices, and enabled public V5 config & Persian metadata sync even when signed out.
<!-- /android -->

- **رفع باگ کلیدی `parseReadyCutover()` (`CloudModels.kt`):** خواندن کلید صحیح `reviewMode` از خروجی `/api/v1/ready` (با پشتیبانی بازگشتی از `bilingualReviewMode` و پیش‌فرض `bilingual`) به‌جای بازگشت اشتباه به `legacy` هنگام همگام‌سازی.
- **پیش‌فرض دوزبانه و ترمیم ارتقای درجا (`VocabularyRepository.kt`، `ReviewRepository.kt`، `SeedImporter.kt`، `MainViewModel.kt`):** پیش‌فرض شدن `BILINGUAL` در زمان نبود تنظیم ذخیره‌شده، اصلاح یک‌باره کلید معیوب `legacy` ثبت‌شده در نسخه `3.6`/`3.7`، و بازسازی غیرمخرب جدول `translations` و مفاهیم فارسی (`repairBilingualCatalogIfNeeded`) در نصب‌هایی که `seedRevision` آن‌ها از پیش به‌روز بوده است.
- **همگام‌سازی عمومی پیکربندی V5 و تست‌های رگرسیون (`CloudSyncManager.kt`، `V5CutoverConfigTest.kt`، `ReviewQueueRoomIntegrationTest.kt`):** اجرای `syncPublicV5ConfigSafely()` برای دریافت پیکربندی V5 و فراداده مستقل فارسی حتی پیش از ورود کاربر و افزودن آزمون‌های رگرسیون پارسر و یکپارچه Room.

## Android 3.7 — 2026-12-23

<!-- android:3.7:fa -->
افزودن تست‌های یکپارچه Room و هم‌ترازی مشترک وب/اندروید، اصلاح پایداری همگام‌سازی مراحل کش، یکپارچه‌سازی کامل مستندات پروژه و فعال‌سازی گارد خودکار تطابق شماره نسخه اندروید.
<!-- /android -->

<!-- android:3.7:en -->
Added in-memory Room integration and cross-platform parity tests, hardened snapshot stage cache repair, consolidated project documentation, and enabled automated Android version synchronization checks.
<!-- /android -->

- **ارتقای نسخه نمایشی به `3.7` همراه با گارد خودکار (`scripts/bump_android_version.py` و `tests/test_android_version_sync.py`):** کنترل اجباری همگامی `android-reference/version-name.txt`، `CHANGELOG.md`، `README.md` و `docs/Yadin-Specification.md` و توقف سریع بیلد CI در صورت تغییر کد `app/src/main/` بدون افزایش شماره نسخه.
- **پوشش اصلاحات پس از `3.6` و پاس شدن کامل تست‌های واحد اندروید:** رفع خطاهای کامپایل و هم‌ترازی قراردادی در `ReviewQueueRoomIntegrationTest.kt` و `Arch01CrossPlatformParityTest.kt`، جداسازی نقش گرامری مدخل سطح بالا جهت رفع تداخل با فیلتر فعل، افزودن `testOptions { unitTests.isIncludeAndroidResources = true }` در `android-reference/app/build.gradle.kts`، اصلاح `BUG-01` در وب و تجمیع مستندات.

## Android 3.6 — 2026-12-23

<!-- android:3.6:fa -->
تکمیل آموزش مستقل فارسی و اسپانیایی (نسخه ۵)، کتابخانه مستقل فارسی با نمایش تمام معادل‌ها، تفکیک کامل آمار کل حساب از آمار جهت فعال، اصلاح روزهای متوالی با نشان خاکستری/نارنجی، و حذف کامل ثبت پاسخ با کشیدن افقی فلش‌کارت در اندروید و وب.
<!-- /android -->

<!-- android:3.6:en -->
Completed independent Persian/Spanish learning support (v5), independent Persian library rows showing all valid Spanish equivalents, strict separation between account-wide and active-direction statistics, unified streak tracking with inactive/active states, and full removal of horizontal flashcard swipe scoring on Android and Web.
<!-- /android -->

- **شمارش و کتابخانه مستقل جهت فعال (`VocabularyRepository.kt`، `ReviewRepository.kt`، `LibraryScreen.kt`، `WordDetailScreen.kt`، `web/js/core/reviewEngine.js`، `web/js/domain/bilingualReview.js`، `web/js/ui/views.js`):**
  - شمارش واحد مدخل یکتای پرسش، وضعیت آماده‌سازی صریح (`catalogPreparing` / `isCatalogReadyForDirection`) به‌جای جایگزینی با عدد اسپانیایی یا صفر ساختگی، نمایش برچسب «نسخه خواندنی دوزبانه» و حفظ خواندنی بودن مدخل‌های فارسی.
  - تجمیع یادداشت (`note`) ترجمه‌های اسپانیایی و نمایش تمام معادل‌های معتبر در آزمون و بازخورد (`combinedAnswerDisplay`).
- **تفکیک آمار کل حساب از آمار جهت یادگیری و اصلاح روزهای متوالی (`ClockAndDayMath.kt`، `DomainModels.kt`، `AdvancedStatistics.kt`، `StatisticsViewModel.kt`، `HomeScreen.kt`، `ProgressScreen.kt`، `web/js/domain/clock.js`، `web/js/main.js`):**
  - نگهداری روزهای متوالی، بهترین رکورد، روزهای فعال و هدف روزانه در سطح کل حساب، و جداسازی دقت، پیشرفت، ماندگاری، لایتنر و «تعداد تمرین‌ها» از «تعداد واژه‌های تمرین‌شده» در جهت فعال با نمایش صریح «بدون سابقه» یا «واژه‌ای موجود نیست».
  - افزودن یکتاسازی تلاش‌ها با شناسه تلاش (`reviewAttemptId`)، محافظ جلوگیری از نشستن نتیجه دیررس جهت قبلی (`latestHydrateSeq` در وب)، و حالت بارگذاری و نشان خاکستری پیش از نخستین پاسخ روز.
- **حذف کشیدن افقی فلش‌کارت و رفع خطای بیلد (`FlashcardScreen.kt`، `ProgressScreen.kt`):**
  - حذف کامل ثبت پاسخ یا جابه‌جایی کارت با کشیدن افقی در اندروید و حفظ لمس عمدی برای برگرداندن کارت و دکمه‌های صریح ارزیابی.
  - افزودن `import`های `ReviewType` و `getReviewTypeIcon` در `ProgressScreen.kt` برای رفع خطای `:app:compileDebugKotlin`.
- **ارتقای درجای پایگاه محلی و مستندات:**
  - حفظ مسیر ارتقای غیرمخرب Room نسخه `1..18` (`MIGRATION_16_17` و `MIGRATION_17_18`)، به‌روزرسانی `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md`، `docs/V5_STEP5_CUTOVER_RUNBOOK.md`، `docs/V5_REMAINING_TASKS.md` و پیوست `docs/MULTILINGUAL_LEARNING_AUDIT.md`.
- **فعال‌سازی امن حالت `bilingual` در استقرار و مدیریت مستقل کاتالوگ فارسی (`FA`):**
  - تغییر خط ۱۷۰ `.github/workflows/deploy.yml` از `shadow` به `V5_BILINGUAL_REVIEW_MODE=bilingual` و `V5_LAZY_CARD_STATE_READS=true` همراه با حفظ کامل `V5_LEGACY_DUAL_WRITE=true` جهت بازگشت آنی و بدون از دست رفتن داده.
  - افزودن API امن مدیریت مستقل کاتالوگ فارسی (`src/Services/PersianCatalogAdminService.php`، `src/Controllers/VocabularyController.php`، `src/App.php` روی `GET`/`PATCH /api/v1/admin/vocabulary/persian`) با فیلتر `UNCLASSIFIED`/مرکب/چندمعادل، پیش‌نمایش `dryRun: true`، تراکنش اتمی، افزایش یک نسخه در `vocabulary_revisions`، ثبت در `vocabulary_changes` و `AuditLogger` بدون کپی هیچ فراداده‌ای از اسپانیایی.
  - افزودن پنل مدیریت مستقل کاتالوگ فارسی در وب (`web/js/ui/adminPersianCatalogCard.js`، `web/js/ui/adminView.js`، `web/js/ui/adminDirectory.js`، `web/js/core/api.js`، `web/js/main.js`) با نمایش تمام معادل‌های اسپانیایی، ویرایش تک‌ردیفی و دسته‌ای و آزمون رگرسیون `tests/test_persian_catalog_admin.py`.
  - رفع نشت بین‌زبانی در `VocabularyQueryService::getChanges()` (فیلتر `c.language_code = :lang` و بررسی زبان `payload_json`)، ذخیره رکورد کامل فارسی در `vocabulary_changes`، محافظت ایمن از `hydrateConcepts()` در برابر `languageCode = null` و `'fa'`، و افزودن فید سبک `GET /api/v1/vocabulary/persian-metadata` متصل به وب (`sync.js`، `bilingualReview.js`، `main.js`) و اندروید (`CloudModels.kt`، `CloudApiClient.kt`، `TranslationDao.kt`، `CloudSyncManager.kt`) تا تغییرات مستقل فارسی مدیر بلافاصله در هر دو کلاینت منعکس شود.
- **مرتب‌سازی و تجمیع کامل مستندات (بدون حذف یا خلاصه‌سازی):**
  - حفظ کامل سه سند اصلی (`README.md`، `CHANGELOG.md` و `docs/Yadin-Specification.md`) و تجمیع بایت‌به‌بایت (تأییدشده با SHA-256) تمام ۱۸ سند متنی فرعی پوشه `docs/` در فایل واحد `docs/YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md` همراه با نمایه جامع وضعیت («انجام شده» در برابر «باقی‌مانده»، «در حال پایش»، «نیازمند تصمیم» و «اختیاری»).
  - اصلاح `BUG-06` در `docs/Yadin-Specification.md` (به‌روزرسانی نسخه طرح Room از `۱۵` به `۱۸` با حفظ اشاره تاریخی)، برچسب‌گذاری صریح وضعیت موارد ۱ تا ۵ فصل ۱۷ و هم‌راستاسازی پیوندهای `README.md`.
  - نگهداری `docs/CONFUSABLE_WORDS_ARCHITECTURE.md` (وابستگی مستقیم `scripts/confusables.py`) و تمامی فایل‌های `.json`، `.csv` و `screenshots/*.jpg` در مسیرهای اصلی برای جلوگیری از شکستن اسکریپت‌ها و آزمون‌ها.
- **رفع خطاهای کامپایل و هم‌ترازی قراردادی تست‌های جدید اندروید (`ReviewQueueRoomIntegrationTest.kt`، `Arch01CrossPlatformParityTest.kt`، `android-reference/app/build.gradle.kts`):**
  - جایگزینی `GrammarRole.PHRASE` با `GrammarRole.EXPRESSION` و `it.isCorrect` با بررسی `q.options[q.correctIndex].conceptId == q.conceptId`، اصلاح تست کمبود گزینه آزمون مطابق قرارداد Spec 6.6 گام ۵ (رد سؤال در کمتر از ۴ مفهوم و بررسی ۴ گزینه متمایز در ۴ مفهوم)، جایگزینی `"el / la alguacil"` با فعل قطعی مرحله ۱۸ (`"tuviera"` در `IMPERFECT_SUBJ_WORDS`)، استفاده از `GrammarRole.fromString(...)` در `Arch01CrossPlatformParityTest.kt` برای نگاشت ایمن `"PHRASE"` در fixture مشترک، و افزودن `testOptions { unitTests.isIncludeAndroidResources = true }` برای Robolectric.

## Multilingual Architecture v5 Stage 2A (Revision 3.4) - رفع نشت رابطه مختلط `112` در دامنه شخصی (`RELATION_SCOPE_PERSONAL`) و هم‌ترازی آزمون ممیزی MariaDB — 2026-12-22

- **رفع خطای `validate-mariadb` در `tests/snapshot-relations-maria.php` (خط `220`) و سخت‌گیرانه‌سازی `buildRelationValidityClause()` (`src/Services/VocabularyQueryService.php`):**
  - در شاخه `RELATION_SCOPE_PERSONAL`، ترکیب شرط `r.owner_user_id = ? OR r.owner_user_id IS NULL` به دو بند جفت‌شده مجزا تبدیل شد: رابطه بدون مالک (`r.owner_user_id IS NULL`) فقط زمانی مجاز است که **هر دو انتها** عمومی (`owner_user_id IS NULL`)، منتشرشده، فعال و حذف‌نشده باشند؛ و هر رابطه‌ای که حداقل یک انتهای شخصی دارد باید دقیقاً متعلق به همان `$ownerUserId` باشد (`r.owner_user_id = ?` و هر انتها یا عمومی معتبر یا متعلق به همان کاربر باشد).
  - رابطه مختلط بدون مالک `112` بدون هیچ حذف فیزیکی از دیتابیس، توسط قرارداد پرس‌وجو رد می‌شود و هیچ رابطه‌ای از کاربر دیگر قابل مشاهده نیست.
- **بازبینی کامل assertionهای پایین‌دست و پوشش چندکاربره (`tests/snapshot-relations-maria.php` و `tests/test_stage2a_multilingual_audit.py`):**
  - حفظ کامل انتظار خط `220` (`[106, 111]`)، افزودن مدخل شخصی `12` و روابط `114` (متعلق به کاربر ۲) و `115` (رابطه نامعتبر بین‌کاربری کاربر ۱ به مدخل کاربر ۲) برای آزمون ایزوله‌سازی چندکاربره و آزمایش هیدراتاسیون مدخل عمومی `1` با `RELATION_SCOPE_PERSONAL`.
  - هم‌ترازی شمارنده‌های بخش `auditGlobalRelationsBreakdown('es')` در `tests/snapshot-relations-maria.php` (خطوط `241` تا `253`) با محاسبه دقیق ردیف `113` (جفت `fa <-> fa` فعال عمومی که `Manifest` قدیمی بدون فیلتر زبان می‌شمرد: `manifestLegacyActiveOnlyCount = 8`، `legacySnapshotMinusManifest = 2`، `relationsWithAnyInvalidEndpoint = 7`، `endpointWrongLanguage = 2`، `distinctInvalidEndpointIdsCount = 6`).
  - افزودن گارد ایستا در `tests/test_stage2a_multilingual_audit.py` و تأیید محلی تمام حالات از طریق شبیه‌ساز دقیق SQLite (`22/22` پایتون و `68/68` وب سبز). مرحله 2B و مهاجرت `023*.sql` همچنان متوقف هستند.

## Multilingual Architecture v5 Stage 2A (Revision 3.3) - قرارداد مشترک و مستقل از زبان روابط، ممیزی علت مغایرت، پوشش کامل خطا و تلاش مجدد کنترل‌شده — 2026-12-21

- **قرارداد مشترک و مستقل از زبان اعتبارسنجی روابط (`src/Services/VocabularyQueryService.php` و `src/Services/PersonalVocabularyService.php`):**
  - تعریف `buildRelationValidityClause()` بدون هاردکد `'es'` (زبان به‌صورت پارامتر ورودی برای استفاده مشترک کاتالوگ `es` و `fa` و جدایی کامل از `translations`) و یکسان‌سازی `getManifest()`، `getGlobalRelations()` و `hydrateConcepts()` روی مالکیت، فعال بودن، انتشار، حذف‌نشدن و زبان هر دو انتهای رابطه با حفظ کامل دو کوئری مستقل + `PDO::PARAM_INT` + `ksort` عددی.
  - اتصال هر ۳ فراخوانی `PersonalVocabularyService::hydrateConcepts()` به `RELATION_SCOPE_PERSONAL` و `$userId` برای جلوگیری از نشت یا افتادن روابط شخصی.
- **ممیزی شمارشی فقط‌خواندنی بدون حذف هیچ داده‌ای (`auditGlobalRelationsBreakdown()`، `GET /api/v1/admin/diagnostics/snapshot/relations-audit`، `database/audits/snapshot_relations_discrepancy_audit.sql`):**
  - افزودن گزارش تفکیکی علل هم‌پوشان (`relationOwnerNotNull`، `endpointMissingRow`، `endpointOwnerNotNull`، `endpointInactive`، `endpointNotPublished`، `endpointSoftDeleted`، `endpointWrongLanguage`)، دکمه «ممیزی علت مغایرت روابط» در پنل مدیریت (`web/js/core/api.js`، `web/js/main.js`، `web/js/ui/adminView.js`) و اسکریپت مستقل SQL قابل اجرا در phpMyAdmin.
- **پوشش کامل ثبت خطا از ورود درخواست تا پاسخ JSON (`SnapshotDiagnosticsLogger.php`، `Router.php`، `App.php`، `VocabularyController.php`، `index.php`):**
  - ساخت پیش‌دستانه لاگر مستقل از DB، اتصال `Router::setUnexpectedErrorHandler()` برای ثبت خطاهای غیرمنتظره میدل‌ور/کانتینر/اتصال PDO روی `/snapshot`، `/changes` و `/relations` (بدون بازکردن اتصال DB جدید در کنترل‌کننده خطا)، گزارش سلامت نوشتن لاگ (`logFileExists`/`logDirWritable` + `error_log`)، عدم ثبت `4xx ApiException` و لایه نهایی `catch (\Throwable)` در `index.php`.
- **تلاش مجدد کنترل‌شده، سازگاری نسخه کاتالوگ و جایگزینی اتمی (`web/js/core/sync.js` و `scripts/verify_snapshot_pagination.py`):**
  - افزودن `isTransientReadError()` و `fetchWithReadRetry()` (حداکثر ۳ تلاش با تأخیر نمایی افزایشی و Jitter فقط روی خطاهای خواندنی موقت؛ بدون تلاش مجدد روی `400/401/403/404/405/409/422`)، مرحله‌بندی کامل در حافظه و حفظ کاتالوگ سالم قبلی در صورت شکست نهایی یا تغییر `revisionNumber` میان دانلود.
  - ارتقای `scripts/verify_snapshot_pagination.py` با تلاش مجدد محدود، کنترل یکسانی `revisionNumber` روی تمام صفحات Snapshot و `/relations`، مقایسه `faContentRowsTotal` با `manifest.translationCount`، بررسی هر دو انتهای رابطه، تقارن دوسویه و برابری دقیق مجموعه شناسه‌های رابطه.
- **آزمون‌ها و CI:** گسترش `tests/snapshot-relations-maria.php` (پوشش `es`/`fa`، ایزوله‌سازی شخصی، `auditGlobalRelationsBreakdown` و `EXPLAIN`)، افزودن `tests/snapshot-resilience.test.mjs` در `.github/workflows/deploy.yml`، به‌روزرسانی `tests/test_stage2a_multilingual_audit.py` و `tests/test_v5_step5_cutover.py` و هم‌ترازی ماک قدیمی `tests/domain-algorithms.test.mjs`. مرحله 2B و مهاجرت `023*.sql` همچنان متوقف هستند.

## Multilingual Architecture v5 Stage 2A (Revision 3.2) - رفع ریشه‌ای خطای حافظه MariaDB `10.6.28` در `hydrateConcepts:select_relations` — 2026-12-21

- **رفع علت اصلی خطای `HTTP 500` زنده (`SQLSTATE[HY000] 5: Out of memory (Needed 4294967264 bytes)` در خط `466`):**
  - جایگزینی کوئری ترکیبی `OR` و `array_merge($ids, $ids)` در `VocabularyQueryService::hydrateConcepts()` (`src/Services/VocabularyQueryService.php`) با **دو کوئری مستقل** (`source_concept_id IN (...)` و `target_concept_id IN (...) AND is_bidirectional = 1`) همراه با بایند صریح `PDO::PARAM_INT` برای جلوگیری از ارسال رشته‌ای شناسه‌های `BIGINT UNSIGNED` تحت `ATTR_EMULATE_PREPARES => false`.
  - حذف `ORDER BY id ASC` از SQL برای جلوگیری از بافر `filesort` در MariaDB `10.6.28`، یکتاسازی بر اساس `id` و مرتب‌سازی قطعی صعودی (`ksort(..., SORT_NUMERIC)`) در PHP با حفظ کامل جهت روابط، اتصال دوسویه و روابط شخصی (بدون تغییر `memory_limit` و بدون حذف یا عبور خاموش از هیچ رابطه/خطایی).
- **تقویت ابزار تشخیصی پنل مدیریت (`probe-relations`):** افزودن `VocabularyQueryService::probeRelationsForCursor()`، `VocabularyController::probeRelations()`، مسیر `POST /api/v1/admin/diagnostics/snapshot/probe-relations` (`src/App.php`) و دکمه «تست دو شاخه روابط» در کارت `snapshotDiagCard` (`web/js/core/api.js`، `web/js/main.js`، `web/js/ui/adminView.js`) با نمایش وضعیت، زمان، شمار ردیف‌ها، `EXPLAIN`، نوع ستون‌ها و متغیرهای غیرحساس MariaDB.
- **آزمون‌های رگرسیون و CI:** افزودن `tests/snapshot-relations-maria.php` (اجرا روی MariaDB `10.6` با `ATTR_EMULATE_PREPARES => false` در `.github/workflows/deploy.yml`)، به‌روزرسانی `tests/test_v5_step5_cutover.py` و افزودن آزمون رگرسیون ایستا در `tests/test_stage2a_multilingual_audit.py`.
- **مستندات (`docs/V5_MULTILINGUAL_STAGE2A_REPORT.md` §۱۱ و `docs/V5_REMAINING_TASKS.md` §۷):** ثبت کامل تحلیل ساختار/ایندکس `concept_relations`، علت عددی `2^32 - 32` (`0xFFFFFFE0`) و چک‌لیست تأیید پس از استقرار (`scripts/verify_snapshot_pagination.py`). مرحله 2B و مهاجرت `023*.sql` همچنان متوقف هستند.

## Multilingual Architecture v5 Stage 2A (Revision 3.1) - تفکیک اعتبار پیوند ترجمه از `target_language` و پاک‌سازی `.env.example` — 2026-12-21

- **رفع خطای واقعی `validate-mariadb` (`database/audits/stage2a_pre_migration_readonly_audit.sql`):** افزودن `structurally_valid_target_count` (مستقل از `target_lang_is_valid`)، هم‌ترازی شاخه `NORMAL` در `raw_tr_target_count` با `cb.src_lang = 'es'` و محاسبه `had_invalid_tr_targets` از `cl.raw_tr_target_count > cl.structurally_valid_target_count` تا `invalid_target_language_rows` و `rows_with_filtered_invalid_links` کاملاً مستقل بمانند.
- **راستی‌آزمایی جامع هر ۶ بخش ممیزی (`tests/stage2a-sql-audit-maria.php` و `tests/test_stage2a_multilingual_audit.py`):** حفظ مقدار صحیح `1:REVERSE rows_with_filtered_invalid_links = 1`، افزودن assertionهای `1:NORMAL rows_with_filtered_invalid_links = 0` و `2:REVERSE`، جمع‌زدن امن `baselineKinds` و اجرای آزمایش محلی روی داده هم‌ارز برای تطبیق تک‌تک assertionهای ۶ بخش.
- **تنظیمات اختیاری `SnapshotDiagnosticsLogger` (`.env.example`):** کامنت‌کردن `SNAPSHOT_DIAGNOSTICS_ENABLED` و `SNAPSHOT_DIAGNOSTICS_MAX_ENTRIES` همراه با پیش‌فرض‌های داخلی معتبر (`true` و `100`) تا بدون ورود دستی کار کنند.
- **راستی‌آزمایی محلی:** `test_stage2a_multilingual_audit.py` و `test_v5_step5_cutover.py` (**`20/20` موفق**). مرحله 2B و مهاجرت `023*.sql` همچنان متوقف هستند.

## Multilingual Architecture v5 Stage 2A (Revision 3) - ابزار تشخیصی cPanel، اصلاح SQL و سررسید، ارزیابی `v3_fresh_draft` و CI MariaDB — 2026-12-21

- **محور ۱ — ابزار تشخیصی کنترل‌شده Snapshot برای cPanel و آزمون صفحه‌بندی کامل (`src/Support/SnapshotDiagnosticsLogger.php`، `src/Http/Request.php`، `src/Http/Router.php`، `src/Services/VocabularyQueryService.php`، `src/Controllers/VocabularyController.php`، `src/App.php`، `web/js/`، `scripts/verify_snapshot_pagination.py`):**
  - افزودن لاگر حلقوی امن و قابل خاموش‌سازی (`SNAPSHOT_DIAGNOSTICS_ENABLED`، سقف `10..250` ورودی و `256 KiB`، سانسور PII و حفاظت `.htaccess`) همراه با ردیابی مرحله/شناسه در `hydrateConcepts()` بدون حذف یا عبور خاموش از هیچ مدخلی.
  - افزودن ۳ مسیر احرازهویت‌شده مدیر (`/api/v1/admin/diagnostics/snapshot`، `/probe`، `DELETE`) و کارت فارسی `snapshotDiagCard` در پنل مدیریت وب (تست سریع `cursor=0|1|5000` بدون نیاز به SSH یا لاگ PHP) به‌همراه اسکریپت `scripts/verify_snapshot_pagination.py` برای بررسی کامل صفحه‌بندی از ابتدا تا انتها.
- **محور ۲ — اصلاح مستقل `target_language` و پیوندهای FA/ES در ممیزی SQL (`database/audits/stage2a_pre_migration_readonly_audit.sql`):**
  - حذف `valid_fa_count = 1` سخت‌کدشده و دورزدن `OR`، اعتبارسنجی مستقل `valid_es_to_fa_count` و `fa_has_valid_es` در CTE `eligible_reverse_cards`، کنترل `target_language` در بخش‌های ۲ تا ۵ و افزودن ستون `future_due_rows_preserved`.
- **محور ۳ — حفظ تاریخ‌های آینده در `CONFIRMATION_REVIEW` (`scripts/stage2a_migration_audit.py` و `docs/V5_STAGE2A_MIGRATION_SIMULATION.json`):**
  - جایگزینی `min(reference_day, earliest_due)` با حفظ تاریخ معتبر آینده (`FUTURE_DUE_PRESERVED`، `immediateForcedDueApplied = false`) و افزودن `queueAdmissionPolicy` برای جلوگیری از فشار بر صف روزانه.
- **محور ۴ — ارزیابی مستقل جدید فارسی `v3_fresh_draft` (`scripts/evaluate_persian_stage2a.py` و `docs/V5_STAGE2A_PERSIAN_EVALUATION.md`):**
  - جایگزینی بنچمارک نسخه ۲ با ۴۸ نمونه جدید بدون هم‌پوشانی با `STAGE_LEXICONS` و نسخه ۲ (`PENDING_REAL_HUMAN_REVIEW`، بدون ادعای اعتبارسنجی انسانی قطعی)، تفکیک `CLEAN_STANDALONE` (`17/173` = `9.83%`) از `AMBIGUOUS_COMPOUND_HOLD` (`455`) و گزارش دقیق معیارها در آستانه `0.55` (`12/48` پوشش، `0/12` دقیق، `3/12` `±۱` مرحله، `7/12` در بازه، `FP=0`، `FN=18`).
- **محور ۵ — آزمون اجرایی MariaDB 10.6 و CI (`tests/stage2a-sql-audit-maria.php` و `.github/workflows/deploy.yml`):**
  - افزودن آزمون واقعی دیتابیس موقت MariaDB برای ممیزی فقط‌خواندنی و اتصال `test_stage2a_multilingual_audit.py`، `py_compile`، `tests/bilingual-review.test.mjs` و `tests/stage2a-sql-audit-maria.php` به GitHub Actions.
- **راستی‌آزمایی محلی:** `tests/test_stage2a_multilingual_audit.py` (**`12/12`**)، ۸ مجموعه پایه پایتون (**`42` موفق، `1` skip**)، `domain-algorithms.test.mjs` (**`62/62`**)، `bilingual-review.test.mjs` (**`12/12`**)، `node --check` و `py_compile` سبز؛ `php -l` و `stage2a-sql-audit-maria.php` پس از انتقال در GitHub Actions اجرا می‌شوند. مهاجرت `023*.sql` و مرحله 2B همچنان متوقف هستند.

## Multilingual Architecture v5 Stage 2A (Revision 2) - اصلاحات ۷گانه بازبینی مستقل — 2026-12-21

- **اصلاح ممیزی SQL فقط‌خواندنی (`database/audits/stage2a_pre_migration_readonly_audit.sql`):** حذف شمارش خام `COUNT(DISTINCT tr.fa_id)` و جایگزینی با شمارش روی مفاهیم معتبر (`fa_from_es.id`/`es_from_fa.id`) با کنترل کامل مالکیت (`owner_scope_key`)، `active=1`، `status='published'`، `deleted_at IS NULL`، زبان دقیق، تفکیک `ALREADY_FA_KEYED_REVERSE` از `LEGACY_ES_KEYED_REVERSE` و محاسبه بار کاری `CONFIRMATION_REVIEW`.
- **اصلاح شبیه‌ساز مهاجرت و سیاست مرور تأییدی (`scripts/stage2a_migration_audit.py` و `docs/V5_STAGE2A_MIGRATION_SIMULATION.json`):** حذف `or True`، افزودن آزمون منفی واقعی جلوگیری از نشت بین‌جهتی، حذف فرمول‌های تقریبی FSRS/SM-2 (مستندسازی کمبود `algorithm_version`/`desired_retention`/`fsrs_rating` در `003`) و جایگزینی تنزل خودکار محافظه‌کارانه با سیاست غیرمخرب `CONFIRMATION_REVIEW` (`permanentAutoDowngradesApplied = 0`, `learnedRowsProtectedFromAutoDowngrade = 3`).
- **لایه مستقل پالایش فارسی پیش از طبقه‌بندی (`scripts/persian_preprocessing_stage2a.py`):** حذف `868` رکورد نویز (`SPANISH_PROSE_OR_LATIN: 831`, `SQL_FRAGMENT: 25`, `GRAMMAR_META_EXPLANATION: 12`) و `48` تکرار دقیق از `1,560` رکورد خام، جداسازی امن برچسب‌های کوتاه پرانتزی، نگهداری `455` مورد مرکب/مبهم و گزارش `6` خوشه نیم‌فاصله بدون ادغام یا شکستن خودکار.
- **ارزیابی غیرچرخه‌ای و مقایسه آستانه‌ها (`scripts/persian_classifier_stage2a.py`، `scripts/evaluate_persian_stage2a.py` و `docs/V5_STAGE2A_PERSIAN_EVALUATION.md`):** جداسازی `rule_score` خام غیرکالیبره‌شده (`calibrated_probability = null`)، حذف ۱۶ مورد هم‌پوشان با `STAGE_LEXICONS` (`628` واقعی خارج از واژه‌نامه: `48` طبقه‌بندی‌شده، `580` `UNCLASSIFIED`)، مقایسه ۵ آستانه `0.35..0.75` روی بنچمارک مستقل `48`آیتمی و رفع باگ `ezafe_estimate >= 4` که جملات ۵کلمه‌ای را به مرحله ۱۳ می‌برد.
- **ایزوله‌سازی خطای زنده `/vocabulary/snapshot` (`HTTP 500`):** با آزمون دودویی روی `cursor` و `sinceRevision` اثبات شد خطا دقیقاً درون `VocabularyQueryService::hydrateConcepts()` رخ می‌دهد (`correlationId: 27538979-9d59-47ca-90ac-b8e6b00b8447`, `02855643-c061-41ab-89ca-e63ddc6bfeb3`).
- **راستی‌آزمایی:** `tests/test_stage2a_multilingual_audit.py` (**`9/9`**)، ۸ مجموعه پایه پایتون (**`42` موفق، `1` skip**) و پایه وب (**`62/62`**). صفر تغییر در کد تولیدی، `021`/`022` یا دیتابیس عملیاتی؛ `023*.sql` ساخته نشده است.

## Multilingual Architecture v5 Stage 2A - ممیزی فقط‌خواندنی پیش از مهاجرت، شبیه‌سازی آشتی سوابق و طبقه‌بند مستقل فارسی — 2026-12-21

- **اسکریپت SQL فقط‌خواندنی MariaDB و شبیه‌ساز آشتی (`database/audits/stage2a_pre_migration_readonly_audit.sql` و `scripts/stage2a_migration_audit.py`):**
  - تهیه ممیزی ۵بخش کاملاً Read-Only (`SET SESSION TRANSACTION READ ONLY;`) برای تفکیک `1-to-1`، `N-to-1`، `1-to-N`، `ZERO_TARGET`، چهار دسته آشتی (`MAPPED_EXACT`، `MAPPED_CONSERVATIVE`، `AMBIGUOUS_COMPOUND`، `UNRESOLVED`)، سوابق تکراری، برخوردهای `REVERSE`، افت احتمالی سطح لایتنر و جابه‌جایی سررسید به تفکیک کاربر و جهت.
  - اجرای شبیه‌سازی چهارکاربره (`docs/V5_STAGE2A_MIGRATION_SIMULATION.json`): `22` ردیف ورودی (`MAPPED_EXACT: 9`, `MAPPED_CONSERVATIVE: 8`, `AMBIGUOUS_COMPOUND: 2`, `UNRESOLVED: 3`) با حفظ قانون بقا، `0` انتقال بین‌جهتی، `0` ترکیب مصنوعی FSRS/SM-2، `0` حذف/تکثیر سابقه مبهم، `2` تلاش تکراری یکتاسازی‌شده، `1` گروه بازپخش کامل و `3` گروه شبیه‌سازی محافظه‌کارانه (`4` افت سطح شامل `3` تنزل `LEARNED` و `4` جابه‌جایی سررسید).
- **طبقه‌بند مستقل ۲۰مرحله‌ای و سختی پایه فارسی (`scripts/persian_classifier_stage2a.py` و `scripts/evaluate_persian_stage2a.py`):**
  - پیاده‌سازی موتور مستقل از اسپانیایی با ۱۰ معیار فارسی‌محور، تفکیک کامل مرحله از سختی، عدم تعادل‌سازی مصنوعی مراحل، خروجی صریح `UNCLASSIFIED` زیر آستانه اطمینان `0.55` و استثنا کردن قیدهای تنوین‌دار روزمره (`لطفاً`، `حتماً`، `واقعاً` و...) از ثبت رسمی `WRITTEN_FORMAL`.
  - تولید `docs/V5_STAGE2A_PERSIAN_EVALUATION.md` و `docs/V5_STAGE2A_PERSIAN_SAMPLES.json` روی `2,016` مدخل (`1,315` طبقه‌بندی‌شده، `701` `UNCLASSIFIED` و `>= 30` نمونه برای هر مرحله ۱ تا ۲۰ و `UNCLASSIFIED`).
- **مستندات و محدودیت محیطی (`docs/V5_MULTILINGUAL_STAGE2A_REPORT.md` و `docs/V5_REMAINING_TASKS.md`):**
  - ثبت گزارش کامل 2A، تفکیک مرحله ۲ به `2A` و `2B` (بدون ایجاد `023*.sql` و بدون تغییر کد تولیدی یا دیتابیس زنده)، و ثبت خطای زنده `HTTP 500` روی `/api/v1/vocabulary/snapshot` (`correlationId: ab54264c-13dc-413f-a0a7-28196c37c015`).
- **راستی‌آزمایی:** افزودن و عبور `tests/test_stage2a_multilingual_audit.py` (`7/7` موفق)؛ حفظ خط مبنای وب (`62/62` موفق) و پایتون (`42` موفق، `1` رد مشروط نبود بذر محلی).

## Multilingual Architecture v5 Stage 1 - ممیزی قابلیت‌های فارسی، آزمون‌های قرمز پذیرش و هم‌راستاسازی اسناد — 2026-12-21

- **ایجاد مجموعه آزمون‌های قرمز پذیرش و اولویت جهت مقابل (`tests/multilingual-priority-and-acceptance.test.mjs` و `tests/test_multilingual_audit.py`):**
  - پوشش تمام سناریوهای پذیرش حداقلی (`Minimal 1..8`)، ۷ سناریوی اولویت سه‌باکتی جهت مقابل (`Priority 1..7`)، قرارداد `(promptLanguage, targetLanguage)`، نمایش چندمعنایی آزمون، باگ شمارش داشبورد و گارد کاتالوگ خالی در وب (`17` آزمون: `5` موفق، `12` شکست عینی).
  - پوشش قراردادهای P0/P1 سرور/SQL/اندروید (`022` در برابر `(user_id, prompt_entry_id, target_language)`، `SyncService.php`، فیلتر تک‌زبان `es`، `NOW() -> UTC_TIMESTAMP()`، و باگ‌های `BilingualReviewEngine.kt` / `LearningEligibilityQueryBuilder.kt` / `ReviewRepository.kt` / `LibraryScreen.kt`) به‌همراه آزمون بقا برای آشتی سوابق (`6` آزمون: `1` موفق، `5` شکست عینی).
- **ماتریس هم‌ترازی آموزشی فارسی و گزارش مرحله ۱ (`docs/V5_MULTILINGUAL_STAGE1_REPORT.md`):**
  - استخراج فهرست ۹بخشی قابلیت‌های آموزشی اسپانیایی و طراحی معادل مستقل فارسی (پاک‌سازی نگارشی، تحلیلگر ساخت‌واژی/نیم‌فاصله/اضافه/فعل مرکب، برنامه ۲۰مرحله‌ای + `UNCLASSIFIED`، ممیزی سختی پایه، فیلتر/فراداده چنددسته، روابط واژگانی، گزینه‌سازی متقارن آزمون، و زمان‌بندی/آمار/کتابخانه)، طرح اولویت سه‌باکتی دوطرفه و بسته بازبینی مشترک پیش از مرحله ۲ (مهاجرت `023+` و آشتی `022`).
- **هم‌راستاسازی اسناد مرجع (`docs/Yadin-Specification.md`، `docs/yadin-db-new-architecture-proposal.md`، `docs/V5_STEP1_AUDIT_AND_CONTRACT.md`، `docs/V5_REMAINING_TASKS.md`):**
  - جایگزینی قاعده قدیمی وابستگی مرحله فارسی به اسپانیایی و کلید `(concept_id, direction)` با استقلال آموزشی فارسی، کلید `(user_id, prompt_entry_id, target_language)` و اولویت سه‌باکتی دوطرفه، با حفظ کامل اسناد تاریخی گام‌های ۲ تا ۵.
- **راستی‌آزمایی خط مبنا پیش از تغییرات کد تولیدی:** `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs` (`62/62` سبز)؛ `python3 -m unittest` روی ۸ مجموعه پایه پایتون (`42` موفق، `1` رد مشروط نبود `vocabulary_seed.json`).

## Architecture v5 Stage 1 (`shadow`) - فعال‌سازی حالت سایه‌ای روی سرور و وب + تجمیع فهرست باگ‌ها — 2026-12-21

- **فعال‌سازی استقرار سرور روی `shadow` (`.github/workflows/deploy.yml`):**
  - افزودن `V5_BILINGUAL_REVIEW_MODE=shadow`، `V5_LAZY_CARD_STATE_READS=false` و `V5_LEGACY_DUAL_WRITE=true` به `.env` تولیدی در فرآیند استقرار خودکار، با حفظ پیش‌فرض ایمن `legacy` در کد پایه (`V5CutoverConfig.php`).
- **اتصال کلاینت وب به وضعیت `v5Cutover` سرور و پایش مقایسه سایه‌ای (`web/js/`):**
  - افزودن `api.ready()` در `web/js/core/api.js` و تابع `resolveEffectiveV5CutoverMode()` در `web/js/core/reviewEngine.js` برای دریافت خودکار حالت `shadow` از `/api/v1/ready` زمانی که کاربر تنظیم دستی دیگری انتخاب نکرده باشد.
  - جمع‌آوری شمارنده‌های مقایسه سایه‌ای (`questionsChecked`، `v5AvailableCount`، `multiEquivalentCount`، `v5FallbackCount`) در `web/js/main.js` و `web/js/ui/reviewViews.js` هنگام ساخت سؤالات چهارگزینه‌ای و نمایش وضعیت زنده نسخه ۵ در کارت گزارش حجم پنل مدیر (`web/js/ui/adminView.js`).
- **تجمیع باگ‌ها و به‌روزرسانی مستندات (`docs/V5_REMAINING_TASKS.md` و `docs/V5_STEP5_CUTOVER_RUNBOOK.md`):**
  - ثبت باگ اختلاف ساعت MariaDB (`NOW()` به‌جای `UTC_TIMESTAMP()` در `StorageDiagnosticsService.php` و `DatabaseMaintenanceService.php`)، هم‌ترازی اندروید با `/api/v1/ready` و سایر موارد تعویق‌افتاده در بخش ۶ فایل `docs/V5_REMAINING_TASKS.md` برای حل یکجا پس از بررسی `shadow`.
  - اضافه کردن ۳ باگ جدید کشف‌شده در تست‌های زنده مرور سایه‌ای به بخش ۶ سند باگ‌ها: (۱) عدم تجمیع چندمعنایی در گزینه‌های آزمون ۴گزینه‌ای، (۲) منطق و نمایش کتابخانه در جهت معکوس (`REVERSE`) در وب و هم‌ترازی باگ پرچم/متن در `WordItemCard` اندروید، و (۳) عدم تطابق شمارش تعداد کلمات در جهت معکوس در داشبورد و پیش‌نمایش مرور.
- **راستی‌آزمایی:** افزودن تست‌های واحد `resolveEffectiveV5CutoverMode` در `tests/bilingual-review.test.mjs` و بررسی پیکربندی در `tests/test_v5_step5_cutover.py`؛ عبور کامل آزمون‌های وب (`62/62`)، بررسی نحو جاوااسکریپت (`node --check`) و آزمون‌های پایتون (`42` موفق و `1` رد مشروط نبود بذر محلی).

## Web Admin & Docs - شفاف‌سازی خطای وضعیت مهاجرت، تصحیح کوئری‌های پیش‌پرواز و ثبت تاییدیه سرور زنده — 2026-12-21

- **شفاف‌سازی خطاهای بررسی و اجرای مهاجرت در پنل وب (`web/js/main.js` و `web/js/ui/adminView.js`):**
  - افزودن وضعیت‌های `adminMigrationStatusKnown` و `adminMigrationError` تا در صورت خطای `GET /api/v1/admin/setup/status` دیگر عبارت گمراه‌کننده «مهاجرت معوقی گزارش نشده است.» نمایش داده نشود و دکمه «بررسی مجدد وضعیت» همراه با متن دقیق خطا ارائه گردد.
  - در `adminApplyMigrations()`: در صورت وقفه زمانی یا قطع پاسخ درخواست (Proxy Timeout)، وضعیت سرور بلافاصله از `/api/v1/admin/setup/status` دوباره بررسی می‌شود تا اگر مهاجرت‌ها در پس‌زمینه تکمیل شده باشند، به‌صورت شفاف تایید شوند و در غیر این صورت خطا قابل مشاهده باقی بماند.
- **اصلاح مستندات و هم‌ترازی با داده‌های سرور زنده (`docs/V5_STEP5_CUTOVER_RUNBOOK.md` و `docs/V5_REMAINING_TASKS.md`):**
  - تصحیح نام جدول‌ها و ستون‌ها در کوئری‌های پیش‌پرواز (`schema_migrations.version`، `user_learning_states`، `user_difficulty_states`، `catalog_ambiguity_audit.audit_kind`، `user_review_sessions` و `user_card_state.direction`).
  - ثبت نتایج تاییدشده سرور زنده (`migrations: up_to_date`، `concepts: 38,140`، `translations: 29,260`، `catalog_id_mappings: 28,774`، `catalog_ambiguity_audit: 487`، `user_card_state: 5,551`، `reviewedDifference: 0`)، تیک زدن تکمیل ۰۲۱/۰۲۲ و افزودن یادآوری پاک‌سازی توکن‌های منقضی و فضای آزاد InnoDB پیش از ورود به مرحله `shadow`، همراه با حفظ کامل checksum فایل `021` روی سرور.
- **راستی‌آزمایی:** بررسی نحو تمام فایل‌های جاوااسکریپت وب (`node --check`)، عبور آزمون‌های وب (`61/61`) و آزمون‌های پایتون (`42` موفق و `1` رد مشروط نبود بذر محلی).

## Backend & Database - رفع خطای ۵۰۰ در اجرای مهاجرت ۰۲۱ و ارتقای مدیریت خطای ادمین — 2026-12-20

- **سازگاری DDL مایگریشن ۰۲۱ با MariaDB (`database/migrations/021_bilingual_concepts_and_translations.sql`):**
  - تفکیک دستور اول `ALTER TABLE concepts`: افزودن ابتدا ستون‌های پایه (`owner_scope_key`، `language_code` و `full_text`)، پر کردن داده‌های متنی از ردیف‌های محتوا، و سپس اضافه کردن ستون محاسباتی `active_unique_hash` در دستور مجزای `ALTER TABLE`. این کار محدودیت پایگاه داده MariaDB ۱۰.۶+ (`ERROR 1054 Unknown column 'language_code' in field list`) ناشی از ارجاع هم‌زمان یک ستون محاسباتی به ستون‌های جدید همان دستور را به‌طور کامل برطرف کرد.
- **ارتقای مدیریت خطای اجرای مایگریشن‌ها در پنل ادمین (`src/Controllers/AdminUsersController.php`):**
  - گسترش گرفتن خطاها از `\RuntimeException` به `\Throwable` در متد `applyMigrations()` همراه با ثبت دقیق گزارش در سرور (`error_log`) و بازگرداندن پاسخ ساختاریافته ۴۰۹ (`MIGRATION_FAILED`)، تا در صورت هرگونه خطای دیتابیس پیام دقیق به مدیر نمایش یابد و از صدور خطای کور ۵۰۰ سرور جلوگیری شود.
- **راستی‌آزمایی:**
  - عبور آزمون‌های `tests/test_v5_step2_catalog.py` و کل آزمون‌های پایتون (`43/43`) و جاوااسکریپت (`61/61`).

## Backend & CI Audit - رفع خطای روابط متقارن در `tests/run.php` و ۵ اصلاح مرتبط نسخه ۵ — 2026-12-20

- **رفع خطای بیلد گیتهاب (`tests/run.php`):** تطبیق assertion آزمون `Published global relation appears in /api/v1/vocabulary/relations` با ترتیب استانداردشده روابط متقارن (`source_concept_id < target_concept_id` و `isBidirectional: true`) برای رابطه `ANTONYM` بین `$globalNewId` و `$globalTargetId`.
- **تکمیل رفتار روابط متقارن (`src/Services/VocabularyPublisherService.php` و `src/Services/VocabularyQueryService.php`):**
  - در `replaceGlobalOutgoingRelations()`: تفکیک حذف روابط جهت‌دار (`source_concept_id`) از روابط متقارن (هر دو سر `source_concept_id` و `target_concept_id`) و جلوگیری از خودارجاعی.
  - در هیدراتاسیون دسته‌ای `VocabularyQueryService`: خواندن روابط دوطرفه روی هر دو سر (`source_concept_id` و `target_concept_id` با `is_bidirectional = 1`) و اتصال آن‌ها به هر دو مفهوم در پاسخ `/snapshot` و `/changes`.
- **ایمن‌سازی مهاجرت ۰۲۱ و آینه SQLite (`database/migrations/021_bilingual_concepts_and_translations.sql` و `tests/TestDatabase.php`):**
  - جایگزینی جابه‌جایی مبتنی بر متغیرهای نشست (`@tmp_id`، `@tmp_pub`) در مهاجرت `021` با خوداتصال اتمیک روی زیرکوئری مشتق.
  - تبدیل `concept_relations.owner_scope_key` در `tests/TestDatabase.php` به ستون محاسباتی `GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED` هم‌تراز با مهاجرت `005`.
- **اصلاح قرارداد لاگ همگام‌سازی `user_card_state` (`src/Services/SyncService.php`):** افزودن کامل فیلدهای SM-2/FSRS و شمارنده‌های `totalReviews`/`totalCorrect`/`lapses` به `sync_change_log` در `applyUserCardState()`، استفاده از `$effectiveVh` و ثبت رکورد واقعی دیتابیس (بدون بازنویسی با تلاش قدیمی‌تر).
- **راستی‌آزمایی:** افزودن تست رگرسیون در `tests/test_v5_step5_cutover.py` و عبور کامل آزمون‌های پایتون (`43/43`) و بررسی ساختاری فایل‌های PHP/SQL تغییریافته. (اجرای واقعی `php tests/run.php` به دلیل نبود `php` CLI در کانتینر در GitHub Actions تأیید خواهد شد.)

## Architecture v5 - صف معکوس یکتای فارسی و همگام‌سازی دوسویه `user_card_state` — 2026-12-20

- **صف معکوس یکتاسازی‌شده (`REVERSE`) در حالت `bilingual`:**
  - **وب (`web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js`):** افزودن `buildReverseFaPromptPool(...)` برای ساخت صف یکتای مفاهیم فعال `fa` مرتب‌شده بر اساس `(priorityStage, id)` و فعال‌سازی آن در `buildReviewSession()` فقط در حالت `direction === 'REVERSE'` و `v5CutoverMode === 'bilingual'` (خروجی شامل `promptLanguage: 'fa'` و `deduplicatedReverseQueue: true`).
  - **اندروید (`TranslationDao.kt`، `BilingualReviewEngine.kt` و `ReviewRepository.kt`):** افزودن `getAllActiveTranslations()`، `buildReversePromptQueue(...)` و `loadDeduplicatedReversePromptQueue(...)` با ترکیب صریح `getConceptsByLanguage("es")` و `getConceptsByLanguage("fa")` (بدون اتکا به `getAllConcepts()` که فقط `es` را برمی‌گرداند).
- **همگام‌سازی دوسویه Push/Pull برای `user_card_state`:**
  - **وب (`web/js/core/db.js`، `web/js/core/sync.js`، `web/js/core/reviewEngine.js` و `web/js/main.js`):** ارتقای `DB_VERSION = 4` با استور کاربری `userCardStates`، ادغام عملیات `user_card_state` در صف آفلاین، تعیین اولویت ارسال (`8`) و پیاده‌سازی آشتی Pull/Push در `_applyPulledChange()` با قاعده `lastAttemptAt`/`lastDeviceId`، حفظ یکنواخت `hasReachedVeryHard` و بیشینه شمارنده‌های تجمعی، و بازیابی `state.userCardStateMap` از IndexedDB.
  - **اندروید (`SyncPayloadBuilder.kt`، `SyncOutboxRecorder.kt`، `ReviewRepository.kt` و `CloudSyncManager.kt`):** افزودن `ENTITY_USER_CARD_STATE = "user_card_state"` (اولویت `10`، `ENTITY_ACHIEVEMENT` به `11`)، `userCardStatePayload(...)`، `recordUserCardState(...)` با ادغام صف، ثبت مشروط در `ReviewRepository` صرفاً در حالت `BILINGUAL` با `lazyCardStateReads = true`، و آشتی کشش در `CloudSyncManager` (شامل تبدیل نوع `change.version.toLong()` در `maxOf`).
- **راستی‌آزمایی و مستندات (`docs/V5_STEP5_CUTOVER_RUNBOOK.md` و `docs/V5_REMAINING_TASKS.md`):**
  - ایجاد چک‌لیست یکپارچه موارد باقیمانده (`docs/V5_REMAINING_TASKS.md`) شامل اقدامات سرور زنده، پایش ۱۴ تا ۳۰ روزه، تست روی دستگاه واقعی، `5` جفت نیم‌فاصله، `487` مدخل ترکیبی و دو مورد تعویق‌افتاده، با لینک‌دهی در `docs/V5_STEP5_CUTOVER_RUNBOOK.md` و `README.md`.
  - به‌روزرسانی آزمون‌های `tests/test_v5_step5_cutover.py`، `tests/bilingual-review.test.mjs` (تطبیق آزمون گام ۵ با صف معکوس یکتای فارسی و افزودن آزمون‌های گام ۶) و `V5CutoverConfigTest.kt`.
  - پایتون: `42/42` موفق؛ وب: `61/61` موفق؛ اندروید: `193/193` موفق در `26` مجموعه (۰ خطا، ۰ ناموفق). (`tests/run.php` و کوئری‌های پیش‌پرواز روی MariaDB زنده به دلیل نبود `php`/MariaDB در کانتینر اجرا نشدند.)

## Architecture v5 Step 5 - تعویض مسیر کنترل‌شده و برگشت‌پذیر — 2026-12-20

- **بک‌اند (`src/Support/V5CutoverConfig.php`، `src/App.php`، `src/Services/SyncService.php` و `.env.example`):**
  - افزودن کلیدهای محیطی برگشت‌پذیر با پیش‌فرض ایمن (`V5_BILINGUAL_REVIEW_MODE=legacy`، `V5_LAZY_CARD_STATE_READS=false`، `V5_LEGACY_DUAL_WRITE=true`، `V5_N_TO_ONE_RULE=conservative`، `V5_MONITORING_WINDOW_DAYS=30`).
  - افزودن بخش غیرحساس `v5Cutover` به `/api/v1/ready` و متدهای `getCutoverStatus()` و `readUserCardStateMap()` در `SyncService` بدون حذف یا تغییر هیچ جدول قدیمی.
- **وب (`web/js/core/reviewEngine.js`):**
  - افزودن کلیدهای تعویض مسیر به `DEFAULT_SETTINGS`/`mergeSettings()` و تابع `resolveReviewCutoverMode()`.
  - اتصال برگشت‌پذیر `buildQuizQuestion()` به `buildBilingualQuizQuestion()` در حالت‌های `shadow` و `bilingual` و حفظ نوشتن دوگانه در `recordReviewAnswer()` همراه با برگرداندن آبجکت تنبل `userCardState` (ارسال همگام‌سازی `user_card_state` تا فعال‌سازی صریح `v5EnqueueUserCardStateSync` خاموش می‌ماند).
- **اندروید (`V5CutoverConfig.kt`، `SettingsRepository.kt`، `BilingualReviewEngine.kt` و `ReviewRepository.kt`):**
  - افزودن `BilingualReviewCutoverMode` و `V5CutoverConfig` با پیش‌فرض ایمن، متدهای تنظیم در `SettingsRepository`، دروازه `resolveQuizWithCutover()` در `BilingualReviewEngine` و `resolveV5CutoverConfig()` در `ReviewRepository`.
- **اتصال واقعی لایه جلسه و رابط کاربری (وب و اندروید):**
  - وب (`web/js/main.js`، `web/js/ui/reviewViews.js` و `web/js/core/reviewEngine.js`): ساخت تنبل و کش‌شده `state.bilingualCatalog` فقط در حالت‌های `shadow`/`bilingual`، ذخیره `state.userCardStateMap` هنگام ثبت پاسخ، ارسال خودکار `v5CutoverMode`/`bilingualCatalog`/`currentUserId` در `startSession` و `renderQuizBody`، و نگاشت خودکار `promptId` از شناسه اسپانیایی به فارسی در جهت `REVERSE`.
  - اندروید (`ReviewRepository.kt`): اتصال `generateQuizQuestions` به `resolveV5CutoverConfig()` و `TranslationDao` در حالت‌های `SHADOW` و `BILINGUAL` برای مسدودسازی فرامرحله‌ای همه معادل‌های معتبر (به‌ویژه `es <-> fa <-> es` در جهت معکوس) بدون هیچ کوئری اضافی در حالت `LEGACY`.
- **مستندات و راستی‌آزمایی (`docs/V5_STEP5_CUTOVER_RUNBOOK.md`):**
  - افزودن تست‌های `tests/test_v5_step5_cutover.py` (شامل بررسی اتصال واقعی فایل‌های UI/Repository)، تست‌های گام ۵ در `tests/bilingual-review.test.mjs` و `V5CutoverConfigTest.kt`.
  - پایتون: `41/41` موفق؛ وب: `59/59` موفق؛ اندروید: `192/192` موفق در `26` مجموعه. (`tests/run.php` و کوئری‌های پیش‌پرواز روی MariaDB زنده به دلیل نبود `php`/MariaDB در کانتینر باید پیش از تغییر حالت به `shadow`/`bilingual` روی سرور واقعی اجرا شوند.)

## Architecture v5 Step 4 - انتقال آزمایشی، مقایسه سایه‌ای و آزمون بازگشت — 2026-12-20

- **اسکریپت و متریک‌های واقعی مقایسه سایه‌ای (`scripts/run_v5_step4_shadow_trial.py` -> `docs/V5_STEP4_SHADOW_METRICS.json`):**
  - مقایسه کامل مسیر قدیمی و جدید روی بذر واقعی نسخه `144`: جهت عادی `13,457` vs `13,457`، جهت معکوس `13,457` کارت `es` vs **`25,037`** مدخل مستقل `fa` (`2,866` مدخل مشترک با بیشینه `14` معادل برای `فوق‌العاده` و `487` مدخل ترکیبی علامت‌گذاری‌شده).
  - اندازه‌گیری حجم واقعی SQLite دوگانه (`32.36 MB` -> `64.02 MB` با حفظ کامل جداول قدیمی برای بازگشت امن و **`0`** ردیف `user_card_state` روی بذر دست‌نخورده در برابر `53,828` ردیف پیش‌ساخته قدیمی) و زمان پاسخ کوئری‌ها (صدک ۹۵ جهت معکوس `0.0619 ms` و حذف فرامرحله‌ای `0.0643 ms`).
  - آزمون وقفه میانی و بازگشت (`midMigrationCrashRolledBackCleanly = true`)، تکرارپذیری کامل (`idempotentExactMatch = true`)، استانداردسازی تمام `43` رابطه متقارن معکوس، و شبیه‌سازی تطبیق `1->1`، `N->1` محافظه‌کارانه، `1->N` مبهم و رد تلاش آفلاین تکراری.
- **مستندات و راستی‌آزمایی (`docs/V5_STEP4_SHADOW_REPORT.md`):**
  - افزودن `tests/test_v5_step4_shadow.py` و عبور کامل آزمون‌های پایتون (`35/35`)؛ آزمون‌های وب (`55/55`) و اندروید (`189/189`) از گام ۳ دست‌نخورده و سبز هستند. اجرای زنده روی MariaDB و `tests/run.php` به دلیل نبود `php`/MariaDB در کانتینر انجام نشد.

## Architecture v5 Step 3 - مرور دوزبانه (گزینه A) و وضعیت تنبل `user_card_state` — 2026-12-20

- **بک‌اند (`022_user_card_state_v5.sql` و `SyncService.php`):**
  - افزودن مهاجرت افزایشی و تکرارپذیر `022_user_card_state_v5.sql` و آینه SQLite در `tests/TestDatabase.php` برای جدول `user_card_state` با کلید `(user_id, concept_id, direction)`، شمارنده‌های تجمعی، شاخص `rev` و بازپرکردن تنبل فقط برای کارت‌های تمرین‌شده/تغییریافته (بدون ستون‌های منسوخ `monthly_wrong_count` و `has_path_failure`).
  - نگهداری دوگانه در `SyncService.php` (`applyLearningState`، `applyDifficultyState` و `applyReviewHistory`) و افزودن پشتیبانی مستقیم از `user_card_state` در `push()` با کنترل تعارض زمانی و `device_id`.
- **وب (`web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js`):**
  - ایجاد ماژول مرور دوزبانه `bilingualReview.js` شامل شاخص دوسویه `es <-> fa`، پرسش معکوس بر پایه شناسه فارسی یکتا، حذف فرامرحله‌ای گزینه‌های انحرافی، بازگشت به فلش‌کارت در کمتر از ۳ گزینه انحرافی معتبر، ارزیابی گزینه A و به‌روزرسانی تنبل `user_card_state` با جلوگیری از تکرار `attemptId`.
  - اصلاح `buildQuizQuestion` در `reviewEngine.js` (با پارامتر اختیاری `buildOptions`) تا تمام معادل‌های `answerList` و `extraValidAnswers` از گزینه‌های انحرافی حذف شوند.
- **اندروید (Room `v17 -> v18` و `BilingualReviewEngine.kt`):**
  - افزودن `UserCardStateEntity`، `UserCardStateDao` و `MIGRATION_17_18` غیراخلال‌گر در `YadinDatabase.kt` (هم‌تراز با `YadinDatabase_Impl.java`).
  - افزودن `BilingualReviewEngine.kt` هم‌قرارداد با وب و نوشتن دوگانه تنبل در `ReviewRepository.kt`.
- **راستی‌آزمایی (`docs/V5_STEP3_REVIEW_REPORT.md`):**
  - پایتون: `34/34` موفق؛ وب: `55/55` موفق؛ اندروید: `189/189` موفق در ۲۵ مجموعه (شامل `BilingualReviewEngineTest` و `MigrationTest` برای `MIGRATION_17_18`)؛ اجرای زنده `tests/run.php` به دلیل نبود `php` در کانتینر انجام نشد.

## Architecture v5 Step 2 - کاتالوگ دوزبانه (`concepts` + `translations`) و مهاجرت غیراخلال‌گر — 2026-12-20

- **مهاجرت سرور (`021`) و قرارداد شناسه قطعی (`docs/V5_STEP2_CATALOG_REPORT.md`):**
  - افزودن مهاجرت تکرارپذیر `database/migrations/021_bilingual_concepts_and_translations.sql` با ستون‌های `owner_scope_key`، `language_code`، `full_text` (`utf8mb4_bin`)، `active_unique_hash`، جدول `translations` (بدون ستون وضعیت یادگیری)، جدول‌های ممیزی `catalog_id_mappings` و `catalog_ambiguity_audit`، یکتاسازی دقیق دودویی مفاهیم فارسی، حفظ `75` یادداشت در `translations.note` و استانداردسازی `43` رابطه متقارن معکوس.
  - هم‌ترازسازی `tests/TestDatabase.php` با اسکیمای `021`، افزودن `Uuid::bilingualConceptId`/`translationId` و `BilingualCatalogHelper.php`، و به‌روزرسانی سرویس‌های `VocabularyQueryService`، `VocabularyPublisherService`، `AdminVocabularyDraftService`، `StorageDiagnosticsService`، `SeedImportService`، `PersonalVocabularyService` و `SyncService`.
- **ارتقای اندروید Room (`v16 -> v17`) و نگهداری دوگانه:**
  - افزودن `languageCode`/`fullText` به `ConceptEntity`، ایندکس `[targetConceptId, relationType]` به `ConceptRelationEntity`، جدول‌های `TranslationEntity` و `CatalogMigrationAuditEntity`، `TranslationDao` و ابزار `BilingualCatalogSupport.kt`.
  - فیلتر کردن `languageCode = 'es'` در `ConceptDao`، `LearningDao`، `LearningEligibilityQueryBuilder` و `FocusConceptDao` و حفظ جستجوی پیوندهای ترجمه در `searchConcepts`/`searchConceptsFiltered`.
  - پیاده‌سازی `MIGRATION_16_17` غیراخلال‌گر در `YadinDatabase.kt` (هم‌تراز با `YadinDatabase_Impl.java`) و نگهداری دوگانه در `SeedImporter`، `CloudSyncManager`، `RemoteSeedUpdateRepository`، `VocabularyRepository`، `BackupRepository` و `VocabularyAuditService`.
- **گزارش ممیزی ابهام (`scripts/generate_catalog_ambiguity_report.py` -> `docs/V5_STEP2_AMBIGUITY_AUDIT.json`):**
  - تأیید ارقام بذر نسخه `144`: `13,457` مفهوم `es`، `25,037` مفهوم `fa` یکتا (`-4,146` تکراری دقیق)، `29,183` پیوند فعال `translations`، `2,866` متن مشترک، `75` یادداشت حفظ‌شده، `5` جفت نیم‌فاصله ادغام‌نشده، `487` ردیف ترکیبی شکافته‌نشده و `43` رابطه متقارن معکوس.
- **راستی‌آزمایی:**
  - پایتون (`python3 -m unittest discover -s tests -v`): `29/29` موفق؛ وب (`node --test tests/domain-algorithms.test.mjs`): `50/50` موفق؛ اندروید (`:app:testDebugUnitTest`): `185/185` موفق در ۲۴ مجموعه (شامل `MigrationTest` بازطراحی‌شده با JUnit 4 خالص + Proxy)؛ اجرای زنده `tests/run.php` به دلیل نبود `php` در کانتینر انجام نشد.

## Architecture v5 Step 1 - ممیزی کامل، قرارداد داده و آزمون‌های پذیرش — 2026-12-20

- **ممیزی فنی و تجربی کاتالوگ و کد (`docs/V5_STEP1_AUDIT_AND_CONTRACT.md`):**
  - بررسی آخرین وضعیت اسکیما و لایه‌ها: سرور (`001` تا `020`)، Room اندروید (`version = 16` با نیاز به ارتقا به `17` و اصلاح کوئری‌های `INNER JOIN learning_states` و پیش‌ساخت ردیف‌ها در `SeedImporter`/`CloudSyncManager`) و IndexedDB وب (`DB_VERSION = 3`)؛ تأیید نبود کامل ستون‌های کنارگذاشته‌شده `monthly_wrong_count` و `has_path_failure` در سراسر کد.
  - اندازه‌گیری تجربی بذر همگام‌سازی‌شده نسخه `144` (`13,457` مفهوم `es`، `42,640` ردیف `contents`، `17,586` رابطه): ادغام دقیق دودویی `29,183` ردیف فارسی به `25,037` مفهوم یکتا (`-4,146` ردیف تکراری / `14.2%`)، شناسایی `2,866` متن فارسی مشترک بین چند واژه اسپانیایی، `75` یادداشت اختصاصی متصل به `fa` (جهت حفظ در `translations.note`)، `5` جفت `fa` صرفاً متفاوت در نیم‌فاصله (`ZWNJ`)، `487` ردیف فارسی حاوی جداکننده (`244 WORD`، `130 PHRASE`، `113 SENTENCE`) و `43` رابطه متقارن دارای `source > target` جهت استانداردسازی؛ همراه با بسته کوئری‌های آماده فقط‌خواندنی MariaDB برای داده‌های زنده کاربران.
  - تدوین کامل **قرارداد داده** برای گام‌های ۲ تا ۵ روی جداول `concepts` (دوزبانه با کلید یکتای دودویی)، `translations` (پیوند دوسویه بدون وضعیت یادگیری)، `concept_relations` (استانداردسازی متقارن)، `user_card_state` (تنبل و ادغام‌شده) و قواعد گزینه A / آزمون چندگزینه‌ای / مهاجرت محافظه‌کارانه.
- **مجموعه آزمون‌های پذیرش بخش ۵٫۲ (`tests/test_v5_acceptance.py`):**
  - پیاده‌سازی و اجرای کامل هر ۱۳ سناریوی پذیرش بخش ۵٫۲ روی اسکیمای مرجع SQLite و موتور قراردادی نسخه ۵.
- **راستی‌آزمایی خط مبنا پیش از تغییرات رفتار زنده:**
  - اندروید (`:app:testDebugUnitTest`): `183/183` موفق؛ وب (`node --test tests/domain-algorithms.test.mjs`): `50/50` موفق؛ پایتون (`python3 -m unittest discover -s tests -v`): `25/25` موفق (۱۲ قبلی + ۱۳ پذیرش v5)؛ محیط اجرای `php` در کانتینر موجود نیست.

## Web Admin - رفع خطای شمارش واژگان دوفرمی مذکر و مؤنث در کالیبراسیون سطح سختی — 2026-12-20

- **اصلاح شمارشگر واژه برای فرم‌های دارای `/` (`web/js/domain/vocabularyDifficultyAudit.js`):**
  - اصلاح `countSpanishWords` برای محاسبهٔ بیشینهٔ طول بخش‌های جداشده با `/` به‌جای جمع‌زدن هم‌زمان هر دو فرم مذکر و مؤنث (رفع ارتقای اشتباه واژگان دوکلمه‌ایِ گسترش‌یافته در مهاجرت `020` مانند `El gimnasta / la gimnasta`، `el militar / la militar` و `El estudiante / la estudiante` به «متوسط» با علت `D62_MULTIWORD`)، همراه با حفظ صحیح واحدهای دارای اسلش مانند `km/h` و `m/s`.
  - افزودن فرم‌های گسترش‌یافتهٔ `el pariente / la pariente` و `el familiar / la familiar` به `FALSE_FRIENDS_HARD` برای حفظ پوشش شبه‌دوست‌ها.
- **راستی‌آزمایی (`tests/domain-algorithms.test.mjs`):**
  - افزودن تست‌های رگرسیون برای واژگان دوجنسیتی، جملات کوتاه دوفرمی، عبارات واقعی ۴ کلمه به بالا و جملات حاوی `km/h` و عبور کامل تست‌های دامنه (`node --test tests/domain-algorithms.test.mjs`).

## Android - بهینه‌سازی سرعت شروع مرور و حذف قفل ترد اصلی — 2026-12-20

- **حذف اجرای هم‌زمان روی ترد رابط کاربری و کوچک‌سازی تراکنش دیتابیس (`ReviewRepository.kt`، `ReviewViewModel.kt`):**
  - انتقال کامل `evaluateCandidateAvailability` و بخش‌های خواندنی و مرتب‌سازی `createFilteredSession` به `Dispatchers.IO` (و اجرای حلقهٔ دسته‌بندی پویا در `Dispatchers.Default`).
  - محدود کردن `runInTransaction` در `createFilteredSession` صرفاً به پاک‌سازی نشست‌های ناتمام قبلی (`abandonOrphanActiveSessions`) و درج نشست و آیتم‌های انتخاب‌شده، به‌جای قفل کردن طولانی‌مدت SQLite در زمان واکشی و دسته‌بندی بیش از ۱۳ هزار واژه.
  - لغو `countJob` در حال اجرا هنگام فراخوانی `startFilteredSession` در `ReviewViewModel` تا شمارش فیلتر صفحهٔ تنظیمات با شروع نشست مرور تداخل ایجاد نکند.
- **بهینه‌سازی کوئری‌ها و ذخیرهٔ یک‌بارهٔ مراحل (`ConceptDao.kt`، `LearningEligibilityQueryBuilder.kt`، `ReviewRepository.kt`):**
  - حذف `SELECT DISTINCT` اضافه در `LearningEligibilityQueryBuilder.buildFilteredCandidateMetasSpec` (با اتکا به ایندکس یکتای `(conceptId, direction)` در `learning_states` و `difficulty_states`) برای جلوگیری از ساخت Temp B-Tree در SQLite.
  - استفاده از واکشی دسته‌ای مسطح (`getConceptsByIds`، `getContentsForConceptsByLanguage`، `getDifficultyStatesForConcepts`، و `getCategoriesForConcepts` فقط برای واژگان فاقد `categoryId`) در `resolveDynamicStageMap` روی دیتابیس Room همراه با حفظ مسیر جایگزین `getClassificationMetaByIds` (با `LEFT JOIN difficulty_states` به‌جای زیرکوئری همبسته) برای تست‌ها؛ و ذخیرهٔ درجا (`UPDATE ... WHERE scope = 'global' AND priorityStage IS NULL`) در یک تراکنش تا مرورهای بعدی نیازی به طبقه‌بندی مجدد نداشته باشند.
- **شتاب‌دهی `StageClassifier` و کش درونی (`StageClassifier.kt`، `StageClassifierLexicons.kt`):**
  - نمایه‌سازی واژه‌نامه‌های عبارتی (`TECH_DRIVING_INDEX`، `TECH_MEDICAL_INDEX`، `PROVERBS_INDEX`، `COLLOCATIONS_16_INDEX`، `IDIOMS_17_INDEX`، `SUBJ_TRIGGERS_INDEX`، `COMPLEX_REL_INDEX`) بر اساس کلمهٔ لنگر، حذف ساخت مکرر `Set` و `Regex`، توکنایز تک‌گذری، بهینه‌سازی `isSpanishInfinitive` و افزودن کش `ConcurrentHashMap` محدود به ۲۰ هزار مدخل.
- **راستی‌آزمایی (`ReviewQueueLogicTest.kt`):**
  - افزودن تست بررسی انطباق مراحل و کش برای واژه‌نامه‌های نمایه‌شده در `StageClassifier` و اجرای کامل `./gradlew :app:testDebugUnitTest` روی اپ اندروید (۱۸۳ تست در ۲۴ مجموعه، بدون خطا).

## Backend CI - اصلاح تست مراحل ۲۰گانه و حفظ `priority_stage` هنگام ویرایش — 2026-12-19

- **هم‌ترازسازی قفل‌شدهٔ checksum مهاجرت ۰۱۸ (`src/Services/AdminSetupService.php`):**
  - افزودن `reconcileHardenedMigration018Checksum()` برای هم‌ترازسازی خودکار checksum مهاجرت `018_vocabulary_split_and_cleanup.sql` روی دیتابیس‌های MySQL/MariaDB فقط در صورتی که `rev_split_018` قبلاً ثبت شده باشد و فایل روی دیسک دقیقاً با هش نسخهٔ سخت‌سازی‌شده (`800dd36115b2e1e4a0f502c51923e0e7da86dcafdf39c55ed5ddedcba2a44e56`) برابر باشد (همراه با تکمیل `status = 'archived'` و `deleted_at` مدخل `aca38c3c-f6e3-4845-a48d-40b35ebbf2b2` در صورت اجرای نسخهٔ اولیه) تا نگهبان امنیتی `MigrationRunner` دست‌نخورده بماند و مهاجرت‌های `019` و `020` اجرا شوند.
- **اصلاح آزمون `tests/run.php` (تست `Priority stage`):**
  - جایگزینی توابع کمکی تعریف‌نشده (`makeApp`، `seedUser`، `loginUser`، `bearer`) با الگوی استاندارد ایزولهٔ `TestDatabase::createPdo()` و `App::createRouter(...)` و مقداردهی توکن اختصاصی `ADMIN_BOOTSTRAP_TOKEN` داخل خود تست (رفع خطای `403` ناشی از مقدار قدیمی متغیر بیرونی).
  - اصلاح `->statusCode` به `->status()`، اصلاح کد وضعیت `publish` از `200` به `201`، انتقال پارامترهای `snapshot` به آرگومان `$query` به‌جای قرار دادن در `$path` و اصلاح نقش کاربری از `'user'` به `'member'`.
  - افزودن پوشش کامل برای اعتبارسنجی مقادیر نامعتبر (`21`، `0`، `1.5`، `true`)، مسیر `/api/v1/vocabulary/changes`، حفظ `priority_stage` هنگام ویرایش بدون ارسال فیلد، جایگزینی صریح آن و اطمینان از `NULL` ماندن ستون `priority_stage` برای واژگان شخصی.
- **اصلاح حفظ `priority_stage` در سرویس‌های سرور (`src/Services/VocabularyPublisherService.php`، `src/Services/SeedImportService.php`):**
  - در `VocabularyPublisherService` و `AdminVocabularyDraftService`، حذف فراخوانی زودهنگام `StageClassifier::classify(...)` از `validateConceptPayload()` و محاسبهٔ مرحلهٔ مؤثر فقط در زمان درج یا به‌روزرسانی تا ویرایش یک مفهوم عمومی موجود بدون ارسال `priorityStage` باعث بازنویسی مقدار تأیید‌شدهٔ قبلی نشود (و فقط مفاهیم جدید یا دارای `NULL` طبقه‌بندی خودکار شوند).
  - در `SeedImportService`، افزودن کنترل دقیق عدد صحیح (`1..20` با رد مقادیر اعشاری) و حفظ مقدار فعلی `priority_stage` در به‌روزرسانی‌هایی که seed مقدار جدید ارائه نکرده است.
- **بهبود دقت `src/Support/StageClassifier.php`:**
  - جایگزینی `strlen($stripped)` با `mb_strlen($stripped, 'UTF-8')` برای محاسبهٔ صحیح طول واژه‌های اسپانیایی دارای کاراکترهای لهجه‌دار.
- **رفع ریشه‌ای هشدار اشتباه «فرم ذخیره‌نشده دارید» در پنل مدیریت (`web/js/ui/adminDirectory.js`، `web/js/ui/adminView.js`، `tests/domain-algorithms.test.mjs`):**
  - جایگزینی `dirty = new Set()` کور (روی رویداد `input`) در تب‌های پنل مدیریت و مودال «ویرایش کاربر» با مقایسهٔ واقعی مقدار فعلی کنترل‌ها نسبت به وضعیت اولیه (`snapshotFormValues` / `isFormDirty`)؛ نادیده‌گرفتن بازگشت به مقدار اولیه، رویدادهای غیرکاربری (`isTrusted === false`) و فیلدهای پرشدهٔ خودکار مرورگر (`:autofill` / `:-webkit-autofill`)؛ و بازنشانی وضعیت پس از `reset`.
  - افزودن `autocomplete="off"` روی فرم «افزودن کاربر جدید» (`createUserForm`) و مودال ویرایش کاربر و `autocomplete="new-password"` روی فیلد رمز عبور تا مدیر رمز مرورگر به‌صورت ناخواسته فرم مخفی را پر نکند.
  - افزودن آزمون واحد در `tests/domain-algorithms.test.mjs` برای پوشش بازگشت مقدار، چک‌باکس، `select` و `autofill` دست‌نخورده.

## 020 - یکدست‌سازی ۴۰۰ مدخل مذکر و مؤنث کوتاه‌شده به فرم کامل دارای فاصله — 2026-12-19

- **مهاجرت دیتابیس (`database/migrations/020_expand_abbreviated_gender_forms.sql`):**
  - گسترش **۴۰۰** مدخل عمومی فعال دارای شکل کوتاه‌شدهٔ مذکر و مؤنث به فرم کامل دارای فاصله (مانند `robado/a` ← `robado / robada`، `El/La conserje` ← `El conserje / la conserje`، `irlandés/a` ← `irlandés / irlandesa` و `doscientos/as` ← `doscientos / doscientas`)؛ شامل ۳۰۵ مورد `o/a`، ۳ مورد `os/as`، ۶ مورد `és/a`/`or/a`، ۴۸ مورد `el/la <اسم>`، ۳۷ مورد `el / la <اسم>` و `Internet (el / la internet)`.
  - شناسه‌ها، `priority_stage`، ترجمه‌های فارسی، یادداشت‌ها، روابط و جداول پیشرفت کاربران کاملاً دست‌نخورده می‌مانند؛ مدخل مستقل `El / la`، `Un / una` و ۶ عبارت سرعت `km/h` مستثنی هستند. اجرای دوباره بی‌اثر است و تغییرات با نسخهٔ انتشار `rev_gender_format_020` برای همگام‌سازی خودکار وب و اندروید ثبت می‌شوند.
- **هم‌ترازی کاتالوگ، پالایش و آزمون‌ها:**
  - به‌روزرسانی `docs/learning-priority/priority-matches-20-stages.csv` (صفر برخورد و صفر فرم کوتاه باقی‌مانده).
  - جلوگیری از تولید مجدد فرم کوتاه `El/La` و `o/a` در `TextUtilities.kt` (`expandAbbreviatedGenderSlash`) و `spanishMorphology.js` (`selectPreferredSpanishHeadword`)؛ افزودن `"el mañana / la mañana"` در واژه‌نامه‌های مرحلهٔ اول `classify_20_stages.py`، `StageClassifierLexicons.kt` و `stageClassifier.js`.
  - افزودن آزمون `test_migration_020_expands_all_abbreviated_gender_forms` در `tests/test_classification.py` و به‌روزرسانی `docs/Yadin-Specification.md`.

## Android 3.5 — 2026-12-19

<!-- android:3.5:fa -->
داده‌محور کردن مراحل ۲۰گانهٔ یادگیری در دیتابیس و همگام‌سازی (`priority_stage` / `priorityStage`)، حذف فهرست‌های ثابت UUID از زمان اجرای وب و اندروید، و پیاده‌سازی کامل قوانین انتخاب مرور ۷۰/۳۰، تعادل انباشت و جهت معکوس مطابق سند طراحی مرور.
<!-- /android -->

<!-- android:3.5:en -->
Moved the 20-stage learning progression into a database-backed column (`priority_stage` / `priorityStage`), removed hardcoded runtime UUID catalogs from Web and Android, and implemented the approved 70/30 priority split, backlog balancing, and reverse-direction selection rules.
<!-- /android -->

- **مهاجرت دیتابیس و سرور (`database/migrations/019_priority_stage_column.sql`، `src/Support/StageClassifier.php`، `src/Services/`):**
  - افزودن ستون قابل‌تهی `priority_stage TINYINT UNSIGNED NULL DEFAULT NULL` همراه با ایندکس `idx_concepts_priority_stage` در `concepts` (مقادیر `1..20` برای ۱۳٬۴۶۵ واژهٔ عمومی فعال شامل ۳۲ مدخل مهاجرت ۰۱۸ و `NULL` برای واژگان شخصی).
  - افزودن پشتیبانی خواندن/نوشتن و طبقه‌بندی خودکار جایگزین در `VocabularyQueryService`، `VocabularyPublisherService`، `SeedImportService`، `PersonalVocabularyService` و `scripts/sync_live_seed.py`.
- **ذخیره‌سازی غیرمخرب اندروید (`YadinDatabase.kt` نسخه ۱۶، `ConceptEntity.kt`، `SeedImporter.kt`، `CloudSyncManager.kt`، `BackupRepository.kt`):**
  - افزودن مهاجرت غیرمخرب `MIGRATION_15_16` (`ALTER TABLE concepts ADD COLUMN priorityStage INTEGER DEFAULT NULL` و ایندکس)، همگام‌سازی ابری و بکاپ/بازیابی فیلد `priorityStage` بدون `INSERT OR REPLACE` روی `concepts`.
  - حذف فهرست‌های ثابت اجرایی از `PriorityPilot.kt` و `web/js/domain/priorityPilot.js`؛ حفظ `historicalGlobalIds` صرفاً برای مهاجرت قدیمی `14->15` و پشتیبان‌های قدیمی.
- **موتور انتخاب صف مرور (`ReviewRepository.kt`، `LearningEligibilityQueryBuilder.kt`، `LearningDao.kt`، `web/js/core/reviewEngine.js`، `web/js/core/sync.js`):**
  - محاسبهٔ `userStage = min(20, max(1, totalUnlockedMedals + 1))` با شمارش همهٔ ۵ شاخهٔ دستاورد (۲۰ مدال).
  - اجرای تقسیم ۷۰/۳۰ (قابل‌پیکربندی)، اولویت قدیمی‌ترین معوقه (`nextReviewDay` صعودی)، تضمین حداقل `MIN_FRESH_ON_BACKLOG = 1` کارت تازه هنگام انباشت، تکمیل مرحله‌به‌مرحله از مراحل پیوستهٔ بعدی در صورت تمام شدن کارت‌های تازه، جای‌گیری واژگان شخصی در سطح `userStage`، و اجرای همین اولویت‌بندی درون هر سه لایهٔ جهت معکوس.
  - حفظ ترتیب مرحله و معوقه بدون سقف `userStage` هنگام فعال بودن فیلترهای کاربر یا حالت‌های `WEEKLY` / `MONTHLY` / `LEARNED`.
  - افزودن نشانگر `global_priority_stage_rev` در همگام‌سازی وب جهت به‌روزرسانی یک‌بارهٔ مفاهیم عمومی کش‌شدهٔ فاقد `priorityStage`.
- **به‌روزرسانی مستندات و آزمون‌ها:**
  - به‌روزرسانی `docs/REVIEW_SELECTION_SYSTEM.md`، `docs/Yadin-Specification.md`، تست‌های وب (`tests/domain-algorithms.test.mjs`) و تست‌های واحد اندروید (`ReviewQueueLogicTest.kt`، `ReviewRepositoryQueueTest.kt`).

## Android 3.4 — 2026-12-19

<!-- android:3.4:fa -->
یکپارچه‌سازی کامل شرط‌های سررسید و انتخاب صف مرور در یک سازندهٔ واحد SQL، حذف توابع و تست‌های غیرفعال جهت معکوس و جایگزینی آن‌ها با آزمون‌های واقعی ساخت صف، و هم‌ترازسازی بخش ۶٫۵ سند مشخصات با پیاده‌سازی اندروید و وب.
<!-- /android -->

<!-- android:3.4:en -->
Consolidated due-eligibility and queue-filtering SQL into a single canonical builder, removed unused reverse-tier test-only helpers in favor of real queue/count parity tests, and aligned Section 6.5 of the specification with actual Android and Web behavior.
<!-- /android -->

- **منبع واحد شرط‌های SQL (`LearningEligibilityQueryBuilder.kt`، `LearningDao.kt`):**
  - حذف ۵ نسخهٔ تکراری شرط‌های سررسید و فیلترها از متدهای `@Query` در `LearningDao` و تجمیع شمارنده‌های `Flow` و کوئری‌های کاندید/شمارش (`getFilteredCandidateConceptIds`، `getFilteredCandidateConceptIdsByOppositeTier`، `countFilteredCandidates`، `getFilteredDifficultyBreakdown`، `getFilteredCandidateMetas`) روی `LearningEligibilityQueryBuilder` با استفاده از `@RawQuery` در Room همراه با محافظت صریح از لیست‌های خالی در عملگرهای `IN (...)`.
- **پاک‌سازی کدهای غیرفعال و ارتقای آزمون‌ها (`ReviewRepository.kt`، `ReviewQueueLogicTest.kt`، `ReviewRepositoryQueueTest.kt`):**
  - حذف توابع بدون کاربرد `resolveOppositeProgressTier` و `selectPrioritizedInterleavedTiers` از `ReviewRepository` و حذف ۵ تست وابسته به آن‌ها از `ReviewQueueLogicTest`؛ افزودن تست‌های رفتاری مستقیم روی `ReviewRepository.createFilteredSession` و `evaluateCandidateAvailability` (جهت معکوس سه‌لایه، آبشار ۲۰ مرحله‌ای، دسته‌بند پویا و محدودیت نسخهٔ پایه) و هم‌خوانی خروجی `LearningEligibilityQueryBuilder`.
- **به‌روزرسانی مستندات فنی (`docs/Yadin-Specification.md`):**
  - هم‌ترازسازی کامل بخش `6.5` با فصل `15` و کد واقعی (`maxCards = 20`، قواعد `SM2` / `FSRS` / `RANDOM` / `LEARNED` / `freePracticeFocus`، اولویت جهت معکوس، هم‌جواری `+2` مرحله‌ای و محدودیت پایه).

## Android 3.3 and Web — 2026-12-19

<!-- android:3.3:fa -->
همگام‌سازی کامل جدول ۲۰ مرحله‌ای مسیر یادگیری با مهاجرت‌های ۰۱۷ و ۰۱۸ (۱۳٬۴۶۵ واژه فعال) و افزودن طبقه‌بندی خودکار پویا در لحظه اجرا برای جای‌گیری خودکار واژگان عمومی جدید در مراحل ۱ تا ۲۰.
<!-- /android -->

<!-- android:3.3:en -->
Synced the 20-stage learning progression catalog with migrations 017 and 018 (13,465 active concepts) and added dynamic runtime stage classification so newly added global vocabulary automatically maps to Stages 1–20.
<!-- /android -->

- **همگام‌سازی جدول ۲۰ مرحله‌ای (`docs/learning-priority/priority-matches-20-stages.csv`، `scripts/rebuild_priority_snapshot.py`، `web/js/domain/priorityPilot.js`، `PriorityPilot.kt`):**
  - حذف ۲۶ شناسهٔ بایگانی‌شده در مهاجرت‌های `017` و `018` از جدول مراحل فعال همراه با نگهداری آن‌ها در `PriorityPilot.historicalGlobalIds` (`YadinDatabase` و `BackupRepository` جهت حفظ اعتبار ردیابی تاریخچهٔ قبلی).
  - به‌روزرسانی متن ۴۹ مدخل ویرایش‌شده و دسته‌بندی ۳۲ مدخل جدید ساخته‌شده در مهاجرت `018_vocabulary_split_and_cleanup.sql` و تثبیت جدول مرجع روی **۱۳٬۴۶۵** مفهوم فعال.
- **موتور طبقه‌بندی پویا در وب و اندروید (`web/js/domain/stageClassifier.js`، `StageClassifierLexicons.kt`، `StageClassifier.kt`، `ConceptDao.kt`، `ReviewRepository.kt`، `subscriptionEntitlement.js`، `reviewEngine.js`):**
  - پیاده‌سازی هم‌تراز قواعد اسپانیایی‌محور `scripts/classify_20_stages.py` در وب و اندروید تا هر مدخل عمومی جدیدِ اضافه‌شده به دیتابیس که هنوز در جدول ایستا ثبت نشده باشد، به‌صورت خودکار در یکی از مراحل ۱ تا ۲۰ برای اولویت آبشاری صف مرور، هم‌جواری `+2` مرحله‌ای مرور مرتبط و کنترل دسترسی نسخهٔ پایه قرار گیرد (با مستثنی‌کردن کامل واژگان شخصی `personal`).

## Android 3.2 and Web — 2026-12-18

<!-- android:3.2:fa -->
بهینه‌سازی برچسب تنظیمات مرور کلمات مرتبط به «اولویت با مرور کلمات مرتبط پشت سر هم»، رفع خطای تایید تغییر تب در پنل مدیریت، و ارتقای نسخه.
<!-- /android -->

<!-- android:3.2:en -->
Optimized related review setting label to "Prioritize reviewing related words together", fixed admin tab dirty confirmation bug, and version bump.
<!-- /android -->

## Android 3.1 and Web — 2026-12-18

<!-- android:3.1:fa -->
جداسازی مدخل‌های ترکیبی و ارتقای بانک واژگان، حفظ هوشمند و کامل پیشرفت یادگیری در واژه‌های چندتکه‌ای، پالایش خودکار کتابخانه و هماهنگی بلادرنگ آمار، و افزایش پایداری همگام‌سازی و ارتباطات شبکه.
<!-- /android -->

<!-- android:3.1:en -->
Vocabulary split and cleanup migration, intelligent learning progress preservation across multi-part concepts, automated library audit and real-time statistics synchronization, and improved network sync resilience.
<!-- /android -->

## 018 - جداسازی مدخل‌های ترکیبی و اصلاح نگارش
- مهاجرت `018_vocabulary_split_and_cleanup.sql`: جداسازی مدخل‌های دارای «/»، اصلاح نگارش، ساخت مدخل‌های جدید با شناسهٔ ثابت و غیرفعال‌سازی یک مدخل تکراری.
- جداول کاربران تغییر نمی‌کنند. هر مدخل فقط در صورت یکی بودن متن فعلی با متن مورد انتظار تغییر می‌کند. اجرای دوباره اثری ندارد.
- فهرست اصلاحات برای برنامه و وب: `docs/corrections_018.json` و نسخهٔ هم‌تراز آن در اندروید (`android-reference/app/src/main/assets/corrections/018.json`) و وب (`web/js/domain/correction018Data.js`).
- **رفع اشکالات و تکمیل پیاده‌سازی اندروید (`CorrectionPlanner`، `VocabularyCorrectionRepository`، `VocabularyRepository`، `SeedImporter`، `CloudSyncManager`، `RemoteSeedUpdateRepository`، `LibraryScreen`، `LibraryViewModel`، `MainViewModel`، `DomainModels`، `strings.xml`، `TextUtilities`، `TextUtilitiesTest`، `CorrectionPlannerTest`):** افزودن فایل بستهٔ اصلاحات به دارایی‌های اندروید، تشخیص وضعیت واقعی تمرین در برابر سطرهای پیش‌فرض و تمرین‌نشدهٔ Room در مقصد (ارتقای ایمن با حفظ `id`/`createdAt` و برچسب زمانی صعودی بدون بازنویسی تاریخچهٔ واقعی مقصد)، تطبیق انعطاف‌پذیر متن اسپانیایی (`looseSpanishMatch` برای مواردی مانند `¡Buenos días!`)، اصلاح خواندن متن اسپانیایی `ContentEntity` فقط بر اساس `languageCode == "es"` (رفع خطای کامپایل نبودِ `contentType`)، محافظت از جفت `"retirado" to "retirada"` در `SPANISH_FALSE_GENDER_PAIRS` (`TextUtilities`) برای جلوگیری از ادغام اشتباه مدخل `Retirada` با `retirado / retirada` در ممیزی واژگان و رفع خطای `VocabularyAuditServiceTest` روی بذر زندهٔ نسخهٔ ۱۴۲، حفظ تاریخچهٔ واژه‌های چندتکه‌ای (`aca38c3c` به ۳ مدخل مجزا) در واردکنندهٔ بذر (`SeedImporter`) قبل از هرگونه حذف، اجرای خودکار اصلاحات در مقداردهی اولیهٔ دیتابیس، پس از دریافت تغییرات افزایشی سرور (`RemoteSeedUpdateRepository`) و در مرحلهٔ پول همگام‌سازی ابری (`CloudSyncManager`) همراه با تخلیه و ارسال فوری صف خروجی (`drainOutbox`)، فراخوانی بازنشانی آمار (`refreshStatistics`) و همگام‌سازی خودکار پس از پالایش در `MainViewModel`، اصلاح حالت دکمهٔ دیالوگ ممیزی (`LibraryScreen`) و نمایش «بستن» در صورت نبود تغییرات محلی قابل اعمال (با وجود اقلام در انتظار دریافت از سرور).
- **پشتیبانی نسخهٔ وب هنگام همگام‌سازی (`web/js/domain/correction018Data.js`، `web/js/domain/correctionPlanner.js`، `web/js/core/sync.js`):** کپی خودکار وضعیت یادگیری، سختی و تمرکز بلافاصله پس از همگام‌سازی واژگان (`YadinSyncManager.applyVocabularyCorrections`) به‌صورت آفلاین و بی‌نیاز از مسیر `docs/`، پشتیبانی از مبدأ غیرفعال‌شده (`aca38c3c`)، حفظ شناسه/نسخهٔ فعلی و همگام‌سازی فوری تغییرات تولیدشده، و مشروط‌سازی اجرای اصلاحات و ارسال صف به موفقیت کامل مرحلهٔ دریافت (`pull_changes`) جهت جلوگیری از دوباره‌نویسی در خطاهای مقطعی شبکه.
- **سخت‌سازی مهاجرت ۰۱۸ و آزمون‌ها (`018_vocabulary_split_and_cleanup.sql`، `tests/test_confusables.py`، `tests/domain-algorithms.test.mjs`، `tests/review138-maria.php`):** افزودن قید `c.active = 1` در گزینش مدخل غیرفعال، ثبت کامل `status = 'archived'` و `deleted_at`، یکسان‌سازی `canonical_key` با حروف فارسی `ی`/`ک` و قید `y018_env` برای بی‌اثر بودن اجرای دوم، افزودن آزمون هم‌خوانی سه‌گانه و یکپارچگی در پایتون و Node.js و سناریوی مستقل ایزولهٔ `verifyMigration018` در MariaDB ۱۰٫۶.
- **پایدارسازی اسکریپت همگام‌سازی بذر زنده در CI (`scripts/sync_live_seed.py`، `tests/test_sync_live_seed.py`):** افزودن خطاهای `http.client.HTTPException` (شامل `RemoteDisconnected` و `IncompleteRead`)، `OSError` و `UnicodeDecodeError` به حلقهٔ تلاش مجدد با وقفهٔ نمایی، افزودن هدر `Connection: close`، فاصله‌گذاری کوتاه میان درخواست‌های صفحه‌بندی‌شده و کاهش تدریجی خودکار اندازهٔ صفحه (`fetch_paginated`) در صورت قطع اتصال مکرر، به همراه افزودن آزمون واحد پایتون در `tests/test_sync_live_seed.py`.
- آزمایش‌شده روی MariaDB 10.11 با نسخهٔ کامل دادهٔ خروجی برنامه: ۴۹ مدخل اصلاح، ۳۲ مدخل جدید، ۱ مدخل غیرفعال، بدون تکراری جدید و بدون تغییر در تاریخچهٔ کاربر.

## پالایش جامع واژگان، ادغام تکراری‌ها و اصلاح روابط (نسخهٔ ۱۴۱) — ۲۰۲۶/۱۲/۱۷

- **مهاجرت ۰۱۷ (`017_vocabulary_audit_and_relations_fix.sql`):** ممیزی کامل بانک واژگان زنده (نسخهٔ ۱۴۰) و اعمال انتشار یک‌تراکنشی شامل ادغام ۲۱ جفت مفهوم تکراری با حفظ یکپارچگی کلیدهای خارجی یادگیری/سختی/تمرکز/تاریخچهٔ کاربران، بایگانی ۴ مدخل شبح، اصلاح و اولویت‌بندی معانی پرکاربرد فارسی و یادداشت‌های اسپانیایی (از جمله `para`، `incómodo`، `permiso`، `premio`، `ocupante`، `fármacos`، `de intersecciones` و اصلاح فهرست‌بندی `translation_index`)، حذف نرم ۴۵۷ رابطهٔ نادرست (`CONTRAST`های واکه-به-هم‌خوانِ کم‌ارزش مانند `oeste/peste`، متضادهای اشتباه ناشی از پیشوند یا تفاوت معنایی مانند `asalto/salto` و مترادف‌های جعلی هم‌نام فارسی)، تبدیل ۷ جفت صرفی به `INFLECTED_FORM` یک‌طرفه، و افزودن جفت‌های `nueve/nuevo`، `noble/nube` و `mientras/mentira`.
- **بهینه‌سازی پایه‌ای و سازگاری با میزبانی اشتراکی و MySQL 8.0/MariaDB:** بازنویسی کامل کوئری‌های بزرگ با استفاده از درج چندردیفی مستقیم (`VALUES (...)`) به‌جای زنجیره‌های سنگین `UNION ALL` جهت رفع خطای سرریز پشته (DB 1436)، حذف قطعی تمامی دستورات پرریسک `DELETE` چندجدولی دارای `JOIN` برای جلوگیری از باگ سرریز محاسباتی حافظه در MariaDB (خطای Out of memory و تخصیص ۴ گیگابایت در DB 5)، پیاده‌سازی معماری تمیز و بومی با ترکیب `UPDATE IGNORE` برای هم‌پوشانی‌های کلید یکتا و سپس حذف ساده و تک‌جدولی رکوردهای قدیمی (`DELETE FROM ... WHERE concept_id IN (...)`) در تمام جداول سوابق کاربران (`user_learning_states`، `user_difficulty_states`، `user_focus_concepts` و `user_review_session_items`)، بازطراحی ساختار `UPDATE` روابط بدون زیرپرس‌وجوی خودارجاع برای رفع خطای ۱۰۹3 در MySQL، محدودسازی طول `canonical_key` به ۵۱۲ کاراکتر، افزایش مهلت اجرای PHP در اعمال مهاجرت به ۳۰۰ ثانیه (`@set_time_limit(300)`) و گزارش متن دقیق خطای موتور دیتابیس در `MigrationRunner` با کد ۴۰۹.
- **بهبود ابزار کشف کلمات اشتباه‌برانگیز و آزمون‌ها (`scripts/confusables.py`، `CONFUSABLE_WORDS_ARCHITECTURE.md`، `tests/test_confusables.py`، `tests/review138-maria.php`):** حذف جایگزینی‌های تک‌حرفی واکه-با-هم‌خوان از نامزدهای خودکار `edit` برای جلوگیری از جفت‌های کم‌فایده، ثبت جفت‌های مرجع جدید، افزودن آزمون یکپارچگی SQL مهاجرت ۰۱۷ در پایتون و افزودن سناریوی مستقل ایزولهٔ `yadin_m017_test` روی MariaDB ۱۰٫۶ با اجرای دوبارِ بی‌اثر، تکمیل بررسی ادغام همهٔ جداول کاربری (`learning_states`، `difficulty_states`، `focus_concepts`، `review_session_items`، `review_history`) و اصلاح تمام فراخوانی‌های `fetchColumn()`.

## معماری فشرده دیتابیس، مرحله ۱٫۱ — ۲۰۲۶/۱۲/۱۵

- اندازه‌گیری روی دیتابیس زنده نشان داد پر کردن اولیه `user_review_attempts` حدود ۵٫۹ مگابایت (برای ۱۸ هزار ردیف) فضا گرفته و چون هنوز چیزی آن را نمی‌خواند، لازم نبود. مهاجرت ۰۱۶ ردیف‌های کپی‌شده را پاک می‌کند و ایندکس سهمیه را تا مرحله استفاده از آن برمی‌دارد. ردیف‌های جدید همچنان ثبت می‌شوند.
- گزارش حجم مدیر بخش `aggregateCheck` دارد: مقایسه مجموع آمار روزانه با تعداد ردیف‌های تاریخچه بدون نیاز به کوئری.

## معماری فشرده دیتابیس، مرحله ۱ — ۲۰۲۶/۱۲/۱۵

- مهاجرت ۰۱۵ فقط افزودنی است: جدول‌های `user_daily_stats` (آمار روزانه به تفکیک کاربر، روز، جهت و دستگاه) و `user_review_attempts` (شناسه تلاش‌ها برای جلوگیری از شمارش دوباره و محاسبه سهمیه) ساخته می‌شوند. داده‌های موجود از `user_review_history` به‌صورت اجرای‌پذیرِ مجدد پر می‌شوند و هیچ ستون یا ردیف قبلی تغییر نمی‌کند.
- در همگام‌سازی، هر پاسخ جدید علاوه بر تاریخچه، در آمار روزانه شمرده می‌شود. شمارش فقط وقتی انجام می‌شود که تلاش برای اولین بار ثبت شده باشد، بنابراین ارسال دوباره بعد از قطع اینترنت دوبار نمی‌شمارد. اگر مهاجرت ۰۱۵ هنوز اجرا نشده باشد، همگام‌سازی مثل قبل کار می‌کند.
- سهمیه اشتراک هنوز از `user_review_history` خوانده می‌شود و رفتار اپ تغییری نکرده است.
- پاک‌سازی مدیر چهار مرحله جدید دارد: تلاش‌های بیش از ۹۰ روز، لاگ حسابرسی بیش از ۹۰ روز، درخواست‌های مدیریتی اشتراک بیش از ۹۰ روز و ردیف‌های منقضی محدودیت نرخ.
- آزمون‌ها: مجموعه تست ۲۲ از ۲۲ موفق؛ مهاجرت‌های ۰۰۱ تا ۰۱۵ روی MariaDB ۱۰٫۱۱ واقعی اجرا و پرشدن اولیه و اجرای مجدد آن بررسی شد.

## نگهداری دیتابیس — ۲۰۲۶/۱۲/۱۵

- پنل مدیر پاک‌سازی را در درخواست‌های محدود با نشانگر ادامه اجرا می‌کند. بازسازی فیزیکی اختیاری و برای هر جدول جداست. خطاها همراه مرحله و نشانگر نمایش داده می‌شوند.

## Android 3.0 and Web — 2026-12-15

<!-- android:3.0:fa -->
معماری نوین و فوق‌سبک همگام‌سازی، کاهش بیش از ۷۰ مگابایت از حجم پایگاه داده سرور، حذف ارسال آیتم‌های موقت صف جلسات، پاک‌سازی خودکار کش‌های تکراری و بهینه‌سازی سرعت و پایداری برنامه در حالت آفلاین و آنلاین.
<!-- /android -->

<!-- android:3.0:en -->
Brand-new ultra-lightweight sync architecture, 70+ MB server storage reclamation, elimination of transient session item network bloat, automated idempotency cache pruning, and enhanced offline/online performance and stability.
<!-- /android -->

- **معماری نوین و فوق‌سبک همگام‌سازی (Sync Architecture 3.0):**
  - ارتقای نسخه اندروید به ۳٫۰ (`android-reference/version-name.txt`) و بهینه‌سازی موتور همگام‌سازی کلود.
  - توقف ثبت و ارسال آیتم‌های موقت صف جلسات مرور (`review_session_item`) در حین مرور در وب و اندروید و پاک‌سازی آیتم‌های جلسات بسته‌شده.
  - نگهداری صرفاً آخرین تصویر هر موجودیت تغییرپذیر در `sync_change_log` و ثبت ایندکس ترکیبی مهاجرت `014` برای سرعت `O(1)` همگام‌سازی.
  - تبدیل `sync_operations` به کش سبک ۴۸ساعته بدون ذخیرهٔ `result_json` در عملیات موفق و کاهش ۹۸٪ حجم این جدول روی سرور.
  - اصلاح کوئری‌های پاک‌سازی چندجدولی `DatabaseMaintenanceService::optimizeStorage()` برای سازگاری کامل با MariaDB و SQLite، حذف فیلد متنی سنگین `options_json` از تاریخچه مرورها، پالایش لاگ‌های همگام‌سازی بیش از ۱۴ روز و حذف کامل رونوشت‌های `payload_json` واژگان جهت آزادسازی دائمی فضا و رفع خطای ۵۰۰ ناشی از زمان اجرای کوئری‌ها.

## بهینه‌سازی ریشه‌ای ذخیره‌سازی و همگام‌سازی — 2026-12-15

- **حذف نسخه‌های میانی در `sync_change_log` و مهاجرت `014` (`database/migrations/014_sync_storage_optimization.sql`، `SyncService`، `PersonalVocabularyService`، `SettingsService`):** افزودن ایندکس ترکیبی `idx_sync_change_log_user_entity` و جایگزینی خودکار ردیف قبلی موجودیت‌های تغییرپذیر با آخرین تصویر و `seq` تازه هنگام ثبت تغییر جدید، بدون دست‌زدن به تاریخچهٔ Append-Only مرورها (`review_history`).
- **کش سبک ۴۸ساعتهٔ ضدتکرار در `sync_operations` (`SyncService.php`):** حذف ذخیرهٔ `result_json` تکراری برای عملیات `applied` (بازسازی خودکار پاسخ `duplicate` از روی `entity_type` و `entity_id`) و پاک‌سازی خودکار عملیات قدیمی‌تر از ۴۸ ساعت در پایان هر `push()`.
- **حذف ذخیره و همگام‌سازی آیتم‌های موقت جلسات بسته‌شده (`review_session_item`):** پاک‌سازی خودکار `user_review_session_items` و لاگ‌های مرتبط هنگام `COMPLETED` یا `ABANDONED` شدن جلسه در سرور، توقف صف‌بندی و پاک‌سازی آیتم‌های جلسات پایان‌یافته در کلاینت وب (`web/js/core/reviewEngine.js`، `web/js/core/sync.js`، `web/js/core/db.js`، `web/js/main.js`) و حذف ثبت/بارگذاری `review_session_item` در صف همگام‌سازی مرجع اندروید (`ReviewRepository.kt`، `CloudSyncManager.kt`).
- **ارتقای `DatabaseMaintenanceService::optimizeStorage()` و پنل مدیریت (`web/js/ui/adminView.js`):** پاک‌سازی فوری تمام نسخه‌های میانی `sync_change_log`، `sync_operations` بیش از ۴۸ ساعت و `result_json` ردیف‌های `applied`، آیتم‌های تمام جلسات `COMPLETED`/`ABANDONED`، وضعیت‌های دست‌نخوردهٔ پیش‌فرض یادگیری/دشواری با صفر پیشرفت، و فشرده‌سازی جداول با `OPTIMIZE TABLE` به‌همراه آزمون‌های یکپارچه در `tests/run.php` و مستندسازی در `docs/DATABASE_OPTIMIZATION_PLAN.md` و `docs/Yadin-Specification.md`.

## ابزارهای گزارش‌گیری و بهینه‌سازی حجم پایگاه داده — 2026-12-14

- **سرویس گزارش‌گیر و ممیزی فقط‌خواندنی حجم پایگاه داده (`GET /api/v1/admin/diagnostics/storage`):** پیاده‌سازی سرویس `StorageDiagnosticsService.php` برای اندازه‌گیری دقیق ردیف‌ها، حجم داده، ایندکس و فضای آزاد `DATA_FREE` جدول‌های MariaDB بدون نشت اطلاعات شخصی یا محتوای کلمات، به‌همراه دکمه‌های دریافت و کپی خروجی JSON در تب «محتوا و انتشار» پنل مدیریت وب.
- **سرویس و اندپوینت بهینه‌سازی و آزادسازی حجم پایگاه داده (`POST /api/v1/admin/maintenance/optimize-storage`):** پیاده‌سازی سرویس `DatabaseMaintenanceService.php` برای پالایش ایمن لاگ‌های قدیمی و تکراری همگام‌سازی (`sync_operations` و `sync_change_log` بالاتر از ۳۰ روز)، حذف توکن‌های منقضی، سبک‌سازی آیتم‌های موقت جلسات تمام‌شده و رهاشده (`user_review_session_items`)، تهی‌کردن رونوشت‌های تکراری `vocabulary_changes.payload_json` و اجرای `OPTIMIZE TABLE` در MariaDB برای برگرداندن فضای دیسک به هاست، با حفظ ۱۰۰٪ سوابق آموزشی و واژگان.
- **مستندات و طرح جامع:** تدوین سند مستقل [`docs/DATABASE_OPTIMIZATION_PLAN.md`](docs/DATABASE_OPTIMIZATION_PLAN.md) و به‌روزرسانی بخش ۱۷ [مشخصات مشترک یادین](docs/Yadin-Specification.md).

## نگهداری مخزن و بایگانی مرحلهٔ دوم — 2026-12-14

- **انتقال ۱۴ فایل تحلیلی، وب ایستا و گردش‌کارهای فرعی به پوشهٔ `archive/` (فاز ۲ بدون حذف دائمی):** فایل‌های `.github/workflows/ftp-host-check.yml`، `.github/workflows/review138.yml`، `docs/learning-priority/unmatched.csv`، چهار فایل خروجی `docs/review136/` (`flags.csv`، `gaps.csv`، `isolated.csv`، `screen.csv`) و کل ۷ فایل `public-site/` با حفظ ساختار مسیر به `archive/` منتقل شدند.
- **ادغام اعتبارسنجی MariaDB در گردش‌کار انتشار اصلی:** کار `validate-mariadb` (اجرای `tests/review138-maria.php` و تمرین اختیاری ۱۳۸/۱۳۹ روی MariaDB 10.6) به `.github/workflows/deploy.yml` اضافه شد تا پیش‌نیاز `deploy` باشد و گردش‌کار جداگانهٔ `review138.yml` بایگانی شود.
- **به‌روزرسانی مستندات:** تمام پیوندهای گزارش در [مشخصات مشترک یادین](docs/Yadin-Specification.md) به مسیرهای جدید `archive/` اصلاح شدند و بخش نگهداری مخزن وضعیت فاز ۱ و ۲ را ثبت کرد.

## نگهداری مخزن و بایگانی مرحلهٔ اول — 2026-12-14

- **انتقال ۸ فایل موقت یا منسوخ‌شده به پوشهٔ `archive/` (فاز ۱ بدون حذف دائمی):** فایل‌های `scripts/enrich_seed_relations.mjs`، `scripts/verify_review136.py`، `tests/test_review136.py`، `tests/review138.cjs`، `tests/related-display.mjs`، `docs/learning-priority/confusable-candidates.csv`، `docs/learning-priority/confusable-reference.csv` و `docs/review136/corrections.csv` با حفظ ساختار مسیر به زیرپوشهٔ `archive/` منتقل شدند.
- **ادغام آزمون‌های نمایش روابط در CI اصلی:** سناریوهای `related-display.mjs` (`studySections`، یکتاسازی، جلوگیری از تداخل و اولویت سررسید) به `tests/domain-algorithms.test.mjs` اضافه شدند.
- **امنیت و مستندات:** دسترسی مستقیم وب به `archive/` در `.htaccess` مسدود و لینک‌ها و بخش نگهداری مخزن در [مشخصات مشترک یادین](docs/Yadin-Specification.md) به‌روزرسانی شدند. ابزارهای فعال دسته‌بندی، تشخیص کلمات مشابه، تست‌های پایه، اسکرین‌شات‌ها و `public-site/` دست‌نخورده باقی ماندند.

## مستندات پروژه — 2026-12-14

مستندات فنی در [مشخصات مشترک یادین](docs/Yadin-Specification.md) ادغام شدند. جدول‌های ورودی ابزار مقایسهٔ کلمات در مسیر قبلی حفظ شدند.

معرفی وب، اندروید و سرور در README ریشه یکپارچه شد. دستورهای ساخت و امضا به چک‌لیست انتشار منتقل شدند. این تغییر نسخهٔ جدید برنامه نیست.

## Vocabulary 139–140, Android 2.9 and Web — 2026-12-13

- ۳۵۴ رابطهٔ تازه، اصلاح دو برچسب متناقض و ۱۰۱۵ توضیح مقایسه‌ای در بانک عمومی. اصلاحیهٔ ۱۴۰ متن‌های املایی و دستوری را بازبینی کرد.
- پوشش مستقیم از ۸۴٫۱۲٪ به ۸۶٫۶۹٪ رسید. چهار گروه تقویم، انگشت، درخواست و پرسش، آوردن و بردن به فهرست مشترک وب و اندروید اضافه شد.
- [گزارش نسخه ۱۳۸ تا ۱۴۰ و موارد باز](docs/Yadin-Specification.md#s16). [آزمون مجدد MariaDB](https://github.com/manidigit/Yadin-Server/actions/runs/49169205748).

## Android 2.9 and Web — 2026-12-13

- دسته‌بندی ارتباطات پشت فلش‌کارت، ادغام براساس شناسه، حفظ برچسب‌ها و دسترسی به کل فهرست بدون محدودیت شش‌تایی وب.
- مطالعهٔ کلمات مرتبط و بازگشت چندسطحی، تلفظ و ستاره بدون ثبت پاسخ. در اندروید ویرایش و حذف در پیش‌نمایش غیرفعال است.
- «مرور کلمات مرتبط پشت سر هم» برای حساب‌های بدون انتخاب ذخیره‌شده روشن است. تنظیم محلی است. قوانین سررسید و جلوگیری از تداخل آموزشی تغییری نکرده‌اند.
- [قرارداد نمایش و سناریوهای آزمون](docs/Yadin-Specification.md#s16). شماره ساخت اندروید را گردش کار تعیین می‌کند.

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

### ورود و ثبت‌نام خودکار رایگان با گوگل (Google Sign-In) — ۲۰۲۶-۱۲-۱۳

- **ورود یک‌لمسی با جیمیل از طریق `CredentialManager` و `googleid` (بدون Firebase):**
  - افزودن کتابخانه‌های رسمی `androidx-credentials`، `androidx-credentials-play-services-auth` و `googleid` در `gradle/libs.versions.toml` و `app/build.gradle.kts` بدون تغییر تنظیمات امضای پروژه.
  - افزودن مدل‌ها و متدهای شبکه (`CloudAuthConfig`، `CloudGoogleLoginResult`، `fetchAuthConfig()` و `loginWithGoogle()`) در `CloudModels.kt` و `CloudApiClient.kt` به‌همراه خواندن پویا و خودکار `googleClientId` از سرور (`GET /api/v1/auth/config`).
  - به‌روزرسانی `SettingsViewModel.kt`، `MainViewModel.kt`، `CloudSyncSection.kt`، `SettingsScreen.kt` و `MainActivity.kt` برای ثبت‌نام خودکار کاربران جدید در سطح پایه رایگان (`free`)، اتصال خودکار اکانت‌های هم‌ایمیل، مدیریت خطاهای `403`/`409` و پاک‌سازی وضعیت Credential Manager هنگام خروج، به‌همراه ترجمه کامل در `values/`، `values-fa/` و `values-en/strings.xml` و تست واحد در `CloudSyncUnitTest.kt`.

### رفع تکرار واژگان مرتبط در جزئیات واژه و فلش‌کارت — ۲۰۲۶-۱۲-۱۳

- **یکتاسازی واژگان مرتبط بر اساس واژهٔ مقصد (`DomainModels.kt`، `VocabularyRepository.kt` و `ReviewRepository.kt`):**
  - افزودن متد `deduplicateByRelatedConcept()` برای انتخاب دقیق‌ترین رابطه میان دو واژه در مواردی که یک جفت واژه بیش از یک پیوند (مانند `INFLECTED_FORM` و `USED_IN` بین `tú haces` و `Hacer`) دارند، با اولویت‌دهی به پیوندهای کاربری (`USER > ADMIN > SEED`) و نوع رابطهٔ دقیق‌تر.
  - هم‌ترازی با نسخهٔ وب (`web/js/domain/relatedReview.js` و `web/js/main.js`) و افزودن تست‌های واحد در `RelatedReviewTest.kt` و `tests/domain-algorithms.test.mjs`.

## Vocabulary 137 — 2026-12-12

اصلاح نوع هشت رابطه و افزودن ۳۳ جفت واژهٔ مشابه. هر ۱۳۱ جفت مرجع در سرور تأیید شد. [گزارش آزمون و دامنهٔ بررسی](docs/Yadin-Specification.md#s16)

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

### نسخهٔ 2.6 — رفع کرش راه‌اندازی و پایداری اندروید — ۲۰۲۶-۱۲-۱۲

- **رفع کرش راه‌اندازی در آخرین نسخه اندروید:**
  - اصلاح متدهای ترکیبی فلو (Coroutines `combine`)، مدیریت حالات ارزیابی اشتراک در `SubscriptionCoordinator.kt`، سازگاری متغیرهای nullable و متدهای Room در `YadinDatabase.kt` و `PriorityPilot.kt`.
  - اجرای موفق کامپایل کاتلین اندروید (`./gradlew :app:compileDebugKotlin`) و اطمینان از صحت اجرای پایدار اپلیکیشن.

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

### حذف دیتابیس ایستا از گیت‌هاب، دریافت زنده از سرور هنگام بیلد و مستندسازی کامل ۲۰ مرحله — ۲۰۲۶-۱۲-۱۱

- **حذف فایل‌های دیتابیس بذر از گیت و تولید خودکار از سرور زنده (`scripts/sync_live_seed.py`):**
  - فایل‌های ایستای دیتابیس بذر (`vocabulary_seed.json`، `vocabulary_seed.json.gz`، `seed_manifest.json` و `seed_meta.json`) از ردگیری گیت خارج (`.gitignore` و `android-reference/.gitignore`) و گردش‌کار قدیمی `.github/workflows/sync-android-seed.yml` حذف شد تا ناهماهنگی نسخه میان گیت‌هاب و سرور زنده رخ ندهد.
  - اسکریپت `scripts/sync_live_seed.py` برای دریافت زنده نسخهٔ جاری از `https://yadin.manico.es/yadin/api/v1` ایجاد و به `.github/workflows/android.yml`، `android-reference/build.gradle.kts` و `android-reference/app/build.gradle.kts` متصل شد تا پیش از تست و بیلد اندروید (و همچنین هر بار نبود فایل یا اجرای `-PrefreshLiveSeed=true`)، فایل بذر آفلاین و مقادیر `BuildConfig.BUNDLED_SEED_REVISION` / `BUNDLED_SEED_VERSION` / `BUNDLED_SEED_CONCEPT_COUNT` به‌صورت خودکار ساخته شوند (`SeedImporter.kt`).
  - تست‌های بک‌اند (`tests/run.php`) مستقل از دیتابیس گیت با فیکسچر موقت بازنویسی و تست‌های اندروید (`RemoteSeedUpdateTest.kt` و `VocabularyAuditServiceTest.kt`) با اعتبارسنجی پویا به‌روزرسانی شدند.
- **توضیح کامل سطح و محتوای هر ۲۰ مرحله در مستندات و راهنمای درون‌برنامه‌ای وب و اندروید:**
  - شرح دقیق ۴ فاز استاندارد (`A1` تا `C2`) و تمام ۲۰ مرحله (`۱` تا `۲۰`) شامل سطح، نوع واژگان، زمان‌ها و وجه افعال، ساختارهای گرامری و جنس عبارت‌ها/جملات در `README.md`، `android-reference/README.md`، `docs/LEARNING_PRIORITY_PILOT.md`، `docs/WEB_APP.md` و `docs/API_AND_DEPLOYMENT.md` ثبت شد.
  - بخش بازشوندهٔ «جزئیات ۲۰ سطح آموزشی (مراحل ۱ تا ۲۰)» به راهنمای درون‌برنامه‌ای وب (`web/js/ui/views.js`) و کارت بازشوندهٔ `HelpScreen.kt` اندروید (همراه با رشته‌های فارسی و انگلیسی در `values/`، `values-fa/` و `values-en/`) اضافه گردید.

### اجرای کامل اولویت‌بندی ۲۰ مرحله‌ای روی کل دیتابیس (۱۳,۴۵۹ مدخل) — ۲۰۲۶-۱۲-۱۱

- **پوشش ۱۰۰ درصدی دیتابیس زنده (نسخهٔ ۱۳۵) در ۲۰ مرحله (`PriorityPilot.kt` و `ReviewRepository.kt`):**
  - جایگزینی فهرست آزمایشی ۵۱۲ تایی با پالایش کامل **۱۳,۴۵۹ کلمه، عبارت و جمله** در **۲۰ مرحلهٔ پیوسته** بر اساس نقشهٔ راه `docs/20_STAGE_SPANISH_LEARNING_ROADMAP.md` و اسکریپت اسپانیایی‌محور `scripts/classify_20_stages.py` (خروجی مرجع در `docs/learning-priority/priority-matches-20-stages.csv`).
  - رعایت قاعدهٔ کاربرد روزمره مستقل از نام دسته‌بندی (مثلاً جمله‌ها و عبارت‌های ضروری سفر و پزشکی در مراحل ۱ تا ۳ و اصطلاحات/واژگان تخصصی در مراحل ۱۶ تا ۲۰) و قاعدهٔ سقف دوگذره برای عبارت‌ها و جمله‌ها.
  - بهینه‌سازی `PriorityPilot.kt` با ۲۰ تابع تنبل تکه‌بندی‌شده (حداکثر ۷۰۰ شناسه در هر رشته) برای رعایت محدودیت ۶۵ کیلوبایتی رشته‌ها و متدهای JVM، و تکه‌بندی کوئری‌های `:pilotIds` در `ReviewRepository.kt` به دسته‌های `۲۵۰` تایی پس از بُرزدن (`shuffled().chunked(250)`) در انتخاب مراحل و `chunked(250)` در `promoteRelatedWithTolerance` برای جلوگیری از عبور از سقف ۹۹۹ متغیر SQLite در مراحل پرجمعیت (تا ۲,۲۳۰ مدخل در مرحلهٔ ۱۱).
  - به‌روزرسانی کاتالوگ وب (`web/js/domain/priorityPilot.js`)، اضافه شدن آن به کش‌باستینگ `src/App.php`، افزودن تست‌های پوشش کامل ۲۰ مرحله در `ReviewQueueLogicTest.kt` و `tests/domain-algorithms.test.mjs` و به‌روزرسانی مستندات (`LEARNING_PRIORITY_PILOT.md` و `learning-priority/README.md`).

### اصلاح الگوریتم اولویت‌بندی آبشاری یادگیری و تلرانس ۲ مرحله‌ای کلمات مرتبط — ۲۰۲۶-۱۲-۱۱

- **اولویت‌بندی آبشاری بدون قفل (`PriorityPilot.kt`، `LearningDao.kt` و `ReviewRepository.kt`):**
  - حذف قفل دستاوردها (`achievements`) از باز شدن مراحل و پیاده‌سازی انتخاب آبشاری روان از مراحل ۱ ← ۲ ← ... ← ۲۰ ← سایر واژگان شخصی/تازه‌اضافه‌شده تا جلسات مرور (فلش‌کارت و کوییز) همیشه تا سقف درخواستی تکمیل شوند و با تمام شدن یا کمبود یک مرحله متوقف نگردند.
  - اصلاح شمارنده‌های صفحه تنظیم مرور (`countFilteredCandidates` و `getFilteredDifficultyBreakdown`) در `LearningDao.kt` تا تمام واژگان واجد شرایط مخزن (بدون محدود شدن به مرحله ۱) نمایش داده شوند.
  - جلوگیری از پرش کلمات تمرین‌شدهٔ خارج از جدول پیش از واژگان اولویت‌دار در حالت عادی خودکار (`FSRS`، `SM2`، `DAILY`، `RANDOM`)، با حفظ اولویت‌های جهت معکوس (`LEARNED > PRACTICED > آبشار مراحل برای واژگان تازه`) و فیلترهای صریح کاربر (`PRACTICED` و مخزن کلمات مهم).
  - افزودن **تلرانس +۲ مرحله** (`RELATED_STAGE_TOLERANCE = 2`) در مرور فلش‌کارت واژگان مرتبط تا واژگان هم‌خانوادهٔ واجد شرایط تا دو مرحله بالاتر همراه کلمه اصلی آورده شوند، در حالی که کارت‌های دارای سررسید آینده (۲۰–۳۰ روزه) در زمان‌بندی SRS باقی می‌مانند و در پشت کارت مقایسه می‌شوند.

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

### ۲.۵.۵ (کد ساخت پایه ۱۲۷+) — خودکارسازی کامل تشخیص نسخه OTA و تکمیل همگام‌سازی راهنماها و مستندات — ۲۰۲۶-۱۲-۱۰

- **خودکارسازی کامل سیستم به‌روزرسانی درون‌برنامه‌ای (Zero-Touch OTA):**
  - ارتقای `AppVersionService` در سرور (`src/Services/AppVersionService.php`) برای استخراج خودکار `versionCode`، `versionName`، `packageId`، حجم و امضای `SHA-256` مستقیماً از فایل باینری `AndroidManifest.xml` داخل `Yadin.apk` آپلودشده روی هاست (همراه با کش هوشمند بر اساس حجم و تاریخ تغییر فایل و روش جایگزین داخلی PHP در صورت غیرفعال بودن `ZipArchive`).
  - ارتقای نسخه پایه اندروید به **`2.5.5` (`versionCode = 127`)** در `app/build.gradle.kts`، `downloads/version.json` و تنظیمات وب، همراه با افزودن افزایش خودکار کد ساخت در گیت‌هاب اکشنز (`.github/workflows/android.yml`) با فرمول `127 + github.run_number` تا هر بیلد جدید بدون ویرایش دستی کد، نسخه بالاتر تولید کند.
  - افزودن پوشه `downloads/` به فهرست استقرار FTPS در `.github/workflows/deploy.yml` و اضافه شدن تست واحد خودکار در `tests/run.php`.
- **تکمیل نهایی منابع فارسی، راهنمای وب و اسناد مرجع:**
  - همگام‌سازی کامل `app/src/main/res/values-fa/strings.xml` با متن‌های جدید «درباره یادین» (۱۳,۳۰۷ واژه استاندارد، همگام‌سازی ابری، وب‌اپلیکیشن، مخزن کلمات مهم و شبکه روابط معنایی) و «راهنمای جامع ۹ مرحله‌ای» تا روی گوشی‌های فارسی‌زبان تمام بخش‌های جدید نمایش داده شوند.
  - افزودن دکمه بازشونده «مشاهده راهنمای جامع یادین» در تنظیمات وب (`web/js/ui/views.js`) و به‌روزرسانی `android-reference/README.md`، `RELEASE_ROUTINE_CHECKLIST.md`، `Yadin-Specification1-1.md` و `docs/API_AND_DEPLOYMENT.md`.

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

### به‌روزرسانی جامع مستندات، راهنماها و صفحه درباره یادین — ۲۰۲۶-۱۲-۰۹

- **نوسازی صفحه «درباره یادین» (`AboutScreen.kt`):**
  - اصلاح تعداد واژگان استاندارد برنامه به **۱۳,۳۰۷ واژه** در ۲۴ دسته موضوعی (جایگزینی آمار قدیمی ۷,۳۰۰ واژه).
  - اصلاح شناسنامه فنی: درج پشتیبانی از همگام‌سازی ابری دوطرفه و REST API در کنار دیتابیس Room.
  - اضافه شدن کارت‌های اختصاصی قابلیت‌های کلیدی جدید: همگام‌سازی ابری و وب‌اپلیکیشن یکپارچه (`yadin.manico.es`)، و مخزن کلمات مهم (Focus Pool) به همراه شبکه روابط معنایی و ریشه‌شناسی واژگان.
  - افزودن دکمه دسترسی مستقیم به وب‌اپلیکیشن یادین (`ActionLinkCard`) در کنار گیت‌هاب و واتساپ.
- **بازنویسی و گسترش «راهنمای جامع کاربری» (`HelpScreen.kt`):**
  - به‌روزرسانی متن شروع سریع و تشریح عملکرد علمی الگوریتم‌ها بر پایه بانک ۱۳,۳۰۷ واژه‌ای.
  - اضافه شدن سه گام راهنمای جدید (گام‌های ۷، ۸ و ۹) شامل:
    - گام ۷: آموزش کار با مخزن کلمات مهم (★ Focus Pool) و مرور آزاد بدون محدودیت و بدون تغییر در فواصل زمانی تکرار فاصله‌دار.
    - گام ۸: آموزش همگام‌سازی ابری و دسترسی چنددستگاهی از طریق وب‌اپلیکیشن (`yadin.manico.es`).
    - گام ۹: راهنمای سیستم به‌روزرسانی آنلاین و خودکار برنامه (OTA Updates) بدون نیاز به مارکت‌ها یا دانلود دستی.
- **هم‌ترازی با وب‌اپلیکیشن (`web/js/ui/views.js`):**
  - اضافه شدن کارت شناسنامه و راهنمای جامع یادین در بخش تنظیمات وب با خلاصه امکانات، تعداد واژگان استاندارد و لینک‌های ارتباطی.
- **به‌روزرسانی بسته‌های زبانی:**
  - هماهنگ‌سازی کامل رشته‌های متنی در `values-fa/strings.xml`، `values/strings.xml` و `values-en/strings.xml`.

### پاک‌سازی برچسب‌ها و فیلترهای نقش دستوری و «منفی‌ها» از رابط کاربری — ۲۰۲۶-۱۲-۰۹

- برچسب‌های نقش دستوری (`GrammarRoleBadge`) و منفی (`NegativeBadge`) از روی فلش‌کارت‌ها (رو و پشت کارت) و سؤالات آزمون ۴ گزینه‌ای در اندروید و وب حذف شدند تا سرنخ اضافی حین تمرین نمایش داده نشود.
- بخش «فیلتر دستوری و منفی‌ها» از صفحه تنظیمات مرور، چیپ‌ها و نشان‌های فیلتر دستوری/منفی از صفحه کتابخانه و جزئیات واژه، و انتخاب‌گر نقش دستوری / کلید «فرم یا جمله منفی است» از صفحات افزودن و ویرایش واژه در هر دو نسخه اندروید و وب حذف شدند (با حفظ کامل ساختار دیتابیس و سازگاری همگام‌سازی ابری).

## 2.5.4 — ۲۰۲۶-۱۲-۰۸

- راهنما ترتیب صف و محل نمایش ارتباط‌ها را هم توضیح می‌دهد.

- موضوع بخش جدید آموزش اندروید به «واژه‌های مرتبط در مرور فلش‌کارت» اصلاح شد.
- شمارهٔ ساخت اندروید به `126` رسید.

## 2.5.3 — ۲۰۲۶-۱۲-۰۸

- ترکیب فیلترهای مرور نیز در راهنما توضیح داده شد.

- راهنمای فیلتر نقش دستوری و «فقط منفی‌ها» با مثال اسپانیایی به آموزش فارسی و انگلیسی برنامه اضافه شد.
- شمارهٔ ساخت اندروید به `125` رسید.

### [اصلاح کامل ممیزی منطق، همگام‌سازی دشواری و دسته‌بندی شخصی، ماندگاری دستاوردها و هم‌ترازی پیش‌فرض‌های اندروید و وب] - ۲۰۲۶-۱۲-۰۷ (۱۴۰۵/۰۹/۱۶)
- **رفع اشکالات ریشه‌ای و هم‌ترازی بین‌پلتفرمی (Android, PHP Backend & Web):**
  - **ماندگاری دائمی دستاوردها و پرچم `hasReachedVeryHard` (`D101`):**
    - اصلاح `ReviewRepository.kt` (اندروید) و `evaluateAndQueueAchievements` (وب) تا پس از بازشدن یک دستاورد (`unlockedAt != null`)، با کاهش موقت شاخص‌هایی مانند رگبار روزانه یا افزایش دشواری واژه، مدال هرگز دوباره قفل نشود (`relock` حذف شد) و بیشترین پیشرفت ثبت‌شده با `max` حفظ گردد.
    - پرچم `hasReachedVeryHard` پس از رسیدن به `VERY_HARD` (از ابتدا یا حین تمرین) به‌صورت دائمی `true` باقی می‌ماند و دستاورد «کلمات سخت» فقط واژگانی را می‌شمارد که `hasReachedVeryHard = true` بوده و هم‌اکنون به `EASY` یا `MEDIUM` برگشته‌اند.
  - **تفکیک الگوریتم مرور در نشست‌های لایتنر (`DAILY`/`WEEKLY`/`MONTHLY`/`LEARNED`) از `FSRS`/`SM-2` در اندروید و وب:**
    - اصلاح `ReviewViewModel.kt`، `ReviewRepository.kt` و `FlashcardScreen.kt` (اندروید) و افزودن `resolveEffectiveAlgorithm` در `reviewEngine.js`، `reviewViews.js` و `main.js` (وب) تا هنگام مرور از جعبه‌های لایتنر، صرفاً زمان‌بندی دوگزینه‌ای لایتنر اعمال شود (حتی اگر الگوریتم پیش‌فرض تنظیمات روی `FSRS` یا `SM-2` باشد).
  - **مهاجرت غیرمخرب Room نسخه ۱۳ (`MIGRATION_12_13`) و همگام‌سازی LWW برای `DifficultyStateEntity`:**
    - افزودن ستون `updatedAt` به `DifficultyStateEntity` و اسکیمای `YadinDatabase` نسخه `13` (`MIGRATION_12_13`) به همراه تست `MigrationTest` تا ترتیب زمانی تغییرات دشواری در LWW دقیق باشد، پرچم `hasReachedVeryHard` به‌صورت یکنوا با `||` ادغام شود و مقادیر پیش‌فرض بذر `updatedAt = 0` نتوانند تغییرات کاربر را بازنویسی کنند (`SyncPayloadBuilder.kt`، `CloudSyncManager.kt`).
  - **همگام‌سازی دوطرفه و کامل `personal_category` در اندروید، سرور PHP و وب:**
    - افزودن APIهای `PATCH` و `DELETE /api/v1/me/categories/{publicId}` در `App.php`، `PersonalVocabularyController.php` و `PersonalVocabularyService.php` (با ثبت تراکنشی `sync_change_log` و محافظت اکید از دسته‌های پیش‌فرض/عمومی).
    - پشتیبانی کامل `personal_category` در `SyncService.php` (`push`/`pull`)، `SyncOutboxRecorder.kt`/`SyncDao.kt`/`CloudSyncManager.kt` (اندروید) و `api.js`/`sync.js`/`main.js` (وب) با اولویت ارسال پیش از `personal_concept` (`priority = 0`).
  - **یکپارچه‌سازی پیش‌فرض‌های وب با اندروید (`D88`)، تک‌محوری جهت در تنظیمات (`D48`) و فال‌بک اکید آزمون (`D44`):**
    - هم‌ترازسازی `DEFAULT_SETTINGS`، `mergeSettings`، `reviewSetup` و UI وب با `SettingsRepository.kt` اندروید (`themeMode = DARK`، `difficultyThreshold = 2`، `defaultQuizLevel = BEGINNER`، `quizAutoAdvanceSeconds = 5`، `ttsAutoPlay = true`، `reviewAlgorithm = FSRS`، `desiredRetention = 0.90`).
    - حذف دکمه‌های تغییر جهت از هدر خانه، تنظیمات مرور و فیلتر کتابخانه وب (`D48`).
    - اعمال فال‌بک خودکار آزمون ۴ گزینه‌ای به فلش‌کارت در کمبود گزینه‌های گمراه‌کننده (`D44`)، شرط حداقل ۵ سؤال برای آزمون بی‌نقص در دستاوردهای وب، بستن خودکار نشست‌های نیمه‌کاره (`ABANDONED`) و جداسازی آمار دشواری/پیش‌بینی/دسته‌ها بر اساس جهت فعال.
  - **ایمن‌سازی بازیابی بکاپ (`BackupRepository.kt` و `main.js`):**
    - ادغام غیرمخرب پیشرفت دستاوردها و سطوح دشواری بر اساس `updatedAt` و حفظ دائمی `hasReachedVeryHard` و فراخوانی خودکار همگام‌سازی ابری پس از بازیابی (`SettingsViewModel.kt` و `MainViewModel.kt`).
- **تست‌ها:**
  - افزودن تست‌های واحد در `CloudSyncUnitTest.kt`، `AchievementEngineLogicTest.kt`، `BackupRepositoryTest.kt`، `MigrationTest.kt`، `tests/domain-algorithms.test.mjs` و `tests/run.php` و عبور موفق تست‌های اندروید (`gradle -p android-reference :app:testDebugUnitTest`) و تست‌های وب/الگوریتم (`node --test tests/domain-algorithms.test.mjs`؛ ۲۱ تست موفق).

---

### [رفع باگ بازگشت زودهنگام واژگان زمان‌بندی‌شده و اصلاح همگام‌سازی/نمایش سررسید] - ۲۰۲۶-۱۲-۰۶ (۱۴۰۵/۰۹/۱۵)
- **رفع اشکال ریشه‌ای (Bug Fixes — Android, Backend & Web):**
  - **جلوگیری از بازگشت زودهنگام واژگان ۵۰–۶۰ روزه در حالت `LEARNED` اندروید (`LearningDao.kt`):** اصلاح شرط بخش `LEARNED` در `getLearnedAvailableCountFlow`، `getFilteredCandidateConceptIds`، `getFilteredCandidateConceptIdsByOppositeTier`، `countFilteredCandidates` و `getFilteredDifficultyBreakdown` به‌طوری‌که واژگان SM-2/FSRS با فاصله `>= ۳۰` روز که به مرحله `LEARNED` ارتقا یافته‌اند، تا پیش از رسیدن به تاریخ `nextReviewDay` هرگز دوباره وارد مرور `LEARNED` نشوند (`(ls.nextReviewDay IS NULL AND ls.sm2Repetitions = 0 AND ls.fsrsReps = 0) OR (ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= :todayDayString)`).
  - **محافظت سه‌لایه همگام‌سازی و جلوگیری از بازنویسی وضعیت تمرین‌شده با «سررسید امروز» (`CloudSyncManager.kt`، `SyncService.php` و `web/js/core/sync.js`):**
    - سخت‌گیری قوانین LWW با کنترل دقیق `clientUpdatedAt` (رد کامل رکوردهای دارای `clientUpdatedAt <= 0` یا قدیمی‌تر هنگام وجود وضعیت تمرین‌شده، و تفکیک تساوی زمانی به نفع `nextReviewDay` دیرتر) در هر سه لایه اندروید، سرور PHP و وب.
    - بازیابی ایمن `nextReviewDay` در زمان دریافت/ثبت وضعیت‌های تمرین‌شده غیر-`LEARNED` تا مقادیر `null` هرگز به‌صورت کاذب باعث «سررسید امروز» نشوند.
  - **همگام‌سازی ابری خروجی ادغام ممیزی و مهاجرت بذر (`VocabularyAuditService.kt`، `SeedImporter.kt`، `VocabularyRepository.kt` و `MainViewModel.kt`):** ثبت تغییرات ادغام‌شده `learningStates` و `difficultyStates` تمرین‌شده در `SyncOutboxRecorder` برای جلوگیری از بازگشت رکوردهای قدیمی سرور؛ همچنین ترجیح جدیدترین `updatedAt` در مهاجرت رکوردهای تکراری `SeedImporter`.
  - **تازه‌سازی آنی جزئیات واژه در کتابخانه اندروید (`LibraryViewModel.kt` و `MainViewModel.kt`):** افزودن `refreshSelectedWordDetailIfOpen()` پس از ثبت پاسخ مرور و تکمیل همگام‌سازی ابری برای حذف نمایش تاریخ سررسید قدیمی در دیالوگ جزئیات واژه.
  - **یکسان‌سازی صف مرور و نمایش سررسید در وب (`web/js/core/reviewEngine.js` و `web/js/ui/views.js`):** حذف کارت‌های سررسیدنشده (`practicedNotDue` و `stageMatches` آینده) و اعمال قفل مرور هم‌روز (`lastReviewedDay !== today`) در `buildReviewSession` و `computeDashboardStats`، به‌همراه نمایش دقیق `nextReviewDay` و دشواری در هر دو جهت `NORMAL` و `REVERSE` در مودال جزئیات واژه.
- **تست (Tests):**
  - افزودن تست‌های رگرسیون در `tests/domain-algorithms.test.mjs` و اجرای موفق `:app:testDebugUnitTest` و `node --test tests/domain-algorithms.test.mjs`.

---

### [بهینه‌سازی سرعت شروع آزمون ۴ گزینه‌ای و نشست مرور] - ۲۰۲۶-۱۲-۰۶ (۱۴۰۵/۰۹/۱۵)
- **بهبود کارایی (Performance):**
  - **یکپارچه‌سازی و دسته‌ای‌سازی کوئری‌های جلسه در `ReviewRepository.kt`:** جایگزینی حلقه `N+1` (~۵۰۰ کوئری تک‌به‌تک در `fetchCardsForSession` برای ۱۰۰ کارت) با کوئری‌های دسته‌ای (`getConceptsByIds`، `getContentsForConcepts`، `getLearningStatesForConceptsByDirection` در `LearningDao`، `getDifficultyStatesForConcepts` و `getAllCategories`) و اشتراک‌گذاری متادیتای بارگذاری‌شده با `generateQuizQuestions` به‌همراه به‌روزرسانی/حذف دسته‌ای در `ReviewSessionDao`.
  - **حذف اسکن‌های سنگین `ORDER BY RANDOM()` روی جدول `contents`:** جایگزینی `getContentsByCategories` و `getRandomContents` با نمونه‌گیری شاخص‌محور سریع روی `ConceptDao.getActiveConceptCategoryMeta()` و `getAllConceptCategories()` و واکشی انحصاری زبان مقصد از طریق `ConceptDao.getContentsForConceptsByLanguage(...)` (با حفظ مسیر جایگزین برای ماک‌های تستی).
  - **بهینه‌سازی موتور امتیازدهی و برخورد معنایی (`QuizDistractorScorer.kt` و `ReviewRepository.kt`):**
    - پیش‌پردازش یک‌باره `quizTokens` و حذف اجراهای تکراری Regex در `precomputeSemantic`، حذف تخصیص `HashSet` در `hasTokenSetCollision` و `tokenJaccard`، و افزودن نسخه با ورودی `PrecomputedSemantic` برای `calculateConfusability` و `quizLexicalSimilarity` با خروجی کاملاً یکسان با فرمول `۵۵/۲۵/۲۰`.
    - پیش‌دسته‌بندی استخر انحرافی بر اساس دسته‌بندی و نوع مدخل (`poolByCategory`، `poolByEntryType` و `shuffledPool`) پیش از حلقه سؤالات برای حذف ۴۰۰ بار `shuffled()` و فیلتر کامل استخر در جلسات ۱۰۰ سؤالی.
  - **بهبود تجربه کاربری (`ReviewViewModel.kt`، `MainViewModel.kt`، `MainActivity.kt` و `ReviewSetupScreen.kt`):** افزودن وضعیت `isStartingSession`، جلوگیری از لمس تکراری دکمه شروع و نمایش نشانگر انتظار (`CircularProgressIndicator`) با رشته دوزبانه `review_setup_starting` در زمان آماده‌سازی جلسه.
- **تست (Tests):**
  - افزودن تست‌های تطابق عددی و بنچمارک `۱۰۰ × ۲۴۰` در `QuizDistractorScoringTest.kt` و عبور کامل `:app:testDebugUnitTest`.

---

## 2.5.2

- Added 34 educational vocabulary groups and opt-in related flashcard review for web and Android.
- Fixed the admin schema check so existing servers can apply the pending relations migration.
- Added an admin action that inserts missing official links between published concepts without replacing vocabulary content or study history.
- Updated web synchronization to refresh cached relations when their count changes within the same vocabulary revision.
- Set Android version name to 2.5.2 and version code to 124.

### [نسخه ۲.۵.۱] - ۲۰۲۶-۱۲-۰۴ (۱۴۰۵/۰۹/۱۳)

- کد ساخت اندروید برای نسخهٔ ۲.۵.۱ برابر `123` بود.

### اصلاح کالیبراسیون خودکار برای گوشی‌هایی که بازبینی ۱۲۴ را با APK قبلی دریافت کرده بودند (کد نسخه: ۱۲۳)
- **رفع اشکال (Fixes):**
  - **تشخیص خودکار نسخه‌های کالیبره‌نشده `rev_124` در `SeedImporter.kt`:** افزودن متد `shouldReimportForSeedUpgrade(totalCount, installedVersion, installedRevision)` در `SeedImporter`؛ در دستگاه‌هایی که پیش از نصب APK جدید، بازبینی `124` را از سرور با `seedVersion = "rev_124"` دریافت کرده بودند (`installedRevision == 124 && installedVersion != "13307_v2.5.0"`), بلافاصله در اولین اجرای نسخه `2.5.1` بذر کالیبره‌شده `13307_v2.5.0` به‌صورت غیرمخرب روی کارت‌های تمرین‌نشده اعمال می‌شود، در حالی که به‌روزرسانی‌های آنلاین آینده (`125+`) هرگز بازنویسی نخواهند شد.
  - **ارتقای شماره نسخه برنامه (`app/build.gradle.kts`):** افزایش `versionCode` از `122` به `123` و `versionName` به `"2.5.1"` برای نصب جایگزین روان و مستقیم روی نسخه قبلی.
- **تست و مستندات (Tests & Documentation):**
  - افزودن تست واحد `shouldReimportForSeedUpgrade triggers recalibration on rev_124 without overwriting future revisions` در `RemoteSeedUpdateTest.kt` و هم‌گام‌سازی `README.md`، `docs/API_AND_DEPLOYMENT.md`، `android-reference/README.md`، `android-reference/docs/CHANGELOG.md` و `android-reference/docs/Yadin-Specification1-1.md`.
  - **همگام‌سازی بسته انتشار بذر آنلاین واژگان (`android-reference/seed/`):** اجرای `gradle packageRemoteSeed` و به‌روزرسانی `seed_manifest.json` و `vocabulary_seed.json.gz` به بازبینی `124` (نسخه `13307_v2.5.0`، حجم `3,917,372` بایت، امضای SHA-256: `0964acbecdecf38959940b01d17da008ca1162401c5761f5a18b4caae1b6f244`) منطبق با فایل بذر کالیبره‌شده `app/src/main/assets/seed/vocabulary_seed.json` و پاس شدن ۱۰۰٪ آزمون `RemoteSeedUpdateTest`.

---

### [نسخه ۲.۵.۰] - ۲۰۲۶-۱۲-۰۴ (۱۴۰۵/۰۹/۱۳)

### کالیبراسیون جامع سطح سختی واژگان، یکسان‌سازی کامل سرور/گیت‌هاب/اندروید/وب (بازبینی ۱۲۴ با ۱۳,۳۰۷ مفهوم) و ابزار کالیبراسیون دسته‌ای ادمین
- **کالیبراسیون سطح سختی و پالایش کامل بانک مرجع (`vocabulary_seed.json`, `seed_manifest.json`, `vocabulary_seed.json.gz`):**
  - **ارزیابی دقیق ۱,۶۱۲ مفهوم کالیبره‌نشده (`D62–D69`, `D95`):** استخراج و بررسی نسخه زنده سرور (`yadin.manico.es`) و اعمال **۱,۶۱۲ انتقال یکنوای سطح دشواری** بدون هیچ‌گونه تنزل سطح واژگان `HARD` یا `VERY_HARD` و بدون دست‌کاری واژگان شخصی کاربران:
    - `EASY -> MEDIUM`: **۱,۰۴۷** مفهوم (`۲,۰۹۴` رکورد)
    - `EASY -> HARD`: **۳۴۲** مفهوم (`۶۸۴` رکورد)
    - `MEDIUM -> HARD`: **۱۳۳** مفهوم (`۲۶۶` رکورد)
    - `EASY -> VERY_HARD`: **۶۴** مفهوم (`۱۲۸` رکورد)
    - `MEDIUM -> VERY_HARD`: **۲۶** مفهوم (`۵۲` رکورد)
  - **ادغام قطعی ۵ جفت تکراری باقی‌مانده سرور:** یکپارچه‌سازی ۵ جفت تکراری (`la planilla`، `aparcamiento`، `de seguridad`، `de inflado` و `asimilado de moto`) و افزودن شناسه‌های فرعی به `obsoleteConceptIds` (`۲۲۲` شناسه منسوخ؛ صفر خطای ممیزی در `VocabularyAuditServiceTest`).
  - **تثبیت بسته مرجع (`13307_v2.5.0`, بازبینی `124`):** شامل **۱۳,۳۰۷ مفهوم فعال**، **۴۲,۰۳۶ محتوا** (`۲۸,۷۲۹` ترجمه فارسی)، **۱۲,۱۹۶ نگاشت دسته‌بندی** و **۲۶,۶۱۴ رکورد متقارن دشواری** با توزیع نهایی هر جهت (`EASY: 803`، `MEDIUM: 4,695`، `HARD: 7,016`، `VERY_HARD: 793`).
- **به‌روزرسانی همگام‌سازی افزایشی اندروید (`CloudSyncManager.kt` و `SeedImporter.kt`):**
  - ارتقای `CURRENT_SEED_VERSION = "13307_v2.5.0"` و `CURRENT_BUNDLED_SEED_REVISION = 124`.
  - افزودن `CloudSyncManager.resolveCalibratedDifficultyUpdate(...)` در مسیر اعمال تغییرات افزایشی سرور تا در زمان دریافت کالیبراسیون‌های جدید، کارت‌های تمرین‌نشده (`consecutiveCorrect == 0 && consecutiveWrong == 0 && !hasReachedVeryHard`) به‌صورت یکنوا در هر دو جهت به سطح دشواری کالیبره‌شده جدید ارتقا یابند بدون آنکه هیچ کارت تمرین‌شده‌ای تغییر کند یا سطحی کاهش یابد.
- **ابزار کالیبراسیون ادمین وب و API دسته‌ای سرور:**
  - افزودن endpoint ادمین `PUT /api/v1/admin/vocabulary/drafts/batch` (`AdminVocabularyDraftService::stageBatch`، `VocabularyController::stageDraftsBatch`، `App.php`) برای ثبت تراکنشی و اتمیک تا ۵۰۰ پیش‌نویس در هر درخواست (با بازگشت کامل `409 CONFLICT` در صورت وجود مفهوم خصوصی کاربر).
  - افزودن ماژول `web/js/domain/vocabularyDifficultyAudit.js` و دکمه **«کالیبراسیون سطح سختی 🎯»** در پنل مدیریت وب همراه با مودال پیش‌نمایش و ارسال دسته‌ای به صف انتشار جهت انتشار یک‌جا در یک بازبینی.
- **تست و تضمین کیفیت (Testing):**
  - تمامی **۱۵۰ تست واحد اندروید** (`VocabularyAuditServiceTest.testSeedJsonHasZeroAuditIssues` و `RemoteSeedUpdateTest` شامل تست ارتقای یکنوای `resolveCalibratedDifficultyUpdate`) و **۱۴ تست الگوریتم JS** (`tests/domain-algorithms.test.mjs`) با موفقیت گذرانده شدند و سناریوهای API دسته‌ای به `tests/run.php` اضافه شد.

---

### [نسخه ۲.۴.۰] - ۲۰۲۶-۱۱-۲۶ (۱۴۰۵/۰۹/۰۵)

### به‌روزرسانی آنلاین و مستقیم بانک واژگان از مخزن گیت‌هاب بدون نیاز به نصب APK جدید (کد نسخه: ۱۲۱)
- **ویژگی‌های جدید (Features):**
  - **موتور دریافت و اعتبارسنجی به‌روزرسانی آنلاین (`RemoteSeedUpdateRepository.kt` و `SeedManifestParser`):**
    - اتصال امن و تقاضامحور از طریق `HTTPS` به مانیفست رسمی در مخزن گیت‌هاب (`https://raw.githubusercontent.com/manidigit/Yadin/main/seed/seed_manifest.json`) بدون نیاز به کتابخانه شبکه‌ای سنگین و بدون هیچ‌گونه سرور یا هزینه میزبانی.
    - دانلود بسته فشرده `GZIP` (`seed/vocabulary_seed.json.gz` با حجم ~۳.۷۴ مگابایت به جای ~۱۸ مگابایت خام) همراه با گزارش زنده درصد دانلود.
    - **اعتبارسنجی امنیتی SHA-256 و پشتیبان ایمنی خودکار:** بررسی دقیق امضای `SHA-256` فایل دانلودشده پیش از هرگونه دستکاری در دیتابیس، ایجاد خودکار فایل پشتیبان ایمنی (`BackupRepository.createSafetyBackup()`) و سپس همگام‌سازی درون‌جا با حفظ ۱۰۰٪ پیشرفت مطالعه، تاریخچه مرور، نشست‌ها و واژگان شخصی کاربر.
  - **کنترل بازبینی عددی در موتور همگام‌سازی (`SeedImporter.kt`):**
    - افزودن کلید `seedRevision` (`CURRENT_BUNDLED_SEED_REVISION = 120`) و متد `importSeedFromStream(...)` برای همگام‌سازی ایمن از هر جریان ورودی (`assets` یا فایل دانلودشده) و ممانعت قطعی از بازنویسی نسخه آنلاین جدیدتر توسط بذر قدیمی‌تر داخل APK در اجراهای بعدی.
  - **رابط کاربری اختصاصی در صفحه تنظیمات (`SettingsScreen.kt`، `SettingsViewModel.kt`، `MainViewModel.kt` و `MainActivity.kt`):**
    - افزودن کارت **«به‌روزرسانی آنلاین بانک واژگان»** با نمایش نسخه و شماره بازبینی نصب‌شده، دکمه **«بررسی به‌روزرسانی جدید»**، دیالوگ نمایش جزئیات نسخه جدید (تعداد کل واژگان، حجم فایل فشرده، تاریخ انتشار و فهرست تغییرات دوزبانه)، نوار پیشرفت زنده دانلود/همگام‌سازی و بنرهای وضعیت موفقیت/به‌روزبودن/خطا با پوشش کامل فارسی و انگلیسی در `strings.xml`.
  - **بسته‌بندی خودکار انتشار بانک واژگان (`build.gradle.kts` و `seed/`):**
    - تولید فایل‌های استاتیک `seed/vocabulary_seed.json.gz` و `seed/seed_manifest.json` در ریشه مخزن و افزودن تسک خودکار `gradle packageRemoteSeed` جهت تولید یک‌مرحله‌ای بسته فشرده و مانیفست برای به‌روزرسانی‌های آینده.
  - **مجوز شبکه (`AndroidManifest.xml`):**
    - افزودن مجوز `android.permission.INTERNET` صرفاً برای قابلیت اختیاری به‌روزرسانی آنلاین بانک واژگان (هسته مرور و یادگیری برنامه همچنان ۱۰۰٪ آفلاین است).
- **تست و تضمین کیفیت (Testing):**
  - افزودن تست‌های واحد `RemoteSeedUpdateTest.kt` برای اعتبارسنجی پارس JSON مانیفست، رد آدرس‌های غیر-HTTPS و SHA-256 نامعتبر، مقایسه `seedRevision` و تست انطباق بایت‌به‌بایت `seed/seed_manifest.json` و `seed/vocabulary_seed.json.gz` با بانک پایه.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D96`، به‌روزرسانی اصل ۲ و ۳ بخش ۱.۱ و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.4.0` (کد نسخه: `121`).
  - ثبت تصمیمات `D97`، `D98` و `D99` و تدوین کامل **بخش ۱۵ سند مشخصات (`docs/Yadin-Specification1-1.md`، بخش‌های ۱۵.۱ تا ۱۵.۱۸)** شامل: ممیزی فنی تبدیل یادین به سامانه چندکاربره، تصمیمات ثابت معماری (`UUID` پایدار کاربر و دستگاه و تفکیک تنظیمات حساب از تنظیمات دستگاه)، ساختار ۵بخشی دیتابیس مرکزی MySQL (بخش‌های A تا E)، قرارداد کامل ۵بخشی REST API (`/api/v1/`) با انتشار دومرحله‌ای (`validate`/`publish`) و جداسازی `push`/`pull`، سیاست حل تعارض رویدادمحور (`Append-only` و رد `Last-Write-Wins` برای وضعیت یادگیری)، قوانین مهاجرت غیرمخرب Room از نسخه ۱۱ با ۳ انتخاب صریح کاربر، نقشه اجرایی ۶ فازی (فاز صفر تا پنج)، ۱۰ معیار پذیرش نهایی و فهرست ۸ سند مرجع فاز صفر.

---

### [نسخه ۲.۳.۱] - ۲۰۲۶-۱۱-۲۶ (۱۴۰۵/۰۹/۰۵)

### بازبینی و طبقه‌بندی سطح دشواری ۷۲۲ مفهوم تازه‌اضافه‌شده دارای سطح «آسان» به سطوح «متوسط» و «سخت» (بدون «خیلی سخت») (کد نسخه: ۱۲۰)
- **کالیبراسیون سطح دشواری واژگان جدید (`app/src/main/assets/seed/vocabulary_seed.json`):**
  - **محدوده دقیق و ایمن:** بررسی انحصاری **۷۲۲ مفهوم جدید** اضافه‌شده در نسخه ۲.۳.۰ که به‌صورت گروهی با سطح `EASY` ثبت شده بودند (`concepts[12613:]`)؛ بدون هیچ‌گونه تغییر در مفاهیم قبلی (`0..12612`)، بدون تغییر در متن کلمات، معانی، یادداشت‌ها یا دسته‌بندی‌ها و با حفظ صفر ماندن شمارنده‌ها (`consecutiveCorrect = 0`، `consecutiveWrong = 0`).
  - **نتیجه طبقه‌بندی متقارن در هر دو جهت (`NORMAL` و `REVERSE`):**
    - **تثبیت در سطح «آسان» (`EASY`):** `۸۵` مفهوم پایه روزمره (A1/A2 و وام‌واژه‌های شفاف).
    - **انتقال به سطح «متوسط» (`MEDIUM`):** `۳۴۴` مفهوم (`۶۸۸` رکورد) شامل واژگان و عبارات کاربردی میان‌رده B1 در حوزه‌های سفر، هتل، سلامت، مسکن و رانندگی عمومی.
    - **انتقال به سطح «سخت» (`HARD`):** `۲۹۳` مفهوم (`۵۸۶` رکورد) شامل اصطلاحات کنایی و ضرب‌المثل‌های اسپانیایی، عبارات محاوره‌ای B2–C2، اصطلاحات تخصصی فنی خودرو و آیین‌نامه DGT، واژگان حقوقی/ملکی/پزشکی و ساختارهای پیچیده گرامری.
    - **انتقال به سطح «خیلی سخت» (`VERY_HARD`):** `۰` مورد (مطابق درخواست کاربر).
  - **توزیع متقارن جدید کل ۱۳,۳۴۲ مفهوم بانک پایه در هر جهت:** `EASY: 2,269`، `MEDIUM: 3,813`، `HARD: 6,555` و `VERY_HARD: 705` (مجموع ۲۶,۶۸۴ رکورد `difficultyStates`).
- **همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای `CURRENT_SEED_VERSION` به `"13342_v2.3.1"` جهت اعمال خودکار ارتقای سطح دشواری روی دستگاه‌های موجود بدون آسیب به پیشرفت مطالعه کاربران.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D95` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.3.1` (کد نسخه: `120`).

---

### [نسخه ۲.۳.۰] - ۲۰۲۶-۱۱-۲۶ (۱۴۰۵/۰۹/۰۵)

### همگام‌سازی کامل بانک پایه واژگان با پشتیبان جدید (`۱۳,۳۴۲` مفهوم فعال)، ادغام ۱۵ کلمه تکراری و حفظ شمارنده‌های صفر و پیشرفت کاربران (کد نسخه: ۱۱۹)
- **به‌روزرسانی و پالایش بانک پایه واژگان (`app/src/main/assets/seed/vocabulary_seed.json`):**
  - **انتقال درون‌جای تغییرات بدون پاک‌کردن دیتابیس قبلی:** افزودن **۷۶۰ مفهوم واژگانی جدید** از `docs/yadin-backup.json` و اعمال تمام به‌روزرسانی‌های متون اسپانیایی (`۴۲۸` مورد)، ترجمه‌های فارسی (`۴۸۷` مورد)، یادداشت‌ها (`۶۸` مورد)، دسته‌بندی‌ها (`۵` مورد)، نوع ساختاری (`۱` مورد) و سطوح دشواری (`EASY`، `MEDIUM`، `HARD`، `VERY_HARD`) بدون اختلال در پیشرفت یادگیری، مراحل لایتنر/FSRS یا تاریخچه مرور کاربران.
  - **حفظ شمارنده‌های صفر و تقارن دشواری:** صفر نگه‌داشتن `consecutiveCorrect = 0` و `consecutiveWrong = 0` در تمامی رکوردهای بذر، و یکسان‌سازی متقارن سطح دشواری در دو جهت `NORMAL` و `REVERSE` (`EASY`: ۲,۹۰۶، `MEDIUM`: ۳,۴۶۹، `HARD`: ۶,۲۶۲، `VERY_HARD`: ۷۰۵ در هر جهت؛ مجموع **۲۶,۶۸۴** رکورد `difficultyStates`).
  - **ادغام قطعی ۱۵ مفهوم تکراری (۱۲ گروه ادغام) و حذف ۱ مدخل غیرفعال:**
    - کنارگذاشتن ۱ مدخل غیرفعال (`Miguel`) طبق تصمیم `D27` و ادغام قطعی ۱۵ مفهوم تکراری توسط قواعد `VocabularyAuditService` با اولویت حفظ شناسه‌های اصلی بانک قبلی (`Líquido refrigerante / Anticongelante`، `Motocicleta / Moto`، `Práctico / Examen práctico`، `Cilindrada / Centímetros cúbicos`، `Asimilado de moto / Derivado de moto`، `Máximo / máxima`، `Humo blanco / Humo blanco azulado`، `Caducar / Renovar`، `Desmontar / Cargarse algo` و ۳ جفت مفرد/جمع `El delantero / la delantera`، `Trasero / trasera` و `El inquilino / la inquilina` با انتقال فرم جمع به یادداشت).
    - ثبت مجموع **۱۷۹ شناسه منسوخ (`obsoleteConceptIds`)** برای انتقال خودکار تاریخچه مرور و پیشرفت کارت‌های ادغام‌شده در گوشی کاربران.
  - **آمار نهایی بانک پایه تثبیت‌شده:** **۱۳,۳۴۲ مفهوم فعال** (`WORD`: ۶,۴۴۲، `PHRASE`: ۴,۸۷۸، `SENTENCE`: ۲,۰۲۲)، **۴۲,۱۵۰ رکورد محتوا** (`۱۳,۳۴۲` مدخل اسپانیایی با `۲,۹۳۰` یادداشت + `۲۸,۸۰۸` ترجمه فارسی پالایش‌شده) و **۱۲,۲۱۱ نگاشت دسته‌بندی** در ۱۲ دسته‌بندی استاندارد؛ با عبور ۱۰۰٪ و صفر مورد خطا یا تکراری در `VocabularyAuditServiceTest`.
- **همگام‌سازی و پاک‌سازی (`SeedImporter.kt` و `docs/`):**
  - ارتقای `CURRENT_SEED_VERSION` به `"13342_v2.3.0"` و حد آستانه به `totalCount < 13300` در `SeedImporter.kt` جهت اعمال ایمن تغییرات روی دستگاه‌های موجود (به‌روزرسانی درون‌جا و ارتقای غیرکاهشی سطح سختی کارت‌های تمرین‌شده بدون ریست پیشرفت).
  - حذف فایل موقت پشتیبان `docs/yadin-backup.json`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D94` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.3.0` (کد نسخه: `119`).

---

### [نسخه ۲.۲.۰] - ۲۰۲۶-۱۱-۲۲ (۱۴۰۵/۰۹/۰۱)

### اولویت‌بندی سه‌لایه هوشمند صف مطالعه و آزمون در جهت برعکس (`REVERSE`) بر اساس پیشرفت جهت عادی (`NORMAL`) (کد نسخه: ۱۱۸)
- **ویژگی‌های جدید و بهبودها (Features & Enhancements):**
  - **کوئری اولویت‌دار سه‌لایه بر مبنای جهت مقابل (`LearningDao.getFilteredCandidateConceptIdsByOppositeTier`):**
    - افزودن کوئری تخصصی با اتصال `LEFT JOIN` روی جدول `learning_states` در جهت عادی (`NORMAL`) و حفظ ۱۰۰٪ تمام قوانین فعلی سررسید، قفل هم‌روز، نوع مرور و فیلترهای دسته‌بندی، سختی، ساختار و وضعیت تمرین؛ با تفکیک دقیق به ۳ لایه غیرهم‌پوشان:
      1. **لایه اول (`priorityTier = 1`):** واژگان واجد شرایطی که در جهت عادی به مرحله «یادگرفته» (`LEARNED`) رسیده‌اند.
      2. **لایه دوم (`priorityTier = 2`):** واژگان واجد شرایطی که در جهت عادی تمرین شده‌اند (`stage != 'LEARNED'` و `lastReviewedDay IS NOT NULL`).
      3. **لایه سوم (`priorityTier = 3`):** سایر واژگان واجد شرایط (جدید/تمرین‌نشده در جهت عادی) مطابق روال عادی فعلی.
  - **تکمیل آبشاری ظرفیت جلسه با حفظ پخش دسته‌بندی درون هر لایه (`ReviewRepository.kt`):**
    - ارتقای `createFilteredSession` برای اجرای `selectReversePrioritizedConceptIds` در جهت `CardDirection.REVERSE` (برای هر دو حالت فلش‌کارت و آزمون) به‌طوری که تا سقف `maxCards` ابتدا از لایه ۱، در صورت کسری از لایه ۲ و در پایان از لایه ۳ به‌صورت تصادفی و با پخش متوازن دسته‌بندی‌ها (`selectAndInterleaveByCategory`) پر شود؛ بدون هیچ تغییری در رفتار جهت عادی (`NORMAL`).
- **تست و تضمین کیفیت (Testing):**
  - افزودن ۵ تست واحد جدید در `ReviewQueueLogicTest.kt` برای اعتبارسنجی طبقه‌بندی `resolveOppositeProgressTier` و تکمیل آبشاری، عدم تکرار، پخش دسته‌بندی و فال‌بک `selectPrioritizedInterleavedTiers`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D93` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.2.0` (کد نسخه: `118`).

---

### [نسخه ۲.۱.۰] - ۲۰۲۶-۱۱-۱۰ (۱۴۰۵/۰۸/۱۹)

### انتخاب کاملاً تصادفی کلمات و پخش متوازن دسته‌بندی‌ها در جلسات مرور فلش‌کارت و آزمون (کد نسخه: ۱۱۷)
- **ویژگی‌های جدید و بهبودها (Features & Enhancements):**
  - **انتخاب کاملاً تصادفی واژگان از میان تمام کلمات واجد شرایط (`LearningDao.kt`):**
    - جایگزینی ترتیب قطعی پایگاه داده با `ORDER BY RANDOM() LIMIT :limit` در کوئری `getFilteredCandidateConceptIds` برای تمامی انواع مرور (`FSRS`، `SM-2`، `روزانه`، `هفتگی`، `ماهانه`، `تصادفی` و `یادگرفته`) و فیلترهای منبع (`کل کلمات`، `تمرین‌شده‌ها` و `تمرین‌نشده‌ها`) تا کلمات به ترتیب درج در دیتابیس یا با توالی تکراری ثابت در جلسات بعدی ظاهر نشوند.
  - **الگوریتم پخش و تنوع دسته‌بندی‌های موضوعی در چیدمان جلسه (`ReviewRepository.kt`):**
    - واکشی استخر تصادفی گسترده‌تر (`maxCards * 4` تا سقف ۴۰۰ کارت) در `createFilteredSession` و پیاده‌سازی الگوریتم `selectAndInterleaveByCategory` / `interleaveCandidateItems` برای توزیع لابه‌لای دسته‌بندی‌های موضوعی و ساختار واژگان (`WORD`، `PHRASE`، `SENTENCE`)، به‌گونه‌ای که در جلسات فلش‌کارت و آزمون چهارگزینه‌ای، کلمات هم‌دسته پشت سر هم قرار نگیرند.
- **تست و تضمین کیفیت (Testing):**
  - افزودن تست واحد در `AchievementEngineLogicTest.kt` جهت راستی‌آزمایی عدم تکرار پشت‌سرهم دسته‌بندی‌ها و تصادفی‌بودن خروجی `interleaveCandidateItems`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D92` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.1.0` (کد نسخه: `117`).

---

### [نسخه ۲.۰.۰] - ۲۰۲۶-۱۱-۱۰ (۱۴۰۵/۰۸/۱۹)

### حذف کلمات غیرسررسید از آمار فیلترها و یکسان‌سازی کامل جمع «تمرین‌شده‌ها + تمرین‌نشده‌ها = کل کلمات» در صفحه تنظیمات مرور (کد نسخه: ۱۱۶)
- **اصلاحات و بهبودها (Fixes & Enhancements):**
  - **اعمال شرط سررسید مرور (`nextReviewDay <= today`) بر روی تمامی فیلترهای صفحه تنظیمات مرور (`LearningDao.kt`، `ReviewRepository.kt`، `ReviewViewModel.kt`، `MainViewModel.kt`، `MainActivity.kt` و `ReviewSetupScreen.kt`):**
    - اعمال شرط فرارسیدن زمان مرور بر روی فیلتر **«تمرین‌شده‌ها» (`PRACTICED`)** در `countFilteredCandidates` و `getFilteredCandidateConceptIds` تا کلماتی که هنوز موعد مرور بعدی‌شان نرسیده است در آمار فیلترها یا جلسه مرور نیایند و جمع **«تمرین‌شده‌ها + تمرین‌نشده‌ها»** در هر حالتی دقیقاً برابر با **«کل کلمات»** باشد.
    - افزودن کوئری `getFilteredDifficultyBreakdown` و جریان `setupDifficultyCounts` تا شمارنده ۴ درجه سختی (**آسان، متوسط، سخت، خیلی سخت**) در صفحه تنظیمات مرور نیز منحصراً کلمات سررسیدشده‌ی منطبق با منبع، دسته‌بندی و ساختار انتخابی (`کلمه / اصطلاح / جمله`) را نمایش دهد.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D91` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `2.0.0` (کد نسخه: `116`).

---

### [نسخه ۱.۹۹.۰] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### بازنگری و کالیبراسیون پله‌های دستاوردهای واژگانی (`VOCABULARY` و `RETENTION`) متناسب با بانک ۱۲,۵۹۸ واژه‌ای (کد نسخه: ۱۱۵)
- **ویژگی‌های جدید و بهبودها (Features & Enhancements):**
  - **ارتقای آستانه‌های عددی دستاوردهای وابسته به تعداد واژگان در بخش پیشرفت (`Enums.kt`، `ReviewRepository.kt` و `strings.xml`):**
    - ارتقای ۴ سطح دسته **«دایره کلمات» (`VOCABULARY` - واژگان تمرین‌شده)** از `(۱۰۰، ۵۰۰، ۲,۰۰۰، ۵,۰۰۰)` به **`(۲۵۰، ۱,۵۰۰، ۵,۰۰۰، ۱۰,۰۰۰)` واژه**.
    - ارتقای ۴ سطح دسته **«کلمات یادگرفته لایتنر» (`RETENTION` - واژگان تثبیت‌شده در مرحله `LEARNED`)** از `(۱۰۰، ۵۰۰، ۲,۰۰۰، ۵,۰۰۰)` به **`(۲۵۰، ۱,۵۰۰، ۵,۰۰۰، ۱۰,۰۰۰)` واژه**.
    - حفظ پله‌های سه دسته دیگر شامل **«رگبار و مداومت» (`7، 30، 100، 365` روز)**، **«کلمات سخت» (`10، 50، 150، 500` واژه)** و **«مهارت آزمون» (`5، 20، 50، 100` آزمون بی‌نقص)**.
    - همگام‌سازی توضیحات فارسی و انگلیسی نشان‌ها در `values/strings.xml`، `values-fa/strings.xml` و `values-en/strings.xml` و تست‌های واحد `AchievementEngineLogicTest.kt`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D90` و به‌روزرسانی جدول بخش `6.17` در `docs/Yadin-Specification1-1.md`، `README.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.99.0` (کد نسخه: `115`).

---

### [نسخه ۱.۹۸.۰] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### بازنگری و طبقه‌بندی دقیق سطح دشواری ۴۱۴ واژه، اصطلاح و جمله آخر بانک واژگان (`vocabulary_seed.json`) و ارتقای `SeedImporter.kt` به `12598_v1.98.0` (کد نسخه: ۱۱۴)
- **بهبودها و همگام‌سازی بانک واژگان (Database & Seed Sync):**
  - **بازنگری تخصصی سطح دشواری ۴۱۴ مدخل `EASY` در انتهای بانک واژگان (`concepts[12048:]` در `app/src/main/assets/seed/vocabulary_seed.json`):**
    - حفظ **۱۱۲ مدخل** واقعاً ساده و پایه (سطح A1/A2، ضمایر، قیدهای پایه و جملات کوتاه روزمره) در سطح **`EASY` (آسان)**.
    - ارتقای **۱۸۵ مدخل** (واژگان سطح متوسط B1، اصطلاحات رایج مکالمه، واژگان عمومی رانندگی و جملات کاربردی) به سطح **`MEDIUM` (متوسط)** در هر دو جهت `NORMAL` و `REVERSE`.
    - ارتقای **۱۰۲ مدخل** (واژگان پیشرفته B2، اصطلاحات کنایی، عبارات فنی آیین‌نامه رانندگی و جملات شرطی/التزامی) به سطح **`HARD` (سخت)** در هر دو جهت `NORMAL` و `REVERSE`.
    - ارتقای **۱۵ مدخل** (کدهای فنی و تخصصی آیین‌نامه مانند `M1`، `M2`، `M3`، `N1`، `MMA`، `Damero`، اصطلاحات عامیانه نادر `Debuten`، `Dar canguelo`، `Lorenzo` و ضرب‌المثل‌های ادبی/جملات چندبندی پیچیده) به سطح **`VERY_HARD` (خیلی سخت)** در هر دو جهت `NORMAL` و `REVERSE`.
    - عدم تغییر مطلق در متن اسپانیایی، ترجمه فارسی، یادداشت، دسته‌بندی یا نوع مدخل‌ها (صرفاً به‌روزرسانی متقارن ۶۰۴ رکورد `difficultyStates` مربوط به ۳۰۲ مفهوم ارتقایافته؛ توزیع جدید کل ۱۲,۵۹۸ مفهوم: `EASY: 2,292`، `MEDIUM: 3,506`، `HARD: 6,256`، `VERY_HARD: 544`).
- **ارتقای ایمپورتر بذر (`SeedImporter.kt`):**
  - ارتقای `CURRENT_SEED_VERSION` از `"12598_v1.95.1"` به **`"12598_v1.98.0"`** جهت همگام‌سازی خودکار سطوح دشواری جدید در پایگاه داده گوشی کاربر هنگام نصب نسخه جدید.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D89` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.98.0` (کد نسخه: `114`).

---

### [نسخه ۱.۹۷.۰] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### به‌روزرسانی تنظیمات پیش‌فرض برنامه (`FSRS`، آستانه ۲، پخش خودکار تلفظ، فلش‌کارت، سطح مبتدی و ۵ ثانیه) و پاک‌سازی منابع مرده (کد نسخه: ۱۱۳)
- **ویژگی‌های جدید (Features):**
  - **تنظیم مقادیر پیش‌فرض برنامه مطابق استاندارد جدید (`SettingsRepository.kt`، `SettingsViewModel.kt`، `SettingsScreen.kt`، `ReviewSetupScreen.kt` و `Enums.kt`):**
    - آستانه پاسخ‌های متوالی جهت تغییر سطح سختی (`difficultyThreshold`): **`۲`**
    - الگوریتم زمان‌بندی مرور پیش‌فرض (`reviewAlgorithm`): **`FSRS (مدل حافظه DSR مدرن)`** با نرخ هدف ماندگاری حافظه **`۹۰٪ (0.90)`**
    - جهت پیش‌فرض مطالعه کارت‌ها (`appLanguageDirection = NORMAL` / `es-fa`) و زبان رابط کاربری (`uiLanguage = fa`)
    - فعال‌سازی دکمه تلفظ صوتی (`ttsEnabled = true`)، پخش خودکار تلفظ در شروع کارت (`ttsAutoPlay = true`) و سرعت خوانش صوتی **`۱.۰x (1.0f)`**
    - عدم نمایش دسته‌بندی روی کارت مرور و آزمون (`showCategoryInReview = false`)، حالت مرور پیش‌فرض **`فلش‌کارت تعاملی (FLASHCARD)`**، سطح پیش‌فرض آزمون **`مبتدی (BEGINNER)`** و رفتن خودکار به سؤال بعدی آزمون روی **`۵ ثانیه (5)`**
- **اصلاحات و باگ‌زدایی (Fixes):**
  - اصلاح بازه `quizAutoAdvanceSeconds` از `1..10` به `0..10` در `SettingsRepository.kt` جهت پشتیبانی کامل از گزینه «خاموش (`0`)».
  - حذف فایل‌ها و آرتیفکت‌های موقت و پاک‌سازی رشته‌ها و ایمپورت‌های بلااستفاده (`review_setup_sm2_title`، `review_setup_fsrs_title` و `ExposedCategoryDropdown` در `ReviewSetupScreen.kt`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D88` و به‌روزرسانی جدول تنظیمات بخش ۹ در `docs/Yadin-Specification1-1.md`، `README.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.97.0` (کد نسخه: `113`).

---

### [نسخه ۱.۹۶.۰] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### تفکیک پویای فیلترهای منبع کلمات در صفحه مرور بر اساس الگوریتم انتخاب‌شده در تنظیمات (کد نسخه: ۱۱۲)
- **ویژگی‌های جدید (Features):**
  - **نمایش هوشمند فیلترهای منبع کلمات در صفحه تنظیمات مرور (`ReviewSetupScreen.kt`، `LearningDao.kt`، `ReviewRepository.kt` و `Enums.kt`):**
    - زمانی که در تنظیمات برنامه الگوریتم زمان‌بندی روی **«یادین» (`YADIN`)** قرار دارد، در کارت «منبع کلمات و تکرار فاصله‌دار» فقط ۵ گزینه **روزانه، هفتگی، ماهانه، تصادفی و یادگرفته** نمایش داده می‌شوند و گزینه‌های مرور هوشمند `SM-2` و `FSRS` نمایش داده نمی‌شوند.
    - زمانی که در تنظیمات برنامه الگوریتم **«FSRS (مدل حافظه DSR مدرن)»** یا **«SM-2»** انتخاب شده باشد، ۵ گزینه روزانه، هفتگی، ماهانه، تصادفی و یادگرفته برداشته شده و به جای آن‌ها ۳ فیلتر **کل کلمات (`SmartPracticeFilter.ALL`)**، **تمرین‌شده‌ها (`SmartPracticeFilter.PRACTICED`)** و **تمرین‌نشده‌ها (`SmartPracticeFilter.UNPRACTICED`)** نمایش داده می‌شوند.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D87` و همگام‌سازی `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.96.0` (کد نسخه: `112`).

---

### [نسخه ۱.۹۵.۱] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### اصلاح عنوان نادرست «`El perdón / la perdona`» به «`El perdón`»، افزودن جفت کاذب به `SPANISH_FALSE_GENDER_PAIRS` و ارتقای `SeedImporter.kt` به `12598_v1.95.1` (کد نسخه: ۱۱۱)
- **اصلاحات و باگ‌زدایی (Fixes):**
  - اصلاح عنوان مدخل `ea68c283-8156-42af-be23-b2cd7e10ca39` در `vocabulary_seed.json` از ترکیب نادرست اسم و فعل «`El perdón / la perdona`» به فرم صحیح «`El perdón`» و حذف ترجمه فعلی نامرتبط «`می‌بخشد (سوم‌شخص مفرد)`» (تثبیت روی ۲۷,۰۷۷ ترجمه فارسی و ۳۹,۶۷۵ رکورد محتوا).
  - افزودن جفت `"perdon" to "perdona"` به `SPANISH_FALSE_GENDER_PAIRS` در `TextUtilities.kt` جهت جلوگیری از ادغام کاذب اسم مذکر با فعل صرف‌شده سوم‌شخص.
  - ارتقای `CURRENT_SEED_VERSION` به `"12598_v1.95.1"` در `SeedImporter.kt` جهت ادغام خودکار کارت تکراری `perdón` در گوشی کاربر با کارت استاندارد `El perdón`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D86` در `docs/Yadin-Specification1-1.md` و ارتقای نسخه به `1.95.1` (کد نسخه: `111`).

---

### [نسخه ۱.۹۵.۰] - ۲۰۲۶-۱۱-۰۹ (۱۴۰۵/۰۸/۱۸)

### همگام‌سازی کامل بانک واژگان با فایل پشتیبان جدید (`docs/yadin-custom-backup.json`)، افزودن ۲۳۶ مفهوم جدید (تثبیت روی ۱۲,۵۹۸ واژه) و ارتقای `SeedImporter.kt` به `12598_v1.95.0` (کد نسخه: ۱۱۰)
- **بهبودها و همگام‌سازی بانک واژگان (Database & Seed Sync):**
  - **همگام‌سازی جامع با `docs/yadin-custom-backup.json` در `app/src/main/assets/seed/vocabulary_seed.json`:**
    - افزودن ۲۳۶ مفهوم واژگانی جدید ثبت‌شده در نسخه پشتیبان گوشی کاربر به بانک پایه واژگان.
    - ثبت و ادغام ۴ مفهوم اسلش‌دار ادغام‌شده روی گوشی (`Autopista / Autovía`، `Motocicleta / Moto`، `Práctico / Examen práctico` و `Cilindrada / Centímetros cúbicos`) و ارتقای فهرست شناسه‌های منسوخ به **۱۶۳ شناسه منسوخ** (`obsoleteConceptIds`).
    - تثبیت بانک پایه روی **۱۲,۵۹۸ مفهوم فعال** (`WORD`: ۶,۱۵۳، `PHRASE`: ۴,۴۶۹، `SENTENCE`: ۱,۹۷۶)، **۲۷,۰۷۸ ترجمه فارسی پالایش‌شده**، **۳۹,۶۷۶ رکورد محتوا**، **۱۲,۲۰۷ نگاشت دسته‌بندی** و **۲۵,۱۹۶ وضعیت دشواری متقارن** (`NORMAL` و `REVERSE`).
    - اعتبارسنجی ۱۰۰٪ صحت داده‌ها با تست خودکار `testSeedJsonHasZeroAuditIssues` با **صفر مورد خطای ممیزی، صفر مورد نیاز به بازبینی دستی و صفر مورد تکراری**.
- **ارتقای ایمپورتر بذر (`SeedImporter.kt`):**
  - ارتقای `CURRENT_SEED_VERSION` به **`"12598_v1.95.0"`** و حد آستانه `totalCount < 12500` جهت اعمال قطعی و خودکار بانک جدید هنگام نصب روی نسخه قبلی بدون افت پیشرفت مطالعه.
  - حذف خودکار فایل موقت `docs/yadin-custom-backup.json`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D85` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.95.0` (کد نسخه: `110`).

---

### [نسخه ۱.۹۴.۱] - ۲۰۲۶-۱۱-۰۵ (۱۴۰۵/۰۸/۱۴)

### ارتقای `CURRENT_SEED_VERSION` به `"12362_v1.94.1"` در `SeedImporter.kt`، انتقال خودکار پیشرفت از کارت‌های تکراری و تثبیت دقیق ۱۲,۳۶۲ کلمه در گوشی کاربر (کد نسخه: ۱۰۹)
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **اجرای قطعی همگام‌سازی بذر و حذف ۴ کارت تکراری باقی‌مانده در گوشی کاربر (`SeedImporter.kt` و `VocabularyAuditService.kt`):**
    - در نسخه `1.94.0`، مقدار `CURRENT_SEED_VERSION` در خط ۵۴ فایل `SeedImporter.kt` روی `"12048_v1.93.0"` باقی مانده بود و به همین دلیل هنگام نصب آپدیت روی گوشی، تابع `shouldImportSeed()` اجرا نمی‌شد و ۴ کارت تکراری که تنها در `vocabulary_seed.json` ادغام شده بودند روی گوشی باقی می‌ماندند (`۱۲,۳۶۶` به جای `۱۲,۳۶۲`).
    - ارتقای `CURRENT_SEED_VERSION` به `"12362_v1.94.1"` و `totalCount < 12300` جهت اجرای قطعی همگام‌سازی به محض باز کردن برنامه.
    - افزودن منطق شناسایی کارت‌های منسوخ و تکراری غیربذر در `SeedImporter.kt` همراه با انتقال خودکار وضعیت یادگیری (`learning_states`)، سطح دشواری (`difficulty_states`) و تاریخچه مرور (`repointReviewHistory` و `repointReviewSessionItems`) به کارت اصلی بانک پایه پیش از حذف قطعی کارت‌های تکراری.
    - اولویت‌دهی به کارت قدیمی‌تر (`thenByDescending { it.concept.createdAt }`) در `VocabularyAuditService.selectPrimaryConcept` تا در ادغام‌های محلی همیشه شناسه اصلی بانک پایه حفظ شود.
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.94.1` (کد نسخه: `109`).

---

### [نسخه ۱.۹۴.۰] - ۲۰۲۶-۱۱-۰۵ (۱۴۰۵/۰۸/۱۴)

### همگام‌سازی کامل بانک واژگان (`vocabulary_seed.json`) با فایل پشتیبان جدید `docs/yadin-backup.json` (`12362_v1.94.0`)، افزودن ۳۱۴ مفهوم جدید، ادغام ۳۶ مفهوم تکراری، پاک‌سازی یادداشت‌های کاذب و ارتقای `SeedImporter.kt` (کد نسخه: ۱۰۸)
- **بهبودها و همگام‌سازی بانک واژگان (Database & Seed Sync):**
  - **همگام‌سازی با `docs/yadin-backup.json` در `app/src/main/assets/seed/vocabulary_seed.json`:**
    - افزودن ۳۱۴ مفهوم واژگانی جدید ثبت‌شده در فایل پشتیبان کاربر به بانک پایه.
    - شناسایی و ادغام ۳۶ مفهوم تکراری بین مفاهیم جدید (`EXTRA`) و شناسه‌های استاندارد بانک پایه (`SEED`) همراه با افزودن ۳۶ شناسه ادغام‌شده به لیست `obsoleteConceptIds` (مجموع **۱۵۹ شناسه منسوخ**).
    - تثبیت بانک پایه روی **۱۲,۳۶۲ مفهوم فعال** (`WORD`: ۶,۱۰۳، `PHRASE`: ۴,۳۴۷، `SENTENCE`: ۱,۹۱۲)، **۲۶,۲۶۰ ترجمه فارسی پالایش‌شده**، **۳۸,۶۲۲ رکورد محتوا**، **۱۲,۲۱۴ نگاشت دسته‌بندی** و **۲۴,۷۲۴ وضعیت دشواری متقارن** (`NORMAL` و `REVERSE`).
    - پاک‌سازی تمام یادداشت‌های کاذب `فرم جمع:` به‌جامانده از ادغام‌های نادرست قبلی (`la factura`، `India`، `Pareja`، `la música`، `La carretera`، `el objetivo`، `el bolso`، `el pasado` و ...) و پاک‌سازی ۲۱ یادداشت شماره‌دار/قدیمی مخدوش با حفظ کامل ۳۴ یادداشت جمع معتبر جدید (`Retrovisores`، `Ciclomotores`، `Patrullas escolares`، `Captafaros`، `Vehículos a motor` و ...) و تفکیک ترجمه‌های `El material` از `la materia`.
- **ارتقای الگوریتم پالایش و ایمپورتر بانک پایه (`VocabularyAuditService.kt`، `TextUtilities.kt` و `SeedImporter.kt`):**
  - افزودن لیست کلمات دارای تیلده تمایزدهنده اسپانیایی (`SPANISH_DIACRITICAL_TILDE_KEYS`: `cuando`/`cuándo`، `como`/`cómo`، `cual`/`cuál`، `que`/`qué`، `donde`/`dónde` و ...) در `VocabularyAuditService.kt` جهت جلوگیری از ادغام کلمات پرسشی و ربطی در گام بررسی اکسان‌ها.
  - افزودن جفت متمایز `"material" to "materia"` به `SPANISH_DISTINCT_NEAR_SPELLING_PAIRS` و حذف `سازه|` از `PERSIAN_SILENT_HEH_EI_REGEX` در `TextUtilities.kt` جهت حفظ املای صحیح `سازهای` (مانند `سازهای بادی برنجی`).
  - ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "12362_v1.94.0"` و `totalCount < 12300`) برای حذف قطعی تمام شناسه‌های منسوخ `obsoleteConceptIds` موجود در دیتابیس گوشی و بازنویسی یادداشت‌های خودکار/قدیمی مخدوش با یادداشت‌های تمیز بانک پایه.
  - افزودن تست واحد جامع `testSeedJsonHasZeroAuditIssues` در `VocabularyAuditServiceTest.kt` و حذف فایل موقت `docs/yadin-backup.json`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D84` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.94.0` (کد نسخه: `108`).

---

### [نسخه ۱.۹۳.۱] - ۲۰۲۶-۱۱-۰۵ (۱۴۰۵/۰۸/۱۴)

### رفع خطای تست واحد `VocabularyParserTest` در پایپ‌لاین GitHub Actions CI (`TextUtilities.kt`) (کد نسخه: ۱۰۷)
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رفع خطای `parseMergesMasculineAndFeminineEntriesWithSlashHeadword` در `VocabularyParserTest.kt`:**
    - پس از حذف تطابق زیررشته‌ای از `hasPersianTranslationOverlap` در نسخه `1.93.0` (برای جلوگیری از ادغام کاذب کلماتی مانند `هند` با `هندی` و `موسیقی` با `موسیقی‌دان`)، جفت‌های مذکر و مؤنثی که یک طرف آن‌ها دارای شاخص جنسیتی جداگانه بود (مانند `El director: مدیر` و `La directora: مدیر خانم، رئیسه`) در `neutralizePersianGenderTerms` یکسان‌سازی نمی‌شدند.
    - افزودن الگوی `PERSIAN_GENDER_QUALIFIER_WORDS_REGEX` در `TextUtilities.neutralizePersianGenderTerms` جهت حذف شاخص‌های جنسیتی مستقل (`خانم`، `آقا`، `مؤنث`، `مونث`، `مذکر`) در بررسی جفت‌های مذکر و مؤنث و عبور کامل تمامی ۱۲۸ تست واحد پروژه (`gradle :app:testDebugUnitTest`).
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.93.1` (کد نسخه: `107`).

---

### [نسخه ۱.۹۳.۰] - ۲۰۲۶-۱۱-۰۵ (۱۴۰۵/۰۸/۱۴)

### ادغام ۳۷ جفت تکراری واقعی در بانک واژگان (`vocabulary_seed.json`)، حفظ تمایز کلمات تعجبی/ندایی، و رفع کامل تشخیص‌های کاذب در موتور «بررسی، پالایش و ادغام» (`VocabularyAuditService.kt` و `TextUtilities.kt`) (کد نسخه: ۱۰۶)
- **بهبودها و پالایش بانک واژگان (Database & Seed Cleanup):**
  - **ادغام ۳۷ جفت مفهوم تکراری واقعی در `app/src/main/assets/seed/vocabulary_seed.json`:**
    - ادغام ۸ جفت هم‌ریشه/املایی و اسلش‌دار (`de repente`، `¡Ay!` + `¡ay!`، `quizá / quizás` + `Quizás`، `adonde / adónde` + `adónde`، `la vacación / las vacaciones` + `Las vacaciones`، `el monje / la monja` + `la monja`، `Estoy resfriado / resfriada.` و `la esperanza` + `la esperana`).
    - ادغام ۱۶ جفت مفرد و جمع اسپانیایی با حفظ فرم مفرد به عنوان عنوان کارت و انتقال فرم جمع به یادداشت (`el daño` + `Daños`، `la enfermedad` + `Enfermedades`، `la herramienta` + `Herramientas`، `el pañuelo` + `pañuelos`، `la advertencia` + `Advertencias`، `el animal` + `Animales`، `la dimensión` + `Dimensiones`، `la flecha` + `Flechas`، `la fractura` + `Fracturas`، `el medicamento` + `Medicamentos`، `la pantalla` + `Pantallas`، `el demonio` + `demonios`، `el dado` + `dados`، `la tontería` + `tonterías`، `inútil` + `inútiles` و `todo / toda` + `Todos`).
    - ادغام ۱۳ جفت جمله مذکر و مؤنث گوینده با فرمت اسلش (`Me siento solo / sola.`، `Estoy solo / sola.`، `Estoy lleno / llena.`، `Estoy asustado / asustada.`، `Estoy contento / contenta.`، `Estoy enojado / enojada.`، `Estoy enfadado / enfadada.`، `Estoy preocupado / preocupada.`، `Estoy cansado / cansada.`، `Estoy agotado / agotada.`، `Estoy aburrido / aburrida.`، `Estoy sorprendido / sorprendida.` و `Estoy nervioso / nerviosa.`).
    - اصلاح ۴ مورد نگارشی در بانک پایه (`la cuba`: اصلاح تایپو `کشور کuba` به `کشور کوبا`، تفکیک `ejercito` از `el ejército`، اصلاح `el ancla (f)` و افزودن علامت تعجب به `¡diablos!` و `¡ca!`).
    - افزودن ۳۷ شناسه ادغام‌شده به `obsoleteConceptIds` (مجموع ۱۲۳ شناسه منسوخ) و تثبیت بانک پایه روی **۱۲,۰۴۸ مفهوم فعال** (`WORD`: ۵,۹۲۹، `PHRASE`: ۴,۲۱۸، `SENTENCE`: ۱,۹۰۱)، **۲۵,۵۶۲ ترجمه فارسی**، **۳۷,۶۱۰ رکورد محتوا** و **۲۴,۰۹۶ وضعیت دشواری**.
- **ارتقای الگوریتم پالایش و ادغام هوشمند (`VocabularyAuditService.kt`، `TextUtilities.kt` و `SeedImporter.kt`):**
  - **حفظ تمایز واژگان تعجبی و ندایی از فرم عادی:** گسترش گارد `hasToneConflict` به تمامی مراحل ادغام (گام‌های ۲، ۳، ۴ و ۵) تا واژگان تعجبی/ندایی مانند `¡Increíble!`، `¡Tranquilo!`، `¡Fuego!`، `¡Jesús!`، `¡Maravilloso!` و `¡Magnífico!` با همتای صفت/اسم عادی خود ادغام نشوند.
  - **رفع تشخیص‌های کاذب در موتور پالایش:**
    - اصلاح الگوهای نیم‌فاصله فارسی در `TextUtilities` برای جلوگیری از تغییر کاذب کلماتی مانند `گران‌بها`، `بی‌نهایت`، `رام‌نشده` و `آبکشی`.
    - بسط پسوندهای اختصاری اسلش‌دار اسپانیایی (مانند `doscientos/as` به `doscientas` و `magnífico/a` به `magnífica`) در `analyzeSpanishHeadword` تا پسوند `/as` با واژه مستقل `el as` (تک‌خال) تداخل نکند.
    - افزودن مجموعه‌های محافظتی `SPANISH_FALSE_PLURAL_PAIRS` (`bien`/`bienes`، `celo`/`celos` و ...) و `SPANISH_DISTINCT_NEAR_SPELLING_PAIRS`، تکمیل `SPANISH_FALSE_GENDER_PAIRS` (`indio`/`india` در برابر `la India`، `músico`/`música` در برابر `la música`، `físico`/`física` در برابر `la física` و ...) و حذف تطابق زیررشته‌ای کاذب (`هند` با `هندی` و `موسیقی` با `موسیقی‌دان`) از `hasPersianTranslationOverlap`.
    - پشتیبانی از ضمایر `usted` و `ustedes` در `isSubjectPronounVerbDrill` جهت جلوگیری از مشکوک‌شدن تمرین‌های صرف فعل در زمان‌های مختلف.
    - ارتقای `SeedImporter.kt` (`12048_v1.93.0`) برای حذف کامل رکوردهای وابسته مفاهیم منسوخ تمرین‌نشده هنگام به‌روزرسانی دیتابیس.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D83` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.93.0` (کد نسخه: `106`).

---

### [نسخه ۱.۹۲.۰] - ۲۰۲۶-۱۱-۰۴ (۱۴۰۵/۰۸/۱۳)

### پاک‌سازی، تفکیک و حذف جامع ترجمه‌های فارسی تکراری، ادغامی و ترکیبی در بانک واژگان (`vocabulary_seed.json`) و موتور پالایش متن (`TextUtilities`) (کد نسخه: ۱۰۵)
- **بهبودها و پالایش بانک واژگان (Database & Text Engine Cleanup):**
  - **پاک‌سازی ترجمه‌های فارسی تکراری و ادغامی در `app/src/main/assets/seed/vocabulary_seed.json` (بیش از ۱,۳۰۰ مفهوم پالایش‌شده):**
    - تفکیک ترجمه‌های چندبخشی حاوی ویرگول (`،` / `,`) و اسلش (`/`) در تک‌واژه‌ها به معانی مستقل و حذف برچسب‌های جنسیتی/نقشِ دستوری زائد ناشی از ادغام کارت‌ها (مانند `(صفت مؤنث)`، `(پسر)`، `(دختر)`).
    - حذف ترجمه‌های تکراری دقیق، نیم‌فاصله‌ای و جابه‌جایی‌های واژگانی (مانند `بازپخش و تکرار` در برابر `تکرار و بازپخش`).
    - ادغام تعاریف پرانتزی تکراری با عنوان پایه یکسان در یک کارت (مانند چند تعریف پرانتزی تکراری برای `کفی سواره‌رو (...)`، `برگ سبز خودرو (...)` و `پدیده آب‌پیمایی (...)`).
    - حذف ترجمه‌های جمع فارسی به‌جامانده از ادغام واژگان جمع در حضور معنای مفرد همان واژه (مانند `چراغ‌ها`، `نظرات`، `جوایز`، `پیشنهادها`، `کیک‌ها`، `شیرینی‌ها`، `اسباب‌بازی‌ها`) و حذف پیشوندهای طبقه‌بندی تکراری (`میوه ...`، `ادویه ...` در حضور خود واژه).
    - حذف عبارات ترکیبیِ هم‌پوشان (`A و/یا B` زمانی که اجزای آن در همان کارت وجود دارند مانند `هوش و عقل` در حضور `هوش` و `عقل`، یا دو عبارت ترکیبی با جزء تکراری مانند `باوفا و صادق` و `باوفا و صدیق`).
    - بازشماری پیوسته `translationIndex` از `0` تا `n-1` بدون هیچ پرش عددی برای تمامی ۱۲,۰۸۵ مفهوم (تثبیت روی **۲۵,۶۱۶ ترجمه فارسی** و **۳۷,۷۰۱ رکورد محتوا**، بدون هیچ تغییری در متون اسپانیایی، یادداشت‌ها، سطوح دشواری یا وضعیت مرور).
  - **ارتقای `TextUtilities.deduplicatePersianTranslations` و `SeedImporter.kt` (`12085_v1.92.0`):**
    - ارتقای تابع `deduplicatePersianTranslations` جهت ادغام پایه‌های پرانتزی تکراری و حذف عبارات ترکیبی هم‌پوشان در ورود گروهی و ممیزی کتابخانه.
    - ارتقای `CURRENT_SEED_VERSION` به `"12085_v1.92.0"` جهت همگام‌سازی خودکار ترجمه‌های پالایش‌شده با حفظ کامل پیشرفت و سطح سختی کارت‌های کاربر.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D82` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.92.0` (کد نسخه: `105`).

---

### [نسخه ۱.۹۱.۰] - ۲۰۲۶-۱۱-۰۴ (۱۴۰۵/۰۸/۱۳)

### افزودن قابلیت انتخاب هم‌زمان چند دسته‌بندی موضوعی در صفحه تنظیمات مرور کلمات (`ReviewSetupScreen`) (کد نسخه: ۱۰۴)
- **ویژگی‌های جدید (Features):**
  - **انتخاب چندگانه دسته‌بندی‌های موضوعی در تنظیمات مرور (`ExposedMultiCategoryDropdown` و `ReviewSetupScreen.kt`):**
    - طراحی و پیاده‌سازی کامپوننت چندانتخابی `ExposedMultiCategoryDropdown` در `CategoryDropdown.kt` با قابلیت انتخاب هم‌زمان یک یا چند دسته‌بندی موضوعی از طریق چک‌باکس‌های تعاملی بدون بسته‌شدن زودهنگام منوی کشویی.
    - امکان بازنشانی فوری به «همه دسته‌بندی‌ها» (از داخل منو یا با دکمه ضربدر `×` روی فیلد)، دکمه تأیید انتخاب با نمایش تعداد دسته‌های انتخاب‌شده در پایین منو، و حفظ قابلیت افزودن دسته‌بندی جدید.
    - نمایش تگ‌های (Chips) دسته‌بندی‌های انتخاب‌شده در قالب `FlowRow` در زیر فیلتر موضوعی در `ReviewSetupScreen.kt` با امکان حذف سریع هر دسته‌بندی با یک لمس.
    - اتصال مستقیم مجموعه شناسه‌های انتخاب‌شده (`selectedCategoryIds: Set<String>`) به `ReviewFilters.categoryIds` جهت شمارش زنده کارت‌های واجد شرایط (`countCandidates`) و ساخت جلسه مرور (`createFilteredSession`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D81` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.91.0` (کد نسخه: `104`).

---

### [نسخه ۱.۹۰.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### افزودن ۱,۷۶۸ مفهوم واژگانی جدید سطح B2 از فایل `docs/es-b2-vocabulary-list.csv` با سطح دشواری «سخت» (`HARD`) به دیتابیس پیش‌فرض و پاک‌سازی فایل موقت (کد نسخه: ۱۰۳)
- **ویژگی‌های جدید و ارتقای بانک واژگان (Database & Seed Update):**
  - **افزودن ۱,۷۶۸ مفهوم جدید سطح B2 اسپانیایی به `app/src/main/assets/seed/vocabulary_seed.json`:**
    - پالایش ۲,۰۰۰ واژه فایل `docs/es-b2-vocabulary-list.csv`: حفظ کامل و بدون تغییر واژگانی که از قبل در دیتابیس وجود داشتند، غنی‌سازی مفاهیم موجود (`densa`/`denso` و `Específica`/`específico`) و ادغام جفت‌های مؤنث/جمع درون‌لیستی (`el barón / la baronesa`، `el futuro / futura`، `los pantalones / el pantalón`، `matemático / las matemáticas` و `el montón / los montones`) بر اساس قانون نمایش فرم‌های مذکر و مؤنث با خط کج (`/`) در عنوان و ثبت فرم جمع در بخش یادداشت (`فرم جمع: ...` برای ۱,۱۷۹ واژه جدید).
    - ثبت **۴,۵۰۲ ترجمه فارسی مستقل، رایج و کاربردی** بدون کاراکتر اسلش برای ۱,۷۶۸ مفهوم جدید (ارتقای کل بانک پایه به **۱۲,۰۸۵ مفهوم فعال** شامل **۵,۹۵۲ تک‌واژه `WORD`**، **۴,۲۲۰ عبارت `PHRASE`** و **۱,۹۱۳ جمله `SENTENCE`**، و **۳۷,۹۸۷ رکورد محتوا** شامل ۱۲,۰۸۵ مدخل اسپانیایی و ۲۵,۹۰۲ ترجمه فارسی).
    - تنظیم سطح دشواری اولیه تمامی ۱,۷۶۸ مفهوم جدید (۳,۵۳۶ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) بر روی **«سخت» (`HARD`)** و تخصیص هوشمند هر واژه به یکی از ۱۲ دسته‌بندی موضوعی منطبق.
  - **ارتقای `SeedImporter.kt` (`12085_v1.90.0`) و پاک‌سازی فایل موقت:**
    - ارتقای `CURRENT_SEED_VERSION` به `"12085_v1.90.0"` و حد آستانه شمارش واژگان پایه در `shouldImportSeed` به `12000` جهت تزریق خودکار کلمات جدید بدون تغییر در وضعیت مرور و سختی کلمات قبلی کاربر.
    - حذف کامل فایل موقت `docs/es-b2-vocabulary-list.csv` پس از همگام‌سازی کامل با دیتابیس پیش‌فرض.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D80` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.90.0` (کد نسخه: `103`).

---

### [نسخه ۱.۸۹.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### افزودن ۸۰۴ مفهوم واژگانی جدید سطح B1 از فایل `docs/es-b1-vocabulary-list.csv` با سطح دشواری «متوسط» (`MEDIUM`) به دیتابیس پیش‌فرض و پاک‌سازی فایل موقت (کد نسخه: ۱۰۲)
- **ویژگی‌های جدید و ارتقای بانک واژگان (Database & Seed Update):**
  - **افزودن ۸۰۴ مفهوم جدید سطح B1 اسپانیایی به `app/src/main/assets/seed/vocabulary_seed.json`:**
    - پالایش ۱,۰۰۰ واژه فایل `docs/es-b1-vocabulary-list.csv`: حفظ کامل و بدون تغییر ۱۹۴ واژه‌ای که از قبل در دیتابیس وجود داشتند، و ادغام ۲ جفت مفرد/جمع درون‌لیستی (`la nota` + `las notas` و `la pata` + `las patas`) بر اساس قانون نمایش فرم‌های مذکر و مؤنث با خط کج (`/`) در عنوان (مانند `el músico / la música`، `el cuñado / la cuñada`، `el enfermero / la enfermera`، `el ingeniero / la ingeniera`) و ثبت فرم جمع در بخش یادداشت (`فرم جمع: ...` برای ۶۰۱ واژه جدید).
    - ثبت **۱,۸۸۳ ترجمه فارسی مستقل، رایج و کاربردی** برای ۸۰۴ مفهوم جدید (ارتقای کل بانک پایه به **۱۰,۳۱۷ مفهوم فعال** شامل **۴,۱۸۴ تک‌واژه `WORD`**، **۴,۲۲۰ عبارت `PHRASE`** و **۱,۹۱۳ جمله `SENTENCE`**، و **۳۱,۷۱۷ رکورد محتوا** شامل ۱۰,۳۱۷ مدخل اسپانیایی و ۲۱,۴۰۰ ترجمه فارسی).
    - تنظیم سطح دشواری اولیه تمامی ۸۰۴ مفهوم جدید (۱,۶۰۸ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) بر روی **«متوسط» (`MEDIUM`)** و تخصیص هوشمند هر واژه به یکی از ۱۲ دسته‌بندی موضوعی منطبق (`افعال پایه: ۱۶۹`، `مکالمه روزمره: ۱۶۹`، `عمومی: ۱۴۰`، `کار و شغل: ۱۱۲`، `وسایل خانه: ۷۲`، `سفر و ورزش: ۴۳`، `بدن و پزشکی: ۲۹`، `غذا: ۲۶`، `حمل و نقل: ۱۹`، `خانواده: ۱۷` و `اعداد و تاریخ: ۸`).
  - **ارتقای `SeedImporter.kt` (`10317_v1.89.0`) و پاک‌سازی فایل موقت:**
    - ارتقای `CURRENT_SEED_VERSION` به `"10317_v1.89.0"` و حد آستانه شمارش واژگان پایه در `shouldImportSeed` به `10200` جهت تزریق خودکار کلمات جدید بدون تغییر در وضعیت مرور و سختی کلمات قبلی کاربر.
    - حذف کامل فایل موقت `docs/es-b1-vocabulary-list.csv` پس از همگام‌سازی کامل با دیتابیس پیش‌فرض.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D79` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.89.0` (کد نسخه: `102`).

---

### [نسخه ۱.۸۸.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### افزودن ۷۵۰ مفهوم واژگانی جدید سطح A2 از فایل `docs/es-a2-vocabulary-list.csv` به دیتابیس پیش‌فرض و پاک‌سازی فایل موقت (کد نسخه: ۱۰۱)
- **ویژگی‌های جدید و ارتقای بانک واژگان (Database & Seed Update):**
  - **افزودن ۷۵۰ مفهوم جدید سطح A2 اسپانیایی به `app/src/main/assets/seed/vocabulary_seed.json`:**
    - پالایش ۱,۰۰۰ واژه فایل `docs/es-a2-vocabulary-list.csv`: حفظ کامل و بدون تغییر ۲۴۴ واژه‌ای که از قبل در دیتابیس وجود داشتند، و ادغام ۶ جفت مؤنث/جمع درون‌لیستی (`la dama` + `las damas`، `vario / varia` + `varios`، `el príncipe / la princesa`، `izquierdo / izquierda`، `cien / ciento` و `tercero / tercera`) بر اساس قانون نمایش فرم‌های مذکر و مؤنث با خط کج (`/`) در عنوان (مانند `el profesor / la profesora`، `el gobernador / la gobernadora`، `el alcalde / la alcaldesa`، `el actor / la actriz`، `el emperador / la emperatriz`) و ثبت فرم جمع در بخش یادداشت (`فرم جمع: ...` برای ۵۰۹ واژه جدید).
    - ثبت **۲,۲۳۵ ترجمه فارسی مستقل، رایج و کاربردی** برای ۷۵۰ مفهوم جدید (ارتقای کل بانک پایه به **۹,۵۱۳ مفهوم فعال** شامل **۳,۳۸۰ تک‌واژه `WORD`**، **۴,۲۲۰ عبارت `PHRASE`** و **۱,۹۱۳ جمله `SENTENCE`**، و **۲۹,۰۳۰ رکورد محتوا** شامل ۹,۵۱۳ مدخل اسپانیایی و ۱۹,۵۱۷ ترجمه فارسی).
    - تنظیم سطح دشواری اولیه تمامی ۷۵۰ مفهوم جدید (۱,۵۰۰ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) بر روی **«آسان» (`EASY`)** و تخصیص هوشمند هر واژه به یکی از ۱۲ دسته‌بندی موضوعی منطبق (`افعال پایه: ۲۰۷`، `مکالمه روزمره: ۱۷۶`، `عمومی: ۱۴۴`، `کار و شغل: ۶۵`، `وسایل خانه: ۴۲`، `سفر و ورزش: ۳۱`، `بدن و پزشکی: ۲۶`، `حمل و نقل: ۱۷`، `غذا: ۱۷`، `اعداد و تاریخ: ۱۵` و `خانواده: ۱۰`).
  - **ارتقای `SeedImporter.kt` (`9513_v1.88.0`) و پاک‌سازی فایل موقت:**
    - ارتقای `CURRENT_SEED_VERSION` به `"9513_v1.88.0"` و حد آستانه شمارش واژگان پایه در `shouldImportSeed` به `9400` جهت تزریق خودکار کلمات جدید بدون تغییر در وضعیت مرور و سختی کلمات قبلی کاربر.
    - حذف کامل فایل موقت `docs/es-a2-vocabulary-list.csv` پس از همگام‌سازی کامل با دیتابیس پیش‌فرض.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D78` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.88.0` (کد نسخه: `101`).

---

### [نسخه ۱.۸۷.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### افزودن ۵۷۴ مفهوم واژگانی جدید سطح A1 از فایل `docs/es-a1-vocabulary-list.csv` به دیتابیس پیش‌فرض و پاک‌سازی فایل‌های موقت (کد نسخه: ۱۰۰)
- **ویژگی‌های جدید و ارتقای بانک واژگان (Database & Seed Update):**
  - **افزودن ۵۷۴ مفهوم جدید سطح A1 اسپانیایی به `app/src/main/assets/seed/vocabulary_seed.json`:**
    - پالایش ۱,۰۰۰ واژه فایل `docs/es-a1-vocabulary-list.csv`: حفظ کامل و بدون تغییر ۴۰۵ واژه‌ای که از قبل در دیتابیس وجود داشتند، و ادغام فرم‌های مؤنث/جمع/تکراری داخل لیست بر اساس قانون نمایش فرم‌های مذکر و مؤنث با خط کج (`/`) در عنوان (مانند `el señor / la señora`، `el esposo / la esposa`، `el abuelo / la abuela`، `santo / santa`، `primero / primera`، `el amo / la ama`) و ثبت فرم جمع در بخش یادداشت (`فرم جمع: ...` برای ۳۱۶ واژه جدید).
    - ثبت **۲,۱۰۲ ترجمه فارسی مستقل، رایج و کاربردی** برای ۵۷۴ مفهوم جدید (ارتقای کل بانک پایه به **۸,۷۶۳ مفهوم فعال** شامل **۲,۶۳۰ تک‌واژه `WORD`**، **۴,۲۲۰ عبارت `PHRASE`** و **۱,۹۱۳ جمله `SENTENCE`**، و **۲۶,۰۴۵ رکورد محتوا** شامل ۸,۷۶۳ مدخل اسپانیایی و ۱۷,۲۸۲ ترجمه فارسی).
    - تنظیم سطح دشواری اولیه تمامی ۵۷۴ مفهوم جدید (۱,۱۴۸ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) بر روی **«آسان» (`EASY`)** و تخصیص هوشمند هر واژه به یکی از ۱۲ دسته‌بندی موضوعی منطبق (`افعال پایه`، `بدن و پزشکی`، `حمل و نقل`، `خانواده`، `سفر و ورزش`، `غذا`، `مکالمه روزمره`، `وسایل خانه`، `کار و شغل`، `اعداد و تاریخ` یا `عمومی`).
  - **ارتقای `SeedImporter.kt` (`8763_v1.87.0`) و پاک‌سازی فایل‌های مرده:**
    - ارتقای `CURRENT_SEED_VERSION` به `"8763_v1.87.0"` و حد آستانه شمارش واژگان پایه در `shouldImportSeed` به `8700` جهت تزریق خودکار کلمات جدید بدون تغییر در وضعیت مرور و سختی کلمات قبلی کاربر.
    - حذف کامل فایل‌های موقت `docs/yadin-backup.json` و `docs/es-a1-vocabulary-list.csv` پس از همگام‌سازی کامل با دیتابیس پیش‌فرض.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D77` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.87.0` (کد نسخه: `100`).

---

### [نسخه ۱.۸۶.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### به‌روزرسانی بانک پایه (`vocabulary_seed.json`) و همگام‌سازی دیتابیس (`SeedImporter.kt`) از فایل پشتیبان جدید `docs/yadin-backup.json` (کد نسخه: ۹۹)
- **ویژگی‌های جدید و به‌روزرسانی بانک واژگان (Database & Seed Update):**
  - **همگام‌سازی کامل `app/src/main/assets/seed/vocabulary_seed.json` با فایل پشتیبان جدید `docs/yadin-backup.json`:**
    - ارتقای بانک واژگان پایه به **۸,۱۸۹ مفهوم فعال** (افزودن **۴۰۶ مفهوم جدید** و ادغام/پالایش **۱۸ مفهوم تکراری**؛ شامل **۲,۰۵۶ تک‌واژه `WORD`**، **۴,۲۲۰ عبارت و اصطلاح `PHRASE`** و **۱,۹۱۳ جمله `SENTENCE`**).
    - به‌روزرسانی کامل **۲۳,۳۶۹ رکورد محتوا (`contents`)** شامل ۸,۱۸۹ مدخل اسپانیایی (همراه با ۲۲۷ یادداشت فرم جمع و توضیحات واژه) و ۱۵,۱۸۰ ترجمه فارسی تفکیک و پالایش‌شده.
    - همگام‌سازی **۸,۲۷۱ نگاشت دسته‌بندی (`conceptCategories`)** در ۱۲ دسته‌بندی موضوعی، **۱۶,۳۷۸ رکورد وضعیت دشواری (`difficultyStates`)** در دو جهت `NORMAL` و `REVERSE` (`EASY: 1,727`، `MEDIUM: 5,208`، `HARD: 8,378` و `VERY_HARD: 1,065`) و ثبت **۸۶ شناسه منسوخ (`obsoleteConceptIds`)** جهت پاک‌سازی خودکار مفاهیم ادغام‌شده قدیمی.
  - **ارتقای `SeedImporter.kt` (`8189_v1.86.0`):**
    - ارتقای `CURRENT_SEED_VERSION` به `"8189_v1.86.0"` و حد آستانه شمارش واژگان پایه در `shouldImportSeed` به `8100`.
    - همگام‌سازی دقیق ترجمه‌های تفکیک‌شده، یادداشت‌ها، دسته‌بندی‌ها و رکوردهای وضعیت دشواری (`updatedDiffBatch`) با دیتابیس محلی بدون آسیب به تاریخچه و مراحل مرور لایتنر (`learning_states`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D76` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.86.0` (کد نسخه: `99`).

---

### [نسخه ۱.۸۵.۰] - ۲۰۲۶-۱۱-۰۳ (۱۴۰۵/۰۸/۱۲)

### افزودن قابلیت جابه‌جایی و مرور کارت‌های قبلی و بعدی در فلش‌کارت همراه با نوار شماره‌دار بالای صفحه و دکمه‌های ناوبری (کد نسخه: ۹۸)
- **ویژگی‌های جدید و بهبودهای رابط کاربری فلش‌کارت (Features & UI Enhancements):**
  - **نگهداری تاریخچه پاسخ‌های فلش‌کارت و متدهای ناوبری در نشست جاری (`ReviewViewModel.kt` و `MainViewModel.kt`):**
    - تعریف مدل `FlashcardAnswerRecord` و جریان وضعیت `flashcardUserAnswers` برای ثبت پاسخ هر کارت (شامل نتیجه درست/نادرست در الگوریتم یادین و درجه کیفیت `Sm2Quality` در الگوریتم‌های SM-2 و FSRS) و جلوگیری از ثبت تکراری برای کارت‌های قبلاً پاسخ‌داده‌شده.
    - پیاده‌سازی متدهای `previousFlashcard`، `nextFlashcard` و `goToFlashcard` برای جابه‌جایی روان بین کارت‌های جلسه و باز کردن خودکار پشت کارت هنگام بازگشت به کارت‌های حل‌شده.
  - **نوار شماره‌دار بالای صفحه و دکمه‌های ناوبری «قبلی / بعدی» در حالت مرور (`FlashcardScreen.kt` و `MainActivity.kt`):**
    - افزودن نوار افقی شماره‌دار (`LazyRow`) در هدر صفحه فلش‌کارت (همگام با آزمون چهارگزینه‌ای) با رنگ‌بندی متمایز برای کارت جاری، کارت‌های پاسخ درست (سبز)، کارت‌های پاسخ نادرست (قرمز) و کارت‌های پاسخ‌داده‌نشده، همراه با امکان پرش مستقیم با لمس شماره هر کارت.
    - نمایش نشانگر وضعیت پاسخ ثبت‌شده (`پاسخ ثبت‌شده: ...`) همراه با دکمه چرخش کارت و ردیف دکمه‌های «قبلی» و «کارت بعدی / مشاهده نتیجه مرور» هنگام بازگشت به کارت‌های حل‌شده، و تعبیه دکمه بازگشت به کارت قبلی در کارت‌های جدید.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D75` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.85.0` (کد نسخه: `98`).

---

### [نسخه ۱.۸۴.۰] - ۲۰۲۶-۱۱-۰۲ (۱۴۰۵/۰۸/۱۱)

### حذف دکمه‌های «چسباندن» و «نمونه» از تم و کد و افزودن منوی انتخاب سطح سختی کلمات در ورود گروهی (کد نسخه: ۹۷)
- **ویژگی‌های جدید و بهبودهای رابط کاربری و ورود گروهی (Features & UI Enhancements):**
  - **افزودن منوی کشویی انتخاب سطح سختی واژگان در ورود گروهی (`CategoryDropdown.kt`، `ImportScreen.kt`، `VocabularyRepository.kt`، `LibraryViewModel.kt` و `MainViewModel.kt`):**
    - طراحی کامپوننت استاندارد `ExposedDifficultyDropdown` با همان ساختار و زبان بصری منوی انتخاب دسته‌بندی (`ExposedCategoryDropdown`) شامل هر ۴ سطح دشواری (**آسان** `EASY`، **متوسط** `MEDIUM`، **سخت** `HARD` و **خیلی سخت** `VERY_HARD`) به همراه آیکون و رنگ معنایی اختصاصی هر سطح از تم فعال یادین.
    - قرارگیری منوی انتخاب سطح سختی در هر دو مرحله ورود گروهی (قبل از پردازش متن و در بخش پیش‌نمایش استخراج زیر دسته‌بندی موضوعی)، نمایش زنده نشان سطح سختی (`DifficultyBadge`) روی تمام کارت‌های پیش‌نمایش (`ParsedEntryCard`) و نمایش سطح سختی ثبت‌شده در کارت گزارش نهایی ورود (`ImportSummary`).
    - پشتیبانی از ثبت سطح سختی انتخابی برای هر دو جهت کارت (`NORMAL` و `REVERSE`) در `VocabularyRepository.addWord` و `VocabularyRepository.importParsedEntries` (اعمال روی واژگان جدید، واژگان جایگزین‌شده در سیاست `REPLACE` و واژگان ادغام‌شده در صورت انتخاب سطح سختی بالاتر از پیش‌فرض).
- **پاک‌سازی کد و تم (Cleanups & Removals):**
  - **حذف کامل دکمه‌های «چسباندن» (`چسباندن`) و «نمونه» (`نمونه`) از تم و کد (`YadinIcons.kt`، `ImportScreen.kt` و `strings.xml`):**
    - حذف آیکون `pasteClipboard` و ایمپورت `ContentPaste` از قرارداد مجموعه آیکون‌های تم (`YadinIconSet` و `YadinIcons`).
    - حذف دکمه‌های «چسباندن» و «نمونه»، وضعیت‌های مرتبط (`clipboardManager`، `isShowingSample` و `sampleText`) از `ImportScreen.kt` و حذف رشته‌های بلااستفاده (`import_btn_paste`، `import_btn_sample`، `import_err_clipboard` و `import_sample_*`) از تمامی فایل‌های منابع متنی فارسی و انگلیسی (`values/strings.xml`، `values-fa/strings.xml` و `values-en/strings.xml`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D74` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.84.0` (کد نسخه: `97`).

---

### [نسخه ۱.۸۳.۰] - ۲۰۲۶-۱۱-۰۲ (۱۴۰۵/۰۸/۱۱)

### غنی‌سازی جامع ترجمه‌های فارسی تک‌واژه‌ها (`WORD`)، یکپارچه‌سازی واژگان مذکر و مؤنث با خط کج (`/`) و نرمال‌سازی کلمات جمع به مفرد با انتقال فرم جمع به یادداشت (کد نسخه: ۹۶)
- **ویژگی‌های جدید و بهبودهای بانک واژگان و موتور پالایش (Features & Enhancements):**
  - **غنی‌سازی جامع ترجمه‌های فارسی منحصراً برای تک‌واژه‌ها (`entryType == "WORD"`) بدون تغییر در سختی یا مرور (`vocabulary_seed.json` و `SeedImporter.kt`):**
    - بررسی تمام ۱,۸۲۶ مفهوم تک‌واژه‌ای (`WORD`) در بانک پایه و افزودن **۱,۷۳۵ معنای رایج، کاربردی و اصلی فارسی** به **۱,۰۸۶ تک‌واژه** که پیش از این تنها ۱ یا ۲ ترجمه ناقص داشتند (اکنون ۱۰۰٪ تک‌واژه‌های بانک پایه دارای حداقل ۲ معنای دقیق و کاربردی فارسی هستند؛ میانگین ۳.۷ معنای فارسی برای هر کلمه).
    - حفظ ۱۰۰٪ دست‌نخورده بودن تمامی عبارات (`PHRASE`: ۴,۰۷۳ مورد) و جملات (`SENTENCE`: ۱,۹۰۲ مورد) و عدم اعمال هیچ‌گونه تغییر در سطوح دشواری (`difficultyStates`) یا وضعیت مرور (`learningStates`) مفاهیم، همراه با حفظ ترجمه‌های فارسی سفارشی اضافه‌شده توسط کاربر در `SeedImporter.kt` (`7801_v1.83.0`).
  - **تشخیص و ادغام خودکار واژگان مذکر و مؤنث اسپانیایی با عنوان دوگانه اسلش‌دار (`TextUtilities.kt`، `VocabularyAuditService.kt`، `VocabularyParser.kt` و `VocabularyRepository.kt`):**
    - پیاده‌سازی توابع `isSpanishWordMasculineOfFeminine`، `isSpanishMasculineFemininePair`، `spanishGenderPartnerCandidateKeys` و `formatMasculineFeminineSlashHeadword` برای شناسایی جفت‌های مذکر و مؤنث (`-o / -a`، `-or / -ora`، `-ón / -ona` و `-e / -a`) همراه با لیست محافظتی `SPANISH_FALSE_GENDER_PAIRS` جهت جلوگیری از ادغام کلمات هم‌ریشه با معنای متفاوت (مانند `libro`/`libra`، `plazo`/`plaza`، `cargo`/`carga`، `político`/`política`، `físico`/`física`، `cuento`/`cuenta` و `partido`/`partida`).
    - ادغام خودکار جفت‌های مذکر و مؤنث در سیستم پالایش کتابخانه (`VocabularyAuditService`)، پارسر ورود دسته‌ای (`VocabularyParser`) و ایمپورت مخزن (`VocabularyRepository`) با نمایش هر دو فرم در عنوان با خط کج (`/`، مانند `Rojo / roja` و `El director / la directora`).
    - ادغام ۱۱ جفت مفهوم مذکر/مؤنث مجزا در بانک پایه (`Hijo / hija`، `Nieto / nieta`، `Primo / prima`، `Tío / tía`، `Viudo / viuda`، `El director / la directora`، `El psicólogo / la psicóloga`، `El abogado / la abogada`، `Urbano / urbana`، `Nevado / nevada` و `Mareado / mareada`) و استانداردسازی عنوان ۸۷ تک‌واژه انسانی/شغلی/صفتی به فرم دوگانه اسلش‌دار (`Niño / niña`، `Amigo / amiga`، `Soltero / soltera`، `El médico / la médica`، `El jefe / la jefa`، `Bombero / bombera` و ...).
  - **پشتیبانی از فرم جمع عناوین اسلش‌دار و نرمال‌سازی تک‌واژه‌های جمع به مفرد با انتقال جمع به یادداشت:**
    - ارتقای `isSpanishPhrasePluralOf` و `VocabularyAuditService` برای شناسایی فرم جمع عناوین دوگانه اسلش‌دار (مانند ادغام `claros` در `Claro / clara` و `los costes` در `el costo / el coste`).
    - تبدیل ۵۵ تک‌واژه جمع قابل‌شمارش در بانک پایه (`Canas -> Cana`، `Pecas -> Peca`، `los tampones -> El tampón`، `Sillones -> Sillón`، `Hermanos -> Hermano / hermana`، `Las botas -> La bota`، `Las luces -> La luz`، `los calcetines -> El calcetín`، `Las duchas -> La ducha`، `Las mancuernas -> La mancuerna` و ...) به فرم مفرد استاندارد و انتقال فرم جمع آن‌ها به بخش یادداشت (`فرم جمع: ...`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D73` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.83.0` (کد نسخه: `96`).

---

### [نسخه ۱.۸۲.۰] - ۲۰۲۶-۱۱-۰۲ (۱۴۰۵/۰۸/۱۱)

### ادغام خودکار کلمات و عبارات مفرد و جمع اسپانیایی، حفظ فرم مفرد و انتقال فرم جمع به یادداشت در سیستم پالایش، ورود گروهی و بانک پایه (کد نسخه: ۹۵)
- **ویژگی‌های جدید و بهبودهای موتور پالایش و ادغام (Features & Enhancements):**
  - **تشخیص هوشمند مفرد و جمع اسپانیایی و اولویت‌دهی به فرم مفرد (`TextUtilities.kt`):**
    - پیاده‌سازی توابع `isSpanishWordPluralOf`، `isSpanishPhrasePluralOf` و `spanishSingularCandidateKeys` برای شناسایی دقیق قواعد جمع اسپانیایی (`-s` پس از مصوت‌ها، `-es` پس از صامت‌های `r, l, n, d, j, s, x, y` و تبدیل `-z` به `-ces` مانند `luz -> luces` در تک‌واژه‌ها و عبارات اسمی چندکلمه‌ای مانند `Testigo` / `Testigos`، `La luz de emergencia` / `Luces de emergencia` و `La señal de peligro` / `Señales de peligro`) با محافظت در برابر ادغام جملات، ضمایر فاعلی و صرف‌های دوم‌شخص مفرد (`tú`).
    - ارتقای `selectPreferredSpanishHeadword` برای انتخاب قطعی فرم مفرد به‌عنوان عنوان اصلی کارت و تبدیل خودکار حروف تعریف جمع (`Los -> El`، `Las -> La`، `Unos -> Un`، `Unas -> Una`) به فرم مفرد متناظر در صورتی که حرف تعریف فقط روی مدخل جمع ثبت شده باشد.
    - افزودن توابع `formatPluralFormNote` و `mergeNotesWithPluralSupport` برای ثبت تمیز و بدون تکرار فرم جمع و ترجمه‌های آن در بخش یادداشت (`فرم جمع: Testigos (چراغ‌های هشدار دهنده پشت آمپر)`).
  - **ادغام خودکار مفرد و جمع در سیستم «پالایش و ادغام» کتابخانه (`VocabularyAuditService.kt`):**
    - افزودن گام تطبیق سریع مفرد و جمع به `partitionDuplicateGroups` تا کارت‌های مفرد و جمع موجود در کتابخانه (مانند `Testigo` و `Testigos`) در گروه ادغام قطعی (`definiteMergeGroups`) قرار گیرند.
    - اولویت‌دهی به کارت مفرد در `selectPrimaryConcept`، حفظ ترجمه‌های مفرد به‌عنوان ترجمه اصلی کارت، انتقال فرم جمع و ترجمه‌های آن به فیلد `note` (`یادداشت`)، و حفظ بالاترین مرحله مرور (`Stage`) و بالاترین سطح دشواری (`maxByOrNull { it.current.ordinal }`) در هر دو جهت `NORMAL` و `REVERSE` بدون هیچ‌گونه کاهش سطح.
  - **ادغام مفرد و جمع در پارسر ورود دسته‌ای و مخزن واژگان (`VocabularyParser.kt` و `VocabularyRepository.kt`):**
    - افزودن `mergeSingularPluralParsedEntries` در `VocabularyParser.parse` تا اگر در یک متن ورودی هم فرم مفرد و هم فرم جمع حضور داشته باشند، پیش از ذخیره در کارت مفرد ادغام شده و فرم جمع به یادداشت منتقل شود.
    - ارتقای `VocabularyRepository.importParsedEntries` برای تطبیق واژگان ورودی با مفاهیم فعال دیتابیس بر اساس رابطه مفرد/جمع در سیاست `DuplicatePolicy.MERGE` و انتقال فرم جمع به یادداشت کارت مفرد.
  - **پالایش بانک پایه (`vocabulary_seed.json` و `SeedImporter.kt`):**
    - ادغام ۶۱ جفت مفهوم مفرد و جمع در `app/src/main/assets/seed/vocabulary_seed.json` (تثبیت روی ۷,۸۱۴ مفهوم یکتا و ثبت ۶۱ شناسه جمع در `obsoleteConceptIds`) با انتقال فرم‌های جمع به یادداشت و حفظ بالاترین سطح دشواری در هر دو جهت (`7814_v1.82.0`).
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D72` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.82.0` (کد نسخه: `95`).

---

### [نسخه ۱.۸۱.۰] - ۲۰۲۶-۱۱-۰۱ (۱۴۰۵/۰۸/۱۰)

### فیلتر گزینشی صفحه «بررسی و اصلاح ورودی‌ها» (`ImportReviewScreen`) صرفاً برای مدخل‌های مشکل‌دار و رفع شکست کاذب پرانتزهای لاتین در `VocabularyParser` (کد نسخه: ۹۴)
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **نمایش انحصاری مدخل‌های مشکل‌دار در صفحه بازبینی ورود دسته‌ای (`MainActivity.kt`، `ImportReviewScreen.kt`، `ImportScreen.kt` و `DomainModels.kt`):**
    - تعریف متد استاندارد `ParsedEntry.needsManualReview()` (`confidence < 0.90 || possibleCorrection != null || translations.isEmpty() || translations.all { it.isBlank() }`).
    - اصلاح ساخت لیست `reviewItems` در `MainActivity.kt` تا واژگان سالم دارای اطمینان ۹۰٪ تا ۱۰۰٪ دیگر وارد صفحه `ImportReviewScreen` نشوند و **فقط کلمات دارای ابهام یا خطا** برای بررسی و اصلاح دستی به کاربر نمایش داده شوند.
    - نگهداری ایندکس اصلی (`originalIndex`) هر مدخل در `ReviewItem` و ادغام هوشمند موارد تأیید یا ویرایش‌شده با حفظ کامل تمامی واژگان سالم (۹۰٪ تا ۱۰۰٪)، حذف مدخل‌های ردشده توسط کاربر و پاک‌سازی خودکار هشدارهای برطرف‌شده از کادر هشدار `ImportScreen`.
    - اصلاح شمارنده و دکمه پایین صفحه پیش‌نمایش ورود (`import_review_before_save` در `ImportScreen.kt`) تا به‌جای نمایش کل واژگان استخراج‌شده (مثلاً ۳۶۰ مورد)، فقط در صورت وجود مدخل نیازمند بازبینی نمایش داده شود و دقیقاً تعداد موارد مشکل‌دار را نشان دهد.
  - **رفع باگ شکستن کاذب خط تیره داخل پرانتزهای توضیحی در پارسر ورود گروهی (`VocabularyParser.kt`):**
    - افزودن گارد `hasUnbalancedParentheses` در `isCrossLanguagePair` و `splitPairDetailed` تا جداکننده‌های قرارگرفته در داخل پرانتز یا کروشه (مانند خط تیره در ترجمه فارسی `قانون سه‌مرحله‌ای تغییر لاین (Retrovisor - Señal - Maniobra)`) به‌اشتباه به‌عنوان جداکننده واژه مبدأ و ترجمه شکسته نشوند و به‌درستی به واژه اسپانیایی خط قبلی (`RSM`) متصل گردند.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D71` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.81.0` (کد نسخه: `94`).

---

### [نسخه ۱.۸۰.۰] - ۲۰۲۶-۱۰-۳۱ (۱۴۰۵/۰۸/۰۹)

### افزودن گزینه «راهنمایی» و سرنخ هوشمند یادآوری در صفحه فلش‌کارت و آزمون (`FlashcardScreen.kt` و `QuizScreen.kt`) (کد نسخه: ۹۳)
- **ویژگی‌های جدید (Features):**
  - **افزودن دکمه و سیستم جامع «راهنمایی» در فلش‌کارت (`FlashcardScreen.kt`):**
    - تعبیه دکمه اختصاصی **«راهنمایی»** (`flashcard_hint_btn` با آیکون `YadinIcons.hintLightbulb`) در نوار پایین فلش‌کارت در کنار دکمه «نمایش پاسخ (چرخش کارت)».
    - افزودن دکمه آیکونی راهنما (`YadinIcons.helpGuide`) و دکمه تلفظ صوتی (`SpeakButton`) در نوار بالای هر دو روی فلش‌کارت (`FlashcardFrontFace` و `FlashcardBackFace`).
    - پیاده‌سازی موتور سرنخ هوشمند یادآوری (`buildFlashcardHintInfo`) که بدون لو دادن کامل جواب، اطلاعات زیر را ارائه می‌دهد:
      1. **ساختار پاسخ:** نمایش حرف شروع، تعداد کلمات و تعداد حروف پاسخ به همراه تعداد معانی ثبت‌شده.
      2. **الگوی پوشیده حروف با آشکارسازی تدریجی:** نمایش الگوی حروف پاسخ (مانند `و •   • • • •`) و دکمه تعاملی **«سرنخ بیشتر (حرف بعدی)»** برای آشکار کردن گام‌به‌گام حروف در صورت نیاز به کمک بیشتر.
      3. **تگ سرنخ درون‌کارتی (`Inline Clue Badge`):** نمایش سرنخ فعال‌شده مستقیماً روی وجه جلویی فلش‌کارت پس از بستن دیالوگ راهنما.
      4. **توضیح کمکی مفهوم (`Parenthetical Clue`):** استخراج و نمایش توضیحات داخل پرانتز (مانند `خط سیر حرکت خودرو` در `مسیر حرکت (خط سیر حرکت خودرو)`) به‌عنوان راهنمای مفهومی.
      5. **یادداشت گرامری و دسته‌بندی موضوعی:** نمایش یادداشت‌های اختصاصی واژه و دسته‌بندی موضوعی آن.
  - **ارتقای دیالوگ راهنما در صفحه آزمون ۴ گزینه‌ای (`QuizScreen.kt`):**
    - یکپارچه‌سازی موتور سرنخ هوشمند (`buildFlashcardHintInfo`) در دیالوگ راهنمای آزمون چهارگزینه‌ای تا برای واژگانی که فاقد یادداشت دستی هستند نیز سرنخ ساختاری و مفهومی نمایش داده شود.
- **پاک‌سازی و بهینه‌سازی مخزن (Cleanup):**
  - حذف فایل پشتیبان موقت `docs/yadin-backup.json` پس از همگام‌سازی کامل با سید اصلی `app/src/main/assets/seed/vocabulary_seed.json`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D70` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.80.0` (کد نسخه: `93`).

---

### [نسخه ۱.۷۹.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### بازبینی و کالیبراسیون ۴ سطحی پیش‌فرض واژگان (`EASY -> MEDIUM`، `EASY -> HARD`، `EASY -> VERY_HARD`، `MEDIUM -> HARD`، `MEDIUM -> VERY_HARD`) و اجرای قانون مطلق عدم کاهش سطح در هر دو جهت (`NORMAL` و `REVERSE`) (کد نسخه: ۹۲)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **ممیزی جامع و ارتقای متقارن ۵۱۶ مفهوم (معادل ۱,۰۳۲ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) در `docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json` بر اساس معیارهای زبان‌شناختی فارسی‌زبانان:**
    - **اجرای قانون غیرقابل‌مذاکره عدم کاهش سطح (`HARD` و `VERY_HARD` بدون تغییر):** بازگرداندن مدخل `canónigos` (`9e3369ee-912e-4d85-b10b-1078f0205777` — سنبل‌الطیب خوراکی / کاهوی کوهی) به سطح اصلی `VERY_HARD` (`hasReachedVeryHard = true`) تا هیچ مدخلی از `HARD` یا `VERY_HARD` نسبت به نسخه‌های `1.77.0` و `1.78.0` کاهش سطح نداشته باشد (تعداد کاهش سطح: **۰**).
    - **تفکیک دقیق ۵ انتقال مجاز (نسبت به نسخه ۱.۷۸.۰ و تجمعی نسبت به ۱.۷۷.۰):**
      1. **`EASY -> MEDIUM` (۸۹ مفهوم / ۱۷۸ رکورد):** انتقال صفت‌ها، قیدها و واژگان غیرمبتدی نیازمند بهخاطرْسپاری فعال که نباید در سطح ابتدایی `EASY` باشند (مانند `orgulloso`، `incómodo`، `extraño`، `peligroso`، `imposible`، `necesario`، `suficiente`، `seguro`، `oscuro`، `vacío`، `lleno`، `limpio`، `sucio`، `barato`، `rico`، `pobre`، `joven`، `nuevo`، `antiguo`، `famoso`، `importante`).
      2. **`EASY -> HARD` (۲۰ مفهوم جدید در ۱.۷۹.۰؛ تجمعی ۱,۲۰۱ مفهوم نسبت به ۱.۷۷.۰):** انتقال کلمات دارای تفاوت معنایی/فرهنگی یا مستعد تداخل برای فارسی‌زبانان (مانند `jamón`، `manteca`، `tortilla`، `fresa`، `piña`، `grifo`، `enchufe`، `timbre`، `modales`، `nevera`، `lavabo`، `ducha`، `toalla`، `jabón`، `cepillo`، `peine`، `espejo`، `llave`، `escalera`، `pasillo`).
      3. **`EASY -> VERY_HARD` (۵ مفهوم / ۱۰ رکورد):** انتقال وام‌واژه‌های بسیار کم‌کاربرد، تخصصی یا فریبنده که به دلیل شباهت ظاهری در سطح آسان قرار گرفته بودند (`bonsái`، `yurt`، `cólera` به معنای وبا/خشم، `bistec` و `champú`).
      4. **`MEDIUM -> HARD` (۳۵۸ مفهوم جدید در ۱.۷۹.۰؛ تجمعی ۷۳۲ مفهوم نسبت به ۱.۷۷.۰):** شامل **۱۹۹ واژه، عبارت و جمله** دارای ساختار گرامری چالش‌برانگیز (وجه التزامی، شرطی، ضمایر مفعولی، افعال بازتابی یا معنای غیرشفاف) و **۱۵۹ تمرین صرف افعال بی‌قاعده، التزامی و هم‌آوا** (`ir`، `ser`، `estar`، `tener`، `hacer`، `poder`، `poner`، `decir`، `venir`، `ver`، `dar`، `querer`، `saber`، `salir`، `traer`، `oír`، `caer`، `conducir`، `traducir`، `producir`).
      5. **`MEDIUM -> VERY_HARD` (۴۳ مفهوم / ۸۶ رکورد):** انتقال اصطلاحات کنایی، عبارات عامیانه و واژگان بسیار کم‌کاربرد خوراکی/جانوری/تخصصی به بالاترین سطح دشواری (مانند `alcaparras` کَبَر، `berberecho` صدف قلبی، `rodaballo` سپرماهی، `percebe` صدف کشتی‌چسب، `tío`/`tía` در معنای عامیانه رفیق/یارو، `¡Qué guay!`، `Subirse por las paredes`، `Costar un ojo de la cara`، `Tomar el pelo`، `Meter la pata`، `Echar de menos`، `Dar la lata`، `Importar un pimiento` و ...).
    - **توزیع متقارن نهایی در هر دو جهت `NORMAL` و `REVERSE` (۷,۸۷۵ مفهوم / ۱۵,۷۵۰ رکورد `difficultyStates`):**
      - `EASY`: **۹۴۴ رکورد (۵.۹۹٪)** — جهت `NORMAL`: **۴۷۲** | جهت `REVERSE`: **۴۷۲**
      - `MEDIUM`: **۵,۲۲۲ رکورد (۳۳.۱۶٪)** — جهت `NORMAL`: **۲,۶۱۱** | جهت `REVERSE`: **۲,۶۱۱**
      - `HARD`: **۸,۵۱۲ رکورد (۵۴.۰۴٪)** — جهت `NORMAL`: **۴,۲۵۶** | جهت `REVERSE`: **۴,۲۵۶**
      - `VERY_HARD`: **۱,۰۷۲ رکورد (۶.۸۱٪)** — جهت `NORMAL`: **۵۳۶** | جهت `REVERSE`: **۵۳۶**
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.79.0`.
  - اصلاح شرط `isPracticedSeedDifficultyUpgrade` به `key in practicedLearningKeys && seedDiff.current.ordinal > existingDiff.current.ordinal` تا کارت‌های تمرین‌شده قبلی کاربر در صورت افزایش سطح دشواری بذر (به `MEDIUM`، `HARD` یا `VERY_HARD`) به‌صورت خودکار ارتقا یابند و هرگز هیچ کارت تمرین‌شده‌ای کاهش سطح پیدا نکند.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D69` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md`، `docs/RELEASE_ROUTINE_CHECKLIST.md` و `docs/yadin-backup.json` با نسخه `1.79.0` (کد نسخه: `92`).

---

### [نسخه ۱.۷۸.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### پالایش جامع سطح «آسان» و انتقال ۱,۵۵۶ مفهوم (اصطلاحات فنی خودرو و آیین‌نامه رانندگی DGT، کلمات کم‌کاربرد گیاهی و تخصصی مانند `canónigos`، تله‌های آوایی بین‌المللی مانند `trayectoria` و `fábrica`، و دوستان دروغین با فارسی مانند `furgón`، `saco` و `bomba`) به سطح «سخت» (`HARD`) در هر دو جهت (`NORMAL` و `REVERSE`) (کد نسخه: ۹۱)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **شناسایی و انتقال متقارن ۱,۵۵۶ مفهوم (معادل ۳,۱۱۲ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) به سطح «سخت» (`HARD`) در `docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json`:**
    - **۱,۱۸۱ مفهوم (۲,۳۶۲ رکورد)** از سطح `EASY` به `HARD`، **۳۷۴ مفهوم (۷۴۸ رکورد)** از سطح `MEDIUM` به `HARD` و **۱ مفهوم (`canónigos` / سنبل‌الطیب خوراکی - ۲ رکورد)** از سطح `VERY_HARD` به `HARD` منتقل شدند (شامل **۴۵۰ تک‌واژه `WORD`**، **۸۷۹ عبارت `PHRASE`** و **۲۲۷ جمله `SENTENCE`**؛ بدون هیچ‌گونه تغییر در متون، ترجمه‌ها، یادداشت‌ها یا دسته‌بندی‌ها و با حفظ ۱۰۰٪ تقارن بین دو جهت `NORMAL` و `REVERSE`):
      1. **دوستان دروغین با فارسی و وام‌واژه‌های فرانسوی با معنای متفاوت در اسپانیایی (Persian-Spanish False Friends):** شامل `Furgón` و `Furgoneta` (ون باری / وانت مسقف در اسپانیایی، در حالی که در فارسی «فرقون» معنای چرخ‌دستی بنایی می‌دهد)، `Saco` (کیسه/گونی/کت ≠ ساک دستی)، `Bomba` (پمپ/موتور پمپ/بمب)، `Pila` (باتری قلمی/سینک ظرف‌شویی/توده)، `Goma` (پاک‌کن/لاستیک/چسب)، `Mono` (میمون/لباس کار یکسره/سرهمی)، `Pasta` (پاستا/پول نقد عامیانه/خمیر)، `Compresa` (نوار بهداشتی/کمپرس)، `Persiana` (کرکره پنجره)، `Cómoda` (دراور/راحت)، `Lima` (سوهان ناخن/لیمو ترش)، `Mango` (دسته ابزار/انبه) و `Pastilla` (قرص دارویی/قالب صابون/لنت ترمز).
      2. **تله‌های آوایی بین‌المللی و انگلیسی و عبارات شامل آن‌ها (International & English Lookalikes):** شامل `Trayectoria` (مسیر حرکت/خط سیر خودرو، در حالی که از نظر آوایی شبیه «تراکتور» است)، `Fábrica` (کارخانه ≠ پارچه/فابریک)، `Conductor` / `Conducir`، `Carrera`، `Estación`، `Dirección`، `Colegio`، `Librería`، `Lectura`، `Realizar`، `Actual`، `Sensible`، `Compromiso`، `Argumento`، `Discutir`، `Educado`، `Pretender`، `Recordar`، `Soportar`، `Atender`، `Suceso`، `Casualidad`، `Receta`، `Saldo`، `Paro` و `Borrar` به همراه عبارات و جملات شامل آن‌ها.
      3. **کلمات کم‌کاربرد گیاهی، خوراکی، پزشکی و هواشناسی:** شامل `canónigos` (سنبل‌الطیب خوراکی / کاهوی کوهی)، `cúrcuma` (زردچوبه)، `azafrán` (زعفران)، `berenjena` (بادمجان)، `batata` (سیب‌زمینی شیرین)، `semillas de lino` (تخم کتان)، `nueces de Brasil` (آجیل برزیلی)، اصطلاحات تخصصی آناتومی و پزشکی (`bronquio`، `deltoides`، `lóbulo`، `neurona`، `cesárea`، `cirrosis`، `faringitis`، `gastritis`، `antihistamínico`، `liposucción`، `torniquete`) و اصطلاحات تخصصی هواشناسی (`cúmulonimbos`، `nimboestratos`، `altocúmulos`، `presión atmosférica`، `sensación térmica`).
      4. **بیش از ۷۵۰ اصطلاح فنی خودرو و آیین‌نامه راهنمایی و رانندگی (DGT):** شامل `Inmovilización` (توقیف خودرو)، `Glorieta` (میدان/فلکه)، `Calzada` (سوارهرو)، `Arcén` (شانه راه)، `Alcoholemia` (تست الکل خون)، `Tacógrafo`، `Catalizador`، `Carburador`، `Diferencial`، `Salpicadero` (داشبورد)، `Reposacabezas` (پشت‌سری صندلی)، `Aminorar la marcha` (کاهش سرعت)، `Fase de aproximación` (مرحله نزدیک شدن به تقاطع) و کلیه عبارات آیین‌نامه رانندگی؛ با حفظ کلمات پایه و روزمره حمل‌ونقل (`taxi`، `autobús`، `tren`، `metro`، `avión`، `bicicleta`، `aeropuerto`، `calle`) در سطح `EASY`.
    - **توزیع متقارن نهایی در هر دو جهت `NORMAL` و `REVERSE` (۷,۸۷۵ مفهوم / ۱۵,۷۵۰ رکورد `difficultyStates`):**
      - `EASY`: **۱,۱۷۲ رکورد (۷.۴۴٪)** — جهت `NORMAL`: **۵۸۶** | جهت `REVERSE`: **۵۸۶**
      - `MEDIUM`: **۵,۸۴۶ رکورد (۳۷.۱۲٪)** — جهت `NORMAL`: **۲,۹۲۳** | جهت `REVERSE`: **۲,۹۲۳**
      - `HARD`: **۷,۷۵۸ رکورد (۴۹.۲۶٪)** — جهت `NORMAL`: **۳,۸۷۹** | جهت `REVERSE`: **۳,۸۷۹**
      - `VERY_HARD`: **۹۷۴ رکورد (۶.۱۸٪)** — جهت `NORMAL`: **۴۸۷** | جهت `REVERSE`: **۴۸۷**
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.78.0`.
  - بهبود منطق همگام‌سازی وضعیت دشواری (`isPracticedSeedDifficultyUpgrade`) به‌گونه‌ای که ارتقای سطح دشواری بذر به `HARD` حتی برای کارت‌هایی که قبلاً توسط کاربر تمرین شده‌اند (مانند کارت‌های موجود در مرحله روزانه یا هفتگی) نیز به‌صورت خودکار اعمال شود، در حالی که مرحله یادگیری لایتنر (`stage`)، تاریخ مرور بعدی (`nextReviewDay`)، پارامترهای `SM-2`/`FSRS` و یادداشت‌های شخصی کاربر کاملاً دست‌نخورده و محفوظ باقی می‌مانند.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D68` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md`، `docs/RELEASE_ROUTINE_CHECKLIST.md` و `docs/yadin-backup.json` با نسخه `1.78.0` (کد نسخه: `91`).

---

### [نسخه ۱.۷۷.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### انتقال کلمات مشابه ظاهری و آوایی با معنای متفاوت (Paronyms & Minimal Pairs مانند `sentir`، `sentar`، `cantar`، `contar`، `hombre`/`hambre`/`hombro` و `caro`/`carro`) و عبارات و صرف‌های مشترک آن‌ها به سطح «سخت» (`HARD`) در هر دو جهت (`NORMAL` و `REVERSE`) (کد نسخه: ۹۰)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **شناسایی و ارتقای ۲۲۸ مفهوم دارای شباهت ظاهری، املایی یا تلفظی با معنای متفاوت (معادل ۴۵۶ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) از سطوح آسان و متوسط منحصراً به سطح «سخت» (`HARD`) در `docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json`:**
    - **۵۲ مفهوم (۱۰۴ رکورد)** از سطح `EASY` به `HARD` و **۱۷۶ مفهوم (۳۵۲ رکورد)** از سطح `MEDIUM` به `HARD` ارتقا یافتند (شامل **۳۸ تک‌واژه `WORD`**، **۱۱۳ عبارت `PHRASE`** و **۷۷ جمله کوتاه `SENTENCE` تا حداکثر ۶ کلمه**؛ بدون هیچ‌گونه تغییر در متون، ترجمه‌ها، یادداشت‌ها یا دسته‌بندی‌ها و با حفظ ۱۰۰٪ تقارن بین دو جهت `NORMAL` و `REVERSE`):
      1. **افعال هم‌ریشه، هم‌آوا و دارای صرف‌های مشترک یا نزدیک:** شامل `sentir` / `sentirse` / `sentar` / `sentarse` و صرف‌های مشترک آن‌ها (`Sentir`، `sentir los movimientos`، `sentir el rocío`، `sentarse en la orilla`، `¡Me siento mal!`، `No me siento bien`، `me siento estancado`، `yo siento`، `me siento sola`، `Me siento solo.`، `Me siento bien.`، `Me siento genial.`، `usted sienta`، `sentirse querido`)، `cantar` / `contar` (`Contar`، `contar con los dedos`، `Ser coser y cantar.`)، `creer` / `crear` (`nosotros creemos`، `creo que te estás enamorando`)، `llamar` / `llevar` / `llegar` / `llorar` / `llenar` (`llegar`، `llevar el apellido`)، `pensar` / `pesar` / `pisar` / `posar` (`pisar sobre los talones`، `piensa pensamientos positivos`، `usted piensa`)، `esperar` / `respirar` (`Me cuesta respirar.`، `No puedo respirar bien`)، `dormir` / `morir` (`No puedo dormir.`، `No duermo bien.`، `dormir al bebé`، `usted duerme`، `morirse de hambre`)، `comprar` / `comparar` (`tengo que comprar tampones`)، `volver` / `devolver` / `envolver` / `resolver` (`resolver conflictos`)، `parecer` / `perecer` / `aparecer` (`parecerse a su madre`)، `beber` / `deber` (`beber`)، `perder` / `pedir` / `medir` (`perder sangre`)، `saber` / `caber`، `secar` / `sacar`، `pegar` / `pagar` / `apagar`، `gastar` / `gustar`، `cubrir` / `abrir` و `salir` / `subir` (`subir`، `subir al telesilla`، `salir a comer`، `salir juntos`، `salir mal`).
      2. **واژگان با اختلاف یک یا دو حرف (Minimal Orthographic Pairs):** شامل `hombre` / `hambre` / `hombro`، `mejor` / `mujer`، `pollo` / `polo`، `cerca` / `cerdo` (`Cerdo`)، `pecho` / `techo` (`Me duele el pecho`)، `queso` / `beso` / `peso`، `pelo` / `palo` (`Pelo`، `Pelo lacio`، `Pelo rizado`)، `oveja` / `abeja` / `oreja`، `caballo` / `cabello` (`Cabello`)، `plato` / `plata`، `pato` / `rato`، `vaso` / `paso`، `misa` / `masa` (`Masa muscular`)، `sopa` / `ropa` / `copa`، `lata` / `rata` / `pata`، `piel` / `miel`، `cielo` / `celo` / `hielo`، `viejo` / `viaje`، `lento` / `lente`، `frente` / `fuente` / `puente` (`Frente`) و `cuarto` / `cuatro`.
      3. **واژگان با تلفظ، تکیه یا کشش آوایی مشابه:** شامل `caro` / `carro`، `pero` / `perro`، `sonar` / `soñar`، `coser` / `cocer` (`cocer a presión`، `Ser coser y cantar.`)، `cazar` / `casar` / `caza` / `caso` (`cambiar el apellido al casarse`، `obligar a casarse`) و `sábana` / `sabana`.
    - **توزیع متقارن نهایی در هر دو جهت `NORMAL` و `REVERSE` (۷,۸۷۵ مفهوم / ۱۵,۷۵۰ رکورد `difficultyStates`):**
      - `EASY`: **۳,۵۳۴ رکورد (۲۲.۴۴٪)** — جهت `NORMAL`: **۱,۷۶۷** | جهت `REVERSE`: **۱,۷۶۷**
      - `MEDIUM`: **۶,۵۹۴ رکورد (۴۱.۸۷٪)** — جهت `NORMAL`: **۳,۲۹۷** | جهت `REVERSE`: **۳,۲۹۷**
      - `HARD`: **۴,۶۴۶ رکورد (۲۹.۵۰٪)** — جهت `NORMAL`: **۲,۳۲۳** | جهت `REVERSE`: **۲,۳۲۳**
      - `VERY_HARD`: **۹۷۶ رکورد (۶.۲۰٪)** — جهت `NORMAL`: **۴۸۸** | جهت `REVERSE`: **۴۸۸**
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.77.0` جهت اعمال خودکار سطوح دشواری جدید بر روی کارت‌های تمرین‌نشده در هر دو جهت `NORMAL` و `REVERSE`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D67` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.77.0` (کد نسخه: `90`).

---

### [نسخه ۱.۷۶.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### انتقال کلمات فریبنده، دوستان دروغین (False Friends / Falsos Amigos) و عبارات شامل آن‌ها (مانند `partido`، `carpeta`، `examinarle`) به سطح «سخت» (`HARD`) در هر دو جهت (`NORMAL` و `REVERSE`) (کد نسخه: ۸۹)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **شناسایی و ارتقای ۲۷۱ مفهوم فریبنده و مستعد خطای معنایی (معادل ۵۴۲ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) از سطوح آسان و متوسط منحصراً به سطح «سخت» (`HARD`) در `docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json`:**
    - **۱۲۰ مفهوم (۲۴۰ رکورد)** از سطح `EASY` به `HARD` و **۱۵۱ مفهوم (۳۰۲ رکورد)** از سطح `MEDIUM` به `HARD` ارتقا یافتند (بدون هیچ‌گونه تغییر در متون، ترجمه‌ها، یادداشت‌ها یا دسته‌بندی‌ها و با حفظ ۱۰۰٪ تقارن بین دو جهت `NORMAL` و `REVERSE`):
      1. **نمونه‌های صریح و واژگان اسپانیایی با معنای متفاوت از انتظار اولیه زبان‌آموز:** شامل `el partido` و عبارات آن (`el partido del siglo`، `el hombre del partido` — مسابقه ورزشی/حزب سیاسی در برابر انتظار معنای Party)، `carpeta` (پوشه/پرونده در برابر Carpet)، `examinarle` و افعال ضمیردار معاینه پزشکی (`tengo que examinarle el pecho`، `Voy a medirle`، `Voy a tomarle la temperatura`، `Voy a escucharle los pulmones`)، `carrera` (`¿Cuánto es la carrera?` کرایه تاکسی، `quiero un cambio de carrera` تغییر رشته/مسیر شغلی)، `la carta` (نامه/منو/ورق بازی)، `la dirección` (آدرس/مدیریت/فرمان خودرو)، `estación` (`Estación del año` فصل سال / ایستگاه)، `planta` (طبقه/گیاه/پلان)، `cuadro` (`Cuadro de instrumentos` صفحه پشت آمپر / تابلو)، `obras` (عملیات عمرانی و راه‌سازی)، `marchas largas` (دنده‌های سبک خودرو) و `largas` (چراغ نور بالا / طولانی).
      2. **دوستان دروغین کلاسیک مشابه انگلیسی (English-Spanish False Friends):** شامل `éxito` (موفقیت ≠ exit)، `embarazada` / `embarazo` (باردار/بارداری ≠ embarrassed)، `asistir` (حضور یافتن ≠ assist)، `atender` (رسیدگی کردن/پذیرش ≠ attend)، `realizar` (انجام دادن ≠ realize)، `actual` / `actualmente` (فعلی/در حال حاضر ≠ actual)، `sensible` (حساس ≠ sensible)، `recordar` (به یاد آوردن ≠ record)، `educado` (مؤدب ≠ educated)، `compromiso` (تعهد/قرار ≠ compromise)، `constipado` (سرماخورده ≠ constipated)، `delito` (جرم ≠ delight)، `disgusto` (ناراحتی ≠ disgust)، `suceso` (رویداد ≠ success)، `pretender` (قصد داشتن ≠ pretend)، `intentar` (تلاش کردن ≠ intend)، `ropa` (لباس ≠ rope)، `vaso` (لیوان/رگ خونی ≠ vase)، `fábrica` (کارخانه ≠ fabric)، `librería` (کتاب‌فروشی ≠ library)، `lectura` (مطالعه ≠ lecture)، `idioma` (زبان ≠ idiom)، `pariente` (خویشاوند ≠ parent)، `conductor` (راننده/رسانا ≠ conductor)، `firma` / `firmar` (امضا ≠ firm)، `arena` (شن و ماسه ≠ arena)، `collar` (گردنبند ≠ collar)، `grosero` (بی‌ادب ≠ grocery)، `informe` (گزارش ≠ inform)، `decepción` (ناامیدی ≠ deception)، `molestar` (مزاحم شدن ≠ molest)، `soportar` (تحمل کردن ≠ support)، `receta` (نسخه پزشکی/دستور پخت ≠ receipt) و `tarjeta` (کارت بانکی).
    - **توزیع متقارن نهایی در هر دو جهت `NORMAL` و `REVERSE` (۷,۸۷۵ مفهوم / ۱۵,۷۵۰ رکورد `difficultyStates`):**
      - `EASY`: **۳,۶۳۸ رکورد (۲۳.۱۰٪)** — جهت `NORMAL`: **۱,۸۱۹** | جهت `REVERSE`: **۱,۸۱۹**
      - `MEDIUM`: **۶,۹۴۶ رکورد (۴۴.۱۰٪)** — جهت `NORMAL`: **۳,۴۷۳** | جهت `REVERSE`: **۳,۴۷۳**
      - `HARD`: **۴,۱۹۰ رکورد (۲۶.۶۰٪)** — جهت `NORMAL`: **۲,۰۹۵** | جهت `REVERSE`: **۲,۰۹۵**
      - `VERY_HARD`: **۹۷۶ رکورد (۶.۲۰٪)** — جهت `NORMAL`: **۴۸۸** | جهت `REVERSE`: **۴۸۸**
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.76.0` جهت اعمال خودکار سطوح دشواری جدید بر روی کارت‌های تمرین‌نشده در هر دو جهت `NORMAL` و `REVERSE`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D66` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.76.0` (کد نسخه: `89`).

---

### [نسخه ۱.۷۵.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### همگام‌سازی و تقارن ۱۰۰٪ سطوح دشواری اولیه در هر دو جهت یادگیری (`NORMAL`: اسپانیایی به فارسی و `REVERSE`: فارسی به اسپانیایی) برای تمامی ۷,۸۷۵ مفهوم (کد نسخه: ۸۸)
- **ویژگی‌های جدید و کالیبراسیون بانک واژگان (Features & Seed Calibration):**
  - **یکسان‌سازی کامل سطح دشواری اولیه هر دو جهت `NORMAL` و `REVERSE` در کل بانک واژگان (`docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json`):**
    - رفع عدم تقارن تاریخی در **۱,۶۷۸ مفهوم** که سطح دشواری جهت معکوس (`REVERSE`: فارسی $\to$ اسپانیایی) آن‌ها با جهت عادی (`NORMAL`: اسپانیایی $\to$ فارسی) متفاوت مانده بود:
      - `REVERSE: MEDIUM -> EASY`: **۷۸۸ مفهوم**
      - `REVERSE: MEDIUM -> HARD`: **۶۳۸ مفهوم**
      - `REVERSE: EASY -> HARD`: **۱۰۵ مفهوم**
      - `REVERSE: EASY -> MEDIUM`: **۹۱ مفهوم**
      - `REVERSE: MEDIUM -> VERY_HARD`: **۵۴ مفهوم**
      - `REVERSE: EASY -> VERY_HARD`: **۱ مفهوم**
      - `REVERSE: HARD -> VERY_HARD`: **۱ مفهوم**
    - بازنشانی شمارنده‌های موقت `consecutiveCorrect = 0` و `consecutiveWrong = 0` و همگام‌سازی دقیق پرچم `hasReachedVeryHard = (current == "VERY_HARD")` در تمامی ۱۵,۷۵۰ رکورد (مجموعاً اصلاح و استانداردسازی ۲,۴۰۹ رکورد وضعیت دشواری) بدون هیچ‌گونه تغییر در متون، معانی یا دسته‌بندی‌ها.
    - **توزیع متقارن نهایی در هر دو جهت `NORMAL` و `REVERSE` (۷,۸۷۵ مفهوم / ۱۵,۷۵۰ رکورد `difficultyStates`):**
      - `EASY`: **۳,۸۷۸ رکورد (۲۴.۶۲٪)** — جهت `NORMAL`: **۱,۹۳۹** | جهت `REVERSE`: **۱,۹۳۹**
      - `MEDIUM`: **۷,۲۴۸ رکورد (۴۶.۰۲٪)** — جهت `NORMAL`: **۳,۶۲۴** | جهت `REVERSE`: **۳,۶۲۴**
      - `HARD`: **۳,۶۴۸ رکورد (۲۳.۱۶٪)** — جهت `NORMAL`: **۱,۸۲۴** | جهت `REVERSE`: **۱,۸۲۴**
      - `VERY_HARD`: **۹۷۶ رکورد (۶.۲۰٪)** — جهت `NORMAL`: **۴۸۸** | جهت `REVERSE`: **۴۸۸**
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - **پشتیبانی هم‌زمان از ساختار `"data"` و `"payloads"` در `SeedImporter.importSeedIfNeeded`:** استخراج تابع `parseVocabularyObject` جهت خواندن یکپارچه فایل بذر چه در قالب استاندارد `"data"` و چه در قالب `"payloads" -> "VOCABULARY"`.
  - **ارتقای نسخه بذر به `7875_v1.75.0` و تضمین به‌روزرسانی کارت‌های تمرین‌نشده در هر دو جهت:** اصلاح شرط همگام‌سازی `updatedSeedDiffBatch` برای اعمال سطوح دشواری کالیبره‌شده بر روی تمامی کارت‌های تمرین‌نشده در هر دو جهت `NORMAL` و `REVERSE`.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D65` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.75.0` (کد نسخه: `88`).

---

### [نسخه ۱.۷۴.۰] - ۲۰۲۶-۱۰-۲۹ (۱۴۰۵/۰۸/۰۷)

### انتقال کلمات هم‌آوا و وام‌واژه‌های مشترک فارسی و اسپانیایی به سطح «آسان» (`EASY`) در هر دو جهت (`NORMAL` و `REVERSE`) (کد نسخه: ۸۷)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **شناسایی و تنظیم سطح دشواری ۱۶۰ مفهوم هم‌آوا (Cognates & Loanwords) بین فارسی و اسپانیایی بر روی «آسان» (`EASY`) در هر دو جهت (`docs/yadin-backup.json` و `vocabulary_seed.json`):**
    - **دامنه ساختاری:** منحصراً تک‌واژه‌ها و اسم‌های همراه با حرف تعریف (`el`, `la`, `los`, `las`, `un`, `una`)؛ بدون دست‌زدن به عبارات چندکلمه‌ای یا اصطلاحات ورزشی غیرهم‌آوا (مانند ضربات گلف `Birdie`, `Bogey`, `Driver`, `Putter`).
    - **۴ گروه واژگانی منتقل‌شده به `EASY` در هر دو جهت `NORMAL` و `REVERSE` (`hasReachedVeryHard = false`):**
      1. **وام‌واژه‌های روزمره و عمومی (۱۰۵ مفهوم):** شامل `El hotel` (هتل)، `El hostal` (هاستل)، `el apartamento` (آپارتمان)، `el taxi` (تاکسی)، `el metro` (مترو)، `Autobús` (اتوبوس)، `el tren` (ترن)، `El banco` (بانک)، `el euro` (یورو)، `el dólar` (دلار)، `el cheque` (چک)، `la factura` (فاکتور)، `Cine` (سینما)، `Teatro` (تئاتر)، `Concierto` (کنسرت)، `Ópera` (اپرا)، `Guitarra` (گیتار)، `Piano` (پیانو)، `Violín` (ویولن)، `Radio` (رادیو)، `el teléfono` (تلفن)، `Internet` (اینترنت)، `Cable` (کابل)، `Antena` (آنتن)، `Batería` (باتری)، `Motor` (موتور)، `Gasolina` (بنزین/گازوئیل)، `Gas` (گاز)، `Plástico` (پلاستیک)، `Cemento` (سیمان)، `Asfalto` (آسفالت)، `Cristal` (کریستال)، `Aluminio` (آلومینیوم)، `Bronce` (برنز)، `Pizza` (پیتزا)، `Chocolate` (شکلات)، `Café` (قهوه/کافه)، `Cacao` (کاکائو)، `Vainilla` (وانیل)، `Salsa` (سس)، `Sopa` (سوپ)، `Salchicha` (سوسیس)، `el menú` (منو)، `el restaurante` (رستوران)، `el bar` (بار)، `el salón` (سالن)، `el balcón` (بالکن)، `Terraza` (تراس)، `el parque` (پارک)، `el garaje` (گاراژ)، `Pijama` (پیژامه)، `Chaqueta` (ژاکت)، `Blusa` (بلوز)، `Botas` (بوت)، `Sandalias` (صندل)، `el uniforme` (یونیفرم)، `Champú` (شامپو)، `Crema` (کرم)، `Ducha` (دوش)، `Masaje` (ماساژ)، `Fútbol` (فوتبال)، `Tenis` (تنیس)، `Voleibol` (والیبال)، `Golf` (گلف)، `Esquí` (اسکی)، `Boxeo` (بوکس)، `el yoga` (یوگا)، `el estadio` (استادیوم)، `Medalla` (مدال)، `Récord` (رکورد) و ...
      2. **نام کشورها، شهرها و جغرافیا (۱۲ مفهوم):** `España` (اسپانیا)، `China` (چین)، `Alemania` (آلمان)، `Francia` (فرانسه)، `Italia` (ایتالیا)، `Inglaterra` (انگلستان)، `Rusia` (روسیه)، `Japón` (ژاپن)، `América` (آمریکا)، `Europa` (اروپا)، `Asia` (آسیا) و `Barcelona` (بارسلونا).
      3. **وام‌واژه‌های رایج پزشکی و علمی (۱۳ مفهوم):** `Esqueleto` (اسکلت)، `Clínica` (کلینیک)، `terapia` (تراپی)، `ambulancia` (آمبولانس)، `alcohol` (الکل)، `Ácido` (اسید)، `Química` (شیمی)، `Física` (فیزیک)، `Biología` (بیولوژی)، `Geografía` (جغرافیا)، `Energía` (انرژی)، `Átomo` (اتم) و `el gas` (گاز).
      4. **وام‌واژه‌های تخصصی علمی، پزشکی، فنی و هواشناسی که در فارسی با همان لفظ به‌کار می‌روند (۳۰ مفهوم):** شامل `El catalizador` (کاتالیزور)، `Antibiótico` (آنتی‌بیوتیک)، `Antihistamínico` (آنتی‌هیستامین)، `Neurona` (نورون)، `Bronquio` (برونش)، `Cesárea` (سزارین)، `Cirrosis` (سیروز)، `Faringitis` (فارنژیت)، `Gastritis` (گاستریت)، `Hepatitis` (هپاتیت)، `Liposucción` (لیپوساکشن)، `Prótesis` (پروتز)، `torniquete` (تورنیکت)، `carburador` (کاربراتور)، `diferencial` (دیفرانسیل)، `pistón` (پیستون)، `termostato` (ترموستات)، `Ciclomotor` (موتورسیکلت)، `Tacógrafo` (تاچوگراف)، `Aquaplaning` (آکواپلنینگ)، `Ciclón` (سیکلون)، `Tifón` (تایفون)، `Cúmulus` (کومولوس)، `Cúmulonimbos` (کومولونیمبوس)، `Estratos` (استراتوس)، `Cirros` (سیروس)، `Nimboestratos` (نیمبواستراتوس) و `Altocúmulos` (آلتوکومولوس).
    - **خلاصه آماری و توزیع نهایی ۱۵,۷۵۰ رکورد `difficultyStates`:**
      - به‌روزرسانی **۲۲۵ رکورد وضعیت دشواری** در ۱۶۰ مفهوم (۶۵ مفهوم که در هیچ‌یک از دو جهت آسان نبودند + ۹۵ مفهوم که فقط در یک جهت آسان بودند و اکنون در هر دو جهت `EASY/EASY` شدند).
      - `EASY`: **۳,۲۸۷ رکورد (۲۰.۸۷٪)** (جهت `NORMAL`: ۱,۹۳۹ | جهت `REVERSE`: ۱,۳۴۸)
      - `MEDIUM`: **۸,۶۳۷ رکورد (۵۴.۸۴٪)** (جهت `NORMAL`: ۳,۶۲۴ | جهت `REVERSE`: ۵,۰۱۳)
      - `HARD`: **۲,۹۰۶ رکورد (۱۸.۴۵٪)** (جهت `NORMAL`: ۱,۸۲۴ | جهت `REVERSE`: ۱,۰۸۲)
      - `VERY_HARD`: **۹۲۰ رکورد (۵.۸۴٪)** (جهت `NORMAL`: ۴۸۸ | جهت `REVERSE`: ۴۳۲)
      - **مجموع `HARD` و `VERY_HARD`:** **۳,۸۲۶ رکورد (۲۴.۲۹٪ کل بانک)** — حفظ کامل تعادل ۲۰ تا ۲۵ درصدی سطوح سخت و خیلی سخت.
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.74.0` جهت همگام‌سازی خودکار سطوح دشواری کلمات هم‌آوا در نصب‌های موجود.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D64` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.74.0` (کد نسخه: `87`).

---

### [نسخه ۱.۷۳.۰] - ۲۰۲۶-۱۰-۲۸ (۱۴۰۵/۰۸/۰۶)

### کالیبراسیون هوشمند و چهارمعیاره سطح دشواری واژگان و عبارات (`HARD` و `VERY_HARD`) با تراکم متعادل ۲۴.۷۵٪ کل بانک (کد نسخه: ۸۶)
- **ویژگی‌های جدید و کالیبراسیون زبان‌شناختی بانک واژگان (Features & Seed Calibration):**
  - **اعمال موتور ارزیابی چهارمعیاره بر روی واژگان و عبارات باقی‌مانده در سطوح آسان و متوسط (`docs/yadin-backup.json` و `vocabulary_seed.json`):**
    - **ارتقای ۱۰۷ مفهوم جدید به سطح «خیلی سخت» (`VERY_HARD`: ۲۱۴ رکورد در دو جهت `NORMAL` و `REVERSE` با `hasReachedVeryHard = true`):**
      - شامل **۷۲ اصطلاح عامیانه و کنایی پیشرفته (Modismos C1/C2)** (مانند `COSTAR UN RIÑÓN`, `ESTAR EN LA INOPIA`, `NO PEGAR OJO`, `SER PAN COMIDO`, `METER LA PATA`, `DORMIRSE EN LOS LAURELES`, `PASAR OLÍMPICAMENTE`, `QUEDARSE A CUADROS`, `HACER UN SIMPA`) و **۳۵ ضرب‌المثل، اصطلاح کنایی و واژه تخصصی اداری، حقوقی، مالی، علمی و فنی** (مانند `la curiosidad mató al gato`, `hacer caso omiso`, `dar por sentado`, `brillar por su ausencia`, `tutoría legal`, `unión civil`, `declaración de la renta`, `reconocimiento médico`, `líquido refrigerante`).
    - **ارتقای ۳۸۴ مفهوم جدید به سطح «سخت» (`HARD`: ۷۶۸ رکورد در دو جهت `NORMAL` و `REVERSE`):**
      - **معیار ۱ (عبارات ۴+ کلمه‌ای غیرمبتدی و اصطلاحات کنایی):** ۲۵۳ عبارت شامل عبارات فعلی و ترکیبی با حذف الگوهای مقدماتی A1/A2 (`Me duele...`, `Tengo dolor de...`, `el X de la Y`).
      - **معیار ۲ (ساختارهای گرامری پیشرفته):** ۱۲۵ مدخل دارای وجه التزامی (`Subjuntivo` مانند `quisiera`, `cuando quieras`, `aunque sea`), وجه شرطی (`debería`, `tendría`, `gustaría`), ضمایر مفعولی دوگانه (`agradecértelo`, `se lo`, `me lo`) و زمان‌های کامل/ترکیبی (`haber + participio`).
      - **معیار ۳ (واژگان چندمعنایی و کلمات انتزاعی طولانی):** ۳۸ واژه دارای پسوندهای انتزاعی (`-miento`, `-ción`, `-dad`, `-encia`, `-ismo`) و تعدد معانی متمایز در فارسی.
    - **تثبیت توزیع متوازن نهایی در کل ۱۵,۷۵۰ رکورد `difficultyStates`:**
      - `EASY`: **۳,۰۶۲ رکورد (۱۹.۴۴٪)**
      - `MEDIUM`: **۸,۷۹۰ رکورد (۵۵.۸۱٪)**
      - `HARD`: **۲,۹۱۳ رکورد (۱۸.۵۰٪)**
      - `VERY_HARD`: **۹۸۵ رکورد (۶.۲۵٪)**
      - **مجموع `HARD` و `VERY_HARD`:** **۳,۸۹۸ رکورد از ۱۵,۷۵۰ رکورد (۲۴.۷۵٪ کل بانک)** — دقیقاً در بازه هدف ۲۰ تا ۲۵ درصد، بدون تغییر در معانی، دسته‌بندی‌ها یا جملات آسان.
- **اصلاحات و همگام‌سازی (`SeedImporter.kt`):**
  - ارتقای شناسه نسخه بذر به `7875_v1.73.0` جهت اعمال خودکار سطوح دشواری کالیبره‌شده بر روی کارت‌های تمرین‌نشده در نصب‌های موجود.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D63` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.73.0` (کد نسخه: `86`).

---

### [نسخه ۱.۷۲.۰] - ۲۰۲۶-۱۰-۲۸ (۱۴۰۵/۰۸/۰۶)

### همگام‌سازی فایل پشتیبان جدید (`docs/yadin-backup.json` و `vocabulary_seed.json`: ۷,۸۷۵ مفهوم) و کالیبراسیون هدفمند سطح دشواری واژگان تخصصی (`VERY_HARD`) و جملات بیش از ۵ کلمه (`HARD`) (کد نسخه: ۸۵)
- **ویژگی‌های جدید و کالیبراسیون بانک واژگان (Features & Seed Calibration):**
  - **همگام‌سازی کامل بانک پایه (`app/src/main/assets/seed/vocabulary_seed.json`) با فایل پشتیبان به‌روزشده (`docs/yadin-backup.json`):**
    - ارتقای بانک پایه به **۷,۸۷۵ مفهوم فعال** (شامل **۱,۸۷۰ کلمه `WORD`**، **۴,۱۰۳ اصطلاح و عبارت `PHRASE`** و **۱,۹۰۲ جمله `SENTENCE`**)، **۲۰,۱۴۸ رکورد محتوا و ترجمه** (`۷,۸۷۵` مدخل اسپانیایی و `۱۲,۲۷۳` ترجمه فارسی)، **۱۲ دسته‌بندی استاندارد**، **۸,۰۰۹ نگاشت دسته‌بندی (`conceptCategories`)** و **۱۵,۷۵۰ وضعیت دشواری (`difficultyStates`)** (شامل ۴۱ مفهوم جدید راهنمایی و رانندگی/DGT).
  - **تنظیم سطح دشواری واژگان بسیار تخصصی و کم‌کاربرد بر روی «خیلی سخت» (`VERY_HARD`):**
    - شناسایی و تنظیم سطح دشواری **۳۵۷ مفهوم بسیار تخصصی** (معادل **۷۱۴ رکورد `difficultyStates`** در هر دو جهت `NORMAL` و `REVERSE` همراه با `hasReachedVeryHard = true`) در حوزه‌های ضربات گلف و ورزش‌های تخصصی (مانند `El putt`, `El bogey`, `El birdie`, `El drive`), حرکات بدنسازی و بیومکانیک (`La hiperextensión`, `El press militar`), پزشکی، آناتومی و پاتولوژی (`La amigdalitis`, `La apendicectomía`, `La artrosis`, `El esternocleidomastoideo`), هواشناسی و اقلیم (`La borrasca`, `El anticiclón`, `La cellisca`), اصطلاحات فنی و قانونی خودرو و راهنمایی و رانندگی/DGT (`El aquaplaning`, `La alcoholemia`, `El tacógrafo`, `El subviraje`) و گیاه‌شناسی/مشاغل/حقوق تخصصی.
  - **تنظیم سطح دشواری جملات دارای بیش از ۵ کلمه بر روی «سخت» (`HARD`):**
    - شناسایی تمامی **۷۰۳ جمله (`entryType == "SENTENCE"`) دارای بیش از ۵ کلمه اسپانیایی** و ارتقای سطح دشواری آن‌ها به **`HARD`** (معادل **۱,۳۸۵ رکورد `difficultyStates`** در دو جهت، با حفظ موارد `VERY_HARD` بدون تنزل).
    - حفظ ۱۰۰٪ معانی، ترجمه‌ها، دسته‌بندی‌ها، نوع ساختار و سطح دشواری تمامی سایر واژگان بدون هیچ‌گونه تغییر (`EASY: 3,396`, `MEDIUM: 9,424`, `HARD: 2,159`, `VERY_HARD: 771`).
- **اصلاحات و بهبود همگام‌سازی (`SeedImporter.kt`):**
  - **ارتقای نسخه بذر به `7875_v1.72.0` و حفظ دقیق متون و پرانتزهای توضیحی در درون‌ریزی بذر:**
    - حذف فراخوانی‌های نرمال‌سازی متنی روی محتوای بذر در `SeedImporter.kt` تا ترجمه‌ها و توضیحات داخل پرانتز در فایل پشتیبان (`docs/yadin-backup.json` و `vocabulary_seed.json`) بدون هیچ‌گونه تغییر یا حذفی عیناً در دیتابیس ثبت شوند.
    - افزودن شناسه مفهوم حذف‌شده (`7ed20d88-8c44-4b7b-9d49-3908dde1a566`) به فهرست `obsoleteConceptIds` جهت پاک‌سازی ایمن در نصب‌های قبلی.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم `D62` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.72.0` (کد نسخه: `85`).

---

### [نسخه ۱.۷۱.۰] - ۲۰۲۶-۱۰-۲۷ (۱۴۰۵/۰۸/۰۵)

### بازطراحی اصولی و استاندارد معماری سیستم تمینگ (`YadinThemeSpec`، `YadinThemeRegistry` و `YadinIconSet`) و جداسازی کامل تم‌ها (کد نسخه: ۸۴)
- **ویژگی‌های جدید و ارتقای معماری تم (Features & Architecture):**
  - **تعریف قرارداد استاندارد و مستقل تم (`YadinThemeSpec` در `ThemeTokens.kt`):**
    - ایجاد رابط رسمی `YadinThemeSpec` که هر تم را به عنوان یک پکیج مستقل شامل شناسه (`id`)، عنوان و توضیحات دوزبانه (`titleFa`/`titleEn` و `descriptionFa`/`descriptionEn`)، پالت‌های رنگی روز و شب (`LightColors` و `DarkColors`)، ابعاد (`Dimensions`)، اشکال هندسی (`Shapes`)، سایز آیکون‌ها (`IconSizes`)، مجموعه آیکون‌های اختصاصی (`Icons: YadinIconSet`)، تایپوگرافی (`Typography`) و نگاشت‌های Material Design 3 تعریف می‌کند.
    - افزودن رنگ‌های رتبه‌ای دستاوردها (`tierBronze`, `tierSilver`, `tierGold`, `tierPlatinum`) به `YadinColors` تا هر تم بتواند رنگ مدال‌ها را نیز متناسب با پالت خود سفارشی‌سازی کند.
  - **ایجاد رجیستری مرکزی تم‌ها (`YadinThemeRegistry` در `ThemeTokens.kt`):**
    - پیاده‌سازی مخزن مرکزی `YadinThemeRegistry` با قابلیت ثبت تم‌های جدید (`register`)، بازیابی ایمن تم با شناسه (`getTheme(themeId)`) و دریافت فهرست کل تم‌های فعال (`allThemes()`).
  - **تبدیل سیستم آیکون‌ها به معماری قابل ارث‌بری و بازنویسی (`YadinIconSet` در `YadinIcons.kt`):**
    - طراحی کلاس پایه `open class YadinIconSet` شامل تمامی آیکون‌های برنامه، آیکون‌های تفکیک‌شده دسته‌بندی‌های موضوعی (`categoryMedical`, `categoryTransport`, `categorySports`, `categoryFamily`, `categoryNumbers` و ...) و توابع نگاشت موضوعی (`forAchievementCategory`, `forAchievementTier`, `forCategoryName`, `forStage`, `forDifficulty` و ...) با قابلیت `override` در هر تم اختصاصی.
    - پیاده‌سازی پل پویای `object YadinIcons : YadinIconSet()` که به صورت خودکار به مجموعه آیکون تم فعال متصل می‌شود.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رفع نادیده گرفته شدن `themeId` و حذف وابستگی مستقیم به `GeminiTheme` در `YadinTheme.kt`:**
    - حذف `@Suppress("UNUSED_PARAMETER")` از پارامتر `themeId` در `YadinTheme.kt` و اتصال مستقیم آن به `YadinThemeRegistry.getTheme(themeId)` و `LocalYadinThemeSpec`.
  - **پویاسازی بخش انتخاب تم در `SettingsScreen.kt` و `SettingsViewModel.kt`:**
    - جایگزینی متن ثابت تم در `SettingsScreen.kt` با عنوان زنده تم فعال از `YadinThemeRegistry` و نمایش خودکار چیپ‌های انتخاب تم در صورت وجود بیش از یک تم ثبت‌شده، و اصلاح `toggleTheme()` در `SettingsViewModel.kt` جهت چرخش بین تم‌های رجیستری.
  - **حذف وابستگی مستقیم `ProgressScreen.kt` به `YadinPalette`:**
    - استفاده از توکن‌های `colors.tierBronze` تا `colors.tierPlatinum` و `YadinIcons.forAchievementCategory(group.category)` در کارت دستاوردهای مرحله‌ای.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت تصمیم معماری `D61` و به‌روزرسانی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.71.0` (کد نسخه: `84`).

---

### [نسخه ۱.۷۰.۰] - ۲۰۲۶-۱۰-۲۶ (۱۴۰۵/۰۸/۰۴)

### به‌روزرسانی جامع بانک پایه واژگان (`vocabulary_seed.json`) از فایل پشتیبان جدید (`docs/yadin-backup.json`) و همگام‌سازی هوشمند بذر دیتابیس (کد نسخه: ۸۳)
- **ویژگی‌های جدید و ارتقای بانک واژگان (Features):**
  - **جایگزینی و همگام‌سازی کامل بانک کلمات پایه (`app/src/main/assets/seed/vocabulary_seed.json`) با فایل پشتیبان جدید (`docs/yadin-backup.json`):**
    - به‌روزرسانی بانک اولیه به **۷,۸۳۵ مفهوم فعال** (شامل **۱,۸۶۴ کلمه `WORD`**، **۴,۰۷۳ اصطلاح و عبارت `PHRASE`** و **۱,۸۹۸ جمله `SENTENCE`**)، **۲۰,۰۵۴ رکورد محتوا و ترجمه** (`۷,۸۳۵` مدخل اسپانیایی و `۱۲,۲۱۹` ترجمه فارسی)، **۱۲ دسته‌بندی استاندارد**، **۷,۹۶۵ نگاشت چنددسته‌ای (`conceptCategories`)** و **۱۵,۶۷۰ وضعیت دشواری (`difficultyStates`)**.
    - افزودن **۲۳۶ مفهوم جدید**، اعمال اصلاحات نگارشی و متنی بر روی **۲۴۸ مدخل موجود** و ثبت فهرست **۲۹۷ مفهوم تکراری ادغام‌شده (`obsoleteConceptIds`)** از نسخه پیشین بذر.
- **اصلاحات و بهبود همگام‌سازی (`SeedImporter.kt`):**
  - **ارتقای نسخه بذر به `7835_v1.70.0` و همگام‌سازی ایمن نصب‌های موجود:**
    - حذف خودکار و ایمن مفاهیم تکراری ادغام‌شده قدیمی (`obsoleteConceptIds`) که توسط کاربر تمرین نشده‌اند (`deleteConceptsPermanently`) تا دیتابیس نصب‌های قبلی نیز بدون برجای ماندن کلمات تکراری دقیقاً با بانک جدید همگام شود.
    - خواندن و اعمال کامل فیلدهای `createdAt` و `updatedAt` برای مفاهیم و `consecutiveCorrect`، `consecutiveWrong` و `hasReachedVeryHard` برای وضعیت‌های دشواری، همراه با به‌روزرسانی سطح دشواری پایه برای کارت‌های تمرین‌نشده‌ای که درجه سختی آن‌ها در بکاپ جدید تغییر کرده است.
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.70.0` (کد نسخه: `83`).

---

### [نسخه ۱.۶۹.۰] - ۲۰۲۶-۱۰-۲۵ (۱۴۰۵/۰۸/۰۳)

### رفع جامع تمامی یافته‌های ممیزی خط‌به‌خط کد (`FULL_CODE_AUDIT_REPORT.md`): اصلاح الگوریتم‌های SM-2/FSRS/سختی، بازطراحی موتور گزینه‌های انحرافی آزمون، تکمیل تنظیمات، یکپارچه‌سازی آمار، دوزبانه‌سازی ۱۰۰٪ و استانداردسازی توکن‌های تم (کد نسخه: ۸۲)
- **ویژگی‌های جدید و تکمیل قابلیت‌ها (Features):**
  - **تکمیل و اتصال کامل تنظیمات صوتی و ترجیحات مرور و آزمون (`SettingsScreen.kt`، `FlashcardScreen.kt`، `QuizScreen.kt`، `CommonComponents.kt`):**
    - افزودن کنترل‌های رابط کاربری در صفحه تنظیمات برای **فعال‌سازی تلفظ صوتی (`ttsEnabled`)**، **پخش خودکار تلفظ (`ttsAutoPlay`)**، **سرعت تلفظ (`ttsSpeechRate`: آهسته، عادی، تند)**، **نمایش دسته‌بندی در مرور (`showCategoryInReview`)**، **حالت پیش‌فرض تمرین (`defaultReviewMode`)**، **سطح پیش‌فرض آزمون (`defaultQuizLevel`)** و **ثانیه رفتن خودکار به سؤال بعدی آزمون (`quizAutoAdvanceSeconds`)**.
    - اتصال مستقیم `ttsEnabled` به نمایش `SpeakButton`، اجرای خودکار تلفظ سمت سؤال با `ttsAutoPlay` در فلش‌کارت و آزمون، و پیاده‌سازی تایمر انتقال خودکار پس از پاسخ در `QuizScreen.kt`.
  - **تفکیک دقیق شمارنده سررسید الگوریتمی (`dueAlgorithm`) از سررسید تصادفی (`dueRandom`) (`LearningDao.kt`، `ReviewViewModel.kt`، `ReviewSetupScreen.kt`):**
    - افزودن `getRandomDueCountFlow` (صرفاً مراحل غیر `LEARNED`) در کنار `getDueCountFlow` (شامل کارت‌های بالغ سررسیدشده الگوریتم‌های `SM-2` و `FSRS`) تا کارت‌های مرور در صفحه خانه و صفحه تنظیمات مرور دقیقاً تعداد واقعی کارت‌های آماده همان حالت را نمایش دهند.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رابط کاربری، ناوبری، ویرایش واژه و درون‌ریزی (UI, Navigation & Import Fixes):**
    - **مسدودسازی ژست کشیدن افقی فلش‌کارت پیش از رو شدن پاسخ (`FlashcardScreen.kt`):** مقید کردن `detectHorizontalDragGestures` به `if (isFlipped)` تا کشیدن انگشت پیش از دیدن جواب، کارت را ثبت نکند.
    - **رفع قفل شدن دکمه ذخیره در صفحه افزودن/ویرایش واژه و اصلاح ویرایش در جهت معکوس (`AddEditWordScreen.kt`، `LibraryViewModel.kt`، `MainActivity.kt`):** افزودن کال‌بک `onError` به `saveWord` جهت بازگردانی `isSaving = false` و نمایش خطا؛ جلوگیری از خرد شدن عبارات اسپانیایی حاوی کاما در جهت `CardDirection.REVERSE`؛ امکان حذف تمامی دسته‌بندی‌های یک واژه (`categoryIds = emptyList()`) و بازخوانی فوری `_selectedWordDetail` پس از ذخیره.
    - **اصلاح پشته ناوبری در مشاهده و حذف واژه (`MainViewModel.kt`):** استفاده از `navigateTo(Screen.WordDetailScreen(conceptId))` در `selectWordDetail` و `navigateBack()` در `deleteWord` و حذف کلیک صوری کارت تک‌تم در `SettingsScreen.kt`.
    - **حفظ کامل فراداده و ساختار `ParsedEntry` در صفحه بازبینی ورود (`ImportReviewScreen.kt`):** نگهداری نمونه اصلی `ParsedEntry` در `ReviewItem` تا فیلدهای `entryType`، `categoryNames`، `variants`، `breakdowns` و `relations` هنگام تأیید تکی یا گروهی از بین نروند.
    - **انتخاب خودکار دسته‌بندی جدید بلافاصله پس از ساخت (`ReviewSetupScreen.kt`، `ImportScreen.kt`، `LibraryScreen.kt`):** بازگردانی شناسه دسته‌بندی ساخته‌شده در کال‌بک `addCategory` و انتخاب خودکار آن.
    - **نمایش تاریخ واقعی مرور بعدی برای کارت‌های بالغ SM-2 و FSRS در جزئیات واژه (`WordDetailScreen.kt`):** بررسی `sm2Repetitions > 0 || fsrsReps > 0` پیش از نمایش عبارت «حافظه بلندمدت دائمی».
  - **الگوریتم درجه سختی کلمات (`DifficultyCalculator.kt`):**
    - حفظ شمارنده پاسخ‌های صحیح متوالی (`consecutiveCorrect = currentCorrect`) هنگام زدن دکمه «سخت» (`HARD`) بر روی واژگان دارای درجه سختی `HARD`.
  - **موتور تولید کوییز و گزینه‌های انحرافی (`QuizDistractorScorer.kt` و `ReviewRepository.kt`):**
    - افزودن تابع `entryTypeSimilarity` و اصلاح فرمول `calculateConfusability` بر پایه وزن‌های استاندارد مشخصات (`0.55 * lexicalSim + 0.25 * categoryBonus + 0.20 * typeSim`) بدون وابستگی به درجه سختی واژه.
    - پشتیبانی کامل از دسته‌بندی‌های چندگانه (`concept_categories`) در تشخیص هم‌دسته بودن گزینه‌ها.
    - یکپارچه‌سازی انتخاب و رتبه‌بندی گزینه‌های هر ۳ سطح آزمون (`BEGINNER`، `NORMAL`، `ADVANCED`) در متد `rankCandidatesByLevel` و رفع باگ ریاضی `abs(score - 0.5)` در سطح عادی همراه با اعمال جریمه تکرار گزینه‌های غلط بین سؤالات متوالی یک جلسه (`usedDistractorCounts`).
  - **الگوریتم‌های تکرار با فاصله (`Sm2Algorithm.kt`، `FsrsAlgorithm.kt`، `ReviewViewModel.kt`):**
    - تفکیک فواصل مرور اول در الگوریتم `SM-2` (`HARD = 1 روز`، `GOOD = 2 روز`، `EASY = 4 روز`) و تضمین یکنواختی اکید (`hardInt < goodInt < easyInt`) در `previewIntervals`.
    - تضمین فاصله حداقل ۱ روز بیشتر برای دکمه `GOOD` نسبت به `HARD` در الگوریتم `FSRS` (`max(hardInterval + 1, ...)`) و همگام‌سازی `nextState.stability` با فاصله نهایی اعمال‌شده.
    - بازگرداندن پارامترهای به‌روزشده `SM-2` و `FSRS` در `SubmitResult` و به‌روزرسانی کارت‌های داخل حافظه جلسه (`_sessionCards`) در `ReviewViewModel.kt`.
  - **آمار، دستاوردها، پیش‌بینی و بهینه‌سازی کوئری‌ها (`ReviewSessionDao.kt`، `LearningDao.kt`، `VocabularyRepository.kt`، `StatisticsViewModel.kt`، `SeedImporter.kt`):**
    - افزودن `INNER JOIN concepts c ON c.id = rh.conceptId WHERE c.active = 1` و فیلتر `direction` به کوئری‌های تاریخچه و نمودار فعالیت روزانه و اتصال آن به جهت فعال در `StatisticsViewModel.kt`.
    - حذف ۶ کوئری تکراری در `checkAchievements` و جلوگیری از درج مجدد دستاوردهای از پیش بازشده.
    - یکسان‌سازی گرد کردن امتیاز ماندگاری با `.roundToInt()`، افزودن کارت‌های سررسید گذشته تمرین‌شده (`getOverduePracticedCount`) به پیش‌بینی مرورهای آینده (`getUpcomingForecast`)، حذف حلقه N+1 در محاسبه تسلط موضوعی (`getCategoryMasteryRaw` با پشتیبانی از `concept_categories`)، حفظ فیلدهای SM-2/FSRS در بازیابی خودکار `SeedImporter.kt` و استفاده از `Locale.US` در تاریخ متادیتای بکاپ.
  - **دوزبانه‌سازی کامل (`strings.xml`) و استانداردسازی توکن‌های تم (`ThemeTokens`):**
    - انتقال تمامی رشته‌های هاردکدشده از `MainActivity.kt`، `LibraryScreen.kt`، `VocabularyRepository.kt`، `BackupRepository.kt`، `VocabularyAuditService.kt`، `FieldValidationEngine.kt`، `FileReaders.kt` و `VocabularyParser.kt` به فایل‌های منابع دوزبانه (`values/strings.xml`، `values-fa/strings.xml`، `values-en/strings.xml`).
    - جایگزینی ارتفاع هاردکد نوار ناوبری (`64.dp` $\to$ `dimensions.navHeight`) و اشکال هاردکد `RoundedCornerShape` با توکن‌های `LocalYadinShapes` و `LocalYadinDimensions` در `MainActivity.kt`، `CommonComponents.kt`، `CategoryDropdown.kt`، `LibraryScreen.kt` و `BackupScreen.kt`.
- **به‌روزرسانی مستندات (Documentation):**
  - تکمیل گزارش ممیزی و وضعیت رفع تمامی موارد در `docs/FULL_CODE_AUDIT_REPORT.md` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.69.0` (کد نسخه: `82`).

---

### [نسخه ۱.۶۸.۱] - ۲۰۲۶-۱۰-۲۵ (۱۴۰۵/۰۸/۰۳)

### رفع کندی شدید شمارش کارت‌ها در صفحه تنظیمات مرور و حذف زیرکوئری‌های سنگین همبسته در `LearningDao` (کد نسخه: ۸۱)
- **اصلاحات کارایی و پایگاه داده (Performance & Database Fixes):**
  - **حذف دو زیرکوئری همبسته `EXISTS (SELECT 1 FROM contents ...)` از کوئری‌های شمارش و انتخاب کارت در `LearningDao.kt` (`countFilteredCandidates` و `getFilteredCandidateConceptIds`):** وجود این دو زیرکوئری با شرط `languageCode = 'fa'` و `TRIM(cnt.text) != ''` باعث می‌شد موتور SQLite برای هر یک از ۷,۸۹۶ مفهوم، ایندکس `index_contents_languageCode` جدول ۲۰,۳۸۹ رکوردی `contents` را پیمایش کند (~۹۸ میلیون بررسی ردیف در هر بار تغییر فیلتر) و شمارش کلمات در صفحه مرور چند دقیقه طول بکشد. با حذف این زیرکوئری‌های سنگین از لایه SQL (در حالی که اعتبارسنجی محتوا در `fetchCardsForSession` حفظ شده است)، زمان شمارش فیلترها به کمتر از ۵ میلی‌ثانیه کاهش یافت.
  - **حذف فیلتر اضافی `difficulty_states` در حالت انتخاب هر ۴ سطح دشواری و بهینه‌سازی پارامترهای `IN` در `ReviewRepository.kt`.**
  - **حذف فراخوانی‌های غیرضروری شمارش مجدد دیتابیس در `ReviewSetupScreen.kt` هنگام تغییر حالت تمرین (آزمون/فلش‌کارت)، سطح آزمون یا سقف کارت‌ها.**
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.68.1` (کد نسخه: `81`).

---

### [نسخه ۱.۶۸.۰] - ۲۰۲۶-۱۰-۲۵ (۱۴۰۵/۰۸/۰۳)

### پالایش و رفع کامل ۸ مورد تاییدشده در ممیزی فنی هوش مصنوعی کلاد (Claude Audit)، اصلاح مرز کلمه در پاک‌سازی گرامری کوییز، همگام‌سازی زبان رابط کاربری و ایمن‌سازی خروجی‌ها (کد نسخه: ۸۰)
- **اصلاحات الگوریتمی، امنیتی و پایداری (Algorithm, Security & Stability Fixes):**
  - **اعمال مرز کلمه (Word Boundary) و اولویت‌بندی عبارات طولانی‌تر در حذف توضیحات گرامری کوییز (`QuizDistractorScorer.kt`):** جایگزینی حلقه `replace` زیررشته‌ای ساده با عبارت باقاعده مبتنی بر مرز توکن (`GRAMMAR_CLARIFIER_REGEX`) و اولویت‌دهی به `"غیررسمی"` پیش از `"رسمی"` تا کلماتی مانند «جمعه»، «جمعیت» یا «یاسمن» که شامل زیررشته‌های `"جمع"` یا `"اسم"` هستند دچار حذف کاراکتر نشوند.
  - **همگام‌سازی فوری و پایدار زبان رابط کاربری (`ui_language`) در `SharedPreferences("yadin_settings")` (`SettingsViewModel.kt`):** ذخیره هم‌زمان زبان انتخابی کاربر در `SharedPreferences("yadin_settings")` هنگام فراخوانی `setUiLanguage` و دریافت جریان `uiLanguageFlow` (از جمله پس از بازیابی بکاپ) تا `MainActivity.attachBaseContext` در راه‌اندازی مجدد برنامه (Cold Start) زبان صحیح را اعمال کند.
  - **اصلاح شرط بازیابی خودکار بکاپ محلی در `SeedImporter.importSeedIfNeeded` (`SeedImporter.kt`):** حذف شرط نادرست `practicedCount == 0` که برای کاربران تازه‌نصب اجرا می‌شد و محدودسازی بازیابی به وضعیت کسری واقعی رکوردهای یادگیری (`currentLearningCount < existingConceptIds.size * 2`).
  - **اعمال سقف ایمنی حجم (`readBoundedBytes`) بر روی `xl/sharedStrings.xml` در خواندن فایل‌های اکسل (`FileReaders.readXlsx`):** جلوگیری از مصرف بیش از حد حافظه در فایل‌های XLSX حجیم یا دستکاری‌شده.
  - **تطابق مبتنی بر توکن برای کلمات کوتاه در تشخیص آیکون دسته‌بندی‌ها (`YadinIcons.forCategoryName`):** جلوگیری از تطابق کاذب زیررشته `"art"` روی کلماتی مانند `"start"` یا `"smart"` و `"کار"` روی `"کارت"`.
  - **ایمن‌سازی خروجی اکسل (CSV) در برابر تزریق فرمول (`BackupRepository.escapeCsv`):** خنثی‌سازی سلول‌هایی که با کاراکترهای فرمول اکسل (`=`, `@`, `+`, `-` غیرعددی) آغاز می‌شوند.
  - **همگام‌سازی کامل کلیدهای ترجمه در `values/strings.xml`، `values-fa/strings.xml` و `values-en/strings.xml` و محلی‌سازی خطاهای `LibraryViewModel.kt`.**
- **به‌روزرسانی مستندات (Documentation):**
  - تکمیل وضعیت حل تمامی ۸ مورد در سند `docs/CLAUDE_AUDIT_CHECKLIST.md` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.68.0` (کد نسخه: `80`).

---

### [نسخه ۱.۶۷.۰] - ۲۰۲۶-۱۰-۲۵ (۱۴۰۵/۰۸/۰۳)

### پالایش و رفع کامل ۱۳ باگ تاییدشده در ممیزی فنی هوش مصنوعی کیمی (Kimi Audit)، بهینه‌سازی الگوریتم FSRS، صف سررسید SM-2/FSRS و پایداری اتمیک آزمون (کد نسخه: ۷۹)
- **اصلاحات الگوریتمی و زمان‌بندی مرور (Algorithm & Scheduling Fixes):**
  - **حفظ حضور کارت‌های بالغ SM-2 و FSRS (با فاصله $\ge 60$ روز) در صف مرور سررسید و تقویم پیش‌بینی (`LearningDao.kt`):** اصلاح کوئری‌های `getFilteredCandidateConceptIds`، `countFilteredCandidates` و `getScheduledReviewsByDay` تا کارت‌های الگوریتم‌های `SM2` و `FSRS` که فاصله مرور آن‌ها به ۶۰ روز یا بیشتر رسیده (و مرحله نمایشی `LEARNED` گرفته‌اند اما `nextReviewDay` معتبر دارند) در موعد سررسید خود وارد صف مرور و نمودار پیش‌بینی شوند.
  - **رفع باگ تشخیص `isFirstReview` در الگوریتم FSRS پس از زدن دکمه «فراموش کردم» در مرور اول (`FsrsAlgorithm.kt`):** اصلاح شرط `isFirstReview` تا کارتی که در اولین مرور `AGAIN` خورده و وارد وضعیت `LEARNING` (`lapses = 1, stability = 0.48`) شده است، در مرور بعدی مجدداً کارت کاملاً جدید فرض نشود.
  - **هماهنگ‌سازی فرمول `initialDifficulty` با وزن‌های FSRS-4.5 (`FsrsAlgorithm.kt`):** اصلاح تابع محاسبه دشواری اولیه به فرمول خطی استاندارد FSRS-4.5 (`W[4] - (grade - 3.0) * W[5]`) تا دشواری اولیه برای گزینه «خوب (`GOOD`)» دقیقاً روی `5.0` قرار گیرد، تفکیک یکنواخت `AGAIN (6.70) > HARD (5.85) > GOOD (5.00) > EASY (4.15)` برقرار شود و بازگشت به میانگین (`Mean Reversion`) به سمت `5.0` عمل کند.
- **اصلاحات دیتابیس، آزمون و پایداری (Database, Quiz & Stability Fixes):**
  - **یکتاسازی اتمیک `reviewAttemptId` و حفظ شمارنده‌های متوالی در مسیر Idempotent (`ReviewRepository.kt`):** انتقال بررسی `getHistoryByAttemptId` به درون تراکنش `runInTransaction` و بازگرداندن دقیق مقادیر `consecutiveCorrect` و `consecutiveWrong` از وضعیت فعلی کارت.
  - **بازگردانی خودکار (Rollback) وضعیت گزینه انتخابی آزمون در صورت بروز خطای دیتابیس (`ReviewViewModel.kt`):** ذخیره وضعیت قبلی `_quizSelectedOption` و `_quizUserAnswers` پیش از ثبت خوش‌بینانه و بازگردانی آن‌ها در بلوک `catch`.
  - **حذف کلمات غیرفعال (Soft-Deleted) از استخر گزینه‌های انحرافی آزمون (`ConceptDao.getRandomContents`):** افزودن `INNER JOIN concepts c ON cnt.conceptId = c.id WHERE c.active = 1`.
  - **اعتبارسنجی حضور هر دو زبان مبدأ و مقصد در انتخاب کارت‌های مرور (`LearningDao.kt` و `ReviewRepository.kt`):** بررسی وجود متن غیرخالی برای هر دو زبان مبدأ و مقصد در کوئری کاندیدها و حذف fallback نادرست `.ifEmpty { sourceVariants }` در `fetchCardsForSession`.
  - **پشتیبانی کامل از جدول واسط `concept_categories` در فیلترهای دسته‌بندی (`LearningDao.kt` و `ConceptDao.kt`):** اعمال شرط `EXISTS (SELECT 1 FROM concept_categories ...)` در کوئری‌های جلسه مرور، جستجوی کتابخانه و استخر گزینه‌های هم‌دسته کوییز.
  - **تکمیل شرط وضعیت `COMPLETED` در دستاورد «آزمون‌های بی‌نقص» (`ReviewSessionDao.getPerfectQuizSessionsCount`):** شمارش منحصراً جلسات آزمون تکمیل‌شده (`status = 'COMPLETED'`) که به تمامی سؤالات جلسه (`COUNT(*) >= rs.totalItems`) پاسخ صحیح داده‌اند.
  - **ذخیره `optionsJson` هنگام ثبت پاسخ آزمون (`ReviewViewModel.submitQuizAnswer`):** سریال‌سازی ۴ گزینه سؤال به فرمت JSON و ارسال به `reviewRepo.submitAnswer`.
  - **اعمال سرعت تلفظ (`ttsSpeechRate`) در موتور `TtsManager` و همگام‌سازی زنده در `MainViewModel`:** افزودن پشتیبانی از `setSpeechRate` در `TtsManager.kt` و اتصال مستقیم آن به جریان `settingsVm.ttsSpeechRate`، به همراه پاک‌سازی جلسات `ACTIVE` قدیمی (`abandonOrphanActiveSessions`) در بدو راه‌اندازی برنامه.
  - **محلی‌سازی پیام‌های خطای داخلی در `ReviewViewModel` و `VocabularyRepository` (`strings.xml` فارسی و انگلیسی).**
- **به‌روزرسانی مستندات (Documentation):**
  - تدوین و تکمیل سند `docs/KIMI_AUDIT_CHECKLIST.md` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.67.0` (کد نسخه: `79`).

---

### [نسخه ۱.۶۶.۰] - ۲۰۲۶-۱۰-۲۴ (۱۴۰۵/۰۸/۰۲)

### بازرسی جامع الگوریتم‌ها (Grok Audit)، اصلاح شاخص ماندگاری حافظه، همگام‌سازی دکمه «سخت» با سطح دشواری، ارتقای موتور کوییز حرفه‌ای و دوزبانه‌سازی کامل خروجی‌ها (کد نسخه: ۷۸)
- **ویژگی‌های جدید (Features):**
  - **حفظ پیوستگی وضعیت کارت هنگام تغییر الگوریتم مرور (`FsrsAlgorithm.resolveEffectiveState` و `Sm2Algorithm.resolveEffectiveState`):** همگام‌سازی خودکار پایداری (`Stability`) و فاصله مرور اولیه بر اساس مرحله فعلی یا سابقه قبلی کارت هنگام جابه‌جایی کاربر بین الگوریتم‌های `YADIN`، `SM-2` و `FSRS` تا کارت‌های مرور‌شده از صفر شروع نشوند.
  - **استخر هدفمند هم‌دسته برای موتور کوییز سطح حرفه‌ای (`ConceptDao.getContentsByCategories` و `ReviewRepository.generateQuizQuestions`):** واکشی مستقیم کاندیدهای هم‌دسته با کارت‌های نشست در کنار نمونه تصادفی گسترده، اولویت‌دهی به کاندیدهای هم‌دسته پیش از حذف تکراری‌ها، و افزایش سقف امتیازدهی به ۲۴۰ کاندید هدفمند جهت تضمین انتخاب چالش‌برانگیزترین گزینه‌های انحرافی در سطح `PROFESSIONAL`.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رفع خطای تغییر نکردن سطح سختی کلمات در آزمون و فلش‌کارت با آستانه سفارشی (`ReviewRepository.submitAnswer` و `QuizScreen.kt`):** خواندن مستقیم مقدار ذخیره شده `difficultyThreshold` از دیتابیس در لحظه ثبت پاسخ و رفع باگ ارسال آرگومان با نام در `QuizScreen.kt`.
  - **اصلاح محاسبه شاخص ماندگاری حافظه و حذف دوباره‌شماری کلمات مرورنشده (`VocabularyRepository.getRetentionMetrics` و `LearningDao.kt`):** افزودن `getActiveConceptCountForDirection` و `getPracticedCountByStage` تا کلمات مرحله روزانه (`dailyWords`) و امتیاز وزن‌دار منحصراً از بین کلمات تمرین‌شده (`lastReviewedDay IS NOT NULL`) در همان جهت مرور محاسبه شوند.
  - **همگام‌سازی منطقی دکمه «سخت» (`Sm2Quality.HARD`) با سطح دشواری واژه (`DifficultyCalculator.updateDifficultyForHardRating`):** تفکیک رفتار گزینه «سخت» (یادآوری موفق همراه با دشواری) از «فراموش کردم» (`AGAIN`)؛ به گونه‌ای که زدن دکمه «سخت» کلمات `EASY` و `MEDIUM` را تا سقف `HARD` بالا می‌برد، کلمات `HARD` را در `HARD` تثبیت می‌کند (بدون سقوط به `VERY_HARD`) و کلمات `VERY_HARD` را در صورت رسیدن به آستانه به `HARD` تعدیل می‌نماید. همچنین حفظ پرچم `hasReachedVeryHard` برای کلمات دارای وضعیت اولیه `VERY_HARD` تضمین شد.
  - **تطابق ۱۰۰٪ پیش‌نمایش دکمه‌های FSRS با فاصله ثبت‌شده واقعی (`FsrsAlgorithm.calculateNextReview`):** انتقال شرط یکنواختی فواصل (`again <= hard <= good < easy`) به درون `calculateNextReview`.
  - **اصلاح کوئری دستاورد «کلمات سخت تسلط‌یافته» (`LearningDao.getMasteredHardWordsCount`):** شمارش دقیق کلماتی که قبلاً به سطح `VERY_HARD` رسیده‌اند (`hasReachedVeryHard = 1`) و اکنون به سطح `EASY` یا `MEDIUM` مسلط شده‌اند.
  - **دوزبانه‌سازی کامل رشته‌های رابط کاربری و خروجی‌های اکسل (`strings.xml`، `BackupRepository.kt`، کامپوننت‌های آمار و `ImportScreen.kt`):** انتقال تمامی متون و هدرهای CSV به فایل‌های منابع فارسی و انگلیسی (`values`، `values-fa` و `values-en`) و حذف توابع بلااستفاده در `Enums.kt`.
- **به‌روزرسانی مستندات (Documentation):**
  - ایجاد سند چک‌لیست بازرسی فنی `docs/GROK_AUDIT_CHECKLIST.md` و همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.66.0` (کد نسخه: `78`).

---

### [نسخه ۱.۶۵.۰] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### رفع کامل باگ‌های صفحه بازبینی و تعیین تکلیف کلمات در پالایش کتابخانه، بازنویسی صفحه «درباره یادین» و پاک‌سازی منابع و فایل‌های زائد (کد نسخه: ۷۷)
- **ویژگی‌های جدید (Features):**
  - **تکمیل عملیات تکی و گروهی در صفحه بازبینی کلمات مشکوک (`ImportReviewScreen.kt`، `LibraryViewModel.kt`، `LibraryScreen.kt`):**
    - افزودن دکمه‌های عملیاتی مستقیم روی هر کارت شامل **«ادغام با کلمه مشابه»** (`onMergeConcept`) و **«ثبت و تأیید»** (`onApplySingleFix`) جهت تعیین تکلیف فوری هر آیتم بدون نیاز به خروج از صفحه.
    - بازنویسی موتور استخراج **«انتقال متن دوم به یادداشت»** (`extractSecondaryToNote`) با پشتیبانی کامل از متون چندخطی، عبارات داخل پرانتز در هر دو فیلد اسپانیایی و فارسی، جداکننده‌های دو‌نقطه/نقطه‌ویرگول/خط تیره، اسلش (`/`)، ترجمه‌های چندبخشی (`،`) و یادداشت‌های `[فرم دیگر در کتابخانه: ...]`.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **ذخیره‌سازی پایدار وضعیت آیتم‌های تعیین‌تکلیف‌شده در پالایش کتابخانه (`LibraryViewModel.kt`، `SettingsRepository.kt`):** ذخیره شناسه‌های تاییدشده با دکمه «بدون تغییر» یا «تأیید و بستن» در `SettingsRepository` (`dismissed_audit_concept_ids`) و اعمال بلافاصله تغییرات در دیتابیس Room تا آیتم‌های تعیین‌تکلیف‌شده در اجراهای بعدی پالایش مجدداً نمایش داده نشوند.
  - **بهبود تشخیص ادغام خودکار جملات هم‌معنی در `VocabularyAuditService.kt`:** ارتقای تابع `areTranslationsEquivalentOrComplementary` با مقایسه توکن‌های نرمال‌شده ترجمه فارسی (ضریب تشابه ژاکارد $\ge 0.45$ یا حداقل ۲ واژه کلیدی مشترک) تا جملات اسپانیایی یکسان با تفاوت جزئی در اکسان یا علائم نگارشی به صورت خودکار ادغام شوند.
  - **بازنویسی و اصلاح کامل متون صفحه «درباره یادین» (`AboutScreen.kt` و `strings.xml`):** حذف متون تکراری، ناقص یا ناهماهنگ، درج نام سازنده به صورت خالص `manidigit` بدون متن فارسی اضافی، و همگام‌سازی دقیق آمار بانک کلمات (۷,۸۹۶ مفهوم و ۲۰,۳۸۹ ترجمه در ۱۲ دسته‌بندی تخصصی).
  - **پاک‌سازی جامع فایل‌های مرده و منابع بلااستفاده:** حذف ۲۱۲ رشته متنی بلااستفاده و تکراری از فایل‌های `strings.xml` (`values`، `values-fa` و `values-en`)، حذف فایل‌های موقت و قدیمی (`.aistudio/`، `public/`، `docs/PROPOSED_ISSUES_LIST.md`) و افزودن مسیرهای موقت پلتفرم به `.gitignore`.
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.65.0` (کد بیلد `77`).

---

### [نسخه ۱.۶۴.۱] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### رفع خطای بیلد پایپ‌لاین گیت‌هاب اکشنز (GitHub Actions CI)، اصلاح تست‌های هماهنگ‌سازی تعجب و تفکیک املای اسپانیایی (کد نسخه: ۷۶)
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رفع قطعی ارور تست و بیلد در پایپ‌لاین گیت‌هاب (`job/120391250416`):** برطرف‌سازی خطاهای `testDebugUnitTest` در فرآیند اجرای تست‌های خودکار CI.
  - **اصلاح هماهنگ‌سازی علامت تعجب در `TextUtilities.normalizePersianTranslation`:** تصحیح ترتیب تقدم افزودن `!` فارسی برای عبارات تعجبی اسپانیایی (`¡...!`) حتی در صورتی که نقطه پایانی پیش‌تر در گام پاک‌سازی جملات کوتاه حذف شده باشد.
  - **اصلاح تشخیص کلمات نزدیک در `TextUtilities.areSpanishNearSpellingVariants`:** افزودن شرط تطابق ریشه مشترک (`commonPrefixWith`) برای جلوگیری از یکی انگاشتن نادرست واژه‌های کوتاه ۴ حرفی مجزا (مانند `casa` و `cama`).
  - **پاک‌سازی فایل‌های زائد و سازمان‌دهی ساختار رپازیتوری:** حذف دایرکتوری‌های بی‌استفاده موقت (`public` و `scripts`) و نگه‌داری نظم کدبیس.
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.64.1` (کد بیلد `76`).

---

### [نسخه ۱.۶۴.۰] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### رفع خطای تشخیص ترجمه‌های فارسی دارای پرانتز لاتین طولانی (`ITV`)، بازطراحی چیدمان بدون سرریز صفحه ورود دسته‌ای و ترمیم خودکار نیم‌فاصله‌های کپی‌پیست (کد نسخه: ۷۵)
- **ویژگی‌های جدید (Features):**
  - **تشخیص هوشمند جهت و خط فارسی در حضور پرانتزهای لاتین طولانی (`TextUtilities.isRtlText`، `TextUtilities.startsWithPersianScript`، `VocabularyParser.classifyLine`):** ارزیابی متن بیرون از پرانتز و کروشه (`ALL_BRACKETED_BLOCKS_REGEX`) پیش از شمارش کل حروف؛ بنابراین ترجمه‌های فارسی که توضیح لاتین طولانی داخل پرانتز دارند (مانند `مرکز معاینه فنی خودرو در اسپانیا (Inspección Técnica de Vehículos)` برای مدخل `ITV`) همیشه به عنوان خط ترجمه فارسی تشخیص داده می‌شوند و به اشتباه سرخط اسپانیایی جدید فرض نمی‌گردند.
  - **ترمیم خودکار نیم‌فاصله‌های حذف‌شده در متون کپی‌پیست‌شده فارسی (`TextUtilities.normalizePersianTranslation` و `VocabularyParser.flushEntry`):** بازگردانی هوشمند نیم‌فاصله (`\u200C`) در کلمات دارای یای نکره/نسبت پس از ه غیرملفوظ (`رایانهای` $\to$ `رایانه‌ای`، `جادهای` $\to$ `جاده‌ای`، `حرفهای` $\to$ `حرفه‌ای`، `بیمهای` $\to$ `بیمه‌ای`)، جمع‌های چسبیده (`فرکانسها` $\to$ `فرکانس‌ها`)، صفت‌های مفعولی چسبیده (`سیستمیشده` $\to$ `سیستمی‌شده`، `تاییدشده` $\to$ `تایید‌شده`)، پسوندهای `...گذاری`/`...گذار`/`...شناختی`/`...کشی` (`پلاک‌گذاری`، `شماره‌گذاری`، `بیمه‌گذار`، `روان‌شناختی`، `خط‌کشی`) و ترکیبات متداول (`روان‌گردان`، `اتومبیل‌رانی`، `کم‌توان`، `تمام‌خطر`، `صورت‌جلسه`، `بیمه‌نامه`، `زمین‌گیر`، `یدک‌کش`، `سواره‌رو`، `زیست‌محیطی`، `پایه‌یک`، `حمل‌ونقل`، `ضمانت‌اجرا`، `سی‌سی`).
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **رفع سرریز عمودی و خروج دکمه‌های عملیاتی از کادر صفحه در `ImportScreen.kt`:** انتقال کنترل‌های بالای پیش‌نمایش (انتخابگر دسته‌بندی، چیپ‌های سیاست تکرار، کارت هشدارها و بنر بازبینی دستی) به عنوان آیتم‌های درون `LazyColumn(Modifier.weight(1f))` و تثبیت نوار دکمه‌های پایین صفحه (`بازبینی و ویرایش لغات قبل از ذخیره`، `تأیید و ذخیره در واژه‌نامه` و `بازگشت به ویرایش متن`) تا در هیچ اندازه‌ای از صفحه از کادر خارج نشوند.
  - **فارسی‌سازی پیام هشدار پارسر (`ParseWarning.toString` در `DomainModels.kt`) و حذف هشدار مضاعف در `VocabularyParser.kt`:** بازنویسی `toString()` برای نمایش پیام خوانای فارسی (`خط X («متن»): توضیح`) به جای خروجی خام `ParseWarning(type=..., lineNumber=...)` و جلوگیری از ثبت دوبل هشدار در خطوط بدون ترجمه.
  - **پشتیبانی از پرانتز و علائم چسبیده به اختصارهای لاتین در `FieldValidationEngine.kt`:** پاک‌سازی علائم نگارشی اطراف توکن‌های لاتین هنگام بررسی اختصارهای مجاز در ترجمه فارسی.
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md`، `docs/PROPOSED_ISSUES_LIST.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.64.0` (کد بیلد `75`).

---

### [نسخه ۱.۶۳.۰] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### ارتقای جامع موتور پالایش و ادغام هوشمند و استانداردسازی نگارشی دوزبانه اسپانیایی-فارسی (کد نسخه: ۷۴)
- **ویژگی‌های جدید (Features):**
  - **تشخیص فرم‌های دوگانه اسلش‌دار در برابر فرم تکی (`TextUtilities.kt`، `VocabularyAuditService.kt`):** شناسایی خودکار کارت‌های حاوی فرم مذکر و مؤنث اسلش‌دار (مانند `Claro / clara` یا `el sobrino / la sobrina`) در برابر کارت‌های تکی (`claro`، `el sobrino`)؛ ادغام خودکار در صورت هم‌پوشانی ترجمه‌های فارسی با حفظ فرم کامل اسلش‌دار برای یادگیری هر دو جنسیت، و ارسال موارد بدون هم‌پوشانی به صف بازبینی.
  - **تشخیص تکراری‌های متفاوت در نقطه (`.`)، سه‌نقطه (`...`) و تضاد لحن (`!` / `?`):** ادغام خودکار عبارات هم‌معنی که تنها در نقطه یا سه‌نقطه پایانی تفاوت دارند (مانند `Vale.` و `Vale...`) و هدایت هوشمند جفت‌های دارای تضاد لحن بین مکث (`...`) و تعجب/سؤال (`¡Ándale!` در برابر `Ándale...` یا `¡Órale!` در برابر `Órale...`) به لیست بازبینی دستی (`suspiciousGroups`).
  - **کشف تکراری‌های پنهان از روی ترجمه فارسی یکسان و املای نزدیک اسپانیایی:** گروه‌بندی معکوس مفاهیم بر اساس کلید نرمال‌شده ترجمه فارسی (`persianDedupeKey`) و شناسایی جفت‌هایی که متن اسپانیایی آن‌ها فاصله ویرایشی لوانشتاین $\le 2$ با تعداد کلمات و حرف آغازین یکسان دارد (مانند `claro`/`claros`، `tranquilo`/`tranquila`، `tienes`/`tienen`) جهت نمایش در صف بازبینی.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - **موتور استانداردسازی نگارشی ترجمه فارسی و هماهنگی دوزبانه (`TextUtilities.normalizePersianTranslation`):**
    - هماهنگ‌سازی علائم پرسشی و تعجبی بین دو زبان: افزودن خودکار `؟` به انتهای ترجمه فارسی جملات پرسشی اسپانیایی (`¿...?`) و تبدیل نقطه پایانی `.` به `!` در ترجمه جملات تعجبی (`¡...!`).
    - اعمال خودکار نیم‌فاصله استاندارد (`\u200C`) در پیشوندهای فعلی (`می‌`، `نمی‌`) و پسوندهای جمع و صفت برتر (`‌ها`، `‌تر`، `‌ترین`).
    - تبدیل علامت سؤال و ویرگول لاتین (`?`، `,`) در متون فارسی به معادل استاندارد فارسی (`؟`، `،`) و حذف نقطه پایانی اضافی از ترجمه‌های کوتاه ۱ تا ۲ کلمه‌ای (مانند `قبوله.` $\to$ `قبوله`).
  - اعمال خودکار نرمال‌سازی دوزبانه در همگام‌سازی بذر دیتابیس (`SeedImporter.kt` نسخه `7896_v1.63.0` بدون حذف یا جایگزینی رکوردهای `concepts`)، سیستم پالایش (`VocabularyAuditService.kt`) و افزودن/ویرایش کلمات (`VocabularyRepository.kt`).
- **به‌روزرسانی مستندات (Documentation):**
  - همگام‌سازی کامل `README.md`، `docs/Yadin-Specification1-1.md`، `docs/CHANGELOG.md`، `docs/PROPOSED_ISSUES_LIST.md` و `docs/RELEASE_ROUTINE_CHECKLIST.md` با نسخه `1.63.0` (کد بیلد `74`).

---

### [نسخه ۱.۶۲.۰] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### اصلاح خودکار علائم تعجب و سؤال وارونه اسپانیایی (`¡...!` / `¿...?`) و ایزوله‌سازی جهت چپ‌به‌راست (LTR) در رابط کاربری (کد نسخه: ۷۳)
- **ویژگی‌های جدید (Features):**
  - **موتور پالایش نگارشی علائم اسپانیایی (`TextUtilities.normalizeSpanishPunctuation`):** تشخیص و اصلاح خودکار علائم تعجب و سؤال وارونه اسپانیایی شامل تکمیل جفت‌های ناقص (`¡Hola` $\to$ `¡Hola!`، `Hola!` $\to$ `¡Hola!`)، رفع عدم تطابق علامت آغازین و پایانی (`¿Pero qué pasa!` $\to$ `¡Pero qué pasa!`)، اصلاح علامت وارونه در انتهای جمله (`¡Bien¡` $\to$ `¡Bien!`) و پشتیبانی از بخش‌های درونی جملات مرکب (مانند `Si te caes, ¡levántate!`).
  - **ایزوله‌سازی جهت چپ‌به‌راست (`LTR`) متون اسپانیایی در رابط کاربری راست‌به‌چپ (`FormatUtils.ltrIsolate` و صفحات نمایش):** افزودن کاراکترهای ایزوله دوجهته یونیکد (`\u2066...\u2069`) و تنظیم صریح `TextDirection.Ltr` در کارت‌های کتابخانه، فلش‌کارت، آزمون، جزئیات کلمه و صف بازبینی پالایش تا علائم `¡` و `!` در محیط RTL جابه‌جا نشوند.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - اصلاح کامل ۴۲ مدخل دارای علامت تعجب/سؤال ناقص یا نامنطبق در فایل‌های بانک پایه (`app/src/main/assets/seed/vocabulary_seed.json` و `docs/yadin-custom-backup.json`) و همگام‌سازی ایمن آن‌ها در دیتابیس کاربران بدون آسیب به سابقه مرور.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت مشخصات پالایش نگارشی اسپانیایی و ایزوله‌سازی LTR در اسناد مرجع پروژه.

---

### [نسخه ۱.۶۱.۰] - ۲۰۲۶-۱۰-۲۳ (۱۴۰۵/۰۸/۰۱)

### ارتقای سیستم پالایش کلمات تکراری اسپانیایی با نادیده‌گرفتن حروف تعریف (`el, la, los, las`) و حفظ جنسیت اسم (کد نسخه: ۷۲)
- **ویژگی‌های جدید (Features):**
  - **کلید ادغام بدون حرف تعریف و بدون علائم نگارشی (`TextUtilities.analyzeSpanishHeadword` و `spanishDedupeKey`):** نادیده‌گرفتن حروف تعریف معین اسپانیایی (`el, la, los, las`) و علائم نگارشی (`¡!¿?.,;…`) صرفاً در محاسبه کلید تشخیص تکراری (بدون حذف حرف تعریف از عنوان اصلی کارت) همراه با استثنا کردن ضمایر موصولی و عبارات ثابت (`el que`, `la que`, `un poco`, `una vez`).
  - **انتخاب هوشمند بهترین عنوان اسپانیایی هنگام ادغام (`selectPreferredSpanishHeadword`):** حفظ اولویت فرم دارای حرف تعریف معین و اکسان کامل (مانند حفظ `El trampolín` در ادغام `Trampolín` و `El trampolín`) جهت آموزش جنسیت اسم به زبان‌آموز.
  - **تفکیک دوگانه ادغام خودکار از بازبینی دستی (`VocabularyAuditService.partitionDuplicateGroups`):** ادغام خودکار موارد قطعی (کلید یکسان، تفاوت صرفاً در حرف تعریف/حروف بزرگ/علائم، یا تفاوت اکسان با هم‌پوشانی ترجمه فارسی) و ارسال موارد مشکوک (تضاد جنسیت `el` در برابر `la` مانند `el cura` / `la cura` یا تفاوت اکسان با معانی متفاوت مانند `el papa` / `el papá`) به صف بازبینی دستی در `ImportReviewScreen.kt`.
- **اصلاحات و باگ‌زدایی (Fixes):**
  - افزودن تست‌های واحد در `TextUtilitiesTest.kt` و `VocabularyAuditServiceTest.kt` برای تضمین حفظ حرف تعریف و تفکیک دقیق تکراری‌های قطعی از مشکوک.
- **به‌روزرسانی مستندات (Documentation):**
  - ثبت قواعد تشخیص کلمات تکراری با حروف تعریف اسپانیایی در مستندات فنی پروژه.

---

### [نسخه ۱.۶۰.۰] - ۲۰۲۶-۱۰-۲۱

### ارتقای بانک پایه به ۷,۸۹۶ مفهوم، طبقه‌بندی هوشمند ساختار واژگان (کلمه، اصطلاح و عبارت، جمله) و افزودن فیلتر دو‌ستونه در صفحه مرور (کد نسخه: ۷۱)
- **۱. ارتقای بانک کلمات پایه به ۷,۸۹۶ مفهوم و طبقه‌بندی ساختاری کل مدخل‌ها (`vocabulary_seed.json`، `SeedImporter.kt`، `VocabularyParser.kt`، `FileReaders.kt`):**
  - جایگزینی و ارتقای بانک کلمات پایه با فایل پشتیبان جدید شامل **۷,۸۹۶ مفهوم فعال**، **۲۰,۳۸۹ رکورد ترجمه** و **۱۵,۷۹۲ رکورد سطح دشواری** با حفظ کامل دسته‌بندی اصلی **«افعال پایه»** و سایر دسته‌های موضوعی.
  - افزودن موتور تشخیص خودکار نوع ساختار (`VocabularyParser.classifyEntry`) و تخصیص دقیق یکی از سه نوع **`WORD` (کلمه: ۱,۹۲۲ مورد)**، **`PHRASE` (اصطلاح و عبارت: ۴,۰۱۵ مورد)** و **`SENTENCE` (جمله: ۱,۹۵۹ مورد)** به تک‌تک مدخل‌های اسپانیایی در بانک پایه، ورود گروهی و فایل‌های پشتیبان.
  - همگام‌سازی ایمن و بدون تخریب پیشرفت کاربران قبلی در `SeedImporter.kt` (نسخه بذر `7896_v1.60.0`) جهت به‌روزرسانی خودکار فیلد `entryType` برای کلمات موجود در دیتابیس.
- **۲. افزودن فیلتر «کلمه، اصطلاح و جمله» در کنار فیلتر «دسته‌بندی موضوعی» در صفحه مرور (`ReviewSetupScreen.kt`، `CategoryDropdown.kt`، `LearningDao.kt`، `ReviewRepository.kt`):**
  - نصف کردن سطر فیلتر در کارت منبع کلمات صفحه مرور به دو ستون هم‌عرض و هم‌ارتفاع (`۵۰٪ / ۵۰٪`): ستون اول برای **«دسته‌بندی موضوعی»** (`ExposedCategoryDropdown`) و ستون دوم برای **«کلمه، اصطلاح و جمله»** (`ExposedEntryTypeDropdown`).
  - پشتیبانی زنده در کوئری‌های `countFilteredCandidates` و `getFilteredCandidateConceptIds` جهت شمارش لحظه‌ای کلمات واجد شرایط و ساخت جلسه مرور اختصاصی بر اساس نوع انتخاب‌شده (تک‌واژه، اصطلاح و عبارت، یا جمله).
  - بهبود انتخاب هوشمند گزینه‌های انحرافی در آزمون ۴ گزینه‌ای (`generateQuizQuestions`) با اولویت دادن به گزینه‌های هم‌نوع با سؤال (کلمه با کلمه، اصطلاح با اصطلاح، جمله با جمله).

---

### [نسخه ۱.۵۹.۰] - ۲۰۲۶-۱۰-۲۰

### کالیبراسیون و بازنگری فرمول‌های «دستاوردهای زنجیره‌ای» متناسب با بانک بیش از ۷,۰۰۰ واژه و بازطراحی جامع بخش «راهنما و آموزش یادین» (کد نسخه: ۷۰)
- **۱. کالیبراسیون فرمول‌ها و آستانه‌های ۵ دسته دستاوردهای زنجیره‌ای (`Enums.kt`، `ReviewRepository.kt`، `ReviewSessionDao.kt`، `AchievementDao.kt`):**
  - **دایره کلمات (`VOCABULARY`):** افزایش پله‌های چهارگانه تمرین واژگان به **برنز: ۱۰۰**، **نقره: ۵۰۰**، **طلا: ۲,۰۰۰** و **پلاتین: ۵,۰۰۰ واژه**.
  - **کلمات یادگرفته لایتنر (`RETENTION`):** افزایش پله‌های تثبیت حافظه بلندمدت به **برنز: ۱۰۰**، **نقره: ۵۰۰**، **طلا: ۲,۰۰۰** و **پلاتین: ۵,۰۰۰ واژه**.
  - **مهارت آزمون (`QUIZ`):** تغییر کامل فرمول از «تعداد سؤالات یک آزمون تکی» به **«مجموع تعداد آزمون‌های تکمیل‌شده با نمره کامل ۱۰۰٪ (حداقل ۵ سؤال)»** در سطوح **برنز: ۵**، **نقره: ۲۰**، **طلا: ۵۰** و **پلاتین: ۱۰۰ آزمون بی‌نقص** (`getPerfectQuizSessionsCount`).
  - **کلمات سخت (`HARD_WORDS`):** افزایش سقف رام کردن واژگان خیلی‌سخت به **برنز: ۱۰**، **نقره: ۵۰**، **طلا: ۱۵۰** و **پلاتین: ۵۰۰ واژه**.
  - **رگبار و مداومت (`STREAK`):** افزایش سقف مرور متوالی به یک سال کامل (**برنز: ۷ روز**، **نقره: ۳۰ روز**، **طلا: ۱۰۰ روز** و **پلاتین: ۳۶۵ روز متوالی**).
  - **بازسنجی خودکار دوطرفه (`unlock` / `relock`):** همگام‌سازی خودکار وضعیت نشان‌های قبلی کاربر با آمار واقعی در زمان راه‌اندازی برنامه یا زدن دکمه «به‌روزرسانی آمار» تا نشان‌هایی که با اعداد کوچک قبلی باز شده بودند، دقیقاً بر اساس پیشرفت واقعی نمایش داده شوند.
- **۲. بازطراحی جامع و حرفه‌ای بخش «راهنما و آموزش یادین» (`HelpScreen.kt`، `strings.xml`، `values-fa/strings.xml`، `values-en/strings.xml`):**
  - افزودن کارت خوش‌آمدگویی و راهنمای گام‌به‌گام شروع سریع برای کاربران تازه‌وارد.
  - مستندسازی کامل و شفاف ۳ الگوریتم مرور (**یادین ۴ مرحله‌ای**، **SM-2** و **FSRS**)، نحوه اولویت‌بندی کلمات سررسیدشده در برابر کلمات جدید، ۴ دکمه کیفیت پاسخ فلش‌کارت و شرایط ورود کلمه به مخزن «یادگرفته».
  - توضیح کامل حالت‌های تمرین (فلش‌کارت تعاملی و آزمون ۴ گزینه‌ای در ۳ سطح مبتدی، نرمال و حرفه‌ای)، سیستم پویای دشواری واژگان، یادگیری دوطرفه مستقل و ابزارهای مدیریت کتابخانه و پشتیبان‌گیری.

---

### [نسخه ۱.۵۸.۰] - ۲۰۲۶-۱۰-۱۹

### افزودن موتورهای مستقل الگوریتم FSRS و SM-2، انتخابگر نرخ هدف ماندگاری حافظه، ۴ دکمه کیفیت پاسخ فلش‌کارت و رفع جامع باگ‌های ممیزی Grok (کد نسخه: ۶۹)
- **۱. پیاده‌سازی کامل الگوریتم مدرن تکرار با فاصله FSRS (`FsrsAlgorithm.kt`، `YadinDatabase.kt` نسخه ۱۱، `ReviewRepository.kt`):**
  - ایجاد فایل و موتور مستقل **FSRS (Free Spaced Repetition Scheduler - FSRS-4.5/5)** بر پایه مدل سه‌مؤلفه‌ای حافظه **DSR (Difficulty, Stability, Retrievability)** و منحنی فراموشی توانی.
  - افزودن فیلدهای `fsrsStability`، `fsrsDifficulty`، `fsrsReps`، `fsrsLapses` و `fsrsState` به جدول `learning_states` همراه با مهاجرت ایمن دیتابیس به نسخه ۱۱ و پشتیبانی در پشتیبان‌گیری/بازیابی JSON.
  - افزودن انتخابگر **نرخ هدف ماندگاری حافظه (Desired Retention: ۸۵٪، ۹۰٪ پیش‌فرض، ۹۵٪)** در صفحه تنظیمات هنگام انتخاب الگوریتم FSRS.
  - افزودن کارت مجزای **«مرور هوشمند FSRS»** در صفحه تنظیمات مرور (`ReviewSetupScreen.kt`) و پیش‌نمایش فواصل ۴ دکمه کیفیت پاسخ در پشت فلش‌کارت.
- **۲. پیاده‌سازی کامل الگوریتم کلاسیک SM-2 (`Sm2Algorithm.kt`، `FlashcardScreen.kt`، `ReviewSetupScreen.kt`):**
  - ایجاد فایل و موتور مستقل **SM-2 (SuperMemo 2)** با محاسبه ضریب آسانی پویا (`EF >= 1.3`)، تعداد تکرار و فاصله مرور بعدی.
  - افزودن ۴ دکمه کیفیت پاسخ (**فراموش کردم، سخت، خوب، عالی**) همراه با پیش‌نمایش فاصله مرور بعدی در حالت فلش‌کارت و پشتیبانی خودکار در آزمون ۴ گزینه‌ای.
  - افزودن کارت مجزای **«مرور هوشمند SM-2»** در صفحه تنظیمات مرور و انتخابگر الگوریتم در تنظیمات برنامه.
- **۳. رفع جامع باگ‌های منطقی ممیزی Grok در ساخت کارت‌ها، کوییز و وضعیت جلسه (`ReviewRepository.kt`، `LanguagePairConfig.kt`):**
  - تفکیک دقیق محتوای زبان مبدأ (`es`) و مقصد (`fa`) در `fetchCardsForSession` و استخراج صحیح `note` متناسب با جهت مرور.
  - پشتیبانی از تمامی واریانت‌های اسپانیایی در پاسخ‌های معتبر جهت معکوس (`REVERSE`).
  - پاک‌سازی خودکار آیتم‌های یتیم (`Orphan`) و آیتم‌های بدون گزینه انحرافی (`PENDING`) و همگام‌سازی دقیق `session.totalItems` با تعداد واقعی کارت‌ها/سؤالات معتبر.
  - حذف دوباره‌کاری در فیلترینگ گزینه‌های انحرافی (`generateQuizQuestions`)، یکتاسازی معنایی گزینه‌ها قبل از `shuffle` و پرتاب خطای صریح در `submitAnswer` برای نشست‌های غیرفعال.

---

### [نسخه ۱.۵۷.۰] - ۲۰۲۶-۱۰-۱۹

### بازطراحی نمودار «فعالیت مرور» به ستون‌های کپسولی دو‌بخشی، حذف کارت تکراری «پیشرفت یادگیری» و افزایش تمایز بصری گزینه‌های انتخاب‌شده در تنظیمات مرور (کد نسخه: ۶۸)
- **۱. بازطراحی نمودار «فعالیت مرور» به ستون‌های کپسولی دو‌بخشی (`DailyReviewChart.kt`، `strings.xml`، `values-fa/strings.xml`، `values-en/strings.xml`):**
  - حذف خط منحنی سبز دقت و نقاط دایره‌ای که به دلیل مقیاس دوگانه (تعداد مرور در برابر درصد دقت) و اتصال روزهای بدون مرور باعث سردرگمی می‌شدند.
  - پیاده‌سازی **ستون‌های کپسولی دو‌بخشی (Stacked / Proportional Capsule Bars)** که در آن کل ارتفاع ستون نشان‌دهنده تعداد کل مرورهای آن روز یا بازه است (با رنگ پس‌زمینه کمرنگ و کادر ظریف) و بخش پایینی ستون متناسب با نسبت پاسخ‌های صحیح (`correctCount / totalCount`) درون برش کپسولی (`clipPath`) با رنگ پررنگ پر می‌شود.
  - به‌روزرسانی برچسب‌های راهنمای پایین نمودار به **«پاسخ‌های صحیح»** و **«کل مرورها»** و حفظ کامل بنر تعاملی جزئیات هنگام لمس هر ستون.
- **۲. حذف کارت تکراری «پیشرفت یادگیری» از صفحه آمار (`ProgressScreen.kt`):**
  - حذف کارت «پیشرفت یادگیری» جهت رفع تکرار مفهومی با کارت جامع «شاخص پایداری و ماندگاری حافظه» (`RetentionGaugeCard`).
- **۳. افزایش کنتراست و تمایز بصری گزینه‌های انتخاب‌شده در صفحه تنظیمات مرور (`ReviewSetupScreen.kt`):**
  - تقویت پس‌زمینه و ضخامت کادر گزینه‌های انتخاب‌شده و کمرنگ‌سازی گزینه‌های انتخاب‌نشده در بخش‌های حالت تمرین، مراحل مرور، سطح سختی کلمات، سطح سختی گزینه‌های آزمون و سقف تعداد کلمات جلسه.

---

### [نسخه ۱.۵۶.۰] - ۲۰۲۶-۱۰-۱۸

### اصلاح نمودار دایره‌ای «شاخص پایداری و ماندگاری حافظه» (`RetentionGaugeCard`) و وضوح بخش پرنشده (کد نسخه: ۶۷)
- **۱. تبدیل گیج «شاخص پایداری و ماندگاری حافظه» به دایره کامل ۳۶۰ درجه با حلقه پس‌زمینه کمرنگ (`RetentionGaugeCard.kt`):**
  - تغییر زاویه رسم پس‌زمینه (Track) از کمان ناقص ۲۴۰ درجه به **دایره کامل ۳۶۰ درجه (`startAngle = -90f`, `sweepAngle = 360f`)** تا فرم دایره‌ای نمودار در تمامی درصدها کاملاً مشخص باشد.
  - اصلاح رنگ بخش پرنشده دایره از `colors.surfaceVariant` (که روی کارت تیره تقریباً هم‌رنگ پس‌زمینه کارت بود و دیده نمی‌شد) به **تینت کمرنگ رنگ فعال شاخص (`statusColor.copy(alpha = 0.22f)`)** تا کل دایره به وضوح دیده شود و بخش پرشده با رنگ پررنگ روی آن حرکت کند.
- **۲. همسان‌سازی رنگ پس‌زمینه (Track) سایر نوارهای پیشرفت صفحه آمار (`ProgressScreen.kt`، `CategoryMasteryCard.kt`، `StudyHabitsCard.kt`):**
  - تغییر `trackColor` در نوارهای پیشرفت «تسلط موضوعات»، «عادات مطالعه» و «کارت‌های دستاورد مرحله‌ای» از `colors.surfaceVariant` به نسخه کمرنگ رنگ فعال همان نوار (`alpha = 0.18f`).

---

### [نسخه ۱.۵۵.۰] - ۲۰۲۶-۱۰-۱۸

### ایجاد مخزن متمرکز آیکون‌های تم (`YadinIcons` / `YadinTheme.icons`) بر پایه استاندارد Material Icons و یکدست‌سازی سراسری هدر کارت‌ها (`YadinSectionHeader`) (کد نسخه: ۶۶)
- **۱. ایجاد مخزن واحد و متمرکز آیکون‌های تم (`YadinIcons.kt` و اتصال به `YadinTheme.icons`):**
  - حذف کامل تمامی فراخوانی‌های پراکنده و مستقیم `Icons.Default.*` و `Icons.AutoMirrored.*` در تمامی ۲۲ صفحه و کامپوننت برنامه (`ui/screens/*` و `ui/components/*`) و هدایت ۱۰۰٪ آیکون‌ها به مرجع واحد `YadinIcons` در ۱۲ دسته‌بندی معنایی (۱. ناوبری و ساختار، ۲. نوع محتوا و حالت مطالعه، ۳. دوره‌های زمانی لایتنر، ۴. وضعیت یادگیری و فیلترهای تمرین، ۵. سطح دشواری محتوا، ۶. سطح مهارت کاربر در آزمون، ۷. آمار و فیلترهای کلمات، ۸. عملیات کلمات، دسته‌بندی و صدا، ۹. ورود گروهی، پشتیبان‌گیری و ممیزی هوشمند، ۱۰. نمودارها، تحلیل و دستاوردها، ۱۱. تنظیمات، ظاهر، زبان و راهنما، ۱۲. وضعیت‌های سیستمی و هشدارها).
- **۲. رفع تداخل معنایی و چندگانگی آیکون‌ها در سطح کل برنامه:**
  - تفکیک آیکون **آزمون ۴ گزینه‌ای** (`FactCheck`) از **راهنما و آموزش** (`HelpOutline`).
  - تفکیک آیکون **کل کلمات / بانک کلمات** (`LibraryBooks`) از **کتاب دسته‌بندی / پشت فلش‌کارت** (`MenuBook`).
  - تفکیک آیکون **نشان برند و تم هوش مصنوعی** (`AutoAwesome`) از **پالایش و ممیزی هوشمند دیتابیس** (`AutoFixHigh`).
  - تفکیک آیکون **فایل پشتیبان JSON** (`DataObject`) از **یادداشت متنی و فایل متنی** (`Description`) و **جدول اکسل CSV** (`TableChart`).
  - تفکیک آیکون **انتخاب قلمرو پشتیبان‌گیری** (`Checklist`) از **وضعیت موفق** (`CheckCircle`).
- **۳. استانداردسازی سراسری هدر تمامی کارت‌ها (`YadinSectionHeader`):**
  - جایگزینی تمامی هدرهای دستی کارت‌ها در صفحات و کامپوننت‌های آمار، جزئیات کلمه، پشتیبان‌گیری و درباره ما (`CategoryMasteryCard`، `DailyReviewChart`، `RetentionGaugeCard`، `StudyHabitsCard`، `UpcomingForecastCard`، `WordDetailScreen`، `BackupScreen` و `AboutScreen`) با کامپوننت استاندارد `YadinSectionHeader`.

---

### [نسخه ۱.۵۴.۰] - ۲۰۲۶-۱۰-۱۸

### استانداردسازی سراسری ۶ گروه آیکون‌های رابط کاربری و یکسان‌سازی اصطلاحات «یادگرفته» و «تصادفی (رندوم)» (کد نسخه: ۶۵)
- **۱. استانداردسازی متمرکز آیکون‌های ۶گانه رابط کاربری (`CommonComponents.kt` و تمامی صفحات):**
  - **نوع محتوا / حالت مطالعه (`getReviewModeIcon`):** آزمون ۴ گزینه‌ای (`Quiz`) و فلش‌کارت تعاملی (`Style`).
  - **دوره‌های زمانی لایتنر (`getStageIcon`):** روزانه (`Today`)، هفتگی (`DateRange`) و ماهانه (`CalendarMonth`).
  - **وضعیت یادگیری و فیلترهای تمرین (`getReviewTypeIcon`):** تصادفی (رندوم) (`Shuffle`) و یادگرفته (`Verified`).
  - **سطح دشواری محتوا (`getDifficultyIcon`):** آسان (`CheckCircle`)، متوسط (`Tune`)، سخت (`LocalFireDepartment`) و خیلی سخت (`Bolt`).
  - **سطح مهارت کاربر در آزمون (`getQuizDifficultyIcon`):** مبتدی (`Eco`)، نرمال (`Shield`) و حرفه‌ای (`WorkspacePremium`).
  - **آمار و فیلترهای کلمات (`getVocabStatIcon`):** کل کلمات (`MenuBook`)، تمرین‌شده‌ها (`AssignmentTurnedIn`)، تمرین‌نشده (`HourglassEmpty`) و یادگرفته (`Verified`).
- **۲. یکسان‌سازی کامل اصطلاحات «یادگرفته» و «تصادفی (رندوم)» (`strings.xml`، `values-fa/strings.xml`، `values-en/strings.xml` و `BackupRepository.kt`):**
  - حذف دوگانگی بین «تثبیت‌شده» و «یادگرفته» و جایگزینی سراسری با واژه واحد **«یادگرفته»** و آیکون واحد (`Verified`) در صفحه اصلی، مراحل لایتنر، تنظیمات مرور، فیلتر کتابخانه، صفحه آمار، دستاوردها و گزارش‌های اکسل (CSV).
  - جایگزینی تمامی عبارات «آزاد» و «مرور آزاد» با عبارت استاندارد **«تصادفی (رندوم)»** در سراسر برنامه.

---

### [نسخه ۱.۵۳.۰] - ۲۰۲۶-۱۰-۱۸

### ساده‌سازی و یکدست‌سازی بخش «انتخاب مدل خروجی» در صفحه پشتیبان‌گیری (JSON در برابر اکسل CSV) (کد نسخه: ۶۴)
- **تبدیل ۴ گزینه گیج‌کننده فرمت به ۲ دکمه کنار هم (`BackupScreen`)**:
  - حفظ کامل کارت «انتخاب اجزا و قلمرو پشتیبان‌گیری» (سوییچ پشتیبان‌گیری جامع + ۷ تیک جزئی کلمات، دسته‌بندی‌ها، دشواری، رگبار، لایتنر، تاریخچه و تنظیمات) بدون هیچ تغییری.
  - حذف ۴ کارت عمودی و تکراری فرمت خروجی و جایگزینی با **۲ دکمه انتخابی استاندارد و هم‌اندازه کنار هم (`YadinSelectableChip`)**: **«فایل پشتیبان (JSON)»** و **«فایل اکسل (CSV)»**.
- **تشخیص هوشمند ساختار خروجی اکسل بر اساس تیک‌های بالا (`BackupOptions.resolveExcelExportFormat`)**:
  - اتصال مستقیم خروجی اکسل (CSV) به تیک‌های انتخاب‌شده در بخش اجزای بکاپ (تولید جدول خالص کلمات در صورت انتخاب واژگان، جدول گزارش پیشرفت در صورت انتخاب آمار/رگبار، یا خروجی اکسل جامع در صورت انتخاب ترکیبی).

---

### [نسخه ۱.۵۲.۰] - ۲۰۲۶-۱۰-۱۸

### استانداردسازی سراسری سیستم طراحی (Design System)، یکدست‌سازی کاشی‌های «سطح سختی گزینه‌های آزمون»، هدرهای تمام صفحات و چیپ‌های تعاملی (کد نسخه: ۶۳)
- **طراحی و پیاده‌سازی کامپوننت‌های پایه استاندارد (`YadinSelectableChip` و `YadinScreenHeader`) در `CommonComponents.kt`:**
  - ایجاد دکمه و کاشی انتخابگر یکپارچه `YadinSelectableChip` با پشتیبانی از چیدمان عمودی و افقی، حفظ تینت رنگی معنایی ظریف (`alpha = 0.07f`) و کادر رنگی (`alpha = 0.30f`) در حالت انتخاب‌نشده (مشابه کاشی‌های لایتنر) و هایلایت پررنگ (`alpha = 0.18f` و کادر `1.5.dp`) در حالت انتخاب‌شده.
  - ایجاد هدر استاندارد `YadinScreenHeader` با دکمه بازگشت دایره‌ای `38.dp` کادردار، تایپوگرافی یکسان عنوان (`titleMedium Bold`)، زیرعنوان اختیاری و اسلات اکشن‌های سمت چپ، و جایگزینی هدرهای ناهماهنگ در تمامی ۷ صفحه فرعی (`ReviewSetupScreen`، `AddEditWordScreen`، `WordDetailScreen`، `ImportScreen`، `ImportReviewScreen`، `BackupScreen` و `HelpScreen` و `AboutScreen`).
- **هم‌خانواده‌سازی کامل دکمه‌های صفحه تنظیمات مرور (`ReviewSetupScreen.kt`):**
  - تبدیل دکمه‌های **«سطح سختی گزینه‌های آزمون»** (مبتدی، عادی، حرفه‌ای) به کاشی‌های عمودی تینت‌دار با آیکون و رنگ معنایی اختصاصی (سبز، آبی، کهربایی) در هر دو حالت انتخاب‌شده و انتخاب‌نشده تا ۱۰۰٪ با کاشی‌های «سطح دشواری کلمات» و «مراحل لایتنر» یکدست شوند.
  - یکسان‌سازی استایل دکمه‌های «حالت مرور» (آزمون / فلش‌کارت با رنگ‌های آبی و بنفش متمایز)، کاشی «مرور آزاد تصادفی» (رنگ فیروزه‌ای `secondary` برای جلوگیری از تکرار آبی با مرحله روزانه) و چیپ‌های «سقف تعداد کلمات جلسه».
- **ممیزی و استانداردسازی سایر صفحات برنامه:**
  - **صفحه افزودن/ویرایش واژه (`AddEditWordScreen.kt`):** تبدیل چیپ‌های انتخاب دسته‌بندی از مستطیل‌های توپر بدون کادر به `YadinSelectableChip` استاندارد.
  - **صفحه جزئیات واژه (`WordDetailScreen.kt`):** ارتقای تگ‌های دسته‌بندی به بج‌های کادردار رنگی و تفکیک رنگی عنوان کارت یادگیری معکوس (`accentPurple`) از کارت عادی (`primary`).
  - **صفحه ورود دسته‌ای (`ImportScreen.kt`):** استانداردسازی چیپ‌های سیاست مواجهه با کلمات تکراری (`PolicyChip`) و ارتقای بج درصد اطمینان (`Confidence Badge`) به بج رنگی معنایی کادردار.
  - **صفحه پشتیبان‌گیری (`BackupScreen.kt`):** جایگزینی تب‌های توپر پشتیبان‌گیری/بازیابی با چیپ‌های سگمنتی استاندارد M3 و کادردار کردن باکس‌های وضعیت دیتابیس (`StatBox`).
  - **صفحه خلاصه جلسه (`SessionSummaryScreen.kt`):** بازطراحی جدول متنی ساده نتایج پایان آزمون/فلش‌کارت به شبکه ۲×۲ از کاشی‌های رنگی کادردار و آیکون‌دار (`SummaryStatTile`).
  - **نمودار روند مرور (`DailyReviewChart.kt`) و صفحه تنظیمات (`SettingsScreen.kt`):** یکدست‌سازی سوییچ بازه زمانی نمودار (هفتگی/ماهانه/سه‌ماهه)، دکمه‌های آستانه سختی و انتخابگر جهت زبان با الگوی تینت و کادر M3.

---

### [نسخه ۱.۵۱.۰] - ۲۰۲۶-۱۰-۱۸

### بازطراحی جامع و یکدست‌سازی پوسته M3، رنگ‌بندی متمایز مراحل لایتنر، آیکون‌های طیف دشواری و فشرده‌سازی کنترل‌های مرور
- **۱. تمایز بصری کامل رنگ‌ها و آیکون‌های مراحل لایتنر و سطوح سختی (`HomeScreen`، `ReviewSetupScreen`، `ProgressScreen` و `CommonComponents`):**
  - اختصاص رنگ بنفش پویا (`accentPurple`) به مرحله «هفتگی» در تمامی صفحات (`HomeScreen`، `ReviewSetupScreen`، `ProgressScreen`، `RetentionGaugeCard` و `UpcomingForecastCard`) جهت رفع همرنگی با مرحله «روزانه» (`primary` آبی).
  - افزودن آیکون‌های اختصاصی و معنی‌دار برای هر ۴ سطح دشواری کلمات (`SentimentSatisfied` آسان، `Speed` متوسط، `Psychology` سخت، `LocalFireDepartment` خیلی سخت) در کارت طیف دشواری صفحه خانه، چیپ‌های فیلتر صفحه تنظیمات مرور، منوی فیلتر کتابخانه و ردیف‌های پیشرفت صفحه آمار.
- **۲. یکنواخت‌سازی و فشرده‌سازی کنترل‌های صفحه تنظیمات مرور (`ReviewSetupScreen`):**
  - بازطراحی بخش‌های «حالت تمرین»، «سطح سختی گزینه‌های آزمون» و «سقف تعداد کلمات جلسه» با استفاده از چیپ‌ها و دکمه‌های سگمنتی یکدست Material 3 (`YadinSelectableChipButton` با پس‌زمینه نیمه‌شفاف، کادر رنگی ۱.۵dp و آیکون‌های متمایز) جهت حذف کامل ناهماهنگی بصری.
  - فشرده‌سازی ارتفاع کارت‌های منبع مرور و تبدیل گزینه‌های «مرور تصادفی» و «تثبیت‌شده» به کارت‌های افقی کم‌حجم (`CompactHorizontalSourceBox`) جهت حذف اسکرول‌های اضافی در صفحه تنظیمات مرور.
- **۳. همگام‌سازی کامل نوار فیلترهای صفحه کتابخانه (`LibraryScreen` و `CategoryDropdown`):**
  - بازآرایی هر ۴ فیلتر اصلی کتابخانه («وضعیت»، «مرحله مرور»، «سطح سختی» و «دسته‌بندی موضوعی») در یک شبکه متقارن ۲×۲ با ابعاد، حاشیه (`12.dp`)، آیکون، تایپوگرافی، رنگ حالت فعال و دکمه پاک‌سازی (`Clear`) کاملاً یکسان و هماهنگ.
- **۴. یکدست‌سازی دکمه‌های انتخابگر در صفحه تنظیمات (`SettingsScreen`):**
  - هماهنگ‌سازی دکمه‌های «آستانه تغییر سطح سختی» با استایل چیپ‌های کادرردار M3 و تفکیک رنگ آیکون کارت‌های راهنما و پشتیبان‌گیری.

---

### [نسخه ۱.۵۰.۰] - ۲۰۲۶-۱۰-۱۸

### یکپارچه‌سازی متنی اصطلاح «کلمات»، ارتقای ممیزی فنی اسناد و زیرساخت نمودارهای تحلیلی عمیق
- **۱. یکپارچه‌سازی و محلی‌سازی کامل اصطلاحات متنی («واژگان» $\to$ «کلمات»):**
  - جایگزینی و استانداردسازی جامع کلمه «واژگان» به «کلمات» در تمامی فایل‌های منابع متنی (`strings.xml` و `values-fa/strings.xml`) بیش از ۷۰ عنوان، پیام، دکمه، وضعیت و دیالوگ کاربری.
  - هماهنگ‌سازی متون گزارش خروجی اکسل/CSV و پیام‌های وضعیت پیشرفت در `BackupRepository.kt` و پیام‌های خطای `LibraryViewModel.kt`.
  - به‌روزرسانی متون تمامی اسناد راهنما و فنی برنامه شامل `README.md`، `docs/PROPOSED_ISSUES_LIST.md` و `docs/Yadin-Specification1-1.md`.
- **۲. به‌روزرسانی جامع سند ممیزی فنی و برطرف‌سازی عدم‌انطباق وضعیت‌ها (`docs/PROPOSED_ISSUES_LIST.md`):**
  - اصلاح و بروزرسانی تمامی ۵۷ مورد ارزیابی‌شده در سند ممیزی، برطرف‌سازی موارد ناهماهنگ و ثبت وضعیت ۱۰۰٪ پایدار و بدون باگ برای تمامی بخش‌ها.
- **۳. زیرساخت و معماری صفحه آمار و پیشرفت عمیق (`ProgressScreen`):**
  - تدوین و نهایی‌سازی طرح فنی، فرمول‌های محاسبه ماندگاری حافظه (Memory Retention Index)، پیش‌بینی سررسید مرورهای روزهای آینده و تحلیل عادات مطالعه در صفحه پیشرفت.

---

### [نسخه ۱.۴۹.۲] - ۲۰۲۶-۱۰-۱۷

### پاک‌سازی و حذف ایمن ترجمه‌های فارسی تکراری در دیتابیس و فایل بذر بدون آسیب به ساختار مفاهیم و پیشرفت کاربر
- **۱. پالایش و حذف کامل ترجمه‌های فارسی تکراری در بانک واژگان (`vocabulary_seed.json` و `docs/yadin-custom-backup.json`):**
  - پالایش ۴۶۱ مفهوم در بانک واژگان پایه و حذف ترجمه‌های فارسی تکراری ناشی از تفاوت نیم‌فاصله/فاصله (مانند `به‌زودی` / `به زودی`، `دنده‌عقب` / `دنده عقب`)، تفاوت یاء اضافه (`شیشه‌ی جلو` / `شیشه جلو`، `گواهینامه‌ی رانندگی` / `گواهینامه رانندگی`)، تکرار عبارات ترکیبی دارای ویرگول یا اسلش در کنار معانی منفرد (مانند `پارک موازی، پارک دوبل` در کنار `پارک موازی` و `پارک دوبل`)، و تکرار برچسب‌های جنسیتی غیرضروری در فارسی (`مرد` / `زن` / `مذکر` / `مؤنث`).
  - ترمیم کامل پرانتزهای شکسته در ترجمه‌های فارسی و بازگردانی فرم‌های مؤنث/مترادف اسپانیایی که به اشتباه با پیشوند `توضیح جداشده:` به یادداشت منتقل شده بودند، با حفظ ۱۰۰٪ شناسه‌های یکتای تمامی **۷,۲۹۵ مفهوم (`concepts`)**.
- **۲. حذف ایمن ترجمه‌های تکراری در دیتابیس دستگاه کاربر (`SeedImporter.kt`، `TextUtilities.kt`، `VocabularyRepository.kt`، `BackupRepository.kt` و `VocabularyAuditService.kt`):**
  - اصلاح `SeedImporter.kt` (ارتقا به `CURRENT_SEED_VERSION = "7295_v1.49.2"`) جهت جایگزینی تمیز جدول برگ `contents` برای واژگان پایه بدون بازگرداندن سطرهای قدیمی و تکراری نسخه‌های پیشین، و اجرای الگوریتم حذف ترجمه‌های فارسی تکراری روی واژگان شخصی کاربر بدون هیچ‌گونه حذف یا دستکاری در جدول والد `concepts` یا جداول پیشرفت (`learning_states` و `difficulty_states`).
  - پیاده‌سازی توابع `persianDedupeKey` و `deduplicatePersianTranslations` و تفکیک هوشمند خارج از پرانتز (`splitOutsideParens`) در `TextUtilities.kt` و اتصال آن به تمامی مبادی افزودن، ویرایش، ادغام گروهی، بازیابی پشتیبان و ممیزی واژگان.

---

### [نسخه ۱.۴۹.۱] - ۲۰۲۶-۱۰-۱۷

### رفع باگ بحرانی حذف آبشاری (`ON DELETE CASCADE`) در ارتقای دیتابیس اولیه و خودترمیمی خودکار آمار و پیشرفت
- **۱. جلوگیری از حذف آبشاری رکوردهای پیشرفت هنگام به‌روزرسانی دیتابیس اولیه (`SeedImporter.kt`، `ConceptDao.kt` و `LearningDao.kt`):**
  - ریشه‌یابی علت نمایش عدد `1` در آمار کل کلمات صفحه خانه و مرور پس از نصب آپدیت: در SQLite، اجرای `insertConcepts` با استراتژی `OnConflictStrategy.REPLACE` روی جدول والد `concepts` ابتدا سطرهای موجود را `DELETE` و سپس `INSERT` می‌کرد که به دلیل قید `ForeignKey(onDelete = ForeignKey.CASCADE)` باعث حذف آبشاری تمام رکوردهای `learning_states`، `difficulty_states` و `review_history` برای ۷,۲۹۵ واژه پایه می‌شد و تنها واژگان سفارشی خارج از فایل بذر باقی می‌ماندند.
  - جایگزینی درج مفاهیم با `insertConceptsIgnore` (`OnConflictStrategy.IGNORE`) برای واژگان جدید و `updateConcepts` (`@Update`) برای واژگان موجود در `SeedImporter.kt` و `VocabularyAuditService.kt`؛ به‌گونه‌ای که سطرهای جدول والد `concepts` هرگز حذف نشده و هیچ تریگر `ON DELETE CASCADE` روی جداول پیشرفت فعال نمی‌شود.
  - حفظ کامل یادداشت‌های شخصی کاربر (`note`) و ترجمه‌های سفارشی هنگام به‌روزرسانی جدول `contents`.
- **۲. مکانیزم خودترمیمی دیتابیس و بازیابی خودکار پیشرفت (`SeedImporter.kt` و `MainViewModel.kt`):**
  - افزودن بررسی خودترمیمی در `shouldImportSeed()` (`learningCount < totalCount * 2 || difficultyCount < totalCount * 2`) تا در صورت کسری هرگونه رکورد در `learning_states` یا `difficulty_states`، تعمیر خودکار بلافاصله در بدو ورود اجرا شود.
  - پیاده‌سازی تابع `recoverProgressFromLocalBackupsIfAvailable` جهت بررسی خودکار پوشه‌های `safety_backups` و `backups` و بازیابی مراحل لایتنر، سطوح دشواری و تاریخچه مرور کاربر در صورت وجود فایل پشتیبان داخلی.
  - بازسازی تضمین‌شده رکوردهای `learning_states` و `difficulty_states` (در هر دو جهت `NORMAL` و `REVERSE`) برای تمامی ۷,۲۹۵+ واژه موجود در دیتابیس با استفاده از `insertLearningStatesIgnore` و `insertDifficultyStatesIgnore` بدون بازنویسی پیشرفت فعلی کاربر.

---

### [نسخه ۱.۴۹.۰] - ۲۰۲۶-۱۰-۱۷

### غنی‌سازی جامع ترجمه‌های فارسی دیتابیس واژگان اسپانیایی و رفع کامل خطاهای پارسر ورود گروهی (Bulk Import)
- **۱. تکمیل و غنی‌سازی ترجمه‌های فارسی دیتابیس واژگان اسپانیایی (`vocabulary_seed.json`، `docs/yadin-custom-backup.json` و `SeedImporter.kt`):**
  - بررسی تخصصی تمامی **۷,۲۹۵ رکورد واژگان اسپانیایی** و افزودن **۱,۱۴۶ ترجمه فارسی معتبر، مستقل و کاربردی جدید** برای **۷۱۹ واژه و عبارت چندمعنایی (Polysemous)** بدون کوچکترین تغییر، حذف یا جابه‌جایی در کلمات اسپانیایی، شناسه‌های یکتا (ID)، دسته‌بندی‌ها، سطوح دشواری یا ترجمه‌های موجود.
  - ارتقای کل رکوردهای محتوای دیتابیس از ۱۷,۶۷۵ به **۱۸,۸۲۱ رکورد** و ارتقای نسخه بذر در `SeedImporter.kt` به `CURRENT_SEED_VERSION = "7295_v1.49.0"`.
- **۲. اصلاح الگوریتم پارسر ورود گروهی کلمات و اعتبارسنجی فیلدها (`VocabularyParser.kt`، `FieldValidationEngine.kt` و `VocabularyAuditService.kt`):**
  - **رفع مشکل شکستن اسلش در عبارات اسپانیایی مذکر/مؤنث:** محدودسازی تفکیک جداکننده‌های `/`، `:`، `-`، `=` و `,` در `splitPairDetailed` منحصراً به جفت‌های دوطرفه اسپانیایی-فارسی (`isCrossLanguagePair`)؛ در نتیجه عباراتی مانند `El monitor / La monitora de sala` دیگر به اشتباه شکسته نشده و به یادداشت یا خطای «بدون ترجمه» تبدیل نمی‌شوند.
  - **حفظ پرانتزهای جمع و معادل در واژگان اسپانیایی:** جلوگیری از تفکیک یا انتقال ناخواسته عبارات داخل پرانتز در کلمات اسپانیایی (مانند `El chancla (Las chanclas)`، `Press de banca (Bench press)` یا `La barra Z (Barra EZ)`) به یادداشت؛ تنها برچسب‌های صرفاً دستوری کوتاه (مانند `(v.)`، `(n.)`، `(adj.)`) به یادداشت منتقل می‌شوند.
  - **حفظ معانی دوم و توضیحات داخل پرانتز در ترجمه‌های فارسی:** اصلاح `extractParentheticalNote` تا توضیحات و مصداق‌های داخل پرانتز در خطوط ترجمه فارسی (مانند `دمپایی (دمپایی‌های لاانگشتی)` یا `بخش وزنه‌های آزاد (دمبل و هالتر)`) به‌عنوان بخشی از خود ترجمه حفظ شوند و به یادداشت منتقل نگردند.
  - **پشتیبانی از اختصارات لاتین در ترجمه‌های فارسی و تثبیت امتیاز اطمینان:** تشخیص مستقیم خطوط با غلبه فارسی (`TextUtilities.isRtlText`) به‌عنوان ترجمه حتی در صورت حضور کدهایی نظیر `(HIIT)` یا `(TRX)`، و تخصیص اطمینان ۱۰۰٪ (`confidence = 1.0`) به ورودی‌های چندخطی سالم تا بی‌دلیل وارد صف بازبینی دستی نشوند.
- **۳. آزمون‌های واحد رگرسیون (`VocabularyParserTest.kt`):**
  - افزودن تست جامع `parseBulkGymVocabularyListPreservesSlashesParenthesesAndSecondTranslations` برای تضمین صحت پارس فهرست‌های چندخطی دارای اسلش، پرانتزهای اسپانیایی/انگلیسی، پرانتزهای توضیحی فارسی و معانی چندگانه.

---

### [نسخه ۱.۴۸.۰] - ۲۰۲۶-۱۰-۱۶

### بازخورد بصری و بنر وضعیت عملیات پشتیبان‌گیری، پاک‌سازی کامل هشدارهای کامپایلر، بهینه‌سازی ادغام داده‌ها و ارتقای جهت مطالعه
- **۱. نمایش بنر متحرک وضعیت نتیجه پشتیبان‌گیری و بازیابی (`BackupScreen.kt`):**
  - پیاده‌سازی بنر انیمیشنی وضعیت (`AnimatedVisibility`) با استفاده دقیق از پارامترهای `lastResult` و `isError` با رنگ‌آمیزی استاندارد Material 3 (سبز برای موفقیت و قرمز/هشدار برای خطا).
  - ارائه بازخورد صریح و بی‌درنگ به کاربر بلافاصله پس از اتمام فرآیندهای ذخیره، استخراج یا بازیابی فایل بدون ابهام در وضعیت عملیات.
  - اتصال و همگام‌سازی مستقیم رویداد `onUpdateBackupOptions` با سوییچ حالت فول‌بکاپ و گزینه‌های مستقل.
- **۲. رفع کامل هشدارهای کامپایلر و پاک‌سازی سورس‌کد:**
  - حذف فراخوانی‌های امن غیرضروری (`?.`) برای ایندکس‌های آزمون در `BackupRepository.kt`.
  - حذف متغیرهای بلااستفاده و ساده‌سازی شروط افزونه در منطق تصمیم‌گیری ادغام (`shouldUseBackup`) در `BackupRepository.kt`.
  - جایگزینی آیکون منسوخ‌شده با نسخه رسمی و خودکار جهت‌دار `Icons.AutoMirrored.Filled.MenuBook` در `FlashcardScreen.kt`.
  - پاک‌سازی و ساده‌سازی امضای Composable در `HomeScreen.kt` و یکدست‌سازی فراخوانی آن در `MainActivity.kt`.
- **۳. یکپارچه‌سازی جهت فعال مطالعه در آمار پیشرفت (`ProgressScreen.kt`):**
  - نمایش پویای جهت مطالعه انتخابی کاربر (`activeDirection`: مستقیم/معکوس) در زیرعنوان هدر پیشرفت جهت افزایش شفافیت آماری.
- **۴. همگام‌سازی ذخیره‌سازی تم (`SettingsScreen.kt` و `SettingsRepository.kt`):**
  - فعال‌سازی تعامل کارت تم با `onSelectTheme` و تضمین ماندگاری شناسه تم انتخابی در پایگاه داده.

---

### [نسخه ۱.۴۷.۰] - ۲۰۲۶-۱۰-۱۶

### بهینه‌سازی استریمینگ پشتیبان‌گیری، قیدهای کلید خارجی آبشاری دیتابیس، معماری Clean انتیتی‌ها و اصلاحات همزمانی دکمه‌ها
- **۱. جلوگیری از خطای OutOfMemory و استریم مستقیم خروجی‌های بکاپ (`JsonStreamWriter` و `BackupRepository.kt`):**
  - پیاده‌سازی کلاس سبک و بهینه `JsonStreamWriter` برای تولید مستقیم ساختار JSON بدون نیاز به بافر کردن اشیاء سنگین `JSONObject` و رشته‌های چند مگابایتی در رم.
  - استریم مستقیم خروجی‌های اکسل و CSV واژگان و پیشرفت به جریان خروجی (`OutputStream` و `Writer`) جهت پایداری کامل در دیتابیس‌های چند ده‌هزار رکوردی.
  - استریم مستقیم پشتیبان‌های اضطراری خودکار (`createSafetyBackup`) به فایل مقصد.
- **۲. یکپارچگی ارجاعی دیتابیس با کلید خارجی آبشاری (`ForeignKey.CASCADE`):**
  - افزودن قید رسمی `@ForeignKey(onDelete = ForeignKey.CASCADE)` به تمامی انتیتی‌های وابسته در پایگاه داده Room (`learning_states`, `difficulty_states`, `contents`, `concept_categories`, `review_history`, `review_session_items`).
  - تضمین پاکسازی خودکار و آبشاری داده‌های وابسته در لایه موتور دیتابیس SQLite بدون احتمال باقی ماندن رکوردهای یتیم.
- **۳. تفکیک معماری Clean انتیتی‌ها و DAOها:**
  - تفکیک فایل تجمیعی ۱۱ انتیتی به ۱۱ فایل مجزا و متمرکز در پکیج `com.manidigit.yadin.data.local.entity`.
  - تفکیک `OtherDaos.kt` به دو فایل اختصاصی `SettingsDao.kt` و `AchievementDao.kt`.
- **۴. رفع باگ‌های رفتاری و همزمانی دکمه‌ها (Debouncing & Disabled State):**
  - مدیریت وضعیت `isSaving` در `AddEditWordScreen.kt` و غیرفعال‌سازی دکمه هنگام ذخیره (`enabled = !isSaving`) برای جلوگیری از درج تکراری ناشی از کلیک‌های سریع و چندباره.
  - غیرفعال‌سازی دکمه‌های تایید و انصراف در دیالوگ بازگردانی داده‌های `BackupScreen.kt` در حین پردازش (`enabled = !isProcessing`).
- **۵. بهینه‌سازی Sub-composition انیمیشن چرخش فلش‌کارت:**
  - ایزوله‌سازی نمای جلو و پشت کارت در دو Composable مجزا (`FlashcardFrontFace` و `FlashcardBackFace`) و ارزیابی تمیز با `derivedStateOf` جهت حذف ری‌کامپوزیشن‌های میانی فریم‌های چرخش ۳ بعدی.

---

### [نسخه ۱.۴۶.۰] - ۲۰۲۶-۱۰-۱۶

### ادغام جامع مخزن سفارشی دیتابیس (docs/yadin-custom-backup.json)، تفکیک قطعی زبان‌ها و حفظ کامل سطوح دشواری
- **۱. پاکسازی، ممیزی و ادغام کامل مخزن سفارشی واژگان (`vocabulary_seed.json` و `docs/yadin-custom-backup.json`):**
  - بارگذاری کامل **۷,۲۹۵ واژه و عبارت** به همراه ۱۷,۶۷۵ رکورد محتوای متنی تمیز و بدون هیچ‌گونه نویز یا تداخل زبانی.
  - جداسازی قطعی متون اسپانیایی و معانی فارسی و رفع موارد تداخل در واژه‌ها (نظیر `el té`، `Abrelatas`، `Prioridad para peatones a 20 km/h`، `Dispositivo V-16` و...).
  - حذف ورودی‌های زائد و علائم نگارشی منفرد (مانند «؟») و استانداردسازی نویسه‌ها و نیم‌فاصله‌ها.
- **۲. پوشش صد درصدی دسته‌بندی‌ها و جدول واسط:**
  - تضمین اتصال تمامی ۷,۲۹۵ واژه به دسته‌بندی معتبر با افزودن دسته استاندارد «عمومی» (`bf004d79-9f09-53db-87c9-830fd35db247`) برای ۱۴۹ واژه عمومی.
  - ثبت بیش از ۷,۳۰۰ رکورد رابطه در جدول واسط `concept_categories`.
- **۳. حفظ کامل و صد درصدی سطوح دشواری کلمات (Difficulty States):**
  - درج و حفظ دقیق تمام **۱۴,۵۹۰ رکورد سطح دشواری** (`EASY`, `MEDIUM`, `HARD`, `VERY_HARD`) در هر دو جهت عادی و معکوس مطابق تنظیمات سفارشی کاربر.
  - ارتقای متد `restoreFromJson` در `BackupRepository.kt` جهت جلوگیری از ریزش سطوح دشواری در فایل‌های پشتیبان سفارشی فاقد تاریخچه لایتنر.
- **۴. پاکسازی هوشمند محتوای بذر و نسخه جدید (`SeedImporter.kt`):**
  - ارتقای نسخه بذر به `CURRENT_SEED_VERSION = "7295_v1.45.0"`.
  - پاکسازی اتمیک محتواهای قدیمی واژه‌های بذر پیش از درج محتوای جدید جهت پیشگیری از تکثیر یا تداخل معانی در به‌روزرسانی‌های دیتابیس.

---

### [نسخه ۱.۴۵.۰] - ۲۰۲۶-۱۰-۱۵

### بروزرسانی کامل مخزن اصلی واژگان (docs/vocabulary.csv) شامل ۷,۲۰۷ واژه، دسته‌بندی‌ها و درجه‌های دشواری
- **۱. بارگذاری و اعمال کامل مخزن جامع واژگان (`vocabulary_seed.json`):**
  - بارگذاری کامل **۷,۲۰۷ واژه و عبارت** به همراه ۱۴,۴۱۴ رکورد محتوای متنی (اسپانیایی و فارسی) و توضیحات/یادداشت‌ها.
  - حجم بروزرسانی‌شده مخزن اولیه به ۸.۴۳ مگابایت افزایش یافت.
- **۲. اعمال کامل دسته‌بندی‌های ۱۲ گانه:**
  - ثبت و لینک تمامی ۷,۲۰۷ واژه به ۱۲ دسته‌بندی استاندارد (`مکالمه روزمره`، `افعال پایه`، `حمل و نقل`، `بدن و پزشکی`، `سفر`، `خانواده`، `غذا`، `کار و شغل`، `اعداد و تاریخ`، `وسایل خانه`، `اصطلاح`، `عمومی`).
  - درج رکوردهای مرتبط در جدول `concept_categories` جهت پشتیبانی از فیلترینگ و گروه‌بندی.
- **۳. اعمال دقیق درجه‌های دشواری (Normal & Reverse):**
  - اعمال ۱۴,۴۱۴ رکورد دشواری اولیه در دو جهت اسپانیایی به فارسی (`NORMAL`) و فارسی به اسپانیایی (`REVERSE`) مطابق مقادیر دقیق CSV (`آسان` / `EASY`، `متوسط` / `MEDIUM`، `سخت` / `HARD`، `خیلی سخت` / `VERY_HARD`).
- **۴. ارتقای موتور همگام‌سازی و بارگذاری اولیه (`SeedImporter.kt`):**
  - افزودن کلید نسخه مخزن `CURRENT_SEED_VERSION = "7207_v1.44.0"`.
  - همگام‌سازی هوشمند دیتابیس دستگاه در زمان شروع برنامه بدون از دست رفتن وضعیت یادگیری قبلی کاربر.

---

### [نسخه ۱.۴۴.۰] - ۲۰۲۶-۱۰-۱۵

### پیاده‌سازی الگوریتم اعتبارسنجی محافظه‌کارانه زبان فیلدها، صف بازبینی دستی و انتقال هوشمند به یادداشت
- **۱. پیاده‌سازی موتور تشخیص و اعتبارسنجی زبان فیلدها (`FieldValidationEngine.kt`):**
  - اعتبارسنجی ساختار متن و تشخیص قطعات اسپانیایی، فارسی، ارقام، پرانتزها و کدهای تخصصی/مخفف‌ها (مانند V-16، DGT و کدهای فنی).
  - حفظ کامل و دست‌نخورده متن‌های سالم و جلوگیری از هرگونه دستکاری یا حدس زدن فیلدها.
  - تعیین تکلیف ۴ گانه بر اساس اطمینان کالیبره‌شده:
    - `KEEP`: سالم بودن فیلدهای کلمه اسپانیایی و ترجمه فارسی؛ بدون تغییر.
    - `MOVE_TO_NOTE`: انتقال مطمئن توضیحات، مثال‌ها، پرانتزها یا کاربردها به فیلد یادداشت.
    - `SUGGEST_CORRECTION`: پیشنهاد اصلاح فقط در صورت اطمینان بالای ۹۸٪ با حفظ اصل متن.
    - `MANUAL_REVIEW`: انتقال موارد مبهم، آمیخته، دوزبانه، ناقص یا با اطمینان کمتر از ۸۰٪ به صف بازبینی انسانی بدون اعمال خودکار.
- **۲. فرآیند امن و دومرحله‌ای پالایش و ادغام کتابخانه (`LibraryScreen.kt` و `VocabularyAuditService.kt`):**
  - اجرای اسکن اولیه در حالت گزارش‌گیری (Dry-run Report) بدون ایجاد کوچکترین تغییر در دیتابیس تا زمان تأیید کاربر.
  - تفکیک کلمات مشکوک در دیالوگ بازبینی دستی (`AuditManualReviewDialog`) با امکان ویرایش دستی هر سه فیلد کلمه، ترجمه و یادداشت.
  - تعبیه دکمه اختصاصی «انتقال به یادداشت» جهت فرستادن آسان عبارات توضیحی به یادداشت بدون حذف داده.
- **۳. ادغام اعتبارسنجی در افزودن گروهی کلمات (`ImportScreen.kt` و `ImportReviewScreen.kt`):**
  - سنجش خودکار تمامی رکوردهای ورودی با `FieldValidationEngine` در مرحله پارس متن.
  - تفکیک رکوردهای دارای هشدار یا نیازمند بازبینی و ارائه بنر و دکمه اختصاصی «ویرایش دستی».
  - امکان ویرایش مستقیم فیلد یادداشت و دکمه انتقال خودکار متن اضافی به یادداشت در کارت بازبینی.

---

### [نسخه ۱.۴۳.۰] - ۲۰۲۶-۱۰-۱۴

### ارتقای هوشمند سیستم پالایش و ادغام واژگان و تثبیت بومی‌سازی فارسی زبان کاربری
- **۱. ارتقای هوشمند الگوریتم پالایش و جداسازی کلمات (`VocabularyAuditService.kt`):**
  - پشتیبانی کامل از ورودی‌های چندخطی و جداکننده‌های متنوع (`/`, `-`, `:`, `=`, `->`, `;`, `\n`).
  - جداسازی هوشمند عبارات فارسی متداخل در کلمات مبدأ (نظیر `Dispositivo V-16 چراغ هشدار V-16`) با حفظ کامل ارقام، علائم و کدهای متصل و انتقال عبارت فارسی به بخش ترجمه‌ها.
- **۲. تثبیت کامل زبان کاربری فارسی در سطح Activity و دیالوگ‌ها (`MainActivity.kt`):**
  - پیاده‌سازی متد `attachBaseContext` جهت اعمال سیستمیک پیکربندی Locale فارسی (`fa_IR`) در سطح Activity و چرخه حیات Compose.
  - حل کامل مشکل نمایش انگلیسی متن در دیالوگ پالایش (Audit Dialog) و صفحات افزودن/ویرایش واژه.

---

### [نسخه ۱.۴۲.۰] - ۲۰۲۶-۱۰-۱۴

### بومی‌سازی جامع، متمرکزسازی منابع متنی و رفع استثنائات کامپایل و فرمت اعداد
- **۱. محلی‌سازی کامل سیستم دستاوردها و رتبه‌ها (`TieredAchievements.kt` و `Enums.kt`):**
  - جایگزینی رشته‌های هاردکدشده با شناسه منابع متنی (`@StringRes`).
  - اتصال عناوین گروه‌ها، سطوح و توضیحات دستاوردها به کلیدهای معتبر در `strings.xml`.
- **۲. بومی‌سازی کامل صفحه آمار و پیشرفت (`ProgressScreen.kt`):**
  - حذف کلیه متون فارسی هاردکدشده و جایگزینی با `stringResource`.
  - اعمال تبدیل هوشمند اعداد (`formatDigits()`) بر تمامی آمارها و درصدهای نمایش‌داده‌شده.
- **۳. غیرکامپوزبل کردن متد عمومی `formatDigits()` (`NumberUtils.kt`):**
  - تغییر `formatDigits()` به تابع توسعه‌ای معمولی بدون وابستگی به Context کامپوزبل جهت امکان استفاده ایمن در تمامی لایه‌ها (Canvas، Coroutines، Callbacks و Lambdas).
- **۴. بومی‌سازی پیام‌های ورود داده و بازبینی (`MainActivity.kt` و `SeedImporter.kt`):**
  - محلی‌سازی کامل علت‌های بازبینی و مراحل درصد پیشرفت واردکننده بانک اولیه.
- **۵. رفع خطاهای کامپایل و ایمپورت‌ها:**
  - اصلاح پکیج‌های `ParseResult` و `ParsedEntry` و `ImportSummary` در `ImportScreen.kt` و `ImportReviewScreen.kt`.
  - رفع خطای فرآیند Compose با تبدیل `forEach` غیرکامپوزبل به `for` loop.

---

### [نسخه ۱.۴۱.۰] - ۲۰۲۶-۱۰-۱۴

### متمرکزسازی کامل طراحی، چیدمان، اشکال و توکن‌ها در فایل مجزای `GeminiTheme.kt`
- **۱. ایجاد فایل مجزا و مستقل `GeminiTheme.kt` در پکیج تم:**
  - ادغام کامل پالت‌های رنگی روشن و تاریک، فواصل و ابعاد (`Dimensions`)، اشکال هندسی (`Shapes`)، سایزهای استاندارد آیکون (`IconSizes`) و نگاشت به Material 3.
  - حذف فایل‌های پراکنده قبلی (`ThemePalettes.kt` و `Shape.kt`) به نفع فایل واحد و اختصاصی `GeminiTheme.kt`.
- **۲. توسعه لایه توکن‌ها و اکسسور سراسری تم (`ThemeTokens.kt`):**
  - افزودن دسته‌های توکن `YadinShapes` و `YadinIconSizes` به همراه فواصل استاندارد گرید ۸dp (`itemGapSmall`, `itemGapMedium`, `itemGapLarge`).
  - افزودن اکسسور یکپارچه و خوانای `YadinTheme` با دسترسی ساده به `colors`، `dimensions`، `shapes`، `iconSizes` و `typography`.
- **۳. پاک‌سازی کامل رنگ‌ها و اشکال هاردکدشده در صفحات و کامپوننت‌ها:**
  - اصلاح تایل «تمرین‌شده‌ها» در صفحه اصلی و اتصال آن به رنگ اختصاصی تم `colors.accentPurple`.
  - تبدیل متن‌ها و آیکون‌های روی دکمه‌های با رنگ پس‌زمینه پویا به توکن‌های معنایی (`colors.onSuccess`, `colors.onError`, `colors.onPrimary`, `colors.onHero`).
  - استفاده کامپوننت‌های پایه نظیر `YadinCard`، `StageBadge`، `DifficultyBadge` و `StreakChip` از توکن‌های هندسی `shapes`.

---

### [نسخه ۱.۴۰.۰] - ۲۰۲۶-۱۰-۱۴

### پاک‌سازی جامع و قطعی کلیه ردپاها و توکن‌های پوسته‌های پیشین (GTP، Claude و Googoli)
- **۱. پاک‌سازی کامل بلوک‌های رنگی تم‌های منسوخ در `Color.kt`:**
  - حذف کلیه ثوابت رنگی مربوط به پوسته‌های GTP، Claude و Googoli از شیء `YadinPalette`.
  - حفظ انحصاری رنگ‌های تم مدرن Gemini به همراه رنگ‌های معنایی و نشان‌های سطوح دستاورد.
- **۲. حذف فیلد و شرط‌های زاید `isGemini`:**
  - حذف فیلد `isGemini: Boolean` از کلاس داده `YadinColors` در `ThemeTokens.kt` و مقداردهی‌های آن در `ThemePalettes.kt`.
  - پاک‌سازی و یکدست‌سازی کلیه شرط‌های `if (colors.isGemini)` در `CommonComponents.kt` و `ReviewSetupScreen.kt`.
- **۳. اصلاح مقدار پیش‌فرض `themeId` در ویومدل:**
  - تغییر مقدار اولیه `themeId` از `"gtp"` به `"gemini"` در `SettingsViewModel.kt`.
- **۴. اصلاح توضیحات و مستندات پروژه:**
  - به‌روزرسانی کامنت متد صفحه تنظیمات (`SettingsScreen.kt`) جهت اشاره به پوسته Gemini.
  - به‌روزرسانی بخش طراحی بصری در `README.md` و ارجاعات بخش‌های ۸ و ۹ سند مشخصات فنی `docs/Yadin-Specification1-1.md`.

---

### [نسخه ۱.۳۹.۰] - ۲۰۲۶-۱۰-۱۴

### یکنواخت‌سازی استانداردهای بصری، اصلاح رنگ‌بندی تم، بازطراحی فیلترهای کتابخانه و پاک‌سازی کلمات حشو
- **۱. یکدست‌سازی استانداردهای بصری کارت‌ها و هدرهای صفحه خانه (`HomeScreen.kt`):**
  - قرار دادن «طیف دشواری واژگان» در کادر یکپارچه `YadinCard` همسان با سایر کارت‌های صفحه اصلی.
  - اعمال رنگ‌های کاملاً تفکیک‌شده و متمایز برای ۴ کارت خلاصه وضعیت واژگان (کل کلمات: آبی، تمرین‌شده‌ها: بنفش، تمرین‌نشده: نارنجی، یادگرفته‌ها: سبز).
  - حذف عبارات حشو از هدر کارت‌ها (حذف «مجموع X کلمه» و «جهت ورود به جلسه لمس کنید»).
- **۲. اصلاح ناهماهنگی تم و چیدمان تک‌سطری سطح سختی در تنظیمات مرور (`ReviewSetupScreen.kt`):**
  - اصلاح پس‌زمینه نشانگرهای غیرانتخابی مرور و حذف کادر سفید ناهمخوان در تم.
  - چیدمان عمومی ۴‌تایی تک‌سطری برای «فیلتر سطح دشواری واژگان» (عنوان بالا و عدد در پایین) جهت جلوگیری از شکستن سطر.
- **۳. بازطراحی ۳ کمبوباکس (Dropdown) کنار هم در صفحه کتابخانه (`LibraryScreen.kt`):**
  - جایگزینی فیلترهای چیپ و چیپ فعال با ۳ منوی کشویی کم‌حجم کنار هم در یک ردیف: «وضعیت» (فعال/سطل زباله)، «مرحله مرور» (همه/روزانه/هفتگی/ماهانه/تثبیت‌شده) و «سطح سختی» (همه/آسان/متوسط/سخت/خیلی سخت).
- **۴. خلوت‌سازی و پاک‌سازی متون اضافی صفحه تنظیمات (`SettingsScreen.kt`):**
  - حذف زیرنویس‌های حشو در کارت تغییر سطح سختی و نمایش ساده اعداد ۱، ۲، ۳، ۴، ۵ به جای کلمات تکراری.
  - خلاصه و تک‌سطری کردن توضیحات کارت جهت زبان یادگیری برنامه.

---

### [نسخه ۱.۳۸.۰] - ۲۰۲۶-۱۰-۱۳

### اختصاصی‌سازی و تثبیت انحصاری پوسته Gemini در سراسر برنامه
- **۱. پاک‌سازی کامل تم‌های متفرقه (GTP، Claude، Googoli):**
  - حذف تعاریف پالت‌های رنگی و ابعادی تم‌های متفرقه از `ThemeTokens.kt`، `ThemePalettes.kt` و `Shape.kt`.
  - تثبیت انحصاری enum مقدار `AppTheme.GEMINI` به عنوان تنها تم برنامه.
  - ساده‌سازی کامپوزبل اصلی `YadinTheme.kt` جهت رندر مستقیم رنگ‌ها و ابعاد مدرن Gemini (تاریک/روشن).
- **۲. به‌روزرسانی لایه داده و تنظیمات (`SettingsRepository` و `SettingsViewModel`):**
  - تنظیم مقدار پیش‌فرض `themeIdFlow` روی `"gemini"` و تثبیت متد `setThemeId("gemini")`.
- **۳. نوسازی بخش ظاهر در صفحه تنظیمات (`SettingsScreen.kt`):**
  - حذف منوی کشویی اضافه تم‌ها و جایگزینی آن با نشانگر شفاف پوسته اختصاصی Gemini به همراه دکمه تغییر حالت شب و روز.
  - به‌روزرسانی مشخصات فنی در صفحه درباره ما (`AboutScreen.kt`).

---

### [نسخه ۱.۳۷.۰] - ۲۰۲۶-۱۰-۱۳

### حل جامع ۷ مشکل تم، گرافیک و رابط کاربری (اصلاح موارد ۴.۷، ۴.۱۰، ۴.۱۱، ۴.۱۲، ۴.۱۳، ۴.۱۴ و ۴.۱۵)
- **۱. نگهداری و ذخیره‌سازی قطعی آیتم‌های تاییدشده انفرادی در صفحه بازبینی ایمپورت (مورد ۴.۷):**
  - جداسازی لیست آیتم‌های تاییدشده (`approvedList`) از آیتم‌های در انتظار (`pendingList`) در `ImportReviewScreen.kt`.
  - ترکیب خودکار و یکپارچه آیتم‌های تاییدشده قبلی با آیتم‌های باقیمانده حین کلیک روی دکمه «تایید همه و ذخیره نهایی».
  - نمایش پویای مجموع واژگان آماده ذخیره بر روی دکمه ذخیره نهایی.
- **۲. رفع پرش انیمیشن چرخش فلش‌کارت حین تپ‌های سریع و پیاپی (مورد ۴.۱۰):**
  - استفاده از `Animatable(0f)` و کنترل دقیق وضعیت چرخش کارت در `FlashcardScreen.kt`.
  - صفر شدن آنی و روان زاویه چرخش هنگام جابه‌جایی کارت به آیتم بعدی (`currentIndex`).
  - غیرفعال‌سازی هوشمند کلیک‌های مضاعف و سریع کاربر حین اجرای انیمیشن (`!rotationAnimatable.isRunning`) جهت جلوگیری از پرش و ناهمگامی بصری.
- **۳. ترازسازی ارتفاع دکمه‌های نوار اکشن بالای ایمپورت و چیدمان منظم ۲×۲ چیپ‌های سیاست تکراری (مورد ۴.۱۱):**
  - یکنواخت‌سازی ارتفاع دکمه‌های نوار بالای صفحه ایمپورت (`ImportScreen.kt`) به ۴۲dp با پدینگ و وزن‌دهی استاندارد M3.
  - چیدمان متوازن ۲×۲ دکمه‌های انتخاب سیاست هم‌پوشانی واژگان (`PolicyChip`) با حداقل ارتفاع ۴۰dp و وسط‌چین شدن کامل متون دوزبانه.
- **۴. حل ناهماهنگی ضخامت و خوانایی متون با افزودن اوزان کامل فونت وزیرمتن (مورد ۴.۱۲):**
  - دانلود و اتصال فایل‌های فونت استاتیک استاندارد `vazirmatn_medium.ttf`، `vazirmatn_semibold.ttf` و `vazirmatn_bold.ttf` در پوشه منابع فونت (`res/font`).
  - تعریف کامل خانواده فونت `VazirmatnFontFamily` با اوزان `Light`, `Normal`, `Medium`, `SemiBold`, `Bold` در `Type.kt`.
  - تنظیم مقادیر `FontWeight.Medium` و `FontWeight.SemiBold` در تایپوگرافی عمومی (`AppTypography`) برای برطرف کردن ضعف و نازکی بیش از حد فونت متون بدنه و عناوین.
- **۵. سازمان‌دهی، دسته‌بندی و رفع شلوغی چیپ‌های فیلتر در صفحه کتابخانه (مورد ۴.۱۳):**
  - تفکیک کامل نوار وضعیت واژگان فعال/سطل زباله از نوار فیلترها در `LibraryScreen.kt`.
  - طراحی کادر فیلترهای منسجم و سازمان‌یافته با برچسب‌های تفکیک‌کننده «مراحل مرور» و «سطح دشواری».
  - افزودن دایره‌های رنگی شاخص M3 برای هر سطح دشواری و مرحله لایتنر و تسهیل لغو سریع فیلترهای فعال.
- **۶. پالایش بصری و رفع شلوغی صفحه تنظیمات مرور و تمرین (مورد ۴.۱۴):**
  - حذف خطوط توضیحی حشو، زیرعنوان‌های غیرضروری و کادر تکراری «جهت مطالعه فعال» از `ReviewSetupScreen.kt`.
  - جایگزینی دکمه‌های حجیم حالت مرور با سلکتور سگمنت یکپارچه، فشرده و مدرن دوگزینه‌ای (آزمون چهارگزینه‌ای / فلش‌کارت تعاملی).
  - تفکیک ساختارمند منابع واژگان به دو دسته مجزا: «چرخه تکرار فاصله‌دار» (روزانه، هفتگی، ماهانه) و «حالات آزاد» (تصادفی، تثبیت‌شده‌ها).
  - هماهنگ‌سازی اندازه اعداد و برچسب‌های آماری با تایپوگرافی خوانا.
- **۷. نوسازی صفحه اصلی (خانه)، پالایش هدر، ارتقای کارت لایتنر و افزودن ویجت ۴‌گانه خلاصه آمار واژگان (مورد ۴.۱۵):**
  - حذف نمایش تکراری نام پوسته و کنترل‌های شب/روز از نوار بالای صفحه `HomeScreen.kt` (به دلیل وجود در صفحه تنظیمات).
  - حذف کادر تکراری «مرور هوشمند سررسیده» و کلیدهای میان‌بر تکراری پایین صفحه جهت رسیدن به ساختار مینیمال و آرامش‌بخش.
  - بازطراحی زیباشناختی کارت «مراحل تثبیت حافظه لایتنر» با کارت‌های عمودی تفکیک‌شده، آیکون‌های مرحله‌ای و گرادیان و رنگ‌بندی شفاف M3.
  - افزودن فیلد `unpracticedCount` به مدل `StatisticsSummary` و کوئری پایگاه‌داده Room در `LearningDao` و `VocabularyRepository`.
  - طراحی ویجت ۴‌تایی برجسته خلاصه وضعیت واژگان در صفحه خانه: کل کلمات، تمرین‌شده‌ها، تمرین‌نشده‌ها و یادگرفته‌ها متصل به داده‌های لحظه‌ای دیتابیس.
- **۸. کنترل و تضمین کیفیت:**
  - تطبیق ۱۰۰٪ با چک‌لیست انتشاراتی `docs/RELEASE_ROUTINE_CHECKLIST.md`.
  - پاس شدن کامل تمامی آزمون‌های واحد و ارزیابی ساخت موفقیت‌آمیز (`BUILD SUCCESSFUL`).

---

### [نسخه ۱.۳۶.۰] - ۲۰۲۶-۱۰-۱۳

### ارتقای جامع پایداری و امنیت سامانه پشتیبان‌گیری و بازیابی (اصلاح موارد ۱.۴، ۱.۵، ۱.۶ و ۱.۷)
- **۱. پاک‌سازی و پشتیبان‌گیری کامل جدول واسط `concept_categories` (مورد ۱.۴):**
  - استخراج آرایه کامل نگاشت‌های `conceptCategories` در فایل خروجی پشتیبان JSON در `BackupRepository.kt`.
  - بازخوانی هوشمند و بازنگاشت شناسه‌های مفاهیم از طریق `RestoreContext` و درج ایمن به صورت دسته‌ای (`insertConceptCategories`).
  - سازگاری کامل با نسخه‌های پشتیبان قدیمی‌تر از طریق استخراج خودکار از `categoryId` مفاهیم در صورت عدم وجود آرایه صریح.
  - پاک‌سازی قطعی و کامل جدول واسط `concept_categories` در حالت جایگزینی کامل (`isReplace`) با فراخوانی `conceptDao.clearConceptCategories()`.
- **۲. عدم چشم‌پوشی از خطای نسخه اضطراری (Safety Backup) پیش از بازیابی (مورد ۱.۵):**
  - توقف قطعی و پیشگیرانه عملیات بازیابی در صورت بروز هرگونه خطای I/O یا مجوز در تابع `createSafetyBackup()`.
  - بازگرداندن `Result.failure` با پیام صریح جهت جلوگیری از تخریب یا از دست رفتن غیرقابل بازگشت داده‌های کاربر پیش از تایید نسخه پشتیبان ایمن.
- **۳. ذخیره‌سازی و بازیابی کامل فیلدهای `reviewAttemptId` و `optionsJson` در تاریخچه مرور (مورد ۱.۶):**
  - ذخیره‌سازی دقیق فیلدهای `reviewAttemptId` و `optionsJson` در شیء `reviewHistory` فایل پشتیبان JSON.
  - بازخوانی و اعمال این فیلدها حین بازیابی و حذف تولید UUID تصادفی برای شناسه تلاش مرور جهت پیشگیری از ابهام و تکرار.
- **۴. تصحیح فرمت و منطقه زمانی برچسب زمان `exportedAt` مطابق استاندارد UTC (مورد ۱.۷):**
  - تنظیم صریح منطقه زمانی `TimeZone.getTimeZone("UTC")` در تبدیل تاریخ به فرمت ISO 8601 (`yyyy-MM-dd'T'HH:mm:ss'Z'`).
  - جلوگیری از تناقض درج نماد 'Z' روی ساعت محلی دستگاه.
- **۵. آزمون‌های خودکار و تضمین پایداری:**
  - افزودن آزمون‌های واحد جامع در `BackupRepositoryTest.kt` برای تست فرمت UTC، نگاشت `conceptCategories`، و اعتبارسنجی فیلدهای تاریخچه مرور.
  - موفقیت ۱۰۰٪ کلیه تست‌های واحد پروژه (`gradle :app:testDebugUnitTest`).

---

### [نسخه ۱.۳۵.۰] - ۲۰۲۶-۱۰-۱۳

### اصلاح جامع پارسر متون و فایل‌خوان‌های CSV و XLSX (اصلاح موارد ۲.۱، ۲.۳، ۲.۴، ۲.۵ و ۲.۶)
- **۱. جلوگیری از چسباندن خطوط بدون ترجمه متوالی در پارسر (مورد ۲.۱):**
  - اصلاح منطق ادغام خطوط در `VocabularyParser.kt`؛ ادغام خطوط پی‌درپی تنها در صورتی مجاز است که خط قبلی صریحاً با خط تیره، کاما، سه نقطه یا پرانتز باز خاتمه یافته باشد (`isContinuationLine`).
  - کلمات مجزا بدون ترجمه (مانند `casa` و `perro`) اکنون به عنوان رکوردهای مستقل تفکیک شده و هشدار منبع بدون ترجمه برای هر یک صادر می‌شود.
- **۲. رفع کامل هم‌پوشانی نام ستون‌ها در فایل‌های CSV برنامه (مورد ۲.۳):**
  - تفکیک ستون‌های آمار و وضعیت نظیر `مرحله عادی (اسپانیایی به فارسی)` و `مرحله برعکس (فارسی به اسپانیایی)` از ستون‌های اصلی واژه و ترجمه در `FileReaders.kt`.
  - جلوگیری قطعی از بازنویسی اشتباه شاخص ستون‌های واژه مبدأ و ترجمه توسط ستون‌های اطلاعات آماری.
- **۳. اصلاح تشخیص هدر و حذف تشخیص اشتباه با واژه‌های حاوی `id` (مورد ۲.۴):**
  - اصلاح تابع `isHeaderRow` جهت تطابق کلمات انگلیسی با برابری دقیق (`clean == "id"`) به جای بررسی زیررشته (`.contains("id")`).
  - تضمین خوانده شدن صحیح واژگانی نظیر `Madrid` یا `idea` بدون حذف شدن اشتباه به عنوان سطر هدر.
- **۴. گزارش دقیق و واقعی شماره خطوط در هشدارهای CSV (مورد ۲.۵):**
  - نگهداری شماره خط آغازین هر رکورد در ساختار `CsvRecord` حین پیمایش فایل؛ هشدارهای فرمت نامعتبر و خطوط نادیده‌گرفته‌شده اکنون دقیقاً شماره خط واقعی در فایل مبدأ را گزارش می‌کنند.
- **۵. مدیریت امن حافظه و بستن جریان‌ها در خواندن XLSX (مورد ۲.۶):**
  - بستن قطعی جریان‌های `ZipInputStream` و برگه اکسل درون بلاک‌های `.use { ... }` جهت آزادسازی بلادرنگ منابع.
  - اعمال سقف ایمن حافظه (۲۰ مگابایت به ازای هر برگه) با تابع `readBoundedBytes` جهت پیشگیری از خطای سرریز حافظه (OOM).
- **۶. تست‌های واحد و چک‌لیست انتشار:**
  - افزودن سناریوهای تستی موارد ۲.۱، ۲.۳، ۲.۴ و ۲.۵ در `VocabularyParserTest.kt` با موفقیت ۱۰۰٪ تست‌ها.
  - افزایش `versionCode = 44` و `versionName = "1.35.0"` و به‌روزرسانی اسناد مرتبط.

---

### [نسخه ۱.۳۴.۰] - ۲۰۲۶-۱۰-۱۳

### رفع باگ‌های دیتابیس، جلوگیری از افزودن واژگان تکراری، جستجوی بدون اعراب و نرمال‌سازی متون فارسی (اصلاح موارد ۱.۱، ۱.۲ و ۱.۳)
- **۱. جلوگیری از ایجاد واژگان تکراری در افزودن دستی و ویرایش واژه (مورد ۱.۱):**
  - افزودن بررسی پیشگیرانه `findActiveContentByCanonicalKey` در تابع `addWord` در `VocabularyRepository.kt` جهت جلوگیری از صدور UUID جدید و ورود رکوردهای تکراری فعال با پیام خطای کاربرپسند.
  - شناسایی خودکار رکوردهای غیرفعال قبلی (soft-deleted) و فعال‌سازی مجدد و به‌روزرسانی هوشمند آنها بدون ایجاد تکرار.
  - تعبیه کنترل تداخل کلید کانونیک در تابع `updateWord` جهت جلوگیری از ایجاد تکرار ناخواسته هنگام ویرایش واژگان.
- **۲. پشتیبانی کامل از جستجوی بدون اعراب اسپانیایی در دیتابیس (مورد ۱.۲):**
  - ارتقای کوئری‌های `searchConceptsFiltered` و `searchConcepts` در `ConceptDao.kt` به زنجیره تبدیلات کاراکتری توکار SQLite جهت نگاشت حروف دارای اعراب و تشدید (`á`, `é`, `í`, `ó`, `ú`, `ü`, `ñ`) به حروف پایه بدون اعراب (`a`, `e`, `i`, `o`, `u`, `n`).
  - امکان جستجوی واژگانی همچون `adios` و یافتن دقیق واژه `adiós` در کتابخانه و صف‌های مرور.
- **۳. نرمال‌سازی جامع و دقیق متون فارسی در ابزارهای متنی (مورد ۱.۳):**
  - تبدیل خودکار «ي» و «ك» عربی به «ی» و «ک» فارسی در توابع `cleanText` و `canonicalKey` در `TextUtilities.kt`.
  - یکنواخت‌سازی اشکال مختلف الف («آ»، «أ»، «إ»، «ٱ») به «ا» در کلیدهای جستجو.
  - مدیریت اصولی نیم‌فاصله (`\u200C` / ZWNJ) و حذف فواصل زائد، حاشیه‌ای و تکراری در پاک‌سازی متون و تطبیق جستجوها.
  - حذف اعراب و حرکات عربی/فارسی (فتحه، ضمه، کسره، تشدید، تنوین و سکون) در `searchKey` جهت انطباق بدون اعراب در متون فارسی.
- **۴. افزودن تست‌های جامع واحد (Unit Tests):**
  - ایجاد فایل `TextUtilitiesTest.kt` و راستی‌آزمایی ۱۰۰٪ تبدیل کاراکترهای عربی به فارسی، نیم‌فاصله، کلید کانونیک، و حذف اعراب اسپانیایی و فارسی.
- **۵. ارتقای شماره نسخه طبق چک‌لیست انتشار:**
  - افزایش `versionCode = 43` و `versionName = "1.34.0"` و همگام‌سازی اسناد `README.md`، `Yadin-Specification1-1.md` و `PROPOSED_ISSUES_LIST.md`.

---

### [نسخه ۱.۳۳.۰] - ۲۰۲۶-۱۰-۱۳

### اصلاح ریشه‌ای الگوریتم مرور، آمار و تراکنش‌های دیتابیس (اصلاح موارد ۳.۱، ۳.۲، ۳.۳ و ۳.۴)
- **۱. درنظرگرفتن جهت زبان (direction) در توابع آمار و شمارش پیشرفت (مورد ۳.۱):**
  - افزودن فیلتر `direction` به کوئری‌های `getTotalPracticedWordsCount` و `getTotalLearnedWordsCount` و `getMasteredHardWordsCount` در `LearningDao.kt` و اصلاح شرط JOIN بین `difficulty_states` و `learning_states` بر مبنای برابری جهت کارت‌ها (`ds.direction = ls.direction`).
- **۲. پاک‌سازی کامل و زنجیره‌ای سوابق و داده‌های یتیم کلمات غیرفعال (`purgeInactiveWords`) (مورد ۳.۲):**
  - افزودن پاک‌سازی پیوندهای دسته‌بندی (`deleteConceptCategoriesForConcepts`) و حذف نشست‌های خالی و بدون آیتم (`deleteEmptySessions`) در `ReviewSessionDao` پس از پاک‌سازی واژگان غیرفعال جهت جلوگیری از داده‌های یتیم در دیتابیس.
- **۳. اجرای اتمیک و تراکنشی `createFilteredSession` درون تراکنش دیتابیس (مورد ۳.۳):**
  - قرار گرفتن تمام مراحل لغو نشست‌های قبلی، کوئری لغات، ایجاد نشست و درج آیتم‌ها درون بلوک `runInTransaction` (`withTransaction`) در `ReviewRepository.kt`.
- **۴. تثبیت ساختار کانونیک زبان مبدأ و مقصد هنگام ویرایش و افزودن لغات در جهت معکوس (`REVERSE`) (مورد ۳.۴):**
  - اصلاح جابه‌جایی ناصحیح کد زبان‌های مبدأ و مقصد در `updateWord` و `addWord` در `VocabularyRepository.kt` جهت جلوگیری از فاسد شدن داده‌های دیتابیس در حالت مرور معکوس.
- **۵. ارتقای شماره ساخت برنامه:**
  - افزایش `versionCode = 42` و `versionName = "1.33.0"` منطبق بر روال استاندارد انتشار.

---

### [نسخه ۱.۳۲.۱] - ۲۰۲۶-۱۰-۱۳

### ریشه‌یابی و حل اصولی خطای نصب آپدیت، فعال‌سازی امضای دوگانه V1 + V2، ارتقای شماره ساخت و تضمین ۱۰۰٪ خودترمیمی کلید
- **۱. حل ریشه‌ای و قطعی خطای نصب آپدیت (Root-Cause Update Installation Fix):**
  - **فعال‌سازی امضای دوگانه JAR (v1) و APK Scheme (v2):** در گریدل خروجی تنها با امضای V2 تولید می‌شد که در برخی نسخه‌های اندروید و رام‌های اختصاصی باعث خطای `INSTALL_PARSE_FAILED_NO_CERTIFICATES` یا «برنامه نصب نشد» در زمان آپدیت روی نسخه قبلی می‌شد. با اصلاح پروپرتی‌های استاندارد `v1SigningEnabled = true` و `v2SigningEnabled = true`، پکیج خروجی اکنون همزمان دارای امضای ساختاری V1 و امضای بیتی V2 است.
  - **تعبیه منبع کلید پایدار به‌صورت اینلاین (Triple-Layer Keystore Guarantee):** رشته دائم Base64 کی‌استور رسمی مستقیماً در اسکریپت `build.gradle.kts` تعبیه شد تا حتی در صورت نبود فایل فیزیکی در هر محیطی (گیت‌هاب، سیستم محلی یا کانتینر)، فایل کی‌استور استاندارد با اثرانگشت قطعی SHA-256 (`FD:CF:8F:5D:A5:AD:FF:76:E4:E0:15:D3:61:11:26:62:37:FA:9C:89:9A:56:58:B2:BC:AB:31:08:28:4E:E2:FE`) خودکار بازیابی و اعمال شود.
  - **ایمن‌سازی گردش‌کار CI گیت‌هاب:** حذف کامل تولید کلیدهای تصادفی در گیت‌هاب اکشنز (`android-ci.yml`) و الزام بررسی اثرانگشت کلید قبل از بیلد.
- **۲. افزایش صعودی شماره ساخت (Version Code Bump):**
  - ارتقای نسخه به `versionCode = 41` و `versionName = "1.32.1"` جهت رعایت اصل بنیادین اندروید در پذیرش آپدیت روی دستگاه و جلوگیری از خطای `INSTALL_FAILED_VERSION_DOWNGRADE`.

---

### [نسخه ۱.۳۲.۰] - ۲۰۲۶-۱۰-۱۲

### حل قطعی و دائمی مشکل نصب آپدیت برنامه، تثبیت ریشه‌ای کلید امضا و افزایش شماره ساخت
- **۱. حل ریشه‌ای و دائمی خطای نصب آپدیت برنامه (Permanent APK Update Fix):**
  - **ریشه‌یابی تخصصی مشکل:** علت خطای نصب آپدیت روی دستگاه کاربر («برنامه نصب نشد» یا نیاز اجباری به حذف نسخه پیشین)، مغایرت امضای دیجیتال (Certificate Mismatch) هنگام بیلد در محیط‌های گوناگون به دلیل عدم وجود فیزیکی `debug.keystore` و رفتار پیش‌فرض AGP در تولید کلید جدید تصادفی بود.
  - **مکانیسم خودترمیمی خودکار در گریدل (Keystore Self-Healing):** تعبیه منطق خودکار در `app/build.gradle.kts` جهت بازیابی بلادرنگ فایل `debug.keystore` از منبع پایدار `debug.keystore.base64` قبل از ارزیابی تنظیمات امضا.
  - **تثبیت اثرانگشت امضا:** تضمین ۱۰۰٪ انطباق امضای تمامی بیلدها در تمامی محیط‌ها با اثرانگشت قطعی SHA256 یکسان: `FD:CF:8F:5D:A5:AD:FF:76:E4:E0:15:D3:61:11:26:62:37:FA:9C:89:9A:56:58:B2:BC:AB:31:08:28:4E:E2:FE`.
  - **ایمن‌سازی گردش‌کار گیت‌هاب اکشنز (Hardened CI Workflow):** حذف کامل ریسک تولید کلیدهای ناسازگار و تضمین تولید خروجی پایدار با امضای دوگانه V1 + V2.
- **۲. افزایش صعودی شماره ساخت طبق چک‌لیست انتشار:**
  - ارتقای نسخه به `versionCode = 40` و `versionName = "1.32.0"` جهت پذیرش بی‌نقص آپدیت توسط Package Installer سیستم‌عامل اندروید.
- **۳. امکان انتخاب زبان انگلیسی در تنظیمات برنامه (مورد ۴.۱):**
  - افزودن دکمه سوئیچ زبان انگلیسی (LTR) در کنار زبان فارسی (RTL) در `SettingsScreen.kt`.
  - اعمال بلادرنگ جهت چینش و زبان در تمام بخش‌های برنامه از طریق `MainViewModel` و `SettingsRepository`.
- **۴. اتصال صفحه بازبینی ورود واژگان به پشته ناوبری اصلی (مورد ۴.۶):**
  - اتصال صفحه `ImportReviewScreen.kt` به مقصد ناوبری `Screen.ImportReview` در `MainActivity.kt`.
  - اضافه شدن دکمه «بازبینی و ویرایش لغات قبل از ذخیره» در صفحه ورود (`ImportScreen.kt`) جهت امکان ویرایش و تأیید/رد لغات استخراج‌شده قبل از ورود نهایی به دیتابیس.
  - پشتیبانی کامل از `BackHandler` جهت بازگشت امن و روان بدون از دست رفتن داده‌های پیش‌نمایش.
- **۵. اصلاح و همگام‌سازی نشان دستاورد کلمات سخت (مورد ۳.۵):**
  - تطبیق کوئری `getMasteredHardWordsCount` در `LearningDao.kt` با متن و منطق انوم `HARD_MASTER` (شکارچی واژه‌های سخت).
  - تضمین وجود تمام شناسه‌های پیش‌فرض انوم‌های دستاوردها (`AchievementEntity`) در جدول دیتابیس قبل از فراخوانی به‌روزرسانی پیشرفت در `ReviewRepository.kt`.

---

### [نسخه ۱.۳۱.۰] - ۲۰۲۶-۱۰-۱۲

### بهینه‌سازی عملکرد (P3)، پیش‌کامپایل سراسری Regexها، ارتقای ماتریس وزن‌دهی پارسر، پایداری Lazy lists و پاک‌سازی کدهای مرده
- **۱. پیش‌کامپایل سراسری کلیه عبارات باقاعده (Regex Precompilation):**
  - پیش‌کامپایل عبارات باقاعده در سطوح پردازش سنگین شامل `VocabularyAuditService`، `QuizDistractorScorer`، `TextUtilities` و `VocabularyParser`.
  - جلوگیری از ایجاد مجدد شیء `Regex` در درون حلقه‌های پردازش متن و محاسبات نمرات گزینه‌های انحرافی کوییز جهت کاهش مصرف حافظه و بهبود شتاب پردازش.
- **۲. ارتقای ماتریس وزن‌دهی و تفکیک جفت واژه‌ها در پارسر (`VocabularyParser`):**
  - معرفی متد `splitPairDetailed` و ساختار داده `SplitResult` با تفکیک دقیق نشانه‌های جداکننده:
    - فلش‌ها (`->`, `=>`, `→`, `➜`): ضریب اطمینان ۱.۰ و شناسه `arrowDelimiter`.
    - دونقطه (`:`): ضریب اطمینان ۰.۹۵ و شناسه `colonDelimiter`.
    - مساوی (`=`): ضریب اطمینان ۰.۹۵ و شناسه `equalsDelimiter`.
    - خط تیره (`-`): ضریب اطمینان ۰.۹۰ و شناسه `dashDelimiter`.
    - پرانتزها (`(...)`): ضریب اطمینان ۰.۸۵ و شناسه `parenthesesDelimiter`.
    - افزودن پاداش شماره‌گذاری (`+0.05` با سقف ۱.۰).
- **۳. اعمال کلیدهای پایداری کامپوز (`key` در `LazyRow` و `LazyColumn`):**
  - افزودن کلیدهای یکتا و پایدار در لیست‌های کامپوز (`AddEditWordScreen` برای دسته‌بندی‌ها و `QuizScreen` برای نوار شماره سوالات).
- **۴. حذف کدهای مرده و کتابخانه‌های اضافی:**
  - حذف فایل بدون استفاده `Coroutines.kt`.
  - حذف کامل پلاگین و وابستگی اضافی `kotlinx-serialization` از `build.gradle.kts` و `gradle/libs.versions.toml`.
  - حذف کامل سیستم و کدهای مربوط به یادآور روزانه (Reminder Notification) از مستندات و منابع به دستور کاربر.
- **۵. غنی‌سازی منابع متنی (`strings.xml` و `values-en/strings.xml`):**
  - تعریف رشته‌های استاندارد برای بخش‌های تنظیمات، پشتیبان‌گیری، کتابخانه و پیشرفت تحصیلی.

---

### [نسخه ۱.۳۰.۰] - ۲۰۲۶-۱۰-۱۲

### به‌روزرسانی زیرساخت CI/CD و مستندسازی ممیزی فنی
- ممیزی جامع ۴۱ موردی در کدبیس پروژه و دسته‌بندی باگ‌های واقعی و نیازمندی‌های اولویت‌دار.
- ارتقای تنظیمات گردش‌کار گیت‌هاب اکشنز (`android-ci.yml`) جهت رفع خطاهای محیط مجازی CI.

---

### [نسخه ۱.۲۹.۰] - ۲۰۲۶-۱۰-۱۲

### افزودن انتخاب ورود گروهی/تکی در کتابخانه، سیستم بررسی، پالایش و ادغام هوشمند واژگان (Library Audit & Smart Merge)
- **۱. ارتقای دکمه افزودن واژه در کتابخانه به قابلیت دوگانه (تکی و گروهی):**
  - با لمس علامت `+` در صفحه کتابخانه واژگان، اکنون دیالوگ انتخاب شیوه ورود باز می‌شود که دو گزینه شفاف در اختیار کاربر قرار می‌دهد:
    - **✏️ افزودن تکی واژه:** ورود دستی یک لغت با ترجمه‌ها، دسته‌بندی و یادداشت.
    - **📥 افزودن گروهی واژگان:** هدایت مستقیم به صفحه ورود گروهی (`ImportScreen`) جهت ورود سریع واژگان از متن، فایل متنی، اکسل، یا فایل پشتیبان.
- **۲. پیاده‌سازی سیستم جامع بررسی، پالایش و ادغام هوشمند واژگان (`VocabularyAuditService`):**
  - تعبیه دکمه برجسته «پالایش و ادغام» در هدر صفحه کتابخانه واژگان.
  - **شناسایی و ادغام خودکار (Merge) واژگان تکراری:** کشف کلیه واژگان تکراری بر اساس کلید استاندارد (Canonical Key) و تجمیع آن‌ها در کارت مرجع؛ حفظ بالاترین مرحله جعبه لایتنر کاربر (Stage.LEARNED > MONTHLY > WEEKLY > DAILY) و ادغام کلیه ترجمه‌ها و یادداشت‌ها بدون حذف سوابق یادگیری و بدون تکرار.
  - **استخراج پرانتزها و کاراکترهای چسبیده به واژه:** انتقال پرانتزها، نقش‌های گرامری (نظیر n.، v.، اسم، فعل) و توضیحات چسبیده به متن واژه به فیلد یادداشت‌ها؛ و انتقال ترجمه‌های فارسی داخل پرانتز به فیلد ترجمه‌ها.
  - **تفکیک جداکننده‌های ناخواسته:** جداسازی علامت‌های دوطرفه نظیر `:`، `-`، `=` در صورتی که واژه و ترجمه با هم در فیلد واژه وارد شده باشند.
  - **حذف شماره‌گذاری و نشانه‌های نامناسب:** حذف پیشوندهای شماره‌گذاری (مانند `1.` یا `-`) و گیومه‌های اطراف واژگان.
  - **رفرش آنی و ارائه گزارش جامع:** نمایش گزارش آماری و فهرست دقیق تغییرات انجام‌شده با دکمه بازگشت و به‌روزرسانی آنی نتایج کتابخانه.
- **۳. اتصال مجدد سوابق نشست‌ها و مرورها:**
  - انتقال ایمن رکوردهای سابقه مرور (`review_history`) و آیتم‌های نشست (`review_session_items`) از کارت‌های تکراری حذف‌شده به کارت اصلی.

---

### [نسخه ۱.۲۸.۰] - ۲۰۲۶-۱۰-۱۲

### حل قطعی باگ‌های چیدمان ورود گروهی و بکاپ، شفاف‌سازی هشدار استقلال از FlashLearn و بروزرسانی چک‌لیست انتشارات
- **۱. اصلاح ساختاری چیدمان و رفع کرش در صفحه ورود گروهی متن واژگان (`ImportScreen`):**
  - رفع خطای محاسباتی ارتفاع بی‌نهایت و تداخل اسکرول در Compose با جداسازی وزن چیدمان (`weight`) و افزودن `verticalScroll(rememberScrollState())` به فرم ورودی متن.
  - اصلاح چیدمان پیش‌نمایش واژگان پردازش‌شده (`LazyColumn`) به عنوان المان هم‌سطح در کانتینر اصلی جهت جلوگیری از کرش هنگام باز شدن کیبورد یا چسباندن متون طولانی.
- **۲. ایمن‌سازی کامل فراخوانی‌های انتخابگر فایل در بخش پشتیبان‌گیری (`BackupScreen`):**
  - کپسوله‌سازی کامل فراخوانی‌های انتخاب فایل و اعتبارسنجی ورودی‌های SAF جهت جلوگیری از هرگونه خروج غیرمنتظره.
- **۳. درج هشدار صریح و رسمی استقلال پروژه یادین از FlashLearn در مستندات (`docs/PROPOSED_ISSUES_LIST.md`):**
  - افزودن بنر هشدار الزامی در ابتدای سند بررسی و پیشنهادات مبنی بر اینکه برنامه و پروژه **FlashLearn** به هیچ عنوان منبع یا مخزن اصلی یادین (Yadin) نیست و یادین یک برنامه کاملاً مستقل است.
- **۴. به‌روزرسانی جامع چک‌لیست روال انتشار (`docs/RELEASE_ROUTINE_CHECKLIST.md`):**
  - تکمیل و بازنویسی چک‌لیست روال به‌روزرسانی شامل تمام گام‌های کامپایل، ارتقای نسخه، همگام‌سازی README و مشخصات فنی.

---

### [نسخه ۱.۲۷.۰] - ۲۰۲۶-۱۰-۱۲

### حل قطعی کرش صفحات بکاپ و ورود متنی، اصلاح آیکن Google One و پایبندی به هویت مستقل یادین
- **۱. حل قطعی کرش ورود به صفحات «پشتیبان‌گیری» و «ورود متنی واژگان» (`ISS-58`):**
  - شناسایی و رفع علت ریشه‌ای پرتاب `IllegalStateException` ناشی از نبود `LocalActivityResultRegistryOwner` در `CompositionLocalProvider`: ارتقای `localizedContext` به `ContextWrapper` پیرامون اکتیویتی اصلی و فراهم‌سازی صریح `LocalActivityResultRegistryOwner provides this@MainActivity`.
  - کپسوله‌سازی کلیه فراخوانی‌های `launch` انتخابگرهای فایل (SAF) در صفحات `BackupScreen` و `ImportScreen` در بلاک‌های محافظتی `try-catch` همراه با نمایش پیام خطای Toast کاربرپسند در صورت فقدان DocumentsUI روی دستگاه.
- **۲. استانداردسازی و تثبیت آیکن رسمی Google One (`ISS-59`):**
  - استخراج مسیرهای وکتور رسمی و دقیق ریاضی لوگوی Google One و اعمال آن با مارجین امن ۶۶dp در کادر ۱۰۸dp تطبیقی اندروید.
  - بازتولید کلیه آیکن‌های رستر در ۵ پوشه رزولوشن (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`) به تفکیک مربع با گوشه‌های گرد و گرد کامل با کیفیت RGBA PNG.
- **۳. اصلاح اولویت تفکیک‌کننده‌ها در پارسر (`VocabularyParser`):**
  - اولویت‌دهی به دو نقطه `:` و خط تیره `-` پیش از پرانتزها، جهت رفع باگ تفکیک خطوط دارای علائم گرامری پرانتزی نظیر `libro - کتاب (اسم مذکر)`.
- **۴. تثبیت هویت و استقلال کامل پروژه یادین (Yadin):**
  - تاکید بر حفظ نام، ساختار و هویت مستقل «یادین» به عنوان مخزن اصلی برنامه و عدم تداخل آن با مراجع فرعی.

---

### یکدست‌سازی ارقام فارسی، تثبیت آزمون ۴ گزینه‌ای و تکمیل مستندات KDoc
- **۱. یکدست‌سازی کامل نمایش ارقام و اعداد به فارسی (`toPersianDigits`):**
  - ایجاد تابع افزوده عمومی `toPersianDigits()` در `NumberUtils.kt` و اعمال آن بر روی تمامی شمارنده‌ها، درصدها، شاخص‌های سوالات آزمون و فلش‌کارت، محورهای نمودار فعالیت، و آمارهای لایتنر در تمام صفحات برنامه.
- **۲. تثبیت سراسری «آزمون ۴ گزینه‌ای» به عنوان حالت پیش‌فرض مرور:**
  - قرار گرفتن حالت پیش‌فرض اولیه برنامه بر روی `ReviewMode.QUIZ` (آزمون ۴ گزینه‌ای) و حذف کارت غیرضروری از صفحه تنظیمات اصلی طبق دستور کارفرما (با امکان تغییر اختیاری حالت در صفحه مرور).
- **۳. مستندسازی جامع کدها (KDoc):**
  - افزودن توضیحات ساختارمند KDoc برای کلیه کامپوننت‌ها، توابع، ViewModelها و کلاس‌های مخزن تغییریافته.

---

### [نسخه ۱.۲۵.۰] - ۲۰۲۶-۱۰-۱۱

### حل ۵ مسئله نهایی بک‌لاگ: پشته ناوبری، بین‌المللی‌سازی i18n، انیمیشن ۳ بعدی و سوایپ فلش‌کارت، پاکسازی Dead Code و انتخاب شیت اکسل
- **۱. مدیریت پشته ناوبری و جلوگیری از تجمع تب‌ها (`ISS-25`):**
  - به‌روزرسانی مدیریت ناوبری در `MainViewModel.kt` و `MainActivity.kt` برای پاکسازی پشته ناوبری تب‌های اصلی و بازگشت مستقیم به خانه.
- **۲. استخراج کلمات و بین‌المللی‌سازی کامل i18n (`ISS-28`):**
  - استخراج جامع منابع متنی به `res/values/strings.xml` و `res/values-en/strings.xml` و پشتیبانی از جهت داینامیک LTR/RTL بر اساس زبان انتخابی.
- **۳. انیمیشن چرخش ۳ بعدی و ژست سوایپ افقی در فلش‌کارت (`ISS-30`):**
  - ارتقای `FlashcardScreen.kt` به انیمیشن ۳ بعدی با `cameraDistance = 16f * density` و افزودن ژست لمسی درگ/سوایپ افقی (`detectHorizontalDragGestures`) برای ثبت پاسخ.
- **۴. پاکسازی کدهای مرده و توابع بدون استفاده (`ISS-47`):**
  - حذف توابع و کامپوننت‌های مرده شامل `createSession` در repository، متدهای بلااستفاده DAO در `LearningDao` و کامپوننت‌های `StatCard` و `CategoryPill`.
- **۵. انتخاب قطعی شیت اصلی در خواندن اکسل چندشیتی (`ISS-51`):**
  - اولویت‌دهی صریح به `sheet1.xml` و مرتب‌سازی عددی شیت‌های زیپ اکسل در `FileReaders.kt`.
- **۶. اصلاح فاصله در عنوان آزمون (`ISS-116`):**
  - اصلاح عنوان به صورت استاندارد «آزمون ۴ گزینه‌ای».

---

### [نسخه ۱.۲۴.۰] - ۲۰۲۶-۱۰-۱۱

### حل ۵ مسئله اولویت‌دار سطح متوسط: صف بررسی ورودی‌ها، آموزش اولیه، اعلان یادآور روزانه، تبدیل زمان به Epoch و تست‌های واقعی الگوریتم
- **۱. پیاده‌سازی صفحه صف بررسی ورودی‌ها (`ISS-04`):**
  - ایجاد کامپوننت کامل `ImportReviewScreen.kt` جهت مشاهده، ویرایش دستی و تایید یا رد آیتم‌های با درجه اطمینان پایین در زمان ایمپورت.
- **۲. پیاده‌سازی پیجر آموزش اولیه کاربر (`ISS-05`):**
  - طراحی کامپوننت ۶ صفحه‌ای `TutorialScreen.kt` با `HorizontalPager` برای آموزش تعاملی سیستم لایتنر، سختی، آزمون ۴گزینه‌ای و رگبار.
- **۳. سیستم اعلان و یادآور روزانه (`ISS-14`):**
  - تعبیه `ReminderNotificationManager.kt` جهت ساخت کانال نوتیفیکیشن و ارسال اعلان سررسیدهای روزانه به کاربر.
- **۴. تبدیل متدهای تاریخ/زمان به Epoch Millis (`ISS-11`):**
  - افزودن توابع کمکی `dayToEpochMillis` و `epochMillisToDayString` در `ClockAndDayMath.kt` جهت محاسبات عددی ایمن تاریخ‌ها.
- **۵. تست‌های واحد واقعی الگوریتم و دامنه (`ISS-24`):**
  - ایجاد کلاس تست `DomainAlgorithmLogicTest.kt` برای تست واقعی توابع `ClockAndDayMath` و `VocabularyParser`.

---

### [نسخه ۱.۲۳.۰] - ۲۰۲۶-۱۰-۱۱

### حل ۵ مسئله اولویت‌دار سطح متوسط: پاکسازی معماری دامنه، حذف مشکل N+1 کوئری، پویاسازی زبان، هماهنگ‌سازی پاسخ‌ها و بارگذاری تنظیمات کاربر
- **۱. پاکسازی معماری دامنه (Domain Purity) از وابستگی‌های فریم‌ورک اندروید (`ISS-33`):**
  - حذف وابستگی به `android.util.Xml` در `FileReaders.kt` و جایگزینی با `XmlPullParserFactory` خالص جاوا/کاتلین جهت پارس فایل‌های فشرده اکسل.
  - حذف وابستگی مستقیم به `android.util.Log` در `Coroutines.kt` و تبدیل کل لایه دامنه (`domain/`) به کد خالص (Pure Kotlin) مستقل از اندروید برای تضمین حداکثر قابلیت تست و استقلال ماژولار.
- **۲. حذف قطعی مشکل N+1 کوئری در جستجو و کتابخانه (`ISS-32`):**
  - پیاده‌سازی کوئری‌های واکشی گروهی `getCategoriesForConcepts` در `ConceptDao` و `getLearningStatesForConcepts` و `getAllDifficultyStatesForConcepts` در `LearningDao`.
  - بازنویسی متدهای `searchFilteredPaged`، `search` و `getRecentWords` در `VocabularyRepository.kt` با تجمیع درجا و مونتاژ حافظه‌ای `WordDetail`؛ تقلیل صدها کوئری مکرر دیتابیس به تنها ۴ کوئری گروهی و بهبود چشمگیر سرعت اسکرول و پاسخ‌دهی کتابخانه.
- **۳. پویاسازی کدهای زبان و حذف مقادیر هاردکد شده (`ISS-45`):**
  - تعریف کلاس متمرکز `LanguageConstants` و افزودن اکستنشن‌های `resolveSourceAndTarget()`، `sourceLanguage()` و `targetLanguage()` به `CardDirection` در مدل‌های دامنه.
  - حذف رشته‌های ثابت `"es"` و `"fa"` از متدهای `addWord`، `updateWord`، `importParsedEntries` و تولید گزینه‌های انحرافی آزمون (`generateQuizQuestions`) و اتصال آن‌ها به جهت و جفت‌زبان پویا.
- **۴. هماهنگ‌سازی زمان‌بندی شمارش پاسخ‌ها و پایان نشست بین آزمون و فلش‌کارت (`ISS-90`, `ISS-86`):**
  - انتقال افزایش شمارنده‌های `_sessionCorrectCount` و `_sessionWrongCount` در `submitQuizAnswer` به پس از تأیید ثبت موفق در دیتابیس درون کورتین جهت تطابق صددرصدی با رفتار فلش‌کارت.
  - ارسال امن کالبک `onSessionCompleted` به نخ اصلی (`Dispatchers.Main`) پس از فراخوانی `completeSession` در هر دو جریان مرور.
- **۵. بارگذاری تنظیمات پیش‌فرض کاربر در صفحه پیکربندی مرور (`ISS-106`):**
  - اضافه شدن پارامترهای `initialMode` و `initialQuizLevel` به کامپوننت `ReviewSetupScreen.kt`.
  - اتصال مستقیم `defaultReviewMode` و `defaultQuizLevel` ذخیره‌شده در تنظیمات کاربر به صفحه پیکربندی مرور در `MainActivity.kt` جهت جلوگیری از مقادیر ثابت هاردکد.

---

### [نسخه ۱.۲۲.۰] - ۲۰۲۶-۱۰-۱۱

### حل ۱۰ مسئله اولویت‌دار بک‌لاگ: امنیت پشتیبان‌گیری، مدیریت فایل‌های پشتیبان، پایداری داده‌ها، نشست‌های مرور و ارتقای ورود گروهی
- **۱. رفع نقص بحرانی بازیابی جایگزین در فایل‌های تفکیکی (`ISS-36`):**
  - اصلاح اعتبارسنجی و تشکیل لیست `validConceptIds` در حالت REPLACE؛ در فایل‌های صرفاً پیشرفت، شناسه‌های مفاهیم موجود محلی مبنا قرار گرفته و پیشرفت بدون حذف واژگان جایگزین می‌شود.
  - در فایل‌های صرفاً واژگان، رکوردهای بی‌پناه یادگیری و تاریخچه به طور خودکار پاکسازی می‌شوند تا هیچ رکورد یتیمی با شناسه نامعتبر در دیتابیس باقی نماند.
- **۲. مدیریت، نمایش و اشتراک‌گذاری مستقیم بکاپ‌های داخلی و اکسل (`ISS-35`):**
  - طراحی کارت و لیست فایل‌های ذخیره‌شده در حافظه داخلی برنامه در `BackupScreen.kt` به همراه نمایش اندازه، تاریخ و نوع فایل.
  - تعبیه دکمه‌های مستقیم اشتراک‌گذاری عمومی (`ACTION_SEND` از طریق `FileProvider`) و حذف برای هر فایل پشتیبان و گزارش اکسل.
- **۳. انتخاب همزمان چند دسته موضوعی در افزودن/ویرایش واژه (`ISS-10`):**
  - جایگزینی انتخاب تک‌دسته با چیپ‌های تعاملی انتخاب چندگانه (`Multi-select Chips`) در `AddEditWordScreen.kt`.
  - همگام‌سازی و ذخیره دسته‌ها در جدول رابط چندبه‌چند `concept_categories`.
- **۴. پایداری شناسه‌ها در ویرایش واژه و حفظ سوابق ترجمه (`ISS-21`):**
  - بازنویسی متد `updateWord` در `VocabularyRepository.kt` جهت به‌روزرسانی درجا و حفظ شناسه‌های پایدار محتواها (Stable IDs) به جای حذف کل محتوا و تولید UUID تصادفی.
- **۵. گارد وضعیت نشست در ثبت پاسخ و لغو نشست‌های معلق (`ISS-42`):**
  - افزودن گارد وضعیت `status == ACTIVE` در متد `submitAnswer` در `ReviewRepository.kt`.
  - لغو خودکار تمام نشست‌های فعال رهاشده قبلی (`abandonOrphanActiveSessions`) در هنگام اجرای برنامه در `MainViewModel.kt`.
- **۶. جلوگیری از ثبت نشست‌های خالی در دیتابیس (`ISS-43`):**
  - در صورت صفر بودن کارت‌های واجد شرایط در فیلتر انتخابی، از درج نشست خالی در پایگاه داده ممانعت به عمل آمده و نشست در حافظه با وضعیت تکمیل‌شده بازگردانده می‌شود.
- **۷. یکسان‌سازی کوئری‌های واژگان تمرین‌شده و یادگرفته‌شده در آمار (`ISS-44`):**
  - تطبیق کامل شرایط استخراج واژگان تمرین‌شده در `LearningDao.kt` و `VocabularyRepository.kt` بر پایه وضعیت فعال بودن و ثبت تاریخ آخرین مرور.
- **۸. محافظت از تسلسل روزها (Streak) در برابر تاریخ‌های آینده (`ISS-46`):**
  - فیلتر کردن تاریخ‌های فراتر از امروز در `ClockAndDayMath.calculateStreakDays` برای جلوگیری از صفر شدن کاذب زنجیره روزهای متوالی مطالعه.
- **۹. حفظ و ثبت نوع ورودی در ورود واژگان (`ISS-48`):**
  - انتقال صریح `entry.entryType` (کلمه، عبارت، جمله) از پارسر به فراخوانی‌های `addWord` و `updateWord` در فرآیند Import.
- **۱۰. انتساب هوشمند دسته‌بندی‌های مندرج در فایل‌های ورودی (`ISS-49`):**
  - استخراج و تطبیق دسته‌های موجود یا ایجاد خودکار دسته‌های جدید از ستون‌های دسته‌بندی فایل‌های ورودی و انتساب به جدول `concept_categories`.
- **۱۱. پشتیبانی از خطوط ترجمه متوالی و حفظ ترجمه اول در پارسر (`ISS-50`):**
  - تبدیل متغیر نگهداری ترجمه‌های سرگردان پیش از واژه مبدأ به لیست `pendingOrphanTranslations` و اتصال همه ترجمه‌ها بدون حذف خط اول.

---

### رفع نقص و بستن کامل پرونده انتیتی‌ها و جداول متروکه برچسب (ISS-98)، همگام‌سازی مشخصات فنی و اصلاح ارجاعات دیتابیس
- **۱. حل نهایی و خروج از صف بررسی مسئله جداول متروکه Tag (`ISS-98` / `ISS-119`):**
  - با توجه به تصمیم قطعی کارفرما مبنی بر حذف کامل سیستم برچسب‌گذاری (Tag)، تمامی انتیتی‌ها و فایل‌های `TagEntity.kt`، `ConceptTagEntity.kt` و `ImportReviewItemEntity.kt` و جداول مربوطه در میگریشن `MIGRATION_2_3` به صورت دائم پاکسازی شده بودند؛ اما مورد `ISS-98` در بک‌لاگ مشکلات به اشتباه در وضعیت «در صف بررسی» باقی مانده بود. این مسئله به طور کامل به عنوان `[برطرف شد]` ثبت گردید و ارجاعات میگریشن در کدهای `YadinDatabase.kt` با هر دو شناسه همگام شد.
- **۲. همگام‌سازی کامل سند مشخصات فنی برنامه (`docs/Yadin-Specification1-1.md`):**
  - بخش ۳.۲ (جداول `tags` و `concept_tags`) و الگوریتم فیلتر کاندیدای مرور به طور کامل به‌روزرسانی شدند تا عدم وجود برچسب و حذف فیلتر `tagId` به صورت رسمی در مشخصات فنی مستند گردد.
  - اصلاح دیاگرام‌ها و ترتیب ترتیب بازیابی دیتابیس در سند مشخصات به منظور حذف وابستگی به جداول منسوخ.

---

### [نسخه ۱.۲۰.۰] - ۲۰۲۶-۱۰-۱۰

### تعبیه دیالوگ‌های تأیید خروج از آزمون و مرور، دکمه بازگشت در صف خالی، فارسی‌سازی روابط واژگانی، پاکسازی زنجیره‌ای رکوردهای غیرفعال و یکپارچه‌سازی نام‌گذاری سختی
- **۱. محافظت از نشست‌های فعال مرور و آزمون با دیالوگ تأیید خروج (`ISS-113`, `ISS-87`):**
  - افزودن دیالوگ هشدار تأیید خروج (`AlertDialog`) در `QuizScreen.kt` و `FlashcardScreen.kt` هنگام فشردن دکمه بستن نوار بالا یا دکمه سخت‌افزاری/جسچر بازگشت سیستم (`BackHandler`) جهت جلوگیری از رها شدن تصادفی آزمون و از دست رفتن پیشرفت کاربر.
- **۲. حل بن‌بست ناوبری در صف خالی فلش‌کارت (`ISS-88`):**
  - طراحی نمای اختصاصی برای وضعیت خالی بودن کارت‌های مرور در `FlashcardScreen.kt` شامل آیکن، پیام راهنما و دکمه برجسته «بازگشت به صفحه اصلی» متصل به کالبک خروج.
- **۳. پایداری چینش و رفع جهش دکمه‌های ناوبری آزمون (`ISS-68`):**
  - تنظیم اوزان ثابت (0.35f برای دکمه قبلی و 0.65f برای دکمه بعدی) در `QuizScreen.kt` و غیرفعال‌سازی هوشمند دکمه قبلی در سؤال نخست به جای حذف مشروط آن، جهت جلوگیری از هرگونه تغییر ناگهانی در عرض دکمه‌ها در حین آزمون.
- **۴. بومی‌سازی و فارسی‌سازی کامل عناوین روابط واژگانی در یادداشت‌ها (`ISS-118`):**
  - پیاده‌سازی متد `toPersianLabel()` برای انوم `RelationType` در `Enums.kt` و جایگزینی عناوین انگلیسی خام (مانند `SYNONYM`, `ANTONYM`, `USED_IN`) با واژگان مصوب فارسی («مترادف»، «متضاد»، «به‌کاررفته در»، «شکل صرف‌شده»، «متمایز با»، «نمونه‌ای از»، «مرتبط با»، «مشتق از») در `VocabularyRepository.kt`.
- **۵. پاکسازی زنجیره‌ای و اتمیک رکوردهای یادگیری و سوابق هنگام تخلیه واژگان غیرفعال (`ISS-115`):**
  - افزودن متدهای حذف بر اساس شناسه به `LearningDao.kt` و `ReviewSessionDao.kt` و پاکسازی کامل رکوردهای متناظر در جداول `learning_states`، `difficulty_states`، `review_session_items` و `review_history` در تراکنش واحد متد `purgeInactiveWords()` در `VocabularyRepository.kt` جهت جلوگیری از ایجاد رکوردهای یتیم (Orphaned Rows).
- **۶. یکپارچه‌سازی نام‌گذاری سطوح سختی در سراسر واسط کاربری (`ISS-105`):**
  - استانداردسازی عنوان سطح سختی `EASY` به واژه واحد «آسان» در تمام بخش‌ها از جمله `DifficultyBadge` در `CommonComponents.kt`، گزینه‌های آزمون در `ReviewSetupScreen.kt` (تغییر «مبتدی» به «آسان» و «حرفه‌ای» به «سخت») و متن راهنما در `HelpScreen.kt`.

---

### [نسخه ۱.۱۹.۰] - ۲۰۲۶-۱۰-۱۰

### اصلاح سقف و همزمانی شروع مرور، تطبیق نشان‌های جهت برعکس در کتابخانه و مدیریت کامل واژگان حذف‌شده در صفحه جزئیات
- **۱. اصلاح سقف کارت‌ها و رفع باگ همزمانی در شروع مرور (`ISS-103`, `ISS-104`):**
  - متن دکمه شروع مرور در `ReviewSetupScreen.kt` اصلاح شد تا سقف انتخابی کاربر (`maxCards`) را لحاظ کند؛ برای مثال وقتی ۱۵۰ کلمه واجد شرایط وجود دارد و سقف ۲۰ انتخاب شده، دکمه به صورت «شروع مرور (۲۰ از ۱۵۰ واژه)» نمایش داده می‌شود.
  - در متد `updateSetupFilters` در `ReviewViewModel.kt`، مدیریت لغو کار قبلی (`countJob?.cancel()`) و هندلینگ کورتین اعمال شد تا تغییر سریع فیلترها هرگز نتواند با نتایج قدیمی مقدار جدید شمارنده را بازنویسی کند.
- **۲. تطبیق کامل نشان‌های مرحله و سختی با جهت زبان فعال در کتابخانه (`ISS-109`):**
  - جهت زبان فعال برنامه (`appLanguageDirection`) به کامپوننت‌های `LibraryScreen.kt` و `WordItemCard.kt` متصل شد تا در جهت معکوس (`fa -> es`)، نشان‌های مرحله لایتنر (`StageBadge`) و سطح سختی (`DifficultyBadge`) متناسب با وضعیت جهت معکوس نمایش داده شوند نه فقط جهت عادی.
- **۳. مدیریت کامل واژگان حذف‌شده و رفع ابهام تاریخ سررسید در جزئیات واژه (`ISS-110`, `ISS-111`):**
  - افزودن برچسب برجسته «غیرفعال (حذف‌شده)» در هدر و کارت هشدار قرمز در بالای صفحه `WordDetailScreen.kt` همراه با دکمه مستقیم «احیا و فعال‌سازی» با یک کلیک.
  - اصلاح متن تاریخ سررسید: برای واژگان تثبیت‌شده عبارت «تثبیت‌شده در حافظه دائم» و برای واژگان بدون زمان‌بندی عبارت «در صف مرور قرار نگرفته» به جای متن گمراه‌کننده «سررسید امروز» نمایش داده می‌شود.

---

### [نسخه ۱.۱۸.۰] - ۲۰۲۶-۱۰-۱۰

### ساده‌سازی و پاکسازی صفحه تنظیمات (حذف بخش‌های تنظیمات تلفظ صوتی و مرور/آزمون)
- **۱. حذف کامل بخش تنظیمات تلفظ صوتی (TTS):**
  - حذف کارت و گزینه‌های فعال/غیرفعال بودن TTS، پخش خودکار و اسلایدر سرعت گفتار از صفحه تنظیمات (`SettingsScreen.kt`) بنا بر درخواست کارفرما و جهت جلوگیری از سردرگمی و المان‌های مازاد.
- **۲. حذف کامل بخش تنظیمات مرور و آزمون ۴گزینه‌ای:**
  - حذف گزینه‌های حالت پیش‌فرض مرور، سطح سختی پیش‌فرض گزینه‌های آزمون و اسلایدر تاخیر انتقال خودکار از صفحه تنظیمات (`SettingsScreen.kt`). تنظیمات مربوط به هر جلسه مستقیماً و به صورت تعاملی در صفحه راه‌اندازی مرور (`ReviewSetupScreen.kt`) در دسترس کاربر قرار دارد.
- **۳. پاکسازی امضا و کدهای مصرف‌کننده در `MainActivity.kt`:**
  - پاکسازی کدهای گوش دادن به وضعیت‌ها و ارسال پارامترهای بی‌استفاده در فراخوانی `SettingsScreen`.

---

### [نسخه ۱.۱۷.۰] - ۲۰۲۶-۱۰-۱۰

### اصلاح کامل ایمپورت اکسل/CSV، حل صفحه‌بندی کتابخانه، پاکسازی کامل جداول متروکه Tag و تثبیت چک‌لیست ریلیز
- **۱. اصلاح کامل هدر و آفست در ایمپورت فایل‌های اکسل/CSV (`ISS-72`, `ISS-73`):**
  - افزودن شناسایی کلیدواژه‌های «ردیف»، «row»، «id» و «شناسه» به الگوریتم `isHeaderRow` در `FileReaders.kt`.
  - حذف خودکار BOM (`\uFEFF`) از ابتدا و تنظیم هوشمند ستون‌های مبدأ و ترجمه برای فایل‌های بدون هدر که با شماره ردیف عددی شروع می‌شوند.
- **۲. رفع مشکل صفحه‌بندی و اسکرول نامحدود در کتابخانه واژگان (`ISS-77`, `ISS-78`):**
  - تنظیم دقیق محاسبه `currentDbOffset` بر اساس تعداد واقعی رکوردهای واکشی‌شده از دیتابیس در `LibraryViewModel.kt` و `VocabularyRepository.kt` جهت ممانعت از توقف زودهنگام اسکرول و انحراف آفست.
- **۳. پاکسازی کامل جداول، انتیتی‌ها و مدل‌های متروکه Tag در پایگاه داده (`ISS-119`):**
  - حذف کامل انتیتی‌ها و جداول مربوط به برچسب‌گذاری و آیتم‌های بازبینی (`tags`, `concept_tags`, `import_review_items`).
  - ارتقای نسخه دیتابیس Room به نسخه ۳ به همراه میگریشن اختصاصی `MIGRATION_2_3`.
- **۴. تثبیت فرآیند و چک‌لیست اجباری به‌روزرسانی پایان هر ریلیز (Release Routine Checklist):**
  - درج دستورالعمل کامل ارتقای نسخه، به‌روزرسانی مستندات فنی (`Yadin-Specification1-1.md`)، بک‌لاگ مشکلات، گزارش فرآیند و تغییرات در چک‌لیست رسمی پروژه.

---

### [نسخه ۱.۱۵.۰] - ۲۰۲۶-۱۰-۱۰

### همگام‌سازی ناوبری مرور، حل ریس آزمون، حذف تخریب پایگاه داده و ادغام یکنواخت دستاوردها
- **۱. لغو و رهاسازی امن نشست مرور با دکمه بازگشت سیستم (ISS-55):**
  - در `MainActivity`، رفتار `BackHandler` برای صفحات فلش‌کارت و آزمون اصلاح شد تا متد `exitSession()` اجرا شده و نشست فعال در دیتابیس به وضعیت `ABANDONED` درآید؛ بدین ترتیب نشست‌های معلق و سرگردان در دیتابیس باقی نمی‌مانند.
- **۲. ناوبری استاندارد به خلاصه نشست و هماهنگی پشته تاریخچه (ISS-56):**
  - انتقال از آزمون و فلش‌کارت به صفحه خلاصه نشست (`SessionSummary`) از طریق متد استاندارد `navigateTo` انجام می‌شود و پشته بازگشت (`_screenStack`) به طور دقیق به‌روزرسانی می‌گردد. بازگشت از خلاصه نیز مستقیماً به صفحه اصلی متصل شد.
- **۳. حل شرایط مسابقه (Race Condition) بین ثبت پاسخ و پایان آزمون (ISS-41):**
  - در `ReviewViewModel.nextQuizQuestion`، برای آخرین سؤال آزمون، با استفاده از `lastSubmitQuizJob?.join()` تضمین شد که ثبت پاسخ در تراکنش دیتابیس کامل شده و سپس متد `completeSession()` فراخوانی شود. همچنین کالبک اتمام جلسه پس از اطمینان از پایان تراکنش اجرا می‌گردد.
- **۴. حذف تخریب پایگاه داده در تنزل نسخه و افزودن مهاجرت امن (ISS-40):**
  - حذف متد خطرناک `fallbackToDestructiveMigrationOnDowngrade()` در ساخت پایگاه داده Room و افزودن ساختار مهاجرت معکوس امن `MIGRATION_2_1` برای محافظت از داده‌ها و پیشرفت لایتنر در شرایط تنزل نسخه اپلیکیشن.
- **۵. جلوگیری از افت پیشرفت دستاوردها در بازیابی بکاپ (ISS-37):**
  - در `BackupRepository`، هنگام ادغام (Merge) داده‌های پشتیبان، پیشرفت دستاوردها با `maxOf(currentLocalProgress, progress)` مقایسه و درج می‌شود و زمان بازگشایی زودتر نیز محفوظ می‌ماند تا هیچ‌گونه پس‌رفت در دستاوردهای کاربر رخ ندهد.
- **۶. اعتبارسنجی کامل اصل بنیادین جهت متمرکز زبان (ISS-58):**
  - تایید اعمال سراسری جهت مطالعه صرفاً از صفحه تنظیمات و تثبیت نشانگرهای صرفاً خواندنی در صفحه پیشرفت بدون کلیدهای محلی.

---

### [نسخه ۱.۱۴.۰] - ۲۰۲۶-۱۰-۱۰

### رفع باگ مسابقه Coroutine در جستجو (Debounce + Job Cancellation) و نخ‌امنی و خطایابی کامل TTS
- **۱. لغو Job قبلی و افزودن Debounce در جستجوی کتابخانه (مورد ۸ ممیزی / D49):**
  - نگهداری مرجع `Job` کورتین جستجو در `LibraryViewModel` و لغو خودکار درخواست قبلی قبل از اجرای درخواست جدید جهت جلوگیری از مسابقه پاسخ‌ها (Race Conditions).
  - اعمال تاخیر ۳۰۰ میلی‌ثانیه‌ای (`delay(300)`) هنگام تایپ عبارت جستجو برای کاهش بار دیتابیس و بهینه‌سازی سرعت پاسخگویی.
  - جستجوی بی‌تفاوت به حروف کوچک/بزرگ و علائم اکسان با استفاده از `TextUtilities.searchKey` در `VocabularyRepository.searchFiltered`.
- **۲. مدیریت نخ‌امن و ارزیابی داده‌های صوتی در `TtsManager` (موارد ۲۱ و ۲۲ ممیزی / D49):**
  - ممانعت از فراخوانی مکرر `shutdown()` و ساخت مجدد موتور گفتار هنگام کلیک‌های متوالی و سریع کاربر قبل از اتمام مقداردهی اولیه (`isInitializing`).
  - صف‌بندی هوشمند آخرین درخواست گفتار (`pendingSpeech`) و پخش خودکار به محض آماده شدن موتور TTS.
  - ارزیابی وضعیت `setLanguage` (بررسی `LANG_MISSING_DATA` و `LANG_NOT_SUPPORTED`) و نمایش پیام راهنمای Toast به فارسی در صورت عدم نصب داده‌های صوتی زبان مورد نظر در دستگاه کاربر.

---

### [نسخه ۱.۱۳.۰] - ۲۰۲۶-۱۰-۱۰

### یکپارچه‌سازی متمرکز جهت زبان در تنظیمات و حذف کلیدهای تغییر جهت محلی در تمام صفحات (اصل Global Language Direction)
- **۱. تمرکز انحصاری تنظیمات جهت زبان در `SettingsScreen` (D48 / Global Direction Rule):**
  - حذف کلیه کلیدها، تب‌ها و گزینه‌های تغییر جهت زبان از سایر صفحات برنامه مانند `ProgressScreen` و `ReviewSetupScreen`.
  - اعمال سراسری و یکپارچه جهت انتخاب‌شده در تنظیمات (`اسپانیایی ← فارسی` یا `فارسی ← اسپانیایی`) بر کل فرآیندها، کارت‌ها، آزمون‌ها و آمار.
- **۲. به‌روزرسانی نشانگر جفت‌زبان فعال در هدر صفحه اصلی (`HomeScreen`):**
  - نمایش خودکار جفت‌زبان و جهت فعال براساس تنظیمات متمرکز سیستم (مانند `🇪🇸 اسپانیایی ← 🇮🇷 فارسی` یا `🇮🇷 فارسی ← 🇪🇸 اسپانیایی`) بدون وجود هیچ کلید سوئیچ محلی.
- **۳. پاکسازی متغیرهای اضافه و ساده‌سازی پارامترهای UI:**
  - حذف پارامتر بی‌استفاده `onDirectionChanged` از امضای کامپوننت‌های UI و تثبیت پایداری جریان داده.

---

### [نسخه ۱.۱۲.۰] - ۲۰۲۶-۱۰-۰۹

### حل کامل تمام اولویت‌های بالای باقیمانده: صفحه‌بندی نامحدود کتابخانه، فیلترهای جامع، انتخابگر فایل، تنظیمات پیشرفته، فال‌بک اکید آزمون، پارسر هوشمند و ایمن‌سازی دیسپچر پشتیبان‌گیری (ISS-01, ISS-02, ISS-03, ISS-06, ISS-18, ISS-19, ISS-20, ISS-29, ISS-31)
- **۱. صفحه‌بندی نامحدود و اسکرول تدریجی کتابخانه (ISS-01):**
  - حذف سقف سخت ۳۰۰ کلمه‌ای و ارتقای کوئری جستجوی `ConceptDao.searchConceptsFiltered` با پشتیبانی از `limit` و `offset`.
  - اضافه شدن متد `loadMoreWords()` در `LibraryViewModel` و اتصال رویداد اسکرول در `LibraryScreen` جهت بارگذاری تدریجی و روان تمامی ۶,۶۶۴ مفهوم مخزن واژگان.
- **۲. فیلترهای سختی، فیلتر واژه‌های حذف‌شده و دکمه فعال‌سازی مجدد (ISS-02):**
  - افزودن ردیف چیپ‌های فیلتر سطح دشواری (`همه سختی‌ها`، `آسان`، `متوسط`، `سخت`، `خیلی سخت`) بر مبنای جهت مطالعه فعال.
  - اضافه شدن فیلتر وضعیت فعال/غیرفعال (`activeOnly`) با امکان مشاهده واژه‌های غیرفعال و تعبیه دکمه اختصاصی «فعال‌سازی مجدد» با یک لمس (`reactivateWord`).
- **۳. انتخابگر سیستمی فایل در ورود گروهی واژگان (ISS-03):**
  - تعبیه انتخابگر فایل سیستمی اندروید (`ActivityResultContracts.GetContent`) در `ImportScreen` جهت بارگذاری فایل‌های `.xlsx`, `.csv`, `.tsv`, `.txt`, `.json`.
  - اتصال استریم فایل به ماژول `FileReaders` و پیش‌نمایش بلادرنگ ورودی‌ها بدون نیاز به Paste دستی.
- **۴. گزینه‌های پیشرفته صفحه تنظیمات (ISS-06):**
  - افزودن تنظیمات کامل موتور صوتی TTS (روشن/خاموش، پخش خودکار کارت‌ها `ttsAutoPlay` و اسلایدر سرعت گفتار `ttsSpeechRate` از ۰.۵x تا ۲.۰x).
  - افزودن تنظیم تاخیر عبور خودکار سوالات آزمون (`quizAutoAdvanceSeconds` از ۱ تا ۱۰ ثانیه).
  - انتخاب سطح پیش‌فرض آزمون (`defaultQuizLevel`) و حالت پیش‌فرض مرور (`defaultReviewMode`).
  - تعبیه سوئیچ زبان رابط کاربری (`uiLanguage`) و دکمه پاکسازی قطعی واژگان غیرفعال با دیالوگ هشدار.
- **۵. فال‌بک اکید آزمون به فلش‌کارت در کمبود گزینه‌های انحرافی (ISS-18):**
  - ممانعت قطعی از پر کردن تصادفی گزینه‌ها با داده‌های مخدوش و توقف تولید سوالات ناقص ۲ یا ۳ گزینه‌ای طبق الگوریتم ۶.۶ و تصمیم D0.2 بند ۶.
  - اعتبارسنجی قطعی ۴ گزینه یکتا و متمایز؛ در صورت عدم تامین گزینه‌های معتبر، نشست به طور خودکار به حالت فلش‌کارت هدایت شده و پیام راهنما نمایش داده می‌شود.
- **۶. پارسر هوشمند اسلش و تثبیت ساختار Breakdown (ISS-19):**
  - بازنویسی `splitTranslations` در `TextUtilities` جهت جلوگیری از خرد شدن عبارات توضیحی مرکب حاوی اسلش (مانند «روی کسی/چیزی حساب کردن»).
  - هوشمندسازی شناسایی خطوط تفکیک (Breakdown) در `VocabularyParser` و ثبت آن‌ها به عنوان زیرمجموعه مدخل جاری بدون تخلیه زودهنگام ورودی.
- **۷. جلوگیری از احیای ناخواسته واژگان حذف‌شده در فرآیند ورود (ISS-20):**
  - ایجاد متد `findActiveContentByCanonicalKey` با شرط قطعی `active = 1` جهت تطابق انحصاری با واژگان فعال فعلی.
  - ممانعت از بازنویسی یا فعال‌سازی ناخواسته رکوردهای سافت‌دیلیت و تعبیه توابع پاکسازی فیزیکی `purgeInactiveWords`.
- **۸. تثبیت دیتابیس تکین `YadinDatabase` (ISS-29):**
  - تایید حذف کلاس‌های موازی و تثبیت `YadinDatabase` به عنوان تنها منبع واحد روم در کل پروژه.
- **۹. غیرمسدودسازی کامل عملیات پشتیبان‌گیری در Dispatchers.IO (ISS-31):**
  - انتقال کامل عملیات نوشتن و خواندن استریم‌های فایل SAF (`openOutputStream` و `openInputStream`) به بافت کورتین `Dispatchers.IO` در `SettingsViewModel` و `BackupScreen` جهت پیشگیری از هرگونه فریز یا ANR در گوشی‌های با حجم دیتای بالا.

---

### [نسخه ۱.۱۱.۰] - ۲۰۲۶-۱۰-۰۹

### ایمن‌سازی بنیادین بازیابی (Restore)، گارد محافظت از پیشرفت لایتنر، بکاپ اضطراری و نگاشت RestoreContext (ISS-17)
- **۱. گارد محافظتی از پیشرفت یادگیری در حالت جایگزینی کامل (`isReplace`):**
  - پیش از این در صورت انتخاب گزینه جایگزینی، جداول پیشرفت و تاریخچه لایتنر کاربر بدون قید و شرط پاکسازی می‌شدند حتی اگر فایل انتخابی صرفاً حاوی واژگان (`VOCABULARY`) بود. با رفع این نقص، پاکسازی جداول پیشرفت (`learning_states`، `difficulty_states`، `review_history`، `review_sessions`) صرفاً و منحصراً مشروط به حضور داده‌های پیشرفت (`hasProgressInData`) در فایل بکاپ گردید.
- **۲. موتور خودکار تهیه فایل پشتیبان اضطراری (`Safety Backup`):**
  - پیش از اجرای هرگونه تغییر در دیتابیس طی فرآیند بازیابی، یک نسخه پشتیبان جامع اضطراری به طور خودکار در پوشه `safety_backups/` تولید و ذخیره می‌شود.
  - اعمال سیاست چرخش خودکار جهت نگهداری حداکثر ۳ نسخه پشتیبان اخیر و حذف امن نسخه‌های قدیمی‌تر طبق بند ۳ بخش ۶.۱۴ سند مشخصات.
- **۳. پیاده‌سازی کامل و عملیاتی ساختار نگاشت شناسه‌ها (`RestoreContext`):**
  - استقرار نگاشت هوشمند بین شناسه‌های فایل پشتیبان و شناسه‌های پایگاه داده محلی بر اساس انطباق کلید کانونیکال واژه مبدأ (اسپانیایی) یا شناسه پایدار در حالت ادغام (MERGE).
  - بازنگاشت بی‌نقص تمامی رکوردهای پیشرفت لایتنر و دشواری و تاریخچه مرور از طریق `RestoreContext` جهت جلوگیری از انتساب سوابق به مفاهیم اشتباهی.
  - فیلتر و رد ایمن رکوردهای پیشرفت بی‌سرپرست که مفهوم مرتبط با آن‌ها در سیستم موجود نیست.
  - ادغام هوشمند کارت‌ها بر اساس تقدم زمانی آخرین تاریخ مرور (`lastReviewedDay`).
- **۴. اعتبارسنجی دقیق نسخه و فرمت پشتیبان:**
  - اعتبارسنجی فرمت `yadin-backup` و سازگاری با فرمت‌های `FlashLearn`.
  - بررسی دقیق نسخه اسکیما (`schemaVersion <= 2`) و صدور خطای شفاف در صورت بالاتر بودن نسخه فایل ارسالی از نسخه برنامه.
- **۵. آزمون‌های واحد جامع (`BackupRepositoryTest`):**
  - تدوین تست‌های واحد اختصاصی جهت آزمون بازنگاشت `RestoreContext`، اعتبارسنجی نسخه و فرمت، چرخش پشتیبان‌های اضطراری و گارد تفکیک بکاپ واژگان از پیشرفت.

---

### [نسخه ۱.۱۰.۰] - ۲۰۲۶-۱۰-۰۹

### اتمیک‌سازی کامل ثبت پاسخ مرور، رفع شرایط رقابتی و گارد بی‌اثرسازی تکرار (ISS-15)
- **۱. استقرار تراکنش‌های اتمیک در ثبت پاسخ (`ReviewRepository.submitAnswer`):**
  - اتصال `ReviewRepository` به `YadinDatabase` و انتقال کلیه ۵ گام دیتابیسی (به‌روزرسانی `LearningState`، به‌روزرسانی `DifficultyState`، ثبت تاریخچه `ReviewHistory`، تغییر وضعیت آیتم نشست و به‌روزرسانی پیشرفت جلسه) به یک تراکنش واحد (`database.withTransaction`).
  - تضمین قطعی یکپارچگی داده‌ها (ACID) در صورت بسته شدن ناگهانی برنامه، اتمام باتری یا کرش حین مطالعه.
- **۲. رفع کامل شرایط رقابتی (Race Condition) و Lost Update وضعیت نشست:**
  - بازخوانی تازه و مستقل وضعیت نشست از دیتابیس درون تراکنش (`currentDbSession`) جهت حفظ و تثبیت وضعیت `COMPLETED` و جلوگیری از رونویسی ناخواسته آن با وضعیت فعال (`ACTIVE`) در صورت اتمام همزمان جلسه در پس‌زمینه.
  - اتمیک‌سازی متدهای `completeSession` و `abandonSession` در پایگاه داده.
- **۳. پیاده‌سازی گارد بی‌اثرسازی تکرار پاسخ (Idempotency Guard با `reviewAttemptId`):**
  - ارسال شناسه تلاش مرور پایدار و یکتا از `ReviewViewModel` برای هر سوال/کارت، و بررسی بلادرنگ وجود سابقه ثبت‌شده پیشین (`getHistoryByAttemptId`) برای جلوگیری از ثبت مضاعف تاریخچه یا شمارش اشتباه در اثر لمس‌های همزمان.
- **۴. افزودن تست‌های واحد اعتبارسنجی:**
  - پوشش تست‌های جدید برای شناسه تلاش‌های یکتا و اعتبارسنجی پایداری نشست در `ViewModelsLogicTest`.

---

### [نسخه ۱.۹.۰] - ۲۰۲۶-۱۰-۰۹

### بازسازی بنیادین معماری لایه Presentation (شکستن God ViewModel)، حل نمره‌دهی کاذب آزمون و مدیریت جامع استثناها (ISS-27, ISS-16, ISS-22)
- **۱. تفکیک معماری و استقرار ویومدل‌های تخصصی بر اساس اصل تک‌مسئولیتی (SRP - ISS-27):**
  - شکستن فایل حجیم `MainViewModel.kt` به ۴ ویومدل تخصصی و مجزا همراه با مستندات کامل KDoc:
    - `ReviewViewModel`: مدیریت متمرکز چرخه حیات نشست‌های مطالعه، فلش‌کارت، آزمون ۴گزینه‌ای، ناوبری بین سؤالات و ثبت پاسخ‌ها.
    - `LibraryViewModel`: مدیریت مستقل کتابخانه، موتور جستجو و فیلترهای مرحله/دسته، عملیات ایجاد/ویرایش/حذف واژگان و ورود گروهی (Import).
    - `StatisticsViewModel`: پایش واکنش‌گرای آمار سررسید و کل مخزن متناسب با جهت زبان، درصد پیشرفت یادگیری، نمودار فعالیت روزانه و نشان‌های دستاورد.
    - `SettingsViewModel`: مدیریت اولویت‌ها و ترجیحات کاربری (تم، حالت تاریک، جهت زبان، آستانه سختی) و موتور جامع پشتیبان‌گیری/بازیابی JSON و CSV.
  - بازطراحی `MainViewModel` به عنوان یک هماهنگ‌کننده ارشد (Root Coordinator / Composite Facade) که ضمن تفویض دقیق وظایف، سازگاری ۱۰۰٪ با لایه UI و صفحات موجود را حفظ کرده است.
- **۲. حل باگ بحرانی نمره‌دهی کاذب در آزمون و حفظ اکسان‌های زبان اسپانیایی (ISS-16):**
  - اصلاح فرآیند ارزیابی پاسخ در `ReviewViewModel`، `MainViewModel` و `QuizScreen`؛ برابری صرفاً بر پایه شاخص انتخابی کاربر در برابر گزینه صحیح (`optionIndex == q.correctIndex`) انجام می‌شود و شرط برخورد معنایی کاذب به طور کامل از نمره‌دهی حذف شد.
  - در متد `QuizDistractorScorer.normalizeQuiz`، جایگزینی و حذف اکسان‌های زبان اسپانیایی (`á`, `é`, `í`, `ó`, `ú`, `ü`, `ñ`) لغو شد و انطباق با تصمیم قطعی D18 برقرار گردید.
- **۳. مدیریت ایمن استثناها و رفع بلعیده شدن خطاها در کورتین‌ها (ISS-22):**
  - متد `saveWord` اکنون وضعیت `Result` را به طور دقیق بررسی کرده و در صورت شکست، پیام خطا را در StateFlow اختصاصی ذخیره کرده و مانع از اجرای اشتباه کالبک موفقیت می‌شود.
  - در فرآیند ورود گروهی `executeImport`، ساختار `try/catch/finally` مستقر شد تا در هر سناریویی، پرچم `isImporting` به `false` بازگشته و رابط کاربری هرگز فریز نماند.
  - ایمن‌سازی ثبت پاسخ‌های فلش‌کارت با بلوک‌های حفاظتی و انتشار خطاهای دیتابیس به UI.
- **۴. افزودن تست‌های واحد تخصصی (`ViewModelsLogicTest`):**
  - اضافه شدن تست‌های واحد جدید برای اعتبارسنجی تمایز اکسان‌های اسپانیایی، صحت نمره‌دهی آزمون بدون برخورد معنایی کاذب و عملکرد پارسر ورودی.

---

### [نسخه ۱.۸.۰] - ۲۰۲۶-۱۰-۰۸

### تفکیک و ماژولارسازی بنیادین معماری تم‌ها (Decoupled Theme Architecture)، استقرار فونت وزیرمتن و آغاز فاز حل بک‌لاگ فنی (ISS-26)
- **۱. تفکیک ساختاری و مهندسی پکیج تم (`ui/theme`):**
  - شکستن فایل حجیم `ThemeTokens.kt` به ماژول‌های مجزا و تک‌مسئولیت:
    - `Color.kt`: تعریف جامع توکن‌های پالت رنگی پایه و وضعیت‌های سمانتیک (`YadinPalette`).
    - `ThemePalettes.kt`: پالت‌های مستقل برای هر ۴ تم (GTP, Gemini, Claude, Googoli) در هر دو حالت تاریک و روشن.
    - `Shape.kt`: مقادیر هندسی و ابعاد استاندارد Material 3 (`YadinDimensions`).
    - `Type.kt`: استقرار تایپوگرافی استاندارد M3 همراه با خانواده فونت وزیرمتن.
    - `ThemeTokens.kt`: انحصاراً نگه‌دارنده مدل‌های داده تم و `CompositionLocal`ها.
    - `YadinTheme.kt`: تابع اعمال تم یکپارچه با اتصال تمیز به M3 ColorScheme، Typography و Shapes.
- **۲. استقرار رسمی و استاندارد فونت وزیرمتن (`Vazirmatn`):**
  - نصب و بسته‌بندی فونت رسمی و خوانای فارسی **وزیرمتن** در `res/font/vazirmatn.ttf` با ابزار استاندارد `font-util`.
  - اتصال تمام سطوح تایپوگرافی (از Headline تا Label) به فونت وزیرمتن جهت تضمین خوانایی حداکثری و زیبایی متن‌های فارسی.
- **۳. پاکسازی رنگ‌های هاردکدشده و بازطراحی متعادل پالت تم گوگولی (Googoli):**
  - جایگزینی رنگ غالب صورتی در تم گوگولی با رنگ اصلی نعنایی/فیروزه‌ای پاستلی آرامش‌بخش (`#14B8A6`)، پس‌زمینه خنک و لطیف نعنایی شیری و استفاده از رنگ‌های هلویی، صورتی و یاسی به عنوان مکمل‌های شاداب.
  - انتقال رنگ‌های نشان‌های سطوح دستاوردها (برنز، نقره، طلا، پلاتین) در `ProgressScreen` به توکن‌های رسمی `YadinPalette`.
  - استانداردسازی انتخابگر تم‌ها در `SettingsScreen` و اتصال مستقیم به پالت تمیز رنگی.
- **۴. ایجاد و استقرار شناسنامه جامع باگ‌ها و نقایص (`docs/ISSUES_AND_DEFECTS_BACKLOG.md`):**
  - تدوین و مستندسازی ۳۴ چالش ساختاری، منطقی و الگوریتمی پروژه در قالب شناسنامه‌های تفصیلی همراه با وضعیت پیگیری.
  - ثبت و بسته‌شدن موفقیت‌آمیز **ISS-26** در این نسخه.

---

### [نسخه ۱.۷.۰] - ۲۰۲۶-۱۰-۰۸

### پیاده‌سازی نظام جامع دستاوردهای مرحله‌ای و زنجیره‌ای (Tiered Achievement Engine)
- **۱. بازطراحی و ارتقای ساختار دستاوردها به نظام زنجیره‌ای ۵ دسته‌ای (Tiered System):**
  - جایگزینی ۸ نشان تک‌مرحله‌ای با ۲۰ نشان مرحله‌ای توزیع‌شده در ۵ شاخه کلیدی: **دایره واژگان (VOCABULARY)**، **رگبار و مداومت (STREAK)**، **تثبیت لایتنر (RETENTION)**، **واژگان سخت (HARD_WORDS)** و **مهارت کوییز (QUIZ)**.
  - تعریف سطوح استاندارد چهارگانه: **سطح ۱ (برنز)**، **سطح ۲ (نقره)**، **سطح ۳ (طلا)** و **سطح ۴ (پلاتین)** با آیکون‌ها و رنگ‌های اختصاصی مدال‌ها.
- **۲. موتور جایگزینی خودکار و تدریجی مراحل (`AchievementTierEvaluator`):**
  - حذف شلوغی رابط کاربری با مکانیزم کارت جایگزین‌شونده؛ با تکمیل هر سطح (مثلاً ۱۰ واژه برنز)، کارت بلافاصله به سطح بعدی (۵۰ واژه نقره) تبدیل می‌شود و روند پیشرفت و هدف بعدی را نمایش می‌دهد.
- **۳. بازطراحی کارت‌های دستاورد در صفحه آمار (`ProgressScreen`):**
  - اضافه شدن کامپوننت `TieredAchievementCard` با نمایش نشان متحرک، تگ رنگی سطح، درصد پیشرفت و نسبت مقداری (`جریان / آستانه`).
  - وضعیت پایانی «تکمیل ۱۰۰٪ و فتح تمام سطوح» برای کاربرانی که به نشان پلاتین دست می‌یابند.
- **۴. پایش و ارزیابی جامع در فرآیند جلسات مرور (`ReviewRepository`):**
  - بررسی بلادرنگ هر ۲۰ دستاورد در پایان پاسخ‌ها و اتمام جلسات آزمون ۴ گزینه‌ای و فلش‌کارت.

---

### [نسخه ۱.۶.۰] - ۲۰۲۶-۱۰-۰۸

### بازنگری کامل قوانین هسته لایتنر، رفع باگ‌های نشست مرور و پیاده‌سازی نمایش ترکیبی «آماده مرور از کل مخزن»
- **۱. بازگشت حتمی واژه‌های یادگرفته به مخزن روزانه در پاسخ غلط (`LearningTransition`):**
  - اصلاح متد `calculateNextStage` تا در صورت پاسخ نادرست (`isCorrect = false`)، واژه‌های مخزن `LEARNED` نیز همانند سایر مخازن بدون استثنا به `Stage.DAILY` با موعد فردا (`today + 1`) برگردند.
- **۲. انسداد رخنه قفل هم‌روز در واژه‌های یادگرفته و مرور تصادفی (`LearningDao`):**
  - اضافه شدن شرط `(ls.lastReviewedDay IS NULL OR ls.lastReviewedDay != :todayDayString)` به کوئری‌های `LEARNED` و `RANDOM` تا واژه‌ای که امروز مرور شده دیگر در همان روز در هیچ کاندیدایی تکرار نشود.
  - اعمال شرط سررسید (`nextReviewDay <= today`) برای حالت مرور تصادفی (`RANDOM`).
- **۳. پیاده‌سازی نمایش ترکیبی «آماده مرور از کل مخزن» (`HomeScreen`، `ReviewSetupScreen` و `VocabularyRepository`):**
  - اضافه شدن فیلدهای `dueDailyCount`، `dueWeeklyCount`، `dueMonthlyCount` و `availableLearnedCount` به مدل داده `StatisticsSummary`.
  - بازطراحی کپسول‌های لایتنر در صفحه اصلی (`StageMetricPill`) با نمایش کسری `آماده/کل` (مثلاً `۴۵/۱۲۰` یا `۰/۲۰`) جهت رفع کامل ابهام سررسید در برابر کل مخزن.
  - اضافه شدن بج‌های نشانگر `آماده/کل` به چیپ‌های انتخاب نوع مرور در صفحه `ReviewSetupScreen`.
- **۴. تصحیح ثبت موقعیت و وضعیت آیتم‌های آزمون (`ReviewRepository`):**
  - شناسایی آیتم جلسه بر اساس `conceptId` واقعی به جای اندیس ترتیبی، تا جابجایی بین سؤالات با دکمه «قبلی» یا رفتن مستقیم به شماره سؤال باعث ثبت نادرست نشود.
- **۵. بهبود تجربه کاربری فلش‌کارت و حذف دکمه‌های زودهنگام (`FlashcardScreen`):**
  - دکمه‌های «نادرست» و «به‌خاطر داشتم» اکنون تنها پس از چرخاندن کارت و مشاهده پاسخ پشت کارت فعال و نمایان می‌شوند. در روی کارت دکمه شاخص «نمایش پاسخ (چرخش کارت)» قرار گرفت.
  - حذف دکمه پخش صدای فارسی از پشت کارت و انطباق کامل با تصمیم D15.
- **۶. تصحیح مقداردهی اولیه کارت‌ها و سختی پایه (`SeedImporter` و `VocabularyRepository`):**
  - تنظیم مقدار اولیه `nextReviewDay = today` برای واژگان جدید و واردشده از دیتابیس اولیه (رفع تناقض باگ `null` بودن تاریخ).
  - تنظیم سطح سختی پیش‌فرض واژگان جدید به `VocabularyDifficulty.EASY` مطابق تصمیم D08.
- **۷. جایگزینی کامل و رسمی آیکون برنامه با فایل ارائه‌شده (`docs/YADIN.ico`):**
  - پاکسازی کلیه فرمت‌ها و آیکون‌های پیشین و استخراج خروجی‌های استاندارد PNG32 برای تمام رزولوشن‌های `mipmap` (از `mdpi` تا `xxxhdpi`) در دو حالت استاندارد و گرد (`ic_launcher.png` و `ic_launcher_round.png`).
  - به‌روزرسانی لایه Adaptive Icon و پیش‌زمینه برداری در `ic_launcher_foreground_asset.png`.
- **۸. تثبیت پایپ‌لاین CI و آزمون‌های خودکار (`GitHub Actions`):**
  - تصحیح یونیت‌تست `LearningTransitionTest` و هماهنگ‌سازی با رفتار جدید سقوط واژه‌های یادگرفته به مخزن روزانه (`DAILY`).
  - اعتبارسنجی موفقیت‌آمیز تمام ۴۷ آزمون یونیت و بیلد بدون خطای فایل نصبی (`assembleDebug`).

---

### [نسخه ۱.۵.۰] - ۲۰۲۶-۱۰-۰۸

### ممیزی عمیق و رفع تمامی باگ‌های پنهان، هماهنگ‌سازی جهت‌های زبانی، ایمن‌سازی نشست‌های مرور، و یکپارچه‌سازی دستاوردها و پشتیبان‌گیری
- **۱. اصلاح جهت زبانی در افزودن/ویرایش واژه (`AddEditWordScreen` و `VocabularyRepository`):**
  - افزودن پارامتر `languageDirection` به `addWord` و `updateWord` در `VocabularyRepository` و ارسال آن از `MainViewModel`.
  - در جهت معکوس (`REVERSE`: فارسی $\to$ اسپانیایی)، واژه مبدأ با کد `fa` و ترجمه با کد `es` ذخیره می‌شود تا نمایش و یادگیری کاملاً دقیق و بی‌نقص باشد.
- **۲. داینامیک شدن کامل آمار صفحه پیشرفت بر اساس جهت (`ProgressScreen`):**
  - شاخص‌های `progressScorePercent`، `practicedWordsCount` و `statistics` اکنون مستقیماً بر اساس `progressDirection` انتخابی در همین صفحه محاسبه می‌شوند، نه جهت عمومی برنامه.
- **۳. اصلاح و یکپارچه‌سازی محاسبه دقت (`ProgressScreen` و `ReviewSessionDao`):**
  - دقت کلی بر اساس کل تاریخچه (`totalCorrectReviewsCountFlow / totalReviewsCountFlow`) و دقت روزانه بر اساس همان ۱۴ روز محاسبه می‌شود تا از مغایرت بازه‌های زمانی جلوگیری گردد.
- **۴. همگام‌سازی و رفع تناقضات موتور و نمایش دستاوردها (`ReviewRepository` و `ProgressScreen`):**
  - منبع بررسی قفل‌گشایی نشان‌ها در UI مستقیماً به پایگاه داده و جدول دستاوردها (`getAllAchievementsFlow`) متصل شد.
  - اصلاح شرط دستاورد `QUIZ_ACE`: قفل‌گشایی بر اساس ۱۰ سؤال با نمره کامل ۱۰۰٪ (مطابق متن دستاورد).
- **۵. جلوگیری از ارسال تکراری پاسخ در فلش‌کارت (`MainViewModel`):**
  - اضافه شدن گارد محافظتی همزمانی و جلوگیری از ثبت چندباره یک کارت در اثر لمس سریع.
- **۶. مدیریت خروج و رهاسازی جلسات ناتمام (`ReviewRepository` و `MainViewModel`):**
  - ثبت صریح وضعیت `ABANDONED` و ثبت زمان پایان جلسه در هنگام خروج پیش از موعد کاربر از فلش‌کارت یا کوییز، به جای رها شدن جلسه در وضعیت نامشخص `ACTIVE`.
- **۷. تقویت استخر گزینه‌های انحرافی کوییز (`ReviewRepository`):**
  - افزایش سقف کاندیداها از ۲۵۰ به ۸۰۰ و ایجاد فال‌بک مطمئن جهت تضمین همیشه ۴ گزینه‌ای بودن کوییز حتی در دسته‌بندی‌های با واژگان محدود.
- **۸. اصلاح شمارش و رفتار بازنویسی در ورود متنی واژگان (`VocabularyRepository`):**
  - فعال‌سازی مجدد واژگان غیرفعال‌شده هنگام ویرایش یا ادغام (`active = true`) و اصلاح شمارنده‌های افزوده/به‌روزرسانی‌شده.
- **۹. بهبود پایداری پارسر متنی، اکسل و بکاپ (`FileReaders` و `BackupRepository`):**
  - اعتبارسنجی اولیه ساختار JSON در پارسر ورودی‌ها، پشتیبانی از ستون‌های خالی و تگ‌های `<is><t>` در XLSX، و اصلاح پاک‌سازی محتواهای پیشین هنگام ادغام در Restore.
- **۱۰. ایمن‌سازی مهاجرت دیتابیس و تراکنش ایمپورت Seed اولیه (`YadinDatabase` و `SeedImporter`):**
  - حذف بلاک‌های try/catch بی‌صدا در مایگریشن‌های Room و قراردادن بارگذاری اولیه در تراکنش اتمیک.

---

### [نسخه ۱.۴.۴] - ۲۰۲۶-۱۰-۰۸

### تکمیل و ارتقای جامع صفحه آمار و گزارش یادگیری (پیاده‌سازی دقیق تمامی ۹ شاخص درخواستی)
- **۱. کارت‌های خلاصه سه‌گانه برجسته (Summary Cards):**
  - **دقت کل:** محاسبه و نمایش زنده درصد دقت کل مرورها همراه آیکون سرعت/دقت.
  - **یادگرفته:** تعداد دقیق واژه‌های رسیده به مرحله تثبیت دائمی (`learnedStageCount`).
  - **کل واژه‌ها تمرین شده:** تعداد واژگان فعال که حداقل یک‌بار تمرین شده‌اند (`practicedCount`).
  - **نوار رگبار متوالی (Streak Badge):** حفظ و نمایش روزهای پیاپی تمرین مستمر با آیکون آتشین.
- **۲. پیشرفت یادگیری (Overall Learning Progress):**
  - نمایش درصد پیشرفت کلی با محاسبه دقیق بر اساس فرمول استاندارد ۶.۱۸ سند یادین.
  - نوار پیشرفت افقی (Progress Bar) با انیمیشن روان و تفکیک امتیاز مراحل لایتنر (روزانه، هفتگی، ماهانه، یادگرفته).
- **۳. حفظ ماندگار (Long-term Retention):**
  - کارت اختصاصی حفظ ماندگار با نمایش نسبت تعداد پاسخ‌های درست از کل پاسخ‌های ثبت‌شده (مثلاً «۲۴۵ پاسخ درست از مجموع ۲۸۰ پاسخ»).
  - نمایش درصد موفقیت و نوار پیشرفت سبز رنگ.
- **۴. فعالیت مرور (Review Activity Chart):**
  - فیلتر دوگانه بازه زمانی: **هفتگی** و **ماهانه**.
  - نمودار میله‌ای اختصاصی به تفکیک روزهای هفته (شنبه تا جمعه) و دوره‌های ماهانه.
  - برچسب واضح و خوانای محور: **«محور عمودی: تعداد مرور»**.
  - افزایش برد کوئری سابقه مرورها به ۹۰ روز برای پشتیبانی کامل از بازه ماهانه.
- **۵. مراحل یادگیری (Leitner Progress Bars):**
  - تفکیک مراحل ۴‌گانه جعبه لایتنر: **روزانه**، **هفتگی**، **ماهانه**، **یادگرفته**.
  - نوار پیشرفت مجزا (Progress Bar) برای هر مرحله به همراه تعداد واژه‌ها و درصد هر مرحله از کل بانک واژگان.
- **۶. پروفایل سختی (Difficulty Spectrum Bars):**
  - تفکیک ۴ سطح دشواری: **آسان**، **متوسط**، **سخت**، **خیلی سخت**.
  - نوار پیشرفت مجزا (Progress Bar) متناسب با هر سطح دشواری همراه با کد رنگ‌های استاندارد M3.
- **۷. دقت مرور در بازه‌های زمانی مختلف (Review Accuracy Timeline):**
  - **امروز:** تعداد پاسخ درست از کل و درصد موفقیت امروز.
  - **این هفته:** تعداد پاسخ درست از کل و درصد موفقیت در ۷ روز اخیر.
  - **این ماه:** تعداد پاسخ درست از کل و درصد موفقیت در ۳۰ روز اخیر.
  - **مجموع کل:** تعداد درست از کل و درصد موفقیت در کل تاریخچه مرورها.
  - نوار پیشرفت برای هر بازه زمانی.
- **۸. دستاوردها و نشان‌های کسب‌شده (Achievements Tracker):**
  - نمایش شاخص «تعداد دستاوردهای کسب‌شده» به همراه درصد (مثلاً «تعداد کسب‌شده: ۴ از ۸»).
  - نوار پیشرفت مجموع دستاوردها و گالری نشان‌های قفل‌شده و آزادشده.
- **۹. دکمه به‌روزرسانی آمار (Refresh Statistics):**
  - دکمه اکشن در هدر بالای صفحه برای تازه‌سازی سریع داده‌ها.
  - دکمه کامل و برجسته «به‌روزرسانی آمار» در انتهای صفحه همراه با آیکون Refresh و پیام فیدبک موفقیت.

---

### [نسخه ۱.۴.۳] - ۲۰۲۶-۱۰-۰۷

### بازطراحی جامع و ماژولار بخش پشتیبان‌گیری (چک‌باکس‌های تفکیک‌پذیر، خروجی‌های اکسل و جیسون و مدیریت استیت در ViewModel)، به‌روزرسانی آیکن رسمی برنامه، اصلاح TTS دو زبانه و حذف کدهای تکراری
- **بازطراحی جامع و ارتقای کنترل‌های بخش پشتیبان‌گیری (`BackupScreen` و `BackupRepository`):**
  - تعبیه سوئیچ/چک‌باکس مستر **فول بکاپ کامل (Full Backup)** برای انتخاب یا لغو سریع کل داده‌ها.
  - تعبیه چک‌باکس‌های تفکیک‌شده و اختیاری با حفظ استیت در ViewModel (`MainViewModel`):
    - ☑️ **پایگاه واژگان (Vocabulary Database)**: شامل تمام کلمات، اصطلاحات، ترجمه‌های فارسی، تلفظ و یادداشت‌ها.
    - ☑️ **دسته‌بندی‌ها (Categories)**: شامل ساختار موضوعی و پوشه‌بندی کلمات.
    - ☑️ **درجه سختی کلمات (Difficulty Levels)**: وضعیت دشواری، رتبه‌بندی و آستانه تغییر سختی.
    - ☑️ **آمار رگبار متوالی و تقویم مطالعه (Streak & Daily Progress)**: سابقه زنجیره مطالعه روزانه بدون وقفه.
    - ☑️ **آمار مرور کلمات و جعبه لایتنر (Word Review Stats & Leitner Boxes)**: مراحل ۴گانه جعبه، فواصل زمانی و زمان مرور بعدی.
    - ☑️ **پروسه پیشرفت و تاریخچه جلسات (Process Progress & Session History)**: ریز نشست‌های تمرین، آزمون‌های ۴گزینه‌ای، دقت پاسخ‌ها و زمان.
    - ☑️ **تنظیمات و دستاوردها (Settings & Achievements)**: پیکربندی‌های برنامه، تم رنگی، تنظیمات صوت و نشان‌های کسب‌شده.
  - **پشتیبانی کامل از تمامی فرمت‌های خروجی:**
    - **فایل پشتیبان یادین (.json)**: قالب استاندارد JSON جهت بازیابی اتمیک، آرشیو یا انتقال به دستگاه دیگر با فیلترهای انتخابی.
    - **خروجی اکسل واژگان و دسته‌بندی‌ها (.csv - UTF-8 BOM)**: جدول اکسل واژگان با ترجمه، دسته، سختی و مرحله لایتنر.
    - **خروجی اکسل گزارش پیشرفت و رگبار (.csv - UTF-8 BOM)**: گزارش تحلیلی کامل با جدول شاخص‌های کلیدی، حجم مرور روزانه و تاریخچه پاسخ‌ها.
    - **خروجی اکسل جامع و یکپارچه (.csv - Master Excel Export)**: تجمیع تمام جداول واژگان، لایتنر، سختی، آمار و تنظیمات در قالب یک فایل اکسل.
  - **سیستم بازیابی دوحالته و امن:**
    - حالت **ادغام هوشمند (Merge)** جهت افزودن اطلاعات بدون از بین رفتن داده‌های فعلی.
    - حالت **جایگزینی کامل (Clean Replace)** با دیالوگ هشدار و تأییدیه قبل از اجرا.
  - پشتیبانی هم‌زمان از ذخیره سریع در حافظه داخلی یا انتخاب مسیر دلخواه با انتخابگر سند (`CreateDocument`).
- **اصلاح ریشه‌ای شمارنده‌های آمار، قیف لایتنر و سررسید امروز (`LearningDao`):**
  - حذف شرط اشتباه `AND (:stage = 'LEARNED' OR ls.lastReviewedDay IS NOT NULL)` که باعث می‌شد تمام ۶,۴۱۲ واژه اولیه در شمارنده‌های مراحل روزانه، هفتگی و تعداد کل واژگان (`totalWords`) صفر شمرده شوند.
  - اصلاح شمارنده سررسید امروز (`getDueCountFlow`) جهت هماهنگی ۱۰۰٪ با صف واقعی مرور (`getFilteredCandidateConceptIds`).
- **اصلاح اساسی و توسعه موتور فیلتر و جستجوی کتابخانه واژگان (`Library`):**
  - انتقال فیلترهای دسته‌بندی و مراحل لایتنر به کوئری‌های سطح پایگاه داده SQLite با لیمیت بالای ۳۰۰ مدخل (به جای فیلتر روی ۸۰ کلمه محدود در حافظه).
  - هماهنگی کامل فیلتر مرحله لایتنر با جهت زبانی انتخابی کاربر (`appLanguageDirection`).
- **تثبیت ایمنی بانک داده و حذف ریسک بازنویسی ناخواسته Seed اولیه:**
  - اصلاح شرط `shouldImportSeed()` جهت اجرا صرفاً در زمان خالی بودن قطعی پایگاه داده (`count == 0`) تا حذف واژگان توسط کاربر باعث رونویسی مجدد داده‌ها نشود.
- **افزودن گزینه سیاست «مدخل مستقل (KEEP_SEPARATE)» در صفحه ورود متنی واژگان.**
- **به‌روزرسانی آیکن اصلی و تطبیقی برنامه (Adaptive Launcher Icon):**
  - تنظیم آیکن اختصاصی جدید در لایه‌های `ic_launcher_foreground.xml` و `ic_launcher_background.xml`.
  - بازتولید و جایگزینی فایل‌های رستر در تمامی رزولوشن‌ها (`mdpi`, `hdpi`, `xhdpi`, `xxhdpi`, `xxxhdpi`) و ایجاد آیکن گرد اختصاصی (`ic_launcher_round.png`).
- **اصلاح اساسی موتور تلفظ صوتی (TTS Engine):**
  - تشخیص و تنظیم زبان پویا بر اساس کد زبان متن ورودی (عدم ارسال کد `es` برای متون فارسی).
  - اصلاح فراخوانی تلفظ در حالت‌های معکوس فلش‌کارت و آزمون تستی.
- **حذف کدهای مرده و تکرارهای الگوریتمی:**
  - یکپارچه‌سازی توابع تشابه لوانشتاین و انتخاب گزینه‌های انحرافی در `QuizDistractorScorer` و حذف کپی‌های تکراری در `ReviewRepository`.
  - تجمیع و استانداردسازی مؤلفه‌های تکراری صفحه اصلی (`HomeScreen`).
  - اصلاح لینک مخزن و توضیحات فنی در صفحه درباره ما (`AboutScreen`).
- **ارتقای شماره نسخه به `versionCode = 11` و `versionName = "1.4.3"`**.

---

### [نسخه ۱.۴.۲] - ۲۰۲۶-۱۰-۰۷

### خروجی اکسل واژگان همراه دسته‌بندی، خروجی اکسل پیشرفت با روزهای رگبار متوالی و حجم مرور روزانه، و انتخاب و ایجاد دسته‌بندی در ورود متنی گروهی
- **افزوده شدن خروجی اکسل کامل واژگان و دسته‌بندی‌ها (Excel / CSV Vocabulary Export):**
  - تعبیه گزینه اختصاصی خروجی اکسل واژگان در بخش پشتیبان‌گیری با کدگذاری استاندارد **UTF-8 BOM (`\uFEFF`)** جهت جلوگیری از هرگونه بهم‌ریختگی حروف فارسی و اسپانیایی در مایکروسافت اکسل و Google Sheets.
  - درج ستون‌های کامل شامل: ردیف، واژه یا عبارت اسپانیایی، کلیه ترجمه‌های فارسی، **دسته‌بندی موضوعی کلمه**، مرحله جعبه لایتنر، سطح دشواری، یادداشت و شناسه واژه.
- **افزوده شدن خروجی اکسل سوابق پیشرفت، رگبار متوالی و حجم مرور روزانه (Excel / CSV Progress & Streak Export):**
  - استخراج خودکار و برجسته **روزهای رگبار متوالی (Streak)** در صدر فایل گزارش.
  - استخراج **آمار تحلیلی حجم مرور تمرین‌های روزانه** (شامل تاریخ روز، روز هفته به فارسی، حجم کل مرورها، تعداد پاسخ‌های درست، نادرست و درصد موفقیت روزانه تا ۳۶۵ روز اخیر).
  - درج خلاصه آماری کل جلسات، واژگان تثبیت‌شده و تفکیک سطوح لایتنر و دشواری، به همراه تاریخچه ۲۰۰ تمرین آخر.
- **انتخاب و ایجاد دسته‌بندی موضوعی در ورود متنی گروهی واژگان (`ImportScreen`):**
  - امکان انتخاب دسته‌بندی هم در فرم ورودی متن قبل از پردازش و هم در صفحه پیش‌نمایش واژگان استخراج‌شده.
  - افزوده شدن دکمه و دیالوگ سریع «+ ایجاد دسته‌بندی جدید» در منوی کشویی جهت تعریف آنی دسته‌بندی تازه بدون خروج از صفحه.
  - نمایش نشان دسته‌بندی انتخابی در کارت‌های پیش‌نمایش واژگان استخراج‌شده.
  - افزودن دکمه «ویرایش مجدد متن» در پیش‌نمایش جهت اصلاح متن ورودی بدون از دست رفتن دسته‌بندی انتخابی.
- **تفکیک شفاف خروجی‌های تحلیلی اکسل و پشتیبان‌های سیستمی JSON در صفحه بکاپ (`BackupScreen`):**
  - تفکیک گزینه‌های صادرات به دو دسته: خروجی‌های اکسل سازگار با اکسل و شیت‌ها، و پشتیبان‌های سیستمی کامل Schema v2.
  - پشتیبانی دوگانه از پکیج سند اندروید با MIME type متناسب (`text/csv` برای اکسل و `application/json` برای جیسون).
- **ارتقای شماره نسخه به `versionCode = 10` و `versionName = "1.4.2"`**.

---

### [نسخه ۱.۴.۱] - ۲۰۲۶-۱۰-۰۶

### تثبیت نهایی امضای دوگانه V1+V2 جهت نصب و آپدیت پایدار روی تمام دستگاه‌ها، ناوبری کامل کوییز و نمایش پویای نسخه
- **تضمین ۱۰۰٪ نصب و ارتقای مستقیم APK روی نسخه‌های پیشین بدون نیاز به حذف برنامه:**
  - فعال‌سازی صریح امضای استاندارد دوگانه JAR (V1) و APK Signature Scheme v2 به همراه کلید مشترک `debug.keystore` در تمامی پروفایل‌های بیلد (`v1SigningEnabled = true` و `v2SigningEnabled = true`).
  - افزایش صعودی شماره ساخت به `versionCode = 9` و `versionName = "1.4.1"`.
- **دریافت و نمایش بلادرنگ نسخه و کد ساخت در صفحه درباره ما (`AboutScreen`):**
  - اتصال صفحه درباره ما به `PackageManager` در زمان اجرا جهت نمایش دقیق نسخه و کد ساخت نصب‌شده روی دستگاه کاربر.
- **فعال‌سازی کامل و آزمایش‌شده مرور سؤال‌های پیشین در آزمون تستی (`QuizScreen`):**
  - امکان بازگشت به سؤال‌های قبلی با دکمه «قبلی» در پایین صفحه و لمس مستقیم شماره سؤالات در نوار افقی بالای آزمون.
  - نمایش گزینه‌های انتخاب‌شده و بازخورد درستی/نادرستی برای سؤالات پاسخ داده شده.
- **بارگذاری کامل و یکپارچه بانک واژگان (۶,۴۱۲ واژه در ۱۰ دسته‌بندی):**
  - بارگذاری ۶,۴۱۲ واژه کامل همراه با ۱۰ دسته‌بندی استاندارد موضوعی در دیتابیس Room بدون تداخل با پیشرفت لایتنر کاربر.
- **به‌روزرسانی جامع مستندات README و لاگ تغییرات.**

---

### [نسخه ۱.۴.۰] - ۲۰۲۶-۱۰-۰۶

### ارتقای جامع بانک واژگان به ۶,۴۱۲ لغت، مهاجرت امن دیتابیس، رفع ریشه‌ای مشکل آپدیت نصبی و قابلیت‌های نوین آزمون و ورود متنی
- **حل کامل و ریشه‌ای مشکل نصب آپدیت برنامه (Clean Update & Migration):**
  - افزایش `versionCode = 8` و `versionName = "1.4.0"` جهت تضمین شناسایی نسخه جدید توسط پکیج اینستالر اندروید و امکان نصب مستقیم روی نسخه‌های پیشین بدون نیاز به حذف برنامه.
  - پیاده‌سازی مایگریشن سازگار با تمامی نسخه‌های SQLite اندروید (`MIGRATION_1_2`) با بازسازی امن جدول بدون ستون تلفظ قدیمی، جهت جلوگیری از کرش هنگام آپدیت پایگاه‌داده روی اندرویدهای مختلف.
- **بارگذاری کامل و یکپارچه بانک واژگان (۶,۴۱۲ واژه در ۱۰ دسته‌بندی):**
  - همگام‌سازی فایل `vocabulary_seed.json` با ۶,۴۱۲ واژه کامل و ۱۰ دسته‌بندی موضوعی استاندارد.
  - پیاده‌سازی متد همگام‌سازی تدریجی `shouldImportSeed` برای تکمیل خودکار واژگان جدید در دستگاه کاربر بدون از دست رفتن پیشرفت یادگیری و جعبه لایتنر.
- **امکان مشاهده و مرور سؤال‌های قبلی در آزمون تستی (`QuizScreen`):**
  - افزودن دکمه‌های ناوبری قبلی/بعدی و مدیریت کامل وضعیت پاسخ‌های انتخابی کاربر در حین آزمون.
- **انتخاب دسته‌بندی در ورود متنی گروهی واژگان (`ImportScreen`):**
  - افزودن `ExposedCategoryDropdown` به بخش ورود متنی تا بتوان واژگان وارد شده را به دسته‌بندی دلخواه منتسب کرد.
- **حذف فیلد دستی تلفظ و اتکای ۱۰۰٪ به موتور بومی صوتی (TTS):**
  - پاکسازی کامل فیلد تلفظ دستی از پایگاه‌داده، مدل‌ها، صفحه افزودن و ویرایش لغات و صفحه جزئیات کلمه.
- **متمرکزسازی جهت زبان در تنظیمات و حذف گزینه‌های تکراری:**
  - انتقال سوئیچ جهت زبان به صفحه تنظیمات و اعمال سراسری بر آمار، پیشرفت و جهت کارت‌ها، به همراه حذف نمایش تکراری دسته‌بندی از تنظیمات.

---

### [نسخه ۱.۳.۱] - ۲۰۲۶-۱۰-۰۶

### بازبینی جامع کدها، رفع نقایص ناوبری و فیلتر سختی و یکپارچه‌سازی رابط کاربری
- **رفع مشکل فیلتر دشواری در ناوبری به صفحه مرور (`ReviewSetupScreen`):**
  - در نسخه‌های پیشین، کلیک روی شمارنده‌های سطح سختی (آسان، متوسط، سخت، خیلی سخت) در صفحه اصلی نادیده گرفته می‌شد (`_`) و صفحه تنظیم مرور بدون فیلتر باز می‌شد. اکنون پارامتر `initialDifficulties` به `Screen.ReviewSetup` و `ReviewSetupScreen` افزوده شد تا با لمس هر سطح سختی در صفحه اصلی، مستقیماً همان سطح برای مرور انتخاب شود.
- **تکمیل دکمه راهنما (Help) در تمام پوسته‌ها:**
  - دکمه راهنما در هدر پوسته‌های Gemini و GTP به دکمه‌های کنترلی بالا اضافه گردید و پارامتر مربوطه در کل چیدمان‌های داشبورد یکپارچه شد.
- **به‌روزرسانی تمامی آیکون‌های منسوخ‌شده به نسخه‌های مدرن `AutoMirrored`:**
  - جایگزینی کامل آیکون‌های متقارن افقی (جهت‌های راست‌به‌چپ/چپ‌به‌راست) با استاندارد روز متریال ۳.
- **پاس شدن ۱۰۰٪ کلیه تست‌های واحد در بیلد سرور.**
- **افزایش شماره نسخه به `versionCode = 7` و `versionName = "1.3.1"`**.

---

### [نسخه ۱.۳.۰] - ۲۰۲۶-۱۰-۰۵

### افزوده شدن پوسته‌های Claude و Googoli، بهینه‌سازی دکمه‌ها، پرچم زبان‌ها و نمودار پیشرفته حجم مرور
- **معرفی تم جدید و شاداب Googoli (گوگولی - `googoli`):**
  - طراحی دلنشین، شاداب، بازی‌وار (Gamified) و پاستلی با الهام از کارت‌های لطیف و حباب‌های یادگیری بازی‌گونه.
  - پالت رنگی گرم صورتی پاستلی (`Bubblegum Pink - #FF5E7E`)، سبز نعنایی (`Mint - #38B2AC`)، هلویی و بنفش یاسی.
  - هندسه حباب‌گون با گوشه‌های نرم و ارگانیک (`20.dp` تا `36.dp`) و گرادیان آبنباتی در کارت‌ها و دکمه‌ها.
  - چیدمان داشبورد خلوت و متمرکز با حباب‌های مراحل تثبیت واژه‌ها (🌸 روزانه، 🌼 هفتگی، 🌺 ماهانه، 🏆 تثبیت‌شده) و کارت تمرکز مرور.
  - ایجاد سند جامع مستندات در `docs/THEME_GOOGOLI.md`.
- **معرفی تم رسمی Claude (`claude`):**
  - طراحی مینیمال، متین، آکادمیک و سرمقاله‌ای با الهام از اصول طراحی انسان‌محور و زیبایی‌شناسی کلاد.
  - پالت رنگی گرم سفالی (`Terracotta - #C15F3D / #E08466`) و سبز مریم‌گلی (`Sage Green - #4A7C59 / #7CB88F`).
  - چیدمان بسیار خلوت، ارگونومیک و بدون داده‌های تکراری در داشبورد.
- **منوی بازشونده (Dropdown) در تنظیمات و دکمه فشرده تم تیره/روشن:**
  - جایگزینی لیست کارت‌های طولانی تم با یک منوی کشویی مدرن، کم‌حجم و زیبا.
  - تعبیه کلید آیکونی تغییر حالت شب/روز مستقیماً در کنار منوی پوسته بدون توضیحات اضافی و اضافه.
  - حذف گزینه‌های زاید از صفحه تنظیمات جهت تمرکز و یکدستی.
- **بهینه‌سازی ابعاد و استایل دکمه‌ها در سراسر برنامه:**
  - تعدیل ارتفاع و اندازه دکمه‌های بزرگ به ابعاد استاندارد و ارگونومیک (۴۶ تا ۴۸ دی‌پی) با گوشه‌های متناسب و خوانایی بالا.
- **نمودار پیشرفته حجم مرور (`DailyReviewChart`):**
  - افزودن سوئیچ بین حالت **هفتگی (۷ روز اخیر)** و **ماهانه (۳۰ روز اخیر)**.
  - افزودن **محور Y و خطوط راهنمای شمارش تعداد واژگان** (۰، مقادیر میانی و حداکثر) به همراه برچسب‌های واضح عددی.
  - نمایش نام **روزهای هفته به زبان فارسی** (شنبه، یکشنبه، دوشنبه، سه‌شنبه، چهارشنبه، پنج‌شنبه، جمعه) به جای تاریخ در نمای هفتگی.
- **نمایش پرچم کشور در کتابخانه واژگان (`LibraryScreen`):**
  - درج پرچم زبان مبدا (🇪🇸 اسپانیایی) در کنار کلمات و عبارات، و پرچم زبان مقصد (🇮🇷 فارسی) در کنار ترجمه‌ها جهت اسکن بصری سریع.
- **مرتب‌سازی و رفع شلختگی صفحه مرور (`ReviewSetupScreen`):**
  - دسته‌بندی منسجم در ۳ بخش خلوت و ساختاریافته: «حالت و جهت تمرین»، «منبع واژگان و دسته‌بندی» و «فیلتر سطح دشواری و سقف کارت‌ها».
  - نوار شروع مدرن با شمارنده زنده کلمات آماده مرور و دکمه متناسب شروع.

---

## [نسخه ۱.۲.۳] - ۲۰۲۶-۱۰-۰۵

### اصلاحات رابط کاربری، واقعی‌سازی دستاوردها و نمایش کامل ترجمه‌ها (UI Fixes, Real Achievements & Complete Translations)
- **اصلاح چیدمان و چیدمان بصری کارت لغات در کتابخانه (`LibraryScreen`):**
  - رفع مشکل بهم‌ریختگی و فشرده شدن عمودی نشان‌های وضعیت (`StageBadge` و `DifficultyBadge`) در عبارات طولانی با تخصیص وزن متناسب به متن کلمه و جلوگیری از شکستن متنی نشان‌ها (`maxLines = 1, softWrap = false`).
- **واقعی‌سازی فرمول محاسبه و آنلاک دستاوردهای یادگیری (`ProgressScreen`):**
  - اصلاح محاسبه فرمول دستاوردها (`FIRST_TEN_WORDS` و `VOCABULARY_BUILDER`) تا بر اساس لغات واقعی تمرین‌شده کاربر (`practicedCount`) محاسبه شوند، نه تعداد کل واژگان پایگاه‌داده اولیه. بدین ترتیب در نصب تازه و عدم تمرین لغات، تمامی نشان‌ها به‌طور صحیح در حالت قفل قرار دارند.
- **پیش‌فرض قرار دادن حالت مرور روی «تصادفی» (`ReviewType.RANDOM`):**
  - تغییر حالت پیش‌فرض مرور در `ReviewSetupScreen` و `MainViewModel` به مرور تصادفی (`RANDOM`) به جای مرور روزانه.
- **نمایش جامع کلیه ترجمه‌های یک کلمه در گزینه درست آزمون و فلش‌کارت:**
  - اضافه شدن متد `getContentsForConcepts` به `ConceptDao` و ارتقای لایه `ReviewRepository` تا در تمام جلسات آزمون کوییز و مرور فلش‌کارت، کلیه معانی فارسی یک کلمه با «، » ترکیب شده و در یک گزینه واحد به کاربر نمایش داده شوند.
- **ارتقای شماره نسخه به `versionCode = 5` و `versionName = "1.2.3"`**.

---

## [نسخه ۱.۲.۲] - ۲۰۲۶-۱۰-۰۵

### بهینه‌سازی بازیابی فایل‌های سنگین و جلوگیری از هنگ برنامه (Restore Optimization & Large File Handling)
- **حل کامل مشکل هنگ و قفل شدن برنامه هنگام بازگردانی فایل‌های پشتیبان سنگین (`progress.json` / FlashLearn):**
  - **ریشه‌یابی:** علت اصلی هنگ برنامه‌ هنگام انتخاب فایل `progress.json` (با حجم بیش از ۲.۶ مگابایت)، بارگذاری و قرار دادن مستقیم چند میلیون کاراکتر JSON در کامپوننت `OutlinedTextField` فریم‌ورک Compose بود که محاسبه چیدمان و اندازه‌گیری فونت متن روی نخ اصلی UI را قفل می‌کرد.
  - **بهینه‌سازی رابط کاربری (`BackupScreen`):** تفکیک کامل مدیریت فایل‌های بارگذاری‌شده از کادر متنی. در صورت انتخاب فایل از طریق File Picker، فایل به صورت کاملاً بهینه در حافظه خوانده شده و یک کارت شیک «اطلاعات فایل بارگذاری‌شده» به همراه حجم و وضعیت آمادگی بازیابی نمایش داده می‌شود، بدون قرار دادن کاراکترهای سنگین در TextField Compose.
  - **پشتیبانی کلیپ‌بورد هوشمند:** در صورت چسباندن متن‌های بزرگتر از ۵۰,۰۰۰ کاراکتر از کلیپ‌بورد، سیستم به صورت خودکار آن را به عنوان فایل در حافظه شناسایی کرده و از سنگین شدن کادر متنی جلوگیری می‌کند.
  - **افزایش شماره نسخه به `versionCode = 4` و `versionName = "1.2.2"`**.

## [نسخه ۱.۲.۱] - ۲۰۲۶-۱۰-۰۵

### اصلاحات و ارتقای پایداری (Stability & Versioning)
- **افزایش شماره نسخه به `versionCode = 3` و `versionName = "1.2.1"`:**
  - تضمین ارتقای مستقیم و بدون خطای Package Installer در اندروید برای نسخه‌های بعدی به همراه تثبیت کلید امضای یکتای `debug.keystore`.

## [نسخه ۱.۲.۰] - ۲۰۲۶-۱۰-۰۵

### اصلاحات منطقی و ارتقای معماری (Deep Correctness & Architecture)
- **بهینه‌سازی خیره‌کننده سرعت بارگذاری آزمون (Ultra-Fast Precomputed Quiz Generation):**
  - حل مشکل تاخیر طولانی هنگام ایجاد آزمون‌های با تعداد بالا (مثلاً ۱۰۰ تایی) با کاهش زمان تولید از چند دقیقه به کمتر از ۳۰ میلی‌ثانیه (بیش از ۱۰۰ برابر افزایش سرعت).
  - پیاده‌سازی ساختار داده `PrecomputedSemantic` جهت پیش‌محاسبه نرمال‌سازی‌ها، قطعات مترادف، توکن‌ها و ریشه‌یابی تنها یک‌بار برای کل استخر لغات، و انجام مقایسه‌ها بر پایه اشتراک مجموعه‌ها در حافظه بدون اجرای مکرر عبارات باقاعده (Regex) و لوپ‌های سنگین رشته‌ای.
  - نمونه‌برداری هوشمند کاندیداها و اجرای محاسبات در نخ پس‌زمینه `Dispatchers.Default` به همراه حفظ ۱۰۰٪ دقت در فیلتر کردن گزینه‌های تکراری و هم‌معنی.
- **ثابت‌سازی دکمه «سؤال بعدی» و اسکرول خودکار سوالات طولانی در آزمون (Pinned Action Bar & Adaptive Scroll):**
  - حل مشکل پنهان شدن یا بریده شدن دکمه «سؤال بعدی» در عبارات و گزینه‌های چندخطی طولانی (مانند جملات بلند اسپانیایی).
  - قرارگیری دکمه «سؤال بعدی» در یک نوار ثابت پایین صفحه (Pinned Footer) به طوری که همواره ۱۰۰٪ در دید کاربر قرار دارد.
  - اسکرول‌پذیر شدن بخش صورت سؤال و گزینه‌ها (`verticalScroll`) به همراه تایپوگرافی تطبیقی بر اساس طول متن برای جلوگیری از اشغال فضای اضافی.
- **افزودن گزینه «۱ بار» به تنظیمات آستانه تغییر سختی (Immediate Difficulty Shift):**
  - اضافه شدن دکمه «۱ بار» به صفحه تنظیمات برای اعمال تغییر آنی سطح سختی واژگان بلافاصله پس از یک پاسخ درست (کاهش سختی) یا یک پاسخ غلط (افزایش سختی).
  - پشتیبانی از طیف کامل ۱ تا ۵ بار پاسخ متوالی (`listOf(1, 2, 3, 4, 5)`).
- **حل جامع و ریشه‌ای مشکل گزینه‌های درست تکراری در آزمون (Advanced Synonym Collision Prevention):**
  - ریشه‌یابی و رفع کامل باگ گزینه‌های هم‌معنی و تکراری (نظیر گزینه‌های جابه‌جا شده «نیمه‌وقت، پاره‌وقت» و «پاره‌وقت، نیمه‌وقت» در واژه `Media jornada`، گزینه «آرام باش (برای مؤنث)» در واژه `¡Relájate!`، گزینه‌های زیرمجموعه در `Llevo unos días fatal`، و «چه فاجعه و وحشتی!» در `¡Qué barbaridad!`).
  - ارتقای موتور `QuizDistractorScorer` با ریشه‌یابی هوشمند پسوندهای اسمی/صفتی زبان فارسی (`stemPersian` برای پسوندهای «ـی»، «ـه‌ای»، «ها» و ...) بدون دستکاری پیشوندهای فعلی و زمان‌های دستوری.
  - تفکیک قطعات مترادف با `extractSegments` و تطبیق مجموعه‌ها بدون وابستگی به ترتیب قرارگیری کلمات.
  - بررسی اشتراک معانی در سطح استخر گزینه‌ها، انتخاب گزینه‌های انحرافی و ارزیابی پاسخ کلیک کاربر در `QuizScreen` و `MainViewModel`.
- **حذف کامل قابلیت Favorite از پایگاه‌داده و واسط کاربری:**
  - حذف فیلد `favorite` و ایندکس‌های آن از موجودیت `ConceptEntity` و مدل دامنه `Concept` و `ReviewCard`.
  - پاکسازی کوئری‌های مربوطه از `ConceptDao` و متدهای `VocabularyRepository` و `MainViewModel`.
  - حذف آیکون‌های قلب / ستاره از کتابخانه واژگان (`LibraryScreen`) و صفحه جزئیات واژه (`WordDetailScreen`).
- **افزودن امکان بارگذاری فایل در بازیابی پشتیبان (File Picker for Restore):**
  - تعبیه دکمه اختصاصی انتخاب فایل پشتیبان (JSON) از حافظه گوشی با استفاده از `ActivityResultContracts.GetContent` جهت سهولت در بازیابی بدون نیاز به کپی‌پیست دستی.
- **امکان تعیین مسیر و نام فایل هنگام ذخیره پشتیبان (SAF CreateDocument):**
  - اتصال عملیات صدور فایل پشتیبان به `ActivityResultContracts.CreateDocument` برای باز شدن پنجره استاندارد اندروید و انتخاب پوشه مقصد (مانند پوشه Downloads یا Drive) توسط خود کاربر.
- **نمایش جامع تمام معانی و ترجمه‌های واژه در گزینه آزمون کوییز:**
  - اصلاح فرآیند ساخت گزینه‌های آزمون در `ReviewRepository` تا کلیه ترجمه‌های هدف یک مفهوم به همراه ویرگول فارسی («، ») در یک گزینه واحد نمایش داده شوند.
- **تضمین پایداری نصب و ارتقای نسخه‌های بعدی روی نسخه فعلی (Seamless APK Upgrades):**
  - تنظیم صریح کلید امضای مشترک برای تمامی بیلدها در `build.gradle.kts` و افزایش شماره ساخت (`versionCode = 2`, `versionName = "1.2.0"`).
- **تنظیمات آستانه تغییر سطح دشواری (Configurable Difficulty Threshold):**
  - اضافه شدن تنظیمات تعداد پاسخ‌های متوالی (۲ بار، ۳ بار پیش‌فرض، ۴ بار، ۵ بار) جهت ارتقا یا تنزل سطح سختی واژگان در صفحه تنظیمات.
  - اتصال این پارامتر به موتور `DifficultyCalculator` و اعمال آن در زمان ثبت پاسخ‌های مرور فلش‌کارت و کوییز.
- **نمایش اختیاری دسته‌بندی در مرور و آزمون (Optional Category in Review):**
  - حذف نمایش اجباری دسته‌بندی در کارت سوال کوییز و فلش‌کارت و تبدیل آن به یک گزینه اختیاری در تنظیمات برنامه (به صورت پیش‌فرض خاموش جهت جلوگیری از افشای سرنخ‌های ساختاری کلمات).
- **افزودن دکمه راهنما و نمایش یادداشت در صفحه آزمون کوییز (Quiz Note & Help Dialog):**
  - تعبیه دکمه راهنما (`HelpOutline`) در هدر کارت سوال کوییز.
  - نمایش دیالوگ اختصاصی حاوی متن واژه، یادداشت‌های ساختاری و گرامری، و دسته‌بندی موضوعی به صورت راهنمای درخواستی برای کاربر.
- **رفع خطای گزینه‌های مشابه هم‌معنی در کوییز (Semantic Distractor Collision Prevention):**
  - حل کامل باگ تولید گزینه‌های شبه‌مترادف یا یکسان در آزمون (مشابه مورد گزارش‌شده در سوال `usted durmió` که همزمان «شما خوابیدید»، «شما (جمع) خوابیدید» و «شماها خوابیدید» را در گزینه‌ها قرار می‌داد و یکی را درست و دیگری را غلط اعلام می‌کرد).
  - پیاده‌سازی متد `QuizDistractorScorer.areSemanticallyColliding` جهت حذف برچسب‌های توضیحی داخل پرانتز مثل `(جمع)`، `(مفرد)` و یکسان‌سازی فرم‌های محاوره‌ای ضمایر فارسی (مانند «شماها» $\to$ «شما»).
  - تضمین عدم انتخاب گزینه‌های هم‌پوشان با پاسخ صحیح در استخر کاندیداها و عدم وجود دو گزینه هم‌ریشه در میان ۴ گزینه آزمون.
  - ایجاد لایه محافظ دوطرفه در `QuizScreen` و `MainViewModel` جهت جلوگیری از نمره‌دهی ناعادلانه در موارد برابری هسته معنایی.
- **فعال‌سازی کامل و جامع موتور دستاوردها (Achievement Engine):**
  - پیاده‌سازی فعال‌سازهای واقعی (Real Triggers) و شمارش پیشرفت برای تمامی ۸ دستاورد تعریف‌شده سیستم:
    1. `FIRST_TEN_WORDS`: یادگیری و تمرین ۱۰ واژه اول.
    2. `VOCABULARY_BUILDER`: تمرین و مرور حداقل ۵۰ واژه فعال.
    3. `STREAK_3_DAYS`, `STREAK_7_DAYS`, `STREAK_30_DAYS`: تداوم مرور در ۳، ۷ و ۳۰ روز متوالی.
    4. `HARD_MASTER`: تسلط بر ۵ واژه با پیشینه سختی حداکثری (`VERY_HARD`).
    5. `LONG_TERM_MEMORY`: تثبیت حداقل ۲۰ واژه در مرحله حافظه بلندمدت (`LEARNED`).
    6. `QUIZ_ACE`: کسب نمره ۱۰۰٪ در آزمون‌های ۵ سؤالی و بالاتر.
- **تراکنش‌های اتمیک در لایه داده واژگان (Atomic Transactions in Vocabulary):**
  - محصور شدن کلیه متدهای تغییر داده (`addWord`, `updateWord`, `deleteWord`, `importParsedEntries`) درون بلوک‌های `database.withTransaction { ... }` جهت تضمین صددرصدی عدم بروز خطای ناهمگونی یا ذخیره ناقص در دیتابیس.
- **تکمیل بازیابی دقیق نشست‌ها در بکاپ (Full Session Round-Trip):**
  - اضافه شدن جدول `review_session_items` به پکیج پشتیبان Schema v2.
  - اصلاح ذخیره و بازیابی موقعیت واقعی کارت جاری در نشست (`currentPosition`) به جای مقداردهی اجباری با انتهای نشست.
- **تطبیق و انسجام ریاضی در آمارهای داشبورد:**
  - الحاق صریح شرط واژگان فعال (`c.active = 1`) به کوئری‌های `getCountByStageFlow` و `getCountByDifficultyFlow` جهت برابری قطعی مجموع مراحل لایتنر و سطوح سختی با کل کلمات فعال.
- **حل خطای بیلد گیت‌هاب اکشنز (Materialize Debug Keystore):**
  - ارتقای خودکار گردش‌کار `.github/workflows/android-ci.yml` جهت تولید خودکار `debug.keystore` با ابزار استاندارد `keytool` در صورت نبود فایل امضا در مخزن گیت.

### تست‌های خودکار جدید (New Test Suites)
- **تست نمره‌دهی گزینه‌های انحرافی کوییز (`QuizDistractorScoringTest`):** اثبات رفتار الگوریتم در تولید گزینه‌های انحرافی برای سطوح EASY، MEDIUM و HARD بر اساس شباهت لونشتاین و دسته‌بندی.
- **تست منطق صف مرور و قفل هم‌روز (`ReviewQueueLogicTest`):** آزمون شروط قفل ۲۴ ساعته کارت‌های مرور شده و رفتار سررسید مراحل چهارگانه لایتنر.
- **تست موتور دستاوردها (`AchievementEngineLogicTest`):** صحت‌سنجی ریاضی رسیدن به آستانه‌ها و باز شدن نشان‌های ۸ گانه.

---

## [نسخه ۱.۱.۰] - ۲۰۲۶-۱۰-۰۵

### اصلاحات منطقی و پایداری (Bug Fixes & Correctness)
- **قفل مرور در همان روز (Same-Day Review Lock):** کارت‌هایی که در طول روز جاری مرور شده‌اند به درستی قفل می‌شوند و از ورود مکرر آن‌ها به صف مرور روزانه ممانعت به عمل می‌آید.
- **اصلاح محاسبه Streak:** رفع خطای استفاده از تعداد کل روزهای تاریخچه به جای روزهای متوالی؛ سیستم رگبار اکنون دقیقاً زنجیره روزهای متوالی بدون انقطاع را پایش می‌کند.
- **تولید هوشمند کوییز (Quiz Engine):** پیاده‌سازی کامل سطوح دشواری کوییز (`EASY`, `MEDIUM`, `HARD`) همراه با شباهت‌سنجی متنی لوانشتاین، توکنایزیشن، تطابق دسته‌بندی و فاصله سختی واژگان.
- **بکاپ و ریستور پیشرفته (Schema v2):** پشتیبانی کامل از استخراج و بازیابی جداول مراحل لایتنر، سطوح دشواری، تاریخچه مرورها، جلسات و دستاوردها به همراه تراکنش‌های اتمیک Room Database (`withTransaction`).
- **حفظ متادیتای پارسر:** ثبت تجزیه ساختاری اجزای کلمه، روابط معنایی/مترادف و اشکال گرامری در توضیحات واژه هنگام ورود دسته‌جمعی.
- **حذف فایل تکراری سند:** پاک‌سازی فایل تکراری `Yadin-Specification1-1.md` از ریشه مخزن و نگهداری نسخه واحد در پوشه `docs/`.

### پالایش رابط کاربری و چینش اختصاصی تم‌ها (UI & Theme Architecture)
- **تثبیت دو تم رسمی (GTP و Gemini):** کلیه تم‌های متفرقه حذف و تنها دو تم استاندارد `gtp` و `gemini` حفظ شدند.
- **چینش وابسته به تم (Theme-Bound Layouts):**
  - **تم GTP:** داشبورد متراکم، پرجزئیات و جامع نئونی به طور کامل بدون تغییر حفظ شد.
  - **تم Gemini:** بهینه‌سازی و خلوت‌سازی کامل؛ حذف کاشی‌های تکراری که در نوار پایین (Bottom Bar) وجود دارند، تمرکز صددرصدی صفحه اصلی بر مرور روزانه، نمایش یکپارچه مراحل لایتنر و کارت‌های سریع ایجاد/ورود واژه.
- **تضمین و ارتقای نوار پایین (Bottom Navigation):** هماهنگی کامل نوار ناوبری اصلی با هر دو تم.

### تست‌ها و زیرساخت (Testing & CI/CD)
- **اضافه شدن Unit Tests جامع:** نگارش تست‌های خودکار برای مراحل چهارگانه لایتنر، محاسبه‌گر دشواری، پایش روزهای متوالی (Streak) و پارسر متون.
- **پشتیبانی از گیت‌هاب و بیلد خودکار:** اضافه شدن اسکریپت‌های کامل `gradlew` و پکیج Wrapper و ایجاد ورک‌فلو `android-ci.yml` جهت اجرای تست‌ها و ساخت خودکار فایل APK در GitHub Actions.

---

## [نسخه ۱.۰.۰] - ۲۰۲۶-۱۰-۰۴

### نسخه اولیه (Initial Release)
- پیاده‌سازی هسته معماری Jetpack Compose با Material 3 و تم‌های اختصاصی (GTP Cyber, Modern Minimal, Grok Luxury, Claud Editorial).
- پیاده‌سازی دیتابیس Room با پشتیبانی از جداول واژگان، معانی چندگانه، دسته‌بندی‌ها، مراحل لایتنر و دشواری در دو جهت (معمولی و معکوس).
- امکان مرور فلش‌کارت و کوییز چهارگزینه‌ای.
- فیلترهای پیشرفته صف مرور در ۷ شاخص.
- نمودار فعالیت روزانه و هفتگی بر پایه Canvas.
- صفحه درباره ما، راهنما، کتابخانه واژگان و ایجاد/ویرایش واژه‌ها.

<details>
<summary>اختلاف‌های تاریخی در جدول قدیمی نسخه‌ها</summary>

از ۷۶ ردیف [جدول اولیه](https://github.com/manidigit/Yadin-Server/blob/772934fdcc3b8dde8be0cfed8a5e395918aeb690/README-Yadin.md)، ۶۹ ردیف با همان نام نسخه و تاریخ در تاریخچه آمده‌اند. پنج مورد نخست زیر با شماره‌گذاری یا تاریخ ثبت‌شده برای همان ساخت‌ها اختلاف دارند. تاریخ نسخه‌های ۱.۶.۰ و ۱.۵.۰ نیز در متن اصلی ۸ اکتبر است. این ردیف‌ها نقل سوابق قبلی هستند و مبنای تشخیص نسخهٔ APK نیستند.

**۳.۱.۰** · ساخت ۱۲۶ · ۲۰۲۶-۱۲-۰۸

**حذف دکمه تکراری «کلمات مهم» در مودال جزئیات واژه، پالایش جامع نقش‌های دستوری و غنی‌سازی کامل گراف روابط واژگان (`13307_v3.1.0` / `rev 126`) و همگام‌سازی کامل روابط در وب:** ۱. **رفع تکرار در مودال جزئیات (`web/js/ui/views.js`):** حذف دکمه ستاره تکراری بالای مودال کنار دکمه تلفظ و نگهداشتن یک کنترل یکتا در کارت مخزن کلمات مهم به همراه فیلد یادداشت؛ ۲. **پالایش عمیق نقش دستوری و روابط در بذر (`scripts/enrich_seed_relations.mjs`):** تشخیص دقیق صفت‌ها، قیدها و اصطلاحات از جمله ورودی‌های اسلش‌دار (`cómodo / cómoda`) و ارتقای شبکه روابط از ۱۱,۱۱۹ به **۱۷,۶۵۸ پیوند فعال** پوشش‌دهنده **۱۱,۳۲۳ مفهوم** در تمام ۹ نوع پیوند (مترادف، متضاد، خانواده واژگانی/هم‌ریشه `RELATED_TO`، تشابه املایی و تفاوت اکسان `CONTRAST`، اشتقاق `DERIVED_FROM`، صرف فعل `INFLECTED_FORM`، صورت منفی `NEGATIVE_FORM`، کاربرد در عبارت `USED_IN` و مثال در جمله `EXAMPLE_OF`)؛ ۳. **همگام‌سازی خودکار روابط در وب و سرور (`web/js/core/sync.js`, `SeedImportService.php`, `VocabularyQueryService.php`, `SeedImporter.kt`):** افزودن همگام‌سازی `/api/v1/vocabulary/relations`، بازآفرینی خودکار متادیتا هنگام ارتقا به بازبینی ۱۲۶ و بررسی SHA-256 در گارد تکرار بذر. |

**۳.۰.۰** · ساخت ۱۲۵ · ۲۰۲۶-۱۲-۰۸

**افزودن مخزن اختصاصی کلمات مهم/تمرکزی (Priority Focus Pool)، گراف روابط معنایی/دستوری واژگان و متادیتای نقش دستوری و منفی در سرور، اندروید (`Room v13`) و وب (`IndexedDB v3`):** ۱. **متادیتای دستوری و روابط معنایی (`005_concept_relations_and_focus_pool.sql`, `MIGRATION_12_13`, `rev 125`):** افزودن `grammarRole` (`VERB`، `NOUN`، `ADJECTIVE`، `ADVERB`، `EXPRESSION`، `OTHER`) و نشانگر جمله/عبارت منفی `isNegative` در بذر (`13307_v3.0.0`)، سرور (`VocabularyQueryService`، `PersonalVocabularyService`، `SeedImportService`)، فرم‌های ویرایش و فیلترهای کتابخانه و تنظیم جلسه مرور؛ پشتیبانی از ۹ نوع پیوند جهت‌دار و دوطرفه (`SYNONYM`، `ANTONYM`، `USED_IN`، `INFLECTED_FORM`، `CONTRAST`، `EXAMPLE_OF`، `RELATED_TO`، `DERIVED_FROM`، `NEGATIVE_FORM`) در جدول `concept_relations`، اندپوینت `/api/v1/vocabulary/relations`، صفحه جزئیات واژه (ناوبری روی واژه مرتبط، حذف پیوند شخصی و افزودن پیوند جدید با جستجوی واژه هدف) و پشت فلش‌کارت؛ ۲. **مخزن اختصاصی کلمات مهم (Priority Focus Pool):** امکان ستاره‌دار کردن واژگان همراه با یادداشت اختیاری و اولویت (`1..5`) از کارت‌های کتابخانه، جزئیات واژه، فلش‌کارت و آزمون؛ نمایش کارت **«مخزن کلمات مهم»** در صفحه خانه با دسترسی مستقیم به کتابخانه فیلترشده و جلسه مرور اختصاصی؛ افزودن حالت **مرور آزاد کلمات مهم (`freePracticeFocus`)** برای تمرین بدون قفل هم‌روز و بدون انتظار برای سررسید `nextReviewDay`؛ ۳. **همگام‌سازی ابری و پشتیبان‌گیری نسخه ۳ (`schemaVersion = 3`):** همگام‌سازی دوطرفه موجودیت‌های `focus_concept` و `personal_relation` در `/api/v1/sync/push` و `/sync/pull` با محافظت تعارض `clientUpdatedAt` و جداسازی اکید مالکیت بین کاربران، همگام‌سازی کامل در پشتیبان JSON نسخه ۳ و افزودن ستون‌های `GrammarRole`، `IsNegative` و `Focused` در خروجی CSV وب. |

**۲.۶.۱** · ساخت ۱۲۴ · ۲۰۲۶-۱۲-۰۵

**افزودن پیشنهاد هوشمند نصب اپلیکیشن اندروید (`https://yadin.manico.es/Yadin.apk`) در نسخه وب:** ۱. تشخیص خودکار مرورگرهای گوشی و دستگاه‌های اندرویدی (`isMobileOrAndroidBrowser`) در `web/js/core/dom.js` همراه با آیکون برداری SVG اندروید و مدیریت وضعیت بستن بنر در `localStorage`؛ ۲. نمایش کارت پیشنهاد دانلود و نصب نسخه اندروید در صفحه ورود و بالای صفحه خانه هنگام باز کردن سایت با گوشی همراه با دکمه بستن دائمی؛ ۳. افزودن کارت دائمی «اپلیکیشن اندروید یادین» با دکمه دانلود مستقیم و کپی لینک در صفحه تنظیمات وب (`web/js/ui/views.js` و `web/css/app.css`). |

**۲.۶.۰** · ساخت ۱۲۳ · ۲۰۲۶-۱۱-۳۰

**پیاده‌سازی کامل ۳۱ مورد ممیزی فنی سرور، اندروید و وب (`AUD-01` تا `AUD-31`)، ۱۴ مورد زیرساخت موبایل وب (`MOB-01` تا `MOB-14`) و هم‌ترازی کامل بصری نسخه وب موبایل با `GeminiTheme` اندروید در هر ۵ صفحه اصلی:** ۱. رفع کامل چرخه بازتولید صف ۴۰ هزارتایی در اندروید با حذف `forceFullProgressEnqueue = true` از همگام‌سازی دستی، تولید شناسه‌های قطعی `deterministicSnapshotOpId`، افزایش سقف حلقه ارسال به `2000` بسته، گزارش دقیق `remainingPendingCount` (همگام‌سازی ناقص/ادامه‌دار)، قرنطینه عملیات‌های مرده در `cloud_dead_letter_ops_<userId>`، تراکنش اتمیک `replaceOutboxItemForEntity` و ایزوله‌سازی صف بر اساس حساب کاربری (`META_OUTBOX_OWNER_USER_ID` و پاک‌سازی هنگام خروج)؛ ۲. همگام‌سازی کامل دسته‌بندی‌های شخصی بین اندروید، سرور و وب (ارسال `categoryName`/`categoryNames` و ایجاد خودکار دسته‌بندی در سرور و اندروید)، حذف Echo Pull با برگرداندن `prePushCursor` از سرور، قفل خوش‌بینانه SQL (`AND version = :expected_ver`) و جلوگیری از افزایش بی‌مورد `version` در ارسال‌های تکراری؛ ۳. مقاوم‌سازی موتور همگام‌سازی وب (`YadinSyncManager` و `YadinLocalDb` نسخه ۲) شامل استور `reviewSessionItems`، ادغام عملیات‌های معلق با حفظ `baseVersion` اولیه، به‌روزرسانی $O(1)$ نسخه و شناسه کانونیکال سرور برای هر ۷ موجودیت تغییرپذیر، ادامه دانلود Snapshot بانک عمومی بدون پاک‌سازی پیش‌دستانه، همگام‌سازی غیرمخرب واژگان شخصی، قرنطینه عملیات‌های ردشده، آرشیو تعارضات و پشتیبانی کامل آفلاین از افزودن/ویرایش/حذف واژگان شخصی، تنظیمات و بازیابی بکاپ JSON؛ ۴. هم‌ترازی کامل بصری نسخه وب موبایل با `GeminiTheme` اندروید (بدون آسیب به چیدمان دسکتاپ) شامل کارت‌های حاشیه‌گرادیانی `.gemini-card` در هر ۵ پالت روشن و تاریک، ارقام فارسی تمیز بدون جداکننده، آیکون‌های برداری SVG ساخته‌شده با `createElementNS` (صفر `innerHTML` و صفر ایموجی در رابط کاربری)، نوار پایین ۵ تبه با کپسول Gemini و آیکون کلاه فارغ‌التحصیلی «مرور»، خانه ۴ستونه پاستلی با هدر برند یادین و رگبار طلایی، صفحه مرور با شمارش زنده دشواری‌های چندانتخابی و دکمه کپسولی «شروع مرور»، کتابخانه با کارت‌های مستقل واژگان و دکمه شناور `+`، صفحه پیشرفت با نمودار دایره‌ای ۳۶۰ درجه SVG و ستون‌های دوتایی با روزهای هفته فارسی و دستاوردهای ۴سطحی، و صفحه تنظیمات ۹کارته با اعمال و همگام‌سازی فوری. |

**۲.۵.۰** · ساخت ۱۲۲ · ۲۰۲۶-۱۱-۲۹

**همگام‌سازی ابری دوطرفه فوق‌سبک و ضدقطع‌شدن (`CloudSyncManager`، `SyncService.php`)، بازیابی خودکار رگبار و تاریخچه مرور، و هم‌ترازی کامل امکانات نسخه وب با اندروید:** ۱. بهینه‌سازی `/api/v1/sync/pull` در سرور برای ارسال صرفاً آخرین تغییر (`MAX(seq)`) هر موجودیت پس از `cursor` و حذف هزاران رکورد تکراری قدیمی؛ ۲. پشتیبانی سرور از شناسه‌های ترکیبی `reviewAttemptId` اندروید با تبدیل قطعی `Uuid::fromDeterministicString` و محافظت از تاریخچه مرور در برابر `ON DELETE CASCADE` با `ReviewSessionDao.upsertSessionSafe()`؛ ۳. بازیابی خودکار تاریخچه مرور و جلسات از صف و وضعیت‌های یادگیری تمرین‌شده در `cleanUpOutboxQueue()`، ارتقای اسنپ‌شات اولیه به `cloud_snapshot_v2_seeded_` و ارسال تضمین‌شده کل تاریخچه مرور، رگبار، دستاوردها و تنظیمات هنگام لمس دکمه «همگام‌سازی الان» (`forceFullProgressEnqueue = true`) همراه با مکث بین دسته‌ها (`50ms`) و تحمل خطای شبکه در هاست اشتراکی؛ ۴. هم‌ترازی کامل نسخه وب با نسخه اندروید شامل همگام‌سازی دوطرفه تمام تنظیمات، ۵ پوسته رنگی، فیلترهای «کل کلمات / تمرین‌شده‌ها / تمرین‌نشده‌ها»، نمودارهای ۷/۱۴/۳۰ روزه، تفکیک دقت ۴ بازه، پیش‌بینی ۷ روز آینده، ساعات طلایی مطالعه، تسلط دسته‌بندی‌ها، ورود گروهی واژگان، ممیزی هوشمند کتابخانه، پشتیبان‌گیری/بازیابی JSON و خروجی اکسل CSV. |

**۱.۶.۰** · ساخت ۱۴ · ۲۰۲۶-۱۰-۰۷

**اصلاح قوانین لایتنر و آیکون اختصاصی:** سقوط قطعی واژه‌های `LEARNED` در پاسخ غلط، قفل مرور روزانه، نمایش ترکیبی سررسید/کل مخزن (`۴۵/۱۲۰`) و استقرار آیکون رسمی برنامه‌برگرفته از `YADIN.ico`. |

**۱.۵.۰** · ساخت ۱۳ · ۲۰۲۶-۱۰-۰۵

ممیزی عمیق و رفع مغایرت‌ها با FlashLearn، افزایش ظرفیت استخر واژگان آزمون، و ارتقای پایداری دیتابیس. |

</details>

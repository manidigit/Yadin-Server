# یادین | آرشیو یکپارچه و نمایه جامع وضعیت اسناد (Yadin Consolidated Archive & Status)

**تاریخ تجمیع:** `2026-12-23`  
**اصل نگهداری:** تمامی ۱۸ سند متنی فرعی پوشه `docs/` بدون حتی یک کلمه حذف، تغییر محتوا یا خلاصه‌سازی، عیناً (بایت‌به‌بایت همراه با SHA-256 مرجع) در این فایل یکپارچه شده‌اند.  
**اسناد اصلی مستقل (دست‌نخورده و کامل):**
- [`README.md`](README.md) — نمایه یکپارچه و راهنمای جامع مستندات یادین (فهرست مرجع و ماتریس باگ‌ها)
- [`../README.md`](../README.md) — معرفی، نمای برنامه، شروع سریع و لینک‌های اصلی پروژه
- [`../CHANGELOG.md`](../CHANGELOG.md) — تاریخچهٔ کامل انتشارهای اندروید، وب و سرور
- [`Yadin-Specification.md`](Yadin-Specification.md) — مشخصات مشترک محصول، قوانین، API، معماری و فهرست تصمیم‌ها
- [`YADIN_TECHNICAL_AUDIT_REPORT.md`](YADIN_TECHNICAL_AUDIT_REPORT.md) — گزارش جامع ممیزی فنی، معماری و عملکرد سامانه یادین

**فایل‌های نگهداری‌شده در مسیر قبلی برای جلوگیری از شکستن اسکریپت‌ها، تست‌ها و تصاویر:**
- [`CONFUSABLE_WORDS_ARCHITECTURE.md`](CONFUSABLE_WORDS_ARCHITECTURE.md) — مستقیماً توسط `scripts/confusables.py` (خط ۹۷) خوانده می‌شود.
- داده‌های کمکی و تصاویر: `corrections_018.json`، `V5_STEP2_AMBIGUITY_AUDIT.json`، `V5_STEP4_SHADOW_METRICS.json`، `V5_STAGE2A_MIGRATION_SIMULATION.json`، `V5_STAGE2A_PERSIAN_SAMPLES.json`، `learning-priority/*.csv`، `screenshots/*.jpg`.

---

<a id="status-overview"></a>
## بخش ۰ — نمایه جامع وضعیت کل پروژه («انجام شده» در برابر «باقی‌مانده»)

> **راهنمای برچسب‌ها:**
> - **انجام شده:** پیاده‌سازی یا بررسی تکمیل و با شواهد کد/تست تأیید شده است.
> - **باقی‌مانده:** هنوز در کد، مستندات، هاست زنده، CI، محتوا یا تست دستی کار باز دارد.
> - **در حال پایش:** روی کد/پیکربندی فعال شده و باید در دوره پایش ۱۴ تا ۳۰ روزه رصد شود.
> - **نیازمند تصمیم:** پیش از هر تغییر رفتار، نیاز به تصمیم مالک محصول دارد.
> - **اختیاری:** بهبود تکمیلی غیربحرانی و غیرمسدودکننده است.

### ۰٫۱ خلاصه وضعیت به تفکیک حوزه

| شناسه / موضوع | منبع اصلی | وضعیت | توضیح دقیق وضعیت فعلی |
| --- | --- | --- | --- |
| **HIST-01 تا HIST-04** | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | مرحله آموزشی داده‌محور، تجمیع شروط اندروید، تعریف Random/ظرفیت ۲۰ و حذف دو تابع قدیمی در کد. |
| **BUG-02** (ثبت نسخه پیش از اتمام دانلود) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | در `web/js/core/sync.js` کل صفحات در حافظه مرحله‌بندی می‌شوند و تطابق `pageRev === serverRev` و `stagedConcepts.length === expectedCount` پیش از ثبت نسخه کنترل می‌شود (تیک قدیمی داخل متن اصلی آرشیو حفظ شده است). |
| **BUG-03** (شمارش دریافتی به‌جای شناسه یکتا) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | در `web/js/core/sync.js` از `seenConceptIds = new Set()` برای شمارش شناسه‌های یکتا استفاده می‌شود (تیک قدیمی داخل متن اصلی آرشیو حفظ شده است). |
| **BUG-01** (پذیرش کل کش با یک `priorityStage` معتبر) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | در `web/js/core/sync.js` شرط `existing.some(...)` با بررسی کامل `activeGlobalConcepts.every(...)` برای بازه ۱ تا ۲۰ جایگزین شد و در `tests/snapshot-resilience.test.mjs` با سناریوهای ترمیم کش ناقص، مراحل ۰/۲۱، کتابخانه خالی و عدم تکرار دانلود آزمون شد. |
| **BUG-06** (نسخه قدیمی Room در مشخصات) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | در `docs/Yadin-Specification.md` نسخه Room به **`۱۹`** و نسخه اندروید به **`7.0`** هم‌تراز شده‌اند. |
| **BUG-04** (سهم مرحله بالاتر در جلسه ۱ یا ۲ کارتی) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | رزرو اجباری مرحله بالاتر در `reviewSelection.js` و `ReviewPrioritySelection.kt` حذف شد تا در ظرفیت ۱ اولویت با مرحله فعلی باشد، و در ظرفیت ۱ یا ۲ کارت موعددار اولویت از کارت تازه پیشی بگیرد (تست مرزی `0,1,2,3,5,10,20` و parity مشترک در Android `5.5`). |
| **AUD-23 تا AUD-29 + پایداری وب/موبایل و قفل آخرین مدیر (`Android 5.6`)** | `Yadin-Specification.md` و بازبینی موبایل/وب | **انجام شده** | اسکن پویا و کش‌باستینگ ماژول‌های `web/js/` با `<script type="importmap">` + هش `'sha256-'` در CSP (`src/App.php`)، رفع هنگ `IndexedDB.open` (`onblocked` + تایم‌اوت `db.js`)، یکپارچه‌سازی دکمه‌های موبایل و دسکتاپ وب با `viewConstants.js` و `getLibraryToolbarActionSpecs`، مهاجرت `Room v18 → v19` (`userId` و اندیس‌های `sync_outbox` در `YadinMigration18To19.kt`)، گزارش دقیق همگام‌سازی ناقص (`settings_cloud_sync_partial_fmt`) و تراکنش قفل‌دار `LAST_ADMIN_PROTECTED` در `UserService::updateUser()`. |
| **تفکیک صف خالی و فیلتر فعال، پاک‌سازی اسلش/ستاره و همگام‌سازی مستندات (`Android 5.7`)** | گزینه الف (درخواست کاربر) | **انجام شده** | افزودن `FILTER_EXCLUDED_ALL` در وب (موبایل و دسکتاپ) و اندروید برای تفکیک صف خالی واقعی (`QUEUE_EMPTY`) از نبود کلمه زیر فیلتر فعال، اتصال پیام خطای ساخت جلسه (`reviewErrorMessage` و toast خطای `reviewActions.js`) بدون گزارش کاذب صف خالی، هم‌ترازی حذف جداکننده/اسلش پایانی ترکیبی و ستاره بولت میانی در `textPrimitives.js` و `TextUtilities.kt` همراه با تست‌های واحد، و به‌روزرسانی بخش ۴ `docs/MODULAR_LANGUAGE_AGNOSTIC_ARCHITECTURE.md` و نسخه Room `19` در اسناد. |
| **موج هفتم — استانداردسازی منبع واحد وب (بدون تغییر کد اندروید)** | گزینه ب (درخواست کاربر) | **انجام شده** | حذف تعاریف تکراری `formatLocalDayOffset`، `persianDedupeKey` (هم‌ترازی کامل نرمال‌سازی حروف عربی)، `isStrictGrammarPosTag` و `countDiacritics`، استخراج `computeReviewSetupCounts` به ماژول خالص `web/js/core/reviewSetupCounts.js`، افزودن `buildAddPersonalWordButton` در `viewConstants.js`، حذف `.desktop-only-filters` از `app.css` و افزودن تست‌های محافظ در `tests/web-shell-parity.test.mjs`. |
| **موج هشتم — تفکیک آمار داشبورد وب و آزمون/دستاورد اندروید (`Android 5.8`)** | درخواست کاربر (تکمیل ماژولارسازی) | **انجام شده** | استخراج `computeDashboardStats` به `web/js/core/dashboardStats.js` (کاهش `reviewEngine.js` به ۸۲۷ خط)، استخراج `ReviewQuizGenerator.kt` و `ReviewAchievementEvaluator.kt`، انتقال `LoadedSessionCards` به `ReviewRepositoryModels.kt` و حذف ارجاع بی‌مصرف `sampleDistinctIndices` از `ReviewRepository.kt` (کاهش به ۱٬۹۵۱ خط). |
| **موج نهم — تفکیک پوسته وب، مخزن کلمات و دیالوگ‌های کتابخانه اندروید (`Android 5.9`)** | درخواست کاربر (تکمیل ماژولارسازی) | **انجام شده** | استخراج `web/js/ui/appShellChrome.js` از `main.js` (کاهش به ۱٬۳۹۵ خط)، استخراج `VocabularyRelationsRepository.kt`، `VocabularyStatisticsRepository.kt` و `VocabularyBatchImporter.kt` از `VocabularyRepository.kt` (کاهش به ۱٬۶۱۶ خط)، و تفکیک دیالوگ‌های `LibraryScreen.kt` به `LibraryAuditDialogs.kt` و `LibraryWordCardComponents.kt` (کاهش به ۸۰۶ خط). |
| **موج دهم — تفکیک موتور پالایش فارسی وب، واردکننده بذر و همگام‌سازی ابری اندروید (`Android 6.0`)** | درخواست کاربر (تکمیل ماژولارسازی) | **انجام شده** | استخراج `persianHygieneRules.js` (۲۸۶ خط) و `persianAuditPlanner.js` (۳۷۲ خط) از `web/js/domain/persianHygiene.js` (کاهش به ۵۵۵ خط)، استخراج `SeedCatalogRepairer.kt` (۴۳۳ خط) و `SeedBackupRecovery.kt` (۵۳۱ خط) از `SeedImporter.kt` (کاهش به ۱٬۲۹۹ خط)، و استخراج `CloudSyncOutboxRecovery.kt` (۴۷۵ خط) و `CloudSyncChangeApplier.kt` (۸۱۵ خط) از `CloudSyncManager.kt` (کاهش به ۸۱۳ خط). |
| **موج یازدهم — تفکیک طبقه‌بندی سطح وب، بررسی کتابخانه، فلش‌کارت و تنظیمات اندروید (`Android 6.1`)** | درخواست کاربر (تکمیل ماژولارسازی) | **انجام شده** | استخراج `stageClassifierLexicons.js` (۴۸۱ خط) از `web/js/domain/stageClassifier.js` (کاهش به ۵۲۸ خط)، استخراج `VocabularyAuditPartitioner.kt` (۳۸۷ خط) و `VocabularyAuditFixApplier.kt` (۷۹۷ خط) از `VocabularyAuditService.kt` (کاهش به ۶۲۵ خط)، استخراج `FlashcardFaces.kt` (۵۶۴ خط) از `FlashcardScreen.kt` (کاهش به ۱٬۰۹۱ خط)، و استخراج `SettingsScreenCards.kt` (۲۸۶ خط) از `SettingsScreen.kt` (کاهش به ۱٬۱۱۳ خط). |
| **موج دوازدهم — تفکیک نمایش جلسه مرور وب، کنترلرهای تنظیمات، منوهای کشویی و کامپوننت‌های تنظیم مرور اندروید (`Android 6.2`)** | درخواست کاربر (تکمیل ماژولارسازی) | **انجام شده** | استخراج `reviewSessionViews.js` (۴۰۰ خط) از `web/js/ui/reviewViews.js` (کاهش به ۴۶۸ خط)، استخراج `SettingsSeedUpdateController.kt` (۱۴۱ خط)، `SettingsCloudSyncController.kt` (۲۳۹ خط) و `SettingsAppUpdateController.kt` (۲۴۲ خط) از `SettingsViewModel.kt` (کاهش به ۷۵۰ خط)، استخراج `MultiCategoryDropdown.kt` (۳۸۶ خط) و `EntryMetadataDropdowns.kt` (۳۶۲ خط) از `CategoryDropdown.kt` (کاهش به ۴۱۷ خط)، و استخراج `ReviewSetupComponents.kt` (۲۳۶ خط) از `ReviewSetupScreen.kt` (کاهش به ۹۲۸ خط). |
| **موج سیزدهم — تفکیک مودال پالایش کتابخانه و کنترلر اصلی وب (`D119`)** | درخواست کاربر (ادامه استانداردسازی بدون حذف فایل‌ها) | **انجام شده** | استخراج `libraryAuditHelpers.js` (۱۳۴ خط) و `libraryAuditReviewCard.js` (۳۰۷ خط) از `web/js/ui/libraryAuditModal.js` (`1,032` ← `667` خط)، استخراج `core/appState.js` (۲۲۳ خط)، `core/studyShortcuts.js` (۳۷ خط) و `ui/appLayoutRenderer.js` (۱۱۲ خط) از `web/js/main.js` (`1,403` ← `1,032` خط) همراه با حذف ۲۷ import بی‌مصرف و یکسان‌سازی منبع پیش‌فرض‌های `adminPersianCatalogQuery` و `shadowStats`. بدون حذف هیچ فایلی و با عبور کامل `170/170` تست Node (شامل ESM) و `103/103` تست Python. |
| **موج چهاردهم — تفکیک ۶ فایل طولانی بعدی وب (`D120`)** | درخواست کاربر (ادامه استانداردسازی چندفایلی وب بدون حذف فایل‌ها) | **انجام شده** | `auditActions.js` (`996` ← `529` خط)، `vocabularyAudit.js` (`924` ← `374` خط)، `adminActions.js` (`909` ← `292` خط، با تجمیع ۳ کپی کلیپ‌بورد در `copyJsonWithFallback`)، `adminView.js` (`902` ← `256` خط)، `batchImportModal.js` (`876` ← `599` خط) و `settingsView.js` (`803` ← `630` خط) به ۱۲ ماژول تخصصی جدید تفکیک شدند. بدون حذف هیچ فایلی، صفر چرخه وابستگی، صفر import بی‌مصرف در ۱۸ فایل و با عبور کامل `170/170` تست Node (شامل ESM)، `103/103` تست Python و همگام‌سازی نسخه `7.0`. |
| **موج پانزدهم — تفکیک ۴ فایل طولانی بعدی وب (`D121`)** | درخواست کاربر (ادامه استانداردسازی وب بدون حذف فایل‌ها) | **انجام شده** | `reviewEngine.js` (`890` ← `543`، استخراج `reviewAnswerProcessor.js` ۳۵۴ خط)، `bilingualReview.js` (`813` ← `568`، استخراج `bilingualQuizDistractors.js` ۱۲۹ خط و `bilingualCardState.js` ۱۷۹ خط)، `globalWordModals.js` (`708` ← `217`، استخراج `promotePersonalModal.js` ۲۵۹ خط و `difficultyCalibrationModal.js` ۲۴۴ خط) و `fileReaders.js` (`688` ← `458`، استخراج `xlsxReader.js` ۲۵۰ خط). صفر چرخه وابستگی، `170/170` تست Node و `103/103` تست Python سبز. |
| **موج شانزدهم — تفکیک ۶ فایل طولانی اندروید (`D122`)** | درخواست کاربر (ادامه استانداردسازی روی اندروید بدون حذف فایل‌ها) | **انجام شده (تایید استاتیک و Python/Node؛ بیلد Gradle در CI)** | `ReviewRepository.kt` (`1,951` ← `1,290`)، `VocabularyRepository.kt` (`1,616` ← `1,007`)، `SeedImporter.kt` (`1,299` ← `884`)، `SettingsScreen.kt` (`1,114` ← `389`)، `SpanishMorphology.kt` (`1,098` ← `867`) و `BackupScreen.kt` (`1,023` ← `362`) به ۱۰ فایل تخصصی هم‌پکیج تفکیک شدند؛ بررسی ایستای ۱۷ فایل کاتلین (آکولاد، پرانتز، صفر import بی‌مصرف)، `170/170` تست Node و `103/103` تست Python سبز شدند. `:app:testDebugUnitTest` آفلاین به‌دلیل نبود کش محلی `com.android.application:8.5.2` در CI گیت‌هاب اجرا می‌شود. |
| **موج هفدهم — تفکیک ۷ فایل طولانی وب و اندروید (`Android 7.2` · `D123`)** | درخواست کاربر (تکمیل استانداردسازی فایل‌های طولانی پیش از بهینه‌سازی‌های بعدی) | **انجام شده (تایید استاتیک و Python/Node؛ بیلد Gradle در CI)** | `web/js/main.js` (`1,032` ← `515`، استخراج `appCoreActions.js` `431` و `appBootstrap.js` `191`)، `ReviewRepository.kt` (`1,290` ← `795`، استخراج `ReviewAnswerProcessor.kt` `365` و `ReviewSessionSelectionHelper.kt` `280`)، `VocabularyRepository.kt` (`1,007` ← `651`، استخراج `VocabularyWordCrudHelper.kt` `465`)، `FlashcardScreen.kt` (`1,016` ← `250`، استخراج `FlashcardDialogs.kt` `408` و `FlashcardBottomControls.kt` `483`)، `LibraryAuditDialogs.kt` (`1,009` ← `513`، استخراج `LibraryAuditReviewComponents.kt` `541`)، `MainActivity.kt` (`999` ← `609`، استخراج `AppRouteAdapters.kt` `439`) و `WordDetailScreen.kt` (`980` ← `537`، استخراج `WordDetailComponents.kt` `448`) تفکیک شدند. صفر چرخه وابستگی، صفر import بی‌مصرف، `170/170` تست Node و `103/103` تست Python سبز، و هم‌ترازسازی کامل نسخه `7.2`. |
| **موج هجدهم — تفکیک ۳ سرویس طولانی سرور (`PHP` · `D124`)** | درخواست کاربر (تکمیل استانداردسازی سرور پیش از بررسی باگ‌های محدودیت‌ها و ناهماهنگی وب/اندروید) | **انجام شده (`170/170` Node و `103/103` Python؛ بدون تغییر کد اندروید)** | `PersonalVocabularyService.php` (`1,056` ← `639`، استخراج `PersonalVocabularyHelper.php` `522`)، `VocabularyQueryService.php` (`1,375` ← `881`، استخراج `VocabularyRelationDiagnosticsHelper.php` `573`) و `SyncService.php` (`3,232` ← `979`، استخراج `SyncPayloadFormatters.php` `473`، `SyncUserCardStateHelper.php` `462`، `SyncReviewApplierHelper.php` `969` و `SyncPersonalApplierHelper.php` `626`) تفکیک شدند. اکنون تمام `src/Services/*.php` زیر `1,000` خط هستند؛ صفر تغییر رفتار، `170/170` تست Node، `103/103` تست Python و کنترل نسخه `7.2` سبز شدند (اجرای تست‌های PHP CLI در محیط فاقد باینری `php` به هاست/CI موکول است). |
| **رفع خطای کامپایل `WordDetailComponents.kt` (`Android 7.3` · `D125`)** | لاگ خطای CI کاربر (`./gradlew testDebugUnitTest`) | **انجام شده (بررسی استاتیک کاتلین + `170/170` Node + `103/103` Python؛ تایید نهایی Gradle در CI)** | اصلاح `LearningProgress`/`DifficultyProgress` به `LearningState`/`DifficultyState` و جایگزینی شرط‌های صریح `if (learning != null)` / `if (difficulty != null)` برای `StageBadge` و `DifficultyBadge` در `WordDetailComponents.kt`؛ تایید صفر خطای import در کل فایل‌های کاتلین، عبور `170/170` تست Node، `103/103` تست Python و همگام‌سازی نسخه `7.3`. |
| **اصلاح محدودیت‌های مدیر، سهمیه روزانه و تنظیمات مطالعه (`Android 7.4` · `D126`)** | بررسی باگ‌های محدودیت‌ها، تنظیمات مطالعه و ناهماهنگی وب/اندروید | **انجام شده (کامپایل `app/src/main` در CI + `174/174` Node + `103/103` Python؛ تایید نهایی تست واحد Gradle/PHP در CI)** | معافیت کامل مدیر فعال از مهلت آفلاین و اختلاف ساعت در PHP/وب/اندروید (بدون تغییر برای کاربران نامحدود عادی)، اصلاح مودال اشتراک وب (`set_timezone` و فیلتر ۹ اقدام ممنوعه + رفع برچسب «رایگان» برای نامحدود)، محدودسازی دکمه ورود گروهی وب برای غیرمدیر بدون مجوز، بازنشانی فیلترها در شروع سریع/تمرکز، یکسان‌سازی قالب سهمیه باقی‌مانده `X از Y` در وب و اندروید، افزودن و همگام‌سازی `dailyGoal` و `defaultSessionLimit`، اصلاح پرچم‌های وارونه آفلاین در `SubscriptionCoordinator.kt`، سقف سهمیه در ساخت جلسه اندروید، اتصال پارامترهای جاافتاده اشتراک/FSRS در `AppRouteAdapters.kt` به `SettingsScreen` و اصلاح نام پارامترهای `OfflineClockAnchor` در `ReviewQuotaRegressionTest.kt` (`lastVerifiedClientMs` و `lastVerifiedBootCount`). |
| **بهبود شفافیت و کش‌زدایی آپدیت خودکار اندروید (`Android 7.5` · `D127`)** | گزارش عدم نمایش نسخه `7.4` در آپدیت خودکار گوشی (روی `7.0`) | **انجام شده (`174/174` Node + `102/103` Python + بررسی استاتیک کاتلین؛ تایید نهایی Gradle در CI)** | افزودن حذف کش HTTP (`_t=...`، `useCaches = false`، `Cache-Control: no-cache`) در بررسی مانیفست `GET /api/v1/app/version`، افزودن وضعیت `AppUpdateState.VersionCodeMismatch` و مقایسه عددی نام نسخه در `RemoteAppUpdateRepository.kt`، `SettingsAppUpdateController.kt`، `AboutScreen.kt` و `AppUpdateComponents.kt`، هشدار زنده افزایش `versionName` بدون افزایش `versionCode` در `adminStorageAndOtaCards.js` و افزودن تست‌های واحد در `AppVersionParserTest.kt` (تنها خطای Python به‌دلیل آماده نبودن `vocabulary_seed.json` در محیط فعلی پیش از اجرای `scripts/prepare_seed.py` بود). |
| **رفع قطعی افت `versionCode` با منبع ثابت `1000`، گاردهای CI و یکدست‌سازی کارت خانه وب (`Android 7.6` · `D128`)** | ریشه‌یابی لاگ‌های GitHub (`504 → 303` پس از جداسازی `android.yml`) و اسکرین‌شات صفحه خانه وب | **انجام شده (آماده بیلد `7.6` / `1000` و تست ارتقای `7.0 → 7.6` در CI/گوشی)** | حذف وابستگی `versionCode` به `GITHUB_RUN_NUMBER`؛ ایجاد `android-reference/version-code.txt` با مقدار `1000`؛ الزام خواندن و کنترل کف `>= 1000` در `android-reference/app/build.gradle.kts`؛ افزودن بررسی کاهش‌نیافتن `versionCode` در `scripts/bump_android_version.py` (`--check-sync`، `--check-git-diff`، `--check-live-version-code`) و `tests/test_android_version_sync.py`؛ راستی‌آزمایی واقعی APK خروجی با `aapt2` و تطبیق اثر انگشت `SHA-256` امضا با `apksigner` در `.github/workflows/android.yml`؛ و اصلاح هدر کارت `پیشرفت امروز حساب` و `flex-wrap` در `web/js/ui/homeView.js` و `web/css/app.css`. |
| **موج نوزدهم — استانداردسازی‌های اصولی ۱۲ فایل سنگین اندروید و سرور (`Android 7.7` / `1001` · `D129`)** | اولویت دوم کاربر (ادامه استانداردسازی بدون تغییر رفتار و بدون حذف فایل) | **انجام شده (تایید استاتیک و Node/Python؛ بیلد Gradle و تست PHP در CI)** | تفکیک ۷ فایل سنگین اندروید (`PersianLibraryAuditHelper.kt` `→358`، `TextUtilities.kt` `→304`، `LearningDao.kt` `→753`، `SeedImporter.kt` `→569`، `MainViewModel.kt` `→787`، `ReviewSetupScreen.kt` `→288`، `ProgressScreen.kt` `→241`) به ۹ ماژول تخصصی هم‌پکیج و تفکیک ۵ سرویس سنگین سرور (`SyncService.php` `→797`، `SyncReviewApplierHelper.php` `→498`، `AppVersionService.php` `→395`، `VocabularyQueryService.php` `→613`، `DualIdIntegrityAuditService.php` `→388`) به ۶ هلپر PSR-4 (`SyncPushBatchHelper.php`، `SyncUserCardStateApplierHelper.php`، `SyncReviewHistoryApplierHelper.php`، `AppVersionApkInspectorHelper.php`، `VocabularyCatalogFeedHelper.php`، `DualIdIntegrityTableHelper.php`). ارتقای هماهنگ نسخه به **`7.7`** (`versionCode = 1001`)، حفظ ۱۰۰٪ رابط‌های عمومی، برچسب‌های Compose و قراردادهای ممیزی، و عبور کامل **`174/174`** تست Node و **`106/107`** تست Python (تنها مورد وابسته به `scripts/prepare_seed.py`). |
| **بهینه‌سازی‌های اثرگذار سرعت، حجم APK و ذخیره‌سازی (`Android 7.8` / `1002` · `D130`)** | اولویت سوم کاربر (حذف آیکون‌های اضافی، R8، فشرده‌سازی و خوانش جریانی، کش و gzip وب) | **انجام شده (تایید استاتیک و Node/Python؛ بیلد Gradle و تست PHP در CI)** | حذف `material-icons-extended` و جایگزینی دقیق ۸۱ آیکون گسترده با بردارهای محلی سبک (`ui/theme/icons/YadinVectorIconBuilder.kt` و `YadinExtendedIconsPart1..7.kt`) با نگه‌داشت ۲۲ آیکون پایه در `material-icons-core`؛ افزودن `proguard-rules.pro` و فعال‌سازی R8 (`isMinifyEnabled`/`isShrinkResources`) در بیلد انتشار؛ فشرده‌سازی اتمیک پشتیبان‌های ایمنی به `.json.gz` در `BackupFileStorage.kt` و بازگشایی خودکار در `BackupScreen.kt`؛ بازنویسی `SeedBackupRecovery.kt` با پارسر جریانی `SeedBackupRecoveryJsonParser.kt` (`JsonReader` + `GZIPInputStream`)؛ افزودن `YadinDatabase.compactStorage(runVacuum)` (`PRAGMA wal_checkpoint(TRUNCATE)` و `VACUUM`)؛ و افزودن `mod_deflate`/کش فایل‌های نسخه‌دار `?v=` در `.htaccess`، فشرده‌سازی شرطی `gzip` در `Response::send()` و `<link rel="modulepreload">` در `web/index.html`. نسخه اندروید به **`7.8`** (`versionCode = 1002`) ارتقا یافت. |
| **استانداردسازی هدر و نوار شماره‌دار اسکرول‌شونده جلسه مرور (`Android 6.6` · `D107`)** | درخواست کاربر (استانداردسازی مرور) | **انجام شده** | استخراج کامپوننت مشترک `StudySessionHeader` / `StudySessionNumberStrip` (`ui/components/StudySessionHeader.kt`) برای فلش‌کارت و آزمون اندروید (رفع ثابت‌ماندن نوار در آزمون چهارگزینه‌ای و هدف لمس `48dp`) و ارتقای `renderStudySessionHeader` در وب همراه با ثبت اندیس‌محور پاسخ‌ها (`answerRecords`) و پرش ایمن و فقط‌خواندنی در هر دو جهت (`NORMAL` و `REVERSE`). هم‌گام‌سازی کامل نسخه `6.6` در فایل‌های مرجع. |
| **BUG-05** (تست یکپارچه SQL واقعی روی Room در حافظه) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | تست یکپارچه واقعی `ReviewQueueRoomIntegrationTest.kt` با `Room.inMemoryDatabaseBuilder` و Robolectric اضافه شد (پوشش همه انواع مرور، دو جهت، موعد، فیلترها، محدودیت اشتراک و کمبود گزینه آزمون). نیازمند اجرای `./gradlew testDebugUnitTest` در محیط دارای دسترسی Maven/CI است. |
| **ARCH-01** (مجموعه کامل هم‌ترازی بین وب و اندروید) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده** | fixture مشترک `tests/fixtures/arch01_review_parity_fixture.json` همراه با `tests/arch01-parity.test.mjs` (اجرا و سبز شده) و `Arch01CrossPlatformParityTest.kt` (اجرا در CI اندروید) تکمیل شد. |
| **DATA-01** (بررسی فقط‌خواندنی مهاجرت‌های ۰۱۸ و ۰۱۹ روی هاست) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **آمادهٔ اجرا (فقط‌خواندنی)** | اسکریپت `database/audits/data01_and_v5_preflight_readonly.sql` (صرفاً `SELECT`) اضافه شد تا روی هاست/phpMyAdmin اجرا و نتیجه نهایی تأیید شود. |
| **BUG-07** (اندازه‌گیری هزینه طبقه‌بندی محلی ۳۰۰تایی) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **انجام شده (وب)** | بنچمارک `scripts/benchmark_stage_classifier.mjs` روی ۳۰۰ مورد اجرا شد: **`26.55ms` سرد (`88.5µs/item`)** و **`7.32ms` میانهٔ گرم (`24.4µs/item`)** با `14` مرحلهٔ متمایز. |
| **ARCH-02** (انتقال `historicalGlobalIds` از مهاجرت ۱۴ به ۱۵) | `CODE_AUDIT_AND_BUG_TRACKER.md` | **نگهداشت ایمن** | طبق توضیح کارفرما کاربر قدیمی به‌جز مالک وجود ندارد؛ این فهرست بدون تغییر نگه داشته شده تا ارتقای دیتابیس خود مالک هم بدون ریسک بماند. |
| **معماری V5 — مراحل ۱، 2A، 2B، ۳ و ۴ (کد و آزمون‌های محلی)** | `V5_REMAINING_TASKS.md` / `MULTILINGUAL_REMAINING_REQUIREMENTS.md` | **انجام شده** | شامل `buildRelationValidityClause()`، مهاجرت‌های `023`/`024`، کتابخانه مستقل فارسی با تمام معادل‌ها، تفکیک آمار حساب و جهت، روزهای متوالی خاکستری/نارنجی، حذف سوایپ فلش‌کارت، پنل مدیریت مستقل فارسی، فید سبک `persian-metadata`، و رفع نشت بین‌زبانی `getChanges()` و خطای `trim(null)` در `hydrateConcepts()`. |
| **تغییر `deploy.yml` به حالت `bilingual` + `legacyDualWrite=true`** | `V5_REMAINING_TASKS.md` / `V5_STEP5_CUTOVER_RUNBOOK.md` | **انجام شده** | `.github/workflows/deploy.yml` روی `V5_BILINGUAL_REVIEW_MODE=bilingual` و `V5_LAZY_CARD_STATE_READS=true` با حفظ `V5_LEGACY_DUAL_WRITE=true` و اصلاح MTU (`D117`) تنظیم شده است. |
| **فعال‌سازی زنده، پایش ۱۴ تا ۳۰ روزه و بررسی `/api/v1/ready`** | `V5_REMAINING_TASKS.md` / `MULTILINGUAL_REMAINING_REQUIREMENTS.md` | **در حال پایش** | اجرای استقرار وب `#332` (`c8969f3`) و بیلد اندروید `#115` هر دو سبز شده‌اند و `/api/v1/health` زنده (`status: ok`) است؛ پایش ۱۴ تا ۳۰ روزه پیش از حذف کلیدهای قدیمی `V5_*` ادامه دارد. |
| **تست عملی مالک محصول روی مرورگر وب و گوشی واقعی** | `V5_REMAINING_TASKS.md` / `MULTILINGUAL_REMAINING_REQUIREMENTS.md` | **باقی‌مانده** | ارتقای درجا (`IndexedDB v3→v4` و `Room v19`)، جهت `REVERSE`، تفکیک آمار، روزهای متوالی، حذف سوایپ، پنل مدیریت فارسی و همگام‌سازی آفلاین/آنلاین. |
| **ترتیب نمایش کلمات مرتبط بدون چرخاندن کارت (`D118`)** | `Yadin-Specification.md` (بند ۵ فصل ۱۷) | **کد و تست انجام شد؛ بررسی بصری باز** | منبع واحد رتبه در وب (`relatedReview.js:sectionOf`) و اندروید (`DomainModels.kt:relationDisplayRank` و `FlashcardFaces.kt:studyRank`) با قرارداد `tests/fixtures/related_order_contract.json` و تست‌های `tests/related-order-parity.test.mjs` و `StudyRankTest.kt` قفل شد. بررسی بصری روی گوشی/مرورگر واقعی باقی است. |
| **نگهداری دوره‌ای دیتابیس زنده (پاک‌سازی توکن منقضی و InnoDB)** | `V5_REMAINING_TASKS.md` | **باقی‌مانده** | اجرا از پنل ادمین (`access_tokens` و `refresh_tokens` منقضی/لغوشده و بازیابی فضای InnoDB). |
| **محتوای مستقل فارسی (`UNCLASSIFIED`، ۵ جفت نیم‌فاصله و ۴۸۷ مدخل ترکیبی)** | `V5_REMAINING_TASKS.md` / `MULTILINGUAL_REMAINING_REQUIREMENTS.md` | **باقی‌مانده** | دسته‌بندی تدریجی از بخش «مدیریت مستقل کاتالوگ فارسی» در پنل وب ادمین و بازبینی معنایی دستی. |
| **موارد اختیاری V5 (`phpMyAdmin` preflight، `shadowComparison`، `ي/ى/ك`)** | `V5_REMAINING_TASKS.md` | **تفکیک‌شده** | کوئری فقط‌خواندنی `phpMyAdmin` آماده شد (`database/audits/data01_and_v5_preflight_readonly.sql`). پاک‌سازی حروف عربی قدیمی `ي/ى/ك` طبق دستور صریح کارفرما **انجام نمی‌شود** (`D18` محفوظ). تجمیع `shadowComparison` اختیاری است. |
| **گزارش‌های تاریخی گام‌های ۱ تا ۵ و مراحل ۱ تا ۵ چندزبانه** | بخش‌های ۲ و ۳ همین سند | **انجام شده (آرشیو تاریخی)** | برای حفظ کامل تاریخچه و شواهد تصمیم‌ها بدون خلاصه‌سازی نگهداری شده‌اند. |
| **اسکریپت و سند کلمات اشتباه‌برانگیز (`CONFUSABLE_WORDS_ARCHITECTURE.md`)** | `docs/CONFUSABLE_WORDS_ARCHITECTURE.md` | **انجام شده (فایل فعال)** | در مسیر اصلی خود نگه داشته شده چون `scripts/confusables.py` مستقیماً آن را می‌خواند. |

---

### ۰٫۲ فهرست مطالب و شناسنامه یکپارچگی ۱۸ سند ادغام‌شده

| ردیف | نام فایل اصلی | بخش | خطوط | بایت | SHA-256 (۱۲ رقم اول) | پیوند داخلی |
| --- | --- | --- | --- | --- | --- | --- |

| 1 | `CODE_AUDIT_AND_BUG_TRACKER.md` | [گزارش بازبینی کد و پیگیری باگ‌ها (شامل BUG-01 تا BUG-07، DATA-01، ARCH-01/02)](#src-code-audit-and-bug-tracker) | 93 | 18689 | `2a575c550ec3` | [مشاهده](#src-code-audit-and-bug-tracker) |
| 2 | `V5_REMAINING_TASKS.md` | [چک‌لیست یکپارچه موارد باقیمانده معماری نسخه ۵](#src-v5-remaining-tasks) | 112 | 17527 | `111610c2ba64` | [مشاهده](#src-v5-remaining-tasks) |
| 3 | `MULTILINGUAL_REMAINING_REQUIREMENTS.md` | [الزامات باقی‌مانده آموزش فارسی و اسپانیایی](#src-multilingual-remaining-requirements) | 173 | 29381 | `f71163a3519e` | [مشاهده](#src-multilingual-remaining-requirements) |
| 4 | `V5_STEP5_CUTOVER_RUNBOOK.md` | [گزارش و دستورالعمل تعویض مسیر گام ۵ (Cutover Runbook)](#src-v5-step5-cutover-runbook) | 123 | 13207 | `2c94e63d9e5f` | [مشاهده](#src-v5-step5-cutover-runbook) |
| 5 | `yadin-db-new-architecture-proposal.md` | [پیشنهاد نهایی معماری پایگاه داده یادین — نسخه ۵](#src-yadin-db-new-architecture-proposal) | 339 | 44701 | `f73d2de35683` | [مشاهده](#src-yadin-db-new-architecture-proposal) |
| 6 | `MULTILINGUAL_LEARNING_AUDIT.md` | [ممیزی نسخه ۵ و قرارداد پیشنهادی آموزش چندزبانه](#src-multilingual-learning-audit) | 116 | 31928 | `0540bb11c47f` | [مشاهده](#src-multilingual-learning-audit) |
| 7 | `REVIEW_SELECTION_SYSTEM.md` | [معماری انتخاب هوشمند کلمات یادین — نسخه ۲.۱](#src-review-selection-system) | 422 | 36983 | `ba626fc4ebae` | [مشاهده](#src-review-selection-system) |
| 8 | `DATABASE_OPTIMIZATION_PLAN.md` | [طرح جامع بهینه‌سازی و کاهش حجم پایگاه داده](#src-database-optimization-plan) | 246 | 30867 | `573f3b700d08` | [مشاهده](#src-database-optimization-plan) |
| 9 | `DUAL_ID_INTEGRITY_AUDIT_AND_REMEDIATION.md` | [ممیزی و اصلاح ناسازگاری شناسه‌های داخلی و عمومی](#src-dual-id-integrity-audit-and-remediation) | 171 | 22372 | `30d122f5c716` | [مشاهده](#src-dual-id-integrity-audit-and-remediation) |
| 10 | `V5_STEP1_AUDIT_AND_CONTRACT.md` | [گزارش گام ۱ — ممیزی خط مبنا و قرارداد داده نسخه ۵](#src-v5-step1-audit-and-contract) | 192 | 31668 | `72217e1ce0e0` | [مشاهده](#src-v5-step1-audit-and-contract) |
| 11 | `V5_STEP2_CATALOG_REPORT.md` | [گزارش گام ۲ — کاتالوگ دوزبانه (concepts + translations)](#src-v5-step2-catalog-report) | 116 | 12278 | `105e8b089108` | [مشاهده](#src-v5-step2-catalog-report) |
| 12 | `V5_STEP3_REVIEW_REPORT.md` | [گزارش گام ۳ — مرور دوزبانه (گزینه A) و وضعیت تنبل user_card_state](#src-v5-step3-review-report) | 74 | 8471 | `6baa07ff8c9f` | [مشاهده](#src-v5-step3-review-report) |
| 13 | `V5_STEP4_SHADOW_REPORT.md` | [گزارش گام ۴ — انتقال آزمایشی، مقایسه سایه‌ای و آزمون بازگشت](#src-v5-step4-shadow-report) | 89 | 8003 | `33c637db334b` | [مشاهده](#src-v5-step4-shadow-report) |
| 14 | `V5_MULTILINGUAL_STAGE1_REPORT.md` | [گزارش مرحله ۱ چندزبانه — ممیزی قابلیت‌های فارسی و آزمون‌های خط مبنا](#src-v5-multilingual-stage1-report) | 163 | 35351 | `a5c1761a0a54` | [مشاهده](#src-v5-multilingual-stage1-report) |
| 15 | `V5_MULTILINGUAL_STAGE2A_REPORT.md` | [گزارش مرحله 2A — اصلاح ممیزی SQL، مرور تأییدی و پالایش فارسی](#src-v5-multilingual-stage2a-report) | 342 | 51975 | `8c196a57a0ca` | [مشاهده](#src-v5-multilingual-stage2a-report) |
| 16 | `V5_STAGE2A_PERSIAN_EVALUATION.md` | [ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (نسخه ۳)](#src-v5-stage2a-persian-evaluation) | 95 | 8981 | `34edfa1975da` | [مشاهده](#src-v5-stage2a-persian-evaluation) |
| 17 | `V5_STAGE2B_IMPLEMENTATION_REPORT.md` | [گزارش اجرای مرحله 2B و اصلاح هفت رابطه مهاجرت 017](#src-v5-stage2b-implementation-report) | 149 | 22896 | `11d217f2c741` | [مشاهده](#src-v5-stage2b-implementation-report) |
| 18 | `V5_MULTILINGUAL_STAGES3_5_COMPLETION_REPORT.md` | [گزارش جامع تکمیل مراحل ۳، ۴ و ۵ معماری یادگیری چندزبانه](#src-v5-multilingual-stages3-5-completion-report) | 142 | 15190 | `ad7ac4f969a2` | [مشاهده](#src-v5-multilingual-stages3-5-completion-report) |

---

<a id="section-1-checklists"></a>
# بخش ۱ — چک‌لیست‌ها، پیگیری باگ‌ها و دستورالعمل استقرار (۴ سند)


---

<a id="src-code-audit-and-bug-tracker"></a>
## سند 1: `CODE_AUDIT_AND_BUG_TRACKER.md` — گزارش بازبینی کد و پیگیری باگ‌ها (شامل BUG-01 تا BUG-07، DATA-01، ARCH-01/02)

- **نام فایل اصلی:** `docs/CODE_AUDIT_AND_BUG_TRACKER.md`
- **تعداد خطوط:** `93` · **اندازه:** `18689` بایت · **SHA-256:** `2a575c550ec3dcbac843445b1ded56618c0e2fe8b901325ea37174cb9a3f6a00`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: CODE_AUDIT_AND_BUG_TRACKER.md sha256=2a575c550ec3dcbac843445b1ded56618c0e2fe8b901325ea37174cb9a3f6a00 bytes=18689 -->
# یادین | گزارش بازبینی کد و پیگیری باگ‌ها

تاریخ بررسی ۲۰۲۶-۱۲-۱۹ · شاخه main · [نسخه مبنا 232ae597](https://github.com/manidigit/Yadin-Server/commit/232ae597193835cdd12d821bab6ed85cc55b17fd)

این گزارش بر پایه خواندن مسیرهای منتخب کد است. تست‌ها اجرا نشده‌اند و داده‌های هاست و گوشی بررسی نشده‌اند. شواهد به نسخه ثابت پیوند دارند. این سند وضعیت اجرا را پیگیری می‌کند و جایگزین [مشخصات محصول](Yadin-Specification.md) یا [قواعد مرور](REVIEW_SELECTION_SYSTEM.md) نیست.

اولویت‌ها از P1 (صحت داده)، P2 (رفتار و پوشش آزمون) تا P3 (بهبود قابل برنامه‌ریزی) مرتب شده‌اند. ابتدا BUG-02 و BUG-03 را با هم بررسی کنید. اگر نسخه ناقص معتبر ثبت شود، بررسی مجدد کش هم ممکن است از آن عبور کند.

## ۱. اصلاحات قبلی و حدود اعتبار آن‌ها

- [x] **HIST-01 | مرحله آموزشی داده‌محور شده است.** [VocabularyPublisherService.php L179–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/src/Services/VocabularyPublisherService.php#L179-L185) مقدار ورودی، مرحله قبلی و طبقه‌بندی خودکار را به ترتیب بررسی می‌کند. [ReviewRepository.kt L144–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L144-L185) و [priorityPilot.js L24–46](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/domain/priorityPilot.js#L24-L46) از مرحله ذخیره‌شده استفاده می‌کنند. نبود مرحله می‌تواند به طبقه‌بندی محلی منجر شود. ادعای قرار گرفتن همیشگی کلمه جدید در انتهای صف دیگر مبنا ندارد. کنترل داده را در DATA-01 ببینید.
- [x] **HIST-02 | شروط تکراری اندروید تجمیع شده‌اند.** [LearningDao.kt L136–439](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/LearningDao.kt#L136-L439) شمارش و انتخاب را به LearningEligibilityQueryBuilder می‌سپارد. برابری نتیجه نهایی پس از اعمال اشتراک و امکان ساخت سؤال همچنان به آزمون نیاز دارد.
- [x] **HIST-03 | تعریف Random و اندازه پیش‌فرض اصلاح شده‌اند.** [Yadin-Specification.md L813–856](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L813-L856) برای Random کارت آموخته‌شده، مرورشده امروز و دارای موعد آینده را کنار می‌گذارد. پیش‌فرض ۲۰ کارت با [ReviewRepository.kt L78–84](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L78-L84) و [reviewEngine.js L880–902](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L880-L902) منطبق است. تناقض دیگری در BUG-06 باز است.
- [x] **HIST-04 | دو تابع قدیمی از ReviewRepository حذف شده‌اند.** resolveOppositeProgressTier و selectPrioritizedInterleavedTiers در این فایل نیستند. [ReviewRepositoryQueueTest.kt L458–530](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L458-L530) مسیر ساخت جلسه را آزمایش می‌کند. محدودیت این آزمون در BUG-05 آمده است.

## ۲. ایرادهای قابل مشاهده در کد و سند

### BUG-02 · P1 · ثبت نسخه پیش از احراز تکمیل دانلود

- [ ] باز · [sync.js L191–211](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L191-L211)
- **سناریو و اثر** — اگر پاسخ صفحه‌بندی زودتر تمام شود، مثلاً ۱۲٬۰۰۰ از ۱۳٬۴۶۵ رکورد، برنامه پیشرفت دانلود را پاک و نسخه محلی را ثبت می‌کند. فقط دو نشانگر تکمیل مشروط هستند. نشانگر روابط هم بدون این کنترل جلو می‌رود. این مسیر علت اثبات‌شده اختلاف قبلی گوشی و وب نیست.
- **اصلاح** — پیش از ثبت نسخه، کامل بودن مجموعه و تعلق صفحات به همان نسخه را بررسی کنید. نشانگرهای موفقیت را پس از اعتبارسنجی و در یک تراکنش ثبت کنید. در شکست، نسخه معتبر قبلی را حفظ و از آخرین نقطه معتبر ادامه دهید. چون داده‌ها حین دانلود نوشته می‌شوند، برای جلوگیری از نمایش مجموعه مخلوط، جایگزینی مرحله‌ای را هم بررسی کنید.
- **آزمون پذیرش** — پایان زودهنگام، قطع شبکه، تغییر نسخه وسط دانلود و راه‌اندازی مجدد نباید موفقیت کاذب ایجاد کنند. پس از دریافت کامل، نسخه و نشانگرها باید سازگار شوند. تکمیل روابط را مستقل کنترل کنید.

### BUG-03 · P1 · تعداد دریافتی با تعداد شناسه یکتا اشتباه گرفته می‌شود

- [ ] باز · [sync.js L162–207](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L162-L207)
- **سناریو و اثر** — loaded با طول هر صفحه افزایش می‌یابد. دو صفحه ۵۰۰تایی با ۱۰۰ شناسه مشترک، شمارنده ۱۰۰۰ و فقط ۹۰۰ شناسه یکتا تولید می‌کنند. وقوع واقعی تکرار روی هاست تأیید نشده است.
- **اصلاح** — همراه BUG-02، شناسه‌های معتبر و یکتای همان نسخه را پس از ذخیره و با همان تعریف شمارش سرور مقایسه کنید. شمارش کل کش ممکن است رکوردهای قدیمی را هم حساب کند. ادامه دانلود باید سابقه صفحات قبلی را حفظ کند.
- **آزمون پذیرش** — صفحه تکراری، هم‌پوشانی پس از ادامه دانلود و رکورد قدیمی اضافه نباید جای شناسه مفقود را بگیرند. مجموعه کامل بدون تکرار پذیرفته شود.

### BUG-01 · P1 · یک مرحله معتبر می‌تواند برای پذیرش کل کش کافی باشد

- [ ] باز · [sync.js L104–129](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L104-L129)
- **سناریو و اثر** — با نسخه محلی برابر سرور، تعداد کافی و سایر شروط برقرار، existing.some با یک رکورد معتبر هم درست است. حتی بدون نشانگر ارتقای مرحله، خروج زودهنگام می‌تواند بازخوانی را دور بزند. طبقه‌بندی محلی ممکن است نقص را پنهان کند.
- **اصلاح** — نشانگر معتبر را فقط پس از تکمیل BUG-02 و BUG-03 بنویسید. برای کش‌های قدیمی، پوشش رکوردهای عمومی مشمول را طبق قرارداد سرور بسنجید. مقادیر خالی مجاز و کلمات شخصی نباید حلقه دانلود بسازند.
- **آزمون پذیرش** — کش دارای یک مرحله معتبر و هزاران مرحله مفقود باید ترمیم شود. کش کامل در اجرای بعدی دوباره دانلود نشود. کتابخانه خالی و مرحله‌های ۰ و ۲۱ هم آزموده شوند.

### BUG-06 · P2 · نسخه Room در مشخصات قدیمی است

- [ ] باز · [Yadin-Specification.md L169–170](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L169-L170) نسخه ۱۵ را معرفی می‌کند، در حالی که [YadinDatabase.kt L51–54](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L51-L54) نسخه ۱۶ و [YadinDatabase.kt L545–553](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L545-L553) مهاجرت مربوط را نشان می‌دهد.
- **اثر و اصلاح** — توسعه‌دهنده ممکن است مهاجرت بعدی را از نسخه اشتباه طراحی کند. نسخه و توضیح ستون priorityStage را با طرح واقعی تطبیق دهید. [Yadin-Specification.md L4139–4152](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L4139-L4152) و [Yadin-Specification.md L4280–4285](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L4280-L4285) را به‌عنوان سوابق تاریخی از قواعد جاری جدا نگه دارید.
- **آزمون پذیرش** — نسخه جاری سند با Room و آخرین مهاجرت منطبق باشد. اعداد تاریخی با تاریخ و محدوده اعتبار مشخص بمانند.

## ۳. ریسک‌ها و موارد نیازمند تصمیم یا آزمون

### BUG-04 · P2 · سهم مرحله بالاتر در جلسه کوچک

- [ ] نیازمند تصمیم محصول · [ReviewRepository.kt L964–980](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L964-L980) و [reviewEngine.js L728–739](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L728-L739)
- **رفتار** — در حالت تقسیم سهم، اگر هر دو گروه موجود باشند، حداقل یک کارت تمرین‌شده از مراحل بالاتر رزرو می‌شود. در ظرفیت یک، سهم بالاتر ۱۰۰٪ و در ظرفیت دو، ۵۰٪ است. این نتیجه محاسبه قطعی است. خطا بودن آن به قاعده مدنظر محصول بستگی دارد.
- **پیشنهاد** — در ظرفیت یک، اولویت را به مرحله جاری یا قبلی بدهید و در نبود آن از بالاتر پر کنید. برای جلسات تک‌کارتی مکرر خطر عقب‌افتادن مرور مراحل بالاتر را بسنجید. بدون تصمیم محصول قاعده ۷۰/۳۰ تغییر نکند.
- **آزمون پذیرش** — ظرفیت ۰، ۱، ۲، ۳، ۵ و ۲۰، آخرین سهم رایگان، نبود هر گروه و فیلتر فعال را روی هر دو نسخه مقایسه کنید. در ظرفیت ۲۰ با کاندید کافی و تقسیم فعال، نسبت ۱۴ به ۶ حفظ شود.

### BUG-05 · P2 · نبود تضمین اجرای SQL واقعی در تست بررسی‌شده

- [ ] شکاف آزمون · [ReviewRepositoryQueueTest.kt L43–65](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L43-L65) و [ReviewRepositoryQueueTest.kt L138–202](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L138-L202)
- **ریسک** — Proxy و queryCandidateIds بخشی از رفتار DAO را بازسازی می‌کنند. قبولی این تست به‌تنهایی صحت اجرای SQL روی Room را اثبات نمی‌کند.
- **اصلاح و پذیرش** — تست واحد را حفظ کنید. یک تست یکپارچه با Room در حافظه و DAO واقعی اضافه کنید. برای همه انواع مرور، دو جهت، موعد امروز و فردا، کلمه شخصی، مرحله خالی و فیلترها، شناسه و شمارش را قبل از سقف جلسه مقایسه کنید. سپس محدودیت اشتراک و کمبود گزینه آزمون را جداگانه بسنجید.

### BUG-07 · P3 · هزینه طبقه‌بندی محلی

- [ ] نیازمند اندازه‌گیری · [ReviewRepository.kt L144–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L144-L185)
- **ریسک** — شناسه‌های فاقد مرحله در دسته‌های ۳۰۰تایی پردازش می‌شوند. برای ۱۳٬۴۶۵ شناسه متمایز، ۴۵ فراخوانی دسته‌ای لازم است. کندی واقعی اندازه‌گیری نشده است.
- **اصلاح و پذیرش** — ابتدا DATA-01 را بررسی کنید. در اجرای سرد و تکراری با ۰، ۳۰۰، ۱۰۰۰ و ۱۳٬۴۶۵ مرحله مفقود، تعداد کوئری، زمان و حافظه را ثبت کنید. تنها در صورت هزینه محسوس، کش وابسته به نسخه داده و طبقه‌بند را بررسی کنید. تغییر مرحله روی سرور باید کش قدیمی را بی‌اعتبار کند.

### DATA-01 · P1 · کنترل مهاجرت‌های ۰۱۸ و ۰۱۹

- [ ] بررسی نشده روی هاست · [CHANGELOG.md L7–10](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/CHANGELOG.md#L7-L10) و [VocabularyPublisherService.php L179–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/src/Services/VocabularyPublisherService.php#L179-L185)
- **ریسک** — اصلاح کنترل checksum مهاجرت ۰۱۸، صحت مرحله ۳۲ کلمه جداشده را اثبات نمی‌کند.
- **اقدام و پذیرش** — ابتدا فقط خواندنی، وضعیت اجرای مهاجرت‌ها، شناسه‌های خروجی ۰۱۸، مرحله معتبر ۱ تا ۲۰ برای موارد مشمول و استثناهای مجاز را بررسی کنید. همان شناسه‌ها را در خروجی کامل، تغییرات مربوط به نسخه انتشار، وب و اندروید مقایسه کنید. اختلاف‌ها را قبل از هر اصلاح داده ثبت کنید. ویرایش بدون ارسال مرحله باید مقدار تأییدشده را حفظ کند.

### ARCH-01 · P2 · اختلاف احتمالی دو موتور مرور

- [ ] پوشش مشترک · [ReviewRepository.kt L887–1004](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L887-L1004) و [reviewEngine.js L694–775](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L694-L775)
- **اقدام و پذیرش** — داده آزمایشی مشترک با تاریخ، جهت، پیشرفت، فیلتر، اشتراک و مرحله یکسان بسازید. تعداد، صلاحیت، سهم و ترتیب اولویت را در هر دو موتور بسنجید. در تساوی تصادفی، قواعد را مقایسه کنید. اختلاف واقعی بین دو موتور در این گزارش اثبات نشده است.

### ARCH-02 · P3 · وابستگی مهاجرت قدیمی به شناسه‌های تاریخی

- [ ] بهبود اختیاری · [YadinDatabase.kt L525–539](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L525-L539)
- **ریسک و اقدام** — حذف historicalGlobalIds می‌تواند ارتقای ۱۴ به ۱۵ را مختل کند. فقط اگر انتقال فهرست به فایل داده توجیه داشت، برابری مجموعه شناسه‌ها و ارتقای مستقیم از نصب قدیمی تا نسخه جاری را با حفظ مالکیت و سوابق مرور آزمایش کنید. حذف فهرست پیش‌نیاز رفع باگ‌های جاری نیست.

## ۴. ترتیب اجرا و پیگیری

| ترتیب | موارد | شرط پایان |
|---|---|---|
| ۱ | DATA-01 و بازتولید BUG-01 تا BUG-03 | ثبت وضعیت واقعی و نمونه شکست قابل تکرار |
| ۲ | BUG-02 و BUG-03، سپس BUG-01 | دانلود ناقص معتبر نشود و ترمیم کش قابل تکرار باشد |
| ۳ | BUG-05 و ARCH-01 | اجرای تست واقعی Room و سناریوهای مشترک وب و اندروید |
| ۴ | BUG-04 | ثبت تصمیم محصول و نتیجه تست ظرفیت‌های مرزی |
| ۵ | BUG-06 | تطبیق سند با طرح جاری، مستقل از تغییر کد |
| ۶ | BUG-07 و ARCH-02 | ثبت اندازه‌گیری و تصمیم مستدل برای تغییر یا حفظ وضعیت |

در پایان هر مرحله، پیش از شروع مرحله بعد، همین سند و مستندات مرتبط را به‌روز کنید. شناسه‌ها را ثابت نگه دارید. برای بستن هر مورد، تاریخ، لینک کامیت یا گزارش بررسی، آزمون اجراشده و نتیجه را کنار همان مورد ثبت کنید. انتشار روی هاست و تأیید روی دستگاه را جدا از اصلاح کد گزارش دهید.
<!-- SOURCE_END: CODE_AUDIT_AND_BUG_TRACKER.md -->


---

<a id="src-v5-remaining-tasks"></a>
## سند 2: `V5_REMAINING_TASKS.md` — چک‌لیست یکپارچه موارد باقیمانده معماری نسخه ۵

- **نام فایل اصلی:** `docs/V5_REMAINING_TASKS.md`
- **تعداد خطوط:** `112` · **اندازه:** `17527` بایت · **SHA-256:** `111610c2ba64e7b0ef8156daa8b2a5c7a7edb7686ddf89c8783613d7e32506bb`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_REMAINING_TASKS.md sha256=111610c2ba64e7b0ef8156daa8b2a5c7a7edb7686ddf89c8783613d7e32506bb bytes=17527 -->
# چک‌لیست یکپارچه موارد باقیمانده — معماری نسخه ۵ (Yadin Architecture v5)

تاریخ تنظیم: `2026-12-20` · به‌روزرسانی: `2026-12-23`  
وضعیت فعلی کد مخزن: **گام‌های ۱ تا ۵ و هر ۸ الزام سند `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md` در وب، اندروید و سرور پیاده‌سازی و در آزمون‌های قابل‌اجرای محلی سبز شده‌اند؛ اجرای CI گیت‌هاب، تعویض فلگ هاست به `bilingual` و تست عملی مالک محصول باقی مانده است.**  
اسناد مرجع:
- `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md` (چک‌لیست و وضعیت اجرای ۸ الزام نهایی + یادداشت انتشار اندروید و دستورالعمل هاست)
- `docs/yadin-db-new-architecture-proposal.md` (طرح نسخه ۵ نهایی)
- `docs/V5_STEP1_AUDIT_AND_CONTRACT.md` (ممیزی و قرارداد داده)
- `docs/V5_STEP2_CATALOG_REPORT.md` و `docs/V5_STEP2_AMBIGUITY_AUDIT.json` (کاتالوگ دوزبانه و ممیزی ابهام بذر `144`)
- `docs/V5_STEP3_REVIEW_REPORT.md` (موتور مرور دوزبانه و وضعیت تنبل)
- `docs/V5_STEP4_SHADOW_REPORT.md` و `docs/V5_STEP4_SHADOW_METRICS.json` (آزمون مقایسه سایه‌ای و بازگشت)
- `docs/V5_STEP5_CUTOVER_RUNBOOK.md` (دستورالعمل تعویض مسیر و بازگشت آنی)

---

## ۱. خلاصه وضعیت فعلی و آزمون‌های تأییدشده

| بخش | وضعیت | آخرین نتیجه تأییدشده |
| --- | --- | --- |
| بک‌اند و دیتابیس زنده (`021`/`022`/`023`/`024`، `V5CutoverConfig`، `SyncService`) | **تاییدشده روی سرور زنده** (`shadow` + `legacyDualWrite = true`، کاتالوگ ۱۴۵ با ۰ مغایرت) | `migrations: up_to_date`، `userCardStateTableReady: true`، `dualIdMismatch: 0` |
| آزمون‌های PHP و CI (`tests/run.php` و `validate-mariadb` و `stage2b-migration-maria`) | سبز در دور قبلی CI؛ در انتظار اجرای CI پس از آخرین تغییرات | اجرای خودکار در GitHub Actions |
| پایتون (آزمون‌های ممیزی، مهاجرت، سایه‌ای، گام ۵، الزامات ۸گانه و مدیریت فارسی) | کامل و سبز در کانتینر | **`72` موفق + `1` رد مشروط** (`73` کل؛ رد مشروط نبود فایل seed محلی) |
| وب (IndexedDB `v4`، `bilingualReview.js`، `clock.js`، صف یکتای `fa`، تفکیک آمار و کتابخانه مستقل) | کامل و سبز در کانتینر | **`91/91` موفق** (`node --test`) + **`0` خطای سینتکس** (`node --check`) |
| اندروید (`versionName = 3.6`، Room `v18`، `BilingualReviewEngine`، تفکیک آمار، حذف سوایپ، اصلاح استمرار و کاتالوگ `fa`) | کد، یادداشت انتشار و تست‌ها کامل؛ بیلد پیشین `193/193` سبز بود و تست‌های جدید در انتظار CI هستند | اعتبارسنجی XML و تراز کاتلین در کانتینر موفق؛ `:app:testDebugUnitTest` در GitHub Actions |

---

## ۲. اقدامات سرور زنده و گیتهاب

- [x] **اجرای آزمون‌های PHP در CI:** `php tests/run.php` و `validate-mariadb` سبز شد.
- [x] **اعمال مهاجرت‌های افزایشی روی MariaDB زنده:**
  - `021_bilingual_concepts_and_translations.sql` (`concepts: 38,140`، `translations: 29,260`، `catalog_id_mappings: 28,774`، `catalog_ambiguity_audit: 487`)
  - `022_user_card_state_v5.sql` (`user_card_state: 5,551` ردیف فعال در برابر `11,356` ردیف بدون تمرین در `user_difficulty_states`)
- [x] **بررسی سلامت API و گزارش حجم پایگاه داده:** `/api/v1/ready` (`migrations: "up_to_date"`، `userCardStateTableReady: true`، `rollbackReady: true`) و `/api/v1/admin/setup/status` (`migrationsReady: true`) و `storage/diagnostics` (`reviewedDifference: 0`، `warnings: []`) تایید شدند.
- [ ] **پشتیبان‌گیری کامل MariaDB** پیش از تغییر متغیر محیطی `V5_BILINGUAL_REVIEW_MODE` روی سرور عملیاتی.
- [ ] **اجرای نگهداری دوره‌ای دیتابیس (توصیه‌شده بر اساس گزارش `2026-12-21`):** پاک‌سازی توکن‌های منقضی (`accessTokens: 92/92` و `refreshTokens: 90/100` منقضی/لغوشده) و بهینه‌سازی فضای آزاد InnoDB (`~60 MB freeMb`) از بخش نگهداری پنل ادمین.
- [ ] **(اختیاری) اجرای کوئری‌های پیش‌پرواز اصلاح‌شده در phpMyAdmin** مندرج در بخش ۳ فایل `docs/V5_STEP5_CUTOVER_RUNBOOK.md` برای تفکیک دقیق `es` vs `fa`.
- [ ] **بیلد نهایی اندروید در GitHub Actions** و اطمینان از موفقیت بیلد انتشار با داده زنده سرور.

---

## ۳. فعال‌سازی مرحله‌ای و بازه پایش ۱۴ تا ۳۰ روزه

> **قانون ایمنی:** تا پایان حداقل **۱۴ روز** (و پیش‌فرض **۳۰ روز**) پایش پایدار و تأیید نهایی کارفرما، **هیچ جدول قدیمی** (`contents`، `user_learning_states`، `user_difficulty_states`) **نباید حذف شود** (`legacyCleanupPermitted = false`). همچنین فایل `021_bilingual_concepts_and_translations.sql` پس از ثبت روی سرور زنده نباید تغییر داده شود تا تطابق Checksum در `schema_migrations` حفظ گردد.

- [x] **مرحله ۱ — حالت سایه‌ای (`shadow`):** روی سرور فعال بود و سازگاری کلاینت وب (`resolveEffectiveV5CutoverMode`) و اندروید (`CloudSyncManager.syncServerV5CutoverSafely`) تأیید شد.
- [x] **افزودن ابزار مستقل مدیریت کاتالوگ فارسی (`FA`):** API امن `GET`/`PATCH /api/v1/admin/vocabulary/persian` (`PersianCatalogAdminService.php`) و پنل وب `adminPersianCatalogCard.js` با پشتیبانی از `dryRun: true`، ثبت نسخه و لاگ ممیزی بدون کپی فراداده از اسپانیایی اضافه شد.
- [~] **مرحله ۳ — فعال‌سازی کامل و پایش ۳۰ روزه:** خط ۱۷۰ `.github/workflows/deploy.yml` به `V5_BILINGUAL_REVIEW_MODE=bilingual` و `V5_LAZY_CARD_STATE_READS=true` (با حفظ `V5_LEGACY_DUAL_WRITE=true`) تغییر یافت؛ پس از پشتیبان‌گیری دیتابیس و استقرار، بررسی `/api/v1/ready` و پایش ۳۰ روزه آغاز می‌شود.
- [ ] **بازبینی پایان پایش:** تنها پس از پایان بازه ۱۴ تا ۳۰ روزه بدون خطای بازگشتی، تصمیم‌گیری جداگانه درباره خاموش‌کردن نوشتن دوگانه و پاک‌سازی جداول قدیمی.
- [ ] **بازگشت آنی (در صورت نیاز):** مطابق بخش ۵ فایل `docs/V5_STEP5_CUTOVER_RUNBOOK.md` (`V5_BILINGUAL_REVIEW_MODE=legacy`، `V5_LAZY_CARD_STATE_READS=false`، `V5_LEGACY_DUAL_WRITE=true`).

---

## ۴. تست دستی روی مرورگر و گوشی واقعی

- [ ] **وب (مرورگر واقعی):** ارتقای IndexedDB از نسخه `3` به `4` و ایجاد استور کاربری `userCardStates` بدون از دست رفتن پیشرفت موجود، بررسی ورود/خروج چندکاربره، مشاهده آمار مقایسه سایه‌ای در پنل مدیر، جهت `REVERSE` یکتاسازی‌شده در حالت `bilingual` و حالت آفلاین/آنلاین.
- [ ] **اندروید (دستگاه واقعی):** ارتقای Room از نسخه `16` به `17` و `18` روی داده واقعی کاربر، بررسی جهت `REVERSE` و آزمون چندگزینه‌ای با مسدودسازی فرامرحله‌ای، همگام‌سازی دوسویه `user_card_state` بین گوشی و وب پس از قطع و وصل اینترنت، و بررسی کارکرد بازگشت آنی به حالت `LEGACY`.

---

## ۵. بازبینی دستی موارد مبهم کاتالوگ (بذر نسخه `144`)

مطابق `docs/V5_STEP2_AMBIGUITY_AUDIT.json`، موارد زیر عمداً به‌صورت خودکار ادغام یا شکسته نشده‌اند تا کیفیت معنایی واژگان حفظ شود:

### الف) `5` جفت نیم‌فاصله (`ZWNJ`) — نیازمند انتخاب شکل معیار
| کلید نرمال‌شده | شکل الف (نمونه ES) | شکل ب (نمونه ES) |
| --- | --- | --- |
| `باقیمانده` | `باقیمانده` (`el resto`) | `باقی‌مانده` (`El residuo`) |
| `روبهرو` | `روبه‌رو` (`delante`, `Frente`) | `روبهرو` (`opuesto / opuesta`, `frontero / frontera`) |
| `صاحبخانه` | `صاحب‌خانه` (`el dueño / la dueña`, `el señor / la señora`, `el casero / la casera`) | `صاحبخانه` (`El propietario / la propietaria`) |
| `پاسخگو` | `پاسخگو` (`el responsable / la responsable`) | `پاسخ‌گو` (`el contestador`) |
| `گواهینامه رانندگی` | `گواهینامه رانندگی` (`Carnet`, `Permiso conducción`) | `گواهی‌نامه رانندگی` (`El permiso de conducir`) |

- [ ] تصمیم‌گیری درباره ادغام یا تفکیک هر یک از ۵ جفت بالا (به ویژه `پاسخگو`/`پاسخ‌گو` که از نظر معنایی نیز متفاوت است).

### ب) `487` مدخل ترکیبی فارسی (دارای جداکننده)
- تفکیک بر اساس نوع مدخل: **`244` `WORD`**، **`130` `PHRASE`**، **`113` `SENTENCE`**.
- [ ] بررسی تدریجی این مدخل‌ها (فهرست کامل در `docs/V5_STEP2_AMBIGUITY_AUDIT.json`) و تفکیک تنها مواردی که واقعاً دو معنای مستقل هستند و نباید به‌صورت یک رشته باقی بمانند.

---

## ۶. فهرست یکپارچه باگ‌ها و موارد تعویق‌افتاده (حل یکجا در مراحل ۳ و ۴)

- [x] **باگ مقایسه زمانی توکن‌ها و نگهداری در MariaDB (`NOW()` در برابر `UTC_TIMESTAMP()`):** در `src/Services/StorageDiagnosticsService.php` و `src/Services/DatabaseMaintenanceService.php` با `UTC_TIMESTAMP()` جایگزین شد (آزمون `test_p1_mariadb_diagnostics_and_maintenance_use_utc_timestamp` موفق).
- [x] **خواندن وضعیت `v5Cutover` از سرور در کلاینت اندروید (`android-reference`):** در `CloudApiClient.kt` متد `fetchReadyCutover()` اضافه شد، مدل `ServerV5CutoverDto` در `CloudModels.kt` تعریف گردید، وضعیت در `SettingsRepository.kt` ذخیره می‌شود و `CloudSyncManager.kt` در هر همگام‌سازی آن را فراخوانی می‌کند.
- [ ] **ارسال/تجمیع سرور-ساید لاگ‌های `shadowComparison` (اختیاری در دوره پایش):** اکنون آمار مقایسه سایه‌ای در نشست مرورگر وب ثبت و در پنل مدیر نمایش داده می‌شود؛ در صورت نیاز به تجمیع بین چند دستگاه، افزودن گزارش‌گیری سبک سمت سرور در دوره پایش بررسی شود.
- [x] **محدودیت موقعیت `AFTER` در مهاجرت‌های آتی MariaDB (درس آموخته از `021`):** فایل `021` با سازگاری صریح در `MigrationRunner.php` پایدار است و مهاجرت‌های `023` و `024` بدون استفاده از `AFTER` با موفقیت روی سرور اعمال شدند.
- [ ] **پاک‌سازی حروف عربی قدیمی (`ي`/`ى`/`ك`) در داده‌های قدیمی MariaDB:** در لایه کد برنامه و API نرمال‌سازی کامل فارسی/عربی فعال است؛ اسکریپت پاک‌سازی و ادغام ردیف‌های قدیمی حاوی `ي/ك` با تأیید کاربر در آینده انجام خواهد شد.
- [ ] **حذف ۵ کلید غیرحساس `V5_*` از `.env.example`:** در `V5CutoverConfig.php` پیش‌فرض ایمن دارند و در دوره پایش جهت مستندسازی حفظ می‌شوند.
- [x] **باگ نمایش تک‌معنایی در گزینه‌های آزمون ۴گزینه‌ای (عدم تجمیع چندمعنایی):** فیلد `combinedAnswerDisplay` در `BilingualQuizQuestion` و `BilingualPromptQuestion` در کلاینت‌های وب (`reviewEngine.js`، `bilingualReview.js`، `reviewViews.js`) و اندروید (`BilingualReviewEngine.kt` و `ReviewRepository.kt`) پیاده‌سازی شد. تمام معادل‌های معتبر هم در صورت پاسخ اشتباه و هم در پیام بازخورد پاسخ صحیح نمایش داده می‌شوند.
- [x] **باگ منطق و چیدمان کتابخانه در جهت معکوس (`REVERSE`):** در وب (`web/js/ui/views.js`) و اندروید (`LibraryScreen.kt` و `WordItemCard`)، در جهت `REVERSE` متن فارسی به عنوان صورت مدخل در بالا (RTL) با پرچم 🇮🇷 و ترجمه‌های اسپانیایی در پایین (LTR) با پرچم 🇪🇸 نمایش داده می‌شوند؛ دکمه تلفظ صوتی (TTS) فقط متن اسپانیایی را پخش می‌کند و برای متن فارسی صوت اسپانیایی پخش نمی‌شود.
- [x] **باگ عدم تطابق شمارش تعداد کلمات در جهت معکوس (`REVERSE`):** تابع `resolveActivePromptPool` در `web/js/core/reviewEngine.js` اضافه شد و توابع `computeDashboardStats`، `computeReviewSetupCounts` و `renderLibraryView` از آن استفاده می‌کنند تا تعداد واژگان فعال در جهت معکوس دقیقاً بر اساس ۲۵٬۰۳۷ مدخل یکتای فارسی محاسبه شود.

---

## ۷. تکمیل موتور چندزبانه مستقل از زبان (`docs/MULTILINGUAL_LEARNING_AUDIT.md`)

### الف) وضعیت ۵ مرحله اجرایی
- [x] **مرحله ۱ — آزمون‌های پذیرش/اولویت و هم‌راستاسازی مستندات:** خط مبنای سبز وب و پایتون حفظ شد، ماتریس هم‌ترازی قابلیت‌های آموزشی فارسی تدوین و مستندات مرجع به‌روز شدند.
- [x] **مرحله 2A — رفع نشت رابطه مختلط و ممیزی MariaDB:** قرارداد مشترک `buildRelationValidityClause()` و جداسازی دامنه‌های شخصی و عمومی، ممیزی بدون نشت و حفظ دو کوئری مستقل.
- [x] **مرحله 2B — اعمال مهاجرت‌های 023 و 024 روی سرور زنده:** اصلاح ۷ رابطه معیوب در `023` و تعریف ساختار مستقل یادگیری فارسی با کلید `uq_user_card_state_prompt_target` در `024`. اعمال موفق روی دیتابیس عملیاتی با نسخه کاتالوگ ۱۴۵ و ۰ مغایرت شناسه‌ها.
- [x] **مرحله ۳ — یکپارچه‌سازی کامل سرور، وب و اندروید مرجع:**
  - سرور: متد `findUserCardStateRow` در `SyncService.php` برای تطابق اولویت‌دار بر اساس `(user_id, prompt_entry_id, target_language)` و گزارش تجمیعی آشتی در `getCutoverStatus()`.
  - وب: پیاده‌سازی `resolveActivePromptPool`، اولویت‌بندی سه‌باکتی جهت مقابل، یکپارچه‌سازی شاخص‌های کتابخانه و پیشخوان با صف یکتای فارسی، نمایش `combinedAnswerDisplay` و رفع باگ‌های حالت سایه‌ای و آزمون چندگزینه‌ای.
  - اندروید: پیاده‌سازی کامل استقلال جهت و صف فارسی در `ReviewRepository.kt` و `BilingualReviewEngine.kt`، تفکیک پرچم‌ها و متن‌های کتابخانه در `LibraryScreen.kt`، دریافت خودکار وضعیت کات‌اور از `/api/v1/ready` در `CloudApiClient.kt` و ذخیره در `SettingsRepository.kt`.
- [x] **مرحله ۴ — آزمون‌های خودکار و راستی‌آزمایی برابری (Parity & Acceptance):**
  - اجرای ۹۰ آزمون جاوااسکریپت (`tests/*.test.mjs`) با موفقیت ۱۰۰٪ (`90/90 pass`) و `node --check` بدون خطا.
  - اجرای ۶۷ آزمون پایتون (`66` موفق + `1` رد مشروط نبود فایل seed محلی).
  - اعتبارسنجی XML منابع اندروید و تراز سینتکس فایل‌های کاتلین بدون خطا؛ تست‌های جدید اندروید و PHP در GitHub Actions CI اجرا می‌شوند.
- [ ] **مرحله ۵ — فعال‌سازی هاست و تست عملی نهایی توسط مالک محصول روی گوشی و مرورگر:**
  - عبور بیلد GitHub Actions، پشتیبان‌گیری از MariaDB و تغییر `.github/workflows/deploy.yml` به `V5_BILINGUAL_REVIEW_MODE=bilingual` و `V5_LAZY_CARD_STATE_READS=true` (با حفظ `V5_LEGACY_DUAL_WRITE=true`).
  - راستی‌آزمایی تجربه کاربری در وب و اندروید طبق `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md` و `docs/V5_STEP5_CUTOVER_RUNBOOK.md`.
<!-- SOURCE_END: V5_REMAINING_TASKS.md -->


---

<a id="src-multilingual-remaining-requirements"></a>
## سند 3: `MULTILINGUAL_REMAINING_REQUIREMENTS.md` — الزامات باقی‌مانده آموزش فارسی و اسپانیایی

- **نام فایل اصلی:** `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md`
- **تعداد خطوط:** `173` · **اندازه:** `29381` بایت · **SHA-256:** `f71163a3519e7d11a69b69682cb91fce7f7f2dca9f6b429ea1525c7ad747613a`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: MULTILINGUAL_REMAINING_REQUIREMENTS.md sha256=f71163a3519e7d11a69b69682cb91fce7f7f2dca9f6b429ea1525c7ad747613a bytes=29381 -->
# یادین | الزامات باقی‌مانده آموزش فارسی و اسپانیایی

ثبت در ۲۲ دسامبر ۲۰۲۶ · به‌روزرسانی پیاده‌سازی در ۲۳ دسامبر ۲۰۲۶ · وضعیت: **کد و تست‌های خودکار هر ۸ مورد تکمیل شده؛ `deploy.yml` به حالت `bilingual` + `lazyCardStateReads=true` (با حفظ `V5_LEGACY_DUAL_WRITE=true`) تغییر کرده و پنل/API مستقل مدیریت کاتالوگ فارسی (`FA`) اضافه شده است؛ در انتظار پشتیبان‌گیری دیتابیس، استقرار CI و تست عملی مالک محصول** · دامنه وب، اندروید و سرور

این سند برای ادامه مراحل ۳ تا ۵ است. تمام چک‌باکس‌های بسته‌شده (`[x]`) بر اساس کد واقعی روی دیسک و تست‌های خودکار تأیید شده‌اند؛ موارد عملیاتی هاست (پشتیبان‌گیری دیتابیس، استقرار روی سرور زنده و بررسی `/api/v1/ready`) و تست عملی مالک محصول روی دستگاه واقعی عمداً باز (`[ ]`) نگه داشته شده‌اند.

## نقطه شروع

مهاجرت‌های ۰۲۳ و ۰۲۴ روی سرور اجرا شده‌اند. در زمان ثبت سند، نسخه عمومی ۱۴۵ شامل ۱۳٬۴۵۷ مدخل اسپانیایی، ۲۵٬۰۳۷ مدخل فارسی و ۲۹٬۱۸۳ پیوند ترجمه بود. این اعداد فقط تصویر همان نسخه‌اند. شمارنده‌ها باید از داده جاری محاسبه شوند. در فایل `.github/workflows/deploy.yml` (خط ۱۷۰) پیکربندی استقرار به `V5_BILINGUAL_REVIEW_MODE=bilingual`، `V5_LAZY_CARD_STATE_READS=true` و `V5_LEGACY_DUAL_WRITE=true` به‌روز شده است تا پس از استقرار، موتور جدید با حفظ کامل بازگشت آنی و بدون از دست رفتن داده فعال شود. همچنین مدیریت مستقل کاتالوگ فارسی (مرحله ۱ تا ۲۰، سختی پایه، نقش دستوری، دسته اصلی و حالت نفی) در سرور و پنل وب ادمین اضافه شده است و هیچ فراداده‌ای از اسپانیایی کپی نمی‌شود.

مراجع مرتبط

- [قرارداد آموزش چندزبانه و برنامه مراحل](MULTILINGUAL_LEARNING_AUDIT.md)
- [گزارش اجرای مرحله ۲B](V5_STAGE2B_IMPLEMENTATION_REPORT.md)
- [چک‌لیست معماری نسخه ۵](V5_REMAINING_TASKS.md)
- [دستورالعمل تعویض مسیر گام ۵](V5_STEP5_CUTOVER_RUNBOOK.md)
- [مشخصات مشترک برنامه](Yadin-Specification.md)

اولویت فعلی فارسی و اسپانیایی است. افزودن زبان سوم خارج از این مرحله است. زبان پرسش و پاسخ باید از داده و جهت انتخابی تعیین شوند.

## هشت مورد قابل پیگیری

### ۱. شمارش مستقل مدخل‌های جهت فعال

**مشکل:** شمارنده معکوس ممکن است تعداد مدخل‌های اسپانیایی را نشان دهد. در وب، شمارش فارسی به حالت موتور و آماده‌بودن نمایه دوزبانه وابسته است.

**رفتار و راهکار:** واحد شمارش، شناسه یکتای مدخل پرسش است. در وب، تابع مشترک `resolveActivePromptPool` در `web/js/core/reviewEngine.js` برای پیشخوان (`computeDashboardStats`)، تنظیمات مرور (`computeReviewSetupCounts`)، کتابخانه (`views.js`) و ساخت جلسه استفاده می‌شود و تا آماده شدن `bilingualCatalog.faById` در حالت `bilingual` پرچم `catalogPreparing: true` را برمی‌گرداند تا عدد اسپانیایی یا صفر ساختگی جایگزین نشود. در اندروید، `VocabularyRepository` و `ReviewRepository` (`isBilingualReverseActive`، `TranslationDao.getActiveFaPromptCount()` و `isCatalogReadyForDirection`) شمارش یکتای مدخل پرسش را رعایت می‌کنند و `HomeScreen.kt`، `ReviewSetupScreen.kt` و `LibraryScreen.kt` وضعیت بارگذاری را نمایش می‌دهند.

- [x] با سه واژه اسپانیایی متصل به یک مدخل فارسی، در حالت فارسی به اسپانیایی فقط یک پرسش شمرده شود. هر پیوند تکراری بی‌اثر باشد (`web/js/core/reviewEngine.js`، `web/js/domain/bilingualReview.js`، `BilingualReviewEngine.kt`، `BilingualReviewEngineTest.kt`، `tests/multilingual-priority-and-acceptance.test.mjs`).
- [x] در دامنه و فیلتر یکسان، شمارنده آماده با تعداد شناسه‌های قابل انتخاب پیش از محدودیت اندازه جلسه برابر باشد. تمرین‌شده و تمرین‌نشده در مجموع برابر کل همان مجموعه باشند (`computeDashboardStats`، `computeReviewSetupCounts`، `tests/domain-algorithms.test.mjs`).

### ۲. کتابخانه مستقل با همه معادل‌ها

**مشکل:** جابه‌جایی متن و پرچم در ردیف اسپانیایی، ردیف مستقل فارسی ایجاد نمی‌کند. مسیرهای اصلی وب `filterConcepts` و `renderLibraryRows` و در اندروید `VocabularyRepository` و `WordItemCard` در `LibraryScreen.kt` هستند.

**رفتار و راهکار:** در وب، `buildReverseFaPromptPool` (`web/js/domain/bilingualReview.js`) برای هر شناسه یکتای فارسی همه معادل‌های یکتای اسپانیایی را به همراه `note` هر ترجمه تجمیع می‌کند؛ `views.js` (`renderLibraryView`، `renderLibraryRows`، `buildWordDetailModal`) و `main.js` (`savePersonalWord` / `deletePersonalWord`) روی ردیف فارسی دوزبانه برچسب «نسخه خواندنی دوزبانه» و نگهبانی فقط‌خواندنی اعمال می‌کنند و در زمان آماده‌سازی کاتالوگ پیام صریح نمایش می‌دهند. در اندروید، `LibraryScreen.kt` (`WordItemCard`) و `WordDetailScreen.kt` (`isReadOnlyConcept`، `word_readonly_bilingual_badge`، `word_target_translations_header`) پرچم، جهت متن (`RTL`/`LTR`)، تلفظ اسپانیایی (`TTS`) و وضعیت مستقل مدخل را رعایت می‌کنند.

- [x] در نمونه «خانه» یک ردیف فارسی و زیر آن «Casa، Hogar، Vivienda» دیده شود. جست‌وجوی هر معادل همان ردیف را پیدا کند. در جهت مقابل هر سه مدخل اسپانیایی مستقل بمانند (`bilingualReview.js`، `views.js`، `LibraryScreen.kt`، `tests/multilingual-priority-and-acceptance.test.mjs`).
- [x] سطح، سختی، وضعیت یادگیری، تمرکز و سررسید ردیف به همان مدخل و جهت تعلق داشته باشند. اطلاعات شخصی کاربر دیگر نمایش داده نشود (`resolveActivePromptPool` با `currentUserId`، `WordDetailScreen.kt`، `test_remaining_requirements_android_and_web_independent_fa_library_read_only_and_preparing_guard`).

### ۳. تکمیل و فعال‌سازی موتور مستقل در هر دو جهت

**مشکل:** در حالت مقایسه‌ای، ساخت صف جدید لزوماً به معنای استفاده از آن در جلسه واقعی نیست.

**رفتار و راهکار:** انتخاب پرسش، نمایش گزینه‌ها، ثبت پاسخ، زمان‌بندی و گزارش در سرور (`SyncService.php` با `findUserCardStateRow` روی کلید `(user_id, prompt_entry_id, target_language)` و مهاجرت `024`)، وب (`bilingualReview.js` و `reviewEngine.js`) و اندروید (`BilingualReviewEngine.kt` و `ReviewRepository.kt`) به مدخل پرسش و جهت/زبان مقصد متصل شده‌اند و اولویت سه‌بخشی مرور جهت مقابل فقط هنگام انتخاب صف اعمال می‌شود.

- [x] در چهارگزینه‌ای هر معادل معتبر پذیرفته شود. هیچ معادل معتبر دیگری گزینه غلط محسوب نشود. پس از پاسخ همه معادل‌ها نمایش داده شوند و فقط یک تلاش ثبت شود (`combinedAnswerDisplay` در `bilingualReview.js`، `reviewViews.js`، `BilingualReviewEngine.kt`، `ReviewRepository.kt`).
- [x] یک پاسخ به «خانه» فقط وضعیت فارسی به اسپانیایی همان کاربر را تغییر دهد. پاسخ‌های چندگانه به تعداد پیوندها تکثیر نشوند (`V5CutoverConfigTest.kt`، `test_08_option_a_casa_then_hogar_updates_only_prompt_concept_not_targets_or_links`).
- [x] پیش از اعلام تکمیل، حالت مؤثر موتور در وب، اندروید و سرور و مسیر بازگشت مستند شود. تغییر تنظیمات عملیاتی موضوع اجرای جداگانه است (جزئیات دقیق در بخش «وضعیت مؤثر موتور و دستورالعمل فعال‌سازی هاست» پایین همین سند ثبت شده است).

### ۴. ارتقای نصب‌های قدیمی اندروید

**ریسک:** نسخه کاتالوگ سرور، نسخه ساختار پایگاه محلی و نسخه APK سه مفهوم جدا هستند. دریافت فهرست جدید به‌تنهایی کد و ساختار محلی را ارتقا نمی‌دهد.

**راهکار:** پایگاه محلی اندروید روی Room نسخه `18` (`YadinDatabase.kt`) دارای مسیر ارتقای بدون حذف از نسخه `1` تا `18` است (`MIGRATION_16_17` برای `languageCode`/`fullText`/`translations`/`catalog_migration_audit` و `MIGRATION_17_18` برای `user_card_state` با بک‌فیل تنبل فقط برای کارت‌های تمرین‌شده/غیپیش‌فرض). پایگاه وب روی IndexedDB نسخه `4` (`web/js/core/db.js`) ارتقا می‌یابد. هنگام قطع شبکه آخرین داده سالم خواندنی است (`syncServerV5CutoverSafely` خطای شبکه را نادیده می‌گیرد) و ارسال تلاش‌ها با شناسه تلاش (`reviewAttemptId`) در سرور (`SyncService.php`) و کلاینت تکرارناپذیر است.

- [x] بدون حذف برنامه، پاک‌کردن داده یا بازسازی مخرب، واژه‌های شخصی، تاریخچه، تنظیمات، صف ارسال‌نشده، تسلط و سررسیدهای معتبر حفظ شوند (`YadinDatabase.kt` `MIGRATION_1_2`..`MIGRATION_17_18`، `web/js/core/db.js`، `test_android_v18_schema_and_migration_static_parity`؛ تأیید عملی ارتقای درجا روی دستگاه واقعی در بخش پایانی باز است).
- [x] سوابق مبهم به همه ترجمه‌ها کپی نشوند. برخورد چندبه‌یک با شواهد ناکافی به مرور تأییدی برسد و تنزل دائمی خودکار رخ ندهد (`024_multilingual_learning_architecture_v5.sql`، `MIGRATION_17_18`، `test_022_reverse_reconciliation_conservation_contract`).
- [x] نسخه‌های مبدا، حداقل APK سازگار و رفتار کلاینت قدیمی تا زمان ارتقا در یادداشت انتشار مشخص شوند (بخش «یادداشت انتشار و ارتقای نصب‌های قدیمی اندروید» در ادامه همین سند).

### ۵. تفکیک آمار حساب از آمار جهت یادگیری

**خطای گزارش‌شده:** کاربر پس از تغییر جهت، بدون هیچ پاسخی در جهت جدید، همچنان حدود ۷۰٪ پیشرفت می‌بیند.

در وب (`web/js/core/reviewEngine.js` `computeDashboardStats` و `web/js/ui/views.js`) و اندروید (`DomainModels.kt`، `AdvancedStatistics.kt`، `VocabularyRepository.kt`، `StatisticsViewModel.kt`، `HomeScreen.kt`، `ProgressScreen.kt`، `RetentionGaugeCard.kt` و `strings.xml`) شاخص‌های حساب از شاخص‌های جهت فعال به‌طور کامل جدا شده‌اند. در وب، `latestHydrateSeq` در `web/js/main.js` مانع نشستن نتیجه دیررس جهت قبلی روی جهت جدید می‌شود.

- [x] در جهتی با واژگان موجود و بدون تلاش، پیشرفت ۰٪، آموخته و تمرین‌شده صفر، دقت و ماندگاری «بدون سابقه» باشند. برای کاتالوگ خالی «واژه‌ای موجود نیست» نمایش داده شود (`hasDirectionHistory`، `isCatalogEmpty`، `RetentionMetrics.hasSamples`، `views.js`، `ProgressScreen.kt`، `ViewModelsLogicTest.kt`، `tests/domain-algorithms.test.mjs`).
- [x] مثال پذیرش: در جهت اول ۷ مدخل آموخته از ۱۰ مدخل یعنی ۷۰٪. پس از تغییر به جهت بدون سابقه، پیشرفت ۰٪ است. روزهای متوالی، فعالیت امروز، سهمیه و تحقق هدف ثابت‌اند. بازگشت به جهت اول دوباره ۷۰٪ را نشان دهد (`ViewModelsLogicTest.kt`، `tests/domain-algorithms.test.mjs`).
- [x] عنوان «تعداد تمرین‌ها» از «تعداد واژه‌های تمرین‌شده» جدا باشد. هر دو بخش حساب و جهت، دامنه و بازه زمانی خود را صریح نشان دهند («کل حساب — همه جهت‌ها» و «آمار جهت فعال» در `views.js` و `ProgressScreen.kt` / `strings.xml`، پوشش‌داده‌شده در `test_remaining_requirements_account_vs_direction_stats_separation_android_and_web`).

### ۶. اصلاح صفرشدن روزهای متوالی در اندروید

**مشکل:** روزهای متوالی گاهی در اندروید صفر دیده می‌شود.

**راهکار:** هر دو کلاینت از تعریف مشترک روز محلی و استخراج از تمام تلاش‌های معتبر و یکتای کل حساب استفاده می‌کنند (`ClockAndDayMath.kt`: `calculateStreakDays`، `calculateBestStreakDays`، `countDistinctActiveDays` و معادل وب در `web/js/domain/clock.js`). رویدادهای آفلاین و همگام‌شده با `reviewAttemptId` / `id` یکتاسازی می‌شوند (`deduplicateHistoryRecords` در `web/js/main.js` و `computeDashboardStats` در `web/js/core/reviewEngine.js`). تا تکمیل بارگذاری اولیه (`!statistics.isLoaded` در اندروید / `!state.statsHydrated` در وب)، وضعیت بارگذاری نمایش داده می‌شود و صفر قطعی نشان داده نمی‌شود.

- [x] اگر زنجیره تا دیروز ۴۵ روز بوده، امروز قبل از نخستین پاسخ ۴۵ با نشان خاکستری بماند. نخستین پاسخ معتبر در هر جهت آن را ۴۶ و نشان را نارنجی کند (`HomeScreen.kt`، `views.js`، `app.css`، `ClockAndDayMathTest.kt`، `tests/domain-algorithms.test.mjs`).
- [x] پاسخ‌های بیشتر همان روز در جهت یا دستگاه دیگر آن را ۴۷ نکنند. تغییر جهت، بازکردن کارت و نمایش پشت آن هیچ روزی اضافه نکند (`ClockAndDayMathTest.kt`، `tests/domain-algorithms.test.mjs`).
- [x] وقفه یک روز کامل، عبور از نیمه‌شب و همگام‌سازی دیرهنگام در دو کلاینت نتیجه یکسان داشته باشند (`ClockAndDayMathTest.kt`، `tests/domain-algorithms.test.mjs`).

### ۷. بی‌اثر شدن کامل کشیدن افقی فلش‌کارت

**مشکل:** در نسخه بررسی‌شده اندروید، `FlashcardScreen.kt` پس از برگرداندن کارت با عبور حرکت از آستانه ۱۵۰ پیکسل امتیاز ثبت می‌کرد.

**راهکار:** در `FlashcardScreen.kt` هرگونه کشیدن افقی کارت و ثبت پاسخ با سوایپ حذف شده است؛ لمس عمدی کارت فقط برای برگرداندن کارت فعال است و پاسخ فقط با فشردن صریح دکمه‌های ارزیابی ثبت می‌شود. در وب (`web/js/ui/reviewViews.js`) نیز هیچ شنونده کشیدن افقی (`touchstart`/`touchmove`/`touchend`/`pointermove`) وجود ندارد.

- [x] روی هر دو سمت کارت، کشیدن کوتاه، بلند، سریع یا آهسته به چپ و راست هیچ تغییری در کارت، پاسخ یا شماره سؤال ایجاد نکند (`FlashcardScreen.kt`، `reviewViews.js`).
- [x] تاریخچه، امتیاز، سختی، لایتنر، FSRS، SM-2، سررسید، زنجیره، هدف، سهمیه و صف همگام‌سازی تغییر نکنند (`test_remaining_requirements_flashcard_swipe_removed_on_android_and_web`).
- [x] این قرارداد در وب و اندروید و هر دو جهت برقرار باشد. افزودن حرکت جایگزین لازم نیست (`tests/multilingual-priority-and-acceptance.test.mjs`، `test_remaining_requirements_flashcard_swipe_removed_on_android_and_web`).

### ۸. یکسان‌سازی وب، اندروید و سرور

- [x] **سرور:** `SyncService.php` شناسه تلاش (`reviewAttemptId`)، کاربر، زبان پرسش، زبان پاسخ و مدخل (`user_id`, `prompt_entry_id`, `target_language`) را سازگار نگه می‌دارد؛ ارسال تکراری همان تلاش اثری مضاعف ندارد و وضعیت داده‌های مبهم قدیمی در `024_multilingual_learning_architecture_v5.sql` و `docs/V5_STAGE2B_IMPLEMENTATION_REPORT.md` مستند شده است.
- [x] **وب:** `resolveActivePromptPool`، `buildReverseFaPromptPool`، `computeDashboardStats`، `computeReviewSetupCounts` و `latestHydrateSeq` در `web/js/core/reviewEngine.js`، `web/js/domain/bilingualReview.js`، `web/js/domain/clock.js`، `web/js/main.js`، `web/js/ui/views.js` و `web/js/ui/reviewViews.js` همگام‌سازی شده‌اند.
- [x] **اندروید:** `ClockAndDayMath.kt`، `DomainModels.kt`، `AdvancedStatistics.kt`، `VocabularyRepository.kt`، `ReviewRepository.kt`، `StatisticsViewModel.kt`، `HomeScreen.kt`، `ProgressScreen.kt`، `ReviewSetupScreen.kt`، `LibraryScreen.kt`، `WordDetailScreen.kt`، `FlashcardScreen.kt` و `MainActivity.kt` طبق همان قرارداد هم‌تراز شده‌اند.
- [x] **هم‌ترازی قراردادی:** تست‌های تطابق مشترک وب/اندروید/پایتون برای ورودی‌های برابر بدون شکست عبور می‌کنند؛ تطابق عملی نهایی پس از انتشار روی دستگاه واقعی بر عهده مالک برنامه است.

---

## وضعیت مؤثر موتور و دستورالعمل فعال‌سازی هاست (مورد ۳ و ۸)

| لایه | حالت پیش‌فرض کد | منبع وضعیت مؤثر جاری | وضعیت در مخزن |
| --- | --- | --- | --- |
| **سرور PHP (`V5CutoverConfig.php`)** | `legacy` + `lazyCardStateReads=false` + `legacyDualWrite=true` | متغیرهای `.env` تولیدشده در خط ۱۷۰ `.github/workflows/deploy.yml` | **`bilingual`** (`V5_BILINGUAL_REVIEW_MODE=bilingual`, `V5_LAZY_CARD_STATE_READS=true`, `V5_LEGACY_DUAL_WRITE=true`) — اعمال روی سرور زنده با استقرار بعدی |
| **وب (`reviewEngine.js`)** | `v5BilingualReviewMode='legacy'` | `resolveEffectiveV5CutoverMode(settings, serverCutover)` — در حالت پیش‌فرض محلی `legacy`، مقدار `/api/v1/ready` را می‌پذیرد | به‌طور خودکار تابع سرور است؛ پس از دیپلوی وارد حالت **`bilingual`** می‌شود |
| **اندروید (`V5CutoverConfig.kt`)** | `LEGACY` + `lazyCardStateReads=false` + `legacyDualWrite=true` | `CloudSyncManager.syncServerV5CutoverSafely()` از `/api/v1/ready` مقدار را در `settingsDao` ذخیره می‌کند | پس از نخستین همگام‌سازی موفق، تابع مقدار `reviewMode` سرور است (آفلاین پیش از اولین همگام‌سازی: آخرین مقدار ذخیره‌شده یا `LEGACY`) |

### پیکربندی فعال در `.github/workflows/deploy.yml` (خط ۱۷۰)

پیکربندی استقرار به مقادیر امن `bilingual` برای دوره پایش ۳۰ روزه تغییر یافته است:

- `V5_BILINGUAL_REVIEW_MODE=bilingual`
- `V5_LAZY_CARD_STATE_READS=true`
- `V5_LEGACY_DUAL_WRITE=true`

### ابزار مدیریت مستقل کاتالوگ فارسی (`FA`) برای مدیر سیستم

- **مسیرهای سرور (`src/App.php`، `src/Controllers/VocabularyController.php`، `src/Services/PersianCatalogAdminService.php`):**
  - `GET /api/v1/admin/vocabulary/persian` (فیلتر بر اساس `q`، `classification`، `stage`، `difficulty`، `ambiguity`، `cursor`، `limit`)
  - `PATCH /api/v1/admin/vocabulary/persian` (ویرایش مستقل `priorityStage`، `defaultDifficulty`، `grammarRole`، `isNegative` و `primaryCategoryId` با پشتیبانی از `dryRun: true`، تراکنش اتمی، ثبت یک `vocabulary_revisions` جدید، ثبت `vocabulary_changes` و لاگ `AuditLogger`)
- **پنل وب مدیریت (`web/js/ui/adminPersianCatalogCard.js`، `web/js/ui/adminView.js`، `web/js/ui/adminDirectory.js`، `web/js/main.js`، `web/js/core/api.js`):**
  - بخش «مدیریت مستقل کاتالوگ فارسی (مرحله و سختی)» در تب محتوای پنل مدیریت با نمایش تمام معادل‌های اسپانیایی هر کلمه فارسی، ویرایش تک‌ردیفی و دسته‌ای، پیش‌نمایش قبل از ثبت و حفاظت کامل از داده (بدون کپی از اسپانیایی؛ مدخل‌های بررسی‌نشده `UNCLASSIFIED` می‌مانند).
- **انتشار امن تغییرات مستقل فارسی به کاربران وب و اندروید:**
  - `VocabularyQueryService::getChanges()` اکنون بر اساس `c.language_code = :lang` و `payload_json.languageCode` ایزوله است تا تغییرات فارسی هرگز به صف دلتای اسپانیایی کلاینت‌های قدیمی نشت نکند و `PersianCatalogAdminService` رکورد کامل مفهوم فارسی را در `vocabulary_changes` می‌نویسد.
  - فید سبک `GET /api/v1/vocabulary/persian-metadata` فقط مدخل‌های فارسی سفارشی‌شده را برمی‌گرداند تا وب (`sync.js`، `bilingualReview.js`، `main.js`) و اندروید (`CloudModels.kt`، `CloudApiClient.kt`، `TranslationDao.kt`، `CloudSyncManager.kt`) بدون دانلود تمام ۲۵٬۰۰۰+ مدخل و بدون دست‌زدن به داده‌های شخصی یا اسپانیایی، مراحل و فراداده مستقل فارسی را دریافت کنند.

> **هشدار ایمنی:** مقدار `V5_LEGACY_DUAL_WRITE=true` را در کل دوره پایش (حداقل ۱۴ تا ۳۰ روز) **به هیچ وجه `false` نکنید** و هیچ جدول قدیمی (`contents`، `user_learning_states`، `user_difficulty_states`) را حذف نکنید.

### مسیر بازگشت آنی (Instant Rollback)

1. برگرداندن `.env` سرور (یا خط ۱۷۰ `.github/workflows/deploy.yml` + دیپلوی مجدد) به:
   - `V5_BILINGUAL_REVIEW_MODE=legacy` (یا `shadow`)
   - `V5_LAZY_CARD_STATE_READS=false`
   - `V5_LEGACY_DUAL_WRITE=true`
2. بررسی `https://yadin.manico.es/yadin/api/v1/ready` برای اطمینان از `v5Cutover.reviewMode` و `rollbackReady: true`.
3. کلاینت‌های وب و اندروید در اولین درخواست `/api/v1/ready` به‌طور خودکار به حالت سرور برمی‌گردند و به لطف نوشتن دوگانه هیچ سابقه یا ردیفی از دست نمی‌رود.

---

## یادداشت انتشار و ارتقای نصب‌های قدیمی اندروید (مورد ۴)

- **نسخه هدف APK:** `versionName = 3.6` (`android-reference/version-name.txt`)، `versionCode >= 180`، `minSdk = 26` (Android 8.0+)، `targetSdk = 34` (`android-reference/app/build.gradle.kts`).
- **مسیر ارتقای پایگاه محلی (Room):** نسخه دیتابیس `18` (`YadinDatabase.kt`)؛ ارتقای درجا و غیرمخرب برای تمامی نسخه‌های مبدا از **Room نسخه `1` تا `17`** تعریف شده است (`MIGRATION_1_2` تا `MIGRATION_16_17` و `MIGRATION_17_18`).
  - `MIGRATION_16_17`: افزودن `languageCode`/`fullText` به `concepts` و ساخت جداول `translations` و `catalog_migration_audit`.
  - `MIGRATION_17_18`: ساخت جدول `user_card_state` و انتقال تنبل فقط برای کارت‌های تمرین‌شده/دارای وضعیت غیپیش‌فرض.
  - داده‌های محفوظ در ارتقای درجا (بدون حذف برنامه یا پاک‌سازی داده): واژه‌های شخصی، تاریخچه مرورها، تنظیمات کاربر، صف ارسال‌نشده همگام‌سازی (`sync_outbox`)، تسلط و سررسیدهای معتبر.
- **رفتار کلاینت قدیمی APK تا پیش از به‌روزرسانی کاربر:**
  - چون `V5_LEGACY_DUAL_WRITE=true` در سرور فعال است و جداول قدیمی حفظ شده‌اند، کلاینت‌های قدیمی‌تر همچنان با جداول همگام‌سازی قبلی بدون خطای پایگاه کار می‌کنند و تلاش‌هایشان از بین نمی‌رود.
  - بلافاصله پس از نصب نسخه جدید روی APK قبلی و اتصال به شبکه، `CloudSyncManager` وضعیت `v5Cutover` را از `/api/v1/ready` دریافت می‌کند و سوابق را با سرور هم‌تراز می‌سازد؛ در حالت آفلاین آخرین داده سالم محلی بدون پاک‌شدن قابل استفاده باقی می‌ماند.

---

## شواهد راستی‌آزمایی خودکار (۲۳ دسامبر ۲۰۲۶)

| مجموعه آزمون | نتیجه اجرا | توضیح صادقانه محیط |
| --- | --- | --- |
| بررسی سینتکس کل فایل‌های وب (`find web/js -name '*.js' -print0 \| xargs -0 -n1 node --check`) | **موفق (`0` خطا)** | اجراشده در همین کانتینر |
| آزمون‌های واحد و قرارداد وب (`node --test tests/*.test.mjs`) | **`91/91` موفق** | اجراشده در همین کانتینر |
| آزمون‌های پایتون ممیزی، پذیرش، کات‌اور و مدیریت فارسی (`python3 -m unittest discover -s tests -p "test_*.py" -v`) | **`72` موفق + `1` رد مشروط** (`73` کل) | مورد ردشده فقط مربوط به نبود فایل seed محلی اختیاری است |
| بررسی XML منابع اندروید (`strings.xml`)، تراز کروشه/پرانتز و ممیزی import فایل‌های کاتلین تغییریافته/اصلی | **موفق** (خطای `Unresolved reference` برای `ReviewType` و `getReviewTypeIcon` در `ProgressScreen.kt` برطرف شد) | اجراشده در همین کانتینر |
| بیلد و آزمون اندروید (`./gradlew :app:testDebugUnitTest`)، آزمون PHP (`tests/run.php`) و MariaDB (`validate-mariadb`) | **در انتظار اجرای GitHub Actions CI** | به دلیل نبود Gradle/Java/PHP/MariaDB در این کانتینر، اجرای آن‌ها در CI گیت‌هاب انجام می‌شود |

---

## چک‌لیست اقدامات عملیاتی و تأیید نهایی مالک محصول (باز)

- [ ] عبور کامل گردش‌کار GitHub Actions پس از push (شامل `:app:testDebugUnitTest`، `tests/run.php` و `validate-mariadb`).
- [ ] گرفتن پشتیبان کامل از دیتابیس زنده MariaDB پیش از استقرار نسخه فعال `bilingual`.
- [x] تغییر خط ۱۷۰ `.github/workflows/deploy.yml` از `shadow` به `V5_BILINGUAL_REVIEW_MODE=bilingual` و `V5_LAZY_CARD_STATE_READS=true` (با حفظ `V5_LEGACY_DUAL_WRITE=true`).
- [ ] بررسی `/api/v1/ready` روی سرور زنده پس از استقرار (`reviewMode = "bilingual"`, `lazyCardStateReads = true`, `legacyDualWrite = true`, `rollbackReady = true`).
- [ ] بررسی و دسته‌بندی تدریجی مدخل‌های `UNCLASSIFIED` فارسی از بخش «مدیریت مستقل کاتالوگ فارسی» در پنل وب مدیریت (با حفظ ۵ جفت نیم‌فاصله و ۴۸۷ مدخل ترکیبی تا بازبینی معنایی).
- [ ] تست عملی نهایی مالک برنامه روی مرورگر وب و گوشی اندروید واقعی (شامل ارتقای درجا از APK قبلی، زنجیره روزهای متوالی، تغییر جهت بدون نشت آمار، حذف سوایپ فلش‌کارت، پنل مدیریت فارسی و همگام‌سازی آفلاین/آنلاین دو کلاینت).

<!-- SOURCE_END: MULTILINGUAL_REMAINING_REQUIREMENTS.md -->


---

<a id="src-v5-step5-cutover-runbook"></a>
## سند 4: `V5_STEP5_CUTOVER_RUNBOOK.md` — گزارش و دستورالعمل تعویض مسیر گام ۵ (Cutover Runbook)

- **نام فایل اصلی:** `docs/V5_STEP5_CUTOVER_RUNBOOK.md`
- **تعداد خطوط:** `123` · **اندازه:** `13207` بایت · **SHA-256:** `2c94e63d9e5fc8e77a1ed378c3b0c4c2d2b4c58e041bafb57c6329b99c5ad6bb`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STEP5_CUTOVER_RUNBOOK.md sha256=2c94e63d9e5fc8e77a1ed378c3b0c4c2d2b4c58e041bafb57c6329b99c5ad6bb bytes=13207 -->
# گزارش و دستورالعمل تعویض مسیر گام ۵ — معماری نسخه ۵ (Architecture v5 Cutover Runbook)

تاریخ: `2026-12-20`  
وضعیت کد: **آماده تعویض مسیر کنترل‌شده پشت کلیدهای برگشت‌پذیر (پیش‌فرض ایمن: `legacy` + `legacyDualWrite = true`)**  
جداول قدیمی: **کاملاً دست‌نخورده** (`contents`، `learning_states`، `difficulty_states` و جداول هم‌خانواده تا پایان دوره پایش حفظ می‌شوند)

---

## ۱. تصمیم‌های تأییدشده

1. **قاعده گروه‌های مبهم `N -> 1`:** محافظه‌کارانه (`conservative`) — انتخاب پایین‌ترین مرحله و نزدیک‌ترین سررسید بدون ترکیب پارامترهای FSRS.
2. **دوره پایش پیش از پاک‌سازی:** حداقل **۱۴ روز** و پیش‌فرض **۳۰ روز** پس از فعال‌سازی عملیاتی؛ پیش از پایان این بازه و تأیید نهایی هیچ جدول قدیمی حذف نمی‌شود (`legacyCleanupPermitted = false`).

---

## ۲. تغییرات پیاده‌سازی‌شده در هر سه لایه

### بک‌اند (PHP / MariaDB)
- `src/Support/V5CutoverConfig.php` — مدیریت متغیرهای محیطی با پیش‌فرض‌های کاملاً برگشت‌پذیر:
  - `V5_BILINGUAL_REVIEW_MODE=legacy` (`legacy` | `shadow` | `bilingual`)
  - `V5_LAZY_CARD_STATE_READS=false`
  - `V5_LEGACY_DUAL_WRITE=true`
  - `V5_N_TO_ONE_RULE=conservative`
  - `V5_MONITORING_WINDOW_DAYS=30` (محدود شده بین `14` تا `365`)
- `.env.example` — مستندسازی کلیدهای غیرحساس فوق.
- `src/App.php` — افزودن بخش افزایشی `v5Cutover` به پاسخ `/api/v1/ready` شامل وضعیت آماده بودن جدول `user_card_state` و `rollbackReady`.
- `src/Services/SyncService.php` — افزودن متدهای `getCutoverStatus()` و `readUserCardStateMap(int $userId)` (فقط زمانی فعال می‌شوند که `V5_LAZY_CARD_STATE_READS=true` و جدول `user_card_state` موجود باشد؛ در غیر این صورت `null` برمی‌گرداند تا خواندن قدیمی بدون خطا ادامه یابد).

### وب (JavaScript / IndexedDB)
- `web/js/core/reviewEngine.js`:
  - افزودن کلیدهای `v5BilingualReviewMode`، `v5LazyCardStateReads`، `v5LegacyDualWrite`، `v5NToOneRule` و `v5MonitoringWindowDays` به `DEFAULT_SETTINGS` و اعتبارسنجی در `mergeSettings()`.
  - افزودن `resolveReviewCutoverMode(settings)` برای بازگشت آنی به `legacy` در برابر مقادیر نامعتبر.
  - اتصال برگشت‌پذیر `buildQuizQuestion()` به `buildBilingualQuizQuestion()` در حالت `bilingual` (با حذف فرامرحله‌ای گزینه‌های انحرافی و بازگشت به فلش‌کارت با `null`) و گزارش متادیتای `shadowComparison` در حالت `shadow`.
  - در `recordReviewAnswer()`: در حالت `shadow` یا `bilingual`، آبجکت تنبل `userCardState` را برمی‌گرداند و هم‌زمان نوشتن دوگانه در `learningStates` و `difficultyStates` را تا زمانی که `v5LegacyDualWrite !== false` حفظ می‌کند. ارسال `user_card_state` به صف همگام‌سازی فقط با `v5EnqueueUserCardStateSync === true` فعال می‌شود.

### اندروید (Kotlin / Room v18)
- `domain/config/V5CutoverConfig.kt` — enum `BilingualReviewCutoverMode` (`LEGACY` / `SHADOW` / `BILINGUAL`) و کلاس پیکربندی با پیش‌فرض ایمن.
- `data/repository/SettingsRepository.kt` — جریان‌های خواندن و متدهای تنظیم برگشت‌پذیر برای حالت مرور دوزبانه، خواندن تنبل و نوشتن دوگانه.
- `domain/algorithm/BilingualReviewEngine.kt` — افزودن `resolveQuizWithCutover(...)` جهت مسیریابی ایمن و بازگشت خودکار در نبود ترجمه یا حالت `LEGACY`، و `buildReversePromptQueue(...)` برای صف یکتاسازی‌شده فارسی در جهت `REVERSE`.
- `data/local/dao/TranslationDao.kt` — افزودن `getAllActiveTranslations()` برای ساخت شاخص دوسویه صف معکوس.
- `data/repository/ReviewRepository.kt` — افزودن `resolveV5CutoverConfig()`، اتصال `generateQuizQuestions()` به `TranslationDao` در حالت‌های `SHADOW` و `BILINGUAL` برای مسدودسازی فرامرحله‌ای همه معادل‌های معتبر، و `loadDeduplicatedReversePromptQueue(...)` (ترکیب `es` و `fa` بدون تکیه بر فیلتر `es`-محور `getAllConcepts()`).
- همگام‌سازی دوسویه `user_card_state`: `SyncPayloadBuilder.kt` (`ENTITY_USER_CARD_STATE = "user_card_state"` با اولویت `10` و `userCardStatePayload(...)`)، `SyncOutboxRecorder.kt` (`recordUserCardState(...)` با ادغام صف)، ارسال شرطی در `ReviewRepository.kt` فقط در حالت `BILINGUAL` با `lazyCardStateReads = true`، و ادغام کشش در `CloudSyncManager.kt` با قواعد `lastAttemptAt`/`lastDeviceId`، حفظ یکنواخت `hasReachedVeryHard` و `maxOf` روی شمارنده‌های تجمعی و `rev`.

### تکمیل‌های وب (اتصال UI، صف معکوس یکتا و همگام‌سازی دوسویه)
- `web/js/main.js` و `web/js/ui/reviewViews.js` — ساخت تنبل `state.bilingualCatalog` در حالت‌های `shadow`/`bilingual`، نگهداری و بازیابی `state.userCardStateMap` از IndexedDB و عبور `v5CutoverMode`/`bilingualCatalog`/`currentUserId` به `buildReviewSession` و `buildQuizQuestion` (با نگاشت خودکار `es -> fa` در جهت `REVERSE`).
- `web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js` — افزودن `buildReverseFaPromptPool(...)` و استفاده در `buildReviewSession()` در حالت `direction === 'REVERSE'` و `bilingual` (تنظیم `promptLanguage: 'fa'` و `deduplicatedReverseQueue: true`)؛ ذخیره محلی `userCardState` در استور `userCardStates` هنگام ثبت پاسخ در حالت غیر `legacy`.
- `web/js/core/db.js`، `web/js/core/sync.js` و `web/js/main.js` — ارتقای `DB_VERSION = 4` با استور کاربری `userCardStates`، افزودن `user_card_state` به اولویت ارسال (`8`) و ادغام صف آفلاین، همگام‌سازی دوسویه Push/Pull در `_applyPulledChange()` با قاعده `lastAttemptAt`/`lastDeviceId` و شمارنده‌های غیرکاهشی.

---

## ۳. چک‌لیست پیش‌پرواز روی MariaDB زنده (فقط‌خواندنی)

بخش اصلی این آمار هم‌اکنون در گزارش حجم دیتابیس پنل ادمین و خروجی `/api/v1/ready` تأیید شده است. در صورت نیاز به بررسی مستقیم در phpMyAdmin، از کوئری‌های دقیق زیر استفاده کنید:

```sql
-- ۱) تأیید اجرای مهاجرت‌های 021 و 022
SELECT version, applied_at
FROM schema_migrations
WHERE version IN ('021_bilingual_concepts_and_translations.sql', '022_user_card_state_v5.sql')
ORDER BY version;

-- ۲) وضعیت شمارش جداول جدید در برابر قدیمی
SELECT
  (SELECT COUNT(*) FROM concepts WHERE language_code = 'es') AS es_concepts,
  (SELECT COUNT(*) FROM concepts WHERE language_code = 'fa') AS fa_concepts,
  (SELECT COUNT(*) FROM translations WHERE deleted_at IS NULL) AS active_translations,
  (SELECT COUNT(*) FROM user_card_state WHERE deleted_at IS NULL) AS lazy_card_states,
  (SELECT COUNT(*) FROM user_learning_states) AS legacy_learning_rows,
  (SELECT COUNT(*) FROM user_difficulty_states) AS legacy_difficulty_rows;

-- ۳) گروه‌های مبهم حل‌نشده پیش از فعال‌سازی کاربران واقعی
SELECT audit_kind, status, COUNT(*) AS cnt
FROM catalog_ambiguity_audit
GROUP BY audit_kind, status
ORDER BY cnt DESC;

-- ۴) جلسات باز و وضعیت کارت‌های تنبل
SELECT status, COUNT(*) AS cnt FROM user_review_sessions GROUP BY status;
SELECT direction, COUNT(*) AS cnt FROM user_card_state WHERE deleted_at IS NULL GROUP BY direction;
```

---

## ۴. مراحل فعال‌سازی تدریجی (Staged Rollout)

1. **مرحله ۰ — آماده‌سازی (`legacy`):** استقرار کد با مقادیر پیش‌فرض، اجرای مهاجرت‌های `021` تا `024`، بررسی پاسخ `/api/v1/ready` (`v5Cutover.userCardStateTableReady = true` و `rollbackReady = true`). *(تکمیل و تاییدشده روی سرور زنده)*
2. **مرحله ۱ — مقایسه سایه‌ای (`shadow` — انجام‌شده):** تا پیش از فعال‌سازی نهایی، `V5_BILINGUAL_REVIEW_MODE=shadow` با `V5_LAZY_CARD_STATE_READS=false` و `V5_LEGACY_DUAL_WRITE=true` روی سرور فعال بود و کلاینت وب و اندروید از `/api/v1/ready` تبعیت کردند.
3. **مرحله ۲ — آزمایش محدود و آماده‌سازی کلاینت‌ها:** کلاینت‌های قدیمی اندروید (پیش از APK `3.6` / `versionCode >= 180` / Room `v18`) به لطف حفظ `V5_LEGACY_DUAL_WRITE=true` بدون خرابی به کار ادامه می‌دهند و پس از ارتقای درجا سوابقشان هم‌تراز می‌شود.
4. **مرحله ۳ — فعال‌سازی کامل و بازه پایش ۳۰ روزه (اعمال‌شده در `.github/workflows/deploy.yml` خط ۱۷۰):**
   پیش از push/دیپلوی، از MariaDB پشتیبان کامل بگیرید. مقادیر خط ۱۷۰ اکنون روی حالت `bilingual` تنظیم شده‌اند:
   - `V5_BILINGUAL_REVIEW_MODE=bilingual`
   - `V5_LAZY_CARD_STATE_READS=true`
   - `V5_LEGACY_DUAL_WRITE=true` *(در کل دوره پایش ۱۴ تا ۳۰ روزه حتماً `true` بماند)*
   پس از دیپلوی، `/api/v1/ready` باید `v5Cutover.reviewMode = "bilingual"`, `lazyCardStateReads = true`, `legacyDualWrite = true` و `rollbackReady = true` را برگرداند. هیچ جدول قدیمی پیش از پایان دوره پایش و تأیید نهایی مالک محصول حذف نمی‌شود.

---

## ۵. دستورالعمل بازگشت آنی (Rollback Runbook)

به دلیل حفظ کامل نوشتن دوگانه در کل بازه پایش، بازگشت بدون از دست رفتن هیچ مروری انجام می‌شود:

1. تغییر متغیرهای سرور (خط ۱۷۰ `.github/workflows/deploy.yml` و اجرای مجدد دیپلوی) به:
   - `V5_BILINGUAL_REVIEW_MODE=legacy` *(یا `shadow` در صورت نیاز به حفظ جمع‌آوری سایه‌ای)*
   - `V5_LAZY_CARD_STATE_READS=false`
   - `V5_LEGACY_DUAL_WRITE=true`
2. کلاینت‌های وب (`resolveEffectiveV5CutoverMode`) و اندروید (`CloudSyncManager.syncServerV5CutoverSafely`) در اولین فراخوانی `/api/v1/ready` به‌صورت خودکار به حالت سرور برمی‌گردند (یا در صورت تنظیم دستی، `v5BilingualReviewMode = 'legacy'` و `v5LazyCardStateReads = false` قرار دهید).
3. راستی‌آزمایی `https://yadin.manico.es/yadin/api/v1/ready` برای اطمینان از `v5Cutover.reviewMode` و `rollbackReady = true`.
4. هیچ داده‌ای در `user_card_state`، `translations` یا جداول قدیمی حذف نشود تا علت مغایرت بررسی گردد.

---

## ۶. نتایج راستی‌آزمایی خودکار

| مجموعه آزمون | نتیجه |
| --- | --- |
| پایتون (`python3 -m unittest discover -s tests -p "test_*.py" -v`) | **`72` موفق + `1` رد مشروط** (`73` کل؛ مورد ردشده مربوط به نبود فایل seed محلی اختیاری است) |
| وب (`node --test tests/*.test.mjs` + `node --check`) | **`91/91` موفق** (`0` خطای سینتکس) |
| اندروید (`:app:testDebugUnitTest -PexcludeLiveSeedSync=true`) و PHP (`tests/run.php` + `validate-mariadb`) | پس از افزودن تست‌های نهایی (`ClockAndDayMathTest`، `ViewModelsLogicTest`، `BilingualReviewEngineTest`) اجرای آن‌ها توسط **GitHub Actions CI** انجام می‌شود؛ اعتبارسنجی محلی XML و ساختار کاتلین موفق بوده است |

> **یادآوری صادقانه محدودیت محیط:** به دلیل نبود Gradle/Java، `php` CLI و سرور زنده MariaDB در این کانتینر، عبور بیلد GitHub Actions CI، پشتیبان‌گیری دیتابیس و آزمون عملی مالک محصول روی گوشی/مرورگر واقعی پیش از تعویض `V5_BILINGUAL_REVIEW_MODE=bilingual` الزامی است.

برای پیگیری وضعیت ۸ الزام تکمیلی، سند `docs/MULTILINGUAL_REMAINING_REQUIREMENTS.md` و برای چک‌لیست یکپارچه موارد باقیمانده، فایل `docs/V5_REMAINING_TASKS.md` را ببینید.

<!-- SOURCE_END: V5_STEP5_CUTOVER_RUNBOOK.md -->


---

<a id="section-2-architecture"></a>
# بخش ۲ — اسناد معماری، قراردادهای آموزشی و بهینه‌سازی پایگاه داده (۵ سند)


---

<a id="src-yadin-db-new-architecture-proposal"></a>
## سند 5: `yadin-db-new-architecture-proposal.md` — پیشنهاد نهایی معماری پایگاه داده یادین — نسخه ۵

- **نام فایل اصلی:** `docs/yadin-db-new-architecture-proposal.md`
- **تعداد خطوط:** `339` · **اندازه:** `44701` بایت · **SHA-256:** `f73d2de356836eabc5de49b4690e4ea914729ffd37e9e4bc655e74ce176747e6`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: yadin-db-new-architecture-proposal.md sha256=f73d2de356836eabc5de49b4690e4ea914729ffd37e9e4bc655e74ce176747e6 bytes=44701 -->
# معماری پایگاه داده یادین | نسخه ۵ نهایی برای شروع پیاده‌سازی

**۲۰ دسامبر ۲۰۲۶ · راهنمای پیاده‌سازی Gemini**

**هدف قطعی:** فارسی و اسپانیایی هر دو مدخل آموزشی مستقل داشته باشند. اگر «خانه» در ده کارت آمده، کاربر در مرور معکوس باید بتواند از خود «خانه» به همه معادل‌های معتبر و مجاز برسد، حتی اگر در بعضی کارت‌ها ترجمه دوم باشد. معیار موفقیت، صحت و یکپارچگی داده، یادگیری دوسویه و حفظ پیشرفت است. افزایش حجم به‌تنهایی دلیل رد طرح نیست.

**قاعده قطعی یادگیری (گزینه A).** دانستن هر یک از معادل‌های معتبر کافی است. اگر کاربر برای «خانه» فقط casa را بداند، پاسخ صحیح است و الگوریتم فعال یک بار وضعیت «خانه» را به‌روز می‌کند. hogar و vivienda برای آموزش نمایش داده می‌شوند. وضعیت مستقل این سه واژه در جهت اسپانیایی به فارسی تغییر نمی‌کند. «یادگرفته‌شده» یعنی موفقیت طبق الگوریتم در پاسخ به مدخل، بدون تضمین تسلط بر تمام معادل‌ها. امتیاز جزئی، لایتنر مستقل پیوند و الزام به تمرین همه معادل‌ها منتفی است.

**از کجا شروع کنیم؟** قرارداد داده و آزمون‌های بخش ۵ را پیش از تغییر رفتار بنویسید. طراحی و پیاده‌سازی آزمایشی می‌تواند شروع شود. اجرای مهاجرت روی داده واقعی به گزارش تطبیق و آزمون بازگشت وابسته است. این سند مجوز حذف تاریخچه یا انتشار روی سرور زنده نیست.

## ۱. مسئله و دامنه

در مسیر فعلی، سؤال معکوس از ترجمه‌های یک کارت اسپانیایی ساخته می‌شود. در نتیجه یک ترجمه فارسی ممکن است چند بار پرسیده شود و پاسخ معتبر کارت دیگر جا بماند. یک ردیف مشترک برای متن، به‌تنهایی این مشکل را حل نمی‌کند. هویت مدخل باید از پایگاه داده تا انتخاب سؤال، محاسبه پاسخ، آمار و همگام‌سازی ثابت بماند.

## ۲. اصول طراحی

1. داده ثابت (مدخل‌ها، پیوندهای ترجمه، روابط) فقط یک بار و فشرده ذخیره شود.
2. داده شخصی فقط برای کلمه‌هایی ساخته شود که کاربر تمرین کرده است.
3. رویدادها (پاسخ‌ها) فقط به اندازه نیاز عملیاتی نگهداری شوند؛ بعد از آن فقط خلاصه بماند.
4. هر چیزی که سهمیه اشتراک، آمار یا همگام‌سازی به آن وابسته است باید قبل از حذف تاریخچه جایگزین شود.
5. قابلیت آفلاین و ادغام چنددستگاهی حفظ شود.

---

## ۳. معماری و قرارداد اجرا

### ۳٫۱ کاتالوگ دوسویه

در نسخه ۳٫۱، `meanings` متن مشترک را یک بار نگه می‌داشت و `concept_meanings` امکان جست‌وجوی چندبه‌چند را می‌داد. محدودیت آن بود که متن فارسی فقط برای صرفه‌جویی ذخیره می‌شد و هویت سؤال و پیشرفت همچنان به کارت اسپانیایی وابسته بود. کلید (concept_id, position) نیز جلوی تکرار همان پیوند در دو جایگاه را نمی‌گیرد. تغییر نام جدول‌ها به‌تنهایی این مشکل را حل نمی‌کند.

**مبنای فنی اجرا** یک جدول مشترک برای مدخل‌های هر دو زبان است. جدول موجود `concepts` با ستون زبان توسعه یابد تا شناسه‌های اسپانیایی حفظ شوند. نام منطقی prompt_word_id به شناسه همین جدول اشاره می‌کند. خواندن داده‌های قدیمی، گزارش‌ها، فهرست مراحل و شمارش واژگان اسپانیایی باید زبان را صریحاً لحاظ کنند.

| جزء | داده و قاعده |
|---|---|
| مدخل‌ها (`concepts`) | شناسه داخلی، شناسه عمومی پایدار، زبان، متن کامل، نوع، دامنه مالکیت، وضعیت و نسخه. هر واژه یا عبارت مستقل فارسی و اسپانیایی قابل جست‌وجو، انتخاب و مرور باشد. |
| ترجمه‌ها (`translations`) | یک پیوند برای هر جفت معتبر با دو شناسه مدخل، دامنه، ترتیب نمایش در هر جهت، یادداشت کاربرد و منبع. در مدل دوزبانه، یکتایی روی دامنه و جفت (es_id, fa_id) و ایندکس معکوس با fa_id در ابتدا. زبان دو سر و وجود مدخل کنترل شود. |
| محتوای تکمیلی | تلفظ و مثال عمومی متعلق به مدخل؛ توضیح کاربرد خاص، مثال ترجمه و ترتیب متعلق به پیوند. چند شاهد برای یک پیوند، چند جواب جدا نمی‌سازد. |
| روابط زبانی | قواعد همین بخش برای هر دو زبان برقرار است. ترجمه با مترادف، مشابه آوایی و رابطه صرفی تفاوت دارد. |

**یکتایی و ویرایش.** در هر دامنه، زبان و متن کامل با مقایسه دقیق بررسی شوند. موارد یکسان واجد شرایط به یک مدخل ارجاع دهند. اختلاف «ی/ي»، «ک/ك»، نیم‌فاصله، فاصله و اعراب برای بازبینی گزارش شود. شباهت نوشتاری مجوز ادغام خودکار نیست؛ از جمله si/sí، el/él، tu/tú و mas/más. هش فقط ابزار جست‌وجو است. عبارت چندکلمه‌ای مثل «کانون خانواده» یک مدخل است. ردیف حاوی چند ترجمه با جداکننده مبهم برای بررسی علامت بخورد. حذف یک ترجمه از یک کارت فقط همان پیوند را قطع کند. اصلاح سراسری متن مشترک باید با نمایش دامنه اثر انجام شود. پیوند خصوصی نباید به کاربران دیگر یا کاتالوگ عمومی نشت کند.

**مثال آموزشی فرضی**

| شناسه و مدخل | پیوندهای فارسی به ترتیب نمایش |
|---|---|
| ۱ · casa | ۴ خانه، ۵ منزل |
| ۲ · hogar | ۴ خانه، ۵ منزل، ۷ کانون خانواده |
| ۳ · vivienda | ۴ خانه، ۶ مسکن |

هفت مدخل و هفت پیوند کافی است. در جهت معکوس «خانه» یک سؤال با casa، hogar و vivienda است؛ «منزل» به casa و hogar و «مسکن» به vivienda می‌رسد. پاسخ‌ها از تمام پیوندهای فعال و مجاز همان مدخل خوانده می‌شوند. هم‌پوشانی ترجمه دلیل ساخت خودکار SYNONYM یا قابل‌جایگزینی بودن در هر جمله نیست.

**چندمعنایی در هر دو زبان.** برای «شیر» می‌توان leche (خوراکی)، león (حیوان) و grifo (آب) را کنار هم نشان داد. برای banco نیز «بانک» و «نیمکت» با مثال قابل نمایش‌اند. اگر سؤال جمله یا قید کاربرد ندارد، هیچ معادل معتبر را غلط نگیریم. در سؤال بافت‌دار، تنها در صورت وجود شواهد کافی پاسخ را محدود کنیم. مدل مستقل senses گزینه توسعه آینده است؛ برای شروع، یادداشت و مثال روی پیوند بررسی شود. ساختار شش‌جدولی قبلی همچنان الزام نیست.
#### روابط کلمات

- **روابط متقارن** (مترادف، متضاد، شباهت آوایی، شباهت نوشتاری): هر جفت فقط یک بار، با `source_id < target_id`.
- **روابط جهت‌دار** (مصدر به فعل صرف‌شده، کلمه پایه به مشتق، کلی به جزئی، مفرد به جمع): جهت حفظ می‌شود، `source_id` مبدأ و `target_id` مقصد است و ترتیب عددی شناسه‌ها اهمیتی ندارد.
- **کلید اصلی:** `(owner_scope, source_id, target_id, type)` و فقط یک ایندکس ثانویه روی `target_id`.
- **ستون‌های `source` و `confidence` حفظ می‌شوند** (ورود seed و همگام‌سازی از آن‌ها استفاده می‌کنند).
- **نسخه و حذف نرم:** برای روابط مشترک لازم نیست (با نسخه واژگان به‌روز می‌شوند)؛ برای روابط شخصی کاربر حفظ می‌شود.
#### ایجاد هم‌زمان در دو دستگاه

اگر دو دستگاه آفلاین یک مدخل شخصی با مالک، زبان و متن دقیقاً یکسان ساختند، سرور در یک تراکنش شناسه پایدار موجود را برگرداند و شناسه موقت دوم را به آن نگاشت کند. قید یکتا باید برای دامنه عمومی نیز مؤثر باشد. پیوندها، ارجاعات جلسه و صف تلاش‌ها پیش از حذف ارجاع موقت بازنویسی شوند. تلاش‌ها با شناسه خودشان فقط یک بار پردازش شوند. اختلاف یادداشت‌ها یا نوع مدخل بدون ثبت تعارض بازنویسی نشود.

### ۳٫۲ انتخاب سؤال، فیلتر و آزمون

1. ابتدا همه پیوندهای فعال و قابل دسترس سؤال را بخوانید. فهرست پاسخ‌های معتبر را از مجموعه محدودتر هدف تمرین جدا کنید. انتخاب سؤال، شمارنده آماده مرور و ساخت جلسه باید همان مجموعه شناسه‌های یکتای سؤال را مبنا بگیرند.
2. قاعده برای [سیستم مرور](REVIEW_SELECTION_SYSTEM.md) (**به‌روزرسانی ممیزی چندزبانه `2026-12-21` در `MULTILINGUAL_LEARNING_AUDIT.md`:**): انتخاب مرحله آموزشی، سختی و فیلترها بر پایه **پروفایل مستقل خود زبان سؤال (`prompt_stage` روی مدخل `es` در `es -> fa` و روی مدخل `fa` در `fa -> es` یا `UNCLASSIFIED`)** انجام می‌شود، نه از روی مرحله ترجمه‌ها. اگر «خانه» دارای مرحله مستقل ۴ باشد و به `casa` (مرحله ۱) و `vivienda` (مرحله ۱۰) وصل باشد، در مسیر `fa -> es` با فیلتر مرحله ۴ سؤال «خانه» انتخاب می‌شود و در مسیر `es -> fa` با فیلتر مرحله ۱ صرفاً `casa` انتخاب می‌شود. همه معادل‌های مجاز مقصد (از جمله مرحله ۱۰) برای نمایش پس از پاسخ و مسدودسازی گزینه‌های غلط آزمون در تمام مراحل در دسترس‌اند. ممنوعیت رتبه‌بندی اضافه درون یک مرحله، پذیرش یک معادل معتبر (گزینه A)، عدم تغییر خودکار وضعیت ترجمه‌های مقصد، و اجرای اولویت سه‌باکتی جهت مقابل (بخش مصوب `MULTILINGUAL_LEARNING_AUDIT.md`) پابرجاست.
4. افزودن معادل جدید فقط مجموعه پاسخ و نسخه کاتالوگ را تغییر می‌دهد. سررسید، سطح، دشواری، آمار و پارامترهای FSRS یا SM-2 مدخل قبلی ثابت می‌ماند. حذف آخرین پیوند فعال، سؤال را تا بازگشت پاسخ معتبر از صف خارج می‌کند و سابقه باقی می‌ماند.
5. API، وب و اندروید برای هر سؤال شناسه پایدار، زبان مقصد، نسخه کاتالوگ و مجموعه کامل معادل‌های مجاز را به‌طور یکسان تفسیر کنند. بارگیری ناقص صفحات یا کش قدیمی نباید مبنای ساخت گزینه غلط باشد. تا تکمیل داده، سؤال ناقص را نسازید. گزینه‌ها بر اساس متن نمایشی نیز تکراری نباشند.
6. در چهارگزینه‌ای، انتخاب تنها گزینه معتبر نمایش‌داده‌شده صحیح است، حتی اگر معادل اول نباشد. در فلش‌کارت، یادآوری یک معادل برای اعلام موفقیت کافی است. نمایش پاسخ به‌خودی‌خود تلاش محسوب نمی‌شود. در صورت وجود ورودی آزاد، پاسخ با کل مجموعه معتبر تطبیق داده شود. پاسخ به جلسه آفلاین با نسخه سؤال هنگام طرح سنجیده شود. تغییر بعدی کاتالوگ نتیجه ثبت‌شده را عوض نکند.

### ۳٫۳ شواهد کد و نقاط تغییر برای پیاده‌سازی

بررسی ایستای شاخه main در زمان تدوین. شماره خطوط راهنماست؛ پیش از تغییر، تابع و نسخه جاری دوباره بررسی شود. این جدول نتیجه آزمون اجرایی نیست.

| مسیر | رفتار مشاهده‌شده و تغییر مورد انتظار |
|---|---|
| [VocabularyQueryService.php، ۲۶۲ به بعد](../src/Services/VocabularyQueryService.php#L262-L300) | سرور contents را بر اساس concept_id گروه‌بندی می‌کند. قرارداد دریافت مدخل‌ها و پیوندها باید دسترسی معکوس کامل حتی میان صفحات مختلف و سازگاری کلاینت قبلی را پوشش دهد. |
| [reviewEngine.js، ۹۱–۱۳۰](../web/js/core/reviewEngine.js#L91-L130) | extractConceptTexts و getPromptAndAnswer در جهت معکوس primaryFa و primaryEs همان کارت را انتخاب می‌کنند. answerList هم محدود به همان کارت است. سؤال باید از شناسه فارسی و پاسخ‌ها از تمام پیوندهای معتبر ساخته شوند. |
| [گزینه‌سازی وب](../web/js/core/reviewEngine.js#L1170-L1275) | مقایسه با پاسخ اصلی به‌تنهایی کافی نیست. پیش از امتیازدهی گزینه‌ها کل مجموعه پاسخ‌های معتبر حذف شود. |
| [ReviewRepository.kt، ۱۲۹۳–۱۳۳۱](../android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L1293-L1331) | اندروید contentsByConcept را با item.conceptId می‌خواند و در معکوس ترجمه‌های فارسی را کنار هم و sourceVariants همان کارت را به‌عنوان پاسخ می‌آورد. [گزینه‌سازی](../android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L1629-L1795) و شناسه پاسخ صحیح هم باید با مدل جدید تطبیق یابد. |
| [ConceptDao](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/ConceptDao.kt#L147-L151) و [LearningDao](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/LearningDao.kt#L69-L79) | خواندن محتوا و وضعیت فعلاً وابسته به conceptId و برای پیشرفت به direction نیز وابسته است. جست‌وجوی معکوس آفلاین، انتخاب، شمارنده و ذخیره نتیجه با کلید جدید بررسی شوند. |
| [YadinDatabase.kt](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L547-L552) | Room نسخه ۱۶ قبلاً برای priorityStage استفاده شده است. مهاجرت بعدی از نسخه واقعی روز اجرا آغاز شود. اگر همچنان ۱۶ است، مسیر ۱۶ به ۱۷ آزموده شود. |

دامنه بررسی تکمیلی مجری: ثبت و ویرایش گروهی مدیر، انتشار و افزایش نسخه کاتالوگ، seed، لغات شخصی، حذف پیوند، کش وب، جلسات نیمه‌تمام و ارسال تلاش آفلاین. این موارد چک‌لیست بررسی هستند و به‌عنوان باگ تأییدشده گزارش نشده‌اند.

### ۳٫۴ وضعیت کارت کاربر

وضعیت یادگیری و دشواری باید یک هویت مشترک داشته باشند. ادغام فیزیکی دو جدول را می‌توان مستقل از تغییر کلید انجام داد.

**کلید منطقی** برای `user_card_state` برابر `(user_id, prompt_entry_id, target_language)` است (در متون قدیمی از نام منطقی `prompt_word_id` برای `prompt_entry_id` استفاده شده است). زبان سؤال از خود مدخل `concepts.language_code` مشخص می‌شود و `target_language` از همان دامنه کد زبان کاتالوگ می‌آید؛ شناسه عمومی وضعیت (`public_id`) نیز برای هر مسیر یکتا است. در طرح اولیه `022`، `(user_id, concept_id, direction)` تعریف شده بود که در مهاجرت افزایشی جدید به `(user_id, prompt_entry_id, target_language)` و پشتیبانی مستقل هر جهت تبدیل می‌شود و `NORMAL`/`REVERSE` فقط در لایه سازگاری درخواست‌های قدیمی `es`/`fa` باقی می‌مانند. سطح کاربر و دستاوردها به تفکیک مسیر ثبت می‌شوند و سهمیه روزانه در سطح حساب بین مسیرها مشترک است.

مثال: casa یادگرفته‌شده، hogar هفتگی، vivienda روزانه و «خانه» ماهانه. پاسخ به «خانه» فقط وضعیت همان سؤال در مسیر `(fa -> es)` را تغییر می‌دهد. نمایش سه معادل به معنی سه پاسخ، سه مصرف سهمیه یا یادگیری خودکار هر سه نیست؛ ولی تمرین واقعی در یک مسیر، اولویت خواندنی انتخاب مدخل‌های پیوندشده را در جهت مقابل (بدون انتقال تسلط یا تغییر سررسید) طبق قاعده سه‌باکتی بالا می‌برد.

| ستون | توضیح |
|---|---|
| stage | DAILY، WEEKLY، MONTHLY، LEARNED |
| last_review_day، next_review_day | شماره روز (به‌جای متن ۱۰ نویسه‌ای) |
| difficulty | EASY تا VERY_HARD |
| consecutive_correct، consecutive_wrong | شمارنده‌های سختی |
| has_reached_very_hard | حفظ رفتار فعلی |
| total_reviews، total_correct، lapses | آمار هر کلمه بدون تاریخچه |
| sm2_*، fsrs_* | پارامترهای الگوریتم فعال |
| rev | شماره تغییر برای همگام‌سازی (بخش ۳٫۶) |

نکات:
- ساخت ردیف فقط هنگام اولین پاسخ (lazy). کلمه دست‌نخورده ردیف ندارد، و تمام محاسباتی که امروز از جدول وضعیت شروع می‌شوند (مثل `LearningDao`) باید با نبود ردیف سازگار شوند.
- پیشرفت جهت عادی و معکوس مستقل می‌ماند.
- حذف شناسه‌های تکراری فقط پس از اثبات نگاشت پایدار در seed، همگام‌سازی و بازیابی دستگاه قدیمی بررسی شود.
- ستون‌های `monthly_wrong_count` و `has_path_failure` اضافه نمی‌شوند، چون در کد فعلی (سرور، Room، وب) وجود ندارند و مربوط به تصمیم‌های قدیمی الگوریتم بودند.
### ۳٫۵ آمار، سهمیه و تاریخچه

هر پاسخ ثبت‌شده فقط یک تلاش است. مصرف سهمیه مطابق سیاست فعلی اشتراک و حداکثر یک بار برای همان تلاش است. تعداد مدخل‌های یکتای یادگرفته‌شده برای هر جهت جداگانه محاسبه شود. تغییر تعداد سؤال‌ها در مهاجرت نباید رویداد یادگیری، مصرف سهمیه یا تغییر روزهای متوالی ایجاد کند.

**دامنه جانبی بخش‌های ۳٫۵ و ۳٫۶:** جزئیات بهینه‌سازی زیر از طرح قبلی حفظ شده‌اند. تغییر دوره نگهداری، حذف داده و جایگزینی سامانه همگام‌سازی جزو الزامات انتشار کاتالوگ نیستند. تصمیم‌های بخش ۶ مقدم‌اند.

سه سطح نگهداری:

| اطلاعات | جدول | مدت نگهداری |
|---|---|---|
| وضعیت فعلی هر کلمه | `user_card_state` | دائمی |
| آمار روزانه | `user_daily_stats` | دائمی |
| تلاش‌های پردازش‌شده | `user_review_attempts` | کوتاه‌مدت (پایین‌تر) |
| متن چهار گزینه آزمون | فقط در جلسه فعال | تا پایان جلسه |
| تاریخچه خام پاسخ‌ها | فقط روی گوشی | ۹۰ روز آخر (آزمایشی) |

**`user_daily_stats`:** کلید اصلی `(user_id, day, direction, device_id)`

| ستون | توضیح |
|---|---|
| reviewed، correct | تعداد مرور و درست |
| flashcard_count، quiz_count | به تفکیک حالت |
| slot_1 تا slot_4 (و درست‌ها) | بازه‌های ساعت مطالعه |
| new_learned | کلمات تازه یادگرفته‌شده |
| quota_used، entitlement_tier | شمارنده سهمیه اشتراک |

حداکثر ردیف سالانه برای فعالیت هر روز:

| دستگاه | جهت | ردیف در سال |
|---:|---:|---:|
| ۱ | ۱ | ۳۶۵ |
| ۱ | ۲ | ۷۳۰ |
| ۲ | ۲ | ۱٬۴۶۰ |
| ۳ | ۲ | ۲٬۱۹۰ |

این مقدار نسبت به تاریخچه کامل بسیار کم است. همه آمارهای فعلی اپ (شمارش روزانه، کل مرورها، درصد درست، روزهای مطالعه و استریک، نمودار ۹۰ روز، بازه ساعت مطالعه، پیش‌بینی سررسید، تسلط دسته‌ها، امتیاز نگهداشت) از این جدول و `user_card_state` قابل محاسبه‌اند.

**`user_review_attempts` (جایگزین ایمن برای سهمیه و ارسال مجدد):**

| ستون | توضیح |
|---|---|
| user_id، attempt_id | کلید یکتا؛ جلوگیری از پردازش دوباره |
| reviewed_at، quota_day، counted | برای محاسبه سهمیه |

- هدف: اگر ارسال یک پاسخ بعد از قطع اینترنت تکرار شد، سهمیه دو بار مصرف نشود.
- مدت نگهداری برابر **بازه اعتبار همگام‌سازی** (`sync_validity_days`) است. پیشنهاد: ۹۰ روز، یعنی همان مدت نگهداری رکوردهای حذف‌شده و اعتبار دستگاه.
- ستون `device_id` هم در ردیف ثبت می‌شود تا ادغام دو دستگاه قابل ردیابی باشد.
- بعد از این مدت ردیف‌ها حذف می‌شوند و فقط خلاصه روزانه باقی می‌ماند.

**جلسات:** فقط برای جلسه فعال ردیف نگه‌داری می‌شود (فهرست فشرده شناسه‌ها) و با پایان جلسه حذف می‌شود.

### ۳٫۶ همگام‌سازی با شماره تغییر

**شماره تغییر هماهنگ:**
1. هر کاربر یک شمارنده `sync_rev` (در جدول `users`) دارد. با هر تغییر، در همان تراکنش یکی زیاد می‌شود و برای همه جدول‌های آن کاربر مشترک است.
2. هر ردیف قابل‌همگام (`user_card_state`، `user_daily_stats`، تنظیمات، دستاوردها، کلمات و روابط شخصی، کانون تمرکز) این ستون‌ها را دارد: `rev`، `updated_at`، `deleted_at`.
3. cursor دستگاه همان `rev` است. چون هر تغییر `rev` یکتا دارد، هیچ تغییری جا نمی‌افتد و صفحه‌بندی مطمئن است.
4. محتوا مستقیم از جدول اصلی خوانده می‌شود و هیچ `payload_json` ذخیره نمی‌شود.
5. جایگزین: جدول جدا `sync_changes` فقط اگر اندازه‌گیری نشان دهد خواندن تغییرات از چند جدول کند است.

**الگوریتم ادغام تلاش‌ها (حل تعارض دو دستگاه):**

اصل: دستگاه‌ها «تلاش» می‌فرستند، نه شمارنده. شمارنده‌ها هرگز با هم ادغام نمی‌شوند، بلکه سرور از روی تلاش‌های پردازش‌شده آن‌ها را می‌سازد.

1. هر تلاش `attempt_id` یکتا دارد. سرور تلاش تکراری را رد می‌کند (جدول `user_review_attempts`).
2. برای هر تلاش جدید، شمارنده‌های کارت جمعی به‌روز می‌شوند: `total_reviews`، `total_correct`، `lapses`. مثال: شمارنده ۱۰، اندروید ۳ تلاش و وب ۲ تلاش، نتیجه ۱۵ است.
3. وضعیت زمان‌بندی (stage، next_review_day، difficulty، شمارنده‌های پیاپی) از تلاشی گرفته می‌شود که `reviewed_at` دیرتری دارد. اگر زمان یکسان بود، `device_id` بزرگ‌تر برنده است.
4. تلاشی که قدیمی‌تر از وضعیت فعلی کارت است، فقط شمارنده‌ها را زیاد می‌کند و وضعیت زمان‌بندی را عوض نمی‌کند.
5. بعد از ادغام، دستگاه وضعیت سرور را دریافت می‌کند و وضعیت محلی را جایگزین می‌کند.

محدودیت پذیرفته‌شده: وضعیت بعدی هر تلاش روی دستگاه و بر اساس وضعیت محلی همان لحظه محاسبه می‌شود. اگر دو دستگاه آفلاین روی یک کلمه کار کرده باشند، ممکن است مسیر دقیق لایتنر با حالتی که یک دستگاه واحد می‌ساخت یکی نباشد. این محدودیت برای تعارض‌های نادر قابل قبول است و باید با آزمون دو دستگاه بررسی شود.

**سیاست دستگاه‌های غیرفعال:**

| موضوع | پیشنهاد |
|---|---|
| بازه اعتبار (`sync_validity_days`) | ۹۰ روز |
| نگهداری رکوردهای حذف‌شده (`deleted_at`) | تا همین بازه |
| دستگاه بدون ارتباط بیش از بازه | cursor منقضی؛ سرور پاسخ «همگام‌سازی کامل لازم است» می‌دهد |
| بازیابی دستگاه قدیمی | اول تلاش‌های ارسال‌نشده که `reviewed_at` آن‌ها داخل بازه است ارسال و پردازش می‌شوند، بعد وضعیت کامل از سرور دریافت می‌شود |
| تلاش‌های قدیمی‌تر از بازه | رد می‌شوند و به کاربر اطلاع داده می‌شود |
| دستگاه غیرفعال دائمی | بعد از بازه اعتبار، `revoked_at` ثبت می‌شود و دیگر مانع حذف tombstone نیست |


## ۴. اندازه‌گیری و کارایی

پیش و پس از مهاجرت آزمایشی، تعداد مدخل و پیوند فعال، تعداد سؤال به تفکیک جهت، تعداد آموخته‌ها، سهمیه مصرف‌شده، حجم داده و ایندکس، زمان دریافت پاسخ و ساخت آزمون را ثبت کنید. کاهش یا افزایش تعداد سؤال‌های فارسی از پیش معلوم نیست. زمان، فضای موقت و بازیابی پس از قطع مهاجرت Room روی نسخه بزرگ واقعی یا نمونه هم‌اندازه آزموده شود. برآوردهای قدیمی حجم از معیار پذیرش حذف شده‌اند.

## ۵. ترتیب اجرای کار برای Gemini

| گام اجرایی | خروجی قابل تحویل |
|---|---|
| ۱. ممیزی | بررسی آخرین اسکیما، نسخه Room، مسیرهای ثبت پاسخ و داده نمونه. ثبت خط مبنا و آزمون‌های بخش ۵٫۲ پیش از تغییر رفتار |
| ۲. کاتالوگ | مهاجرت افزایشی و تکرارپذیر روی نسخه آزمایشی، نگاشت شناسه‌ها، ایندکس دو جهت، انتشار و سازگاری API قدیمی |
| ۳. مرور | انتخاب، شمارش، نمایش، ارزیابی، ذخیره پاسخ و همگام‌سازی در وب و اندروید با مجموعه داده یکسان |
| ۴. انتقال آزمایشی | مقایسه مسیر قدیم و جدید، گزارش موارد مبهم، تطبیق آمار و سهمیه، آزمون وقفه و بازگشت |
| ۵. تعویض مسیر | پس از تأیید گزارش، فعال‌سازی هماهنگ و کنترل نتایج. مسیر قدیمی صرفاً برای بازگشت موقت تا پایان دوره کنترل توافق‌شده حفظ شود |

پس از هر گام، تغییرات، آزمون‌های اجراشده و نتیجه، موارد باز و روش بازگشت را در مستندات پروژه ثبت کنید. از اجرای دوباره مهاجرت‌های انجام‌شده خودداری کنید. «مرحله آموزشی» فقط به برنامه ۲۰ مرحله‌ای واژگان اشاره دارد.

### ۵٫۱ مهاجرت بدون از دست دادن سوابق

1. روی نسخه پشتیبان قابل بازیابی، ترجمه‌های فارسی یکتا، موارد تکراری، ردیف‌های مرکب، تفاوت‌های نوشتاری، مالکیت و شناسه‌های بدون مقصد را گزارش کنید. کوئری‌های بخش ۷ به‌تنهایی این ممیزی را پوشش نمی‌دهند.
2. شناسه‌های عمومی اسپانیایی، روابط، مراحل و محتوا حفظ شوند. نگاشت پایدار هر ردیف قدیمی به مدخل و پیوند جدید ذخیره شود. بارگذاری مجدد نباید مدخل یا پیوند تکراری بسازد.
3. **یک‌به‌یک قطعی:** در هر دو جهت وضعیت کامل شامل سررسید، دشواری، الگوریتم، پارامترها و شناسه‌های قابل ردیابی منتقل شود. تغییر کلید نباید زمان مرور را از نو محاسبه کند.
4. **چند کارت به یک مدخل:** فقط برای منابع قابل انتساب به یک سؤال، در اجرای آزمایشی پایین‌ترین سطح لایتنر و زودترین سررسید معتبر را به‌عنوان قاعده محافظه‌کارانه گزارش کنید. دشواری و وضعیت داخلی FSRS یا SM-2 را با ترکیب فیلدهای کارت‌های مختلف نسازید. انتقال وضعیت کامل یک منبع قابل دفاع یا بازپخش تلاش‌های کامل و یکتا را جداگانه آزمایش کنید. اگر شواهد کافی نیست، مورد مبهم است. هیچ‌یک از این روش‌ها بدون تطبیق گزارش روی کاربران واقعی اعمال نشود.
5. **یک‌به‌چند یا چندبه‌چند:** موفقیت روی «خانه، منزل» نشان نمی‌دهد کاربر کدام مدخل را به یاد آورده است. فقط تلاش دارای شاهد روشن به یک مقصد نسبت داده شود. تاریخچه اصلی و نگاشت مقصدهای احتمالی حفظ شود. وضعیت، امتیاز و شمارنده روی همه مقصدها تکثیر نشوند. سابقه تفکیک مدخل‌های ترکیبی در مهاجرت‌های دیگر مجوز تکثیر در این تغییر نیست.
6. **کنترل انتقال:** هر رکورد باید مقصد قطعی یا دلیل ابهام داشته باشد. تعداد و نمونه بی‌نام موارد مبهم، پیشنهاد تعیین تکلیف، اختلاف آمار و سررسید، و هر افت یا افزایش سطح گزارش شود. پیش از تعویض مسیر، برای همه گروه‌های مبهم قاعده تأییدشده لازم است. سابقه حل‌نشده حذف یا بی‌صدا صفر نشود.
7. مسیر جدید ابتدا کنار مسیر قدیمی روی داده آزمایشی مقایسه شود. سازگاری شناسه و نسخه در سرور، وب، Room و دو دستگاه آفلاین، تکرار ارسال و امکان بازگشت بررسی شود. پیش از تعویض مسیر، تکلیف تلاش‌های ارسال‌نشده و جلسه باز روشن باشد. در صورت مغایرت، مسیر قبلی با حفظ تغییرات جدید قابل بازیابی باشد.

### ۵٫۲ آزمون‌های پذیرش

| سناریو | انتظار قابل بررسی |
|---|---|
| نمونه بخش ۳ با ترتیب ورود متفاوت و دو بار انتشار | ۷ مدخل و ۷ پیوند؛ یک سؤال «خانه» با ۳ پاسخ، «منزل» با ۲ پاسخ حتی در جایگاه دوم |
| قطع پیوند casa و خانه | دو پیوند دیگر خانه، مدخل منزل و سوابق دست‌نخورده بمانند |
| شیر و banco بدون بافت | نمایش معانی متعدد بدون ساخت مترادف خودکار و بدون گزینه غلط معتبر |
| «خانه» مرحله مستقل ۴ با معادل‌های مرحله ۱ و ۱۰ | در `fa -> es` با فیلتر ۴، «خانه» با تمام پاسخ‌ها بدون حضور هیچ معادل در گزینه‌های غلط انتخاب می‌شود؛ با فیلتر ۱ انتخاب نمی‌شود. در `es -> fa` با فیلتر ۱، `casa` انتخاب می‌شود. یک تلاش و یک تغییر وضعیت |
| مدخل شخصی و عمومی هم‌نوشت | هیچ پیوند خصوصی برای کاربر دوم نمایش داده نشود |
| وب، اندروید آفلاین و همگام‌سازی مجدد | شناسه سؤال و مجموعه پاسخ‌ها در نسخه کاتالوگ یکسان برابر باشند؛ تلاش تکراری دوباره شمرده نشود |
| مهاجرت و بازگشت | هر سابقه قدیمی مقصد قابل ردیابی یا وضعیت صریح حل‌نشده داشته باشد؛ بدون حذف خاموش، افزایش مصنوعی آمار یا از دست رفتن مرحله |
| پاسخ casa به «خانه» و در آزمونی دیگر انتخاب hogar به‌عنوان تنها گزینه معتبر | در هر آزمون یک موفقیت برای خانه، بدون تغییر وضعیت مستقل معادل‌های اسپانیایی یا ثبت امتیاز پیوند |
| افزودن معادل جدید به مدخل ماهانه | پاسخ تازه قابل مشاهده و معتبر، سررسید و تمام پارامترهای یادگیری بدون تغییر |
| کمتر از سه گزینه انحرافی سالم | تبدیل به فلش‌کارت، بدون ایجاد تلاش اضافی |
| دو دستگاه یک مدخل شخصی دقیقاً یکسان می‌سازند | یک شناسه نهایی برای همان مالک، حفظ پیوندها و تلاش‌های متمایز، عدم ادغام با کاربران دیگر |
| کارت قدیمی «خانه، منزل» بدون شاهد تفکیک | ثبت ابهام، بدون دو موفقیت ساختگی و بدون تغییر سهمیه تاریخی |
| اجرای مجدد مهاجرت و قطع در میانه کار | نتیجه نهایی یکسان، بدون پیوند یا تلاش تکراری، امکان بازگشت و حفظ داده جدید |

## ۶. تصمیم‌ها و حدود اجرا

| موضوع | وضعیت |
|---|---|
| حذف تاریخچه خام پاسخ‌ها از سرور بعد از جایگزینی سهمیه و آمار | پیشنهاد، نیازمند تأیید نهایی |
| ۹۰ روز تاریخچه خام فقط روی گوشی | آزمایشی |
| اولویت | هویت مستقل دو زبان و صحت یادگیری مقدم بر کاهش حجم است |
| ترتیب | طراحی مشترک کاتالوگ و وضعیت پیش از پیاده‌سازی هر دو |
| مدت نگهداری `user_review_attempts` و بازه اعتبار همگام‌سازی | باز (پیشنهاد ۹۰ روز) |
| `monthly_wrong_count` و `has_path_failure` | کنار گذاشته شد |
| تفکیک اجباری senses | فعلاً خارج از اولویت؛ چند معنی و مثال روی پیوند کافی است |
| الگوریتم ادغام تلاش‌ها | پیشنهاد، نیازمند آزمون دو دستگاه |
| واحد تسلط | گزینه A، یک پاسخ معتبر کافی است. هیچ وضعیت آموزشی روی پیوند ذخیره نمی‌شود |
| معادل جدید | به‌روزرسانی پاسخ‌ها بدون بازتنظیم سررسید |
| مهاجرت مبهم | شروع آزمون و گزارش مجاز است. انتخاب قاعده نهایی انتقال واقعی وابسته به شواهد بخش ۵٫۱ است |

### سابقه اجرای نسخه ۳٫۱

گزارش تاریخی زیر وضعیت زنده امروز را تأیید نمی‌کند. شماره‌ها متعلق به برنامه قدیمی‌اند.

| گام قدیمی | وضعیت |
|---|---|
| ۰ اندازه‌گیری | منتظر خروجی کوئری‌ها از دیتابیس زنده |
| ۲ توقف تولید داده غیرضروری | از قبل انجام شده (گزینه‌های آزمون دیگر ذخیره نمی‌شوند) |
| ۳ آمار روزانه و تلاش‌ها | انجام شد (مهاجرت ۰۱۵، دو‌نویسی در همگام‌سازی، آزمون روی MariaDB) |
| نگهداری (بخش ۸ گزارش اول) | انجام شد (۹۰ روز برای تلاش‌ها، حسابرسی و درخواست‌های مدیریتی؛ پاک‌سازی rate_limits) |
| ۳٫۱ کاهش هزینه جدول تلاش‌ها | انجام شد (مهاجرت ۰۱۶؛ پر کردن اولیه حذف شد) |
| ۴ ادغام وضعیت کارت | هنوز انجام نشده |
| ۵ همگام‌سازی با شماره تغییر | هنوز انجام نشده |
| ۶ کاتالوگ واژگان | هنوز انجام نشده |
| ۸ حذف جدول‌های قدیمی | هنوز انجام نشده |

**تفاوت پیاده‌سازی مرحله ۱ با طرح:** ستون‌های بازه ساعت مطالعه، `new_learned` و `quota_used` در `user_daily_stats` هنوز نیستند، چون سرور ساعت محلی کاربر را نمی‌داند و تعریف دقیق «کلمه تازه یادگرفته‌شده» به مرحله وضعیت کارت وابسته است. سهمیه فعلاً از تاریخچه خوانده می‌شود و `user_review_attempts` برای جایگزینی آن در مرحله بعد آماده است. شناسه تلاش با CHAR(36) ذخیره می‌شود (همان نوع تاریخچه) تا با کلاینت‌های فعلی سازگار بماند.

## ۷. کوئری‌های اندازه‌گیری (فقط‌خواندنی)

این پرس‌وجوها برای ممیزی اولیه ساختار قدیمی MariaDB هستند. دو مورد اول متن خام فارسی را در کل جدول می‌سنجند. برای گزارش نهایی، دامنه مالک، فعال بودن و حذف نرم را مطابق اسکیمای واقعی اعمال کنید و داده عمومی و شخصی را جدا گزارش دهید. تعداد متن یکتا با تعداد نهایی مدخل آموزشی یکسان فرض نشود. مورد سوم فقط برای رابطه متقارن نامزد تکرار است.

```sql
-- ۱. تعداد کل ترجمه‌های فارسی، متن‌های دقیقاً یکتا و تکرارهای اضافه
SELECT COUNT(*) AS fa_rows,
       COUNT(DISTINCT BINARY content_text) AS distinct_fa,
       COUNT(*) - COUNT(DISTINCT BINARY content_text) AS extra_rows
FROM contents
WHERE content_type = 'translation' AND language_code = 'fa'
  AND TRIM(content_text) <> '';

-- ۲. تعداد کارت‌های چندترجمه‌ای و میانگین ترجمه یکتا
SELECT COUNT(*) AS cards_with_fa, COUNT(CASE WHEN n > 1 THEN 1 END) AS multi_fa,
       AVG(n) AS avg_fa
FROM (
  SELECT concept_id, COUNT(DISTINCT BINARY content_text) AS n
  FROM contents WHERE content_type = 'translation' AND language_code = 'fa'
    AND TRIM(content_text) <> ''
  GROUP BY concept_id
) AS per_card;

-- ۲ الف. تعداد متن‌های فارسی مشترک میان چند کارت مبدأ
SELECT COUNT(*) AS shared_fa
FROM (
  SELECT BINARY content_text AS fa_key
  FROM contents WHERE content_type = 'translation' AND language_code = 'fa'
    AND TRIM(content_text) <> ''
  GROUP BY BINARY content_text HAVING COUNT(DISTINCT concept_id) > 1
) AS per_fa;

-- ۳. رابطه‌های تکراری دوطرفه
SELECT COUNT(*) FROM concept_relations a
JOIN concept_relations b
  ON a.source_concept_id = b.target_concept_id
 AND a.target_concept_id = b.source_concept_id
 AND a.relation_type = b.relation_type
 AND a.id < b.id;

-- ۴. تعداد روابط به تفکیک نوع
SELECT relation_type, COUNT(*) FROM concept_relations
WHERE deleted_at IS NULL GROUP BY relation_type;

-- ۵. اندازه داده و ایندکس هر جدول
SELECT table_name, ROUND(data_length/1048576,2) AS data_mb,
       ROUND(index_length/1048576,2) AS index_mb, table_rows
FROM information_schema.tables
WHERE table_schema = DATABASE()
ORDER BY data_length + index_length DESC;

-- ۶. پراکندگی تاریخچه برای تعیین مدت نگهداری تلاش‌ها
SELECT DATEDIFF(NOW(), FROM_UNIXTIME(MIN(reviewed_at)/1000)) AS oldest_days,
       COUNT(*) AS total_rows
FROM user_review_history;
```

---

## ۸. تغییرات این سند

- نسخه ۱: پیشنهاد اولیه چهار لایه.
- نسخه ۲: روابط جهت‌دار با نوع متقارن یا جهت‌دار؛ حفظ `source` و `confidence`؛ یکتایی کامل متن ترجمه‌ها؛ جایگزین سهمیه (`user_review_attempts` و `quota_used`)؛ همگام‌سازی با شماره تغییر به‌جای زمان؛ تکمیل ستون‌های `user_card_state`؛ مراحل اجرا اصلاح شد.
- نسخه ۳: الگوریتم ادغام تلاش‌ها به‌جای ادغام شمارنده؛ سیاست دستگاه‌های غیرفعال و بازه اعتبار ۹۰ روزه؛ ممنوعیت استنتاج مترادف از ترجمه مشترک؛ شماره تغییر هماهنگ برای همه جدول‌های هر کاربر؛ مدت نگهداری تلاش‌ها برابر بازه اعتبار؛ حذف دو ستون مورد اختلاف.
- نسخه ۳٫۱: بخش «وضعیت اجرا» و ثبت پیاده‌سازی مرحله ۱ اضافه شد.
- نسخه ۴: بازطراحی کاتالوگ دوسویه، هویت سؤال فارسی، سیاست چندمعنایی، شواهد کد، وابستگی مهاجرت، آزمون‌های پذیرش و پرسش‌های بازبینی. فقط مستندات.
- نسخه ۵: نهایی‌سازی گزینه A، جدول مشترک، امتیازدهی دوسویه، کنترل مهاجرت مبهم، آزمون آفلاین، سنجش داده و ترتیب تحویل به Gemini.
<!-- SOURCE_END: yadin-db-new-architecture-proposal.md -->


---

<a id="src-multilingual-learning-audit"></a>
## سند 6: `MULTILINGUAL_LEARNING_AUDIT.md` — ممیزی نسخه ۵ و قرارداد پیشنهادی آموزش چندزبانه

- **نام فایل اصلی:** `docs/MULTILINGUAL_LEARNING_AUDIT.md`
- **تعداد خطوط:** `116` · **اندازه:** `31928` بایت · **SHA-256:** `0540bb11c47faf4a9a7b1f2544078744ee52fbed2339888f880edd75d52d2c6d`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: MULTILINGUAL_LEARNING_AUDIT.md sha256=0540bb11c47faf4a9a7b1f2544078744ee52fbed2339888f880edd75d52d2c6d bytes=31928 -->
# یادین | ممیزی نسخه ۵ و قرارداد پیشنهادی آموزش چندزبانه

۲۱ دسامبر ۲۰۲۶ · مبنای بررسی `ee3a706bf072c7bb8c33dd48c556c63a1574dc01` · راهنمای اجرا برای Gemini · وضعیت «پیشنهاد و آزمون‌های لازم» 

## دستور شروع برای Gemini

دامنهٔ مصوب این مرحله فقط فارسی و اسپانیایی در هر دو جهت است. ابتدا آزمون‌های اولویت مرور زیر را بنویس و مسیر واقعی انتخاب را در وب و اندروید بررسی کن. رفتار موجود و درست را حفظ کن. سپس نواقص را طبق ترتیب اجرای این سند برطرف کن. توسعه زبان سوم، مهاجرتی که تنها برای زبان سوم لازم است و آزمون شش جهت به آینده موکول می‌شوند. در منطق مشترک، زبان سؤال و پاسخ را ورودی بگیر تا افزودن زبان بعدی نیاز به کپی موتور نداشته باشد.

## تصمیم محصول و مرز تغییر

هر زبان می‌تواند زبان سؤال باشد. برای «خانه» در مسیر فارسی به اسپانیایی، یک مدخل فارسی انتخاب می‌شود. تمام معادل‌های اسپانیایی تأییدشدهٔ همان مدخل در دسترس‌اند. افزودن یک ترجمهٔ ساده‌تر نباید «خانه» را به مرحله دیگری ببرد. در مسیر اسپانیایی به فارسی هر مدخل اسپانیایی برنامهٔ خودش را دارد.

[طرح قبلی، بند ۳٫۲](yadin-db-new-architecture-proposal.md#L67) در کامیت 97427f9 صریحاً مرحله اسپانیایی را معیار می‌گرفت. در این مورد کد با تصمیم قبلی هم‌راستاست. برای هدف چندزبانه، آن قاعده و انتظار آزمون مرحله ۱ و ۱۰ در خط ۲۲۸ باید تغییر کنند. ممنوعیت اولویت داخلی اضافه در یک مرحله، پذیرش یک معادل معتبر (گزینه A)، استقلال جهت‌ها و حفظ سابقه پابرجاست. مرحلهٔ آموزشی مستقل فارسی با رتبه‌بندی درون مرحله فرق دارد.

## شواهد و اولویت

[اندازه‌گیری سایه‌ای بذر ۱۴۴](V5_STEP4_SHADOW_METRICS.json) تعداد ۱۳٬۴۵۷ سؤال عادی، ۲۹٬۱۸۳ ردیف خام فارسی و ۲۵٬۰۳۷ سؤال یکتای معکوس گزارش می‌کند. ۲٬۸۶۶ مدخل فارسی چند معادل دارند. «فوق‌العاده» ۱۴ پیوند دارد. این اعداد وضعیت زنده یا تعداد معادل‌های تأییدشدهٔ زبانی را ثابت نمی‌کنند. ۴۸۷ مورد علامت‌خورده را از [گزارش ابهام](V5_STEP2_AMBIGUITY_AUDIT.json) بازبینی کنید. تعداد سؤال را در کد ثابت نکنید.

| اولویت | شاهد در نسخه بررسی‌شده | پیامد و اصلاح |
|---|---|---|
| P0 پیش از انتقال سابقه | [022_user_card_state_v5.sql L58–66](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/database/migrations/022_user_card_state_v5.sql#L58-L66) شناسه قدیمی را کپی می‌کند و مقصد را از جهت می‌سازد. | برای سابقه معکوسِ دارای شناسه اسپانیایی، مقصد es می‌تواند با زبان خود مدخل یکی شود. این مسیر نگاشت فارسی را ثابت نمی‌کند. پیش از استفاده، زبان واقعی و نگاشت هر رکورد را کنترل کنید. میزان خطای داده زنده مشخص نیست. |
| P0 پیش از زبان سوم | [022_user_card_state_v5.sql L12–13](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/database/migrations/022_user_card_state_v5.sql#L12-L13) و [022_user_card_state_v5.sql L39–43](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/database/migrations/022_user_card_state_v5.sql#L39-L43) مقصد دوحرفی و کلید یکتای کاربر، مدخل، جهت دارند. [SyncService.php L1599–1606](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/src/Services/SyncService.php#L1599-L1606) و خطوط ۱۳۳۷، ۱۴۳۶، ۱۵۳۳ مقصد را از دو حالت استنتاج می‌کنند. | برای یک سؤال فارسی با دو مقصد، تضاد کلید یا همگام‌سازی در مسیر غلط محتمل است. تعویض کلید باید هم‌زمان در پایگاه، API، کش و صف آفلاین انجام شود. |
| P1 داده | [021_bilingual_concepts_and_translations.sql L145–151](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/database/migrations/021_bilingual_concepts_and_translations.sql#L145-L151) هنگام ساخت فارسی دسته اصلی و مرحله را خالی و سختی را EASY قرار می‌دهد. [فهرست ۲۰ مرحله](learning-priority/priority-matches-20-stages.csv) ستون spanish_text دارد. | داده پیش‌فرض مدرک آسان بودن نیست. فارسی به طبقه‌بندی، ویرایش و انتشار مستقل نیاز دارد. |
| P1 از دست رفتن مرحله در وب | [bilingualReview.js L87–97](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/domain/bilingualReview.js#L87-L97) حتی پس از کپی مدخل فارسی، priorityStage را null می‌کند. [bilingualReview.js L132–146](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/domain/bilingualReview.js#L132-L146) در ساخت مدخل از روی متن، نوع و دسته را از اسپانیایی می‌گیرد. | اصلاح SQL به‌تنهایی بی‌اثر است. تغییر ترتیب ورود دو ترجمه می‌تواند دسته را عوض کند. داده مدخل فارسی را حفظ کنید و شناسه ساخته‌شده از متن را به شناسه پایدار نگاشت کنید. |
| P1 انتخاب | [bilingualReview.js L223–254](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/domain/bilingualReview.js#L223-L254) و [bilingualReview.js L296–319](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/domain/bilingualReview.js#L296-L319) کمترین مرحله اسپانیایی را روی صف فارسی می‌گذارند. [BilingualReviewEngine.kt L137–160](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/BilingualReviewEngine.kt#L137-L160) و خط ۵۰۳ همین وابستگی را دارند. | شرط مرحله را پیش از انتخاب معادل، روی مدخل سؤال اعمال کنید. در همان شیء صف وب نقش دستوری، منفی بودن و همه دسته‌ها منتقل نمی‌شوند، اما [reviewEngine.js L971–991](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/core/reviewEngine.js#L971-L991) آن‌ها را می‌خواند. فیلتر ممکن است به‌اشتباه خالی شود. |
| P1 شمارش و کتابخانه | [main.js L522–526](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/main.js#L522-L526)، [reviewViews.js L110–118](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/ui/reviewViews.js#L110-L118) و [views.js L1392–1401](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/ui/views.js#L1392-L1401) از allConcepts می‌خوانند. [reviewEngine.js L964–969](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/core/reviewEngine.js#L964-L969) فقط در bilingual و با کاتالوگ فارسی غیرخالی صف را عوض می‌کند. | شمارنده و جلسه ورودی مشترک ندارند. در shadow نمایش مسیر قدیم انتظار می‌رود. در bilingual نبود کاتالوگ نباید بی‌صدا سؤال با شناسه قدیمی بسازد. |
| P1 نمایش | [reviewEngine.js L139–157](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/core/reviewEngine.js#L139-L157) و خط ۱۲۵۱ به پاسخ اصلی تکیه دارند. [bilingualReview.js L456–469](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/web/js/domain/bilingualReview.js#L456-L469) مجموعه معتبر را هم می‌شناسد. | انتخاب یک گزینه درست در آزمون مجاز است. محدود کردن جزئیات و بازخورد به همان گزینه اطلاعات را حذف می‌کند. رشته تجمیعی را جای شناسه پاسخ نگذارید. |
| P1 اثبات اتصال اندروید | [ReviewRepository.kt L134–157](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L134-L157) صف فارسی را تعریف می‌کند. [ReviewRepository.kt L1483–1523](https://github.com/manidigit/Yadin-Server/blob/ee3a706bf072c7bb8c33dd48c556c63a1574dc01/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L1483-L1523) مسدودسازی گزینه‌های معتبر را جدا انجام می‌دهد. | وجود تابع و سبز بودن تست موتور اجرای آن از صفحه اصلی را اثبات نمی‌کند. شناسه سؤال را از نمایش تا ذخیره و بازخوانی روی دستگاه ثبت و مقایسه کنید. گزارش اشکال پرچم‌ها در [کارهای باز](V5_REMAINING_TASKS.md) نیازمند بازتولید است. |

## قرارداد داده پیشنهادی

- مدخل موجود concepts را با شناسه عمومی پایدار، کد زبان، مالک، نوع، متن و وضعیت حفظ کنید. یکسانی نوشتار به‌تنهایی مجوز ادغام دو مالک، دو نوع یا دو معنای جدا نیست. صورت اصلی را نگه دارید. یکسان‌سازی ی و ک و فاصله برای جست‌وجو، بازبینی برخوردها و یافتن نامزد است. قواعد تلفظ، اعراب، حروف و جهت نوشتار را به تنظیمات هر زبان بسپارید.
- پیوند ترجمه دو شناسه، اعتبار، دامنه دسترسی، منبع و اطمینان دارد. برای ترجمه دوسویه یک رابطه با امکان جست‌وجو از دو انتها کافی است. جهت مجاز را رعایت کنید. دو ترجمه از طریق زبان واسطه خودکار به هم وصل نشوند. روابط صرفی، مشتق، مترادف و مشابه‌آوا پاسخ معتبر خودکار نیستند.
- مشخصات آموزشی مدخل شامل مرحله ۱ تا ۲۰ در برنامه همان زبان، سختی پایه، دسته‌های چندگانه، نقش دستوری، نوع، منفی بودن، وضعیت بازبینی و نسخه است. تا وقتی برای هر مدخل یک برنامه داریم ستون‌های موجود را استفاده کنید. در صورت چند برنامه، کلید پروفایل مدخل و برنامه باشد. مرحله آموزشی، جعبه لایتنر و سختی شخصی سه متغیر جدا هستند.
- کلید وضعیت تمرین را `(user_id, prompt_entry_id, target_language)` بگیرید. زبان سؤال از مدخل معلوم است. برای کد مقصد از همان دامنه کد زبان کاتالوگ استفاده کنید. شناسه عمومی وضعیت نیز برای هر مسیر یکتا باشد. NORMAL و REVERSE صرفاً در تبدیل درخواست قدیمی فارسی و اسپانیایی بمانند. مسیر نامعتبر را رد کنید. سطح کاربر و دستاوردها را به تفکیک مسیر ثبت کنید.
- زمان مرور، جعبه، تکرار، سختی شخصی، رشته درست و غلط، FSRS و SM-2 با اولین پاسخ روی همان کلید ساخته یا به‌روز شوند. رویداد تلاش شناسه یکتا، نسخه سؤال، مسیر و در صورت معلوم بودن پاسخ منتخب دارد. دانستن یکی از معادل‌ها موفقیت سؤال است. به سایر معادل‌ها یا مسیر معکوس امتیاز ندهید.

## تولید داده فارسی و پالایش

۱. از مدخل‌های فارسی فعال خروجی نسخه‌دار با شناسه و مالک تهیه کنید. موارد فاقد پیوند، مرکب مشکوک، تکرار احتمالی، دسته نامشخص و تعارض نوع را جدا گزارش دهید. برای «خانه، منزل» در یک ردیف قدیمی، بدون شواهد، حاصل‌ضرب همه معانی را نسازید.

۲. برای مرحله و سختی پایه از بسامد در پیکره فارسی مشخص، کاربرد روزمره، پیچیدگی ساخت واژه و پیش‌نیازهای آموزشی فارسی پیشنهاد بسازید. منبع، نسخه و دلیل را نگه دارید. با نمونه‌های پایه تأییدشده فارسی کالیبره و نمونه هر مرحله را انسانی بررسی کنید. بدون منبع کافی مقدار «طبقه‌بندی‌نشده» و امکان فیلتر بگذارید. مرحله را از ترجمه، ترتیب CSV یا اندازه مطلوب مرحله استخراج نکنید. داده تأییدشده را با واردکردن مجدد بازنویسی نکنید.

۳. در پنل مدیر، زبان و مدخل را قبل از ویرایش انتخاب کنید. پیش‌نمایش گروهی تعداد ایجاد، پیوند، تعارض، تغییر مرحله و موارد حل‌نشده را نشان دهد. بعد از تأیید، یک انتشار و یک افزایش نسخه کاتالوگ انجام شود. پروفایل ناقص در کتابخانه و فیلتر صریح قابل مشاهده بماند. برای واژه جدیدِ بدون مرحله، تا تعیین مرحله از تخصیص خودکار مرحله خودداری شود. مرور سررسیدشده به دلیل نقص طبقه‌بندی حذف نشود.

## الگوریتم واحد انتخاب، نمایش و گزارش

۱. ورودی مشترک شامل کاربر، زبان سؤال و پاسخ، نسخه کامل کاتالوگ، روز محلی، تنظیمات، سطح مسیر و فیلترهاست. برای هر مدخل فعال زبان سؤال، با کنترل دسترسی به هر دو سر و خود پیوند، مجموعه یکتای پاسخ‌های فعال مقصد را بسازید. با ایندکس دوطرفه و بارگیری گروهی کار کنید. برای هر سؤال درخواست شبکه جدا نفرستید. کاتالوگ ناقص را از مجموعه واقعاً خالی تفکیک کنید.

۲. کتابخانه را از مدخل‌های قابل مشاهده بسازید. برای تمرین وجود حداقل یک پاسخ لازم است. وضعیت را با اتصال اختیاری روی کلید مسیر بخوانید. نبود وضعیت یعنی تمرین‌نشده. سختی مؤثر ابتدا سختی شخصی همان مسیر و سپس سختی پایه مدخل است. نبود هر دو را جدا گزارش کنید. تمرکز، جست‌وجو، نوع، دسته‌ها، نقش، منفی بودن، سختی و مرحله روی مدخل سؤال اعمال شوند. جست‌وجو در ترجمه‌ها فقط مدخل متناظر را پیدا کند. فیلتر اختیاری مقصد را جدا نام‌گذاری کنید و هرگز با آن مجموعه پاسخ صحیح را کوچک نکنید.

۳. از [سیاست انتخاب](REVIEW_SELECTION_SYSTEM.md) برای سهم جدید و مرور، انباشت، مرور آموخته‌ها و جفت‌های مشابه استفاده کنید. در حالت سیستم مرحلهٔ زبان سؤال و سطح همان مسیر ورودی سیاست باشند. اندازه مرحله متغیر بماند. در فیلتر دستی کاربر بتواند واژه‌های پزشکی مرحله بالاتر را مرور کند. سهم کم مرور مراحل دور در سیستم حفظ شود. قواعد شباهت از زبان مربوط خوانده شوند.

۴. خروجی واحد شامل شناسه‌های قابل تمرین، واجد فیلتر، سررسید، جدید و انتخاب نهایی پس از سهمیه و اندازه جلسه است. داشبورد و تنظیمات برای ورودی یکسان از همین مجموعه‌ها بشمارند. «کل»، «سررسید» و «ظرفیت جلسه» سه عدد متفاوت‌اند. درصد تسلط مسیر برابر تعداد مدخل آموخته‌شده در دامنه قابل تمرین تقسیم بر تعداد یکتای همان دامنه است. مخرج صفر را بدون داده نمایش دهید. تلاش‌ها با شناسه رویداد شمرده شوند. سهمیه مشترک حساب با تعویض مسیر دوباره آزاد نشود.

۵. در کتابخانه و جزئیات یک ردیف برای هر شناسه سؤال با همه معادل‌ها، برچسب‌ها و وضعیت مسیر نمایش دهید. در فلش‌کارت پس از آشکارسازی و در آزمون پس از پاسخ تمام معادل‌ها را نمایش دهید. در آزمون یک گزینه معتبر و سه گزینه متمایز بیرون از کل مجموعه معتبر بسازید. اگر کافی نبود، فلش‌کارت جایگزین شود. در ورودی آزاد هر معادل معتبر را بپذیرید. پاسخ را با نسخه زمان طرح سؤال بسنجید. آشکارسازی بدون ارزیابی، تلاش نیست.

۶. ثبت رویداد و انتقال وضعیت اتمی و تکرارناپذیر باشد. کش با تغییر کاربر، مسیر، روز، نسخه کاتالوگ، فیلتر یا وضعیت باطل شود. با حذف آخرین پیوند سؤال معلق می‌شود و سابقه باقی می‌ماند.

## اولویت مصوب مرور بر اساس تمرین جهت مقابل

این تصمیم درباره ترتیب انتخاب است. «گزینه A» پذیرش یک معادل معتبر در نمره‌دهی همچنان مستقل است. پیشنهاد آزمایشی دو روز موفقیت در بخش ۱۲ [سند انتخاب](REVIEW_SELECTION_SYSTEM.md) شرط این اولویت نیست. در هر دو جهت یک پاسخ ثبت‌شده، صحیح یا غلط، برای تشخیص تمرین کافی است. دیدن کارت یا خواندن پشت آن به‌تنهایی کافی نیست. قواعد ورود خودکار به یک جهت را با ترتیب انتخاب در جهت فعال اشتباه نگیرید.

### ساخت صف

1. ابتدا با همان کاربر، مسیر، روز و نسخه کاتالوگ، مجموعه مجاز را طبق قواعد بالا بسازید. محدودیت‌های صریح فیلتر، مالکیت، پیش‌نیاز قطعی، قفل تکرار، سقف حساب و زمان سررسید برقرارند. صرفاً پایین بودن اولویت مرحله یا جدید بودن سؤال در مسیر فعلی نباید پیش از بررسی سابقه مقابل آن را از فهرست حذف کند.
2. شناسه مدخل‌های سؤال تمرین‌شده در مسیر مقابل را از رویدادهای معتبر همان کاربر یا وضعیت قابل ردیابی آن‌ها بخوانید. با پیوند مستقیم، فعال و مجاز به شناسه سؤال جاری برسید. برای نمونه اگر casa و vivienda تمرین شده‌اند و هر دو به «خانه» وصل‌اند، شناسه «خانه» فقط یک بار وارد فهرست می‌شود. از تطبیق رشته، مسیر غیرمستقیم یا شناسه قدیمی مبهم استفاده نکنید. این ارتباط نشانه آشنایی است و دانستن تک‌تک ترجمه‌ها را اثبات نمی‌کند.
3. پیش از برش به اندازه جلسه، سه گروه بدون هم‌پوشانی بسازید. اول مرورهای ضروری سررسیدشده جهت جاری طبق سیاست موتور فعال، دوم همه نامزدهای مجاز باقی‌مانده با سابقه مقابل، سوم باقی نامزدها طبق الگوریتم معمول. داخل هر گروه ترتیب فعلی را نگه دارید. اگر یک سؤال هم ضروری و هم مرتبط است، تنها در گروه اول باشد. برای گروه دوم درصد ثابت نگذارید و ظرفیت آن را پیشاپیش به واژه‌های ناآشنا ندهید. این قاعده در انتخاب عادی بر نسبت‌های پیشنهادی جدید و مرور مقدم است. ترتیب نمایش می‌تواند پس از انتخاب برای حفظ جفت‌های آموزشی تنظیم شود، بدون حذف سؤال ضروری.
4. به اندازه ظرفیت مجاز از ابتدای این صف بردارید. اگر گروه دوم تمام نشد، جلسه بعد با سررسیدها و سابقه به‌روز دوباره محاسبه کنید. باقی‌مانده را بین جلسات گم نکنید. با پایان گروه دوم در همان جلسه از گروه سوم پر کنید. برای تمرین آزاد فقط قفل‌هایی را کنار بگذارید که آن حالت از قبل اجازه می‌دهد.
5. این اولویت فقط هنگام خواندن اعمال شود. پاسخ در یک جهت نباید در جهت دیگر رویداد، تغییر جعبه، سختی، تسلط یا سررسید ایجاد کند. در جهت مقابل فقط کش انتخاب وابسته را باطل کنید. پردازش دوباره رویداد آفلاین نباید اولویت اضافی یا چرخه بازگشت بسازد. اولین تمرین جهت دوم را از معرفی مفهوم کاملاً تازه در گزارش جدا کنید.
6. در هر کلاینت یک انتخابگر مشترک برای تنظیمات، شمارنده و شروع جلسه داشته باشید. وضعیت مقابل و پیوندها را گروهی بخوانید. در تست برای هر شناسه دلیل انتخاب را ثبت کنید. اگر مسیر قدیمی از قبل تمرین‌شده‌ها را مقدم می‌کند، همان مسیر را به شناسه واقعی مدخل و هر دو جهت تعمیم دهید.

### آزمون پذیرش اولویت

| ورودی | انتظار |
|---|---|
| ۵۰۰ سؤال یکتای واجد شرایط مرتبط، بدون سررسید ضروری، ظرفیت ۲۰ | در جلسه اول ۲۰ مرتبط و صفر ناآشنا. با ثابت ماندن شرایط و خروج پاسخ‌داده‌ها از صف، ۲۵ جلسه برای پوشش همه. تعداد را پس از حذف تکرار بسنجید |
| ظرفیت ۲۰، پنج مرور ضروری و بیش از ۱۵ مرتبط دیگر | پنج ضروری و ۱۵ مرتبط دیگر، بدون سهم ثابت یا تکرار |
| ظرفیت ۲۰، پنج ضروری، هفت مرتبط دیگر و بقیه کافی | پنج ضروری، هفت مرتبط و هشت مورد عادی |
| casa صحیح و vivienda غلط، هر دو مرتبط با خانه | یک سؤال خانه و نمایش هر دو پاسخ. پاسخ غلط هم سابقه تمرین محسوب می‌شود |
| فقط نمایش کارت، سابقه کاربر دیگر یا پیوند غیرفعال | هیچ‌کدام امتیاز اولویت نمی‌دهد |
| خانه در جهت جاری فردا سررسید می‌شود یا خارج از فیلتر است | تمرین مقابل امروز آن را به جلسه عادی برنمی‌گرداند |
| تمرین فارسی به اسپانیایی، سپس تغییر جهت و همگام‌سازی تکراری | اولویت در جهت اسپانیایی به فارسی نیز کار می‌کند. صفر تلاش مصنوعی و صفر تغییر سررسید در جهت مقابل |

## ترتیب اجرا برای Gemini

1. ابتدا تست‌های زیر را روی نسخه فعلی اجرا و شکست‌ها را ثبت کن. در [مشخصات](Yadin-Specification.md)، طرح بند ۳٫۲، قرارداد گام ۱ و [فهرست کارهای باز](V5_REMAINING_TASKS.md) تصمیم جایگزین و وضعیت واقعی اجرا را همسو کن. گزارش‌های تاریخی گام‌های ۲ تا ۵ را به‌عنوان شواهد همان نسخه حفظ کن. پس از هر گام نتیجه، موارد باز و روش بازگشت را ثبت کن.
2. با پشتیبان قابل بازیابی، مهاجرت افزایشی جدید بساز. ۰۲۱ و ۰۲۲ اجراشده را دست‌کاری نکن. روی کپی داده، هر وضعیت قبلی را به تطبیق قطعی، مبهم یا فاقد مقصد تقسیم کن. برای REVERSE از شناسه واقعی پرسش فارسی در تاریخچه یا نگاشت قطعی همان نسخه استفاده کن. چند مقصد محتمل را تکثیر نکن. در برخورد چند سابقه، رویدادهای یکتا را به ترتیب زمانی بازپخش کن. اگر شواهد کافی نیست، اصل سوابق را نگه دار و به صف بازبینی بفرست. جمع وضعیت‌های ردیابی‌شده و حل‌نشده باید تمام ورودی را پوشش دهد.
3. کلید و نسخه قرارداد را در سرور، Push/Pull، IndexedDB، Room، کلیدهای حافظه و صف آفلاین هماهنگ کن. سازگاری نسخه قدیمی را برای هر دو جهت فارسی و اسپانیایی حفظ کن. سپس پروفایل‌های مستقل و انتخابگر مشترک هر کلاینت را وصل کن.
4. روی بذر یکسان، خروجی وب و اندروید را به تفکیک مسیر، شناسه سؤال، مجموعه پاسخ، مرحله، سختی و سررسید مقایسه کن. برای shadow تغییر عمدی تعداد فارسی را با خطای نگاشت اشتباه نگیر. آزمون واقعی جداگانه در bilingual لازم است. برای سرعت، زمان شروع جلسه، تعداد خواندن‌ها و حافظه را پیش و پس از تغییر روی همان دستگاه و بذر ثبت کن.
5. طبق [راهنمای انتقال](V5_STEP5_CUTOVER_RUNBOOK.md) ابتدا گروه محدود را فعال کن. ثبت تکراری، نشت مدخل شخصی، حذف سابقه یا اختلاف توضیح‌ندادهٔ صف و شمارنده مانع گسترش است. هنگام بازگشت مسیر خواندن قبلی را برقرار کن، رویدادهای جدید را نگه دار و نوشتن مسیرهای ناسازگار را تا رفع اشکال متوقف کن.

## آزمون‌های پذیرش حداقلی

داده زیر مصنوعی است. «خانه» مرحله ۴ و سختی متوسط، casa مرحله ۱ و vivienda مرحله ۱۰ دارد.

| آزمون | نتیجه لازم |
|---|---|
| فارسی به اسپانیایی با فیلتر ۴ | یک سؤال، دو پاسخ معتبر، نمایش هر دو پس از پاسخ، هیچ‌یک گزینه غلط نیست |
| همان مسیر با فیلتر مرحله ۱ | خانه انتخاب نمی‌شود. در مسیر اسپانیایی به فارسی casa انتخاب می‌شود |
| تغییر ترتیب ورود، افزودن یا حذف یک ترجمه | با باقی‌ماندن یک پاسخ، مرحله، دسته، سختی و سررسید فارسی ثابت است |
| استقلال دو جهت | پاسخ درست به «خانه» زمان مرور casa یا vivienda را تغییر نمی‌دهد. فقط در صورت مجاز بودن، اولویت انتخاب آن‌ها بالا می‌رود |
| پاسخ آفلاین و ارسال تکراری | یک تلاش، یک تغییر وضعیت، بازخوانی یکسان در کلاینت دوم حتی پس از تغییر کاتالوگ |
| فارسی با دو دسته، نقش فعل و ویژگی منفی | هر فیلتر به‌تنهایی و ترکیبی در کتابخانه، شمارنده و جلسه همان مدخل را پیدا کند |
| ۳۰ سررسید، سقف جلسه ۲۰، سهمیه باقی‌مانده ۵، بدون محدودیت دیگر | ۳۰ سررسید و ۵ سؤال جلسه. با سهمیه صفر علت محدودیت اعلام شود |
| دو مالک با متن یکسان، هم‌نویسه و مورد مبهم | تفکیک مالک و شناسه، بدون ادغام و بدون افشای معادل خصوصی |
| ارتقای واقعی و اجرای مجدد مهاجرت | وضعیت تکراری صفر، سابقه گمشده صفر، موارد نامعلوم قابل پیگیری و بازگشت آزمایش‌شده |

این ممیزی ایستا است. نتایج گزارش‌های قبلی به معنی اجرای دوباره تست‌ها یا تأیید وضعیت سرور زنده نیست. گزارش تحویل باید خروجی تست، شناسه نسخه، اختلاف‌های قبل و بعد و موارد حل‌نشده را ارائه کند.

---

### پیوست وضعیت اجرایی (۲۳ دسامبر ۲۰۲۶)

- پیاده‌سازی مراحل ۳ و ۴ و هر ۸ الزام تکمیلی در سرور، وب و اندروید مرجع انجام و در سند [الزامات باقی‌مانده آموزش فارسی و اسپانیایی](MULTILINGUAL_REMAINING_REQUIREMENTS.md) به همراه یادداشت انتشار ارتقای اندروید (`versionName = 3.6`, Room `18`) و شواهد تست ثبت شده است.
- خروجی آخرین راستی‌آزمایی محلی پس از پایان تغییرات: `node --check` بدون خطا، `node --test tests/*.test.mjs` برابر **`90/90` موفق**، `python3 -m unittest` برابر **`66` موفق و `1` رد مشروط** (نبود فایل seed محلی)، و بررسی XML و تراز سینتکس فایل‌های کاتلین موفق است. اجرای `:app:testDebugUnitTest` و `tests/run.php` در GitHub Actions CI و تغییر تنظیم سرور زنده از `shadow` به `bilingual` طبق [دستورالعمل تعویض مسیر](V5_STEP5_CUTOVER_RUNBOOK.md) در گام پایانی انجام می‌شود.
<!-- SOURCE_END: MULTILINGUAL_LEARNING_AUDIT.md -->


---

<a id="src-review-selection-system"></a>
## سند 7: `REVIEW_SELECTION_SYSTEM.md` — معماری انتخاب هوشمند کلمات یادین — نسخه ۲.۱

- **نام فایل اصلی:** `docs/REVIEW_SELECTION_SYSTEM.md`
- **تعداد خطوط:** `422` · **اندازه:** `36983` بایت · **SHA-256:** `ba626fc4ebae418bbc786890b0c6601cc02bd10d9ef0cfc698df3aa092bd3da2`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: REVIEW_SELECTION_SYSTEM.md sha256=ba626fc4ebae418bbc786890b0c6601cc02bd10d9ef0cfc698df3aa092bd3da2 bytes=36983 -->
# معماری انتخاب هوشمند کلمات یادین | نسخه ۲.۱

**۱۹ دسامبر ۲۰۲۶ · تصمیم‌های آموزشی تأییدشده برای مستندسازی**

بخش‌های ۱ تا ۹ و ۱۱، ۱۴ تا ۱۶ قواعد انتخاب را توضیح می‌دهند. اعداد بخش ۸ مبنای پیشنهادی شبیه‌سازی‌اند. رفتار فعلی وب در بخش ۱۹ جدا شده است. این ویرایش فقط سند را تغییر می‌دهد. [نسخه کامل ۲.۰ و پیوست اولیه](https://github.com/manidigit/Yadin-Server/blob/cf0034048dd93af2e5a056b0bdbedf885c4cf179/docs/REVIEW_SELECTION_SYSTEM.md) برای پیگیری سابقه محفوظ است.

## ۱. اصل انتخاب

مرحله کاربر مسیر آموزش را تعیین می‌کند. مرحله کلمه در انتخاب جدید و مرور هر دو مؤثر است. وضعیت حافظه ترتیب مرور را در محدوده اولویت آموزشی مشخص می‌کند.

در حالت عمومی، کاربر مرحله دوم باید با وجود صدها مرور تخصصی همچنان کلمات مناسب مرحله خودش را یاد بگیرد. برای تمرکز روی موضوع تخصصی می‌تواند دوباره فیلتر مربوط را انتخاب کند. تغییر فیلتر سابقه، سررسید و مرحله کاربر را عوض نمی‌کند.

## ۲. مخزن و پیامدهای ترتیب آموزش

[فهرست ۲۰ مرحله](learning-priority/priority-matches-20-stages.csv) هنگام بررسی ۱۳٬۴۶۵ مدخل داشت. این تصویر مخزن گیت‌هاب است و آمار قطعی سرور زنده محسوب نمی‌شود. با هر انتشار باید توزیع دوباره محاسبه شود.

|مرحله|تعداد|مرحله|تعداد|
|---:|---:|---:|---:|
|۱|۲۵۵|۱۱|۲٬۲۵۳|
|۲|۴۱۹|۱۲|۸۹۶|
|۳|۳۲۷|۱۳|۱٬۰۰۵|
|۴|۱٬۰۰۸|۱۴|۱٬۷۹۷|
|۵|۷۰۹|۱۵|۴۱۰|
|۶|۱٬۲۱۳|۱۶|۱۱۸|
|۷|۴۲۳|۱۷|۲۷۶|
|۸|۳۵۳|۱۸|۳۲۴|
|۹|۸۴|۱۹|۶۹|
|۱۰|۱٬۱۸۷|۲۰|۳۳۹|

با روزی ۵ معرفی، تعداد روز لازم برابر سقف تقسیم تعداد مدخل بر ۵ است. این زمان فقط معرفی را می‌سنجد و تسلط یا روزهای غیرفعال را لحاظ نمی‌کند.

|مرحله|روز معرفی|
|---|---:|
|۱|۵۱|
|۲|۸۴|
|۴|۲۰۲|
|۶|۲۴۳|
|۹|۱۷|
|۱۱|۴۵۱|
|۱۴|۳۶۰|
|۱۹|۱۴|

معرفی کل بانک با این فرض ۲٬۶۹۳ روز طول می‌کشد. این اعداد فقط برای برآورد زمان‌اند. تعداد مدخل‌ها با انتشار داده تغییر می‌کند و اختلاف اندازه مراحل طبیعی است. مرحله کوچک زودتر تمام می‌شود. هیچ واژه‌ای برای یکسان‌سازی تعداد یا مدت مراحل جابه‌جا نشود.

|مدخل در فهرست|مرحله|
|---|---:|
|Hola|۱|
|Gracias|۱|
|Por favor|۱|
|¿Cuánto cuesta?|۱|
|Ser|۱|
|Estar|۱|
|Tener|۱|
|Querer|۱|
|Tengo|۵|
|Yo quiero|۶|
|Yo necesito|۶|
|Yo soy|۶|

## ۳. آموزش کاربردی پیش از آموزش کامل دستور زبان

مرحله هر عبارت بر اساس کاربرد مستقل آن بازبینی شود. برای نمونه، تازه‌وارد به اسپانیا می‌تواند سفارش قهوه را پیش از تسلط بر صرف Querer یاد بگیرد.

|مدخل|مرحله پیشنهادی آموزش|
|---|---|
|Querer|۱|
|Quiero un café|۱|
|Yo quiero|۱|
|Necesito ayuda|۱|
|Tengo hambre|۱|
|Yo soy|۱|
|صرف کامل Querer|مرحله دستوری مربوط|
|صرف کامل Tener|مرحله دستوری مربوط|

این معیار در ممیزی کل مخزن، از جمله عبارات و جملات تازه، به‌کار رود. معرفی زودتر یک عبارت به‌تنهایی مجوز انتقال کل خانواده فعل یا ثبت تسلط بر صرف نیست. جدول بخش ۲ وضعیت فهرست را نشان می‌دهد و این جدول مقصد پیشنهادی را. بانک هنوز تغییر نکرده است.

## ۴. معماری پنج‌بخشی

```mermaid
flowchart TD
 A["کل مخزن"] --> B["دسترسی، جهت، منبع و فیلترها"]
 B --> C["کلمات جدید"]
 B --> D["تمرین‌شده‌های سررسیدشده"]
 C --> E["ترتیب مرحله‌ها"]
 D --> F["مرحله، سپس وضعیت حافظه"]
 E --> G["سهم پویای جلسه"]
 F --> G
 G --> H["تنوع و ترتیب نمایش"]
 H --> I["جلسه کاربر"]
```

|بخش|مسئولیت|
|---|---|
|مخزن|تعیین مجموعه مجاز|
|انتخاب جدید|مسیر آموزش|
|انتخاب مرور|جلوگیری از فراموشی|
|سهم‌بندی|مدیریت ظرفیت یادگیری|
|نمایش|کیفیت تمرین و تنوع|

لایتنر، SM-2 و FSRS سررسید را تعیین می‌کنند. انتخابگر داخل مجموعه مجاز کار می‌کند. تمرین آزاد و تصادفی تابع قواعد مستقل منبع خود هستند.

## ۵. انتخاب جدید از کل مخزن

ابتدا دسترسی حساب، منبع، جهت و تقاطع فیلترها اعمال شوند. در حالت عمومی، از اولین مرحله دارای جدید مجاز شروع و مراحل قبلی به ترتیب پیش از مرحله جاری بررسی شوند. داخل یک مرحله، تنوع و قواعد زوج‌های آموزشی رعایت شود. تنها داده لازم برای ترتیب آموزشی، مرحله هر مدخل است.

با هر انتشار، مدخل‌های تازه مراحل قبلی دوباره در مجموعه واجد شرایط قرار می‌گیرند. سابقه مرور کاربران و نشان‌های آن‌ها حفظ می‌شود. یک کلمه جدید مرحله ۱ می‌تواند برای کاربر مرحله ۵ انتخاب شود.

## ۶. مرحله کاربر از نشان‌های زنجیره‌ای

همان پنج شاخه دایره کلمات، مداومت، تثبیت، تسلط بر کلمات خیلی سخت و استاد آزمون حفظ می‌شوند. هر شاخه چهار نشان برنز، نقره، طلا و پلاتین دارد. هر نشان کسب‌شده یک بار شمرده می‌شود و لغو نمی‌شود. نشان‌های مداومت نیز حساب می‌شوند.

**مرحله کاربر = کمینهٔ ۲۰ و (تعداد نشان‌های کسب‌شده + ۱)**

|نشان|۰|۱|۴|۱۹|۲۰|
|---|---:|---:|---:|---:|---:|
|مرحله|۱|۲|۵|۲۰|۲۰|

عملکرد اخیر برای تنظیم ترکیب جلسه استفاده می‌شود. سطح آزمون، سختی شخصی و درصد موفقیت، مرحله حاصل از نشان‌ها را تغییر نمی‌دهند.

## ۷. پایان مرحله و ادامه مسیر

تا وقتی جدید مجاز در مراحل قبلی و جاری وجود دارد، از مراحل دورتر جدید وارد حالت عمومی نشود. پس از پایان این مجموعه، معرفی از اولین مرحله بعدی مجاز که کلمه دارد ادامه پیدا کند. این پیشروی در فهرست، نشان جدید ایجاد نمی‌کند. در مرحله ۲۰ از محدوده بانک عبور نمی‌کنیم.

برای نمونه، اگر فقط دو جدید مرحله ۲ باقی مانده و سهم جدید پنج است و مرحله ۱ تمام شده، دو مورد مرحله ۲ و سپس سه مورد مرحله ۳ انتخاب شوند، مشروط به دسترسی. پایان نتایج یک فیلتر به معنای اتمام کل مرحله نیست.

طبق قواعد حساب در پیش‌نویس اولیه، کاربر رایگان تا مرحله ۳ جدید می‌گیرد و سقف روزانه ۲۰ پاسخ دارد. محدودیت واقعی از مجوز حساب خوانده شود. حساب آزمایشی یا اشتراکی این دو سقف رایگان را ندارد. تغییر منبع نباید دسترسی بیشتری ایجاد کند.

## ۸. سهم پویای جلسه

در حالت عمومی عادی با ظرفیت ۲۰، سهم پیشنهادی ۵ جدید (۲۵٪) و ۱۵ مرور (۷۵٪) است. از کل جلسه، ۱۳ جایگاه (۶۵٪) برای مرور تا مرحله کاربر و ۲ جایگاه (۱۰٪) برای مرور بالاتر است. این دو جزئی از ۱۵ مرورند.

|وضعیت|مرور تا مرحله کاربر|جدید در مسیر آموزشی|مرور بالاتر|کل|
|---|---:|---:|---:|---:|
|کاملاً جدید|۰|۲۰|۰|۲۰|
|مرور کم|۸|۱۰|۲|۲۰|
|عادی|۱۳|۵|۲|۲۰|
|انباشت متناسب با مرحله|۱۵|۳|۲|۲۰|
|انباشت شدید متناسب با مرحله|۱۷|۱|۲|۲۰|
|انباشت شدید خارج از مرحله در مثال زیر|۱۰|۸|۲|۲۰|

**نمونه تصمیم برای کاربر مرحله ۲.** از ۵۰۰ مرور عقب‌افتاده، ۱۰ مورد مرحله ۱ و ۲ و ۴۹۰ مورد مرحله ۳ تا ۲۰ هستند. ۳۰۰ جدید مناسب موجود است. دقت کلی ۴۰٪ معلوم نمی‌کند کاربر در سطح خودش مشکل دارد. ۱۰ مرور متناسب، ۸ جدید مناسب و ۲ مرور بالاتر انتخاب شوند. عملکرد و حجم بدهی دو گروه جدا گزارش شود. صرفاً به دلیل بدهی یا خطای مراحل بالاتر، معرفی مناسب کاهش پیدا نکند.

اگر مرور بالاتر وجود ندارد، جای آن ابتدا به مرور متناسب و سپس به جدید مجاز برسد. نمونه عادی بدون مرور بالاتر ۱۵ مرور متناسب و ۵ جدید است. در کمبود مرور متناسب، جدید مجاز جای آن را بگیرد. در نبود جدید مجاز، سهم آن به مرور متناسب برسد. برای پرکردن اجباری جلسه، سهم محدود بالاتر بزرگ نشود. در صورت کمبود، جلسه کوتاه‌تر و فیلتر مرتبط پیشنهاد شود. این قواعد تکمیل ظرفیت برای آزمون‌اند.

### اندازه جلسه و اهداف روزانه پیشنهادی برای آزمون

|درخواست|جدید عادی|مرور عادی|
|---:|---:|---:|
|۵|۱|۴|
|۱۰|۲|۸|
|۱۵|۴|۱۱|
|۲۰|۵|۱۵|
|۳۰|۷|۲۳|
|۵۰|۱۲|۳۸|
|۱۰۰|۲۵|۷۵|

نمونه‌ها قبل از سقف روز و ظرفیت مخزن‌اند. روش گردکردن و جبران سهم‌های کوچک در جلسات بعد باید آزموده شود. ده جلسه ۲۰ کارتی با پنج معرفی در هر جلسه یعنی ۵۰ مفهوم تازه در یک روز و بار مرور روزهای بعد.

|نمونه کاربر|هدف روزانه معرفی|
|---|---|
|مبتدی|۵ تا ۱۰|
|متوسط|۱۰ تا ۱۵|
|پیشرفته|۱۵ تا ۲۵|
|فشرده|قابل تنظیم توسط کاربر|

در روز اول ابتدا ۵ تا ۱۰ پیشنهاد شود. ۲۰ جدید مثال ظرفیت جلسه بدون سابقه در صورت درخواست ادامه و اجازه تنظیمات است. هدف آموزشی روز از سقف اشتراک جداست. ظرفیت جلسه از درخواست و سهمیه پاسخ باقی‌مانده کمتر یا مساوی است. معرفی‌های جلسات قبلی همان روز از بودجه جدید کسر می‌شوند. در نبود مرور و اتمام بودجه جدید، جلسه کوتاه شود. اعداد جدول هرگز مجوز ورود کارت نامناسب یا عبور از حساب نیستند.

## ۹. انتخاب مرور ابتدا بر اساس مرحله و سپس حافظه

برای کاربر مرحله سوم در حالت عمومی:

|گروه|اولویت|
|---|---|
|مرور مرحله ۱|بسیار بالا|
|مرور مرحله ۲|بالا، پیش از مرحله ۳|
|مرور مرحله ۳|بالا|
|جدید مراحل ۱ تا ۳|سهم محفوظ در صورت وجود|
|مرور مرحله ۴|محدود|
|مرور مراحل ۵ تا ۲۰|محدودتر، در همان سهم بالاتر|
|جدید مراحل دور|خارج از انتخاب خودکار طبق بخش ۷|

در هر سهم، مراحل پایین‌تر مقدم‌اند. در یک مرحله، تأخیر و وضعیت حافظه از جمله خطای اخیر، اشتباه متوالی و زمان انتظار بررسی شوند. ستاره و اهمیت شخصی فقط میان موارد هم‌اولویت اثر بگذارند. یک کارت تخصصی بسیار عقب‌افتاده نمی‌تواند جای سهم جدید یا مرور متناسب را بگیرد.

تأخیر نسبی = روزهای گذشته از موعد تقسیم بر فاصله برنامه‌ریزی‌شده، ضرب در ۱۰۰. برای فاصله صفر یا نامعلوم این تقسیم معتبر نیست و باید معیار جایگزین موتور تعیین شود.

|کلمه|مرحله|فاصله به روز|تأخیر به روز|تأخیر نسبی|رتبه صرفاً زمانی|
|---|---:|---:|---:|---:|---:|
|Hola|۱|۳۰|۲|۷٪|۴|
|Comer|۲|۷|۵|۷۱٪|۲|
|Conducir|۶|۱|۳|۳۰۰٪|۱|
|Trayectoria|۱۲|۳۰|۱۵|۵۰٪|۳|

جدول اثر زمان را به‌تنهایی نشان می‌دهد. برای کاربر مرحله ۲، Hola و Comer در سهم متناسب و Conducir و Trayectoria در سهم بالاترند. اگر دو کارت در یک مرحله با فاصله یک روز و سه ماه هر دو سه روز تأخیر داشته باشند، تأخیر نسبی اولی بیشتر است.

|موتور|معیار اصلی میان سررسیدها|
|---|---|
|لایتنر|جعبه، تأخیر نسبی، سابقه اشتباه|
|SM-2|فاصله تعیین‌شده، تأخیر نسبی و سابقه پاسخ|
|FSRS|احتمال فعلی یادآوری در مقایسه با نرخ هدف|

اطلاعاتی را که FSRS قبلاً در حافظه لحاظ کرده با ضریب مستقل سختی دوباره نشماریم. زمان‌بندی اصلی هیچ‌کدام تغییر نمی‌کند.

## ۱۰. سختی و سطح آزمون

|مفهوم|کاربرد|
|---|---|
|مرحله کلمه|ترتیب آموزش|
|سختی ذاتی|دشواری عمومی|
|سختی شخصی|دشواری برای همین فرد و جهت، قابل استفاده فراتر از فیلتر|
|سطح آزمون|دشواری گزینه‌های انحرافی|

|مرحله کاربر|آسان|متوسط|سخت|خیلی سخت|
|---|---:|---:|---:|---:|
|۱ تا ۳|۶۵٪|۳۰٪|۵٪|صفر|
|۴ تا ۷|۴۵٪|۴۰٪|۱۳٪|۲٪|
|۸ تا ۱۲|۲۵٪|۴۵٪|۲۵٪|۵٪|
|۱۳ تا ۱۶|۱۵٪|۳۵٪|۳۵٪|۱۵٪|
|۱۷ تا ۲۰|۱۰٪|۲۵٪|۴۰٪|۲۵٪|

جدول صرفاً پیشنهاد آزمایشی و ترجیح انعطاف‌پذیر برای جدیدهاست. Beber با برچسب سخت در فهرست بررسی‌شده همچنان برای مرحله اول ضروری است. در مرورها نیز افزایش سختی شخصی نباید به توالی ممتد کلمات دشوار و شکست منجر شود.

## ۱۱. رفتار فیلترها و کل مخزن

انتخاب «غذا» برای مبتدی درخواست اصطلاحات آشپزی مرحله ۱۸ نیست. برداشتن خودکار سقف آموزشی با هر فیلتر رد می‌شود. مجموعه مجاز از اشتراک قیود صریح کاربر و دسترسی حساب ساخته شود.

|منبع یا فیلتر|رفتار پیشنهادی|
|---|---|
|کل کلمات|مسیر کامل و پویای آموزشی|
|فقط تمرین‌شده‌ها|فقط مرورهای واجد شرایط|
|فقط تمرین‌نشده‌ها|فقط جدید با ترتیب آموزشی|
|فقط مهم‌ها|اولویت انتخاب شخصی در مجموعه ستاره‌دار|
|دسته|حفظ ترتیب در همان دسته|
|فعل، اسم، صفت و سایر|ترتیب آموزشی داخل همان نقش|
|فقط منفی‌ها|حفظ ترتیب در منفی‌ها|
|سخت یا خیلی سخت|رعایت درخواست صریح سختی|
|هفتگی|فقط سررسید همان جعبه|
|ماهانه|فقط سررسید همان جعبه|
|یادگرفته‌شده|قواعد همان منبع|
|تصادفی|تصادف در محدوده مجاز|
|تمرین آزاد|امکان کنارگذاشتن محدودیت آموزشی اختیاری با حفظ دسترسی حساب|

اگر از ۲۰ کارت پزشکی فقط ۸ مورد مناسب است، همان ۸ ارائه و گسترش محدوده پیشنهاد شود. ۱۲ کارت غذا بدون انتخاب کاربر اضافه نشود. در مجموعه تهی، علت کمبود یا محدودیت از نبود عمومی کارت تفکیک شود.

کاربر مرحله ۲ که ۵۰ کلمه پزشکی مرحله ۱۴ را قبلاً خوانده، با انتخاب مجدد پزشکی، مرورهای مجاز همان دسته را به ترتیب مرحله و سپس وضعیت حافظه دریافت می‌کند. در این مرور تخصصی محدودیت دو کارت حالت عمومی اعمال نمی‌شود. پس از برداشتن فیلتر، همان کارت‌ها فقط در سهم کوچک بالاتر رقابت می‌کنند. شمار سررسیدهای هر فیلتر برای تشخیص انباشت نمایش داده شود.

در «فقط تمرین‌شده‌ها» جدید و در «فقط تمرین‌نشده‌ها» مرور وارد نشود. در روزانه لایتنر، سررسید روزانه و جدید مجازند. در مرور هوشمند، سررسید همه جعبه‌ها و جدید مجازند. نسبت ترکیبی به منبع تک‌گروهی تحمیل نشود.

## ۱۲. پیشنهاد آزمایشی جهت معکوس فارسی به اسپانیایی

تشخیص «سیب» با دیدن Manzana و تولید Manzana از «سیب» دو توانایی متفاوت‌اند. [پژوهش بازیابی مکرر واژگان](https://pubmed.ncbi.nlm.nih.gov/18276894/) اهمیت بازیابی برای ماندگاری را نشان می‌دهد. شرط دو روز پیشنهاد یادین است.

|وضعیت عادی|اولین ورود خودکار به معکوس|
|---|---|
|هرگز تمرین نشده|خیر|
|فقط یک بار دیده|ترجیحاً خیر|
|پاسخ اولیه اشتباه و بدون موفقیت بعدی|خیر|
|موفقیت در دو روز متفاوت|بله|
|تثبیت‌شده|بله|
|یادگرفته‌شده|بله|

انتظار برای تسلط کامل ممکن است تولید را ماه‌ها عقب بیندازد. پس از فعال‌سازی، ضعف جدید در جهت عادی نباید سابقه یا مرور سررسیدشده معکوس را حذف کند. وضعیت حافظه هر جهت مستقل بماند. اولین تمرین جهت دوم یک مفهوم آشنا در آمار و بودجه معرفی مفهوم جدید جدا ثبت شود. شمار پاسخ‌های اشتراک همچنان تابع قواعد حساب است.

## ۱۳. خانواده کلمه، مثال و صرف

انتخاب تصادفی مدخل‌ها حتی داخل یک مرحله، رابطه پیش‌نیازها را حفظ نمی‌کند. نمونه مسیر یک خانواده در چند نوبت:

|ترتیب|مدخل|هدف|
|---:|---|---|
|۱|Tener|مفهوم اصلی|
|۲|Tengo|کاربرد شخصی|
|۳|Tengo hambre|کاربرد روزمره|
|۴|¿Tienes tiempo?|پرسش|
|۵|Tenemos|گسترش صرف|
|۶|Tener que|ساختار دستوری|
|۷|Tengo que trabajar|کاربرد در جمله|

این نمونه ترتیب مفهومی خانواده است. عبارات مستقل بخش ۳ می‌توانند پیش از صرف رسمی معرفی شوند. این ترتیب به معنی نمایش متوالی در یک جلسه نیست. اگر از پنج کلمه اصلی جمله چهار مورد ناآشناست، معرفی خودکار معمولاً زود است، مگر یک عبارت ضروری و مستقل. آمادگی پیش‌نیازها از روابط و سابقه فرد بررسی شود.

|ترکیب نمونه ۱۰ مدخل جدید مبتدی|تعداد|
|---|---:|
|کلمات مستقل|۴|
|افعال و صورت‌های پرکاربرد|۲|
|عبارات مکالمه‌ای|۲|
|جمله و مثال ساده|۲|

با پیشرفت، سهم جمله، ساختار و اصطلاح افزایش یابد. توانایی جمله‌سازی در کنار شمار واژه‌ها ارزیابی شود.

## ۱۴. نمایش الزامی کلمات اشتباه‌گرفتنی کنار هم

هرگاه اعضای رابطه مشخص «اشتباه نگیر» در مجموعه مجاز جلسه انتخاب شوند، باید پشت‌سرهم و بدون کارت واسط بیایند. این الزام هم در معرفی و هم در مرور بر تنوع دسته، نوع کلمه و پخش معمول کارت‌ها مقدم است. شباهت موضوعی یا عضویت در خانواده فعل به‌تنهایی این الزام را ایجاد نمی‌کند.

|جایگاه نمونه|اسپانیایی|فارسی|
|---:|---|---|
|۱|Pero|اما|
|۲|Perro|سگ|
|۳|Caro|گران|
|۴|Carro|ماشین یا گاری|
|۵|Pollo|مرغ|
|۶|Poyo|سکوی سنگی|

|تمرین مقایسه‌ای|ترجمه|
|---|---|
|El perro es grande.|سگ بزرگ است.|
|Quiero ir, pero no puedo.|می‌خواهم بروم، اما نمی‌توانم.|

زوج مجاز به شکل یک بلوک انتخاب و جابه‌جا شود. هر عضو یک جایگاه از سهم مربوط خود مصرف می‌کند. برای عضو خارج از فیلتر، فاقد دسترسی یا فاقد سررسید، مجوز تازه ایجاد نشود. نحوه حل هم‌پوشانی چند زوج و کمبود جایگاه در بخش ۲۱ برای آزمون مشخص شده است. این تصمیم در طراحی جلسه بر قاعده فاصله‌گذاری قبلی مقدم است.

## ۱۵. ترتیب نمایش

قرار دادن همه جدیدها در انتها، کاربرانی را که نیمه‌کاره خارج می‌شوند از معرفی محروم می‌کند. نمونه پخش ۱۵ مرور و ۵ جدید:

|کارت‌ها|مرور|جدید|
|---|---:|---:|
|۱ تا ۴|۳|۱|
|۵ تا ۸|۳|۱|
|۹ تا ۱۲|۳|۱|
|۱۳ تا ۱۶|۳|۱|
|۱۷ تا ۲۰|۳|۱|

در صورت امکان با مرور نسبتاً آسان شروع شود. جای دقیق جدیدها در بلوک‌ها قابل حدس نباشد. بلوک‌های بخش ۱۴ حفظ شوند، حتی اگر از مرز دو ردیف جدول عبور کنند. در بقیه موارد از توالی کارت‌های خیلی سخت پرهیز شود. یک خانواده جلسه را اشغال نکند. تنوع موضوعی به مرور ضروری لطمه نزند. ورود کارت مرتبط سهم جدید و مرور را برهم نزند. دیدن واژه در پشت کارت به‌تنهایی تمرین مستقل یا سررسید ایجاد نمی‌کند.

## ۱۶. کنترل نهایی جلسه

۱. ظرفیت واقعی را با درخواست و سهمیه باقی‌مانده حساب تطبیق بده.  
۲. منبع، جهت و فیلترها را اعمال کن.  
۳. جدید، مرور متناسب و مرور بالاتر را جدا بشمار. مرحله و سررسید هر گروه را پیش از انتخاب بررسی کن.  
۴. سهم‌ها را طبق بخش ۸ یا قواعد منبع تخصصی بخش ۱۱ تعیین کن.  
۵. زوج‌های اشتباه‌گرفتنی را یکجا بچین و سپس تنوع و پخش جدیدها را اعمال کن.  
۶. تعداد، دسترسی، سهم‌ها، نبود کارت تکراری در جلسه و مجاورت زوج‌ها را پس از هر جابه‌جایی دوباره کنترل کن.

## ۱۷. پیشنهاد آزمایشی برای کلمات شخصی و ستاره‌دار

کاربری که امروز در اداره مهاجرت یا کلاس رانندگی واژه‌ای را اضافه کرده، نباید پشت ۱۳ هزار مدخل عمومی منتظر بماند. از سوی دیگر ورود ۵۰۰ کلمه شخصی در یک روز نباید مسیر عمومی را حذف کند.

- جدیدهای شخصی صف اولویت اختصاصی داشته باشند. در صورت وجود، حداکثر حدود ۲۰٪ **سهم جدیدها** در حالت ترکیبی به آن‌ها برسد. برای پنج جدید یعنی حدود یک مورد.
- تمرین‌شده شخصی طبق حافظه مرور شود.
- ستاره امتیاز محدود اضافه کند. «فقط مهم‌ها» کل جلسه را به همین مجموعه محدود کند.
- برای جلسات کوچک، گردکردن نباید به محرومیت دائمی منجر شود. روش جبران آزموده شود.

## ۱۸. جلوگیری از انتظار دائمی

امتیاز پایین تکراری ممکن است یک کارت را برای همیشه از انتخاب خارج کند. در محدوده سهم و مرحله مربوط، زمان انتظار در کنار تأخیر نسبی و احتمال فراموشی لحاظ شود.

|انتظار پس از موعد|رفتار آزمایشی|
|---|---|
|کمتر از ۳ روز|عادی|
|۳ تا کمتر از ۷ روز|افزایش تدریجی|
|۷ تا کمتر از ۱۴ روز|اولویت بیشتر|
|۱۴ تا ۳۰ روز|اولویت بالا|
|بیشتر از ۳۰ روز|سهم اختصاصی مرورهای انباشته|

جدیدهای باقی‌مانده هر مرحله نیز با طولانی شدن انتظار فرصت معرفی بگیرند. اگر روزانه ۴۰ کارت به صف سررسید وارد و فقط ۲۰ پاسخ ثبت شود، حتی با صرف همه ظرفیت برای مرور، بدهی دست‌کم ۲۰ کارت در روز رشد می‌کند. ترتیب انتخاب به‌تنهایی کافی نیست. اگر بدهی متناسب در حال رشد است، سرعت معرفی مطابق بخش ۸ کاهش یابد. اگر رشد مربوط به مراحل بالاتر است، شمار موارد در فیلتر تخصصی مشخص شود. با ورودی بیشتر از سهم محدود، تخلیه صف بالاتر تضمین نمی‌شود.

## ۱۹. تطبیق گزارش با کد و مستندات

منابع بررسی علاوه بر [همین سند در تاریخچه](https://github.com/manidigit/Yadin-Server/commits/main/docs/REVIEW_SELECTION_SYSTEM.md)، [مشخصات اصلی، فصل ۱۵](Yadin-Specification.md#s15)، [موتور وب](../web/js/core/reviewEngine.js)، [فهرست و طبقه‌بندی مرحله](../web/js/domain/priorityPilot.js) و [جدول مرحله‌ها](learning-priority/priority-matches-20-stages.csv) هستند. نتایج زیر به خواندن کد وب در زمان گزارش مربوط‌اند. آزمون اجرایی سرور یا اندروید انجام نشده است.

|موضوع|نتیجه|
|---|---|
|تأثیر مدال‌ها|در وب reviewPilotStage تعداد دستاورد را نادیده می‌گیرد و برای منابع مشمول Infinity برمی‌گرداند.|
|تقدم مرور|در مسیر مرحله‌ای عادی sortWaterfallByStage مرورهای مرحله‌دار را قبل از جدیدهای مرحله‌دار می‌آورد.|
|سقف مرحله آموزشی|تمام مراحل برای این مسیر بازند. محدودیت حساب مستقل است.|
|کلمات شخصی|فاقد مرحله‌اند و در مسیر مرحله‌ای پس از گروه‌های مرحله‌دار می‌آیند.|
|جهت معکوس|prioritizeReviewPool ابتدا یادگرفته‌شده‌های عادی، سپس تمرین‌شده‌ها و بعد بقیه را می‌آورد. ترتیب مرحله‌ای فقط برای گروه آخر و در صورت فعال بودن اعمال می‌شود.|
|همه کلمات عمومی تازه بی‌مرحله می‌مانند|این تعمیم در وب صحیح نیست.|
|تمام فیلترها مستقیماً در دیتابیس اجرا می‌شوند|برای وب دقیق نیست. بخشی از پالایش روی مجموعه در حافظه انجام می‌شود.|
|آزمون‌های بلااستفاده جهت معکوس اندروید|مستقلاً تأیید نشده است. مسیر واقعی برنامه با آزمون‌ها مقایسه شود.|
|تکرار شرط‌ها و پرسمان‌های سنگین اندروید|نیازمند بازبینی مستقل و اندازه‌گیری است.|

در وب، pilotStage ابتدا شناسه ثابت را جست‌وجو می‌کند. برای مدخل عمومی ناشناخته با متن اسپانیایی قابل استفاده، [classifySpanishStage](../web/js/domain/stageClassifier.js) مرحله را تخمین می‌زند. شخصی یا فاقد متن ممکن است بی‌مرحله بماند. فصل ۱۵ نیز طبقه‌بندی زمان اجرا را شرح می‌دهد. هنگام مرکزی‌کردن داده، قابلیت موجود تکرار نشود. اختلاف گزارش‌شده بخش ۶٫۵ مشخصات اصلی و فصل ۱۵، وضعیت فیلترهای خاص و برابری دو پلتفرم در بازبینی بعدی تعیین تکلیف شوند.

## ۲۰. پنج پیشنهاد تکمیلی برای آزمون آینده

1. **تغییر شیوه آموزش برای خطای مکرر.** به‌جای اتکای صرف به تکرار بیشتر، مثال ساده‌تر، توضیح فارسی، مقایسه با مشابه، ریشه و خانواده، تمرین شنیداری در صورت وجود یا تغییر موقت نوع سؤال ارائه شود.
2. **پیش‌بینی بار چند روز آینده.** برای فرد با ظرفیت معمول ۲۰ کارت و ۸۰ سررسید متناسب فردا، معرفی ۲۰ مورد دیگر امروز بازبینی شود.
3. **تنظیم سرعت با رفتار واقعی.** اگر کاربر معمولاً فقط ۱۲ کارت از ۲۰ را تمام می‌کند، ظرفیت پیشنهادی جلسه و نسبت جدید بر اساس عملکرد نزدیک به ۱۲ هم آزمایش شود.
4. **تفکیک شناخت از تسلط.** پاسخ صحیح چهارگزینه‌ای آسان و بازیابی مستقل شواهد متفاوتی برای سنجش یادگیری‌اند. فعلاً امتیازدهی تأییدشده لایتنر تغییر نکند.
5. **داده مرکزی مشترک.** برای کاهش اختلاف اندروید و وب و مهار رشد دیتابیس، مرحله عمومی یک‌بار به‌ازای مفهوم ذخیره و همراه نسخه بانک منتشر شوند. برای هر کاربر و تمام ۱۳ هزار مدخل ردیف اولویت خالی ساخته نشود. اولویت شخصی هنگام انتخاب از داده موجود به دست آید.

## ۲۱. مرز تصمیم قطعی و پارامتر آزمایشی

|تصمیم تثبیت‌شده در طراحی|آنچه در شبیه‌سازی باید روشن شود|
|---|---|
|مرحله از نشان‌های زنجیره‌ای و پیشروی به ترتیب بانک|اثر انتشار مدخل جدید در مرحله قبلی|
|تفکیک بار مرور متناسب و بالاتر|مرز عددی وضعیت عادی، انباشت و انباشت شدید، بازه محاسبه دقت و حداقل نمونه|
|مبنای ۱۳ مرور متناسب، ۵ جدید و ۲ مرور بالاتر|گردکردن سهم‌ها در جلسات کوچک، جبران کسری و کمبود کاندید|
|فیلتر تخصصی و بازگشت به حالت عمومی|تشخیص و نمایش تعداد کارت‌های عقب‌افتاده هر فیلتر|
|الزام مجاورت زوج‌های اشتباه‌گرفتنی|در کمبود جا، انتقال کل زوج به اولین جای مناسب آزموده شود. در روابط هم‌پوشان، همه پیوندها همیشه هم‌زمان مجاورشدنی نیستند. انتخاب زوج و نوبت‌بندی پیوندها نیاز به آزمون دارد.|

پیشنهادهای مربوط به هدف روزانه، ترکیب دشواری، اولین ورود معکوس، ترکیب نوع محتوا، سهم شخصی و حدود انتظار هنوز تنظیمات مصوب محصول نیستند. سه موتور مستقل باقی می‌مانند.

## ۲۲. نقشه راه و ارزیابی

|اولویت|اقدام|
|---:|---|
|۱|ممیزی کاربرد مستقل عبارت‌ها در کل مخزن بدون تغییر مرحله برای توازن تعداد|
|۲|تطبیق نشان‌ها و مرحله کاربر در وب و اندروید|
|۳|تفکیک سه گروه جلسه و تعریف منبع، جهت و فیلترها|
|۴|آزمون سهم‌های پویا، ترتیب مرحله، اولویت حافظه و مجاورت زوج‌ها|
|۵|شبیه‌سازی ۳۰، ۹۰ و ۳۶۵ روزه با بانک نسخه‌دار و سابقه پاسخ یکسان برای هر موتور|
|۶|مقایسه با رفتار جاری، تنظیم ضرایب و تأیید پیش از پیاده‌سازی|
|۷|پیاده‌سازی هماهنگ، آزمون، مستندسازی و به‌روزرسانی مشخصات پس از مجوز جداگانه|

### آزمون‌های پذیرش پیشنهادی

|سناریو|نتیجه یا شاخص|
|---|---|
|مبتدی با روزی ۲۰ تمرین تا روز ۹۰|ترتیب معرفی، پوشش مرحله، تثبیت، حجم و سن بدهی هر گروه|
|۰، ۱، ۱۹ و ۲۰ نشان|به‌ترتیب مراحل ۱، ۲، ۲۰ و ۲۰|
|مراحل بزرگ ۱۱ و ۱۴، کوچک ۹ و ۱۹ و انتشار تازه|ادامه پس از پایان، پوشش موارد تازه قبلی و حفظ مرحله کلمات|
|شش ردیف بخش ۸|مجموع هر ردیف ۲۰ و تفکیک صحیح معرفی از مرور|
|۱۰ مرور متناسب، ۴۹۰ بالاتر، ۳۰۰ جدید، دقت کلی ۴۰٪|۱۰ متناسب، ۸ جدید، ۲ بالاتر|
|۵۰ پزشکی مرحله ۱۴ برای کاربر مرحله ۲|در فیلتر پزشکی انتخاب از همان مجموعه، در حالت عمومی رقابت در سهم بالاتر|
|۴۰ ورودی و ظرفیت ۲۰، بازگشت پس از غیبت|تفکیک منشأ انباشت و زمان انتظار هر گروه|
|جلسات ۵ تا ۱۰۰، ده جلسه در روز، خروج در کارت ۱۲|نسبت واقعی دیده‌شده، جبران گردکردن، رعایت بودجه و بار فردا|
|رایگان، آزمایشی، اشتراکی و فیلتر کم‌نتیجه|حفظ مجوز، عدم خروج از فیلتر و توضیح کمبود|
|۵۰۰ شخصی، ستاره‌ها و خانواده‌ها|زمان تا اولین نمایش، سهم عمومی، تنوع|
|Pero و Perro در دو دسته متفاوت|اختلاف شماره جایگاه دقیقاً یک، حتی پس از مرتب‌سازی نهایی|
|معکوس، فلش‌کارت و آزمون|استقلال سابقه، تفکیک معرفی مفهوم از جهت دوم|
|داده و تنظیم یکسان اندروید و وب|برابری قواعد انتخاب، شمارش و دسترسی، زمان ساخت جلسه و تعداد پرسمان‌ها|

شبیه‌سازی هنوز اجرا نشده است. نرخ یادآوری در اولین تلاش بافاصله، نسبت تکمیل جلسات، پوشش هر مرحله، تعداد مفاهیم یکتا و جهت‌های فعال، حجم و سن بدهی و بار آینده به تفکیک دو گروه مرور گزارش شود.
<!-- SOURCE_END: REVIEW_SELECTION_SYSTEM.md -->


---

<a id="src-database-optimization-plan"></a>
## سند 8: `DATABASE_OPTIMIZATION_PLAN.md` — طرح جامع بهینه‌سازی و کاهش حجم پایگاه داده

- **نام فایل اصلی:** `docs/DATABASE_OPTIMIZATION_PLAN.md`
- **تعداد خطوط:** `246` · **اندازه:** `30867` بایت · **SHA-256:** `573f3b700d080a2f018c2870625aa258aa2f2056cbd400677012e4a5c71cb2ec`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: DATABASE_OPTIMIZATION_PLAN.md sha256=573f3b700d080a2f018c2870625aa258aa2f2056cbd400677012e4a5c71cb2ec bytes=30867 -->
# طرح جامع بهینه‌سازی و کاهش حجم پایگاه داده یادین (Database Optimization Plan)

**تاریخ تدوین:** ۱۴ دسامبر ۲۰۲۶  
**مرجع گزارش مبنا:** استخراج زنده از MariaDB سرور و اسکرین‌شات نسخه ۲٫۹ اندروید  
**هدف:** کاهش حجم پایگاه داده سرور از ~۲۳۰ مگابایت به زیر ۶۰ مگابایت و جلوگیری از انباشت مجدد اطلاعات زائد، بدون کوچک‌ترین خطر برای داده‌های آموزشی، پیشرفت کاربران، واژگان و همگام‌سازی دستگاه‌ها.

---

## ۱. جمع‌بندی مدیریتی و اثبات آمار واقعی

در ۱۴ دسامبر ۲۰۲۶، با اجرای گزارش‌گیر فقط‌خواندنی روی پایگاه داده عملیاتی سرور، فرضیهٔ اولیه به طور قطعی اثبات شد:
**مجموعه کلمات و اطلاعات زبان‌شناسی یادین هیچ مشکلی از نظر حجم ندارند و تنها ۳۸٫۳ مگابایت فضا مصرف کرده‌اند.**
حجم بالای پایگاه داده (~۲۳۰ مگابایت روی دیسک شامل ۱۷۸٫۷ مگابایت داده و ایندکس + ۵۳ مگابایت فضای خالی تکه‌تکه‌شده InnoDB) تماماً ناشی از انباشت لاگ‌های عملیاتی، رونوشت‌های میانی جلسات مرور و وضعیت‌های پیش‌فرض تکراری است.

### مقایسه حجم داده‌های اصلی در برابر داده‌های جانبی سرور

| بخش داده | ردیف تقریبی | حجم تخصیص‌یافته (MB) | سهم از کل پایگاه داده | وضعیت ضرورت |
|---|---:|---:|---:|---|
| **کلمات اصلی و روابط** (`concepts`, `contents`, `concept_relations`, `concept_categories`) | ~۸۲٬۸۰۰ | **۳۸٫۳۱ MB** | **۲۱٫۴٪** | حیاتی و غیرقابل حذف (هسته آموزشی) |
| **لاگ‌های همگام‌سازی** (`sync_operations`, `sync_change_log`) | ۱۹۲٬۲۲۹ | **۹۵٫۲۸ MB** | **۵۳٫۳٪** | بیش از ۹۰٪ قابل تلخیص و فشرده‌سازی |
| **آیتم‌های جلسات مرور** (`user_review_session_items`, `user_review_history`) | ۴۱٬۱۴۵ | **۲۱٫۸۹ MB** | **۱۲٫۳٪** | بخش عمده مربوط به جلسات تمام‌شده و رهاشده |
| **تغییرات واژگان** (`vocabulary_changes`) | ۸٬۲۰۷ | **۱۱٫۸۴ MB** | **۶٫۶٪** | ۶ مگابایت رونوشت تکراری JSON انتشارهای قبلی |
| **وضعیت‌های دشواری** (`user_difficulty_states`) | ۱۳٬۷۷۸ | **۶٫۸۶ MB** | **۳٫۸٪** | بیش از ۱۱٬۶۰۰ ردیف استریک صفر دارند |
| **سایر جداول و توکن‌ها** (کاربران، دستگاه‌ها، دستاوردها، توکن‌ها) | ~۶٬۶۰۰ | **۴٫۵۱ MB** | **۲٫۶٪** | ۳۵۰ توکن منقضی‌شده و قابل پاک‌سازی |
| **فضای آزاد مسدود InnoDB (`DATA_FREE`)** | — | **۵۳٫۰۰ MB** | — | فضای خالی محبوس که باید به دیسک برگردد |
| **جمع کل تخصیص‌یافته** | **۳۴۵٬۳۰۶** | **۱۷۸٫۶۹ MB** | **۱۰۰٪** | — |

---

## ۲. ریشه‌یابی چهارگانه افزایش حجم

### ۲.۱. رشد بی‌رویه لاگ‌های همگام‌سازی (۹۵٫۳ مگابایت — ۵۳٫۳٪ دیتابیس)
- در جدول `sync_operations` (۵۴٫۲ مگابایت)، بیش از ۱۰۸٬۰۰۰ عملیات ثبت‌شده تنها از یک دستگاه اندروید (دستگاه شماره ۳) آمده است. به ازای هر پاسخ کاربر در آزمون یا فلش‌کارت، چندین رکورد جداگانه با فیلد حجیم `result_json` ثبت شده است.
- در جدول `sync_change_log` (۴۱٫۱ مگابایت)، از ۵۷٬۲۹۹ ردیف موجودیت `review_session_item`، تنها ۳۳٬۲۵۳ شناسه یکتا وجود دارد؛ یعنی برای یک آیتم چندین نسخه میانی با فیلد `payload_json` انباشته شده است.
- به دلیل نبود سیاست نگهداری (TTL / Retention)، نسخه‌های قدیمی هیچ‌گاه پاک نشده‌اند.

### ۲.۲. انباشت آیتم‌های جلسات مرور ناتمام و تمام‌شده (۲۱٫۹ مگابایت)
- ۳۹۲ جلسه مرور رهاشده (`ABANDONED`) شامل **۱۹٬۰۲۵ ردیف آیتم** در جدول `user_review_session_items` وجود دارد که کاربر هرگز به آن‌ها بازنمی‌گردد.
- ۵۴۹ جلسه پایان‌یافته (`COMPLETED`) شامل **۱۴٬۲۰۰ ردیف آیتم** همچنان با جزئیات کامل ذخیره هستند، در حالی که نتایج و سوابق آن‌ها در `user_review_history` ثبت شده و نیازی به حفظ ردیف‌های موقت جلسه نیست.

### ۲.۳. رونوشت‌های تکراری JSON در تاریخچه انتشار واژگان (۱۱٫۸ مگابایت)
- جدول `vocabulary_changes` حاوی ۴٬۴۲۵ ردیف با مقدار غیرتهی در `payload_json` (با حجم ۶٫۰۵ مگابایت) است. از آنجا که محتوای منتشرشده در جدول‌های `concepts` و `contents` موجود است، نگهداری متن کامل JSON واژه‌ها در لاگ تغییرات افزونگی خالص است.

### ۲.۴. وضعیت‌های دشواری پیش‌فرض با شمارنده صفر (۶٫۹ مگابایت)
- از ۱۴٬۱۴۷ ردیف در `user_difficulty_states`، تعداد **۱۱٬۶۳۴ ردیف (۸۲٫۲٪)** دارای استریک صفر (`consecutive_correct = 0` و `consecutive_wrong = 0`) هستند که در نسخه‌های قدیمی اندروید پیشاپیش ساخته و همگام شده‌اند.

---

## ۳. مراحل اجرایی طرح بهینه‌سازی (گام‌به‌گام)

این طرح طوری طراحی شده است که در چند مرحله مجزا و بدون کمترین ریسک انجام شود:

### گام اول: پاک‌سازی داده‌های عملیاتی و توکن‌های منقضی (ریسک: صفر)
1. حذف ۳۵۰ توکن منقضی یا لغو شده در `access_tokens` (طول عمر ۱۵ دقیقه دارند و سال‌هاست منقضی شده‌اند).
2. حذف ۳۴۱ توکن منقضی یا لغو شده در `refresh_tokens` (تاریخ انقضای گذشته دارند).
3. این گام بدون تأثیر روی کاربران فعال است و نشست‌های زنده حفظ می‌شوند.

### گام دوم: پالایش ایمن لاگ‌های همگام‌سازی قدیمی (ریسک: بسیار پایین)
1. **قاعده ایمنی همگام‌سازی:** تاریخچه پاسخ‌های مرور (`review_history`) به دلیل نقش در آمار دست‌نخورده باقی می‌ماند.
2. برای موجودیت‌های تغییرپذیر (`review_session_item`, `review_session`, `learning_state`, `difficulty_state`):
   - بررسی نشانگر آخرین همگام‌سازی دستگاه‌های فعال (`last_sync_at` و `last_synced_revision`).
   - برای تغییرات قدیمی‌تر از ۳۰ روز که همه دستگاه‌های کاربر از آن عبور کرده‌اند، تنها آخرین نسخه (`MAX(seq)`) هر موجودیت حفظ شده و نسخه‌های میانی قبلی از `sync_change_log` حذف می‌شوند.
   - رکوردهای قدیمی `sync_operations` با وضعیت `applied` یا `rejected` که متعلق به بیش از ۳۰ روز قبل هستند پاک‌سازی می‌شوند.

### گام سوم: سبک‌سازی جلسات مرور پایان‌یافته و رهاشده (ریسک: صفر)
1. حذف ردیف‌های موقت `user_review_session_items` برای جلساتی که وضعیت آن‌ها `COMPLETED` یا `ABANDONED` است و بیش از ۳۰ روز از پایان آن‌ها گذشته است.
2. رکوردهای سرآیند جلسه در `user_review_sessions` و کلیه سوابق آزمون و فلش‌کارت در `user_review_history` به طور ۱۰۰٪ حفظ می‌شوند تا آمار، استریک و روزهای متوالی کوچک‌ترین تغییری نکنند.

### گام چهارم: خالی‌کردن رونوشت‌های تکراری در تاریخچه انتشار (ریسک: صفر)
1. تنظیم `payload_json = NULL` برای رکوردهای قدیمی در `vocabulary_changes` (مشابه رویکرد نسخه‌های اخیر مهاجرت که مقدار را NULL می‌گذارند و داده زنده از جداول اصلی خوانده می‌شود).

### گام پنجم: بازپس‌گیری ۵۳ مگابایت فضای خالی دیسک (`OPTIMIZE TABLE`)
1. اجرای دستور `OPTIMIZE TABLE` روی جداول:
   - `sync_operations`
   - `sync_change_log`
   - `user_review_session_items`
   - `vocabulary_changes`
   - `contents`
2. این کار صفحات آزادشده را به سیستم‌عامل هاستینگ برمی‌گرداند و فایل‌های `.ibd` روی سرور را فشرده می‌کند.

### گام ششم: پیشگیری دائمی از انباشت مجدد (سیاست ماندگاری خودکار)
1. افزودن متد خودکار پاک‌سازی دوره‌ای در سرویس همگام‌سازی سرور (`SyncService`) برای پاک‌سازی خودکار لاگ‌های بالاتر از ۳۰ روز در هر انتشار یا به‌صورت فرمان دوره‌ای.

---

## ۴. برنامه همراه برای نسخه اندروید (کاهش حجم ۲۶۴ مگابایت Data گوشی)

بر اساس اسکرین‌شات نسخه ۲٫۹ (App: 26.28 MB, Data: 264 MB, Total: 291 MB):
1. **فشرده‌سازی یا محدودسازی فایل‌های پشتیبان اضطراری (`files/safety_backups/`):**
   - برنامه قبل از هر به‌روزرسانی تا ۳ فایل کامل JSON از کل واژگان ذخیره می‌کند که هر کدام ده‌ها مگابایت فضا می‌گیرند. فشرده‌سازی این فایل‌ها با GZIP یا نگهداری صرفاً داده‌های کاربری فوراً ده‌ها مگابایت فضا آزاد می‌کند.
2. **اجرای دستور `VACUUM` و `wal_checkpoint` در SQLite:**
   - پس از هر بار به‌روزرسانی یا پاک‌سازی، صفحات آزاد شده در فایل `yadin_database.db` باقی می‌مانند. اجرای دوره‌ای VACUUM حجم پایگاه داده گوشی را تا ۵۰٪ کاهش می‌دهد.
3. **توقف ساخت پیش‌فرض وضعیت‌های دست‌نخورده در اندروید:**
   - کلاینت اندروید مشابه نسخه وب، وضعیت‌های یادگیری و دشواری را فقط هنگام تمرین واژه (Lazy) بسازد تا ۵۴ هزار رکورد اضافی ساخته نشود.

---

## ۵. تعهدات و تضمین‌های ایمنی

- **عدم تغییر در کلمات و ترجمه‌ها:** هیچ کلمه، معنی، مثال، رابطه یا دسته‌ای تغییر نخواهد کرد.
- **حفظ پیشرفت آموزشی:** روزهای سررسید لایتنر، استریک روزانه، امتیازات، نشان‌ها و سابقه مرور کاربران کاملاً دست‌نخورده باقی می‌ماند.
- **تداوم کارکرد آفلاین و همگام‌سازی:** تمام دستگاه‌ها پس از پاک‌سازی بدون خطا به هماهنگی خود با سرور ادامه خواهند داد.
- **آزمون قبل از اعمال:** کلیه کوئری‌ها ابتدا روی پایگاه داده آزمایشی و تست‌های خودکار بررسی و اعتبارسنجی می‌شوند.

---

## ۶. بازطراحی ریشه‌ای و پیاده‌سازی نهایی (۱۵ دسامبر ۲۰۲۶)

در ارزیابی مجدد مصرف دیسک (~۱۹۸٫۷ مگابایت برای ۴ کاربر، معادل ~۱۲۰ گیگابایت در مقیاس ۳٬۰۰۰ کاربر)، مشخص شد صرفِ کوتاه‌کردن بازهٔ نگهداری (مثلاً ۳۰ روز به ۱۴ یا ۷ روز) مسکن موقت است؛ زیرا ریشهٔ رشد در **نحوهٔ رکورد کردن داده‌های بدون مصرف** بود. بر این اساس، اصلاحات ریشه‌ای زیر روی سرور، کلاینت وب و مرجع اندروید پیاده‌سازی شدند:

1. **نگهداری صرفاً آخرین تصویر در `sync_change_log` (مهاجرت `014_sync_storage_optimization.sql` + `SyncService` + `PersonalVocabularyService` + `SettingsService`):**
   - متد `pull()` همواره برای هر موجودیت تغییرپذیر تنها آخرین `seq` (`MAX(seq)`) را می‌خواند؛ بنابراین نسخه‌های میانی هیچ مصرفی نداشتند.
   - اکنون پیش از درج تغییر جدید برای هر موجودیت تغییرپذیر (`entity_type <> 'review_history'`)، ردیف قبلی همان `(user_id, entity_type, entity_id)` حذف و فقط آخرین رکورد با `seq` تازه درج می‌شود. برای سرعت `O(1)` این حذف، ایندکس ترکیبی `idx_sync_change_log_user_entity` در مهاجرت `014` افزوده شد.
   - جدول تاریخچه پاسخ‌ها (`review_history`) همچنان به‌صورت Append-Only و صددرصد محفوظ می‌ماند.
2. **تبدیل `sync_operations` به کش سبک ۴۸ساعتهٔ ضدتکرار (`SyncService`):**
   - برای عملیات موفق (`status = 'applied'`) فیلد حجیم `result_json` دیگر ذخیره نمی‌شود (`NULL`) و در صورت ارسال تکراری در بازهٔ ۴۸ ساعت، پاسخ `duplicate` از روی `entity_type` و `entity_id` بازسازی می‌شود.
   - عملیات قدیمی‌تر از ۴۸ ساعت به‌صورت خودکار در پایان هر `SyncService::push()` پاک‌سازی می‌شوند تا اندازهٔ `sync_operations` متناسب با ترافیک دو روز اخیر ثابت بماند.
3. **حذف ذخیره و همگام‌سازی آیتم‌های موقت جلسات بسته‌شده (`review_session_item`):**
   - با پایان یا رها شدن جلسه (`COMPLETED` / `ABANDONED`) تمام جزئیات پاسخ‌ها به‌صورت دائمی در `user_review_history` و خلاصهٔ جلسه در `user_review_sessions` ثبت شده‌اند.
   - روی سرور (`SyncService`): به‌محض `COMPLETED` یا `ABANDONED` شدن جلسه، آیتم‌های موقت آن از `user_review_session_items` و `sync_change_log` پاک می‌شوند و دریافت `review_session_item` برای جلسات بسته‌شده بدون ایجاد ردیف اضافه پذیرفته می‌شود.
   - در وب (`reviewEngine.js`، `sync.js`، `main.js`، `db.js`) و مرجع اندروید (`ReviewRepository.kt`، `CloudSyncManager.kt`): ارسال `review_session_item` در طول جلسه و در Snapshot اولیه متوقف شد و آیتم‌های محلی وب پس از پایان یا رهاشدن جلسه پاک می‌شوند.
4. **پاک‌سازی ریشه‌ای و فوری در `DatabaseMaintenanceService::optimizeStorage()`:**
   - پاک‌سازی **فوری** تمام نسخه‌های میانی `sync_change_log` (حفظ فقط `MAX(seq)` با مهلت ۰ روز برای موجودیت‌های تغییرپذیر)،
   - حذف `sync_operations` قدیمی‌تر از ۴۸ ساعت و تهی‌کردن `result_json` رکوردهای `applied` باقی‌مانده،
   - حذف تمام `user_review_session_items` و لاگ‌های متناظر برای جلسات `COMPLETED` و `ABANDONED` فارغ از تاریخ،
   - حذف وضعیت‌های پیش‌فرض و دست‌نخوردهٔ `user_learning_states` و `user_difficulty_states` که هیچ پاسخ یا پیشرفتی ندارند (با حفظ ۱۰۰٪ وضعیت‌های تمرین‌شده)،
   - اجرای `OPTIMIZE TABLE` روی ۱۰ جدول اصلی همگام‌سازی و عملیاتی برای بازگرداندن فضای دیسک به سیستم‌عامل.

### اثر مقیاس‌پذیری پس از اصلاح ریشه‌ای
- **سرریز جلسات بسته‌شده (`user_review_session_items`):** صفر ردیف ماندگار.
- **لاگ تغییرات (`sync_change_log`):** از رشد نامحدود به حداکثر ۱ ردیف به ازای هر موجودیت فعال + سوابق `review_history`.
- **کش عملیات (`sync_operations`):** محدود به ۴۸ ساعت اخیر و بدون `result_json` تکراری.
- به این ترتیب، حجم پایگاه داده در مقیاس ۳۰۰ تا ۳٬۰۰۰ کاربر تنها متناسب با سوابق واقعی یادگیری کاربران رشد می‌کند و نه چندده برابر به دلیل لاگ‌های تکراری و داده‌های موقت.

---

## ۷. گزارش نتایج واقعی اجرای فاز اول در سرور عملیاتی (۱۵ دسامبر ۲۰۲۶)

در تاریخ ۱۵ دسامبر ۲۰۲۶ ساعت ۰۹:۴۸ به‌وقت UTC، با اجرای ابزار بهینه‌سازی ذخیره‌سازی، نتایج زیر حاصل شد:

| شاخص پایگاه داده | قبل از بهینه‌سازی | بعد از اجرای فاز اول | میزان بهبود / کاهش |
|---|---:|---:|---|
| **حجم کل تخصیص‌یافته (`totalAllocatedMb`)** | **۱۹۸٫۷۳ MB** | **۱۲۸٫۲۷ MB** | **۷۰٫۴۶- مگابایت (۳۵٫۵٪- کاهش حجم)** |
| **کل سطرهای ثبت‌شده (`totalRowsApprox`)** | ۳۸۶٬۴۰۷ | ۲۳۱٬۴۶۲ | ۱۵۴٬۹۴۵- سطر اطلاعات زائد |
| **جدول عملیات همگام‌سازی (`sync_operations`)** | ۶۴٫۱۶ MB (۱۱۹٬۶۲۵ سطر) | **۰٫۷۵ MB (۲٬۵۷۳ سطر)** | **۶۳٫۴۱- مگابایت (۹۸٫۸٪- کاهش حجم)** |
| **لاگ تغییرات همگام‌سازی (`sync_change_log`)** | ۵۴٫۰۹ MB (۱۰۴٬۰۸۱ سطر) | **۴۵٫۶۳ MB (۶۲٬۱۷۹ سطر)** | ۸٫۴۶- مگابایت و ۴۱٬۹۰۲ سطر کاهش |
| **سهم جداول همگام‌سازی از کل پایگاه داده** | ۵۹٫۵٪ | ۳۶٫۲٪ | کاهش شدید وابستگی دیسک به لاگ‌ها |
| **وضعیت‌های دست‌نخورده لایتنر (`untouchedRows`)** | ۴٬۶۹۲ سطر | **۰ سطر** | ۱۰۰٪ پاک‌سازی رکوردهای بدون فعالیت |

### تحلیل وضعیت باقی‌مانده و اصلاح کوئری ماریا‌دی‌بی:
در اجرای اولیه، به دلیل تفاوت قواعد نگارشی (سینتکس) MariaDB در دستور چندجدولی `DELETE l FROM sync_change_log l ...`، گام ۴ (حذف آیتم‌های جلسات پایان‌یافته) با خطا مواجه شد و ۳۳٬۰۴۸ سطر از `user_review_session_items` و لاگ‌های متناظر آن در دیتابیس ماندند. این دستور بلافاصله در `DatabaseMaintenanceService.php` با استفاده از زیرپرس‌وجوهای استاندارد SQL (`WHERE session_id IN (SELECT ...)`) بازنویسی شد تا در اجرای بعدی بهینه‌سازی، حدود **۲۰ مگابایت دیگر** از حجم دیتابیس به طور کامل آزاد گردد.

---

## ۸. اطلس جامع ۲۹ جدول پایگاه داده و تطبیق با قلمرو خروجی پشتیبان (Backup)

برای پاسخ به این پرسش که «دقیقاً چه اطلاعاتی در دیتابیس سرور ذخیره می‌شود و چه تفاوتی با صفحه پشتیبان‌گیری کاربر دارد؟»، ساختار دیتابیس به تفکیک ۲۹ جدول زیر تشریح می‌شود:

### ۱. محتوای زبانی و واژگان (مشترک، پایه و دارای حجم ثابت)
این جداول برای همه کاربران یکسان هستند و حجم آن‌ها با افزایش تعداد کاربران هیچ رشدی نخواهد داشت:
- `concepts`: شناسه و موجودیت ۱۳٬۰۷۳ مفهوم و واژه (۵٫۷ MB).
- `contents`: ۴۲٬۲۴۸ سطر شامل واژه‌های انگلیسی، معانی فارسی، تلفظ، فونتیک، مثال‌ها و یادداشت‌ها (۱۴٫۰۶ MB).
- `categories`: ۷ سطر تعریف دسته‌بندی‌های موضوعی (۰٫۰۶ MB).
- `concept_categories`: ۱۲٬۲۲۶ سطر اتصال کلمات به دسته‌بندی‌های موضوعی (۰٫۹۵ MB).
- `concept_relations`: ۱۷٬۵۸۲ سطر شبکه روابط زبانی اعم از مترادف، متضاد، مشتق، کلمات گمراه‌کننده آزمون و فرم منفی (۱۳٫۹۴ MB).
- `vocabulary_revisions`: تاریخچه نگارش‌های رسمی پکیج واژگان.
- `vocabulary_changes`: تاریخچه انتشارات و بسته‌های تغییرات واژگان برای به‌روزرسانی کلاینت‌ها (۱۰٫۶۳ MB).
- `vocabulary_obsolete_ids`: شناسه‌های کلماتی که در نگارش‌های جدید حذف یا ادغام شده‌اند (۰٫۰۷ MB).

### ۲. داده‌های پیشرفت و شخصی کاربران (منطبق با قلمرو پشتیبان اپلیکیشن)
این داده‌ها مستقیماً با گزینه‌های اسکرین‌شات پشتیبان‌گیری مطابقت دارند:
- `user_learning_states`: وضعیت لایتنر کلمات، مراحل ۴گانه، زمان مرور و فواصل بازگشت (۲٫۶۴ MB).
- `user_difficulty_states`: تنظیمات سختی کلمات تعیین‌شده توسط کاربر (۶٫۵۲ MB).
- `user_focus_concepts`: کلمات منتخب کاربر در استخر تمرکز ویژه (۰٫۰۸ MB).
- `user_settings`: تنظیمات کاربری، تم، نحوه خواندن صدا و الگوریتم‌های فعال (۰٫۰۴ MB).
- `user_achievements`: نشان‌ها و دستاوردهای کسب‌شده توسط کاربر (۰٫۰۴ MB).
- `user_review_sessions`: سوابق کلی جلسات مرور اعم از زمان شروع، پایان، دقت و تعداد کارت‌ها (۰٫۲۵ MB).
- `user_review_session_items`: کارت‌های قرارگرفته در هر جلسه مرور (داده موقت صف مطالعه؛ ۱۳٫۰۶ MB).
- `user_review_history`: ریز تاریخچه ثبت سوال‌به‌سوال پاسخ‌ها در کوییزها و فلش‌کارت‌ها (۱۲٫۸۳ MB).

### ۳. حساب‌های کاربری و امنیت نشست‌ها
- `users`: مشخصات حساب کاربری، نام، ایمیل، کلمه عبور هش‌شده و نقش (۰٫۱۱ MB).
- `devices`: مشخصات دستگاه‌های فعال کاربر و زمان آخرین ارتباط (۰٫۰۶ MB).
- `access_tokens`: توکن‌های کوتاه‌مدت دسترسی API (۰٫۰۹ MB).
- `refresh_tokens`: توکن‌های تمدید نشست ورود (۰٫۰۹ MB).
- `admin_user_profiles`: دسترسی‌ها و مشخصات مدیران پلتفرم.

### ۴. زیرساخت همگام‌سازی چنددستگاهی (Sync Engine)
- `sync_operations`: صف درخواست‌های ارسالی همگام‌سازی از کلاینت‌ها (۰٫۷۵ MB پس از بهینه‌سازی).
- `sync_change_log`: خوراک تغییرات لحظه‌ای موجودیت‌ها جهت همگام‌سازی با تبلت، وب و سایر دستگاه‌ها (۴۵٫۶۳ MB).

### ۵. قوانین اشتراک و پرداخت
- `subscription_policies`: سیاست‌ها، پلن‌ها و محدودیت‌های عضویت.
- `subscription_admin_requests`: درخواست‌های تمدید یا تنظیم دستی اشتراک توسط مدیریت.

### ۶. مانیتورینگ، امنیت و تغییرات ساختار
- `admin_vocabulary_drafts`: پیش‌نویس‌های کلمات در دست بررسی در پنل مدیریت (۰٫۰۹ MB).
- `audit_logs`: سوابق امنیتی، ورودها، خطاهای مجوز و رخدادهای حساس (۰٫۳۹ MB).
- `rate_limits`: جدول کنترل نرخ درخواست‌ها برای خنثی‌سازی حملات نفوذ و DoS.
- `schema_migrations`: تاریخچه و نگارش‌های دیتابیس اعمال‌شده.

---

## ۹. ریشه‌یابی و تحلیل فنی ۴ جدول پرمصرف پایگاه داده

### ۱. جدول `user_review_history` (حجم: ۱۲٫۸۳ MB — ۱۸٬۶۶۴ سطر)
- **علت حجم بالا:**
  به ازای هر پاسخ کاربر در هر تست یا فلش‌کارت، یک سطر ثبت می‌شود. در این جدول ستونی به نام `options_json` وجود دارد که در آزمون‌های تستی، **متن کامل هر ۴ گزینه آزمون را به صورت یک رشته JSON کامل** ذخیره می‌کند. علاوه بر این، ۴ ایندکس ترکیبی روی جدول تعریف شده است که حجم ایندکس‌ها (**۷٫۳۱ MB**) از حجم خودِ اطلاعات خام جدول (**۵٫۵۲ MB**) بزرگ‌تر است.
- **آیا به تمام این تاریخچه برای لایتنر نیاز هست؟**
  خیر؛ الگوریتم لایتنر برای تعیین زمان و نوبت مرور بعدی، منحصراً به جدول `user_learning_states` رجوع می‌کند. داده‌های `user_review_history` صرفاً برای رسم نمودارهای سوابق گذشته و بررسی تک‌تک سوالات توسط کاربر کاربرد دارند.

### ۲. جدول `user_review_session_items` (حجم: ۱۳٫۰۶ MB — ۳۳٬۰۴۸ سطر)
- **علت حجم بالا:**
  این جدول یک «صف موقت مطالعه» برای نگهداری موقعیت کارت‌ها حین اجرای آزمون است. با برگزاری ۷۸۰ جلسه مرور، ۳۳ هزار سطر کارت موقت در این جدول ایجاد شده بود.
- **وضعیت پاک‌سازی:**
  وقتی جلسه‌ای به پایان می‌رسد (`COMPLETED` یا `ABANDONED`)، این اقلام ارزش کاربردی خود را از دست می‌دهند زیرا خلاصه جلسه در `user_review_sessions` و پاسخ‌ها در `user_review_history` ثبت شده‌اند. با اصلاح زیرپرس‌وجوی MariaDB در سرویس نگهداری، این ۳۳ هزار سطر در اجرای بعدی به طور کامل پاک خواهند شد.

### ۳. جدول `sync_change_log` (حجم: ۴۵٫۶۳ MB — ۶۲٬۱۷۹ سطر)
- **علت حجم بالا:**
  این جدول فید تغییرات برای ارسال به دستگاه‌های دیگر است و متن کامل هر موجودیت را در ستون `payload_json` ذخیره می‌کند. علت اندازه بزرگ آن این بود که:
  ۱. بیش از ۳۳٬۴۰۰ سطر از آن، کپی لاگ همان آیتم‌های موقت جلسات تمام‌شده (`review_session_item`) بود.
  ۲. بیش از ۱۸٬۶۰۰ سطر دیگر، رونوشت متنی تک‌تک پاسخ‌های کوییز (`review_history`) همراه با JSON گزینه‌ها بود.
  در واقع بیش از **۸۴٪ از حجم جدول** به لاگ این دو بخش اختصاص داشت. با حذف آیتم‌های جلسات بسته، حجم این جدول به شدت کاهش می‌یابد.

### ۴. جدول `concept_relations` (حجم: ۱۳٫۹۴ MB — ۱۷٬۵۸۲ سطر)
- **علت حجم بالا:**
  این جدول نقشه مفهومی و شبکه زبانی بین ۱۳٬۰۷۳ کلمه است (مترادف، متضاد، مشتق، کلمات گمراه‌کننده هوشمند و فرم منفی). خود داده‌های متنی جدول تنها **۴٫۵۲ MB** هستند، اما برای اینکه سرور بتواند در کسری از میلی‌ثانیه گزینه‌های گمراه‌کننده سوالات را بیابد، **۹٫۴۲ MB فضای ایندکس دوطرفه** روی آن قرار دارد.
- **ویژگی کلیدی برای مقیاس‌پذیری:**
  این جدول پایه‌ای و مشترک است؛ بنابراین با افزایش کاربران از ۴ به ۴٬۰۰۰ نفر، **حجم این جدول ثابت مانده و هیچ افزایشی نخواهد داشت**.

---

## ۱۰. نقشه راه پایداری و مقیاس‌پذیری برای ۳۰۰ تا ۳٬۰۰۰ کاربر

برای جلوگیری قطعی از بحران حافظه در مقیاس‌های بزرگ‌تر، اصول زیر به عنوان راهبرد فنی تثبیت می‌شوند:

1. **حذف گزینه‌های متنی تکراری (`options_json`):**
   در کوییزها، گزینه‌های انحرافی از جداول واژگان و روابط قابل بازسازی هستند. ذخیره‌نکردن `options_json` برای پاسخ‌های جدید، حجم سوابق تاریخچه را تا ۶۰٪ سبک‌تر می‌کند.
2. **تجمیع آماری (Aggregation) سوابق قدیمی مرور:**
   پاسخ‌های سوال‌به‌سوال قدیمی‌تر از ۳۰ یا ۶۰ روز می‌توانند به رکوردهای خلاصهٔ روزانه (تاریخ، کاربر، تعداد کل مرور، تعداد درست، نوع آزمون) تبدیل شوند تا تاریخچه تحلیلی کاربر حفظ شود اما جدول میلیونی نشود.
3. **عدم ثبت اقلام موقت جلسه در لاگ همگام‌سازی:**
   در طول جلسه مرور، نیازی به ثبت تغییرات تک‌تک کارت‌ها در `sync_change_log` نیست؛ تنها پایان‌یافتن جلسه و تغییر وضعیت کلمات در لایتنر باید همگام شوند.
4. **طول عمر تعریف‌شده (TTL) برای لاگ‌های همگام‌سازی:**
   رکوردهای `sync_change_log` که تمام دستگاه‌های متصل کاربر از شماره ترتیبی (`seq`) آن‌ها عبور کرده‌اند، پس از ۱۴ روز به صورت خودکار پاک‌سازی شوند.


<!-- SOURCE_END: DATABASE_OPTIMIZATION_PLAN.md -->


---

<a id="src-dual-id-integrity-audit-and-remediation"></a>
## سند 9: `DUAL_ID_INTEGRITY_AUDIT_AND_REMEDIATION.md` — ممیزی و اصلاح ناسازگاری شناسه‌های داخلی و عمومی

- **نام فایل اصلی:** `docs/DUAL_ID_INTEGRITY_AUDIT_AND_REMEDIATION.md`
- **تعداد خطوط:** `171` · **اندازه:** `22372` بایت · **SHA-256:** `30d122f5c7164f61fea135bf934fea93dad8ac093bd5a5e50c012f082447f711`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: DUAL_ID_INTEGRITY_AUDIT_AND_REMEDIATION.md sha256=30d122f5c7164f61fea135bf934fea93dad8ac093bd5a5e50c012f082447f711 bytes=22372 -->
# گزارش ممیزی، ریشه‌یابی و راهکار اصلاح ناسازگاری شناسه‌های داخلی و عمومی (Dual-ID)

> **به‌روزرسانی وضعیت (`2026-12-22`):**
> - اصلاح هفت رابطه معیوب (۶ اصلاح UUID + اصلاح جهت و UUID رابطه `prometen → Prometer`) در مهاجرت افزایشی، تراکنشی و قابل اجرای مجدد **`database/migrations/023_fix_migration017_dual_id_relations.sql`** و فیکسچر `tests/review138-maria.php` پیاده‌سازی شده و آزمون MariaDB آن در `tests/stage2b-migration-maria.php` اضافه شده است (در انتظار استقرار و سبزشدن CI).
> - مهاجرت‌های قبلاً اجراشده (`001` تا `022`) دست‌نخورده باقی مانده‌اند.
> - این اصلاح کاملاً از مهاجرت مرحله 2B (`024_stage2b_multilingual_learning_state.sql`) جدا نگه داشته شده است؛ جزئیات کامل در **`docs/V5_STAGE2B_IMPLEMENTATION_REPORT.md`**.

---

## ۱. خلاصه اجرایی و علت ریشه‌ای (Root Cause)

در ممیزی نسخه ۱۴۴، اختلاف ۶۳ رابطه برطرف شد و Manifest و Snapshot هر دو دقیقاً ۱۷٬۵۹۳ رابطه دارند؛ اما ۷ رابطه همچنان دارای ۱۳ شناسه عمومی مفقود هستند.

بررسی مستقل تمام ۲۲ مهاجرت، تمام سرویس‌های نوشتن/همگام‌سازی و داده‌های مرجع مخزن نشان داد که **این مشکل دو جزء هم‌زمان دارد**:

1. **خطای بازنویسی غیرشرطی در مهاجرت `017_vocabulary_audit_and_relations_fix.sql` (خطوط ۱۰۲۰ تا ۱۰۴۷):**
   در جدول موقت `y017_rel_updates`:
   ```sql
   LEFT JOIN concepts cs ON cs.public_id = COALESCE(u.new_src_pub, r.source_concept_public_id) AND cs.owner_user_id IS NULL AND cs.active = 1
   LEFT JOIN concepts ct ON ct.public_id = COALESCE(u.new_dst_pub, r.target_concept_public_id) AND ct.owner_user_id IS NULL AND ct.active = 1
   SET u.rel_id = r.id,
       u.src_id = COALESCE(cs.id, r.source_concept_id),
       u.dst_id = COALESCE(ct.id, r.target_concept_id),
   ```
   و سپس:
   ```sql
   SET r.source_concept_id = u.src_id,
       r.source_concept_public_id = COALESCE(u.new_src_pub, r.source_concept_public_id),
       r.target_concept_id = u.dst_id,
       r.target_concept_public_id = COALESCE(u.new_dst_pub, r.target_concept_public_id),
   ```
   هنگامی که `u.new_src_pub` یا `u.new_dst_pub` در جدول `concepts` پیدا نشد (`cs.id IS NULL` یا `ct.id IS NULL`)، شناسه عددی داخلی (`source_concept_id` / `target_concept_id`) با `COALESCE` روی مقدار قبلی باقی ماند، **اما** شناسه عمومی ذخیره‌شده (`source_concept_public_id` / `target_concept_public_id`) با UUID ناموجود بازنویسی شد.

2. **علت ایجاد UUIDهای اشتباه (الگوی بازسازی از پیشوند ۸ کاراکتری):**
   تطابق تمام UUIDهای مهاجرت `017` با `docs/learning-priority/priority-matches-20-stages.csv` و `database/migrations/008_confusable_contrasts.sql` نشان داد که **هر ۱۳ شناسه مفقود دقیقاً ۸ کاراکتر اول (پیشوند `time_low`) را با UUID واقعی مشترک دارند**، اما ۲۴ کاراکتر باقی‌مانده کاملاً متفاوت و با نسخه ساختگی UUIDv5 (`-5xxx-`) ساخته شده‌اند — حتی برای واژه‌هایی که UUID واقعی آن‌ها v4 (`-4xxx-`) است (مثل `subió`، `dependen`، `Gustar` و `Quitan`). تنها `Subir` (`c516c941-e578-49cc-bc4b-be10f296a365`) سالم مانده بود زیرا UUID کامل آن از قبل در مهاجرت `008_confusable_contrasts.sql` موجود بود.

---

## ۲. بررسی تمام ۲۲ مهاجرت و سایر بخش‌های مهاجرت `017`

| محدوده بررسی | نتیجه |
|---|---|
| `017` – بلوک `y017_rel_remaps` (خطوط ۹۴۳ تا ۹۷۷) | **سالم.** تمام UUIDها با مرجع تطابق دقیق دارند و شرط `rm.src_id IS NOT NULL AND rm.dst_id IS NOT NULL` مانع از fallback عددی شده است. |
| `017` – بلوک `y017_rel_updates` (خطوط ۹۹۵ تا ۱۰۰۱) | **معیوب.** دقیقاً ۷ رابطه و ۱۳ انتهای آن‌ها دارای UUID بازسازی‌شده از پیشوند هستند. |
| `017` – بلوک `y017_rel_updates` (خط ۱۰۰۲: `866d4768` – `séptimo / séptima` ↔ `siete`) | **سالم.** هر دو UUID با `priority-matches-20-stages.csv` تطابق دقیق دارند. |
| `017` – درج `CONTRAST`های منتخب (خطوط ۱۰۶۲ تا ۱۰۶۴) | **سالم.** تمام ۶ UUID با مرجع تطابق دقیق دارند. |
| `017` – بلوک `y017_upserts` (خطوط ۱۱۴۴، ۱۱۷۷، ۱۱۸۴، ۱۲۶۷، ۱۳۴۱، ۱۴۹۳، ۱۵۰۵، ۱۶۱۵، ۱۷۰۷، ۱۷۰۹، ۱۸۱۶، ۱۸۵۰، ۱۸۵۴) | همان ۱۳ UUID اشتباه در `y017_upserts` نیز تکرار شده‌اند، اما چون `INSERT ... vocabulary_changes` با `INNER JOIN concepts c ON c.public_id = u.concept_pub` انجام شده، به‌صورت بی‌خطر نادیده گرفته شده‌اند. |
| سایر ۲۱ مهاجرت (`001` تا `016` و `018` تا `022`) | **صفر** مورد ناهمخوانی پیشوند (prefix mismatch) یافت شد. |
| `tests/review138-maria.php` (خط ۹۶ و ۱۴۰) | شناسه اشتباه `2ee77e0b-bf8a-5fd5-bc8e-48269925a198` برای `subió` در داده تستی کپی شده بوده است (در مرحله اصلاح پس از تأیید باید هم‌زمان اصلاح شود؛ فعلاً تغییر داده نشده است). |

---

## ۳. جدول کامل هفت رابطه مشکل‌دار و مقایسه معنایی

> **نکته حیاتی:** شناسه‌های عددی واقعی سرور (`concepts.id`)، متن واقعی ذخیره‌شده (`concepts.full_text`) و وضعیت واقعی جهت هر رابطه روی دیتابیس عملیاتی باید **پس از استقرار** از طریق ابزار ممیزی پنل مدیریت (`GET /api/v1/admin/diagnostics/snapshot/dual-id-audit`) یا اسکریپت `database/audits/dual_id_integrity_audit.sql` استخراج و ثبت شوند؛ زیرا این محیط به دیتابیس عملیاتی دسترسی ندارد. جدول زیر مقادیر مرجع مخزن و مقادیر اشتباه مهاجرت `017` را ثبت می‌کند:

| شناسه عمومی رابطه | مبدأ اشتباه در `017` | مبدأ واقعی مرجع (`priority-20-stages`) | واژه مبدأ | مقصد اشتباه در `017` | مقصد واقعی مرجع (`priority-20-stages`) | واژه مقصد | نوع/جهت مورد انتظار |
|---|---|---|---|---|---|---|---|
| `0b0eb7c7-ff7d-435c-b013-34390bdaecaa` | `2ee77e0b-bf8a-5fd5-bc8e-48269925a198` ❌ | `2ee77e0b-c7e1-4a20-a837-7a42e7522ca0` | `subió` | `c516c941-e578-49cc-bc4b-be10f296a365` ✅ | `c516c941-e578-49cc-bc4b-be10f296a365` | `Subir` | `INFLECTED_FORM`, `bi=0` (`subió → Subir`) |
| `af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7` | `d8a3ee25-6052-514b-b658-c5812420092a` ❌ | `d8a3ee25-4814-4102-8c08-e55bd160b333` | `dependen` | `e66c2bb4-621a-5fb3-9e92-e174576d72b1` ❌ | `e66c2bb4-d8eb-5150-b2f9-b3100116a395` | `depender` | `INFLECTED_FORM`, `bi=0` (`dependen → depender`) |
| `c71ed12c-bf08-412f-a37f-6ab227c10207` | `44895497-5e6b-55eb-9da6-fb5b474484d9` ❌ | `44895497-0513-470b-b5f5-a5f7d3028014` | `indican` | `b1388f06-0570-5591-8a9b-677ef3a9c4ff` ❌ | `b1388f06-f358-5abd-acc2-d98eef259b3e` | `indicar` | `INFLECTED_FORM`, `bi=0` (`indican → indicar`) |
| `61d7bd9c-7691-4e2d-ab47-62f1bfd5c872` | `78442270-e340-540d-b779-20389c3eb913` ❌ | `78442270-f750-48da-befc-0bd4b89e4816` | `participan` | `9d087181-91f2-53bc-ac99-362506d9f1a8` ❌ | `9d087181-73a4-5b43-9a87-658955043b43` | `participar` | `INFLECTED_FORM`, `bi=0` (`participan → participar`) |
| `e3c3747e-fd85-49f5-af4b-9a01db115a46` | `7c0f137d-003f-5a84-9053-8a6ad0042f34` ❌ | `7c0f137d-74d6-40de-9392-24c99df9b1d3` | `prometen` | `163333f1-fb1f-545a-b39b-d20cd70065ff` ❌ | `163333f1-3218-5c32-b911-64ffaf7cd9a2` | `Prometer` | `INFLECTED_FORM`, `bi=0` (`prometen → Prometer`) |
| `3fcea680-8976-48ea-bc76-10edcc58970a` | `0bf89355-4347-5e22-944c-5f63bb2457f9` ❌ | `0bf89355-94cc-41eb-920e-091bf054e501` | `gustan` | `e488edb6-fbdf-53a2-82fa-2246a64d5fa3` ❌ | `e488edb6-4c0b-4e10-936d-de985079be3e` | `Gustar` | `INFLECTED_FORM`, `bi=0` (`gustan → Gustar`) |
| `7530540d-c40d-479c-978e-54cbc82fef40` | `18943996-ac7c-522e-9ef8-437e5841d581` ❌ | `18943996-57dd-4ba2-8da6-cc5585743443` | `Quitan` | `b27fbdf0-6902-5462-aa04-7eb7d8029758` ❌ | `b27fbdf0-1089-5417-9b12-94503b06619e` | `quitar` | `INFLECTED_FORM`, `bi=0` (`Quitan → quitar`) |

---

## ۴. بررسی جهت رابطه `INFLECTED_FORM` (صرف فعل ↔ مصدر)

- بر اساس قرارداد رسمی مخزن در مهاجرت `012_review138.sql` (خطوط ۸۵ تا ۱۳۵) و آزمون `tests/review138-maria.php` (خطوط ۹۶ تا ۱۹۲):
  - `source` = صورت صرف‌شده فعل (`subió`, `dependen`, `indican`, `participan`, `prometen`, `gustan`, `Quitan`)
  - `target` = مصدر / ریشه (`Subir`, `depender`, `indicar`, `participar`, `Prometer`, `Gustar`, `quitar`)
  - `is_bidirectional = 0` (یک‌طرفه)
- بنابراین **جهت در نظر گرفته‌شده در خطوط ۹۹۵ تا ۱۰۰۱ مهاجرت `017` با قرارداد مخزن سازگار است.**
- اما از آن‌جا که پیش از مهاجرت `017` این ۷ ردیف از نوع متقارن/دوطرفه (`CONTRAST`) بوده‌اند و `y017_rel_updates` در اتصال به UUIDهای اشتباه شکست خورد، **ممکن است در دیتابیس عملیاتی ترتیب فعلی `source_concept_id` و `target_concept_id` برعکس (`مصدر → صرف`) ذخیره شده باشد.** ابزار ممیزی پنل مدیریت و SQL به‌صراحت وضعیت را با برچسب‌های `DIRECTION_OK`، `DIRECTION_REVERSED`، `TYPE_OR_BIDIR_MISMATCH` و `NEEDS_MANUAL_REVIEW` گزارش می‌کنند.

---

## ۵. بررسی مسیرهای ایجاد، واردسازی، انتشار، ویرایش و همگام‌سازی

| مسیر / کلاس | نحوه نگهداری جفت شناسه عددی و عمومی | ارزیابی |
|---|---|---|
| `SeedImportService::addExistingVocabularyRelations` | `public_id => id` را از `concepts` می‌خواند، موارد ناموجود را رد می‌کند و جفت را با `canonicalizeRelationEndpoints()` می‌نویسد. | امن در برابر ناهمخوانی. |
| `SeedImportService::import` | نقشه `$importedConceptPublicIds` را از درج همان تراکنش می‌سازد و جفت را با `canonicalizeRelationEndpoints()` می‌نویسد. | امن در برابر ناهمخوانی. |
| `VocabularyPublisherService::replaceGlobalOutgoingRelations` | `SELECT id FROM concepts WHERE public_id = :pub AND owner_user_id IS NULL`؛ در صورت نبود `id` رد می‌شود و جفت یک‌جا نوشته می‌شود. | امن در برابر ناهمخوانی. |
| `SyncService::applyPersonalRelation` | هر دو انتها را با `resolveAccessibleConceptId()` بررسی می‌کند و در صورت نبود یکی، درخواست را با `CONCEPT_NOT_ACCESSIBLE` رد می‌کند. | امن در برابر ناهمخوانی. (در `delete` مقدار ذخیره‌شده ردیف برای لاگ خوانده می‌شود.) |
| `BilingualCatalogHelper::syncConceptTranslations` | `$faId` و `$faPub` را هم‌زمان از ردیف `concepts` می‌گیرد و هنگام درج `translations` با هم ذخیره می‌کند. هیچ `UPDATE concepts SET public_id` در کد وجود ندارد. | امن در برابر ناهمخوانی در درج‌های جدید. |
| `PersonalVocabularyService` / `AdminVocabularyDraftService` | فقط با `concepts.public_id` کار می‌کنند و مستقیماً `concept_relations` را تغییر نمی‌دهند. | امن. |
| `VocabularyQueryService::hydrateConcepts` و `getGlobalRelations` | اعتبارسنجی و JOIN با `concepts.id` انجام می‌شود، **اما خروجی API و فیلتر `conceptId` در `getGlobalRelations` هنوز از `r.source_concept_public_id` و `r.target_concept_public_id` ذخیره‌شده استفاده می‌کنند.** | علت ظاهر شدن UUIDهای اشتباه در خروجی API به‌رغم عبور از اعتبارسنجی عددی. |

---

## ۶. جدول `translations` و سایر جدول‌های دارای جفت شناسه داخلی/عمومی

فهرست کامل جدول‌های دارای هر دو شناسه عددی و عمومی که اکنون در ممیزی فقط‌خواندنی (SQL و پنل مدیریت) بررسی می‌شوند:
- `concept_relations` (`source_concept_id`/`source_concept_public_id`, `target_concept_id`/`target_concept_public_id`)
- `translations` (`es_id`/`es_public_id`, `fa_id`/`fa_public_id` + تطابق زبان `es`/`fa` و `owner_scope_key`)
- `vocabulary_changes` (`concept_id`/`concept_public_id`)
- `catalog_id_mappings` (`legacy_content_id`/`legacy_content_public_id`, `es_concept_id`/`es_concept_public_id`, `fa_concept_id`/`fa_concept_public_id`)
- `user_learning_states` (`concept_id`/`concept_public_id`)
- `user_difficulty_states` (`concept_id`/`concept_public_id`)
- `user_focus_concepts` (`concept_id`/`concept_public_id`)
- `user_review_session_items` (`concept_id`/`concept_public_id`, `session_id`/`session_public_id`)
- `user_review_history` (`concept_id`/`concept_public_id`, `session_id`/`session_public_id`)
- `user_card_state` (`concept_id`/`concept_public_id`)

---

## ۷. ارزیابی معماری پیشگیری: استخراج `public_id` از جدول مرجع به‌جای نگهداری تکراری

**وضعیت فعلی:** در `buildRelationValidityClause()` هر دو جدول `concepts sc` و `concepts tc` از قبل با کلید اصلی (`sc.id = r.source_concept_id` و `tc.id = r.target_concept_id`) JOIN شده‌اند. بنابراین خواندن `sc.public_id` و `tc.public_id` در کوئری‌های خواندن:
- **هزینه JOIN اضافی ندارد** (صفر بار جدید روی MariaDB 10.6 با `ATTR_EMULATE_PREPARES = false`).
- **یک منبع حقیقت واحد (Single Source of Truth)** ایجاد می‌کند تا حتی در صورت خطای مهاجرتی قدیمی، API هرگز UUID ناموجود یا ناهمخوان برنگرداند.
- **نیازی به تغییر فوری اسکیما یا حذف ستون ندارد.**

**مقایسه دو گزینه:**

| گزینه | مزایا | معایب / ریسک | توصیه |
|---|---|---|---|
| **الف) استفاده از `sc.public_id` / `tc.public_id` در لایه خواندن (با حفظ موقت ستون‌های فعلی)** | تغییر بسیار کم‌ریسک، صفر تغییر اسکیما، صفر ریسک روی `SyncService` / موبایل / اسکریپت‌های قدیمی، امکان مقایسه هم‌زمان با ابزار ممیزی. | اگر فقط این کار انجام شود و داده‌های معیوب اصلاح نشوند، ناهماهنگی در دیتابیس پنهان می‌ماند. | **پیشنهاد کوتاه‌مدت (فقط پس از اصلاح و تأیید داده‌های واقعی در دیتابیس!).** |
| **ب) حذف کامل ستون‌های `*_public_id` از جدول‌های رابط (`concept_relations`, `translations`, ...)** | حذف ریشه‌ای تکرار در سطح دیتابیس. | تغییر سنگین اسکیما (DDL)، ریسک شکستن مهاجرت‌های قدیمی، گزارش‌های SQL دستی و کوئری‌های فیلتر/ایندکس‌شده در MariaDB 10.6؛ نیازمند برنامه بازگشت کامل. | **به تعویق بیفتد** تا پس از تکمیل فازهای اصلی و پایداری کامل. |

**اقدامات پیشگیری از تکرار در مهاجرت‌ها و واردسازی‌های آینده:**
1. ممنوعیت تولید/بازنویسی دستی UUID از روی پیشوند ۸ کاراکتری؛ هر مهاجرت باید فقط از `concepts.public_id` کاملِ استخراج‌شده از خروجی واقعی دیتابیس استفاده کند.
2. ممنوعیت الگوی `COALESCE(cs.id, r.source_concept_id)` هم‌زمان با `COALESCE(u.new_src_pub, r.source_concept_public_id)`؛ در تمام مهاجرت‌های آتی شرط `cs.id IS NOT NULL AND ct.id IS NOT NULL` (همچون `y017_rel_remaps`) الزامی باشد و در صورت نبود ردیف، مهاجرت یا رکورد متوقف و گزارش شود.
3. اجرای خودکار `GET /api/v1/admin/diagnostics/snapshot/dual-id-audit` و `scripts/verify_snapshot_pagination.py` پس از هر استقرار.
4. حفظ آزمون رگرسیون `tests/snapshot-relations-maria.php` در پایپ‌لاین GitHub Actions.

---

## ۸. ابزارهای ممیزی اضافه‌شده (آماده استفاده پس از استقرار)

1. **اسکریپت SQL فقط‌خواندنی:** `database/audits/dual_id_integrity_audit.sql` (با `SET SESSION TRANSACTION READ ONLY;` و صفر دستور نوشتن/DDL).
2. **سرویس بک‌اند فقط‌خواندنی:** `src/Services/DualIdIntegrityAuditService.php` و endpoint جدید پنل مدیریت:
   - `GET /api/v1/admin/diagnostics/snapshot/dual-id-audit`
   - همچنین خلاصه `dualIdIntegrity` در خروجی `GET /api/v1/admin/diagnostics/snapshot/relations-audit` اضافه شده است.
3. **رابط کاربری پنل مدیریت:** دکمه «ممیزی شناسه‌های داخلی و عمومی» همراه با جدول دقیق هفت رابطه (شناسه عددی، متن واقعی، `public_id` واقعی، `public_id` ذخیره‌شده، مرجع مورد انتظار و `directionCheck.status`) و خروجی JSON قابل کپی.
4. **Verifier کاتالوگ:** `scripts/verify_snapshot_pagination.py` اکنون علاوه بر کنترل‌های قبلی، موارد زیر را نیز شناسایی می‌کند:
   - `internalVsPublicIdSuspectCount` (تشخیص اختلاف شناسه داخلی و عمومی از روی ناسازگاری مدخل متصل‌شده با `sourceConceptId`/`targetConceptId`، حتی اگر UUID اشتباه در کاتالوگ موجود باشد)
   - `prefixMatchCandidates` (پیشنهاد UUIDهای هم‌پیشوند ۸ کاراکتری برای شناسه‌های مفقود)
   - `endpointTupleMismatchCount` (تطابق دقیق `(sourceConceptId, targetConceptId, relationType, isBidirectional)` بین `/snapshot` و `/vocabulary/relations`)
5. **آزمون رگرسیون MariaDB و Python:** بخش جدید در `tests/snapshot-relations-maria.php` و `tests/test_stage2a_multilingual_audit.py`.

---

## ۹. راهکار اصلاح پیشنهادی (فقط برای تأیید بعدی — هنوز اجرا نشده)

**هیچ مهاجرت یا تغییری در دیتابیس عملیاتی ایجاد یا اجرا نشده است.** مراحل امن پس از استقرار نسخه ممیزی:

1. در پنل مدیریت روی **«ممیزی شناسه‌های داخلی و عمومی»** کلیک کنید (یا `database/audits/dual_id_integrity_audit.sql` را اجرا کنید) و خروجی JSON کامل را دریافت کنید.
2. برای هر ۷ رابطه و هر مورد احتمالی دیگر در `concept_relations`، `translations` و جدول‌های دیگر بررسی کنید:
   - آیا `source.realText` و `target.realText` واقعاً همان جفت صرف/مصدر مورد انتظار هستند؟
   - آیا `directionCheck.status` برابر `DIRECTION_OK` است یا `DIRECTION_REVERSED`؟
   - آیا `expectedExistsInConcepts` برای هر دو انتها `true` است؟
   - آیا در `translations` یا سایر جدول‌های دو‌شناسه‌ای مورد مغایر دیگری وجود دارد؟
3. پس از تأیید صریح خروجی واقعی، **یک مهاجرت مستقل و کوچکِ forward-only** نوشته می‌شود که:
   - برای هر ردیف تأییدشده، **با بررسی متن و وجود هر دو انتها (`INNER JOIN`)**، اگر `DIRECTION_OK` بود فقط `source_concept_public_id` / `target_concept_public_id` را از `concepts.public_id` همان `id` همگام‌سازی می‌کند؛
   - اگر `DIRECTION_REVERSED` بود، با `NOT EXISTS` بررسی برخورد یکتایی (`uq_concept_relations_edge`)، هر دو جفت عددی و عمومی را به‌صورت اتمیک جابه‌جا می‌کند تا جهت به `صرف فعل → مصدر` اصلاح شود؛
   - در صورت وجود هرگونه تعارض یا `NEEDS_MANUAL_REVIEW`، هیچ تغییری روی آن ردیف اعمال نمی‌کند و صرفاً گزارش می‌دهد؛
   - نسخه `version` و رکورد `vocabulary_revisions` / `vocabulary_changes` را برای همگام‌سازی کلاینت‌ها به‌درستی ثبت می‌کند.
   - هم‌زمان fixture اشتباه در `tests/review138-maria.php` اصلاح می‌شود.
4. پس از استقرار اصلاح، مجدداً `verify_snapshot_pagination.py` و `dual-id-audit` اجرا می‌شوند تا صفر بودن تمام مغایرت‌ها و حفظ تعداد ۱۷٬۵۹۳ رابطه تأیید شود.

---

## ۱۰. تأییدیه توقف مرحله 2B و مهاجرت `023`

- **مرحله 2B:** متوقف است و هیچ کدی برای آن تغییر نکرده است.
- **مهاجرت `023`:** ایجاد یا اجرا نشده است.
- **مهاجرت‌های قبلی (`001` تا `022`):** بدون هیچ‌گونه ویرایش.
<!-- SOURCE_END: DUAL_ID_INTEGRITY_AUDIT_AND_REMEDIATION.md -->


---

<a id="section-3-reports"></a>
# بخش ۳ — گزارش‌های کامل مراحل و گام‌های معماری نسخه ۵ و چندزبانه (۹ سند)


---

<a id="src-v5-step1-audit-and-contract"></a>
## سند 10: `V5_STEP1_AUDIT_AND_CONTRACT.md` — گزارش گام ۱ — ممیزی خط مبنا و قرارداد داده نسخه ۵

- **نام فایل اصلی:** `docs/V5_STEP1_AUDIT_AND_CONTRACT.md`
- **تعداد خطوط:** `192` · **اندازه:** `31668` بایت · **SHA-256:** `72217e1ce0e026d6e11f5015a476547388c9d35e20624fe2aff80729d4608051`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STEP1_AUDIT_AND_CONTRACT.md sha256=72217e1ce0e026d6e11f5015a476547388c9d35e20624fe2aff80729d4608051 bytes=31668 -->
# گزارش گام ۱: ممیزی کامل، اندازه‌گیری خط مبنا و قرارداد داده (معماری نسخه ۵)

- **تاریخ:** `2026-12-20`
- **مرجع طراحی:** `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی برای شروع پیاده‌سازی)
- **وضعیت گام:** تکمیل‌شده (داده‌های اندازه‌گیری و خط مبنای بذر ۱۴۴ تاریخی و معتبرند)
- **تجدیدنظر معماری (`2026-12-21`):** مطابق ممیزی `docs/MULTILINGUAL_LEARNING_AUDIT.md` و گزارش `docs/V5_MULTILINGUAL_STAGE1_REPORT.md`، تصمیمات اولیه این فایل درباره «خالی‌بودن `priority_stage` مدخل فارسی (`NULL`)»، «محاسبه لایه جهت معکوس از روی مدخل‌های اسپانیایی» و «کلید سه‌گانه `(user_id, concept_id, direction)`» **جایگزین شده‌اند** و در مهاجرت افزایشی `023+` با استقلال کامل برنامه فارسی و کلید `(user_id, prompt_entry_id, target_language)` اجرا می‌شوند.
- **محدوده این گام:** بدون تغییر رفتار سرور زنده، اپلیکیشن وب یا اپلیکیشن اندروید و بدون حذف تاریخچه خام؛ صرفاً ممیزی کد و داده، ثبت خط مبنا، تدوین قرارداد داده و ایجاد مجموعه آزمون‌های پذیرش بخش ۵٫۲.

---

## ۱. وضعیت اسکیما و لایه‌های فعلی (Inventory)

### ۱٫۱ دیتابیس سرور (MariaDB) — مهاجرت‌های `001` تا `020`
- **آخرین نسخه مهاجرت اجراشده روی بذر زنده:** `020_expand_abbreviated_gender_forms.sql` (انتشار `rev_gender_format_020` در نسخه `144`).
- **جدول `concepts` فعلی:**
  - ستون‌ها: `id`، `public_id`، `owner_user_id` (`NULL` برای عمومی)، `entry_type`، `grammar_role`، `is_negative`، `primary_category_id`، `default_difficulty`، `priority_stage TINYINT UNSIGNED NULL`، `status`، `active`، `version`، `created_at`، `updated_at`، `deleted_at`.
  - فاقد `language_code`، `full_text` و `owner_scope_key` است؛ یک مدخل صرفاً نماینده یک واژه/عبارت اسپانیایی و ترجمه‌های وابسته آن است.
- **جدول `contents` فعلی:**
  - ستون‌ها: `id`، `public_id`، `concept_id`، `language_code` (`'es'`/`'fa'`)، `content_type` (`'term'`/`'source'`/`'translation'`)، `content_text`، `canonical_key`، `note`، `translation_index`، `created_at`، `updated_at`.
  - تمام معادل‌های فارسی هر کارت به‌صورت ردیف‌های جداگانه داخل `contents` نگهداری می‌شوند و امکان اشتراک‌گذاری یک مدخل فارسی مستقل میان چند مدخل اسپانیایی وجود ندارد.
- **جدول `concept_relations` فعلی:**
  - ستون‌ها: `id`، `public_id`، `owner_user_id`، `owner_scope_key` (در `TestDatabase.php` و مهاجرت‌های متناظر)، `source_concept_id`، `source_concept_public_id`، `target_concept_id`، `target_concept_public_id`، `relation_type`، `is_bidirectional`، `confidence`، `source`، `note`، `deleted_at`، `version`، `client_updated_at`، `created_at`، `updated_at`.
- **جداول وضعیت کاربر فعلی:**
  - `user_learning_states` و `user_difficulty_states` مجزا هستند؛ هنوز جدول مشترک `user_card_state` ساخته نشده است.
  - جدول‌های `user_daily_stats` (مهاجرت `015`) و `user_review_attempts` (مهاجرت‌های `015` و `016`) در سرور ایجاد شده و دو‌نویسی روی آن‌ها در `SyncService.php` فعال است.
  - **تأیید ممیزی ستون‌های حذف‌شده:** جست‌وجوی سراسری روی `src/`، `web/js/`، `android-reference/app/src/main/`، `database/` و `tests/` نشان داد ستون‌های `monthly_wrong_count` و `has_path_failure` **در هیچ‌یک از فایل‌های کد و مهاجرت وجود ندارند** (تأیید عملی تصمیم بخش ۶ نسخه ۵).

### ۱٫۲ دیتابیس اندروید (`android-reference` / Room)
- **نسخه فعلی `YadinDatabase.kt`:** **`version = 16`** (`MIGRATION_15_16` ستون `priorityStage` را به `concepts` افزوده است). نسخه بعدی برای کاتالوگ/وضعیت جدید `17` خواهد بود.
- **نکات بحرانی Room و `SeedImporter`:**
  - در `YadinDatabase.kt` گزینه `fallbackToDestructiveMigration()` وجود دارد که برای کاربر واقعی در ارتقای مسیر واقعی خطرناک است و باید با مهاجرت صریح `MIGRATION_16_17` و آزمون مهاجرت محافظت شود.
  - `SeedImporter.shouldImportSeed()` (خطوط ۵۱۴-۵۴۴) زمانی که `learningCount < totalCount * 2` یا `difficultyCount < totalCount * 2` باشد بازسازی بذر را فعال می‌کند و در `SeedImporter` (خطوط ۹۰۲-۹۵۹) برای همه واژگان (بیش از ۱۳ هزار واژه × ۲ جهت ≈ ۲۶٬۹۰۰+ ردیف) ردیف پیش‌فرض `LearningStateEntity` و `DifficultyStateEntity` را پیشاپیش درج می‌کند.
  - `CloudSyncManager.upsertServerConceptInTransaction` نیز برای هر واژه جدید همگام‌سازی‌شده ردیف‌های دست‌نخورده پیش‌فرض درج می‌کند.
  - `LearningEligibilityQueryBuilder.kt` و `LearningDao.kt` بیشتر کوئری‌های صف مرور و شمارش آمار را با `INNER JOIN learning_states ls ON ls.conceptId = c.id` شروع می‌کنند؛ بنابراین با تنبل‌شدن `user_card_state` (عدم ذخیره ردیف برای کارت‌های تمرین‌نشده)، همه آن کوئری‌ها باید از `concepts` به همراه `LEFT JOIN user_card_state` شروع شوند.

### ۱٫۳ دیتابیس وب (`web/js/core/db.js`) و محیط تست (`tests/TestDatabase.php`)
- **IndexedDB وب:** `DB_VERSION = 3` با انبارهای `globalCategories`، `globalConcepts`، `learningStates`، `difficultyStates`، `pendingOps` و سایر انبارهای کاربری. هم‌اکنون کل کاتالوگ درون `globalConcepts` با آرایه `contents` و وضعیت‌ها در `learningStates` / `difficultyStates` با کلید `${conceptId}:${direction}` نگهداری می‌شود.
- **`tests/TestDatabase.php`:** آینه SQLite از اسکیمای MariaDB (`001`–`019`) است.

---

## ۲. نتایج آزمون‌های خط مبنا (پیش از تغییرات نسخه ۵)

| بستر | دستور اجراشده | نتیجه واقعی |
|---|---|---|
| اندروید (JUnit / Robolectric) | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **۱۸۳ آزمون موفق، ۰ خطا، ۰ ردشده** (۲۴ کلاس تست در `testDebugUnitTest`) |
| دامنه وب (Node.js `v22`) | `node --test tests/domain-algorithms.test.mjs` | **۵۰ آزمون موفق، ۰ خطا** |
| پایتون (`unittest`) | `python3 -m unittest discover -s tests -v` | **۱۲ آزمون موفق، ۰ خطا** |
| بک‌اند PHP (`tests/run.php`) | بررسی اجرای `php` | **اجرا نشد** (`php` CLI در محیط فعلی کانتینر نصب نیست؛ بازبینی ایستا انجام شد و اجرای نهایی نیازمند محیط PHP/CI است) |

---

## ۳. نتایج ممیزی تجربی روی بذر زنده (`vocabulary_seed.json` — نسخه ۱۴۴)

این اندازه‌گیری به‌صورت فقط‌خواندنی روی بذر همگام‌سازی‌شده سرور در `android-reference/app/src/main/assets/seed/vocabulary_seed.json` (`rev_gender_format_020`، تاریخ `2026-12-19`) انجام شد:

| شاخص | مقدار اندازه‌گیری‌شده | توضیح و اثر بر طراحی |
|---|---|---|
| دسته‌بندی‌ها (`categories`) | **۱۲** | دسته‌های پایه عمومی |
| کل مفاهیم عمومی فعال (`concepts`) | **۱۳٬۴۵۷** | ۱۰۰٪ دارای `priorityStage` بین `۱` تا `۲۰` (`۰` مقدار `NULL`) |
| کل ردیف‌های `contents` | **۴۲٬۶۴۰** | `۱۳٬۴۵۷` ردیف `es` + `۲۹٬۱۸۳` ردیف `fa` |
| نسبت `es` در هر مفهوم | **دقیقاً ۱ به ازای هر مفهوم** | برخورد `es` دقیق یا پس از `cleanText`: **۰ مورد** |
| ردیف‌های `fa` در هر مفهوم | **۱ تا ۲۷** (میانگین ≈ ۲٫۱۷) | ۵٬۵۴۰ کارت تک‌معنایی؛ ۷٬۹۱۷ کارت چندمعنایی (`>= ۲`) |
| متن‌های **یکتای دقیق** فارسی (`fa`) | **۲۵٬۰۳۷** (به‌جای ۲۹٬۱۸۳) | حذف **۴٬۱۴۶ ردیف تکراری فارسی (`۱۴٫۲٪`)** با ادغام دقیق متنی |
| متن‌های `fa` مشترک بین `N >= 2` واژه اسپانیایی | **۲٬۸۶۶ متن فارسی** | توزیع اشتراک: `۲` واژه (`۲٬۰۶۶`)، `۳` واژه (`۵۱۱`)، `۴` واژه (`۱۸۷`)، `۵` واژه (`۵۲`)، `۶` (`۳۰`)، `۷` (`۱۳`)، `۸` (`۳`)، `۱۰` (`۳`)، `۱۴` (`۱`: «فوق‌العاده») |
| یادداشت‌های متصل به `contents` | `۲٬۸۵۰` روی `es`؛ **`۷۵` روی `fa`** | نشان می‌دهد ۷۵ یادداشت اختصاصی زوج ترجمه (مانند «فرم جمع: ...») باید هنگام انتقال به `translations.note` حفظ شوند و گم نشوند |
| تفاوت‌های نگارشی `fa` (`clean_text` فقط فاصله/ي/ك) | **۰ گروه** | بذر ۱۴۴ از نظر `cleanText` یکدست است |
| جفت‌های `fa` صرفاً متفاوت در نیم‌فاصله (`ZWNJ`) | **۵ جفت** | نمونه: `روبهرو`/`رو‌به‌رو`، `صاحبخانه`/`صاحب‌خانه`، `گواهینامه رانندگی`/`گواهی‌نامه رانندگی`، `پاسخگو`/`پاسخ‌گو`، `باقیمانده`/`باقی‌مانده` |
| گروه‌های `fa` با تفاوت نقطه‌گذاری/اعراب/نیم‌فاصله | **۱۴۲ گروه** | عمدتاً تفاوت `سلام` vs `سلام!` یا `گوش کن` vs `گوش کن!`؛ مطابق بخش ۶ نسخه ۵ با کلید دقیق دودویی جدا می‌مانند |
| ردیف‌های `fa` حاوی جداکننده‌های `،`، `,`، `/`، `;`، `؛` | **۴۸۷ ردیف** | `۲۴۴ WORD`، `۱۳۰ PHRASE`، `۱۱۳ SENTENCE` (بیشتر دارای پرانتز توضیحی یا جمله کامل‌اند؛ فقط در بخش‌هایی مانند `شیر، شیره...` یا `نتیجه داده است / برخورد کرده است` چندمعنایی مرکب‌اند) |
| ردیف‌های `es` حاوی `/` یا جداکننده | **۱٬۱۹۲ ردیف** | عمدتاً فرم‌های دوگانه جنسیتی استانداردشده در مهاجرت ۰۲۰ (`El psiquiatra / la psiquiatra`، `Pelirrojo / pelirroja`) |
| کل روابط (`concept_relations`) | **۱۷٬۵۸۶** | `USED_IN: 6,430`، `EXAMPLE_OF: 4,352`، `SYNONYM: 3,303`، `CONTRAST: 1,039`، `RELATED_TO: 981`، `INFLECTED_FORM: 763`، `DERIVED_FROM: 361`، `ANTONYM: 198`، `NEGATIVE_FORM: 159` |
| روابط متقارن (`SYNONYM`/`ANTONYM`/`CONTRAST`/`RELATED_TO`) | **۵٬۵۲۱ ردیف** | **۰** زوج تکراری دوطرفه در بذر ۱۴۴، اما **۴۳ ردیف** دارای `source_concept_id > target_concept_id` که در گام ۲ استاندارد (`source < target`) می‌شوند |

### ۳٫۱ کوئری‌های آماده ممیزی دیتابیس زنده MariaDB (برای داده‌های کاربران واقعی)
چون بذر git شامل داده‌های شخصی کاربران و تاریخچه پاسخ‌های زنده سرور نیست، اجرای فقط‌خواندنی کوئری‌های زیر روی نسخه پشتیبان MariaDB برای آمار واقعی `user_learning_states`، `user_difficulty_states` و مدخل‌های شخصی پیش از گام ۲ لازم است:

```sql
-- الف) تفکیک مدخل‌های فعال عمومی و شخصی و وضعیت ترجمه‌های فارسی
SELECT CASE WHEN c.owner_user_id IS NULL THEN 'global' ELSE 'personal' END AS scope,
       COUNT(DISTINCT c.id) AS active_concepts,
       COUNT(ct.id) AS fa_rows,
       COUNT(DISTINCT BINARY ct.content_text) AS distinct_binary_fa
FROM concepts c
LEFT JOIN contents ct ON ct.concept_id = c.id AND ct.language_code = 'fa' AND TRIM(ct.content_text) <> ''
WHERE c.deleted_at IS NULL AND c.active = 1
GROUP BY scope;

-- ب) سنجش هم‌پوشانی واژگان شخصی با عمومی و درون هر کاربر (آمادگی کلید یکتای دودویی)
SELECT c.owner_user_id, ct.language_code, COUNT(*) AS rows_cnt, COUNT(DISTINCT BINARY ct.content_text) AS distinct_cnt
FROM concepts c
JOIN contents ct ON ct.concept_id = c.id
WHERE c.deleted_at IS NULL AND c.active = 1 AND c.owner_user_id IS NOT NULL
GROUP BY c.owner_user_id, ct.language_code
HAVING rows_cnt > distinct_cnt;

-- ج) شمارش ردیف‌های دست‌نخورده و تمرین‌شده در وضعیت‌های فعلی کاربران
SELECT
  COUNT(*) AS total_ls,
  SUM(CASE WHEN last_reviewed_day IS NULL AND stage = 'DAILY' AND sm2_repetitions = 0 AND fsrs_reps = 0 THEN 1 ELSE 0 END) AS untouched_ls,
  SUM(CASE WHEN last_reviewed_day IS NOT NULL OR stage <> 'DAILY' OR sm2_repetitions > 0 OR fsrs_reps > 0 THEN 1 ELSE 0 END) AS practiced_ls
FROM user_learning_states WHERE deleted_at IS NULL;

-- د) کشف زوج‌های معکوس یا تکراری در روابط متقارن روی سرور زنده (شامل شخصی)
SELECT COALESCE(owner_user_id, 0) AS owner_uid, relation_type,
       LEAST(source_concept_id, target_concept_id) AS id_a,
       GREATEST(source_concept_id, target_concept_id) AS id_b,
       COUNT(*) AS pair_count
FROM concept_relations
WHERE deleted_at IS NULL AND relation_type IN ('SYNONYM','ANTONYM','CONTRAST','RELATED_TO')
GROUP BY owner_uid, relation_type, id_a, id_b
HAVING pair_count > 1;
```

---

## ۴. نقشه کامل وابستگی‌های کد به مدل قدیم

| لایه | فایل‌های کلیدی | وابستگی شکننده به ساختار فعلی | تغییر موردنیاز در گام‌های ۲ و ۳ |
|---|---|---|---|
| سرور | `VocabularyPublisherService.php`، `AdminVocabularyDraftService.php`، `SeedImportService.php` | فرض یک مدخل `es` به همراه آرایه `contents` و `DELETE FROM contents` | نشر مدخل‌های `es`/`fa` در `concepts` + مدیریت `translations` + سازگاری موقت پاسخ قدیمی |
| سرور | `VocabularyQueryService.php` | شمارش `concepts` بدون تفکیک زبان و هیدراته صرفاً از `contents` | ارائه کاتالوگ دو‌زبانه + پیوندهای `translations` و حفظ سازگاری کلاینت‌های قدیمی در بازه گذار |
| سرور | `PersonalVocabularyService.php` | ساخت/ویرایش مدخل شخصی فقط با `contents` و بدون مدخل/پیوند فارسی | ساخت یا اتصال مدخل فارسی در همان `owner_scope_key` کاربر و ساخت پیوند در `translations` |
| سرور | `SyncService.php` | همگام‌سازی جداگانه `learning_state` و `difficulty_state`؛ نبود کنترل مالکیت دو طرف پیوند `translations` | افزودن/نگاشت `user_card_state`، کنترل مالکیت پیوند/مدخل، و حفظ سازگاری `learning_state`/`difficulty_state` تا گام ۵ |
| وب | `web/js/core/db.js`، `web/js/core/sync.js`، `web/js/main.js` | ذخیره کل کاتالوگ با `contents`، انبارهای `learningStates` و `difficultyStates`، پیش‌فرض گرفتن نبود `languageCode` | نگاشت `translations` (دوسویه در حافظه)، وضعیت مشترک کارت، و حفظ کارکرد آفلاین |
| وب | `web/js/core/reviewEngine.js`، `web/js/ui/reviewViews.js` | کلید کارت معکوس همچنان `esConcept.id` است و `buildQuizQuestion` فقط `es` یا `fa` تک‌کارت را حذف می‌کند | پرسش معکوس بر پایه `faConcept.id`، پاسخ معتبر از کل مجموعه `translations` (گزینه A)، منع گزینه‌های انحرافی هم‌معنی در همه مراحل، تبدیل به فلش‌کارت در `< 3` گزینه |
| اندروید | `YadinDatabase.kt`، `ConceptEntity.kt`، `LearningStateEntity.kt`، `DifficultyStateEntity.kt` | Room v16، پیش‌ساخت ردیف‌ها در `SeedImporter`، `INNER JOIN learning_states` در `LearningDao` و `LearningEligibilityQueryBuilder` | ارتقا به Room v17 با `concepts.languageCode`، `translations`، `user_card_state` تنبل، و بازنویسی کوئری‌ها با `LEFT JOIN user_card_state` |
| اندروید | `ReviewRepository.kt`، `VocabularyRepository.kt`، `CloudSyncManager.kt`، `RemoteSeedUpdateRepository.kt` | جهت معکوس روی شناسه اسپانیایی است؛ یکتایی واژگان شخصی فقط روی `es` چک می‌شود؛ `SyncOutboxRecorder` دو جدول جدا می‌فرستد | تفکیک شناسه سؤال بر اساس جهت (`es_id` در عادی / `fa_id` در معکوس)، ارزیابی گزینه A، اولویت لایه متقارن از پیوندهای `es`، و همگام‌سازی یکپارچه |

---

## ۵. قرارداد داده (Data Contract) برای گام‌های ۲ تا ۵

### ۵٫۱ جدول `concepts` (دوزبانه و بدون تکرار دقیق)
1. **ستون‌های افزوده/اصلی:** `language_code` (`'es'` یا `'fa'`)، `full_text` (متن اصلی تمیزشده با حفظ نشانه‌ها)، `owner_scope_key` (`0` برای عمومی، `user_id` برای شخصی؛ یا `NULL`/شناسه کاربر در Room و وب)، `priority_stage` (`1..20` به‌صورت مستقل برای مدخل‌های عمومی هر زبان فعال شامل `'es'` و `'fa'` مطابق تجدیدنظر `2026-12-21` در `MULTILINGUAL_LEARNING_AUDIT.md`، و `NULL` / `UNCLASSIFIED` برای مدخل‌های فاقد شواهد کافی و شخصی‌ها). *(تصمیم قدیمی‌تر مبنی بر `NULL` دائمی `fa` جایگزین شد.)*
2. **قانون یکتایی (تصمیم بخش ۶ نسخه ۵):** یکتایی دودویی دقیق (`utf8mb4_bin` در MariaDB / `COLLATE BINARY` در SQLite) روی `(owner_scope_key, language_code, full_text)` پس از نرمال‌سازی تمیزشده استاندارد (`trim` + `NFC` + یکسان‌سازی `ي/ى/ك` + حذف `ZWSP` + فشرده‌سازی فاصله و نیم‌فاصله تکراری). تفاوت در نقطه‌گذاری (`سلام` vs `سلام!`) یا نیم‌فاصله (`صاحبخانه` vs `صاحب‌خانه`) دو مدخل مستقل باقی می‌ماند.
3. **مدیریت هم‌نامی در دامنه شخصی و عمومی:** اگر کاربر واژه شخصی دقیقاً هم‌نام یک واژه عمومی بسازد، هر دو در دو `owner_scope_key` مجزا می‌مانند و پیوندهای شخصی کاربر فقط به `owner_scope_key = user_id` محدود می‌شوند. اگر دو دستگاه یک کاربر هم‌زمان واژه شخصی دقیقاً یکسان بسازند، روی سرور تحت همان کلید یکتای `(user_id, language_code, full_text)` به یک شناسه نهایی همگرا می‌شوند.

### ۵٫۲ جدول `translations` (پیوند دوسویه اسمی بدون وضعیت یادگیری)
1. **ستون‌ها:** `id`, `public_id` (`CHAR(36)`), `owner_user_id` (`NULL` عمومی / `user_id` شخصی), `owner_scope_key`, `es_id`, `fa_id`, `es_order`, `fa_order`, `note` (`TEXT NULL` — برای حفظ ۷۵ یادداشت زوجی موجود و نکات معنایی اختصاصی بدون تکثیر مدخل), `example` (`TEXT NULL`), `source` (`'SEED' | 'ADMIN' | 'USER'`), `version`, `client_updated_at`, `created_at`, `updated_at`, `deleted_at`.
2. **قیدها و ایندکس‌ها:**
   - یکتای دودویی/شناسه‌ای فعال: `(owner_scope_key, es_id, fa_id)` (یا حفظ تاریخچه حذف نرم با شناسه یکتای بازگردانی‌شده هنگام افزودن دوباره همان جفت در همان دامنه).
   - ایندکس جهت عادی (`es -> fa`): `(es_id, owner_scope_key, deleted_at, es_order, fa_id)`.
   - ایندکس جهت معکوس (`fa -> es`): `(fa_id, owner_scope_key, deleted_at, fa_order, es_id)`.
   - **منع پیوند متقاطع غیرمجاز:** هیچ پیوند عمومی نمی‌تواند به مدخل شخصی کاربر اشاره کند، و مدخل شخصی کاربر دیگر هرگز نباید در پاسخ‌های یا فهرست‌های کاربر اول دیده شود.
3. **عدم ذخیره وضعیت یادگیری روی پیوند:** هیچ ستون `stage`/`next_review_day`/`streak` روی `translations` قرار نمی‌گیرد. افزودن یا حذف یک معادل فارسی روی یک مدخل اسپانیایی سررسید و پارامترهای `user_card_state` آن مدخل را تغییر نمی‌دهد (مگر وقتی آخرین پیوند فعال یک مدخل قطع شود).

### ۵٫۳ جدول `concept_relations` (استانداردسازی روابط متقارن)
1. **انواع متقارن (`SYNONYM`, `ANTONYM`, `CONTRAST`, `RELATED_TO`):** هنگام درج و مهاجرت، الزام می‌شود `source_concept_id < target_concept_id` (و هم‌راستاسازی `public_id` متناظر) و `is_bidirectional = 1`.
2. **انواع جهت‌دار (`NEGATIVE_FORM`, `INFLECTED_FORM`, `DERIVED_FROM`, `EXAMPLE_OF`, `USED_IN`):** جهت معنایی اصلی حفظ می‌شود و `is_bidirectional = 0`.
3. **ایندکس‌ها:** یکتایی `(owner_scope_key, source_concept_id, target_concept_id, relation_type)` (روی ردیف‌های فعال) و ایندکس معکوس `(target_concept_id, relation_type)` برای واکشی سریع در جهت رفت و برگشت.

### ۵٫۴ جدول `user_card_state` (وضعیت تنبل ادغام‌شده)
1. **کلید یکتا:** در مهاجرت اولیه `022` به‌صورت `(user_id, concept_id, direction)` ساخته شد؛ طبق تجدیدنظر چندزبانه `2026-12-21` (`MULTILINGUAL_LEARNING_AUDIT.md`) در مهاجرت افزایشی جدید (`023+`) به **`(user_id, prompt_entry_id, target_language)`** به همراه `public_id` یکتا برای هر مسیر ارتقا می‌یابد.
2. **اصل تنبل‌بودن (Lazy Creation):** تا زمانی که کاربر روی `(concept_id, direction)` پاسخی ثبت نکرده یا دشواری آن را دستی تغییر نداده باشد، هیچ ردیفی ایجاد نمی‌شود. کارت تمرین‌نشده در کوئری‌ها با `LEFT JOIN user_card_state` شناسایی می‌شود (`stage` ضمنی `'DAILY'`، `difficulty` ضمنی از `concepts.default_difficulty`).
3. **ستون‌های نگهداری‌شده:**
   - زمان‌بندی و الگوریتم: `stage` (`DAILY|WEEKLY|MONTHLY|LEARNED`), `next_review_day`, `last_reviewed_day`, `sm2_repetitions`, `sm2_interval_days`, `sm2_ease_factor`, `fsrs_stability`, `fsrs_difficulty`, `fsrs_reps`, `fsrs_lapses`, `fsrs_state`, `consecutive_wrong`.
   - دشواری: `difficulty`, `difficulty_consecutive_correct`, `difficulty_consecutive_wrong`, `has_reached_very_hard`.
   - شمارنده‌های تجمعی ادغام دو دستگاه: `total_reviews`, `total_correct`, `lapses`, `last_attempt_at` (ms epoch), `last_device_id`.
   - همگام‌سازی: `rev` (یا `version` در دوره سازگاری پیش از سوییچ کامل)، `client_updated_at`, `updated_at`, `deleted_at`.
   - **حذف‌شده‌ها:** ستون‌های `monthly_wrong_count` و `has_path_failure` وجود نخواهند داشت.
4. **سازگاری API در دوره گذار (گام‌های ۲ تا ۴):** در پاسخ‌های همگام‌سازی سرور، نگاشت دوطرفه برای کلاینت‌های قدیمی (`learning_state` و `difficulty_state`) تا پایان دوره کنترل گام ۵ حفظ می‌شود.

### ۵٫۵ قوانین مرور، انتخاب، ارزیابی و مهاجرت سوابق (گزینه A)
1. **انتخاب و هویت کارت:**
   - در جهت `NORMAL`، شناسه کارت `concept_id` یک مدخل با `language_code = 'es'` است و مجموعه پاسخ‌های معتبر برابر همه مدخل‌های `fa` دارای پیوند فعال در دامنه کاربر (`owner_user_id IS NULL OR owner_user_id = current_user_id`).
   - در جهت `REVERSE`، شناسه کارت `concept_id` یک مدخل با `language_code = 'fa'` است و مجموعه پاسخ‌های معتبر برابر همه مدخل‌های `es` دارای پیوند فعال در دامنه کاربر.
2. **ارزیابی گزینه A:** چه در فلش‌کارت و چه در آزمون چندگزینه‌ای، دانستن یا انتخاب **هر یک** از معادل‌های معتبر در مجموعه پاسخ‌های سؤال برابر **پاسخ صحیح** است و **دقیقاً یک بار** وضعیت `(user_id, prompt_concept_id, direction)` را به‌روز می‌کند؛ وضعیت مستقل مدخل‌های زبان مقصد دست‌نخورده می‌ماند.
3. **گزینه‌های انحرافی آزمون چندگزینه‌ای (فرامرحله‌ای):**
   - هر گزینه انحرافی باید از مجموعه پاسخ‌های معتبر `prompt_concept_id` در **کل دامنه مجاز کاربر بدون محدودیت فیلتر مرحله (`priority_stage`)** حذف شود (مثلاً اگر `hola` در مرحله ۱ و معادل دیگر در مرحله ۱۰ باشد، آن معادل هیچ‌گاه به‌عنوان گزینه غلط نمایش داده نمی‌شود).
   - تکرار متنی بین گزینه‌ها مجاز نیست. اگر پس از حذف معادل‌های معتبر و هم‌نام‌ها کمتر از **۳ گزینه انحرافی سالم** باقی بماند، سؤال بدون ثبت خطا یا تلاش اضافی به‌صورت **فلش‌کارت** ارائه می‌شود.
4. **اولویت و محاسبه لایه جهت معکوس (`REVERSE`) — تجدیدنظر `2026-12-21`:** بخش زیر طبق `docs/MULTILINGUAL_LEARNING_AUDIT.md` جایگزین شده است؛ هر زبان پروفایل مستقل (`priority_stage`, `default_difficulty`, `categoryIds`) خود را دارد و در هر دو جهت (`es -> fa` و `fa -> es`) اولویت سه‌باکتی (باکت ۱: سررسیدهای ضروری مسیر جاری؛ باکت ۲: کل نامزدهای مجاز دارای سابقه پاسخ واقعی در جهت مقابل روی مدخل‌های پیوندشده، بدون سهم ثابت و یکتا روی `prompt_entry_id`؛ باکت ۳: سایر نامزدها طبق الگوریتم معمول) اجرا می‌شود. *(قواعد پیشین وابسته به کمینه مرحله `es` برای `fa` منسوخ شدند.)*
5. **سیاست کلاینت آفلاین:** دستگاه آفلاین بر پایه نسخه کاتالوگ محلی خود (`pinned_revision`) آزمون می‌سازد و تلاش را با `attempt_id` و `prompt_concept_id` ثبت می‌کند؛ در بازگشت آنلاین بدون تغییر معادلِ پاسخ‌شده، تنها یک بار شمارش می‌شود.
6. **مهاجرت داده‌های قدیمی بدون از دست دادن سابقه (موارد مبهم):**
   - **تبدیل قطعی ۱ به ۱:** همه ردیف‌های جهت `NORMAL` (با `es_id` یکسان) و همه مدخل‌های `fa` یکتا در جهت `REVERSE` به‌طور مستقیم با حفظ تمام پارامترهای سررسید/دشواری منتقل می‌شوند.
   - **چند کارت قدیمی `es` به یک مدخل `fa` (`N به ۱` — شامل ۲٬۸۶۶ متن `fa` مشترک در کاتالوگ):** در اجرای آزمایشی گام ۴، برای گزارش مقایسه با قاعده محافظه‌کارانه (کمترین سطح لایتنر + زودترین سررسید معتبر در میان کارت‌های واقعاً تمرین‌شدهٔ مرتبط، بدون دست‌کاری عددی فیلدهای FSRS/SM-2 و در صورت ابهام ثبت در جدول/گزارش موارد مبهم بدون حذف خاموش) بررسی می‌شود.
   - **ردیف‌های مرکب قدیمی (`۱ به چند` مانند «خانه، منزل»):** در صورت نبود شاهد تاریخچه که نشان دهد کاربر کدام زیرمفهوم را پاسخ داده است، در آمار/گزارش ابهام ثبت می‌شود و موفقیت روی آن به همه اجزا تکثیر نمی‌شود.

---

## ۶. پرسش‌ها و موارد نیازمند تصمیم پیش از گام ۲ (کاتالوگ)

بر اساس داده‌های واقعی استخراج‌شده در ممیزی بالا، پیش از اجرای اسکریپت‌های کاتالوگ در گام ۲ لطفاً موارد زیر را تأیید فرمایید:
1. **۷۵ یادداشت متصل به ردیف‌های `fa` (مانند `فرم جمع: Edificios`) در بذر ۱۴۴:** قرارداد داده پیشنهادی این یادداشت‌ها را هنگام مهاجرت به ستون `translations.note` منتقل می‌کند تا هیچ اطلاعاتی حذف نشود و هم‌زمان مدخل `fa` پاک بماند. تأیید می‌فرمایید؟
2. **۵ جفت `fa` صرفاً متفاوت در نیم‌فاصله (`روبهرو` / `رو‌به‌رو` و ...) و ۲۴۴ واژه ترکیبی `WORD` دارای ویرگول/اسلش:** آیا مطابق تصمیم بخش ۶ نسخه ۵، در گام ۲ فعلاً **فقط ادغام دقیق دودویی** اجرا شود و این ۵ مورد + ردیف‌های ترکیبی صرفاً در **گزارش ممیزی و صفحه بررسی مدیریتی** ثبت شوند تا اصلاح غیرخودکار انجام گیرد؟
3. **سیاست ارتقای Room v16 → v17 در اندروید:** در کنار مهاجرت صریح `MIGRATION_16_17`، نگهداری یک نقشه بازگشت (`migration_audit` یا پشتیبان پیش‌مهاجرت) در SQLite اندروید برای حفظ پیشرفت آفلاین کاربر در صورت قطع ناگهانی در میانه مهاجرت گام ۲/۳ توصیه می‌شود.

---

## ۷. مجموعه آزمون‌های پذیرش بخش ۵٫۲ (پیاده‌سازی‌شده در گام ۱)

همه ۱۳ سناریوی جدول بخش ۵٫۲ نسخه ۵ در فایل `tests/test_v5_acceptance.py` بر پایه اسکیمای قراردادی SQLite و قوانین موتور نسخه ۵ پیاده‌سازی و اجرا شده‌اند و به‌عنوان معیار پذیرش برای گام‌های ۲ تا ۵ عمل می‌کنند.
<!-- SOURCE_END: V5_STEP1_AUDIT_AND_CONTRACT.md -->


---

<a id="src-v5-step2-catalog-report"></a>
## سند 11: `V5_STEP2_CATALOG_REPORT.md` — گزارش گام ۲ — کاتالوگ دوزبانه (concepts + translations)

- **نام فایل اصلی:** `docs/V5_STEP2_CATALOG_REPORT.md`
- **تعداد خطوط:** `116` · **اندازه:** `12278` بایت · **SHA-256:** `105e8b089108297927bc3b14e3a9a3d9a5d7ece584d0e4d2b723485efb054ad9`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STEP2_CATALOG_REPORT.md sha256=105e8b089108297927bc3b14e3a9a3d9a5d7ece584d0e4d2b723485efb054ad9 bytes=12278 -->
# گزارش گام ۲ معماری نسخه ۵ — کاتالوگ دوزبانه (`concepts` + `translations`) و مهاجرت بدون حذف

تاریخ: `2026-12-20`
مرجع: `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی) و `docs/V5_STEP1_AUDIT_AND_CONTRACT.md`

---

## ۱. تصمیم‌های تأییدشده گام ۲

1. **حفظ کامل یادداشت‌های سطح فارسی:** هر `75` مقدار `contents.note` متصل به ردیف‌های فارسی (مانند `فرم جمع: Edificios`) بدون حذف به `translations.note` منتقل و در همگام‌سازی دوجانبه حفظ می‌شود.
2. **ادغام فقط با تطابق دقیق دودویی (`utf8mb4_bin` / `COLLATE BINARY` پس از `cleanText`):** هیچ ادغام خودکاری روی نیم‌فاصله (`ZWNJ`) و هیچ شکافتن خودکاری روی ردیف‌های فارسیِ ترکیبی انجام نمی‌شود؛ همه موارد در گزارش ممیزی ابهام (`docs/V5_STEP2_AMBIGUITY_AUDIT.json`) ثبت شده‌اند.
3. **ارتقای غیراخلال‌گر Room در اندروید (`v16 -> v17`):** جدول‌های `translations` و `catalog_migration_audit` بدون حذف هیچ‌یک از جدول‌ها یا ردیف‌های پیشرفت کاربر اضافه شده‌اند.

---

## ۲. تغییرات اسکیما و قرارداد شناسه قطعی

### ۲.۱. قرارداد شناسه قطعی UUID v5 (یکسان در سرور، پایتون و اندروید)

- **مفهوم فارسی (`fa`):**
  `yadin:deterministic:fa:{scopeKey}:{cleanedFaText}`
  - سرور/MariaDB/پایتون: `scopeKey = "0"` برای کاتالوگ عمومی (`owner_user_id IS NULL`) و مقدار عددی `owner_user_id` برای واژگان شخصی.
  - اندروید محلی (`BilingualCatalogSupport`): `scopeKey = "0"` برای `scope = "global"` (هم‌نام و هم‌شناسه دقیق با سرور) و `"personal"` برای واژگان شخصی محلی تا هیچ‌گاه با `"0"` برخورد نکند.
- **پیوند ترجمه (`translations`):**
  `yadin:deterministic:tr:{scopeKey}:{lower(esId)}:{lower(faId)}`
- الگوریتم: `SHA-1` نسخه ۵ مطابق RFC 4122 (`version = 5`, `variant = 10xx`).

### ۲.۲. بک‌اند (MariaDB 10.6+ و آینه SQLite در تست‌ها)

- `database/migrations/021_bilingual_concepts_and_translations.sql` (مهاجرت `021` تکرارپذیر/idempotent بدون تغییر در مهاجرت‌های `001` تا `020`):
  - افزودن `owner_scope_key`، `language_code`، `full_text` (`utf8mb4_bin`) و `active_unique_hash` روی `concepts`.
  - ایجاد جدول `translations` (دوسویه، بدون ستون وضعیت یادگیری) با ایندکس‌های پوشش‌دهنده دو جهت و کلید یکتای `(owner_scope_key, es_id, fa_id)`.
  - ایجاد جدول‌های `catalog_id_mappings` و `catalog_ambiguity_audit` برای ردیابی و بازگشت‌پذیری.
  - پر کردن `full_text` مفاهیم `es`، یکتاسازی دقیق دودویی مفاهیم `fa`، ساخت پیوندهای `translations` با حفظ `note` و کمینه `es_order`، و استانداردسازی روابط متقارن `concept_relations` (`source < target` با ادغام ویژگی‌های ردیف معکوس قبل از حذف).
- `tests/TestDatabase.php`: هم‌ترازسازی کامل آینه SQLite 3.40.1 با اسکیمای `021` شامل ستون تولیدشده `owner_scope_key`، ایندکس یکتای جزئی `uq_concepts_active_scope_lang_text` و ایندکس‌های جستجو.
- `src/Support/Uuid.php`: افزودن `bilingualConceptId` و `translationId`.
- `src/Support/BilingualCatalogHelper.php`: کمک‌تابع‌های استانداردسازی روابط متقارن و همگام‌سازی `translations`.
- **سرویس‌های به‌روزرسانی‌شده بک‌اند:**
  - `src/Services/VocabularyQueryService.php`
  - `src/Services/VocabularyPublisherService.php`
  - `src/Services/AdminVocabularyDraftService.php`
  - `src/Services/StorageDiagnosticsService.php`
  - `src/Services/SeedImportService.php`
  - `src/Services/PersonalVocabularyService.php`
  - `src/Services/SyncService.php`

### ۲.۳. اندروید (Room `v16 -> v17` + نگهداری دوگانه)

- **موجودیت‌ها، DAO و ابزار مشترک:**
  - `ConceptEntity.kt`: افزودن `languageCode = "es"` و `fullText: String? = null` و ۳ ایندکس Room.
  - `ConceptRelationEntity.kt`: افزودن ایندکس `[targetConceptId, relationType]`.
  - `TranslationEntity.kt`: جدول جدید `translations` با کلید خارجی `ON DELETE CASCADE` به `concepts(id)` و ۶ ایندکس دقیق.
  - `CatalogMigrationAuditEntity.kt`: جدول جدید `catalog_migration_audit` با ۳ ایندکس.
  - `TranslationDao.kt`: عملیات خواندن/نوشتن/حذف نرم/پاک‌سازی ترجمه‌ها و مفاهیم `fa`.
  - `BilingualCatalogSupport.kt`: تولید UUID v5 هم‌تراز با سرور، `extractEsFullText`، `isSymmetricRelation`، `canonicalizeRelation` و `syncConceptTranslations`.
- **جدول‌های DAO فیلترشده روی `languageCode = 'es'`:**
  - `ConceptDao.kt`: فیلتر `languageCode = 'es'` روی شمارش، واکشی و دسته‌بندی؛ افزودن `getConceptsByLanguage`؛ و به‌روزرسانی `searchConceptsFiltered` و `searchConcepts` با `LEFT JOIN contents` + `EXISTS (SELECT 1 FROM translations ...)` تا پیوندهای فارسیِ بدون ردیف `contents` نیز قابل جستجو باشند.
  - `LearningDao.kt`: فیلتر `AND c.languageCode = 'es'` روی تمام ۱۷ کوئری متصل به `concepts c`.
  - `LearningEligibilityQueryBuilder.kt`: افزودن `AND c.languageCode = 'es'`.
  - `FocusConceptDao.kt`: افزودن `AND c.languageCode = 'es'` روی هر ۴ کوئری واژگان متمرکز.
- **پایگاه داده (`YadinDatabase.kt`):**
  - ارتقا به `version = 17` و ثبت `MIGRATION_16_17` (بازطراحی و انطباق کامل نام ستون‌ها، کلیدهای خارجی و نام ایندکس‌ها با `YadinDatabase_Impl.java` تولیدشده توسط KSP).
  - رفع خطای کامپایل smart-cast روی `tr.note` و `tr.deletedAt` درون حلقه درج `translations` با انتقال به متغیرهای محلی تغییرناپذیر.
  - نگهداری دست‌نخورده تمام جدول‌های پیشرفت کاربر (`learning_states`, `difficulty_states`, `focus_concepts`, `review_sessions`, `review_session_items`, `review_history`).
- **نگهداری دوگانه در مخازن و سرویس‌های اندروید:**
  - `SeedImporter.kt`: پرکردن `fullText` مفاهیم `es`، یکتاسازی سریع در حافظه و درج دسته‌ای (`chunked(500)`) مفاهیم `fa` و `translations` با حفظ `note` و `esOrder`، حذف ترجمه‌های مفاهیم منسوخ و استانداردسازی روابط بذر.
  - `CloudSyncManager.kt`: حذف نرم ترجمه‌ها هنگام حذف واژه شخصی یا غیرفعال‌شدن بدون محتوا، همگام‌سازی ترجمه‌ها در `upsertServerConceptInTransaction` و استانداردسازی روابط شخصی و سروری.
  - `RemoteSeedUpdateRepository.kt`: حذف نرم ترجمه‌ها در حذف افزایشی و استانداردسازی یال‌های موجود و ورودی.
  - `VocabularyRepository.kt`: استانداردسازی `addUserRelation`، پاک‌سازی ترجمه‌ها در `purgeInactiveWords`، همگام‌سازی در `addWord`/`updateWord` و حذف نرم در `deleteWord`.
  - `BackupRepository.kt`: پاک‌سازی ترجمه‌ها در بازیابی جایگزین (`isReplace && hasVocabInData`)، استانداردسازی روابط و همگام‌سازی دسته‌ای مفاهیم `fa` و `translations` پس از بازیابی محتواها.
  - `VocabularyAuditService.kt`: همگام‌سازی ترجمه‌ها پس از اصلاح/ادغام و حذف ترجمه‌های مفاهیم تکراریِ حذف‌شده.

---

## ۳. گزارش ممیزی ابهام کاتالوگ (بذر نسخه `144` / `rev_gender_format_020`)

ابزار تولید گزارش: `scripts/generate_catalog_ambiguity_report.py`
خروجی کامل: `docs/V5_STEP2_AMBIGUITY_AUDIT.json`

| شاخص | مقدار |
| --- | ---: |
| مفاهیم اسپانیایی (`es`) | `13,457` |
| ردیف‌های فارسی در `contents` | `29,183` |
| مفاهیم فارسی یکتا پس از حذف تکرار دقیق دودویی | `25,037` |
| ردیف‌های تکراری دقیقِ حذف‌شده | `4,146` |
| پیوندهای فعال `translations` | `29,183` |
| مفاهیم فارسی مشترک بین چند واژه `es` | `2,866` |
| یادداشت‌های `fa` حفظ‌شده در `translations.note` | `75` |
| جفت‌های صرفاً متفاوت در نیم‌فاصله (`ZWNJ`) — ادغام‌نشده | `5` |
| ردیف‌های فارسی ترکیبی (دارای جداکننده) — شکافته‌نشده | `487` (`244 WORD`, `130 PHRASE`, `113 SENTENCE`) |
| کل روابط `concept_relations` | `17,586` |
| روابط متقارن معکوس (`source > target`) جهت استانداردسازی | `43` |

---

## ۴. نتایج واقعی راستی‌آزمایی و آزمون‌ها

| مجموعه آزمون | دستور | نتیجه |
| --- | --- | --- |
| گزارش ابهام کاتالوگ | `python3 scripts/generate_catalog_ambiguity_report.py` | **موفق (`exit 0`)** — تولید `docs/V5_STEP2_AMBIGUITY_AUDIT.json` با ارقام جدول بالا |
| آزمون‌های پایتون + SQLite | `python3 -m unittest discover -s tests -v` | **موفق (`29/29`, `3.675s`)** — شامل ۱۳ آزمون پذیرش v5 و ۴ آزمون جدید `test_v5_step2_catalog.py` |
| آزمون‌های دامنه وب | `node --test tests/domain-algorithms.test.mjs` | **موفق (`50/50`, `498.8ms`)** |
| آزمون‌های اندروید + کامپایل Room v17 | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **موفق (`185/185` در ۲۴ مجموعه، `0` خطا، `0` ردشده)** — شامل `MigrationTest` بازطراحی‌شده با JUnit 4 خالص + Proxy روی `SupportSQLiteDatabase` |
| آزمون زنده PHP (`tests/run.php`) | — | **اجرا نشد (محدودیت محیط):** دستور `php` روی این کانتینر نصب نیست (`php=MISSING`)؛ اعتبار اسکیما و مهاجرت `021` از طریق SQLite و بازبینی ایستا تأیید شد. |

### نکته درباره `MigrationTest.kt` در اندروید

پروژه `android-reference` وابستگی Robolectric یا `androidx.test:core` ندارد (`app/build.gradle.kts` صرفاً `junit:4.13.2` دارد). بنابراین بدون افزودن وابستگی سنگین ناخواسته به `build.gradle.kts`، `MigrationTest.kt` به صورت JUnit 4 خالص نگهداری شد و علاوه بر بررسی نسخه‌ها، اجرای `MIGRATION_16_17` با اعتبارسنجی دقیق SQL و نام ایندکس‌ها (هم‌تراز با `YadinDatabase_Impl.java` تولیدشده توسط KSP)، انطباق UUID v5 با قرارداد سرور و استانداردسازی روابط متقارن را آزمون می‌کند.

---

## ۵. ضمانت بازگشت‌پذیری و آمادگی برای گام ۳

- مهاجرت‌های `001` تا `020` و جدول‌های `contents` دست‌نخورده باقی مانده‌اند تا مسیر بازگشت (rollback) و مقایسه سایه‌ای گام ۴ محفوظ باشد.
- هیچ ستون وضعیت یادگیری به `translations` اضافه نشده و رفتار انتخاب کارت و آزمون در گام ۲ تغییر نکرده است.
- گام بعدی: **گام ۳ (مرور)** — تنها پس از تأیید صریح کاربر آغاز خواهد شد.
<!-- SOURCE_END: V5_STEP2_CATALOG_REPORT.md -->


---

<a id="src-v5-step3-review-report"></a>
## سند 12: `V5_STEP3_REVIEW_REPORT.md` — گزارش گام ۳ — مرور دوزبانه (گزینه A) و وضعیت تنبل user_card_state

- **نام فایل اصلی:** `docs/V5_STEP3_REVIEW_REPORT.md`
- **تعداد خطوط:** `74` · **اندازه:** `8471` بایت · **SHA-256:** `6baa07ff8c9f0d2bc103891e7f9be9d1f7affa8419878fbb66f7a90b8792170c`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STEP3_REVIEW_REPORT.md sha256=6baa07ff8c9f0d2bc103891e7f9be9d1f7affa8419878fbb66f7a90b8792170c bytes=8471 -->
# گزارش گام ۳ معماری نسخه ۵ — مرور دوزبانه (گزینه A) و وضعیت تنبل `user_card_state`

تاریخ: `2026-12-20`
مرجع: `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی) و `docs/V5_STEP2_CATALOG_REPORT.md`

---

## ۱. خلاصه اجرای گام ۳

در این گام، موتور مرور دوزبانه بر پایه قرارداد **گزینه A** و جدول وضعیت ادغام‌شده و تنبل **`user_card_state`** در هر سه لایه (بک‌اند، وب و اندروید) پیاده‌سازی و راستی‌آزمایی شد، بدون آنکه جدول‌های قدیمی (`user_learning_states`، `user_difficulty_states`، `contents`) یا مسیر قبلی حذف شوند. این ساختار برای مقایسه سایه‌ای و آزمون بازگشت در گام ۴ آماده است.

---

## ۲. تغییرات کلیدی به تفکیک لایه

### ۲.۱. بک‌اند (MariaDB + `TestDatabase.php` + `SyncService.php`)

- **مهاجرت `database/migrations/022_user_card_state_v5.sql` (افزایشی و تکرارپذیر):**
  - ایجاد جدول `user_card_state` با کلید یکتای `(user_id, concept_id, direction)`، شمارنده‌های تجمعی (`total_reviews`، `total_correct`، `lapses`)، شاخص همگام‌سازی (`rev`، `last_attempt_at`، `last_device_id`) و حذف صریح ستون‌های منسوخ (`monthly_wrong_count` و `has_path_failure`).
  - بازپرکردن تنبل و غیرتخریبی (`INSERT IGNORE`) فقط برای کارت‌های واقعاً تمرین‌شده یا دارای دشواری تغییریافته؛ کارت‌های دست‌نخورده هیچ ردیفی دریافت نمی‌کنند.
- **آینه SQLite در `tests/TestDatabase.php`:** افزودن جدول `user_card_state` و سه ایندکس مطابق مهاجرت `022`.
- **`src/Services/SyncService.php`:**
  - افزودن بررسی ایمن `userCardStateTableExists()`.
  - نگهداری دوگانه از `applyLearningState`، `applyDifficultyState` و `applyReviewHistory` (شمارنده‌های تجمعی فقط برای تلاش‌های جدید با `attempt_id` یکتا افزایش می‌یابند).
  - پشتیبانی مستقیم از نوع موجودیت `user_card_state` در `push()` با کنترل دسترسی و حل تعارض زمانی (`last_attempt_at` + `last_device_id`).

### ۲.۲. وب (`web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js`)

- **ماژول جدید `web/js/domain/bilingualReview.js`:**
  - `cleanCatalogText`: پاک‌سازی دودویی دقیق (هم‌تراز با پایتون، PHP و کاتلین؛ حفظ نیم‌فاصله تکی و نشانه‌های نگارشی).
  - `buildBilingualCatalogIndex`: ساخت شاخص دوسویه (`es <-> fa`) از `translations` یا مشتق‌سازی از `contents` قدیمی با رعایت تفکیک دامنه مالکیت (`global` و `personal`).
  - `buildBilingualPromptQuestion`: واکشی تمام معادل‌های فعال و مجاز هر مدخل (در جهت معکوس بر پایه شناسه فارسی یکتا؛ حتی اگر معادل در جایگاه دوم کارت‌ها باشد) و جداسازی شرط `eligibleForPrompt` (فیلتر مرحله) از کل مجموعه پاسخ‌های معتبر.
  - `buildBilingualQuizQuestion`: حذف تمام معادل‌های معتبر در **همه مراحل آموزشی** (فرامرحله‌ای)، حذف تداخل معنایی و تکرار متنی، و **بازگشت خودکار به فلش‌کارت** در صورت باقی ماندن کمتر از ۳ گزینه انحرافی معتبر.
  - `evaluateBilingualAnswer`: اجرای قطعی گزینه A (درستی با هر معادل معتبر، به‌روزرسانی فقط مدخل مبدأ و دست‌نخورده ماندن مدخل‌های زبان مقصد).
  - `applyLazyCardStateUpdate`: ساخت تنبل `user_card_state` فقط در اولین پاسخ، جلوگیری از شمارش دوباره `attemptId` تکراری، و استفاده از امضاهای واقعی `algorithms.js` (`LearningTransition`، `Sm2Algorithm`، `FsrsAlgorithm` و `DifficultyCalculator`).
- **اصلاح `web/js/core/reviewEngine.js`:**
  - ارتقای `buildQuizQuestion` با پارامتر اختیاری `buildOptions` تا علاوه بر پاسخ اول، **همه معادل‌های `answerList` و `extraValidAnswers`** در امتیازدهی و حذف گزینه‌های انحرافی بررسی شوند و هیچ معادل معتبری به‌عنوان گزینه غلط نمایش داده نشود.

### ۲.۳. اندروید (Room `v17 -> v18` + `BilingualReviewEngine.kt` + `ReviewRepository.kt`)

- **موجودیت و DAO جدید:**
  - `UserCardStateEntity.kt` و `UserCardStateDao.kt` (هم‌تراز کامل با `022_user_card_state_v5.sql`؛ بدون ستون‌های منسوخ).
- **ارتقای `YadinDatabase.kt` (`version = 18`):**
  - افزودن `MIGRATION_17_18` برای ایجاد `user_card_state` و ۳ ایندکس دقیق مطابق خروجی KSP (`YadinDatabase_Impl.java`) همراه با بازپرکردن تنبل فقط برای کارت‌های تمرین‌شده/تغییریافته.
- **موتور مرور دوزبانه خالص `BilingualReviewEngine.kt`:**
  - هم‌قرارداد با وب و آزمون‌های پذیرش بخش ۵٫۲: پرسش معکوس بر پایه شناسه فارسی، حذف فرامرحله‌ای گزینه‌های انحرافی، بازگشت به فلش‌کارت در `< 3` گزینه، ارزیابی گزینه A، جداسازی دامنه شخصی و به‌روزرسانی تنبل `UserCardStateEntity` با معیار زمان و `deviceId`.
- **نگهداری دوگانه در `ReviewRepository.kt`:**
  - افزودن نوشتن تنبل `user_card_state` در داخل تراکنش ثبت پاسخ (سازگار با تست‌هایی که `database = null` دارند).

---

## ۳. نتایج راستی‌آزمایی و آزمون‌ها

| مجموعه آزمون | دستور | نتیجه |
| --- | --- | --- |
| آزمون‌های پایتون + SQLite | `python3 -m unittest discover -s tests -v` | **موفق (`34/34`, `3.385s`)** — شامل ۱۳ پذیرش v5، ۴ آزمون گام ۲ و ۵ آزمون جدید گام ۳ (`test_v5_step3_review.py`) |
| آزمون‌های دامنه و مرور دوزبانه وب | `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs` | **موفق (`55/55`, `520.3ms`)** — شامل ۵۰ آزمون قبلی و ۵ آزمون جدید مرور دوزبانه و `buildQuizQuestion` |
| آزمون‌های اندروید + کامپایل Room v18 | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **موفق (`189/189` در ۲۵ مجموعه، `0` خطا، `0` ردشده)** — شامل `BilingualReviewEngineTest` و `MigrationTest` (`MIGRATION_17_18`) |
| آزمون زنده PHP (`tests/run.php`) | — | **اجرا نشد (محدودیت محیط):** دستور `php` روی کانتینر موجود نیست؛ اعتبار مهاجرت `022` و `SyncService.php` از طریق SQLite و بازبینی ایستا بررسی شد. |

### انطباق اسکیمای Room v18

ستون‌ها، کلید خارجی `ON DELETE CASCADE` و هر ۳ ایندکس `user_card_state` در `MIGRATION_17_18` دقیقاً با خروجی تولیدشده `YadinDatabase_Impl.java` تطابق کامل دارند:
- `index_user_card_state_conceptId_direction` (UNIQUE)
- `index_user_card_state_direction_deletedAt_stage_nextReviewDay`
- `index_user_card_state_rev`

---

## ۴. ضمانت بازگشت‌پذیری و گام بعدی

- تمام جدول‌های قدیمی سرور (`user_learning_states`، `user_difficulty_states`، `contents`) و اندروید (`learning_states`، `difficulty_states`، `contents`) دست‌نخورده حفظ شده‌اند.
- هیچ ردیف پیش‌فرضی برای کارت‌های تمرین‌نشده در `user_card_state` ساخته نمی‌شود.
- گام بعدی: **گام ۴ (انتقال آزمایشی و مقایسه سایه‌ای)** — تنها پس از تأیید صریح کاربر آغاز خواهد شد.
<!-- SOURCE_END: V5_STEP3_REVIEW_REPORT.md -->


---

<a id="src-v5-step4-shadow-report"></a>
## سند 13: `V5_STEP4_SHADOW_REPORT.md` — گزارش گام ۴ — انتقال آزمایشی، مقایسه سایه‌ای و آزمون بازگشت

- **نام فایل اصلی:** `docs/V5_STEP4_SHADOW_REPORT.md`
- **تعداد خطوط:** `89` · **اندازه:** `8003` بایت · **SHA-256:** `33c637db334bd5a235d66cc7e169f8bff70ef8a76239f1ccfc64da974dcc7f8d`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STEP4_SHADOW_REPORT.md sha256=33c637db334bd5a235d66cc7e169f8bff70ef8a76239f1ccfc64da974dcc7f8d bytes=8003 -->
# گزارش گام ۴ معماری نسخه ۵ — انتقال آزمایشی، مقایسه سایه‌ای و آزمون بازگشت

تاریخ: `2026-12-20`
مرجع: `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی — بخش ۴، بخش ۵ و ۵٫۱)
ابزار اجرا: `scripts/run_v5_step4_shadow_trial.py`
خروجی خام عددی: `docs/V5_STEP4_SHADOW_METRICS.json`

---

## ۱. مقایسه سایه‌ای تعداد سؤال‌ها (بذر واقعی نسخه `144` / `rev_gender_format_020`)

| شاخص | مسیر قدیمی | مسیر جدید نسخه ۵ | تفاوت / توضیح |
| --- | ---: | ---: | --- |
| سؤال‌های جهت عادی (`NORMAL`: `ES -> FA`) | `13,457` | `13,457` | برابر (`0` تغییر) |
| سؤال‌های جهت معکوس (`REVERSE`: `FA -> ES`) | `13,457` (مبتنی بر کارت `es`) | **`25,037`** (مدخل `fa` یکتا) | `+11,580` مدخل مستقل فارسی پس از حذف `4,146` تکرار دقیق از `29,183` ردیف خام فارسی |
| مدخل‌های فارسی مشترک بین `>= 2` واژه اسپانیایی | `0` (جداشده در چند کارت) | **`2,866`** | بیشترین تعداد معادل `es` برای یک مدخل فارسی: **`14`** (`فوق‌العاده`) |
| ردیف‌های فارسی ترکیبی (دارای جداکننده) | در کارت‌های قدیمی | **`487`** | بدون شکافتن خودکار؛ علامت‌گذاری‌شده برای بازبینی |

نمونه بیشترین اشتراک معادل‌ها در بذر `144`:
- `فوق‌العاده`: `14` معادل اسپانیایی
- `شما بودید`: `10` معادل اسپانیایی
- `عالی`: `10` معادل اسپانیایی
- `نشان دادن`: `10` معادل اسپانیایی
- `آرام کردن`: `8` معادل اسپانیایی

---

## ۲. حجم داده، ردیف‌های وضعیت و کارایی کوئری (SQLite واقعی)

| شاخص | مسیر قدیمی | مسیر دوگانه نسخه ۵ (شامل جداول قدیمی برای بازگشت) |
| --- | ---: | ---: |
| حجم فایل SQLite (داده + ایندکس) | `32,362,496` بایت (`30.86 MB`) | `64,024,576` بایت (`61.06 MB`، **`+97.84%`**) |
| ردیف‌های پیش‌ساخته `learning_states` | `26,914` | `26,914` (حفظ‌شده تا گام ۵) |
| ردیف‌های پیش‌ساخته `difficulty_states` | `26,914` | `26,914` (حفظ‌شده تا گام ۵) |
| ردیف‌های تنبل `user_card_state` روی بذر دست‌نخورده | — | **`0`** (بدون پیش‌ساخت بیهوده) |
| زمان اجرای مهاجرت کامل (گذر اول / گذر دوم تکرارپذیر) | — | **`2,040.42 ms`** / **`1,413.07 ms`** |

> مطابق بخش ۰ معماری نسخه ۵، افزایش موقت حجم در دوره گذار دوگانه (به‌دلیل نگه‌داشتن کامل `contents`، `learning_states`، `difficulty_states` و `catalog_migration_audit` جهت بازگشت امن) معیار رد طرح نیست.

### بنچمارک زمان پاسخ کوئری (۲۰۰ واکشی روی SQLite نسخه `144`)

| کوئری | میانگین (`ms`) | صدک ۹۵ (`p95 ms`) |
| --- | ---: | ---: |
| واکشی جهت عادی قدیمی (`contents`) | `0.0268` | `0.0477` |
| واکشی جهت عادی نسخه ۵ (`translations`) | `0.0456` | `0.0767` |
| واکشی جهت معکوس نسخه ۵ (`fa -> es`) | **`0.0315`** | **`0.0619`** |
| بررسی حذف فرامرحله‌ای گزینه‌های انحرافی | **`0.0285`** | **`0.0643`** |

تمامی کوئری‌های دوجهته زیر `0.08 ms` در صدک ۹۵ اجرا می‌شوند.

---

## ۳. آزمون وقفه در میانه مهاجرت، بازگشت (Rollback) و تکرارپذیری

1. **شبیه‌سازی قطع ناگهانی (Crash Drill):** خطای مصنوعی پس از پردازش `1,000` ردیف فارسی در میانه تراکنش ایجاد شد.
   - نتیجه: `midMigrationCrashRolledBackCleanly = true` — جدول `translations` اصلاً ایجاد نشد، هیچ ردیف ناقصی باقی نماند و هر `13,457` مفهوم اولیه دست‌نخورده ماندند.
2. **تکرارپذیری (Idempotency):** اجرای کامل دو بارهٔ مهاجرت نتیجه دقیقاً برابر داد (`idempotentExactMatch = true`):
   - `13,457` مفهوم `es`، `25,037` مفهوم `fa`، `29,183` پیوند `translations`، `29,183` ردیف `catalog_migration_audit`، `0` ردیف `user_card_state` روی بذر دست‌نخورده، `42,640` ردیف `contents` قدیمی حفظ‌شده.
3. **روابط متقارن:** تمام `43` رابطه معکوس استاندارد شدند (`remainingReversedSymmetricRelations = 0`).

---

## ۴. تطبیق مهاجرت پیشرفت کاربر، آمار و سهمیه (شبیه‌سازی بخش ۵٫۱)

| دسته نگاشت | رفتار و نتیجه آزمون |
| --- | --- |
| **یک‌به‌یک قطعی (`1 -> 1`)** | `0` انحراف؛ تمام پارامترهای زمان‌بندی و دشواری بدون تغییر منتقل می‌شوند. |
| **چندبه‌یک (`N -> 1`، مانند `خانه` از `casa` و `hogar`)** | قاعده محافظه‌کارانه آزمایشی: انتخاب پایین‌ترین سطح لایتنر (`WEEKLY`) و زودترین سررسید معتبر (`2026-12-22`) **بدون ترکیب عددی پارامترهای FSRS/SM-2**؛ با وضعیت `AMBIGUOUS_REQUIRES_APPROVAL_BEFORE_REAL_USERS` علامت‌گذاری می‌شود. |
| **یک‌به‌چند ترکیبی (`1 -> N`، مانند `خانه، منزل` بدون شاهد)** | ثبت به‌عنوان مبهم (`AMBIGUOUS_LOGGED_NO_REPLICATION`) با `0` موفقیت ساختگی و `0` تغییر سهمیه. |
| **تلاش آفلاین تکراری و خارج از ترتیب** | از ۳ تلاش ورودی (یک تکرار `a1` و یک تلاش قدیمی‌تر `a2` از دستگاه دوم)، `1` تکرار رد شد، `total_reviews = 2`، `total_correct = 1`، `lapses = 1`، `quota_used = 2` و سطح زمان‌بندی برنده (`WEEKLY` از تلاش جدیدتر) حفظ شد. |

---

## ۵. نتایج آزمون‌های خودکار

| مجموعه آزمون | دستور | نتیجه |
| --- | --- | --- |
| اجرای اسکریپت انتقال آزمایشی | `python3 scripts/run_v5_step4_shadow_trial.py` | **موفق (`exit 0`)** — تولید `docs/V5_STEP4_SHADOW_METRICS.json` |
| آزمون‌های پایتون (شامل `test_v5_step4_shadow.py`) | `python3 -m unittest discover -s tests -v` | **موفق (`35/35`)** |
| آزمون‌های وب و اندروید | از گام ۳ بدون تغییر کد اجرایی | **وب `55/55`، اندروید `189/189`** |
| اجرای زنده روی MariaDB / `tests/run.php` | — | **اجرا نشد (محدودیت محیط):** `php` و سرور MariaDB زنده در این کانتینر وجود ندارند؛ گزارش واقعی داده‌های کاربران پس از استقرار کوئری‌های فقط‌خواندنی گام ۱ روی MariaDB تکمیل شود. |

---

## ۶. موارد باز پیش از گام ۵ (تعویض مسیر)

1. تأیید قاعده نهایی برای انتقال رکوردهای واقعی `N -> 1` کاربران زنده (پیشنهاد آزمایشی: پایین‌ترین سطح + زودترین سررسید بدون ترکیب پارامترهای FSRS/SM-2، پس از بررسی خروجی کوئری‌های MariaDB زنده).
2. تأیید سیاست زمان‌بندی حذف جداول قدیمی و دوره پایش (rollback window) پس از فعال‌سازی هماهنگ.
3. تا دریافت تأیید صریح کاربر، هیچ تغییری در مسیر پیش‌فرض زنده (گام ۵) اعمال نمی‌شود.
<!-- SOURCE_END: V5_STEP4_SHADOW_REPORT.md -->


---

<a id="src-v5-multilingual-stage1-report"></a>
## سند 14: `V5_MULTILINGUAL_STAGE1_REPORT.md` — گزارش مرحله ۱ چندزبانه — ممیزی قابلیت‌های فارسی و آزمون‌های خط مبنا

- **نام فایل اصلی:** `docs/V5_MULTILINGUAL_STAGE1_REPORT.md`
- **تعداد خطوط:** `163` · **اندازه:** `35351` بایت · **SHA-256:** `a5c1761a0a54c10ce0152406c5a505a8c5739b949dbd2ca4e2d10fdb2fd4a7e2`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_MULTILINGUAL_STAGE1_REPORT.md sha256=a5c1761a0a54c10ce0152406c5a505a8c5739b949dbd2ca4e2d10fdb2fd4a7e2 bytes=35351 -->
# گزارش مرحله ۱: ممیزی معماری چندزبانه، هم‌ترازی قابلیت‌های فارسی و نتایج آزمون‌های خط مبنا

- **تاریخ:** `2026-12-21` (`۱ دی ۱۴۰۵` / `2026-12-21`)
- **مبنای کد:** کامیت `ee3a706bf072c7bb8c33dd48c556c63a1574dc01`
- **مرجع معماری:** `docs/MULTILINGUAL_LEARNING_AUDIT.md`
- **وضعیت:** **مرحله ۱ از ۵ تکمیل شد — توقف پیش از مرحله ۲ برای بازبینی مشترک مهاجرت و آشتی داده‌ها**
- **دامنه فعلی:** تکمیل مستقل و متقارن **فارسی (`fa`)** و **اسپانیایی (`es`)** در هر دو جهت (`es -> fa` و `fa -> es`)؛ موتور و قراردادها با ورودی صریح `(promptLanguage, targetLanguage)` طراحی می‌شوند تا افزودن زبان سوم در آینده بدون کپی‌کردن موتور انجام شود.

---

## ۱. نتایج واقعی آزمون‌های خط مبنا و تست‌های قرمز مرحله ۱

پیش از هر تغییر در کد تولیدی (`web/`، `src/`، `android-reference/`، `database/`)، هم آزمون‌های موجود مخزن و هم مجموعه آزمون‌های جدید پذیرش و اولویت اجرا شدند:

### ۱٫۱ آزمون‌های موجود مخزن (خط مبنای سبز)

| مجموعه آزمون | دستور دقیق | نتیجه واقعی |
|---|---|---|
| دامنه و مرور دوزبانه وب (`Node.js`) | `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs` | **`62` موفق، `0` شکست** (`100%` سبز) |
| اسکریپت‌ها و پذیرش مرحله‌ای پایتون (`unittest`) | `python3 -m unittest tests/test_classification.py tests/test_confusables.py tests/test_sync_live_seed.py tests/test_v5_acceptance.py tests/test_v5_step2_catalog.py tests/test_v5_step3_review.py tests/test_v5_step4_shadow.py tests/test_v5_step5_cutover.py -v` | **`43` اجرا: `42` موفق، `1` رد مشروط (`skip`)** (مورد `test_live_seed_rev144_sqlite_backfill_and_idempotency` به‌دلیل نبود فایل git-ignored `vocabulary_seed.json`) |

### ۱٫۲ آزمون‌های قرمز پذیرش، اولویت و ممیزی معماری (نوشته‌شده در مرحله ۱)

| مجموعه جدید | دستور دقیق | نتیجه واقعی | جمع‌بندی علت شکست‌ها |
|---|---|---|---|
| پذیرش حداقلی و ۷ سناریوی اولویت وب (`tests/multilingual-priority-and-acceptance.test.mjs`) | `node --test tests/multilingual-priority-and-acceptance.test.mjs` | **`17` آزمون: `5` موفق، `12` شکست** | ۵ مورد سبز: `Minimal 4` (استقلال دو جهت)، `Minimal 5` (یکتایی `attemptId` آفلاین)، `Minimal 7` (سقف سهمیه و `DAILY_QUOTA_REACHED`)، `Minimal 8` (جداسازی دامنه هم‌نویسه شخصی) و `Priority 5 & 6` (نکشیدن کارت فردا به امروز). ۱۲ شکست عینی در بخش ۱٫۳ تشریح شده‌اند (`Priority 4` در نبود باکت ۲ گاهی صرفاً به‌طور تصادفی در رتبه اول می‌افتد). |
| ممیزی قراردادهای P0/P1 سرور، SQL و اندروید (`tests/test_multilingual_audit.py`) | `python3 -m unittest tests/test_multilingual_audit.py -v` | **`6` آزمون: `1` موفق، `5` شکست** | ۱ مورد سبز: `test_022_reverse_reconciliation_conservation_contract` (پایش قانون بقا در آشتی آزمایشی `022`). ۵ شکست عینی روی کلید `022`، `SyncService.php`، `NOW()`، فیلتر `'es'` و باگ‌های اندروید ثبت شده‌اند. |

### ۱٫۳ فهرست دقیق شکست‌های ثبت‌شده در مرحله ۱ (شواهد عینی پیش از اصلاح)

#### الف) ۱۲ شکست `tests/multilingual-priority-and-acceptance.test.mjs`
1. **Minimal Acceptance 1 & 2 (`null !== 4`):** تابع `buildBilingualCatalogIndex` در `web/js/domain/bilingualReview.js` (خط `94`) مقدار `priorityStage` مدخل فارسی را صریحاً `null` می‌کند و انتخابگر نیز آن را از کمینه مرحله اسپانیایی (`1`) می‌گیرد، به‌جای حفظ مرحله مستقل فارسی (`4`).
2. **Minimal Acceptance 3 (`null !== 4`):** به‌علت همان حذف `faNode.priorityStage` در `buildBilingualCatalogIndex` (تبدیل به `null`)، ثبات پروفایل مستقل فارسی پس از تغییر ترجمه اسپانیایی نقض می‌شود.
3. **Minimal Acceptance 6 (`0 !== 1`):** `buildReverseFaPromptPool` در `web/js/domain/bilingualReview.js` فیلدهای `grammarRole`، `isNegative` و آرایه کامل `categoryIds` را به آیتم‌های صف فارسی منتقل نمی‌کند؛ در حالی که `reviewEngine.js` (خطوط `971–991`) فیلتر کاربر را روی همین فیلدها اعمال می‌کند و نتیجه جلسه به‌اشتباه خالی می‌شود.
4. **P1 Web Quiz Contract:** در `web/js/core/reviewEngine.js` (خطوط `1235–1259`) و `web/js/domain/bilingualReview.js` (خطوط `330–448`)، نام فیلدها ناهماهنگ است (`rng` در برابر `shuffle`، `isFallbackFlashcard` در برابر `mode === 'FLASHCARD'`، `promptText/primaryAnswer` در برابر `prompt/answer`) و رشته تجمیعی `combinedAnswerDisplay` (شامل همه معانی معتبر برای نمایش پس از پاسخ/فلش‌کارت) ساخته و منتقل نمی‌شود.
5. **P1 Bilingual Catalog Empty Guard:** وقتی کاتالوگ در حالت `bilingual` خالی یا فاقد مدخل‌های فارسی است، `reviewEngine.js` به‌جای خطای صریح و ایمن، بی‌صدا به شناسه اسپانیایی (`concepts`) برمی‌گردد.
6. **Language-Pair Contract (`promptLanguage === targetLanguage`):** در ساخت سؤال، یکسان بودن زبان سؤال و پاسخ رد نمی‌شود.
7. **Dashboard Stats Shared Selector (`8 !== 6`):** `computeDashboardStats` در جهت `REVERSE` به جای شمارش مدخل‌های یکتای فارسی (`6`) از `allConcepts` (`8` مدخل اسپانیایی) می‌شمارد (همین واگرایی در `reviewViews.js` و `views.js` وجود دارد).
8. **Priority Acceptance 1 (`Expected opposite-practiced card, got fa-new-*`):** در `prioritizeReviewPool`، کارت‌های `fa-rel-*` با سابقه جهت مقابل (حتی با مرحله `12`) به‌دلیل تفاوت کلید `fa` با `es` در `learningMap` و تقسیم `70/30` پیش از ناآشناهای مرحله `1` (`fa-new-*`) قرار نمی‌گیرند.
9. **Priority Acceptance 2 (`expected fa-rel-0..4, got fa-new-*`):** در وجود ۵ سررسید ضروری در باکت ۱ و بیش از ۱۵ مرتبط جهت مقابل در باکت ۲، تقسیم فعلی کارت‌های تازه مرحله `1` را جلوتر از سررسیدهای باکت ۱ می‌اندازد.
10. **Priority Acceptance 3:** در حضور ۵ سررسید + ۷ مرتبط با جهت مقابل + بقیه ناآشنا، `7` خانه میانی صف از باکت ۲ (مرتبط با جهت مقابل) پر نمی‌شوند.
11. **Priority Acceptance 4 (`expected: 'fa-khane'`):** پاسخ **غلط** ثبت‌شده روی `es-vivienda` در جهت `NORMAL` به‌طور قطعی مدخل `fa-khane` را وارد باکت ۲ نمی‌کند و در صورت قرار نگرفتن تصادفی در رتبه صفر، کارت تمرین‌نشده دیگری جلوتر می‌آید.
12. **Priority Acceptance 7:** تمرین `fa -> es` (`fa-khane`) در مسیر مقابل `es -> fa` (`NORMAL`) باعث اولویت‌یافتن `es-casa`، `es-hogar` و `es-vivienda` در باکت ۲ نمی‌شود.

#### ب) ۵ شکست `tests/test_multilingual_audit.py`
1. **P0 کلید وضعیت کارت (`022`):** مهاجرت‌های موجود فقط کلید `UNIQUE(user_id, concept_id, direction)` را در `022` دارند و هنوز کلید `(user_id, prompt_entry_id, target_language)` ایجاد نشده است.
2. **P0 استنتاج زبان در همگام‌سازی:** `SyncService.php` در ۴ نقطه (خطوط `1337`، `1436`، `1533`، `1599–1606`) مقصد را با `$direction === 'REVERSE' ? 'es' : 'fa'` استنتاج می‌کند.
3. **P1 فیلتر تک‌زبان `es` در سرور:** `VocabularyQueryService.php` (خطوط `30`، `148`، `237`) و `PersonalVocabularyService.php` (خطوط `142`، `274`) روی `language_code = 'es'` قفل هستند.
4. **P1 زمان محلی MariaDB به‌جای UTC:** `StorageDiagnosticsService.php` (خط `77`) و `DatabaseMaintenanceService.php` (خطوط `51` و `53`) از `NOW()` به‌جای `UTC_TIMESTAMP()` استفاده می‌کنند.
5. **P1 باگ‌های اندروید:** `BilingualReviewEngine.kt` در `REVERSE` مرحله را از `target.priorityStage` (اسپانیایی) می‌گیرد؛ `LearningEligibilityQueryBuilder.kt` (خط `131`) روی `'es'` فیلتر می‌کند؛ `ReviewRepository.createFilteredSession` صف یکتای `loadDeduplicatedReversePromptQueue` را صدا نمی‌زند؛ و `LibraryScreen.kt` (`WordItemCard`) در جهت `REVERSE` پرچم را جابه‌جا می‌کند اما همچنان `word.sourceContent.text` (اسپانیایی) را کنار پرچم ایران چاپ می‌کند.

### ۱٫۴ محدودیت‌های شفاف محیط اجرا
- **`php` CLI:** در کانتینر فعلی نصب نیست (`php tests/run.php` در CI گیتهاب یا سرور دارای PHP اجرا خواهد شد).
- **اندروید Gradle:** کانتینر فاقد کش آفلاین پلاگین `AGP 8.5.2` است و `android-reference/app/build.gradle.kts` هنگام نبود `vocabulary_seed.json` تلاش می‌کند اسکریپت `sync_live_seed.py` را از شبکه اجرا کند؛ لذا بیلد و اجرای `:app:testDebugUnitTest` در کانتینر متوقف شد و پس از همسان‌سازی مرحله ۴ در CI / محیط دارای کش و شبکه اجرا و گزارش می‌شود.

---

## ۲. فهرست کامل قابلیت‌های آموزشی اسپانیایی و ماتریس هم‌ترازی عملکردی فارسی

تمام قابلیت‌های موجود برای مدخل‌های اسپانیایی استخراج و وضعیت متناظر برای استقلال کامل فارسی بررسی شده است تا هیچ قابلیتی در معماری چندزبانه از قلم نیفتد:

| # | حوزه قابلیت آموزشی | وضعیت فعلی در اسپانیایی (`es`) | وضعیت فعلی در فارسی (`fa`) | الزام و طراحی هم‌ترازی فارسی (مراحل ۲ تا ۴) |
|---|---|---|---|---|
| **۱** | پاک‌سازی نگارشی و نرمال‌سازی | `TextUtilities` / `cleanSpanishText`: یکسان‌سازی فاصله‌ها، حفظ حروف با اکسان (`á,é,í,ó,ú,ü,ñ`)، اصلاح `¡...!` و `¿...?`، ایزوله‌سازی `LTR` | `cleanCatalogText` / `normalizePersianTranslation`: تبدیل `ي/ى/ك -> ی/ک`، حذف `ZWSP`، نقطه انتهایی غیرضروری، ایزوله‌سازی `RTL` | حفظ متن دقیق (`full_text`)؛ نگه‌داشتن کلید نرمال‌سازی (`ي/ک/فاصله/ZWNJ`) صرفاً برای جست‌وجو و کشف نامزد ابهام؛ تنظیمات خوانش/تایپوگرافی زبان‌محور |
| **۲** | تحلیل ساخت‌واژی و پالایش تکراری‌ها | `spanishMorphology.js` و `vocabularyAudit.js`: تشخیص مفرد/جمع (`-s/-es/-ces`)، جفت‌های مذکر/مؤنث (`/`) با لیست محافظتی جفت‌های غلط (`libro/libra`)، نادیده‌گرفتن حروف تعریف (`el/la/los/las`) در کلید تکراری | فقط تطابق دقیق یا ۵ جفت ZWNJ (`V5_STEP2_AMBIGUITY_AUDIT.json`)؛ فاقد تحلیلگر ساخت‌واژی مستقل فارسی | ایجاد تحلیلگر مستقل فارسی (`persianMorphology`): تشخیص پیشوند/پسوند نیم‌فاصله (`می‌/نمی‌/‌ها/تر/ترین`)، کسره اضافه/هٔ غیرملفوظ (`خانهٔ/خانه`)، جمع `‌ها/ان`/مکسر، افعال مرکب سبک («کار کردن/انجام دادن»)، گزارش جداگانه `487` مورد مرکب و `5` جفت ZWNJ بدون ادغام خودکار غلط |
| **۳** | برنامه آموزشی ۲۰ مرحله‌ای (`priority_stage`) | `stageClassifier.js` / `StageClassifier.kt` / `classify_20_stages.py`؛ مراحل ۱ تا ۲۰ مبتنی بر صرف فعل، وجه التزامی، ساختار جمله و واژگان پایه A1→C2؛ ستون `concepts.priority_stage` برای کل ۱۳٬۴۵۷ مدخل | `021` مقدار `priority_stage = NULL` می‌گذارد و `bilingualReview.js` آن را به `null` بازمی‌نشاند و از کمینه مرحله `es` می‌گیرد | پیاده‌سازی طبقه‌بند مستقل ۲۰ مرحله‌ای فارسی (`PersianStageClassifier` در وب/پایتون/اندروید) + حالت صریح `UNCLASSIFIED` («طبقه‌بندی‌نشده»)؛ استخراج از پیکره بسامد فارسی و ویژگی‌های زبانی خود فارسی (بخش ۳ همین گزارش) |
| **۴** | ممیزی سختی پایه و کالیبراسیون | `vocabularyDifficultyAudit.js` و تصمیم‌های `D62–D69`: `EASY/MEDIUM/HARD/VERY_HARD` بر پایه دوستان دروغین، هم‌آواهای نزدیک، واژگان فنی DGT/پزشکی، وجه التزامی/شرطی، طول جمله و وام‌واژه‌ها | `021` همه مدخل‌های فارسی ساخته‌شده را به‌طور پیش‌فرض `EASY` ثبت می‌کند | طراحی قواعد ممیزی سختی فارسی (`D-FA`): ثبت ادبی/رسمی در برابر محاوره، عربی/وام‌واژه‌های رسمی کم‌کاربرد، افعال مرکب کنایی و نیمه‌شفاف، اضافه‌های تودرتو، هم‌نگاره‌های بدون اعراب و اصطلاحات/ضرب‌المثل‌ها همراه با جدول کالیبراسیون دستی و منع بازنویسی موارد ویرایش‌شده |
| **۵** | اعتبارسنجی ورودی و تریاژ ورود دسته‌ای | `fieldValidation.js` و `FieldValidationEngine.kt`: کنترل طول، جداکننده‌های مشکوک، تعارض تکراری و `ImportReviewItem` | ورودی دسته‌ای همواره فرض می‌کند ستون اول اسپانیایی و ستون دوم فارسی است | افزودن پارامتر `(promptLanguage, targetLanguage)` به پارسر، اعتبارسنج و جدول تریاژ؛ امکان ورود و ویرایش گروهی مدخل‌های هر دو زبان با انتخابگر صریح زبان |
| **۶** | فراداده ساختاری و معنایی مدخل | `entryType`، `grammarRole`، `isNegative`، `categoryId` + `categoryIds` چندگانه، `note`، `pronunciation` روی هر مدخل `es` | در `021` `primary_category_id` فارسی `NULL` بود و در `bilingualReview.js` `grammarRole`، `isNegative` و `categoryIds` به صف `REVERSE` منتقل نمی‌شدند | تکمیل دسته‌های چندگانه (`concept_categories`)، `entryType`، `grammarRole` و `isNegative` به‌صورت مستقل روی مدخل `fa`، انتقال کامل فیلدها به صف وب/اندروید و نگهداری یادداشت زوجی در `translations.note` |
| **۷** | روابط واژگانی و مرور مرتبط | `concept_relations` (`SYNONYM`، `ANTONYM`، `CONTRAST`، `RELATED_TO`، `DERIVED_FROM`، `INFLECTED_FORM`، `NEGATIVE_FORM`، `EXAMPLE_OF`، `USED_IN`)، `learningGroups.js` و `relatedReview.js` | زیرساخت گراف `concept_relations` روی `concepts.id` وجود دارد ولی تولید روابط فارسی (هم‌نگاره، متضاد، اشتباه‌برانگیز، صرفی) انجام نشده و `learningGroups` روی `es` متمرکز است | نگه‌داشتن کل گراف روی `concepts.id` فارغ از زبان؛ پیاده‌سازی پیشنهادگر روابط اشتباه‌برانگیز/صرفی فارسی، و الزام عدم ایجاد خودکار `SYNONYM` از هم‌پوشانی `translations` |
| **۸** | گزینه‌سازی آزمون و امتیازدهی تشابه | `QuizDistractorScorer` در وب و اندروید اکنون برای پاسخ `fa` امتیاز شباهت املایی/دسته/نوع و حذف همه معادل‌های `fa` را دارد | در `fa -> es` پاسخ هدف `es` است؛ تمام معادل‌های معتبر با ویرگول فارسی (`، `) در متن گزینه درست نمایش داده می‌شوند و هیچ‌یک به‌عنوان گزینه انحرافی نمی‌آیند | حذف کامل مجموعه معادل‌های مجاز از گزینه‌های انحرافی در تمام مراحل (`StageFilter`-independent)، حذف حرف تعریف هنگام تشخیص تکرار نمایشی، تبدیل به فلش‌کارت در `< 3` گزینه سالم، و نمایش همه معادل‌های معتبر در گزینه درست (هم‌راستا با جهت عادی) همراه با حفظ `optionId` و بررسی کامل متن ترکیبی هنگام ارزیابی پاسخ |
| **۹** | زمان‌بندی، پیشرفت، آمار، کتابخانه و همگام‌سازی | `FSRS`/`SM-2`/`YADIN`، `DifficultyCalculator`، `userStage` ۷۰/۳۰، قفل هم‌روز، تمرکز، سهمیه، ۲۰ مدال، داشبورد و کتابخانه روی `es` | کتابخانه، شمارشگر داشبورد/پیش‌نمایش و کلید `user_card_state` تا `022` به `es` و `NORMAL/REVERSE` قفل بودند (`WordItemCard` باگ پرچم/متن داشت) | کلید یکتای `(user_id, prompt_entry_id, target_language)`، پیشرفت و `userStage` و مدال‌های مستقل به تفکیک مسیر، سهمیه روزانه مشترک در سطح حساب، کتابخانه یک‌پارچه برای هر زبان سؤال، و انتخابگر مشترک بین داشبورد/تنظیمات/شروع جلسه |

---

## ۳. طراحی الگوریتم مستقل طبقه‌بندی، سختی، دسته‌بندی و پالایش فارسی

برای جلوگیری از وابستگی آموزشی فارسی به مرحله یا ترتیب مدخل‌های اسپانیایی (مطابق بند ۴۲ `docs/MULTILINGUAL_LEARNING_AUDIT.md`):

### ۳٫۱ منابع و مراحل پیشنهادی ۲۰‌گانه فارسی (`PersianStageClassifier`)
1. **منبع بسامد و دامنه زبانی:** استفاده از فهرست بسامد واژگان فارسی معیار روزمره (پیکره گفتاری و نوشتاری عمومی) و طبقه‌بندی دستوری مشخص در فارسی (ضمیر، فعل پایه/مصدر، فعل مرکب، قید زمان/مکان، کسره اضافه، وجه التزامی و شرطی، اصطلاح و ضرب‌المثل):
   - **مراحل ۱ تا ۶ (بقا و مکالمه پایه):** واژگان تک‌واژه‌ای پربسامد نیازهای فوری، ضمایر، اعداد و رنگ‌های اصلی، مصدرهای ساده پایه (`بودن، داشتن، رفتن، آمدن، خوردن، خواستن، توانستن`)، فعل‌های مرکب پرکاربرد روزمره با جزء اسم/صفت شفاف (`کار کردن، یاد گرفتن، کمک کردن، غذا خوردن`) و جملات کوتاه بقا بدون کسره‌های تودرتو یا قیدهای ادبی.
   - **مراحل ۷ تا ۱۲ (ساختارهای متوسط، زمان‌ها و پیوندهای مکالمه‌ای):** افعال مرکب رایج دو یا سه جزئی، ساختارهای التزامی پرکاربرد روزمره (`می‌خواهم بروم، باید بمانم`)، قیدهای ربط و زمان، جملات کوتاه توصیفی/مکالمه‌ای و صفت‌های کاربردی سطح متوسط.
   - **مراحل ۱۳ تا ۱۶ (ساختارهای پیشرفته، ثبت رسمی و هم‌آیی‌ها):** عبارت‌های رسمی و اداری/سفری، هم‌آیی‌های فعلی نیمه‌شفاف (`در نظر گرفتن، به دست آوردن، کنار آمدن`)، ساختارهای شرطی و موصولی چندبندی و واژگان تخصصی رایج (سلامت، حقوقی/قراردادی روزمره، خودرو).
   - **مراحل ۱۷ تا ۲۰ (اصطلاحات کنایی، ثبت ادبی و ضرب‌المثل‌ها):** اصطلاحات کنایی و غیرشفاف (`دست به دست دادن، به آب و آتش زدن`)، وام‌واژه‌های رسمی و ادبی کم‌کاربرد، واژگان فنی تخصصی و ضرب‌المثل‌ها/جملات چندبندی طولانی.
2. **صراحت در نبود شواهد (`UNCLASSIFIED`):** اگر منبع بسامد و نشانگر زبانی برای یک مدخل فارسی کافی نباشد یا مدخل جدید تازه ساخته شده باشد، مقدار `priority_stage = NULL` با وضعیت نمایشی صریح **«طبقه‌بندی‌نشده» (`UNCLASSIFIED`)** حفظ می‌شود و کاربر می‌تواند آن را در کتابخانه و فیلتر مرحله ببیند. هیچ مدخلی به‌صورت خودکار با کپی مرحله اسپانیایی یا شماره سطر CSV طبقه‌بندی نمی‌شود.
3. **حفظ داده ویرایش‌شده انسانی:** هر مدخل دارای پرچم یا وضعیت `profile_verified` / `curation_status = 'VERIFIED'` (یا ثبت تغییر دستی مدیر) در اجراهای بعدی اسکریپت‌های طبقه‌بندی یا همگام‌سازی بذر هرگز به‌صورت خودکار بازنویسی نمی‌شود.

### ۳٫۲ سختی پایه فارسی (`HARDNESS` / `default_difficulty`)
قواعد محاسبه و کالیبراسیون سختی پایه فارسی مستقل از سختی اسپانیایی:
- **آسان (`EASY`):** واژگان و عبارت‌های پایه پربسامد محاوره/روزمره با معنای شفاف تک‌معنایی یا دو‌معنایی نزدیک، بدون ابهام خوانش.
- **متوسط (`MEDIUM`):** افعال مرکب کاربردی با حرف اضافه ثابت، صفات و اسم‌های عام چندکاربردی یا عبارات روزمره ۲ تا ۵ کلمه‌ای.
- **سخت (`HARD`):** واژگان رسمی/کتابی کم‌کاربرد در محاوره، هم‌نگاره‌های بدون اعراب که در خوانش یا تمایز معنا نیازمند بافت‌اند (مانند «شیر»، «مُهر/مِهر»)، اصطلاحات نیمه‌شفاف و واژگان تخصصی پزشکی/فنی/حقوقی.
- **خیلی سخت (`VERY_HARD`):** اصطلاحات کنایی غیرشفاف، ضرب‌المثل‌ها، واژگان ادبی/کهن یا تخصصی بسیار نادر و جملات طولانی چندبندی.
- نمونه‌ای از هر ۲۰ مرحله و ۴ سطح سختی پیش از انتشار کاتالوگ فارسی در گزارش مرحله ۲/۳ انسانی بازبینی و ثبت می‌شوند.

### ۳٫۳ دسته‌بندی و پالایش فارسی (مرحله ۲ و ۳)
- اختصاص `primary_category_id` و `concept_categories` مستقل به مدخل‌های فارسی به‌صورت ریشه‌ای (در استخراج از جفت‌های تمیز اولیه فقط در صورت نبود تعارض معنایی، و برای موارد چندمعنایی یا جدید با بررسی دسته‌بندی مستقل).
- حفظ جداگانه گزارش‌های `487` مورد مرکب (`WORD: 244, PHRASE: 130, SENTENCE: 113`) و `5` جفت `ZWNJ`؛ منع شکستن خودکار رشته‌هایی مانند «خانه، منزل» بدون شواهد متنی و کاربردی.

---

## ۴. الگوریتم مصوب اولویت مرور جهت مقابل (دو‌طرفه، بدون هم‌پوشانی)

این الگوریتم **فقط هنگام خواندن صف** در **هر دو جهت (`es -> fa` و `fa -> es`)** اجرا می‌شود و هیچ وضعیت یادگیری، دشواری، جعبه لایتنر یا زمان سررسیدی را به جهت مقابل منتقل نمی‌کند:

```text
ورودی: (user, promptLanguage, targetLanguage, catalogVersion, localDay, settings, userStage, filters)

گام ۱ (مجموعه مجاز مسیر جاری):
  همه prompt_entry_idهای فعالِ زبان promptLanguage که:
  - دسترسی مالکیت در دو سر و پیوند ترجمه برقرار است،
  - حداقل یک معادل فعال و مجاز در targetLanguage دارند،
  - تمام فیلترهای صریح کاربر (فیلتر دسته/نوع/نقش/منفی/سختی/مرحله/تمرکز)، قفل هم‌روز، سقف اشتراک و شرط سررسید (next_review_day <= localDay یا تمرین‌نشده) را پاس می‌کنند.
  (توجه: صرفاً پایین بودن userStage یا تازه بودن کارت در مسیر جاری، نامزد مجاز را پیش از گام ۲ حذف نمی‌کند.)

گام ۲ (استخراج نامزدهای دارای تمرین واقعی در جهت مقابل):
  از تلاش‌های واقعی ثبت‌شده کاربر (یعنی رویداد پاسخ صحیح یا غلط — نه صرفاً نمایش یا برگرداندن فلش‌کارت — یا وضعیت ردیابی‌شده دارای سابقه واقعی پاسخ در مسیر targetLanguage -> promptLanguage)، شناسه‌های target_entry_id را بخوان.
  از طریق پیوندهای مستقیم، فعال و مجاز translations به prompt_entry_id یکتا (بدون تکرار چند پیوند مانند casa و vivienda -> خانه) برس.

گام ۳ (سه باکت بدون هم‌پوشانی پیش از برش maxCards):
  باکت ۱ [سررسیدهای ضروری مسیر جاری]: همه کارت‌های دارای سابقه در مسیر جاری که طبق سیاست فعال (FSRS/SM2/YADIN) در localDay یا پیش‌تر سررسید و ضروری شده‌اند (به ترتیب الگوریتم فعال؛ اگر کارتی هم ضروری و هم مرتبط با جهت مقابل باشد، فقط در باکت ۱ می‌آید).
  باکت ۲ [نامزدهای مجاز باقی‌مانده دارای سابقه در جهت مقابل]: همه کاندیدهای گام ۱ که در باکت ۱ نیستند و در گام ۲ شناسایی شده‌اند — بدون سهم درصدی ثابت و مقدم بر نسبت پیش‌فرض جدید/مرور یا سهم ۷۰/۳۰.
  باکت ۳ [سایر کاندیدهای مجاز]: باقی کاندیدهای گام ۱ طبق سیاست استاندارد انتخاب و نسبت‌های مرحله/تازه/مرور.

گام ۴ (برش و چیدمان):
  تجمیع باکت ۱ + باکت ۲ + باکت ۳ → برش تا min(sessionLimit, remainingDailyQuota).
  در حالت تمرین آزاد (Free Practice Focus)، فقط قفل‌هایی که از قبل مجاز به نادیده‌گرفتن‌اند (هم‌روز/سررسید در فهرست تمرکز) کنار گذاشته می‌شوند و رتبه‌بندی جهت مقابل همچنان در همان دامنه مجاز اعمال می‌شود.
```

---

## ۵. بسته بازبینی مشترک پیش از ورود به مرحله ۲ (مهاجرت دیتابیس و آشتی سوابق `022`)

> **توقف الزامی مرحله ۱:** پیش از نوشتن مهاجرت جدید (`023+` روی سرور، ارتقای IndexedDB و Room `v19`)، جزئیات حساس زیر جهت **بازبینی و تأیید کاربر** ارائه می‌شود تا هیچ سابقه آموزشی کاربری دچار ریزش یا تکثیر ناخواسته نشود:

### ۵٫۱ ساختار پیشنهادی مهاجرت افزایشی (`023+` — بدون دست‌زدن به `021` و `022`)
1. حفظ کامل جداول و مهاجرت‌های اجراشده `021` و `022` (بدون تغییر Checksum در `schema_migrations`).
2. تکامل جدول `user_card_state`:
   - افزودن/استانداردسازی ستون `prompt_entry_id` (`BIGINT UNSIGNED NOT NULL` معادل `concepts.id` مدخل سؤال) و `prompt_language` (`VARCHAR(16) NOT NULL` مشتق از `concepts.language_code`) و `target_language` (`VARCHAR(16) NOT NULL` هم‌دامنه با `concepts.language_code` به‌جای فرض صرف دوحرفی دوحالته).
   - کلید یکتای جدید: **`UNIQUE (user_id, prompt_entry_id, target_language)`** به همراه **`UNIQUE (public_id)`** (حفظ `direction` فقط در نگاشت سازگاری کلاینت‌های قدیمی برای جفت `es`/`fa`).
   - حذف ردیف‌های صوری تمرین‌نشده که در حال حاضر در `022` کپی نشده‌اند و نگهداری `user_card_state_migration_audit` برای ردگیری هر ردیف مبهم یا فاقد مقصد.
3. تکامل `user_review_attempts` و `user_daily_stats` و کش‌های کلاینت:
   - ذخیره `prompt_language` و `target_language` (در کنار `direction` برای بازه گذار) و حفظ `attempt_id` یکتا برای جلوگیری از پردازش مجدد آفلاین.

### ۵٫۲ قوانین آشتی و طبقه‌بندی سوابق قدیمی `022` (به‌ویژه مسیر `REVERSE`)
هر ردیف موجود در `user_card_state` (و تاریخچه خام `user_review_history`/`user_review_attempts` روی کپی آزمایشی داده زنده) دقیقاً به **یک** دسته از ۴ دسته زیر می‌رود تا **مجموع خروجی همیشه دقیقاً برابر کل رکوردهای ورودی** باشد (`۰` حذف خاموش):

| دسته آشتی | شرط شناسایی در داده تاریخی | اقدام پیشنهادی روی نسخه آزمایشی | اثر روی داده‌های کاربر |
|---|---|---|---|
| **`MAPPED_EXACT`** | ردیف `NORMAL` با `concept_id` اسپانیایی معتبر، یا ردیف `REVERSE` که در تاریخچه تلاش‌های کاربر شناسه قطعی `fa` ثبت شده یا مدخل `es` دقیقاً یک پیوند فعال `fa` دارد | انتقال مستقیم کل وضعیت (`stage`, `next_review_day`, `difficulty`, `FSRS/SM-2`, شمارنده‌ها) به `(user_id, prompt_entry_id, target_language)` بدون بازنشانی سررسید | حفظ `100%` وضعیت واقعی و زمان مرور |
| **`MAPPED_CONSERVATIVE`** | چند کارت `es` قدیمی به یک مدخل یکتای `fa` می‌رسند (`N به ۱`) و شواهد تلاش‌ها یکتاست یا تداخل بین آن‌ها رخ داده | گزارش مقایسه هر دو روش در نسخه آزمایشی: (الف) بازپخش تلاش‌های یکتا به ترتیب زمانی روی `fa_id`، (ب) قاعده محافظه‌کارانه (`کمترین مرحله لایتنر` + `زودترین سررسید معتبر` بدون ترکیب عددی FSRS/SM-2) | بدون تکثیر، با گزارش کامل اختلاف آمار/سررسید پیش از تصمیم نهایی |
| **`AMBIGUOUS_COMPOUND`** | کارت قدیمی `REVERSE` روی یک `es` است که به چند مدخل `fa` مجزا (`۱ به چند` یا ردیف ترکیبی مثل «خانه، منزل») وصل شده و تاریخچه، معادل پاسخ‌داده‌شده را ثابت نمی‌کند | حفظ رکورد اصلی در جدول ممیزی (`migration_audit`) بدون تکثیر موفقیت/امتیاز به همه مدخل‌های فارسی و ثبت در صف بازبینی | جلوگیری قطعی از تسلط کاذب روی معانی یادگرفته‌نشده |
| **`UNRESOLVED`** | مدخل یا پیوند در بذر/پاک‌سازی حذف شده و هیچ پیوند فعال یا هدف متناظری وجود ندارد | حفظ وضعیت در جدول ممیزی برای ردیابی و پرهیز از حذف خاموش | صفرشدن سابقه گمشده در گزارش |

### ۵٫۳ روش بازگشت (Rollback) در مرحله ۲
- مهاجرت افزایشی ابتدا روی **کپی آزمایشی داده زنده** (نسخه پشتیبان MariaDB) اجرا و گزارش عددی `قبل / بعد` استخراج می‌شود.
- تا پایان تثبیت کاتالوگ و کنترل پایداری، جداول `user_learning_states`، `user_difficulty_states`، `contents` و نسخه پیش از تغییر `022` نگهداری می‌شوند؛ در صورت بروز مغایرت در تطبیق آزمایشی، پایگاه داده با بازگردانی تراکنش/اسنپ‌شات پیش از `023` و بازگشت مسیر خواندن به نسخه قبلی کاملاً قابل بازیابی است و هیچ تلاش تازه‌ای از دست نمی‌رود.

### ۵٫۴ پرسش‌های نیازمند تأیید کاربر پیش از شروع مرحله ۲
1. برای اجرای آزمایشی مهاجرت `023` روی داده‌های واقعی سوابق (گام `REVERSE` و `N به ۱` و `۱ به چند`)، آیا مایلید ابتدا کوئری ممیزی فقط‌خواندنی را آماده کنیم تا روی **نسخه پشتیبان دیتابیس زنده (`4` کاربر / `5,551` ردیف `user_card_state`)** اجرا کرده و خروجی واقعی دسته‌های `MAPPED_EXACT` / `MAPPED_CONSERVATIVE` / `AMBIGUOUS_COMPOUND` / `UNRESOLVED` را با هم بررسی کنیم؟
2. در حالت `MAPPED_CONSERVATIVE` (چند کارت `es` به یک `fa` یکتا)، آیا با سیاست پیشنهادی **بازپخش تلاش‌های یکتا از تاریخچه (`user_review_history`) در صورت وجود تمام تلاش‌ها و در غیر این صورت انتخاب محافظه‌کارانه بدون ترکیب فیلدهای FSRS/SM-2** موافقید؟
3. برای پرکردن ستون‌های مستقل مدخل‌های فارسی (`priority_stage`, `default_difficulty`, `categoryIds`, `grammarRole`) در مهاجرت `023+`: آیا موافقید مقدار اولیه فارسی از **الگوریتم مستقل فارسی (`PersianStageClassifier` + قواعد سختی فارسی)** به‌همراه `UNCLASSIFIED` برای موارد کم‌شاهد تولید شود و سپس فهرست نمونه هر ۲۰ مرحله برای بررسی انسانی ارائه گردد؟
<!-- SOURCE_END: V5_MULTILINGUAL_STAGE1_REPORT.md -->


---

<a id="src-v5-multilingual-stage2a-report"></a>
## سند 15: `V5_MULTILINGUAL_STAGE2A_REPORT.md` — گزارش مرحله 2A — اصلاح ممیزی SQL، مرور تأییدی و پالایش فارسی

- **نام فایل اصلی:** `docs/V5_MULTILINGUAL_STAGE2A_REPORT.md`
- **تعداد خطوط:** `342` · **اندازه:** `51975` بایت · **SHA-256:** `8c196a57a0caf5f217fc0bb9722fe8cc563dd260c793586ef0665f01954509c3`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_MULTILINGUAL_STAGE2A_REPORT.md sha256=8c196a57a0caf5f217fc0bb9722fe8cc563dd260c793586ef0665f01954509c3 bytes=51975 -->
# گزارش مرحله 2A (نسخه ۲ پس از بازبینی مستقل): اصلاح ممیزی SQL، سیاست مرور تأییدی، پالایش فارسی و ارزیابی غیرچرخه‌ای

- **تاریخ:** `2026-12-21`
- **وضعیت:** **اصلاحات ۷گانه بازبینی مستقل مرحله 2A تکمیل شد — ورود به مرحله 2B همچنان متوقف است تا نتایج واقعی دیتابیس و کاتالوگ بررسی و تأیید شوند.**
- **محدوده ایمنی:** صفر تغییر در دیتابیس عملیاتی، صفر ایجاد فایل مهاجرت `023*.sql` و صفر ویرایش در کد تولیدی (`web/`، `src/`، `android-reference/`، `021` و `022`).

---

## ۱. بررسی علت خطای `HTTP 500` مسیر `/api/v1/vocabulary/snapshot`

بررسی مستقیم فقط‌خواندنی روی سرور زنده `https://yadin.manico.es/yadin/api/v1/...` (جست‌وجوی دودویی روی پارامترهای `cursor` و `sinceRevision`):

| درخواست زنده | پاسخ واقعی | نتیجه فنی |
|---|---|---|
| `GET /vocabulary/manifest` | **`200 OK`** | `catalogModelVersion: 2`, `conceptCount: 13457`, `persianConceptCount: 25037`, `translationCount: 29183`, `relationsCount: 17593` |
| `GET /vocabulary/categories` | **`200 OK`** | جدول `categories` و متد `getGlobalCategories()` سالم است |
| `GET /vocabulary/relations?cursor=0&limit=1` | **`200 OK`** | جدول و ستون‌های `concept_relations` سالم هستند |
| `GET /vocabulary/snapshot?cursor=999999999&limit=1` | **`200 OK`** (`items: []`) | کوئری اصلی `getSnapshot()` و `categories` سالم است؛ وقتی خروجی `0` ردیف است `hydrateConcepts()` در خط `289` زود خارج می‌شود |
| `GET /vocabulary/changes?sinceRevision=0&cursor=0&limit=1` | **`200 OK`** (`operation: "delete"`) | وقتی رکورد حذف است `hydrateConcepts()` صدا زده نمی‌شود |
| `GET /vocabulary/snapshot?cursor=0|1|10000&limit=1` | **`500 INTERNAL_ERROR`** | با فقط `1` ردیف ورودی به `hydrateConcepts()` وارد و با خطا متوقف می‌شود (`correlationId`: `27538979-9d59-47ca-90ac-b8e6b00b8447`, `7b960b3a-0020-4637-8c75-e46c75c723ee`, `08c7f7e3-726d-400b-9936-f8b193e595ce`) |
| `GET /vocabulary/changes?sinceRevision=143&cursor=0&limit=1` | **`500 INTERNAL_ERROR`** | رکورد `upsert` وارد `hydrateConcepts()` می‌شود (`correlationId: 02855643-c061-41ab-89ca-e63ddc6bfeb3`) |

- **نتیجه دقیق:** خطای `500` به‌طور قطعی درون `VocabularyQueryService::hydrateConcepts()` (`src/Services/VocabularyQueryService.php` خطوط `293–435`) رخ می‌دهد. با تطابق ایستا، نام ستون‌های `contents`، `translations`، `concept_categories` و `concept_relations` در مهاجرت‌های `001..021` موجود است؛ بنابراین برای تعیین خط استثنای دقیق (مثلاً خطای `SQLSTATE`، `TypeError` یا رفتار `PDO::ATTR_EMULATE_PREPARES => false` در `array_merge($ids, $ids)` خط `381` یا هیدراتاسیون `translations` خطوط `318–357`) نیاز به بررسی لاگ PHP سرور برای همان `correlationId`ها است (در این محیط نه `php` CLI نصب است و نه دسترسی به لاگ سرور وجود دارد).
- **شفافیت داده واقعی:** فایل `vocabulary_seed.json` فقط برای کاتالوگ عمومی واژگان استفاده می‌شود و **هرگز جایگزین پشتیبان واقعی سوابق آموزشی کاربران در MariaDB نیست**.

---

## ۲. اصلاحات ممیزی SQL فقط‌خواندنی (`database/audits/stage2a_pre_migration_readonly_audit.sql`)

موارد اصلاح‌شده در نسخه ۲ اسکریپت (همچنان ۱۰۰٪ Read-Only با `SET SESSION TRANSACTION READ ONLY;` و صفر دستور نوشتنی):
1. حذف کامل `COUNT(DISTINCT tr.fa_id)` و جایگزینی آن با شمارش منحصراً روی مفاهیم مقصد معتبر (`fa_from_es.id` و `es_from_fa.id`) پس از بررسی کامل در `JOIN`.
2. اعمال یکپارچه شرایط اعتبار در تمام ۵ بخش ممیزی:
   - تطابق مالکیت (`owner_scope_key`: عمومی `0` یا دقیقاً هم‌مالک `user_id`)
   - فعال بودن (`active = 1`)
   - منتشر بودن (`status = 'published'`)
   - حذف‌نشده بودن (`deleted_at IS NULL`)
   - زبان دقیق (`es` / `fa`)
3. گزارش شفاف تعداد پیوندهای معیوب/یتیم (`invalid_or_orphan_translation_links` در بخش ۱ و `rows_with_filtered_invalid_links` در بخش ۳).
4. **تفکیک صریح ردیف‌های `REVERSE` دارای شناسه فارسی معتبر (`ALREADY_FA_KEYED_REVERSE`)** از ردیف‌های قدیمی با شناسه اسپانیایی (`LEGACY_ES_KEYED_REVERSE`) در بخش‌های ۲، ۳، ۴ و ۵.
5. گزارش بار کاری **مرور تأییدی** (`n_to_1_confirmation_review_workload_by_user`) به‌جای فرض تنزل خودکار و دائمی.

---

## ۳. اصلاح آزمون‌های مهاجرت و حذف بازپخش تقریبی (`scripts/stage2a_migration_audit.py`)

1. عبارت بی‌اثر `or True` در خط ۴۰۷ حذف شد و آزمون ایستای ضد‌توتولوژی (`test_no_tautological_or_true_assertions_in_stage2a_scripts`) روی تمام اسکریپت‌های Stage 2A اضافه شد.
2. **آزمون منفی واقعی انتقال بین‌جهتی (`test_negative_cross_direction_leak_is_strictly_blocked`):** تزریق عمدی یک تلاش `NORMAL` به داخل مسیر `REVERSE` باعث پرتاب واقعی `ValueError` در حالت سخت‌گیرانه می‌شود و در حالت ممیزی صریحاً شمارش و مسدود می‌گردد.
3. **حذف کامل فرمول‌های تقریبی FSRS و SM-2 از پایتون:**
   - بررسی جدول `user_review_history` (مهاجرت `003`) نشان داد که این جدول **ستون‌های `algorithm_version`، `desired_retention` و امتیاز ۴درجه‌ای FSRS (`fsrs_rating`) را ذخیره نمی‌کند** (فقط `is_correct`، `review_type`، `mode`/`attempt_mode` و `stage_before` موجود است).
   - بنابراین بازپخش قطعی مهاجرت **باید منحصراً با موتور واقعی برنامه (`web/js/domain/algorithms.js` / `ReviewScheduler`) و نسخه دقیق الگوریتم زمان ثبت تلاش** انجام شود. تلاش‌های فاقد فراداده کامل با وضعیت `NON_REPLAYABLE_MISSING_ALGORITHM_METADATA` علامت‌گذاری و به سیاست **مرور تأییدی** ارجاع داده می‌شوند.

### نتایج شبیه‌سازی اصلاح‌شده (`docs/V5_STAGE2A_MIGRATION_SIMULATION.json` — داده تمرینی ۴کاربره)
- **کل ردیف‌های ورودی:** `23` (`conservationOk = true`)
- **ردیف‌های `REVERSE` از قبل دارای شناسه فارسی:** **`2`** (جداگانه شمارش شده)
- **ردیف‌های دارای پیوند نامعتبر/غیرایمن فیلترشده:** **`2`** (۱ مقصد فارسی آرشیو/حذف‌شده + ۱ پیوند میان‌مالکیتی شخصی)
- **چهار دسته آشتی:** `MAPPED_EXACT: 7` | `MAPPED_CONSERVATIVE: 10` | `AMBIGUOUS_COMPOUND: 2` | `UNRESOLVED: 4` (جمع = `23`)
- **کاردینالیتی:** `ONE_TO_ONE: 6` | `N_TO_ONE: 10` | `ONE_TO_N: 3` | `NO_TARGET: 4` (جمع = `23`)
- **گروه‌های برخورد `N-to-1`:** `5` گروه (`1` گروه کامل دارای `algorithm_version` آماده بازپخش با موتور واقعی برنامه؛ `4` گروه ناقص/فاقد فراداده الگوریتم در صف **`CONFIRMATION_REVIEW`**).
- **تضمین‌های ایمنی:** `crossDirectionTransferCount = 0`، `approximateFormulaExecutedCount = 0`، `artificialFsrsSm2BlendCount = 0`، `permanentAutoDowngradesApplied = 0`، **`3` ردیف `LEARNED` از تنزل خودکار محافظت شدند**.

---

## ۴. الگوریتم مصوب «مرور تأییدی» (`CONFIRMATION_REVIEW`) برای برخوردهای `N-to-1` با تاریخچه ناقص

برای هر گروه برخورد `N-to-1` در جهت `REVERSE` که تاریخچه آن ناقص یا فاقد فراداده بازپخش واقعی است:
1. **حفظ کامل سوابق:** هیچ ردیف قدیمی `user_card_state` یا `user_review_history` حذف، ادغام کور یا به‌طور دائم به پایین‌ترین مرحله (`min(stage)`) تنزل داده نمی‌شود.
2. **ساخت وضعیت `PENDING_CONFIRMATION`:**
   - `protectedLegacyMaxStage`: بالاترین مرحله معتبر ثبت‌شده در گروه برخورد حفظ می‌شود.
   - `preservedLegacyCardIds`: فهرست تمام شناسه‌های قدیمی منبع متصل می‌ماند.
   - `confirmationDueDay = min(reference_day, earliest_valid_peer_due_day)` تا کارت به‌موقع برای تأیید واقعی کاربر در صف مرور ظاهر شود.
   - تا زمان پاسخ کاربر: برچسب **«نیازمند مرور تأییدی»** نمایش داده می‌شود و آمار `LEARNED` به‌صورت مصنوعی کاهش نمی‌یابد.
3. **تعیین وضعیت نهایی فقط با پاسخ واقعی کاربر (در موتور واقعی برنامه):**
   - **پاسخ صحیح تأییدی:** کارت در `protectedLegacyMaxStage` تثبیت می‌شود، فاصله بعدی با موتور واقعی (`FSRS/SM-2/YADIN`) محاسبه و وضعیت به `CONFIRMED` تغییر می‌کند.
   - **پاسخ غلط تأییدی:** دقیقاً **یک** گذار شکست واقعی توسط موتور زمان‌بندی برنامه اجرا می‌شود (بدون بازنشانی دسته‌جمعی کور)، تلاش با `algorithm_version` ثبت می‌شود و وضعیت به `CONFIRMED_ADJUSTED` تغییر می‌کند.

---

## ۵. لایه مستقل پالایش فارسی پیش از طبقه‌بندی (`scripts/persian_preprocessing_stage2a.py`)

اجراشده روی **`1,560`** رکورد خام استخراج‌شده از مخزن (پیش از ورود به طبقه‌بند):
- **حذف‌شده به‌عنوان نویز غیرواژگانی:** **`868`** رکورد
  - `SPANISH_PROSE_OR_LATIN`: **831** (توضیحات اسپانیایی/لاتین)
  - `SQL_FRAGMENT`: **25** (قطعات نشانه‌گذاری/SQL مانند `» در «`)
  - `GRAMMAR_META_EXPLANATION`: **12** (توضیحات دستوری/مقایسه‌ای)
- **تکرار دقیق نرمال‌شده حذف‌شده:** **`48`** رکورد
- **پذیرفته‌شده برای ارزیابی:** **`644`** رکورد (`189` تک‌مدخل تمیز + **`455`** مورد مرکب/مبهم نگه‌داشته‌شده با `AMBIGUOUS_COMPOUND_HOLD` بدون شکستن یا ادغام خودکار)
- **خوشه‌های تنوع نگارشی/نیم‌فاصله:** **`6`** خوشه صرفاً گزارش‌شده (**`0` ادغام خودکار**، **`0` شکستن خودکار**).
- برچسب‌های کوتاه و بی‌خطر داخل پرانتز (مثل `(مفرد)` یا `(مذکر)`) به `extracted_note` جدا می‌شوند، اما پرانتزهای چندمعنایی (مثل `رگه (معدن، سنگ یا چوب)`) دست‌نخورده و مبهم نگه داشته می‌شوند.

---

## ۶. اعتبارسنجی غیرچرخه‌ای طبقه‌بند فارسی و مقایسه آستانه‌ها (`docs/V5_STAGE2A_PERSIAN_EVALUATION.md`)

1. **جداسازی کامل از واژه‌نامه کالیبراسیون (`STAGE_LEXICONS`):**
   - `16` مدخل مخزن که با واژه‌نامه کالیبراسیون هم‌پوشانی داشتند از معیار ارزیابی کنار گذاشته شدند.
   - روی **`628`** مدخل واقعی **خارج از واژه‌نامه**: فقط **`48`** مورد (`7.6%`) طبقه‌بندی شدند و **`580`** مورد (`92.4%`) به‌درستی **`UNCLASSIFIED`** ماندند (عمدتاً به‌دلیل نبود پیکره بسامد فارسی خارجی واقعی در مخزن: `390` مرکب/مبهم، `138` شواهد ناکافی، `50` تک‌واژه OOV، `2` نامشخص).
2. **صراحت در مورد منبع پیکره و امتیاز خام:**
   - هنوز هیچ جدول بسامد فارسی خارجی (مانند پیکره بیژن‌خان/همشهری) در مخزن نصب نیست؛ رده‌های فعلی صرفاً نمونه اولیه قاعده‌مند هستند.
   - امتیاز خام اکنون در فیلد **`rule_score`** ذخیره می‌شود و **`calibrated_probability = null`** و **`score_is_calibrated_probability = false`** است تا هیچ امتیاز ثابتی به‌عنوان احتمال واقعی صحت معرفی نشود.
3. **مقایسه آزمایشی چند آستانه روی بنچمارک مستقل خارج از واژه‌نامه (`48` آیتم، تضمین‌شده بدون اشتراک با `STAGE_LEXICONS`):**
   - *(در حین اجرای این بنچمارک، باگ واقعی `ezafe_estimate >= 4` که هر جمله ۵کلمه‌ای را به مرحله ۱۳ می‌برد کشف و به `has_passive or tok_count >= 7` اصلاح شد؛ همچنین قاعده `».*«` در پالایشگر برای عدم حذف نقل‌قول‌های جفت‌شده سالم اصلاح شد.)*

| آستانه آزمایشی | پوشش (`%`) | نرخ `UNCLASSIFIED` (`%`) | دقت وضعیت (`%`) | یادآوری قابل‌طبقه‌بندی‌ها (`%`) | ویژگی تشخیص OOV (`%`) | دقت بازه مرحله روی طبقه‌بندی‌شده‌ها (`%`) | `FP` | `FN` |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.35` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.45` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.55` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.65` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.75` | 37.50 | 62.50 | 100.0 | 60.00 | 100.0 | 94.44 | 0 | 12 |

- **تفسیر واقعی:** در آستانه‌های `0.35` تا `0.65` رفتار بنچمارک یکسان است چون موارد نامطمئن همگی نمره پایین (`0.18–0.33`) و موارد شناخته‌شده نمره بالا (`0.74–0.84`) گرفته‌اند؛ مشکل اصلی **کالیبره‌نبودن دامنه `rule_score` و نبود پیکره بسامد فارسی خارجی واقعی** است (که باعث `FN = 11` و نرخ بالای `UNCLASSIFIED` روی داده واقعی مخزن شده است).

---

## ۷. نتایج واقعی آزمون‌ها پس از اصلاحات

| مجموعه آزمون | نتیجه واقعی |
|---|---|
| `python3 -m unittest tests/test_stage2a_multilingual_audit.py -v` | **`9/9` موفق** |
| ۸ مجموعه پایه پایتون | **`43` اجرا: `42` موفق، `1` رد مشروط (`skip`)** (نبود `vocabulary_seed.json` محلی) |
| `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs` | **`62/62` موفق** |

---

## ۸. پیش‌نیازهای باز پیش از تأیید مرحله 2B (وضعیت پیش از نسخه ۳)
1. بررسی لاگ PHP سرور برای `correlationId: 27538979-9d59-47ca-90ac-b8e6b00b8447` و رفع استثنای `VocabularyQueryService::hydrateConcepts()` تا `/vocabulary/snapshot` و `/vocabulary/changes` سالم شوند.
2. اجرای `database/audits/stage2a_pre_migration_readonly_audit.sql` روی نسخه پشتیبان واقعی MariaDB (شامل سوابق واقعی کاربران) و ارسال خروجی.
3. تأمین/افزودن یک جدول بسامد واقعی فارسی و خروجی پاک‌سازی‌شده کاتالوگ `concepts` (`language_code = 'fa'`) برای پالایش و کالیبراسیون آماری طبقه‌بند پیش از اجرای نهایی `023`.

---

## ۹. تکمیل ۵ محور مصوب نسخه ۳ مرحله 2A (`2026-12-21`)

> **محدوده ایمنی:** مرحله **2B** و مهاجرت `023*.sql` همچنان **متوقف** هستند. هیچ تغییری در داده‌های عملیاتی یا مهاجرت‌های `001..022` اعمال نشده است. برای رفع خطای `500` هیچ مدخلی حذف، رد یا به‌صورت خاموش نادیده گرفته نشده است.

### محور ۱ — ابزار تشخیصی کنترل‌شده Snapshot سازگار با هاست اشتراکی cPanel + آزمون کامل صفحه‌بندی
- **بک‌اند (`src/Support/SnapshotDiagnosticsLogger.php`، `src/Http/Request.php`، `src/Http/Router.php`، `src/Services/VocabularyQueryService.php`، `src/Controllers/VocabularyController.php`، `src/App.php`):**
  - بافر حلقوی محدود در `<STORAGE_PATH>/logs/snapshot_diagnostics.json` (پیش‌فرض فعال، قابل خاموش‌سازی فوری با `SNAPSHOT_DIAGNOSTICS_ENABLED=false`، سقف `SNAPSHOT_DIAGNOSTICS_MAX_ENTRIES` بین `10..250` و سقف سخت `256 KiB` همراه با `flock` و نوشتن اتمیک `0640`).
  - ایجاد خودکار `<STORAGE_PATH>/logs/.htaccess` (`Require all denied` / `Deny from all`) برای ایمنی روی Apache/cPanel.
  - پاک‌سازی کامل داده‌های حساس پیش از ذخیره: حذف کنترل‌کاراکترها، سانسور ایمیل/Bearer/`password|secret|token|dsn`، جایگزینی `/home*/<user>` با `/home/[user]`، مسیرهای نسبی و حداکثر ۵ فریم پشته بدون آرگومان؛ پاسخ عمومی خطای `500` همچنان بدون افشای جزئیات باقی می‌ماند.
  - ردیابی مرحله‌به‌مرحله در `getSnapshot()`، `getChanges()` و `hydrateConcepts()` (`stage`، `conceptId`، `conceptPublicId`، `relatedPublicId`) و گزارش وضعیت افزونه‌های PHP (`mbstring`، `intl`، `Normalizer`، `pdo_mysql`، `json`، `emulatePrepares`، `storageWritable`).
  - ۳ مسیر احرازهویت‌شده و محدودشده به مدیر در `App.php`:
    - `GET /api/v1/admin/diagnostics/snapshot`
    - `POST /api/v1/admin/diagnostics/snapshot/probe` (بررسی زنده فقط‌خواندنی برای `{cursor, limit}`)
    - `DELETE /api/v1/admin/diagnostics/snapshot`
- **پنل مدیریت وب (`web/js/core/api.js`، `web/js/main.js`، `web/js/ui/adminView.js`، `web/js/ui/adminDirectory.js`):**
  - افزودن کارت فارسی `snapshotDiagCard` با دکمه‌های تست سریع (`cursor=0`، `cursor=1`، `cursor=5000`)، فرم سفارشی `cursor`/`limit`، وضعیت افزونه‌های سرور، نمایش نتیجه آخرین بررسی، جدول خطاهای ثبت‌شده، کپی JSON و پاک‌سازی لاگ — **بدون نیاز به SSH یا دسترسی به لاگ PHP هاست**.
- **آزمون دریافت کامل صفحه‌بندی‌شده (`scripts/verify_snapshot_pagination.py`):**
  - خواندن `/vocabulary/manifest`، پیمایش کامل `/vocabulary/snapshot` از `cursor=0` تا `hasMore=false`، بررسی `HTTP 200`، یکنواختی صعودی `cursor`، صفر تکرار `id`، وجود `categories` در صفحه اول، هم‌سانی `revisionNumber`، شمارش `contents`/`relations`، تطبیق دقیق تعداد دریافت‌شده با `manifest.conceptCount` و بررسی اختیاری `/vocabulary/relations`.
- **وضعیت واقعی خطای زنده:** ریشه اصلی خطای `500` روی `cursor=0|1` **هنوز تا زمان استقرار و اجرای اولین پروب در پنل مدیریت cPanel قطعی نشده است**. به محض دریافت استثنای واقعی، اصلاح مستقیم بدون حذف یا عبور خاموش از مدخل‌ها انجام خواهد شد.

### محور ۲ — اصلاح ممیزی SQL فقط‌خواندنی (`database/audits/stage2a_pre_migration_readonly_audit.sql`)
- افزودن اعتبارسنجی صریح `target_language` (`NORMAL -> 'fa'` و `REVERSE -> 'es'`) در بخش‌های ۲، ۳، ۴ و ۵ (`INVALID_TARGET_LANGUAGE`، `target_lang_is_valid`، `invalid_target_language_rows`).
- **رفع باگ خطوط پیشین ۳۴۹ تا ۳۸۶:** حذف کامل `valid_fa_count = 1` سخت‌کدشده برای ردیف‌های فارسی و حذف دورزدن `OR`؛ تفکیک مستقل `valid_es_to_fa_count` (برای `src_lang = 'es'`) و `fa_has_valid_es` (برای `src_lang = 'fa'`) درون CTE `eligible_reverse_cards` و افزودن ستون `future_due_rows_preserved`.

### محور ۳ — اصلاح سیاست سررسید `CONFIRMATION_REVIEW` (`scripts/stage2a_migration_audit.py` و `docs/V5_STAGE2A_MIGRATION_SIMULATION.json`)
- حذف کامل `min(reference_day, earliest_due)` که تمام کارت‌های مرور تأییدی را به‌زور سررسید فوری می‌کرد.
- حفظ تاریخ‌های معتبر آینده (`dueStatus: "FUTURE_DUE_PRESERVED"`، `dueDateOrigin: "PRESERVED_EARLIEST_LEGACY_DUE"`، `immediateForcedDueApplied: false`) و مدیریت ورود به صف با `queueAdmissionPolicy` (`preemptsOverdueDailyCore: false`، `maxPerSessionFraction: 0.15`، `maxPerSessionHardCap: 3`، `deferredWhenOverdueBacklogExceeds: 20`، `manualConfirmationQueueAllowed: true`).
- نتیجه بازتولید `docs/V5_STAGE2A_MIGRATION_SIMULATION.json`: `futureDueDatesPreserved: 1`، `immediateForcedDueAppliedCount: 0`، `permanentAutoDowngradesApplied: 0`، `futureDueDatesPreservedNoForcedImmediateDue: true`.

### محور ۴ — ارزیابی مستقل جدید فارسی `v3_fresh_draft` (`scripts/evaluate_persian_stage2a.py` و `docs/V5_STAGE2A_PERSIAN_EVALUATION.md`)
- جایگزینی کامل بنچمارک نسخه ۲ با مجموعه **۴۸نمونه‌ای کاملاً جدید (`v3_fresh_draft`)** که با گارد خودکار صفر هم‌پوشانی هم با `STAGE_LEXICONS` و هم با `PREVIOUS_V2_HOLDOUT_ITEMS` دارد.
- برچسب‌گذاری صریح: `humanValidationStatus = "PENDING_REAL_HUMAN_REVIEW"` و `authoritativeHumanValidationClaimed = false` (هیچ ادعای اعتبارسنجی انسانی قطعی نمی‌شود).
- تفکیک دقیق مدخل‌های مستقل آماده انتشار (`CLEAN_STANDALONE`: **`17/173`** طبقه‌بندی‌شده = **`9.83%`**، `156` `UNCLASSIFIED`) از صف مجزای مرکب/مبهم (`AMBIGUOUS_COMPOUND_HOLD`: `455` رکورد خارج از معیار آماده انتشار).
- نتایج دقیق روی `v3_fresh_draft` (آستانه‌های `0.35..0.65` / `0.75`):
  - پوشش: **`12/48` (`25.0%`)** / `10/48` (`20.83%`)
  - دقت مرحله دقیق: **`0/12` (`0.0%`)** / `0/10` (`0.0%`)
  - دقت `±۱` مرحله: **`3/12` (`25.0%`)** / `2/10` (`20.0%`)
  - دقت در بازه هدف: **`7/12` (`58.33%`)** / `6/10` (`60.0%`)
  - `FP = 0`، `FN = 18` (و `20` در آستانه `0.75`). این اعداد به‌وضوح نشان می‌دهند طبقه‌بند فعلی پیش از کالیبراسیون با پیکره بسامد واقعی فارسی و بازبینی انسانی واقعی هنوز آماده اعمال تولیدی نیست.

### محور ۵ — آزمون اجرایی MariaDB 10.6 و اتصال به CI (`tests/stage2a-sql-audit-maria.php` و `.github/workflows/deploy.yml`)
- ایجاد `tests/stage2a-sql-audit-maria.php` روی دیتابیس موقت MariaDB (`yadin_stage2a_audit_test`) با اعمال `001..022` و داده‌های تله‌ای شامل مدخل فارسی یتیم (بدون پیوند اسپانیایی)، `target_language` اشتباه در `NORMAL` و `REVERSE`، پیوند به مقصد حذف‌شده، نقض مالکیت و برخورد ۳طرفه با تاریخ‌های آینده.
- افزودن `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs`، `py_compile` و `tests/test_stage2a_multilingual_audit.py` به شغل `validate` و `php tests/stage2a-sql-audit-maria.php` به شغل `validate-mariadb` در `.github/workflows/deploy.yml`.

### نتایج واقعی آزمون‌های محلی نسخه ۳
| مجموعه آزمون | نتیجه واقعی |
|---|---|
| `python3 -m unittest tests/test_stage2a_multilingual_audit.py -v` | **`12/12` موفق** |
| ۸ مجموعه پایه پایتون | **`43` اجرا: `42` موفق، `1` رد مشروط (`skip`)** (نبود `vocabulary_seed.json` محلی) |
| `node --check` (۴ فایل JS ویرایش‌شده) | **موفق (۰ خطا)** |
| `node --test tests/domain-algorithms.test.mjs` | **`62/62` موفق** |
| `node --test tests/bilingual-review.test.mjs` | **`12/12` موفق** |
| `python3 -m py_compile` (۵ اسکریپت پایتون) | **`py_compile OK`** |
| بررسی متوازن‌بودن جداکننده‌های PHP (۷ فایل) | **موفق (`DELIM_OK` روی هر ۷ فایل)** |
| `php -l` و `php tests/stage2a-sql-audit-maria.php` | **در این محیط ابزار `php`/`mariadb` نصب نیست؛ در GitHub Actions پس از انتقال اجرا می‌شوند.** |

### گام‌های بعدی پس از انتقال به GitHub
1. اطمینان از سبزشدن `php -l`، `tests/run.php` و `php tests/stage2a-sql-audit-maria.php` در GitHub Actions.
2. پس از استقرار، از پنل مدیریت وب (بخش دیتابیس) روی دکمه‌های بررسی زنده **`cursor=0`** و **`cursor=1`** کلیک کنید و خروجی JSON دقیق استثنا را ارسال نمایید.
3. پس از رفع علت اصلی، اجرای `python3 scripts/verify_snapshot_pagination.py --base-url https://yadin.manico.es/yadin/api/v1 --limit 100` برای تأیید کامل دریافت کل کاتالوگ.
4. اجرای `database/audits/stage2a_pre_migration_readonly_audit.sql` روی نسخه پشتیبان واقعی MariaDB و ادامه تصمیم‌گیری درباره 2B.

---

## ۱۰. اصلاح خطای CI در `validate-mariadb` و `.env.example` (نسخه ۳.۱ — `2026-12-21`)
- **علت شکست واقعی:** `Assertion failed for 1:REVERSE rows_with_filtered_invalid_links: expected 1, got 2` در `tests/stage2a-sql-audit-maria.php` به دلیل اینکه `raw_tr_target_count` بدون شرط `target_language` محاسبه می‌شد، اما `valid_target_count` شامل شرط `target_lang_is_valid = 1` بود و کارت فارسی «خودرو» (`target_language='fa'`) را به‌اشتباه در پیوندهای نامعتبر می‌شمرد.
- **اصلاح ساختاری (`database/audits/stage2a_pre_migration_readonly_audit.sql`):** افزودن `structurally_valid_target_count` (مستقل از `target_lang_is_valid`)، محدودکردن شاخه `NORMAL` در `raw_tr_target_count` به `cb.src_lang = 'es'` و تغییر `had_invalid_tr_targets` به `cl.raw_tr_target_count > cl.structurally_valid_target_count` تا `invalid_target_language_rows` و `rows_with_filtered_invalid_links` کاملاً مستقل باشند.
- **بازبینی کامل تمام ۶ بخش ممیزی و آزمون (`tests/stage2a-sql-audit-maria.php`):** مقدار موردانتظار `1:REVERSE rows_with_filtered_invalid_links` روی `1` حفظ شد، کنترل‌های صریح `1:NORMAL rows_with_filtered_invalid_links === 0` و `2:REVERSE` اضافه شدند، و تمام ۶ کوئری ممیزی با اجرای محلی روی داده هم‌ارز راستی‌آزمایی شدند (خروجی هر ۶ بخش با تمام assertionها منطبق است).
- **حذف اجبار ظاهری متغیرهای `SNAPSHOT_DIAGNOSTICS_*` در `.env.example`:** هر دو کلید به‌صورت کامنت‌شده با مقادیر پیش‌فرض داخلی (`true` و `100` در `SnapshotDiagnosticsLogger.php`) نگهداری شدند تا پنجره ورود متغیر در محیط Studio آن‌ها را درخواست نکند.
- **راستی‌آزمایی:** `tests/test_stage2a_multilingual_audit.py` و `tests/test_v5_step5_cutover.py` (**`20/20` موفق**)؛ اجرای محلی معادل هر ۶ کوئری ممیزی (تمام assertionها منطبق)؛ `php -l` و `validate-mariadb` در GitHub Actions پس از انتقال اجرا می‌شوند.

---

## ۱۱. رفع ریشه‌ای خطای `HTTP 500` در `hydrateConcepts:select_relations` (نسخه ۳.۲ — `2026-12-21`)

### ۱. مشخصات واقعی خطای سرور زنده (گزارش‌شده از ابزار تشخیصی پنل مدیریت)
- **محیط زنده:** PHP `8.3.38`، MariaDB `10.6.28`، درایور `mysql`، `PDO::ATTR_EMULATE_PREPARES = false` (`src/Database/Connection.php`).
- **محل دقیق استثنا:** `src/Services/VocabularyQueryService.php` خط `466`، مرحله `hydrateConcepts:select_relations`:
  ```text
  PDOException — SQLSTATE[HY000]: General error: 5
  Out of memory (Needed 4294967264 bytes)
  ```
- **دستور خطاساز:** `$relStmt->execute(array_merge($ids, $ids));` روی کوئری ترکیبی:
  `WHERE (source_concept_id IN (...) OR (target_concept_id IN (...) AND is_bidirectional = 1)) AND deleted_at IS NULL ORDER BY id ASC`.
- **الگوی تکرار زنده:** `cursor=0&limit=1`، `cursor=0&limit=500` و `cursor=1&limit=1` همگی دقیقاً در خط `466` با همان عدد حافظه خطا می‌دادند، در حالی که `cursor=5000&limit=1` موفق بود.

### ۲. بررسی ساختار جدول `concept_relations` و علت عددی `4294967264` بایت
- **ساختار کلیدی (`005_concept_relations_and_focus_pool.sql` + `021_bilingual_concepts_and_translations.sql`):**
  - ستون‌های `id`، `owner_user_id`، `source_concept_id` و `target_concept_id` همگی `BIGINT UNSIGNED` هستند و `is_bidirectional` از نوع `TINYINT(1)` و `deleted_at` از نوع `DATETIME NULL` است.
  - ایندکس‌های موجود:
    - `PRIMARY KEY (id)`
    - `UNIQUE KEY uq_concept_relations_public (public_id)`
    - `UNIQUE KEY uq_concept_relations_edge (owner_scope_key, source_concept_id, target_concept_id, relation_type)`
    - `KEY idx_concept_relations_source (owner_user_id, source_concept_id, deleted_at)` (ستون اول `owner_user_id` در شرط `WHERE` این کوئری حضور ندارد)
    - `KEY idx_concept_relations_target (owner_user_id, target_concept_id, deleted_at)` (ستون اول `owner_user_id` در شرط `WHERE` این کوئری حضور ندارد)
    - `KEY idx_concept_relations_type (relation_type)`
    - `KEY idx_concept_relations_target_type (target_concept_id, relation_type)` (افزوده‌شده در `021`)
- **علت عدد غیرعادی `4294967264` بایت:**
  - این مقدار برابر `2^32 - 32` (`0xFFFFFFE0`) است؛ یعنی یک سرریز/زیرریز عدد صحیح بدون علامت ۳۲بیتی (`-32` در قالب `uint32`) داخل مسیر تخصیص حافظه بهینه‌ساز یا بافر مرتب‌سازی MariaDB `10.6.28` و **مرتبط با `memory_limit` در PHP نیست**.
  - ترکیب دو عامل در کوئری قبلی این مسیر خطاساز را فعال می‌کرد:
    1. شرط `OR` بین دو ستون ایندکس‌شده (`source_concept_id IN (...) OR (target_concept_id IN (...) AND is_bidirectional = 1)`) همراه با `ORDER BY id ASC` (مسیر `index_merge` / `filesort` در MariaDB `10.6.28`).
    2. ارسال آرایه خام به `$relStmt->execute(array_merge($ids, $ids))` تحت `PDO::ATTR_EMULATE_PREPARES => false` که شناسه‌های عددی `BIGINT UNSIGNED` را به‌جای `PDO::PARAM_INT` (عدد دودویی) به‌صورت `PDO::PARAM_STR` (رشته) در پروتکل Native Prepared Statement ارسال می‌کند.
- **نکته معماری برای آینده (بدون ایجاد مهاجرت `023*.sql` در این مرحله):** ایندکس‌های فعلی `idx_concept_relations_source` و `idx_concept_relations_target` با `owner_user_id` شروع می‌شوند؛ اگر پس از استقرار و بررسی خروجی `EXPLAIN` در ابزار تشخیصی نیاز به ایندکس مستقیم‌تر روی `(source_concept_id, deleted_at)` و `(target_concept_id, is_bidirectional, deleted_at)` دیده شود، تنها در مرحله مجزای موردتأیید بررسی خواهد شد.

### ۳. اصلاح اعمال‌شده (بدون هیچ دورزدن ممنوعه)
- **بازنویسی `VocabularyQueryService::hydrateConcepts()` (`src/Services/VocabularyQueryService.php`):**
  - جایگزینی کوئری ترکیبی `OR` و `array_merge($ids, $ids)` با **دو کوئری کاملاً مستقل**:
    1. `hydrateConcepts:select_relations_source`: `WHERE source_concept_id IN ({$placeholders}) AND deleted_at IS NULL`
    2. `hydrateConcepts:select_relations_target`: `WHERE target_concept_id IN ({$placeholders}) AND is_bidirectional = 1 AND deleted_at IS NULL`
  - حذف `ORDER BY id ASC` از داخل SQL (پرهیز از بافر `filesort` در MariaDB) و افزودن `id` به `SELECT` هر دو شاخه برای یکتاسازی در PHP (`$uniqueRelationsById[(int) $rel['id']] = $rel`) و مرتب‌سازی قطعی صعودی (`ksort($uniqueRelationsById, SORT_NUMERIC)`).
  - بایند صریح تمام شناسه‌ها با `PDO::PARAM_INT` از طریق متد کمکی `bindIntList()`.
  - حفظ کامل جهت اصلی روابط (`sourceConceptId`/`targetConceptId`)، اتصال روی `srcId` و برای روابط دوسویه (`tgtId !== srcId`) روی `tgtId`، عدم حذف/عبور خاموش از هیچ رابطه یا خطایی، عدم تغییر `memory_limit`، و حفظ پشتیبانی از روابط شخصی (بدون افزودن فیلتر `owner_user_id IS NULL` در `hydrateConcepts()`).
- **تقویت ابزار تشخیصی پنل مدیریت (بدون نیاز به SSH):**
  - افزودن متد `VocabularyQueryService::probeRelationsForCursor()`، اکشن `VocabularyController::probeRelations()`، مسیر `POST /api/v1/admin/diagnostics/snapshot/probe-relations` (`src/App.php`) و دکمه «تست دو شاخه روابط» در کارت `snapshotDiagCard` (`web/js/core/api.js`، `web/js/main.js`، `web/js/ui/adminView.js`).
  - این ابزار هر دو شاخه `source` و `target` را مستقل آزمایش می‌کند و وضعیت، شمار ردیف‌ها، زمان اجرا، طرح `EXPLAIN`، نوع ستون‌های `concept_relations` و متغیرهای غیرحساس بهینه‌ساز/نسخه MariaDB را نمایش می‌دهد.

### ۴. آزمون‌های رگرسیون و راستی‌آزمایی
- **به‌روزرسانی `tests/test_v5_step5_cutover.py`:** جایگزینی assertionهای قدیمی (`OR` و `array_merge($ids, $ids)`) با کنترل دو شاخه مستقل، `PDO::PARAM_INT` و `ksort`.
- **افزودن تست جدید در `tests/test_stage2a_multilingual_audit.py`:** کنترل نبود `OR`، نبود `array_merge($ids, $ids)`، نبود `memory_limit`، نبود `catch (` داخل `hydrateConcepts`، نبود فیلتر `owner_user_id IS NULL` روی روابط، و بررسی سیم‌کشی کامل مسیر/UI `probe-relations`.
- **افزودن `tests/snapshot-relations-maria.php` و اتصال به `.github/workflows/deploy.yml` (`validate-mariadb`):** تست واقعی روی MariaDB `10.6` با `PDO::ATTR_EMULATE_PREPARES => false` شامل رابطه یک‌طرفه، دوسویه مشترک در یک صفحه، دوسویه با فقط مقصد در صفحه، حلقه به خود (`self-loop`)، رابطه حذف‌نرم‌شده (`deleted_at`)، روابط شخصی و اعتبارسنجی `probeRelationsForCursor()` با `EXPLAIN`.
- **محدودیت محیط محلی:** ابزارهای `php` و `mariadb` در این محیط نصب نیستند؛ `php -l`، `tests/run.php` و `tests/snapshot-relations-maria.php` پس از انتقال در GitHub Actions اجرا می‌شوند.

### ۵. گام‌های تأیید پس از استقرار روی سرور زنده
1. تأیید سبزشدن `validate` و `validate-mariadb` (شامل `tests/snapshot-relations-maria.php`) در GitHub Actions.
2. در پنل مدیریت وب، اجرای **«آزمایش زنده cursor=0»**، **«آزمایش cursor=1»**، **`cursor=0&limit=500`** (از فرم دلخواه با توجه به سقف فرم `100` و اسکریپت پایتون) و دکمه **«تست دو شاخه روابط»** برای ثبت خروجی `EXPLAIN` واقعی.
3. اجرای کامل آزمون صفحه‌بندی کاتالوگ از ابتدا تا انتها:
   `python3 scripts/verify_snapshot_pagination.py --base-url https://yadin.manico.es/yadin/api/v1 --limit 100`
4. مرحله `2B` و مهاجرت `023*.sql` همچنان متوقف هستند.

---

## ۱۲. قرارداد مشترک و مستقل از زبان اعتبارسنجی روابط، ممیزی علت مغایرت ۶۳/۷۰ رابطه، پوشش کامل ثبت خطا و تاب‌آوری دریافت کاتالوگ (نسخه ۳.۳ — `2026-12-21`)

### ۱. پس‌زمینه واقعی پس از استقرار نسخه ۳.۲
- اجرای زنده `cursor=0`، `cursor=1`، `cursor=5000` و «تست دو شاخه روابط» موفق بود و کل کاتالوگ نسخه `144` در `27` صفحه بدون شناسه تکراری مدخل (`13,457` مدخل و `29,183` ردیف ترجمه فارسی) دریافت شد.
- دو مسئله باقی مانده بود:
  1. **مغایرت روابط:** `Manifest` تعداد `17,593` رابطه اعلام می‌کرد اما `Snapshot` تعداد `17,656` رابطه یکتا برمی‌گرداند (`+63`) و `70` رابطه حداقل یک انتها خارج از مجموعه مدخل‌های دریافتی داشتند (`25` شناسه مفقود یکتا).
  2. **خطای موقت ثبت‌نشده:** درخواست `cursor=9031&limit=500` یک بار `INTERNAL_ERROR` (`correlationId: 5babed82-9fc7-4bb5-a24f-a8f8c0fd5669`) برگرداند و در تلاش دوم موفق شد، اما داخل ابزار تشخیصی `Snapshot` ثبت نشده بود.

### ۲. محور ۱ — قرارداد مشترک و مستقل از زبان اعتبارسنجی روابط
- متد `VocabularyQueryService::buildRelationValidityClause()` (`src/Services/VocabularyQueryService.php`) به‌عنوان تنها مرجع مشترک تعریف شد و مقدار `language_code` به‌صورت پارامتر ورودی منتقل می‌شود (**هیچ هاردکد `'es'` در هسته مشترک یا `hydrateConcepts()` وجود ندارد**) تا کاتالوگ مستقل فارسی (`fa`) دقیقاً از همان قرارداد استفاده کند.
- هر سه مسیر `getManifest($languageCode)`، `getGlobalRelations(..., $languageCode)` و `hydrateConcepts(..., $relationScope, $ownerUserId, $languageCode)` اکنون دقیقاً یک قرارداد را اجرا می‌کنند: `r.deleted_at IS NULL`، کنترل مالکیت (`global`: هر سه ردیف `owner_user_id IS NULL` + `status='published'` + `active=1` + `deleted_at IS NULL`؛ `personal`: محدود به `$ownerUserId` با حالت Fail-Closed) و کنترل زبان هر دو انتها (`sc.language_code` و `tc.language_code`).
- معماری **دو کوئری مستقل** (`source_concept_id IN` و `target_concept_id IN` + `is_bidirectional = 1` + `PDO::PARAM_INT` + حذف `ORDER BY` از SQL + یکتاسازی و `ksort` عددی در PHP) بدون تغییر حفظ شد. هر دو `INNER JOIN concepts sc/tc` از کلید اصلی `PRIMARY KEY (id)` (`eq_ref`) استفاده می‌کنند.
- روابط درون‌زبانی (`concept_relations`) و پیوندهای ترجمه بین‌زبانی (`translations`) کاملاً جدا باقی می‌مانند.
- هر ۳ فراخوانی `PersonalVocabularyService::hydrateConcepts()` (`src/Services/PersonalVocabularyService.php`) به `RELATION_SCOPE_PERSONAL` و `$userId` متصل شدند تا روابط شخصی هر کاربر به‌دقت حفظ و ایزوله شوند.

### ۳. محور ۲ — گزارش شمارشی فقط‌خواندنی برای علت مغایرت (بدون حذف هیچ داده‌ای)
- **علت ساختاری مغایرت:** در نسخه قبلی، `getManifest()` و `getGlobalRelations()` فقط `owner_user_id IS NULL` و `active = 1` را بررسی می‌کردند (بدون `status='published'`، `deleted_at IS NULL` و `language_code`), و `hydrateConcepts()` هیچ `INNER JOIN` و هیچ فیلتر `r.owner_user_id IS NULL` نداشت. بنابراین روابط متصل به مدخل‌های غیرفعال/پیش‌نویس/حذف‌نرم‌شده/شخصی/غیرِ هم‌زبان می‌توانستند از `Snapshot` نشت کنند.
- **ابزارهای تفکیک دقیق بدون حذف داده:**
  - `VocabularyQueryService::auditGlobalRelationsBreakdown($languageCode)` (همراه با اصلاح هم‌ترازی شمارنده `endpointMissingRow` بر حسب رابطه تا با سایر دلایل هم‌پوشان یکدست باشد).
  - مسیر احرازهویت‌شده `GET /api/v1/admin/diagnostics/snapshot/relations-audit` (`VocabularyController::relationsAudit()`) و دکمه **«ممیزی علت مغایرت روابط»** در پنل مدیریت (`web/js/core/api.js`، `web/js/main.js`، `web/js/ui/adminView.js`).
  - اسکریپت مستقل فقط‌خواندنی `database/audits/snapshot_relations_discrepancy_audit.sql` قابل اجرا در phpMyAdmin / MariaDB.
- **اصل عدم حذف:** هیچ رابطه‌ای از دیتابیس حذف یا تغییر داده نشده است. اعداد دقیق علت اختلاف ۶۳ و ۷۰ رابطه پس از استقرار و اجرای این ابزار روی دیتابیس زنده مشخص می‌شوند.

### ۴. محور ۳ — پوشش کامل ثبت خطا و تلاش مجدد کنترل‌شده
- **`SnapshotDiagnosticsLogger` (`src/Support/SnapshotDiagnosticsLogger.php`):** ثبت خطای نوشتن/قفل/تغییرنام در `error_log` (بدون پرتاب استثنا) و افزودن `logFileExists` و `logDirWritable` به گزارش پنل مدیریت.
- **`Router` (`src/Http/Router.php`) و `App` (`src/App.php`):** ساخت پیش‌دستانه `SnapshotDiagnosticsLogger` مستقل از دیتابیس و اتصال `setUnexpectedErrorHandler()` برای ثبت خطاهای غیرمنتظره در میدل‌ورها، ساخت کانتینر و اتصال PDO برای مسیرهای `/api/v1/vocabulary/snapshot`، `/changes` و `/relations` (بدون باز کردن اتصال جدید داخل کنترل‌کننده خطا).
- **`VocabularyController` (`src/Controllers/VocabularyController.php`):** افزودن پوشش تشخیصی کامل به `relations()`، جلوگیری از آلوده‌شدن لاگ با خطاهای `4xx ApiException` و پشتیبانی از پارامتر `lang` در `probeRelations()` و `relationsAudit()`.
- **`index.php`:** افزودن لایه نهایی `catch (\Throwable)` با پاسخ JSON امن (`INTERNAL_ERROR` + `correlationId`) و ثبت خطای بوت‌استرپ.

### ۵. محور ۴ — سازگاری نسخه، جایگزینی اتمی و ارتقای اسکریپت اعتبارسنجی
- **`web/js/core/sync.js`:**
  - افزودن و اکسپورت `isTransientReadError()` و `fetchWithReadRetry()`: حداکثر **`3` تلاش مجدد** با تأخیر افزایشی نمایی و Jitter تصادفی فقط برای خطاهای خواندنی و موقت (`status=0`/شبکه، `429`, `500`, `502`, `503`, `504`)؛ **عدم تلاش مجدد** روی خطاهای دائمی (`400`, `401`, `403`, `404`, `405`, `409`, `422`).
  - جمع‌آوری کامل صفحات در حافظه پیش از نوشتن در IndexedDB، بررسی یکسانی `revisionNumber` در تمام صفحات (حداکثر ۱ شروع مجدد تمیز در صورت تغییر نسخه حین دانلود)، عدم پیشبرد `cursor` قبل از تأیید پاسخ، و **حفظ کامل کاتالوگ سالم قبلی** در صورت شکست نهایی یا نقص تعداد مدخل‌ها.
- **`scripts/verify_snapshot_pagination.py`:** افزودن تلاش مجدد محدود (`--max-retries` تا سقف ۳)، تطبیق `revisionNumber` در تمام صفحات Snapshot و `/vocabulary/relations`، مقایسه `faContentRowsTotal` با `manifest.translationCount`، کنترل وجود هر دو انتهای رابطه در `seen_ids`، کنترل تقارن روابط دوسویه، کنترل نبود تکرار رابطه روی یک مدخل و برابری دقیق مجموعه شناسه‌های رابطه بین Snapshot و `/vocabulary/relations`.
- **آزمون‌ها:**
  - گسترش `tests/snapshot-relations-maria.php` برای پوشش قرارداد مشترک `es`/`fa`، ایزوله‌سازی روابط شخصی بین کاربر ۱ و ۲، تطبیق دقیق `auditGlobalRelationsBreakdown('es')` و `EXPLAIN` روی هر دو شاخه.
  - افزودن `tests/snapshot-resilience.test.mjs` و اتصال آن به `.github/workflows/deploy.yml`.
  - به‌روزرسانی `tests/test_stage2a_multilingual_audit.py` و `tests/test_v5_step5_cutover.py` و اصلاح `revisionNumber: 136` در ماک قدیمی `tests/domain-algorithms.test.mjs`.

### ۶. محدودیت محیط محلی و چک‌لیست تأیید پس از استقرار
- ابزارهای `php` و `mariadb` در این محیط نصب نیستند؛ `php -l`، `tests/run.php` و `tests/snapshot-relations-maria.php` پس از انتقال در GitHub Actions اجرا می‌شوند.
- پس از استقرار روی سرور زنده:
  1. سبزشدن `validate` و `validate-mariadb` در GitHub Actions.
  2. کلیک روی **«ممیزی علت مغایرت روابط»** و **«تست دو شاخه روابط»** در پنل مدیریت برای ثبت علت واقعی اختلاف ۶۳/۷۰ رابطه و تأیید `eq_ref` در `EXPLAIN`.
  3. اجرای `python3 scripts/verify_snapshot_pagination.py --base-url https://yadin.manico.es/yadin --limit 500` و تأیید `ok: true`.
  4. مرحله `2B` و مهاجرت `023*.sql` همچنان متوقف هستند.

---

## ۱۳. اصلاح ایزوله‌سازی مالکیت در `RELATION_SCOPE_PERSONAL` و بازبینی تمام بخش‌های `snapshot-relations-maria.php` (نسخه ۳.۴ — `2026-12-22`)

### ۱. علت شکست CI روی خط `220` (`tests/snapshot-relations-maria.php`)
- در `VocabularyQueryService::buildRelationValidityClause()`، شاخه `RELATION_SCOPE_PERSONAL` به‌طور مستقل شرط `(r.owner_user_id = ? OR r.owner_user_id IS NULL)` را می‌گذاشت. در نتیجه رابطه مختلط `112` (`r.owner_user_id IS NULL` با مبدأ عمومی `1` و مقصد شخصی `10` متعلق به کاربر `1`) هر دو بخش شرط را رد می‌کرد و همراه `[106, 111]` برگردانده می‌شد.

### ۲. اصلاح قرارداد (`src/Services/VocabularyQueryService.php`)
- شرط مالکیت در `RELATION_SCOPE_PERSONAL` به دو حالت کاملاً تفکیک‌شده اصلاح شد:
  1. **رابطه عمومی بدون مالک (`r.owner_user_id IS NULL`):** تنها زمانی معتبر است که **هر دو انتها** (`sc` و `tc`) عمومی (`owner_user_id IS NULL`)، منتشرشده (`status = 'published'`)، فعال (`active = 1`) و حذف‌نشده (`deleted_at IS NULL`) باشند.
  2. **رابطه شخصی (`r.owner_user_id = $ownerUserId`):** فقط برای همان کاربر مجاز است و هر دو انتها باید یا مدخل عمومی معتبر (`owner_user_id IS NULL AND status = 'published'`) یا مدخل شخصی فعال و حذف‌نشده متعلق به همان کاربر (`owner_user_id = $ownerUserId`) باشند.
- هیچ داده‌ای حذف نشده و رابطه `112` همچنان بدون تغییر در پایگاه داده باقی می‌ماند؛ همچنین معماری دو کوئری مستقل + `PDO::PARAM_INT` + `ksort` عددی کاملاً حفظ شده است.

### ۳. بازبینی تمام assertionهای پایین‌دست و پوشش چندکاربره
- در `tests/snapshot-relations-maria.php`:
  - انتظار خط `220` (`[106, 111]`) بدون تغییر حفظ شد.
  - داده‌های کاربر ۲ (مدخل `12`، رابطه شخصی `114` و رابطه نامعتبر بین‌کاربری `115` از کاربر ۱ به مدخل کاربر ۲) و هیدراتاسیون مدخل عمومی `1` با `RELATION_SCOPE_PERSONAL` اضافه شدند تا مسدودسازی متقابل بین کاربران و پذیرش `111` / رد `112` به‌طور کامل آزمایش شود.
  - با ردیابی دقیق خطوط `237` تا `254` مشخص شد که ردیف آزمایشی `113` (رابطه عمومی فعال `fa <-> fa`) طبق منطق واقعی `Manifest` قدیمی بدون فیلتر زبان، جزو `manifestLegacyActiveOnlyCount` (`8` به‌جای `7`) و `endpointWrongLanguage` (`2` به‌جای `1`) قرار می‌گیرد (`legacySnapshotMinusManifest = 2`، `relationsWithAnyInvalidEndpoint = 7`، `distinctInvalidEndpointIdsCount = 6`). تمام این شمارنده‌ها با `auditGlobalRelationsBreakdown('es')` و `snapshot_relations_discrepancy_audit.sql` تطبیق داده شدند.
- در `tests/test_stage2a_multilingual_audit.py` گارد ایستا برای ساختار جفت‌شده `RELATION_SCOPE_PERSONAL` و `3` پارامتر `PDO::PARAM_INT` افزوده شد.

---

## ۱۴. جمع‌بندی و بسته‌شدن مرحله 2A (`2026-12-22`)

- **وضعیت:** **مرحله 2A تکمیل و بسته شد.**
- **دستاوردهای تحویل‌شده در مرحله 2A:**
  - رفع ریشه‌ای خطای `HTTP 500` در `hydrateConcepts` با دو کوئری مستقل + `PDO::PARAM_INT` + `ksort` عددی.
  - هم‌ترازی کامل تعداد روابط `Manifest` و `Snapshot` (`17,593` رابطه) با قرارداد مشترک `buildRelationValidityClause()` و ایزوله‌سازی کامل مالکیت شخصی (`RELATION_SCOPE_PERSONAL`).
  - ابزار ممیزی فقط‌خواندنی SQL/ادمین برای تشخیص اختلاف شناسه‌های داخلی و عمومی (Dual-ID) و تأیید علت ریشه‌ای ۷ رابطه مهاجرت `017`.
  - تکمیل سیاست غیرمخرب `CONFIRMATION_REVIEW`، حفظ تاریخ‌های سررسید آینده، لایه پالایش فارسی و ارزیابی غیرچرخه‌ای `v3_fresh_draft`.
- **انتقال به مرحله بعدی:** با تأیید اجرای کامل، اصلاح ۷ رابطه در مهاجرت جداگانه `023_fix_migration017_dual_id_relations.sql` و پیاده‌سازی معماری مستقل فارسی (مرحله **2B**) در مهاجرت `024_stage2b_multilingual_learning_state.sql` و لایه‌های بک‌اند/وب/اندروید انجام شد. جزئیات کامل در **`docs/V5_STAGE2B_IMPLEMENTATION_REPORT.md`** ثبت شده است.


<!-- SOURCE_END: V5_MULTILINGUAL_STAGE2A_REPORT.md -->


---

<a id="src-v5-stage2a-persian-evaluation"></a>
## سند 16: `V5_STAGE2A_PERSIAN_EVALUATION.md` — ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (نسخه ۳)

- **نام فایل اصلی:** `docs/V5_STAGE2A_PERSIAN_EVALUATION.md`
- **تعداد خطوط:** `95` · **اندازه:** `8981` بایت · **SHA-256:** `34edfa1975da6f197699c66d8b87c9449ebdd48b8b642d03a6e82a950d7ef1fc`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STAGE2A_PERSIAN_EVALUATION.md sha256=34edfa1975da6f197699c66d8b87c9449ebdd48b8b642d03a6e82a950d7ef1fc bytes=8981 -->
# ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (مرحله 2A — نسخه ۳)

- **استقلال از داده اسپانیایی:** `spanishDataUsed = False`
- **تعادل‌سازی مصنوعی مراحل:** `False`
- **وضعیت اعتبارسنجی انسانی:** **`PENDING_REAL_HUMAN_REVIEW` (ادعای اعتبارسنجی انسانی قطعی نمی‌شود)**
- **ماهیت امتیاز (`rule_score`):** امتیاز خام قاعده‌مند `[0.0, 1.0]` (**غیرکالیبره‌شده — احتمال واقعی صحت نیست؛ `calibrated_probability = null`**)
- **منبع پیکره بسامد:** Prototype heuristic tiers informed by general Persian everyday/formal progression (no bundled external Bijankhan/Hamshahri frequency table is installed in this repository; statistical corpus-backed calibration is required in Stage 2B once live FA concepts are exported).
- **وضعیت کاتالوگ زنده:** live /api/v1/vocabulary/snapshot returns HTTP 500 for cursor=0|1|10000 while cursor=5000 and out-of-range return 200; cPanel-friendly authenticated admin diagnostics & live probe added in Stage 2A Rev 3.

## ۱. نتایج لایه مستقل پالایش پیش از طبقه‌بندی (`persian_preprocessing_stage2a.py`)

- کل رکوردهای خام ورودی از مخزن: **`1560`**
- حذف‌شده به‌عنوان نویز غیرواژگانی: **`868`**
  - `GRAMMAR_META_EXPLANATION`: **12**
  - `SPANISH_PROSE_OR_LATIN`: **831**
  - `SQL_FRAGMENT`: **25**
- تکرار دقیق نرمال‌شده حذف‌شده: **`48`**
- پذیرفته‌شده برای بررسی: **`644`** (تک‌مدخل تمیز آماده ارزیابی انتشار: **`189`**، مرکب/مبهم نگه‌داشته‌شده در صف جداگانه: **`455`**)
- خوشه‌های تنوع نگارشی/نیم‌فاصله (فقط گزارش، **صفر** ادغام خودکار): **`6`**

## ۲. ارزیابی غیرچرخه‌ای روی داده واقعی مخزن (تفکیک‌شده)

- هم‌پوشان با واژه‌نامه کالیبراسیون (کنار گذاشته شده از معیارها): **`16`**
- **مدخل‌های مستقل آماده انتشار (`CLEAN_STANDALONE`):** `173` — طبقه‌بندی‌شده: **`17`** (`9.83%`)، `UNCLASSIFIED`: **`156`**
- **صف مجزای مرکب/مبهم (`AMBIGUOUS_COMPOUND_HOLD` — خارج از معیار آماده انتشار):** `455` — طبقه‌بندی‌شده پیش از شکستن: `31`، `UNCLASSIFIED`: `424`

### ماتریس متقاطع مدخل‌های مستقل آماده انتشار (`مرحله × سختی پایه`)

| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD |
|---|---:|---:|---:|---:|---:|
| `2` | 2 | 2 | 0 | 0 | 0 |
| `4` | 1 | 0 | 1 | 0 | 0 |
| `5` | 1 | 0 | 1 | 0 | 0 |
| `9` | 10 | 0 | 8 | 0 | 2 |
| `14` | 2 | 0 | 2 | 0 | 0 |
| `17` | 1 | 0 | 0 | 0 | 1 |
| `UNCLASSIFIED` | 156 | 47 | 90 | 15 | 4 |

### دلایل `UNCLASSIFIED` روی مدخل‌های مستقل آماده انتشار
- `oov_single_word_missing_corpus_frequency`: **48**
- `insufficient_verified_persian_corpus_evidence`: **106**
- `unknown`: **2**

## ۳. مقایسه چند آستانه روی بنچمارک مستقل جدید (`v3_fresh_draft` — `48` نمونه)

> این مجموعه جدید **صفر** هم‌پوشانی با `STAGE_LEXICONS` و **صفر** هم‌پوشانی با ۴۸ نمونه نسخه ۲ دارد (بررسی‌شده با آزمون واحد). به دلیل نبود بازبینی انسانی واقعی، این جدول **پیش‌نویس فنی** است و ادعای اعتبارسنجی انسانی قطعی ندارد.

| آستانه | پوشش (`%`) | طبقه‌بندی‌شده | دقت مرحله دقیق | دقت `±۱` مرحله | دقت در بازه | `FP` | `FN` |
|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.35` | 25.0% | `12/48` | `0/12` (0.0%) | `3/12` (25.0%) | `7/12` (58.33%) | 0 | 18 |
| `0.45` | 25.0% | `12/48` | `0/12` (0.0%) | `3/12` (25.0%) | `7/12` (58.33%) | 0 | 18 |
| `0.55` | 25.0% | `12/48` | `0/12` (0.0%) | `3/12` (25.0%) | `7/12` (58.33%) | 0 | 18 |
| `0.65` | 25.0% | `12/48` | `0/12` (0.0%) | `3/12` (25.0%) | `7/12` (58.33%) | 0 | 18 |
| `0.75` | 20.83% | `10/48` | `0/10` (0.0%) | `2/10` (20.0%) | `6/10` (60.0%) | 0 | 20 |

### نمونه خروجی‌های `v3_fresh_draft` (آستانه آزمایشی `0.55`)

| # | متن فارسی | وضعیت موردانتظار | مرحله هدف | بازه هدف | پیش‌بینی | سختی | `rule_score` |
|---:|---|---|---:|---|---:|---|---:|
| 1 | ببخشید ساعت چند است | `CLASSIFIED` | `2` | `1–4` | `5` | `MEDIUM` | `0.81` |
| 2 | من گرسنه هستم | `CLASSIFIED` | `1` | `1–3` | `3` | `MEDIUM` | `0.79` |
| 3 | این صندلی خالی است | `CLASSIFIED` | `2` | `1–4` | `5` | `MEDIUM` | `0.81` |
| 4 | او برادر کوچک من است | `CLASSIFIED` | `2` | `1–4` | `5` | `MEDIUM` | `0.82` |
| 5 | اتوبوس الان می‌آید | `CLASSIFIED` | `3` | `1–5` | `2` | `EASY` | `0.79` |
| 6 | نان تازه خریدیم | `CLASSIFIED` | `3` | `2–5` | `1` | `EASY` | `0.79` |
| 7 | پنجره اتاق باز است | `CLASSIFIED` | `3` | `2–5` | `5` | `MEDIUM` | `0.81` |
| 8 | شماره تلفن شما چیست | `CLASSIFIED` | `3` | `2–6` | `5` | `MEDIUM` | `0.81` |
| 9 | جلسه ساعت ده شروع می‌شود | `CLASSIFIED` | `6` | `4–8` | `UNCLASSIFIED` | `MEDIUM` | `0.35` |
| 10 | پاسپورت من گم شده است | `CLASSIFIED` | `7` | `5–10` | `UNCLASSIFIED` | `VERY_HARD` | `0.35` |
| 11 | فقط با کارت پرداخت می‌کنم | `CLASSIFIED` | `6` | `4–9` | `UNCLASSIFIED` | `MEDIUM` | `0.29` |
| 12 | نباید اینجا پارک کنید | `CLASSIFIED` | `8` | `6–11` | `UNCLASSIFIED` | `HARD` | `0.32` |
| 13 | اگر باران ببارد نمی‌رویم | `CLASSIFIED` | `9` | `7–12` | `UNCLASSIFIED` | `HARD` | `0.25` |
| 14 | گزارش مالی هفته گذشته آماده شد | `CLASSIFIED` | `10` | `8–13` | `9` | `VERY_HARD` | `0.74` |
| 15 | بیمار نیاز به جراحی فوری دارد | `CLASSIFIED` | `13` | `11–15` | `UNCLASSIFIED` | `VERY_HARD` | `0.29` |
| 16 | نتیجه آزمایش فردا ارسال می‌شود | `CLASSIFIED` | `12` | `10–15` | `UNCLASSIFIED` | `MEDIUM` | `0.35` |
| 17 | چراغ راهنمایی قرمز شد | `CLASSIFIED` | `11` | `9–14` | `14` | `VERY_HARD` | `0.84` |
| 18 | راننده موظف به بستن کمربند است | `CLASSIFIED` | `13` | `11–16` | `UNCLASSIFIED` | `MEDIUM` | `0.27` |
| 19 | قرارداد اجاره برای یک سال تمدید شد | `CLASSIFIED` | `13` | `11–16` | `9` | `VERY_HARD` | `0.74` |
| 20 | شکایت رسمی به دادگاه ارائه شد | `CLASSIFIED` | `14` | `12–17` | `UNCLASSIFIED` | `VERY_HARD` | `0.33` |
| 21 | این بند قرارداد قابل فسخ است | `CLASSIFIED` | `15` | `13–18` | `UNCLASSIFIED` | `MEDIUM` | `0.27` |
| 22 | با عنایت به مصوبه اخیر مهلت تمدید گردید | `CLASSIFIED` | `17` | `15–19` | `UNCLASSIFIED` | `VERY_HARD` | `0.18` |
| 23 | بدین‌وسیله مراتب قدردانی خود را اعلام می‌داریم | `CLASSIFIED` | `18` | `16–20` | `17` | `VERY_HARD` | `0.80` |
| 24 | ارزیابی همبستگی متغیرها در رگرسیون خطی | `CLASSIFIED` | `17` | `15–20` | `UNCLASSIFIED` | `MEDIUM` | `0.27` |
| 25 | واکنش اکسیداسیون در شیمی آلی | `CLASSIFIED` | `18` | `16–20` | `UNCLASSIFIED` | `MEDIUM` | `0.24` |
| 26 | تحلیل معرفت‌شناختی متن کلاسیک | `CLASSIFIED` | `19` | `17–20` | `UNCLASSIFIED` | `MEDIUM` | `0.18` |
| 27 | تورم سالانه بر قدرت خرید اثر گذاشت | `CLASSIFIED` | `11` | `8–14` | `UNCLASSIFIED` | `VERY_HARD` | `0.28` |
| 28 | کارت بانکی من مسدود شده است | `CLASSIFIED` | `9` | `6–12` | `UNCLASSIFIED` | `VERY_HARD` | `0.33` |
| 29 | بلیت قطار را اینترنتی رزرو کردم | `CLASSIFIED` | `6` | `4–9` | `UNCLASSIFIED` | `VERY_HARD` | `0.33` |
| 30 | لطفا قبض برق را پرداخت کنید | `CLASSIFIED` | `7` | `5–10` | `UNCLASSIFIED` | `MEDIUM` | `0.32` |
| 31 | آویشن شیرازی تازه | `UNCLASSIFIED` | `-` | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.27` |
| 32 | کوزه سفالی لعاب‌دار | `UNCLASSIFIED` | `-` | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` |
| 33 | زنجبیل پرورده | `UNCLASSIFIED` | `-` | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` |
| 34 | هل سبز اکبر | `UNCLASSIFIED` | `-` | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.27` |
| 35 | گل‌گاوزبان کوهی | `UNCLASSIFIED` | `-` | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` |

<!-- SOURCE_END: V5_STAGE2A_PERSIAN_EVALUATION.md -->


---

<a id="src-v5-stage2b-implementation-report"></a>
## سند 17: `V5_STAGE2B_IMPLEMENTATION_REPORT.md` — گزارش اجرای مرحله 2B و اصلاح هفت رابطه مهاجرت 017

- **نام فایل اصلی:** `docs/V5_STAGE2B_IMPLEMENTATION_REPORT.md`
- **تعداد خطوط:** `149` · **اندازه:** `22896` بایت · **SHA-256:** `11d217f2c7411eaf642178ab9566b9474df86fed58a4bd8fc84d8feef8715a5f`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_STAGE2B_IMPLEMENTATION_REPORT.md sha256=11d217f2c7411eaf642178ab9566b9474df86fed58a4bd8fc84d8feef8715a5f bytes=22896 -->
# گزارش اجرای مرحله 2B و اصلاح هفت رابطه مهاجرت 017

- **تاریخ:** `2026-12-22`
- **وضعیت:** **پیاده‌سازی مهاجرت‌های جداگانه `023` و `024`، اصلاحات بک‌اند، وب، مرجع اندروید و آزمون‌ها تکمیل شد.**
- **محدوده ایمنی:**
  - مهاجرت‌های قبلاً اجراشده (`001` تا `022`) دست‌نخورده باقی مانده‌اند.
  - اصلاح هفت رابطه معیوب (`023`) کاملاً از مهاجرت سوابق یادگیری مرحله 2B (`024`) جدا نگه داشته شده است.
  - هیچ ردیفی از `user_learning_states`، `user_difficulty_states` یا `user_card_state` حذف یا بازنویسی کور نمی‌شود و هیچ مرحله `LEARNED` به‌صورت خودکار تنزل داده نمی‌شود.
  - هیچ ابزار تشخیصی جانبی جدیدی اضافه نشده است.

---

## ۱. مهاجرت `023`: اصلاح هفت رابطه معیوب مهاجرت `017`

- **فایل:** `database/migrations/023_fix_migration017_dual_id_relations.sql`
- **تغییرات دقیق:**
  - **۶ رابطه با اصلاح `source_concept_public_id` / `target_concept_public_id` مطابق `concepts.public_id`:**
    `0b0eb7c7` (`subió → Subir`)، `af0e25d4` (`dependen → depender`)، `c71ed12c` (`indican → indicar`)، `61d7bd9c` (`participan → participar`)، `3fcea680` (`gustan → Gustar`)، `7530540d` (`Quitan → quitar`).
  - **۱ رابطه با اصلاح جهت و هر دو UUID:**
    `e3c3747e-fd85-49f5-af4b-9a01db115a46` (`prometen → Prometer` با `is_bidirectional = 0` و `relation_type = 'INFLECTED_FORM'`).
- **تضمین‌های ایمنی و همگام‌سازی:**
  - اجرای تراکنشی (`START TRANSACTION ... COMMIT`) با جداول موقت `y023_spec` و `y023_touched`.
  - اتصال سخت‌گیرانه `INNER JOIN` روی مدخل‌های فعال عمومی `es` (بدون هیچ `COALESCE` fallback).
  - محافظت در برابر برخورد یکتایی `uq_concept_relations_edge`.
  - افزایش `version` فقط برای ردیف‌های واقعی تغییریافته.
  - ثبت تک‌باره نسخه کاتالوگ `fix_023_dual_id_relations` در `vocabulary_revisions` (فقط در صورت تغییر واقعی) و ثبت مدخل‌های درگیر در `vocabulary_changes` تا دستگاه‌ها در همگام‌سازی افزایشی نسخه اصلاح‌شده را دریافت کنند.
  - کاملاً قابل اجرای مجدد (idempotent): اجرای دوم هیچ نسخه جدیدی نمی‌سازد و `version` را دوباره بالا نمی‌برد.
- **اصلاح فیکسچر آزمون:** شناسه کپی‌شده اشتباه `subió` در `tests/review138-maria.php` (خطوط ۹۶ و ۱۴۰) با UUID واقعی `2ee77e0b-c7e1-4a20-a837-7a42e7522ca0` جایگزین شد.

---

## ۲. مهاجرت `024`: معماری یادگیری مستقل فارسی و اسپانیایی (مرحله 2B)

- **فایل:** `database/migrations/024_stage2b_multilingual_learning_state.sql`
- **تغییرات ساختاری (افزایشی و بدون تخریب):**
  - افزودن ستون‌های `prompt_entry_id`، `prompt_language`، `confirmation_status` (`NONE|PENDING_CONFIRMATION|CONFIRMED|CONFIRMED_ADJUSTED`)، `protected_legacy_stage` و `confirmation_due_day` به `user_card_state` و تعریض `target_language` به `VARCHAR(12)` (بدون `AFTER <ستون جدید>` و بدون ستون محاسباتی روی ستون جدید).
  - پرکردن اولیه `prompt_entry_id` و `prompt_language` از جدول مرجع `concepts.language_code`.
  - ایجاد کلید یکتای استاندارد `uq_user_card_state_prompt_target (user_id, prompt_entry_id, target_language)` و ایندکس‌های ترکیبی مرور/تأیید، ضمن حفظ کلید قبلی `uq_user_card_state_key` برای امکان بازگشت امن.
  - ایجاد و پرکردن جدول حسابرسی غیرمخرب `user_card_state_reconciliation` برای حفظ ۱:۱ تمام ردیف‌های فعال `REVERSE` (شامل `ALREADY_FA_KEYED`، `MAPPED_EXACT`، `AMBIGUOUS_COMPOUND`، `UNRESOLVED`، `INVALID_TARGET_LANGUAGE`، `CONFIRMATION_REVIEW`) و ثبت ردیف‌های `NORMAL` با `target_language` نامعتبر.
  - علامت‌گذاری برخوردهای `N-to-1` به‌صورت `PENDING_CONFIRMATION` با حفظ `protected_legacy_stage` و `confirmation_due_day` (بدون تحمیل سررسید فوری و بدون تنزل `LEARNED`).

---

## ۳. تغییرات بک‌اند PHP

- **`src/Services/SyncService.php`:**
  - افزودن تشخیص ستون‌های مهاجرت `024` (`userCardStateHasPromptColumns`)، خواندن زبان از جدول `concepts` (`lookupConceptLanguage`) و اعتبارسنجی جفت زبان (`resolveLanguagePair` با رد `promptLanguage === targetLanguage`).
  - حذف تمام ۴ شرط سخت‌کدشده `$direction === 'REVERSE' ? 'es' : 'fa'`.
  - خواندن و نوشتن `prompt_entry_id` و `prompt_language` در همگام‌سازی و افزودن `promptEntryId` و `promptLanguage` به لاگ تغییرات در تمام شاخه‌های `INSERT` و `UPDATE` متد `applyUserCardState()`.
  - حفظ سازگاری عقب‌رو با کلید قدیمی در صورت اجرای کد پیش از `024`.
- **`src/Services/VocabularyQueryService.php`:** پارامتری‌کردن `language_code` در `getChanges()` (جایگزینی `c.language_code = 'es'`).
- **`src/Services/PersonalVocabularyService.php`:** پارامتری‌کردن `language_code` در `create()` و `update()` (پشتیبانی از مدخل شخصی فارسی و اسپانیایی).
- **`src/Services/StorageDiagnosticsService.php` و `src/Services/DatabaseMaintenanceService.php`:** جایگزینی `NOW()` با `UTC_TIMESTAMP()` روی `mysql` برای رفع خطای مقایسه زمانی توکن‌ها و نگهداری.

---

## ۴. تغییرات موتور مستقل فارسی در وب و مرجع اندروید

- **وب (`web/js/domain/bilingualReview.js`، `web/js/core/reviewEngine.js`، `web/js/main.js`):**
  - استقلال کامل فراداده‌های مدخل فارسی (`priorityStage`، `grammarRole`، `isNegative`، `categoryId`، `categoryIds`، `entryType`، `defaultDifficulty`) بدون به ارث بردن `priorityStage` اسپانیایی.
  - رد صریح جفت زبان یکسان (`promptLanguage === targetLanguage`) و پرتاب خطای واضح هنگام خالی بودن کاتالوگ فارسی در حالت `REVERSE` دوزبانه.
  - پیاده‌سازی انتخابگر فقط‌خواندنی و متقارن `collectOppositePracticedPromptIds()` و اولویت‌بندی سه‌باکتی دوطرفه (باکت ۱: سررسیدهای فوری مسیر فعال، باکت ۲: واجد شرایط متصل به تمرین جهت مقابل، باکت ۳: سایر واجد شرایط).
  - رفع باگ برش زودهنگام `prioritizeReviewPool` پیش از باکت‌بندی، و پشتیبانی صحیح از مدخل‌های نرمال‌شده `esById` در جلسه `NORMAL` دوزبانه.
  - رفع قرارداد `buildQuizQuestion ↔ buildBilingualQuizQuestion` (`mode === 'FLASHCARD'`، `.prompt`/`.answer`، ارسال `shuffle`، افزودن `combinedAnswerDisplay`).
  - اتصال `computeDashboardStats` در `main.js` به `bilingualCatalog` و `currentUserId` برای شمارش صف یکتای فارسی در `REVERSE`.
- **اندروید مرجع (`android-reference/`):**
  - `BilingualReviewEngine.kt`: استفاده انحصاری از `promptConcept.priorityStage` برای واجد شرایط بودن و `minPriorityStage` (به‌جای نشت مرحله `target` اسپانیایی در `REVERSE`).
  - `LearningEligibilityQueryBuilder.kt`: پارامتری‌کردن `promptLanguage` به‌جای `c.languageCode = 'es'`.
  - `ReviewRepository.kt`: هدایت جلسات `REVERSE` دوزبانه در `createFilteredSession` به `loadDeduplicatedReversePromptQueue()`.
  - `LibraryScreen.kt`: جابه‌جایی صحیح متن مبدأ و مقصد در `WordItemCard` هم‌زمان با تغییر پرچم در جهت `REVERSE` و تنظیم جهت‌چین `LTR/RTL` متناسب با متن هر ردیف.
  - `BilingualReviewEngineTest.kt`: افزودن پارامتر اختیاری `stage` به سازنده تستی `fa(...)` و تعیین مستقل `stage = 1` برای `fa-khane`.

---

## ۵. نتایج واقعی آزمون‌ها و محدودیت محیط محلی

| مجموعه آزمون | نتیجه |
|---|---|
| `node --test tests/multilingual-priority-and-acceptance.test.mjs tests/bilingual-review.test.mjs tests/domain-algorithms.test.mjs tests/snapshot-resilience.test.mjs` | **`85/85` موفق** |
| `python3 -m unittest -v tests/test_multilingual_audit.py tests/test_stage2a_multilingual_audit.py` | **`21/21` موفق** |
| `node --check` روی فایل‌های JS ویرایش‌شده | **موفق (۰ خطا)** |
| بررسی توازن جداکننده‌های PHP روی ۷ فایل ویرایش‌شده/جدید | **`PHP_DELIMITERS_OK 7`** |
| `php -l`، `tests/run.php`، `tests/stage2b-migration-maria.php` (آزمون MariaDB `023` و `024`) و بیلد/تست Gradle اندروید | **در این محیط ابزارهای `php`، `mariadb` و Gradle نصب نیستند؛ در GitHub Actions CI اجرا می‌شوند.** |

- فایل جدید `tests/stage2b-migration-maria.php` و آزمون‌های `tests/multilingual-priority-and-acceptance.test.mjs` و `tests/test_multilingual_audit.py` به `.github/workflows/deploy.yml` متصل شدند.

---

## ۶. طرح بازگشت (Rollback) و گام‌های استقرار

1. پس از انتقال به GitHub، سبزشدن هر دو شغل `validate` و `validate-mariadb` (شامل `tests/stage2b-migration-maria.php`) باید تأیید شود.
2. **بازگشت در سطح اپلیکیشن:** در صورت بروز هرگونه خطای همگام‌سازی یا نمایش، متغیر `V5_BILINGUAL_REVIEW_MODE` همچنان قابل بازگشت به `shadow` یا `legacy` است؛ کلید قدیمی `uq_user_card_state_key` و تمام ردیف‌های قبلی `user_card_state` حفظ شده‌اند.
3. **بازگشت مهاجرت `023`:** چون فقط ۷ ردیف شناخته‌شده اصلاح می‌شوند و نسخه کاتالوگ `fix_023_dual_id_relations` ثبت شده است، پیش از استقرار روی سرور زنده تهیه نسخه پشتیبان MariaDB توصیه می‌شود.
4. **ممیزی پس از استقرار:** اجرای `scripts/verify_snapshot_pagination.py` روی کاتالوگ زنده باید صفر شناسه عمومی مفقود را تأیید کند.

---

## ۷. اصلاح خطاهای CI پس از پیاده‌سازی مرحله 2B (`2026-12-22`)

1. **خطای MariaDB در `tests/stage2a-sql-audit-maria.php:43`:**
   - **علت ریشه‌ای:** این آزمون تمام فایل‌های `database/migrations/` (شامل `023` و `024`) را اجرا می‌کرد و سپس با محدودیت قدیمی مرحله 2A هنگام دیدن فایل `023*` خطا می‌داد.
   - **اصلاح:** ایجاد دایرکتوری موقت ایزوله شامل صرفاً مهاجرت‌های پیش از `023` (`001..022`) برای آزمون Stage 2A (با پاک‌سازی در `finally`)، در حالی که `tests/stage2b-migration-maria.php` مهاجرت‌های `023` و `024` را به‌صورت مستقل آزمون می‌کند. همچنین `tests/stage2b-migration-maria.php` از `MigrationRunner::splitSqlStatements()` به‌جای `explode(';')` استفاده می‌کند تا با اجرای تولیدی کاملاً همسان باشد.
   - **پاک‌سازی ارجاعات قدیمی:** توضیح قدیمی `no 023*.sql` در docstring فایل `tests/test_stage2a_multilingual_audit.py` و وضعیت قدیمی توقف در `docs/V5_REMAINING_TASKS.md` به‌روزرسانی شدند.

2. **خطای اندروید در `V5CutoverConfigTest.kt:153` (`buildReversePromptQueueDeduplicatesAndSyncPayloadOmitsDeprecatedColumns`):**
   - **علت ریشه‌ای:** در مرحله 2B، `BilingualReviewEngine.kt` به درستی به ارث بردن `priorityStage` از مقصد اسپانیایی را برای کارت فارسی (`REVERSE`) متوقف کرد؛ اما فیکسچر آزمون `fa-home` و `fa-book` را بدون `priorityStage` (`null`) ساخته بود، بنابراین هر دو با `Int.MAX_VALUE` و سپس نام شناسه (`fa-book` قبل از `fa-home`) مرتب می‌شدند.
   - **اصلاح منطق واقعی و هم‌ترازی Sync:**
     - `BilingualReviewEngine.kt`: محاسبه `promptStage` و `inStageFilter` یک‌بار بیرون حلقه لینک‌ها (تطابق دقیق با `bilingualReview.js`) و اعتبارسنجی `target.languageCode == expectedTargetLang` حین یکتاسازی `validTargets`.
     - `SyncPayloadBuilder.kt`، `CloudSyncManager.kt` و `SyncService.php`: افزودن/پذیرش فیلد `promptEntryId` در کنار `conceptId` برای سازگاری عقب‌رو، بدون هاردکد کردن زبان از روی جهت و بدون ستون‌های منسوخ‌شده.
     - `V5CutoverConfigTest.kt`: تعیین `priorityStage` مستقل برای `fa-home` (`1`) و `fa-book` (`3`) همراه با مراحل متضاد اسپانیایی (`10`، `20` و `1`) و لینک تکراری برای اثبات یکتاسازی و عدم نشت مرحله اسپانیایی، و افزودن آزمون مستقل `reverseQueueNeverInheritsSpanishTargetStageWhenPersianStageIsNull`.

3. **تأیید محلی انجام‌شده:** `python3 -m unittest` (`34/34` موفق)، `node --test` (`85/85` موفق)، توازن جداکننده‌های PHP (`3/3`) و Kotlin (`4/4`) موفق. آزمون‌های MariaDB و Gradle در GitHub Actions CI اجرا و تأیید می‌شوند.

4. **اصلاح بعدی آزمون `tests/stage2b-migration-maria.php` و ارزیابی کلید قدیمی `uq_user_card_state_key`:**
   - **علت خطای MariaDB (`1062 Duplicate entry '10-201-REVERSE'`):** ردیف‌های اول و ششم داده آزمایشی هر دو از `concept_id = 201` و `direction = 'REVERSE'` استفاده می‌کردند که با کلید یکتای قدیمی `uq_user_card_state_key (user_id, concept_id, direction)` تعارض داشت.
   - **اصلاح فیکسچر و پیشگیری از خطای متوالی بعدی:**
     - تعریف مدخل مستقل اسپانیایی `205` (`lang_err`, UUID: `80000000-0000-4000-8000-000000000205`) برای سناریوی `INVALID_TARGET_LANGUAGE`.
     - **کشف پیشگیرانه:** ستون‌های `created_at` و `updated_at` در جدول `user_card_state` از نوع `DATETIME NOT NULL` هستند اما فیکسچر عدد صحیح `1000` را ارسال می‌کرد (ریسک خطای `1292 Incorrect datetime value` در حالت Strict MariaDB بلافاصله پس از رفع خطای `1062`)؛ تمام ردیف‌ها با مقدار معتبر `'2026-12-20 10:00:00'` اصلاح شدند.
     - افزودن راستی‌آزمایی‌های صریح برای `resolved_prompt_entry_id = NULL` روی ردیف `205`، استخراج `prompt_language` از `concepts.language_code` (نه حدس از `direction`)، `resolved_prompt_entry_id = 301` روی ردیف فارسی، و حضور هم‌زمان هر دو کلید یکتای `uq_user_card_state_prompt_target` و `uq_user_card_state_key`.
   - **ارزیابی معماری کلید قدیمی `uq_user_card_state_key` برای توسعه چندزبانه:**
     - در فاز گذار مرحله **2B** (جفت فعلی `es ↔ fa`)، حفظ `uq_user_card_state_key` کنار `uq_user_card_state_prompt_target` عمدی و ایمن است تا امکان بازگشت آنی و سازگاری با دوگانه‌نویسی قدیمی (`SyncService.php`) حفظ شود؛ بنابراین **حذف نشد**.
     - در توسعه آینده به **۳ زبان یا بیشتر** (مثلاً `fa → es` و `fa → en` روی یک مدخل فارسی)، کلید قدیمی `uq_user_card_state_key (user_id, concept_id, direction)` **مانع** درج ردیف دوم با `target_language` متفاوت خواهد شد (و کلیدخوانی/دوگانه‌نویسی قدیمی در `SyncService.php` خطوط `1360`، `1395` و `1732` نیز هنوز بر پایه `(concept_id, direction)` است).
     - **برنامه اصلاح نهایی:** حذف `uq_user_card_state_key` و مهاجرت کامل مسیرهای `SyncService.php` به `(prompt_entry_id, target_language)` باید در یک مهاجرت افزایشی جداگانه پس از بازنشستگی کامل کلاینت‌های قدیمی و `V5_LEGACY_DUAL_WRITE` (همراه با نسخه پشتیبان MariaDB) انجام شود.

5. **تطابق امن Checksum برای تفاوت‌های صرفاً نگارشی در `database/MigrationRunner.php`:**
   - **بررسی فایل‌های فعلی روی دیسک:** تمام ۲۴ مهاجرت (`001..024`) در نسخه فعلی مخزن با پایان خط `LF`، بدون `UTF-8 BOM` و دارای یک خط جدید پایانی ذخیره شده‌اند (`021` با پیشوند خام `67d318bb876a` و نرمال‌شده `4df66cae23ad`).
   - **پیاده‌سازی در `database/MigrationRunner.php`:**
     - افزودن متدهای ایستا `computeRawChecksum()`، `normalizeForChecksum()`، `computeNormalizedChecksum()` و `checksumMatches()`.
     - پذیرش فقط ۱۲ حالت صرفاً نگارشی معادل با هش خام ثبت‌شده قبلی: ترکیب `UTF-8 BOM` (بودن/نبودن)، پایان خط (`LF`/`CRLF`/`CR`) و خط جدید پایانی فایل (بودن/نبودن).
     - عدم تغییر یا بازنویسی خودکار `schema_migrations.checksum`، عدم اجرای مجدد مهاجرت‌های قبلاً اجراشده، و ثبت هش خام (`computeRawChecksum`) برای مهاجرت‌های جدید جهت حفظ سازگاری کامل با `AdminSetupService.php`.
     - رد سخت‌گیرانه هرگونه تغییر واقعی در SQL، کامنت، کوتیشن یا فاصله داخلی (حتی یک فاصله یا خط خالی میانی) همراه با نمایش پیشوند ۱۲ کاراکتری `recorded=`، `disk=` و `normalized=` در پیام خطا (بدون افشای محتوای SQL).
   - **نکته مهم درباره خطای زنده مهاجرت `021`:** اگر علت اختلاف روی سرور صرفاً `CRLF`/`LF`، `BOM` یا خط جدید پایانی باشد، این اصلاح بدون اجرای مجدد `021` یا تغییر جدول `schema_migrations` ادامه مهاجرت‌ها (`023`/`024`) را باز می‌کند؛ اما اگر سرور نسخه محتوایی قدیمی‌تری از `021` را اجرا کرده باشد (مثلاً پیش از حذف `@tmp_id`/`@tmp_pub` و جایگزینی با `UPDATE concept_relations r`)، `MigrationRunner` عمداً همچنان متوقف می‌شود تا از بازنویسی ناخواسته جلوگیری کند و با چاپ پیشوندهای هش، امکان تطابق دستی/پین‌شده ایمن را فراهم سازد.
   - **آزمون رگرسیون:** تست‌های پذیرش تفاوت‌های `CRLF`، `BOM+CRLF`، `CR` و خط جدید پایانی (بدون اجرای مجدد و بدون بازنویسی هش دیتابیس)، رد تغییرات محتوایی/کامنت/فاصله داخلی، و اجرای مهاجرت جدید بعدی در `tests/run.php` تکمیل شدند.
   - **تأیید محلی:** بررسی توازن جداکننده‌ها و شبیه‌سازی دقیق الگوریتم روی بایت‌های واقعی `021`، و `34/34` آزمون پایتون موفق بودند؛ اجرای کامل `php tests/run.php` در GitHub Actions CI انجام می‌شود.

6. **سازگاری صریح و پین‌شده برای جفت هش تاریخی و فعلی مهاجرت `021`:**
   - **ریشه قطعی خطای سرور (تأییدشده از تاریخچه GitHub):** تفاوت محتوایی ناشی از انتقال ایجاد ستون `active_unique_hash` به یک دستور `ALTER TABLE` مستقل پس از `backfill` بود (نه `BOM` یا `CRLF`).
   - **جفت هش دقیق پین‌شده در `database/MigrationRunner.php`:**
     - فایل: `021_bilingual_concepts_and_translations.sql`
     - SHA-256 تاریخی ثبت‌شده در دیتابیس زنده: `f29232e35a7659e624976c57716151a725368ef2571a5b5c04c499ec4f955209`
     - SHA-256 فعلی روی دیسک: `67d318bb876a8d9616134139b0e7a45d5b161a5e49c954eb0a9700a5973cb272`
   - **شرط اجباری راستی‌آزمایی ساختار قبل از پذیرش:** در `verifyMigration021ActiveUniqueHashSchema()` روی MariaDB/MySQL بررسی می‌شود که ستون `concepts.active_unique_hash` از نوع `CHAR(64)` و `STORED GENERATED` با عبارت شامل `sha2`، `owner_user_id`، `language_code`، `full_text`، `deleted_at` و `active` وجود داشته باشد **و** ایندکس یکتای تک‌ستونه `uq_concepts_active_scope_lang_hash` (`NON_UNIQUE = 0`) دقیقاً روی `active_unique_hash` فعال باشد.
   - **تضمین‌های امنیتی:** مهاجرت `021` مجدداً اجرا نمی‌شود، `schema_migrations.checksum` تغییر نمی‌کند، کنترل عمومی checksum برای سایر فایل‌ها و سایر هش‌ها کاملاً فعال می‌ماند، و هیچ ابزار تشخیصی جدیدی ایجاد نشد.
   - **آزمون رگرسیون (`tests/run.php`):** سناریوهای نبود ستون، نبود ایندکس، ایندکس غیریکتا، قبولی در ساختار صحیح (بدون اجرای مجدد `021` و بدون تغییر هش، همراه با اجرای `022`)، رد هش تاریخی نامعتبر، رد تغییر فایل دیسک و رد نام فایل متفاوت اضافه شدند.
   - **تأیید محلی:** بررسی توازن جداکننده‌ها و آزمون واقعی `PRAGMA table_xinfo`/`index_list`/`index_info` روی SQLite موفق بود؛ اجرای کامل PHP و MariaDB در GitHub Actions CI انجام می‌شود.




<!-- SOURCE_END: V5_STAGE2B_IMPLEMENTATION_REPORT.md -->


---

<a id="src-v5-multilingual-stages3-5-completion-report"></a>
## سند 18: `V5_MULTILINGUAL_STAGES3_5_COMPLETION_REPORT.md` — گزارش جامع تکمیل مراحل ۳، ۴ و ۵ معماری یادگیری چندزبانه

- **نام فایل اصلی:** `docs/V5_MULTILINGUAL_STAGES3_5_COMPLETION_REPORT.md`
- **تعداد خطوط:** `142` · **اندازه:** `15190` بایت · **SHA-256:** `ad7ac4f969a2f407a8119f94235c507dd67a98fdfe50662d4077de00296e6671`
- **وضعیت حفظ محتوا:** متن کامل بدون حذف یا خلاصه‌سازی

<!-- SOURCE_START: V5_MULTILINGUAL_STAGES3_5_COMPLETION_REPORT.md sha256=ad7ac4f969a2f407a8119f94235c507dd67a98fdfe50662d4077de00296e6671 bytes=15190 -->
# گزارش جامع تکمیل مراحل ۳، ۴ و ۵ معماری یادگیری چندزبانه (v5)
## Yadin Multilingual Learning Architecture — Stages 3, 4 & 5 Completion Report

تاریخ: `2026-12-22`  
وضعیت پروژه: **پیاده‌سازی کامل در هر سه لایه سرور، وب و اندروید؛ ۱۰۰٪ آزمون‌های خودکار سبز**  
نسخه کاتالوگ سرور: **۱۴۵** | مغایرت شناسه‌های دوگانه: **۰** | مهاجرت‌های اجراشده: **001 تا 024**

---

## ۱. خلاصه اجرایی

پیرو اعمال موفق مهاجرت‌های `023_fix_migration017_dual_id_relations.sql` و `024_stage2b_multilingual_learning_state.sql` روی سرور عملیاتی و دستیابی به نسخه کاتالوگ ۱۴۵ با صفر مغایرت، تمامی بخش‌های باقی‌مانده از مراحل ۳، ۴ و ۵ طبق سند مرجع `docs/MULTILINGUAL_LEARNING_AUDIT.md` به‌طور کامل و متقارن در هر سه لایه **سرور (PHP)**، **کلاینت وب (JavaScript)** و **کلاینت اندروید (Kotlin/Compose)** پیاده‌سازی و راستی‌آزمایی شدند.

تمامی تصمیمات پایه‌ای زیر رعایت گردیده‌اند:
1. **عدم دست‌کاری مهاجرت‌های اجراشده:** هیچ‌یک از مهاجرت‌های `001` تا `024` ویرایش نشدند و صحت Checksum در `schema_migrations` کاملاً حفظ شده است.
2. **حفظ ایمنی و جداول قدیمی:** هیچ جدول قدیمی (`contents`، `user_learning_states`، `user_difficulty_states`) و قیدهای قدیمی حذف نشدند و سازوکار نوشتن دوگانه (`legacyDualWrite = true`) در تمام لایه‌ها فعال است.
3. **استقلال کامل زبان‌ها:** یادگیری در جهت فارسی به اسپانیایی (`REVERSE`) کاملاً مستقل از جهت اسپانیایی به فارسی (`NORMAL`) است و وضعیت کارت‌ها بر پایه کلید یکتای `(user_id, prompt_entry_id, target_language)` ذخیره و همگام‌سازی می‌شود.
4. **اولویت سه‌باکتی جهت مقابل:** تمرین در یک جهت، به عنوان نشانه آشنایی، اولویت انتخاب کارت در جهت مقابل را در سه باکت (۱: سررسید ضروری جاری، ۲: سابقه تمرین جهت مقابل، ۳: کارت‌های عادی) بدون ایجاد رویداد کاذب یا جهش سررسید ارتقا می‌دهد.

---

## ۲. جزئیات تغییرات پیاده‌سازی‌شده به تفکیک لایه‌ها

### الف) لایه سرور (PHP / MariaDB)

1. **انطباق هوشمند کلید وضعیت کارت (`src/Services/SyncService.php`):**
   - افزودن تابع کمکی `findUserCardStateRow(int $userId, int $promptEntryId, string $targetLanguage, ?int $conceptId = null, ?string $direction = null)`:
     - ابتدا در صورت وجود ستون‌های مرحله ۲B (`prompt_entry_id` و `target_language`) با کلید مدرن کوئری می‌زند.
     - در صورت عدم یافتن، با کلید سنتی `(user_id, concept_id, direction)` جستجو می‌کند تا هیچ ردیف مهاجرت‌یافته یا جدیدی از دست نرود.
   - یکپارچه‌سازی متدهای `dualWriteUserCardStateFromLearning`، `dualWriteUserCardStateFromDifficulty` و `recordUserCardStateAttempt` با این متد برای جلوگیری کامل از خطای تکرار کلید یا مغایرت شناسه‌ها.

2. **گزارش‌گیری آشتی بدون افشای داده‌های شخصی (`src/Services/SyncService.php`):**
   - در متد `getCutoverStatus()`، فیلد `reconciliationSummary` اضافه شد که آمار تجمیعی جدول `user_card_state_reconciliation` (تعداد کل، موارد منطبق، مبهم و معلق) را بدون هیچ داده حساسی در خروجی `/api/v1/ready` بازتاب می‌دهد.

3. **حفظ استانداردهای زمانی MariaDB:**
   - استفاده یکدست از `UTC_TIMESTAMP()` در تمام کوئری‌های عیب‌یابی و نگهداری دیتابیس جهت تطابق با محیط‌های ابری مختلف.

---

### ب) لایه کلاینت وب (JavaScript / IndexedDB)

1. **مدیریت استخر پرسش و آمار دقیق پیشخوان (`web/js/core/reviewEngine.js`):**
   - ایجاد و صادر کردن تابع `resolveActivePromptPool({ concepts, direction, settings, v5CutoverMode, serverCutover, bilingualCatalog, currentUserId })`.
   - به‌روزرسانی `computeDashboardStats` برای استفاده از `resolveActivePromptPool`؛ در جهت `REVERSE`، آمار و مراحل لایتنر دقیقاً بر اساس ۲۵٬۰۳۷ مدخل یکتای فارسی محاسبه می‌شوند.
   - اصلاح شاخه `shadow` در `buildQuizQuestion` با ارسال تابع `shuffle` صحیح و محاسبه دقیق فلگ و دلیل `v5FallbackFlashcard`.
   - حفظ ساختار خروجی نسخه قدیمی در شاخه `legacy` با عدم تزریق `cutoverEngine` (حفظ مقدار `undefined` مطابق تست‌های قرارداد).

2. **چیدمان صحیح و دوزبانه کتابخانه (`web/js/ui/views.js`):**
   - اتصال `renderLibraryView` و `filterConcepts` به `resolveActivePromptPool`.
   - اصلاح `renderLibraryRows`: در جهت `REVERSE`، عبارت فارسی به عنوان صورت سؤال در خط اول با جهت `RTL` و پرچم `🇮🇷` و معادل‌های اسپانیایی در خط دوم با جهت `LTR` و پرچم `🇪🇸` نمایش داده می‌شوند.
   - جلوگیری از پخش صوت اسپانیایی برای متن‌های فارسی در دکمه تلفظ (TTS فقط متن اسپانیایی را تلفظ می‌کند).

3. **تجمیع پاسخ‌های چندمعنایی در آزمون و تمرین (`web/js/ui/reviewViews.js`):**
   - نمایش تمام معادل‌های معتبر در قالب `combinedAnswerDisplay` در صورت پاسخ اشتباه، و نمایش پیام `همه معانی معتبر: ...` در صورت پاسخ درست به واژگان دارای چند ترجمه.
   - هدایت شمارنده‌های راه‌اندازی جلسه (`computeReviewSetupCounts`) از طریق `resolveActivePromptPool` و گزارش صریح علت توقف سهمیه (`DAILY_QUOTA_REACHED`).

4. **همگام‌سازی و چرخه حیات نشست (`web/js/main.js`):**
   - افزودن توابع کمکی `ensureBilingualCatalog` و `refreshStatsForCutoverChange` برای بارگذاری تنبل و تغییر نرم حالت کات‌اور بدون نیاز به بارگذاری مجدد صفحه.

---

### ج) لایه کلاینت اندروید (Kotlin / Jetpack Compose / Room)

1. **ارتباط خودکار کلاینت با وضعیت سرور (`CloudApiClient.kt` و `CloudModels.kt`):**
   - تعریف مدل داده `ServerV5CutoverDto` و تابع پارسر `CloudJsonCodec.parseReadyCutover`.
   - افزودن متد عمومی `suspend fun fetchReadyCutover(): ServerV5CutoverDto?` برای دریافت وضعیت کات‌اور از اندپوینت عمومی `/api/v1/ready`.

2. **ذخیره‌سازی و اعمال بدون وقفه وضعیت (`SettingsRepository.kt` و `CloudSyncManager.kt`):**
   - افزودن متد `applyServerV5Cutover` در مخزن تنظیمات جهت نگهداری وضعیت تاییدشده سرور.
   - فراخوانی ایمن در جریان همگام‌سازی (`syncNow`) با مدیریت کامل خطای آفلاین (`try/catch`).

3. **موتور مرور دوزبانه و اولویت سه‌باکتی (`BilingualReviewEngine.kt`):**
   - افزودن فیلد `combinedAnswerDisplay` به کلاس‌های `BilingualQuizQuestion` و `BilingualPromptQuestion`.
   - پیاده‌سازی تابع خالص `collectOppositePracticedPromptIds`: استخراج شناسه‌های سؤال تمرین‌شده در جهت مقابل بدون دست‌کاری سررسید یا ایجاد تلاش ساختگی.
   - پیاده‌سازی تابع خالص `partitionByOppositeDirectionPriority`: تفکیک و اولویت‌بندی سه‌باکتی کارت‌ها پیش از برش اندازه جلسه (باکت ۱: سررسیدهای ضروری جاری، باکت ۲: کارت‌های دارای سابقه تمرین جهت مقابل، باکت ۳: کارت‌های عادی).

4. **تکمیل صف و جلوگیری از نشت گزینه‌ها (`ReviewRepository.kt`):**
   - اتصال متد `createFilteredSession` به `loadDeduplicatedReversePromptQueue()` و اولویت‌بندی سه‌باکتی `prioritizeFilteredBilingualReverseIds`.
   - اصلاح `loadSessionCardsInternal` برای پشتیبانی از کارت‌های پرسش خالص فارسی (`concept.languageCode == "fa"`) و واکشی معادل‌های اسپانیایی از طریق `TranslationDao.getActiveEsForFa`.
   - مسدودسازی تمام ترجمه‌های اسپانیایی معتبر در `generateQuizQuestions` برای جلوگیری از قرارگیری گزینه‌های صحیح به عنوان گزینه انحرافی.

5. **اصلاح واسط کاربری کتابخانه اندروید (`LibraryScreen.kt`):**
   - در کامپوننت `WordItemCard`، با بررسی `sourceContent.languageCode == "fa"`، کارت‌های معکوس با چینش درست (فارسی RTL در بالا با پرچم ایران، اسپانیایی LTR در پایین با پرچم اسپانیا) رندر می‌شوند.
   - تلفظ صوتی صریحاً به متن اسپانیایی محدود شد و خطای تلفظ فارسی با موتور اسپانیایی برطرف گردید.

6. **تست‌های واحد اختصاصی (`V5CutoverConfigTest.kt`):**
   - افزودن تست‌های واحد برای ارزیابی اولویت سه‌باکتی جهت مقابل، درستی فرمت `combinedAnswerDisplay` و تاب‌آوری پارسر `fetchReadyCutover`.

---

## ۳. جدول نتایج آزمون‌های خودکار و ایستا

| لایه / محیط آزمون | دستور اجرا | تعداد کل آزمون‌ها | وضعیت | زمان اجرا |
| :--- | :--- | :---: | :---: | :---: |
| **آزمون‌های جاوااسکریپت (وب)** | `node --test tests/*.test.mjs` | **۸۷** | **۸۷ موفق (۱۰۰٪)** | ۰٫۵۲ ثانیه |
| **آزمون‌های پایتون (ممیزی و رگرسیون)** | `python3 -m unittest discover -s tests -p "test_*.py"` | **۶۴** | **۶۴ موفق (۱۰۰٪)** | ۰٫۵۷ ثانیه |
| **بررسی سینتکس تمام فایل‌های جاوااسکریپت** | `find web/js -name '*.js' \| xargs -n1 node --check` | **تمام فایل‌ها** | **بدون خطا (Syntax OK)** | آنی |
| **آزمون‌های واحد اندروید (JVM)** | `./gradlew :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **۱۹۳** | **۱۹۳ موفق (۱۰۰٪)** | ۲۶ مجموعه تست |
| **بررسی توکنایزر PHP و Kotlin** | بررسی ساختاری و گرامری کدهای اصلاح‌شده | **تمام فایل‌ها** | **بدون خطا (Clean Tokenization)** | آنی |

---

## ۴. وضعیت باگ‌های تعویق‌افتاده پیشین

| عنوان مورد | وضعیت قبلی | وضعیت فعلی پس از اجرای مرحله ۳ و ۴ |
| :--- | :---: | :--- |
| **هم‌راستاسازی وضعیت کات‌اور اندروید از سرور** | تعویق‌افتاده | **برطرف شد:** پیاده‌سازی `fetchReadyCutover` در اندروید و اتصال به `syncNow`. |
| **تجمیع چندمعنایی در گزینه‌های آزمون ۴گزینه‌ای** | تعویق‌افتاده | **برطرف شد:** پیاده‌سازی `combinedAnswerDisplay` در وب و اندروید. |
| **چیدمان متن و پرچم در جهت معکوس کتابخانه** | تعویق‌افتاده | **برطرف شد:** متن فارسی RTL در بالا و اسپانیایی LTR در پایین؛ حل مشکل TTS. |
| **عدم تطابق شمارش واژگان در جهت معکوس** | تعویق‌افتاده | **برطرف شد:** اتصال `computeDashboardStats` و شمارنده‌ها به `resolveActivePromptPool`. |
| **مقایسه زمانی با `UTC_TIMESTAMP()` در MariaDB** | تکمیل‌شده | **تایید مجدد:** پاس‌شدن کامل تست‌های تشخیصی. |

---

## ۵. چک‌لیست تست عملی نهایی برای کاربر (مرحله ۵)

طبق تصمیم کارفرما مبنی بر انجام تست عملی نهایی توسط کاربر، موارد زیر در محیط مرورگر و گوشی پیشنهاد می‌گردد:

### الف) تست در مرورگر وب:
1. باز کردن کلاینت وب و ورود به حساب کاربری.
2. مراجعه به بخش کتابخانه و تغییر جهت به **فارسی به اسپانیایی (معکوس)**:
   - بررسی نمایش متن فارسی در خط اول (راست‌به‌چپ با پرچم ایران) و ترجمه اسپانیایی در خط دوم (چپ‌به‌راست با پرچم اسپانیا).
   - کلیک روی آیکون بلندگو و اطمینان از تلفظ متن اسپانیایی.
3. شروع یک جلسه مرور معکوس:
   - پاسخ به یک سؤال چندمعنایی و بررسی نمایش معادل‌های دیگر در بازخورد.
   - بررسی عدم نمایش معادل‌های مترادف به عنوان گزینه‌های انحرافی.
4. مشاهده پنل مدیریت و بررسی شمارنده‌های مقایسه سایه‌ای (`shadowComparison`).

### ب) تست در دستگاه اندروید:
1. اجرای اپلیکیشن اندروید و انجام یک همگام‌سازی (`Sync Now`).
2. بررسی دریافت موفق وضعیت کات‌اور بدون نیاز به ورود مجدد.
3. ورود به کتابخانه و بررسی جهت معکوس و پرچم‌ها.
4. انجام یک دور مرور در حالت آفلاین (حالت پرواز) و سپس اتصال مجدد به اینترنت جهت تایید سلامت Push/Pull در جدول `user_card_state`.

### ج) دستورالعمل بازگشت آنی (Rollback):
در صورتی که در هر مرحله از تست عملی نیازی به بازگشت احساس شد، کافی است متغیر محیطی سرور روی مقادیر زیر تنظیم شود:
```env
V5_BILINGUAL_REVIEW_MODE=legacy
V5_LAZY_CARD_STATE_READS=false
V5_LEGACY_DUAL_WRITE=true
```
به دلیل تداوم نوشتن دوگانه در تمام این مراحل، هیچ داده و پیشرفتی از دست نخواهد رفت.
<!-- SOURCE_END: V5_MULTILINGUAL_STAGES3_5_COMPLETION_REPORT.md -->

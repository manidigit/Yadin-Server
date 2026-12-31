# معماری ماژولار و مستقل از زبان/جهت یادین (Language-Agnostic Modular Architecture Blueprint)

تاریخ تدوین: ۲۶ دسامبر ۲۰۲۶ (هم‌راستا با ارتقای نسخهٔ اندروید `5.0`)  
این سند نقشهٔ جامع تفکیک فایل‌های بزرگ (۸۴ فایل بالای ۵۰۰ خط) و استانداردسازی الگوریتم‌ها و عملیات مشترک یادین را ثبت می‌کند تا هیچ منطق تکراری یا وابسته به `es`/`fa` در چند جا کپی نشود.

---

## ۱. اصل بنیادین: یک الگوریتم عمومی، بدون وابستگی به زبان یا جهت

تمام عملیات و الگوریتم‌های هستهٔ یادین باید **یک‌بار** به‌صورت مستقل از زبان و جهت نوشته شوند و از طریق یک **پروفایل زبان (`LanguageProfile`)** و **جفت جهت (`DirectionPair`)** فراخوانی گردند:

- `LanguageProfile`: تعریف ویژگی‌های یک زبان (`code`, `script`, `rtl`, `normalizeLowerTrimmed`, `foldForComparison`, `stemToken`, `stopWords`, `grammarClarifiers`).
- `LanguageRegistry`: رجیستری مرکزی برای `es`، `fa` و هر زبان جدیدی که در آینده اضافه شود (مثل `fr`, `de`, `en`) بدون نیاز به ویرایش هستهٔ الگوریتم‌های مرور، آزمون، پالایش، اولویت‌بندی یا پشتیبان‌گیری.
- `DirectionPair`: حل قطعی `promptLanguage` و `answerLanguage` از روی `(mode: NORMAL | REVERSE, primaryLang, secondaryLang)`.
- **قرارداد مشترک بین‌پلتفرمی (`tests/fixtures/`):** به دلیل متفاوت بودن زبان اجرایی وب (`JavaScript`)، اندروید (`Kotlin`) و سرور (`PHP`)، منبع واحد حقیقت هر قانون مشترک یک فایل JSON در `tests/fixtures/` است که هم‌زمان توسط تست‌های Node، JUnit و Python راستی‌آزمایی می‌شود:
  1. `tests/fixtures/arch01_review_parity_fixture.json` (صف مرور و هم‌ترازی بین‌پلتفرمی)
  2. `tests/fixtures/unified_library_audit_contract.json` (پالایش و ادغام سه‌لایه کلمات)
  3. `tests/fixtures/language_agnostic_core_contract.json` (پروفایل‌های زبان، جفت جهت، انتقال‌های `Leitner`/`SM2`، `DifficultyCalculator` و قواعد ادغام محتوا هنگام ویرایش کلمه)
  4. `tests/fixtures/persian_difficulty_contract.json` (**جدید در موج ۳** — قرارداد مشترک طبقه‌بندی مستقل دشواری، سبک گفتار/نوشتار، افعال مرکب، هم‌نویسه‌ها، اصطلاحات و ضرب‌المثل‌های فارسی بین وب و اندروید)

---

## ۲. وضعیت تفکیک و نقشهٔ کامل ۸۴ فایل بالای ۵۰۰ خط

### الف) فرانت‌اند وب (`web/js/`)

| فایل | خطوط پیش از بازساختاری | مسئولیت / هدف تفکیک | وضعیت |
|---|---:|---|---|
| `web/js/domain/algorithms.js` | ۸۳۷ | تفکیک به ۷ ماژول مستقل: `mathUtils.js`، `learningTransition.js`، `sm2Algorithm.js`، `fsrsAlgorithm.js`، `difficultyCalculator.js`، `quizDistractorScorer.js`، `achievements.js` (+ نگهداشت `algorithms.js` به‌عنوان barrel) | **انجام‌شده در این مرحله** |
| `web/js/domain/languageProfile.js` | جدید | رجیستری مستقل از زبان و جهت (`LanguageProfile`, `LanguageRegistry`, `resolveDirectionPair`) | **انجام‌شده در این مرحله** |
| `web/js/ui/views.js` | ۶٬۱۴۰ → ۳۲ | تفکیک کامل تمام مودال‌ها و نماها به ماژول‌های مستقل (`loginView.js`, `homeView.js`, `libraryView.js`, `progressView.js`, `settingsView.js`, `viewConstants.js`, `wordDetailModal.js`, `personalWordModal.js`, `categoryManagerModal.js`, `batchImportModal.js`, `libraryAuditModal.js`, `globalWordModals.js`) + نگه‌داشت `views.js` به‌عنوان barrel ۳۲ خطی | **انجام‌شده (موج ۱ و ۲)** |
| `web/js/main.js` | ۵٬۲۸۷ → ۱٬۳۹۵ | تفکیک کامل به ۱۰ ماژول: `actions/adminActions.js` (۸۶۳)، `actions/auditActions.js` (۹۹۶)، `actions/backupActions.js` (۴۷۰)، `actions/batchImportActions.js` (۶۵۲)، `actions/reviewActions.js` (۲۹۱)، `actions/settingsActions.js` (۱۳۸)، `actions/wordActions.js` (۵۱۰)، `core/mainUtils.js` (۴۴)، `core/relationsIndex.js` (۱۰۷) و در موج ۹ `ui/appShellChrome.js` (۱۶۴ خط — پوسته، ناوبری، کنترل مودال و خطای بحرانی) — کاهش ۷۴٪ | **انجام‌شده (موج ۳، ۴ و ۹)** |
| `web/js/core/reviewEngine.js` | ۲٬۰۹۸ → ۸۲۷ | استخراج `reviewSettings.js` (۲۷۶ خط) و `quizBuilder.js` (۲۳۵ خط) در موج ۲، `reviewSelection.js` (۳۰۵ خط) و `reviewAchievements.js` (۸۶ خط) در موج ۵، و `dashboardStats.js` (۵۳۳ خط — محاسبهٔ آمار داشبورد) در موج ۸ با حفظ کامل `re-export`ها | **بخش عمده انجام‌شده (موج ۲، ۵ و ۸)** |
| `web/js/ui/adminView.js` | ۱٬۶۶۸ → ۹۰۱ | استخراج `adminSubscriptionModal.js` (۴۵۴ خط) و `adminStorageAndOtaCards.js` (۳۴۹ خط) با حفظ `re-export`های عمومی — کاهش ۴۶٪ | **بخش عمده انجام‌شده (موج ۵)** |
| `web/js/core/sync.js` | ۱٬۴۰۲ → ۳۸۰ | تفکیک کامل به `syncRetry.js` (۴۹ خط — موج ۵)، `syncGlobalHelpers.js` (۳۴۵ خط — کاتالوگ عمومی، روابط و فراداده فارسی) و `syncPushPullHelpers.js` (۶۶۶ خط — push/pull، اولویت صف و اعمال تغییرات) در موج ۶ با حفظ ۱۰۰٪ متدها و `re-export`ها (کاهش ۷۳٪) | **انجام‌شده (موج ۵ و ۶)** |
| `web/js/domain/vocabularyAudit.js` | ۱٬۳۷۶ → ۸۹۱ | استخراج پالایشگرها، نرمال‌سازهای مقایسه فارسی و گره‌انتخاب‌گرهای هسته به `vocabularyAuditCleaners.js` (۴۵۷ خط، متصل به `LanguageRegistry`) در موج ۶ با حفظ کامل `re-export`ها | **بخش عمده انجام‌شده (موج ۶)** |
| `web/js/domain/vocabularyParser.js` | ۱٬۲۸۴ → ۶۴۹ | شکستن وابستگی چرخه‌ای `fieldValidation.js <-> vocabularyParser.js` با استخراج توابع پایهٔ متنی به `textPrimitives.js` (۶۵۳ خط، بدون هیچ ایمپورت داخلی) در موج ۶ با حفظ ۱۰۰٪ `re-export`ها | **انجام‌شده (موج ۶ — گراف بدون چرخه DAG)** |
| `web/js/domain/persianHygiene.js` | ۱٬۱۴۲ → ۵۵۵ | استخراج قوانین، ثوابت و نرمال‌سازهای نگارشی به `persianHygieneRules.js` (۲۸۶ خط) و سازندهٔ برنامهٔ اجرا و پیش‌نویس‌های اسپانیایی به `persianAuditPlanner.js` (۳۷۲ خط) با بازصادر کامل API عمومی — کاهش ۵۱٪ | **انجام‌شده (موج ۱۰)** |
| `web/js/ui/reviewViews.js` | ۱٬۰۳۳ | تفکیک نمای فلش‌کارت، کوییز و خلاصهٔ نشست | برنامه‌ریزی‌شده |
| `web/js/domain/persianDifficultyClassifier.js` + `persianDifficultyLexicons.js` | جدید (۳۵۶ + ۳۰۲) | آینهٔ مستقل و بدون وابستگی اسپانیایی از `PersianDifficultyClassifier.kt` و `PersianDifficultyLexicons.kt` همراه با تست قرارداد مشترک `tests/persian-difficulty-contract.test.mjs` | **انجام‌شده (موج ۳)** |
| `web/js/domain/stageClassifier.js` | ۹۷۴ → ۵۲۸ | جداسازی فرهنگ‌ها و فهرست‌های ثابت اسپانیایی به `stageClassifierLexicons.js` (۴۸۱ خط — دادهٔ خالص) با حفظ کامل `re-export`ها و منطق طبقه‌بندی — کاهش ۴۶٪ | **انجام‌شده (موج ۱۱)** |
| `web/js/domain/bilingualReview.js` | ۷۰۳ | عمومی‌سازی بر پایهٔ `DirectionPair(primaryLang, secondaryLang)` | برنامه‌ریزی‌شده |
| `web/js/domain/fileReaders.js` | ۶۸۸ | تفکیک خوانندهٔ هر فرمت (`txt`, `csv`, `xlsx`, `json`) | برنامه‌ریزی‌شده |
| `web/js/domain/spanishMorphology.js` | ۶۳۵ | آداپتور صرفی زبان `es` متصل به `LanguageRegistry` | برنامه‌ریزی‌شده |
| `web/js/domain/subscriptionEntitlement.js` | ۶۱۲ | تفکیک قوانین محاسبه از نمایش متن و تاریخ | برنامه‌ریزی‌شده |
| `web/js/core/api.js` | ۵۶۶ | تفکیک کلاینت توکن/رفرش از متدهای endpoint | برنامه‌ریزی‌شده |
| `web/js/ui/adminPersianCatalogCard.js` | ۵۵۷ | تعمیم کارت مدیریت کاتالوگ مستقل زبان | برنامه‌ریزی‌شده |

### ب) اپلیکیشن اندروید (`android-reference/app/src/main/`)

| فایل | خطوط | مسئولیت / هدف تفکیک | وضعیت |
|---|---:|---|---|
| `domain/language/LanguageProfile.kt` | جدید | رجیستری مستقل از زبان و جهت (`LanguageProfile`, `LanguageRegistry`, `DirectionPair`) | **انجام‌شده در این مرحله** |
| `data/repository/ReviewRepository.kt` | ۲٬۸۱۷ → ۱٬۹۵۱ | استخراج `ReviewPrioritySelection.kt` (۲۲۵ خط — موج ۴)، `ReviewRelatedOrdering.kt` (۱۸۵ خط) و `ReviewQuizQuestionBuilder.kt` (۱۷۸ خط — موج ۵)، و در موج ۸ استخراج `ReviewQuizGenerator.kt` (۴۱۸ خط) و `ReviewAchievementEvaluator.kt` (۱۱۶ خط)، انتقال `LoadedSessionCards` به `ReviewRepositoryModels.kt` (۷۵ خط) و حذف ارجاع بی‌مصرف `sampleDistinctIndices` با حفظ ۱۰۰٪ API عمومی | **بخش عمده انجام‌شده (موج ۴، ۵ و ۸)** |
| `data/repository/VocabularyRepository.kt` | ۲٬۳۸۵ → ۱٬۶۱۶ | استخراج `VocabularyAnalyticsRepository.kt` (۲۰۷ خط) و `VocabularyNoteFormatter.kt` (۳۸ خط) در موج ۵، و در موج ۹ استخراج `VocabularyRelationsRepository.kt` (۱۹۴ خط)، `VocabularyStatisticsRepository.kt` (۲۷۶ خط) و `VocabularyBatchImporter.kt` (۳۱۳ خط) با حفظ ۱۰۰٪ API عمومی | **بخش عمده انجام‌شده (موج ۵ و ۹)** |
| `data/repository/BackupRepository.kt` | ۲٬۳۶۲ → ۲۴۲ | استخراج صادرکننده‌ها و ذخیره‌سازی (`BackupModels.kt`، `BackupCsvExporter.kt`، `BackupJsonExporter.kt`، `BackupFileStorage.kt` در موج ۳–۴) و هستهٔ تجزیه و بازیابی تراکنشی JSON به `BackupJsonParser.kt` (۶۸۹ خط)، `BackupJsonRestorer.kt` (۶۵۹ خط) و `BackupDualCatalogRestorer.kt` (۲۵۹ خط) در موج ۶ با حفظ ۱۰۰٪ API عمومی (کاهش ۹۰٪) | **انجام‌شده (موج ۳، ۴ و ۶)** |
| `data/repository/SeedImporter.kt` | ۲٬۱۵۴ → ۱٬۲۹۹ | استخراج ترمیم وضعیت‌ها و کاتالوگ دوزبانه به `SeedCatalogRepairer.kt` (۴۳۳ خط) و بازیابی پشتیبان‌های محلی به `SeedBackupRecovery.kt` (۵۳۱ خط) با حفظ ۱۰۰٪ API عمومی — کاهش ۴۰٪ | **انجام‌شده (موج ۱۰)** |
| `ui/screens/LibraryScreen.kt` | ۱٬۹۳۸ → ۸۰۶ | استخراج `LibraryAuditDialogs.kt` (۱٬۰۰۸ خط — دیالوگ‌های پالایش و بازبینی دستی) و `LibraryWordCardComponents.kt` (۲۰۴ خط — `AddWordChoiceDialog`) در موج ۹ — کاهش ۵۸٪ | **بخش عمده انجام‌شده (موج ۹)** |
| `data/sync/CloudSyncManager.kt` | ۱٬۹۴۹ → ۸۱۳ | استخراج اسنپ‌شات آفلاین و بازیابی صف ارسال به `CloudSyncOutboxRecovery.kt` (۴۷۵ خط) و اعمال تراکنشی تغییرات و درج مفاهیم سرور به `CloudSyncChangeApplier.kt` (۸۱۵ خط) با حفظ ۱۰۰٪ API عمومی — کاهش ۵۸٪ | **انجام‌شده (موج ۱۰)** |
| `domain/text/TextUtilities.kt` | ۱٬۸۱۹ → ۹۰۷ | استخراج `SpanishMorphology.kt` (۱٬۰۵۸ خط، هم‌تراز با `web/js/domain/spanishMorphology.js`) با حفظ سازگاری کامل تمام متدها | **بخش اول انجام‌شده (موج ۲)** |
| `domain/algorithm/VocabularyAuditService.kt` | ۱٬۷۱۷ → ۶۲۵ | تفکیک منطق شناسایی و گروه‌بندی تکراری‌ها به `VocabularyAuditPartitioner.kt` (۳۸۷ خط) و اعمال تراکنشی اصلاحات به `VocabularyAuditFixApplier.kt` (۷۹۷ خط) با حفظ کامل امضاهای عمومی و داخلی — کاهش ۶۴٪ | **انجام‌شده (موج ۱۱)** |
| `ui/screens/FlashcardScreen.kt` | ۱٬۵۴۴ → ۱٬۰۹۱ | استخراج دکمه کیفیت SM-2، نمای رو و پشت فلش‌کارت و فهرست کلمات مرتبط به `FlashcardFaces.kt` (۵۶۴ خط) بدون هیچ هندلر سوایپ — کاهش ۲۹٪ | **انجام‌شده (موج ۱۱)** |
| `ui/screens/SettingsScreen.kt` | ۱٬۳۶۱ → ۱٬۱۱۳ | استخراج `LanguageDirectionPill` و `SubscriptionStatusCard` به `SettingsScreenCards.kt` (۲۸۶ خط) با حفظ کامل API عمومی — کاهش ۱۸٪ | **انجام‌شده (موج ۱۱)** |
| `ui/viewmodel/SettingsViewModel.kt` | ۱٬۲۲۱ | تفکیک مدیریت پشتیبان، آپدیت و تنظیمات کاربر | برنامه‌ریزی‌شده |
| `data/local/database/YadinDatabase.kt` | ۱٬۱۴۲ → ۱۱۸ | استخراج کامل تمام ۲۳ مهاجرت Room به پکیج `migrations/` (`YadinMigrationsV1ToV11.kt`، `YadinMigrationsV11ToV16.kt`، `YadinMigration16To17.kt`، `YadinMigration17To18.kt`، `YadinMigration18To19.kt` و `YadinDatabaseMigrations.kt`) با حفظ خواص هم‌نام در `YadinDatabase.Companion` (کاهش ۹۰٪) | **انجام‌شده (موج ۶ + Android 5.6)** |
| سایر فایل‌های ۵۰۰–۱٬۱۰۰ خطی اندروید | ۲۶ فایل | `CategoryDropdown.kt`، `ReviewSetupScreen.kt`، `BackupScreen.kt`، `MainActivity.kt`، `WordDetailScreen.kt`، `PersianLibraryAuditHelper.kt`، `MainViewModel.kt`، `LearningDao.kt`، `ProgressScreen.kt`، `VocabularyParser.kt`، `LibraryViewModel.kt`، `CommonComponents.kt`، `ImportScreen.kt`، `AboutScreen.kt`، `CloudSyncSection.kt`، `AppUpdateComponents.kt`، `RemoteSeedUpdateRepository.kt`، `QuizScreen.kt`، `ReviewViewModel.kt`، `CloudModels.kt`، `StageClassifier.kt`، `LearningEligibilityQueryBuilder.kt`، `SubscriptionEntitlement.kt`، `BilingualReviewEngine.kt`، `HelpScreen.kt`، `YadinIcons.kt`، `StageClassifierLexicons.kt`، `TtsManager.kt`، `HomeScreen.kt`، `FileReaders.kt`، `PersianHygieneEngine.kt`، `ConceptDao.kt`، `DailyReviewChart.kt` | برنامه‌ریزی‌شده |

### ج) سرور PHP (`src/`) — *نیازمند محیط دارای `php` برای اجرای `php -l` و `tests/run.php` پیش از ویرایش*

| فایل | خطوط | طرح تفکیک امن |
|---|---:|---|
| `src/Services/SyncService.php` | ۳٬۰۳۳ | استخراج هندلرهای مستقل زیر `src/Services/Sync/` (`LearningStateSyncHandler`, `DifficultyStateSyncHandler`, `ReviewSessionSyncHandler`, `UserCardStateSyncHandler`, `PersonalVocabularySyncHandler`, `FocusAndRelationSyncHandler`, `SyncFormatter`) |
| `src/Services/VocabularyQueryService.php` | ۱٬۳۷۵ | تفکیک `SnapshotQuery`, `ChangesQuery`, `RelationsQuery`, `IntegrityAudit` |
| `src/Services/PersonalVocabularyService.php` | ۱٬۰۵۶ | تفکیک اعتبارسنجی payload و مدیریت دسته‌بندی‌ها |
| سایر فایل‌های ۵۵۰–۸۹۰ خطی PHP | ۱۱ فایل | `AppVersionService.php`، `DualIdIntegrityAuditService.php`، `AuthService.php`، `SeedImportService.php`، `VocabularyPublisherService.php`، `PersianCatalogAdminService.php`، `SubscriptionAdminService.php`، `AdminVocabularyDraftService.php`، `VocabularyController.php`، `TokenService.php`، `StorageDiagnosticsService.php` |

### د) اسکریپت‌های پایتون (`scripts/`)

| فایل | خطوط | طرح تفکیک |
|---|---:|---|
| `scripts/classify_20_stages.py` | ۱٬۰۸۶ | جداسازی جداول واژه‌ای از موتور امتیازدهی عمومی |
| `scripts/stage2a_migration_audit.py` | ۸۲۶ | تفکیک گزارش‌ساز از قواعد ممیزی |
| `scripts/persian_classifier_stage2a.py` | ۶۹۴ | جداسازی لغت‌نامهٔ قوانین `fa` از موتور امتیازدهی |
| `scripts/run_v5_step4_shadow_trial.py` | ۶۶۸ | تفکیک بارگذاری داده و متریک‌ها |
| `scripts/verify_snapshot_pagination.py` | ۵۷۹ | تفکیک کلاینت HTTP از بررسی‌های اعتبارسنجی |
| `scripts/evaluate_persian_stage2a.py` | ۵۱۳ | تفکیک ارزیاب از قالب خروجی |

---

## ۳. قانون نگهداری و افزودن زبان جدید

برای افزودن هر زبان جدید (مثلاً `fr` یا `de`) به یادین، توسعه‌دهنده نباید هیچ‌کدام از الگوریتم‌های هسته را کپی یا ویرایش کند؛ کافی است:
1. پروفایل زبان جدید را در `LanguageRegistry` (وب و اندروید) ثبت کند.
2. ورودی زبان جدید را به `tests/fixtures/language_agnostic_core_contract.json` اضافه کند.
3. آزمون‌های هم‌ترازی وب، اندروید و سرور را اجرا کند تا سازگاری کامل تأیید شود.

---

## ۴. سازوکار خودکار کش‌باستینگ ماژول‌های وب

در نسخهٔ فعلی، `src/App.php` تمامی فایل‌های `.js` و `.css` داخل `web/` را به‌صورت پویا اسکن می‌کند، هش یکتای `__YADIN_ASSET_VER__` را از محتوای همهٔ آن‌ها می‌سازد و برای تک‌تک ماژول‌های جاوااسکریپت یک `<script type="importmap">` با `?v=` هم‌تراز با `'sha256-'` در CSP تولید می‌کند؛ بنابراین هنگام افزودن یا جابه‌جایی ماژول در `web/js/` دیگر نیازی به ثبت دستی نام فایل در `src/App.php` نیست (فقط باید آزمون‌های `tests/web-shell-parity.test.mjs` و `tests/web-modules-esm-syntax.test.mjs` سبز بمانند).

---

## ۵. موج هفتم — استانداردسازی منبع واحد (Single Source of Truth) در وب

- توابع مشترک وب از نسخه‌های تکراری پاک‌سازی و به یک منبع واحد منتقل شدند: `formatLocalDayOffset` در `web/js/core/reviewSettings.js`، `persianDedupeKey` (با نرمال‌سازی کامل حروف عربی هم‌تراز با اندروید) در `web/js/domain/textPrimitives.js`، `isStrictGrammarPosTag` (با مجموعهٔ کامل برچسب‌های دستوری) در `web/js/domain/fieldValidation.js` و `countDiacritics` در `web/js/domain/spanishMorphology.js`؛ ماژول `vocabularyAuditCleaners.js` و `reviewEngine.js` فقط از همین منابع واحد استفاده می‌کنند.
- منطق خالص شمارش صفحهٔ تنظیم مرور (`computeReviewSetupCounts`، `getActiveDiffSet` و `toggleDifficultyFilter`) بدون وابستگی به DOM به `web/js/core/reviewSetupCounts.js` استخراج شد و در `reviewViews.js` بازصادر می‌شود.
- قانون CSS یتیم `.desktop-only-filters` از `web/css/app.css` حذف شد، دکمهٔ افزودن کلمهٔ شخصی به `buildAddPersonalWordButton` در `web/js/ui/viewConstants.js` منتقل شد و نوار چیپ‌های موبایل کتابخانه با `data-lib-toolbar="mobile-chips"` برچسب‌گذاری شد.
- آزمون‌های محافظ در `tests/web-shell-parity.test.mjs` از بازگشت تعاریف تکراری و واگرایی بین موبایل و دسکتاپ وب جلوگیری می‌کنند.

---

## ۶. موج هشتم — تفکیک آمار داشبورد وب و ماژول‌های آزمون و دستاورد اندروید (`Android 5.8`)

- **وب (`web/js/core/dashboardStats.js`):** تابع `computeDashboardStats` (۵۳۳ خط) با وابستگی صرف به `../domain/clock.js` و `./reviewSettings.js` از `reviewEngine.js` استخراج و از آن بازصادر شد (`reviewEngine.js` به ۸۲۷ خط کاهش یافت).
- **اندروید (`ReviewQuizGenerator.kt` و `ReviewAchievementEvaluator.kt`):** منطق تولید سؤالات آزمون (`generateQuizQuestions` — ۴۱۸ خط) و بررسی دستاوردها (`checkAchievements` — ۱۱۶ خط) در `android-reference/app/src/main/java/com/manidigit/yadin/data/repository/` جدا شدند؛ `LoadedSessionCards` به‌صورت `internal data class` به `ReviewRepositoryModels.kt` منتقل شد و ارجاع بی‌مصرف `sampleDistinctIndices` از `ReviewRepository.kt` حذف گردید (`ReviewRepository.kt` به ۱٬۹۵۱ خط کاهش یافت).

---

## ۷. موج نهم — تفکیک پوسته وب، مخزن کلمات و دیالوگ‌های کتابخانه اندروید (`Android 5.9`)

- **وب (`web/js/ui/appShellChrome.js`):** ابزارهای اعلان (`createToastNotifier`)، پوسته (`applyTheme`)، کنترل مودال (`createModalController`)، فهرست و آیکون‌های ناوبری (`NAV_ITEMS`، `NAV_SVG_PATHS`، `createNavIcon`، `getDesktopNavList`، `getRouteTitle`)، نمایش خطای بحرانی (`renderFatalErrorFallback`) و همگام‌سازی ARIA ریسپانسیو (`syncResponsiveNavAria`) از `web/js/main.js` استخراج شدند (`main.js` به ۱٬۳۹۵ خط کاهش یافت).
- **اندروید — لایه داده (`VocabularyRepository.kt` → ۱٬۶۱۶ خط):** مسئولیت‌های روابط کلمات (`VocabularyRelationsRepository.kt` — ۱۹۴ خط)، آمار و روند مطالعه (`VocabularyStatisticsRepository.kt` — ۲۷۶ خط) و ورود دسته‌ای (`VocabularyBatchImporter.kt` — ۳۱۳ خط) به ماژول‌های داخلی هم‌خانواده منتقل و از متدهای عمومی `VocabularyRepository.kt` بدون تغییر امضا فراخوانی شدند.
- **اندروید — لایه نمایش (`LibraryScreen.kt` → ۸۰۶ خط):** دیالوگ‌های پالایش و بازبینی دستی (`LibraryAuditDialogs.kt` — ۱٬۰۰۸ خط) و دیالوگ انتخاب افزودن کلمه (`LibraryWordCardComponents.kt` — ۲۰۴ خط) در همان پکیج جدا شدند.

---

## ۸. موج دهم — تفکیک موتور پالایش فارسی وب، واردکنندهٔ بذر و موتور همگام‌سازی ابری اندروید (`Android 6.0`)

- **وب (`web/js/domain/persianHygiene.js` → ۵۵۵ خط):** ثوابت، قواعد معنایی نیم‌فاصله، نرمال‌سازهای متنی و قالب‌بندی برچسب تکراری‌ها به `persianHygieneRules.js` (۲۸۶ خط) و توابع `buildPersianAuditExecutionPlan` و `buildGlobalEsDraftPayloadsFromPersianPlan` به `persianAuditPlanner.js` (۳۷۲ خط) استخراج و از `persianHygiene.js` بازصادر شدند.
- **اندروید — واردکنندهٔ بذر (`SeedImporter.kt` → ۱٬۲۹۹ خط):** ترمیم سریع وضعیت‌ها، مقداردهی مستقل دشواری کلمات فارسی و بازسازی جدول `translations` به `SeedCatalogRepairer.kt` (۴۳۳ خط) و بازیابی پیشرفت و تاریخچه مرور از پشتیبان‌های محلی به `SeedBackupRecovery.kt` (۵۳۱ خط) منتقل شدند و از طریق واگذاری شفاف بدون تغییر API عمومی فراخوانی می‌شوند.
- **اندروید — همگام‌سازی ابری (`CloudSyncManager.kt` → ۸۱۳ خط):** افزودن اسنپ‌شات آفلاین، پاک‌سازی صف ارسال و بازیابی تاریخچه مرور از صف و وضعیت‌های تمرین‌شده به `CloudSyncOutboxRecovery.kt` (۴۷۵ خط) و اعمال تراکنشی تغییرات سرور همراه با درج/به‌روزرسانی ایمن مفاهیم به `CloudSyncChangeApplier.kt` (۸۱۵ خط) منتقل شدند؛ همچنین `parseEnum` به‌صورت تابع کمکی داخلی در سطح پکیج به اشتراک گذاشته شد.

---

## ۹. موج یازدهم — تفکیک طبقه‌بندی سطح وب، سرویس بررسی کتابخانه، فلش‌کارت و تنظیمات اندروید (`Android 6.1`)

- **وب (`web/js/domain/stageClassifier.js` → ۵۲۸ خط):** تمام مجموعه‌ها، نقشه‌ها و فهرست‌های ثابت اسپانیایی (`FUNCTION_WORDS_S1` تا `IMPERF_SUBJ_NOUN_EXCL`) به ماژول دادهٔ خالص `stageClassifierLexicons.js` (۴۸۱ خط) استخراج شدند و منطق طبقه‌بندی و ساخت `WORD_STAGE_LEXICON` با بازصادر کامل API در `stageClassifier.js` باقی ماند.
- **اندروید — سرویس بررسی کتابخانه (`VocabularyAuditService.kt` → ۶۲۵ خط):** منطق شناسایی و تفکیک گروه‌های تکراری/مشکوک به `VocabularyAuditPartitioner.kt` (۳۸۷ خط) و اجرای تراکنشی اصلاحات و ادغام‌ها به `VocabularyAuditFixApplier.kt` (۷۹۷ خط) منتقل شد؛ امضاهای عمومی و متدهای کمکی `Companion` حفظ شدند و `loadDismissedSignatures`، `saveDismissedSignatures` و `conceptSignature` در سطح داخلی به اشتراک گذاشته شدند.
- **اندروید — صفحه فلش‌کارت (`FlashcardScreen.kt` → ۱٬۰۹۱ خط):** `Sm2QualityButton`، `FlashcardFrontFace`، `FlashcardBackFace`، `StudyLink`، `studyRank` و `RelatedStudyList` به `FlashcardFaces.kt` (۵۶۴ خط) منتقل شدند و نبود هرگونه هندلر سوایپ در هر دو فایل توسط آزمون `tests/test_multilingual_audit.py` محافظت می‌شود.
- **اندروید — صفحه تنظیمات (`SettingsScreen.kt` → ۱٬۱۱۳ خط):** `LanguageDirectionPill` (`internal`) و `SubscriptionStatusCard` (عمومی) به `SettingsScreenCards.kt` (۲۸۶ خط) منتقل شدند.

## ۱۰. موج دوازدهم ماژولارسازی (`Android 6.2` — حفظ کامل رفتار و رابط‌های عمومی)

- **وب — نمایش جلسه مرور (`web/js/ui/reviewViews.js` → ۴۶۸ خط):** توابع نمایش جلسه مرور (`renderFlashcardBody`، `renderQuizBody`، `renderSessionSummaryView`، `relatedPanels`) و توابع کمکی مشترک (`resolveCategoryName` و `sectionHeader`) به ماژول `web/js/ui/reviewSessionViews.js` (۴۰۰ خط) منتقل شدند؛ بازصادرات `computeReviewSetupCounts` و `renderSessionSummaryView` در `reviewViews.js` حفظ شد، هیچ هندلر سوایپ/لمسی روی فلش‌کارت‌ها وجود ندارد، و آزمون‌های `tests/test_multilingual_audit.py`، `tests/test_v5_step5_cutover.py` و `tests/multilingual-priority-and-acceptance.test.mjs` هر دو فایل را پوشش می‌دهند.
- **اندروید — تنظیمات (`SettingsViewModel.kt` → ۷۵۰ خط):** وضعیت‌ها و منطق به‌روزرسانی seed، احراز هویت و همگام‌سازی ابری، و به‌روزرسانی خودکار اپلیکیشن (OTA) به کنترلرهای داخلی هم‌پکیج `SettingsSeedUpdateController.kt` (۱۴۱ خط)، `SettingsCloudSyncController.kt` (۲۳۹ خط) و `SettingsAppUpdateController.kt` (۲۴۲ خط) منتقل شدند؛ تمامی `StateFlow`ها و متدهای عمومی `SettingsViewModel` بدون تغییر حفظ شدند.
- **اندروید — منوهای کشویی (`CategoryDropdown.kt` → ۴۱۷ خط):** `ExposedMultiCategoryDropdown` به `MultiCategoryDropdown.kt` (۳۸۶ خط) و `ExposedEntryTypeDropdown`/`ExposedDifficultyDropdown` به `EntryMetadataDropdowns.kt` (۳۶۲ خط) در همان پکیج `ui/components/` منتقل شدند.
- **اندروید — صفحه تنظیم مرور (`ReviewSetupScreen.kt` → ۹۲۸ خط):** `LeitnerSelectableStageBox` (`internal`)، `CompactHorizontalSourceBox` (`internal`) و `CompactDiffBadge` (عمومی) به `ReviewSetupComponents.kt` (۲۳۶ خط) در همان پکیج `ui/screens/` منتقل شدند.

---

## ۱۱. موج نوزدهم ماژولارسازی (`Android 7.7` / کد ساخت `1001` و سرور PHP · `D129`)

در ادامهٔ استانداردسازی اصولی فایل‌های سنگین، **۷ فایل کاتلین اندروید** و **۵ سرویس PHP سرور** بدون تغییر رفتار زمان اجرا، بدون حذف هیچ فایل قدیمی و با حفظ ۱۰۰٪ رابط‌های عمومی، پرس‌وجوهای Room و برچسب‌های Compose (`testTag`) به ماژول‌های تخصصی هم‌پکیج تفکیک شدند:

| فایل اصلی | خطوط بعد از تفکیک | ماژول‌های جدید استخراج‌شده (هم‌پکیج) |
|---|---:|---|
| `domain/algorithm/PersianLibraryAuditHelper.kt` | ۳۵۸ | `PersianAuditFixHelper.kt` (`۷۶۴` خط) |
| `domain/text/TextUtilities.kt` | ۳۰۴ | `SpanishPunctuationNormalizer.kt` (`۱۴۱` خط) و `PersianTextNormalizationHelper.kt` (`۴۷۳` خط) |
| `data/local/dao/LearningDao.kt` | ۷۵۳ | `LearningDaoModels.kt` (`۳۴` خط) + فشرده‌سازی امن پوشش‌دهنده‌های کوئری |
| `data/repository/SeedImporter.kt` | ۵۶۹ | `SeedConceptMigrationPlanner.kt` (`۴۹۰` خط) |
| `ui/viewmodel/MainViewModel.kt` | ۷۸۷ | `Screen.kt` (`۳۱` خط) و `MainViewModelDependencies.kt` (`۱۷۰` خط) |
| `ui/screens/ReviewSetupScreen.kt` | ۲۸۸ | `ReviewSetupSections.kt` (`۷۶۹` خط) |
| `ui/screens/ProgressScreen.kt` | ۲۴۱ | `ProgressScreenCards.kt` (`۷۳۹` خط) |
| `src/Services/SyncService.php` | ۷۹۷ | `SyncPushBatchHelper.php` (`۲۰۲` خط) و `SyncUserCardStateApplierHelper.php` (`۱۷۹` خط) |
| `src/Services/SyncReviewApplierHelper.php` | ۴۹۸ | `SyncReviewHistoryApplierHelper.php` (`۵۵۴` خط) |
| `src/Services/AppVersionService.php` | ۳۹۵ | `AppVersionApkInspectorHelper.php` (`۵۱۸` خط) |
| `src/Services/VocabularyQueryService.php` | ۶۱۳ | `VocabularyCatalogFeedHelper.php` (`۳۵۰` خط) |
| `src/Services/DualIdIntegrityAuditService.php` | ۳۸۸ | `DualIdIntegrityTableHelper.php` (`۵۱۷` خط — ۱۰۰٪ فقط‌خواندنی) |

- **هم‌ترازی نسخه:** نسخهٔ اندروید به **`7.7`** (`versionCode = 1001`) ارتقا و در تمام فایل‌های مرجع هم‌تراز شد.
- **راستی‌آزمایی محلی:** `python3 scripts/bump_android_version.py --check-sync` موفق، **`174/174`** تست Node و **`106/107`** تست Python سبز (تنها مورد نیازمند اجرای `scripts/prepare_seed.py`)؛ اجرای `./gradlew testDebugUnitTest` و آزمون‌های CLI سرور PHP در CI گیت‌هاب انجام می‌شود.

---

## ۱۲. بهینه‌سازی‌های سرعت، حجم APK و ذخیره‌سازی (`Android 7.8` / کد ساخت `1002` · `D130`)

- **آیکون‌های برداری محلی و ماژولار (`ui/theme/icons/`):** جایگزینی ۸۱ آیکون گسترده در ۸ فایل زیر ۵۰۰ خط (`YadinVectorIconBuilder.kt` + `YadinExtendedIconsPart1..7.kt`) و حذف کامل وابستگی `material-icons-extended` (`۱۱٬۱۰۶` کلاس) از `libs.versions.toml` و `app/build.gradle.kts` همراه با حفظ ۲۲ آیکون پایه در `material-icons-core` و فعال‌سازی R8/ProGuard در بیلد انتشار (`app/proguard-rules.pro`).
- **پشتیبان فشرده، بازیابی جریانی و نگهداری SQLite:** ذخیره اتمیک پشتیبان‌های اضطراری در قالب `.json.gz` در `BackupFileStorage.kt`، تفکیک و بازنویسی خوانش جریانی بازیابی در `SeedBackupRecoveryJsonParser.kt` (`JsonReader` + `GZIPInputStream`) و `SeedBackupRecovery.kt` (کاهش مصرف RAM و نگهداشت زیر ۳۰۰ خط)، و افزودن `YadinDatabase.compactStorage(runVacuum)` پس از حذف دائمی کلمات غیرفعال، بازیابی کامل پشتیبان و ارتقای بذر.
- **بهینه‌سازی انتقال سرور و پوسته وب:** فعال‌سازی `mod_deflate` و کش فایل‌های `?v=` در `.htaccess`، فشرده‌سازی شرطی `gzip` در `src/Http/Response.php` و پیش‌بارگذاری موازی ۹ ماژول آغازین هسته وب (`<link rel="modulepreload">`) در `web/index.html`.



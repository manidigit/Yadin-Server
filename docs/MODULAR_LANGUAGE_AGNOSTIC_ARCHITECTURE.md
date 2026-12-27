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
| `web/js/main.js` | ۵٬۲۸۷ → ۱٬۵۱۵ | تفکیک کامل به ۹ ماژول: `actions/adminActions.js` (۸۶۳)، `actions/auditActions.js` (۹۹۶)، `actions/backupActions.js` (۴۷۰)، `actions/batchImportActions.js` (۶۵۲)، `actions/reviewActions.js` (۲۹۱)، `actions/settingsActions.js` (۱۳۸)، `actions/wordActions.js` (۵۱۰)، `core/mainUtils.js` (۴۴) و `core/relationsIndex.js` (۱۰۷) — کاهش ۷۱٪ | **انجام‌شده (موج ۳ و ۴)** |
| `web/js/core/reviewEngine.js` | ۲٬۰۹۸ → ۱٬۲۹۹ | استخراج `reviewSettings.js` (۲۷۶ خط) و `quizBuilder.js` (۲۳۵ خط) در موج ۲ و استخراج `reviewSelection.js` (۳۰۵ خط) و `reviewAchievements.js` (۸۶ خط) در موج ۵ با حفظ کامل `re-export`ها | **بخش عمده انجام‌شده (موج ۲ و ۵)** |
| `web/js/ui/adminView.js` | ۱٬۶۶۸ → ۹۰۱ | استخراج `adminSubscriptionModal.js` (۴۵۴ خط) و `adminStorageAndOtaCards.js` (۳۴۹ خط) با حفظ `re-export`های عمومی — کاهش ۴۶٪ | **بخش عمده انجام‌شده (موج ۵)** |
| `web/js/core/sync.js` | ۱٬۴۰۲ → ۳۸۰ | تفکیک کامل به `syncRetry.js` (۴۹ خط — موج ۵)، `syncGlobalHelpers.js` (۳۴۵ خط — کاتالوگ عمومی، روابط و فراداده فارسی) و `syncPushPullHelpers.js` (۶۶۶ خط — push/pull، اولویت صف و اعمال تغییرات) در موج ۶ با حفظ ۱۰۰٪ متدها و `re-export`ها (کاهش ۷۳٪) | **انجام‌شده (موج ۵ و ۶)** |
| `web/js/domain/vocabularyAudit.js` | ۱٬۳۷۶ → ۸۹۱ | استخراج پالایشگرها، نرمال‌سازهای مقایسه فارسی و گره‌انتخاب‌گرهای هسته به `vocabularyAuditCleaners.js` (۴۵۷ خط، متصل به `LanguageRegistry`) در موج ۶ با حفظ کامل `re-export`ها | **بخش عمده انجام‌شده (موج ۶)** |
| `web/js/domain/vocabularyParser.js` | ۱٬۲۸۴ → ۶۴۹ | شکستن وابستگی چرخه‌ای `fieldValidation.js <-> vocabularyParser.js` با استخراج توابع پایهٔ متنی به `textPrimitives.js` (۶۵۳ خط، بدون هیچ ایمپورت داخلی) در موج ۶ با حفظ ۱۰۰٪ `re-export`ها | **انجام‌شده (موج ۶ — گراف بدون چرخه DAG)** |
| `web/js/domain/persianHygiene.js` | ۱٬۱۴۲ | تبدیل به آداپتور پروفایل `fa` با تفکیک قوانین نگارشی و داده‌های لغوی | برنامه‌ریزی‌شده |
| `web/js/ui/reviewViews.js` | ۱٬۰۳۳ | تفکیک نمای فلش‌کارت، کوییز و خلاصهٔ نشست | برنامه‌ریزی‌شده |
| `web/js/domain/persianDifficultyClassifier.js` + `persianDifficultyLexicons.js` | جدید (۳۵۶ + ۳۰۲) | آینهٔ مستقل و بدون وابستگی اسپانیایی از `PersianDifficultyClassifier.kt` و `PersianDifficultyLexicons.kt` همراه با تست قرارداد مشترک `tests/persian-difficulty-contract.test.mjs` | **انجام‌شده (موج ۳)** |
| `web/js/domain/stageClassifier.js` | ۹۷۳ | تفکیک هستهٔ طبقه‌بندی عمومی از جداول زبانی (`es`) | برنامه‌ریزی‌شده |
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
| `data/repository/ReviewRepository.kt` | ۲٬۸۱۷ → ۲٬۳۷۲ | استخراج `ReviewPrioritySelection.kt` (۲۲۵ خط — موج ۴) و در موج ۵ استخراج `ReviewRelatedOrdering.kt` (۱۸۵ خط — حذف تکرار ساخت گراف روابط بین `promoteRelatedWithTolerance` و `orderFlashcards`) و `ReviewQuizQuestionBuilder.kt` (۱۷۸ خط — نمونه‌برداری و امتیازدهی مستقل از زبان گزینه‌های آزمون) با حفظ ۱۰۰٪ API عمومی | **بخش عمده انجام‌شده (موج ۴ و ۵)** |
| `data/repository/VocabularyRepository.kt` | ۲٬۳۸۵ → ۲٬۲۰۳ | استخراج `VocabularyAnalyticsRepository.kt` (۲۰۷ خط — آمار ماندگاری، پیش‌بینی مرور، بازه‌های ساعتی و تسلط دسته‌ها) و `VocabularyNoteFormatter.kt` (۳۸ خط — قالب‌بندی خالص یادداشت غنی‌شده) در موج ۵ | **بخش اول انجام‌شده (موج ۵)** |
| `data/repository/BackupRepository.kt` | ۲٬۳۶۲ → ۲۴۲ | استخراج صادرکننده‌ها و ذخیره‌سازی (`BackupModels.kt`، `BackupCsvExporter.kt`، `BackupJsonExporter.kt`، `BackupFileStorage.kt` در موج ۳–۴) و هستهٔ تجزیه و بازیابی تراکنشی JSON به `BackupJsonParser.kt` (۶۸۹ خط)، `BackupJsonRestorer.kt` (۶۵۹ خط) و `BackupDualCatalogRestorer.kt` (۲۵۹ خط) در موج ۶ با حفظ ۱۰۰٪ API عمومی (کاهش ۹۰٪) | **انجام‌شده (موج ۳، ۴ و ۶)** |
| `data/repository/SeedImporter.kt` | ۲٬۱۵۴ | تفکیک خوانندهٔ بذر، اعمال اصلاحات مهاجرتی و به‌روزرسانی متادیتا | برنامه‌ریزی‌شده |
| `ui/screens/LibraryScreen.kt` | ۱٬۹۳۸ | تفکیک دیالوگ پالایش، فیلتر و ردیف‌های کتابخانه | برنامه‌ریزی‌شده |
| `data/sync/CloudSyncManager.kt` | ۱٬۹۱۴ | تفکیک pull، push/outbox، همگام‌سازی متادیتای فارسی و کالیبراسیون دشواری | برنامه‌ریزی‌شده |
| `domain/text/TextUtilities.kt` | ۱٬۸۱۹ → ۹۰۷ | استخراج `SpanishMorphology.kt` (۱٬۰۵۸ خط، هم‌تراز با `web/js/domain/spanishMorphology.js`) با حفظ سازگاری کامل تمام متدها | **بخش اول انجام‌شده (موج ۲)** |
| `domain/algorithm/VocabularyAuditService.kt` | ۱٬۷۱۶ | تفکیک اسکنر عمومی و اعمال‌کنندهٔ طرح ادغام بر پایهٔ `LanguageProfile` | برنامه‌ریزی‌شده |
| `ui/screens/FlashcardScreen.kt` | ۱٬۵۴۳ | تفکیک کارت، کنترل صوت و دکمه‌های امتیازدهی | برنامه‌ریزی‌شده |
| `ui/screens/SettingsScreen.kt` | ۱٬۳۶۰ | تفکیک بخش‌های تنظیمات مطالعه، الگوریتم، صوت و پوسته | برنامه‌ریزی‌شده |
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

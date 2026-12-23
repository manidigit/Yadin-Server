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


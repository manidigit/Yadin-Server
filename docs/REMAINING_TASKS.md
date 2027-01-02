# یادین | فهرست منسجم و اولویت‌بندی‌شدهٔ کارهای باقی‌مانده (Backlog)

آخرین به‌روزرسانی: **۲ ژانویه ۲۰۲۷** · هم‌راستا با **Android `8.4`** (کد ساخت **`1008`** · Room **`20`** · کاتالوگ v2 بذر **`151`** / **`unified_v2_151`** · IndexedDB **`v5`** · `V5_LEGACY_DUAL_WRITE=false`)  
[معرفی و نمایه مستندات](../README.md#docs-index) · [نقشهٔ راه دیتابیس v2](DATABASE_OPTIMIZATION_ROADMAP.md) · [سند جامع مشخصات](Yadin-Specification.md) · [تاریخچهٔ انتشار](../CHANGELOG.md) · [نمای وضعیت یکپارچه](Yadin-Specification.md#status-overview)

> **وضعیت فاز B معماری یکپارچه دیتابیس v2:** تکمیل شد (قرارداد مشترک v2، کاتالوگ `.json.gz`-only نسخه `151`، Room `19 → 20`، MariaDB `027`، IndexedDB `v4 → v5`، تک‌نویسی `user_card_state`، بیلد آفلاین اندروید و دیپلوی دستی سرور). جزئیات و فهرست فاز C (حذف فیزیکی جداول قدیمی پس از تست عملی) در [DATABASE_OPTIMIZATION_ROADMAP.md](DATABASE_OPTIMIZATION_ROADMAP.md) ثبت است.

> این سند تمام کارهای باز، در حال پایش و اختیاری استخراج‌شده از [فصل ۱۷ و ۱۸ مشخصات](Yadin-Specification.md#s17)، [نقشه راه بهینه‌سازی دیتابیس](Yadin-Specification.md#appendix-db-roadmap)، [نقشهٔ معماری ماژولار](Yadin-Specification.md#appendix-modular)، [گزارش‌های ممیزی فنی](Yadin-Specification.md#appendix-audit-report) و [نمای وضعیت نسخه ۵](Yadin-Specification.md#status-overview) را در یک مرجع واحد و عملیاتی جمع‌آوری کرده است.
> موارد انجام‌شده در موج‌های ۱ تا ۱۹ ماژولارسازی (`D119`–`D129`) و بهینه‌سازی‌های سرعت/حجم (`D130`) اینجا تکرار نشده‌اند و صرفاً کارهای واقعاً باقی‌مانده فهرست شده‌اند.

---

## دسته ۱: راستی‌آزمایی زنده، تست دستگاه واقعی و پایش استقرار (اولویت فوری)

- [ ] **تست عملی مالک محصول روی گوشی اندروید واقعی (`7.8 / 1002`) و مرورگر وب:**
  - بررسی ارتقای درجا بدون افت داده (`Room 18 → 19` در اندروید، `IndexedDB v3 → v4` در وب) و دریافت نسخه جدید بدون خطا در بررسی OTA (`VersionCodeMismatch` و حذف کش `D127`/`D128`).
  - آزمون جهت معکوس (`fa → es`)، تفکیک آمار حساب و جهت، رنگ‌بندی روزهای متوالی (خاکستری/نارنجی)، نبود سوایپ فلش‌کارت، پنل مدیریت مستقل فارسی، کارت هدف روزانه (`X از Y`) و همگام‌سازی `dailyGoal` / `defaultSessionLimit` بین موبایل و وب (`D126`).
  - آزمون عملی بهینه‌سازی‌های `D130`: نمایش صحیح تمام ۸۱ آیکون برداری محلی و ۲۲ آیکون پایه در صفحات مختلف اندروید، بررسی اندازه واقعی APK منتشرشده (`R8`/`ProGuard`)، ساخت و بازیابی پشتیبان ایمنی فشرده (`.json.gz` و خوانش جریانی `JsonReader`) و کارکرد کش/فشرده‌سازی وب.
- [ ] **بررسی بصری بند ۵ فصل ۱۷ روی دستگاه واقعی (`D118`):**
  - اطمینان از ترتیب نمایش کلمات مرتبط روی پشت کارت بدون چرخاندن اضافی کارت در اندروید و وب (جزئیات در [فصل ۱۷](Yadin-Specification.md#s17)).
- [ ] **اجرای اسکریپت فقط‌خواندنی `DATA-01` و پیش‌پرواز V5 در `phpMyAdmin`:**
  - اجرای کوئری‌های `SELECT` فایل [`database/audits/data01_and_v5_preflight_readonly.sql`](../database/audits/data01_and_v5_preflight_readonly.sql) روی دیتابیس زنده MariaDB جهت تأیید نهایی مهاجرت‌های `018` و `019` و شمارش‌های پایه.
- [ ] **پایش استقرار زنده (پنجره ۱۴ تا ۳۰ روزه) و وضعیت CI:**
  - رصد مداوم `/api/v1/health` و `/api/v1/ready` (`V5_BILINGUAL_REVIEW_MODE=bilingual`، `V5_LAZY_CARD_STATE_READS=true` و حفظ `V5_LEGACY_DUAL_WRITE=true`) پس از انتشارهای جدید و بررسی نبود خطا در لاگ سرور (`D130` روی Apache/PHP هاست).
  - بررسی خروجی تست `./gradlew testDebugUnitTest` در GitHub Actions؛ در صورت گزارش شکست `VocabularyAuditServiceTest.kt:295` روی بذر زنده، استخراج فهرست دقیق `Unexpected duplicates` از artifact گزارش `TEST-*.xml` بدون حذف یا تضعیف تست.
- [ ] **کنترل نهایی وضعیت عملیات `G23` روی هاست تولیدی:**
  - تأیید وضعیت بذر `149` (`g23_apply`) و اجرای بررسی‌های پس از انتشار طبق [پیوست ب (G23)](Yadin-Specification.md#appendix-g23) در صورت باقی‌بودن هر مرحلهٔ عملیاتی یا بازبینی پس از ادغام.

---

## دسته ۲: بهینه‌سازی پایگاه داده سرور و حذف امن دوگانه‌نویسی (`V5_LEGACY_DUAL_WRITE`)

*(مرجع کامل و معیارهای پذیرش در [پیوست د: نقشه راه دیتابیس](Yadin-Specification.md#appendix-db-roadmap) — گام‌های ۱ و ۲ انجام شده‌اند و `V5_LEGACY_DUAL_WRITE=true` فعلاً فعال است.)*

- [ ] **گام ۳ — اندازه‌گیری واقعی و ممیزی پایه روی دیتابیس زنده / بکاپ:**
  - باز کردن گزارش‌های فقط‌خواندنی `GET /api/v1/admin/diagnostics/optimization`، `GET /api/v1/admin/diagnostics/storage` و `GET /api/v1/admin/users/{id}/learning-summary/compare` از پنل مدیریت وب.
  - ثبت اعداد واقعی حجم داده/ایندکس و اطمینان از صفر بودن تمام شاخص‌های مغایرت: `missingPracticedInUcs == 0`، `stageMismatches == 0`، `nextReviewDayMismatches == 0`، `sm2Mismatches == 0`، `fsrsMismatches == 0`، `difficultyMismatches == 0`، `veryHardRegressions == 0` و `softDeleteMismatches == 0`.
- [ ] **نگهداری دوره‌ای جدول‌های پررشد (مستقل از G23):**
  - بررسی خروجی `GET /api/v1/admin/diagnostics/auth-cleanup-preview` و اجرای کنترل‌شدهٔ پاک‌سازی `access_tokens` (منقضی/لغو >۲۴ ساعت)، `refresh_tokens` (>۷ روز) و `rate_limits` (>۲ روز) و بازیابی فضای InnoDB از پنل ادمین.
  - بررسی اندازه واقعی و برنامه‌ریزی پاک‌سازی امن برای آیتم‌های نشست‌های بسته (`COMPLETED` / `ABANDONED` در `user_review_session_items`) و `payload_json` نسخه‌های قدیمی `vocabulary_changes` (با حفظ کامل ستون‌های متادیتای revision و concept).
- [ ] **گام ۴ — فعال‌سازی `LegacyIngressTranslator`:**
  - بررسی پوشش قراردادی درخواست‌های نسخه‌های قدیمی کلاینت روی `user_card_state`، سپس فعال‌سازی مترجم ورودی در `SyncService::push()` بدون افت تاریخچه (`user_review_history` و `user_daily_stats`).
- [ ] **گام ۵ — خاموش کردن ایمن `V5_LEGACY_DUAL_WRITE=false`:**
  - پس از طی موفق گام‌های ۳ و ۴ و حداقل ۱۴ تا ۳۰ روز پایش بدون رگرسیون، خاموش کردن نوشتن دوگانه در تنظیمات deploy (در این مرحله هیچ جدولی `DROP` نمی‌شود تا امکان بازگشت فوری برقرار بماند).
- [ ] **گام ۶ — آرشیو سرد و تصمیم‌گیری نهایی (فقط پس از اتمام کامل G23 و دوره سکوت طولانی):**
  - ارزیابی آرشیو سرد `user_learning_states` و `user_difficulty_states` پس از انتقال کامل `CloudSyncOutboxRecovery.kt` و تأیید صفر ردیف وابسته.
  - بررسی پیش‌شرط‌های بازنشستگی تدریجی `contents`، پاک‌سازی/آرشیو `catalog_id_mappings`، `catalog_ambiguity_audit`، `g23_restore` و ستون‌های dual-ID در `translations` و `concept_relations` (صرفاً پس از تأیید صریح مالک و صفر بودن ردیف غیر-`es`/`fa` و نامنطبق).

---

## دسته ۳: کیفیت کاتالوگ، محتوای مستقل فارسی و بازبینی زبانی

- [ ] **تکمیل دسته‌بندی موارد `UNCLASSIFIED` کاتالوگ مستقل فارسی:**
  - دسته‌بندی تدریجی موارد بدون دسته از بخش «مدیریت مستقل کاتالوگ فارسی» در پنل وب ادمین.
- [ ] **بازبینی معنایی جفت‌های نیم‌فاصله و موارد ترکیبی جداشده:**
  - بررسی و تصمیم‌گیری نهایی برای ۵ جفت نیم‌فاصله باقی‌مانده و موارد جداشده از ۴۸۷ ترکیب فارسی.
- [ ] **موارد باز کاتالوگ و روابط در [فصل ۱۷ مشخصات](Yadin-Specification.md#s17):**
  - بررسی ۶ نمونهٔ رابطه (`el miedo`، `el oeste`، `el asalto`، `el premio / el permiso`، `noble` و `la tarea`) و ۵ استثنای دارای اسلش به‌جامانده از نسخهٔ `135`.
  - تکمیل راستی‌آزمایی پیامدهای صف خالی در عمل مطابق جدول بند ۳ تا ۵ فصل ۱۷.
- [ ] **موارد ثابت و بدون تغییر طبق تصمیم کارفرما (جهت شفافیت):**
  - پاک‌سازی حروف عربی قدیمی `ي/ى/ك` انجام **نمی‌شود** (`D18` محفوظ).
  - فهرست `historicalGlobalIds` (`ARCH-02`) برای محافظت از ارتقای دیتابیس مالک حفظ می‌ماند.
  - تجمیع سرور-ساید `shadowComparison` اختیاری باقی می‌ماند.

---

## دسته ۴: بدهی‌های فنی، معماری اندروید/وب و آزمون‌های تکمیلی ممیزی‌ها

*(استخراج‌شده از [پیوست هـ: ممیزی ۳۸ فصلی](Yadin-Specification.md#appendix-audit-report) و [پیوست و: ممیزی ۱۹ دسامبر](Yadin-Specification.md#appendix-audit-20261219) پس از حذف موارد حل‌شده)*

- [ ] **معماری و رابط اندروید (`YADIN-ARCH-002` و `YADIN-FUNC-001`):**
  - مهاجرت از پشته دستی `mutableStateListOf<Screen>()` در `MainActivity.kt` به **Navigation Compose تایپ‌امن (`@Serializable` Routes)** جهت پشتیبانی استاندارد از Process Death و Predictive Back.
  - حذف باقی‌ماندهٔ روش قدیمی `resources.updateConfiguration()` در `MainActivity.kt` و استفاده از API رسمی `AppCompatDelegate.setApplicationLocales()` / `LocaleManager` برای پایداری RTL/LTR در اندروید ۱۳+.
  - افزودن کلیدهای پایدار `key` در لیست‌های `LazyColumn` باقی‌مانده در صورت مشاهده افت نرخ فریم، و آزمایش عملی مصرف حافظه و چرخش بکاپ‌ها.
- [ ] **بهینه‌سازی و حافظه وب (`YADIN-FUNC-002`):**
  - ممیزی نهایی شنونده‌های رویداد پنجره (`keydown` / `online`) هنگام باز و بسته شدن مودال‌های متعدد در جلسات بسیار طولانی وب جهت اطمینان از صفر نشت حافظه.
- [ ] **همگام‌سازی، امنیت و قراردادهای سرور (`ACT-03`، `AUD-*`، `DOC-*`):**
  - تبدیل حلقه‌های تک‌ردیفی باقی‌مانده در همگام‌سازی سرور به Batch Upsert جهت کاهش ریسک تایم‌اوت cPanel در بسته‌های حجیم (`ACT-03`).
  - بررسی تنظیمات `access log` هاست واقعی برای اطمینان از ثبت‌نشدن عبارت‌های جست‌وجوی PII در URL و تکمیل کنترل خطای `409` در `PATCH` بدون تغییر پروفایل مدیر (`AUD-ADMIN-01` / `AUD-ADMIN-02`).
  - هم‌ترازی دقیق سهم ۳۰٪ مرحله بالاتر در برابر مثال پذیرش ۱۳/۵/۲ در [معماری انتخاب مرور](Yadin-Specification.md#src-review-selection-system) (`AUD-REVIEW-01`)، تعیین سیاست رسمی بستن خودکار جلسات `ACTIVE` قدیمی‌تر از ۷ روز (`AUD-MAINT-02`)، و تعیین سیاست نگهداری `options_json` تاریخی (`DOC-13`).
  - بررسی همگام‌سازی حذف دسته با مفاهیم متصل روی دستگاه‌های متعدد و آزمون بازیابی نشست قطع‌شده/refresh مبهم شبکه در اندروید (`AUD-AUTH-02` تکمیلی / خطای شبکه حین POST).
- [ ] **تست‌ها و ابزارهای ایستا (`CODE-QUALITY-02/03` و پیگیری‌های باز):**
  - افزودن تست‌های تزریق خطا برای `VocabularyCorrectionRepository.apply()` و تست‌های سخت‌گیرانه آکسان/متن خالی روی `looseSpanishMatch()` (`AUD-CORR-01`).
  - هم‌گام‌سازی تست قرارداد مقادیر پیش‌فرض اشتراک میان PHP، وب و اندروید از یک منبع مرجع مشترک (`CODE-QUALITY-03`).
  - اجرای تحلیل AST برای شناسایی پیچیدگی تابعی و کدهای بی‌استفاده در وب، اندروید و اسکریپت‌ها.

---

## دسته ۵: استانداردسازی اختیاری فایل‌های باقی‌مانده (`500` تا `1,100` خط) و نظافت مخزن

> **وضعیت فعلی پس از موج نوزدهم (`D129`):** تمام فایل‌های کد وب (بیشینه `670` خط)، اندروید (بیشینه `874` خط) و سرور PHP (بیشینه `844` خط) **زیر سقف `900` خط** قرار دارند. موارد زیر فقط در صورت نیاز به استانداردسازی ریزدانه یا رسیدن به سقف `500` خط اختیاری هستند:

- [ ] **اسکریپت‌های پایتون (`8` فایل بالای `500` خط):**
  - **اولویت اول (`> 1,000` خط — تنها فایل بالای هزار خط در کل مخزن):** `scripts/classify_20_stages.py` (`1,086` خط — جداسازی جداول واژه‌ای از موتور امتیازدهی).
  - فایل‌های `513` تا `826` خط: `stage2a_migration_audit.py` (`826`)، `persian_classifier_stage2a.py` (`694`)، `run_v5_step4_shadow_trial.py` (`668`)، `verify_snapshot_pagination.py` (`579`)، `sync_live_seed.py` (`545`)، `db_optimization_audit.py` (`545`) و `evaluate_persian_stage2a.py` (`513`).
- [ ] **فرانت‌اند وب (`24` فایل بین `510` تا `670` خط — اولویت تعمیم چندزبانه):**
  - `web/js/ui/libraryView.js` (`670`)، `web/js/domain/spanishMorphology.js` (`665` — اتصال کامل به `LanguageRegistry`)، `web/js/domain/textPrimitives.js` (`654`)، `web/js/domain/subscriptionEntitlement.js` (`637`)، `web/js/core/api.js` (`570`)، `web/js/domain/bilingualReview.js` (`568` — تعمیم با `DirectionPair`)، `web/js/ui/adminPersianCatalogCard.js` (`557`) و ماژول‌های `510..652` خطی.
- [ ] **سرور PHP (`19` فایل بین `517` تا `844` خط):**
  - `DatabaseOptimizationDiagnosticsService.php` (`844`)، `AuthService.php` (`820`)، `SyncService.php` (`797`)، `SeedImportService.php` (`749`)، `VocabularyPublisherService.php` (`707`)، `PersianCatalogAdminService.php` (`705`)، `SubscriptionAdminService.php` (`699`) و موارد `517..679` خطی.
- [ ] **کلاینت اندروید (`50` فایل بین `513` تا `874` خط):**
  - `VocabularyParser.kt` (`874`)، `SpanishMorphology.kt` (`867`)، `LibraryViewModel.kt` (`847`)، `CommonComponents.kt` (`844`)، `ImportScreen.kt` (`840`)، `CloudSyncManager.kt` (`832`)، `BackupJsonParser.kt` (`822`)، `SettingsViewModel.kt` (`770`) و موارد `513..815` خطی.
- [ ] **پاک‌سازی نهایی پوشهٔ `archive/` ([فصل ۱۸ مشخصات](Yadin-Specification.md#s18)):**
  - پس از اطمینان از چند انتشار پایدار بدون مشکل روی وب، سرور و اندروید، حذف نهایی پوشهٔ [`archive/`](../archive/) در یک کامیت مستقل.

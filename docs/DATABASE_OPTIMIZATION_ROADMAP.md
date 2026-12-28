# نقشه راه بهینه‌سازی، تشخیص افزونگی و حذف امن دوگانه‌نویسی دیتابیس یادین

> **وضعیت این فاز:** کاملاً **فقط‌خواندنی (Read-Only)**.
> هیچ جدولی حذف نشده، هیچ ستونی تغییر نکرده، هیچ رکوردی پاک نشده، هیچ مهاجرت جدیدی اجرا نشده، `V5_LEGACY_DUAL_WRITE` خاموش نشده، هیچ تنظیم سرور عملیاتی تغییر نکرده، هیچ کلمه/ترجمه/رابطه/مرحله/سطحی دست‌کاری نشده، هیچ سابقه مرور یا یادگیری لمس نشده و هیچ نسخه (revision) جدیدی منتشر نشده است.
> همچنین **کاهش تعداد جدول‌ها هدف بهینه‌سازی نیست**؛ هدف اصلی حذف کپی‌های واقعی داده، جلوگیری از رشد کنترل‌نشده جداول عملیاتی، حفظ ۱۰۰٪ تاریخچه و کارایی کاربران آفلاین و نسخه‌های قدیمی، و آماده‌سازی بدون ریسک برای توسعه چندزبانه است.

---

## ۱. خلاصه اجرایی و اصلاح آمار دقیق جداول

در پیام اولیه قبل از اسکن خودکار کل مخزن، تعداد جداول به‌صورت تقریبی ۳۴ جدول برآورد شده بود. پس از اسکن مستقیم تمام فایل‌های مهاجرت و کد PHP با ابزار فقط‌خواندنی `scripts/db_optimization_audit.py --scan-repo`:

- **جداول تعریف‌شده در `database/migrations/` (`001` تا `026`):** **۳۶ جدول**
- **جدول ساخته‌شده در زمان اجرا (Runtime):** **۱ جدول** (`g23_restore` در `src/Services/G23Merge.php:36-38`)
- **جمع کل جداول در محیط عملیاتی:** **۳۷ جدول**
- **تنظیم فعلی محیط عملیاتی (`.github/workflows/deploy.yml:170`):**
  - `V5_BILINGUAL_REVIEW_MODE=bilingual`
  - `V5_LAZY_CARD_STATE_READS=true`
  - `V5_LEGACY_DUAL_WRITE=true`
- **وضعیت اجازه پاک‌سازی جداول قدیمی در این فاز:** **`false` (`legacyCleanupPermitted: false`)**

---

## ۲. فهرست دقیق وابستگی‌های خواندن و نوشتن (PHP، وب، اندروید، مهاجرت و همگام‌سازی)

### ۲.۱. خروجی دقیق اسکن خودکار PHP (`scripts/db_optimization_audit.py --scan-repo`)

| جدول | تعداد ارجاع خواندن (SQL) | تعداد ارجاع نوشتن (SQL) | نکته و محل‌های کلیدی |
| --- | ---: | ---: | --- |
| `contents` | 9 | 7 | نوشتن: `SeedImportService.php:486,494`، `VocabularyPublisherService.php:232,234`، `PersonalVocabularyService.php:989,991`، `G23Merge.php:139`. خواندن: `VocabularyQueryService.php:570`، `PersonalVocabularyService.php:50`، `AdminVocabularyDraftService.php:314`، `DualIdIntegrityAuditService.php:827`، `G23Preview.php:22`. |
| `user_learning_states` | 5 | 3 | `SyncService.php:406,423,499,544`، `AdminDirectory.php:221,237`، `DatabaseMaintenanceService.php:82`، `StorageDiagnosticsService.php:210`. |
| `user_difficulty_states` | 2 | 3 | `SyncService.php:646,663,695,727`، `StorageDiagnosticsService.php:230`. |
| `user_card_state` | 11 | 9 | `App.php:203`، `G23Preview.php:16,17`، `SyncService.php:1315,1328,1446,1455,1479,1840,1846,1853` (خواندن) و `SyncService.php:1528,1584,1634,1672,1713,1755,1875,1928,1994` (نوشتن). |
| `user_card_state_reconciliation` | 2 | 0 | `SyncService.php:1405,1413` (**باگ نام ستون در خط ۱۴۱۳ — بخش ۴ را ببینید**). |
| `catalog_id_mappings` | 0 | 0 | ارجاع SQL مستقیم ندارد؛ **ارجاع پیکربندی آرایه‌ای** در `DualIdIntegrityAuditService.php:105-122` و لیست تشخیصی `StorageDiagnosticsService.php:21`، و پرشده در مهاجرت `021_bilingual_concepts_and_translations.sql:269`. |
| `catalog_ambiguity_audit` | 0 | 0 | ارجاع SQL مستقیم ندارد؛ فقط در لیست تشخیصی `StorageDiagnosticsService.php:22` و مهاجرت `021_bilingual_concepts_and_translations.sql:305,341`. |
| `vocabulary_obsolete_ids` | 2 | 2 | **فعال:** `SeedImportService.php:647,651` و `VocabularyPublisherService.php:306,310` (ردیابی شناسه‌های منسوخ/ادغام‌شده). |
| `g23_restore` | 1 | 1 | **فعال برای بازگردانی نسخه ۱۴۹:** `G23Merge.php:123` (خواندن) و `G23Merge.php:159` (نوشتن). |
| `sync_operations` | 5 | 3 | `SyncService.php:167,363,364,2860` (پاک‌سازی خودکار بیش از ۴۸ ساعت هنگام push) و `StorageDiagnosticsService.php:91,170`. |
| `sync_change_log` | 15 | 9 | `SyncService.php:71,74,141,370,960,2786,2816,2826`، `PersonalVocabularyService.php:467,1035,1044`، `SettingsService.php:114,122`، `DatabaseMaintenanceService.php:88,130,133,137`، `StorageDiagnosticsService.php:123`. |
| `vocabulary_changes` | 7 | 7 | `G23Merge.php:74`، `PersianCatalogAdminService.php:532,536`، `SeedImportService.php:706,711`، `VocabularyPublisherService.php:626,635,692,696`، `VocabularyQueryService.php:437`، `StorageDiagnosticsService.php:301`. |
| `audit_logs` | 3 | 3 | `AuditLogger.php:28`، `SubscriptionAdminService.php:467,601,643`، `TokenService.php:345`، `StorageDiagnosticsService.php:382`. |
| `user_review_attempts` | 2 | 1 | خواندن: `SyncService.php:1301` و `StorageDiagnosticsService.php:328`. نوشتن پویا: `SyncService.php:2074` (`INSERT IGNORE / INSERT OR IGNORE INTO user_review_attempts`). نگهداری پویا: `DatabaseMaintenanceService.php:68`. |
| `user_review_history` | 5 | 2 | `SyncService.php:1091,1194,1227`، `AdminDirectory.php:233`، `DatabaseMaintenanceService.php:86`، `StorageDiagnosticsService.php:252,325`. |
| `user_review_sessions` | 6 | 4 | `SyncService.php:794,809,856,885,1133,1139`، `DatabaseMaintenanceService.php:55`، `StorageDiagnosticsService.php:273,277`. |
| `user_review_session_items` | 6 | 4 | `SyncService.php:958,974,1001,1029,2776,2791`، `DatabaseMaintenanceService.php:73`، `StorageDiagnosticsService.php:274`. |
| `user_daily_stats` | 2 | 1 | `SyncService.php:1300,2090`، `StorageDiagnosticsService.php:322`. |
| `access_tokens` | 3 | 7 | `TokenService.php:75,129,275,398,467,472,500,544,554`، `StorageDiagnosticsService.php:360`. |
| `refresh_tokens` | 3 | 10 | `TokenService.php:60,192,254,264,374,395,403,476,481,502,542,551`، `StorageDiagnosticsService.php:373`. |
| `rate_limits` | 4 | 7 | `RateLimiter.php:19,27,35,61,71,83,91`، `DatabaseMaintenanceService.php:97`، `StorageDiagnosticsService.php:385`. |

> نکته: `DualIdIntegrityAuditService.php:129-130` و `137-138` همچنین جداول `user_learning_states` و `user_difficulty_states` را از طریق ساختار پیکربندی (نه فقط SQL مستقیم) بررسی می‌کند.

### ۲.۲. وابستگی‌های وب (`web/js/`)

اسکن خودکار ۹ مرجع کلیدی دوگانه‌نویسی و `user_card_state` را پیدا کرد:
- `web/js/core/reviewEngine.js:794,824,850,868,871` — صف کردن `user_card_state` فقط به‌صورت مشروط با پرچم `v5EnqueueUserCardStateSync === true` فعال می‌شود.
- `web/js/core/syncPushPullHelpers.js:79,307` — ارسال و دریافت تغییرات `user_card_state` کنار موجودیت‌های قدیمی.
- `web/js/core/db.js:254` — تعریف store مربوط به `user_card_state`.
- `web/js/actions/backupActions.js:392` — بازیابی/پشتیبان‌گیری با در نظر گرفتن `user_card_state`.

### ۲.۳. وابستگی‌های اندروید (`android-reference/app/src/main/java/`)

اسکن خودکار ۳۸ ارجاع به `userCardStateDao` / `ENTITY_USER_CARD_STATE` / `user_card_state` پیدا کرد؛ مهم‌ترین نقاط تصمیم‌گیرنده:
- `ReviewRepository.kt:1794-1795` و `1832-1836` — صف کردن `user_card_state` مشروط به حالت `BILINGUAL && lazyCardStateReads`.
- `CloudSyncChangeApplier.kt:243-244` — اعمال تغییرات دریافتی `user_card_state`.
- `CloudSyncOutboxRecovery.kt:374-410` — بازسازی `review_history` از روی `learning_states` در صورت کمبود.
- `SyncOutboxRecorder.kt:66`، `SyncPayloadBuilder.kt:32,61`.
- `BackupJsonExporter.kt:77` و `BackupJsonRestorer.kt:161,166,256,335`.
- `UserCardStateDao.kt`، `UserCardStateEntity.kt:19`، `YadinDatabase.kt:74`، `YadinMigration17To18.kt`.
- `BilingualReviewEngine.kt:85`، `PersianLibraryAuditHelper.kt:425,835`، `VocabularyAuditFixApplier.kt:309,754-755`.

### ۲.۴. فهرست کامل ۳۶ جدول مهاجرت + ۱ جدول زمان اجرا

- `001_initial_schema.sql`: `categories`, `concept_categories`, `concepts`, `contents`, `devices`, `refresh_tokens`, `user_settings`, `users`, `vocabulary_changes`, `vocabulary_revisions`
- `002_android_compatibility_and_security.sql`: `access_tokens`, `audit_logs`, `rate_limits`, `schema_migrations`, `vocabulary_obsolete_ids`
- `003_personal_learning_and_sync.sql`: `sync_change_log`, `sync_operations`, `user_achievements`, `user_difficulty_states`, `user_learning_states`, `user_review_history`, `user_review_session_items`, `user_review_sessions`
- `004_admin_vocabulary_drafts.sql`: `admin_vocabulary_drafts`
- `005_concept_relations_and_focus_pool.sql`: `concept_relations`, `user_focus_concepts`
- `006_user_subscriptions.sql`: `subscription_admin_requests`, `subscription_policies`
- `009_admin_profiles.sql`: `admin_user_profiles`
- `015_daily_stats_and_review_attempts.sql`: `user_daily_stats`, `user_review_attempts`
- `021_bilingual_concepts_and_translations.sql`: `catalog_ambiguity_audit`, `catalog_id_mappings`, `translations`
- `022_user_card_state_v5.sql`: `user_card_state`
- `024_stage2b_multilingual_learning_state.sql`: `user_card_state_reconciliation`
- زمان اجرا (`src/Services/G23Merge.php:36-38`): `g23_restore`

---

## ۳. تفکیک داده واقعاً تکراری از جداول شبیه ولی دارای نقش متفاوت

### ۳.۱. افزونگی‌های واقعی (کاندیدای جمع‌آوری در فازهای آینده)

1. **`contents` در برابر `concepts` + `translations`:** تا وقتی فقط `es`/`fa` و نوع `term`/`translation` باشند، متن کلمات و ترجمه‌ها دو بار ذخیره می‌شود. *پیش‌نیاز حیاتی:* پیش از هر تصمیم درباره بازنشستگی، خروجی تشخیصی باید ثابت کند صفر ردیف غیر-`es`/`fa`، صفر ردیف غیر-`term`/`translation` (`note`/`example`/`pronunciation`)، صفر `note` ارزشمند و صفر ردیف متن نامنطبق وجود دارد — و پروژه پاک‌سازی G23 تمام شده باشد.
2. **`user_learning_states` + `user_difficulty_states` در برابر `user_card_state`:** سه جدول به‌صورت هم‌زمان وضعیت یادگیری و سختی را نگه می‌دارند. در حالت *lazy* جدول `user_card_state` فقط برای کارت‌های تمرین‌شده رکورد دارد.
3. **ستون‌های دوگانه شناسه (`translations.es_public_id`/`fa_public_id` و `concept_relations.*_public_id`):** از نظر منطقی تکراری با `JOIN` روی `concepts` هستند، **اما فعلاً فعال و الزامی‌اند** (به‌ویژه برای `G23Merge::integrity()`، `G23Preview`، `DualIdIntegrityAuditService` و کلاینت‌ها).
4. **آیتم‌های جلسات بسته‌شده در `user_review_session_items`:** ردیف‌هایی که به جلسات `COMPLETED` یا `ABANDONED` تعلق دارند فقط بار تاریخی اضافه ایجاد می‌کنند و با حفظ `user_review_history` و `user_daily_stats` قابل پاک‌سازی زمان‌بندی‌شده‌اند.
5. **بایگانی/ممیزی مهاجرت قدیمی (`catalog_id_mappings`، `catalog_ambiguity_audit`):** داده فعال روزانه نیستند و پس از اتمام کامل پاک‌سازی زبان‌ها و گرفتن نسخه پشتیبان، قابل ارزیابی برای آرشیو سرد هستند.

### ۳.۲. جداول شبیه ولی **غیرتکراری** (نباید ادغام یا حذف شوند)

| مورد | چرا تکراری نیست و باید حفظ شود |
| --- | --- |
| ستون‌های `sm2_*` و `fsrs_*` در `user_card_state` | هر دو الگوریتم قابل انتخاب توسط کاربر هستند (`ALLOWED_REVIEW_TYPES` در `SyncService.php:38` شامل `'SM2'` و `'FSRS'` است). |
| `user_review_sessions` vs `user_review_session_items` | نشست فعال قابل ازسرگیری در برابر صف آیتم‌های آن نشست؛ فقط آیتم‌های نشست‌های بسته‌شده افزونه‌اند. |
| `user_review_history` vs `user_daily_stats` | تاریخچه کامل تک‌تک پاسخ‌ها (ثبت‌افزا؛ ردیف‌های جدید `options_json = null` در `SyncService.php:1220,1251` ذخیره می‌کنند) در برابر جمع روزانه فشرده برای نمودار و داشبورد. |
| `user_review_attempts` | دفتر کل ۹۰روزه برای جلوگیری از ثبت تکراری و کنترل سهمیه. (`SubscriptionEvaluator.php` در حال حاضر مستقیماً از `user_review_attempts` یا `user_review_history` نمی‌خواند، اما نباید بدون بررسی مسیر quota دست‌کاری شود.) |
| `vocabulary_obsolete_ids` | فعالاً توسط `SeedImportService.php:647,651` و `VocabularyPublisherService.php:306,310` برای ثبت tombstone و ادغام شناسه‌ها استفاده می‌شود. |
| `g23_restore` | تا وقتی `seed_version === 'g23_apply'` آخرین نسخه است، تنها راه بازگردانی رسمی نسخه ۱۴۹ محسوب می‌شود. |

---

## ۴. نقص‌ها و ریسک‌های واقعی کشف‌شده در کد

1. **باگ نام ستون در `SyncService::readReconciliationSummaryCounts()` (`src/Services/SyncService.php:1413`):**
   - کد، ستون `resolution_status` را از `user_card_state_reconciliation` می‌خواند، در حالی که مهاجرت `024_stage2b_multilingual_learning_state.sql:45` نام واقعی ستون را **`reconciliation_status`** تعریف کرده است.
   - بلوک `try/catch` خطا را می‌بلعد و `null` برمی‌گرداند؛ یعنی پایش وضعیت تطبیق پیش از قطع دوگانه‌نویسی عملاً کور است.
2. **نبود انتشار `deleted_at` در دوگانه‌نویسی (`src/Services/SyncService.php:413-431` و `653-671`):**
   - وقتی ردیفی در `user_learning_states` یا `user_difficulty_states` حذف نرم (`deleted_at`) می‌شود، این حذف نرم به `user_card_state` منتقل نمی‌شود.
3. **خواندن انحصاری از جداول قدیمی در پنل مدیریت (`src/Services/AdminDirectory.php:214-253`):**
   - متد `learningSummary()` هنوز فقط از `user_learning_states` و `user_review_history` می‌خواند. اگر دوگانه‌نویسی بدون انتقال این متد خاموش شود، آمار مدیریت ناقص/قدیمی خواهد شد.
4. **ریسک از دست رفتن `review_history` برای دستگاه‌های بیش از ۱۴ روز آفلاین (`src/Services/DatabaseMaintenanceService.php:63`):**
   - وظیفه نگهداری `historyLogs` ردیف‌های `entity_type = 'review_history'` قدیمی‌تر از ۱۴ روز را از `sync_change_log` پاک می‌کند. اگر دستگاهی بیش از ۱۴ روز آفلاین بماند و `pull(sinceCursor)` بزند، ممکن است بدون دریافت سیگنال `cursor_expired` / بازهمگام‌سازی کامل، به‌صورت خاموش بخشی از تاریخچه را از دست بدهد.
5. **شکاف تاریخی `user_review_attempts` به دلیل مهاجرت ۰۱۶ (`database/migrations/016_trim_review_attempts_backfill.sql:6-8`):**
   - این مهاجرت backfill اولیه را `TRUNCATE` کرده و ایندکس `idx_review_attempts_quota` را حذف کرده است. بنابراین در ۹۰ روز اول، نبود ردیف در `user_review_attempts` الزاماً به معنی نبود پاسخ در `user_review_history` نیست.
6. **ارسال مشروط `user_card_state` در کلاینت‌ها:**
   - وب (`web/js/core/reviewEngine.js:868-877`) و اندروید (`ReviewRepository.kt:1832-1836`) هنوز ارسال `user_card_state` را پشت پرچم نگه داشته‌اند.

---

## ۵. مسیر گام‌به‌گام حذف امن دوگانه‌نویسی (`V5_LEGACY_DUAL_WRITE`) با اثبات نبود افت داده

| گام | شرح فنی | معیار قبولی (Gate) | روش بازگشت (Rollback) |
| --- | --- | --- | --- |
| **۰ (انجام‌شده در این فاز)** | پیاده‌سازی ابزارهای تشخیصی فقط‌خواندنی و مستندسازی کامل. | `tests/test_db_optimization_audit.py` ۴/۴ سبز؛ صفر تغییر روی دیتابیس و کدهای عملیاتی. | نیاز به بازگشت ندارد (فقط‌خواندنی). |
| **۱ (مستقل از G23)** | اصلاح باگ `resolution_status` → `reconciliation_status` در `SyncService.php:1413` و اتصال ابزار تشخیصی `DatabaseOptimizationDiagnosticsService` (پس از پایان تداخل G23 روی `src/App.php`). | گزارش واقعی وضعیت تطبیق بدون `null` برگردد. | برگرداندن یک‌خطی فایل. |
| **۲ (مستقل از G23)** | انتشار `deleted_at` در دوگانه‌نویسی (`SyncService.php:413-431` و `653-671`) + مهاجرت خواندن `AdminDirectory::learningSummary()` به `user_card_state` با fallback امن. | `softDeleteMismatches == 0` و تطابق آمار پنل مدیریت قبل/بعد از تغییر. | بازگشت به کوئری قدیمی با feature flag. |
| **۳ (مستقل از G23)** | اجرای ممیزی فقط‌خواندنی روی نسخه عملیاتی/بکاپ و ثبت گزارش پایه. | **صفر** در تمام معیارها: `missingPracticedInUcs == 0`، `stageMismatches == 0`، `nextReviewDayMismatches == 0`، `sm2Mismatches == 0`، `fsrsMismatches == 0`، `missingNonDefaultInUcs == 0`، `difficultyMismatches == 0`، `veryHardRegressions == 0`، `softDeleteMismatches == 0`. | توقف در این گام بدون تغییر رفتار سیستم. |
| **۴ (مستقل از G23)** | افزودن مترجم ورودی قدیمی (**Legacy Ingress Translator**) در سرور: حتی پس از توقف نوشتن در `user_learning_states`/`user_difficulty_states`، درخواست‌های push نسخه‌های قدیمی اندروید/وب مستقیماً روی `user_card_state` نگاشت و ذخیره شوند و `user_review_history` + `user_daily_stats` بدون وقفه ثبت شوند. | تست قراردادی برای payloadهای قدیمی اندروید/وب روی سرور سبز باشد. | فعال‌سازی مجدد `V5_LEGACY_DUAL_WRITE=true`. |
| **۵ (مستقل از G23، پس از تأیید گام‌های ۱–۴)** | به‌مدت حداقل ۱۴ تا ۳۰ روز در حالت خواندن انحصاری از `user_card_state` + پایش روزانه بدون خطا، سپس خاموش کردن `V5_LEGACY_DUAL_WRITE=false` (فقط توقف نوشتن در جداول قدیمی؛ **هنوز هیچ جدولی DROP نمی‌شود**). | صفر رگرسیون در `stage`، `next_review_day`، `difficulty`، `has_reached_very_hard`، `total_reviews` و `total_correct` در طول دوره پایش. | برگرداندن `V5_LEGACY_DUAL_WRITE=true` در تنظیمات deploy (جداول قدیمی هنوز سر جایشان هستند). |
| **۶ (پس از اتمام G23 و دوره سکوت طولانی)** | آرشیو سرد/اسنپ‌شات تأییدشده از `user_learning_states` و `user_difficulty_states` و بررسی بازنشستگی تدریجی `contents` فقط در صورت صفر بودن ردیف‌های غیر-`es`/`fa` و غیر-`term`/`translation` و نامنطبق. | صفر وابستگی باقی‌مانده در اسکن خودکار + تأیید صریح مالک پروژه. | بازیابی از اسنپ‌شات آرشیوشده. |

### اثبات نبود از دست رفتن داده
- تاریخچه مرور (`user_review_history`) و آمار روزانه (`user_daily_stats`) **مستقل از جداول legacy state** هستند و دست‌نخورده می‌مانند.
- تمام فیلدهای زمان‌بندی (`stage`, `next_review_day`, `sm2_*`, `fsrs_*`), سختی (`difficulty`, `has_reached_very_hard`) و شمارنده‌ها (`total_reviews`, `total_correct`, `lapses`) در `user_card_state` تجمیع شده‌اند و فقط زمانی کلید قطع دوگانه‌نویسی روشن می‌شود که ابزار تشخیصی روی داده واقعی **صفر اختلاف** نشان دهد.
- `CloudSyncOutboxRecovery.kt:374-410` باید قبل از حذف فیزیکی هر جدول قدیمی، به منبع `user_card_state` منتقل یا با سرور همگام‌سازی شود.

---

## ۶. راهبرد مدیریت رشد ۹ جدول پررشد

| جدول | وضعیت فعلی در کد | سیاست نگهداری پیشنهادی | ریسک و شرط ایمنی |
| --- | --- | --- | --- |
| `sync_operations` | پاک‌سازی خودکار ردیف‌های >۴۸ ساعت به‌ازای هر کاربر هنگام push (`SyncService.php:359-368`). | حفظ سیاست ۴۸ ساعت (یا ۷ روز برای خطایابی). | بدون ریسک برای کاربران آفلاین چون صرفاً idempotency درخواست‌های push است. |
| `sync_change_log` | موجودیت‌های قابل تغییر به‌صورت درجا جایگزین می‌شوند (`SyncService.php:2814-2823`). اما `historyLogs` لاگ‌های `review_history` قدیمی‌تر از ۱۴ روز را پاک می‌کند (`DatabaseMaintenanceService.php:63`). | **پیش از فعال‌سازی حذف خودکار:** افزودن تشخیص `sinceCursor < oldestHistorySeq` و برگرداندن پرچم `cursor_expired` برای بازهمگام‌سازی کامل. سپس پنجره ایمن ۳۰ تا ۶۰ روزه. | **بحرانی:** بدون `cursor_expired`، دستگاه‌های آفلاین >۱۴ روز داده را بی‌سروصدا از دست می‌دهند. |
| `vocabulary_changes` | `DatabaseMaintenanceService.php:65` می‌تواند `payload_json` را خالی کند؛ `VocabularyQueryService::getChanges()` (`461-487`) در صورت `NULL` بودن، داده را دوباره hydrate می‌کند. | فقط پاک‌سازی `payload_json` قدیمی‌تر از N نسخه؛ **حفظ دائمی** ستون‌های متادیتای `revision_id`, `concept_id`, `concept_public_id`, `operation`. | حفظ کامل مسیر delta sync برای نسخه‌های قدیمی کلاینت. |
| `audit_logs` | نگهداری ۹۰ روزه در `DatabaseMaintenanceService.php:69`. | ۹۰ تا ۱۸۰ روز در جدول داغ؛ آرشیو فشرده سالانه برای ردیف‌های حساس امنیتی/مالی. | مستقل از G23؛ پس از تأیید خط‌مشی امنیتی. |
| `user_review_attempts` | نگهداری ۹۰ روزه در `DatabaseMaintenanceService.php:68`. | ۹۰ روز نگهداری برای جلوگیری از تکرار؛ بررسی نیاز به بازگرداندن ایندکس quota پس از اندازه‌گیری واقعی کوئری‌ها. | مهاجرت ۰۱۶ باعث شکاف backfill اولیه شده؛ نباید به‌عنوان منبع تنها برای آمار تاریخی استفاده شود. |
| `user_review_history` | ثبت‌افزا؛ ردیف‌های جدید `options_json = null` ذخیره می‌کنند (`SyncService.php:1220,1251`). | **هرگز حذف نشود.** در آینده فقط بررسی `options_json` ردیف‌های قدیمی (پس از اندازه‌گیری دقیق حجم واقعی آن توسط ابزار تشخیصی). | آمار روزانه `user_daily_stats` باید همیشه با این جدول تطبیق شود (`reviewedDrift == 0`). |
| `access_tokens` | پاک‌سازی منقضی/لغوشده در `DatabaseMaintenanceService.php:57`. | حذف دسته‌ای ردیف‌های منقضی‌شده یا لغوشده قدیمی‌تر از ۲۴ ساعت. | کاملاً امن و مستقل از G23. |
| `refresh_tokens` | پاک‌سازی منقضی/لغوشده در `DatabaseMaintenanceService.php:58`. | حذف دسته‌ای ردیف‌های منقضی‌شده قدیمی‌تر از ۷ روز (نگهداری کوتاه برای تشخیص replay/امنیت). | کاملاً امن و مستقل از G23. |
| `rate_limits` | پاک‌سازی پنجره‌های منقضی >۲ روز در `DatabaseMaintenanceService.php:91-101`. | حذف دسته‌ای >۲ روز به‌صورت منظم. | کاملاً امن و مستقل از G23. |

---

## ۷. سناریوهای دستگاه‌های آفلاین، اندروید قدیمی، چنددستگاهی و بازگشت پس از غیبت طولانی

| سناریو | ریسک شناسایی‌شده | راهکار طراحی‌شده در این نقشه راه |
| --- | --- | --- |
| **دستگاه آفلاین >۱۴ روز** | پاک‌سازی `review_history` در `sync_change_log` باعث پرش بی‌سروصدا در `pull(sinceCursor)` می‌شود. | ابزار تشخیصی `oldestHistorySeq` و `reviewHistoryOlderThan14d` را گزارش می‌دهد؛ قرارداد سرور باید `cursor_expired` و مسیر resync کامل داشته باشد. |
| **نسخه قدیمی اندروید/وب** | هنوز `learning_state`/`difficulty_state` قدیمی می‌فرستند و ممکن است `user_card_state` را صف نکنند. | حفظ **Legacy Ingress Translator** در سرور حتی پس از `V5_LEGACY_DUAL_WRITE=false`؛ عدم حذف `vocabulary_changes` (متادیتا). |
| **کاربر چنددستگاهی** | اختلاف زمان‌بندی/سختی یا حذف نرم هم‌زمان روی دو دستگاه. | اصلاح انتشار `deleted_at` در دوگانه‌نویسی و اتکا به قوانین بازگشتی `user_card_state` (به‌ویژه جلوگیری از پسرفت `has_reached_very_hard`). |
| **بازگشت کاربر پس از غیبت طولانی** | انقضای `access_tokens`/`refresh_tokens` و قدیمی بودن `vocabulary_revision` محلی. | حفظ متادیتای `vocabulary_changes` و `vocabulary_obsolete_ids` برای هدایت درست شناسه‌ها و امکان دانلود snapshot کامل در صورت انقضای cursor. |

---

## ۸. قرارداد حفاظت از `G23Preview`، `G23Merge` و بازگردانی نسخه ۱۴۹ (`g23_restore`)

تا زمانی که پروژه موازی پاک‌سازی کلمات فارسی/اسپانیایی (G23) در حال اجرا یا دارای امکان بازگردانی است، موارد زیر **مطلقاً غیرقابل تغییر** هستند:

1. **`contents`:** مستقیماً توسط `G23Preview::QUERIES['contents']` (`src/Services/G23Preview.php:20-23`) و `G23Merge::execute()` (`src/Services/G23Merge.php:52,103,133,139,148`) استفاده می‌شود.
2. **`user_card_state.concept_id` و `prompt_entry_id`:** مستقیماً توسط `G23Preview::QUERIES['concepts']` (`src/Services/G23Preview.php:16-17`) بررسی می‌شود.
3. **ستون‌های dual-ID در `translations` (`es_public_id`, `fa_public_id`) و `concept_relations` (`source_concept_public_id`, `target_concept_public_id`):** مستقیماً در `G23Merge::integrity()` (`src/Services/G23Merge.php:166-175`) اعتبارسنجی می‌شوند.
4. **`g23_restore` و `vocabulary_revisions`:** عملیات undo (`G23Merge.php:43,123,159`) نیازمند وجود جدول `g23_restore`، برابر بودن آخرین نسخه با `seed_version === 'g23_apply'` (نسخه ۱۴۹ که بازگردانی آن نسخه ۱۵۰ می‌سازد)، و دست‌نخورده بودن `after_hash` است.
5. **`vocabulary_changes`:** توسط `G23Merge.php:74` نوشته می‌شود.
6. **عدم تداخل فایلی:** هیچ تغییری در `src/App.php`، `web/js/ui/adminView.js`، `G23Preview.php`، `G23Merge.php`، `g23Preview.js` یا تست‌های G23 اعمال نشده است.

---

## ۹. ابزارهای تشخیصی فقط‌خواندنی ایجادشده و نحوه استفاده

1. **CLI پایتون بدون وابستگی خارجی:** `scripts/db_optimization_audit.py`
   - اسکن مخزن (کاملاً بدون نیاز به دیتابیس):
     ```bash
     python3 scripts/db_optimization_audit.py --scan-repo --format markdown
     python3 scripts/db_optimization_audit.py --scan-repo --format json
     ```
   - بررسی یک دیتابیس SQLite به‌صورت فقط‌خواندنی واقعی (`mode=ro` و `PRAGMA query_only = ON`):
     ```bash
     python3 scripts/db_optimization_audit.py --sqlite path/to/db.sqlite --format json
     ```
   - خروجی همیشه شامل `"readOnly": true` و `"legacyCleanupPermitted": false` است.
2. **سرویس PHP فقط‌خواندنی (آماده برای MariaDB و SQLite):** `src/Services/DatabaseOptimizationDiagnosticsService.php`
   - برای جلوگیری از تداخل با جلسه موازی G23، عمداً هنوز به `src/App.php` متصل نشده است.
   - پس از پایان تغییرات G23 روی `src/App.php`، یک مسیر ادمین `GET` فقط‌خواندنی می‌تواند خروجی این سرویس را برگرداند.
   - **شفافیت محیط اجرا:** در این sandbox باینری `php` نصب نیست؛ بنابراین اجرای `php -l` و تست‌های PHP این سرویس باید در CI انجام شود.
3. **تست‌های خودکار پایتون:** `tests/test_db_optimization_audit.py`
   - دستور اجرا: `python3 -m unittest tests/test_db_optimization_audit.py -v`
   - **نتیجه واقعی اجرا در این نشست:** ۴ از ۴ تست موفق (`OK`).

---

## ۱۰. تفکیک واقعی‌ها (Measured) از برآوردها (Estimated) و ارزیابی ریسک/بازگشت

> چون اتصال مستقیم به دیتابیس عملیاتی MariaDB در این محیط وجود ندارد، هیچ درصد کاهش حجمی به‌عنوان «اندازه‌گیری‌شده» گزارش نمی‌شود.

| تغییر پیشنهادی | واقعیت اندازه‌گیری‌شده در مخزن | برآورد اثر حجم/سرعت (غیراندازه‌گیری‌شده) | ریسک | پیش‌نیاز و Rollback |
| --- | --- | --- | --- | --- |
| اصلاح `resolution_status` → `reconciliation_status` | تاییدشده در `SyncService.php:1413` در برابر مهاجرت `024:45` | اثر حجم: ۰؛ اثر پایش: فعال‌سازی کامل دیده‌بانی cutover | بسیار کم | بدون ریسک داده؛ Rollback یک‌خطی |
| پاک‌سازی منظم `access_tokens`, `refresh_tokens`, `rate_limits`, `sync_operations` | منطق در `DatabaseMaintenanceService.php` و `SyncService.php` موجود است | کاهش برآوردی **۵٪ تا ۲۵٪** از جداول عملیاتی (بسته به نرخ لاگین/درخواست — نیازمند اندازه‌گیری واقعی) | کم | حفظ ۲۴h/۷d برای امنیت؛ Rollback: توقف کرون |
| پاک‌سازی آیتم‌های نشست‌های `COMPLETED`/`ABANDONED` | `closedSessionItemsCount` در ابزار تشخیصی اندازه‌گیری می‌شود | برآورد کاهش قابل توجه در `user_review_session_items` برای کاربران پرمرور | کم تا متوسط | تأیید `reviewedDrift == 0` در `user_review_history` و `user_daily_stats` |
| پاک‌سازی `payload_json` قدیمی در `vocabulary_changes` | `VocabularyQueryService::getChanges()` re-hydrate می‌کند | برآورد **۳۰٪ تا ۷۰٪** کاهش حجم جدول `vocabulary_changes` (بسته به اندازه payloadها) | کم تا متوسط | حفظ دائم ستون‌های متادیتای revision و concept |
| حذف `options_json` قدیمی از `user_review_history` | ردیف‌های جدید هم‌اکنون `null` ذخیره می‌کنند | وابسته به `optionsJsonBytes` واقعی در تولید (در حال حاضر نامشخص) | متوسط | اول اندازه‌گیری با ابزار تشخیصی؛ هیچ ردیفی حذف نشود |
| خاموش کردن `V5_LEGACY_DUAL_WRITE` | هم‌اکنون `true` در `deploy.yml:170`؛ ۳ جدول state فعال است | کاهش برآوردی **۳۰٪ تا ۴۰٪** عملیات نوشتن مرور و توقف رشد دو جدول قدیمی (حجم فعلی حذف نمی‌شود) | متوسط | عبور از گام‌های ۱–۵ + Legacy Ingress Translator؛ Rollback: بازگرداندن flag به `true` |
| بازنشستگی آینده `contents` و جداول قدیمی state | ۹ خواندن/۷ نوشتن روی `contents`؛ وابستگی مستقیم `G23Preview`/`G23Merge` | برآورد بیشترین کاهش حجمی کاتالوگ (نیازمند گزارش واقعی `information_schema.TABLES`) | بالا | فقط پس از اتمام G23، اسکن ۰ وابستگی، و بکاپ/آرشیو سرد |

---

## ۱۱. چک‌لیست حفظ توسعه‌پذیری آینده

هر بهینه‌سازی آینده باید این ۶ اصل را بدون استثنا حفظ کند:
- [x] **زبان‌های بیشتر:** ساختار `concepts.language_code` و `translations` هیچ محدودیت سخت‌کدشده به `es`/`fa` ندارد.
- [x] **روابط پیشرفته:** `concept_relations` مستقل از `contents` حفظ می‌شود.
- [x] **یادگیری دوطرفه:** کلید `direction` در `user_card_state` حفظ می‌شود.
- [x] **۴ سطح سختی:** ستون `difficulty` و محافظ `has_reached_very_hard` در `user_card_state` حفظ می‌شوند.
- [x] **۲۰ مرحله یادگیری:** ستون `stage` و هر دو مجموعه پارامتر `sm2_*` و `fsrs_*` در `user_card_state` حفظ می‌شوند.
- [x] **وضعیت یادگیری مستقل:** هر کاربر و هر جهت به‌صورت مجزا در `user_card_state` (به‌شکل lazy) و با تاریخچه ثبت‌افزای `user_review_history` نگهداری می‌شود.

---

## ۱۲. جمع‌بندی نهایی: کارهای مستقل از G23 در برابر کارهای وابسته به پایان G23

| دسته | اقدام‌ها | دلیل |
| --- | --- | --- |
| **مستقل از پاک‌سازی زبان‌ها (G23)** — قابل شروع پس از تأیید هر مرحله | ۱) اصلاح باگ `resolution_status` → `reconciliation_status` در `SyncService.php:1413`.<br>۲) انتشار `deleted_at` در دوگانه‌نویسی (`SyncService.php:413-431, 653-671`).<br>۳) انتقال `AdminDirectory::learningSummary()` به `user_card_state`.<br>۴) افزودن سیگنال `cursor_expired` برای دستگاه‌های آفلاین >۱۴ روز قبل از حذف `review_history` از `sync_change_log`.<br>۵) پاک‌سازی ایمن `access_tokens`, `refresh_tokens`, `rate_limits` منقضی/لغوشده.<br>۶) افزودن `Legacy Ingress Translator` و سپس خاموش کردن `V5_LEGACY_DUAL_WRITE` (بدون حذف جدول).<br>۷) اجرای ابزارهای تشخیصی فقط‌خواندنی روی بکاپ/تولید برای ثبت اعداد واقعی. | هیچ‌کدام به `contents`، `g23_restore`، ساختار `translations`/`concept_relations` یا نسخه ۱۴۹ دست نمی‌زنند. |
| **باید منتظر پایان کامل پاک‌سازی زبان‌ها (G23) بمانند** | ۱) اتصال مسیر `DatabaseOptimizationDiagnosticsService` به `src/App.php` (فقط برای جلوگیری از تداخل ویرایش هم‌زمان با جلسه G23).<br>۲) هرگونه تغییر/آرشیو/بازنشستگی جدول `contents`.<br>۳) هرگونه تغییر در ستون‌های dual-ID جداول `translations` و `concept_relations`.<br>۴) حذف یا آرشیو `g23_restore` و تغییر در تاریخچه `vocabulary_revisions` (نسخه ۱۴۹).<br>۵) پاک‌سازی یا آرشیو `catalog_id_mappings` و `catalog_ambiguity_audit`.<br>۶) حذف فیزیکی جداول `user_learning_states` و `user_difficulty_states` و پاک‌سازی `options_json` قدیمی یا `payload_json` نسخه ۱۴۹ در `vocabulary_changes`. | مستقیماً به `G23Preview`، `G23Merge`، `g23_restore` یا امنیت بازگردانی نسخه ۱۴۹ وابسته‌اند. |

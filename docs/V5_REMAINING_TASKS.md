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
| پایتون (آزمون‌های ممیزی، مهاجرت، سایه‌ای، گام ۵، الزامات ۸گانه و مدیریت فارسی) | کامل و سبز در کانتینر | **`70` موفق + `1` رد مشروط** (`71` کل؛ رد مشروط نبود فایل seed محلی) |
| وب (IndexedDB `v4`، `bilingualReview.js`، `clock.js`، صف یکتای `fa`، تفکیک آمار و کتابخانه مستقل) | کامل و سبز در کانتینر | **`90/90` موفق** (`node --test`) + **`0` خطای سینتکس** (`node --check`) |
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

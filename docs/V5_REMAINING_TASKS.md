# چک‌لیست یکپارچه موارد باقیمانده — معماری نسخه ۵ (Yadin Architecture v5)

تاریخ تنظیم: `2026-12-20`  
وضعیت فعلی کد مخزن: **گام‌های ۱ تا ۵، اتصال واقعی UI/Repository وب و اندروید، صف یکتای فارسی در جهت معکوس (`REVERSE`) و همگام‌سازی دوسویه Push/Pull برای `user_card_state` کامل و در آزمون‌های قابل اجرا سبز هستند.**  
اسناد مرجع:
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
| بک‌اند و دیتابیس زنده (`021`/`022`، `V5CutoverConfig`، `SyncService`) | **تاییدشده روی سرور زنده** (`legacy` + `legacyDualWrite = true`) | `migrations: up_to_date`، `userCardStateTableReady: true`، `reviewedDifference: 0` |
| آزمون‌های PHP و CI (`tests/run.php` و `validate-mariadb`) | سبز در GitHub Actions | کل مسیرهای CI سبز و مستقر روی سرور |
| پایتون (آزمون‌های پذیرش، مهاجرت، سایه‌ای و گام ۵) | کامل و سبز | **`43/43`** (یا `42` موفق + `1` رد مشروط نبود فایل seed محلی) |
| وب (IndexedDB `v4`، `bilingualReview.js`، صف یکتای `fa`، شفافیت وضعیت مهاجرت) | کامل و سبز | **`61/61`** موفق |
| اندروید (Room `v18`، `BilingualReviewEngine`، صف یکتای `fa`، همگام‌سازی دوسویه) | کامل و سبز | **`193/193`** در `26` مجموعه (۰ خطا) |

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

- [~] **مرحله ۱ — حالت سایه‌ای (`shadow`):** در `.github/workflows/deploy.yml` (`V5_BILINGUAL_REVIEW_MODE=shadow`، `V5_LEGACY_DUAL_WRITE=true`، `V5_LAZY_CARD_STATE_READS=false`) و کلاینت وب (`ready` + متریک‌های `shadowStats`) آماده و پیکربندی شد؛ پس از استقرار روی سرور، پایش زنده `shadowComparison` و همگام‌سازی اندروید با حالت `shadow` انجام می‌شود.
- [ ] **مرحله ۲ — آزمایش محدود (`bilingual` قناری):** فعال‌سازی برای گروه کوچک آزمایشی روی وب و اندروید (با حفظ نوشتن دوگانه) و بررسی نرخ بازگشت آزمون به فلش‌کارت، خطاهای ۴۰۹/۴۲۲ همگام‌سازی و نبود تکراری‌شماری تلاش‌های آفلاین.
- [ ] **مرحله ۳ — فعال‌سازی کامل و پایش ۳۰ روزه:** تغییر به `V5_BILINGUAL_REVIEW_MODE=bilingual` و سپس `V5_LAZY_CARD_STATE_READS=true` (همچنان با `V5_LEGACY_DUAL_WRITE=true`).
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

## ۶. فهرست یکپارچه باگ‌ها و موارد تعویق‌افتاده (جهت حل یکجا پس از `shadow`)

- [ ] **باگ مقایسه زمانی توکن‌ها و نگهداری در MariaDB (`NOW()` در برابر `UTC_TIMESTAMP()`):** در `src/Services/StorageDiagnosticsService.php` و `src/Services/DatabaseMaintenanceService.php` مقایسه‌های MariaDB با `NOW()` (ساعت محلی میزبان) انجام می‌شود، در حالی که `TokenService`، `RateLimiter` و `AuditLogger` تاریخ‌ها را به **UTC** ثبت می‌کنند. این اختلاف ساعت باعث می‌شود توکن دسترسی فعالِ ۱۵دقیقه‌ای در گزارش `operationalTables` به‌صورت `expiredOrRevoked: 1` گزارش شود و هنگام اجرای نگهداری پیش از موعد حذف گردد. (راه‌حل: جایگزینی `NOW()` با `UTC_TIMESTAMP()` روی درایور `mysql`.)
- [ ] **خواندن وضعیت `v5Cutover` از سرور در کلاینت اندروید (`android-reference`):** در حال حاضر وب وضعیت `shadow` را از `/api/v1/ready` دریافت می‌کند؛ اندروید هنوز از مقدار محلی `settingsDao` (`LEGACY`) استفاده می‌کند و هم‌ترازی خودکار با `/api/v1/ready` برای اندروید در نوبت رفع یکجاست.
- [ ] **ارسال/تجمیع سرور-ساید لاگ‌های `shadowComparison` (اختیاری در دوره پایش):** اکنون آمار مقایسه سایه‌ای در نشست مرورگر وب ثبت و در پنل مدیر نمایش داده می‌شود؛ در صورت نیاز به تجمیع بین چند دستگاه، افزودن گزارش‌گیری سبک سمت سرور در گام رفع یکجا بررسی شود.
- [ ] **محدودیت موقعیت `AFTER` در مهاجرت‌های آتی MariaDB (درس آموخته از `021`):** فایل `021` روی سرور زنده اجرا شده و Checksum آن در `schema_migrations` قفل است (نباید ویرایش شود)؛ در مهاجرت‌های `023+` نباید در همان دستور `ALTER TABLE` ستون محاسباتی به ستون جدید یا عبارت `AFTER <ستون جدید>` ارجاع داده شود.
- [ ] **پاک‌سازی حروف عربی قدیمی (`ي`/`ى`/`ك`) در داده‌های قدیمی MariaDB:** در لایه کد برنامه و API نرمال‌سازی کامل فارسی/عربی (`TextNormalizer::cleanText`، `cleanCatalogText` و `TextUtilities.cleanText`) فعال است، اما مهاجرت SQL `021` روی داده‌های قدیمی فقط `\r/\n/\t` و `TRIM` را با مقایسه دودویی `utf8mb4_bin` اعمال می‌کند. اسکریپت پاک‌سازی و ادغام احتمالی ردیف‌های قدیمی حاوی `ي/ك` با تأیید کاربر به بعد موکول شده است.
- [ ] **حذف ۵ کلید غیرحساس `V5_*` از `.env.example`:** متغیرهای `V5_BILINGUAL_REVIEW_MODE`، `V5_LAZY_CARD_STATE_READS`، `V5_LEGACY_DUAL_WRITE`، `V5_N_TO_ONE_RULE` و `V5_MONITORING_WINDOW_DAYS` هیچ مقدار محرمانه‌ای نیستند و در `V5CutoverConfig.php` پیش‌فرض ایمن دارند؛ اما وجود آن‌ها در `.env.example` باعث نمایش پنجره واردکردن متغیر محیطی در برخی محیط‌های ابری می‌شود. حذف یا جابه‌جایی مستندسازی آن‌ها از `.env.example` فعلاً به تعویق افتاده است.
- [ ] **باگ نمایش تک‌معنایی در گزینه‌های آزمون ۴گزینه‌ای (عدم تجمیع چندمعنایی):** در وب (`buildQuizQuestion` در `web/js/core/reviewEngine.js` و `buildBilingualQuizQuestion` در `web/js/domain/bilingualReview.js`)، گزینه درست و اعلان پاسخ صحیح تنها بر اساس اولین معادل (`primaryFa` یا `primaryAnswer`) تولید می‌شود؛ در حالی که واژه دارای چندین ترجمه معتبر است و در حالت فلش‌کارت یا آزمون نسخه قدیمی اندروید (`ReviewRepository.kt`) همه معانی با `، ` نمایش داده می‌شدند. برای جهت `NORMAL` اتصال گزینه و پیام درست به `combinedFa` و برای جهت `REVERSE` استانداردسازی تجمیع معادل‌های اسپانیایی در فهرست رفع یکجا قرار گرفت.
- [ ] **باگ منطق و چیدمان کتابخانه در جهت معکوس (`REVERSE`):** در وب (`web/js/ui/views.js` در `filterConcepts` و `renderLibraryRows`)، فهرست و کارت‌ها مستقیماً بر اساس آرایه مفاهیم اسپانیایی فیلتر و رندر می‌شوند و در جهت معکوس صرفاً موقعیت متن بالا و پایین کارت جابه‌جا می‌شود. این ساختار باعث می‌شود واژگان فارسی مشترک چندتکه شوند، برچسب‌ها/وضعیت یادگیری و پنجره جزئیات متناسب با شناسه اسپانیایی باز شوند و رنگ‌بندی متون یکدست شود. همچنین در اندروید (`LibraryScreen.kt` و `WordItemCard`) هنگام تغییر جهت به `REVERSE`، پرچم‌های `🇮🇷` و `🇪🇸` جابه‌جا می‌شوند اما متن اسپانیایی کنار پرچم ایران و ترجمه فارسی کنار پرچم اسپانیا باقی می‌ماند که نیازمند اصلاح هم‌زمان در نوبت رفع یکجاست.
- [ ] **باگ عدم تطابق شمارش تعداد کلمات در جهت معکوس (`REVERSE`):** در وب، توابع `computeDashboardStats` (`web/js/core/reviewEngine.js`)، `computeReviewSetupCounts` (`web/js/ui/reviewViews.js`) و شمارنده کل کتابخانه در هر دو جهت منحصراً مفاهیم اسپانیایی (`۱۳٬۴۵۷` واژه فعال) را می‌شمارند، در حالی که در کاتالوگ دوزبانه نسخه ۵ حدود `۲۵٬۰۳۷` مدخل یکتای فارسی وجود دارد. باید محاسبات آماری، سررسیدها و مراحل لایتنر در جهت معکوس به صف یکتای `buildReverseFaPromptPool` متصل شوند.

---

## ۷. تکمیل موتور چندزبانه مستقل از زبان (`docs/MULTILINGUAL_LEARNING_AUDIT.md` — `2026-12-21`)

> تمام موارد باگ بخش ۶ در چارچوب برنامه ۵‌مرحله‌ای `docs/MULTILINGUAL_LEARNING_AUDIT.md` (تمرکز فعلی روی استقلال کامل و تقارن `fa` و `es`) ادغام و پیگیری می‌شوند. جزئیات کامل مرحله ۱ در `docs/V5_MULTILINGUAL_STAGE1_REPORT.md` ثبت شده است.

### الف) وضعیت ۵ مرحله اجرایی
- [x] **مرحله ۱ — آزمون‌های پذیرش/اولویت و هم‌راستاسازی مستندات:** خط مبنای سبز وب (`62/62`) و پایتون (`42/43`, `1` skip نبود بذر محلی) حفظ شد؛ `17` آزمون وب در `tests/multilingual-priority-and-acceptance.test.mjs` (`5` موفق / `12` شکست عینی روی نسخه فعلی) و `6` آزمون ممیزی/آشتی در `tests/test_multilingual_audit.py` (`1` موفق / `5` شکست عینی P0/P1) اجرا و ثبت شدند؛ ماتریس هم‌ترازی قابلیت‌های آموزشی فارسی تدوین و مستندات مرجع به‌روز شدند. **(توقف برای بازبینی مشترک پیش از مرحله ۲.)**
- [x] **مرحله 2A (نسخه ۳ تکمیل‌شده در ۵ محور مصوب — بدون `023*.sql` و بدون تغییر داده عملیاتی):** (۱) ابزار تشخیصی کنترل‌شده Snapshot سازگار با cPanel (`SnapshotDiagnosticsLogger.php` + ۳ مسیر ادمین + کارت `snapshotDiagCard` در پنل مدیریت وب + `scripts/verify_snapshot_pagination.py`) بدون حذف یا عبور خاموش از مدخل‌ها اضافه شد (`SNAPSHOT_DIAGNOSTICS_ENABLED`، سقف `256 KiB`، سانسور PII، `.htaccess`)؛ (۲) باگ `valid_fa_count = 1` + `OR` در `database/audits/stage2a_pre_migration_readonly_audit.sql` رفع و `target_language` در بخش‌های ۲ تا ۵ به‌صورت مستقل کنترل شد؛ (۳) سیاست سررسید `CONFIRMATION_REVIEW` در `scripts/stage2a_migration_audit.py` اصلاح شد تا تاریخ‌های آینده حفظ شوند (`immediateForcedDueApplied = false` + `queueAdmissionPolicy`)؛ (۴) بنچمارک کاملاً جدید `v3_fresh_draft` (`48` نمونه بدون هم‌پوشانی با `STAGE_LEXICONS` و نسخه ۲، برچسب صریح `PENDING_REAL_HUMAN_REVIEW`) و تفکیک `CLEAN_STANDALONE` (`17/173` = `9.83%`) از `AMBIGUOUS_COMPOUND_HOLD` (`455`) اجرا و مستند شد؛ (۵) آزمون واقعی MariaDB (`tests/stage2a-sql-audit-maria.php`) و اجرای خودکار `test_stage2a_multilingual_audit.py` و `bilingual-review.test.mjs` به `.github/workflows/deploy.yml` افزوده شد. آزمون‌های محلی: **`12/12`** 2A، **`42` موفق / `1` skip** پایه پایتون، **`62/62` + `12/12`** وب (`php -l` و MariaDB روی GitHub Actions اجرا می‌شوند). **(ورود به 2B متوقف تا نتیجه CI، پروب زنده `cursor=0|1` در پنل ادمین cPanel، خروجی پشتیبان MariaDB و پیکره واقعی فارسی.)**
- [ ] **مرحله 2B (نیازمند تأیید گزارش 2A نسخه ۳، رفع ریشه‌ای `HTTP 500` پس از پروب زنده، خروجی پشتیبان MariaDB و پیکره فارسی) — اجرای مهاجرت افزایشی `023+`، آشتی نهایی `022` و اعمال پروفایل مستقل فارسی:** اجرای مهاجرت با کلید `(user_id, prompt_entry_id, target_language)` و `prompt_language/target_language` بدون ویرایش `021`/`022`، اجرای `CONFIRMATION_REVIEW` برای برخوردهای `N-to-1` فاقد فراداده کامل، و اعمال پروفایل کالیبره‌شده فارسی روی کل `25,037` مدخل زنده.
- [ ] **مرحله ۳ — یکپارچه‌سازی سرور، وب و اندروید:** اصلاح `SyncService.php`، `VocabularyQueryService.php`، `PersonalVocabularyService.php`، رفع باگ `NOW() -> UTC_TIMESTAMP()`، بازگرداندن و حفظ `fa.priorityStage` و فراداده‌های `grammarRole/isNegative/categoryIds` در `bilingualReview.js` و `BilingualReviewEngine.kt`، انتخابگر مشترک داشبورد/کتابخانه/شروع جلسه، رفع باگ پرچم/متن `WordItemCard` در `LibraryScreen.kt`، رفع ناهماهنگی `buildQuizQuestion` و نمایش چندمعنایی پس از پاسخ، و اجرای اولویت سه‌باکتی دوطرفه جهت مقابل.
- [ ] **مرحله ۴ — مقایسه سایه‌ای و کارایی روی بذر یکسان (`shadow` و `bilingual`):** تطبیق خروجی وب و اندروید به تفکیک مسیر، اندازه زمان شروع جلسه و مصرف حافظه، و پوشش کامل آزمون‌های سبز (`tests/run.php` در CI و `:app:testDebugUnitTest`).
- [ ] **مرحله ۵ — تعویض مسیر محدود و کنترل‌شده:** استقرار تدریجی برای گروه کوچک، پایش بدون تکرار شمارش و نشت شخصی، و حفظ روش بازگشت آنی.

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



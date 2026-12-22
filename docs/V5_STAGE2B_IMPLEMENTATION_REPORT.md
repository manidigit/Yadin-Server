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





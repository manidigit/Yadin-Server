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

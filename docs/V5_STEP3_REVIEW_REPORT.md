# گزارش گام ۳ معماری نسخه ۵ — مرور دوزبانه (گزینه A) و وضعیت تنبل `user_card_state`

تاریخ: `2026-12-20`
مرجع: `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی) و `docs/V5_STEP2_CATALOG_REPORT.md`

---

## ۱. خلاصه اجرای گام ۳

در این گام، موتور مرور دوزبانه بر پایه قرارداد **گزینه A** و جدول وضعیت ادغام‌شده و تنبل **`user_card_state`** در هر سه لایه (بک‌اند، وب و اندروید) پیاده‌سازی و راستی‌آزمایی شد، بدون آنکه جدول‌های قدیمی (`user_learning_states`، `user_difficulty_states`، `contents`) یا مسیر قبلی حذف شوند. این ساختار برای مقایسه سایه‌ای و آزمون بازگشت در گام ۴ آماده است.

---

## ۲. تغییرات کلیدی به تفکیک لایه

### ۲.۱. بک‌اند (MariaDB + `TestDatabase.php` + `SyncService.php`)

- **مهاجرت `database/migrations/022_user_card_state_v5.sql` (افزایشی و تکرارپذیر):**
  - ایجاد جدول `user_card_state` با کلید یکتای `(user_id, concept_id, direction)`، شمارنده‌های تجمعی (`total_reviews`، `total_correct`، `lapses`)، شاخص همگام‌سازی (`rev`، `last_attempt_at`، `last_device_id`) و حذف صریح ستون‌های منسوخ (`monthly_wrong_count` و `has_path_failure`).
  - بازپرکردن تنبل و غیرتخریبی (`INSERT IGNORE`) فقط برای کارت‌های واقعاً تمرین‌شده یا دارای دشواری تغییریافته؛ کارت‌های دست‌نخورده هیچ ردیفی دریافت نمی‌کنند.
- **آینه SQLite در `tests/TestDatabase.php`:** افزودن جدول `user_card_state` و سه ایندکس مطابق مهاجرت `022`.
- **`src/Services/SyncService.php`:**
  - افزودن بررسی ایمن `userCardStateTableExists()`.
  - نگهداری دوگانه از `applyLearningState`، `applyDifficultyState` و `applyReviewHistory` (شمارنده‌های تجمعی فقط برای تلاش‌های جدید با `attempt_id` یکتا افزایش می‌یابند).
  - پشتیبانی مستقیم از نوع موجودیت `user_card_state` در `push()` با کنترل دسترسی و حل تعارض زمانی (`last_attempt_at` + `last_device_id`).

### ۲.۲. وب (`web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js`)

- **ماژول جدید `web/js/domain/bilingualReview.js`:**
  - `cleanCatalogText`: پاک‌سازی دودویی دقیق (هم‌تراز با پایتون، PHP و کاتلین؛ حفظ نیم‌فاصله تکی و نشانه‌های نگارشی).
  - `buildBilingualCatalogIndex`: ساخت شاخص دوسویه (`es <-> fa`) از `translations` یا مشتق‌سازی از `contents` قدیمی با رعایت تفکیک دامنه مالکیت (`global` و `personal`).
  - `buildBilingualPromptQuestion`: واکشی تمام معادل‌های فعال و مجاز هر مدخل (در جهت معکوس بر پایه شناسه فارسی یکتا؛ حتی اگر معادل در جایگاه دوم کارت‌ها باشد) و جداسازی شرط `eligibleForPrompt` (فیلتر مرحله) از کل مجموعه پاسخ‌های معتبر.
  - `buildBilingualQuizQuestion`: حذف تمام معادل‌های معتبر در **همه مراحل آموزشی** (فرامرحله‌ای)، حذف تداخل معنایی و تکرار متنی، و **بازگشت خودکار به فلش‌کارت** در صورت باقی ماندن کمتر از ۳ گزینه انحرافی معتبر.
  - `evaluateBilingualAnswer`: اجرای قطعی گزینه A (درستی با هر معادل معتبر، به‌روزرسانی فقط مدخل مبدأ و دست‌نخورده ماندن مدخل‌های زبان مقصد).
  - `applyLazyCardStateUpdate`: ساخت تنبل `user_card_state` فقط در اولین پاسخ، جلوگیری از شمارش دوباره `attemptId` تکراری، و استفاده از امضاهای واقعی `algorithms.js` (`LearningTransition`، `Sm2Algorithm`، `FsrsAlgorithm` و `DifficultyCalculator`).
- **اصلاح `web/js/core/reviewEngine.js`:**
  - ارتقای `buildQuizQuestion` با پارامتر اختیاری `buildOptions` تا علاوه بر پاسخ اول، **همه معادل‌های `answerList` و `extraValidAnswers`** در امتیازدهی و حذف گزینه‌های انحرافی بررسی شوند و هیچ معادل معتبری به‌عنوان گزینه غلط نمایش داده نشود.

### ۲.۳. اندروید (Room `v17 -> v18` + `BilingualReviewEngine.kt` + `ReviewRepository.kt`)

- **موجودیت و DAO جدید:**
  - `UserCardStateEntity.kt` و `UserCardStateDao.kt` (هم‌تراز کامل با `022_user_card_state_v5.sql`؛ بدون ستون‌های منسوخ).
- **ارتقای `YadinDatabase.kt` (`version = 18`):**
  - افزودن `MIGRATION_17_18` برای ایجاد `user_card_state` و ۳ ایندکس دقیق مطابق خروجی KSP (`YadinDatabase_Impl.java`) همراه با بازپرکردن تنبل فقط برای کارت‌های تمرین‌شده/تغییریافته.
- **موتور مرور دوزبانه خالص `BilingualReviewEngine.kt`:**
  - هم‌قرارداد با وب و آزمون‌های پذیرش بخش ۵٫۲: پرسش معکوس بر پایه شناسه فارسی، حذف فرامرحله‌ای گزینه‌های انحرافی، بازگشت به فلش‌کارت در `< 3` گزینه، ارزیابی گزینه A، جداسازی دامنه شخصی و به‌روزرسانی تنبل `UserCardStateEntity` با معیار زمان و `deviceId`.
- **نگهداری دوگانه در `ReviewRepository.kt`:**
  - افزودن نوشتن تنبل `user_card_state` در داخل تراکنش ثبت پاسخ (سازگار با تست‌هایی که `database = null` دارند).

---

## ۳. نتایج راستی‌آزمایی و آزمون‌ها

| مجموعه آزمون | دستور | نتیجه |
| --- | --- | --- |
| آزمون‌های پایتون + SQLite | `python3 -m unittest discover -s tests -v` | **موفق (`34/34`, `3.385s`)** — شامل ۱۳ پذیرش v5، ۴ آزمون گام ۲ و ۵ آزمون جدید گام ۳ (`test_v5_step3_review.py`) |
| آزمون‌های دامنه و مرور دوزبانه وب | `node --test tests/domain-algorithms.test.mjs tests/bilingual-review.test.mjs` | **موفق (`55/55`, `520.3ms`)** — شامل ۵۰ آزمون قبلی و ۵ آزمون جدید مرور دوزبانه و `buildQuizQuestion` |
| آزمون‌های اندروید + کامپایل Room v18 | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **موفق (`189/189` در ۲۵ مجموعه، `0` خطا، `0` ردشده)** — شامل `BilingualReviewEngineTest` و `MigrationTest` (`MIGRATION_17_18`) |
| آزمون زنده PHP (`tests/run.php`) | — | **اجرا نشد (محدودیت محیط):** دستور `php` روی کانتینر موجود نیست؛ اعتبار مهاجرت `022` و `SyncService.php` از طریق SQLite و بازبینی ایستا بررسی شد. |

### انطباق اسکیمای Room v18

ستون‌ها، کلید خارجی `ON DELETE CASCADE` و هر ۳ ایندکس `user_card_state` در `MIGRATION_17_18` دقیقاً با خروجی تولیدشده `YadinDatabase_Impl.java` تطابق کامل دارند:
- `index_user_card_state_conceptId_direction` (UNIQUE)
- `index_user_card_state_direction_deletedAt_stage_nextReviewDay`
- `index_user_card_state_rev`

---

## ۴. ضمانت بازگشت‌پذیری و گام بعدی

- تمام جدول‌های قدیمی سرور (`user_learning_states`، `user_difficulty_states`، `contents`) و اندروید (`learning_states`، `difficulty_states`، `contents`) دست‌نخورده حفظ شده‌اند.
- هیچ ردیف پیش‌فرضی برای کارت‌های تمرین‌نشده در `user_card_state` ساخته نمی‌شود.
- گام بعدی: **گام ۴ (انتقال آزمایشی و مقایسه سایه‌ای)** — تنها پس از تأیید صریح کاربر آغاز خواهد شد.

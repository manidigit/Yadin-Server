# گزارش و دستورالعمل تعویض مسیر گام ۵ — معماری نسخه ۵ (Architecture v5 Cutover Runbook)

تاریخ: `2026-12-20`  
وضعیت کد: **آماده تعویض مسیر کنترل‌شده پشت کلیدهای برگشت‌پذیر (پیش‌فرض ایمن: `legacy` + `legacyDualWrite = true`)**  
جداول قدیمی: **کاملاً دست‌نخورده** (`contents`، `learning_states`، `difficulty_states` و جداول هم‌خانواده تا پایان دوره پایش حفظ می‌شوند)

---

## ۱. تصمیم‌های تأییدشده

1. **قاعده گروه‌های مبهم `N -> 1`:** محافظه‌کارانه (`conservative`) — انتخاب پایین‌ترین مرحله و نزدیک‌ترین سررسید بدون ترکیب پارامترهای FSRS.
2. **دوره پایش پیش از پاک‌سازی:** حداقل **۱۴ روز** و پیش‌فرض **۳۰ روز** پس از فعال‌سازی عملیاتی؛ پیش از پایان این بازه و تأیید نهایی هیچ جدول قدیمی حذف نمی‌شود (`legacyCleanupPermitted = false`).

---

## ۲. تغییرات پیاده‌سازی‌شده در هر سه لایه

### بک‌اند (PHP / MariaDB)
- `src/Support/V5CutoverConfig.php` — مدیریت متغیرهای محیطی با پیش‌فرض‌های کاملاً برگشت‌پذیر:
  - `V5_BILINGUAL_REVIEW_MODE=legacy` (`legacy` | `shadow` | `bilingual`)
  - `V5_LAZY_CARD_STATE_READS=false`
  - `V5_LEGACY_DUAL_WRITE=true`
  - `V5_N_TO_ONE_RULE=conservative`
  - `V5_MONITORING_WINDOW_DAYS=30` (محدود شده بین `14` تا `365`)
- `.env.example` — مستندسازی کلیدهای غیرحساس فوق.
- `src/App.php` — افزودن بخش افزایشی `v5Cutover` به پاسخ `/api/v1/ready` شامل وضعیت آماده بودن جدول `user_card_state` و `rollbackReady`.
- `src/Services/SyncService.php` — افزودن متدهای `getCutoverStatus()` و `readUserCardStateMap(int $userId)` (فقط زمانی فعال می‌شوند که `V5_LAZY_CARD_STATE_READS=true` و جدول `user_card_state` موجود باشد؛ در غیر این صورت `null` برمی‌گرداند تا خواندن قدیمی بدون خطا ادامه یابد).

### وب (JavaScript / IndexedDB)
- `web/js/core/reviewEngine.js`:
  - افزودن کلیدهای `v5BilingualReviewMode`، `v5LazyCardStateReads`، `v5LegacyDualWrite`، `v5NToOneRule` و `v5MonitoringWindowDays` به `DEFAULT_SETTINGS` و اعتبارسنجی در `mergeSettings()`.
  - افزودن `resolveReviewCutoverMode(settings)` برای بازگشت آنی به `legacy` در برابر مقادیر نامعتبر.
  - اتصال برگشت‌پذیر `buildQuizQuestion()` به `buildBilingualQuizQuestion()` در حالت `bilingual` (با حذف فرامرحله‌ای گزینه‌های انحرافی و بازگشت به فلش‌کارت با `null`) و گزارش متادیتای `shadowComparison` در حالت `shadow`.
  - در `recordReviewAnswer()`: در حالت `shadow` یا `bilingual`، آبجکت تنبل `userCardState` را برمی‌گرداند و هم‌زمان نوشتن دوگانه در `learningStates` و `difficultyStates` را تا زمانی که `v5LegacyDualWrite !== false` حفظ می‌کند. ارسال `user_card_state` به صف همگام‌سازی فقط با `v5EnqueueUserCardStateSync === true` فعال می‌شود.

### اندروید (Kotlin / Room v18)
- `domain/config/V5CutoverConfig.kt` — enum `BilingualReviewCutoverMode` (`LEGACY` / `SHADOW` / `BILINGUAL`) و کلاس پیکربندی با پیش‌فرض ایمن.
- `data/repository/SettingsRepository.kt` — جریان‌های خواندن و متدهای تنظیم برگشت‌پذیر برای حالت مرور دوزبانه، خواندن تنبل و نوشتن دوگانه.
- `domain/algorithm/BilingualReviewEngine.kt` — افزودن `resolveQuizWithCutover(...)` جهت مسیریابی ایمن و بازگشت خودکار در نبود ترجمه یا حالت `LEGACY`، و `buildReversePromptQueue(...)` برای صف یکتاسازی‌شده فارسی در جهت `REVERSE`.
- `data/local/dao/TranslationDao.kt` — افزودن `getAllActiveTranslations()` برای ساخت شاخص دوسویه صف معکوس.
- `data/repository/ReviewRepository.kt` — افزودن `resolveV5CutoverConfig()`، اتصال `generateQuizQuestions()` به `TranslationDao` در حالت‌های `SHADOW` و `BILINGUAL` برای مسدودسازی فرامرحله‌ای همه معادل‌های معتبر، و `loadDeduplicatedReversePromptQueue(...)` (ترکیب `es` و `fa` بدون تکیه بر فیلتر `es`-محور `getAllConcepts()`).
- همگام‌سازی دوسویه `user_card_state`: `SyncPayloadBuilder.kt` (`ENTITY_USER_CARD_STATE = "user_card_state"` با اولویت `10` و `userCardStatePayload(...)`)، `SyncOutboxRecorder.kt` (`recordUserCardState(...)` با ادغام صف)، ارسال شرطی در `ReviewRepository.kt` فقط در حالت `BILINGUAL` با `lazyCardStateReads = true`، و ادغام کشش در `CloudSyncManager.kt` با قواعد `lastAttemptAt`/`lastDeviceId`، حفظ یکنواخت `hasReachedVeryHard` و `maxOf` روی شمارنده‌های تجمعی و `rev`.

### تکمیل‌های وب (اتصال UI، صف معکوس یکتا و همگام‌سازی دوسویه)
- `web/js/main.js` و `web/js/ui/reviewViews.js` — ساخت تنبل `state.bilingualCatalog` در حالت‌های `shadow`/`bilingual`، نگهداری و بازیابی `state.userCardStateMap` از IndexedDB و عبور `v5CutoverMode`/`bilingualCatalog`/`currentUserId` به `buildReviewSession` و `buildQuizQuestion` (با نگاشت خودکار `es -> fa` در جهت `REVERSE`).
- `web/js/domain/bilingualReview.js` و `web/js/core/reviewEngine.js` — افزودن `buildReverseFaPromptPool(...)` و استفاده در `buildReviewSession()` در حالت `direction === 'REVERSE'` و `bilingual` (تنظیم `promptLanguage: 'fa'` و `deduplicatedReverseQueue: true`)؛ ذخیره محلی `userCardState` در استور `userCardStates` هنگام ثبت پاسخ در حالت غیر `legacy`.
- `web/js/core/db.js`، `web/js/core/sync.js` و `web/js/main.js` — ارتقای `DB_VERSION = 4` با استور کاربری `userCardStates`، افزودن `user_card_state` به اولویت ارسال (`8`) و ادغام صف آفلاین، همگام‌سازی دوسویه Push/Pull در `_applyPulledChange()` با قاعده `lastAttemptAt`/`lastDeviceId` و شمارنده‌های غیرکاهشی.

---

## ۳. چک‌لیست پیش‌پرواز روی MariaDB زنده (فقط‌خواندنی)

بخش اصلی این آمار هم‌اکنون در گزارش حجم دیتابیس پنل ادمین و خروجی `/api/v1/ready` تأیید شده است. در صورت نیاز به بررسی مستقیم در phpMyAdmin، از کوئری‌های دقیق زیر استفاده کنید:

```sql
-- ۱) تأیید اجرای مهاجرت‌های 021 و 022
SELECT version, applied_at
FROM schema_migrations
WHERE version IN ('021_bilingual_concepts_and_translations.sql', '022_user_card_state_v5.sql')
ORDER BY version;

-- ۲) وضعیت شمارش جداول جدید در برابر قدیمی
SELECT
  (SELECT COUNT(*) FROM concepts WHERE language_code = 'es') AS es_concepts,
  (SELECT COUNT(*) FROM concepts WHERE language_code = 'fa') AS fa_concepts,
  (SELECT COUNT(*) FROM translations WHERE deleted_at IS NULL) AS active_translations,
  (SELECT COUNT(*) FROM user_card_state WHERE deleted_at IS NULL) AS lazy_card_states,
  (SELECT COUNT(*) FROM user_learning_states) AS legacy_learning_rows,
  (SELECT COUNT(*) FROM user_difficulty_states) AS legacy_difficulty_rows;

-- ۳) گروه‌های مبهم حل‌نشده پیش از فعال‌سازی کاربران واقعی
SELECT audit_kind, status, COUNT(*) AS cnt
FROM catalog_ambiguity_audit
GROUP BY audit_kind, status
ORDER BY cnt DESC;

-- ۴) جلسات باز و وضعیت کارت‌های تنبل
SELECT status, COUNT(*) AS cnt FROM user_review_sessions GROUP BY status;
SELECT direction, COUNT(*) AS cnt FROM user_card_state WHERE deleted_at IS NULL GROUP BY direction;
```

---

## ۴. مراحل فعال‌سازی تدریجی (Staged Rollout)

1. **مرحله ۰ — آماده‌سازی (`legacy`):** استقرار کد با مقادیر پیش‌فرض، اجرای مهاجرت‌های `021` و `022`، بررسی پاسخ `/api/v1/ready` (`v5Cutover.userCardStateTableReady = true` و `rollbackReady = true`). *(تکمیل و تاییدشده روی سرور زنده)*
2. **مرحله ۱ — مقایسه سایه‌ای (`shadow`):** تنظیم `V5_BILINGUAL_REVIEW_MODE=shadow` در `.github/workflows/deploy.yml` (با حفظ `V5_LEGACY_DUAL_WRITE=true` و `V5_LAZY_CARD_STATE_READS=false`) و دریافت خودکار آن توسط کلاینت وب از `/api/v1/ready` (`resolveEffectiveV5CutoverMode`) همراه با نمایش شمارنده‌های نشست در پنل ادمین.
3. **مرحله ۲ — آزمایش محدود (`bilingual` قناری):** فعال‌سازی برای گروه محدود آزمایشی روی وب و اندروید با حفظ نوشتن دوگانه (`V5_LEGACY_DUAL_WRITE=true`) و بررسی نرخ بازگشت به فلش‌کارت، خطاهای ۴۰۹/۴۲۲ همگام‌سازی و نبود تکراری‌شماری تلاش‌های آفلاین.
4. **مرحله ۳ — فعال‌سازی کامل و بازه پایش ۳۰ روزه:** تنظیم `V5_BILINGUAL_REVIEW_MODE=bilingual` و سپس `V5_LAZY_CARD_STATE_READS=true` (همچنان با `V5_LEGACY_DUAL_WRITE=true`). پس از پایان حداقل ۱۴ تا ۳۰ روز پایداری، تصمیم‌گیری جداگانه درباره پاک‌سازی جداول قدیمی انجام می‌شود.

---

## ۵. دستورالعمل بازگشت آنی (Rollback Runbook)

به دلیل حفظ کامل نوشتن دوگانه در کل بازه پایش، بازگشت بدون از دست رفتن هیچ مروری انجام می‌شود:

1. تغییر متغیرهای سرور به:
   - `V5_BILINGUAL_REVIEW_MODE=legacy`
   - `V5_LAZY_CARD_STATE_READS=false`
   - `V5_LEGACY_DUAL_WRITE=true`
2. تغییر تنظیمات کلاینت وب/اندروید (`v5BilingualReviewMode = 'legacy'`, `v5LazyCardStateReads = false`).
3. راستی‌آزمایی `/api/v1/ready` برای اطمینان از `v5Cutover.reviewMode = "legacy"` و `rollbackReady = true`.
4. هیچ داده‌ای در `user_card_state`، `translations` یا جداول قدیمی حذف نشود تا علت مغایرت بررسی گردد.

---

## ۶. نتایج راستی‌آزمایی خودکار

| مجموعه آزمون | نتیجه |
| --- | --- |
| پایتون (`python3 -m unittest discover -s tests -p "test_*.py"`) | **`64/64`** موفق (با ۱ رد مشروط نبود فایل seed محلی) |
| وب (`node --test tests/*.test.mjs`) | **`87/87`** موفق (`521ms`) در ۴ مجموعه آزمون |
| اندروید (`:app:testDebugUnitTest -PexcludeLiveSeedSync=true`) | **`193/193`** در `26` مجموعه (۰ خطا، ۰ ناموفق) |

> **یادآوری صادقانه محدودیت محیط:** به دلیل نبود `php` CLI و سرور زنده MariaDB در این کانتینر، `tests/run.php` و کوئری‌های بخش ۳ روی داده واقعی کاربران در محیط عملیاتی پیش از تعویض `V5_BILINGUAL_REVIEW_MODE` باید اجرا شوند.

برای چک‌لیست یکپارچه موارد باقیمانده (سرور زنده، پایش ۱۴ تا ۳۰ روزه، تست روی دستگاه واقعی، `487` مدخل ترکیبی و `5` جفت نیم‌فاصله و دو مورد تعویق‌افتاده) فایل `docs/V5_REMAINING_TASKS.md` را ببینید.


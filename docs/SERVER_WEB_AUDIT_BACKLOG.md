# گزارش جامع ممیزی فنی، یکپارچگی همگام‌سازی و بازطراحی تجربه موبایل وب (Yadin Audit & Roadmap Backlog)

**تاریخ آخرین به‌روزرسانی:** ۲۰۲۶-۱۱-۳۰  
**وضعیت:** مستندشده جهت اجرای مرحله‌به‌مرحله در فازهای اصلاحی (بدون تغییر فوری در کد)

این سند مرجع واحد فنی برای تمامی باگ‌های شناسایی‌شده، ریسک‌های همزمانی (Concurrency)، آسیب‌پذیری‌های موتور همگام‌سازی وب و اندروید، کالبدشکافی دقیق چرخه صف ۴۰ هزارتایی، ماتریس انتقال ۸ موجودیت اصلی بین دستگاه‌ها و مشخصات یکسان‌سازی Design System و تجربه موبایل نسخه وب (Mobile-First Web PWA) با مرجع اندروید است که بر اساس تطبیق خط‌به‌خط با کدهای واقعی مخزن (`src/`، `web/` و `android-reference/`) راستی‌آزمایی شده‌اند.

---

## بخش اول: جدول خلاصه یافته‌های فنی سرور، کلاینت وب و اندروید (`AUD-01` تا `AUD-29`)

| شناسه | اولویت | عنوان موضوع | فایل(های) درگیر | وضعیت راستی‌آزمایی |
|---|---|---|---|---|
| **AUD-01** | **P0 (بحرانی)** | رد شدن بدنه JSON خالی `{}` به دلیل رفتار `array_is_list([])` در PHP 8.1+ | `src/Http/Request.php` | تأییدشده (خط ۱۹۸) |
| **AUD-02** | **P0 (بحرانی)** | نبود گارد محافظت از آخرین مدیر فعال (ریسک قفل شدن کامل پنل مدیریت) | `src/Services/UserService.php` | تأییدشده (خط ۱۲۶) |
| **AUD-03** | **P0 (بحرانی)** | ریسک حذف ویرایش‌های همزمان در انتشار پیش‌نویس‌های واژگان عمومی | `src/Services/AdminVocabularyDraftService.php` | تأییدشده (خطوط ۳۳۰ تا ۳۹۳) |
| **AUD-04** | **P0 (بحرانی)** | جدا بودن تراکنش `personal_concept` از ثبت `recordOperation` در همگام‌سازی | `src/Services/SyncService.php`, `src/Services/PersonalVocabularyService.php` | تأییدشده (خطوط ۲۲۶ تا ۲۳۱) |
| **AUD-11** | **P0 (بحرانی)** | پاک شدن پیش‌دستانه بانک واژگان (`clearGlobalConcepts`) پیش از اتمام دانلود Snapshot و عدم قابلیت ادامه (Resume) در صورت قطع اینترنت | `web/js/core/sync.js` | تأییدشده (خط ۶۸) |
| **AUD-12** | **P0 (بحرانی)** | توقف کامل `syncAll()` در صورت بروز خطا در یکی از زیرمراحل مستقل | `web/js/core/sync.js` | تأییدشده (خطوط ۳۵۵ تا ۳۷۶) |
| **AUD-15** | **P0 (بحرانی)** | حذف دائمی واژگان شخصی دارای دسته‌بندی سفارشی هنگام همگام‌سازی اندروید با سرور به علت همگام نشدن دسته‌بندی‌های شخصی از اندروید (`422 VALIDATION_ERROR`) | `CloudSyncManager.kt`, `SyncOutboxRecorder.kt`, `src/Services/PersonalVocabularyService.php` | تأییدشده (`PersonalVocabularyService.php:569`, `CloudSyncManager.kt:90`) |
| **AUD-16** | **P0 (بحرانی)** | شکست همگام‌سازی و حذف عملیات در وب هنگام مرور چندباره یک کارت در حالت آفلاین یا پس از بازیابی بکاپ (`VERSION_CONFLICT` کاذب با `serverRecord: null`) | `web/js/core/reviewEngine.js`, `web/js/core/db.js`, `web/js/core/sync.js`, `src/Services/SyncService.php` | تأییدشده (`reviewEngine.js:845-925`, `SyncService.php:402`, `sync.js:171`) |
| **AUD-17** | **P0 (بحرانی)** | کار نکردن افزودن/ویرایش/حذف واژه شخصی و ذخیره تنظیمات در حالت آفلاین در وب + نادیده گرفته شدن واژگان شخصی، دسته‌بندی‌ها و تنظیمات هنگام بازیابی بکاپ JSON در وب | `web/js/main.js` | تأییدشده (خطوط ۶۸۴ تا ۷۶۸، ۸۹۵ تا ۹۲۶ و ۹۶۲ تا ۹۷۵) |
| **AUD-23** | **P0 (بحرانی)** | بازتولید کل Snapshot تاریخچه و پیشرفت در هر بار زدن دکمه «همگام‌سازی اکنون» (`forceFullProgressEnqueue = true`) و تولید بی‌پایان عملیات تکراری با UUID جدید | `SettingsViewModel.kt`, `CloudSyncManager.kt`, `src/Services/SyncService.php` | تأییدشده (`SettingsViewModel.kt:801`, `CloudSyncManager.kt:136`) |
| **AUD-24** | **P0 (بحرانی)** | محدودیت سقف `37,500` عملیات در هر اجرای Sync (`150 × 250`) و ایجاد چرخه معیوب با صف‌های بزرگ‌تر از ۳۷٬۵۰۰ | `CloudSyncManager.kt` | تأییدشده (خطوط ۷۳ تا ۷۴ و ۵۵۲ تا ۶۶۹) |
| **AUD-25** | **P0 (بحرانی)** | اعلام موفقیت کاذب (`CloudSyncState.Success`) هنگام قطع ارتباط در میانه ارسال یا باقی ماندن عملیات در `sync_outbox` (عدم تفکیک Partial Sync) | `CloudSyncManager.kt`, `SettingsViewModel.kt` | تأییدشده (`CloudSyncManager.kt:568-571, 165-174`) |
| **AUD-05** | **P1 (بالا)** | کنترل همزمانی نسخه (`baseVersion`) و جلوگیری از Lost Update در سطح SQL | `src/Services/SyncService.php`, `src/Services/PersonalVocabularyService.php` | تأییدشده |
| **AUD-06** | **P1 (بالا)** | مقاوم نبودن `RateLimiter` در برابر درخواست‌های کاملاً همزمان (Race Condition) | `src/Security/RateLimiter.php` | تأییدشده (خطوط ۱۳ تا ۷۲) |
| **AUD-07** | **P1 (بالا)** | اعتبارسنجی صرفاً ظاهری (Regex) تاریخ‌ها بدون بررسی تقویمی (`checkdate`) | `src/Validation/Validator.php` | تأییدشده (خطوط ۱۶۸ تا ۱۷۸) |
| **AUD-08** | **P1 (بالا)** | حذف بی‌صدای عملیات‌های `rejected` از صف همگام‌سازی مرورگر بدون انتقال به صف قرنطینه/خطا با قابلیت ارسال مجدد | `web/js/core/sync.js`, `web/js/core/db.js` | تأییدشده (خطوط ۱۸۲ تا ۱۸۵) |
| **AUD-13** | **P1 (بالا)** | نادیده گرفته شدن موجودیت `review_session_item` در `_applyPulledChange` و نبود Object Store متناظر در IndexedDB وب با وجود جلو رفتن Cursor | `web/js/core/sync.js`, `web/js/core/db.js` | تأییدشده (`db.js:10-20`, `sync.js:219-350`) |
| **AUD-14** | **P1 (بالا)** | بازنویسی تغییر محلی در هنگام بروز `conflict` بدون ذخیره نسخه محلی در تاریخچه تعارضات | `web/js/core/sync.js` | تأییدشده (خطوط ۱۷۰ تا ۱۸۱) |
| **AUD-18** | **P1 (بالا)** | محاسبه اشتباه دستاورد «کوییز بی‌نقص» (`perfectQuizCount`) در نسخه وب (شمارش تمام کوییزهای تمام‌شده بدون بررسی نمره ۱۰۰٪ و دوباره‌شماری جلسه فعلی) | `web/js/main.js` | تأییدشده (خطوط ۴۸۱ و ۴۸۲) |
| **AUD-19** | **P1 (بالا)** | کندی شدید (۱۵۰ بار اسکن کامل جدول IndexedDB در هر بچ Push) و به‌روز نشدن `version` سایر موجودیت‌ها در `_updateLocalVersionAfterApply` | `web/js/core/sync.js` | تأییدشده (خطوط ۱۹۳ تا ۲۱۴) |
| **AUD-20** | **P1 (بالا)** | دریافت مجدد (Echo Pull) تمام تغییراتی که خود دستگاه همین الان Push کرده در `SyncService::pull()` | `src/Services/SyncService.php`, `CloudSyncManager.kt`, `web/js/core/sync.js` | تأییدشده (`SyncService.php:53-110`) |
| **AUD-21** | **P1 (بالا)** | افتادن دسته‌بندی واژگان شخصی در اندروید هنگام دریافت از سرور به دلیل همگام نشدن دسته‌بندی‌های شخصی وب به اندروید در `upsertServerConceptInTransaction` | `CloudSyncManager.kt` | تأییدشده (خطوط ۹۷۶ تا ۹۸۰) |
| **AUD-26** | **P1 (بالا)** | حذف عملیات ناموفق در اندروید (JSON نامعتبر، کد خطای دائمی یا اتمام سقف Retry) بدون انتقال به جدول قرنطینه (`Dead Letter Queue`) | `CloudSyncManager.kt`, `SyncDao.kt` | تأییدشده (`CloudSyncManager.kt:560, 609, 629`) |
| **AUD-27** | **P1 (بالا)** | تراکنشی نبودن حذف و درج در `SyncOutboxRecorder.enqueueCoalesced()` و بلعیده شدن خطا در `try/catch` | `SyncOutboxRecorder.kt`, `SyncDao.kt` | تأییدشده (`SyncOutboxRecorder.kt:130-160`) |
| **AUD-28** | **P1 (بالا)** | جلو رفتن `cursor` در Pull اندروید با وجود اعمال نشدن برخی تغییرات (`applySingleChangeInTransaction == false`) به دلیل نبود موقت رکورد والد | `CloudSyncManager.kt` | تأییدشده (خطوط ۷۰۸ تا ۷۴۶ و ۷۶۷ تا ۹۶۵) |
| **AUD-29** | **P1 (بالا)** | متصل نبودن رکوردهای `SyncOutboxEntity` به `userId` در اندروید (ریسک ارسال داده آفلاین حساب A تحت حساب B پس از تغییر حساب کاربری) | `SyncOutboxEntity.kt`, `SyncDao.kt`, `CloudSyncManager.kt`, `SettingsViewModel.kt` | تأییدشده (`SyncOutboxEntity.kt:19-29`, `SettingsViewModel.kt:838`) |
| **AUD-09** | **P2 (متوسط)** | پوشش ناقص ماژول‌های جاوااسکریپت در محاسبه هش کش‌باستینگ (`__YADIN_ASSET_VER__`) | `src/App.php` | تأییدشده (خطوط ۲۸۴ تا ۲۹۸) |
| **AUD-10** | **P2 (متوسط)** | عدم پاک‌سازی کش واژگان عمومی مرورگر در صورت بازنشانی کامل دیتابیس سرور (`revisionNumber = 0`) | `web/js/core/sync.js` | تأییدشده (خطوط ۲۳ تا ۲۵) |
| **AUD-22** | **P2 (متوسط)** | عدم محدودیت سقف تعداد آیتم‌های آرایه `contents` و `categoryIds` در `PersonalVocabularyService::normalizeInput()` | `src/Services/PersonalVocabularyService.php` | تأییدشده (خطوط ۵۰۶ تا ۵۶۴) |

---

## بخش دوم: ریشه‌یابی دقیق صف ۴۰ تا ۵۰ هزار عملیات، چرخه معیوب Sync دستی و ماتریس انتقال موجودیت‌ها

### ۲.۱ کالبدشکافی منشأ صف ~۴۰,۰۰۰ عملیات و چرخه معیوب بازتولید آن در اندروید
1. **منبع شمارنده صف در اندروید:**
   - در `SyncDao.kt` (خط ۹۴)، عدد نمایش‌داده‌شده در رابط کاربری مستقیماً از `SELECT COUNT(*) FROM sync_outbox` خوانده می‌شود (تعداد عملیات منتظر ارسال به سرور، نه تعداد واژگان بانک عمومی).
2. **چرا صف اولیه به ~۴۰,۰۰۰ عملیات می‌رسد؟**
   - از یک سو، در نسخه‌های اولیه، رکوردهای تمرین‌نشده دارای سختی پیش‌فرض غیر از `EASY` وارد صف شده بودند.
   - از سوی دیگر، در دستگاهی که سابقه تمرین واقعی دارد یا اطلاعات آن توسط `SeedImporter` (خطوط ۱۰۸۴ تا ۱۲۸۷) از بکاپ داخلی بازیابی شده است، تابع `seedInitialOfflineSnapshotIntoOutbox()` (`CloudSyncManager.kt:182-304`) تمام رکوردهای `review_history`، تمام `review_sessions`، تمام `review_session_items`، وضعیت‌های یادگیری تمرین‌شده (`learning_states`) و وضعیت‌های سختی تغییریافته (`difficulty_states`) را بدون محدودیت وارد جدول `sync_outbox` می‌کند.
3. **چرخه معیوب بین `forceFullProgressEnqueue = true` و سقف `37,500` عملیات (`AUD-23` + `AUD-24` + `AUD-25`):**
   - **گام اول:** کاربر دکمه «همگام‌سازی اکنون» را می‌زند. در `SettingsViewModel.kt` (خط ۸۰۱)، دستور `syncManager.syncNow(forceFullProgressEnqueue = true)` فراخوانی می‌شود.
   - **گام دوم:** در `CloudSyncManager.kt` (خط ۱۳۶)، به دلیل `forceFullProgressEnqueue == true`، حتی اگر قبلاً Snapshot اولیه ارسال شده باشد، تابع `seedInitialOfflineSnapshotIntoOutbox()` **دوباره کل تاریخچه، نشست‌ها، آیتم‌های نشست و پیشرفت‌ها را با `operationId` (UUID) جدید وارد `sync_outbox` می‌کند!**
   - **گام سوم:** چون عملیات‌های `review_history` از نوع `append` هستند و هر بار `entityId` مجزا دارند (و عملیات‌هایی که در نوبت قبلی ارسال شده بودند از `sync_outbox` پاک شده‌اند)، تابع `deduplicateOutbox()` نمی‌تواند تشخیص دهد که این تاریخچه‌ها قبلاً به سرور ارسال شده‌اند.
   - **گام چهارم:** تابع `drainOutboxToServer()` حداکثر `PUSH_BATCH_SIZE (150) × MAX_PUSH_LOOPS (250) = 37,500` عملیات را در یک نوبت ارسال می‌کند. بنابراین از ۴۰٬۰۰۰ عملیات، دست‌کم ۲٬۵۰۰ عملیات در صف باقی می‌ماند (یا اگر در بسته ۵۰ام اینترنت قطع شود، ۳۲٬۵۰۰ عملیات باقی می‌ماند).
   - **گام پنجم:** با وجود باقی ماندن هزاران عملیات در صف، به دلیل `if (pushed > 0) break` و بررسی نشدن `syncDao.getPendingCount()` در پایان `syncNow()`، برنامه وضعیت `CloudSyncState.Success` («همه تغییرات همگام است») را نشان می‌دهد، در حالی که شمارنده صف هنوز هزاران عملیات باقی‌مانده را نشان می‌دهد!
   - **گام ششم:** کاربر برای خالی کردن باقی‌مانده صف دوباره «همگام‌سازی اکنون» را می‌زند، و به خاطر `forceFullProgressEnqueue = true` دوباره کل ۴۰٬۰۰۰ عملیات از نو تولید و وارد صف می‌شود!
4. **کوئری‌های تشخیصی استاندارد برای بررسی ترکیب دقیق `sync_outbox` روی دیتابیس Room:**
   ```sql
   -- ۱. تفکیک تعداد عملیات موجود در صف بر اساس نوع موجودیت
   SELECT
       entityType,
       COUNT(*) AS total,
       COUNT(DISTINCT entityId) AS unique_entities,
       MAX(retryCount) AS max_retry
   FROM sync_outbox
   GROUP BY entityType
   ORDER BY total DESC;

   -- ۲. مقایسه با تعداد کل رکوردهای جداول اصلی دیتابیس
   SELECT 'review_history' AS source, COUNT(*) AS total FROM review_history
   UNION ALL SELECT 'review_sessions', COUNT(*) FROM review_sessions
   UNION ALL SELECT 'review_session_items', COUNT(*) FROM review_session_items
   UNION ALL SELECT 'learning_states', COUNT(*) FROM learning_states
   UNION ALL SELECT 'difficulty_states', COUNT(*) FROM difficulty_states;
   ```

### ۲.۲ ماتریس انتقال ۸ موجودیت شخصی بین اندروید، سرور و وب

| ردیف | موجودیت (`entityType`) | کلید یکتا در سرور | ارسال از اندروید (`push`) | دریافت در اندروید (`pull`) | ارسال از وب (`push`) | دریافت در وب (`pull`) | نکته / نیازمند تکمیل |
|---|---|---|---|---|---|---|---|
| ۱ | واژگان شخصی (`personal_concept`) | `concepts.public_id` (UUID) | ✅ فعال | ✅ فعال | ⚠️ مستقیم بدون صف آفلاین | ✅ فعال | نیاز به یکپارچه‌سازی تراکنش با `sync_operations` (**AUD-04**)، پشتیبانی از دسته‌بندی سفارشی (**AUD-15**) و صف آفلاین وب (**AUD-17**) |
| ۲ | دسته‌بندی شخصی | `categories.public_id` (UUID) | ❌ در اندروید همگام نمی‌شود | ❌ در اندروید دریافت نمی‌شود | ✅ فعال (`/me/categories`) | ✅ فعال (`syncPersonalVocabulary`) | **باگ AUD-15 و AUD-21:** باید همگام‌سازی دسته‌بندی‌های شخصی در اندروید و سرور اضافه شود |
| ۳ | وضعیت یادگیری (`learning_state`) | `(user_id, concept_public_id, direction)` | ✅ فعال (مستقل در دو جهت) | ⚠️ جلو رفتن Cursor در صورت نبود مفهوم والد (**AUD-28**) | ⚠️ باگ `baseVersion` در مرور چندباره آفلاین | ✅ فعال (محافظت از رکورد تمرین‌شده) | **باگ AUD-16 و AUD-28:** ادغام عملیات‌های معلق در وب و محافظت از Cursor |
| ۴ | سطح سختی (`difficulty_state`) | `(user_id, concept_public_id, direction)` | ✅ فعال (`hasReachedVeryHard` یکنواخت) | ✅ فعال | ✅ فعال | ✅ فعال | هماهنگی کامل فیلد `currentDifficulty` |
| ۵ | تاریخچه مرور (`review_history`) | `(user_id, review_attempt_id)` (Append-Only) | ⚠️ بازتولید در هر Sync دستی (**AUD-23**) | ✅ فعال | ✅ فعال | ✅ فعال | حذف بازتولید تکراری در Sync دستی (**AUD-23**) و حفظ دقیق `reviewedDay` |
| ۶ | جلسات مطالعه (`review_session`) | `(user_id, public_id)` | ⚠️ ارسال مجدد باعث افزایش بی‌مورد `version` در سرور می‌شود | ✅ فعال (`upsertSessionSafe` بدون Cascade Delete) | ✅ فعال | ✅ فعال | جلوگیری از افزایش نسخه و درج لاگ جدید در سرور در صورت عدم تغییر محتوا |
| ۷ | آیتم‌های جلسه (`review_session_item`) | `(user_id, public_id)` | ⚠️ ارسال مجدد باعث افزایش بی‌مورد `version` در سرور می‌شود | ⚠️ جلو رفتن Cursor در صورت نبود جلسه والد (**AUD-28**) | ✅ در `reviewEngine.js` تولید می‌شود | ❌ در `_applyPulledChange` وب نادیده گرفته می‌شود | **باگ AUD-13 و AUD-28:** افزودن استور `reviewSessionItems` در وب و رعایت ترتیب والد/فرزند |
| ۸ | دستاوردها (`achievement`) و تنظیمات (`user_setting`) | `(user_id, achievement_id)` / `(user_id, setting_key)` | ✅ فعال (ادغام یکنواخت `max(progress)`) | ✅ فعال (فیلتر کلیدهای محلی بذر) | ⚠️ تنظیمات در وب فاقد صف آفلاین است | ✅ فعال (نگاشت دوطرفه کلیدهای اندروید و وب) | **باگ AUD-17 و AUD-18:** اصلاح صف آفلاین تنظیمات و محاسبه دستاورد کوییز بی‌نقص |

---

## بخش سوم: شرح فنی، ریسک و راه‌حل دقیق هر یک از ۲۹ مورد ممیزی (`AUD-01` تا `AUD-29`)

### ۱. [AUD-01] مشکل پردازش JSON خالی `{}` در `Request::json()` (اولویت: P0)
* **فایل و محل دقیق:** `src/Http/Request.php` — متد `json()`، خطوط ۱۹۲ تا ۲۰۰.
* **علت ریشه‌ای:**
  پس از `json_decode($this->body, true)`، اگر بدنه درخواست یک آبجکت خالی JSON (`"{}"`) باشد، خروجی در PHP یک آرایه خالی `[]` خواهد بود. در PHP 8.1+ تابع `array_is_list([])` برای آرایه خالی مقدار `true` برمی‌گرداند و شرط فعلی آبجکت خالی `{}` را به اشتباه به عنوان آرایه لیستی رد می‌کند (`400 VALIDATION_ERROR`).
* **راه‌حل اجرایی:**
  ```php
  $trimmedBody = trim($this->body);
  if (!is_array($decoded) || ($decoded !== [] && array_is_list($decoded)) || !str_starts_with($trimmedBody, '{')) {
      throw new ApiException('VALIDATION_ERROR', 'Request body must be a JSON object.', 400);
  }
  ```

---

### ۲. [AUD-02] محافظت از آخرین مدیر فعال سامانه در `UserService::updateUser()` (اولویت: P0)
* **فایل و محل دقیق:** `src/Services/UserService.php` — متد `updateUser()`، خطوط ۱۲۶ تا ۱۷۱.
* **علت ریشه‌ای:**
  هنگام تغییر نقش (`role`) از `admin` به `member` یا تغییر وضعیت (`status`) از `active` به `disabled`، بررسی نمی‌شود که آیا این کاربر تنها مدیر فعال باقی‌مانده در جدول `users` است یا خیر.
* **راه‌حل اجرایی:**
  شمارش سایر ادمین‌های فعال (`SELECT COUNT(*) FROM users WHERE role = 'admin' AND status = 'active' AND id != :id`) پیش از تغییر نقش یا غیرفعال‌سازی، و پرتاب خطای `409 CONFLICT` (`LAST_ADMIN_PROTECTED`) در صورت صفر بودن.

---

### ۳. [AUD-03] کنترل همزمانی در انتشار پیش‌نویس‌های واژگان عمومی (اولویت: P0)
* **فایل و محل دقیق:** `src/Services/AdminVocabularyDraftService.php` — متد `publishAllDrafts()`، خطوط ۳۳۰ تا ۳۹۳.
* **علت ریشه‌ای:**
  `publishAllDrafts()` ابتدا پیش‌نویس‌ها را می‌خواند و در انتها با `DELETE FROM admin_vocabulary_drafts WHERE id IN (...)` حذف می‌کند. اگر در فاصله بین خواندن و حذف، مدیر همان واژه را مجدداً ویرایش کند (`upsertDraftRow` همان `id` را به‌روز می‌کند)، ویرایش جدید بدون منتشر شدن حذف می‌شود.
* **راه‌حل اجرایی:**
  نگهداری زوج `(id, updated_at)` هنگام خواندن پیش‌نویس‌ها و حذف مشروط با `WHERE id = :id AND updated_at = :updated_at`.

---

### ۴. [AUD-04] یکپارچه‌سازی تراکنش `personal_concept` و ثبت `sync_operations` (اولویت: P0)
* **فایل و محل دقیق:** `src/Services/SyncService.php` (خطوط ۲۲۶ تا ۲۳۱) و `src/Services/PersonalVocabularyService.php`.
* **علت ریشه‌ای:**
  متدهای `PersonalVocabularyService` تراکنش مستقل دارند و `$this->recordOperation(...)` در `SyncService` بیرون از تراکنش واژه شخصی اجرا می‌شود.
* **راه‌حل اجرایی:**
  بررسی `$ownsTransaction = !$this->pdo->inTransaction()` در `PersonalVocabularyService` جهت استفاده از تراکنش فعال `SyncService::push()`.

---

### ۵. [AUD-05] جلوگیری از Lost Update در بررسی `baseVersion` هنگام درخواست‌های همزمان (اولویت: P1)
* **فایل و محل دقیق:** `src/Services/SyncService.php` و `src/Services/PersonalVocabularyService.php`.
* **علت ریشه‌ای:**
  بررسی نسخه پس از یک `SELECT` معمولی انجام می‌شود و در دستور `UPDATE` شرط `AND version = :currentVersion` وجود ندارد.
* **راه‌حل اجرایی:**
  افزودن شرط `AND version = :expected_version` در کوئری‌های `UPDATE` و بررسی `$stmt->rowCount() === 0`.

---

### ۶. [AUD-06] اتمیک‌سازی `RateLimiter::hit()` در برابر درخواست‌های همزمان (اولویت: P1)
* **فایل و محل دقیق:** `src/Security/RateLimiter.php` — خطوط ۱۳ تا ۷۲.
* **علت ریشه‌ای:**
  الگوی `SELECT` سپس `INSERT`/`UPDATE` در درخواست‌های کاملاً همزمان می‌تواند باعث خطای `Duplicate entry` روی `rate_key` شود.
* **راه‌حل اجرایی:**
  استفاده از Upsert اتمیک (`ON DUPLICATE KEY UPDATE` در MySQL و `ON CONFLICT(rate_key) DO UPDATE` در SQLite).

---

### ۷. [AUD-07] اعتبارسنجی تقویمی تاریخ‌ها در `Validator::optionalDayString()` (اولویت: P1)
* **فایل و محل دقیق:** `src/Validation/Validator.php` — خطوط ۱۶۸ تا ۱۷۸.
* **علت ریشه‌ای:**
  بررسی صرفاً با Regex `/^\d{4}-\d{2}-\d{2}$/` انجام می‌شود و تاریخ‌های نامعتبر تقویمی مانند `2026-02-30` رد نمی‌شوند.
* **راه‌حل اجرایی:**
  افزودن بررسی `checkdate((int) $m[2], (int) $m[3], (int) $m[1])`.

---

### ۸. [AUD-08] صف قرنطینه و لاگ تشخیصی برای عملیات‌های `rejected` در همگام‌سازی وب (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `pushPendingOperations()`، خطوط ۱۸۲ تا ۱۸۵.
* **علت ریشه‌ای:**
  عملیات‌های `rejected` بدون نگهداری نسخه پشتیبان در صف قرنطینه از `pendingOps` حذف می‌شوند.
* **راه‌حل اجرایی:**
  انتقال عملیات‌های ردشده به کلید قرنطینه `sync_quarantined_ops:<userId>` با امکان مشاهده و تلاش مجدد.

---

### ۹. [AUD-09] تکمیل فهرست فایل‌های JS در محاسبه هش `__YADIN_ASSET_VER__` (اولویت: P2)
* **فایل و محل دقیق:** `src/App.php` — متد `renderWebShell()`، خطوط ۲۸۴ تا ۲۹۸.
* **علت ریشه‌ای:**
  فایل‌های `db.js`, `dom.js`, `reviewEngine.js`, `sync.js`, `algorithms.js`, `clock.js`, `quizAndAchievements.js` در محاسبه هش کش‌باستینگ لحاظ نشده‌اند.
* **راه‌حل اجرایی:**
  شامل کردن تمامی فایل‌های `.css` و `.js` داخل `web/` در محاسبه هش `__YADIN_ASSET_VER__`.

---

### ۱۰. [AUD-10] تشخیص بازنشانی دیتابیس سرور (`revisionNumber === 0`) در کلاینت وب (اولویت: P2)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `syncGlobalVocabulary()`، خطوط ۲۳ تا ۲۵.
* **علت ریشه‌ای:**
  وقتی `serverRev === 0` است، کش محلی در صورتی که `localRev > 0` باشد پاک نمی‌شود.
* **راه‌حل اجرایی:**
  پاک‌سازی `clearGlobalConcepts()` و بازنشانی `global_vocab_revision = 0` در صورت `serverRev === 0 && localRev > 0`.

---

### ۱۱. [AUD-11] دانلود مرحله‌ای قابل ادامه (Resumable) برای بانک واژگان عمومی در وب بدون پاک‌سازی پیش‌دستانه (اولویت: P0)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `syncGlobalVocabulary()`، خطوط ۶۴ تا ۸۸.
* **علت ریشه‌ای:**
  اجرای `clearGlobalConcepts()` پیش از شروع دانلود ۲۷ صفحه ۵۰۰تایی باعث می‌شود در صورت قطع اینترنت در میانه دانلود، کاربر با کتابخانه خالی مواجه شود.
* **راه‌حل اجرایی:**
  ذخیره نشانگر پیشرفت دانلود (`global_snapshot_progress`) در `meta`، ادامه از آخرین `cursor` موفق بدون پاک‌سازی پیش‌دستانه، و ثبت `global_vocab_revision` تنها پس از تکمیل صفحه آخر.

---

### ۱۲. [AUD-12] جداسازی خطای زیرمراحل در `syncAll()` و ثبت وضعیت مرحله‌به‌مرحله (اولویت: P0)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `syncAll()`، خطوط ۳۵۵ تا ۳۷۶.
* **علت ریشه‌ای:**
  اجرای ۵ مرحله همگام‌سازی در یک بلوک واحد که با خطای یک مرحله، کل زنجیره متوقف می‌شود.
* **راه‌حل اجرایی:**
  اجرای مستقل هر مرحله با ثبت گزارش تفکیکی (`stageResults`) در `meta`.

---

### ۱۳. [AUD-13] افزودن پشتیبانی از `review_session_item` در IndexedDB و همگام‌سازی وب (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/db.js` (خطوط ۱۰ تا ۲۰) و `web/js/core/sync.js` (خطوط ۲۱۹ تا ۳۵۰).
* **علت ریشه‌ای:**
  در `_applyPulledChange()` هیچ `case 'review_session_item':` وجود ندارد اما `pullChanges()` پس از دریافت تغییرات، `cursor` را جلو می‌برد؛ در نتیجه آیتم‌های نشست دریافت‌شده از سرور ذخیره نمی‌شوند و برای همیشه رد می‌شوند.
* **راه‌حل اجرایی:**
  ایجاد استور `reviewSessionItems` در `web/js/core/db.js` و افزودن `case 'review_session_item':` در `_applyPulledChange()`.

---

### ۱۴. [AUD-14] حفظ نسخه محلی در هنگام بروز `conflict` در همگام‌سازی وب (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `pushPendingOperations()`، خطوط ۱۷۰ تا ۱۸۱.
* **علت ریشه‌ای:**
  بازنویسی فوری رکورد محلی با `r.serverRecord` بدون آرشیو کردن تغییر محلی کاربر.
* **راه‌حل اجرایی:**
  ذخیره کپی عملیات محلی در `sync_conflicts:<userId>` پیش از اعمال نسخه سرور.

---

### ۱۵. [AUD-15] حذف دائمی واژگان شخصی دارای دسته‌بندی سفارشی هنگام همگام‌سازی اندروید با سرور (اولویت: P0)
* **فایل و محل دقیق:** `src/Services/PersonalVocabularyService.php` (خطوط ۵۶۹ تا ۶۰۰)، `src/Services/SyncService.php` (خطوط ۲۵۸ تا ۲۷۰) و `CloudSyncManager.kt` (خط ۹۰).
* **علت ریشه‌ای:**
  دسته‌بندی‌های شخصی ساخته‌شده در اندروید به سرور ارسال نمی‌شوند؛ در نتیجه هنگام Push شدن واژه شخصی متعلق به آن دسته‌بندی، سرور خطای `422 VALIDATION_ERROR (Category not found)` برمی‌گرداند و اندروید آن واژه را به دلیل قرار داشتن `VALIDATION_ERROR` در `PERMANENT_REJECT_CODES` برای همیشه از `sync_outbox` حذف می‌کند.
* **راه‌حل اجرایی:**
  همگام‌سازی دسته‌بندی‌های شخصی در اندروید و عدم رد کردن کل واژه شخصی در سرور در صورت یافت نشدن دسته‌بندی (ایجاد خودکار دسته‌بندی شخصی یا ذخیره واژه بدون شکست عملیات).

---

### ۱۶. [AUD-16] شکست همگام‌سازی و حذف عملیات در وب هنگام مرور چندباره یک کارت در حالت آفلاین یا پس از بازیابی بکاپ (اولویت: P0)
* **فایل و محل دقیق:** `web/js/core/reviewEngine.js` (خطوط ۸۴۵ تا ۹۲۵)، `web/js/core/db.js` (خط ۱۷۹)، `web/js/core/sync.js` (خط ۱۷۱) و `src/Services/SyncService.php` (خط ۴۰۲).
* **علت ریشه‌ای:**
  `enqueueSyncOp` در وب عملیات‌های معلق یک کارت را با هم ادغام (Coalesce) نمی‌کند و در مرور دوم آفلاین (یا پس از بازیابی بکاپ)، `baseVersion >= 1` ارسال می‌کند در حالی که رکورد هنوز در سرور وجود ندارد (`version = 0`). سرور `VERSION_CONFLICT` با `serverRecord: null` برمی‌گرداند و کلاینت وب عملیات را از صف پاک می‌کند.
* **راه‌حل اجرایی:**
  ادغام عملیات‌های معلق همان `(entityType, entityId)` در `db.enqueueSyncOp` با حفظ `baseVersion` اولیه، و پذیرش درج رکورد جدید در سرور زمانی که رکورد هنوز در دیتابیس سرور وجود ندارد (`!$existing`).

---

### ۱۷. [AUD-17] کار نکردن واژگان شخصی و تنظیمات در حالت آفلاین در وب + نادیده گرفته شدن آن‌ها در بازیابی بکاپ JSON وب (اولویت: P0)
* **فایل و محل دقیق:** `web/js/main.js` — خطوط ۶۸۴ تا ۷۶۸، ۸۹۵ تا ۹۲۶ و ۹۶۲ تا ۹۷۵.
* **علت ریشه‌ای:**
  متدهای `savePersonalWord`، `deletePersonalWord` و `saveSettings` ابتدا درخواست مستقیم HTTP می‌فرستند و در حالت آفلاین کار نمی‌کنند؛ همچنین `importFullJsonBackup` در وب، `personalConcepts`، `personalCategories` و `settings` موجود در فایل بکاپ را بازیابی نمی‌کند.
* **راه‌حل اجرایی:**
  تبدیل `savePersonalWord`، `deletePersonalWord` و `saveSettings` به الگوی Offline-First با ذخیره فوری در IndexedDB و `pendingOps`، و تکمیل `importFullJsonBackup` برای بازیابی کامل واژگان شخصی، دسته‌بندی‌ها و تنظیمات.

---

### ۱۸. [AUD-18] محاسبه اشتباه دستاورد «کوییز بی‌نقص» (`perfectQuizCount`) در نسخه وب (اولویت: P1)
* **فایل و محل دقیق:** `web/js/main.js` — خطوط ۴۸۱ و ۴۸۲.
* **علت ریشه‌ای:**
  شمارش تمام جلسات کوییز با وضعیت `COMPLETED` بدون بررسی اینکه تمام پاسخ‌های جلسه صحیح بوده باشند، به علاوه دوباره‌شماری جلسه فعلی.
* **راه‌حل اجرایی:**
  شمارش فقط جلسات کوییزی که در آن‌ها تعداد پاسخ‌های صحیح برابر با کل سؤالات جلسه (`totalItems > 0 && correctCount === totalItems`) است، بدون دوباره‌شماری جلسه جاری.

---

### ۱۹. [AUD-19] بهینه‌سازی `_updateLocalVersionAfterApply` در وب و حذف ۱۵۰ اسکن کامل جدول در هر بچ (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/sync.js` — خطوط ۱۹۳ تا ۲۱۴.
* **علت ریشه‌ای:**
  فراخوانی `getUserRecords` به ازای هر آیتم در حلقه ۱۵۰ تایی و عدم به‌روزرسانی `version` برای سایر موجودیت‌ها (`review_session`, `user_setting`, `personal_concept`, `achievement`).
* **راه‌حل اجرایی:**
  خواندن و به‌روزرسانی مستقیم با کلید اصلی (`db.get` / `db.put`) برای تمامی موجودیت‌ها.

---

### ۲۰. [AUD-20] جلوگیری از دریافت مجدد (Echo Pull) تغییراتِ ارسال‌شده توسط خود دستگاه در `SyncService::pull()` (اولویت: P1)
* **فایل و محل دقیق:** `src/Services/SyncService.php` (خطوط ۵۳ تا ۱۱۰) و کلاینت‌های اندروید و وب.
* **علت ریشه‌ای:**
  وقتی دستگاهی تغییرات خود را Push می‌کند، در مرحله Pull بلافاصله تمام همان تغییرات را دوباره از `sync_change_log` دانلود می‌کند.
* **راه‌حل اجرایی:**
  نگهداری شناسه دستگاه منشأ (`source_device_id`) یا جلو بردن امن کرسر در صورت عدم وجود تغییر از سایر دستگاه‌ها.

---

### ۲۱. [AUD-21] حفظ و همگام‌سازی دسته‌بندی‌های شخصی در اندروید هنگام دریافت واژگان از سرور (اولویت: P1)
* **فایل و محل دقیق:** `CloudSyncManager.kt` — خطوط ۹۷۶ تا ۹۸۰.
* **علت ریشه‌ای:**
  فیلتر شدن `categoryId` واژگان دریافتی از سرور در صورتی که دسته‌بندی شخصی در جدول `categories` محلی اندروید وجود نداشته باشد.
* **راه‌حل اجرایی:**
  همگام‌سازی دسته‌بندی‌های شخصی بین سرور و اندروید پیش از اعمال واژگان شخصی.

---

### ۲۲. [AUD-22] محدودیت سقف تعداد آیتم‌های `contents` و `categoryIds` در `PersonalVocabularyService` (اولویت: P2)
* **فایل و محل دقیق:** `src/Services/PersonalVocabularyService.php` — خطوط ۵۰۶ تا ۵۶۴.
* **علت ریشه‌ای:**
  نبود سقف تعداد آیتم‌ها برای آرایه‌های `contents` و `categoryIds`.
* **راه‌حل اجرایی:**
  اعمال سقف منطقی (حداکثر ۳۰ آیتم محتوا و ۲۰ دسته‌بندی برای هر واژه).

---

### ۲۳. [AUD-23] بازتولید کل Snapshot تاریخچه در هر بار همگام‌سازی دستی (`forceFullProgressEnqueue = true`) و بار اضافی در سرور (اولویت: P0)
* **فایل و محل دقیق:**
  * اندروید: `SettingsViewModel.kt` (خط ۸۰۱ — `syncManager.syncNow(forceFullProgressEnqueue = true)`) و `CloudSyncManager.kt` (خط ۱۳۶ و خطوط ۱۸۲ تا ۳۰۴).
  * سرور: `src/Services/SyncService.php` (خطوط ۵۹۹ تا ۸۱۶ — `applyReviewSession` و `applyReviewSessionItem`).
* **علت ریشه‌ای:**
  1. دکمه «همگام‌سازی اکنون» در اندروید همیشه `forceFullProgressEnqueue = true` ارسال می‌کند. این کار باعث می‌شود `seedInitialOfflineSnapshotIntoOutbox()` در هر بار لمس دکمه اجرا شود و تمام تاریخچه مرور (`review_history`)، تمام نشست‌ها (`review_sessions`) و آیتم‌های نشست (`review_session_items`) از ابتدا با یک `operationId = UUID.randomUUID()` جدید وارد `sync_outbox` شوند.
  2. چون هر رکورد `review_history` شناسه یکتا دارد و عملیات‌های ارسال‌شده قبلی از `sync_outbox` حذف شده‌اند، `deduplicateOutbox()` نمی‌تواند از ورود مجدد تاریخچه‌هایی که قبلاً به سرور رسیده‌اند جلوگیری کند.
  3. در سمت سرور (`SyncService.php`)، اگرچه `review_history` بر اساس `reviewAttemptId` نادیده گرفته می‌شود، اما برای هر `review_session` و `review_session_item` تکراری، سرور نسخه (`version`) را یک واحد افزایش داده و یک ردیف جدید در `sync_change_log` و `sync_operations` درج می‌کند.
* **راه‌حل اجرایی:**
  1. تغییر دکمه «همگام‌سازی اکنون» (`syncCloudNow`) به `syncManager.syncNow(forceFullProgressEnqueue = false)` تا همگام‌سازی عادی فقط تغییرات واقعی موجود در `sync_outbox` را ارسال کند.
  2. استفاده از `operationId` قطعی (Deterministic UUID بر اساس `userId + entityType + entityId + updatedAt/version`) در زمان Snapshot اولیه، و نادیده گرفتن به‌روزرسانی‌های بدون تغییر (No-op) در `SyncService::applyReviewSession` و `applyReviewSessionItem` تا در صورت یکسان بودن مقادیر با دیتابیس، نسخه (`version`) و `sync_change_log` بی‌جهت افزایش نیابند.

---

### ۲۴. [AUD-24] محدودیت سقف `37,500` عملیات در هر اجرای Sync (`150 × 250`) و عدم تخلیه کامل صف‌های بزرگ (اولویت: P0)
* **فایل و محل دقیق:** `android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt` — خطوط ۷۳ و ۷۴ (`PUSH_BATCH_SIZE = 150`, `MAX_PUSH_LOOPS = 250`) و متد `drainOutboxToServer()` (خطوط ۵۵۲ تا ۶۶۹).
* **علت ریشه‌ای:**
  حاصل‌ضرب `150 × 250` حداکثر `37,500` عملیات را در یک فراخوانی `syncNow()` ارسال می‌کند. اگر صف کاربر ۴۰٬۰۰۰ عملیات داشته باشد، پس از ۲۵۰ حلقه، ۲٬۵۰۰ عملیات در صف باقی می‌ماند و حلقه متوقف می‌شود.
* **راه‌حل اجرایی:**
  حذف سقف ثابت ۳۷٬۵۰۰تایی یا ادامه دادن حلقه تا زمانی که در هر بسته پیشرفت واقعی (`deletedIds.isNotEmpty()`) وجود دارد و زمان/اتصال برقرار است، به همراه گزارش دقیق تعداد باقی‌مانده در صف (`remainingOutboxCount`).

---

### ۲۵. [AUD-25] اعلام موفقیت کاذب (`CloudSyncState.Success`) با وجود باقی ماندن عملیات در صف یا قطع ارتباط در میانه ارسال (اولویت: P0)
* **فایل و محل دقیق:** `android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt` (خطوط ۱۶۵ تا ۱۷۴ و ۵۶۸ تا ۵۷۱) و `SettingsViewModel.kt` (خطوط ۸۰۲ تا ۸۱۷).
* **علت ریشه‌ای:**
  در `drainOutboxToServer()`، اگر پس از ارسال چند بسته (`pushed > 0`) خطای شبکه (`IOException`) رخ دهد، حلقه با `break` متوقف می‌شود بدون اینکه خطا یا ناقص ماندن ارسال به `syncNow()` اعلام شود. در پایان `syncNow()` نیز بدون بررسی اینکه آیا `syncDao.getPendingCount() > 0` است یا خیر، وضعیت `CloudSyncState.Success` برگردانده می‌شود و به کاربر پیام «همه تغییرات همگام است» نمایش داده می‌شود.
* **راه‌حل اجرایی:**
  افزودن فیلدهای `remainingPendingCount: Int` و `isPartial: Boolean` به `CloudSyncSummary` و تفکیک وضعیت رابط کاربری بین:
  1. **همگام‌سازی کامل (`Success` با `remainingPendingCount == 0`)**: «همه تغییرات همگام است».
  2. **همگام‌سازی ناقص (`PartialSync` با `remainingPendingCount > 0`)**: نمایش صریح «X تغییر ارسال شد؛ Y تغییر هنوز در صف انتظار است (ادامه همگام‌سازی)».

---

### ۲۶. [AUD-26] نبود جدول قرنطینه (`Dead Letter Queue`) در اندروید برای عملیات‌های ردشده یا دارای خطای دائمی (اولویت: P1)
* **فایل و محل دقیق:** `android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt` — خطوط ۵۶۰، ۶۰۹ و ۶۲۹.
* **علت ریشه‌ای:**
  در اندروید اگر یک عملیات در `sync_outbox` دارای JSON نامعتبر باشد، یا توسط سرور با کد خطای دائمی (`PERMANENT_REJECT_CODES`) رد شود، یا به سقف تلاش مجدد (`MAX_OP_RETRIES = 6`) برسد، مستقیماً با `syncDao.deleteByIds` حذف می‌شود و هیچ آرشیوی برای بررسی علت یا بازیابی آن وجود ندارد.
* **راه‌حل اجرایی:**
  ایجاد جدول/متادیتای قرنطینه در اندروید برای نگهداری عملیات‌های حذف‌شده از `sync_outbox` به همراه `lastError` و امکان تلاش مجدد یا خروجی گرفتن از آن‌ها.

---

### ۲۷. [AUD-27] تراکنشی نبودن حذف و درج در `SyncOutboxRecorder.enqueueCoalesced()` و پنهان شدن خطا (اولویت: P1)
* **فایل و محل دقیق:** `android-reference/app/src/main/java/com/manidigit/yadin/data/sync/SyncOutboxRecorder.kt` (خطوط ۱۳۰ تا ۱۶۰) و `SyncDao.kt`.
* **علت ریشه‌ای:**
  متد `enqueueCoalesced()` ابتدا `syncDao.deletePendingByEntity(entityType, entityId)` و سپس `syncDao.insertOutboxItem(...)` را بدون `@Transaction` اجرا می‌کند و کل آن را در یک `try / catch (_: Exception)` بی‌صدا قرار داده است. اگر حذف انجام شود و درج به هر دلیلی شکست بخورد، عملیات قبلی نیز از دست می‌رود.
* **راه‌حل اجرایی:**
  تبدیل حذف و درج به یک متد `@Transaction` اتمیک در `SyncDao` (`replaceOutboxItemForEntity`) و ثبت لاگ خطا در صورت بروز استثنا.

---

### ۲۸. [AUD-28] جلو رفتن `cursor` در Pull اندروید با وجود اعمال نشدن برخی تغییرات به دلیل نبود رکورد والد (اولویت: P1)
* **فایل و محل دقیق:** `android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt` — خطوط ۷۰۸ تا ۷۴۶ (`pullIncrementalChangesFromServer`) و خطوط ۷۸۹ تا ۸۹۸ (`applySingleChangeInTransaction`).
* **علت ریشه‌ای:**
  در `applySingleChangeInTransaction()`، اگر برای یک `learning_state`، `difficulty_state` یا `review_history` مفهوم والد (`conceptDao.getConceptById(conceptId) == null`) هنوز در دیتابیس محلی وجود نداشته باشد، یا برای `review_session_item` نشست والد (`reviewSessionDao.getSessionById(sessionId) == null`) هنوز دریافت نشده باشد، تابع مقدار `false` برمی‌گرداند و رکورد را ذخیره نمی‌کند؛ اما در خط ۷۳۸ مقدار `cursor = resp.nextCursor` جلو می‌رود و آن تغییر دیگر هرگز از سرور دریافت نمی‌شود.
* **راه‌حل اجرایی:**
  1. اطمینان از اینکه در چرخه `syncNow()`، دریافت کامل واژگان عمومی و شخصی (`syncGlobalVocabularyIfNeeded` + واژگان شخصی) **همیشه پیش از** `pullIncrementalChangesFromServer` تکمیل می‌شود.
  2. در مورد `review_session_item` (مشابه کاری که در خط ۹۰۳ برای `review_history` انجام شده)، اگر `reviewSessionDao.getSessionById(sessionId) == null` بود، یک نشست placeholder ایمن ساخته شود تا آیتم نشست هرگز دور ریخته نشود.

---

### ۲۹. [AUD-29] متصل نبودن رکوردهای `SyncOutboxEntity` به `userId` در اندروید (ریسک نشت داده بین حساب‌های کاربری) (اولویت: P1)
* **فایل و محل دقیق:** `SyncOutboxEntity.kt` (خطوط ۱۹ تا ۲۹)، `SyncDao.kt`، `CloudSyncManager.kt` و `SettingsViewModel.kt` (خط ۸۳۸ — `logoutFromCloud`).
* **علت ریشه‌ای:**
  جدول `sync_outbox` در اندروید ستون `userId` ندارد. اگر کاربر با حساب کاربری A در حالت آفلاین تغییراتی ایجاد کند، سپس از حساب A خارج شود (`logoutFromCloud`) و با حساب کاربری B وارد شود، عملیات باقی‌مانده حساب A در `sync_outbox` تحت توکن حساب B به سرور ارسال می‌شوند!
* **راه‌حل اجرایی:**
  ثبت `ownerUserId` در `sync_metadata` (یا در `SyncOutboxEntity`) و فیلتر کردن/پاک‌سازی امن یا هشدار وجود عملیات ارسال‌نشده هنگام خروج از حساب (`logoutFromCloud`) و جلوگیری از ارسال عملیات متعلق به `userId` متفاوت در `CloudSyncManager`.

---

## بخش چهارم: یکسان‌سازی Design System و تجربه موبایل نسخه وب با مرجع اندروید (`MOB-01` تا `MOB-10`)

### ۴.۱ اصل معماری و مرزبندی دامنه تغییرات
* **مرجع بصری و رفتاری:** سیستم طراحی اپلیکیشن اندروید یادین (`YadinTheme.kt`, `ThemeTokens.kt`, `GeminiTheme.kt`, `Color.kt`, `Type.kt`, `YadinIcons.kt`).
* **دامنه اعمال چیدمان موبایلی:** تمامی تغییرات ساختاری و چیدمانی موبایل باید strictly در محدوده Breakpoint موبایل (`@media (max-width: 860px)`) اعمال شوند تا **طراحی دسکتاپ نسخه وب (Sidebar، جداول عریض و چیدمان چندستونه دسکتاپ) بدون هیچ تغییر ناخواسته‌ای کاملاً حفظ شود**.

### ۴.۲ جدول تطبیق توکن‌های سیستم تم اندروید (`GeminiTheme.kt` / `ThemeTokens.kt`) با متغیرهای CSS وب (`web/css/app.css`)

| محور سیستم طراحی | مشخصات مرجع در اندروید (`GeminiTheme.kt` / `ThemeTokens.kt`) | وضعیت فعلی در وب (`web/css/app.css`) | شکاف شناسایی‌شده و اقدام اصلاحی در وب موبایل |
|---|---|---|---|
| **ابعاد و فواصل (`YadinDimensions`)** | `screenPadding: 18.dp`, `contentGap: 12.dp`, `sectionGap: 16.dp`, `statCardHeight: 124.dp`, `navHeight: 76.dp`, `buttonHeight: 48.dp`, `chipHeight: 36.dp` | `--bottom-nav-h: 68px`، پدینگ موبایل `16px 14px`، ارتفاع دکمه‌ها و کارت‌ها بدون توکن متمرکز | تعریف متغیرهای CSS متناظر (`--yadin-screen-pad: 18px`, `--yadin-nav-h: 76px`, `--yadin-btn-h: 48px`, `--yadin-chip-h: 36px`, `--yadin-stat-card-h: 124px`) در نمای موبایل |
| **انحنای گوشه‌ها (`YadinShapes`)** | `extraSmall: 8.dp`, `badge: 12.dp`, `small: 16.dp`, `medium: 24.dp` (کارت‌های اصلی), `large: 32.dp`, `pill: 40.dp` | فقط ۳ متغیر `--radius-sm: 10px`, `--radius-md: 16px`, `--radius-lg: 22px` | تعریف کامل ۶ توکن انحنای گوشه منطبق با اندروید (`--shape-xs: 8px`, `--shape-badge: 12px`, `--shape-sm: 16px`, `--shape-md: 24px`, `--shape-lg: 32px`, `--shape-pill: 40px`) |
| **حاشیه و جلوه کارت‌ها (`cardBorderBrush` & `accentGlow`)** | حاشیه گرادیانی ظریف (`GeminiBlue -> GeminiSky -> GeminiPurple` با `cardBorderAlpha = 0.45f`) + `accentGlow` | حاشیه تخت تک‌رنگ `1px solid var(--outline)` و گرادیان هاردکدشده در `.card-hero` | افزودن متغیرهای `--hero-gradient`, `--card-border-gradient`, `--accent-glow` و `--outline-variant` برای تمامی پالت‌ها در هر دو حالت روشن و تاریک |
| **آیکون‌ها و ناوبری پایین (`YadinIcons` & `NavigationBar`)** | آیکون‌های برداری استاندارد `YadinIconSet` با سایزهای `16/20/24/32/48.dp` و نشانگر انتخاب کپسولی Material 3 (Pill Indicator) روی ۵ تب اصلی | ایموجی‌های متنی (`🏠`, `⚡`, `📚`, `📊`, `⚙️`)، پس‌زمینه مربعی ساده و ۶ تبه شدن در حالت ادمین | جایگزینی ایموجی‌های ناوبری با آیکون‌های برداری SVG هم‌تراز با `YadinIcons`، پیاده‌سازی کپسول فعال Material 3 (`64x32px` با شعاع `16px`) و تثبیت ۵ تب اصلی در نوار پایین موبایل |
| **پالت‌های رنگی (`gemini`, `ocean`, `emerald`, `sunset`, `royal`)** | تغییر کامل تمامی توکن‌های سطح، پس‌زمینه، حاشیه، متن و گرادیان بر اساس `YadinThemeSpec` | تغییر صرفاً ۳ متغیر `--primary`, `--primary-hover`, `--primary-soft` در حالت تاریک و هاردکد ماندن `.card-hero` و `.brand-badge` | تعریف کامل متغیرهای `--bg`, `--surface`, `--surface-var`, `--outline`, `--hero-gradient` برای هر ۵ پالت در هر دو حالت روشن و تاریک و حذف رنگ‌های هاردکدشده از `.card-hero` و `.brand-badge` |
| **تایپوگرافی (`Type.kt` — `AppTypography`)** | خانواده فونت محلی `Vazirmatn` با مقیاس استاندارد Material 3 (`headlineLarge`, `titleLarge`, `titleMedium`, `bodyLarge`, `labelMedium`) | اندازه‌های پراکنده `rem` بدون مقیاس تایپوگرافی استاندارد | تعریف متغیرهای مقیاس تایپوگرافی منطبق با `Type.kt` اندروید و تضمین بارگذاری یکنواخت اوزان `Vazirmatn` (400, 500, 700, 800) |

### ۴.۳ فهرست کامل آیتم‌های اجرایی بازطراحی موبایل وب (`MOB-01` تا `MOB-10`)

| شناسه | بخش رابط کاربری | وضعیت فعلی در موبایل وب | طراحی هدف (Mobile-First هم‌تراز با Design System اندروید) | فایل‌های هدف |
|---|---|---|---|---|
| **MOB-01** | **پوسته و ناوبری موبایل (App Shell & Top/Bottom Bars)** | هدر بالای صفحه عریض است و نوار پایین ارتفاع و ساختار متفاوتی با اندروید دارد. | هدر компакт موبایلی (Compact Top Bar با ارتفاع `56px` شامل دکمه دسترسی به پنل مدیریت برای ادمین‌ها) و نوار ناوبری پایین با ارتفاع استاندارد اندروید (`76px` + `safe-area-inset-bottom`). | `web/css/app.css`, `web/js/main.js`, `web/js/ui/views.js` |
| **MOB-02** | **صفحه اصلی (Mobile Dashboard)** | کارت‌های چندستونه که در موبایل طولانی می‌شوند. | کارت قهرمان (Hero Card با `--hero-gradient` پویا و انحنای `24px`) در بالای صفحه، کارت‌های آماری با ارتفاع استاندارد و دسترسی سریع لمسی مشابه `HomeScreen` اندروید. | `web/js/ui/views.js`, `web/css/app.css` |
| **MOB-03** | **جلسه مطالعه، فلش‌کارت و آزمون تمام‌صفحه (Immersive Study View)** | در حین فلش‌کارت و آزمون، هدر سایت و نوار ناوبری پایین همچنان نمایش داده می‌شوند و فضای کارت را کوچک می‌کنند. | حالت **تمام‌صفحه واقعی (Immersive Study Mode)** در موبایل: مخفی شدن نوار ناوبری پایین و هدر اصلی هنگام ورود به جلسه فلش‌کارت یا آزمون، کارت بزرگ در مرکز صفحه با انحنای `24px`/`32px`، و قرارگیری دکمه‌های کیفیت مرور در پایین صفحه زیر انگشت شست. | `web/js/ui/reviewViews.js`, `web/css/app.css` |
| **MOB-04** | **کتابخانه موبایلی کارت‌محور (Card-List Library)** | استفاده از ردیف‌های فشرده که در صفحه باریک موبایل اطلاعات را تنگ هم قرار می‌دهد. | نمایش واژگان در موبایل به صورت **کارت‌های عمودی مستقل** (مشابه `LibraryScreen` اندروید) شامل عنوان اسپانیایی درشت، دکمه تلفظ، ترجمه فارسی، نشان مرحله لایتنر (`--shape-badge: 12px`) و نشان سختی. | `web/js/ui/views.js`, `web/css/app.css` |
| **MOB-05** | **پنل کشویی فیلترها از پایین (Bottom-Sheet Filters)** | نمایش همزمان ۶ منوی فیلتر بالای کتابخانه که نصف صفحه اول موبایل را پر می‌کند. | در نمای موبایل، نمایش نوار جستجوی چسبان (Sticky Search Bar) در کنار دکمه «فیلترها (با شمارنده فیلترهای فعال)» که با لمس آن، فیلترها در یک **پنل کشویی از پایین (Bottom Sheet Modal با انحنای بالای `28px`)** باز می‌شوند. | `web/js/ui/views.js`, `web/css/app.css` |
| **MOB-06** | **تنظیمات، وضعیت همگام‌سازی و پنل مدیریت موبایلی** | فرم‌ها و جداول مدیریت کاربران/واژگان در موبایل ساختار جدولی دسکتاپ دارند. | کارت وضعیت همگام‌سازی شفاف (نمایش تفکیکی ارسال‌شده، دریافتی، صف انتظار و صف خطا)، دسته‌بندی تنظیمات با دکمه‌های لمسی استاندارد (`48px`)، و تبدیل جداول پنل مدیریت به کارت‌های موبایلی در عرض موبایل. | `web/js/ui/views.js`, `web/js/ui/adminView.js`, `web/css/app.css` |
| **MOB-07** | **استخراج و نگاشت توکن‌های `YadinThemeSpec` به CSS** | فقط رنگ‌های پایه و ۳ شعاع گوشه در `:root` تعریف شده‌اند. | نگاشت کامل `YadinDimensions` (`screenPadding: 18px`, `navHeight: 76px`, `buttonHeight: 48px`, `chipHeight: 36px`, `statCardHeight: 124px`) و `YadinShapes` (`8px, 12px, 16px, 24px, 32px, 40px`) به متغیرهای CSS. | `web/css/app.css` |
| **MOB-08** | **آیکون‌های برداری SVG و نشانگر Material 3 در Bottom Nav** | استفاده از ایموجی‌های متنی (`🏠`, `⚡`, `📚`, `📊`, `⚙️`) و پس‌زمینه مربعی ساده. | ایجاد ماژول آیکون‌های برداری SVG منطبق با `YadinIcons.kt` اندروید، افزودن کپسول انتخاب Material 3 (Pill Indicator) حول آیکون تب فعال، و محدود کردن نوار پایین موبایل به ۵ تب اصلی (انتقال دکمه مدیریت ادمین در موبایل به Topbar). | `web/js/main.js`, `web/css/app.css` |
| **MOB-09** | **تکمیل متغیرهای ۵ پالت تم و حذف گرادیان‌های هاردکدشده** | پالت‌های `ocean`, `emerald`, `sunset`, `royal` فقط `--primary` را تغییر می‌دهند و `.card-hero` رنگ ثابت دارد. | تعریف کامل `--bg`, `--surface`, `--surface-var`, `--outline`, `--hero-gradient` و `--accent-glow` برای هر ۵ پالت در هر دو حالت روشن و تاریک و اتصال `.card-hero`، `.boot-logo` و `.brand-badge` به `var(--hero-gradient)`. | `web/css/app.css` |
| **MOB-10** | **هم‌ترازی مقیاس تایپوگرافی Vazirmatn با `Type.kt` اندروید** | اندازه‌های فونت پراکنده بدون توکن‌های استاندارد تایپوگرافی. | تعریف توکن‌های تایپوگرافی متناظر با `AppTypography` اندروید (`headline`, `title-lg`, `title-md`, `body-lg`, `body-md`, `label-md`) با ارتفاع خط و وزن‌های استاندارد `Vazirmatn`. | `web/css/app.css` |

---

## بخش پنجم: نقشه راه اجرایی ۴فازی پیشنهادی

1. **فاز ۱ — تثبیت قطعی موتور همگام‌سازی اندروید، وب و امنیت Backend (`P0` و `P1`):**
   - **در اندروید (`CloudSyncManager.kt`, `SettingsViewModel.kt`, `SyncOutboxRecorder.kt`, `SyncDao.kt`):**
     - اجرای `AUD-23` (حذف `forceFullProgressEnqueue = true` از دکمه Sync دستی عادی)، `AUD-24` (رفع سقف ۳۷٬۵۰۰ عملیات)، `AUD-25` (گزارش صادقانه وضعیت `Partial Sync` تا زمان صفر شدن کامل `sync_outbox`)، `AUD-15` و `AUD-21` (همگام‌سازی دسته‌بندی‌های شخصی)، `AUD-26` (جدول قرنطینه خطا)، `AUD-27` (تراکنشی کردن `enqueueCoalesced`)، `AUD-28` (محافظت از Cursor و ترتیب والد/فرزند در Pull) و `AUD-29` (ایزوله‌سازی `sync_outbox` بر اساس حساب کاربری).
   - **در سرور (`Request.php`, `UserService.php`, `AdminVocabularyDraftService.php`, `SyncService.php`, `PersonalVocabularyService.php`, `RateLimiter.php`, `Validator.php`, `App.php`):**
     - اجرای موارد `AUD-01` تا `AUD-07`، `AUD-09`، `AUD-20` (جلوگیری از Echo Pull و جلوگیری از افزایش بی‌مورد نسخه در ارسال تکراری نشست‌ها) و `AUD-22`.
   - **در کلاینت وب (`web/js/core/sync.js`, `web/js/core/db.js`, `web/js/core/reviewEngine.js`, `web/js/main.js`):**
     - اجرای موارد `AUD-08`, `AUD-10`, `AUD-11`, `AUD-12`, `AUD-13`, `AUD-14`, `AUD-16`, `AUD-17`, `AUD-18`, `AUD-19`.
2. **فاز ۲ — تست یکپارچه انتقال دوطرفه اطلاعات (اندروید $\leftrightarrow$ سرور $\leftrightarrow$ وب):**
   - راستی‌آزمایی ماتریس ۸ موجودیت (واژگان شخصی، دسته‌بندی شخصی، وضعیت یادگیری دوجهته، سختی واژه، تاریخچه مرور و رگبار، جلسات و آیتم‌های جلسه، دستاوردها و تنظیمات) در سناریوی قطع و وصل اینترنت و ورود همزمان از دو دستگاه.
3. **فاز ۳ — یکسان‌سازی Design System و بازطراحی Mobile-First نسخه وب (`MOB-01` تا `MOB-10`) با حفظ کامل نمای دسکتاپ:**
   - استخراج توکن‌های `YadinThemeSpec` به متغیرهای CSS (`MOB-07`, `MOB-09`, `MOB-10`)، بازطراحی نوار ناوبری پایین موبایل با آیکون‌های برداری SVG و نشانگر Material 3 (`MOB-01`, `MOB-08`)، پیاده‌سازی حالت مطالعه تمام‌صفحه (`MOB-03`)، تبدیل کتابخانه موبایل به کارت‌های عمودی و فیلترهای Bottom Sheet (`MOB-04`, `MOB-05`) و بهینه‌سازی داشبورد و پنل مدیریت موبایل (`MOB-02`, `MOB-06`).
4. **فاز ۴ — کنترل کیفیت نهایی و انتشار:**
   - اجرای کامل تست‌های واحد و یکپارچه (`node --test`, `php tests/run.php`, `gradle testDebugUnitTest`) و تست رابط کاربری در ابعاد موبایل (Android/iOS) و دسکتاپ.

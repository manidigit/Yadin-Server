# یادین | مشخصات مشترک اندروید، وب و سرور

به‌روزرسانی ۳۱ دسامبر ۲۰۲۶ (نسخه اندروید `7.8` · Room `19`) · [نمایه مستندات](README.md) · [معرفی برنامه](../README.md) · [تاریخچهٔ انتشار](../CHANGELOG.md) · [آرشیو و وضعیت یکپارچه](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#status-overview)

برای تغییر رفتار محصول، قاعده را در همان فصل اصلاح کنید. گزارش انتشار در CHANGELOG و موضوع حل‌نشده در فصل ۱۷ ثبت می‌شود. در اختلاف میان نسخه‌ها، ابتدا تنظیمات ساخت، مسیرهای API، مهاجرت و کد همان نسخه را بررسی کنید. گزارش‌های ممیزی و مثال‌های نسخه‌دار فقط وضعیت زمان بررسی را نشان می‌دهند.

**دسترسی سریع** · [حساب و اتصال](#s1) · [انتخاب کارت](#s15) · [ارتباط کلمات](#s16) · [اشتراک](#s14) · [انتشار](#s18)

<a id="toc"></a>

## فهرست فصل‌ها

1. [محصول و حدود دسترسی](#s1)
2. [واژه‌نامه فارسی به کد](#s2)
3. [فناوری، ماژول‌ها و ساختار پروژه](#s3)
4. [داده‌های محلی اندروید](#s4)
5. [قراردادهای عمومی](#s5)
6. [الگوریتم‌ها](#s6)
7. [صفحه‌ها و رفتار رابط کاربری](#s7)
8. [تم و طراحی](#s8)
9. [تنظیمات](#s9)
10. [راهنمای داخل برنامه](#s10)
11. [فهرست کامل تست‌ها](#s11)
12. [وب، حساب و همگام‌سازی](#s12)
13. [قرارداد API و مالکیت داده](#s13)
14. [مدیریت کاربران، اشتراک و انتشار محتوا](#s14)
15. [مسیر یادگیری و انتخاب کارت‌ها](#s15)
16. [ارتباط کلمات و مرور فلش‌کارت](#s16)
17. [کارهای باز و معیارهای پذیرش](#s17)
18. [ساخت، آزمون و انتشار](#s18)
19. [ممیزی و آزمون بازگشت خطا](#s19)
20. [نمایهٔ تصمیم‌های معماری](#s20)

<a id="s1"></a>

# 1. محصول و حدود دسترسی

یادین یک بانک عمومی اسپانیایی–فارسی و دو محیط مطالعه دارد. حساب، دستگاه، نسخهٔ بانک و نسخهٔ برنامه شناسه‌های مستقل دارند.

| کار | اندروید | وب و سرور |
| --- | --- | --- |
| مطالعه | فلش‌کارت، آزمون، کتابخانه، آمار و پشتیبان محلی روی Room بدون اتصال قابل استفاده‌اند. | رابط مرورگر با API و حافظهٔ محلی IndexedDB کار می‌کند. بارگیری اولیه و تبادل داده به اتصال نیاز دارد. |
| حساب | مطالعهٔ محلی بدون ورود ممکن است. ورود برای همگام‌سازی اختیاری است. | مدیر حساب رمزی می‌سازد. در صورت تنظیم Google، ورود اول با توکن معتبر می‌تواند حساب رایگان بسازد. ثبت‌نام آزاد با رمز فعال نیست. |
| تغییر داده | تمرین محلی و تغییر شخصی در دستگاه ثبت می‌شود. کلیدهای محلی بستهٔ اولیه به حساب دیگری منتقل نمی‌شوند. | تغییر عمومی در پنل مدیریت به پیش‌نویس و سپس انتشار می‌رسد. مالکیت و نقش روی سرور کنترل می‌شوند. |
| به‌روزرسانی | دریافت نسخهٔ منتشرشدهٔ بانک از API مستقل از دانلود APK است. | بارگذاری فایل برنامه، اجرای مهاجرت و انتشار محتوا سه رویداد جدا هستند. |

## 1.1 سه تصمیم در یک جلسه

۱. زمان سررسید را موتور انتخابی تعیین می‌کند. در لایتنر روزانه، هفتگی، ماهانه و یادگرفته چهار وضعیت یادگیری‌اند. FSRS و SM-2 محاسبات جدا دارند.
۲. سختی هر کارت برای جهت عادی و معکوس جدا ثبت می‌شود. سختی شروع از داده می‌آید و پاسخ‌های متوالی آن را تغییر می‌دهند.
۳. سطح آزمون روش انتخاب گزینهٔ انحرافی را تغییر می‌دهد. [۲۰ مرحلهٔ آموزشی](#s15) ترتیب انتخاب موضوع مطالعه را مشخص می‌کند و سطح آزمون یا فاصلهٔ زمانی را عوض نمی‌کند.

## 1.2 تصمیم‌ها و سابقه

[دفتر تصمیم‌های گذشته](#s20) برای پیگیری شناسه‌هاست. شرایط فعال در فصل موضوعی ثبت می‌شوند. پیشنهادهای باز تا پیش از اجرا، شرط فعلی محصول محسوب نمی‌شوند.

> **به‌روزرسانی معماری چندزبانه (`2026-12-23` — [`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit)):** هدف نهایی یادین موتور آموزش چندزبانه مستقل از زبان است که در فاز کنونی برای فارسی (`fa`) و اسپانیایی (`es`) در هر دو جهت (`es -> fa` و `fa -> es`) با استقلال کامل برنامه آموزشی، طبقه‌بندی ۲۰ مرحله‌ای، سختی پایه، دسته‌بندی و پالایش داده‌ها برای مدخل‌های فارسی پیاده‌سازی می‌شود. قوانین جایگزین در فصل‌های `4`، `6`، `15` و `17` هم‌راستا شده‌اند و وضعیت کامل مراحل ۱ تا ۵ (و گزارش‌های [`STAGE1`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stage1-report) تا [`STAGES3_5`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stages3-5-completion-report)) در [نمای جامع وضعیت](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#status-overview) ثبت است.

[فهرست فصل‌ها](#toc)

<a id="s2"></a>

# 2. واژه‌نامه فارسی به کد

در متن فارسی از نام فارسی استفاده شده و در کد از نام زیر.

| فارسی | نام در کد |
|-------|-----------|
| مفهوم (واژه) | Concept |
| محتوا (متن یک زبان) | Content |
| دسته | Category |
| برچسب | Tag |
| کارت (یک واژه در یک جهت) | Card |
| وضعیت یادگیری | LearningState |
| وضعیت سختی | DifficultyState |
| مرحله | Stage |
| روزانه، هفتگی، ماهانه، یادگرفته | DAILY، WEEKLY، MONTHLY، LEARNED |
| سختی کلمه | VocabularyDifficulty |
| آسان، متوسط، سخت، خیلی سخت | EASY، MEDIUM، HARD، VERY_HARD |
| سطح آزمون | QuizLevel |
| مبتدی، متوسط، حرفه‌ای | EASY، MEDIUM، HARD |
| جهت عادی و برعکس | NORMAL، REVERSE |
| نوع مرور | ReviewType |
| روزانه، هفتگی، ماهانه، یادگرفته‌ها، تصادفی | DAILY، WEEKLY، MONTHLY، LEARNED، RANDOM |
| حالت مرور | ReviewMode |
| فلش‌کارت و آزمون | FLASHCARD، QUIZ |
| جلسه مرور | ReviewSession |
| تاریخچه مرور | ReviewHistory |
| گزینه غلط | Distractor |
| قفل هم‌روز | SameDayLock |
| آستانه سختی | difficultyThreshold |
| مورد بررسی ورود | ImportReviewItem |

---

[فهرست فصل‌ها](#toc)

<a id="s3"></a>

# 3. فناوری، ماژول‌ها و ساختار پروژه

## 3.1 محیط ساخت اندروید

JDK 17، حداقل API 26 و SDK 34. نسخه‌های وابستگی در [کاتالوگ Gradle](../android-reference/gradle/libs.versions.toml) و [تنظیمات ماژول](../android-reference/app/build.gradle.kts) نگهداری می‌شوند.

## 3.2 معماری و سازماندهی کد

ساختار پروژه به صورت ماژول یکپارچه `:app` همراه با تفکیک لایه‌ای سه‌گانه و تمیز (Clean Architecture / SRP) پیاده‌سازی شده است:

۱. **لایه دامنه (domain):** مدل‌ها، الگوریتم‌های خالص لایتنر، محاسبه سختی، موتور آزمون، نرمال‌سازی متن و کلید کانونیکال، پارسر و قواعد زبانی.
۲. **لایه داده (data):** پایگاه داده تکین `YadinDatabase`، کلیه DAOها و Entityهای روم، مخازن تخصصی (`VocabularyRepository`، `LearningRepository`، `ReviewRepository`، `SettingsRepository`، `BackupRepository`)، خواننده‌های جریانی فایل (`FileReaders`) و ورود بانک اولیه.
۳. **لایه نمایش (ui):** رابط کاربری تمام‌کامپوز (Material 3)، سامانه‌های تم، ناوبری بر پایه State، و تفکیک مسئولیت ویومدل‌ها (SRP - تصمیم D38):
   - `ReviewViewModel`: مدیریت نشست‌های مرور، فلش‌کارت، آزمون ۴ گزینه‌ای، فال‌بک اکید و ثبت اتمیک پاسخ‌ها.
   - `LibraryViewModel`: کتابخانه، اسکرول تدریجی نامحدود (Paging)، فیلترهای سختی/مرحله/فعال و عملیات فعال‌سازی مجدد.
   - `StatisticsViewModel`: آمار، درصد پیشرفت، رگبار، نمودارها و مدال‌های مرحله‌ای ۲۰گانه.
   - `SettingsViewModel`: تنظیمات جامع، تم‌ها، موتور غیرمسدودکننده پشتیبان‌گیری و بازیابی.
   - `MainViewModel`: هماهنگ‌کننده ریشه برنامه (Facade Coordinator).

قانون وابستگی: لایه `ui` به `domain` و `data` وابسته است؛ `data` به `domain` متصل است؛ `domain` کاتلین خالص و مستقل از وابستگی‌های پلتفرمی اندروید است.

## 3.3 ساختار پکیج‌ها

```text
app/src/main/java/com/manidigit/yadin/
  domain/
    model/            مدل‌ها و enumها (Direction, Stage, QuizLevel, ...)
    algorithm/        LearningTransition, DifficultyCalculator, QuizBuilder, ...
    text/             Normalizer, CanonicalKey, TextUtilities, VocabularyParser
    time/             DayMath, Clock
  data/
    local/
      database/       YadinDatabase (تکین)، Converters
      entity/         ConceptEntity, ContentEntity, LearningStateEntity, ...
      dao/            ConceptDao, LearningDao, ReviewSessionDao, SettingsDao, ...
    repository/       VocabularyRepository, LearningRepository, ReviewRepository, ...
    io/               FileReaders (xlsx, csv, json, txt, sqlite), BackupFileIo
    seed/             SeedImporter
  ui/
    screens/          Home, ReviewSetup, Flashcard, Quiz, Library, AddEditWord, ...
    components/       CommonCards, Chips, StatsCharts, Dialogs
    viewmodel/        MainViewModel, ReviewViewModel, LibraryViewModel, ...
    theme/            YadinTheme, ThemePalettes (Gemini), Type, Shape
    nav/              Screen, Navigation State
```

## 3.4 ساختار مخزن و انتشار

اندروید در android-reference، وب در web، سرویس‌های PHP در src و مهاجرت‌ها در database/migrations هستند. [روش ساخت و انتشار](#s18)

## 3.6 مدیریت چرخه حیات و تزریق وابستگی

مدیریت مخازن به صورت الگوهای تکین (Singleton) در سطح `YadinDatabase` و تزریق سازنده به ویومدل‌ها پیاده‌سازی شده است.
زمان از طریق متدهای کمکی و تاریخ محلی دستگاه محاسبه می‌شود و عملیات حساس دیتابیس درون تراکنش‌های اتمیک (`withTransaction`) اجرا می‌گردند.

---

## مسئولیت لایهٔ نمایش

  * `ReviewViewModel`: مدیریت نشست‌های آزمون و فلش‌کارت، ناوبری سوالات و ثبت اتمیک پاسخ‌ها
  * `LibraryViewModel`: مدیریت کتابخانه، فیلترها، عملیات CRUD واژگان و ورود گروهی
  * `StatisticsViewModel`: پایش آمار، درصد پیشرفت یادگیری، نمودارها و دستاوردها متناسب با جهت زبان
  * `SettingsViewModel`: تنظیمات کاربری، انتخاب تم و موتور تفکیک‌پذیر پشتیبان‌گیری و بازیابی
  * `MainViewModel`: هماهنگ‌کننده ریشه (Root Coordinator / Facade)

[فهرست فصل‌ها](#toc)

<a id="s4"></a>

# 4. داده‌های محلی اندروید

نسخهٔ طرح Room در [YadinDatabase.kt](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt) برابر **۱۹** است (در ویرایش‌های پیشین این سند: ۱۵ و ۱۸؛ مهاجرت‌های `MIGRATION_15_16`، `MIGRATION_16_17`، `MIGRATION_17_18` و `MIGRATION_18_19` برای `priorityStage`، ساختار دوزبانه/چندزبانه نسخه ۵ و ایزوله‌سازی `sync_outbox` بر اساس `userId` اضافه شده‌اند). جدول‌های زیر مدل پایه را توضیح می‌دهند. هنگام ارتقا این افزوده‌ها را در نظر بگیرید.

| گذار | تغییر |
| --- | --- |
| ۱۱ به ۱۲ | صف محلی sync_outbox و اطلاعات sync_metadata |
| ۱۲ به ۱۳ | زمان تغییر سختی در difficulty_states.updatedAt |
| ۱۳ به ۱۴ | نقش دستوری و منفی بودن، concept_relations و focus_concepts |
| ۱۴ به ۱۵ | دامنهٔ مالکیت concepts.scope، روز سهمیه و سطح دسترسی در review_history.quotaDay و entitlementTier |
| ۱۸ به ۱۹ | افزودن `userId` و اندیس‌های ایزوله‌سازی حساب کاربری به `sync_outbox` (`YadinMigration18To19.kt`) |

مهاجرت مخرب مجاز نیست. در ارتقا، شناسهٔ مفهوم، دو جهت یادگیری، تلاش‌ها و دادهٔ شخصی را حفظ کنید.

## 4.1 قراردادهای ذخیره‌سازی

۱. شناسه UUID به‌صورت متن 36 کاراکتری (حروف کوچک) ذخیره می‌شود.
۲. لحظه‌های زمانی (createdAt و مانند آن) به‌صورت عدد Long میلی‌ثانیه از 1970 UTC.
۳. روزها (nextReviewDay و lastReviewedDay و reviewedDay) به‌صورت Long: تعداد روز از 1970-01-01 به وقت محلی دستگاه (LocalDate.toEpochDay).
۴. enumها به‌صورت متن با نام enum ذخیره می‌شوند.
۵. Boolean به‌صورت 0 و 1.
۶. کلید خارجی‌ها با ON DELETE CASCADE.
۷. هیچ ستونی Nullable نیست مگر در جدول زیر صریحاً نوشته شده باشد.

## 4.2 enumها

```kotlin
enum class Stage { DAILY, WEEKLY, MONTHLY, LEARNED }
enum class VocabularyDifficulty { EASY, MEDIUM, HARD, VERY_HARD }
enum class QuizLevel { EASY, MEDIUM, HARD }          // مبتدی، متوسط، حرفه‌ای
enum class Direction { NORMAL, REVERSE }
enum class ReviewType { DAILY, WEEKLY, MONTHLY, LEARNED, RANDOM }
enum class ReviewMode { FLASHCARD, QUIZ }
enum class EntryType { WORD, PHRASE, SENTENCE, IDIOM, COLLOCATION, STRUCTURE }
enum class DuplicatePolicy { SKIP, MERGE, REPLACE, KEEP_SEPARATE }
enum class BackupType { VOCABULARY, PROGRESS, FULL }
enum class RestoreMode { MERGE, REPLACE }
enum class ImportReviewStatus { PENDING, APPROVED, REJECTED }
enum class ImportReviewReason { LOW_CONFIDENCE, CONFLICT, ORPHAN_SOURCE, ORPHAN_TRANSLATION, UNKNOWN_FORMAT, NOTE_TOO_LONG, TOO_MANY_TRANSLATIONS, INVALID_ROW }
```

مفهوم جهت و مسیر زبانی:
در جفت `es` به `fa`، جهت `NORMAL` معادل مسیر `(promptLanguage = es, targetLanguage = fa)` است (سؤال اسپانیایی، جواب فارسی) و جهت `REVERSE` معادل مسیر `(promptLanguage = fa, targetLanguage = es)` است (سؤال فارسی، جواب اسپانیایی).
در قرارداد جدید چندزبانه ([`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit))، کلید وضعیت کارت روی `(user_id, prompt_entry_id, target_language)` و `(promptLanguage, targetLanguage)` تکیه دارد و `NORMAL`/`REVERSE` صرفاً در لایه سازگاری جفت `es`/`fa` استفاده می‌شوند. هر زبان سؤال (`es` و `fa`) پروفایل آموزشی مستقل خود (`priority_stage`, `default_difficulty`, دسته‌ها و فراداده‌ها) را دارد.

## 4.3 جدول‌ها

### concepts

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| entryType | TEXT | EntryType |
| active | INTEGER | پیش‌فرض 1 |
| createdAt | INTEGER | |
| updatedAt | INTEGER | |

ایندکس: (active).

### contents

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| conceptId | TEXT | کلید خارجی به concepts |
| languageCode | TEXT | مثلاً es یا fa |
| text | TEXT | متن اصلی دست‌نخورده (فقط trim) |
| canonicalKey | TEXT | بخش 5.2 |
| note | TEXT | Nullable. حداکثر 500 کاراکتر |
| pronunciation | TEXT | Nullable. فعلاً فقط ذخیره می‌شود |
| translationIndex | INTEGER | شروع از 0 و پشت‌سرهم |

یکتا: (conceptId، languageCode، translationIndex).
ایندکس: (languageCode، canonicalKey).

قواعد:
۱. برای هر مفهوم و هر زبان، حداقل یک محتوا (برای زبان‌هایی که مفهوم دارد).
۲. زبان مبدأ جفت فعال: دقیقاً یک محتوا با translationIndex برابر 0.
۳. زبان مقصد: بین 1 تا 10 محتوا. هر محتوا یک معنی جدا.
۴. یادداشت (note) فقط روی محتوای زبان مبدأ، با translationIndex 0 ذخیره می‌شود.
۵. در جفت‌های دیگر هم زبانی که «یک متن» دارد زبان مبدأ آن جفت است.

### categories

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| name | TEXT | یکتا |
| sortOrder | INTEGER | ترتیب نمایش |
| isDefault | INTEGER | 1 برای ده دسته رسمی |

### concept_categories

کلید اصلی: (conceptId، categoryId). هر دو کلید خارجی. ایندکس (categoryId، conceptId).
یک مفهوم می‌تواند 0 یا چند دسته داشته باشد.

### tags و concept_tags (منسوخ و حذف‌شده طبق دستور کارفرما — ISS-98 / ISS-119)

> **نکته معماری (نسخه دیتابیس ۳):** طبق دستور صریح کارفرما، سیستم برچسب‌گذاری (Tag) و آیتم‌های بازبینی به‌طور کامل از معماری و پایگاه داده حذف گردید. جداول `tags`، `concept_tags` و `import_review_items` از طریق میگریشن `MIGRATION_2_3` پاکسازی شده و دسته‌بندی واژگان صرفاً از طریق جدول استاندارد `categories` انجام می‌پذیرد.

### learning_states

برای هر مفهوم دقیقاً دو ردیف: یکی NORMAL و یکی REVERSE.

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| conceptId | TEXT | کلید خارجی |
| direction | TEXT | Direction |
| stage | TEXT | Stage |
| nextReviewDay | INTEGER | Nullable. برای LEARNED همیشه null و برای بقیه همیشه غیر null |
| lastReviewedDay | INTEGER | Nullable. null یعنی هنوز مرور نشده |
| createdAt | INTEGER | |
| updatedAt | INTEGER | |

یکتا: (conceptId، direction).
ایندکس: (direction، stage، nextReviewDay).

### difficulty_states

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| conceptId | TEXT | کلید خارجی |
| direction | TEXT | |
| current | TEXT | VocabularyDifficulty |
| consecutiveCorrect | INTEGER | بزرگ‌تر یا مساوی 0 |
| consecutiveWrong | INTEGER | بزرگ‌تر یا مساوی 0 |
| hasReachedVeryHard | INTEGER | پس از 1 شدن هرگز 0 نمی‌شود |

یکتا: (conceptId، direction).
ناوردا: consecutiveCorrect و consecutiveWrong هرگز هم‌زمان بزرگ‌تر از 0 نیستند.

### review_sessions

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| startedAt | INTEGER | |
| endedAt | INTEGER | Nullable |
| reviewType | TEXT | ReviewType (DAILY, WEEKLY, MONTHLY, LEARNED, RANDOM) |
| mode | TEXT | ReviewMode (FLASHCARD, QUIZ) — حالت ثابت جلسه |
| direction | TEXT | NORMAL, REVERSE |
| quizLevel | TEXT | Nullable. فقط وقتی mode برابر QUIZ |
| status | TEXT | ACTIVE, COMPLETED, ABANDONED (مدیریت پایداری و بازگشت پس از مرگ فرآیند) |
| currentPosition | INTEGER | اندیس موقعیت کارت فعلی در صف |
| totalItems | INTEGER | تعداد کل کارت‌های انتخاب‌شده برای جلسه |

### review_session_items

جدول پایداری صف جلسه مرور برای جلوگیری از ازدست‌رفتن صف هنگام Process Death:

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| sessionId | TEXT | کلید خارجی به review_sessions |
| position | INTEGER | موقعیت ترتیبی کارت در صف جلسه |
| conceptId | TEXT | کلید خارجی به concepts |
| direction | TEXT | NORMAL, REVERSE |
| state | TEXT | PENDING, ANSWERED, SKIPPED |

یکتا: (sessionId, position).

### review_history

فقط درج. هیچ به‌روزرسانی یا حذفی (جز حذف زنجیره‌ای هنگام حذف دائمی مفهوم).

| ستون | نوع | قید |
|------|-----|-----|
| id | TEXT | کلید اصلی |
| sessionId | TEXT | کلید خارجی |
| reviewAttemptId | TEXT | |
| conceptId | TEXT | کلید خارجی |
| direction | TEXT | |
| reviewedAt | INTEGER | |
| reviewedDay | INTEGER | روز محلی |
| isCorrect | INTEGER | |
| reviewType | TEXT | |
| mode | TEXT | ReviewMode اصلی جلسه (FLASHCARD, QUIZ) |
| attemptMode | TEXT | FLASHCARD, QUIZ (در صورت Fallback در آزمون، روی تلاش ثبت می‌شود بدون تغییر mode جلسه) |
| stageBefore | TEXT | |
| quizLevel | TEXT | Nullable |
| optionsJson | TEXT | Nullable. آرایه جیسون چهار گزینه به همان ترتیب نمایش |
| selectedIndex | INTEGER | Nullable. اندیس انتخاب کاربر |
| correctIndex | INTEGER | Nullable |

یکتا: (sessionId، reviewAttemptId).
ایندکس: (conceptId، direction، reviewedAt) و (reviewedDay).

### settings

key (کلید اصلی)، value (متن)، updatedAt.

### achievements

achievementId (کلید اصلی)، unlockedAt. ردیف فقط برای دستاوردهای باز شده وجود دارد.

### import_review_items

| ستون | نوع |
|------|-----|
| id | TEXT (کلید اصلی) |
| sessionTag | TEXT (شناسه عملیات ورود) |
| sourceText | TEXT |
| translationsText | TEXT (Nullable، ترجمه‌ها با « / » جدا) |
| note | TEXT (Nullable) |
| categoryNames | TEXT (Nullable، با « | » جدا) |
| entryType | TEXT (Nullable) |
| confidence | REAL |
| reason | TEXT |
| status | TEXT (PENDING, APPROVED, REJECTED) |
| lineNumber | INTEGER (Nullable) |
| rawText | TEXT |
| policy | TEXT (DuplicatePolicy موقع ورود) |
| targetConceptId | TEXT (Nullable — شناسه مفهوم انتخابی کاربر برای ادغام دستی در حالت تضاد CONFLICT) |
| createdAt | INTEGER |

### languages و language_pairs

languages: code (کلید اصلی)، name، active.
language_pairs: (sourceLanguageCode، targetLanguageCode) کلید اصلی، active.

داده اولیه:

| code | name |
|------|------|
| es | Español |
| fa | فارسی |
| en | English |

جفت اولیه: es به fa با active برابر 1.
جفت فعال در تنظیمات با کلید activePair به‌صورت متن es-fa ذخیره می‌شود.

## 4.4 ایجاد کارت‌ها

هر بار که مفهومی ساخته می‌شود (دستی، ورود، بانک اولیه، بازیابی بدون وضعیت) باید دقیقاً این‌ها ساخته شود:

۱. ردیف‌های `learning_states` با `stage` برابر `DAILY`، `nextReviewDay` برابر امروز و `lastReviewedDay` برابر `null`.
۲. ردیف‌های `difficulty_states`: برای جهت `NORMAL` پیش‌فرض اسپانیایی (از بذر یا انتخاب کاربر) و برای کارت‌های مستقل فارسی (`fa` در جهت `REVERSE`) مقدار سطح پایه مستقلاً توسط `PersianDifficultyClassifier` (بر پایه بسامد، هم‌نوشتاری، فعل مرکب، اصطلاح و سبک نگارشی و بدون وابستگی به کلمات اسپانیایی) محاسبه و ثبت می‌شود؛ تمام شمارنده‌ها `0` و `hasReachedVeryHard = (current == VERY_HARD)`.

اگر مفهومی ردیف کارت ندارد، تابع «اطمینان از وجود وضعیت‌ها» (EnsureStates، بخش 6.20) باید بسازد. هرگز هنگام ثبت پاسخ ساخته نمی‌شود؛ نبودن وضعیت در آن لحظه خطای `DATA_INTEGRITY_ERROR` است.

## 4.5 ناوردای‌های داده

۱. هر مفهوم فعال دقیقاً دو ردیف learning_states و دو ردیف difficulty_states دارد.
۲. stage برابر LEARNED اگر و فقط اگر nextReviewDay برابر null.
۳. شمارنده‌ها منفی نیستند.
۴. کارت‌های مفهوم غیرفعال در هیچ صف، آزمون و آماری شمرده نمی‌شوند.
۵. review_history اضافه‌شونده است.
۶. یکتایی (sessionId، reviewAttemptId).
۷. هر Content شماره ترجمه پشت‌سرهم 0 تا n-1 دارد.

---

[فهرست فصل‌ها](#toc)

<a id="s5"></a>

# 5. قراردادهای عمومی

## 5.1 زمان و روز

```kotlin
fun today(clock: Clock): Long = LocalDate.now(clock.zone...).toEpochDay()
// دقیق‌تر:
fun dayOf(instant: Instant, zone: ZoneId): Long =
    instant.atZone(zone).toLocalDate().toEpochDay()
```

قواعد:
۱. امروز همیشه با dayOf(clock.now(), clock.zone) محاسبه می‌شود.
۲. «فردا» یعنی امروز + 1 (روز بعد، از ابتدای همان روز).
۳. «7 روز بعد» یعنی امروز + 7 و «30 روز بعد» یعنی امروز + 30.
۴. ساعت و دقیقه هیچ نقشی در سررسید ندارد. کارتی که سررسیدش امروز است از ساعت 00:00 امروز موعد است.
۵. در یک اجرای الگوریتم، مقدار «امروز» یک بار گرفته می‌شود و تغییر نمی‌کند.
۶. اگر ساعت یا منطقه زمانی دستگاه عوض شود، فقط محاسبه «امروز» عوض می‌شود. داده ذخیره‌شده دست نمی‌خورد.
۷. اگر کاربر ساعت را عقب ببرد و کارت «امروز مرور شده» محسوب شود (lastReviewedDay برابر امروز)، قفل هم‌روز اعمال می‌شود. اگر lastReviewedDay بزرگ‌تر از امروز باشد (ساعت عقب رفته)، کارت مرور نمی‌شود تا امروز به آن روز برسد. این رفتار قصد شده است.

## 5.2 تمیزکاری و کلید یکتای متن

تابع cleanText(s): برای متن‌های واردشده (ورود، دستی، بانک اولیه) به‌کار می‌رود.

```text
1. NFC
2. حذف همه U+200B در کل متن
3. حذف از ابتدا و انتها هر نویسه‌ای که یا فاصله (isWhitespace) باشد یا در این مجموعه:
   * _ ~ ` # | \ ^ = + < > • · ● ▪ ■ ◦ U+200B U+200C U+200D U+200E U+200F U+2060 U+FEFF
4. تبدیل tab به یک فاصله
5. تبدیل چند فاصله پشت‌سرهم به یک فاصله
```

نکته: U+200C (نیم‌فاصله فارسی) داخل کلمه حفظ می‌شود و فقط در ابتدا و انتها حذف می‌شود.
علائم داخل متن مثل پرانتز، نقطه، ¿ و ¡ و لهجه‌ها (á é í ó ú ñ ü) حفظ می‌شوند.

```kotlin
fun canonicalKey(text: String): String =
    java.text.Normalizer.normalize(text.trim(), java.text.Normalizer.Form.NFC)
        .replace(Regex("\\s+"), " ")
        .lowercase(java.util.Locale.ROOT)
```

متن ذخیره‌شده (text) پس از cleanText است. canonicalKey از text ساخته می‌شود.
یکسان‌سازی حروف عربی و فارسی (ی و ي، ک و ك) انجام نمی‌شود (تصمیم D18).

## 5.3 جداکننده ترجمه‌ها و تفکیک هوشمند

در نسخه ۱.۱۲.۰ الگوریتم تفکیک ترجمه‌ها (`TextUtilities.splitTranslations`) جهت پیشگیری از شکستن عبارات توضیحی مرکب (مانند «روی کسی/چیزی حساب کردن») بهینه‌سازی شد:

۱. **تفکیک اولیه بر اساس جداکننده‌های قطعی:**
   ابتدا متن بر اساس کاما (`،` یا `,`)، سمی‌کولن (`؛` یا `;`) و خطوط جدید (`\n`) شکسته می‌شود.

۲. **مدیریت هوشمند اسلش (`/`):**
   - اسلش‌های دارای فاصله در دو طرف (` / `) یا اسلش‌هایی که دو واژه کاملاً مجزا را جدا کرده‌اند شکسته می‌شوند.
   - اسلش‌های تعبیه‌شده درون عبارات بدون فاصله (مانند «کسی/چیزی»، «او/آن»، «او/ایشان») به عنوان بخشی از ساختار معنایی عبارت حفظ می‌شوند و کلمه تکه‌تکه نمی‌شود (تصمیم D45 و ISS-19).

۳. **پاک‌سازی و حذف تکراری‌ها:**
   هر تکه حاصل `cleanText` می‌شود، تکه‌های خالی حذف می‌شوند، و تکه‌های با `canonicalKey` تکراری فقط یک‌بار (اولین مورد) حفظ می‌گردند.

## 5.4 نمایش چند ترجمه

وقتی چند ترجمه باید در یک گزینه یا یک خط نمایش داده شوند:

```text
displayText = ترجمه‌ها به ترتیب translationIndex، بدون تکرار (با canonicalKey)، با جداکننده « / »
```

## 5.5 اعتبارسنجی ورودی

| مورد | قاعده |
|------|-------|
| متن مبدأ | بعد از cleanText خالی نباشد. حداکثر 200 کاراکتر |
| هر ترجمه | خالی نباشد. حداکثر 200 کاراکتر |
| تعداد ترجمه | بین 1 و 10 |
| یادداشت | اختیاری. حداکثر 500 کاراکتر |
| دسته | اختیاری. هر نام دسته غیرخالی |
| زبان مبدأ و مقصد | متفاوت و غیرخالی |

پیام خطا به فارسی و کوتاه نمایش داده می‌شود.

## 5.6 خطاها و مدل Result

لایه domain از استثنا فقط برای خطاهای برنامه‌نویسی (DATA_INTEGRITY_ERROR و ...) استفاده می‌کند.
خطاهای قابل‌انتظار (اعتبارسنجی، تکراری، فایل خراب) به‌صورت نتیجه صریح (sealed class) برمی‌گردند و UI پیام فارسی نشان می‌دهد.
هیچ استثنای مدیریت‌نشده‌ای نباید برنامه را ببندد؛ ViewModelها کل عملیات را در try/catch می‌گیرند و پیام «خطای غیرمنتظره، دوباره تلاش کنید» نشان می‌دهند و جزئیات را در Log می‌نویسند.

---

[فهرست فصل‌ها](#toc)

<a id="s6"></a>

# 6. الگوریتم‌ها

هر الگوریتم مستقل است. الگوریتم‌ها فقط از طریق ورودی و خروجی تعریف‌شده با هم ارتباط دارند.
همه الگوریتم‌های محض (۶.۳، ۶.۴، ۶.۷ و ...) توابع کاتلین خالص در ماژول domain هستند و تست واحد دارند.

فهرست:

| شماره | الگوریتم |
|-------|----------|
| 6.1 | روز و ساعت (Clock) |
| 6.2 | انتقال مرحله یادگیری (LearningTransition) |
| 6.3 | محاسبه سختی کلمه (DifficultyCalculation) |
| 6.4 | ثبت پاسخ مرور (SubmitReviewAnswer) |
| 6.5 | انتخاب صف مرور (SelectReviewQueue) و شمارش |
| 6.6 | ساخت سؤال آزمون (QuizGeneration) |
| 6.7 | ساخت مفهوم و افزودن دستی واژه |
| 6.8 | ویرایش، حذف نرم و فعال‌سازی مجدد |
| 6.9 | پارسر متن واژگان (VocabularyParser) |
| 6.10 | خواننده‌های فایل (CSV، JSON، XLSX، SQLite) |
| 6.11 | یافتن مفهوم برای مدخل واردشده (ResolveConcept) و اجرای ورود |
| 6.12 | بانک اولیه (Seed) |
| 6.13 | پشتیبان‌گیری (Backup) |
| 6.14 | بازیابی (Restore) |
| 6.15 | آمار (Statistics) |
| 6.16 | رگبار (Streak) |
| 6.17 | دستاوردها (Achievements) |
| 6.18 | درصد پیشرفت |
| 6.19 | بروزرسانی و مهاجرت داده (Refresh) |
| 6.20 | اعتبارسنجی یکپارچگی داده (Integrity) |
| 6.21 | تلفظ (TTS) |

---

## انتخاب موتور

* **الگوریتم مدرن FSRS (پیش‌فرض - `FsrsAlgorithm.kt`):** زمان‌بندی پیشرفته بر پایه مدل سه‌مؤلفه‌ای حافظه **DSR (Difficulty, Stability, Retrievability)** و منحنی فراموشی توانی، همراه با قابلیت تنظیم **نرخ هدف ماندگاری حافظه (Desired Retention: ۸۵٪، ۹۰٪ پیش‌فرض، ۹۵٪)** و تضمین یکنواختی فواصل (`again <= hard <= good < easy`) در محاسبه و پیش‌نمایش.
* **الگوریتم SM-2 (`Sm2Algorithm.kt`):** محاسبه فاصله مرور بر اساس ضریب آسانی پویا (`EF >= 1.3`) و تعداد تکرارهای موفق متوالی همراه با حفظ پیوستگی وضعیت هنگام تغییر الگوریتم (`resolveEffectiveState`).
* **تفکیک پویای فیلترهای منبع کلمات در صفحه مرور بر اساس الگوریتم تنظیمات (`ReviewSetupScreen` & `SmartPracticeFilter`):** نمایش ۳ فیلتر **«کل کلمات»**، **«تمرین‌شده‌ها»** و **«تمرین‌نشده‌ها»** زمانی که در تنظیمات الگوریتم هوشمند `FSRS` یا `SM-2` انتخاب شده است، و نمایش ۵ فیلتر **«روزانه»، «هفتگی»، «ماهانه»، «تصادفی» و «یادگرفته»** زمانی که در تنظیمات الگوریتم `یادین` انتخاب شده است.
* **۴ دکمه کیفیت پاسخ در حالت SM-2 و FSRS:** نمایش ۴ درجه کیفیت پاسخ (**فراموش کردم، سخت، خوب، عالی**) به همراه پیش‌نمایش دقیق فاصله مرور بعدی در پشت فلش‌کارت.

## 6.1 روز و ساعت

رابط Clock (بخش 3.6) تنها منبع زمان است.

```kotlin
class DayMath(private val clock: Clock) {
    fun today(): Long = clock.now().atZone(clock.zone).toLocalDate().toEpochDay()
    fun dayOf(instant: java.time.Instant): Long =
        instant.atZone(clock.zone).toLocalDate().toEpochDay()
}
```

در تست‌ها یک FakeClock با زمان و منطقه ثابت تزریق می‌شود.

---

## 6.2 لایتنر · انتقال مرحله یادگیری (LearningTransition)

### هدف

فقط تعیین مرحله جدید و روز مرور بعدی بعد از یک پاسخ.
این الگوریتم به سختی کلمه، سطح آزمون و شمارنده‌های سختی هیچ وابستگی ندارد.

### ورودی

```kotlin
data class TransitionInput(
    val stage: Stage,
    val isCorrect: Boolean,
    val today: Long
)
```

### خروجی

```kotlin
data class TransitionResult(
    val newStage: Stage,
    val nextReviewDay: Long?   // null فقط برای LEARNED
)
```

### قواعد

```text
پاسخ غلط (در هر مرحله‌ای اعم از DAILY، WEEKLY، MONTHLY یا LEARNED):
    newStage = DAILY
    nextReviewDay = today + 1

پاسخ درست:
    stage = DAILY   -> newStage = WEEKLY,  nextReviewDay = today + 7
    stage = WEEKLY  -> newStage = MONTHLY, nextReviewDay = today + 30
    stage = MONTHLY -> newStage = LEARNED, nextReviewDay = null
    stage = LEARNED -> newStage = LEARNED, nextReviewDay = null
```

### نکته‌ها

۱. در هر مرحله فقط یک پاسخ درست برای رفتن به مرحله بعد لازم است.
۲. پاسخ غلط در هر مرحله‌ای (بدون استثنا) همیشه کارت را به DAILY بازمی‌گرداند و تاریخ مرور بعدی را به فردا (today + 1) منتقل می‌کند؛ کلمه هرگز در همان روز دوباره تکرار نمی‌شود.
۳. واژه در مرحله LEARNED با پاسخ درست در همان مرحله می‌ماند، اما با پاسخ غلط در مرور یادگرفته‌ها به مرحله DAILY بازمی‌گردد و فردا سررسید می‌شود (تصمیم D07 به‌روزشده).
۴. هیچ شمارنده یا پرچم شکست مسیر وجود ندارد.

### شبه‌کد

```kotlin
fun learningTransition(i: TransitionInput): TransitionResult {
    if (!i.isCorrect) return TransitionResult(Stage.DAILY, i.today + 1)
    return when (i.stage) {
        Stage.DAILY   -> TransitionResult(Stage.WEEKLY, i.today + 7)
        Stage.WEEKLY  -> TransitionResult(Stage.MONTHLY, i.today + 30)
        Stage.MONTHLY -> TransitionResult(Stage.LEARNED, null)
        Stage.LEARNED -> TransitionResult(Stage.LEARNED, null)
    }
}
```

### قانون سررسید

کارت غیر LEARNED سررسید است اگر nextReviewDay غیر null باشد و کوچک‌تر یا مساوی امروز.

---

## 6.3 محاسبه سختی کلمه (DifficultyCalculation)

### ورودی

```kotlin
data class DifficultyInput(
    val current: VocabularyDifficulty,
    val consecutiveCorrect: Int,
    val consecutiveWrong: Int,
    val hasReachedVeryHard: Boolean,
    val isCorrect: Boolean,
    val threshold: Int              // پیش‌فرض 2، بازه 1 تا 5
)
```

### خروجی

```kotlin
data class DifficultyOutput(
    val current: VocabularyDifficulty,
    val consecutiveCorrect: Int,
    val consecutiveWrong: Int,
    val hasReachedVeryHard: Boolean
)
```

### قواعد

آستانه ابتدا به بازه 1 تا 5 محدود می‌شود: t = threshold coerceIn 1..5.

پاسخ درست:

```text
consecutiveWrong = 0
n = consecutiveCorrect + 1
اگر n >= t:
    current = یک پله آسان‌تر
    consecutiveCorrect = 0
وگرنه:
    consecutiveCorrect = n
```

پاسخ غلط:

```text
consecutiveCorrect = 0
n = consecutiveWrong + 1
اگر n >= t:
    current = یک پله سخت‌تر
    consecutiveWrong = 0
وگرنه:
    consecutiveWrong = n
```

یک پله آسان‌تر:

```text
VERY_HARD به HARD
HARD به MEDIUM
MEDIUM به EASY
EASY به EASY
```

یک پله سخت‌تر:

```text
EASY به MEDIUM
MEDIUM به HARD
HARD به VERY_HARD
VERY_HARD به VERY_HARD
```

پرچم تاریخی:

```text
hasReachedVeryHard = hasReachedVeryHard OR (current جدید == VERY_HARD)
```

هرگز دوباره 0 نمی‌شود.

### نکته‌ها

۱. هر تغییر پله هر دو شمارنده را صفر می‌کند (در شاخه‌ها بالا انجام می‌شود: شمارنده طرف مقابل همان لحظه صفر شده است و شمارنده همین طرف هنگام تغییر پله صفر می‌شود).
۲. آستانه سختی فقط اینجا استفاده می‌شود و هرگز در انتقال مرحله استفاده نمی‌شود.
۳. اگر آستانه کم شود و شمارنده ذخیره‌شده از آن بیشتر باشد، چون مقایسه با n >= t است، در پاسخ بعدی پله عوض می‌شود.
۴. نوع پاسخ (فلش‌کارت یا آزمون) تفاوتی ندارد.
۵. سختی هر جهت جداست؛ پاسخ در جهت NORMAL فقط سختی NORMAL را تغییر می‌دهد.

### مثال با آستانه 3

| حالت اولیه | پاسخ‌ها | نتیجه |
|------------|---------|-------|
| EASY، شمارنده‌ها 0 | غلط، غلط، غلط | MEDIUM، شمارنده‌ها 0 |
| MEDIUM | درست، درست، درست | EASY |
| HARD، شمارنده درست 2 | غلط | HARD، شمارنده غلط 1 و درست 0 |
| EASY | درست، درست، درست | EASY (کف) |
| VERY_HARD | غلط ×3 | VERY_HARD (سقف) |

---

## 6.4 ثبت پاسخ مرور (SubmitReviewAnswer)

### ورودی

```kotlin
data class SubmitAnswerRequest(
    val conceptId: String,
    val direction: Direction,
    val sessionId: String,
    val reviewAttemptId: String,
    val reviewType: ReviewType,
    val mode: ReviewMode,
    val isCorrect: Boolean,
    val quizLevel: QuizLevel?,
    val optionsJson: String?,
    val selectedIndex: Int?,
    val correctIndex: Int?,
    val reviewedAt: java.time.Instant
)
```

### خروجی

```kotlin
data class SubmitAnswerResult(
    val learning: LearningState,
    val difficulty: DifficultyState,
    val transition: TransitionResult
)
```

### مراحل (همه در یک تراکنش)

```text
BEGIN TRANSACTION
 1. today = dayOf(reviewedAt)
 2. learning = learning_states(conceptId, direction)
    اگر نبود: خطای DATA_INTEGRITY_ERROR
 3. difficulty = difficulty_states(conceptId, direction)
    اگر نبود: خطای DATA_INTEGRITY_ERROR
 4. مفهوم باید active باشد وگرنه خطای CONCEPT_INACTIVE
 5. اگر review_history برای (sessionId، reviewAttemptId) وجود دارد:
    خطای DUPLICATE_ATTEMPT (هیچ تغییری ایجاد نمی‌شود)
 6. قفل هم‌روز: اگر learning.lastReviewedDay == today: خطای ALREADY_REVIEWED_TODAY
 7. اگر reviewType != LEARNED:
       باید learning.stage != LEARNED و learning.nextReviewDay <= today
       وگرنه خطای NOT_DUE
    اگر reviewType == LEARNED:
       باید learning.stage == LEARNED وگرنه خطای NOT_LEARNED
 8. transition = learningTransition(learning.stage, isCorrect, today)
 9. threshold = settings.difficultyThreshold (پیش‌فرض 2)
10. newDifficulty = difficultyCalculation(difficulty, isCorrect, threshold)
11. learning را به‌روز کن:
       stage = transition.newStage
       nextReviewDay = transition.nextReviewDay
       lastReviewedDay = today
       updatedAt = reviewedAt
12. difficulty را با newDifficulty جایگزین کن
13. یک ردیف review_history بساز (stageBefore = learning.stage قبل از مرحله 11)
COMMIT
```

هر استثنا یعنی ROLLBACK کامل.

### نکته‌ها

۱. بعد از ثبت موفق، جلسه مرور آمار خودش را از نتیجه می‌گیرد؛ دوباره خواندن از دیتابیس لازم نیست.
۲. در مرور یادگرفته‌ها (LEARNED) در صورت پاسخ درست مرحله در LEARNED باقی می‌ماند، اما با پاسخ غلط مرحله به DAILY بازمی‌گردد (جهت مرور از فردا). در هر دو حالت سختی به‌روز شده، تاریخچه ثبت می‌شود و قفل هم‌روز اعمال می‌گردد.
۳. بعد از هر ثبت موفق، دستاوردها بررسی می‌شوند (بخش 6.17) و رگبار از تاریخچه محاسبه می‌شود.

---

## 6.5 انتخاب صف مرور (SelectReviewQueue)

صف دائمی در دیتابیس وجود ندارد. هر بار از وضعیت واقعی و با منبع واحد شرط‌های SQL (`LearningEligibilityQueryBuilder` در اندروید و `buildReviewSession` در وب) محاسبه می‌شود.

### ورودی

```kotlin
data class ReviewFilters(
    val reviewType: ReviewType = ReviewType.DAILY,
    val mode: ReviewMode = ReviewMode.FLASHCARD,
    val direction: CardDirection = CardDirection.NORMAL,
    val quizLevel: QuizLevel? = null,
    val difficulties: Set<VocabularyDifficulty> = emptySet(), // خالی یا همگی یعنی همه
    val categoryIds: Set<String> = emptySet(),                // خالی یعنی همه
    val entryTypes: Set<EntryType> = emptySet(),              // خالی یعنی همه (PHRASE/IDIOM با COLLOCATION/STRUCTURE بسط می‌یابد)
    val maxCards: Int = 20,                                   // پیش‌فرض ۲۰ کارت
    val algorithm: SpacedRepetitionAlgorithm = SpacedRepetitionAlgorithm.YADIN,
    val fsrsDesiredRetention: Double = FsrsAlgorithm.DEFAULT_DESIRED_RETENTION,
    val practiceFilter: SmartPracticeFilter = SmartPracticeFilter.ALL, // ALL | PRACTICED | UNPRACTICED
    val onlyFocused: Boolean = false,
    val freePracticeFocus: Boolean = false,                   // تمرین آزاد مخزن مهم‌ها بدون قفل زمان‌بندی
    val grammarRoles: Set<GrammarRole> = emptySet(),
    val onlyNegatives: Boolean = false,
    val relatedReview: Boolean = false                        // اولویت با مرور کلمات مرتبط در فلش‌کارت
)
```

### مجموعه کاندید بر اساس نوع مرور

تمام شرط‌ها روی مفاهیم فعال (`concepts.active = 1`) و ردیف‌های `learning_states` با `direction` برابر جهت ورودی اعمال می‌شوند:

```text
اگر freePracticeFocus = true (با onlyFocused = true):
    تنها شرط زمانی/مرحله‌ای: EXISTS (conceptId در focus_concepts با isFocused = 1)
    (بدون قفل هم‌روز و بدون شرط nextReviewDay)

در غیر این صورت (با قفل هم‌روز: lastReviewedDay IS NULL OR lastReviewedDay != today):
    DAILY   : stage = DAILY   AND (nextReviewDay IS NULL OR nextReviewDay <= today)
    WEEKLY  : stage = WEEKLY  AND (nextReviewDay IS NULL OR nextReviewDay <= today)
    MONTHLY : stage = MONTHLY AND (nextReviewDay IS NULL OR nextReviewDay <= today)
    RANDOM  : stage != LEARNED AND (nextReviewDay IS NULL OR nextReviewDay <= today)
    LEARNED : stage = LEARNED AND ((nextReviewDay IS NULL AND sm2Repetitions = 0 AND fsrsReps = 0)
                                    OR (nextReviewDay IS NOT NULL AND nextReviewDay <= today))
    SM2 / FSRS : (
        (stage != LEARNED AND (nextReviewDay IS NULL OR nextReviewDay <= today)) OR
        (stage = LEARNED AND (sm2Repetitions > 0 OR fsrsReps > 0) AND nextReviewDay IS NOT NULL AND nextReviewDay <= today)
    ) به همراه فیلتر practiceFilter:
        ALL         : بدون قید اضافه
        PRACTICED   : lastReviewedDay IS NOT NULL
        UNPRACTICED : lastReviewedDay IS NULL
```

### شرط‌های مشترک (همه با AND)

```text
۱. مفهوم active = 1 باشد و هم برای مبدأ و هم برای مقصد جفت فعال محتوای غیرخالی داشته باشد.
۲. اگر onlyFocused = true: مفهوم در focus_concepts با isFocused = 1 باشد.
۳. اگر difficulties زیرمجموعه‌ای غیرتهی و کوچکتر از کل سطوح باشد: COALESCE(ds.current, 'EASY') در مجموعه باشد.
۴. اگر categoryIds خالی نیست: categoryId مستقیم مفهوم یا جدول concept_categories یکی از آن دسته‌ها را داشته باشد.
۵. اگر entryTypes خالی نیست: entryType در مجموعه بسط‌یافته باشد.
۶. اگر grammarRoles خالی نیست: grammarRole در مجموعه باشد؛ و اگر onlyNegatives = true: isNegative = 1 باشد.
۷. کنترل دسترسی اشتراک پایه (!isFullAccess): مفاهیم personal، قبلاً تمرین‌شده، یا global در مراحل 1..maxNewPublicStage (پیش‌فرض ۳) مجازند.
```

### ترتیب، تقسیم اولویت ۷۰/۳۰ و برش

۱. **مرحلهٔ کاربر (`userStage`):** برابر `min(20, max(1, totalUnlockedMedals + 1))` با شمارش همهٔ ۵ شاخهٔ دستاورد (شامل مداومت، مجموع ۲۰ مدال).
۲. **منبع مرحله (`priority_stage` / `priorityStage`):** به‌صورت داده‌محور از ستون قابل‌تهی `concepts` خوانده می‌شود (مهاجرت `019_priority_stage_column.sql` و `MIGRATION_15_16` در Room نسخه ۱۶). اگر مدخل عمومی فاقد مقدار باشد، طبقه‌بند پویا (`StageClassifier` / `stageClassifier.js`) به‌عنوان جایگزین عمل می‌کند. مدخل‌های شخصی (`scope = 'personal'`) همیشه مقدار `NULL` در دیتابیس دارند و هنگام انتخاب در سطح `userStage` قرار می‌گیرند.
۳. **حالت خودکار بدون فیلتر کاربر (`DAILY`، `RANDOM`، `FSRS`، `SM2`):**
   - حدود **۷۰٪** سهم اولویت برای کارت‌های `stage <= userStage` (ابتدا سررسیدها به ترتیب مرحله و قدیمی‌ترین معوقه `nextReviewDay`، سپس تازه‌ها).
   - حدود **۳۰٪** سهم بالاتر برای کارت‌های تمرین‌شدهٔ سررسیدشده با `stage > userStage`.
   - هنگام انباشت سررسیدها، سهم کارت‌های تازه کوچک می‌شود اما در صورت وجود کارت تازهٔ مجاز **هرگز صفر نمی‌شود** (`MIN_FRESH_ON_BACKLOG = 1`).
   - کارت‌های تازهٔ `stage > userStage` فقط پس از تمام شدن تازه‌های `1..userStage` و از **مرحلهٔ پیوستهٔ بعدی** وارد صف می‌شوند.
   - اگر ظرفیتی باقی بماند، به ترتیب از سررسید اولویت → تازهٔ اولویت → سررسید بالاتر → تازهٔ پیوستهٔ بعدی پر می‌شود تا کاربر دست‌خالی نماند.
۴. **فیلترهای فعال کاربر و حالت‌های `WEEKLY` / `MONTHLY` / `LEARNED`:** فیلترها در دیتابیس اعمال می‌شوند، سقف `userStage` برداشته می‌شود و ترتیب مرحله‌صعودی و قدیمی‌ترین معوقه حفظ می‌گردد.
۵. **اولویت سه‌باکتی جهت مقابل (`es -> fa` و `fa -> es` مطابق [`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit)):** در هر دو جهت و بدون وابستگی مرحله `fa` به مرحله `es`، پیش از برش `maxCards` سه باکت بدون هم‌پوشانی ساخته می‌شود: (۱) **مرورهای ضروری سررسیدشدهٔ مسیر جاری** طبق سیاست فعال، (۲) **همه نامزدهای مجاز باقی‌مانده که در مسیر مقابل دست‌کم یک پاسخ واقعی ثبت‌شده (صحیح یا غلط) روی مدخل مرتبط از طریق پیوند فعال و مجاز دارند** (یکتاشده بر پایه `prompt_entry_id` و بدون سهم درصدی ثابت)، (۳) **سایر نامزدهای مجاز مسیر جاری** طبق الگوریتم معمول و نسبت `۷۰/۳۰`. این اولویت صرفاً هنگام خواندن اعمال می‌شود و هرگز تسلط، سررسید، جعبه یا سختی را در جهت مقابل تغییر نمی‌دهد. *(قواعد پیشین ۳لایه وابسته به `NORMAL` روی صف `es` در جهت `REVERSE` جایگزین شده‌اند.)*
۶. **مرور مرتبط (`relatedReview = true` در `FLASHCARD`):** واژگان مرتبط مجاز با حداکثر `+2` مرحله تلرانس (`relStage <= anchorStage + 2`) می‌توانند تا سقف `maxCards` بلافاصله پس از لنگر قرار گیرند.
۷. **کنترل دسترسی پایه:** سقف `maxNewPublicStage = 3` و سهمیهٔ روزانه مشترک حساب (غیرقابل آزادشدن مجدد با تعویض مسیر) برای حساب‌های پایه بدون تغییر پابرجاست.

هر مفهوم فقط یک‌بار در یک جلسه می‌آید و برش نهایی حداکثر به اندازهٔ `maxCards` (پیش‌فرض ۲۰) است.

### خروجی و ناوردا

- خروجی، شیء `ReviewSession` به همراه فهرست یکتای `ReviewSessionItem` (با حالت `PENDING`) است؛ اگر کاندیدی نباشد جلسهٔ خالی در دیتابیس ذخیره نمی‌شود (`totalItems = 0`).
- محاسبهٔ کاندیدها فقط خواندنی است (به‌جز بستن نشست‌های نیمه‌کاره قبلی با `abandonOrphanActiveSessions` هنگام شروع جلسهٔ جدید).

### شمارش (منبع واحد حقیقت)

شمارنده‌های صفحه خانه (`getDueCountFlow`، `getPracticedDueCountFlow`، `getDueCountByStageFlow`، `getLearnedAvailableCountFlow`) و تنظیم مرور (`evaluateCandidateAvailability` و `countFilteredCandidates`) همگی در اندروید از یک سازندهٔ مشترک SQL (`LearningEligibilityQueryBuilder`) استفاده می‌کنند تا هرگز میان عدد نمایش‌داده‌شده و صف واقعی تفاوتی ایجاد نشود.

### کارایی

۱. فیلتر تاریخ، مرحله، تیِر جهت مقابل و فیلترهای مشترک با `@RawQuery` مستقیماً در SQLite اجرا می‌شوند.
۲. برای جلوگیری از عبور از سقف متغیرهای SQLite (`999`) در شرط `:pilotIds IN (...)`، شناسه‌های مراحل بزرگ با دستهٔ حداکثر ۲۵۰تایی (`chunked(250)`) پرس‌وجو می‌شوند.

---

## 6.6 ساخت سؤال آزمون (QuizGeneration)

### اصل

این الگوریتم فقط سؤال را می‌سازد و هیچ‌چیز را ذخیره نمی‌کند.
سطح آزمون فقط روش انتخاب گزینه‌های غلط را تعیین می‌کند و به سختی کلمه وابسته نیست (تصمیم D24).

### ورودی

```kotlin
data class QuizRequest(
    val conceptId: String,
    val direction: Direction,
    val activePair: LanguagePair,
    val level: QuizLevel,                      // EASY مبتدی، MEDIUM متوسط، HARD حرفه‌ای
    val usedDistractorKeys: Set<String>        // کلید یکتای گزینه‌های غلط قبلاً دیده‌شده در همین جلسه
)
```

### خروجی

```kotlin
sealed interface QuizResult {
    data class Question(
        val promptText: String,
        val options: List<String>,        // دقیقاً 4 مورد، ترتیب تصادفی
        val correctIndex: Int,
        val distractorKeys: Set<String>
    ) : QuizResult
    data object FlashcardFallback : QuizResult
}
```

### مراحل

```text
۱. سمت سؤال و سمت جواب:
     NORMAL : سؤال = زبان مبدأ، جواب = زبان مقصد
     REVERSE: سؤال = زبان مقصد، جواب = زبان مبدأ
   promptText = displayText محتوای سمت سؤال (بخش 5.4)
   correctText = displayText محتوای سمت جواب (همه معنی‌ها با ویرگول فارسی در یک گزینه در هر دو جهت NORMAL و REVERSE، بخش 5.4)
   اگر هر کدام خالی بود: FlashcardFallback

۲. کاندیدها = همه مفاهیم فعال به‌جز مفهوم هدف که در زبان جواب حداقل یک محتوا دارند.
   برای هر کاندید displayText و مجموعه canonicalKeyهای آن ساخته می‌شود.

۳. حذف کاندیدهای نامعتبر:
   الف. displayText نرمال‌شده برابر correctText نرمال‌شده
   ب. اشتراک canonicalKeyها با canonicalKeyهای پاسخ صحیح غیرتهی
   ج. displayText نرمال‌شده تکراری بین کاندیدها (فقط اولی می‌ماند)
   نرمال‌سازی مقایسه: NFC و trim و تبدیل فاصله‌های چندتایی به یکی و حروف کوچک (همان canonicalKey)

۴. ترجیح گزینه‌های «تازه»:
   fresh = کاندیدهایی که distractorKey آنها در usedDistractorKeys نیست
   اگر |fresh| >= 3: مجموعه = fresh وگرنه مجموعه = همه کاندیدها

۵. اگر |مجموعه| < 3: FlashcardFallback

۶. انتخاب بر اساس سطح (بخش زیر)

۷. options = shuffle([correctText] + سه گزینه غلط)

۸. بررسی نهایی: چهار گزینه، نرمال‌شده‌ها دو به دو متفاوت، دقیقاً یکی برابر پاسخ صحیح.
   اگر نقض شد: FlashcardFallback
```

distractorKey هر کاندید = canonicalKey ترکیبی displayText آن (displayText نرمال‌شده).

### محاسبه شباهت و «اشتباه‌گرفتنی بودن»

برای هر کاندید در مقایسه با پاسخ صحیح (displayText ها):

```text
tokenSim  = |tokens(a) ∩ tokens(b)| / |tokens(a) ∪ tokens(b)|
            tokens = نرمال‌شده را روی هر نویسه غیر حرف و غیر رقم می‌شکنیم و تکه‌های خالی را حذف می‌کنیم
            اگر هر دو مجموعه خالی: 1.0 ، اگر فقط یکی خالی: 0.0
bigramSim = |bigrams(a) ∩ bigrams(b)| / |bigrams(a) ∪ bigrams(b)|
            bigrams = همه زیررشته‌های دونویسه‌ای متن نرمال‌شده؛ اگر طول <= 2: خود متن یک عضو است
levSim    = 1 - (فاصله لوِنشتاین / بیشینه طول دو متن)    ؛ اگر برابر: 1.0 ؛ اگر یکی خالی: 0.0

lexicalSimilarity = clamp01( 0.45 * tokenSim + 0.35 * levSim + 0.20 * bigramSim )

categoryShare = 1 اگر دو مفهوم حداقل یک دسته مشترک دارند وگرنه 0
typeMatch     = 1 اگر entryType دو مفهوم برابر است وگرنه 0

confusability = clamp01( 0.55 * lexicalSimilarity + 0.25 * categoryShare + 0.20 * typeMatch )
```

### انتخاب سه گزینه غلط برای هر سطح

```text
سطح EASY (مبتدی):
   tierPreferred = کاندیدهایی با categoryShare=0 و typeMatch=0
   tierFallback  = کاندیدهایی با categoryShare=0
   مرتب‌سازی: confusability صعودی
   انتخاب: سه عضو «میانه» لیست مرتب‌شده

سطح MEDIUM (متوسط):
   tierPreferred = کاندیدهایی با categoryShare=1 و typeMatch=0
   tierFallback  = کاندیدهایی با categoryShare=1
   مرتب‌سازی: confusability صعودی
   انتخاب: سه عضو «میانه» لیست مرتب‌شده

سطح HARD (حرفه‌ای):
   tierPreferred = کاندیدهایی با categoryShare=1 و typeMatch=1
   tierFallback  = کاندیدهایی با categoryShare=1
   مرتب‌سازی: confusability نزولی
   انتخاب: سه عضو «اول» لیست مرتب‌شده

انتخاب لایه:
   اگر |tierPreferred| >= 3 از آن
   وگرنه اگر |tierFallback| >= 3 از آن
   وگرنه از کل مجموعه (گام 4)

سه عضو میانه: اگر لیست مرتب n عضو دارد، start = (n - 3) / 2 (تقسیم صحیح) و اعضای start تا start+2.
تساوی confusability: ترتیب الفبایی displayText نرمال‌شده.
```

### کارایی (الزامی)

۱. شباهت فقط برای کاندیدهای لایه منتخب محاسبه می‌شود، نه همه 6000.
۲. اگر لایه منتخب بیش از 300 عضو دارد، قبل از محاسبه شباهت، 300 عضو تصادفی (shuffle سپس take) انتخاب می‌شود.
۳. شباهت‌ها همه‌جفت‌ها از پیش محاسبه نمی‌شوند (این کار در نسخه 6.83 فلش‌لرن صفحه را قفل کرد).
۴. فهرست مفاهیم و محتوای زبان جواب یک‌بار در حافظه ساخته و نگه داشته می‌شود و فقط هنگام تغییر داده (افزودن، ورود، حذف، بازیابی) باطل و بازسازی می‌شود. ساختن آن باید از ترد اصلی بیرون باشد.
۵. محاسبه فاصله لوِنشتاین با دو آرایه (حافظه O(n)).
۶. واکشی کارت‌های نشست و متادیتای آزمون با کوئری‌های دسته‌ای (`chunked(300)`) و نمونه‌گیری شاخص‌محور بدون `ORDER BY RANDOM()` روی جدول `contents` انجام می‌شود؛ استخر انحرافی یک‌بار پیش‌دسته‌بندی شده و `quizTokens` در `PrecomputedSemantic` پیش‌محاسبه می‌شود تا در جلسات ۱۰۰ سؤالی از شافل‌های مکرر و تکرار Regex جلوگیری شود و هنگام ساخت جلسه وضعیت انتظار (`isStartingSession`) در رابط کاربری نمایش داده شود.

### تعریف لایه‌ها در جمع‌بندی

سطح آزمون فقط تعیین می‌کند گزینه‌های غلط چقدر شبیه پاسخ باشند:
مبتدی: کم‌شباهت و معمولاً از دسته‌ای دیگر.
متوسط: هم‌دسته ولی نوع متفاوت و شباهت متوسط.
حرفه‌ای: هم‌دسته و هم‌نوع و بیشترین شباهت.

---

## 6.7 ساخت مفهوم و افزودن دستی واژه

### CreateConcept (داخلی)

ورودی: متن مبدأ، فهرست ترجمه‌ها، یادداشت، فهرست نام دسته‌ها، نوع ورودی، جفت زبانی.

```text
BEGIN TRANSACTION
 1. اعتبارسنجی (بخش 5.5)
 2. concepts: درج با active = 1
 3. contents: یک محتوای مبدأ با translationIndex 0 و note
    و محتوای مقصد برای هر ترجمه با translationIndex از 0
 4. concept_categories: برای هر نام دسته، دسته را بیاب (با name) یا بساز؛ سپس پیوند بزن
 5. ساخت دو کارت (بخش 4.4)
COMMIT
```

هر شکست یعنی ROLLBACK. مفهوم ناقص هرگز باقی نمی‌ماند.

### AddWord (فرم افزودن تکی)

فرم: متن مبدأ (اجباری)، یک یا چند ترجمه (حداقل یکی)، نوع (پیش‌فرض WORD)، دسته (چندانتخابی)، یادداشت (اختیاری).

```text
۱. اعتبارسنجی
۲. matched = مفاهیم فعال با محتوای مبدأ (languageCode=زبان مبدأ، canonicalKey=کلید متن مبدأ)
۳. اگر matched خالی: CreateConcept
۴. اگر matched غیرخالی: مفهوم قدیمی‌تر (createdAt سپس id)
     - ترجمه‌های جدید = ترجمه‌هایی که canonicalKeyشان در مقصد آن مفهوم نیست
     - اگر ترجمه جدید نیست: پیام «این واژه با همین معنی‌ها قبلاً وجود دارد» و هیچ تغییری ندارد
     - وگرنه فقط ترجمه‌های جدید با translationIndex بعدی اضافه می‌شود (تصمیم D11)
     - دسته‌هایی که ندارد اضافه می‌شود (جایگزین نمی‌شود)
     - یادداشت: اگر مفهوم یادداشت ندارد و ورودی دارد، گذاشته می‌شود؛ وگرنه دست نمی‌خورد
```

نتیجه برای کاربر: «ساخته شد» یا «N ترجمه جدید به واژه موجود اضافه شد» یا «تکراری بود».

---

## 6.8 ویرایش، حذف نرم و فعال‌سازی مجدد

### ویرایش مفهوم

```text
BEGIN TRANSACTION
 1. اعتبارسنجی (5.5)
 2. اگر مفهوم دیگری با همان کلید مبدأ و حداقل یک ترجمه مشترک (canonicalKey) وجود دارد (فقط مفاهیم فعال):
       خطای تکراری «این واژه با همین ترجمه قبلاً وجود دارد»
 3. entryType و دسته‌ها به‌روز شوند (دسته‌ها با مجموعه جدید جایگزین می‌شوند)
 4. محتوای مبدأ به‌روز شود (متن، canonicalKey، note)
 5. ترجمه‌ها: فهرست جدید به ترتیب نوشته می‌شود:
       ردیف i با translationIndex = i ، ردیف‌های اضافی قدیمی حذف می‌شوند
 6. updatedAt به‌روز شود
COMMIT
```

ویرایش هرگز کارت‌ها (مرحله، سختی، تاریخچه) را تغییر نمی‌دهد یا حذف نمی‌کند.

### حذف نرم

```text
active = 0 ؛ updatedAt = اکنون
```

۱. کارت‌ها و تاریخچه حفظ می‌شوند.
۲. مفهوم غیرفعال در صف مرور، آزمون (هم به‌عنوان سؤال و هم گزینه غلط)، آمار، دستاوردها و رگبار نیست.
   (رگبار از تاریخچه می‌آید؛ بخش 6.16 می‌گوید فقط ردیف‌های مفاهیم فعال شمرده شود.)
۳. در کتابخانه با فیلتر «غیرفعال‌ها» دیده می‌شود با نشان خاکستری و دکمه «فعال‌سازی».
۴. هنگام حذف، پنجره تایید نمایش داده می‌شود.

### فعال‌سازی مجدد

اگر مفهوم دیگری فعال با همان کلید مبدأ و ترجمه مشترک وجود دارد، خطای تکراری. وگرنه active = 1.

### حذف دائمی

فقط دکمه «پاک‌سازی غیرفعال‌ها» در تنظیمات، با تایید. تمام مفاهیم غیرفعال و داده وابسته (cascade) حذف می‌شوند. پاکسازی خودکار وجود ندارد (D31).

---

## 6.9 پارسر متن واژگان (VocabularyParser)

پارسر محض است (بدون وابستگی به دیتابیس یا فریم‌ورک اندروید) و در لایه `domain` قرار دارد.
هدف سیستم این است که متن‌های نامنظم و ترکیبی ورودی (متن چسبانده‌شده از کلیپ‌بورد یا فایل‌های متنی) را دریافت کرده و بدون نیاز به اینترنت و بدون هوش مصنوعی (کاملاً Deterministic، آفلاین و مبتنی بر قوانین زبانی قطعی)، واژگان، ترجمه‌ها، یادداشت‌ها، نکات گرامری، اجزای تفکیک‌شده و تنوع‌های زبانی را استخراج کند.

```kotlin
data class ParsedEntry(
    val sourceText: String,
    val translations: List<String>,       // پس از شکستن با جداکننده بخش 5.3
    val note: String?,
    val grammarNotes: String?,            // نکات اختصاصی گرامری
    val categoryNames: List<String>,      // از متن ساده خالی؛ از فایل‌های ساخت‌یافته پر می‌شود
    val entryType: EntryType,             // WORD, PHRASE, SENTENCE, IDIOM, COLLOCATION, STRUCTURE
    val confidence: Double,               // 0.0 تا 1.0 (95%+ عالی، 80%+ خوب/خودکار، 65%+ قابل قبول، <50% نیازمند بررسی)
    val lineNumber: Int,
    val rawLines: List<String>,
    val evidence: List<String>,           // دلایل انتساب اعتماد و ساختار (مانند numbered, spanishDetected)
    val variants: List<VocabularyVariantEntry> = emptyList(),
    val breakdowns: List<VocabularyBreakdownEntry> = emptyList(),
    val relations: List<VocabularyRelationEntry> = emptyList(),
    val possibleCorrection: String? = null // پیشنهاد اصلاح املا بدون دستکاری در منبع اصلی
)

data class VocabularyVariantEntry(
    val sourceText: String,
    val translationText: String?,
    val variantType: VariantType          // MASCULINE, FEMININE, ALTERNATIVE
)

data class VocabularyBreakdownEntry(
    val sourcePart: String,
    val translationPart: String,
    val orderIndex: Int
)

data class VocabularyRelationEntry(
    val relatedSourceText: String,
    val relationType: RelationType,       // USED_IN, INFLECTED_FORM, SYNONYM, ANTONYM, CONTRAST, EXAMPLE_OF, RELATED_TO, DERIVED_FROM
    val confidence: Double
)

data class ParseWarning(
    val type: ParseWarningType,
    val lineNumber: Int,
    val rawText: String,
    val message: String
)

enum class ParseWarningType {
    ORPHAN_SOURCE,
    ORPHAN_TRANSLATION,
    ORPHAN_LINE,
    UNKNOWN_FORMAT,
    NOTE_TOO_LONG,
    TOO_MANY_TRANSLATIONS,
    POSSIBLE_TYPO,
    CONFLICT
}

data class ParseResult(val entries: List<ParsedEntry>, val warnings: List<ParseWarning>)
```

---

### خط لوله کامل پارسر (Parser Pipeline)

پارسر نباید بر اساس یک Regex غول‌پیکر، شکننده و غیرقابل نگهداری ساخته شود. ساختار خط لوله یک ماشین حالت چندمرحله‌ای جریان‌محور ($O(n)$ نسبت به تعداد خطوط) است:

```text
┌────────────────────────────────────────────────────────┐
│                      RAW IMPORT                        │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              1. NORMALIZATION (NFC, Whitespace)        │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              2. LANGUAGE & SCRIPT DETECTOR             │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              3. LINE CLASSIFIER (10 Types)             │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              4. ENTRY STATE MACHINE                    │
│   (Entry Boundary / Translation Pairing / Breakdowns)  │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              5. ENTRY VALIDATOR & CONFIDENCE           │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│              6. DUPLICATE & RELATIONSHIP ENGINE        │
└───────────────────────────┬────────────────────────────┘
                            ↓
┌────────────────────────────────────────────────────────┐
│                  OUTPUT (ParseResult)                  │
└────────────────────────────────────────────────────────┘
```

---

### اصول، وظایف و قواعد بنیادین پارسر (Parser Core Principles & Pipeline)

پارسر وظیفه دارد چرخه پنج‌گانه زیر را به صورت قطعی اجرا کند:  
**Detect → Separate → Classify → Relate → Preserve**

> [!IMPORTANT]  
> **اصل عدم دستکاری و زیباسازی متون**: پارسر نباید متن را «زیباتر» یا از خودش «اصلاح» کند. متن ورودی با همان شکل و ساختار اصلی محفوظ می‌ماند.

#### ورودی‌های مورد انتظار
پارسر باید بتواند با متن‌های ورودی فارسی، انگلیسی و اسپانیایی (متن‌های ساده، فایل‌های متنی و محتوای کلیپ‌بورد) رفتار کاملاً قابل پیش‌بینی داشته باشد.

#### قواعد ۱۰‌گانه کلیدی
1. **شماره‌گذاری فقط سیگنال است (Numbering is Signal Only)**: وجود شماره در ابتدای خط صرفاً یک نشانه برای شروع احتمالی مدخل است و پرش در شماره‌ها (Gaps) به معنی مفقودی داده نیست.
2. **اجزای تفکیک‌شده پیش‌فرض Entry نیستند**: خطوط `Breakdown` به عنوان واژه یا مدخل مستقل در دیتابیس ذخیره نمی‌شوند.
3. **عدم استقلال یادداشت‌ها**: خطوط `Note` و `Grammar Note` هرگز به عنوان مدخل مستقل در نظر گرفته نمی‌شوند.
4. **حفظ کامل لهجه‌های اسپانیایی (Accent Preservation)**: حروف دارای اعراب و لهجه (مانند `á, é, í, ó, ú, ü, ñ`) و علائم `¿ ¡` به هیچ عنوان حذف یا ساده‌سازی نمی‌شوند.
5. **حفظ پرانتزها بدون تحلیل اولیه**: پرانتزها و محتوای داخل آن‌ها بدون ارزیابی معنایی حذف نمی‌شوند.
6. **عدم اصلاح خودکار متن اصلی**: متن مبدأ هرگز به صورت خودکار اصلاح املایی نمی‌شود.
7. **عدم حذف تکراری‌ها بدون سیاست (No Policy-less Deduplication)**: حذف موارد تکراری صرفاً تابع سیاست مشخص برنامه (مانند `MERGE` یا `REPLACE`) است.
8. **قابلیت ردیابی به متن اصلی (Traceability)**: اطلاعات استخراج‌شده و شماره خطوط باید کاملاً به متن ورودی اولیه قابل ردیابی باشند.
9. **عدم تولید حقیقت فرضی (No Generated Truth)**: پارسر نباید اطلاعاتی را که در متن ورودی وجود ندارد به عنوان حقیقت تولید یا حدس بزند.
10. **حفظ کامل متن جهت نمایش کاربر**: هرگونه تغییر یا یکسان‌سازی (مانند نگاشت ارقام برای تشخیص شماره‌گذاری) صرفاً داخلی بوده و متن اصلی کاربر بدون تغییر ذخیره و نمایش داده می‌شود.

---

### قواعد تکمیلی ورود واژگان

این قواعد برگرفته از معماری استاندارد پردازش متن FlashLearn/Yadin و رفع باگ‌های ثبت‌شده در ممیزی هستند:

1. **اصل عدم تغییر متن اصلی (Preserve Original Text)**: پارسر هرگز متن اصلی را برای «زیباسازی» یا «اصلاح غلط املایی» تغییر نمی‌دهد. به عنوان مثال، اگر ورودی حاوی `lo melhor` باشد، متن مبدأ دقیقاً `lo melhor` ذخیره می‌شود و هرگز به صورت خودکار به `lo mejor` تبدیل نمی‌شود. در صورت نیاز، اصلاح پیشنهادی در `possibleCorrection` ذخیره می‌شود.
2. **حفظ کاراکترهای باارزش و لهجه‌های اسپانیایی**: لهجه‌های اسپانیایی (`á é í ó ú ü ñ`) و علائم تعجبی و سؤالی معکوس (`¿ ¡`)، پرانتزها و سه نقطه (`...`) کاملاً حفظ می‌شوند. حذف لهجه‌ها مطلقاً ممنوع است؛ زیرا در زبان اسپانیایی معنا را تغییر می‌دهد (مثلاً `sí` یعنی بله و `si` یعنی اگر؛ `él` یعنی او و `el` یعنی حرف تعریف مذکر).
3. **قاعده سیگنال شماره‌گذاری و گپ‌ها (Numbering Signal & Valid Gaps)**: شماره‌گذاری فقط یک سیگنال قوی برای تشخیص شروع مدخل جدید است، نه الزام. اگر ورودی دارای پرش شماره باشد (مثلاً ردیف ۲۴، سپس ۲۹، سپس ۴۷)، این فاصله‌ها (Gaps) کاملاً معتبرند و نباید فرض شود که ردیف‌های ۲۵ تا ۲۸ مفقود شده‌اند. همچنین مدخل‌های فاقد شماره نیز کاملاً معتبر بوده و بدون خطا پذیرفته می‌شوند.
4. **تفکیک مدخل اصلی از اجزای تجزیه (Main Entry vs. Breakdown)**: اگر پس از یک مدخل اصلی، چند خط متوالی با ساختار `Spanish : Persian` بیایند (مانند `estoy seguro de que: مطمئنم که`، `todo: همه‌چیز`، `irá bien: خوب پیش خواهد رفت`)، این خطوط به عنوان **BREAKDOWN** شناخته شده و در فیلد `breakdowns` یا یادداشت مدخل اصلی ادغام می‌شوند.
5. **پیش‌فرض عدم ارتقای اجزای تجزیه (`promoteBreakdownToEntry = false`)**: اجزای تفکیک‌شده به صورت خودکار واژه مستقل در دیتابیس ایجاد نمی‌کنند تا از شلوغی بانک واژگان جلوگیری شود.
6. **محصور بودن یادداشت‌ها (Notes Containment Rule)**: هنگامی که پارسر در وضعیت خواندن `NOTE`، `GRAMMAR_NOTE`، یا `COMMENT` است، هیچ کلمه یا عبارتی که در متن توضیحات ذکر شده (مثلاً: «این فعل از ir مشتق شده است») نباید به عنوان یک Concept مستقل وارد واژگان شود.
7. **تفکیک یادداشت پرانتزی از پرانتزهای ترجمه (Parenthetical Notes vs. Qualifiers)**:
   - پرانتزهای توضیحی در انتهای خط ترجمه مانند `la esperanza امید (در شماره ۹ استفاده شد)` به صورت خودکار تفکیک می‌شوند: متن مبدأ `la esperanza`، ترجمه `امید`، و متن داخل پرانتز به یادداشت (`note`) منتقل می‌شود.
   - اما پرانتزهای ساختاری ترجمه مانند `(مذکر)` و `(مؤنث)` جزء اطلاعات معنی بوده و هرگز حذف نمی‌شوند.
8. **تنوع‌های جنسیتی و نگارشی (Gender & Spelling Variants)**: عباراتی مانند `el científico; la científica` نباید به دو Concept نامرتبط و مستقل تبدیل شوند، بلکه به عنوان صورت‌های متنوع همان مفهوم با ترجمه‌های متناظر (`دانشمند (مذکر) / دانشمند (مؤنث)`) نگهداری می‌شوند. جداکننده‌های مجاز برای تنوع‌ها شامل `;`، `/` و کلمه `یا` هستند.
9. **جلوگیری از دور ریختن داده (No Data Loss / Orphan Logging)**: هر خطی که به دلیلی جفت نشود، با شماره خط و متن خام در `warnings` ثبت شده و به جدول `import_review_items` ارسال می‌شود (`ORPHAN_SOURCE` یا `ORPHAN_TRANSLATION`).
10. **کارایی بالا و بهینه‌سازی الگوریتم‌ها**: تمامی عبارات منظم (Regex) به صورت متغیرهای استاتیک و پیش‌کامپایل‌شده در سطح فایل تعریف می‌شوند. ساخت الگو درون حلقه خطوط یا مقایسه‌گرها اکیداً ممنوع است (رفع کامل باگ ب-۱۱ ممیزی).
11. **حل خطای نشانگرهای متنی (رفع باگ الف-۳ ممیزی)**: نشانگرهای متنی (مانند «مثال»، «توجه»، «نکته») هرگز نباید صرفاً با تطبیق ابتدای خط بدون دو‌نقطه عمل کنند، تا ترجمه‌های معتبری که با این کلمات شروع می‌شوند (مانند ترجمه فارسی واژه atención به «توجه») از بین نروند. نشانگر تنها در صورتی معتبر است که بلافاصله با علامت دو‌نقطه `:` همراه باشد یا کل خط دقیقاً برابر با نشانگر باشد.
12. **حالت‌های ماشین حالت پارسر**: شامل ۷ وضعیت `IDLE`, `READING_ENTRY`, `WAITING_FOR_TRANSLATION`, `READING_BREAKDOWN`, `READING_NOTE`, `READING_COMMENT`, `FINALIZING_ENTRY`.
13. **سیستم امتیازدهی وزن‌دار جفت‌ها (Candidate Scoring)**: تطبیق چندخطی مبدأ و ترجمه با وزن‌های عددی دقیق ارزیابی می‌شود و در صورت کسب امتیاز $\ge 70$ به عنوان جفت معتبر پذیرفته می‌شود.
14. **سطوح اعتماد سه‌گانه**:
    - اعتماد $\ge 80\%$: ورود خودکار (Auto).
    - اعتماد $50\%$ تا $79\%$: ورود با هشدار یا بررسی (Review).
    - اعتماد $< 50\%$: نیازمند تایید دستی در صف بررسی (Needs Review).
15. **تشخیص خودکار نوع مدخل (`classifyEntry`)**:
    - ۱ کلمه $ightarrow$ `WORD`
    - ۲ تا ۵ کلمه $ightarrow$ `PHRASE`
    - ۶ کلمه یا بیشتر $ightarrow$ `SENTENCE`
    - الگوهای ساختاری زبانی (مانند `a no ser que...`) $ightarrow$ `STRUCTURE`
    - اصطلاحات خاص $ightarrow$ `IDIOM` (در صورت مشخص بودن در فایل یا انتخاب کاربر).

---

### مرحله اول: نرمال‌سازی (Normalization)

قبل از اجرای هرگونه منطق پردازشی، متن ورودی به صورت استاندارد نرمال می‌شود:
۱. تمام پایان‌خط‌های ناهمگون و سیستم‌های عامل مختلف (`
` و ``) به `
` تبدیل می‌شوند.
۲. نویسه فاصله با پهنای صفر (Zero-Width Space یا `U+200B`) از تمام متن حذف می‌شود.
۳. نرمال‌سازی یونی‌کد به فرم استاندارد **NFC** (ترکیب نویسه‌های تفکیک‌شده اعراب با حروف پایه).
۴. تبدیل نویسه Tab به فاصله استاندارد.
۵. ادغام فاصله‌های متوالی (تبدیل فاصله‌های چندگانه به یک فاصله واحد).
۶. تبدیل ارقام فارسی و عربی (`۰-۹` و `٠-٩`) به ارقام استاندارد لاتین صرفاً برای ارزیابی الگوی شماره‌گذاری خطوط؛ اما متن اصلی جهت نمایش بدون تغییر نگهداری می‌شود.
۷. علائمی که از ابتدا و انتهای خطوط برای استخراج حذف می‌شوند:
   `• * - — _ ~ # | \ ^ = + < > » « ➜ →`
۸. علائم معنایی ساختاری که **نباید** حذف شوند:
   `¿ ? ¡ ! ... , . : ; ( )`

---

### مرحله دوم: الگوهای کامپایل‌شده در سطح فایل (Precompiled Regexes)

برای جلوگیری از افت کارایی روی دستگاه‌های موبایل ($O(n)$ به جای ایجاد الگوهای تکراری روی هزاران خط متن):

```kotlin
// الگوهای ثابت و پیش‌کامپایل‌شده در سطح فایل (File-level constants)
private val REGEX_SEPARATOR = Regex("^[-—_=*•]{3,}$")
private val REGEX_NUMBERED = Regex("^\s*[0-9۰-۹٠-٩]+\s*(?:[.)-]|:|[-—])\s*")
private val REGEX_DASH_SPLIT = Regex("\s+[-—]\s+")
private val REGEX_STRIP_DECORATIONS = Regex("^[-—*•#»«➜→\s]+")
private val REGEX_PARENTHETICAL_NOTE = Regex("^(.*?)\s*[(（]([^)）]{4,})[)）]\s*$")
private val REGEX_EXAMPLE_MARKER = Regex("^(example|examples|note|notes|usage|ejemplo|ejemplos|nota|uso)\s+[^:]{1,60}:", RegexOption.IGNORE_CASE)
private val WHITESPACE_COLLAPSE = Regex("\s+")
```

توابع ارزیابی کمکی:
- `isSeparator(line)`: تطبیق کامل خط با `REGEX_SEPARATOR`.
- `isNumbered(line)`: بررسی آغاز خط با الگوی عددی `REGEX_NUMBERED`.
- `stripNumbering(line)`: حذف پیشوند شماره‌گذاری و سپس پاک‌سازی نویسه‌های تزئینی ابتدای خط با `REGEX_STRIP_DECORATIONS`.
- `hasLatin(line)`: بررسی وجود کاراکترهای اسکریپت لاتین (`Character.UnicodeScript.LATIN`).
- `hasPersian(line)`: بررسی وجود کاراکترهای بازه الفبای عربی/فارسی (`\u0600..\u06FF`, `\u0750..\u077F`, `\u08A0..\u08FF`).
- `detectScript(line)`:
  - اگر هم دارای لاتین و هم فارسی باشد: `MIXED`
  - اگر فقط لاتین: `LATIN` (کاندید زبان اسپانیایی/مبدأ)
  - اگر فقط فارسی: `PERSIAN` (کاندید زبان فارسی/ترجمه)
  - سایر موارد: `UNKNOWN`

تابع شکستن جفت درون‌خطی (`splitPair(line)`):
1. اگر خط شامل علامت پیکان `→` یا `➜` باشد، در اولین وقوع به بخش چپ (مبدأ) و راست (ترجمه) شکسته می‌شود.
2. در غیر این صورت، با خط تیره احاطه‌شده توسط فاصله (`REGEX_DASH_SPLIT`) به دو بخش شکسته می‌شود.
3. در غیر این صورت، با اولین علامت دو‌نقطه `:` شکسته می‌شود مشروط بر آنکه بخش چپ دارای حروف لاتین و بخش راست دارای حروف فارسی باشد.

---

### مرحله سوم: فرهنگ نشانگرها (Markers Dictionary) و رفع خطای کلیدواژه‌ها

جهت رفع باگ الف-۳ ممیزی: **نشانگرها فقط زمانی شناسایی می‌شوند که به دو‌نقطه ختم شوند یا کل خط معادل نشانگر باشد**. تطبیق روی متن کوچک‌شده (`lowercase(Locale.ROOT)`) یک بار در ابتدای ارزیابی خط محاسبه می‌شود:

| رده نشانگر | کلیدواژه‌های معتبر (فارسی، اسپانیایی، انگلیسی) |
|------------|------------------------------------------------|
| **NOTE** | `نکته:` ، `توضیحات:` ، `احتمال اشتباه:` ، `توجه:` ، `مثال:` ، `Note:` ، `Notes:` ، `Usage:` ، `Ejemplo:` ، `Ejemplos:` ، `Nota:` ، `Uso:` |
| **GRAMMAR_NOTE** | `نکته گرامری:` ، `نکته گرامری` ، `Grammar:` ، `Grammar Note:` ، `Grammatical Note:` ، `Nota gramatical:` |
| **BREAKDOWN** | `تجزیه:` ، `تجزیه` ، `Breakdown:` ، `Breakdown` |
| **DERIVATIVE** | `مشتق شده از:` ، `مشتق شده از` ، `Derived from:` ، `Derived from` |
| **VARIANT** | `حالت دیگر:` ، `حالت دیگر` ، `Variant:` ، `Variants:` |
| **RELATION** | `مرتبط:` ، `مرتبط` ، `Related:` ، `Related` ، `Synonym:` ، `Antonym:` |

---

### مرحله چهارم: طبقه‌بندی خطوط (Line Classification)

هر خط بر اساس قواعد زیر به یکی از دسته‌های رسمی طبقه‌بندی می‌شود:
۱. اگر خط با `#` یا `//` شروع شود $\rightarrow$ `COMMENT` (صرف‌نظر و نادیده گرفته می‌شود).
۲. اگر خط منطبق بر `isSeparator` باشد $\rightarrow$ `SEPARATOR` (پایان‌دهنده مدخل جاری).
۳. اگر خط صرفاً از ارقام تشکیل شده باشد $\rightarrow$ `NUMBER` (نادیده گرفته می‌شود).
۴. تطبیق با نشانگرهای رسمی $\rightarrow$ بر حسب نوع: `BREAKDOWN`, `DERIVATIVE`, `VARIANT`, `RELATION`, `GRAMMAR_NOTE`, `NOTE`.
۵. جفت درون‌خطی موفق (`splitPair` با چپ لاتین و راست فارسی) $\rightarrow$ `ENTRY_HEADER`.
۶. اسکریپت فارسی خالص بدون لاتین $\rightarrow$ `TRANSLATION`.
۷. وجود حروف لاتین بدون فارسی $\rightarrow$ `ENTRY_HEADER`.
۸. متن ترکیبی (`MIXED`) با ساختار تفکیک‌ناپذیر $\rightarrow$ `UNKNOWN`.

#### نمونه‌های عملی طبقه‌بندی خطوط:
- **`ENTRY_HEADER`** (واژه یا عبارت مبدأ):  
  - `contar con`  
  - `estoy seguro de que todo irá bien`  
  - `no puedes hacer una tortilla sin romper huevos`  
- **`TRANSLATION`** (ترجمه فارسی متناظر):  
  - `دانشمند (مذکر)؛ دانشمند (مؤنث)`  
  - `روی کسی/چیزی حساب کردن`  
  - `مطمئنم که همه‌چیز خوب پیش می‌رود`  
- **`BREAKDOWN`** (اجزای تفکیک‌شده که پیش‌فرض Entry مستقل ایجاد نمی‌کنند):  
  - `estoy seguro de que: مطمئنم که`  
  - `todo: همه‌چیز`  
  - `irá bien: خوب پیش خواهد رفت`  


---

### مرحله پنجم: ماشین حالت پردازش مدخل‌ها (Entry State Machine)

ماشین حالت وظیفه دارد خطوط طبقه‌بندی‌شده را به مدخل‌های منسجم پیوند دهد:

```text
حالت‌های ماشین حالت:
- IDLE: وضعیت ابتدایی یا پس از بستن یک مدخل
- READING_ENTRY: دریافت خط اول یا خطوط ادامه مبدأ
- WAITING_FOR_TRANSLATION: مبدأ دریافت شده و منتظر خط یا خطوط ترجمه
- READING_BREAKDOWN: جمع‌آوری خطوط تفکیک و اجزای واژه
- READING_NOTE: جمع‌آوری نکات، گرامر یا روابط وابسته
- FINALIZING_ENTRY: بستن مدخل، اعتبارسنجی و اضافه به خروجی
```

#### سیستم امتیازدهی و جفت‌سازی کاندیدها (Candidate Scoring Formula)
برای متونی که ساختار چندخطی دارند و جفت درون‌خطی صریح ندارند، انطباق خطوط مجاور با این ضرایب محاسبه می‌شود:
- کاندید مبدأ اسپانیایی: $+30$ امتیاز
- کاندید ترجمه فارسی: $+30$ امتیاز
- قرارگیری در دو خط متوالی و مجاور: $+20$ امتیاز
- دارا بودن شماره‌گذاری مشترک در ابتدای خط: $+10$ امتیاز
- ساختار بصری و تورفتگی مشابه مدخل‌های قبل: $+10$ امتیاز
- وجود نشانگر نکته در خط: $-30$ امتیاز
- طول خط بیش از ۱۰۰ کاراکتر (احتمال پاراگراف توضیحی): $-40$ امتیاز
- **حد آستانه ساخت مدخل**: مجموع امتیاز $\ge 70$.

#### قواعد پردازش انواع خطوط:
- **ENTRY_HEADER**:
  - اگر مدخل جاری ترجمه نداشته باشد، خط جاری فاقد شماره باشد و خط بعدی فارسی باشد $\rightarrow$ به عنوان مدخل چندخطی به مبدأ اضافه می‌شود (`multilineSource`).
  - در غیر این صورت، مدخل قبلی نهایی‌سازی و ذخیره (`flush`) شده و مدخل جدیدی آغاز می‌گردد.
- **TRANSLATION**:
  - اگر مدخل جاری ترجمه نداشته باشد $\rightarrow$ به عنوان ترجمه اول ثبت می‌شود.
  - اگر مدخل جاری ترجمه داشته باشد $\rightarrow$ ترجمه جدید به لیست ترجمه‌ها اضافه می‌شود (یا با `" / "` ادغام می‌گردد).
  - اگر مدخل جاری وجود نداشته باشد و خط بعدی لاتین باشد $\rightarrow$ نگهداری موقت به عنوان `orphanTranslation` برای انطباق با خط بعد (الگوی فارسی قبل از اسپانیایی).
- **BREAKDOWN / DERIVATIVE / VARIANT / RELATION / GRAMMAR_NOTE / NOTE**:
  - به صورت داده‌های تفکیک‌شده به مدخل جاری ضمیمه می‌شوند.
- **UNKNOWN**:
  - اگر مدخل جاری در انتظار ترجمه است و خط شامل حروف لاتین باشد $\rightarrow$ ادامه مبدأ.
  - در غیر این صورت به عنوان یادداشت اضافه می‌شود یا هشدار `UNKNOWN_FORMAT` صادر می‌گردد.

#### تفکیک هوشمند پرانتزهای توضیحی (Parenthetical Note Extraction):
پس از استخراج ترجمه، الگوی `REGEX_PARENTHETICAL_NOTE` بررسی می‌شود:
- اگر متن داخل پرانتز حاوی کلیدواژه‌های یادداشت، ارجاع به شماره‌ها (مانند `در شماره ۹ استفاده شد`) یا توضیحات بلند باشد $\rightarrow$ پرانتز از متن ترجمه حذف شده و متن داخل آن به فیلد `note` منتقل می‌شود.
- اگر متن داخل پرانتز کوتاه و گرامری باشد (مانند `(مذکر)`، `(مؤنث)`، `(فعل)`، `(صفت)`) $\rightarrow$ در متن ترجمه باقی می‌ماند.

---

### مرحله ششم: اعتبارسنجی، درجه اعتماد و شواهد

#### درجه‌بندی سطح اعتماد (Confidence Scoring):
- **1.0 (بسیار مطمئن)**: جفت درون‌خطی با علامت فلش یا شماره‌گذاری به همراه ترجمه صریح.
- **0.95 (مطمئن)**: خطوط مجاور مبدأ و ترجمه بدون ابهام یا ترجمه قبل از مبدأ جفت‌شده.
- **0.80 (خوب / استاندارد)**: مدخل فاقد شماره با خطوط مجاور معتبر.
- **0.65 (قابل قبول)**: ساختارهای چندخطی با نمرات مرزی یا وجود ابهام جزئی.
- **زیر 0.50 (مشکوک)**: ارسال مستقیم به جدول `import_review_items` برای بررسی دستی توسط کاربر.

#### برچسب‌های شواهد (Evidence Flags):
شامل: `numbered`, `spanishDetected`, `adjacentPersianTranslation`, `inlineTranslationMarker`, `multilineSource`, `parentheticalNoteExtracted`, `genderVariantsDetected`, `noteMarkerAbsent`.

#### تعیین نوع مدخل (`classifyEntry`):
```text
تعداد کلمات مبدأ (با شکستن روی فاصله):
  ۱ کلمه           => WORD
  ۲ تا ۵ کلمه       => PHRASE
  ۶ کلمه یا بیشتر   => SENTENCE
```
(انواع `IDIOM`، `COLLOCATION` و `STRUCTURE` فقط در صورت انتخاب صریح کاربر یا فایل ساخت‌یافته اعمال می‌شوند).

---

### تست‌های مرجع الگوریتم پارسر (Test Cases)

۱. **مدخل ساده با چند ترجمه و فلش**:
   - ورودی: `1. manzana → سیب / سیب درختی`
   - خروجی: مبدأ: `manzana` | ترجمه‌ها: `["سیب", "سیب درختی"]` | نوع: `WORD` | اعتماد: `1.0` | شواهد: `[numbered, inlineTranslationMarker]`
۲. **مدخل چندخطی با نکته رسمی**:
   - ورودی:
     ```text
     hacer falta
     نیاز بودن
     نکته: فعل با مفعول غیرمستقیم
     ```
   - خروجی: مبدأ: `hacer falta` | ترجمه‌ها: `["نیاز بودن"]` | یادداشت: `فعل با مفعول غیرمستقیم` | نوع: `PHRASE` | اعتماد: `0.95`
۳. **مدخل چندخطی بدون شماره**:
   - ورودی:
     ```text
     no puedes hacer una tortilla
     sin romper huevos
     نمی‌توانی بدون شکستن تخم‌مرغ املت درست کنی
     ```
   - خروجی: مبدأ: `no puedes hacer una tortilla sin romper huevos` | نوع: `SENTENCE` | اعتماد: `0.85`
۴. **تفکیک یادداشت پرانتزی ارجاعی**:
   - ورودی: `la esperanza امید (در شماره ۹ استفاده شد)`
   - خروجی: مبدأ: `la esperanza` | ترجمه‌ها: `["امید"]` | یادداشت: `در شماره ۹ استفاده شد`
۵. **حفظ پرانتزهای جنسیتی و معنایی**:
   - ورودی: `el científico - دانشمند (مذکر) / دانشمند (مؤنث)`
   - خروجی: مبدأ: `el científico` | ترجمه‌ها: `["دانشمند (مذکر)", "دانشمند (مؤنث)"]` (پرانتزها دست‌نخورده می‌مانند).
۶. **ترجمه قبل از واژه اسپانیایی**:
   - ورودی:
     ```text
     دانشمند
     el científico
     ```
   - خروجی: مبدأ: `el científico` | ترجمه‌ها: `["دانشمند"]` | هشدار مفقودی رفع شده و جفت معتبر تشکیل می‌شود.
۷. **حفظ املای اصلی ورودی (عدم اصلاح خودکار)**:
   - ورودی: `lo melhor → بهترین`
   - خروجی: مبدأ دقیقاً `lo melhor` ثبت می‌شود و متن هرگز به `lo mejor` تغییر داده نمی‌شود.
۸. **پرش در شماره‌گذاری (Valid Gaps)**:
   - ورودی: ردیف‌های ۲۴، ۲۹ و ۴۷
   - خروجی: ۳ مدخل مستقل ساخته می‌شوند بدون هیچ پیام خطایی مبنی بر گم‌شدن ردیف‌های میانی.
۹. **تفکیک اجزای عبارت (Breakdown)**:
   - ورودی:
     ```text
     estoy seguro de que todo irá bien
     مطمئنم که همه‌چیز خوب پیش می‌رود
     estoy seguro de que: مطمئنم که
     todo: همه‌چیز
     irá bien: خوب پیش خواهد رفت
     ```
   - خروجی: یک مدخل اصلی ساخته می‌شود و سه خط بعدی به عنوان فیلد `breakdowns` ذخیره می‌گردند.
۱۰. **رد خطوط کامنت و تزئینی**:
    - ورودی: خطوطی که با `#` یا `//` یا خطوط جداکننده `---` شروع می‌شوند.
    - خروجی: کاملاً از چرخه ساخت واژه حذف می‌شوند.

---

## 6.10 خواننده‌های فایل (File Readers)

همه خواننده‌ها خروجی را به صورت لیستی از `ParsedEntry` همراه با هشدارها برمی‌گردانند. خواندن فایل‌ها همواره روی دیسپچر `Dispatchers.IO` و با امکان گزارش پیشرفت درصد به UI انجام می‌شود. حداکثر اندازه مجاز فایل ۲۰ مگابایت است.

### ۱. متن ساده (Text / Paste)
از فایل متنی یا کلیپ‌بورد؛ پشتیبانی کامل از رمزگذاری UTF-8 (با و بدون BOM)؛ پردازش توسط موتور پارسر بخش ۶.۹ انجام می‌شود.

### ۲. فایل‌های جداشده با نویسه (CSV / TSV)
۱. رمزگذاری UTF-8 (با و بدون BOM).
۲. تشخیص هوشمند جداکننده (Delimiter Auto-detection): شمارش نویسه‌های `,`، `;` و `\t` در خط اول فایل با رعایت فیلدهای احاطه‌شده در گیومه (طبق استاندارد RFC 4180). نویسه‌ای که بیشترین تکرار را داشته باشد انتخاب می‌شود.
۳. نگاشت ستون‌های استاندارد بر اساس سطر عنوان (اختیاری، بی‌توجه به بزرگی و کوچکی حروف):

| ستون مفهومی | نام‌های سرستون پذیرفته‌شده |
|-------------|----------------------------|
| مبدأ | `source`, `word`, `spanish`, `واژه`, `کلمه`, `اسپانیایی` |
| ترجمه | `translation`, `meaning`, `translations`, `ترجمه`, `معنی`, `فارسی` |
| یادداشت | `note`, `notes`, `یادداشت`, `نکته` |
| دسته | `category`, `categories`, `دسته`, `دسته‌بندی` |
| نوع | `type`, `entrytype`, `نوع` |

۴. در صورت نبود سطر عنوان، ترتیب پیش‌فرض ستون‌ها: ستون ۱: مبدأ، ستون ۲: ترجمه، ستون ۳: یادداشت، ستون ۴: دسته، ستون ۵: نوع.
۵. پشتیبانی از چند ترجمه در یک ستون با استفاده از جداکننده‌های استاندارد بخش ۵.۳ (`/`, `،`, `,`, `;`).
۶. پشتیبانی از چند دسته در یک ستون با استفاده از جداکننده `|`.
۷. ردیف‌هایی که فاقد مبدأ یا فاقد ترجمه باشند به عنوان ردیف نامعتبر (`INVALID_ROW`) در `import_review_items` ثبت می‌شوند.

### ۳. فایل JSON
پشتیبانی از دو ساختار:
الف. آرایه‌ای از اشیا یا شیء با کلید `entries`:
```json
{
  "entries": [
    {
      "source": "manzana",
      "translations": ["سیب", "سیب درختی"],
      "note": "میوه",
      "categories": ["خوراکی و غذا"],
      "entryType": "WORD"
    }
  ]
}
```
فیلد `translations` می‌تواند به جای آرایه، یک متن باشد که با بخش ۵.۳ تفکیک می‌شود.
ب. اگر فایل حاوی کلید `backupType` باشد، برنامه تشخیص می‌دهد که فایل پشتیبان است و کاربر را با پیام «این فایل پشتیبان است. لطفاً از بخش بازیابی استفاده کنید» به صفحه بازیابی هدایت می‌کند.

### ۴. فایل اکسل (XLSX)
بدون وابستگی به کتابخانه‌های سنگین خارجی (نظیر Apache POI):
۱. فایل XLSX به عنوان یک آرشیو زیپ با `java.util.zip.ZipInputStream` گشوده می‌شود.
۲. جدول رشته‌های مشترک (`xl/sharedStrings.xml`) با `XmlPullParser` خوانده شده و به آرایه‌ای از رشته‌ها تبدیل می‌شود.
۳. کاربرگ اول (`xl/worksheets/sheet1.xml`) به صورت جریانی پارس شده و مقادیر سلول‌ها بر اساس ارجاع ستون‌ها استخراج می‌گردد.
۴. قواعد انطباق ستون‌ها دقیقاً منطبق بر قوانین CSV اعمال می‌شود.

### ۵. پایگاه داده SQLite
فایل ارائه‌شده توسط کاربر روی حافظه موقت کپی شده و به صورت فقط‌خواندنی (`OPEN_READONLY`) باز می‌شود:
۱. در صورت وجود جداول استاندارد یادین/فلش‌لرن (`concepts`, `contents`): داده‌ها با نگاشت کامل استخراج می‌شوند.
۲. در صورت وجود جداول ساده با نام‌های `words` یا `vocabulary` (دارای ستون‌های `source` و `translation`): داده‌ها به عنوان مدخل‌های ساده استخراج می‌شوند.
۳. در غیر این صورت، خطای صریح «ساختار دیتابیس پشتیبانی نمی‌شود» گزارش می‌شود.

---

## 6.11 یافتن مفهوم برای مدخل واردشده (ResolveConceptForParsedEntry) و اجرای ورود

این الگوریتم وظیفه دارد برای هر مدخل تولیدشده از پارسر، وضعیت تطبیق با مفاهیم موجود دیتابیس را بر اساس کلیدهای یکتا تعیین کند.

### مراحل تطبیق و تصمیم‌گیری:
```kotlin
sealed interface ResolveResult {
    data class CreateNewConcept(val contentsToInsert: List<Piece>) : ResolveResult
    data class ReuseConcept(val conceptId: String, val newContentsToInsert: List<Piece>) : ResolveResult
    data class Conflict(val matchedConceptIds: Set<String>, val pieces: List<Piece>) : ResolveResult
}
```

۱. **مرحله جست‌وجوی سریع ایندکس‌دار (حل باگ ب-۱ و ب-۲ ممیزی)**:
به جای خواندن کل جدول واژه‌ها یا متن‌ها در حافظه، از کوئری تک‌ردیفی ایندکس‌دار استفاده می‌شود:
```sql
SELECT c.* FROM concepts c 
JOIN contents x ON x.conceptId = c.id 
WHERE x.languageCode = :langCode AND x.canonicalKey = :canonicalKey AND c.active = 1 
LIMIT 1;
```
برای واردات‌های انبوه (بیش از ۱۰۰ مدخل)، در ابتدای عملیات یک نگاشت سبک حافظه‌ای از `canonicalKey -> conceptId` برای مفاهیم فعال ساخته می‌شود تا عملیات تطبیق با سرعت $O(1)$ انجام گیرد.

۲. **تعیین وضعیت**:
- **تعداد شناسه‌های منطبق $= 0$**: `CreateNewConcept` (مفهوم جدید ساخته می‌شود).
- **تعداد شناسه‌های منطبق $= 1$**: `ReuseConcept` (مفهوم موجود پیدا شد؛ ترجمه‌ها و دسته‌های جدید بررسی می‌شوند).
- **تعداد شناسه‌های منطبق $> 1$**: `Conflict` (تکه‌های این ورودی به چند مفهوم مختلف متصل شده‌اند؛ ادغام خودکار اکیداً ممنوع بوده و به صف بررسی منتقل می‌شود).

### اعمال سیاست‌های تکراری (Duplicate Policies):
- **SKIP**: در صورت وجود مفهوم، بدون تغییر رد می‌شود؛ شمارنده `skipped` افزایش می‌یابد.
- **MERGE (پیش‌فرض)**:
  - ترجمه‌های جدید ورودی با `translationIndex` افزایشی به مفهوم اضافه می‌شوند.
  - دسته‌های جدید اضافه می‌شوند (دسته‌های قبلی حفظ می‌گردند).
  - در صورت نبود یادداشت قبلی، یادداشت ورودی ثبت می‌شود.
  - کارت‌های وضعیت یادگیری، سختی و تاریخچه مرور مطلقاً دست نمی‌خورند و پایدار می‌مانند.
  - اگر هیچ ترجمه یا دسته جدیدی وجود نداشته باشد: شمارنده `duplicateNoChange` افزایش می‌یابد؛ وگرنه `merged`.
- **REPLACE**:
  - ترجمه‌های موجود با ترجمه‌های جدید ورودی جایگزین می‌شوند (با شروع `translationIndex` از صفر).
  - یادداشت و دسته‌های ورودی جایگزین مقادیر قبلی می‌شوند.
  - وضعیت یادگیری و پیشرفت کارت‌ها برای جلوگیری از بین رفتن دستاوردهای کاربر حفظ می‌شوند؛ شمارنده `replaced`.
- **KEEP_SEPARATE**: مفهوم جدیدی در دیتابیس ساخته می‌شود حتی اگر کلید مبدأ تکراری باشد؛ شمارنده `created`.

### پایداری تصمیمات تضاد (Conflict Resolution Persistence):
در جدول `import_review_items`، ستون اختصاصی `targetConceptId` وجود دارد. هنگامی که کاربر در صفحه بررسی تضادها، مفهوم مقصد را برای ادغام دستی انتخاب می‌کند، شناسه مفهوم در `targetConceptId` ذخیره شده و وضعیت ردیف به `APPROVED` تغییر می‌یابد تا هنگام اعمال، داده دقیقاً در همان مفهوم ادغام شود.

### اجرای دسته‌ای با قابلیت لغو و گزارش پیشرفت (حل باگ ب-۳ و ج-۵ ممیزی):
۱. ورود داده‌ها در دسته‌های **۱۰۰ تا ۲۰۰ تایی** در تراکنش‌های مستقل دیتابیس انجام می‌شود.
۲. شکست یک دسته مانع از ثبت دسته‌های موفق قبلی نمی‌شود و موارد شکست‌خورده با وضعیت `INVALID_ROW` به صف بررسی منتقل می‌شوند.
۳. گزارش پیشرفت زنده (درصد و تعداد موارد پردازش‌شده) از طریق Flow به UI ارسال می‌گردد.
۴. عملیات کورتین از تابع کمکی `runCatchingCancellable` استفاده می‌کند تا با فشردن دکمه لغو توسط کاربر، استثنای `CancellationException` بلعیده نشود و فرآیند سریعاً متوقف گردد.
۵. پس از پایان ورود موفق، کش بانک سؤالات آزمون (`QuizBankCache`) باطل می‌شود تا واژگان جدید بلافاصله در آزمون‌ها در دسترس باشند.

### صف بررسی (`ImportReviewScreen` / `import_review_items` - تصمیم D71):
موارد نیازمند بازبینی دستی طبق معیار واحد `ParsedEntry.needsManualReview()` (اعتماد زیر ۹۰٪ یعنی `confidence < 0.90`، دارای پیشنهاد اصلاح `possibleCorrection != null`، یا فاقد ترجمه `translations.isEmpty()`) و موارد دارای تضاد در این صف قرار می‌گیرند و مدخل‌های سالم (۹۰٪ تا ۱۰۰٪) وارد لیست بازبینی نمی‌شوند:
- امکان ویرایش متن مبدأ، ترجمه‌ها، یادداشت و انتقال توضیحات اضافی به یادداشت توسط کاربر.
- دکمه «تایید»: جایگزینی در ایندکس اصلی (`originalIndex`) با اعتماد `1.0` و `possibleCorrection = null` با حفظ کامل سایر واژگان سالم.
- دکمه «رد»: حذف مدخل مشکل‌دار از لیست نهایی و پاک‌سازی هشدار مربوطه بدون آسیب به سایر مدخل‌های سالم.
- دکمه «پاک‌سازی بررسی‌شده‌ها»: حذف رکوردهای `APPROVED` و `REJECTED`.

---

## 6.12 ورود اولیه و بازیابی بانک

بستهٔ اولیه از نسخهٔ منتشرشدهٔ سرور، هنگام ساخت تولید می‌شود. در اولین اجرا SeedImporter مفاهیم، ترجمه‌ها، دسته‌ها و روابط را وارد می‌کند. معیار صحت شمارش و شناسه‌های همان بسته است. وضعیت تکمیل تنها پس از ورود موفق ثبت می‌شود. در آزمون قطع و ازسرگیری، تکرار داده، حذف اطلاعات شخصی و بازنویسی پیشرفت مجاز نیست. برای هر مفهوم، حالت عادی و معکوس جداگانه بررسی می‌شوند. [فرایند دریافت و انتشار](#s18)

## 6.13 پشتیبان‌گیری (Backup)

### انواع و گزینه‌های سفارشی (BackupOptions)

علاوه بر ۳ حالت کلی، پشتیبان‌گیری تفکیک‌پذیر با انتخاب مستقل بخش‌ها (واژگان، دسته‌ها، سختی، رگبار، آمار مرور، پروسه جلسات، تنظیمات) در `BackupOptions` پیاده‌سازی شده است:

| نوع / قالب | محتوا | فرمت خروجی |
|-----|-------|------------|
| VOCABULARY | کلمات، ترجمه‌ها، دسته‌ها، یادداشت‌ها | JSON |
| PROGRESS | وضعیت‌های یادگیری، دشواری، تاریخچه، جلسات، دستاوردها | JSON |
| FULL | تمامی جداول و اطلاعات دیتابیس به صورت یکپارچه | JSON |
| EXCEL_CSV_VOCABULARY | خروجی جدولی اکسل از واژگان، ترجمه‌ها، دسته‌ها و مراحل | CSV (UTF-8 BOM) |
| EXCEL_CSV_PROGRESS | خروجی اکسل از رگبار، دقت روزانه، پیشرفت ۳۶۵ روز اخیر | CSV (UTF-8 BOM) |
| EXCEL_CSV_COMPLETE | گزارش جامع اکسل شامل تمام بخش‌ها در یک فایل | CSV (UTF-8 BOM) |

### غیرمسدودسازی در کورتین (Non-blocking I/O - تصمیم D47 / ISS-31)
کلیه فرآیندهای تولید، خواندن و نوشتن فایل‌های پشتیبان و استریم‌های خروجی SAF منحصراً بر روی `Dispatchers.IO` اجرا می‌شوند تا از هرگونه فریز نخ اصلی یا خطای ANR در گوشی‌های با حجم واژگان بالا ممانعت به عمل آید.

### قالب فایل JSON

یک فایل جیسون UTF-8 بدون رمز و بدون فشرده‌سازی با اعتبارسنجی `schemaVersion <= 3` در اندروید و سازگاری متقابل دوزبانه با خروجی وب (`source: "yadin-web"`, `backupVersion: 4`).

```json
{
  "format": "yadin-backup",
  "schemaVersion": 3,
  "exportedAt": "2026-12-28T10:00:00Z",
  "backupType": "FULL",
  "options": {
    "includeVocabulary": true,
    "includeCategories": true,
    "includeFocusWords": true,
    "includeDifficulty": true,
    "includeStreakAndProgress": true,
    "includeReviewStats": true,
    "includeProcessHistory": true,
    "includeSettings": true
  },
  "data": { ... }
}
```

- **پوشش کامل موجودیت‌ها و هم‌ترازی اندروید ↔ وب (`Android 6.3`):**
  - گزینه‌های `BackupOptions` هم در اندروید و هم در وب شامل `includeFocusWords` (`focusConcepts`) نیز هست و در صورت انتخاب «استریک و پیشرفت»، `reviewHistory`، `reviewSessions`، `achievements` و `userCardStates` نیز بدون نیاز به فعال‌سازی تاریخچه کامل استخراج می‌شوند.
  - رکوردهای `userCardStates` شامل وضعیت حذف نرم (`deletedAt`)، `learningStates` شامل `createdAt`، و تنظیمات محلی نمایش کلمات مرتبط (`localPreferences.relatedReview`) به همراه همگام‌سازی `ui_language` استخراج و بازیابی می‌شوند (با فیلتر کلیدهای مخصوص دستگاه یعنی `seedImported`، `seedVersion` و `seedRevision`).
  - در وب تمامی آیتم‌های جلسات مرور (`ACTIVE`/`COMPLETED`/`ABANDONED`) و tombstone کلمات مهم (`isFocused: false`) با حفظ زمان ویرایش بازیابی می‌شوند و فایل‌های اندروید (`format: "yadin-backup"`) و وب (`source: "yadin-web"`) دوطرفه قابل ایمپورت هستند.

قواعد قالب:

۱. روزها به‌صورت متن ISO ‏yyyy-MM-dd و nextReviewDay برای LEARNED برابر null.
۲. فقط بخش‌های مربوط به نوع پشتیبان در data می‌آیند.
۳. UUID تنها شناسه پایدار بین پشتیبان و بازیابی است.
۴. نام فایل پیشنهادی: `yadin-full-backup-<timestamp>.json` یا `yadin-custom-backup-<timestamp>.json`.
۵. پیشوند UTF-8 BOM (`\uFEFF`) برای تمامی خروجی‌های CSV اکسل جهت باز شدن بی‌نقص نویسه‌های فارسی و اسپانیایی در Microsoft Excel.
۶. ذخیره و بازیابی از طریق Storage Access Framework (SAF).
۷. گزارش خطی پیشرفت از 0.0 تا 1.0 و پیام موفقیت.

---

### خروجی و بازیابی انتخابی

6. **پشتیبان‌گیری تفکیک‌پذیر، خروجی‌های اکسل، ایمن‌سازی اتمیک و بکاپ اضطراری (Atomic Backup & Restore)**
* **سیستم خودکار تهیه فایل پشتیبان اضطراری (`Safety Backup`)**:
* **چک‌باکس‌ها و گزینه‌های تفکیک‌پذیر با حفظ وضعیت در ViewModel**:
* گزینه‌های مستقل برای: پایگاه واژگان، دسته‌بندی‌ها، درجه سختی، آمار رگبار، آمار مرور لایتنر، پروسه پیشرفت و جلسات، و تنظیمات و دستاوردها.
* **انواع خروجی‌های استاندارد اکسل (.csv - UTF-8 BOM)**:
* خروجی اکسل واژگان و دسته‌بندی‌ها (کلمات، ترجمه‌ها، دسته‌ها، سختی، مرحله لایتنر).
* خروجی اکسل گزارش پیشرفت و رگبار (رگبار متوالی، حجم مرور روزانه ۳۶۵ روز اخیر، دقت روزانه).
* خروجی اکسل جامع و یکپارچه (Master Export).
* **فایل پشتیبان استاندارد JSON**: اعتبارسنجی دقیق نسخه اسکیما (`schemaVersion <= 3` شامل `focusConcepts`، `personalRelations` و فراداده دستوری) با پشتیبانی از دو حالت ادغام (Merge) و جایگزینی کامل (Replace).

## 6.14 بازیابی (Restore) و نگاشت شناسه‌ها (RestoreContext)

### جریان

```text
کاربر فایل پشتیبان را انتخاب می‌کند (SAF)
      ↓
گام 1: بررسی اولیه فایل
      ↓
گام 2: اعتبارسنجی ساختار، نسخه و نوع
      ↓
گام 3: نمایش اطلاعات فایل به کاربر + هشدار جایگزینی کامل در FULL + انتخاب سیاست ادغام
      ↓
کاربر تایید می‌کند
      ↓
گام 4: اجرای بازیابی (در تراکنش)
      ↓
گام 5: باطل‌سازی کش‌ها و به‌روزرسانی UI
```

### اعتبارسنجی (گام 2)

۱. فرمت معتبر: کلید `format` برابر `"yadin-backup"` یا فایل استاندارد نسخه فلش‌لرن.
۲. نسخه: `schemaVersion <= 2`.
۳. نوع: یکی از `VOCABULARY` ، `PROGRESS` ، `FULL`.
۴. فایل ناقص یا خراب یا نسخه ناشناخته: صدور خطای شفاف اعتبارسنجی.

### موتور خودکار تهیه فایل پشتیبان اضطراری (`Safety Backup`)
پیش از اجرای هرگونه تغییر در دیتابیس طی فرآیند بازیابی، یک نسخه پشتیبان جامع اضطراری به طور خودکار در پوشه `safety_backups/` تولید و ذخیره می‌شود. چرخش خودکار حداکثر ۳ نسخه اخیر را حفظ کرده و فایل‌های قدیمی‌تر را پاک می‌کند.

### ساختار RestoreContext برای اتصال یکپارچه Vocabulary و Progress
برای حل مشکل ناسازگاری UUID در حالت ادغام (MERGE): هنگامی که یک مفهوم پشتیبان با مفهوم محلی متفاوتی بر اساس کلید کانونیکال واژه مبدأ (اسپانیایی) ادغام می‌شود، شناسه نسخه محلی جایگزین می‌شود. برای اینکه رکوردهای پیشرفت (`learning_states`، `difficulty_states`، `review_history`) به مفهوم اشتباهی یا شناسه قدیمی متصل نشوند، شیء `RestoreContext` ایجاد می‌شود:

```kotlin
class RestoreContext {
    private val conceptIdMap = mutableMapOf<String, String>() // backupConceptId -> localConceptId
    fun remapConceptId(backupId: String): String = conceptIdMap[backupId] ?: backupId
    fun registerMapping(backupId: String, localId: String) { conceptIdMap[backupId] = localId }
}
```
تمام بخش‌های بازیابی پیشرفت، شناسه‌ها را صرفاً از طریق `RestoreContext` بازخوانی و نگاشت می‌کنند. رکوردهای پیشرفت بی‌سرپرست که مفهومی برای آن‌ها وجود ندارد رد می‌شوند.

### گارد محافظتی از پیشرفت یادگیری در حالت جایگزینی (`isReplace`)
در فرآیند بازیابی، پاک‌سازی جداول پیشرفت (`learning_states`، `difficulty_states`، `review_history`، `review_sessions`) صرفاً و منحصراً مشروط به حضور داده‌های پیشرفت (`hasProgressInData`) در فایل بکاپ است. بازیابی فایل‌های صرفاً واژگان (`VOCABULARY`) هرگز پیشرفت لایتنر کاربر را دستخوش تغییر یا پاک‌سازی نمی‌کند (ISS-17).

### بازیابی واژگان

نگاشت: برای هر مفهوم پشتیبان یک شناسه محلی تعیین می‌شود:

```text
resolveLocal(backupConcept):
    اگر مفهومی با همان UUID در دیتابیس هست: همان
    وگرنه matched = مفاهیم فعال محلی با همان کلید مبدأ
         |matched| == 1: همان ؛ بیشتر از 1: قدیمی‌ترین (createdAt سپس id)
    وگرنه: جدید با همان UUID
```

حالت MERGE:

```text
دسته‌ها و برچسب‌ها: با name تطبیق؛ اگر نبود ساخته شود
برای هر مفهوم:
    جدید: درج مفهوم و محتواها و پیوندها و دو کارت
    موجود: فقط ترجمه‌های جدید (canonicalKey جدید در همان زبان) با translationIndex بعدی اضافه ؛
           دسته‌ها و برچسب‌های جدید اضافه ؛ یادداشت فقط اگر محلی خالی است
    مفهوم محلی غیرفعال و پشتیبان فعال: فعال می‌شود
هیچ داده‌ای حذف نمی‌شود
```

حالت REPLACE:

```text
حذف مفاهیم موجود و جایگزینی با مفاهیم فایل پشتیبان
حذف categories و جایگزینی با پشتیبان
درج همه داده پشتیبان
```

یادآوری مهم (گارد محافظت از پیشرفت - D40 / ISS-17): در صورتی که فایل انتخابی صرفاً حاوی واژگان (`VOCABULARY`) باشد، حتی در حالت REPLACE جداول پیشرفت لایتنر (`learning_states`، `difficulty_states`، `review_history`، `review_sessions`) پاکسازی نمی‌شوند و پیشرفت کاربر کاملاً حفظ می‌گردد. پاکسازی جداول پیشرفت منحصراً و قطعی مشروط به حضور داده‌های پیشرفت (`hasProgressInData`) در فایل است.

### بازیابی پیشرفت

مفاهیم فقط با UUID شناسایی می‌شوند. ردیفی که مفهومش در دیتابیس نیست رد می‌شود و در گزارش «N ردیف پیشرفت بدون مفهوم رد شد» می‌آید (خطا نیست).

حالت MERGE:

```text
learning_states و difficulty_states (بر اساس conceptId و direction):
    اگر کارت محلی هنوز مرور نشده (lastReviewedDay = null): ردیف پشتیبان جایگزین می‌شود
    اگر ردیف پشتیبان lastReviewedDay دارد و از محلی جدیدتر است: پشتیبان جایگزین می‌شود
      (ردیف state و difficulty هر دو از پشتیبان گرفته می‌شود)
    در غیر این صورت: محلی می‌ماند
review_sessions: اگر شناسه نیست درج
review_history: اگر (sessionId, reviewAttemptId) نیست درج (و جلسه‌اش هم درج شود)
settings: فقط کلیدهایی که محلی ندارد
achievements: اجتماع (باز شدن هرگز لغو نمی‌شود)
```

حالت REPLACE:

```text
حذف همه learning_states و difficulty_states و review_history و review_sessions و achievements
درج داده پشتیبان
settings پشتیبان جایگزین شود (به‌جز seedImported)
مفاهیمی که در پشتیبان کارت ندارند: EnsureStates بعد از commit
```

### بازیابی کامل

ابتدا واژگان (بالا)، سپس پیشرفت (بالا) در همان تراکنش.

### ترتیب درج (برای رعایت کلید خارجی)

```text
languages → language_pairs → categories → concepts → contents → concept_categories
→ review_sessions → review_history → learning_states → difficulty_states → settings → achievements
```

### نکته‌ها

۱. کل بازیابی در یک تراکنش است؛ هر استثنا یعنی ROLLBACK کامل.
۲. بازیابی فایل فلش‌لرن (قالب قدیمی) پشتیبانی نمی‌شود؛ ورود واژگان فلش‌لرن از طریق «ورود از SQLite» یا «ورود JSON» انجام می‌شود.
۳. دایرکتوری پشتیبان ایمنی: فقط آخرین 3 پشتیبان ایمنی نگه داشته می‌شود.

---

## 6.15 آمار (Statistics)

آمار فقط‌خواندنی است و از داده واقعی (review_history و وضعیت فعلی) محاسبه می‌شود. هیچ مقدار ذخیره‌شده یا حدسی استفاده نمی‌شود.
همه آمار فقط روی مفاهیم فعال و برای جهت انتخاب‌شده d (تنظیم activeDirection یا کلید صفحه پیشرفت) است، مگر در جدول خلاف آن نوشته شده باشد.
محاسبه‌ها با پرس‌وجوی تجمیعی SQL (COUNT و GROUP BY) انجام می‌شود، نه با بارگذاری کل تاریخچه.

| شاخص | تعریف |
|------|-------|
| totalActiveWords | تعداد مفاهیم فعال |
| learnedWords | تعداد کارت‌های جهت d با stage برابر LEARNED |
| practicedWords | تعداد کارت‌های جهت d با stage غیر LEARNED و lastReviewedDay غیر null |
| unpracticedWords | max(0، totalActiveWords − practicedWords − learnedWords) |
| reviewCount | تعداد ردیف‌های review_history جهت d |
| correctCount | از همان ردیف‌ها با isCorrect=1 |
| wrongCount | reviewCount − correctCount |
| accuracyPercent | اگر reviewCount=0 صفر وگرنه بخش صحیح از (correctCount × 100 / reviewCount) |
| stageDistribution | تعداد کارت‌های جهت d به تفکیک stage |
| difficultyDistribution | تعداد کارت‌های جهت d به تفکیک current |
| dueDaily، dueWeekly، dueMonthly | شمارش بخش 6.5 با همان شرط‌ها |
| trend | تعداد پاسخ‌ها (reviewCount) در هر یک از 4 هفته اخیر؛ هفته i شامل روزهای (امروز − 7i − 6) تا (امروز − 7i) |

ردیف‌های تاریخچه مفاهیم غیرفعال در هیچ‌کدام از شاخص‌ها شمرده نمی‌شوند.

---

## 6.16 رگبار (Streak)

رگبار سراسری است (هر دو جهت).

```text
ورودی: مجموعه روزهای متمایز reviewedDay از ردیف‌های review_history مفاهیم فعال ، امروز
اگر مجموعه خالی: current = 0 ، longest = 0
mostRecent = بزرگ‌ترین روز
اگر mostRecent != امروز و mostRecent != امروز − 1:
    current = 0
وگرنه:
    current = تعداد روزهای متوالی (فاصله دقیقاً 1) که از mostRecent به عقب می‌رود
longest = طولانی‌ترین رشته روزهای متوالی در کل مجموعه
```

رگبار فقط با ثبت پاسخ واقعی مرور ساخته می‌شود. باز کردن صفحه یا شروع جلسه بدون پاسخ رگبار نمی‌سازد.
تمرین فلش‌کارت و آزمون هر دو حساب می‌شوند (D16).

---

## 6.17 دستاوردها (Achievements)

دستاورد از داده پایدار محاسبه می‌شود و هیچ‌وقت صرفاً با تغییر نمایش باز نمی‌شود.
از نسخه ۱.۷.۰ نظام دستاوردها به یک سیستم زنجیره‌ای و مرحله‌ای ۲۰ مدالی در ۵ شاخه اصلی و ۴ سطح (برنز، نقره، طلا، پلاتین) ارتقا یافته است:

| شاخه (Category) | سطح ۱ (برنز 🥉) | سطح ۲ (نقره 🥈) | سطح ۳ (طلا 🥇) | سطح ۴ (پلاتین 💎) | شرط ارزیابی |
|:---|:---:|:---:|:---:|:---:|:---|
| **دایره واژگان (VOCABULARY)** | ۲۵۰ واژه | ۱,۵۰۰ واژه | ۵,۰۰۰ واژه | ۱۰,۰۰۰ واژه | تعداد مفاهیم فعال متمایز تمرین‌شده |
| **رگبار و مداومت (STREAK)** | ۷ روز | ۳۰ روز | ۱۰۰ روز | ۳۶۵ روز | روزهای مداومت متوالی در مطالعه |
| **تثبیت لایتنر (RETENTION)** | ۲۵۰ واژه | ۱,۵۰۰ واژه | ۵,۰۰۰ واژه | ۱۰,۰۰۰ واژه | تعداد کارت‌های تثبیت‌شده در مرحله `LEARNED` |
| **واژگان سخت (HARD_WORDS)** | ۱۰ واژه | ۵۰ واژه | ۱۵۰ واژه | ۵۰۰ واژه | کارت‌های خیلی سخت تسلط‌یافته |
| **استاد آزمون (QUIZ)** | ۵ آزمون | ۲۰ آزمون | ۵۰ آزمون | ۱۰۰ آزمون | آزمون‌های ۴گزینه‌ای با دقت ۱۰۰٪ |

قواعد:

۱. هر دستاورد فقط یک‌بار باز می‌شود. باز شدن هرگز لغو نمی‌شود.
۲. **جایگزینی مرحله‌ای (Progressive Replacement):** جهت حفظ زیبایی و خلوت بودن رابط کاربری، در هر شاخه فقط کارت چالش جاری نشان داده می‌شود و با دستیابی به آن، خودکار به سطح بعدی تبدیل می‌گردد.
۳. بررسی پس از هر جلسه مرور (و بعد از بازیابی) انجام می‌شود.
۴. دستاورد تازه باز شده در صفحه نتایج جلسه و هدر آمار نمایش داده می‌شود.
۵. مقدارها از SQL تجمیعی خوانده می‌شوند.

---

## 6.18 درصد پیشرفت

برای جهت d روی همه مفاهیم فعال:

```text
امتیاز هر کارت:
    lastReviewedDay = null  => 0
    LEARNED => 100
    MONTHLY => 80
    WEEKLY  => 60
    DAILY   => 35
progressPercent = مجموع امتیازها / تعداد مفاهیم فعال
(اگر مفهوم فعالی نیست: 0)
```

نمایش با یک رقم اعشار گرد می‌شود.

---

## 6.19 بروزرسانی و مهاجرت داده (Refresh)

دو مسیر مستقل:

۱. مهاجرت ساختار (Room): با Migration رسمی بین نسخه‌های schema.
۲. مهاجرت محتوای داده (Refresh): برای اصلاح داده‌های موجود بدون پاک کردن.

### مهاجرت ساختار

۱. هر افزایش نسخه schema یک شیء Migration صریح دارد.
۲. fallbackToDestructiveMigration ممنوع است.
۳. برای هر Migration تست ابزاری با MigrationTestHelper نوشته می‌شود.
۴. داده کاربر نباید از بین برود.

### Refresh

نسخه‌ها در settings با کلیدهای dataVersion.concept و dataVersion.content نگه داشته می‌شوند. ثابت‌های برنامه:

```kotlin
const val CURRENT_CONCEPT_DATA_VERSION = 1
const val CURRENT_CONTENT_DATA_VERSION = 1
```

الگوریتم (در هر بار اجرای برنامه، بعد از Room و قبل از نمایش صفحه اصلی؛ در یک تراکنش):

```text
conceptVersion = settings[dataVersion.concept] (پیش‌فرض 0)
contentVersion = settings[dataVersion.content] (پیش‌فرض 0)

تا وقتی conceptVersion < CURRENT_CONCEPT_DATA_VERSION:
    conceptVersion = اجرای گام migrateConcept(conceptVersion)
    ذخیره در settings
تا وقتی contentVersion < CURRENT_CONTENT_DATA_VERSION:
    contentVersion = اجرای گام migrateContent(contentVersion)
    ذخیره در settings

اگر پس از حلقه نسخه‌ای با ثابت برابر نشد: خطا (نسخه ناشناخته)
```

گام‌های نسخه 1:

```text
migrateConcept 0 → 1:
    برای هر مفهوم فعال:
        اگر updatedAt < createdAt : updatedAt = createdAt
    EnsureStates (بخش 6.20) برای ساخت کارت‌های ناقص

migrateContent 0 → 1:
    برای هر محتوا: text = cleanText(text) ؛ canonicalKey = canonicalKey(text) ؛ اگر تغییر کرد ذخیره
    محتواهای با text خالی حذف شوند
    برای هر (مفهوم، زبان): translationIndex به 0..n-1 پشت‌سرهم بازنویسی شود (ترتیب فعلی حفظ)
    برای هر (مفهوم، زبان): محتواهای با canonicalKey تکراری فقط اولی بماند
```

ناوردا: هر گام تکرارپذیر (idempotent) است. اجرای دوباره نباید چیزی عوض کند.
افزودن گام جدید: ثابت CURRENT را 1 واحد زیاد کن و یک گام جدید در when بنویس و تست بنویس.
پس از ساخت بانک اولیه یا بازیابی، نسخه‌ها روی مقدار جاری تنظیم می‌شوند.

---

## 6.20 اعتبارسنجی یکپارچگی داده (Integrity)

### EnsureStates

```text
برای هر مفهوم فعال و برای هر direction در (NORMAL, REVERSE):
    اگر learning_states ندارد: ردیف جدید stage=DAILY ، nextReviewDay=امروز ، lastReviewedDay=null
    اگر difficulty_states ندارد: ردیف جدید current=EASY و شمارنده‌ها 0 و hasReachedVeryHard=0
```

فقط هنگام راه‌اندازی، بازیابی و Refresh فراخوانی می‌شود، نه هنگام ثبت پاسخ.

### ValidateIntegrity

خروجی: فهرست مشکل‌ها. موارد:

```text
LEARNING_STATE_CARDINALITY   : مفهوم فعالی که برای یک جهت دقیقاً یک ردیف learning_states ندارد
DIFFICULTY_STATE_CARDINALITY : مشابه برای difficulty_states
LEARNED_HAS_DUE_DATE         : LEARNED با nextReviewDay غیر null
ACTIVE_WITHOUT_DUE_DATE      : غیر LEARNED با nextReviewDay برابر null
NEGATIVE_COUNTER             : شمارنده منفی
DIFFICULTY_COUNTER_CONFLICT  : هر دو شمارنده بزرگ‌تر از 0
TRANSLATION_INDEX_GAP        : translationIndex پشت‌سرهم نیست
MISSING_SOURCE_CONTENT       : مفهوم فعال بدون محتوای مبدأ
MISSING_TARGET_CONTENT       : مفهوم فعال بدون محتوای مقصد
```

رفتار: پس از بازیابی و در Refresh اجرا می‌شود. مشکل‌های قابل تعمیر خودکار (کاردینالیتی کارت‌ها، شمارنده منفی به 0، فاصله translationIndex) تعمیر می‌شوند؛ باقی در گزارش (Log) می‌آیند. کاربر پیام فنی نمی‌بیند مگر مشکل تعمیرنشدنی باشد (پیام کوتاه «بخشی از داده نیاز به بررسی دارد» در صفحه تنظیمات).

---

## 6.21 تلفظ (TTS)

فقط Text-to-Speech بومی اندروید (android.speech.tts.TextToSpeech). هیچ سرویس خارجی.

```text
۱. TTS یک‌بار هنگام نیاز ساخته می‌شود (تنبل) و با onDestroy ثبت‌کننده آزاد می‌شود
۲. زبان متن = languageCode محتوا (es → Locale("es") ، fa → Locale("fa") ، en → Locale.ENGLISH)
۳. نتیجه setLanguage:
     LANG_MISSING_DATA یا LANG_NOT_SUPPORTED:
         پیام کوتاه «موتور تلفظ دستگاه این زبان را پشتیبانی نمی‌کند»؛ بدون خطای بسته‌شدن برنامه
     وگرنه: speak(text, QUEUE_FLUSH)
۴. متن گفتاری = text خام محتوا (برای چند معنی فقط اولین در جهت REVERSE که سمت سؤال چند معنی دارد؛ در جهت NORMAL متن مبدأ)
۵. سرعت گفتار: تنظیم ttsSpeechRate (0.5 تا 2.0 ، پیش‌فرض 1.0)
۶. دکمه صدا فقط روی «سمت سؤال» (D15) در فلش‌کارت، آزمون و کتابخانه/جزئیات واژه
۷. اگر ttsEnabled=false دکمه نمایش داده نمی‌شود
۸. اگر ttsAutoPlay=true هنگام نمایش هر سؤال یک‌بار پخش می‌شود
```

## 6.22 اعتبارسنجی محافظه‌کارانه زبان فیلدها و صف بازبینی دستی (Conservative Field Validation & Manual Review)

هدف این الگوریتم، جلوگیری از تعیین‌تکلیف فرضی یا تخریب اطلاعات در هنگام ورود گروهی کلمات یا پالایش کتابخانه است.

### ۶.۲۲.۱ خروجی‌های سه‌گانه
۱. **سالم (`KEEP`)**: متن اسپانیایی در فیلد کلمه و متن فارسی در فیلد ترجمه.
۲. **قابل انتقال به یادداشت (`MOVE_TO_NOTE`)**: متن اضافی یا توضیحی که با اطمینان بالا از کلمه یا ترجمه جدا شده و به فیلد یادداشت منتقل می‌شود.
۳. **نیازمند بازبینی (`MANUAL_REVIEW`)**: متن‌های آمیخته، مبهم، چندزبانه، یا مواردی که انتقال خودکار آن‌ها احتمال از بین رفتن اطلاعات را دارد.

### ۶.۲۲.۲ ماتریس قواعد تعیین‌تکلیف و سطوح اطمینان
| وضعیت تشخیص داده‌شده | اقدام | سطح اطمینان |
|---|---|---|
| کلمه اسپانیایی و ترجمه فارسی معتبر | بدون تغییر (`KEEP`) | ۱.۰ |
| کلمه اسپانیایی است، اما ترجمه فارسی در آن آمده | جداسازی فقط با اطمینان بالا؛ در غیر این صورت بازبینی | برحسب متن (۰.۷ تا ۰.۹۹) |
| ترجمه فارسی است، اما کلمه اسپانیایی اضافی دارد | بررسی برای انتقال به فیلد کلمه یا یادداشت | برحسب متن |
| توضیحی مانند کاربرد، مثال یا پرانتز در فیلد آمده | انتقال به یادداشت (`MOVE_TO_NOTE`) | بالای ۰.۹۵ |
| هر دو فیلد ترکیبی از فارسی و اسپانیایی هستند | بازبینی انسانی (`MANUAL_REVIEW`) | کمتر از ۰.۸۰ |
| نام خاص، کد فنی (مانند V-16)، مخفف یا اصطلاح | تشخیص بافت؛ در صورت ابهام بازبینی | ۰.۸۵ تا ۰.۹۹ |

### ۶.۲۲.۳ سیاست اجرایی
- **اطمینان بالای ۹۸٪:** اصلاح یا انتقال خودکار فقط برای قواعد معتبر و تأییدشده.
- **اطمینان ۸۰٪ تا ۹۸٪:** نمایش پیشنهاد برای تأیید انسان در صف بازبینی.
- **اطمینان کمتر از ۸۰٪:** انتقال مستقیم به صف بازبینی بدون تغییر داده‌های اصلی.
- **پالایش کتابخانه (Library Audit):** در ابتدا منحصراً به‌صورت پیش‌نمایش گزارش (Dry-run Report) بدون دستکاری دیتابیس اجرا می‌شود. کاربر می‌تواند رکوردهای مشکوک را دستی در `AuditManualReviewDialog` ویرایش کند یا به یادداشت انتقال دهد.

---

[فهرست فصل‌ها](#toc)

<a id="s7"></a>

# 7. صفحه‌ها و رفتار رابط کاربری

## 7.1 قواعد عمومی رابط

۱. Material 3 و Jetpack Compose. ظاهر گرد، تمیز و واکنش‌گرا (طرح‌بندی برای عرض 360dp و بالاتر؛ در عرض بیشتر از 600dp محتوا وسط‌چین با حداکثر عرض 720dp).
۲. جهت صفحه: زبان رابط فارسی راست‌به‌چپ و انگلیسی چپ‌به‌راست. برای تعیین جهت در ریشه برنامه:

```kotlin
CompositionLocalProvider(
    LocalLayoutDirection provides if (uiLanguage == "fa") LayoutDirection.Rtl else LayoutDirection.Ltr
) { ... }
```

   فلش‌ها و آیکن‌های جهت‌دار با autoMirrored آینه می‌شوند. باید تست رابط وجود داشته باشد که جهت وارونه نشود (در فلش‌لرن یک‌بار این اشکال پیش آمد).
۳. هیچ رنگ، اندازه یا فاصله مستقیم در صفحه‌ها نوشته نمی‌شود. همه از توکن‌های تم (بخش 8) می‌آیند.
۴. همه متن‌ها در strings.xml با دو زبان fa و en.
۵. ارقام: وقتی زبان رابط فارسی است ارقام فارسی (۰۱۲۳) نمایش داده می‌شود.
۶. هر صفحه سه حالت دارد: در حال بارگذاری، خالی (پیام و دکمه عمل)، خطا (پیام کوتاه و دکمه «تلاش دوباره»).
۷. عملیات سنگین (ورود، بازیابی، بانک اولیه، ساخت صف بزرگ) روی ترد IO و با نشانگر پیشرفت. ترد اصلی هیچ‌وقت بیش از چند میلی‌ثانیه مسدود نشود.
۸. انیمیشن و میکرو‌تعامل کم و کوتاه (حداکثر 300 میلی‌ثانیه) و قابل غیرفعال‌شدن با تنظیمات سیستم «حذف انیمیشن‌ها».
۹. برای فهرست‌های بزرگ (کتابخانه) از Paging 3 استفاده می‌شود.
۱۰. دکمه بازگشت سیستم در همه صفحه‌ها رفتار طبیعی دارد. در جلسه مرور، بازگشت پنجره تایید خروج نشان می‌دهد.

## 7.2 ناوبری

نوار پایین چهار زبانه: خانه، کتابخانه، پیشرفت، تنظیمات.

مسیرها (Navigation Compose):

| مسیر | صفحه |
|------|------|
| splash | آماده‌سازی |
| tutorial | آموزش اولین اجرا |
| home | خانه |
| reviewSetup/{reviewType} | تنظیم مرور |
| review/{sessionId} | فلش‌کارت یا آزمون (بر اساس mode جلسه) |
| results/{sessionId} | نتایج |
| library | کتابخانه |
| wordDetail/{conceptId} | جزئیات واژه |
| addWord | افزودن (زبانه‌های تکی و گروهی) |
| editWord/{conceptId} | ویرایش |
| importPreview | پیش‌نمایش ورود |
| importReview | بررسی موارد ورود |
| progress | پیشرفت |
| settings | تنظیمات |
| backup | پشتیبان‌گیری و بازیابی |
| help | راهنما (همان آموزش) |
| about | درباره |

## 7.3 آماده‌سازی (Splash)

۱. نمایش لوگو و نام «یادین».
۲. مراحل پشت صحنه به ترتیب: باز کردن دیتابیس (Room Migration) ← بانک اولیه (اگر لازم) ← Refresh (بخش 6.19) ← EnsureStates ← بارگذاری تنظیمات.
۳. حداقل نمایش 2 ثانیه (طبق سند طراحی).
۴. اگر بانک اولیه در حال ساخت است: نوار پیشرفت و متن «در حال آماده‌سازی واژگان...».
۵. اولین اجرا: بعد از آماده‌سازی، صفحه آموزش نمایش داده می‌شود (قابل رد کردن و تکرار در تنظیمات)؛ مقدار settings["tutorialSeen"].
۶. خطای راه‌اندازی: پیام «خطای پایگاه داده. دوباره شروع کنید» و دکمه تلاش مجدد.

## 7.4 خانه

```text
عنوان: یادین
نوار انتخاب جهت: [ عادی | برعکس ] (تغییر آن activeDirection را در تنظیمات ذخیره می‌کند)
بنر رگبار: «رگبار: N روز» و «بهترین: M روز»
کارت‌های مرور (هر کدام عنوان، تعداد آماده، دکمه شروع):
    روزانه   (DAILY)
    هفتگی    (WEEKLY)
    ماهانه   (MONTHLY)
    تصادفی   (RANDOM) : تعداد = جمع سررسیدهای سه مرحله
    یادگرفته‌ها (LEARNED): تعداد = کارت‌های یادگرفته
خلاصه: کل واژه‌ها ، یادگرفته (درصد) ، دقت ، آماده امروز
```

۱. شمارنده‌ها دقیقاً با همان شرط‌های بخش 6.5 محاسبه می‌شوند (جهت = activeDirection).
۲. اگر شمارنده یک کارت صفر است، دکمه شروع غیرفعال و زیرعنوان «برای امروز چیزی نیست ✓» نمایش داده می‌شود.
۳. با زدن شروع، صفحه تنظیم مرور باز می‌شود (reviewType مشخص).
۴. شمارنده‌ها هنگام برگشت به صفحه به‌روز می‌شوند.

## 7.5 تنظیم مرور

```text
نوع مرور: فلش‌کارت | آزمون        (پیش‌فرض از تنظیمات defaultReviewMode)
سطح آزمون: مبتدی | متوسط | حرفه‌ای  (فقط وقتی آزمون ؛ پیش‌فرض defaultQuizLevel)
جهت: «اسپانیایی ← فارسی» (عادی) | «فارسی ← اسپانیایی» (برعکس)   (پیش‌فرض activeDirection)
فیلتر دسته‌ها: چندانتخابی (پیش‌فرض همه)
فیلتر سختی: چندانتخابی (پیش‌فرض همه)
فیلتر برچسب: اختیاری
حداکثر کارت: لغزنده 1 تا 100 (پیش‌فرض از تنظیمات maxReviewCards)
شمارنده زنده: «N کارت آماده» (بعد از هر تغییر فیلتر با تاخیر 200 میلی‌ثانیه)
دکمه: شروع مرور
```

۱. تغییرات این صفحه در تنظیمات دائمی ذخیره نمی‌شوند (فقط برای این جلسه).
۲. شمارنده زنده از همان تابع بخش 6.5 با ReviewFilters ساخته می‌شود.
۳. اگر شمارنده صفر است: دکمه غیرفعال، پیام «هیچ کلمه‌ای برای این مرور نیست ✓» و پیشنهاد «مرور تصادفی» یا «افزودن واژه».
۴. با زدن شروع: ReviewSession ساخته (endedAt=null) و صف انتخاب (6.5) در همان لحظه ثابت می‌شود، سپس صفحه مرور باز می‌شود.
۵. سطح آزمون و حالت آزمون در جلسه ثبت می‌شود.

## 7.6 صفحه فلش‌کارت

حالت اول (پنهان):

```text
هدر: پیشرفت «N از M» ، دکمه خروج
نوار بالای روی کارت: نشانگر دسته‌بندی + دکمه راهنمایی (آیکون) + دکمه صدا (طبق 6.21)
متن بزرگ سمت سؤال (جهت NORMAL: متن مبدأ ؛ جهت REVERSE: همه ترجمه‌های فارسی با «، »)
نشانگر سرنخ درون‌کارتی (در صورت فعال‌سازی راهنمایی توسط کاربر)
نوار عملیات پایین: دکمه «راهنمایی» (flashcard_hint_btn) در کنار دکمه «نمایش پاسخ (چرخش کارت)»
```

حالت دوم (آشکار):

```text
نوار بالای پشت کارت: نشانگر پاسخ صحیح + دکمه راهنمایی (آیکون) + دکمه صدا
سمت سؤال بالا
خط جداکننده
جواب: جهت NORMAL: همه ترجمه‌ها ؛ جهت REVERSE: متن مبدأ
یادداشت (اگر دارد): «یادداشت: ...»
دکمه‌های ارزیابی: در حالت یادین دو دکمه [✓ درست] [✗ غلط] ؛ در حالت SM-2 و FSRS چهار دکمه کیفیت پاسخ [فراموش کردم | سخت | خوب | عالی] همراه با پیش‌نمایش فاصله مرور بعدی
```

۱. زدن درست یا غلط (یا یکی از ۴ درجه کیفیت در SM-2/FSRS): بخش 6.4 اجرا می‌شود (مود FLASHCARD). سپس کارت بعدی نشان داده می‌شود؛ پایان صف یعنی صفحه نتایج.
۲. **سیستم راهنمایی و سرنخ هوشمند (`buildFlashcardHintInfo` - تصمیم D70):** با لمس دکمه «راهنمایی» در نوار پایین یا آیکون راهنما روی کارت، دیالوگ راهنما بدون لو دادن یک‌باره پاسخ، ساختار جواب (حرف شروع، تعداد کلمات و حروف)، الگوی پوشیده حروف (`و •   • • • •`) با دکمه تعاملی «سرنخ بیشتر (حرف بعدی)» برای آشکارسازی تدریجی حروف، توضیحات داخل پرانتز، یادداشت گرامری و دسته‌بندی موضوعی را نمایش می‌دهد.
۳. ارائه کارت با ظاهر تم (reviewPresentation: STANDARD، SWIPE_STACK، FLIP_FULLSCREEN) فقط یک پوشش بصری است و منطق یکسان.
۴. اگر ثبت پاسخ خطا بدهد (مثلاً ALREADY_REVIEWED_TODAY در رقابت دو جلسه): کارت رد می‌شود و پیام کوتاه نشان داده می‌شود؛ جلسه ادامه می‌یابد.

## 7.7 صفحه آزمون

```text
هدر: «N از M» + نوار کپسولی شمارنده و وضعیت سؤالات (پاسخ‌داده‌شده / درست / غلط)
سؤال: متن سمت سؤال + دکمه راهنمایی (دیالوگ سرنخ هوشمند D70) + دکمه صدا
چهار گزینه (کارت‌های قابل لمس)
دکمه‌های ناوبری: [قبلی] جهت بازبینی سوالات پیشین و [بعدی] جهت عبور
```

۱. برای هر کارت، سؤال بخش 6.6 ساخته می‌شود.
۲. **فال‌بک اکید به فلش‌کارت (Strict Fallback - تصمیم D44 / ISS-18):** در صورت کمبود گزینه‌های انحرافی معتبر (کمتر از ۳ گزینه متمایز غیرمتضاد) یا عدم تشکیل ۴ گزینه متمایز، سوال از آزمون حذف شده و در صورت خالی شدن آزمون، نشست به طور خودکار به حالت فلش‌کارت هدایت می‌شود.
۳. **ارزیابی دقیق نمره (تصمیم D37 / ISS-16):** سنجش صحت پاسخ صرفاً بر اساس برابری گزینه انتخابی با ایندکس گزینه صحیح (`optionIndex == correctIndex`) بدون برخورد معنایی کاذب انجام می‌شود و اکسان‌های اسپانیایی (`á`, `é`, `í`, `ó`, `ú`, `ñ`) کاملاً حفظ می‌گردند.
۴. **ناوبری و بازبینی آزادانه سؤالات:** کاربر امکان بازگشت به سؤالات پیشین با دکمه اختصاصی «قبلی» و سوئیچ سریع با نوار عددی بالای صفحه همراه با مشاهده رنگ وضعیت پاسخ‌ها (سبز برای درست، قرمز برای غلط) را داراست.
۵. تپ روی گزینه: گزینه‌ها قفل می‌شوند. گزینه صحیح سبز؛ اگر انتخاب غلط بود، آن قرمز.
۶. بازخورد متنی «درست!» یا «غلط!» و انتقال خودکار پس از `quizAutoAdvanceSeconds` (قابل تنظیم از ۱ تا ۱۰ ثانیه در تنظیمات) یا با لمس دکمه «بعدی».
۷. ثبت پاسخ (6.4) درون تراکنش اتمیک دیتابیس با شناسه یکتای تلاش (`reviewAttemptId`) ثبت می‌شود.

## 7.8 نتایج جلسه

```text
دقت (نوار و درصد) ، درست N از M ، غلط K از M ، مدت جلسه
رگبار فعلی
دستاوردهای تازه (اگر هست)
دکمه‌ها: [دوباره شروع] (برگشت به تنظیم مرور) و [بازگشت] (خانه)
```

endedAt جلسه هنگام ورود به این صفحه (یا خروج زودهنگام کاربر) ثبت می‌شود.
اگر کاربر وسط جلسه خارج شود: پاسخ‌های داده‌شده ذخیره‌اند؛ جلسه با endedAt برابر لحظه خروج بسته می‌شود؛ نتایج نمایش داده نمی‌شود.

## 7.9 کتابخانه

```text
جستجو (با تاخیر 300 میلی‌ثانیه): در متن مبدأ و ترجمه‌ها (canonicalKey شامل عبارت جستجو که خودش canonicalKey شده)
فیلترها:
  - دسته موضوعی (انتخاب دسته‌بندی خاص یا همه دسته‌ها)
  - سختی کلمه (همه سختی‌ها ، آسان ، متوسط ، سخت ، خیلی سخت) متناسب با جهت مطالعه فعال
  - مرحله لایتنر (همه مراحل ، روزانه ، هفتگی ، ماهانه ، تثبیت‌شده)
  - وضعیت: سوئیچ نمایش واژگان فعال / واژگان غیرفعال (حذف‌شده)
فهرست صفحه‌بندی‌شده نامحدود (Infinite Scroll / Paging):
  - بارگذاری تدریجی قطعه‌ای بدون محدودیت سخت ۳۰۰تایی
  - هر آیتم: متن مبدأ ، تلفظ صوتی ، ترجمه‌ها ، دسته‌ها ، نشان مرحله و سختی ، دکمه ویرایش و حذف
دکمه شناور «+» برای افزودن واژه
```

۱. ترتیب: بر اساس متن مبدأ (canonicalKey) یا آخرین به‌روزرسانی.
۲. ضربه روی آیتم: جزئیات واژه.
۳. حذف: پنجره تایید، سپس حذف نرم (6.8).
۴. **مدیریت واژگان غیرفعال (D42 / ISS-02):** نمایش آیتم‌های غیرفعال با نشان برجسته و دکمه تک‌لمسی «فعال‌سازی مجدد» (`reactivateWord`) جهت بازگردانی مستقیم واژه به صف فعال.
۵. دکمه صدا روی هر آیتم سمت مبدأ.
۶. فهرست خالی: پیام راهنما و دکمه «افزودن واژه».

## 7.10 جزئیات واژه

نمایش: متن مبدأ + صدا ، همه ترجمه‌ها ، یادداشت ، نوع ، دسته‌ها ، برچسب‌ها.
برای هر جهت (دو کارت): مرحله ، تاریخ مرور بعدی (تاریخ محلی)، سختی ، تعداد درست و غلط (از تاریخچه)، آخرین مرور.
دکمه‌ها: ویرایش ، حذف / فعال‌سازی.

## 7.11 افزودن واژه

دو زبانه:

تکی: فرم بخش 6.7 با اعتبارسنجی همزمان؛ دکمه «اضافه کن» تا زمانی که فرم معتبر نیست غیرفعال است. «+ ترجمهٔ دیگری» تا 10 ترجمه. انتخاب دسته چندانتخابی با امکان ساخت دسته جدید.
گروهی:
  - چسباندن متن دستی با تشخیص خودکار فرمت و محافظت از پرانتزهای توضیحی (`hasUnbalancedParentheses` - تصمیم D71).
  - **انتخابگر سیستمی فایل (File Picker - تصمیم D43 / ISS-03):** دکمه اختصاصی «انتخاب فایل» با Android Storage Access Framework (`ActivityResultContracts.GetContent`) با پشتیبانی مستقیم از فایل‌های `.xlsx`, `.csv`, `.tsv`, `.txt`, `.json` و پیش‌نمایش بلادرنگ ورودی‌ها.

## 7.12 پیش‌نمایش ورود و بررسی ورود

بخش 6.11. در پیش‌نمایش: شمارش‌ها ، فهرست تمام مدخل‌ها در اسکرول یکپارچه ، هشدارها ، بنر و دکمه بازبینی موارد مشکل‌دار (صرفاً در صورت وجود مدخل نیازمند بازبینی) ، انتخاب سیاست تکراری ، دسته‌های دلخواه و دکمه تأیید و ذخیره در پایگاه داده.
**صفحه بررسی و اصلاح ورودی‌ها (`ImportReviewScreen` - تصمیم D71):** فقط مدخل‌هایی که واقعاً نیازمند بازبینی دستی هستند (`entry.needsManualReview()`: اطمینان کمتر از ۹۰٪، دارای پیشنهاد اصلاح `possibleCorrection` یا فاقد ترجمه) وارد این صفحه می‌شوند و مدخل‌های سالم (۹۰٪ تا ۱۰۰٪) در این لیست نمایش داده نمی‌شوند. پس از تأیید یا رد موارد مشکل‌دار توسط کاربر، مدخل‌های تأییدشده با حفظ جایگاه اصلی (`originalIndex`) جایگزین شده، موارد ردشده حذف می‌گردند و تمامی مدخل‌های سالم دست‌نخورده باقی می‌مانند.

## 7.13 پیشرفت

```text
نوار جهت: [عادی | برعکس]
خلاصه: کل ، یادگرفته (درصد) ، تمرین‌شده ، تمرین‌نشده ، دقت ، رگبار
درصد پیشرفت (6.18)
توزیع مرحله: چهار میله
توزیع سختی: چهار میله
روند 4 هفته اخیر: میله‌های تعداد پاسخ هر هفته
دستاوردها: فهرست با حالت باز / قفل
```

نمودارها با Canvas رسم می‌شوند (بدون کتابخانه نمودار).

## 7.14 تنظیمات

```text
ظاهر: تم (کشویی) ، حالت تاریک / روشن
زبان: زبان رابط (فارسی | English) ، جفت زبانی فعال
یادگیری: آستانه سختی (لغزنده 1 تا 5) ، سطح پیش‌فرض آزمون ، حالت پیش‌فرض مرور ، حداکثر کارت هر مرور
آزمون: تاخیر انتقال خودکار (1 تا 10 ثانیه)
تلفظ: فعال بودن ، پخش خودکار ، سرعت گفتار
داده: [پشتیبان‌گیری و بازیابی] ، [پاک‌سازی دائمی غیرفعال‌ها] ، [بررسی ورود]
راهنما: [آموزش برنامه]
درباره: نام ، نسخه ، مخزن گیت‌هاب
```

تغییر تنظیمات بلافاصله ذخیره و اعمال می‌شود (بدون دکمه ذخیره).
تغییر زبان رابط بدون راه‌اندازی مجدد کل برنامه اعمال می‌شود.
تغییر جفت زبانی فعال: صف و آزمون با جفت جدید کار می‌کند؛ مفاهیمی که برای آن جفت محتوا ندارند در صف‌ها نمی‌آیند.

## 7.15 پشتیبان‌گیری و بازیابی

```text
بخش پشتیبان: انتخاب نوع (واژگان | پیشرفت | کامل) ← دکمه «ساخت پشتیبان» ← انتخاب محل ذخیره ← نوار پیشرفت ← پیام «با موفقیت انجام شد»
بخش بازیابی: «انتخاب فایل» ← خلاصه ← انتخاب روش (ادغام | جایگزینی) ← تایید (برای جایگزینی تایید جداگانه) ← نوار پیشرفت ← گزارش
```

## 7.16 آموزش و راهنما

آموزش اولین اجرا: 6 صفحه پیمایشی (Pager) با دکمه «بعدی» ، «رد کردن» و «شروع». متن در بخش 10.
همین محتوا در «راهنما» (تنظیمات) به‌صورت فهرست بخش‌های بازشونده نمایش داده می‌شود.

---

## گزارش و دستاوردها

5. **پایش جامع پیشرفت، تحلیل آماری و دستاوردهای زنجیره‌ای کالیبره‌شده (Comprehensive Analytics & Progress)**
   * **کارت‌های خلاصه سه‌گانه برجسته**: درصد دقت کل مرورها، شمارش کلمات یادگرفته و کل کلمات تمرین‌شده.
   * **شاخص پایداری و ماندگاری حافظه (Retention Gauge)**: نمودار دایره‌ای ۳۶۰ درجه بر اساس منحنی فراموشی و مراحل لایتنر به همراه تفکیک وضعیت کلمات.
   * **حفظ ماندگار (Retention)**: نمایش نسبت پاسخ‌های درست از کل پاسخ‌ها به همراه درصد تسلط و نوار پیشرفت.
   * **نمودار فعالیت مرور با ستون‌های کپسولی دو‌بخشی**: فیلتر بازه زمانی (هفتگی، ماهانه و فصلی)، ستون‌های کپسولی دو‌بخشی نشان‌دهنده کل مرورها و سهم پاسخ‌های صحیح داخل هر ستون، و نمایش جزئیات با لمس هر ستون.
   * **نمایش ترکیبی سررسید از کل مخزن**: نمایش نسبت کارت‌های آماده مرور به کل کارت‌های موجود در هر مرحله (مثلاً ۴۵/۱۲۰).
   * **نوارهای پیشرفت مراحل لایتنر**: نمایش درصد و تعداد واژه‌ها در مراحل روزانه، هفتگی، ماهانه و یادگرفته.
   * **نوارهای پیشرفت پروفایل سختی**: تفکیک ۴ سطح آسان، متوسط، سخت و خیلی سخت با نوارهای پیشرفت اختصاصی.
   * **جدول دقت مرور در بازه‌های زمانی**: تفکیک امروز، این هفته، این ماه و مجموع کل به همراه نسبت درستی و درصد.
   * **پیگیری دستاوردهای زنجیره‌ای کالیبره‌شده متناسب با بانک واژه**: نمایش ۲۰ نشان در ۵ دسته چهارسطحی (دایره کلمات و کلمات یادگرفته تا ۱۰,۰۰۰ واژه در پله‌های ۲۵۰، ۱,۵۰۰، ۵,۰۰۰ و ۱۰,۰۰۰، مداومت تا ۳۶۵ روز، کلمات سخت تا ۵۰۰ واژه و مهارت آزمون تا ۱۰۰ آزمون بی‌نقص) همراه با بازسنجی خودکار.
   * **دکمه به‌روزرسانی آمار**: دکمه‌های اختصاصی در هدر و پایین صفحه برای تازه‌سازی زنده و بلادرنگ داده‌ها.


8. **نظام جامع دستاوردهای مرحله‌ای و زنجیره‌ای (Tiered Achievement Engine)**
   * **۲۰ نشان زنجیره‌ای در ۵ شاخه مهارتی**:
     * **دایره واژگان (VOCABULARY)**: ۲۵۰، ۱,۵۰۰، ۵,۰۰۰، ۱۰,۰۰۰ کلمه تمرین‌شده.
     * **رگبار و استمرار (STREAK)**: ۷، ۳۰، ۱۰۰، ۳۶۵ روز مداومت.
     * **تثبیت لایتنر (RETENTION)**: ۲۵۰، ۱,۵۰۰، ۵,۰۰۰، ۱۰,۰۰۰ کلمه در حافظه بلندمدت.
     * **واژگان سخت (HARD_WORDS)**: ۱۰، ۵۰، ۱۵۰، ۵۰۰ کلمه سخت تسلط‌یافته.
     * **استاد آزمون (QUIZ)**: ۵، ۲۰، ۵۰، ۱۰۰ آزمون بی‌نقص با نمره ۱۰۰٪.
   * **مدال‌های ۴ سطحی**: سطح ۱ (برنز)، سطح ۲ (نقره)، سطح ۳ (طلا) و سطح ۴ (پلاتین).
   * **کارت‌های مرحله‌ای جایگزین‌شونده**: حذف شلوغی با ارتقای فوری کارت به چالش بعدی و نمایش درصد و عدد پیشرفت تا آستانه هدف.

---

[فهرست فصل‌ها](#toc)

<a id="s8"></a>

# 8. تم و طراحی

مرجع بصری اصلی: کد فلش‌لرن در مسیر app/src/main/java/com/flashlearn/app/ui/theme (فایل‌های FlashLearnThemeSpec.kt و FlashLearnThemeTokens.kt و FlashLearnTheme.kt).
پیاده‌ساز موظف است آن فایل‌ها را بخواند و رفتار را در یادین بازسازی کند. جدول‌های زیر مقادیر آن کد هستند.

### 8.1 پوسته رسمی برنامه (Gemini)

برنامه یادین به طور اختصاصی از پوسته مدرن Gemini با الهام از طراحی هوش مصنوعی بهره می‌برد که دارای دو حالت روشن (Light) و تاریک (Dark) است:

**Gemini (`gemini`)**: تم آینده‌نگرانه با الهام از طراحی هوش مصنوعی، بر پایه رنگ‌های سرمه‌ای اعماق فضا، فیروزه‌ای ستاره‌ای، گرادیان‌های نئونی و کارت‌های شیشه‌ای نرم.

| توکن | روشن | تاریک |
|------|------|-------|
| primary | 1A73E8 | 8AB4F8 |
| secondary | 00B4D8 | 70D6FF |
| background | F5F8FF | 060B14 |
| surface | FFFFFF | 0E1726 |
| surfaceVariant | E8F1FC | 182337 |
| onSurface | 1E293B | F1F5F9 |
| onSurfaceVariant | 5A6F8C | 94A3B8 |
| card | FFFFFF | 0E1726 |
| outline | CBD5E1 | 2E3E5B |

ویژگی‌های Gemini:
- استایل گوشه‌ها: کاملاً گرد و نرم (Pill & Rounded Shapes: گوشه‌ها 16/24/32/40).
- آیکن‌ها: آیکن‌های به‌روز با جلوه مدرن هوش مصنوعی (طراحی منسجم و لطیف).
- کارت‌ها: عمق بصری لطیف با حاشیه ظریف شیشه‌ای (`cardBorderAlpha 0.45`).
- افکت‌های بصری: گرادیان‌های نوری و فضایی بین `primary` و `secondary` در سربرگ‌ها و نشان‌ها.

## 8.2 رنگ‌های معنایی مشترک

| معنی | روشن | تاریک |
|------|------|-------|
| success | 138A5B | 52D49A |
| warning | F59E0B | FBBF24 |
| error | D92D48 | FF8A9A |
| info | 3B82F6 | 7C8CFF |
| onPrimary | FFFFFF | 060B14 |

## 8.3 توکن‌های اندازه تم Gemini

```text
gemini: screenPadding 18 ، contentGap 12 ، sectionGap 16 ، statCardHeight 124
        navHeight 76 ، cardElevation 6 ، cardBorderAlpha 0.45
        cornerSmall 16 ، cornerMedium 24 ، cornerLarge 32 ، cornerPill 40
```

## 8.4 قواعد

۱. فونت فارسی: وزیر (Vazirmatn) که در assets/fonts گذاشته می‌شود (مجوز آزاد). برای انگلیسی فونت پیش‌فرض سیستم.
۲. اندازه فونت‌ها: headlineLarge 28sp ، headlineMedium 24sp ، bodyLarge 16sp ، bodyMedium 14sp ، bodySmall 12sp ، labelMedium 12sp.
۳. ارتفاع دکمه 48 تا 52dp؛ ارتفاع فیلد ورودی 56dp.
۴. حداقل ناحیه لمس همه کنترل‌ها 48dp.
۵. حالت کنتراست: متن روی primary با onPrimary؛ نسبت کنتراست متن اصلی حداقل 4.5 به 1.
۶. ممنوع: Color(0x...) مستقیم یا dp مستقیم در کد صفحه‌ها (باید از توکن تم).
۷. تغییر حالت روشن / تاریک بدون راه‌اندازی مجدد و به صورت بلادرنگ اعمال می‌شود.
۸. رنگ‌های مرتبط با مرحله و سختی (نشان‌ها): سختی EASY با success ، MEDIUM با info ، HARD با warning ، VERY_HARD با error ؛ مرحله DAILY با primary ، WEEKLY با accentPurple ، MONTHLY با warning ، LEARNED با success.
۹. برنامه دارای پوسته رسمی و استاندارد `Gemini Future AI` با پشتیبانی کامل از هر دو حالت دارک و لایت است.
۱۰. مرجع متمرکز و قابل توسعه آیکون‌ها (`YadinIconSet` و `YadinIcons` در `YadinIcons.kt`): استفاده مستقیم از `Icons.*` در کد صفحات ممنوع است و تمامی آیکون‌ها باید از طریق قرارداد قابل بازنویسی `YadinIconSet` (`YadinTheme.icons` یا پل پویای `YadinIcons`) خوانده شوند (آزمون: `FactCheck`، فلش‌کارت: `Style`، روزانه: `Today`، هفتگی: `DateRange`، ماهانه: `CalendarMonth`، تصادفی (رندوم): `Shuffle`، یادگرفته: `Verified`، سختی آسان/متوسط/سخت/خیلی سخت: `CheckCircle`/`Tune`/`LocalFireDepartment`/`Bolt`، مهارت آزمون مبتدی/نرمال/حرفه‌ای: `Eco`/`Shield`/`WorkspacePremium`، و آمار کل کلمات/تمرین‌شده‌ها/تمرین‌نشده/یادگرفته: `LibraryBooks`/`AssignmentTurnedIn`/`HourglassEmpty`/`Verified`).
۱۱. معماری استاندارد و مستقل تم (`YadinThemeSpec` و `YadinThemeRegistry`): هر تم در برنامه باید رابط `YadinThemeSpec` را پیاده‌سازی کرده و در `YadinThemeRegistry` ثبت شود. کامپوزبل `YadinTheme(themeId, isDark)` موظف است بدون هیچ وابستگی هاردکد به یک تم خاص، مشخصات تم را بر اساس `themeId` از رجیستری واکشی کرده و رنگ‌ها، ابعاد، اشکال، سایز آیکون‌ها، مجموعه آیکون‌ها و تایپوگرافی آن تم را به صورت یکپارچه اعمال نماید.

---

7. **طراحی بصری متمایز و معماری استاندارد و مستقل تم (`YadinThemeSpec`, `YadinThemeRegistry` & `YadinIconSet`)**
   * **معماری ماژولار، مبتنی بر قرارداد و کاملاً مستقل تم (`ui/theme`)**:
     * `ThemeTokens.kt`: تعریف قرارداد استاندارد و مستقل هر تم (`interface YadinThemeSpec`)، رجیستری مرکزی و پویا برای ثبت و بازیابی تم‌ها (`object YadinThemeRegistry`)، توکن‌های رنگی شامل مدال‌های رتبه‌ای (`YadinColors`)، ابعاد (`YadinDimensions`)، اشکال هندسی (`YadinShapes`)، سایز آیکون‌ها (`YadinIconSizes`) و اکسسور سراسری `YadinTheme`.
     * `YadinIcons.kt`: تعریف قرارداد قابل ارث‌بری و بازنویسی مجموعه آیکون‌ها (`open class YadinIconSet`) همراه با پیاده‌سازی پیش‌فرض (`DefaultYadinIconSet`) و پل پویا (`object YadinIcons`) که به صورت زنده به مجموعه آیکون تم فعال متصل می‌شود.
     * `GeminiTheme.kt`: پیاده‌سازی مستقل و کامل تم Gemini بر پایه قرارداد `YadinThemeSpec` و مجموعه آیکون `GeminiIconSet`.
     * `YadinTheme.kt`: بازیابی پویا و بلادرنگ مشخصات کامل تم از `YadinThemeRegistry.getTheme(themeId)` بر اساس `themeId` و تزریق تمامی توکن‌ها، رنگ‌ها، ابعاد، اشکال، آیکون‌ها و تایپوگرافی اختصاصی تم به درخت رابط کاربری و Material 3.
     * `Color.kt`: تعریف توکن‌های پایه پالت رنگی (`YadinPalette`).
     * `Type.kt`: فونت رسمی و چشم‌نواز **وزیرمتن (Vazirmatn)** یکپارچه‌شده با سیستم تایپوگرافی Material 3.
   * **پوسته رسمی Gemini با هویت بصری مدرن و آینده‌نگر:**
     * **Gemini Future AI:** پوسته کیهانی سرمه‌ای-فیروزه‌ای با کارت‌های تمیز شیشه‌ای و تمرکز بر هوش مصنوعی آینده‌نگرانه.
   * پشتیبانی یکپارچه از حالت تاریک و روشن (Dark / Light Mode)، انتخاب پویا از رجیستری تم در تنظیمات، و پشتیبانی استاندارد از چینش راست‌به‌چپ (RTL).
   * آیکون رسمی سفارشی برنامه برگرفته از طراحی اختصاصی برند `YADIN`.

[فهرست فصل‌ها](#toc)

<a id="s9"></a>

# 9. تنظیمات

ذخیره در جدول settings (کلید و مقدار متنی). خواندن با Flow تا صفحه‌ها واکنشی باشند.

| کلید | نوع | پیش‌فرض | بازه |
|------|-----|---------|------|
| themeId | متن | gemini | gemini |
| isDark | بولی | true | |
| uiLanguage | متن | fa | fa، en |
| activePair | متن | es-fa | از language_pairs فعال |
| appLanguageDirection | متن | NORMAL | NORMAL، REVERSE |
| difficultyThreshold | عدد | 2 | 1 تا 5 |
| reviewAlgorithm | متن | FSRS | YADIN، SM2، FSRS |
| fsrsDesiredRetention | عدد اعشاری | 0.90 | 0.75 تا 0.97 |
| showCategoryInReview | بولی | false | |
| defaultQuizLevel | متن | BEGINNER | BEGINNER، NORMAL، PROFESSIONAL |
| defaultReviewMode | متن | FLASHCARD | FLASHCARD، QUIZ |
| maxReviewCards | عدد | 20 | 10 تا 100 |
| quizAutoAdvanceSeconds | عدد | 5 | 0 تا 10 |
| ttsEnabled | بولی | true | |
| ttsAutoPlay | بولی | true | |
| ttsSpeechRate | عدد اعشاری | 1.0 | 0.5 تا 2.0 |
| seedImported | بولی | false | |
| seedVersion | متن | 12598_v1.98.0 | |

مقدار خارج از بازه هنگام خواندن به نزدیک‌ترین مقدار مجاز محدود می‌شود (clamp).
تنظیم مقدار نامعتبر enum هنگام خواندن به پیش‌فرض برمی‌گردد.

---

[فهرست فصل‌ها](#toc)

<a id="s10"></a>

# 10. راهنمای داخل برنامه

در تنظیمات اندروید، راهنما شروع مطالعه، مقایسهٔ سه موتور، مسیر ۲۰ مرحله‌ای، فیلترها، سختی، مرور مرتبط، فهرست مهم و همگام‌سازی اختیاری را پوشش می‌دهد. «دربارهٔ یادین» مسیر بررسی به‌روزرسانی APK است. آموزش باید تفاوت حساب آنلاین با مطالعهٔ محلی و تفاوت دریافت بانک با ارسال پیشرفت را روشن کند.

[فهرست فصل‌ها](#toc)

<a id="s11"></a>

# 11. فهرست کامل تست‌ها



## 11.1 انتقال مرحله

| شناسه | مورد |
|-------|------|
| T-LT-01 | DAILY و درست ← WEEKLY و امروز+7 |
| T-LT-02 | WEEKLY و درست ← MONTHLY و امروز+30 |
| T-LT-03 | MONTHLY و درست ← LEARNED و تاریخ null |
| T-LT-04 | DAILY و غلط ← DAILY و امروز+1 |
| T-LT-05 | WEEKLY و غلط ← DAILY و امروز+1 |
| T-LT-06 | MONTHLY و غلط ← DAILY و امروز+1 |
| T-LT-07 | LEARNED با هر پاسخ ← LEARNED و null |
| T-LT-08 | نتیجه به آستانه سختی و سختی کلمه وابسته نیست (سختی خیلی سخت، پاسخ غلط، نتیجه همان) |
| T-LT-09 | عبور از ماه و سال (امروز آخرین روز سال) درست محاسبه شود |

## 11.2 سختی کلمه

| شناسه | مورد |
|-------|------|
| T-DF-01 | آستانه 1: یک پاسخ درست یک پله پایین |
| T-DF-02 | آستانه 1: یک پاسخ غلط یک پله بالا |
| T-DF-03 | آستانه 3: دو درست فقط شمارنده، سومی پله |
| T-DF-04 | آستانه 5: چهار غلط فقط شمارنده، پنجمی پله |
| T-DF-05 | درست شمارنده غلط را صفر می‌کند و برعکس |
| T-DF-06 | EASY با درست‌ها پایین‌تر نمی‌رود |
| T-DF-07 | VERY_HARD با غلط‌ها بالاتر نمی‌رود |
| T-DF-08 | رسیدن به VERY_HARD پرچم را 1 می‌کند و دیگر 0 نمی‌شود |
| T-DF-09 | تغییر پله هر دو شمارنده را صفر می‌کند |
| T-DF-10 | آستانه خارج از بازه به 1..5 محدود می‌شود |
| T-DF-11 | سختی هیچ اثری روی مرحله ندارد |
| T-DF-12 | سختی جهت NORMAL روی جهت REVERSE اثر نمی‌گذارد |

## 11.3 ثبت پاسخ

| شناسه | مورد |
|-------|------|
| T-SA-01 | ثبت موفق: هر سه (کارت، سختی، تاریخچه) در یک تراکنش |
| T-SA-02 | خطا در میانه ← هیچ تغییری ماندگار نشود |
| T-SA-03 | تلاش تکراری با همان (جلسه، شناسه تلاش) ← DUPLICATE_ATTEMPT و بدون تغییر |
| T-SA-04 | پاسخ دوم همان کارت در همان روز ← ALREADY_REVIEWED_TODAY |
| T-SA-05 | همان واژه در جهت دیگر همان روز مجاز |
| T-SA-06 | کارت غیر سررسید ← NOT_DUE |
| T-SA-07 | نبودن کارت ← DATA_INTEGRITY_ERROR و ساخته نشدن خودکار |
| T-SA-08 | مفهوم غیرفعال ← CONCEPT_INACTIVE |
| T-SA-09 | مرور LEARNED: مرحله ثابت، سختی عوض می‌شود، تاریخچه ثبت می‌شود |
| T-SA-10 | stageBefore درست ثبت می‌شود |

## 11.4 صف مرور

| شناسه | مورد |
|-------|------|
| T-Q-01 | موعد آینده انتخاب نمی‌شود |
| T-Q-02 | سررسید امروز انتخاب می‌شود |
| T-Q-03 | LEARNED در DAILY/WEEKLY/MONTHLY/RANDOM نیست |
| T-Q-04 | LEARNED فقط در نوع LEARNED |
| T-Q-05 | مفهوم غیرفعال انتخاب نمی‌شود |
| T-Q-06 | مفهوم مرور‌شده امروز انتخاب نمی‌شود |
| T-Q-07 | فیلتر دسته (چندانتخابی، یکی از چند دسته) |
| T-Q-08 | فیلتر سختی چندانتخابی |
| T-Q-09 | فیلتر برچسب |
| T-Q-10 | فقط کارت‌های جهت انتخابی |
| T-Q-11 | RANDOM فقط داخل مجموعه واجد شرایط |
| T-Q-12 | ترتیب DAILY بر اساس موعد سپس شناسه |
| T-Q-13 | برش maxCards و محدود شدن به 1..100 |
| T-Q-14 | خروجی خالی خطا نیست |
| T-Q-15 | الگوریتم هیچ داده‌ای تغییر نمی‌دهد |
| T-Q-16 | شمارنده خانه دقیقاً برابر اندازه صف بدون برش |
| T-Q-17 | مفهوم بدون محتوا برای جفت فعال انتخاب نمی‌شود |

## 11.5 آزمون

| شناسه | مورد |
|-------|------|
| T-QZ-01 | همیشه چهار گزینه و دقیقاً یک پاسخ صحیح |
| T-QZ-02 | سه گزینه غلط یکتا |
| T-QZ-03 | گزینه غلط از همان مفهوم نیست |
| T-QZ-04 | گزینه‌ای با canonicalKey تکراری با پاسخ حذف می‌شود |
| T-QZ-05 | چند معنی همان مفهوم یک گزینه واحد |
| T-QZ-06 | بانک کمتر از چهار مفهوم ← FlashcardFallback |
| T-QZ-07 | سطح EASY: ترجیح گزینه بدون دسته و نوع مشترک |
| T-QZ-08 | سطح MEDIUM: دسته مشترک و نوع متفاوت |
| T-QZ-09 | سطح HARD: دسته و نوع مشترک و بیشترین شباهت |
| T-QZ-10 | کمبود لایه ← استفاده از لایه جایگزین |
| T-QZ-11 | گزینه‌های غلط قبلی همان جلسه ترجیح داده نمی‌شوند ولی در کمبود مجازند |
| T-QZ-12 | سختی کلمه روی گزینه‌ها اثر ندارد |
| T-QZ-13 | جهت REVERSE: گزینه‌ها از زبان مبدأ |
| T-QZ-14 | ترتیب گزینه‌ها تصادفی است (آماری) |
| T-QZ-15 | کارایی: بانک 6000 مفهوم، ساخت سؤال زیر 150 میلی‌ثانیه روی JVM |
| T-QZ-16 | شباهت: مقادیر مرجع (tokenSim، levSim، bigramSim) |
| T-QZ-17 | فال‌بک اکید به فلش‌کارت در کمبود گزینه‌های انحرافی و ممانعت از پر کردن تصادفی گزینه‌ها با داده مخدوش (ISS-18) |

## 11.6 پارسر

| شناسه | مورد |
|-------|------|
| T-P-01 | سطر «واژه → ترجمه» |
| T-P-02 | مدخل شماره‌دار با پرش شماره |
| T-P-03 | مبدأ و ترجمه در دو خط |
| T-P-04 | مدخل چندخطی |
| T-P-05 | چند ترجمه (چند خط و جداکننده‌ها) |
| T-P-06 | یادداشت و نکته گرامری و تجزیه چسبیده به مدخل |
| T-P-07 | ترجمه بدون مبدأ ← هشدار ORPHAN_TRANSLATION |
| T-P-08 | مبدأ بدون ترجمه ← ORPHAN_SOURCE و اعتماد پایین |
| T-P-09 | خط ناشناخته ← هشدار |
| T-P-10 | خط # و // نادیده |
| T-P-11 | حفظ لهجه‌ها و پرانتز |
| T-P-12 | ادغام مدخل‌های کاملاً تکراری |
| T-P-13 | ترجمه قبل از مبدأ (جفت‌شدن با مدخل بعد) |
| T-P-14 | classifyEntry بر اساس تعداد کلمه |
| T-P-15 | ZWNJ داخل کلمه حفظ و در ابتدا و انتها حذف |
| T-P-16 | تفکیک هوشمند اسلش در عبارات مرکب (مانند «کسی/چیزی») بدون خرد شدن عبارت (ISS-19) |
| T-P-17 | ثبت خطوط تفکیک (Breakdown) درون مدخل جاری بدون تخلیه یا اتمام زودهنگام ورودی (ISS-19) |

## 11.7 ورود

| شناسه | مورد |
|-------|------|
| T-I-01 | سیاست SKIP |
| T-I-02 | سیاست MERGE فقط ترجمه جدید اضافه می‌کند |
| T-I-03 | MERGE بدون ترجمه جدید ← بدون تغییر |
| T-I-04 | سیاست REPLACE ترجمه‌ها را جایگزین و کارت‌ها را حفظ می‌کند |
| T-I-05 | سیاست KEEP_SEPARATE |
| T-I-06 | چند دسته |
| T-I-07 | چند ترجمه |
| T-I-08 | یادداشت |
| T-I-09 | اعتماد پایین ← import_review_items |
| T-I-10 | Conflict ← بدون ادغام خودکار |
| T-I-11 | CSV: عنوان، جداکننده‌های مختلف، نقل‌قول |
| T-I-12 | JSON: هر دو شکل و رد فایل پشتیبان |
| T-I-13 | XLSX: خواندن shared strings و inline |
| T-I-14 | SQLite: قالب یادین و فلش‌لرن |
| T-I-15 | شکست یک دسته، دسته‌های دیگر ماندگار |
| T-I-16 | تطابق کانونیکال ورود داده منحصراً با مفاهیم فعال (active=1) و ممانعت از احیای واژگان حذف‌شده (ISS-20) |

## 11.8 بانک اولیه

| شناسه | مورد |
|-------|------|
| T-S-01 | شمار مفاهیم و ترجمه‌های واردشده با بستهٔ همان ساخت برابر باشد. |
| T-S-02 | مفاهیم غیرفعال وارد نشوند |
| T-S-03 | ادغام تکراری‌ها با فایل ساختگی دارای مبدأ تکراری |
| T-S-04 | نگاشت دسته‌ها طبق جدول 14.1 |
| T-S-05 | هر مفهوم دو کارت |
| T-S-06 | یادداشت نمونه اولیه حذف شود |
| T-S-07 | قطع در میانه ← اجرای بعدی از نو و بانک ناقص نماند |
| T-S-08 | اجرای دوباره seed اگر seedImported=true اتفاقی نمی‌افتد |

## 11.9 پشتیبان و بازیابی

| شناسه | مورد |
|-------|------|
| T-B-01 | پشتیبان VOCABULARY فقط بخش‌های خودش |
| T-B-02 | پشتیبان PROGRESS |
| T-B-03 | پشتیبان FULL |
| T-B-04 | رفت و برگشت FULL ← داده یکسان |
| T-B-05 | اعتبارسنجی هر دوازده مورد با فایل خراب |
| T-B-06 | فایل خراب ← دیتابیس بدون تغییر |
| T-B-07 | MERGE واژگان: فقط ترجمه جدید |
| T-B-08 | REPLACE واژگان: جایگزینی مفاهیم با حفظ قطعی پیشرفت لایتنر کاربر (گارد hasProgressInData - تصمیم D40 / ISS-17) |
| T-B-09 | MERGE پیشرفت: قانون جدیدتر برنده و بازنگاشت شناسه‌ها با RestoreContext (ISS-17) |
| T-B-10 | REPLACE پیشرفت |
| T-B-11 | ردیف پیشرفت بدون مفهوم رد و گزارش شود |
| T-B-12 | شکست وسط ← ROLLBACK |
| T-B-13 | پشتیبان ایمنی اضطراری خودکار (Safety Backup) پیش از اعمال تغییرات با چرخش ۳ نسخه (ISS-17) |
| T-B-14 | بازیابی بدون انتخاب روش انجام نشود (UI) |
| T-B-15 | اجرای I/O و نوشتن استریم‌های پشتیبان و بازیابی بر روی Dispatchers.IO بدون مسدودسازی UI (ISS-31) |

## 11.10 آمار، رگبار، دستاورد

| شناسه | مورد |
|-------|------|
| T-ST-01 | شاخص‌ها روی مجموعه کوچک با مقادیر دقیق |
| T-ST-02 | مفاهیم غیرفعال شمرده نمی‌شوند |
| T-ST-03 | آمار هر جهت جدا |
| T-ST-04 | رگبار: امروز، دیروز، شکاف |
| T-ST-05 | رگبار: بدون پاسخ ساخته نمی‌شود |
| T-ST-06 | رگبار: منطقه زمانی |
| T-AC-01 | هر دستاورد در مرز |
| T-AC-02 | فقط یک‌بار باز شدن |
| T-PG-01 | درصد پیشرفت مقادیر مرجع |

## 11.11 تنظیمات، داده و مهاجرت

| شناسه | مورد |
|-------|------|
| T-SE-01 | clamp مقادیر |
| T-SE-02 | enum نامعتبر ← پیش‌فرض |
| T-RF-01 | Refresh تکرارپذیر |
| T-RF-02 | بازنویسی translationIndex |
| T-IN-01 | EnsureStates |
| T-IN-02 | ValidateIntegrity هر کد |
| T-MG-01 | تست مهاجرت Room (ابزاری) برای هر نسخه |

## 11.12 تست‌های رابط (ابزاری)

| شناسه | مورد |
|-------|------|
| T-UI-01 | جهت RTL/LTR وارونه نیست |
| T-UI-02 | تغییر تم و حالت تاریک |
| T-UI-03 | جریان کامل فلش‌کارت تا نتایج |
| T-UI-04 | جریان کامل آزمون تا نتایج |
| T-UI-05 | افزودن واژه تکی |
| T-UI-06 | کتابخانه: جستجو و فیلتر روی کل بانک منتشرشده با اسکرول تدریجی نامحدود (Paging) روان |
| T-UI-07 | راه‌اندازی اول با بانک اولیه |
| T-UI-08 | فیلتر ۴ سطح سختی و فیلتر واژگان غیرفعال همراه با دکمه اختصاصی فعال‌سازی مجدد در کتابخانه (ISS-02) |
| T-UI-09 | انتخابگر سیستمی فایل (SAF) در ورود گروهی واژگان برای XLSX, CSV, JSON, TXT (ISS-03) |
| T-UI-10 | تنظیمات سرعت TTS، تاخیر عبور خودکار آزمون، و پاکسازی قطعی غیرفعال‌ها در SettingsScreen (ISS-06) |

---

## آزمون‌های یکپارچه · ده معیار پذیرش نهایی (Acceptance Criteria)

پیش از اعلام آمادگی انتشار، هر ۱۰ سناریوی زیر باید با موفقیت تست و تأیید شوند:
1. دو کاربر روی یک دستگاه وارد حساب‌های متفاوت شوند و اطلاعات شخصی یکدیگر را نبینند.
2. یک کاربر روی دو دستگاه وارد شود و اطلاعات حسابش مستقل از دستگاه باقی بماند.
3. تغییر واژگان توسط مدیر منتشر شود و دستگاه آنلاین آن را دریافت کند.
4. دستگاه آفلاین همچنان تمام قابلیت‌های محلی را داشته باشد.
5. دستگاه پس از چند هفته آفلاین بودن بتواند تغییرات را بدون از دست دادن اطلاعات دریافت کند.
6. قطع اینترنت وسط Sync موجب ثبت ناقص `revision` نشود.
7. ارسال دوباره یک رویداد (`operation_id` تکراری) باعث ثبت تکراری آن نشود (`Idempotency`).
8. غیرفعال‌کردن حساب توسط مدیر، دسترسی API و `Refresh Token`های آن را فوراً متوقف کند.
9. کاربر عادی نتواند با دستکاری درخواست API به اطلاعات کاربران دیگر یا امکانات مدیریتی دسترسی پیدا کند.
10. ارتقای Room از هر نسخهٔ پشتیبانی‌شده تا طرح فعلی، دادهٔ قبلی را حفظ کند.

---

[فهرست فصل‌ها](#toc)

<a id="s12"></a>

# 12. وب، حساب و همگام‌سازی

برای تغییر روی گوشی، ابتدا ثبت محلی، سپس صف ارسال، تأیید سرور و دریافت تغییرات را پیگیری کنید. در وب، وضعیت ذخیره‌شدهٔ مرورگر و نشانگر دریافت حساب را نیز بررسی کنید. همگام‌سازی حساب نباید به انتشار کلمات عمومی وابسته باشد.

## 1. Architecture & Routing

| Route / Asset | Served By | Behavior |
|---|---|---|
| `GET /` and `GET /index.php` (e.g. `https://yadin.manico.es/yadin/`) | `App::renderWebShell()` (`src/App.php`) | Serves `/web/index.html` with server-injected `<meta name="yadin-base">`, asset prefixes + automatic `?v=<hash>` cache-busting, strict `Content-Security-Policy` (`script-src 'self' https://accounts.google.com/gsi/client` with zero `'unsafe-inline'`/`'unsafe-eval'`), `X-Frame-Options: DENY`, and `X-Content-Type-Options: nosniff`. |
| `/web/*` (`css/app.css`, `js/**/*.js`, `favicon.svg`, `manifest.webmanifest`) | Apache static files (`.htaccess`) | Served directly with `Cache-Control: no-cache, must-revalidate` for `.js`/`.css` (preventing stale mobile browser caches after deploy), while internal directories (`android-reference`, `bin`, `bootstrap`, `database`, `docs`, `src`, `storage`, `tests`, `vendor`, `.env`) remain HTTP 403 blocked. |
| `/api/v1/*` | PHP API `Router` (`src/App.php`) | Strictly JSON API (unknown `/api/*` routes always return JSON 404, never HTML). |

### Directory Layout (`/web/`)

```text
web/
├── index.html                  # RTL Persian app shell with a brief loading state
├── favicon.svg                 # Vector app icon
├── manifest.webmanifest        # Installable PWA manifest
├── css/
│   └── app.css                 # Android GeminiTheme-aligned light/dark RTL+LTR design system (5 palettes, gradient-bordered cards, pastel tiles, mobile-first + intact desktop layout)
└── js/
    ├── main.js                 # App controller, routing, Google Sign-In hydration, instant-apply settings patcher, keyboard shortcuts, sync orchestration, safe render/boot error fallback
    ├── domain/
    │   ├── clock.js            # Exact port of Android ClockAndDayMath.kt + UUID v4
    │   ├── algorithms.js       # Exact port of Leitner, SM-2, FSRS-4.5, Difficulty, QuizDistractorScorer, Achievements
    │   ├── vocabularyParser.js           # Exact port of Android VocabularyParser.kt + core TextUtilities.kt for multi-line & inline batch import
    │   ├── vocabularyAudit.js            # Exact port of Android VocabularyAuditService.kt for smart pre-scan, text cleanup & duplicate merge
    │   ├── vocabularyDifficultyAudit.js  # Monotonic D62–D69 difficulty calibration audit & calibrated map (1,612 entries)
    │   ├── stageClassifier.js            # Spanish-first 20-stage runtime fallback classifier for unseen global concepts
    │   └── priorityPilot.js              # Full 20-stage learning progression catalog (13,465 concepts across stages 1..20) + dynamic fallback
    ├── core/
    │   ├── api.js              # /api/v1 client, persistent deviceUuid, single-flight 401 refresh rotation, /auth/config, /auth/google, /vocabulary/relations, /app/version
    │   ├── db.js               # IndexedDB cache (yadin_web_v3) with userId-scoped personal stores (including focusConcepts & personalRelations) & quarantine
    │   ├── dom.js              # Safe DOM builder (textContent + createElementNS; zero innerHTML), clean Persian digits, Android browser detector + 7-day snooze, SVG icon registry, Spanish TTS
    │   ├── reviewEngine.js     # Session builder (Focus/Category/Difficulty filters, free-practice bypass), 4-option quiz generator, answer processor, dashboard stats
    │   └── sync.js             # Two-way global/personal/learning/focus/relations/settings sync & conflict reconciliation
    └── ui/
        ├── views.js            # Login (lazy Google Identity Services sign-in/free-signup + username/password), Android-only top floating install capsule, GeminiTheme Home Dashboard (with Priority Focus card), Library (focus stars, word detail relations graph editor), Progress, Settings
        ├── reviewViews.js      # GeminiTheme Review Setup (Focus Pool + Free Practice, live counts), Flashcard & Quiz Study (star toggles, related concepts)
        └── adminView.js        # Admin Staged Global Release Queue, Difficulty Calibration trigger, User CRUD, password reset, verified seed import, Android OTA Release Manifest Manager
```

### Android `GeminiTheme` Mobile Web UI Parity

On mobile viewports (`<= 860px`), all five primary screens (`خانه`, `مرور`, `کتابخانه`, `پیشرفت`, `تنظیمات`) match the Android `GeminiTheme` visual system while keeping the desktop (`> 860px`) sidebar + topbar layout untouched:

- **Shared Design Tokens & Surfaces**: Gradient-bordered, soft-tinted `.gemini-card` containers (`24px` radius) across all 5 color palettes (`gemini`, `ocean`, `emerald`, `sunset`, `royal`) in both Light and Dark mode, clean Persian numerals (`useGrouping: false`, matching Android `۱۳۳۰۷` / `۱۰۲۹۳`), Material-style SVG icon registry built exclusively via `createElementNS` (zero UI emojis, zero `innerHTML`), and a soft Gemini-tinted 5-tab bottom navigation bar with a GraduationCap icon for `مرور` and a pill active indicator.
- **Android-Browser Top Floating Install Capsule (`.android-top-install-pill`)**: Rendered exclusively on Android mobile web browsers (never on iOS, desktop browsers, or already-installed standalone PWA windows) at the top of the Login/Home viewport, displaying the live version fetched from `GET /api/v1/app/version` with a direct `نصب` APK download link, an immediate «نصب دارم ✓» dismissal option, and version-aware memory (`localStorage`) that permanently silences the notification for the installed/dismissed `versionCode` until a newer Android build is released on the server.
- **Home (`خانه`)**: Android brand header (`.gemini-logo-square` sparkles + «یادین» + tappable direction switcher + golden streak pill), a **Priority Focus Pool («مخزن کلمات مهم»)** quick-access card with starred counter and direct free-practice/library buttons, three 4-column pastel summary cards (`خلاصه وضعیت کلمات`, `مراحل یادگیری لایتنر` with ready/total counts, `طیف دشواری کلمات`), and quick-start review CTA.
- **Review Setup (`مرور`)**: Native `.screen-head` header, modular `.gemini-card` panels including **Focus Pool source selector** (`فقط کلمات مهم / ستاره‌دار` with toggle between `مرور زمان‌بندی‌شده (سررسیدها)` and `مرور آزاد (همه کلمات مهم بدون قفل روزانه)`), flashcard/quiz & quiz difficulty selectors, FSRS/SM-2/Leitner live tiles, Category/EntryType dropdowns, 4-col multi-select difficulty tiles, session size pills (`۱۰/۲۰/۳۰/۵۰/۱۰۰`), and CTA `شروع مرور (X از Y واژه)`.
- **Library (`کتابخانه`)**: Header with purple «پالایش و ادغام» pill, full-width pill search bar, quick-filter chip (`فقط کلمات مهم ★`), 2×2 white rounded filter cards (`وضعیت`, `مرحله مرور`, `سطح سختی`, `دسته‌بندی موضوعی`), independent `.gemini-card.word-card` items (star toggle, relation-count pill, Spanish/Iranian flags, Persian translation, stage & difficulty badges, TTS speaker), Word Detail modal with a single clean Focus Pool toggle + note editor and interactive **Semantic Relations (`واژگان مرتبط`)** + inline `+ افزودن ارتباط` target picker, and a mobile floating `+` FAB.
- **Progress (`پیشرفت`)**: Golden streak strip, 3-col summary card, weighted Leitner stability 360° SVG donut gauge (`شاخص پایداری و ماندگاری حافظه` with `100/80/60/35` weights + young/mature review retention & 4-item legend), dual-segment capsule bar chart (`فعالیت مرور`) with Persian weekday labels and `هفتگی / ۲ هفته / ماهانه` toggles, cumulative 3-col upcoming forecast (`پیش‌بینی موعد مرورهای آینده` including overdue due cards), color-coded Leitner & difficulty progress bars, peak study hour & learned-based topic mastery (`میزان تسلط به تفکیک موضوعات`), 4-period accuracy, and tiered Bronze/Silver/Gold/Platinum achievement cards.
- **Settings (`تنظیمات`)**: Modular `.gemini-card` sections for theme/palette, study direction, algorithm/retention, TTS, connected devices, **Android Native App Status (`اپلیکیشن اندروید یادین`)** with toggle between installed/uninstalled and direct APK download, expandable **About & Comprehensive Guide** (including an interactive breakdown of all **20 learning stages**), and backup/restore (JSON **v3** including `focusConcepts` and `personalRelations`, plus CSV export with `GrammarRole`, `IsNegative`, and `Focused` columns) with toggles/selectors that persist immediately to IndexedDB and enqueue background cloud sync (`actions.updateSettingPatch`) without manual "Save" button friction.
- **Admin Panel (`مدیریت`)**: Includes the **Android OTA Release Manifest Manager (`مدیریت انتشار نسخه اندروید (OTA)`)** card (`PUT /api/v1/admin/app/version`) to publish new Android `versionCode` / `versionName` / mandatory flags / Persian release notes with automatic server-side APK size & SHA-256 detection.

---

## 3. Offline Caching, Multi-Device Sync & User Isolation

- **Global Vocabulary Cache**: Shared read-only IndexedDB stores (`globalConcepts`, `globalCategories`) downloaded once via `/api/v1/vocabulary/snapshot`, incrementally updated via `/api/v1/vocabulary/changes` whenever `/api/v1/vocabulary/manifest` advances (with automatic snapshot refresh across baseline rev `126`), and kept synchronized with `/api/v1/vocabulary/relations` (`_syncGlobalRelations`).
- **Strict Per-User Isolation**: Every personal IndexedDB store (`personalConcepts`, `personalCategories`, `learningStates`, `difficultyStates`, `reviewSessions`, `reviewSessionItems`, `reviewHistory`, `achievements`, `focusConcepts`, `personalRelations`, `settings`, `pendingOps`, `syncMeta`) is partitioned by `userId` (`user.id`). Switching accounts on the same browser never leaks another user's private words, focus stars, personal relations, progress, or settings.
3. **Two-Way Sync & Conflict Reconciliation**:
   - Every study answer updates local IndexedDB immediately and queues idempotent operations (`operationId` UUID v4, append-only `reviewAttemptId` UUID v4).
   - `YadinSyncManager.syncAll()` pushes queued operations to `POST /api/v1/sync/push` and pulls updates from `GET /api/v1/sync/pull` (cursor-paginated).
   - Stale-version `conflict` responses and pulled changes (`_applyPulledChange`) enforce `clientUpdatedAt` LWW protection against unpracticed or older `learning_state`/`difficulty_state` overwrites and recover missing `nextReviewDay` values while keeping append-only review history intact.
4. **Device Session & Token Security**:
   - Each browser generates a persistent `deviceUuid` and signs in as `platform: "web"`.
   - Expired access tokens trigger a single-flight `POST /api/v1/auth/refresh` rotation lock so parallel API calls never cause false reuse revocations.
   - Users can inspect and revoke active Android and Web devices from **Settings -> Connected Devices**.

---

## 4. Keyboard Shortcuts & Speech Synthesis

During active review sessions on desktop keyboards:

- **Flashcard mode**:
  - `Space` / `Enter`: Reveal answer (flip card)
  - `1`–`4` (SM-2 / FSRS): Rate `Again` (`1`), `Hard` (`2`), `Good` (`3`), `Easy` (`4`)
  - `1` / `2` (Leitner): Mark Wrong (`1`) or Correct (`2`)
- **Quiz mode**:
  - `1`–`4`: Select option 1–4
  - `Space` / `Enter`: Proceed to next question after answering
- **Pronunciation**: Built-in Web Speech API (`speechSynthesis`, `es-ES`) button for Spanish terms and examples when supported by the browser.

---

## 5. Security Controls

- **Zero Untrusted HTML Injection**: Every view constructs DOM nodes exclusively via `el()` (`textContent`) with zero `innerHTML`, `outerHTML`, `insertAdjacentHTML`, or `eval()`.
- **Strict CSP**: Served with `script-src 'self' https://accounts.google.com/gsi/client`, `style-src 'self' https://accounts.google.com/gsi/style`, `frame-src https://accounts.google.com/gsi/`, `connect-src 'self' https://accounts.google.com/gsi/`, `img-src 'self' data: https://*.googleusercontent.com`, `object-src 'none'; frame-ancestors 'none'; base-uri 'self'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, and `Referrer-Policy: no-referrer`.
- **Safe Subdirectory Base Injection**: `App::renderWebShell()` strips any characters outside `[A-Za-z0-9._/-]` and HTML-escapes the resolved base path before injecting `<meta name="yadin-base">` and asset URLs.
- **Google Free Self-Signup, Admin Provisioning & One-Time Setup Wizard**: Passwordless **Google Sign-In** (`GET /api/v1/auth/config` + `POST /api/v1/auth/google`) lazily loads Google Identity Services on the login screen and lets new users register automatically on the `free` plan while preserving existing email/password login and linking matching verified emails seamlessly (manual password signup stays disabled; administrators manage accounts in **Admin Panel**). On a brand-new server with zero admins, the login screen checks `GET /api/v1/admin/setup/status` and presents a guarded **Initial Setup Wizard** (`POST /api/v1/admin/setup`) protected by `ADMIN_BOOTSTRAP_TOKEN`, with a browser-local `crypto.getRandomValues()` strong password generator & copy button. Once the first administrator is created, setup locks permanently (`409`). When an administrator signs in with an empty vocabulary database, a one-click banner imports the SHA-256-verified seed from `.htaccess`-protected `storage/seed/` (when present on host).
- **Admin Staged Global Vocabulary Editing & Manual Batch Release**: Administrators can click any global concept in **Library** to stage an edit (preserving `public_id`, alternate Spanish forms, multiple ordered Persian translations, per-translation notes, category, entry type, and difficulty) or stage an archive tombstone, and can stage new, audited/merged, calibrated, or promoted global words singly, via **Batch Import**, via **Smart Library Audit & Merge** (`GLOBAL_QUEUE`), via **Difficulty Calibration** (`PUT /api/v1/admin/vocabulary/drafts/batch`), or via **Promote Personal Library** from either **Library** or the **Admin Panel** staging card. All pending changes are stored server-side in `admin_vocabulary_drafts` (shared across admin devices) without incrementing `revisionNumber`. A live topbar pill shows the pending change count; clicking **Publish New Version** in **Admin Panel** atomically releases the entire batch as ONE single `revisionNumber + 1` so Web and Android clients incrementally pull only the changed records via `/api/v1/vocabulary/changes`.

---

## شروع نسخه وب و تغییر اشتراک — ۲۰۲۶/۱۲/۱۲

در شروع، بررسی حساب و خواندن داده‌های مرورگر هم‌زمان انجام می‌شوند. تا روشن شدن وضعیت کتابخانه، داشبورد تعداد ساختگی یا پیشنهاد دریافت کلمات نشان نمی‌دهد. تعداد کلمات از داده‌های کتابخانه به دست می‌آید. دریافت دستی کلمات در بخش مدیریت در دسترس است.

برای نسخه یکسان، همگام‌سازی می‌تواند از فهرست خوانده‌شده در حافظه استفاده کند. نشانگر global_complete_snapshot_rev دریافت کامل نسخه را ثبت می‌کند تا نبود اطلاعات دستوری به تنهایی باعث تکرار دریافت نشود. خالی بودن فهرست با وجود کلمات روی سرور همچنان به دریافت نیاز دارد.

در مدیریت اشتراک، برای تبدیل اشتراک نامحدود به مدت‌دار، مدیر مدت انتخابی را در پیام فارسی می‌بیند. انصراف هیچ درخواستی نمی‌فرستد. پس از تأیید، confirmDowngrade همراه درخواست ارسال می‌شود. کنترل سرور برقرار است.

برای آزمون، ورود با مرورگر خالی و ورود مجدد با همان نسخه را بررسی کنید. در حساب آزمایشی نامحدود، تغییر به ۳۰ روز را یک بار لغو کنید و بار دیگر در محیط آزمایشی تأیید کنید.

## نگاشت موتورهای مطالعه و کتابخانه در وب


All scheduling, difficulty, quiz distractor, streak, and achievement calculations in `web/js/domain/` mirror the Kotlin reference implementations under `android-reference/`:

- **Leitner (`LearningTransition`)**: `DAILY -> WEEKLY (+7d) -> MONTHLY (+30d) -> LEARNED (null)`, wrong resets to `DAILY (+1d)`.
- **SM-2 (`Sm2Algorithm`)**: Exact easiness factor formula (`MIN_EASINESS_FACTOR = 1.3`), initial intervals (`1 / 2 / 4` days), monotonic interval previews (`again <= hard < good < easy`), `mapIntervalToStage`, and `resolveEffectiveState` cross-algorithm bridging.
- **FSRS (`FsrsAlgorithm`)**: Exact FSRS-4.5/5 parameter vector `W[0..16]`, retrievability decay `F = 19/81, C = -0.5`, configurable `desiredRetention` (`0.75..0.97`, default `0.90`), monotonic rating previews, and SM-2/Leitner bridging.
- **Difficulty (`DifficultyCalculator`)**: Configurable consecutive threshold (`1..5`, default `3`), `HARD`-rating progression, and monotonic `hasReachedVeryHard` preservation.
- **Quiz Distractors (`QuizDistractorScorer`)**: Persian Arabic-character normalization, grammar clarifier stripping, plural/suffix stemming, semantic collision rejection, 55% lexical / 25% category / 20% entry-type confusability scoring, and level ranking (`BEGINNER`, `NORMAL` targeting `0.52`, `PROFESSIONAL`).
- **Direction Independence & Word Detail Parity**: `NORMAL` (Spanish -> Persian) and `REVERSE` (Persian -> Spanish) maintain completely independent `learning_state` and `difficulty_state` records, and the Library word detail modal (`buildWordDetailModal`) renders stage, `nextReviewDay` (`formatWebDueText`), and difficulty independently for both directions.
- **Local Calendar Day (`ClockAndDayMath`)**: Records local `YYYY-MM-DD` dates (`reviewedDay`, `nextReviewDay`, `lastReviewedDay`) verbatim for accurate streaks across time zones.
- **Achievements (`AchievementTierEvaluator` & `reconcileAchievementsFromLocalDb`)**: Full 20-achievement catalog across 5 categories (`VOCABULARY`, `STREAK`, `RETENTION`, `HARD_WORDS`, `QUIZ`) with Bronze/Silver/Gold/Platinum tiers, automatically reconciled after startup, cloud sync, backup restore, Progress view navigation, and review session completion.
- **Batch Vocabulary Import (`vocabularyParser.js`)**: Exact port of Android `VocabularyParser.kt` and `TextUtilities.kt` powering Library & Admin **Batch Import** (`buildBatchImportModal` + `batchImportWords` / `batchImportGlobalDrafts` / `batchImportPersonalWords`). Supports multi-line blocks (Spanish line followed by 1–N Persian meaning lines), all inline cross-language delimiters (`-`, `–`, `—`, `:`, `=`, `->`, `→`, `/`, `;`, CSV/TSV, `word (معنی)`), reversed Persian-Spanish pairs, numbering/comments/separators, metadata & notes (`نکته:`, `توضیح:`, `مثال:`, `تجزیه:`, `حالت دیگر:`, `nota:`, etc.), parenthesis-safe comma splitting, Arabic-to-Persian character & ZWNJ normalization, Spanish inverted punctuation normalization, automatic `WORD`/`PHRASE`/`SENTENCE` classification, live extraction preview with warnings and duplicate badges (including staged drafts), and configurable duplicate policies (`MERGE`, `SKIP`, `SEPARATE`). For **Admin** users, Batch Import defaults to staging entries directly into the server-side **Pending Global Release Queue** (`admin_vocabulary_drafts`, restricted to global categories) with an optional toggle to Personal Library; regular non-admin users import into Personal Library.
- **Smart Library Audit & Merge (`vocabularyAudit.js`)**: Exact pure-JS port of Android `VocabularyAuditService.kt` + `LibraryAuditDialog` (`buildLibraryAuditModal` + `applyLibraryAuditPlan`). Runs a zero-mutation **Pre-Scan** followed by a tabbed UI (**Summary & Deterministic Actions** + **Manual Review Queue**) inside a fixed-header/sticky-footer single-scroll dialog with in-place DOM updates (preventing scroll jumps when reviewing large batches) and **Scope-Aware Apply**: cleans numbering/bullets/quotes, repairs Spanish `¿`/`¡` punctuation, extracts parenthetical Persian/POS notes, normalizes Arabic-to-Persian glyphs & ZWNJ, and merges duplicate entries (definite article aware `El/La`, accent-only variants while protecting diacritical minimal pairs such as `si/sí`, slash dual forms, singular/plural pairs moving plurals to notes, and masculine/feminine pairs while protecting false gender pairs such as `el caso/la casa`) while preserving `grammarRole` and `isNegative` metadata. In `PERSONAL` scope, merges preserve the highest Leitner stage and sync via two-way outbox; for Admins in `GLOBAL_QUEUE` scope, the scan overlays active `admin_vocabulary_drafts` and stages cleaned/merged primary concepts (`upsert`) and redundant duplicates (`delete`) without incrementing the global revision until manually published.
- **Promote Personal Library to Global Queue (Admin)**: Via Library toolbar, Audit modal, or Admin Panel (`buildPromotePersonalToGlobalModal` + `promotePersonalToGlobalDrafts`), Administrators can selectively promote personal words (all pre-checked by default with Select All / Deselect All and live search) directly into `admin_vocabulary_drafts` with `MERGE`/`SKIP`/`SEPARATE` duplicate policies, global category fallback, fresh UUID minting for new global drafts (avoiding `409` owner conflicts), and an optional post-staging personal cleanup toggle (unchecked by default).
- **Global Difficulty Calibration (`vocabularyDifficultyAudit.js`)**: Admin tool accessible via **«کالیبراسیون سطح سختی 🎯»** in the Admin Panel (`buildDifficultyCalibrationModal` + `stageDifficultyCalibrationBatch`). Evaluates active global concepts (skipping concepts already staged for `delete` in `admin_vocabulary_drafts`) against the verified `CALIBRATED_DIFFICULTY_MAP` (`1,612` monotonic upgrades derived from the live snapshot under rules `D62–D69`) plus deterministic `D62–D69` structural heuristics for any uncalibrated `EASY`/`MEDIUM` entries, never downgrading `HARD`/`VERY_HARD`. Previews per-transition counts and example diffs with bilingual reason chips, and stages all approved updates into `admin_vocabulary_drafts` via chunked atomic calls to `PUT /api/v1/admin/vocabulary/drafts/batch` (up to 500 items per request) for single-revision publication.

---

## قیود مشترک پذیرش

- کاربر عادی به پیش‌نویس عمومی یا اطلاعات خصوصی حساب دیگر دسترسی ندارد. غیرفعال‌سازی حساب، ورود و تمدید نشست را متوقف می‌کند.
- گردش توکن، تشخیص استفادهٔ مجدد، خروج و لغو دستگاه آزموده شوند. رمز و توکن خام وارد گزارش یا دادهٔ آزمایشی نشوند.
- در رفت‌وبرگشت، ترتیب ترجمه‌ها، canonicalKey، note و translationIndex حفظ شوند. جهت‌های NORMAL و REVERSE مستقل بمانند.
- وارد کردن دوبارهٔ یک نسخه، ارسال مجدد عملیات و دریافت حذف منطقی، رکورد تکراری نسازند. پس از قطع اتصال، بازیابی از آخرین نشانگر معتبر یا تصویر کامل آزموده شود.
- مهاجرت روی بانک خالی و کپی دارای داده بررسی شود. سابقهٔ تمرین و مالکیت داده نباید از بین بروند.

[فهرست فصل‌ها](#toc)

<a id="s13"></a>

# 13. قرارداد API و مالکیت داده

مسیر پایهٔ سرویس روی هاست [یادین](https://yadin.manico.es/yadin/api/v1/health) برابر `/yadin/api/v1` است. در کد، مسیرها از `/api/v1` آغاز می‌شوند. [ثبت مسیرها](../src/App.php) و [مهاجرت‌های پایگاه داده](../database/migrations/) مبنای بررسی تغییرات قراردادند.

## 1. Error Envelope & Common Headers

All JSON responses include security headers (`Cache-Control: no-store`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`).

Error responses use a consistent structure:
```json
{
  "error": {
    "code": "VALIDATION_ERROR",
    "message": "Human-readable description",
    "details": {},
    "correlationId": "uuid-v4"
  }
}
```

Write endpoints (`POST`, `PUT`, `PATCH`) require `Content-Type: application/json`. Authenticated endpoints require `Authorization: Bearer <accessToken>`.

---

## 2. Endpoint Reference

### 2.1 System
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/health` | Public | Liveness check (database-independent, returns HTTP `200`). |
| `GET` | `/api/v1/ready` | Public | Readiness check (`SELECT 1` + migration status: `up_to_date` or `pending`). Returns `200` when DB is reachable, `503` otherwise. |
| `GET` | `/api/v1/app/version` | Public | Database-independent Android APK release manifest (`versionCode`, `versionName`, `minSupportedVersionCode`, `mandatory`, `apkUrl`, `sha256`, `sizeBytes`, `publishedAt`, `releaseNotesFa`, `releaseNotesEn`). Automatically computes `sizeBytes` and `sha256` from local `Yadin.apk` when present on disk. |

### 2.2 Authentication & Devices
Manual username/password public self-registration remains disabled (administrators create password-based accounts), while **Google Sign-In (`POST /api/v1/auth/google`)** automatically registers new users as free basic members (`role = 'member'`, `subscription_plan = 'free'`, `password_hash = NULL`) and safely links returning users via `google_sub` or verified `LOWER(email)` without touching existing learning history or active subscriptions.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/auth/config` | Public | Returns `{ googleEnabled, googleClientId }` (read from `GOOGLE_WEB_CLIENT_ID`) so both Web and Android clients enable Google Sign-In dynamically without hardcoding client IDs in builds. |
| `POST` | `/api/v1/auth/google` | Public (rate-limited, 20/300s) | Verifies a Google OIDC `idToken` (RS256 against Google public certs fetched with HTTP 2xx checks across `googleapis.com/oauth2/v3/certs`, `oauth2.googleapis.com/certs`, and `googleapis.com/oauth2/v1/certs`, cached & deploy-prewarmed in `<STORAGE_PATH>/cache/google_jwks.json`, validating `iss`, `aud`, `exp`, `iat`, `sub`, `email_verified`, and `email`), registers new free users or links/signs in existing accounts, and returns `accessToken`, `refreshToken`, `user`, `device`, `isNewUser`, and `linkedExistingAccount`. Rejects disabled users (`403 ACCOUNT_DISABLED`), conflicting `google_sub` ownership (`409 GOOGLE_ACCOUNT_CONFLICT`), invalid tokens (`401 INVALID_GOOGLE_TOKEN`), unconfigured servers (`503 GOOGLE_AUTH_DISABLED`), or unmigrated DBs (`503 MIGRATION_REQUIRED`). |
| `POST` | `/api/v1/auth/login` | Public (rate-limited) | Login with `email` or `username`, `password`, and `deviceUuid` (UUID v4). Returns `accessToken` (15m), `refreshToken` (30d), `user`, and `device`. Accounts created exclusively via Google (`password_hash IS NULL`) must sign in with Google until an administrator sets a password. |
| `POST` | `/api/v1/auth/refresh` | Public (rate-limited) | Rotates `refreshToken` atomically. Reusing an already-rotated refresh token immediately revokes the entire device token family (`REFRESH_TOKEN_REUSED`). |
| `POST` | `/api/v1/auth/logout` | Bearer | Revokes current device's active access and refresh tokens (`204`). |
| `POST` | `/api/v1/auth/logout-all` | Bearer | Revokes all active sessions across all devices for the user (`204`). |
| `GET` | `/api/v1/auth/me` (alias `/api/v1/me`) | Bearer | Returns authenticated user profile and current device metadata. |
| `GET` | `/api/v1/auth/devices` | Bearer | Lists devices registered to the authenticated user. |
| `DELETE` | `/api/v1/auth/devices/{deviceId}` | Bearer | Revokes a specific device owned by the authenticated user (`204`). |

### 2.3 Administration (Admin Role Required)
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/admin/setup/status` | Public | Minimal readiness flags (`setupRequired`, `adminExists`, `migrationsReady`, `bootstrapEnabled`) used by the Web App one-time setup wizard. |
| `POST` | `/api/v1/admin/setup` | `X-Bootstrap-Token` | One-time guarded setup for cPanel without SSH: validates `ADMIN_BOOTSTRAP_TOKEN` before touching the DB, applies pending forward-only migrations (`001`–`003`), creates the first admin, and permanently locks (`409`). |
| `POST` | `/api/v1/admin/bootstrap` | `X-Bootstrap-Token` | One-time creation of the first administrator when zero admins exist (assumes migrations already applied). Returns `409` once any admin exists. |
| `POST` | `/api/v1/admin/users` | Admin | Creates a new `member` or `admin` account (`201`). |
| `GET` | `/api/v1/admin/users` | Admin | Paginated user listing (`cursor`, `limit`). |
| `PATCH` / `PUT` | `/api/v1/admin/users/{id}` | Admin | Updates `displayName`, `status` (`active`/`disabled`), or `role`. Setting `status=disabled` immediately revokes all tokens for that user. |
| `POST` | `/api/v1/admin/users/{id}/reset-password` | Admin | Resets user password and revokes all active sessions (`204`). |
| `POST` | `/api/v1/admin/vocabulary/publish` | Admin | Atomically publishes a new global vocabulary revision (`categories`, `upserts`, `deletes` as tombstones). Rejects touching private user concepts (`409`). |
| `GET` | `/api/v1/admin/vocabulary/drafts` | Admin | Lists all server-side staged global vocabulary edits, additions, and archive tombstones along with current `revisionNumber` and counts. |
| `PUT` | `/api/v1/admin/vocabulary/drafts` | Admin | Stages a single global `upsert` (`concept` object) or `delete` (`conceptId`) into `admin_vocabulary_drafts` without incrementing `revisionNumber`. Deduplicates repeated edits to the same concept and rejects private concepts (`409`). |
| `PUT` | `/api/v1/admin/vocabulary/drafts/batch` | Admin | Atomically validates and stages up to 500 global `upsert` drafts (`concepts` array) in a single transaction without incrementing `revisionNumber`. Rolls back cleanly (`409`) if any concept belongs to a private user. |
| `DELETE` | `/api/v1/admin/vocabulary/drafts/{publicId}` | Admin | Discards a single staged draft without modifying published vocabulary. |
| `DELETE` | `/api/v1/admin/vocabulary/drafts` | Admin | Clears the entire pending admin draft queue. |
| `POST` | `/api/v1/admin/vocabulary/drafts/publish` | Admin | Atomically publishes all pending drafts (up to 2,000 items) as **one single** `vocabulary_revisions` entry (one above both the server revision and bundled Android baseline), clears the published drafts, and emits delta entries in `vocabulary_changes`. |
| `POST` | `/api/v1/admin/vocabulary/import-seed` | Admin | Imports the SHA-256 verified canonical seed from trusted server storage (`<STORAGE_PATH>/seed/` or `storage/seed/` or `android-reference/seed/`). Idempotent and safe against private user data. |
| `PUT` | `/api/v1/admin/app/version` | Admin | Publishes/updates the self-hosted Android APK release manifest (`versionCode`, `versionName`, `minSupportedVersionCode`, `mandatory`, `apkUrl`, optional `sha256`/`sizeBytes` auto-computed from `Yadin.apk`, `releaseNotesFa`/`En`) persisted to `<STORAGE_PATH>/app/version.json`. |
| `GET` | `/api/v1/admin/diagnostics/storage` | Admin | Strictly read-only MariaDB/SQLite storage diagnostics (`tableCount`, per-table Data/Index/`DATA_FREE`, `sync_operations` & `sync_change_log` entity breakdowns, untouched `learningStates`/`difficultyStates`, `options_json`/`payload_json` byte totals, expired tokens). Excludes all PII and raw content. |
| `POST` | `/api/v1/admin/maintenance/optimize-storage` | Admin | ورودی `step` و `cursor` عددی از صفر، خروجی `done, cursor, table, affected`. هر درخواست حداکثر ۱۵۰۰ کلید را بررسی می‌کند. ادامه در همان تب و حساب از آخرین پاسخ معتبر است. بازسازی اختیاری با `rebuild:` و نام مرحله، یک جدول در هر درخواست انجام می‌شود. در صورت قطع پاسخ، شمارنده فقط تغییرات تأییدشده را نشان می‌دهد. در مسیر مرحله‌ای وضعیت‌های آموزشی حفظ می‌شوند. لاگ آیتم فقط برای جلسه بسته با تطبیق کاربر و شناسه حذف می‌شود. کلاینت قدیمی با retentionDays فقط در جدول‌های کوچک‌تر از ۱۵۰۰ ردیف پشتیبانی می‌شود و وضعیت اولیهٔ بدون سابقه یا تغییر معوق را بررسی می‌کند. در پایگاه بزرگ باید پنل تازه شود. پنل برای اجرای مرحله‌ای از محدودیت ۱۲۰ درخواست در دقیقه استفاده می‌کند. |

### 2.4 Global Vocabulary (Read-Only)
The first subsequent publish also carries forward missing journal entries from online releases at or below revision 126. It uses current public concept state, carries forward archives as tombstones, and skips IDs already covered by a later delta. Recovery and the new batch commit together. Android installations at revision 126 receive the result through their existing incremental updater.

Strictly returns published global records (`owner_user_id IS NULL AND status = 'published' AND active = 1`). Draft, archived, and private user concepts are never exposed.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/vocabulary/manifest` | Public | Current global revision metadata (`revisionNumber`, `seedVersion`, `bundledBaselineRevision`, `conceptCount`, `categoriesCount`, `sha256`, `publishedAt`). |
| `GET` | `/api/v1/vocabulary/categories` | Public | Global categories ordered by `sortOrder ASC, name ASC`. |
| `GET` | `/api/v1/vocabulary/snapshot` | Public | Cursor-paginated global concepts with `entryType`, `grammarRole`, `isNegative`, ordered `contents` (`translationIndex`, `canonicalKey`, `note`), `categoryIds`, and outgoing `relations`. First page (`cursor=0`) also includes `categories`. |
| `GET` | `/api/v1/vocabulary/relations` | Public | Cursor-paginated active global semantic relations (`id`, `sourceConceptId`, `targetConceptId`, `relationType`, `isBidirectional`, `confidence`, `source`, `note`), with optional `conceptId` filter. |
| `GET` | `/api/v1/vocabulary/changes` | Public | Incremental delta feed (`sinceRevision`, `cursor`, `limit`) including both `upsert` payloads (with `grammarRole`, `isNegative`, `relations`) and `delete` tombstones. |

### 2.5 Personal Vocabulary & Categories (Strictly User-Isolated)
Every query and mutation enforces `owner_user_id = authenticatedUserId`.

| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/me/vocabulary` | Bearer | Cursor-paginated list of the user's private concepts (`cursor`, `limit`, `q`, `includeDeleted`). |
| `GET` | `/api/v1/me/vocabulary/changes` | Bearer | Incremental change feed for the user's private concepts. |
| `POST` | `/api/v1/me/vocabulary` | Bearer | Creates a private concept (`201`) with `entryType`, optional `grammarRole` (`VERB`, `NOUN`, `ADJECTIVE`, `ADVERB`, `EXPRESSION`, `OTHER`), `isNegative` boolean flag, multiple translations, notes, and global/personal categories. |
| `GET` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Retrieves a single owned private concept (`404` if missing or owned by another user). |
| `PATCH` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Updates an owned private concept (including `grammarRole` and `isNegative`) and increments `version`. |
| `DELETE` | `/api/v1/me/vocabulary/{publicId}` | Bearer | Soft-deletes (tombstones) an owned private concept (`204`). |
| `GET` | `/api/v1/me/categories` | Bearer | Lists global categories plus the user's own personal categories. |
| `POST` | `/api/v1/me/categories` | Bearer | Creates a personal category owned strictly by the user (`201`). |
| `PATCH` | `/api/v1/me/categories/{publicId}` | Bearer | Updates an owned non-default personal category (`403` for global or foreign categories). |
| `DELETE` | `/api/v1/me/categories/{publicId}` | Bearer | Deletes an owned non-default personal category (`204`). |

### 2.6 Per-User Settings
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/me/settings` | Bearer | Returns all account settings for the user. |
| `PUT` | `/api/v1/me/settings` | Bearer | Upserts `{"settings": { "key": value }}`. Rejects device-local keys (`seedImported`, `seedVersion`, `seedRevision`) with HTTP `422`. |

### 2.7 Multi-Device Learning Sync
| Method | Path | Auth | Description |
|---|---|---|---|
| `GET` | `/api/v1/sync/pull` | Bearer | Pulls deduplicated monotonic per-user change log entries (`cursor`, `limit`), selecting only the latest `MAX(seq)` change per `(entity_type, entity_id)` after `cursor`. Strictly scoped to the authenticated user. |
| `POST` | `/api/v1/sync/push` | Bearer | Applies up to 200 operations per batch with `(user_id, operation_id)` idempotency, SQL-level optimistic concurrency (`AND version = :expected_ver`), no-op version stability, and returns both `prePushCursor` and `latestCursor` so clients can safely advance their pull cursor without Echo-Pulling their own batch when no foreign changes intervened. |

Supported `entityType` values in `sync/push`:
- `learning_state` — Independent per `(conceptId, direction)` (`NORMAL` vs `REVERSE`); preserves all Leitner (`stage`, `nextReviewDay`, `lastReviewedDay`), SM-2 (`sm2Repetitions`, `sm2EasinessFactor`, `sm2IntervalDays`), and FSRS (`fsrsStability`, `fsrsDifficulty`, `fsrsReps`, `fsrsLapses`, `fsrsState`) fields. Enforces practiced-state preservation, `clientUpdatedAt` last-write-wins conflict protection against stale multi-device pushes, and safe `nextReviewDay` recovery for practiced non-`LEARNED` states. Returns the canonical server `entityId` (`public_id`) and new `version`.
- `difficulty_state` — Independent per `(conceptId, direction)`; monotonically preserves `hasReachedVeryHard` and enforces `clientUpdatedAt` conflict protection against older updates. Returns the canonical server `entityId` and new `version`.
- `review_session` — Active, completed, or abandoned sessions (`DAILY`, `WEEKLY`, `MONTHLY`, `LEARNED`, `RANDOM`, `SM2`, `FSRS`; `FLASHCARD` / `QUIZ`; `quizLevel`). Identical re-pushes do not increment `version` or emit duplicate change log entries.
- `review_session_item` — Verifies session ownership (auto-creating a placeholder parent session on Android pull if items arrive before their parent session) and concept accessibility.
- `review_history` — **Strictly append-only.** Deduplicated by `(user_id, review_attempt_id)`. Accepts both standard UUIDs and composite Android `reviewAttemptId` strings (`${sessionId}_${conceptId}_${direction}_${index}`, hashed deterministically via UUID v5 `Uuid::fromDeterministicString`), auto-creating a placeholder parent `user_review_sessions` row if history arrives before its session. Rejects `delete`. Preserves client local `reviewedDay` (`YYYY-MM-DD`) verbatim.
- `achievement` — Merges monotonically (`max(progress)`, earliest non-null `unlockedAt`) and avoids version bumps on no-op re-pushes.
- `user_setting` — Same validation and device-local key guard as `PUT /api/v1/me/settings`, with no-op detection when value is unchanged.
- `personal_category` — Creates, renames, reorders, or deletes user-owned non-default personal categories while rejecting global or foreign category IDs (`FORBIDDEN_ENTITY`).
- `personal_concept` — Creates, updates, or soft-deletes private concepts owned by the user (preserving `grammarRole` and `isNegative`) inside the same atomic database transaction as `recordOperation()`, and automatically creates missing personal categories referenced by `categoryId`/`categoryIds` using `categoryName`/`categoryNames` supplied by Android or Web clients.
- `focus_concept` — Per-user Priority / Focus Word Pool membership keyed by `(user_id, concept_id)` with `isFocused`, `priority` (`1..5`), optional `note` (`<= 250` chars), `clientUpdatedAt` conflict protection, and soft-delete / unstar support. Accessible to any global or user-owned concept; foreign private concepts are rejected (`CONCEPT_NOT_ACCESSIBLE`).
- `personal_relation` — Per-user directed or symmetric semantic edges in `concept_relations` (`USED_IN`, `INFLECTED_FORM`, `SYNONYM`, `ANTONYM`, `CONTRAST`, `EXAMPLE_OF`, `RELATED_TO`, `DERIVED_FROM`, `NEGATIVE_FORM`) with `isBidirectional`, `confidence`, `source = 'USER'`, optional `note`, self-reference prevention (`VALIDATION_ERROR`), accessible concept verification, and strict owner isolation (`FORBIDDEN_ENTITY`).

Global vocabulary entity types (`concept`, `global_concept`, `category`, `global_category`, `content`, `vocabulary_revision`) are strictly rejected (`FORBIDDEN_ENTITY_TYPE`). Referencing another user's private concept is rejected (`CONCEPT_NOT_ACCESSIBLE`).

---

## همگام‌سازی دستگاه و سرور

Client Sync & Security Architecture
- **Encrypted Token Storage (`CloudAuthStore`):** Access and refresh tokens are encrypted using an Android Keystore `AES/GCM/NoPadding` (256-bit) key before being written to private `SharedPreferences`.
- **Single-Flight Token Refresh & Socket Resilience (`CloudApiClient`):** All requests require HTTPS, send `Connection: close` to prevent shared-hosting Keep-Alive socket aborts, automatically retry transient socket/IO failures up to 3 times with backoff, and serialize `POST /api/v1/auth/refresh` via a coroutine `Mutex` so parallel calls cannot trigger server-side refresh-token reuse revocation.
- **Two-Way Offline-First Sync (`SyncOutboxRecorder` + `CloudSyncManager`):**
  - Captures local changes into `sync_outbox` with SQL-level referential push priority (`personal_category` → `personal_concept` → `user_setting` → `review_session` → `review_session_item` → `review_history` → `learning_state` → `difficulty_state` → `achievement` → `focus_concept` → `personal_relation`).
  - Runs `CloudSyncManager.cleanUpOutboxQueue()` (`recoverHistoryAndSessionsFromOutbox()`, `SyncDao.pruneUntouchedSeedRows()`, `SyncDao.deduplicateOutbox()`, and `backfillMissingHistoryFromPracticedLearningStates()`) on startup and before seeding/pushing.
  - Snapshots all genuinely practiced/modified offline records (`cloud_snapshot_v2_seeded_<userId>`) via `SyncPayloadBuilder.isPracticedLearningState` and `isPracticedDifficultyState` (strictly excluding untouched bundled seed rows), and only enqueues genuine deltas or explicit repairs without regenerating duplicate queues.
  - Paces multi-page push and pull loops (`50ms` inter-batch pause) with transient `IOException` retry/recovery so shared-hosting connection resets mid-pagination preserve progress instead of failing the sync.
  - Accepts both standard UUID and Android composite (`${sessionId}_${conceptId}_${direction}_${index}`) `reviewAttemptId` strings on `/api/v1/sync/push` via deterministic UUID v5 hashing (`Uuid::fromDeterministicString`), and uses non-cascading `ReviewSessionDao.upsertSessionSafe()` on `/api/v1/sync/pull` so updating a session never triggers SQLite `ON DELETE CASCADE` on `review_history`.
  - Excludes device-local settings (`seedImported`, `seedVersion`, `seedRevision`) from cloud push/pull while bidirectionally mapping all shared Android/Web settings (`themeId`, `isDark`, `reviewAlgorithm`, `fsrsDesiredRetention`, `difficultyThreshold`, `appLanguageDirection`, `defaultReviewMode`, `defaultQuizLevel`, `quizAutoAdvanceSeconds`, `showCategoryInReview`, `ttsEnabled`, `ttsAutoPlay`, `ttsSpeechRate`, `dailyGoal`).
- **Incremental Global Vocabulary Updates (`RemoteSeedUpdateRepository` & `CloudSyncManager`):**
  - Uses `GET /api/v1/vocabulary/manifest`, `GET /api/v1/vocabulary/categories`, `GET /api/v1/vocabulary/relations`, and `GET /api/v1/vocabulary/changes?sinceRevision=...` (no login required) to apply only newly published global vocabulary edits, relations, and tombstones while preserving all local learning progress.
  - When incremental delta upserts update `ConceptEntity.defaultDifficulty`, `CloudSyncManager.resolveCalibratedDifficultyUpdate()` monotonically upgrades unpracticed `DifficultyStateEntity` rows (`consecutiveCorrect == 0 && consecutiveWrong == 0 && !hasReachedVeryHard && serverDefault.ordinal > localCurrent.ordinal`) for both `NORMAL` and `REVERSE` directions without ever downgrading existing difficulties or touching practiced cards.
  - Incremental seed updates cleanly pull only server revisions newer than the APK's bundled `seedRevision` (`135+`) while preserving legacy upgrades from `126` and keeping all `SEED`/`ADMIN` `concept_relations` synchronized.

[فهرست فصل‌ها](#toc)

<a id="s14"></a>

# 14. مدیریت کاربران، اشتراک و انتشار محتوا

مرجع ارزیابی دسترسی [SubscriptionEvaluator](../src/Services/SubscriptionEvaluator.php) است. پیش از تحلیل محدودیت یک کاربر، وضعیت اجرای سیاست، پلن مؤثر و ماندهٔ حساب را جدا بررسی کنید. ماندهٔ نامحدود نباید به صفر تبدیل شود.

نسخهٔ ۲ · ۲۰۲۶-۱۲-۱۲ · سیاست محصول و وضعیت پیاده‌سازی

این سند جایگزین سیاست محدودیت نسخهٔ اول است. اعمال محدودیت به سیاست فعال سرور و وضعیت دسترسی حساب وابسته است. صدور و تمدید در این فاز دستی و توسط مدیر است. پرداخت آنلاین و برداشت خودکار خارج از دامنه‌اند.

## اصلاح مرور در اندروید ۲٫۸

در دسترسی کامل، سقف و مانده هر دو null هستند. تنها حساب پایه با مانده صفر متوقف می‌شود. در صفحه تنظیمات مرور، خانه، پایان جلسه و موتور مرور، معیار مشترک SubscriptionUiState.isQuotaExhausted است. عدد اول پیام اندروید مصرف امروز را نشان می‌دهد. وب مانده را با برچسب جداگانه نشان می‌دهد.

هنگام باز بودن برنامه هر ۳۰ ثانیه ساعت و روز سهمیه دوباره ارزیابی می‌شوند. شروع جلسه مستقل از تایمر اعتبار جاری را می‌سنجد. پس از اتصال مجدد وضعیت سرور درخواست می‌شود. تغییر سطح دسترسی، سقف مرحله یا روز، شمارش گزینه‌های مرور را تازه می‌کند. این اصلاح هیچ تاریخچه یا پیشرفت آموزشی را بازنویسی نمی‌کند.

آزمون خودکار ReviewQuotaRegressionTest حساب‌های پایه، مدیر، آزمایشی، مدت‌دار، معلق و نامحدود را پوشش می‌دهد. برای پذیرش روی دستگاه، با واژه واجد شرایط شروع هر دو حالت را بررسی کنید. در حساب پایه پس از پاسخ بیستم، همگام‌سازی تکراری نباید شمارش را افزایش دهد. روز بعد و پس از تغییر حساب، مانده باید متعلق به روز و حساب جاری باشد.

## ۱. تصمیم‌های محصول

انقضا فقط دامنهٔ معرفی واژهٔ جدید، تعداد پاسخ‌ها و امکانات پیشرفته را محدود می‌کند. پیشرفت، یادداشت، علاقه‌مندی، روابط، تاریخچه، دستاورد و تاریخ مرور بعدی حفظ می‌شوند.

| قابلیت | پایه، منقضی یا مهمان | آزمایشی معتبر، فعال، نزدیک انقضا یا نامحدود |
|---|---|---|
| معرفی واژهٔ عمومی جدید | مراحل ۱ تا ۳ | همهٔ مراحل و سپس موارد طبقه‌بندی‌نشده |
| مرور واژهٔ تمرین‌شده | همهٔ مراحل در سقف روزانه | همهٔ مراحل |
| پاسخ ثبت‌شده در روز | ۲۰ | بدون سقف |
| فلش‌کارت، آزمون، جهت معکوس، مرتبط و مهم‌ها | با همان قواعد دسترسی | کامل |
| کتابخانه، جست‌وجو و مشاهدهٔ جزئیات | باز | باز |
| واژگان شخصی و ویرایش تکی طبق مجوز فعلی | باز، تمرین در سقف روزانه | باز |
| لایتنر و SM-2 | باز | باز |
| FSRS | ادامهٔ مسیر موجود | فعال‌سازی و ادامه |
| همگام‌سازی و بازیابی حساب | باز برای کاربر واردشده | باز |
| ورود گروهی فایل یا متن | بسته | باز در حدود نقش کاربر |
| آمار فعلی و دستاوردها | باز | باز |

مهمان اندروید فقط ذخیرهٔ محلی دارد. محدودیت مهمان باید پیش از انتشار به کاربران آفلاین موجود اطلاع داده شود. ورود به حساب نباید دادهٔ محلی را پاک یا بدون تطبیق به حساب دیگری نسبت دهد. امکانات مدیریتی با خرید اشتراک اعطا نمی‌شوند. آمار پیشرفتهٔ جدید و خدمات ابری اضافه تا تعریف مستقل، محدودیت تازه‌ای ایجاد نمی‌کنند.

## ۲. مدل پلن‌ها و چرخهٔ حیات اشتراک

### ۲.۱. پلن‌های استاندارد قابل تخصیص
| کد پلن (`subscription_plan`) | عنوان نمایشی | مدت پیش‌فرض (روز) | کاربرد |
| --- | --- | --- | --- |
| `trial` | اشتراک آزمایشی | ۷ روز | تست کامل امکانات پیشرفته برای کاربران تازه |
| `1m` | اشتراک یک‌ماهه | ۳۰ روز | پلن کوتاه‌مدت ماهانه |
| `3m` | اشتراک سه‌ماهه | ۹۰ روز | پلن فصلی |
| `6m` | اشتراک شش‌ماهه | ۱۸۰ روز | پلن نیم‌ساله |
| `12m` | اشتراک یک‌ساله | ۳۶۵ روز | پلن سالانه |
| `unlimited` | نامحدود (ویژه / مدیر) | بدون انقضا (`expires_at = NULL`) | حساب‌های مدیر (`admin`) و اشتراک‌های مادام‌العمر |


مدت‌ها روز ثابت ۲۴ ساعته‌اند. تعداد روز در کنار عنوان پلن نشان داده شود. پلن free بدون تاریخ، دسترسی پایه دارد. حساب رمزی جدید ساخته‌شده توسط مدیر در نبود انتخاب مدیر یک دورهٔ آزمایشی می‌گیرد. ورود مجدد، نصب مجدد و تمدید توکن دورهٔ تازه ایجاد نمی‌کنند.

### تعیین وضعیت با زمان UTC سرور

| شرط به ترتیب ارزیابی | وضعیت | دسترسی |
|---|---|---|
| حساب غیرفعال یا مسدود | قواعد فعلی احراز هویت | اشتراک مسدودی را رفع نمی‌کند |
| مدیر فعال یا پلن unlimited | UNLIMITED | کامل |
| مهمان محلی | GUEST_LOCAL | پایه |
| تعلیق اشتراک | PAUSED | پایه |
| پلن free | FREE | پایه |
| پلن زمان‌دار با تاریخ ناقص | INVALID | پایه، ثبت خطا و بازبینی مدیر |
| زمان باقی‌مانده صفر یا منفی | EXPIRED | پایه |
| زمان مثبت تا ۷۲ ساعت شامل مرز | EXPIRING_SOON | کامل |
| بیشتر از ۷۲ ساعت | ACTIVE | کامل |

مقایسه بر حسب ثانیه انجام شود. daysRemaining فقط برای نمایش به بالا گرد شود. نبود تاریخ به‌تنهایی مجوز نامحدود نیست. وضعیت trial تابع زمان است. پیام نزدیک انقضا باید تاریخ آینده را بگوید و پیام پایان اعتبار تنها پس از انقضا نمایش داده شود.

## ۳. قواعد موتور مرور

### دسترسی پیش از انتخاب

- واژهٔ عمومی وقتی تمرین‌شده است که برای شناسهٔ آن در حداقل یک جهت پاسخ ثبت شده باشد. برای دادهٔ قدیمی فاقد تاریخچه، وجود سابقهٔ واقعی پاسخ در وضعیت یادگیری کافی است. صرف ایجاد ردیف پیش‌فرض، مشاهدهٔ جزئیات یا ستاره‌دار کردن سابقه محسوب نمی‌شود.
- سابقهٔ یک جهت اجازهٔ تمرین همان مفهوم در جهت دیگر را می‌دهد. زمان‌بندی، دشواری و وضعیت حافظهٔ دو جهت جدا می‌مانند. واژهٔ شخصی کاربر مستقل از شمارهٔ مرحله مجاز است. واژهٔ عمومی جدید بدون مرحله برای حساب پایه مجاز نیست.
- قبل از محدود کردن تعداد نتایج، مجوز محتوا، تنظیمات جلسه و قواعد موعد را اعمال کنید. در مخزن مجاز، تقدم فعلی موعدرسیده‌ها بر تازه‌ها، ترتیب مرحله‌ای و تصادفی‌سازی داخل گروه‌ها حفظ شود. در جهت معکوس، اولویت فعلی تثبیت‌شده و سپس تمرین‌شده در جهت مستقیم و سپس باقی موارد حفظ شود.
- همین کنترل برای روزانه، هفتگی، ماهانه، تصادفی، آزاد، تثبیت‌شده، مهم‌ها، شروع از جزئیات، هر دو قالب سؤال و ادامهٔ جلسه اعمال شود. انتخاب دستی یا تمرین آزاد فقط همان استثناهای زمان‌بندی قبلی را دارد.
- رابطه فقط از مخزن مجاز کارت اضافه می‌کند. تحمل دو مرحله بالاتر مجوز تازه ایجاد نمی‌کند. برای کارت مرحلهٔ ۳، همسایهٔ جدید مرحلهٔ ۵ در حالت پایه رد می‌شود. در صورت کمبود، از موارد مجاز دیگر استفاده شود. گزینهٔ انحرافی سابقهٔ تمرین ایجاد نمی‌کند و از سهمیه نمی‌کاهد.
- محدودیت مرحله مربوط به هدف تمرین است. خروجی کامل واژگان عمومی همچنان قابل دریافت است. این طراحی محرمانگی محتوای دانلودشده یا کنترل قطعی کلاینت دستکاری‌شده را تضمین نمی‌کند.

### شمارش پاسخ

مبنای شمارش، رویدادهای یکتای review_history با کلید حساب و review_attempt_id مطابق [SyncService](../src/Services/SyncService.php) است. lastReviewedDay برای تشخیص آخرین روز مرور است و شمارندهٔ پاسخ نیست.

1. هر پاسخ ثبت‌شده، درست یا غلط، یک واحد است. تلاش مجدد واقعی و جهت دیگر هر کدام یک واحد دارند. نمایش، ورق‌زدن بدون ثبت، رد کردن، بستن جلسه و ارسال مجدد همان شناسه صفر واحدند.
2. روز سهمیه از نیمه‌شب تا نیمه‌شب بعد در منطقهٔ زمانی ثابت حساب محاسبه شود. پیش‌فرض حساب بدون منطقه UTC است. برای مهمان منطقهٔ محلی اولیه ذخیره شود. تغییر منطقه از روز بعد اعمال شود. روز رویداد آفلاین هنگام وقوع تعیین شود، نه هنگام ارسال.
3. پاسخ‌های ثبت‌شده در زمان دسترسی کامل سهمیهٔ پایه را مصرف نمی‌کنند. نوع دسترسی و روز سهمیه هنگام ثبت همراه رویداد حفظ شوند. تاریخچهٔ قبلی بدون این اطلاعات از سهمیهٔ جدید کسر نشود.
4. هنگام شروع و ادامه، ظرفیت برابر کمینهٔ درخواست و باقیماندهٔ غیرمنفی باشد. پیش از نمایش کارت بعدی و ثبت پاسخ، اعتبار و ظرفیت دوباره بررسی شوند. ثبت پاسخ، تاریخچه و تغییر وضعیت یادگیری محلی یک عملیات اتمی باشند. پاسخ کارتی که مجاز نمایش داده شده هنگام انقضای میانهٔ کارت با مجوز زمان نمایش یک‌بار پذیرفته شود. کارت بعدی تابع وضعیت تازه است.
5. نمونهٔ پذیرش — با ۱۸ پاسخ پایه، جلسهٔ ۳۰تایی فقط دو جای خالی دارد. بستن برنامه پس از پاسخ نوزدهم یک جای خالی باقی می‌گذارد. رسیدن به سقف نباید تاریخ بعدی کارت‌های مرورنشده را تغییر دهد.

**تصمیم چنددستگاهی:** سقف در هر دستگاه بر اساس تاریخچهٔ همگام‌شده به‌علاوهٔ پاسخ‌های محلی یکتا اعمال می‌شود. دو دستگاه هم‌زمان یا آفلاین ممکن است مجموعاً از ۲۰ عبور کنند. پس از تطبیق، همهٔ پاسخ‌های واقعی حفظ و ظرفیت باقی‌مانده صفر می‌شود. جریمه به فردا منتقل نمی‌شود. سقف قطعی سراسری مستلزم رزرو آنلاین سهمیه است و در این فاز انتخاب نشده است.

### تداوم FSRS

اگر هنگام انقضا FSRS فعال بوده، همان موتور برای همهٔ پاسخ‌های مجاز ادامه می‌یابد. انتخاب و سوابق کاربر خودکار تغییر نمی‌کند. کاربر پایه می‌تواند با هشدار از FSRS خارج شود. فعال‌سازی دوباره مستلزم اعتبار کامل است. حق ادامه در سطح حساب و برای مهمان قدیمی روی دستگاه حفظ شود. تمدید به‌تنهایی باعث تعویض موتور یا بازنویسی فاصله‌ها نمی‌شود.

## ۴. سرور، داده و مدیریت

- [مهاجرت ۰۰۶](../database/migrations/006_user_subscriptions.sql) ساختار اشتراک را اضافه می‌کند. وضعیت اجرای سیاست را پس از ۰۰۷ جداگانه بررسی کنید. تغییر ساختار در مسیر ورود یا مرور انجام نمی‌شود.
- در users پلن، شروع و انقضای UTC، زمان تعلیق، ثانیهٔ اعتبار ذخیره‌شده، یادداشت خصوصی مدیر، نسخهٔ رکورد و منطقهٔ زمانی حساب نگهداری شود. ایندکس پلن و انقضا برای گزارش لازم است. پیش‌فرض امن دیتابیس free باشد. فقط حساب‌های موجود هنگام مهاجرت یک‌بار unlimited شوند. سرویس ایجاد حساب جدید شروع و پایان trial را صریحاً ثبت کند.
- تنظیمات اولیهٔ مرکزی شامل سقف ۲۰، حداکثر مرحلهٔ جدید ۳، آزمایش ۷ روز، هشدار ۷۲ ساعت و اعتبار آفلاین ۷ روز است. مدیر مجاز بتواند با اعتبارسنجی، ثبت نسخه و زمان اثر این مقادیر را تغییر دهد. مرحله باید در بازهٔ ۱ تا ۲۰ باشد. تغییر سهمیه از روز بعد و مدت آزمایش فقط برای ثبت‌نام‌های بعدی اثر کند.
- SubscriptionEvaluator تنها مرجع محاسبهٔ وضعیت آنلاین باشد. پاسخ login، refresh و GET /api/v1/auth/me یک قرارداد واحد داشته باشد. دادهٔ مدیریتی و یادداشت خصوصی در پروفایل کاربر نیاید.

نمونهٔ پاسخ در user.subscription

```json
{
  "plan": "3m", "status": "ACTIVE", "isActive": true, "isUnlimited": false,
  "startedAt": "2026-12-11T10:00:00Z", "expiresAt": "2027-03-11T10:00:00Z",
  "serverNow": "2026-12-11T10:00:00Z", "daysRemaining": 90,
  "offlineValidUntil": "2026-12-18T10:00:00Z", "policyVersion": 1,
  "timeZone": "Europe/Madrid",
  "entitlements": {
    "maxDailyReviews": null, "maxNewPublicStage": 20,
    "canActivateFsrs": true, "canContinueFsrs": true,
    "canSync": true, "canBatchImport": true
  }
}
```

برای حالت پایه سقف و مرحله از تنظیمات خوانده شوند. سقف null یعنی نامحدود. سیاست پایهٔ نسخه‌دار برای محاسبهٔ محلی پس از انقضا نیز همراه تنظیمات برنامه تحویل شود. طرح قدیمی فاقد فیلد اشتراک پیش از فعال‌سازی سیاست با حالت منقضی اشتباه نشود.

### عملیات مدیر و کنترل دسترسی

- در POST /api/v1/admin/users پلن اولیه قابل انتخاب باشد. تغییرات بعدی از POST /api/v1/admin/users/{id}/subscription با نوع عملیات، شناسهٔ یکتای درخواست، نسخهٔ مورد انتظار، دلیل و پارامتر همان عملیات عبور کند. ویرایش عمومی کاربر نباید این قواعد را دور بزند.
- تعیین پلن، تمدید، هدیهٔ روز، تعیین تاریخ دقیق، تعلیق، ادامه، انقضای فوری و نامحدود کردن مستقل باشند. ورودی‌های متناقض یا مدت غیرمثبت رد شوند. تمدید از دیرترِ اکنون و پایان اعتبار فعلی محاسبه شود. هدیهٔ حساب پایه دسترسی زمان‌دار ایجاد کند. برای نامحدود، تمدید عددی رد شود. کاهش اعتبار و تبدیل نامحدود به زمان‌دار نیازمند تأیید صریح مدیر است.
- تعلیق فقط برای اعتبار زمان‌دار معتبر است. ماندهٔ دقیق در لحظهٔ توقف ذخیره شود. هدیه یا تمدید در حالت توقف به مانده اضافه شود. ادامه، پایان را از اکنون به اندازهٔ مانده تعیین کند. تعلیق اشتراک با مسدود کردن حساب متفاوت است. هیچ‌یک از این عملیات نباید دسترسی مدیر فعال را محدود کند.
- تغییر و ثبت رویداد در audit_logs در یک تراکنش، با مدیر، حساب هدف، زمان، دلیل، شناسهٔ درخواست و وضعیت قبل و بعد انجام شود. تکرار همان درخواست همان نتیجه را بدهد. درخواست تکراری با محتوای متفاوت یا نسخهٔ قدیمی با تعارض رد شود.
- انقضا به‌تنهایی نباید sync/pull، sync/push، بازیابی، واژگان شخصی یا دسته‌ها را مسدود کند. قواعد مالکیت و نقش برقرارند. برای عملیات گروهی سمت سرور هم نقش و هم مجوز قابلیت کنترل شوند. خطای 403 با کد FEATURE_REQUIRES_SUBSCRIPTION فقط برای قابلیت محدود برگردد. صف همگام‌سازی نباید به علت این خطا پاک شود.

## ۵. وب، اندروید و وضعیت آفلاین

| بخش | مسئولیت هر بخش |
|---|---|
| web/js/ui/adminView.js، main.js و core/api.js | پلن هنگام ساخت، گزارش نزدیک انقضا، تاریخچه، هدیه، تعلیق، تنظیمات و جلوگیری از ثبت دوباره |
| web/js/core/reviewEngine.js، ui/reviewViews.js و ui/views.js | ارزیابی مشترک مجوز، ظرفیت، توضیح دلیل محدودیت و وضعیت اعتبار |
| web/js/core/sync.js و CloudSyncManager.kt | تداوم ارسال، دریافت و بازیابی بدون حذف صف و بدون شمارش مجدد |
| CloudModels.kt، CloudAuthStore.kt و CloudApiClient.kt | نگهداری مجوز مختص حساب، زمان معتبر و دریافت وضعیت تازه |
| SubscriptionEntitlement.kt، ReviewRepository.kt، LearningDao.kt و ReviewViewModel.kt | سیاست واحد قابل آزمون، کنترل قبل از محدود کردن نتایج و هنگام ثبت پاسخ |
| ReviewSetupScreen.kt، LibraryScreen.kt، SettingsScreen.kt و CloudSyncSection.kt | نمایش هماهنگ علت، مانده، تاریخ و راه تمدید به فارسی و انگلیسی |

هنگام ورود، بازگشت برنامه، اتصال دوباره، تمدید توکن و درخواست دستی، وضعیت از سرور تازه شود. در حالت متصل، تصمیم جدید سرور مقدم است. برای حساب اعتبارسنجی‌شده، دسترسی کامل آفلاین تا زودترِ پایان واقعی اشتراک و آخرین اعتبارسنجی به‌علاوهٔ هفت روز معتبر است. برای نامحدود فقط مرز بازاعتبارسنجی اعمال می‌شود. هیچ عملیات مدیریتی با مجوز ذخیره‌شدهٔ آفلاین اجرا نمی‌شود.

زمان سرور و زمان یکنواخت سپری‌شده در دستگاه مبنا باشند. اختلاف ثابت ساعت به‌تنهایی کافی نیست. در راه‌اندازی مجدد با زمان غیرقابل اعتماد یا پایان مهلت آفلاین، دسترسی پایه با پیام «برای بررسی اعتبار به اینترنت وصل شوید» برقرار شود. خطای شبکه معادل انقضای قطعی نیست. لغو یا تمدید از راه دور در دستگاه قطع‌شده تا اتصال بعدی قابل مشاهده نیست. با خروج یا تعویض حساب، مجوز قبلی قابل استفاده نیست.

در تنظیمات، نام پلن، تاریخ دقیق، روز باقی‌مانده و بررسی مجدد نمایش داده شود. پیام پیش از انقضا با پیام بعد از آن فرق داشته باشد. در مرور فقط علت واقعی توقف نمایش داده شود. خالی بودن صف موعدرسیده، اتمام سهمیه و نبود واژهٔ جدید مجاز سه وضعیت جدا هستند. تعداد واژه‌ها و سقف‌ها در متن ثابت نوشته نشوند.

## ۶. آزمون پذیرش و انتشار

| سناریو | معیار قبولی |
|---|---|
| مهاجرت و اجرای مجدد | حساب‌های قبلی نامحدود، حساب رمزی مدیرساخت طبق سیاست آزمایشی و حساب جدید گوگل با پلن free، بدون تمدید یا تغییر مجدد کاربران |
| مرز اعتبار | دقیقاً ۷۲ ساعت باقی‌مانده معتبر با هشدار، دقیقاً زمان پایان پایه، نبود تاریخ پلن زمان‌دار ثبت خطا |
| تمدید و تعلیق | دو ارسال یک درخواست فقط یک تمدید، حفظ ماندهٔ قبلی و رد تعارض هم‌زمان |
| انقضای کاربر مرحلهٔ ۱۵ | کارت موعدرسیدهٔ قبلی مجاز، واژهٔ عمومی تازهٔ مرحلهٔ ۱۵ غیرمجاز، موعدها و جهت‌ها محفوظ |
| کارت مرتبط و معکوس | مرحلهٔ ۳ به همسایهٔ جدید مرحلهٔ ۵ راه ندهد. تغییر جهت سابقهٔ قبلی را پاک نکند |
| سقف و نیمه‌شب | پاسخ‌های ۱۹، ۲۰ و ۲۱، غلط و تکرار، تغییر روز، ساعت تابستانی و ادامهٔ جلسه در هر دو قالب آزموده شوند |
| دو دستگاه و بازیابی | یکی‌سازی شناسه‌ها پس از اتصال، حفظ پاسخ‌های واقعی، بازیابی روی دستگاه تازه و عدم کسر مجدد |
| FSRS | ادامه پس از انقضا و تمدید بدون تغییر اجباری موتور یا از دست رفتن پارامترها |
| آفلاین | قطع سرور، تغییر ساعت، راه‌اندازی مجدد، تمدید، لغو و تعویض حساب با پیام و مجوز درست |
| کنترل نقش | اشتراک پولی مجوز مدیریت ایجاد نکند. همگام‌سازی پایه باز و ورود گروهی محدود بماند |

۱. ابتدا سرور و مهاجرت سازگار با نسخه‌های قبلی، همراه tests/run.php و آزمون بازیابی روی کپی داده. محدودیت‌ها خاموش بمانند.

۲. سپس وب و اندروید با نمونه‌های پذیرش مشترک، tests/domain-algorithms.test.mjs، بررسی نحوی وب و تست واحد Kotlin. سیاست و پیام‌ها روی هر دو پلتفرم با یک حساب تطبیق داده شوند.

۳. پیش از فعال‌سازی، رفتار کلاینت قدیمی و مهمان آفلاین، اطلاع‌رسانی، بازیابی و امکان بازگشت بررسی شود. نسخه‌های قدیمی ممکن است محدودیت محلی را اجرا نکنند. در انتشار تدریجی ابتدا فقط اختلاف تصمیم‌ها ثبت شود. در صورت اختلال در ثبت پاسخ یا همگام‌سازی، محدودیت‌ها از تنظیمات مرکزی غیرفعال شوند و داده و تاریخچه حفظ شوند. دستگاه آفلاین پس از اتصال از بازگشت مطلع می‌شود.

۴. قواعد دسترسی را در همین فصل و تاریخ انتشار را در [تاریخچه](../CHANGELOG.md) ثبت کنید.

- **تصمیم `D126` (نسخه اندروید `7.4` — هم‌ترازی سرور، وب و اندروید):**
  - **مدیر فعال (`role=admin && status=active`):** در سرور (`SubscriptionEvaluator.php`)، وب (`subscriptionEntitlement.js`) و اندروید (`SubscriptionEntitlement.kt`) کاملاً از مهلت آفلاین و خطای اختلاف ساعت معاف است و پلن مؤثر `unlimited` بدون `offlineValidUntil` گزارش می‌شود. کاربران نامحدود عادی همچنان تحت بررسی مهلت آفلاین و اختلاف ساعت باقی می‌مانند. در مودال مدیریت اشتراک وب (`adminSubscriptionModal.js`)، ۹ اقدام ممنوعه برای مدیر فعال فیلتر شده و عملیات `set_timezone` و یادداشت خصوصی فعال هستند.
  - **یکسان‌سازی متن سهمیه روزانه:** در وب و اندروید (هر سه منبع `values`، `values-fa` و `values-en`) نمایش سهمیه روزانه برای کاربران پایه روی قالب باقی‌مانده `X از Y` یکدست شد (`باقیمانده امروز: X از Y` / `سهمیه امروز: X از Y`).
  - **هدف مرور روزانه و سقف پیش‌فرض کارت هر جلسه:** تنظیمات `dailyGoal` (۵ تا ۵۰۰، پیش‌فرض ۲۰) و `defaultSessionLimit` (۱ تا ۱۰۰، پیش‌فرض ۲۰) در وب و اندروید ذخیره و دوطرفه همگام‌سازی می‌شوند و به نوار پیشرفت خانه، تنظیمات، شروع سریع/تمرکز و مقدار اولیه صفحه شروع مرور متصل‌اند. در اندروید، پرچم‌های وارونه آفلاین در `SubscriptionCoordinator.kt` اصلاح شد، پارامترهای جاافتاده اشتراک و تایید خروج از FSRS در `AppRouteAdapters.kt` به `SettingsScreen` متصل شدند و تعداد کارت‌های جلسه برای کاربران پایه به سهمیه باقی‌مانده محدود می‌شود. نام پارامترهای `OfflineClockAnchor` در تست `ReviewQuotaRegressionTest.kt` نیز به `lastVerifiedClientMs` و `lastVerifiedBootCount` اصلاح شد (بدون تغییر کد اصلی یا نسخه `7.4`).
- **تصمیم `D127` (نسخه اندروید `7.5` — بهبود بررسی آپدیت خودکار و تشخیص عدم افزایش `versionCode`):**
  - **اندروید:** دریافت مانیفست `GET /api/v1/app/version` در `RemoteAppUpdateRepository.kt` با `useCaches = false`، هدرهای `Cache-Control: no-cache, no-store, must-revalidate` و `Pragma: no-cache` و پارامتر `_t=...` انجام می‌شود تا پاسخ قدیمی کش‌شده برنگردد. اگر سرور نام نسخه جدیدتری معرفی کند اما `versionCode` از گوشی بالاتر نباشد، وضعیت `AppUpdateState.VersionCodeMismatch` نمایش داده می‌شود و کد ساخت سرور و گوشی شفاف گزارش می‌گردد.
  - **وب:** در کارت مدیریت نسخه اندروید (`adminStorageAndOtaCards.js`) هنگام افزایش `versionName` بدون افزایش `versionCode` (یا باقی‌ماندن روی مقدار پایه `<= 180` برای نسخه‌های `3.0` به بالا) هشدار زنده نمایش داده می‌شود.
- **تصمیم `D129` (نسخه اندروید `7.7` / کد ساخت `1001` — موج نوزدهم استانداردسازی اصولی بدون تغییر رفتار):**
  - **اندروید:** تفکیک ۷ فایل سنگین (`PersianLibraryAuditHelper.kt`، `TextUtilities.kt`، `LearningDao.kt`، `SeedImporter.kt`، `MainViewModel.kt`، `ReviewSetupScreen.kt` و `ProgressScreen.kt`) به ۹ ماژول تخصصی هم‌پکیج (`PersianAuditFixHelper.kt`، `SpanishPunctuationNormalizer.kt`، `PersianTextNormalizationHelper.kt`، `LearningDaoModels.kt`، `SeedConceptMigrationPlanner.kt`، `Screen.kt`، `MainViewModelDependencies.kt`، `ReviewSetupSections.kt` و `ProgressScreenCards.kt`) با حفظ ۱۰۰٪ رابط‌های عمومی، پرس‌وجوهای Room و برچسب‌های `testTag`.
  - **سرور PHP:** تفکیک ۵ سرویس سنگین (`SyncService.php`، `SyncReviewApplierHelper.php`، `AppVersionService.php`، `VocabularyQueryService.php` و `DualIdIntegrityAuditService.php`) به ۶ هلپر PSR-4 (`SyncPushBatchHelper.php`، `SyncUserCardStateApplierHelper.php`، `SyncReviewHistoryApplierHelper.php`، `AppVersionApkInspectorHelper.php`، `VocabularyCatalogFeedHelper.php` و `DualIdIntegrityTableHelper.php`) با حفظ تمام قراردادهای ممیزی، قفل خواندنی‌بودن `DualIdIntegrity*` و خطایابی دو شاخه روابط.
- **تصمیم `D130` (نسخه اندروید `7.8` / کد ساخت `1002` — اولویت سوم بهینه‌سازی‌های سرعت و حجم):**
  - **کاهش چشمگیر حجم APK و سرعت کامپایل:** حذف کامل وابستگی `material-icons-extended` (`۱۱٬۱۰۶` کلاس)، نگه‌داشت ۲۲ آیکون پایه روی `material-icons-core` و جایگزینی دقیق ۸۱ آیکون گسترده با بردارهای محلی هم‌شکل و دقیق (`ui/theme/icons/YadinVectorIconBuilder.kt` و `YadinExtendedIconsPart1..7.kt`)، همراه با افزودن `proguard-rules.pro` و فعال‌سازی `isMinifyEnabled = true` و `isShrinkResources = true` در `buildTypes.release` (`signingConfigs` بدون تغییر).
  - **کاهش مصرف حافظه داخلی، RAM و نگهداری SQLite اندروید:** ذخیره اتمیک پشتیبان‌های ایمنی در قالب فشرده `safety_backup_*.json.gz` در `BackupFileStorage.kt` با چرخش سازگار با فایل‌های قدیمی `.json` و بازگشایی خودکار در `BackupScreen.kt`، بازنویسی `SeedBackupRecovery.kt` با پارسر جریانی `SeedBackupRecoveryJsonParser.kt` (`JsonReader` + `GZIPInputStream`) بدون خواندن یکجا در حافظه RAM، و افزودن `YadinDatabase.compactStorage(runVacuum)` (اجرای `PRAGMA wal_checkpoint(TRUNCATE)` و `VACUUM` بیرون از تراکنش) پس از پاک‌سازی کلمات غیرفعال، بازیابی بکاپ و ارتقای بذر.
  - **سرعت انتقال وب و سرور PHP:** فعال‌سازی فشرده‌سازی `mod_deflate` و کش طولانی‌مدت فایل‌های دارایی دارای `?v=<hash>` (`YADIN_ASSET_IMMUTABLE`) در `.htaccess` (با حفظ کامل انسداد دایرکتوری‌های حساس)، فشرده‌سازی شرطی پاسخ‌های متنی/JSON بزرگ‌تر از `1KB` با `gzencode` در `Response::send()` (هنگام پشتیبانی `Accept-Encoding: gzip` و غیرفعال بودن `zlib.output_compression`)، و افزودن `<link rel="modulepreload">` برای ۹ ماژول آغازین هسته وب در `web/index.html`.

## اتصال مسیرهای سرور

مسیرهای مدیریت اشتراک، تاریخچه، سیاست و ورود گروهی به کنترلرها متصل شدند. مهاجرت ۰۰۷ پس از ۰۰۶ فقط سیاست اولیهٔ دست‌نخورده را غیرفعال می‌کند. پیش از فعال‌سازی، وضعیت مهاجرت و مقدار enforcementEnabled را از GET /api/v1/admin/subscription/policy بررسی کنید. فعال‌سازی به تصمیم مدیر وابسته است.

مسیر POST /api/v1/admin/migrations/apply برای اجرای مهاجرت‌های معوق از پنل، با کنترل احراز هویت و نقش مدیر ثبت شد. انتشار فایل‌ها به‌تنهایی به معنای اجرای مهاجرت نیست.

## پنل مدیریت و انتشار

## ۲. تب کاربران و اشتراک‌ها

در ورود مستقیم، فهرست کاربران در دسترس باشد. میان‌بر «تغییر آماده انتشار» از داشبورد مستقیماً صف تب دوم را باز کند. تغییر تب، جست‌وجو، فیلتر، صفحه و محل پیمایش را در همان نشست حفظ کند. پیش از کنارگذاشتن ویرایش ذخیره‌نشده هشدار نمایش داده شود.

### نمای فهرست

- چهار شمارنده برای کل حساب‌ها، حساب‌های فعال، اشتراک‌های نزدیک انقضا و منقضی. وضعیت فعال حساب از اعتبار اشتراک مستقل است. شمارنده‌ها از کل دادهٔ مجاز سرور بیایند. مدت «نزدیک انقضا» و وضعیت‌های مشمول در مرحلهٔ سوم با سیاست فعلی تطبیق داده شوند. نامحدودها تاریخ انقضای ساختگی نگیرند.
- جست‌وجو در نام نمایشی، نام کاربری، ایمیل و موبایل، فیلتر نقش، وضعیت حساب و اشتراک، مرتب‌سازی بر اساس نام، عضویت، آخرین ورود و انقضا. جست‌وجو و مرتب‌سازی پیش از صفحه‌بندی انجام شوند. تعداد نتایج فیلترشده جدا از کل کاربران نمایش داده شود.
- روی دسکتاپ جدول و روی موبایل کارت خلاصه شامل هویت، وضعیت، پلن، اعتبار و یک ورودی «ویرایش کاربر» باشد. ایجاد کاربر از بالای فهرست باز شود. فرم بلند به‌صورت دائمی نمایش داده نشود.
- سیاست عمومی و محدودیت پایه در بخش جمع‌شوندهٔ جدا با نمایش وضعیت روشن یا خاموش قرار گیرند. تغییر اعتبار یک فرد هرگز سیاست عمومی را ذخیره نکند.

### جزئیات کاربر

| بخش | اطلاعات و عملیات |
|---|---|
| مشخصات | نام و نام خانوادگی، نام نمایشی، نام کاربری و ایمیل. موبایل، تاریخ تولد، کشور و یادداشت خصوصی مدیر اختیاری‌اند. تاریخ عضویت و آخرین ورود فقط خواندنی‌اند |
| حساب و امنیت | نقش مدیر یا عضو، فعال یا غیرفعال، بازنشانی رمز، مشاهدهٔ دستگاه‌ها، لغو نشست انتخابی و نمایش آخرین همگام‌سازی |
| اشتراک | پلن‌های فعلی، شروع و پایان اعتبار، روزهای باقی‌مانده، تمدید ۷، ۳۰، ۹۰، ۱۸۰، ۳۶۵ روز یا دلخواه، نامحدود، تعلیق و ادامه، تاریخچه |
| وضعیت آموزشی | تعداد تمرین‌شده و یادگرفته، روزهای متوالی، دستاوردها، مرحلهٔ یادگیری و آخرین فعالیت. فقط خواندنی و منطبق با محاسبات خود یادین |

ذخیرهٔ هر بخش مستقل باشد. نام نمایشی فعلی کاربران حفظ شود و خودکار به نام و نام خانوادگی شکسته نشود. نبود داده با «ثبت نشده» و خطای دریافت با امکان تلاش مجدد نمایش داده شود. آمار آفلاین با زمان آخرین همگام‌سازی مشخص شود. برای مرحلهٔ آموزشی از منطق موجود استفاده شود و مرحلهٔ لایتنر یک واژه به‌جای مرحلهٔ کاربر نمایش داده نشود.

## ۳. تب محتوا و انتشار

| بخش جمع‌شونده | عملیات حفظ‌شده |
|---|---|
| صف انتشار | نسخه، شمارنده و جزئیات تغییرات، افزودن تکی و گروهی، انتقال کتابخانهٔ شخصی، بازخوانی، ویرایش، حذف از صف، پاک‌سازی پیش‌نویس، توضیح نسخه و انتشار |
| ابزارهای واژگان | کالیبراسیون دشواری و ورود بستهٔ رسمی با کنترل‌های فعلی |
| انتشار اندروید | مشخصات APK، نسخه و حداقل نسخه، نشانی دانلود، یادداشت و اجبار به‌روزرسانی |
| نگهداری سرور | وضعیت و اجرای مهاجرت‌های معوق، مستقل از فرم اشتراک و با دسترسی مدیر |

صف در ورود از میان‌بر باز باشد. فهرست بلند داخل محدودهٔ خودش پیمایش شود و شمارنده و فرمان انتشار در دسترس بمانند. باز کردن تب یا بخش هرگز باعث انتشار، ورود بسته یا اجرای مهاجرت نشود.

## ۴. حفظ داده و دسترسی

- کنترل نقش در سرور برای همهٔ عملیات و داده‌های مدیریتی الزامی است. مدیری که به عضو عادی تغییر نقش داده است نباید دسترسی قبلی را حفظ کند. آخرین مدیر فعال قابل تنزل یا غیرفعال‌سازی نیست.
- تغییر نام کاربری یا ایمیل با اعتبارسنجی، کنترل یکتایی و حفظ شناسهٔ داخلی انجام شود. تغییر مشخصات نباید حساب دیگری بسازد یا داده‌های آموزشی را جابه‌جا کند.
- رمز قبلی هرگز برگردانده نشود. بازنشانی رمز و غیرفعال‌سازی حساب، لغو نشست‌های فعلی را حفظ کنند. شناسهٔ محرمانهٔ نشست، رمز و متن یادداشت خصوصی در گزارش‌ها ثبت نشوند. اطلاعات خصوصی وارد همگام‌سازی عمومی یا خروجی سایر کاربران نشوند.
- تغییرات حساس با زمان، مدیر، کاربر هدف، نوع عملیات و نتیجه ثبت شوند. کاهش اعتبار نیازمند تأیید صریح است. در خطای شبکه تکرار همان درخواست تمدید نباید اعتبار را دوبار افزایش دهد.
- تغییر زمان شروع اعتبار قابلیت پیشنهادی است. اثر آن بر اشتراک فعلی، تعلیق و انقضا پیش از پیاده‌سازی تعیین شود. زمان محلی و زمان مرجع سرور هنگام تغییر تاریخ روشن باشند. مدیر فعال همچنان نامحدود است.
- برای حساب‌های قدیمی تکمیل فیلدهای جدید اجباری نشود. پیش‌فرض سیاست فعلی، تاریخچه، صف انتشار، روابط واژگان و پیشرفت کاربران دست‌نخورده بمانند.

## ۵. معیارهای پذیرش مرحلهٔ آزمون

این موارد برای آزمون آینده‌اند و هنوز اجرا نشده‌اند.

1. با بیش از ۲۰۰ حساب، کاربر صفحهٔ بعد از طریق جست‌وجو پیدا شود. بازگشت از ویرایش، فیلتر و مکان فهرست را حفظ کند. آمار کل با تغییر صفحه عوض نشود.
2. تغییر نام، ایمیل و موبایل پس از بازخوانی باقی بماند. ورودی تکراری یا نامعتبر باعث ذخیرهٔ ناقص نشود. حساب قدیمی بدون تاریخ تولد همچنان قابل استفاده باشد.
3. درخواست مستقیم عضو عادی برای مشاهده یا تغییر اطلاعات مدیرانه رد شود. حفاظت آخرین مدیر، ابطال نشست‌ها و محرمانگی یادداشت آزموده شوند.
4. تمدید تکراری، کاهش اعتبار، انقضا، تعلیق، نامحدود و سیاست خاموش بررسی شوند. ویرایش مشخصات روی اعتبار اثر نگذارد و برعکس.
5. نمای آموزشی با دادهٔ همگام‌شدهٔ همان کاربر مقایسه شود. مشاهدهٔ آن هیچ پاسخ، امتیاز یا موعد مروری را تغییر ندهد.
6. در دسکتاپ و موبایل راست‌به‌چپ، عرض ۳۶۰ پیکسل، پیمایش با صفحه‌کلید، بازگشت تمرکز، صف طولانی، خطای شبکه و حالت خالی هر دو تب آزموده شوند. عملیات انتشار و مهاجرت در محیط آزمون بررسی شوند.

## ۹. تحویل کد مرحلهٔ چهارم

- [نمای دو تب](../web/js/ui/adminDirectory.js)، [سرویس مدیریت](../src/Services/AdminDirectory.php)، [مهاجرت ۰۰۹](../database/migrations/009_admin_profiles.sql) و [آزمون مستقل](../tests/admin-directory.php) اضافه شدند. با ساختار قدیمی، رابط قبلی باقی می‌ماند.
- برای اینکه تلفن و ایمیل جست‌وجوشده در URL ثبت نشوند، رابط هنگام وجود عبارت جست‌وجو از POST /admin/users/search استفاده می‌کند. فهرست بدون جست‌وجو بر پایهٔ GET است. تجمیع فعلی روی سرور و در حافظه با یک سیاست و زمان مشترک انجام می‌شود. پیش از افزایش زیاد تعداد کاربران، مصرف حافظه و زمان پاسخ بررسی شود.
- منبع نام اندروید version-name.txt و نام پیشنهادی بیلد 2.6 است. نسخهٔ منتشرشده، حداقل نسخه و اجبار ارتقا با این تغییر عوض نمی‌شوند.
- آزمون محلی با SQLite و رابط شبیه‌سازی‌شده جای آزمون روی MariaDB، دو نشست واقعی هم‌زمان، مرورگر موبایل و نصب APK را نمی‌گیرد. اجرای این موارد، تأیید وضعیت واقعی سرور، انتشار و اجرای مهاجرت برای مرحلهٔ پنجم باقی است.

## ۱۰. انتشار وب

انتشار پنل از کامیت 9cd7156 در مرحلهٔ پنجم تأیید شد. پیش از اجرای ۰۰۹ پنل قبلی در دسترس می‌ماند. پس از اجرا، سلامت دیتابیس، شمارنده‌ها و جزئیات حساب بدون تغییر اعتبار، تمرین یا صف انتشار بررسی شوند. انتشار APK مستقل است.
 
<details>
<summary>قرارداد فنی جست‌وجو، فهرست و جزئیات حساب‌ها</summary>

## ۷. طرح فنی مرحلهٔ سوم

این بخش پیشنهاد پیاده‌سازی است. هیچ‌یک از ستون‌ها و مسیرهای پیشنهادی با ثبت این سند ایجاد نمی‌شوند. مبنا [مسیریاب](../src/App.php)، [سرویس کاربران](../src/Services/UserService.php)، [ارزیاب اشتراک](../src/Services/SubscriptionEvaluator.php)، [عملیات اشتراک](../src/Services/SubscriptionAdminService.php)، [همگام‌سازی](../src/Services/SyncService.php) و [ساختار یادگیری](../database/migrations/003_personal_learning_and_sync.sql) است.

### ۷.۱. داده و مالکیت

| محل | طرح پیشنهادی |
|---|---|
| users | حفظ id و public_id، نام کاربری، ایمیل، display_name، نقش، وضعیت و ستون‌های اشتراک. افزودن admin_profile_version از نوع BIGINT UNSIGNED با مقدار اولیهٔ ۱ برای کنترل ویرایش هم‌زمان |
| admin_user_profiles | رابطهٔ صفر یا یک رکورد برای هر کاربر. user_id کلید اصلی و خارجی هم‌نوع users.id با حذف آبشاری. first_name و last_name هرکدام VARCHAR(120)، phone_e164 از نوع VARCHAR(16)، birth_date از نوع DATE، country_code از نوع CHAR(2)، private_note از نوع TEXT با سقف ۲۰۰۰ نویسه. همهٔ این مشخصات اختیاری و قابل‌پاک‌کردن‌اند. created_at و updated_at به وقت UTC |
| devices و توکن‌های موجود | استفاده از device_name، platform، last_seen_at، revoked_at و last_sync_at. بدون کپی توکن‌ها یا ثبت دادهٔ جدید در دستگاه |
| audit_logs | ثبت عملیات مدیریتی با الگوی ممیزی موجود، شناسهٔ مدیر و هدف، نوع رویداد، زمان، نتیجه و نام فیلدهای تغییرکرده. بدون مقدار رمز، توکن، متن یادداشت، موبایل یا تاریخ تولد |
| داده‌های آموزشی | خواندن تجمیعی از user_learning_states، user_review_history، user_achievements و منابع فعلی آمار، بدون جدول موازی پیشرفت یا نوشتن در صف همگام‌سازی |

برای کاربران موجود رکورد خالی نسازید. اتصال چپ به پروفایل، نبود رکورد را مانند فیلدهای خالی نشان دهد. اولین ذخیرهٔ مشخصات تکمیلی در همان تراکنش حساب، رکورد را ایجاد کند. اطلاعات مدیریتی فقط از خروجی اختصاصی مدیر خوانده شوند. ساختار عمومی کاربر در ورود، همگام‌سازی و اندروید ثابت بماند.

### ۷.۲. قرارداد مدیریت کاربران

همهٔ مسیرها زیر `/api/v1/admin` هستند و در هر درخواست به مدیر فعال نیاز دارند. شناسهٔ کاربر در رابط جدید همان public_id است. قرارداد مسیرهای قدیمی و شناسه‌های پشتیبانی‌شدهٔ فعلی حفظ شود.

| مسیر | وضعیت و رفتار |
|---|---|
| GET /users | موجود. بدون پارامتر جدید، cursor عددی و پاسخ فعلی حفظ شود. پنل جدید با mode=directory از q، role، status، subscriptionFilter، sort، order، page و limit استفاده کند. نام فیلتر اشتراک فعلی هنگام اتصال کلاینت حفظ شود |
| GET /users/{id} | پیشنهادی. بازگرداندن مشخصات، profileVersion، وضعیت، نقش، تاریخ عضویت، آخرین ورود و خلاصهٔ اشتراک. یادداشت خصوصی فقط در جزئیات |
| POST /users | موجود. پذیرش اختیاری profile در کنار ورودی فعلی و ایجاد اتمی حساب و مشخصات. قواعد رمز و پلن فعلی حفظ شوند |
| PATCH /users/{id} | توسعهٔ مسیر موجود برای displayName، username، email، role، status و profile شامل firstName، lastName، phone، birthDate، countryCode و privateNote. پاسخ شامل نسخهٔ جدید و مشخصات ذخیره‌شده. PUT قبلی سازگار بماند |
| POST /users/{id}/reset-password | موجود. استفاده از مسیر مستقل، لغو نشست‌های کاربر و پاسخ ۲۰۴. رمز از PATCH پذیرفته نشود |
| GET /users/{id}/devices | پیشنهادی. فقط فهرست دستگاه‌ها، شناسهٔ قابل استفاده برای لغو، وضعیت، آخرین مشاهده و همگام‌سازی. دستگاه ثبت‌شده لزوماً نشست فعال نیست |
| DELETE /users/{id}/devices/{deviceId} | پیشنهادی. لغو دسترسی همان دستگاه و همهٔ توکن‌های دسترسی و نوسازی وابسته، بدون حذف دستگاه یا پیشرفت. تکرار موفق ۲۰۴، دستگاه متعلق به دیگری ۴۰۴ |
| GET /users/{id}/learning-summary | پیشنهادی. دریافت فقط هنگام باز شدن بخش آموزشی. جهت NORMAL یا REVERSE و زمان آخرین داده در پاسخ مشخص باشند |
| POST /users/{id}/subscription و GET /users/{id}/subscription/history | موجود. ادامهٔ استفاده از عملیات و تاریخچهٔ خود اشتراک |
| GET و PUT /subscription/policy | موجود. مستقل از ذخیرهٔ کاربر. اجرای مهاجرت از همان POST /migrations/apply به تب فنی منتقل شود |

**فهرست و شمارنده‌ها.** در حالت directory صفحه از ۱، اندازهٔ پیش‌فرض ۵۰ و سقف ۲۰۰ باشد. پاسخ شامل items، page، limit، filteredTotal، summary و asOf است. summary شامل total، activeAccounts، expiringSoon و expired، مستقل از فیلتر و صفحه است. activeAccounts بر اساس status=active محاسبه می‌شود. دو شمارندهٔ اشتراک از وضعیت‌های EXPIRING_SOON و EXPIRED با همان زمان UTC و همان سیاست SubscriptionEvaluator به دست می‌آیند. آستانهٔ expiringSoonHours قابل تنظیم و پیش‌فرض ۷۲ ساعت است. محدودیت خاموش به معنای حذف سابقه یا تغییر وضعیت قرارداد نیست.

جست‌وجو در نام‌ها، نام کاربری، ایمیل و شمارهٔ نرمال‌شده انجام شود. پارامترهای جست‌وجو در گزارش درخواست‌ها پنهان شوند. ترتیب فقط از فهرست مجاز displayName، createdAt، lastLoginAt و expiresAt انتخاب شود. مقدار خالی در انتها و id معیار نهایی رفع تساوی باشد. فیلترها و مرتب‌سازی پیش از برش صفحه اعمال شوند. مسیر جدید برای شمارش از فیلدهای لازم استفاده کند و برای هر کاربر پرس‌وجوی مجزا نزند. در مسیر فعلی شمارش فیلترشده به cursor وابسته است و مبنای آمار کل قرار نمی‌گیرد.

### ۷.۳. قواعد ذخیره و کنترل دسترسی

- در PATCH فیلد حذف‌شده از درخواست بدون تغییر می‌ماند. null صریح فقط برای فیلدهای اختیاری به معنای پاک‌کردن است. نام نمایشی ۱ تا ۱۲۰ نویسه و نام کاربری تابع اعتبارسنج فعلی است. ایمیل طبق قواعد ایجاد حساب نرمال شود. تغییر شناسهٔ ورود نباید با شناسهٔ حساب دیگری تداخل کند. کنترل نهایی یکتایی در دیتابیس انجام شود.
- موبایل با پیش‌شمارهٔ بین‌المللی و حداکثر ۱۵ رقم ذخیره شود. موبایل شناسهٔ ورود نیست و الزام یکتایی ندارد. تولد تاریخ معتبر تقویمی بدون ساعت و حداکثر امروز است. کشور کد دوحرفی معتبر است. همهٔ متن‌ها به شکل متن ساده نمایش داده شوند.
- پنل جدید expectedProfileVersion می‌فرستد. برای فیلدهای جدید اجباری است. رکورد هدف در تراکنش قفل شود، نسخه بررسی و در هر تغییر واقعی حساب حتی از مسیر قدیمی افزایش یابد. تعارض ۴۰۹ باعث حفظ فرم و پیشنهاد بازخوانی شود. نسخهٔ اشتراک مستقل است. از ذخیرهٔ تمام فرم هنگام تغییر یک بخش پرهیز شود.
- پیش از تغییر نقش یا وضعیت، مدیران فعال با ترتیب ثابت در تراکنش قفل و مجوز مدیر درخواست‌کننده دوباره ارزیابی شود. تنزل یا غیرفعال‌سازی آخرین مدیر فعال حتی در دو درخواست هم‌زمان رد شود. تغییر نقش یا غیرفعال‌سازی موجب ابطال نشست‌ها شود. دسترسی نامحدود مدیر از نقش او به دست آید و تغییر نقش اعتبار قراردادی قبلی را بازنویسی نکند.
- پاسخ‌های خطا با قالب فعلی سرور سازگار باشند. ۴۰۱ برای نشست نامعتبر، ۴۰۳ برای نداشتن مجوز، ۴۰۴ برای منبع ناموجود و ۴۰۹ برای تداخل شناسه یا نسخه. اعتبارسنجی خطای هر فیلد را جدا برگرداند. دادهٔ حساس در متن خطا منعکس نشود.

### ۷.۴. اشتراک و وضعیت آموزشی

تمدیدهای ۷، ۳۰، ۹۰، ۱۸۰، ۳۶۵ روز و دلخواه از extend_days استفاده کنند. سایر تغییرات از set_plan، gift_days، set_expires_at، pause، resume، expire_now، make_unlimited، make_free و set_timezone عبور کنند. دلیل، expectedVersion، کلید یکتای عملیات و تأیید کاهش اعتبار حفظ شوند. در تکرار همان درخواست بعد از قطع ارتباط کلید عوض نشود. نمای قبل و بعد، زمان محلی و UTC را مشخص کند.

**تصمیم پیشنهادی برای تاریخ شروع.** ارزیاب فعلی تاریخ شروع را در خروجی نشان می‌دهد اما شروع آینده را به‌عنوان مانع دسترسی اجرا نمی‌کند. برای اصلاح تاریخ، عملیات پیشنهادی set_started_at فقط برای پلن مدت‌دار بدون تعلیق، با شروع حداکثر اکنون و پیش از پایان، با ثبت دلیل و نسخه اجرا شود. انقضا ثابت بماند و اثر روی مدت به مدیر نشان داده شود. شروع در آینده تا طراحی وضعیت انتظار و سازگاری وب و اندروید رد شود. برای اشتراک معلق ابتدا از عملیات ادامهٔ موجود استفاده شود. تغییر تاریخ شروع از مسیر مشخصات کاربر ممنوع است.

پاسخ آموزشی شامل practicedCount، learnedCount، streakDays، achievementCount، learningStage، lastActivityAt، lastSyncAt و asOf باشد. شمارش واژه‌ها برای هر جهت با همان دامنه و قواعد داشبورد انجام شود. تعداد پاسخ‌ها جایگزین تعداد واژه‌های یکتا نشود. آخرین مرور از بیشینهٔ reviewed_at و آخرین همگام‌سازی ثبت‌شده از بیشینهٔ devices.last_sync_at خوانده شود. last_seen_at جایگزین همگام‌سازی نیست. محاسبهٔ روزهای متوالی با منطقهٔ زمانی کاربر و مرحله با منطق فعلی دستاوردها تطبیق داده شود. دادهٔ ناموجود null است. آزمون برابری با داشبورد برای هر دو جهت پیش‌شرط عرضه است.

### ۷.۵. استقرار، آزمون و بازگشت

1. پیش از اجرا، شمارهٔ بعدی مهاجرت و نوع کلیدهای دیتابیس واقعی بررسی و نسخهٔ پشتیبان قابل بازیابی تهیه شود. مهاجرت افزایشی با کنترل وجود جدول، ستون و کلید، قابل اجرای مجدد پس از توقف باشد. روی بازگشت تراکنشی DDL در MariaDB تکیه نشود.
2. سرور سازگار با ساختار قبلی پیش از فعال شدن رابط منتشر شود. تا پایان مهاجرت مسیرهای قبلی قابل استفاده بمانند و قابلیت جدید پیام روشن عدم آمادگی بدهد. تأیید سلامت سرور و ساختار جدید پیش از فعال‌سازی پنل لازم است.
3. آزمون‌های بخش ۵ به‌علاوهٔ دو ویرایش هم‌زمان، دو تنزل هم‌زمان، انقضای دقیق در مرز سیاست، شمارهٔ تکراری مجاز، نشست متعلق به کاربر دیگر، تاریخ شروع آینده و نبود یادداشت خصوصی در خروجی عادی اجرا شوند.
4. هنگام اختلال، رابط و مسیرهای جدید غیرفعال و نسخهٔ سازگار قبلی بازگردانده شود. ستون‌ها و پروفایل‌های ثبت‌شده حذف نشوند. بازگشت کد نشست لغوشده را فعال نمی‌کند.
5. با توجه به استقرار خودکار main، پیش از ثبت کد اجرایی مرحلهٔ چهارم، انتشار ناخواستهٔ قابلیت ناقص باید با غیرفعال بودن پیش‌فرض آن مهار شود. این سند مجوز اجرای مهاجرت روی هاست نیست.

</details>

[فهرست فصل‌ها](#toc)

<a id="s15"></a>

# 15. مسیر یادگیری و انتخاب کارت‌ها

در انتخاب خودکار، هیچ مرحله‌ای با تعداد نشان‌ها قفل نمی‌شود. ابتدا کارت‌های تمرین‌شدهٔ سررسیدشدهٔ مرحله‌بندی‌شده، سپس کارت‌های جدید از مرحلهٔ ۱ تا ۲۰ و در صورت باقی‌ماندن ظرفیت، سایر کارت‌های واجد شرایط بررسی می‌شوند. انتخاب دستی فیلترها و سقف مجاز حساب پابرجاست. قرار گرفتن یک کلمه در پشت کارت به معنای سررسید آن نیست.

## Session selection

- **Language-independent 20-stage progression (`2026-12-21` update via [`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit)):** Both `es` and `fa` entries maintain independent educational profiles (`concepts.priority_stage` `1..20` or explicit `UNCLASSIFIED` when evidence is insufficient, `default_difficulty`, `categoryIds`, `grammarRole`, `isNegative`) evaluated in the prompt language rather than inherited across translations. Unseen `global` concepts with `NULL` stage fall back to explicit `UNCLASSIFIED` (for uncurated entries) or their language's classifier (`StageClassifier` / `PersianStageClassifier`), while `personal` concepts stay `NULL` in storage and are placed at path-scoped `userStage` during selection.
- **70/30 priority split & backlog balance ([`REVIEW_SELECTION_SYSTEM.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-review-selection-system) Sections 5, 11, 13):**
  - `userStage = min(20, max(1, totalUnlockedMedals + 1))` computed per learning path `(promptLanguage, targetLanguage)` from the 5 achievement branches (20 medals total).
  - In split-eligible automatic modes (`DAILY`, `RANDOM`, `FSRS`, `SM2` without active user filters): ~70% priority bucket (`effectiveStage <= userStage`, due oldest-overdue first then fresh) and ~30% higher practiced due bucket (`effectiveStage > userStage`). Constants (`0.70`, `0.30`, `MIN_FRESH_ON_BACKLOG = 1`) are configurable.
  - On due backlog, fresh share shrinks but never drops to zero (`MIN_FRESH_ON_BACKLOG = 1`) when eligible fresh cards exist; when due cards are scarce, fresh cards fill the remaining capacity.
  - Fresh cards from `stage > userStage` enter only after fresh cards in `1..userStage` are exhausted, taken from the next consecutive stage.
  - Active user filters and `WEEKLY` / `MONTHLY` / `LEARNED` modes remove the `userStage` cap while preserving ascending stage and overdue-first ordering.
- **Bidirectional 3-bucket opposite-direction priority ([`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit)):** In both `es -> fa` and `fa -> es`, read-time selection constructs three non-overlapping buckets before truncating to `maxCards`: (1) urgent due cards in the active path, (2) all remaining eligible candidates linked via active direct authorized `translations` to any entry with a submitted attempt (correct or wrong) in the opposite path (deduplicated by `prompt_entry_id`, with no fixed percentage cap and taking precedence over normal new/review ratios), and (3) remaining eligible candidates via the standard algorithm. Reading this priority never mutates state, mastery, difficulty, or due dates in the opposite direction. *(Supersedes the legacy ES-coupled 3-tier REVERSE rule.)*
- **Unrestricted Review Setup counts & Basic gating:** Review Setup totals and difficulty breakdowns reflect all eligible concepts in the active filters. Basic-tier `maxNewPublicStage = 3` and daily quotas remain enforced identically in counts and session creation.
- **Related flashcard review (+2 stage tolerance):** When `relatedReview` is enabled in Flashcard mode, eligible related concepts within `+2` stages of a staged anchor (`relStage <= anchorStage + 2`) can be promoted immediately behind that anchor within the session limit. Future-scheduled cards (`nextReviewDay > today`) are never pulled out of SRS scheduling.
- **Web asset cache busting:** `src/App.php` hashes `/web/js/domain/priorityPilot.js` and `/web/js/core/reviewEngine.js` in `__YADIN_ASSET_VER__`.

## Verification

Run `python3 -m unittest discover -s tests -p "test_*.py" -v`, `node --test tests/domain-algorithms.test.mjs`, and `sh android-reference/gradlew -p android-reference :app:testDebugUnitTest --no-daemon --console=plain` to verify DB-backed `priorityStage`, `StageClassifier` fallback, `userStage` calculation, 70/30 split with `minFreshOnBacklog = 1`, consecutive next-stage fresh fallback, reverse-tier ordering, Basic-tier stage gating, and `+2` stage related tolerance.

## مبنای آموزشی طبقه‌بندی

هدف آموزش تدریجی از نیازهای روزمره تا ساختارهای پیشرفته است. قواعد زیر معیار بازبینی آموزشی‌اند. آمار پیاده‌سازی در گزارش نسخهٔ ۱۳۵ آمده است.

## بخش دوم: اصول پایه و قوانین حاکم بر دسته‌بندی (قواعد الگوریتمیک)

این اصول برای جلوگیری از به‌هم‌ریختگی دیتابیس در آینده و آماده‌سازی برای دسته‌بندی خودکار تعریف شده‌اند:

1. **عدم وابستگی به ظرفیت عددی ثابت:** هیچ مرحله‌ای سقف یا کف عددی اجباری ندارد. تنها معیار ورود یک رکورد به یک مرحله، تطابق ویژگی‌های زبانی و کاربردی آن با معیارهای آن مرحله است.
2. **تحلیل ۱۰۰٪ مبتنی بر زبان سؤال (Prompt Language-First):** در برنامه اسپانیایی، تشخیص زمان فعل، وجه، شخص، ساختار نحوی و دشواری منحصراً از روی متن و دستور زبان اسپانیایی انجام می‌شود؛ به‌موازات آن، برای مدخل‌های فارسی نیز برنامه ۲۰‌مرحله‌ای، الگوریتم طبقه‌بندی، سختی پایه و پالایش **مستقل از ترجمه اسپانیایی** بر پایه بسامد، ساخت‌واژه، ثبت و دستور فارسی اجرا می‌شود ([`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit) و [`V5_MULTILINGUAL_STAGE1_REPORT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stage1-report)).
3. **مستقل از برچسب‌های موضوعی عام (Topic-Agnostic):** برچسب موضوعی مثل «حمل‌ونقل» یا «سلامت» به تنهایی تعیین‌کنندهٔ مرحله نیست؛ بلکه **کاربرد روزمره در مقابل تخصصی بودن** ملاک است. برای نمونه، *subir* (سوار شدن)، *coger un taxi* (تاکسی گرفتن) و *me duele la cabeza* (سرم درد می‌کند) در مراحل ۱ تا ۳ قرار می‌گیرند، اما واژگان فنی آیین‌نامهٔ رانندگی یا اصطلاحات بالینی پزشکی به مراحل پایانی منتقل می‌شوند.
4. **ترکیب متوازن دستور زبان و واژگان در هر مرحله:** هیچ مرحله‌ای تک‌بعدی (صرفاً فعل یا صرفاً اسم) نیست. در هر مرحله، گرامر هدف در کنار واژگان، صفات، قیود و عبارات هم‌سطح خود ارائه می‌شود تا کاربر بتواند بلافاصله جمله‌سازی کند.
5. **تفکیک هوشمندانهٔ صرف افعال:** با توجه به ذخیره شدن افعال به‌صورت «ضمیر + فعل» در دیتابیس، تنها در **زمان حال ساده (Presente)** به دلیل حجم بالای افعال پایه و پرهیز از شوک شناختی به مبتدیان، ضمایر در ۳ مرحله تفکیک شده‌اند (`yo/tú` ← `él/ella/usted` ← `ضمایر جمع`). از زمان‌های گذشته به بعد، تمام ضمایر هر زمان در یک مرحلهٔ واحد تجمیع می‌شوند.
6. **تفکیک وجه امری (Imperativo) به دو لایه:** صورت‌های امری بسیار کوتاه و حیاتی در مکالمه روزمره (مثل *mira, ven, dime, espera*) در مراحل ابتدایی (مرحله ۴) معرفی می‌شوند، اما ساختار کامل امری رسمی و منفی (*no gires, añada*) در مرحلهٔ ۱۴ آموزش داده می‌شود.
7. **اولویت‌بندی بدون قفل سخت (Soft Progression):** این ۲۰ مرحله مسیر پیش‌فرض و پیشنهادی آموزش از صفر را می‌سازند، اما دسترسی آزاد کاربر از طریق جستجو یا فیلترهای دستی را مسدود نمی‌کنند.

---

## بخش سوم: نقشهٔ جامع و استاندارد ۲۰ مرحله‌ای

### فاز اول: بقای زبانی، حال ساده و ارتباطات پایه (مراحل ۱ تا ۶ — معادل A1)

* **مرحله ۱: هستهٔ پایه، بقای فوری و مصدرهای ضروری**
* **واژگان و عبارات:** احوال‌پرسی و تعارفات پایه (*hola, adiós, gracias, por favor, perdón, sí, no*)، ضمایر فاعلی مفرد و جمع پایه (*yo, tú, usted, nosotros*)، حروف اضافه و ربط حیاتی (*de, en, a, y, o, con, sin, para*)، اعداد ۱ تا ۲۰، رنگ‌های اصلی، اعضای درجه‌یک خانواده (*madre, padre, hermano/a*)، نیازهای فوری (*agua, pan, café, baño, casa, calle, comida*) و عبارات بقا (*no entiendo, ayuda*).
* **افعال و گرامر:** پرکاربردترین افعال زبان اسپانیایی **فقط در حالت مصدر** (*ser, estar, tener, hacer, ir, venir, querer, poder, hablar, comer, beber, vivir, dormir, trabajar*).
* **خط قرمز (ممنوعات):** هرگونه صرف فعل، جملات چندبخشی، واژگان انتزاعی یا تخصصی.


* **مرحله ۲: نیازهای اولیه، جملات کوتاه پایه و حال ساده (`yo` و `tú`)**
* **واژگان و عبارات:** خوراکی‌ها و نوشیدنی‌های بسیار رایج (*arroz, leche, fruta, ensalada*)، روزهای هفته، قیدهای زمان پایه (*hoy, mañana, ayer, ahora, siempre, nunca*)، صفت‌های کلیدی دوقطبی (*bueno/malo, grande/pequeño, nuevo/viejo, fácil/difícil*) و واژگان پایهٔ حرکت و جهت (*subir, bajar, entrar, salir, abrir, cerrar, derecha, izquierda*).
* **افعال و گرامر:** صرف حال ساده (**Presente**) منحصراً برای اول‌شخص و دوم‌شخص مفرد (`yo` و `tú`) در افعال پایه + عبارات ۲ تا ۴ کلمه‌ای ضروری (*tengo hambre, quiero agua, ¿cuánto cuesta?, no sé*).
* **خط قرمز:** ضمایر سوم‌شخص و جمع، زمان‌های غیر از حال، واژگان کم‌کاربرد.


* **مرحله ۳: زندگی در شهر، مسیر و سلامت پایه، و حال ساده (`él / ella / usted`)**
* **واژگان و عبارات:** مکان‌ها و حمل‌ونقل شهری (*coger un taxi, girar a la derecha/izquierda, autobús, metro, tren, parada, aeropuerto, hotel, tienda, banco, hospital, farmacia*)، اعضای اصلی بدن و نیاز پزشکی فوری (*cabeza, mano, ojo, médico, fiebre*) و وسایل ضروری منزل (*mesa, silla, cama, puerta, llave*).
* **افعال و گرامر:** صرف حال ساده برای سوم‌شخص مفرد و خطاب محترمانه (`él / ella / usted`) + ساختارهای پرکاربرد *hay / está / me duele...* + مصدرهای پرکاربرد ردهٔ دوم (*buscar, encontrar, pagar, comprar, vender, leer, escribir*).
* **خط قرمز:** عبارات فنی آیین‌نامه، آناتومی تخصصی، زمان‌های گذشته.


* **مرحله ۴: جمع‌گویی، خرید، رستوران و حال ساده (`nosotros / vosotros / ustedes / ellos`)**
* **واژگان و عبارات:** درخواست‌های کوتاه در فروشگاه و رستوران (*la cuenta, por favor, una mesa para dos, ¿hay parking?, ¿puedo pagar con tarjeta?*)، پوشاک پایه، آب‌وهوای روزمره (*frío, calor, sol, lluvia*) و قیدهای مکان پایه (*aquí, allí, cerca, lejos, antes, después*).
* **افعال و گرامر:** صرف حال ساده برای تمامی ضمایر جمع + افعال بازتابی سادهٔ روزمره (*llamarse, levantarse, ducharse*) + **امرهای خیلی کوتاه و پرتکرار روزمره** (*mira, ven, dime, espera, abre, cierra, pasa*).
* **خط قرمز:** جملات طولانی، زمان‌های گذشته، وجه التزامی، امرهای منفی و رسمی پیچیده.


* **مرحله ۵: تثبیت زمان حال، پرسش و نفی، افعال بی‌قاعده و مصدرهای متوسط**
* **واژگان و عبارات:** تکمیل واژگان خانه، شغل‌های رایج (*profesor, cocinero, conductor*)، قیدهای مقدار و تکرار (*mucho, poco, bastante, demasiado, también, tampoco*) و جملات پرسشی و منفی روزمره با کلمات پرسشی (*qué, quién, dónde, cuándo, por qué, cómo*).
* **افعال و گرامر:** مصدر افعال پرکاربرد سطح متوسط (`MEDIUM`) + صرف افعال بی‌قاعدهٔ پرکاربرد در حال ساده (*voy, vengo, tengo, digo, hago, sé, puedo*) + ساختارهای مصدری الزامی و توانی (*tener que + مصدر*، *poder + مصدر*، *querer + مصدر*).
* **خط قرمز:** صرف‌های گذشته، آیندهٔ ساده و شرطی.


* **مرحله ۶: کارهای روزمره در منزل، آشپزی و روابط خانوادگی (سطح متوسط)**
* **واژگان و عبارات:** واژگان و عبارات متوسط آشپزی (*salsa, ingredientes, cocinar, hervir, freír*)، لوازم و امور منزل (*lavadora, nevera, plancha, limpiar, ordenar*)، روابط خانوادگی گسترده‌تر (*primo, sobrino, suegro, boda*) و عبارات کوتاه مکالمه‌ای سطح متوسط.
* **افعال و گرامر:** ترکیب‌های فعلی کوتاه «فعل/مصدر + مفعول مستقیم» در موقعیت‌های روزمره (*alquilar una casa, apagar la televisión, añadir agua*) و افعال شبیه *gustar* در سطح پایه (*me gusta, me encanta, me interesa*).
* **خط قرمز:** اصطلاحات غیرشفاف و کنایی، جملات مرکب بلند، واژگان تخصصی.



---

### فاز دوم: زمان‌های آینده نزدیک، استمراری و ورود به گذشته (مراحل ۷ تا ۱۲ — معادل A2 تا B1)

* **مرحله ۷: برنامه‌ریزی و قصد (آیندهٔ نزدیک `ir a`) و واژگان سفر و کار پایه**
* **واژگان و عبارات:** واژگان کاربردی متوسط در سفر، تفریح و محیط کار (*equipaje, reserva, pasaporte, billete, oficina, reunión, correo, horario, descanso*) و عبارات موقعیتی کوتاه.
* **افعال و گرامر:** ساختار آیندهٔ نزدیک (**ir a + مصدر** مانند *voy a viajar, vamos a comer*) به عنوان پل ورود به آینده + افعال غیرتصریفی متوسط.
* **خط قرمز:** آیندهٔ سادهٔ تصریفی (*Futuro Simple*) و زمان‌های گذشته.


* **مرحله ۸: توصیف کارهای در جریان (`estar + gerundio`) و جملات مکالمه‌ای کوتاه**
* **واژگان و عبارات:** صفت‌های توصیفی رفتار و کیفیت اشیا (*amable, tranquilo, nervioso, cómodo, limpio, sucio, rápido, lento*)، احساسات روزمره و جملات کوتاه مکالمه‌ای (تا حدود ۶ کلمه) در سطح متوسط.
* **افعال و گرامر:** ساختار حال استمراری (**estar + gerundio**) و وجه‌های وصفی در جریان (*-ando / -iendo / -yendo* مانند *hablando, comiendo, leyendo*).
* **خط قرمز:** زمان‌های گذشته و جملات چندبندی پیچیده.


* **مرحله ۹: تجربه‌ها و گذشتهٔ متصل به حال (`Pretérito Perfecto`)**
* **واژگان و عبارات:** قیدها و نشانه‌های گذشتهٔ نزدیک یا نامعین (*hoy, esta semana, este año, ya, todavía no, alguna vez, nunca*)، حروف ربط پایه در گفتگو (*porque, pero, aunque, entonces*) و جملات مکالمه‌ای واقعی (*He cogido un resfriado*).
* **افعال و گرامر:** گذشتهٔ نقلی / حال کامل برای **همهٔ ضمایر** (*he / has / ha / hemos / habéis / han + participio*) + صفت‌های مفعولی بی‌قاعده و پرکاربرد (*hecho, visto, abierto, cerrado, puesto, vuelto, escrito*).
* **خط قرمز:** گذشتهٔ سادهٔ دور (*Indefinido*) و گذشتهٔ استمراری (*Imperfecto*).


* **مرحله ۱۰: گذشتهٔ ساده (`Pretérito Indefinido`) و تک‌واژه‌های سطح بالاتر روزمره**
* **واژگان و عبارات:** نشانه‌های زمانی گذشتهٔ قطعی و دور (*ayer, anoche, la semana pasada, el año pasado, hace dos días*) همراه با تک‌واژه‌های سطح بالاتر (`HARD`) در امور روزمره، غذاها، لوازم منزل و جزئیات گفتگو.
* **افعال و گرامر:** صرف گذشتهٔ ساده برای **همهٔ ضمایر** (باقاعده‌ها و بی‌قاعده‌های پرکاربرد مثل *fui, hice, tuve, dije, pude, vine, estuve, puse, supe*).
* **خط قرمز:** گذشتهٔ استمراری، آیندهٔ ساده، شرطی و جملات فنی.


* **مرحله ۱۱: گذشتهٔ استمراری (`Pretérito Imperfecto`) و گسترش واژگان انتزاعی و افعال**
* **واژگان و عبارات:** اسم‌ها، صفت‌ها و قیدهای سطح بالاتر (`HARD`) در واژگان عمومی (مفاهیم انتزاعی‌تر، ویژگی‌های شخصیتی و توصیفات دقیق‌تر محیط و افراد) و مصدر افعال سطح بالاتر (*abordar, acoger, asumir, compensar*).
* **افعال و گرامر:** صرف گذشتهٔ استمراری برای **همهٔ ضمایر** (پسوندهای *-aba / -ía* و بی‌قاعده‌های *era, iba, veía*) برای بیان عادت‌ها، خاطرات و توصیف پس‌زمینه در گذشته.
* **خط قرمز:** اصطلاحات کنایی، وجه التزامی و قوانین تخصصی.


* **مرحله ۱۲: روایت و داستان‌گویی در گذشته و واژگان تخصصی‌تر کار، سفر و سلامت**
* **واژگان و عبارات:** تک‌واژه‌های سطح بالاتر (`HARD`) در موضوعات کسب‌وکار، سفر، ورزش و سلامت/پزشکی غیرعامی + ربط‌دهنده‌های روایتی (*mientras, cuando, de repente, por fin, al final*).
* **افعال و گرامر:** جملات و عبارت‌های روایتی گذشته (**ترکیب هم‌زمان گذشتهٔ ساده و گذشتهٔ استمراری** در یک بافت) و صورت‌های فعلی غیرمصدر در سطح بالاتر.
* **خط قرمز:** آیندهٔ ساده، شرطی و جملات بسیار بلند چندبندی.



---

### فاز سوم: آینده، شرطی، وجه التزامی و تسلط بر عبارات پیچیده (مراحل ۱۳ تا ۱۶ — معادل B1+ تا B2)

* **مرحله ۱۳: آیندهٔ ساده (`Futuro Simple`) و جملات مکالمه‌ای و اداری پیشرفته**
* **واژگان و عبارات:** عبارت‌ها و جملات سطح بالاتر (`HARD`) در مکالمات روزمره، تعاملات اداری، برنامه‌ریزی‌ها، قول و قرارها، خرید و رستوران.
* **افعال و گرامر:** صرف آیندهٔ ساده برای **همهٔ ضمایر** (باقاعده‌ها و بی‌قاعده‌های اصلی مثل *haré, podré, tendré, vendrá, sabré, diré, pondré*).
* **خط قرمز:** وجه شرطی، وجه التزامی پیشرفته و ضرب‌المثل‌ها.


* **مرحله ۱۴: زمان شرطی (`Condicional`)، امرهای رسمی و منفی، و قوانین کاربردی مسیر**
* **واژگان و عبارات:** درخواست‌های مؤدبانه و رسمی (*¿podría...?, me gustaría...*)، توصیه‌ها، هشدارها و عبارت‌های کاربردی خودرو، مسیر و قوانین حرکت در سطح بالاتر.
* **افعال و گرامر:** صرف زمان شرطی برای **همهٔ ضمایر** + **صورت‌های امری منفی و رسمی/محترمانه** (*añada, no gires, no fumes, dígame*) در عبارت‌ها و جملات کاربردی.
* **خط قرمز:** التزامی‌های پیچیدهٔ گذشته و اصطلاحات ادبی/کنایی.


* **مرحله ۱۵: وجه التزامی حال (`Presente de Subjuntivo`) و عبارت‌های چندکلمه‌ای تخصصی**
* **واژگان و عبارات:** عبارت‌های ۲ تا ۵ کلمه‌ای در سطح بالاتر (`HARD`) در موضوعات کار، قراردادها، پزشکی، سفر و مقررات فنی ترافیک و شهر.
* **افعال و گرامر:** صرف وجه التزامی حال برای **همهٔ ضمایر** + ساختارهای بیان آرزو، تردید، الزام، احساس و هدف (*espero que..., quiero que..., es importante que..., para que..., ojalá..., dudo que...*).
* **خط قرمز:** لغات بسیار نادر (`VERY_HARD`) و جملات بسیار بلند چندبندی.


* **مرحله ۱۶: ساختارهای چندبخشی، هم‌آیی‌ها (`Collocations`) و اصطلاحات رایج**
* **واژگان و عبارات:** اصطلاحات پرکاربرد و نیمه‌شفاف (سطح `MEDIUM` و `HARD`)، عبارت‌های فعلی مرکب و هم‌آیی‌های طبیعی (*ponerse de acuerdo, echar una mano, darse cuenta de, tener en cuenta*) و جملات بلندتر موقعیتی.
* **افعال و گرامر:** جملات مرکب چندبندی + **پریفراسیس‌های فعلی (`Perífrasis verbales`)** پرکاربرد (*acabar de + مصدر*، *volver a + مصدر*، *dejar de + مصدر*، *llevar + gerundio*).
* **خط قرمز:** لغات نادر و فنی `VERY_HARD` و ضرب‌المثل‌های قدیمی.



---

### فاز چهارم: اصطلاحات بومی، زبان رسمی، ضرب‌المثل‌ها و واژگان فنی (مراحل ۱۷ تا ۲۰ — معادل B2+ تا C1/C2)

* **مرحله ۱۷: اصطلاحات کنایی و غیرشفاف، زبان محاورهٔ پیشرفته و واژگان دشوار روزمره**
* **واژگان و عبارات:** اصطلاحات کنایی و غیرشفاف (`VERY_HARD`)، تعابیر خودمانی و محاوره‌ای بومی و تک‌واژه‌ها/عبارات دشوار در موضوعات روزمره (مکالمه، غذا، خانه و خانواده).
* **افعال و گرامر:** کاربردهای استعاری و اصطلاحی افعال در زبان بومی که معنای لغوی مستقیم ندارند.
* **خط قرمز:** اصطلاحات تک‌تخصصی مهندسی/پزشکی و جملات طولانی روایی ادبی.


* **مرحله ۱۸: واژگان ادبی، رسمی، انتزاعی و غیرروزمره**
* **واژگان و عبارات:** تک‌واژه‌ها و عبارت‌های کوتاه سطح بالا (`VERY_HARD`) در حوزه‌های اقتصاد، حقوق، علوم، ادبیات، طبیعت، مشاغل پیشرفته و مفاهیم انتزاعی کم‌تکرار.
* **افعال و گرامر:** مصدرها و صرف‌های کم‌تکرار، رسمی یا ادبی (مانند التزامی گذشته *Imperfecto de Subjuntivo* در متون رسمی) و اسم‌مصدرهای پیچیده.
* **خط قرمز:** واژگان پایه و روزمره.


* **مرحله ۱۹: جملات بلند و پیچیده، ضرب‌المثل‌ها و تعابیر فرهنگی**
* **واژگان و عبارات:** جملات کامل بلند و چندبخشی در تمام موضوعات (روایت‌ها، توصیفات دقیق، جملات پیچیدهٔ اداری/سفری) + **ضرب‌المثل‌ها و تعبیرهای فرهنگی (`Refranes`)**.
* **افعال و گرامر:** ترکیب چند بند دستوری با ضمایر موصولی پیچیده (*el cual, cuyo, lo que*) و زمان‌های مرکب گذشته، شرطی و التزامی در یک جملهٔ کامل.
* **خط قرمز:** تک‌واژه‌های ایزوله و ساده.


* **مرحله ۲۰: واژگان و اصطلاحات کاملاً تخصصی و فنی (قلهٔ تسلط)**
* **واژگان و عبارات:** لغات و عبارت‌های تخصصی و فنی دقیق (مانند آناتومی و پزشکی بالینی، اصطلاحات فنی و حقوقی دقیق رانندگی و ترابری، واژگان فنی مهندسی و مالی و مفاهیم نادر).
* **افعال و گرامر:** ساختارهای رسمی مجهول (*Pasiva refleja* و مجهول با *ser*) و ترکیب‌های اسمی‌شدهٔ کاملاً تخصصی.
* **خط قرمز:** هرگونه واژه یا عبارت عمومی که زبان‌آموز پیش از تسلط کامل به زبان به آن نیاز دارد.



---

## بخش چهارم: منطق تخصیص جملات، مثال‌ها و تضمین پوشش ۱۰۰٪ دیتابیس

در دیتابیس یادین، تعداد زیادی جملهٔ کامل، مثال آموزشی و عبارت بدون فعل وجود دارد. برای اینکه هیچ رکوردی بلاتکلیف نماند و کاربر با ساختار یا واژه‌ای جلوتر از سطح خود غافلگیر نشود، قوانین زیر بر تمامی جملات و عبارات اعمال می‌شود:

### ۱. قانون سقف دشواری (`Ceiling Rule / Bottleneck Principle`)

هر جمله یا مثال از دو بُعد سنجیده می‌شود: **پیچیدگی گرامری (سخت‌ترین زمان/وجه فعل به‌کاررفته)** و **پیچیدگی واژگانی (سخت‌ترین واژهٔ داخل جمله)**. مرحلهٔ نهایی هر جمله از فرمول زیر به دست می‌آید:


$$\text{Stage}_{\text{Sentence}} = \max(\text{Stage}_{\text{Grammar}}, \text{Stage}_{\text{Hardest\_Word}})$$

* *مثال کاربردی:* اگر جمله‌ای از نظر گرامری کاملاً زمان حال ساده (مرحله ۲) باشد، اما یک واژهٔ سطح `HARD` متعلق به مرحله ۱۱ در آن به کار رفته باشد، کل جمله به **مرحله ۱۱** منتقل می‌شود. به همین ترتیب، اگر جمله‌ای دو فعل در زمان‌های مختلف داشته باشد (مثلاً حال ساده + گذشته ساده)، زمان دشوارتر مبنا قرار می‌گیرد.

### ۲. توزیع تیپ‌های جملات و مثال‌ها در طول مراحل

| تیپ جمله / مثال در دیتابیس | ویژگی ساختاری و طول | بازهٔ قرارگیری |
| --- | --- | --- |
| **۱. جملات قالبی بقا (Formulaic)** | عبارات ثابت و ضروری بدون نیاز به تحلیل گرامری (*¿Cómo te llamas?*, *Me duele la cabeza*, *La cuenta, por favor*) | **مراحل ۱ تا ۴** |
| **۲. جملات سادهٔ تک‌فعلی** | ۳ تا ۶ کلمه، یک فعل در زمان حال، آینده نزدیک یا حال استمراری با واژگان پایه و متوسط (*Hoy trabajo en la oficina*) | **مراحل ۲ تا ۸** |
| **۳. جملات خبری و پرسشی در گذشته** | جملات تک‌فعلی یا دوکلمه‌ای در ماضی نقلی، ساده یا استمراری (*Ayer fui al médico*, *Cuando era niño...*) | **مراحل ۹ تا ۱۱** |
| **۴. جملات مرکب هم‌تراز و روایی** | جملات ۲ بخشی متصل با *y, pero, porque, cuando, mientras* با واژگان سطح متوسط تا `HARD` | **مراحل ۱۲ تا ۱۴** |
| **۵. جملات پیچیده و وجهی** | جملات شرطی، التزامی، آرزو، تردید و جملات مثال اداری و کاری رسمی | **مراحل ۱۴ تا ۱۶** |
| **۶. جملات بلند، کنایی، ضرب‌المثل و فنی** | جملات چندبندی طولانی، اصطلاحات استعاری، ضرب‌المثل‌ها و مثال‌های تخصصی | **مراحل ۱۷ تا ۲۰** |

### ۳. قانون تور ایمنی و پوشش کامل (`Zero-Orphan Policy`)

* **عبارات فاقد فعل (عبارات اسمی، قیدی و وصفی مثل *un poco más tarde* یا *sin lugar a dudas*):** مرحلهٔ آن‌ها منحصراً بر اساس سخت‌ترین واژهٔ سازنده + میزان استعاری بودن تعیین می‌شود (عبارات شفاف در مراحل ۱ تا ۱۰، هم‌آیی‌ها در مرحله ۱۶، و عبارات کنایی در مرحله ۱۷).
* **ترکیب‌های گرامری خاص (مثلاً فعل بازتابی در زمان آینده یا وجه التزامی):** اولویت همواره با زمان یا وجه پیچیده‌تر است (فعل بازتابی در حال ساده ← مرحله ۴؛ در گذشته ساده ← مرحله ۱۰؛ در وجه التزامی ← مرحله ۱۵).
* **تخصیص قطعی (Catch-All Mapping):** با اعمال قانون `max()` روی ویژگی‌های هر رکورد، **هیچ‌یک از ۱۳,۵۰۰ رکورد** خارج از این ۲۰ مرحله باقی نمی‌ماند و هر رکورد دقیقاً به یک مرحلهٔ یکتا تخصیص می‌یابد.

---

## بخش پنجم: پرسش‌های کلیدی برای نقد و بازبینی نهایی

1. **هماهنگی واژگان و گرامر (مراحل ۱ تا ۱۰):** آیا توالی ورود واژگان غیرفعلی (غذا، مکان‌ها، اعضای بدن، جهت‌ها، صفت‌ها) با ترتیب گرامری (مصدر ← حال ساده به تفکیک شخص ← آینده نزدیک ← حال استمراری ← ماضی نقلی ← ماضی ساده) هماهنگی بهینه دارد یا در مرحله‌ای دچار کمبود/تراکم واژگان می‌شود؟
2. **دقت قانون سقف دشواری روی جملات:** آیا اعمال سخت‌گیرانهٔ فرمول $\max(\text{Grammar}, \text{Word})$ باعث نمی‌شود جملات ساده و مفید صرفاً به خاطر داشتن یک اسم غیرروزمره به مراحل خیلی بالا پرتاب شوند، یا برای آموزش استاندارد دقیقاً همین رفتار مطلوب است؟
3. **نقطهٔ ورود ساختارهای پرکاربرد غیرتصریفی:** آیا جایگاه ساختارهایی مانند *gustar / encantar / doler* (مراحل ۳ و ۶) و افعال وجهی (*tener que, poder, deber*) برای مکالمه‌محور بودن اپلیکیشن به اندازهٔ کافی زود انتخاب شده است؟

---

**گام بعدی پس از تأیید نهایی:** تبدیل این ۲۰ قانون و فرمول تخصیص جملات به یک **پایپ‌لاین دسته‌بندی خودکار (Rule-Based + NLP/LLM Classifier)** برای برچسب‌گذاری دقیق تمامی ۱۳,۵۰۰ رکورد دیتابیس یادین.

<details>
<summary>آمار نسخهٔ ۱۳۵ و مبنای آزمون انتخاب کارت</summary>

& Curriculum Scope (Revision 135 — 13,459 concepts)

#### Phase 1 · Survival, Present Tense & Core Daily Needs (Stages 1–6 · A1)
| Stage | Count | Level & Core Focus (Words, Verbs/Grammar & Phrases) |
|---|---|---|
| **1** | `254` | **Zero-Beginner Survival:** Essential greetings & politeness, subject pronouns, numbers, basic colors, core prepositions/conjunctions, urgent daily needs, and top frequent verbs **strictly in infinitive form**. |
| **2** | `422` | **Basic Needs & `yo`/`tú` Present:** Everyday foods/drinks, weekdays, basic time/direction adverbs, key polar adjectives, and **Presente** conjugated strictly for **`yo` / `tú`** in 2–4 word survival phrases. |
| **3** | `328` | **City Life, Health & `él`/`ella`/`usted` Present:** City places & transit, main body parts, urgent health needs, basic home items, second-tier infinitives, and **`él / ella / usted` Presente** + `hay / está / me duele`. |
| **4** | `1009` | **Plural Present, Shopping & Short Imperatives:** Short store/restaurant requests, basic clothing & weather, location adverbs, **all plural Presente forms**, everyday reflexives, and **very short high-frequency imperatives**. |
| **5** | `710` | **Present Consolidation, Questions & Negation:** Occupations, quantity/frequency adverbs, **wh-questions & negative sentences**, common irregular **Presente** verbs, and modal infinitive frames (`tener que / poder / querer + inf`). |
| **6** | `1218` | **Home Routines, Cooking & Family:** Intermediate cooking & home appliances, extended family nouns, short `verb + direct object` phrases, and basic **`gustar`-like structures**. |

#### Phase 2 · Near Future, Continuous & Past Foundations (Stages 7–12 · A2–B1)
| Stage | Count | Level & Core Focus (Words, Verbs/Grammar & Phrases) |
|---|---|---|
| **7** | `420` | **Plans & Near Future (`ir a`):** Practical travel, reservation, and workplace/office vocabulary paired with **near future (`ir a + infinitive`)** intentions and plans. |
| **8** | `354` | **Ongoing Actions (`estar + gerundio`):** Descriptive personality/object adjectives, everyday feelings, short conversational sentences (up to ~6 words), and **Present Continuous (`-ando / -iendo / -yendo`)**. |
| **9** | `84` | **Recent Experiences (`Pretérito Perfecto`):** Recent/indefinite time markers, conversational connectors, and **all pronouns in Present Perfect** with common irregular past participles. |
| **10** | `1187` | **Completed Past (`Pretérito Indefinido`):** Definite past markers, upper-tier (`HARD`) everyday household/food/conversation vocabulary, and **all pronouns in Preterite** (regular & irregular). |
| **11** | `2247` | **Past Habits & Descriptions (`Pretérito Imperfecto`):** General upper-tier (`HARD`) nouns, adjectives, abstract words, advanced infinitives, and **all pronouns in Imperfect** for habits and background context. |
| **12** | `893` | **Past Storytelling & Specialized Topics:** Upper-tier (`HARD`) business, travel, sports, and non-clinical health words, narrative connectors, and **mixed Preterite + Imperfect storytelling clauses**. |

#### Phase 3 · Future, Conditional, Subjunctive & Complex Expressions (Stages 13–16 · B1+–B2)
| Stage | Count | Level & Core Focus (Words, Verbs/Grammar & Phrases) |
|---|---|---|
| **13** | `1003` | **Simple Future (`Futuro Simple`):** Upper-tier (`HARD`) conversational and administrative/formal sentences paired with **all pronouns in Simple Future** (regular & irregular). |
| **14** | `1792` | **Conditional & Formal/Negative Imperatives:** Polite requests, recommendations, warnings, advanced transit/driving phrases, **all Conditional conjugations**, and **formal & negative imperatives**. |
| **15** | `410` | **Present Subjunctive (`Presente de Subjuntivo`):** Multi-word (2–5 word) `HARD` phrases across work, contracts, health, and city rules paired with **Present Subjunctive** (wishes, doubt, obligation, purpose). |
| **16** | `118` | **Multi-Clause Structures & Collocations:** Semi-transparent idioms (`MEDIUM`/`HARD`), **natural collocations**, compound verbal phrases, multi-clause sentences, and **verbal periphrases**. |

#### Phase 4 · Native Idioms, Formal Register, Proverbs & Technical Mastery (Stages 17–20 · B2+–C1/C2)
| Stage | Count | Level & Core Focus (Words, Verbs/Grammar & Phrases) |
|---|---|---|
| **17** | `275` | **Opaque Idioms & Advanced Colloquialisms:** Non-literal idiomatic expressions (`VERY_HARD`), native colloquial turns, metaphorical verb uses, and tough everyday expressions. |
| **18** | `327` | **Formal, Literary & Abstract Vocabulary:** High-register `VERY_HARD` terms in law, economics, science, literature, and rare formal tenses (such as Past Subjunctive / nominalizations). |
| **19** | `69` | **Long Complex Sentences & Proverbs:** Full multi-clause long sentences using relative pronouns and compound tenses, alongside **traditional proverbs and cultural sayings (`Refranes`)**. |
| **20** | `339` | **Strict Technical & Domain Mastery (Peak):** Clinical medical, engineering, financial, and precise legal/transport terminology paired with formal passive structures (`Pasiva refleja` / `ser` passives). |

</details>

## تطبیق فهرست دستی و رفع ابهام

## ۳. اولویت دستی فهرست

۱. از شمارهٔ ردیف و مرحلهٔ تعیین‌شده در فهرست استفاده کن. متن کامل و صورت‌های جداشده با «/» را هم در فهرست و هم در مخزن برای تطبیق در نظر بگیر. توضیح فارسی در پرانتز را از متن جست‌وجو حذف کن.
۲. تطبیق روی متن اسپانیایی مدخل انجام می‌شود. حروف بزرگ و کوچک، فاصلهٔ تکراری و علائم ابتدایی یا پایانی پرسش و تعجب و نقطه در تطبیق یکسان گرفته می‌شوند. حرف تعریف اول مدخل مانند el، la و el/la و صورت کوتاه‌شدهٔ o/a را بازشناسی کن. اگر تطبیق دقیق یا با حرف تعریف نبود، تفاوت علامت تکیه را تنها برای صورت دارای یک گزینهٔ نوشتاری و بدون ابهام بررسی کن. تمایزهایی مانند si و sí و tú و tu حفظ می‌شوند.
۳. همهٔ مدخل‌های منتشرشده‌ای که متن اسپانیایی منطبق دارند همان اولویت را می‌گیرند. اگر یک مدخل چند بار منطبق شد، کمترین مرحله و سپس اولین شمارهٔ ردیف در همان مرحله ملاک است. هر شناسه در جدول خروجی فقط یک‌بار ثبت می‌شود.
۴. صورت‌های فاقد تطبیق در خروجی جدا آمده‌اند. خواندن API عمومی فقط مدخل‌های فعال و منتشرشدهٔ مخزن عمومی را پوشش می‌دهد.

## نمونه‌های پذیرش فهرست دستی

| ورودی | نتیجهٔ مورد انتظار |
|---|---|
| چند مدخل با متن اسپانیایی tarde | همه همان مرحلهٔ دستی را می‌گیرند |
| tarde در ردیف ۱۴۳ مرحلهٔ ۱ و ردیف ۱۹۰ مرحلهٔ ۲ | مرحلهٔ ۱ و ردیف ۱۴۳ ملاک است |
| si و sí | تطبیق جداگانه |
| یک مدخل فهرست در مرور آینده است | تا سررسید طبق قاعدهٔ فعلی واجد شرایط نمی‌شود |

## تطبیق آزمایشی ۵۰۰ ردیف پیش از گسترش به ۲۰ مرحله

نسخهٔ منتشرشدهٔ 135 یادین شامل 13,459 مدخل بررسی شد. از ۵۰۰ ردیف، 497 ردیف حداقل یک تطبیق داشت و 512 شناسهٔ یکتا مرحله گرفت.

| مرحله | تعداد مدخل منطبق |
|---|---:|
| 1 | 236 |
| 2 | 188 |
| 3 | 69 |
| 4 | 19 |

شمارهٔ ردیف‌های بدون هیچ تطبیق: 52، 62، 280

این شمارش فقط به نمونهٔ دستی مربوط است و ظرفیت مراحل را تعیین نمی‌کند.

<details>
<summary>۵۰۰ ردیف آموزشی برای آزمون تطبیق · شمارهٔ ردیف شناسهٔ مفهوم نیست</summary>

فهرست زیر صورت‌های اسپانیایی را با شماره و ترتیب ارسالی حفظ می‌کند. ردیف‌های چندصورتی و تکرارهای فهرست در همین بخش حفظ شده‌اند. توزیع نمونهٔ این فهرست، سقف ظرفیت مراحل نیست.

## فهرست اصلی

### ردیف‌های 1 تا 100

1. Hola
2. Adiós
3. Hasta luego
4. Por favor
5. Gracias
6. Muchas gracias
7. De nada
8. Sí
9. No
10. Vale
11. Perdón
12. Lo siento
13. Claro
14. Por fin
15. Buen día / Buenos días
16. Dime
17. Dígame
18. ¿Qué?
19. ¿Qué pasa?
20. ¿Cómo?
21. ¿Cómo estás?
22. ¿Cómo está?
23. ¿Dónde?
24. ¿Cuándo?
25. ¿Por qué?
26. ¿Cuánto?
27. ¿Quién?
28. No entiendo
29. No sé
30. Ayuda
31. Ser
32. Estar
33. Tener
34. Hacer
35. Ir
36. Venir
37. Decir
38. Poder
39. Querer
40. Saber
41. Conocer
42. Dar
43. Ver
44. Pensar
45. Creer
46. Hablar
47. Comer
48. Beber
49. Vivir
50. Gustar
51. Yo
52. Tú
53. Él
54. Ella
55. Nosotros
56. Ellos / Ellas
57. Este / Esta
58. Ese / Esa
59. Mi / Mis
60. Tu / Tus
61. En
62. A
63. De
64. Con
65. Sin
66. Para
67. Por
68. Y
69. Pero
70. O
71. Muy
72. Mucho
73. Poco
74. Bien
75. Mal
76. Hoy
77. Ayer
78. Mañana
79. Ahora
80. Siempre
81. Nunca
82. También
83. Tampoco
84. Aquí
85. Allí / Ahí
86. Todo
87. Nada
88. Algo
89. Alguien
90. Ya
91. Solo
92. Mejor
93. Peor
94. Grande
95. Pequeño
96. Nuevo
97. Bueno
98. Malo
99. Casa
100. Agua

### ردیف‌های 101 تا 200

101. Salir
102. Entrar
103. Llegar
104. Volver
105. Pasar
106. Quedar
107. Poner
108. Tomar
109. Llevar
110. Traer
111. Buscar
112. Encontrar
113. Mirar
114. Escuchar
115. Leer
116. Escribir
117. Entender
118. Recordar
119. Olvidar
120. Empezar
121. Terminar
122. Ayudar
123. Preguntar
124. Responder
125. Esperar
126. Tío
127. Tía
128. Chaval
129. Chavala
130. Colega
131. Tío bueno / Qué pasa, tío
132. Mola
133. Guay
134. Venga
135. Hombre
136. Mujer
137. ¿Qué tal?
138. Nada más
139. Sin problema
140. Tranquilo / Tranquila
141. Día
142. Noche
143. Tarde
144. Semana
145. Mes
146. Año
147. Hora
148. Momento
149. Vez
150. Calle
151. Ciudad
152. País
153. Lugar
154. Trabajo
155. Tiempo
156. Dinero
157. Cosa
158. Persona
159. Gente
160. Amigo / Amiga
161. Familia
162. Puerta
163. Mesa
164. Coche
165. Teléfono / Móvil
166. Comida
167. Café
168. Tienda
169. Escuela
170. Hospital
171. Primero / Primera
172. Último / Última
173. Mismo / Misma
174. Otro / Otra
175. Muchos / Muchas
176. Pocos / Pocas
177. Fácil
178. Difícil
179. Listo / Lista
180. Cansado / Cansada
181. Feliz
182. Triste
183. Cerca
184. Lejos
185. Dentro
186. Fuera
187. Arriba
188. Abajo
189. Pronto
190. Tarde
191. A veces
192. Casi
193. Quizá / Quizás
194. Porque
195. Cuando
196. Si
197. Uno / Una
198. Dos
199. Tres
200. Diez

### ردیف‌های 201 تا 300

201. Entonces
202. Que
203. Así que
204. Pues
205. Bueno
206. O sea
207. Es que
208. A ver
209. Mira
210. Oye
211. Nada
212. Ya está
213. Por cierto
214. De todas formas
215. De hecho
216. Por ejemplo
217. En fin
218. A lo mejor
219. Igual
220. Total
221. Ni idea
222. Menos mal
223. Qué va
224. ¡Qué fuerte!
225. ¡Qué pena!
226. ¡Qué bien!
227. ¡Qué mal!
228. Hasta ahora
229. Desde luego
230. Sin duda
231. Saber (کاربردهای تکمیلی)
232. Seguir
233. Dejar
234. Creer (کاربرد گفت‌وگویی)
235. Pensar (کاربرد گفت‌وگویی)
236. Sentir
237. Sentirse
238. Necesitar
239. Intentar
240. Probar
241. Cambiar
242. Abrir
243. Cerrar
244. Subir
245. Bajar
246. Comprar
247. Pagar
248. Costar
249. Funcionar
250. Servir
251. Faltar
252. Sobrar
253. Caer
254. Romper
255. Explicar
256. Pregunta
257. Respuesta
258. Problema
259. Idea
260. Verdad
261. Mentira
262. Razón
263. Forma
264. Manera
265. Parte
266. Lado
267. Camino
268. Viaje
269. Billete / Entrada
270. Cuenta
271. Precio
272. Tarjeta
273. Llave
274. Bolsa
275. Mochila
276. Ropa
277. Zapato
278. Comida / Cena / Desayuno
279. Agua / Leche / Pan
280. Ganas
281. Bastante
282. Demasiado
283. Apenas
284. Todavía
285. Aún
286. Pronto
287. Luego
288. Después
289. Antes
290. Juntos / Juntas
291. Solo / Sola
292. Libre
293. Ocupado / Ocupada
294. Abierto / Abierta
295. Cerrado / Cerrada
296. Lleno / Llena
297. Vacío / Vacía
298. Claro / Clara
299. Seguro / Segura
300. Importante

### ردیف‌های 301 تا 400

301. A ver si...
302. Eso es
303. Ya veo
304. No pasa nada
305. Qué dices
306. Vaya
307. Anda
308. Enseguida
309. Al final
310. Por lo menos
311. Al menos
312. Sobre todo
313. De vez en cuando
314. A menudo
315. Casi siempre
316. Casi nunca
317. En seguida
318. Por supuesto
319. A propósito
320. A la vez
321. Por un lado
322. Por otro lado
323. Sin embargo
324. Aunque
325. Mientras
326. Hasta
327. Desde
328. Hacia
329. Contra
330. Entre
331. Mover
332. Moverse
333. Parar
334. Continuar
335. Acabar
336. Comenzar
337. Perder
338. Ganar
339. Usar
340. Utilizar
341. Preferir
342. Elegir
343. Decidir
344. Prometer
345. Avisar
346. Llamar
347. Contestar
348. Explicarse
349. Conseguir
350. Lograr
351. Cuidar
352. Descansar
353. Dormir
354. Despertar / Despertarse
355. Limpiar
356. Casa / Hogar
357. Habitación / Cuarto
358. Cocina
359. Baño
360. Ventana
361. Pared
362. Suelo / Piso
363. Edificio
364. Plaza
365. Parque
366. Playa
367. Estación
368. Tren / Autobús / Metro
369. Billete
370. Correo
371. Mensaje
372. Noticia
373. Historia
374. Ejemplo
375. Situación
376. Resultado
377. Motivo / Razón
378. Salud
379. Cuerpo
380. Cabeza
381. Posible
382. Imposible
383. Normal
384. Raro / Rara
385. Diferente
386. Igual
387. Real
388. Verdadero / Verdadera
389. Falso / Falsa
390. Correcto / Correcta
391. Rápido / Rápida
392. Lento / Lenta
393. Fuerte
394. Débil
395. Caliente
396. Frío / Fría
397. Sucio / Sucia
398. Limpio / Limpia
399. Útil
400. Inútil

### ردیف‌های 401 تا 500

401. A lo mejor
402. Por si acaso
403. De todas maneras
404. En realidad
405. A decir verdad
406. Es decir
407. Por lo visto
408. Se ve que...
409. Menos mal que...
410. ¡Qué barbaridad!
411. ¡Qué lío!
412. ¡Qué rollo!
413. Sin querer
414. A propósito
415. De nuevo
416. Otra vez
417. Por fin
418. Al principio
419. Al final
420. A tiempo
421. A diario
422. En seguida / Enseguida
423. Poco a poco
424. Cada vez
425. En cambio
426. Salvo
427. Excepto
428. Según
429. Mediante
430. Respecto a
431. Preparar
432. Cocinar
433. Viajar
434. Pasear
435. Caminar / Andar
436. Correr
437. Saltar
438. Aprender
439. Enseñar
440. Estudiar
441. Trabajar
442. Vivir (کاربرد مکالمه‌ای)
443. Cambiar de...
444. Convertirse en
445. Volverse
446. Fijarse en
447. Darse cuenta
448. Preocuparse
449. Alegrarse
450. Enfadarse
451. Reír / Reírse
452. Llorar
453. Gritar
454. Callar / Callarse
455. Sugerir
456. Nombre
457. Apellido
458. Edad
459. Dirección
460. Número
461. Hora / Minuto / Segundo
462. Fecha
463. Fin de semana
464. Vacaciones
465. Reunión
466. Cita
467. Proyecto
468. Empresa
469. Cliente
470. Servicio
471. Oficina
472. Tienda / Mercado
473. Bolsa / Caja
474. Botella
475. Vaso / Taza
476. Plato
477. Cuchillo / Tenedor / Cuchara
478. Reloj
479. Gafas
480. Maleta
481. Actual
482. Antiguo / Antigua
483. Moderno / Moderna
484. Joven
485. Mayor
486. Menor
487. Suficiente
488. Necesario / Necesaria
489. Obligatorio / Obligatoria
490. Gratuito / Gratuita
491. Caro / Cara
492. Barato / Barata
493. Pesado / Pesada
494. Ligero / Ligera
495. Duro / Dura
496. Blando / Blanda
497. Cómodo / Cómoda
498. Incómodo / Incómoda
499. Público / Pública
500. Privado / Privada

## مرحله‌بندی پیشنهادی

پنج بستهٔ ارسالی بر اساس کاربرد و دشواری در چهار مرحلهٔ اول توزیع شده‌اند. شماره‌ها به ردیف‌های فهرست اصلی برمی‌گردند. این تقسیم مخصوص همین فهرست است و ظرفیت کل مراحل یادین را تعیین نمی‌کند.

### مرحلهٔ 1 — ضروری برای شروع (222 ردیف)

1، 2، 3، 4، 5، 6، 7، 8، 9، 10، 11، 12، 13، 14، 15، 16، 17، 18، 19، 20، 21، 22، 23، 24، 25، 26، 27، 28، 29، 30، 31، 32، 33، 34، 35، 36، 37، 38، 39، 40، 41، 42، 43، 44، 45، 46، 47، 48، 49، 50، 51، 52، 53، 54، 55، 56، 57، 58، 59، 60، 61، 62، 63، 64، 65، 66، 67، 68، 69، 70، 71، 72، 73، 74، 75، 76، 77، 78، 79، 80، 81، 82، 83، 84، 85، 86، 87، 88، 89، 90، 91، 92، 93، 94، 95، 96، 97، 98، 99، 100، 101، 102، 103، 104، 107، 108، 109، 110، 111، 112، 113، 114، 115، 116، 117، 120، 121، 122، 123، 124، 125، 137، 139، 141، 142، 143، 144، 145، 146، 147، 148، 150، 151، 152، 153، 154، 155، 156، 157، 158، 159، 160، 161، 162، 163، 164، 165، 166، 167، 168، 170، 174، 177، 178، 183، 184، 185، 186، 187، 188، 194، 196، 197، 198، 199، 200، 238، 241، 242، 243، 244، 245، 246، 247، 248، 256، 257، 258، 269، 270، 271، 272، 273، 274، 278، 279، 302، 303، 304، 346، 353، 356، 357، 358، 359، 360، 361، 367، 368، 369، 378، 379، 380، 395، 396، 416، 417، 438، 456، 457، 458، 459، 460، 461، 462، 466، 472، 473، 474، 475، 491، 492

### مرحلهٔ 2 — گسترش مکالمه و موقعیت‌های روزمره (182 ردیف)

105، 106، 118، 119، 134، 138، 140، 149، 169، 171، 172، 173، 175، 176، 179، 180، 181، 182، 189، 190، 191، 192، 195، 201، 202، 203، 204، 205، 208، 209، 210، 211، 212، 216، 226، 227، 228، 232، 233، 236، 237، 239، 240، 249، 250، 254، 255، 259، 260، 261، 262، 265، 266، 267، 268، 275، 276، 277، 281، 282، 284، 286، 287، 288، 289، 290، 291، 292، 293، 294، 295، 296، 297، 298، 299، 300، 308، 309، 312، 313، 314، 315، 316، 317، 326، 327، 328، 330، 331، 332، 333، 334، 336، 337، 338، 339، 340، 341، 342، 343، 345، 347، 351، 352، 354، 355، 362، 363، 364، 365، 366، 370، 371، 372، 373، 374، 375، 377، 381، 382، 383، 384، 385، 386، 387، 388، 389، 390، 391، 392، 393، 394، 397، 398، 399، 400، 405، 415، 418، 419، 420، 421، 422، 423، 431، 432، 433، 434، 435، 436، 437، 439، 440، 441، 451، 452، 453، 463، 464، 465، 468، 469، 470، 471، 476، 477، 478، 479، 480، 482، 483، 484، 485، 486، 487، 488، 490، 494، 495، 496، 497، 498

### مرحلهٔ 3 — گفتار طبیعی، کاربردهای تکمیلی و ساختارهای چندواژه‌ای (75 ردیف)

126، 127، 128، 129، 130، 132، 133، 135، 136، 193، 206، 207، 213، 214، 217، 218، 221، 222، 224، 225، 229، 230، 231، 234، 235، 251، 252، 253، 263، 264، 280، 285، 301، 305، 306، 307، 310، 311، 318، 320، 324، 325، 335، 344، 349، 350، 376، 401، 402، 403، 404، 406، 409، 410، 411، 412، 413، 424، 425، 427، 428، 442، 443، 446، 447، 448، 449، 450، 454، 467، 481، 489، 493، 499، 500

### مرحلهٔ 4 — رابط‌های دقیق‌تر و کاربردهای وابسته به بافت (21 ردیف)

131، 215، 219، 220، 223، 283، 319، 321، 322، 323، 329، 348، 407، 408، 414، 426، 429، 430، 444، 445، 455

## قواعد تطبیق با یادین

- هر ردیف یک پیشنهاد اولویت است. صورت‌های جدا در یک ردیف، مانند *tren / autobús / metro*، می‌توانند به چند مدخل مربوط باشند.
- تکرار همان مدخل و همان معنی فقط یک‌بار در برنامه اولویت می‌گیرد. اولویت زودتر ملاک است. اگر معنی‌ها مستقل باشند، جدا بررسی می‌شوند. نمونهٔ آن *tarde* در ردیف‌های ۱۴۳ و ۱۹۰ است.
- در ردیف ۱۳۱، *¿Qué pasa, tío?* عبارت احوال‌پرسی است. *Tío bueno* برای تطبیق معنایی جدا بررسی شود. ردیف با همان صورت ارسالی در فهرست آمده است.
- *Enseguida* و *en seguida* صورت‌های املایی یک عبارت‌اند. *A propósito* در معنی «عمداً» و کاربرد گفت‌وگویی «راستی» باید با معنی درست تطبیق داده شود.
- توزیع پیشنهادی بر پایهٔ ردیف‌هاست. تعداد مدخل‌های یکتا پس از تطبیق با دیتابیس مشخص می‌شود.

</details>

<details>
<summary>ممیزی طبقه‌بندی و نتیجهٔ بازسازی نسخهٔ ۱۳۵</summary>

تاریخ ۲۰۲۶-۱۲-۱۲ · نسخهٔ واژگان ۱۳۵ · [مبنای بررسی 3369781b](https://github.com/manidigit/Yadin-Server/tree/3369781b80636fe4c6377c67c69632279a7727f8)

**قواعد اصلاح شدند.** آزمون‌های tests/test_classification.py ترتیب حذف حرف تعریف، سقف عبارت کوتاه و بارگذاری ۵۱۲ شناسهٔ مستقل از خروجی را کنترل می‌کنند. بخش‌های بعد شرح خطای پیش از اصلاح‌اند. این گزارش خطای تولید فهرست را ثبت می‌کند. هیچ اصلاحی روی داده یا برنامه اعمال نشده است.

## نمونهٔ گزارش‌شده

در مرور روزانه، کارت دوم از ۳۰ کارت عبارت `el / la alguacil` را با برچسب «خیلی سخت» نشان داد. [ردیف ۲۷۰ فهرست](learning-priority/priority-matches-20-stages.csv#L270) با شناسهٔ `97584a76-8443-5ad6-8853-3ba87477e6c8`، نوع WORD و دستهٔ «کار و شغل» در مرحلهٔ ۱ قرار دارد. همین شناسه در مرحلهٔ اول [وب](../web/js/domain/priorityPilot.js#L4) و [اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PriorityPilot.kt#L9) آمده است. بنابراین حتی انتخاب درست از مرحلهٔ اول می‌تواند این کارت را وارد جلسه کند. بدون وضعیت حساب و صف همان جلسه علت دقیق جایگاه دوم مشخص نیست.

## مسیر خطا در تولید فهرست

۱. [پاک‌سازی و تفکیک](../scripts/classify_20_stages.py#L42-L58) برای کل عبارت، حرف تعریف دوتایی را درست حذف می‌کند و به `alguacil` می‌رسد. اما [خط ۷۸۳](../scripts/classify_20_stages.py#L780-L788) برای ساختن گزینهٔ دیگر ابتدا متن اصلی را از / جدا می‌کند. بخش اول `el` است. حذف حرف تعریف به فاصلهٔ بعد از آن نیاز دارد، پس این بخش دست‌نخورده می‌ماند.

۲. [حلقهٔ تطبیق](../scripts/classify_20_stages.py#L804-L821) به‌ترتیب متن کامل، اسم بدون حرف تعریف و بخش اول را می‌آزماید. دو مورد اول تطبیق ندارند. [el در فهرست پایه](../scripts/classify_20_stages.py#L87) است و تابع فوراً ۱ برمی‌گرداند.

۳. در نتیجه [قاعدهٔ واژگان خیلی سخت](../scripts/classify_20_stages.py#L873-L878) اجرا نمی‌شود. برای این اسم با دسته و دشواری فعلی، انتظار آزمون پس از رفع خطا مرحلهٔ ۱۸ است. این عدد برای همهٔ اسم‌ها یا همهٔ موارد خیلی سخت تجویز نمی‌شود.

## دامنهٔ بررسی

[خروجی CSV](learning-priority/priority-matches-20-stages.csv) شامل ۱۳٬۴۵۹ شناسهٔ یکتا بود. ترتیب تمام شناسه‌ها در هر دو فایل برنامه با CSV یکسان بود. برای تکرار شمارش، ستون spanish_text را پس از خواندن استاندارد CSV با الگوی زیر، بدون حساسیت به بزرگی حروف بررسی و بر اساس stage گروه‌بندی کنید. ستون دشواری از default_difficulty می‌آید و مستقل از سابقهٔ شخصی است.

```regex
^(el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una)\s+
```

| مرحله | کل مدخل | مطابق الگو | کل VERY_HARD | اشتراک دو ستون قبل |
|---:|---:|---:|---:|---:|
| 1 | 332 | 79 | 3 | 3 |
| 2 | 419 | 0 | 0 | 0 |
| 3 | 327 | 1 | 1 | 0 |
| 4 | 1005 | 1 | 0 | 0 |
| 5 | 710 | 2 | 0 | 0 |
| 6 | 1213 | 0 | 0 | 0 |
| 7 | 406 | 2 | 2 | 0 |
| 8 | 354 | 0 | 3 | 0 |
| 9 | 84 | 0 | 2 | 0 |
| 10 | 1175 | 0 | 3 | 0 |
| 11 | 2230 | 0 | 4 | 0 |
| 12 | 876 | 0 | 3 | 0 |
| 13 | 1003 | 0 | 1 | 0 |
| 14 | 1790 | 0 | 6 | 0 |
| 15 | 410 | 0 | 78 | 0 |
| 16 | 118 | 0 | 2 | 0 |
| 17 | 274 | 0 | 206 | 0 |
| 18 | 325 | 0 | 280 | 0 |
| 19 | 69 | 0 | 9 | 0 |
| 20 | 339 | 0 | 190 | 0 |

از ۸۵ تطبیق، ۷۹ مورد در مرحلهٔ اول‌اند (۲۳٫۸٪ از ۳۳۲ مدخل). هر سه مدخل خیلی سخت این مرحله یعنی `el / la imbécil`، `el / la fiscal` و `el / la alguacil` در این گروه قرار دارند. تطبیق الگو به‌تنهایی خطا را اثبات نمی‌کند. مثلاً اگر خود اسم زودتر تطبیق داشته باشد، تابع اصلاً به گزینهٔ el نمی‌رسد. شش نمونهٔ خارج از مرحلهٔ اول برای کنترل رگرسیون عبارت‌اند از paciente (۳)، cliente (۴)، estudiante و periodista (۵)، turista و guía (۷). صفر در جدول فقط نبود این الگو را نشان می‌دهد.

## دو ریسک مستقل در قواعد دیگر

- [خواندن اولویت‌های دستی](../scripts/classify_20_stages.py#L990-L1005) برای شناسه‌های جداگانه داخل کوتیشن طراحی شده است. فایل فعلی چندین شناسه را با ویرگول در یک رشته نگه می‌دارد. تطبیق داخلی آن رشته را نمی‌پذیرد. در مقایسه بر اساس شناسه، مرحلهٔ ۱۵۷ مدخل از [۵۱۲ مورد اولیه](learning-priority/priority-matches-512.csv) متفاوت است. این اختلاف‌ها لزوماً خطا نیستند. [قاعدهٔ حفظ مرحله](../scripts/classify_20_stages.py#L823-L827) هم مشروط است. پیشنهاد می‌شود مرجع دستی مستقیماً از CSV خوانده شود و دلیل تغییر هر مرحله ثبت شود.
- [عبارت‌های کوتاه روزمره](../scripts/classify_20_stages.py#L922-L925) ممکن است پیش از اعمال [سقف دشواری](../scripts/classify_20_stages.py#L980-L985) مستقیماً مرحلهٔ ۶ بگیرند. آزمون پیشنهادی برای عبارت ساختگی `añadir agua plutonio` با دشواری MEDIUM و مرحلهٔ فرضی ۲۰ برای plutonio باید بررسی کند که عبارت زودتر از ۲۰ معرفی نشود، مگر با استثنای صریح در [نقشهٔ راه](#s15).

## اصلاح پیشنهادی و معیار پذیرش

1. متن کامل را برای تطبیق صریح نگه دارید. پیش از استخراج اولین صورت جایگزین، حرف تعریف مرکب را از ابتدای عبارت حذف کنید. حرف تعریف جداشده نباید به‌تنهایی مرحلهٔ اسم را تعیین کند. متن نمایشی و شناسه ثابت بمانند.
2. برای `alguacil`، `el alguacil`، `El/La alguacil` و `el / la alguacil` با مشخصات یکسان، خروجی یکسان ۱۸ را بررسی کنید. `el` مستقل، `él / ella` و `un / una` باید در مرحلهٔ ۱ باقی بمانند. شش نمونهٔ کنترل بالا و سه مورد خیلی سخت را جداگانه آزمایش کنید.
3. روی ورودی ثابت نسخهٔ ۱۳۵، خروجی قبل و بعد را به تفکیک شناسه، مرحلهٔ قدیم و جدید و قاعدهٔ مؤثر مقایسه کنید. ورودی زندهٔ مورد نیاز اسکریپت در مسیر محلی /tmp/yadin_live_rev135.json است. این ممیزی از خروجی منتشرشده استفاده کرده است. تغییر دسته‌جمعی ۷۹ مورد بدون بررسی مجاز نیست.
4. برای هر شناسه دقیقاً یک مرحله از ۱ تا ۲۰ و تطابق نگاشت شناسه به مرحله در CSV، وب و اندروید را بررسی کنید. در آزمون انتخاب خودکار با مخزن محدود به مرحلهٔ اول، alguacil نباید عضو آن مخزن باشد. این شرط ممنوعیت نمایش آن در هر جلسهٔ روزانه نیست.

**تصمیم محصول** طبق [سیاست فعلی](#s15)، تقدم مرورهای موعدرسیده بر تازه‌ها حفظ می‌شود. هیچ تغییری در زمان‌بندی، جهت معکوس، کارت‌های مرتبط، فیلترها یا سوابق یادگیری در دامنهٔ این اصلاح نیست.

## پیوست — ۷۹ نامزد بازبینی مرحلهٔ اول به ترتیب CSV

1. `El/La psiquiatra`
2. `El/La terapeuta`
3. `El/La surfista`
4. `El/La remitente`
5. `El/La dentista`
6. `El/La conserje`
7. `El/La astronauta`
8. `El/La gimnasta`
9. `El/La principiante`
10. `El/La especialista`
11. `El/La gilipollas`
12. `El/La cantante`
13. `El/La acompañante`
14. `El/La ciclista`
15. `El/La motorista`
16. `El/La mañana`
17. `El/La orden`
18. `El/La amante`
19. `el / la comandante`
20. `el / la coronel`
21. `el / la teniente`
22. `el / la virgen`
23. `el / la militar`
24. `el / la familiar`
25. `el / la modelo`
26. `el / la criminal`
27. `el / la cobarde`
28. `el / la pariente`
29. `el / la sargento`
30. `el / la poeta`
31. `el / la imbécil`
32. `el / la culpable`
33. `el / la camarada`
34. `el / la piloto`
35. `el / la responsable`
36. `El / la profesional`
37. `El / la colega`
38. `el / la asistente`
39. `el / la fiscal`
40. `el / la alguacil`
41. `El / la escolar`
42. `el / la adolescente`
43. `el / la guarda`
44. `El / la pirata`
45. `el / la rival`
46. `el / la rebelde`
47. `el / la representante`
48. `el / la árabe`
49. `el / la ayudante`
50. `el / la habitante`
51. `el / la delincuente`
52. `el / la canalla`
53. `el / la comercial`
54. `el/la cómplice`
55. `el/la almirante`
56. `el/la hipócrita`
57. `el/la intelectual`
58. `el/la terrorista`
59. `el/la sinvergüenza`
60. `el/la profeta`
61. `el/la entusiasta`
62. `El/la mártir`
63. `el/la visitante`
64. `el/la espía`
65. `el/la traficante`
66. `el/la centinela`
67. `el/la residente`
68. `el/la alférez`
69. `el/la creyente`
70. `el/la homicida`
71. `el/la pretendiente`
72. `el/la atleta`
73. `el/la aprendiz`
74. `el/la patriota`
75. `el/la auxiliar`
76. `el/la granuja`
77. `el/la lila`
78. `el/la dependiente`
79. `el/la maya`

## بازسازی نسخهٔ ۱۳۵

اجرای scripts/rebuild_priority_snapshot.py روی CSV منتشرشده، مرحلهٔ ۸۱ مدخل را تغییر داد. هر ۱۳٬۴۵۹ شناسه در وب و اندروید یک بار ثبت شد. شش نمونهٔ کنترل مرحلهٔ قبلی را حفظ کردند. alguacil و fiscal به ۱۸ و imbécil به ۱۷ رفتند. اسلش انتهای پنج عنوان در خروجی اصلاح شد. اجرای دوم تغییری نداشت. برای حفظ نقش‌های دستوری غایب در CSV، فقط قواعد اصلاح‌شده روی موارد هدف اعمال شدند. این بازسازی جای انتشار دادهٔ زنده را نمی‌گیرد.

## همگام‌سازی پس از مهاجرت‌های ۰۱۷ و ۰۱۸ و طبقه‌بندی پویا (نسخهٔ ۳.۳)

پس از اعمال مهاجرت‌های `017` و `018`، فهرست مرجع CSV، کاتالوگ وب (`priorityPilot.js`) و اندروید (`PriorityPilot.kt`) به **۱۳٬۴۶۵** شناسهٔ فعال همگام‌سازی شدند (حذف ۲۶ شناسهٔ بایگانی‌شده از جدول فعال با نگهداری در `historicalGlobalIds` و افزودن ۳۲ شناسهٔ تازهٔ مهاجرت ۰۱۸ در مراحل متناظر). علاوه بر این، پیاده‌سازی هم‌تراز قوانین طبقه‌بندی اسپانیایی‌محور در وب (`stageClassifier.js`) و اندروید (`StageClassifier.kt` و `StageClassifierLexicons.kt`) افزوده شد تا هر واژهٔ عمومی جدید بدون نیاز به انتشار فوری کاتالوگ ایستا، در زمان اجرا وارد مراحل ۱ تا ۲۰ شود.

## یکدست‌سازی ۴۰۰ فرم کوتاه‌شدهٔ مذکر و مؤنث (مهاجرت ۰۲۰)

با مهاجرت `database/migrations/020_expand_abbreviated_gender_forms.sql`، تمام ۴۰۰ مدخل عمومی دارای شکل کوتاه‌شدهٔ مذکر و مؤنث (`۳۰۵` مورد `o/a`، `۳` مورد `os/as`، `۶` مورد `és/a`/`or/a`، `۴۸` مورد `el/la <اسم>`، `۳۷` مورد `el / la <اسم>` و `Internet (el / la internet)`) به فرم کامل دارای فاصله تبدیل می‌شوند (مانند `robado / robada`، `El conserje / la conserje` و `irlandés / irlandesa`). شناسه‌ها، `priority_stage`، ترجمه‌های فارسی، روابط و سوابق یادگیری تغییر نمی‌کنند؛ مدخل‌های مستقل `El / la`، `Un / una` و ۶ عبارت سرعت `km/h` مستثنی‌اند. `TextUtilities.kt` و `spanishMorphology.js` نیز از تولید مجدد فرم کوتاه در ادغام‌ها جلوگیری می‌کنند.

</details>

[خروجی طبقه‌بندی](learning-priority/priority-matches-20-stages.csv) · [موارد بدون تطبیق](../archive/docs/learning-priority/unmatched.csv)

[فهرست فصل‌ها](#toc)

<a id="s16"></a>

# 16. ارتباط کلمات و مرور فلش‌کارت

## قرارداد نمایش کلمات مرتبط در نسخه ۲.۹

[۱۳ دسته اشتباه رایج](CONFUSABLE_WORDS_ARCHITECTURE.md) و [ممیزی انتشار ۱۳۷](#s16) منابع داده‌اند. مفهوم‌های متفاوت را صرفاً به دلیل شباهت متن یکی نکنید. ملاک هویت، شناسه مفهوم است.

| ترتیب | بخش | رابطه یا گروه |
|---|---|---|
|۱|با این کلمات اشتباه نگیر|CONTRAST، ORTHOGRAPHY|
|۲|مترادف‌ها|SYNONYM|
|۳|متضادها|ANTONYM|
|۴|هم‌خانواده‌ها و مشتقات|DERIVED_FROM، ROOT_FAMILY، MORPHOLOGY|
|۵|صرف فعل و شکل‌های دیگر|INFLECTED_FORM، INFLECTION|
|۶|شکل‌های منفی|NEGATIVE_FORM|
|۷|ترکیب‌ها و اصطلاحات|USED_IN، COLLOCATION، IDIOM|
|۸|مثال‌ها و جمله‌ها|EXAMPLE_OF|
|۹|دستور و کاربرد|GRAMMAR، USAGE|
|۱۰|سایر کلمات مرتبط|RELATED_TO، SEMANTIC، SCALE، SPATIAL، SCENARIO، SEQUENCE|

گروه آموزشی به‌تنهایی مترادف یا متضاد بودن را ثابت نمی‌کند. برای هر شناسه یک ردیف با اولویت بالاتر نمایش دهید و برچسب‌های دیگر و توضیح تفاوت را نگه دارید. ردیف‌های بدون شناسه مقصد مستقل قابل مسیریابی نیستند. عنوان گروه‌ها از نوع رابطه مستقل است.

«مرور کلمات مرتبط پشت سر هم» ابتدا روشن است. تغییر آن فقط بر ترتیب کارت‌های واجد شرایط اثر دارد. محدودیت‌های تداخل آموزشی، فیلترها و سقف جلسه پابرجا هستند. مشاهده جزئیات و ستاره زدن پاسخ محسوب نمی‌شود. به تغییر طرح دیتابیس یا انتشار نسخه جدید کلمات نیازی نیست.

آزمون دستی پیش از تأیید انتشار روی دستگاه شامل بررسی فهرست ۱، ۳ و ۳۰ عضوی، رابطه معکوس، دو مفهوم هم‌نوشت، عضویت مشترک، بازگشت از دو سطح جزئیات، تلفظ، ستاره، ثبات اسکرول و تعداد پاسخ‌ها و بازیابی انتخاب خاموش پس از بازگشایی است.

## انتخاب رابطهٔ نماینده

وقتی چند یال به یک شناسه می‌رسند، [کد وب](../web/js/domain/relatedReview.js) برای انتخاب یال نماینده به‌ترتیب CONTRAST، SYNONYM، ANTONYM، NEGATIVE_FORM، INFLECTED_FORM، DERIVED_FROM، EXAMPLE_OF، USED_IN و RELATED_TO را بررسی می‌کند. ترتیب گروه‌های نمایشی در جدول بالا مسئولیت جداگانه‌ای دارد. تفاوت دو معنی را با ادغام شناسه‌ها از بین نبرید.

## قرارداد آموزشی

این مجموعهٔ مرجع از دو فهرست آموزشی تشکیل شده و رتبه‌بندی آماری خطاهای کاربران نیست. در هر سطر جدول، صورت‌ها با «·» از هم جدا شده‌اند. ترتیب توضیح فارسی مطابق ترتیب صورت‌هاست. خانواده‌ها برای مقایسه‌اند و همهٔ اعضای یک خانواده لزوماً هم‌ریشه یا قابل اتصال به هم نیستند.

طبق [جدول روابط](../database/migrations/005_concept_relations_and_focus_pool.sql)، تقابل تأییدشدهٔ دو شناسهٔ مستقل با CONTRAST دوسویه ذخیره می‌شود. HOMOPHONE، PARONYM_CONTRAST و NUANCE_DISTINCTION در اینجا توصیف آموزشی‌اند. هیچ مقدار جدیدی به ENUM اضافه نمی‌شود. رابطۀ صرفی و اشتقاقی موجود محفوظ است. برای چند معنای یک شناسه، مثال بافتی لازم است و یال به خود ممنوع است.

## کشف، امتیاز و انتشار

۱. از کل فهرست منتشرشده، شناسه و متن اصلی را حفظ کنید. برای جست‌وجو، حروف کوچک، NFC، فاصلهٔ استاندارد و شکل بدون حرف تعریف را نمایه کنید. قبل از جداسازی صورت‌ها، el / la مرکب را تشخیص دهید. برای el capital و la capital کلید کامل مقدم است. صورت دارای چند شناسه، غایب یا با معنای نامشخص باید گزارش شود.

۲. نمایه‌های مستقل برای تفاوت تکیه، جابه‌جایی دو حرف مجاور، حذف یا تغییر یک حرف، و تلفظ بسازید. ñ حرف مستقل است. در کلید پایه h خاموش با حفظ ch و b/v بررسی می‌شود. ادغام ll/y مخصوص yeísmo و ادغام s با z و c پیش از e/i مخصوص seseo است. شباهت نوشتاری به‌تنهایی شاهد هم‌آوایی نیست.

۳. امتیازها برای صف بازبینی‌اند و احتمال اندازه‌گیری‌شده نیستند. جفت تأییدشده ۹۵، اختلاف آکسان ۹۰، جابه‌جایی ۸۸، شباهت آوایی ۸۵، وابسته به لهجه ۷۵ و ویرایش یک حرف ۶۰. در هم‌پوشانی بیشترین امتیاز حفظ شود. تساوی با مرحلهٔ پایین‌تر و سپس شناسه شکسته شود. فقط جفت‌های صریح جدول‌های مرجع با تطبیق یکتا و بازبینی منتشر شوند. گروه‌های چندتایی، موارد گویشی، ترجمه‌های مشترک و کشف خودکار صرفاً نامزدند. جفت مرتب‌شدهٔ شناسه‌ها کلید جلوگیری از تکرار است. وجود مترادف، متضاد، تقابل دستی یا حذف قبلی در هر جهت مانع درج خودکار است.

۴. در مرور فلش‌کارت، کارت مرتبط تنها از مخزن مجاز و در محدودهٔ تحمل دو مرحله انتخاب می‌شود. ترتیب موعدها، جهت معکوس، سقف اشتراک و تاریخ آینده تغییر نمی‌کنند. در آزمون، شباهت تنها معیار پیشنهاد گزینه است. گزینهٔ مترادف، ترجمهٔ مشترک، پاسخ دوم معتبر یا هم‌آوای تشخیص‌ناپذیر در سؤال صرفاً شنیداری رد شود. برای por/para و ser/estar جملهٔ دارای بافت لازم است. ارائهٔ گزینه به معنی تمرین آن نیست. این سند مجوز تغییر موتور آزمون نیست.

۵. پس از هر انتشار واژه، تطبیق و گزارش نامزدها دوباره ساخته شود. کنترل پذیرش شامل حفظ ñ، جدایی هم‌نویسه از هم‌آوا، تکرارپذیری، نبود خودارجاعی، نبود تکرار معکوس، حفاظت از دادهٔ شخصی و بررسی موارد حل‌نشده است. تعداد شناسایی‌شده، مبهم و منتشرشده جداگانه گزارش شوند. برای برآورد دقت، نمونهٔ بازبینی‌شدهٔ مستقل از مثال‌های مرجع لازم است.

<details>
<summary>طبقه‌بندی آموزشی برای تحلیل رابطه‌ها · نام‌ها لزوماً مقدار قابل ذخیره نیستند</summary>

## بخش ۱: ماتریس جامع روابط واژگان (Taxonomy of Lexical Relations)

برای ثبت فیزیکی از نوع‌های مجاز مهاجرت ۰۰۵ استفاده کنید.\n\n### ۱.۱. خانواده‌های کلمه‌ای بر پایه ریشه مشترک (`ROOT_FAMILY` / `DERIVED_FROM`)
پیوند واژگانی که دارای یک بن واژگانی (Lexical Stem) یکسان هستند:
* **ریشه `pan` (نان):**
  * `pan` (نان)
  * `panadería` (نانوایی — پسوند مکان *-ería*)
  * `panadero/a` (نانوا — پسوند فاعل *-ero*)
  * `empanada` (پیراشکی / غذای خمیرپیچ)
  * `panecillo` (نان کوچک / نان لقمه‌ای)
* **ریشه `libro` (کتاب):**
  * `libro` (کتاب)
  * `librería` (کتاب‌فروشی)
  * `librero/a` (کتاب‌فروش یا قفسه کتاب)
  * `libreta` (دفترچه یادداشت)
* **ریشه `mar` (دریا):**
  * `mar` (دریا)
  * `marino/a` (دریایی / ملوان)
  * `marea` (جزر و مد)
  * `marisco` (غذای دریایی / صدف)
  * `ultramar` (ماورای دریاها / مستعمرات دوردست)
* **ریشه `comer` (خوردن):**
  * `comer` (خوردن)
  * `comida` (غذا / ناهار)
  * `comedor` (غذاخوری / سالن غذاخوری)
  * `comensal` (هم‌غذا / مهمان دور میز)
* **ریشه `trabajar` (کار کردن):**
  * `trabajar` (کار کردن)
  * `trabajo` (کار / شغل / اثر)
  * `trabajador/a` (کارگر / کوشا و ساعی)
  * `teletrabajo` (دورکاری)
* **ریشه `zapato` (کفش):**
  * `zapato` (کفش)
  * `zapatería` (کفش‌فروشی)
  * `zapatero/a` (کفاش)
* **ریشه `carne` (گوشت):**
  * `carne` (گوشت)
  * `carnicería` (قصابی)
  * `carnicero/a` (قصاب)
* **ریشه `mano` (دست):**
  * `mano` (دست)
  * `mandar` (فرستادن / دستور دادن با دست)
  * `demandar` (مطالبه کردن / اقامه دعوا)
* **ریشه `cantar` (آواز خواندن):**
  * `cantar` (آواز خواندن)
  * `cantante` (خواننده)
  * `canción` (آواز / ترانه)
  * `canto` (سرود)

---

### ۱.۲. الگوهای ساخت‌واژه، پسوندها و پیشوندها (`MORPHOLOGICAL_RULE`)
قوانین اشتقاق ساختاری زبان اسپانیایی:
1. **مکان‌سازها (`-ería`):** نگاشت کالا یا خدمت به محل ارائه آن:
   * `zapato → zapatería` | `helado → heladería` | `fruta → frutería` | `carne → carnicería` | `flor → floristería`
2. **انجام‌دهنده کار و ابزار (`-dor / -dora`, `-ero / -era`, `-ista`, `-ante / -ente`):**
   * فعل به فاعل/شخص: `hablar → hablador` | `vender → vendedor` | `cantar → cantante` | `cocinar → cocinero` | `conducir → conductor` | `escribir → escritor` | `enseñar → profesor / maestro`
   * فعل به ابزار/ماشین: `aspirar → aspiradora` (جاروبرقی) | `lavar → lavadora` (لباسشویی) | `secar → secadora` (خشک‌کن)
3. **قیدساز از صفت مؤنث (`-mente`):**
   * `rápida → rápidamente` | `clara → claramente` | `fácil → fácilmente` | `feliz → felizmente` | `amable → amablemente`
4. **پیشوندهای معکوس‌ساز و نفی (`des-`, `in- / im-`):**
   * `hacer ↔ deshacer` | `ordenar ↔ desordenar` | `posible ↔ imposible` | `feliz ↔ infeliz` | `capaz ↔ incapaz` | `visible ↔ invisible`
5. **پیشوند تکرار و تشدید (`re-`):**
   * `hacer → rehacer` | `leer → releer` | `bueno → rebueno` | `cargar → recargar` | `pensar → repensar`
6. **تصغیر، لطافت و صمیمیت (`-ito / -ita`):**
   * `momento → momentito` | `café → cafecito` | `casa → casita` | `poco → poquito` | `ahora → ahorita`
7. **صفت و اسم انتزاعی کیفیت (`-ble / -idad`, `-eza`, `-ura`):**
   * `amable ↔ amabilidad` | `bello ↔ belleza` | `fácil ↔ facilidad` | `dulce ↔ dulzura` | `limpio ↔ limpieza`

---

### ۱.۳. افعال بازتابی و تغییرات ضمایر (`REFLEXIVE_SHIFT`)
تمایز معنایی و کاربردی میان فرم ساده متعدی و فرم ضمیردار بازتابی (`-se`):
* `ir` (رفتن به سمتی) ↔ `irse` (ترک کردن و راهی شدن / رفتن از جایی)
* `dormir` (خوابیدن) ↔ `dormirse` (به خواب رفتن / خواب بردن)
* `quedar` (قرار ملاقات داشتن / باقی ماندن موجودی) ↔ `quedarse` (ماندن و اقامت کردن در محلی)
* `poner` (گذاشتن و قرار دادن چیزی) ↔ `ponerse` (پوشیدن لباس / دگرگونی روحی و جسمی) ↔ `ponerse a + inf` (شروع ناگهانی کنش)
* `llamar` (صدا زدن یا زنگ زدن به کسی) ↔ `llamarse` (نامیده شدن / نام داشتن)
* `sentir` (احساس کردن شیء، درد یا واقعیت) ↔ `sentirse` (حالتی داشتن: خوب/بد/خسته)
* `acordar` (توافق کردن) ↔ `acordarse de` (به یاد آوردن)
* `olvidar` (فراموش کردن چیزی) ↔ `olvidarse de` (چیزی از یاد رفتن)

---

### ۱.۴. هم‌آواها و تفکیک‌های املایی (`HOMOPHONE`)
کلماتی با تلفظ کاملاً یکسان در گفتار اما با املای متمایز و خطرساز در نوشتار:
1. **«h» بی‌صدا:**
   * `hola` (سلام) ↔ `ola` (موج دریا)
   * `echo` (می‌اندازم / صرف فعل *echar*) ↔ `hecho` (انجام‌شده، حقیقت، واقعیت / صفت مفعولی *hacer*)
   * `a` (حرف اضافه «به») ↔ `ha` (فعل کمکی زمان گذشته نقلی / صرف *haber*)
   * `habría` (داشته بود / شرطی *haber*) ↔ `abría` (باز می‌کرد / گذشته استمراری *abrir*)
   * `hasta` (تا، تا زمانِ) ↔ `asta` (میله پرچم / شاخ گاو یا گوزن)
   * `hojear` (ورق زدن کتاب یا مجله) ↔ `ojear` (چشم انداختن و نگاه گذرا)
2. **هم‌صدایی `b / v` و `ll / y` (در گویش‌های سسئو و یئیستا):**
   * `tubo` (لوله) ↔ `tuvo` (داشت / ماضی ساده *tener*)
   * `vaya` (برود / التزامی *ir*) ↔ `valla` (حصار، تابلوی تبلیغاتی) ↔ `baya` (توت / میوه بوته‌ای)
   * `cayó` (افتاد / گذشته *caer*) ↔ `calló` (ساکت شد / گذشته *callar*)
   * `bello` (زیبا و قشنگ) ↔ `vello` (موی کرکی و نرم بدن)
   * `bienes` (اموال و دارایی‌ها) ↔ `vienes` (می‌آیی / حال ساده *venir*)
   * `rebelar` (شورش و طغیان کردن) ↔ `revelar` (فاش کردن راز / ظاهر کردن عکس)
3. **تفاوت اکسان‌گذاری تمایزدهنده (Tilde Diacrítica):**
   * `porque` (چون / زیرا) ↔ `por qué` (چرا؟) ↔ `porqué` (دلیل و انگیزه / اسم) ↔ `por que` (حرف اضافه + ضمیر)
   * `si` (اگر / شرط) ↔ `sí` (بله / ضمیر خودِ او)
   * `te` (ضمیر مفعولی «تو را») ↔ `té` (چای)
   * `tu` (صفت ملکی «مال تو») ↔ `tú` (ضمیر فاعلی «تو»)
   * `el` (حرف تعریف مذکر) ↔ `él` (ضمیر فاعلی «او - مذکر»)
   * `de` (حرف اضافه «از / مالِ») ↔ `dé` (بدهد / التزامی فعل *dar*)
   * `se` (ضمیر بازتابی) ↔ `sé` (می‌دانم / از *saber* یا فعل امر باش / از *ser*)
   * `mas` (اما / متضاد کهن) ↔ `más` (بیشتر / قید مقدار)

---

### ۱.۵. شبیه‌آواها و تضادهای مینیمال‌پیر (`PARONYM_CONTRAST`)
کلماتی با تشابه آوایی شدید که تفاوت تنها در یک صامت یا مصوت کلیدی است و خطای املایی/تلفظی بالایی دارند:
1. **تک `r` نرم در برابر دو `rr` غلتشی:**
   * `pero` (اما) ↔ `perro` (سگ)
   * `caro` (گران‌قیمت) ↔ `carro` (ماشین / گاری)
   * `pera` (گلابی) ↔ `perra` (سگ ماده)
   * `coral` (مرجان دریایی) ↔ `corral` (حیاط روستایی / آغل)
   * `para` (برای) ↔ `parra` (بوته مو / درخت انگور)
2. **تفاوت `n` ساده و `ñ` خیشومی:**
   * `año` (سال) ↔ `ano` (عضوی از دستگاه گوارش)
   * `cana` (تار موی سپید) ↔ `caña` (نی / ساقه نیشکر / لیوان باریک آبجو)
   * `pena` (غم، غصه، مجازات) ↔ `peña` (صخره سنگی / دورهمی و کانون دوستان)
   * `mono` (میمون / سرهمی) ↔ `moño` (پاپیون / بستن مو بالای سر)

---

### ۱.۶. تمایزهای ظریف معنایی و کاربردی (`NUANCE_DISTINCTION`)
کلماتی با ترجمه فارسی نزدیک که ساختار دستوری یا بافت زیستی متمایز دارند:
* `saber` (مهارت آموختنی، دانستن فکت و اطلاعات علمی) ↔ `conocer` (شناختن شخص، شهر، اثر هنری یا تجربه شهودی).
* `pedir` (درخواست کردن، تقاضا داشتن، سفارش غذا در رستوران) ↔ `preguntar` (سؤال پرسیدن و جویا شدن خبر).
* `llevar` (بردن از اینجا به مکانی دیگر / دور شدن از گوینده) ↔ `traer` (آوردن به سوی گوینده و مکان فعلی).
* `ser` (ویژگی ذاتی، هویت، جنسیت، زمان و تاریخ، ملیت) ↔ `estar` (حالت گذرا و موقت، موقعیت جغرافیایی و مکانی، احساس جاری).
* `por` (بیان علت، واسطه، مسیر عبور، زمان تقریبی، تبادل مالی) ↔ `para` (بیان هدف نهایی، مقصد سفر، گیرنده هدیه، مهلت و ددلاین).
* `mirar` (نگاه کردن ارادی و معطوف کردن توجه) ↔ `ver` (دیدن ادراکی، حس بینایی و تماشای فیلم/منظره).
* `escuchar` (گوش دادن فعال با توجه) ↔ `oír` (شنیدن صدا به صورت غیرارادی).

---

### ۱.۷. توپولوژی فضایی و محورهای موقعیتی (`SPATIAL_AXIS` & `SPATIAL_CONTRAST`)
محورهای قطبی فضایی، تضادهای جهتی، و تفکیک حالت سکون از بردار حرکت:
1. **محور بالا و پایین:**
   * `cima` (قله / نوک) ↔ `encima` (روی چیزی: *encima de la mesa*)
   * تقابل با: `debajo` (زیر سطحی: *debajo de la cama*) و `bajo` (پایین / کوتاه) و `abajo` (به سمت پایین).
2. **محور داخل و خارج:**
   * `dentro` (موقعیت ثابت در درون: *dentro de la caja*) ↔ `adentro` (بردار حرکت به داخل: *pasar adentro*)
   * تقابل با: `fuera` (سکون در بیرون: *fuera de casa*) ↔ `afuera` (بردار حرکت به سمت بیرون: *salir afuera*).
3. **محور جلو و عقب:**
   * `delante` (سکون در جلوی شیء: *delante del coche*) ↔ `adelante` (حرکت رو به جلو: *seguir adelante*)
   * تقابل با: `detrás` (سکون در پشت سر شیء: *detrás de la puerta*) ↔ `atrás` (حرکت رو به عقب: *mirar atrás*).

---

### ۱.۸. خوشه‌های عبارات قالبی و انشعابات اصطلاحی (`IDIOMATIC_EXTENSION`)
کلمات پایه‌ای که سازنده عبارات ضروری زبان کاربردی روزمره‌اند:
* **محور واژه `vez` (بار / دفعه):**
  * `a veces` (گاهی اوقات)
  * `tal vez` (شاید)
  * `otra vez` (دوباره)
  * `de una vez` (یک‌باره / بالاخره)
  * `a la vez` (هم‌زمان / در یک زمان)
  * `rara vez` (به‌ندرت)
* **محور واژه `fin` (پایان):**
  * `al fin` (سرانجام)
  * `por fin` (بالاخره / با رفع انتظار)
  * `a fin de` (به منظور / برای اینکه)
  * `sin fin` (بی‌پایان)
* **محور واژه حرکتی `paso` (قدم):**
  * `paso` (گام / قدم) ← `pasar` (گذشتن / رد شدن / رخ دادن) ← `pasear` (قدم زدن و گردش تفریحی).
* **افعال مقید به حرف اضافه معین (Prepositional Regimes):**
  * `hablar con` (با کسی حرف زدن) / `hablar de` (درباره چیزی صحبت کردن)
  * `soñar con` (خواب دیدن درباره)
  * `depender de` (وابسته بودن به)
  * `pensar en` (فکر کردن به)
  * `acostumbrarse a` (عادت کردن به)
  * `consistir en` (شامل بودن / عبارت بودن از)

---

### ۱.۹. خوشه‌های موقعیتی و مکالمه‌ای (`COMMUNICATIVE`)
زنجیره تعاملات گفتاری متوالی در زندگی واقعی:
* **احوالپرسی و خداحافظی:**
  * `hola` ↔ `buenas` ↔ `adiós` ↔ `hasta luego` ↔ `hasta pronto` ↔ `chao` ↔ `buenos días` ↔ `buenas tardes` ↔ `buenas noches`.
* **تعارفات، تشکر و ادب:**
  * `gracias` ↔ `muchas gracias` ↔ `de nada` ↔ `por favor` ↔ `perdón` ↔ `disculpe` ↔ `con permiso`.

---

### ۱.۱۰. جفت‌های متقابل و مکمل (`COMPLEMENTARY` & `ANTONYM`)
کنش‌های مکمل دوسویه در تراکنش‌ها و حرکت‌ها:
* `comprar` (خریدن) ↔ `vender` (فروختن)
* `abrir` (باز کردن) ↔ `cerrar` (بستن)
* `subir` (بالا رفتن) ↔ `bajar` (پایین آمدن)
* `entrar` (وارد شدن) ↔ `salir` (خارج شدن)
* `dar` (دادن) ↔ `recibir` (گرفتن / دریافت کردن)
* `empezar / comenzar` (شروع کردن) ↔ `terminar / acabar` (به پایان بردن)

---

</details>

<details>
<summary>طراحی آموزشی برای گسترش شبکه و سنجش ارزش تمرین</summary>

## ۵. جمع‌بندی هم‌اندیشی چندمدلی — مبنای طراحی نسخه ۱.۲.۰

محدودهٔ زیر برای توسعهٔ آینده است.

### ۵.۱. معماری و پوشش روابط
- مدل ترکیبی ConceptRelation (پیوند مستقیم) و LearningGroup (گروه آموزشی) با عضویت چندگانه و بازیابی دوسویه؛ نام‌ها مفهومی‌اند، نه الزام ایجاد جدول جدید. جهت و معنای رابطه حفظ شود.
- هشت خانواده بخش ۴.۲ حفظ شوند. پوشش تکمیلی شامل طیف شدت و قطعیت، الگوهای صرفی (با زمان و شخص مشخص)، استثناهای جنسیت و شمار، تغییر معنا با جنسیت یا ser/estar، افعال تغییر حالت، ساختارهای فعلی، حرف اضافه ثابت، هم‌آیی، سطح رسمی/محاوره‌ای و تفاوت منطقه‌ای، سناریو و توالی مکالمه باشد.
- مثال‌ها: pensar/cerrar/empezar (e→ie در فرم‌های مقتضی)، el capital/la capital، ser listo/estar listo، ponerse/hacerse/volverse، depender de، tomar una decisión، trabajo/curro. el agua مؤنث است و کاربرد حرف تعریف el پیش از هجای آغازین تکیه‌دار به معنی تغییر جنسیت نیست.
- FALSE_FRIEND رابطه میان زبان‌هاست، نه لزوماً میان دو مفهوم اسپانیایی؛ زبان مبدأ و صورت/معنای اشتباه ثبت شود. carpeta/carpet و éxito/exit مثال انگلیسی‌اند و نباید خودکار به فارسی‌زبانان نسبت داده شوند.
- هم‌نشینی از اصطلاح غیرترکیبی متمایز شود؛ افعال ضمیردار الزاماً بازتابی نیستند. تقابل قطبی، تقابل مکمل و رابطه دوسویه کنش‌ها (comprar/vender) از نظر معنایی قابل تفکیک باشند.
- گروه‌ها نوع، شناسه پایدار، اعضا، نقش، ترتیب اختیاری و توضیح آموزشی داشته باشند. گروه صرفی یا ساخت‌واژه الزاماً به معنی شباهت معنایی اعضا نیست. فرم‌های صرفی و عبارات فاقد Concept معتبر نباید خودکار به کارت مستقل تبدیل شوند.
- سه منشأ ارتباط متمایز باشند: پیوند مستقیم، گروه مشترک، مسیر غیرمستقیم. مسیر غیرمستقیم به‌طور پیش‌فرض وارد مرور خودکار نشود و از آن رابطه مستقیم استنتاج نشود. مثال pan → panadería → zapatería از طریق الگوی -ería.

### ۵.۲. ارزش آموزشی و شخصی‌سازی
به جای تکیه انحصاری بر weight یا ترتیب ثابت انواع رابطه، مدل مفهومی معیارهای مستقل و اختیاری زیر را پشتیبانی کند:
- educationalValue: ارزش عمومی آموزشی؛ semanticSimilarity: نزدیکی معنایی؛ confusionRisk: خطر تداخل؛ learningTransfer: کمک یادگیری یکی به دیگری؛ learnerLanguageRelevance: اهمیت برای زبان مبدأ مشخص؛ confidence: اطمینان به صحت رابطه/ارزیابی.
- مقادیر نامعلوم با صفر یکسان نیستند. اعداد تولیدشده توسط مدل تخمینی‌اند، نه احتمال آماری معتبر. منبع و نسخه ارزیابی قابل ردیابی باشد. ضرورت ذخیره هر معیار در نسخه اول و سازگاری weight فعلی بررسی شود.
- رتبه‌بندی وابسته به محور و هدف باشد: pan → panadería در یادگیری خانواده، pero → perro در تمرین تمایز آوایی. خطر تداخل بالا همیشه به معنی نمایش بلافاصله بعدی نیست.
- شبکه عمومی مستقل از داده شخصی باقی بماند. لایه شخصی‌سازی آینده می‌تواند از سطح و سابقه واقعی کاربر استفاده کند؛ پاسخ غلط به یک کارت به تنهایی اثبات اشتباه گرفتن آن با کارت دیگر نیست. personalBoost فقط بر اساس شواهد موجود محاسبه شود.
- تشخیص شکاف دانش از وضعیت اعضای گروه استخراج شود؛ درصد پوشش واژگان معادل تسلط بر قاعده دستوری یا مکالمه نیست.

### ۵.۴. نمونه یکپارچه
محور pan (نان)؛ گروه خانواده pan شامل panadería (نانوایی)، panadero (نانوا)، panecillo (نان کوچک)، empanada (نوعی پیراشکی/خمیر شکم‌پر). رابطه مستقیم pan/harina (ماده اولیه)، panadería عضو گروه الگوی -ería همراه zapatería و frutería؛ عضویت در گروه الگو با خانواده ریشه‌ای یکسان نیست.
نمونه جلسه فرضی: pan سررسیدشده → panadería سررسیدشده → panadero مطالعه‌شده ولی خارج از صف (کمکی، فقط در محدوده مجاز) → panecillo جدید (فقط با مجوز و ظرفیت یادگیری جدید) → بازگشت به محور بعدی صف اصلی. در حالت فقط صف فعلی، دو عضو خارج از صف حذف می‌شوند.

</details>

## گزارش‌های انتشار بانک

<details>
<summary>مبنای نسخهٔ ۱۳۵ و تطبیق نامزدها</summary>

## اجرای نسخهٔ ۱۳۵

فرمان `python3 scripts/confusables.py audit` گزارش‌های بازتولیدپذیر را خارج از مسیر مهاجرت تولید می‌کند. در فهرست ۱۳٬۴۵۹ شناسه، [۴٬۰۲۸ نامزد الگوریتمی](../archive/docs/learning-priority/confusable-candidates.csv) و [۳۶۴ ردیف مرجع](../archive/docs/learning-priority/confusable-reference.csv) بررسی شدند. این دو مجموعه هم‌پوشانی دارند. در رتبه‌بندی نامزدها، تساوی مرحله با صورت الفبایی شکسته شده است.

| نتیجهٔ تطبیق مرجع | تعداد |
|---|---:|
| جفت تک‌معنا از نظر تطبیق شناسه و منتخب برای درج مشروط | ۱۳۱ |
| دست‌کم یک صورت بدون تطبیق | ۱۱۶ |
| کاربرد وابسته به بافت یا لهجه | ۶۰ |
| خانوادهٔ چندعضوی | ۴۹ |
| چند شناسهٔ احتمالی | ۷ |
| یک شناسهٔ مشترک | ۱ |

مهاجرت ۰۰۸ فقط ۱۳۱ جفت منتخب را در نظر می‌گیرد. شرط درج، فعال و عمومی بودن هر دو مدخل، برابری دقیق متن اسپانیایی و نبود رابطهٔ متعارض یا تکراری در هر دو جهت است. این تعداد تضمین تعداد درج روی سرور نیست. موارد حذف‌شده عمداً احیا نمی‌شوند. مهاجرت پس از وجود واژگان اجرا شود. برای انتشارهای بعدی خروجی تازه بازبینی و در مهاجرت جدید ثبت شود. فایل اعمال‌شده را بازنویسی نکنید. برای دریافت مشتریان قدیمی باید وضعیت انتشار و همگام‌سازی واژگان نیز بررسی شود.

کنترل محلی با `python3 -m unittest discover -s tests -p 'test_*.py'` شامل مقایسهٔ نویسه، جدایی گویش، حفاظت از رابطهٔ معکوس، تکرارپذیری و حذف موارد خصوصی و تغییرنام‌یافته در پایگاه آزمایشی SQLite است. اجرای واقعی MariaDB نیازمند تأیید جداگانهٔ خروجی سرور است.

پس از پاک‌سازی اسلش آغازین Piso، وجود El piso با شناسه‌ای دیگر مانع گزینش خودکار یکی از این دو شناسه می‌شود. در نتیجه peso/piso و piso/paso تا بررسی انسانی مبهم می‌مانند. بازتولید خروجی با این قاعده دقیقاً با مهاجرت ۰۰۸ یکسان است.

</details>
<details>
<summary>بازبینی نسخهٔ ۱۳۶ و انتشار ۱۳۷</summary>

## 1. ممیزی ساختار و معنا

در ۱۲ دسامبر ۲۰۲۶ از snapshot و relations عمومی با حذف هم‌پوشانی صفحات بر اساس شناسه، ۱۳۴۵۹ مدخل و ۱۷۶۶۹ رابطه در ۱۷۰۷۴ جفت بدون ترتیب دریافت شد. هر دو سر همهٔ روابط فعال بودند. خودارجاعی و ناسازگاری جهت با نوع دیده نشد. ۷۵۳ رابطه در [صف بازبینی](../archive/docs/review136/flags.csv) قرار گرفتند. ۹۱ مورد پیشوندی، ۶۵۹ مترادف بدون ترجمهٔ فارسی کاملاً یکسان، سه متضاد با ترجمهٔ مشترک و دو رکورد متناقض traer/llevar وجود دارند. برچسب‌ها هم‌پوشانی دارند. این غربالگری اعتبار معنایی تک‌تک روابط را تضمین نمی‌کند. پیشوند و اشتراک ترجمه به‌تنهایی مجوز تغییر نیستند.

## 2. اصلاح هشت جفت در بستهٔ انتشار

[سوابق اصلاح](../archive/docs/review136/corrections.csv) به ترتیب شامل شناسه رابطه، شناسه دو سر، متن اسپانیایی دو سر، نوع و یادداشت قبلی و توضیح جدید است. مهاجرت ۰۱۰ پنج متضاد و سه مترادف را با حفظ شناسه به CONTRAST تبدیل می‌کند. در دو مورد bolsa و acordar توضیح محدودیت معنایی حفظ شده است. اعتبار متن، مالکیت، فعال بودن، نوع و یادداشت قبلی و نبود تضاد تکراری کنترل می‌شود. آزمون SQLite برای اجرای دوباره و روابط خصوصی موفق بود. اعمال روی سرور به مرحلهٔ انتشار موکول است.

## 3. غربال ۴۰۲۸ نامزد

[نتیجهٔ هر جفت](../archive/docs/review136/screen.csv) با تطبیق صورت اصلی و گونه‌های بدون حرف تعریف در نسخهٔ ۱۳۶ به دست آمد. ۱۱۲۷ مورد قبلاً رابطه داشتند، ۶۱۲ به همان شناسه رسیدند، ۱۹۸ چندمعنا یا چندشناسه بودند و ۲۰۵۷ برای قضاوت بیشتر کنار گذاشته شدند. ۳۴ جفت نوشتاری (۳۳ جفت شناسه، چون asna و asno یک مدخل دارند) با بررسی متن و ترجمه برای درج انتخاب شدند. نمونهٔ کنارگذاشته‌شده embargue است که ترجمهٔ سوار شدن به کشتی احتمال خلط با embarque دارد. این فهرست تأیید دستی همهٔ نامزدها نیست.

## 4. بازبینی ۱۱۶ ردیف مفقود و ۷ ردیف مبهم

[گزارش](../archive/docs/review136/gaps.csv) تا پنج نمونهٔ جست‌وجو برای هر طرف دارد. با تفکیک اسلش و پرانتز، ۱۱۵ ردیف همچنان دست‌کم یک طرف بدون تطبیق دارند. هشت ردیف چند تطبیق دارند. از جمله el/él با اجزای حرف تعریف و a با پسوند مؤنث /a اشتباه می‌شود. در جفت‌های piso دو شناسه و در cara دو کاربرد اسم و صفت وجود دارد. هیچ مدخل تازه‌ای حدسی ساخته نشد.

## 5. مدخل‌های بدون رابطه

[فهرست شناسه‌ها](../archive/docs/review136/isolated.csv) شامل ۲۱۵۴ مدخل است. همه ترجمهٔ فارسی دارند. ۱۲ مدخل در پیشنهادهای مرحلهٔ سه قرار گرفتند. از باقی‌مانده، ۱۱۸۴ متن فاصله دارند و ۹۵۸ متن تک‌بخشی‌اند. وجود فاصله صرفاً برای اولویت‌بندی بازبینی است و عبارت بودن را اثبات نمی‌کند. برای ۲۱۴۲ مورد رابطهٔ جدید تأیید نشده است.

## 6. رتبه‌بندی آوایی

در scripts/confusables.py قواعد g/j و gu و qu و c/k و c/z اصلاح شد. ch، gü و تفاوت r/rr و ñ/n حفظ می‌شوند. همسان‌سازی s/z در حالت گویشی انجام می‌شود. آزمون‌های مثبت، منفی و امتیازدهی موفق بودند. اجرای دوباره روی واژه‌های نسخهٔ ۱۳۶ همچنان ۱۷ نامزد آوایی و ۱۳ گویشی داد. این تقریب املایی تلفظ کامل یا تکیهٔ واقعی را مدل نمی‌کند.

## 7. بستهٔ انتشار ۰۱۰

مهاجرت 010_reviewed_contrasts.sql فقط داده‌های عمومی منتشرشده را هدف می‌گیرد. ۸ اصلاح و حداکثر ۳۳ درج در یک تراکنش اجرا می‌شوند. اگر تغییری ثبت شود نسخهٔ بعدی و رویداد upsert برای دو سر رابطه با بارگذاری از طریق getChanges ثبت می‌شود. بدون تغییر، نسخهٔ تازه ایجاد نمی‌شود. آزمون SQLite با جایگزینی دستورهای تراکنش و توابع مختص MariaDB موفق بود. اثر واقعی پس از اجرای مهاجرت از پنل مدیر و بررسی API مشخص می‌شود. پیش از اجرا نسخهٔ ۱۳۶، ۱۷۶۶۹ رابطه و ۱۳۴۵۹ مدخل وجود داشت. در صورت اعمال کامل و نبود تغییر همزمان، انتظار نسخهٔ ۱۳۷ و ۱۷۷۰۲ رابطه می‌رود. برای برگشت از مهاجرت جبرانی با شناسه‌های همان بسته و توضیحات قبلی استفاده شود. فایل اعمال‌شده تغییر نکند.

### نتیجهٔ آزمون و انتقال

اجرای [۴۹۰۳۲۰۷۳۲۱۸](https://github.com/manidigit/Yadin-Server/actions/runs/49032073218) موفق شد. ۱۸ آزمون بک‌اند و ۴۴ آزمون وب موفق بودند. در شبیه‌سازی SQLite با تمام رکوردهای عمومی، اجرای اول و دوم هر دو ۱۷۷۰۲ رابطه، ۸ تغییر نوع و ۸۲ رویداد برای نسخهٔ ۱۳۷ نشان دادند. پس از انتقال فایل، وضعیت سرور pending بود. تا ثبت نتیجهٔ اجرای پنل مدیر، اعداد شبیه‌سازی را آمار زنده تلقی نکنید.

### نتیجهٔ قطعی مرحلهٔ هفت

مهاجرت از پنل مدیر در ۱۲ دسامبر اجرا شد. API در ساعت ۲۲:۱۳ UTC وضعیت up_to_date و نسخهٔ ۱۳۷ با ۱۳۴۵۹ مدخل و ۱۷۷۰۲ رابطه را برگرداند. مقایسهٔ تمام شناسه‌ها و محتوای روابط نسخه‌های ۱۳۶ و ۱۳۷، دقیقاً هشت اصلاح و ۳۳ درج از نوع CONTRAST مطابق شناسه‌های مهاجرت و صفر حذف را نشان داد. ۲۱۴۲ مدخل بدون رابطه مانده‌اند.

## 8. همگام‌سازی و نمایش

پاسخ changes از ۱۳۶ شامل ۸۲ upsert و بدون صفحهٔ دیگر بود. هر ۱۳۱ جفت مرجع اکنون CONTRAST دارند. پس از همگام‌سازی وب، نمایش توضیح تازهٔ apagar/pagar و رابطهٔ جدید lago/algo در کتابخانه بررسی شد. با اجرای scripts/sync_live_seed.py از سرور، بستهٔ اندروید ۱۳۷ با ۱۳۴۵۹ مدخل، ۴۲۷۲۸ محتوا و ۱۷۷۰۲ رابطه ساخته شد. دستور `python3 archive/scripts/verify_review136.py android-reference/app/src/main/assets/seed/vocabulary_seed.json delta.json` روی خروجی تغییرات از ۱۳۶ و بستهٔ تولیدشده، شناسه و جهت و نوع ۴۱ رابطه را تأیید کرد. این آزمون به نسخهٔ ۱۳۷ محدود است و پس از انتشار ۱۳۷ به `archive/scripts/` منتقل شد. نمایش روی گوشی و مرور فلش‌کارت در اجرای واقعی اندروید آزمایش نشده است.

## 9. ثبت و پیگیری

گزارش تغییرات، سند معماری، آزمایش‌های مهاجرت و آوا و ابزار تطبیق نسخهٔ ۱۳۷ در main ثبت شدند. این انتشار داده‌ای شمارهٔ APK را تغییر نمی‌دهد. آزمون نهایی دستگاه باید دریافت به‌روزرسانی از ۱۳۶، نمایش هر دو جهت در کتابخانه و فلش‌کارت و حفظ وضعیت لایتنر را بررسی کند. صف‌های غربالگری مبنای بازبینی بعدی هستند و نباید مستقیماً وارد پایگاه داده شوند.

</details>
<details>
<summary>بازبینی نسخهٔ ۱۳۸ و انتشار ۱۳۹ و ۱۴۰</summary>

## ۹.۱ — وضعیت اولیه در ۱۳ دسامبر ۲۰۲۶

بررسی تمام صفحه‌های snapshot و relations با نسخهٔ یکسان در ابتدا و انتها، پس از حذف هم‌پوشانی شناسه‌ها. مبنای کد 342a4b0 و [گزارش قبلی](#s16) است.

۱۳۴۵۴ مدخل فعال و ۱۷۷۰۲ رابطه عمومی از نوع SEED در ۱۷۱۰۷ جفت متفاوت وجود دارد. هیچ ارجاع به خود، مقصد ناموجود یا ناسازگاری جهت یافت نشد. ۵۹۵ جفت دو نوع رابطه دارند. تنها تضاد هم‌زمان مترادف و متضاد، Traer و Llevar است. ۱۱۵ مدخل دست‌کم ۲۰ همسایه و ۶۳ مدخل بیش از ۳۰ همسایه دارند.

|نوع|تعداد|
|---|---:|
|USED_IN|6435|
|EXAMPLE_OF|4350|
|SYNONYM|3544|
|CONTRAST|1141|
|RELATED_TO|940|
|INFLECTED_FORM|497|
|DERIVED_FROM|359|
|ANTONYM|277|
|NEGATIVE_FORM|159|

از ۲۱۳۷ مدخل فاقد پیوند مستقیم، ۱۵۳۲ کلمه، ۵۰۶ عبارت و ۹۹ جمله هستند. به ترتیب سطح ۲۵۰ آسان، ۶۶۸ متوسط، ۹۹۸ سخت و ۲۲۱ خیلی سخت‌اند. عضویت گروهی جداست. از ۱۱۴۱ جفت مقایسه، ۱۰۱۵ مورد چهار یادداشت عمومی دارند. وجود رابطه یا تشابه نوشتاری به تنهایی درستی آموزشی را ثابت نمی‌کند.

## ۹.۲ — اصلاح مقایسه

دو ردیف Traer و Llevar با شناسه‌های قبلی، جهت دوطرفه و کنترل متن، مالکیت و نوع سابق به CONTRAST برای جهت حرکت و RELATED_TO برای کاربرد پوشاک تبدیل می‌شوند. برای برگشت، نوع و یادداشت پیشین هر شناسه در شرط مهاجرت ثبت شده است. این دو پیوند در یک ردیف آموزشی دیده می‌شوند.

## ۹.۳ — مقایسهٔ ۱۰۱۵ جفت

هر ۱۴۵۰ مفهوم در این مجموعه متن اسپانیایی و ترجمه داشتند. برای چهار متن عمومی، نمونهٔ معنی نخست هر طرف از بانک و راهنمای املایی استفاده می‌شود. یادداشت اختصاصی دست نمی‌خورد. این تطبیق ماشینی جایگزین داوری مستقل درباره همه معانی نیست. متن‌های طولانی یا فاقد معنی اولیه از تولید خودکار حذف می‌شوند.

## ۹.۴ — کشف جفت‌های جدید

غربال تک‌حرفی کلمات یکتای چهارحرفی به بالا پس از کنار گذاشتن حرف تعریف، ۵۵۷ نامزد بدون ارتباط داد. در غربال مستقل تکیه، جفت یکتای تک‌کلمه‌ای بدون پیوند پیدا نشد. از این بررسی و مرور کاربردی، ۲۲ جفت منتخب با توضیح اختصاصی در بسته قرار گرفتند. سایر موارد از جمله شباهت‌های تصادفی خودکار درج نمی‌شوند.

## ۹.۵ — گفتار روزمره

هشت پیوند کاربردی با برچسب سازگار RELATED_TO و توضیح تفاوت لحن. افزودن نوع تازه به ENUM به مهاجرت جدا و پشتیبانی نسخه‌های قدیمی نیاز دارد. نام جدیدی در قرارداد API تحمیل نشده است.

## ۹.۶ — آسان

۲۵۰ مدخل شامل ۱۵۲ کلمه، ۸۴ عبارت و ۱۴ جمله برای نبود هر دو جهت غربال شدند. صورت‌های حال، تقویم، وسایل خانه، سفارش و کوتاه‌سازی‌ها در اولویت بودند. واژه‌های دستوری مستقل مثل lo بدون قرینه پیوند نگرفتند.

## ۹.۷ — متوسط

در غربال ۶۶۸ مدخل متوسط و مقایسه با سایر سطح‌ها، ۲۶۸ مدخل بدون ارتباط با ضمیر آغاز می‌شدند. فهرست مجاز صورت‌های منظم و بی‌قاعده تنها با تطبیق دقیق متن و مصدر یکتا و بدون هیچ پیوند قبلی برای شکل صرفی اعمال می‌شود. مواردی مانند usted perguntaría، vosotros poded و Yo que tú... کنار گذاشته شدند. تعداد الگوها تعداد درج نیست.

## ۹.۸ — معنا و ساخت کلمه

دو مترادف با قید معنی، سه تقابل، یک مقایسه کاربردی، پنج مشتق و یک پیوند اسم و فعل بررسی شدند. شکل صرفی و مشتق از صورت وابسته به پایه جهت دارند. برای جلوگیری از حذف ناخواسته، Colisión و colar و مثال Me duelen los pies. و piar در صف بازبینی مستقل می‌مانند.

## ۹.۹ — گروه‌های آموزشی

چهار گروه تقویم، انگشت، درخواست و پرسش، آوردن و بردن اضافه شد. فهرست مشترک ۳۸ گروه و 95 مفهوم یکتا دارد. دو مقایسه کاربردی خطر تداخل بالایی دارند و نباید باعث جلو افتادن کارت بعدی شوند. تولید هر دو خروجی با مولد پروژه از یک ورودی است.

## ۹.۱۰ — سخت و خیلی سخت

۹۹۸ و ۲۲۱ مدخل به تفکیک سطح از نظر نبود ارتباط غربال شدند. برای نمونه‌های روشن در حوزه بدن، خانه، ورزش، خوراک، خانواده و حمل‌ونقل توضیح مشخص در نظر گرفته شد. مشابهت دسته یا مجاورت در فهرست به‌تنهایی ملاک نیست. همهٔ مدخل‌های فاقد رابطه هنوز بازبینی انسانی نشده‌اند.

## ۹.۱۱ — آزمون و انتشار

بستهٔ ۰۱۲ فقط برای مبنای ۱۳۸ است. منبع درج ۶۵۴ ردیف پیشنهادی شامل ۵۶۳ الگوی صرفی است. متن اسپانیایی در هر دو طرف باید یکتا، دقیق، عمومی، فعال و منتشرشده باشد. سوابق بایگانی رابطه هم مانع درج مجدد هستند. یک تراکنش و یک نسخه با upsert یکتای هر شناسهٔ درگیر ایجاد می‌شود. در صورت تغییر نسخه پیش از اجرا، بسته باید دوباره بررسی شود.

آزمون محلی با Node و SQLite و تبدیل نحو ویژهٔ MariaDB انجام شد. دستور اجرا `node archive/tests/review138.cjs database/migrations/012_review138.sql` (نسخهٔ بایگانی‌شده پس از اجرای قطعی ۱۳۹ و انتقال آزمون زنده به تست‌های MariaDB) است. این آزمون مالکیت خصوصی، ابهام، سابقهٔ معکوس، جهت و اجرای دوم را پوشش می‌دهد. آزمون نهایی باید نسخه و تعداد روابط را با سرور تطبیق دهد. برای بازگردانی از مهاجرت جبرانی با شناسه‌های پیشوند d9138000 و نسخه پشتیبان یادداشت‌های ۱۳۸ استفاده شود. فایل اعمال‌شده را تغییر ندهید.

گروه‌های آموزشی بعد از انتشار داده با ساخت اندروید و وب به‌روز می‌شوند.

### پیش از اجرای موفق

اجرای اول سرور خطای عمومی داد و نسخه ۱۳۸ و شماره روابط ثابت ماند. [بازسازی نسخه ۱۳۸ در MariaDB 10.6](https://github.com/manidigit/Yadin-Server/actions/runs/49167752425) روی داده‌های عمومی ۱۰۱۷ اصلاح، ۳۵۴ درج و ۱۸۶۴ مدخل در گزارش تغییرات را پیش‌بینی کرد. نسخه در انتظار اجرای ۰۱۲ برای مستقل بودن از تنظیمات میزبان، جدول‌های موقت با کدگذاری صریح و نمایهٔ جفت‌ها دارد. خطای اجرای SQL در تراکنش، بازگشت صریح و گزارش شماره گام و کد عددی در پنل مدیر دارد. متن SQL یا اطلاعات اتصال برگردانده نمی‌شود.

### تأیید بستهٔ بهینه‌شده

[آزمایش دوم](https://github.com/manidigit/Yadin-Server/actions/runs/49167970609) با همان خروجی و ۴۰ دستور موفق شد. شمارش دقیق به‌روزرسانی و درج آزمایشی به ترتیب ۱۰۱۷ و ۳۵۴ است. ابزار `node scripts/audit-relations.mjs after.json before.json` تغییر شناسه‌ها و مدخل‌های بدون رابطه را به تفکیک سطح بررسی می‌کند. فایل دوم اختیاری است و مسیر خروجی باید جدید باشد.

### انتقال قطعی به ۱۳۹ و بازبینی متن‌ها

سرور پس از اجرای ۰۱۲ به ۱۳۹ رسید. بررسی ۱۸۰۵۶ رابطه با دادهٔ پیشین نشان داد هیچ شناسه‌ای حذف یا جابه‌جا نشد. ۱۰۱۵ توضیح عمومی و دو رابطهٔ Traer/Llevar اصلاح شد. ۳۵۴ درج شامل ۲۶۶ صرف، ۵۰ عمومی، ۲۳ مقایسه، ۵ مشتق، ۵ مثال، ۳ متضاد و ۲ مترادف است. هر ۱۸۶۴ مدخل تغییرات از ۱۳۸ در چهار صفحه دریافت شد و تمام ۱۳۷۱ رابطه جدید یا اصلاح‌شده با آن‌ها تطبیق داشتند.

۳۴۶ مدخل برای نخستین بار ارتباط گرفتند. آسان ۳۸، متوسط ۲۳۵، سخت ۶۰ و خیلی سخت ۱۳ مورد. ۱۷۹۱ مدخل بی‌پیوند باقی مانده‌اند. هنوز نباید تمام ۵۵۷ نامزد نوشتاری را معتبر فرض کرد.

در نمونه‌خوانی، مقایسهٔ حرف تعریف با ریشه و اتکای بیش از حد به ترجمهٔ اول به ویژه Sé آشکار شد. بستهٔ جبرانی ۰۱۳ فقط یادداشت‌های ماشینی همین انتشار را هدف می‌گیرد. ۴۵ جفت توضیح اختصاصی دارند و برای بقیه مقایسهٔ شکل‌ها بدون نسبت دادن معنی قطعی و با حذف حرف تعریف اعمال می‌شود. هیچ ترجمهٔ اصلی تغییر نمی‌کند.

### سنجش ۰۱۳

در پیش‌آزمون دو ردیف Un / una با حذف حرف تعریف جا ماندند. اعمال توضیح اختصاصی مستقل از تجزیهٔ املایی شد. [آزمون کامل ۱۳۹ در MariaDB](https://github.com/manidigit/Yadin-Server/actions/runs/49169205748) تغییر دقیق ۱۰۱۳ یادداشت شامل ۴۵ متن اختصاصی برای ۱۴۴۶ مدخل را بدون تغییر تعداد رابطه‌ها تأیید کرد.

### تأیید انتشار ۱۴۰

در ۱۳ دسامبر ۲۰۲۶ ساعت ۲۲:۰۳ UTC، سرور وضعیت up_to_date، نسخهٔ ۱۴۰، ۱۳۴۵۴ مدخل و ۱۸۰۵۶ ارتباط گزارش کرد. مقایسه تمام صفحه‌های نسخهٔ ۱۳۹ و ۱۴۰ تغییر ۱۰۱۳ یادداشت و صفر تغییر در سایر فیلدهای ارتباط را نشان داد. هر ۱۴۴۶ تغییر از ۱۳۹ و ۳۳۱۰ رخداد از ۱۳۸ دریافت شد. هر دو مسیر تمام یادداشت‌های هدف را با متن نهایی برگرداندند. نمونه‌های Pedir/Preguntar و despacho/despacio در کتابخانهٔ وب پس از همگام‌سازی مشاهده شدند.

پوشش نهایی پیوند مستقیم ۱۱۶۶۳ مدخل (۸۶٫۶۹٪) است. تعداد مدخل بدون پیوند در آسان ۲۱۲، متوسط ۴۳۳، سخت ۹۳۸ و خیلی سخت ۲۰۸ است. نمونه‌های مبهم معنایی و شکل‌های اشتباه منبع مثل usted perguntaría باز هستند. توضیح Sé در رابطه اصلاح شد، ترجمه‌های اصلی بانک در این بسته ویرایش نشدند. هیچ عملیات ویرایش روی صف شخصی، پاسخ‌ها و پیشرفت کاربران انجام نشد.

</details>

[فهرست فصل‌ها](#toc)

<a id="s17"></a>

# 17. کارهای باز و معیارهای پذیرش

## کیفیت ارتباط کلمات

**تاریخ ثبت** ۱۴ دسامبر ۲۰۲۶ · **وضعیت** پالایش سمت سرور در مهاجرت `017` (نسخهٔ ۱۴۱) انجام شد؛ آزمون نمایش کلاینت باز است · **دامنه** وب و اندروید

بخش داده‌های پایه، ادغام تکراری‌ها و پالایش روابط در مهاجرت `017_vocabulary_audit_and_relations_fix.sql` و الگوریتم `scripts/confusables.py` اجرا و مستند شد. بررسی میدانی نمایش در کلاینت‌های وب و اندروید برای بند ۵ باز است.

## مسئله

زبان‌آموز وقتی پشت فلش‌کارت را می‌بیند، باید بتواند کلمه‌ای را که احتمال دارد با کلمهٔ اصلی اشتباه بگیرد پیدا کند و تفاوتشان را بفهمد. سه مشکل مستقل گزارش شده است.

- **نوع رابطه اشتباه است.** برچسب متضاد می‌تواند معنای نادرستی آموزش دهد.
- **کلمهٔ مهم دیده نمی‌شود.** ممکن است رابطه ثبت نشده، فقط به یک صورت صرف‌شده متصل باشد یا هنگام نمایش کنار گذاشته شود.
- **اولویت آموزشی روشن نیست.** اختلاف یک حرف برای پیشنهاد بررسی مفید است، اما احتمال اشتباه زبان‌آموز را ثابت نمی‌کند.

## نمونه‌های مبنا برای بازبینی

نمونه‌ها از گزارش کاربر در ۱۴ دسامبر و گزارش‌های قدیمی پروژه گردآوری شده‌اند. فقط متن تصویر اول مستقیماً قابل خواندن بود. پیش از هر اصلاح، صورت اسپانیایی، معنی فارسی، شناسه و نوع رابطه در نسخهٔ مورد بررسی تطبیق داده شود.

| کلمه | مشاهده یا گزارش | پرسش یا آزمون پیشنهادی |
|---|---|---|
| el miedo | در تصویر، medio / media نمایش داده می‌شود. کاربر به medir نیز اشاره کرده است. | تفاوت miedo (ترس)، medio (نیم) و mido (اندازه می‌گیرم) بررسی شود. آیا نمایش mido همراه با مصدر medir مفیدتر است؟ |
| el oeste | کاربر la peste را کم‌فایده می‌داند. این جفت در گزارش قبلی پیوند دارد. | دلیل آموزشی مستقلی برای نمایش وجود دارد؟ تفاوت یک حرف به‌تنهایی کافی نیست. ارتباط جهت‌های este و oeste جداگانه ارزیابی شود. |
| el asalto | به گزارش کاربر، el salto زیر عنوان متضاد آمده است. این جفت قبلاً در گزارش موارد مشکوک ثبت شده بود. | یورش و پرش متضاد نیستند. مشخص شود خطا در داده، تبدیل نوع رابطه یا عنوان نمایشی رخ داده است. تغییر خودکار به «اشتباه‌برانگیز» هم نیاز به دلیل دارد. |
| el premio یا el permiso | از گفتار، کلمهٔ هدف قطعی نیست. premio یعنی جایزه و permiso یعنی اجازه یا مجوز. کاربر به primo و primero اشاره کرده است. | ابتدا املای کارت اصلی تأیید شود. سپس مقایسه با primo (پسرعمو و دیگر خویشاوندان هم‌نسل مشابه) و primero (اول) ارزیابی شود. |
| noble | جفت‌های doble و roble در گزارش قدیمی ثبت شده‌اند. کاربر گزینهٔ مهم‌تری را با تلفظ «نوبه» مطرح کرده است. | املای گزینهٔ سوم و معنای مدنظر تأیید شود. سپس ارزش آموزشی هر سه مقایسه سنجیده شود. |
| la tarea | جفت marea و tarea ثبت شده است. کاربر traer را مهم‌تر می‌داند. | بررسی شود که زبان‌آموز tarea (تکلیف) را با traer (آوردن) یا یکی از صورت‌های صرفی آن اشتباه می‌گیرد. |

## شواهد و حدود نتیجه‌گیری

[سند کلمات اشتباه‌برانگیز](CONFUSABLE_WORDS_ARCHITECTURE.md) فهرست آموزشی را از آمار خطای کاربران جدا می‌کند. عضویت در یک خانواده نیز به معنی لزوم اتصال همهٔ اعضا نیست. این دو اصل حفظ شوند.

[ابزار ممیزی](../scripts/audit-relations.mjs) در بخش یافتن نامزدها، مدخل‌های یکتای WORD با حداقل چهار حرف را برای اختلاف یک حرف در جایگاه یکسان بررسی می‌کند. این روش به‌تنهایی جابه‌جایی حروف، اختلاف طول و مقایسهٔ اسم با صورت صرفی فعل را پوشش نمی‌دهد. جفت‌های دارای پیوند نیز ممکن است از بررسی نامزدهای جدید کنار بمانند. این ابزار به‌تنهایی منشأ روابط قدیمی را ثابت نمی‌کند.

[فهرست بررسی قبلی](../archive/docs/review136/screen.csv) وجود پیوند در آن مقطع را نشان می‌دهد. [گزارش موارد مشکوک](../archive/docs/review136/flags.csv) جفت asalto و salto را با برچسب prefix ثبت کرده است. هیچ‌یک به‌تنهایی نوع رابطه در نسخهٔ فعلی گوشی یا علت خطا را اثبات نمی‌کند.

## فهرست کارهای آینده به ترتیب اولویت

- [x] **۱. ردیابی خطاهای معنایی.** *(وضعیت: انجام شده)* در مهاجرت `017` تمام متضادهای اشتباه (مانند `asalto ↔ salto` و ۶۱ مورد مشابه)، مترادف‌های جعلی هم‌نام فارسی، و ۷ مورد رابطهٔ صرفی ثبت‌شده به‌عنوان `CONTRAST` شناسایی و اصلاح یا حذف نرم شدند.
- [x] **۲. بررسی پوشش.** *(وضعیت: انجام شده)* جفت‌های غایب `nueve ↔ nuevo`، `noble ↔ nube` و `mientras ↔ mentira` هم در سند مرجع و هم در مهاجرت `017` ثبت شدند و ۲۱ مدخل تکراری همراه با ۴ مدخل شبح با حفظ کلیدهای خارجی کاربران ادغام و بایگانی گردیدند.
- [x] **۳. طراحی معیار آموزشی.** *(وضعیت: انجام شده)* جایگزینی تک‌حرفی واکه-با-هم‌خوان (مانند `oeste/peste`) از نامزدهای خودکار `scripts/confusables.py` حذف شد و توضیح‌های فارسی رابطه‌های متمایزکننده بازنویسی شدند.
- [x] **۴. ارزیابی پیش از انتشار.** *(وضعیت: انجام شده)* شبیه‌سازی کامل روی اسنپ‌شات زندهٔ نسخهٔ ۱۴۰، پالایش معانی پرکاربرد فارسی، و آزمون‌های ایزولهٔ `test_confusables.py` و `yadin_m017_test` در `review138-maria.php` (اجرای دوبار روی MariaDB ۱۰٫۶) افزوده شد.
- [ ] **۵. بررسی نمایش.** *(وضعیت: کد و آزمون خودکار ترتیب انجام شد؛ بررسی بصری زنده باقی‌مانده)* قرارداد واحد `tests/fixtures/related_order_contract.json`، منبع واحد رتبه در وب (`relatedReview.js:sectionOf`) و اندروید (`DomainModels.kt:relationDisplayRank` و `FlashcardFaces.kt:studyRank`) و تست‌های `tests/related-order-parity.test.mjs` و `StudyRankTest.kt` تکمیل شدند (اولویت: اشتباه‌برانگیز → مترادف → متضاد → هم‌خانواده/مشتقات → صرف فعل → شکل‌های منفی → ترکیب‌ها → مثال → دستور → سایر). بررسی بصری نهایی و بازشدن مستقل کلمه بدون چرخیدن کارت روی گوشی و مرورگر واقعی باقی است.

## شرط پایان بررسی و تصمیم بعدی

برای هر شش نمونه، نتیجه باید یکی از «حفظ»، «اصلاح نوع»، «تغییر اولویت»، «پیشنهاد افزودن یا حذف» یا «نیازمند شواهد بیشتر» همراه با دلیل باشد. موارد مبهم تا زمان رفع ابهام وارد فهرست تغییرات قطعی نشوند. برای نمونهٔ asalto، آزمون باید نشان دهد که در هیچ‌یک از دو جهت برچسب متضاد نمایش داده نمی‌شود.

پیش از پیاده‌سازی دربارهٔ نحوهٔ نمایش صورت صرفی کنار مصدر، حداقل شواهد لازم برای نمایش و تعداد موارد اولیهٔ هر گروه تصمیم گرفته شود. تغییر صف مرور، لایتنر، سوابق یادگیری و امتیاز کاربران خارج از دامنهٔ این کار است.

## خطای اعلام صف خالی

- تاریخ گزارش: ۱۲ دسامبر ۲۰۲۶
- وضعیت: باز، گزارش‌شده توسط کاربر
- دامنهٔ بررسی: انتخاب آیتم برای جلسهٔ مرور و نمایش پیام صف خالی در یادین

## رفتار گزارش‌شده

کاربر گزارش کرده است که یادین پیام «واژه‌ای برای مرور آماده نیست» را نشان می‌دهد، در حالی که واژه‌هایی برای مرور آماده‌اند. تعداد دقیق واژه‌های واجد شرایط، فیلترهای فعال، پلتفرم و نسخهٔ برنامه در این گزارش تأیید نشده‌اند. برای تعیین علت، باید وضعیت همان لحظه و همان حساب بررسی شود.

## رفتار مورد انتظار

اگر برای حساب، نوع مرور و فیلترهای فعال دست‌کم یک واژه واقعاً واجد شرایط باشد، جلسه باید با آن شروع شود. پیام صف خالی فقط پس از تکمیل موفق انتخاب آیتم و بازگشت مجموعهٔ خالی نمایش داده شود. خطای بارگذاری یا ساخت جلسه باید پیام مربوط به همان خطا را داشته باشد. اگر شمارنده دامنهٔ گسترده‌تری دارد، رابط باید دامنهٔ آن را مشخص کند تا کاربر آن را تعداد آیتم‌های فیلتر فعلی تلقی نکند.

## بازتولید و بررسی

1. پلتفرم و نسخه، نوع مرور، فیلترها، شمارندهٔ صفحه، وضعیت همگام‌سازی و زمان وقوع همراه با منطقهٔ زمانی ثبت شوند.
2. در همان حساب و با همان فیلترها، دست‌کم یک شناسهٔ مدخل که طبق وضعیت یادگیری و زمان مرور واجد شرایط است پیدا شود و شروع جلسه دوباره امتحان شود.
3. مجموعهٔ آیتم‌های شمارش‌شده با مجموعهٔ نامزدها در لحظهٔ ساخت جلسه مقایسه شود. تفاوت دامنهٔ فیلترها، مرز سررسید، وضعیت محلی یا همگام‌سازی و حذف آیتم در جلسهٔ فعال بررسی شوند. اگر عملیات ساخت جلسه خطا داده است، مسیر تبدیل خطا به پیام صف خالی بررسی شود.
4. در حالت مرور مرتبط، اگر مسیر انتخاب از خوشهٔ روابط استفاده می‌کند، بررسی شود که خالی بودن خوشه چه اثری بر انتخاب واژه‌های آماده دارد. قواعد معماری در [سند روابط واژگان](#s16) آمده‌اند.

این موارد فرضیه‌های بررسی هستند. علت ریشه‌ای، دامنهٔ نسخه‌های درگیر و امکان بازتولید هنوز مشخص نشده‌اند.

## معیار پذیرش برای رفع باگ

| سناریو | نتیجهٔ مورد انتظار |
|---|---|
| یک واژه یا بیشتر تحت فیلترهای فعال آماده است | جلسه شروع می‌شود و واژهٔ واجد شرایط در آن ظاهر می‌شود. |
| واژه در نمای کلی آماده است اما فیلتر فعال آن را کنار می‌گذارد | شمارنده و پیام دامنهٔ فیلتر را روشن می‌کنند. |
| هیچ واژه‌ای در دامنهٔ انتخاب آماده نیست | پیام «واژه‌ای برای مرور آماده نیست» نمایش داده می‌شود. |
| خواندن صف یا ایجاد جلسه خطا می‌دهد | خطای مرتبط نمایش داده می‌شود و وضعیت صف خالی گزارش نمی‌شود. |
| مدخل دقیقاً در مرز زمان سررسید قرار دارد | نتیجهٔ شمارش و انتخاب برای همان زمان و فیلتر یکسان است. |

## ممیزی و تکمیل موتور چندزبانه مستقل از زبان (۲۱ دسامبر ۲۰۲۶)

- **وضعیت (`2026-12-23`):** مراحل ۱ تا ۴ برنامه ۵‌مرحله‌ای در کد و آزمون‌های محلی **انجام شده** و فعال‌سازی حالت `bilingual` در `deploy.yml` (با حفظ `V5_LEGACY_DUAL_WRITE=true`) ثبت شده است؛ مرحله ۵ (CI گیت‌هاب، بررسی `/api/v1/ready`، پایش ۱۴ تا ۳۰ روزه و تست عملی مالک محصول) **باقی‌مانده / در حال پایش** است (مرجع کامل: [`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit)، [`V5_REMAINING_TASKS.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-remaining-tasks) و [نمای جامع وضعیت](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#status-overview)).
- **مرحله ۱ (انجام شده — [`V5_MULTILINGUAL_STAGE1_REPORT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stage1-report)):** ثبت خط مبنای سبز (`62/62` وب و `42/43` پایتون)، اجرای مجموعه آزمون‌های قرمز پذیرش و اولویت (`5` موفق / `12` شکست در `tests/multilingual-priority-and-acceptance.test.mjs` و `1` موفق / `5` شکست در `tests/test_multilingual_audit.py`)، استخراج ماتریس هم‌ترازی قابلیت‌های آموزشی فارسی و هم‌راستاسازی مشخصات.
- **مراحل 2A، 2B، ۳ و ۴ (انجام شده — [`STAGE2A`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stage2a-report)، [`STAGE2B`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-stage2b-implementation-report) و [`STAGES3_5`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stages3-5-completion-report)):** قرارداد مشترک روابط `buildRelationValidityClause()`، مهاجرت‌های `023`/`024`، کتابخانه مستقل فارسی با تمام معادل‌های اسپانیایی، تفکیک آمار حساب و جهت، اصلاح روزهای متوالی، حذف سوایپ افقی فلش‌کارت، پنل مدیریت مستقل کاتالوگ فارسی (`GET`/`PATCH /api/v1/admin/vocabulary/persian`)، فید سبک `persian-metadata`، رفع نشت بین‌زبانی `getChanges()` و خطای `trim(null)` در `hydrateConcepts()`.
- **مرحله ۵ (باقی‌مانده / در حال پایش):** سبز شدن GitHub Actions پس از push، بررسی `/api/v1/ready` روی سرور زنده، پایش ۱۴ تا ۳۰ روزه با `legacyDualWrite = true`، نگهداری دوره‌ای دیتابیس، تست عملی روی مرورگر و گوشی واقعی، و دسته‌بندی تدریجی مدخل‌های `UNCLASSIFIED` فارسی همراه با ۵ جفت نیم‌فاصله و ۴۸۷ مدخل ترکیبی.

## پالایش ورودی و حفاظت از معنی مستقل

**اصلاح مشترک وب و اندروید ثبت شد.** برای داده‌های قبلی، پیشنهاد پالایش باید بررسی و تأیید شود. این تغییر مستقیماً پایگاه دادهٔ کاربران را ویرایش نمی‌کند. مبنای بررسی [نسخهٔ 823659c9](https://github.com/manidigit/Yadin-Server/tree/823659c98b6f1ae269c61fa12870f1037c77eaf9) است. برای داده‌های قدیمی، وضعیت هر شناسه پیش از تصمیم‌گیری دوباره بررسی شود.

## ۱. اسلش انتهای واژه

در صفحهٔ جزئیات، عنوان `Tienda /` دیده می‌شود. در [فهرست نسخهٔ ۱۳۵](learning-priority/priority-matches-20-stages.csv) پنج واژه با اسلش انتهایی ثبت شده‌اند. عدد پنج فقط به همین خروجی مربوط است.

| عنوان ثبت‌شده | عنوان مورد انتظار | شناسه |
|---|---|---|
| `Tienda /` | Tienda | `707a36e1-5d3e-472e-9ab2-468f91a11cc3` |
| `Vaso /` | Vaso | `fde9fde7-1aac-4056-806d-c70539e0a12a` |
| `Tenedor /` | Tenedor | `53d8b157-f2e5-4c39-8bb3-48a107b1a01e` |
| `Cuchillo /` | Cuchillo | `6be2bcab-4c13-4c65-92f7-e7ee152ba281` |
| `Bolsa /` | Bolsa | `640d1078-9aa0-41c8-80a9-e63eff7c57fa` |

در وب، [فهرست جداکننده‌های انتهایی](../web/js/domain/vocabularyParser.js#L100) و در اندروید، [قاعدهٔ متناظر](../android-reference/app/src/main/java/com/manidigit/yadin/domain/text/TextUtilities.kt#L19) اسلش را پوشش نمی‌دهند. [پارسر وب](../web/js/domain/vocabularyParser.js#L1088) و [پارسر اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyParser.kt#L198) برای عنوان نهایی از normalizeSpanishPunctuation استفاده می‌کنند. این تابع می‌تواند اسلش اضافی را باقی بگذارد. مسیر دقیق تولید پنج رکورد تاریخی از روی خروجی به‌تنهایی قابل تعیین نیست.

پالایش هم همین تابع را قبل و بعد از پردازش متن اجرا می‌کند. در وب [گذر اول](../web/js/domain/vocabularyAudit.js#L262) و [گذر دوم](../web/js/domain/vocabularyAudit.js#L332)، و در اندروید [گذر اول](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt#L148) و [گذر دوم](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt#L232) هر دو به همان قاعده وابسته‌اند. بنابراین تکرار پالایش به‌تنهایی این نقص را رفع نمی‌کند.

## ۲. ستاره در ترجمه‌های Pasa

در تصویر، ترجمه‌هایی مانند `* کشمش (اسم - انگور خشک‌شده)`، `* عبور می‌کند`، `* اتفاق می‌افتد` و `* بفرما داخل` در کنار ترجمه‌های بدون ستاره دیده می‌شوند. [صفحهٔ جزئیات اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/WordDetailScreen.kt#L336-L364) متن هر ترجمه را مستقیماً از content.text نمایش می‌دهد. فهرست مرحله‌بندی متن فارسی ندارد. ورودی خام اولیه و دادهٔ زندهٔ این رکورد بررسی نشده‌اند.

- **ورود** در [وب](../web/js/domain/vocabularyParser.js#L1174-L1199) و [اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyParser.kt#L291-L327) ابتدا نشانه‌های ابتدای سطر حذف می‌شوند و سپس جفت واژه و ترجمه جدا می‌شود. در `Pasa — * عبور می‌کند` ستاره در ابتدای سطر نیست. همین مسئله برای ستارهٔ ابتدای دومین معنی پس از جداکننده رخ می‌دهد.
- **پاک‌سازی فارسی** پس از تفکیک، [وب](../web/js/domain/vocabularyParser.js#L487-L538) و [اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/text/TextUtilities.kt#L613) از normalizePersianTranslation استفاده می‌کنند. این تابع نشانهٔ فهرست ابتدای هر ترجمه را حذف نمی‌کند.
- **پالایش و ادغام** حذف نشانه‌های آغازین عنوان در [وب](../web/js/domain/vocabularyAudit.js#L247-L252) و [اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt#L134) ترجمه‌ها را پوشش نمی‌دهد. مسیر ترجمه برای [پالایش وب](../web/js/domain/vocabularyAudit.js#L1009)، [ادغام وب](../web/js/domain/vocabularyAudit.js#L866)، [پالایش اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt#L1215) و [ادغام اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt#L1036) باید با نمونه‌های یکسان آزموده شود.

## ۳. رفتار پیشنهادی برای اصلاح آینده

۱. اول مرز زبان‌ها و معنی‌ها مشخص شود. حذف سراسری اسلش قبل از تشخیص جفت زبانی می‌تواند ورودی معتبر را خراب کند. سپس هر عنوان و هر ترجمه جداگانه پاک شود.

۲. فقط جداکنندهٔ بدون محتوای طرف مقابل، نشانهٔ فهرست و قالب‌بندی روشن Markdown حذف شود. اسلش معتبر داخلی، خط تیره و توضیح داخل پرانتز، نیم‌فاصله، اعداد و علائم معنادار حفظ شوند. در حالت مبهم یا خروجی خالی، متن اصلی حفظ و برای بازبینی گزارش شود.

۳. همین قواعد در ورود، پیشنهاد پالایش و ادغام، پیش از مقایسهٔ تکراری‌ها اعمال شوند. اگر پاک‌سازی دو عنوان را یکسان کرد، از مسیر فعلی بررسی تکرار استفاده شود. ادغام خودکار بر اساس شباهت ظاهری، تغییر معنی، طبقه‌بندی، روابط و زمان‌بندی مرور خارج از دامنه‌اند.

## ۴. آزمون‌های پذیرش پیشنهادی

| مسیر | ورودی | انتظار |
|---|---|---|
| عنوان | `Tienda /`، `Tienda/`، `/ Tienda`، `Tienda //` | در هر مورد `Tienda` |
| عنوان | `Bueno / Buena /` | `Bueno / Buena` |
| عنوان | `El / La estudiante` و `Tienda / Mercado` | حفظ هر عبارت در عنوان |
| جفت زبانی | `casa / خانه` | عنوان casa و ترجمهٔ خانه |
| ورود | `Pasa — * عبور می‌کند` | ترجمهٔ `عبور می‌کند` |
| چند معنی | `Pasa — رد می‌شود، * اتفاق می‌افتد` | دو ترجمهٔ مستقل بدون ستاره |
| ترجمه | `* کشمش (اسم - انگور خشک‌شده)` | `کشمش (اسم - انگور خشک‌شده)` |
| ترجمه | `**کشمش**`، `• کشمش`، `- کشمش`، `کشمش /` | در هر مورد `کشمش` |
| حفاظت | `۲ * ۳`، `۱/۲`، `A/B` | بدون تغییر |
| ورودی ناقص | `***` یا `/` در فیلد ذخیره‌شده | جلوگیری از جایگزینی با متن خالی |
| ادغام | `کشمش`، `* کشمش` و `کشمش (اسم - انگور خشک‌شده)` | یک نسخهٔ ساده و یک نسخهٔ دارای توضیح |

در هر دو پلتفرم، پنج عنوان بالا و چهار ترجمهٔ گزارش‌شده را به‌عنوان رکورد قدیمی نیز وارد آزمون پالایش کنید. پیشنهاد باید قبل از اعمال قابل مشاهده باشد. پس از پذیرش در محیط آزمون، ذخیره و بازخوانی باید نتیجهٔ یکسان داشته باشند. اجرای دوباره نباید پیشنهاد تازه‌ای برای همان علامت بسازد. شناسه، علاقه‌مندی، روابط و پیشرفت هر دو جهت باید محفوظ بمانند. این جدول نتیجهٔ اجرای تست نیست.

## بسته‌بندی اندروید

پاک‌سازی هنگام دریافت دادهٔ زنده نیز انجام می‌شود. در نسخهٔ ۱۳۵ عنوان‌های Tienda، Vaso، Cuchillo و Bolsa و عنوان با اسلش ابتدایی / Piso پس از حذف اسلش با صورت دارای حرف تعریف هم‌کلید شدند. تست دادهٔ زنده این پنج جفت مشخص را فقط با شناسه و عنوان دقیق به‌عنوان بدهی داده‌ای می‌پذیرد. گزارش پالایش همچنان آن‌ها را نشان می‌دهد. هر جفت جدید همچنان خطاست. پس از تعیین تکلیف سوابق در انتشار واقعی، این استثناها حذف شوند. هیچ شناسه‌ای خودکار حذف یا ادغام نشد.

در کل خروجی ۱۳۵ علاوه بر پنج اسلش انتهایی یک اسلش آغازین نیز پیدا شد. Piso و El piso تا بازبینی مستقل می‌مانند. دریافت صفحه‌های داده در صورت خطای گذرای سرور با وقفهٔ محدود تکرار می‌شود.

## رشد داده‌های سرور و کلاینت

**وضعیت:** ممیزی فقط‌خواندنی کد و ساختار پایگاه‌داده انجام شد (۱۴ دسامبر ۲۰۲۶). ریشه‌های اصلی رشد حجم در سرور (~۳۰۰ مگابایت) و فضای برنامهٔ اندروید (مشاهدهٔ واقعی در نسخهٔ ۲٫۹ روی گوشی: **App `26.28 MB` + Data `264 MB` + Cache `614 KB` = Total `291 MB`**) بررسی و ثبت شدند. طرح جامع اجرایی کاهش حجم در سند مستقل [`docs/DATABASE_OPTIMIZATION_PLAN.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-database-optimization-plan) تدوین و ذخیره شد. برای دریافت بدون‌پرداختن به phpMyAdmin آمار دقیق زندهٔ MariaDB، ابزار گزارش‌گیری فقط‌خواندنی سرور و وب در مسیر `GET /api/v1/admin/diagnostics/storage` و بخش «نگهداری و گزارش حجم پایگاه داده» در پنل مدیریت وب اضافه شد؛ هنوز هیچ تغییر اسکیما، پاک‌سازی داده یا فشرده‌سازی اعمال نشده است.

## گزارش مبنا (سرور — ۱۲ دسامبر ۲۰۲۶)

منبع اعداد، نمای Structure در phpMyAdmin برای دیتابیس عملیاتی یادین در ۱۲ دسامبر ۲۰۲۶ است. گزارش از ۲۹ جدول، حدود ۳۵۷٬۳۹۵ ردیف و حجم کل ۱۷۴٫۲ MiB خبر می‌دهد (که تا ۱۴ دسامبر ۲۰۲۶ به حدود ~۳۰۰ MB رسیده است). شمار ردیف‌های دارای علامت `~` تقریبی است و اندازهٔ جدول شامل داده و ایندکس است (به‌همراه فضای آزاد تخصیص‌یافته درون فایل‌های InnoDB که با `OPTIMIZE TABLE` قابل آزادسازی است).

دو جدول همگام‌سازی روی هم در مبنای ۱۲ دسامبر **۹۵٫۳ MiB، معادل ۵۴٫۷٪ کل** و حدود **۱۹۲٬۲۲۹ ردیف** داشته‌اند (با وجود تنها ۳ حساب کاربری و ۹ دستگاه). در مقابل، کل داده‌های اصلی واژگان (`concepts` + `contents` + `concept_relations` + `concept_categories`) تنها **۳۸٫۳ MiB** است.

## جدول‌ها (مبنای ۱۲ دسامبر ۲۰۲۶)

| جدول | ردیف گزارش‌شده | حجم | کارکرد |
|---|---:|---:|---|
| `sync_operations` | ~103,000 | 54.2 MiB | ثبت عملیات همگام‌سازی و مبنای بررسی ارسال مجدد |
| `sync_change_log` | ~89,229 | 41.1 MiB | ثبت تغییرات برای دریافت افزایشی دستگاه‌ها |
| `contents` | 43,141 | 17.7 MiB | محتوای متنی وابسته به مدخل‌ها، مانند ترجمه و مثال |
| `concept_relations` | 17,770 | 13.9 MiB | پیوندهای زبانی میان مدخل‌ها |
| `user_review_session_items` | 32,858 | 11.1 MiB | آیتم‌های اختصاص‌یافته به جلسات مرور |
| `user_review_history` | 18,207 | 10.8 MiB | سوابق پاسخ و مرور کاربران |
| `vocabulary_changes` | 4,857 | 7.4 MiB | جزئیات تغییرات واژگان برای به‌روزرسانی |
| `user_difficulty_states` | 14,105 | 6.9 MiB | وضعیت دشواری شخصی مدخل‌ها |
| `concepts` | 13,577 | 5.7 MiB | مدخل‌های اصلی کتابخانه |
| `user_learning_states` | 5,161 | 2.9 MiB | مرحلهٔ یادگیری و زمان‌بندی مرور |
| `concept_categories` | 12,330 | 976 KiB | ارتباط میان مدخل‌ها و دسته‌ها |
| `audit_logs` | 1,164 | 400 KiB | سوابق اقدامات ثبت‌شده برای پیگیری |
| `user_review_sessions` | 920 | 256 KiB | اطلاعات کلی جلسات مرور |
| `refresh_tokens` | 301 | 144 KiB | توکن‌های تمدید نشست |
| `users` | 3 | 112 KiB | حساب‌های کاربری |
| `access_tokens` | 301 | 96 KiB | توکن‌های دسترسی |
| `admin_vocabulary_drafts` | 0 | 96 KiB | پیش‌نویس واژگان پیش از انتشار |
| `user_focus_concepts` | 51 | 80 KiB | مدخل‌های تمرکز کاربر |
| `categories` | 12 | 64 KiB | دسته‌های آموزشی |
| `vocabulary_revisions` | 19 | 64 KiB | نسخه‌های انتشار واژگان |
| `devices` | 9 | 64 KiB | دستگاه‌های ثبت‌شده |
| `vocabulary_obsolete_ids` | 293 | 64 KiB | شناسه‌های منسوخ واژگان |
| `subscription_admin_requests` | 1 | 48 KiB | درخواست‌های مدیریت اشتراک |
| `subscription_policies` | 1 | 32 KiB | سیاست‌ها و محدودیت‌های اشتراک |
| `rate_limits` | 17 | 32 KiB | شمارنده‌های کنترل نرخ درخواست |
| `user_achievements` | 32 | 32 KiB | دستاوردهای کاربران |
| `user_settings` | 26 | 32 KiB | تنظیمات کاربران |
| `schema_migrations` | 10 | 16 KiB | تغییرات ساختاری اجراشده |
| `admin_user_profiles` | 0 | 16 KiB | اطلاعات تکمیلی مدیران |

## ریشه‌یابی تأییدشده در کد و پایگاه‌داده

### ۱. سرور (MariaDB و PHP)

1. **رشد نامحدود جدول‌های همگام‌سازی (`sync_operations` و `sync_change_log`) — عامل اصلی (>۵۵٪ حجم و سریع‌ترین رشد):**
   - هیچ `DELETE`، سیاست نگهداری (Retention/TTL) یا فشرده‌سازی دوره‌ای در هیچ‌کجای `src/` و `database/` برای `sync_operations` (همراه با `result_json LONGTEXT`) و `sync_change_log` (همراه با `payload_json LONGTEXT` در `SyncService::appendChangeLog`) وجود ندارد.
   - در حین مرور، پاسخ به هر تک کارت در وب (`web/js/core/reviewEngine.js`) و اندروید تا **۵ عملیات جداگانه** (`review_session`، `review_session_item`، `learning_state`، `difficulty_state`، `review_history`) تولید می‌کند؛ برای نمونه، یک جلسهٔ ۲۰کارتی تا ۲۰ نسخهٔ متوالی از همان `review_session` را در لاگ ثبت می‌کند.
   - پرس‌وجوی `SyncService::pull()` برای موجودیت‌های تغییرپذیر (`learning_state`، `difficulty_state`، `review_session`، `review_session_item`، `user_setting`، `focus_concept`) از `GROUP BY entity_type, entity_id` و `MAX(seq)` استفاده می‌کند؛ یعنی نسخه‌های قدیمی‌تر هر موجودیت پس از عبور همهٔ دستگاه‌های فعال از آن نشانگر (`cursor`) عملاً دیگر خوانده نمی‌شوند، ولی برای همیشه باقی می‌مانند.
2. **نشت وضعیت‌های تمرین‌نشدهٔ بذر از نسخه‌های قدیمی اندروید (`user_difficulty_states` و `user_learning_states`):**
   - با وجود ۳ کاربر، جدول `user_difficulty_states` بیش از ۱۴٬۱۰۵ ردیف داشته است. نسخه‌های قدیمی اندروید پیش از اصلاح `AUD-23` و `SyncDao.pruneUntouchedSeedRows()` وضعیت‌های پیش‌فرض بذر را در `sync_outbox` صف می‌کردند و `SyncService::applyLearningState()` / `applyDifficultyState()` روی سرور هنوز پذیرش ردیف‌های تمرین‌نشدهٔ اولیه را مسدود نمی‌کنند؛ در نتیجه هم در جداول وضعیت و هم در هر دو جدول همگام‌سازی انباشته شده‌اند.
3. **ضریب تکثیر ستون‌های `CHAR(36) utf8mb4`، ایندکس‌های متعدد و تکه‌تکه‌شدن InnoDB:**
   - کلیدهای UUID در جداول MariaDB با نوع `CHAR(36)` روی `utf8mb4` (هر ستون تا ۱۴۴ بایت رزرو) و در کنار کلید `BIGINT id` و ۴ تا ۵ ایندکس ثانویه روی هر جدول ذخیره شده‌اند (`contents` با `canonical_key VARCHAR(512)`، `user_review_history` با ۵ ایندکس + `options_json LONGTEXT`).
   - در `SeedImportService` هنگام بازواردکردن بذر، `DELETE FROM ... WHERE source='SEED'` اجرا می‌شود و درج دوباره انجام می‌گیرد؛ در InnoDB فضای صفحات حذف‌شده داخل `.ibd` (`DATA_FREE`) باقی می‌ماند تا زمانی که `OPTIMIZE TABLE` اجرا شود.
4. **رونوشت کامل در `vocabulary_changes` و جداول پاک‌سازی‌نشدهٔ عملیاتی:**
   - `VocabularyPublisherService::publishRevision()` متن کامل JSON مفهوم را در `vocabulary_changes.payload_json` ذخیره می‌کند (در حالی که مهاجرت‌های `010`، `012` و `013` مقدار `NULL` می‌گذارند و `VocabularyQueryService::getChanges()` در لحظه از جداول اصلی می‌سازد).
   - جداول `access_tokens` (عمر ۱۵ دقیقه)، `refresh_tokens` (عمر ۳۰ روز) و `audit_logs` هیچ پاک‌سازی خودکار ندارند. همچنین `user_review_session_items` (۳۲٬۸۵۸ ردیف) و `user_review_history` (همراه با `options_json`) برای جلسات قدیمی و تکمیل‌شده بدون آرشیو یا تلخیص انباشته می‌شوند.

### ۲. اندروید (`yadin_database.db` و فضای ذخیره‌سازی برنامه ~۶۰ MB)

1. **پیش‌ساخت اجباری ۴ ردیف وضعیت برای تمام ~۱۳٬۵۷۷ مدخل (~۵۴٬۳۰۸ ردیف اضافی):**
   - هم `scripts/sync_live_seed.py` و هم `SeedImporter.kt` (در `repairMissingStatesQuickly()` و گام ۳ ایمپورت) برای **تک‌تک مدخل‌ها** دو ردیف `learning_states` (`NORMAL` و `REVERSE`) و دو ردیف `difficulty_states` (`NORMAL` و `REVERSE`) پیشاپیش می‌سازند؛ حتی برای کلماتی که کاربر هنوز ندیده است (برخلاف وب که این ردیف‌ها را تنبل و فقط هنگام اولین مرور می‌سازد).
   - `LearningStateEntity` دارای ۴ ایندکس و `DifficultyStateEntity` دارای ۳ ایندکس روی شناسه‌های متنی UUID است که در کنار ۴ ایندکس `contents`، ۵ ایندکس `concepts` و ۴ ایندکس `concept_relations`، حجم B-Tree ایندکس‌ها را به اندازهٔ یا بیش از خود داده‌ها بالا می‌برد.
2. **نبود `VACUUM` یا `auto_vacuum` در SQLite:**
   - `YadinDatabase.kt` بدون `auto_vacuum` پیکربندی شده و در هیچ‌کجای کد اندروید دستور `VACUUM` اجرا نمی‌شود.
   - هنگام هر به‌روزرسانی بذر در `SeedImporter.kt` (~۴۳ هزار ردیف `contents`، ده‌ها هزار `concept_categories` و `concept_relations`) یا حذف صف `sync_outbox` / `pruneUntouchedSeedRows`، SQLite صفحات آزادشده را در فایل `yadin_database.db` نگه می‌دارد و اندازهٔ فایل روی دیسک هرگز کوچک نمی‌شود (به‌علاوهٔ فایل‌های `-wal` و `-shm`).
3. **پشتیبان‌های اضطراری JSON (`safety_backups/`) در فضای برنامه:**
   - پیش از هر به‌روزرسانی دلتا، `RemoteSeedUpdateRepository` متد `BackupRepository.createSafetyBackup()` را صدا می‌زند و تا ۳ فایل JSON کامل (`fullBackup = true` شامل تمام ۱۳٬۵۷۷ واژه، ۴۳ هزار محتوا و ۵۴ هزار وضعیت) در `files/safety_backups/` نگه می‌دارد که اگر کل فضای دادهٔ برنامه در تنظیمات گوشی دیده شود، بخش چشمگیری (~۴۵ تا ۷۵ مگابایت علاوه بر `.db`) را توضیح می‌دهد.

### ۳. وب (`yadin_web_v1` در IndexedDB)

- کلاینت وب (`web/js/core/db.js` و `web/js/core/reviewEngine.js`) وضعیت‌های `learningStates` و `difficultyStates` را **تنبل** (فقط پس از مرور) می‌سازد و عملیات تکراری موجودیت‌های در صف (`pendingOps`) را ادغام می‌کند؛ بنابراین دچار بادکردن ردیف‌های تمرین‌نشده نمی‌شود. با این حال، ارسال فوری در حین جلسهٔ مرور هنوز چند نسخهٔ پیاپی از `review_session` به سرور می‌فرستد.

## گزینه‌های امن بهینه‌سازی و کاهش حجم (مرحله‌بندی‌شده)

> **جایگاه پیشنهادهای زیر در برنامهٔ فعلی** — جدول زیر پیشنهادهای اولیه را برای مقایسه ثبت می‌کند. ترتیب اجرا و شروط پذیرش در ممیزی پس از جدول آمده است. فشرده‌سازی از فاز A به بعد از مقایسهٔ نهایی منتقل شده است. درصدهای کاهش حجم، سطح ریسک و مهلت ۳۰روزه فرضیه‌اند. سهم اندازه‌گیری‌شدهٔ دو جدول در ۱۲ دسامبر ۵۴٫۷٪ بوده است. تأیید مسیرهای تولید داده در کد به معنی اندازه‌گیری سهم آن‌ها در حجم فعلی نیست.

> **هشدار ایمنی:** هرگز از `Empty` یا `TRUNCATE` یا `Drop` در phpMyAdmin روی `sync_operations`، `sync_change_log` یا `user_review_history` استفاده نشود؛ حذف کورکورانه پیش از بررسی `last_sync_cursor` دستگاه‌ها باعث پرش تغییرات و از دست رفتن هماهنگی یا ایجاد تعارض در دستگاه‌های آفلاین می‌شود.

| اولویت | سطح | اقدام پیشنهادی | برآورد صرفه‌جویی / ریسک |
|---|---|---|---|
| **فاز A (کم‌ریسک)** | سرور | حذف منقضی‌های `access_tokens`، `refresh_tokens`، `rate_limits` و اجرای `OPTIMIZE TABLE` پس از ایمپورت بذر | آزادسازی فضای `DATA_FREE` بدون اثر بر دادهٔ کاربر / ریسک بسیار کم |
| **فاز A (کم‌ریسک)** | سرور | فشرده‌سازی/پاک‌سازی ایمن `sync_change_log` (نگهداری فقط آخرین `seq` هر `(user_id, entity_type, entity_id)` برای عملیات قدیمی‌تر از حداقل `cursor` دستگاه‌های فعال + پنجرهٔ ۳۰روزه، با استثنای `review_history`) و TTL روی `sync_operations` و `vocabulary_changes.payload_json` | کاهش ۳۰ تا ۶۰ درصدی دیتابیس سرور / نیازمند بررسی `devices` و تست همگام‌سازی آفلاین |
| **فاز A (کم‌ریسک)** | اندروید | اجرای `PRAGMA wal_checkpoint(TRUNCATE)` و `VACUUM` پس از به‌روزرسانی بذر یا پاک‌سازی، و فشرده‌سازی فایل‌های `safety_backups/` با GZIP (`.json.gz`) یا حذف واژگان جهانی از بکاپ اضطراری | کاهش فوری حجم `.db` و فضای برنامه روی گوشی بدون تغییر اسکیمای Room |
| **فاز B (معماری)** | سرور + اندروید | مسدودکردن پذیرش `learning_state`/`difficulty_state` تمرین‌نشده روی سرور + مهاجرت اندروید به **ایجاد تنبل (Lazy)** وضعیت‌ها همانند وب (حذف ~۵۴ هزار ردیف پیش‌ساخته) | کوچک‌شدن بنیادی دیتابیس گوشی (~۵۰٪) و توقف نشت ردیف‌های خالی به سرور / نیازمند بازبینی کوئری‌های DAO در اندروید |
| **فاز B (معماری)** | سرور + کلاینت | ادغام/کاهش دفعات `push` حین جلسهٔ مرور (عدم ارسال ۲۰ نسخهٔ میانی `review_session`) و سبک‌کردن یا پاک‌سازی `optionsJson` در تاریخچهٔ قدیمی | توقف رشد تصاعدی `sync_operations` و `user_review_history` |

> **اجرای اصلاح ریشه‌ای (۱۵ دسامبر ۲۰۲۶):** به‌جای اکتفا به مهلت ۳۰روزه، معماری همگام‌سازی در سرور، وب و مرجع اندروید بازطراحی شد: (۱) `sync_change_log` برای موجودیت‌های تغییرپذیر با کمک ایندکس مهاجرت `014` صرفاً آخرین تصویر (`MAX(seq)`) را نگه می‌دارد؛ (۲) `sync_operations` به یک کش ۴۸ساعتهٔ خودپاک‌شونده با `result_json = NULL` در حالت `applied` تبدیل شد؛ (۳) ذخیره و همگام‌سازی `review_session_item` برای جلسات `COMPLETED`/`ABANDONED` در سرور، وب و مرجع اندروید حذف شد؛ و (۴) `DatabaseMaintenanceService::optimizeStorage()` پاک‌سازی فوری موارد تاریخی بالا به همراه حذف وضعیت‌های دست‌نخوردهٔ پیش‌فرض و `OPTIMIZE TABLE` را اجرا می‌کند. جزئیات کامل در [`docs/DATABASE_OPTIMIZATION_PLAN.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-database-optimization-plan) آمده است.

### ممیزی ضرورت ذخیره‌سازی در ۱۴ دسامبر ۲۰۲۶

**دامنه و اعتبار شواهد** — این بررسی از روی ساختار و مسیرهای خواندن و نوشتن در main انجام شد. تصمیم‌ها پیشنهادند و مجوز حذف داده نیستند. اندازه‌های جدول بالا مربوط به ۱۲ دسامبر است. مقادیر گزارش‌شدهٔ ۳۰۰ مگابایت سرور، ۶۰ مگابایت گوشی و ۱۰ مگابایت نسخهٔ قدیمی هنوز با واحد و محدودهٔ یکسان اندازه‌گیری نشده‌اند. فایل SQLite گوشی، اندازهٔ مجزای ایندکس‌ها و آمار زندهٔ سرور در دسترس نبود. هیچ صرفه‌جویی قطعی یا هدف حجمی از این اعداد استنتاج نمی‌شود. فشرده‌سازی تا پایان مقایسهٔ مستقل بهینه‌سازی‌ها خارج از برنامهٔ اجراست.

#### چه چیزی را برای چه کاری نگه داریم؟

| مسیر تولید و مصرف | تصمیم پیشنهادی و شرط تغییر |
|---|---|
| ورود و انتشار محتوا ← کتابخانه، جست‌وجو، طراحی سؤال | متن اصلی، زبان، ترتیب ترجمه، یادداشت و مفهوم حفظ شوند. canonicalKey کلید جست‌وجوست. برخورد دو کلید مجوز ادغام معنا نیست. در [مدل اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ContentEntity.kt) هر متن به یک مفهوم وابسته است. |
| ترجمه و روابط ← نمایش مستقیم و معکوس | برای «قشنگ» و پنج معادل اسپانیایی ابتدا نمایش معکوس را با جست‌وجوی پیوندهای موجود بسازید. یک عنوان و چند پاسخ معتبر نمایش داده شود. پاسخ معتبر دیگر نباید گزینهٔ غلط باشد. سابقهٔ تسلط هر مفهوم و جهت مستقل بماند. یکسانی ترجمه فقط شاهد احتمالی ترادف است. |
| ویرایش متن مشترک ← همهٔ پیوندها | در نمونهٔ آزمایشی، متن دقیق را در محدودهٔ زبان و مالک مشترک کنید و معنی، ترتیب، یادداشت و بافت را روی پیوند نگه دارید. ویرایش یک ترجمه باید فقط همان پیوند را عوض کند مگر اصلاح سراسری صریح باشد. هزینهٔ متن تکراری را با مجموع جدول متن، کلید عددی، پیوندها و ایندکس‌ها مقایسه کنید. دادهٔ شخصی بین حساب‌ها مشترک نشود. |
| concept_relations ← مرور و کتابخانه | ارجاع به مفهوم از قبل وجود دارد. فقط برای روابط متقارن، زوج معکوس را با مالک، نوع، اعتبار، یادداشت، منبع و وضعیت حذف یکسان شناسایی کنید. رابطهٔ جهت‌دار مانند صورت صرف‌شده و مصدر مستقل است. شناسه‌های عمومی برای انتقال و حذف آفلاین ممکن است حتی بدون کلید محلی لازم باشند. |
| [ورود و ترمیم اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/data/repository/SeedImporter.kt) ← [انتخاب کارت](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/LearningDao.kt) | دو جهت × دو نوع وضعیت برای ۱۳٬۵۷۷ مفهوم معادل ۵۴٬۳۰۸ جایگاه است. شمار واقعی ردیف‌های دست‌نخورده مشخص نیست. repairMissingStatesQuickly و ورود عادی هر دو وضعیت مفقود را می‌سازند. برخی پرس‌وجوها از learning_states شروع می‌شوند یا INNER JOIN دارند. پیش از ایجاد تدریجی باید انتخاب کارت از مفهوم فعال آغاز و وضعیت غایب با پیش‌فرض معتبر جایگزین شود. |
| پاسخ ← زمان‌بندی و دشواری | مرحله، روز سررسید، آخرین مرور، شمارنده‌های متوالی، سابقهٔ دشواری و مقادیر SM2 و FSRS را حفظ کنید. برای تشخیص وضعیت اولیه، دشواری پایه، سابقهٔ پاسخ، انتقال مفهوم، تغییر دستی، نسخه و حذف را بررسی کنید. صفر بودن شمارنده‌ها کافی نیست. تنظیم مجدد عمدی کاربر نباید در سرور رد شود. |
| ساخت جلسه ← ادامهٔ تمرین و هماهنگی دستگاه‌ها | ترتیب، جهت، موقعیت و وضعیت آیتم در جلسهٔ فعال لازم‌اند. برای جلسهٔ بسته فقط پس از بررسی گزارش جلسه، روابط خارجی، صف ارسال و بازگشت دستگاه قدیمی، تجمیع آیتم‌ها بررسی شود. |
| [ثبت پاسخ اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt) ← [آمار، سهمیه و تشخیص تکرار](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/ReviewSessionDao.kt) | یک شمارنده و تاریخ آخر، روزهای متمایز، آمار ۹۰روزه، سهمیهٔ یکتای روزانه و تشخیص تلاش تکراری را بازسازی نمی‌کنند. فعلاً شناسهٔ تلاش، کاربر، مفهوم، جهت، جلسه، زمان و روز محلی، نتیجه، نوع تمرین، روز سهمیه و سطح اشتراک حفظ شوند. تجمیع روزانه فقط پس از تطبیق شمارش یکتا و پاسخ‌های دیررس مجاز است. |
| [آزمون وب](../web/js/core/reviewEngine.js) ← [سرور](../src/Services/SyncService.php) ← [بازگردانی وب](../web/js/core/sync.js) و [پشتیبان اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/data/repository/BackupRepository.kt) | وب متن گزینه‌ها را در options می‌نویسد. سرور options یا optionsJson را به options_json می‌برد و در تغییرات هم برمی‌گرداند. اندروید optionsJson را در خروجی و بازیابی پشتیبان می‌پذیرد. نمایش سؤال جاری به ترتیب گزینه‌ها نیاز دارد. مصرف آموزشی دائمی متن چهار گزینه در مسیرهای بررسی‌شده احراز نشد. بررسی نمایش نتیجه، بازپخش، صادرات و سازگاری نسخه‌ها پیش‌شرط توقف ثبت جدید است. selectedIndex و correctIndex بدون ترتیب گزینه‌ها قابل تفسیر نیستند. حذف سوابق قدیمی جداگانه بررسی شود. |
| [صف اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/data/sync/SyncOutboxRecorder.kt) و pendingOps وب ← push | صف تا تأیید سرور حفظ شود. اندروید تغییرات ارسال‌نشدهٔ بعضی موجودیت‌ها را جایگزین می‌کند. تاریخچهٔ تلاش مستقل است. پنج مسیر ثبت در هر پاسخ به معنی پنج ارسال قطعی نیست. خطای آخر و دفعات تلاش برای بازیابی صف مفیدند. |
| sync_operations ← پاسخ به ارسال تکراری | نتیجهٔ موفق شامل اطلاعات تأیید است و لزوماً رونوشت کامل محتوا نیست. حذف بر مبنای cursor دریافت کافی نیست. پیش از محدودسازی، ارسال مجدد پس از قطع اتصال و گم شدن پاسخ باید همان نتیجه را بدون اعمال دوباره تولید کند. |
| sync_change_log ← pull | MAX(seq) برای هر موجودیت به آخرین تصویر کامل وابسته است. تفاضل فیلدی پیشنهاد نمی‌شود. تنها نسخه‌های میانی قابل جایگزینی بررسی شوند. آخرین تصویر، حذف‌ها، ترتیب صفحه‌بندی و بازیابی کامل برای دستگاه قدیمی حفظ شوند. بازهٔ ثابت ۳۰روزه به‌تنهایی معیار ایمنی نیست. |
| [انتشار](../src/Services/VocabularyPublisherService.php) ← به‌روزرسانی کلاینت قدیمی | پیش‌نویس تا تعیین تکلیف، شمارهٔ نسخه و نگاشت شناسهٔ منسوخ حفظ شوند. payload_json می‌تواند خالی باشد اما توان بازسازی محتوای همان نسخه پس از ویرایش یا حذف بعدی باید اثبات شود. |
| پشتیبان اضطراری ← بازیابی پس از خطا | حداکثر سه فایل کامل JSON خارج از SQLite نگهداری می‌شود. اندازه جداگانه ثبت شود. یکسانی نسخهٔ عمومی به‌تنهایی دلیل یکسانی پیشرفت نیست. کاهش نسخه‌ها یا حذف محتوای عمومی به آزمون بازیابی آفلاین وابسته است. |

#### سیاست سایر داده‌ها

- users، devices، user_settings، user_achievements و user_focus_concepts برای مالکیت، تنظیمات، دستاورد و تمرکز شخصی حفظ شوند. تغییرات حساب، تنظیمات و لغو دستگاه در بازیابی و تعویض کاربر آزموده شوند.
- subscription_policies و subscription_admin_requests برای اعمال سیاست و جلوگیری از تکرار درخواست مدیریتی لازم‌اند. دورهٔ نگهداری پاسخ مدیریتی پس از تعیین بازهٔ تکرار بررسی شود. داده‌های اختیاری admin_user_profiles فقط مطابق نیاز مدیریت و با دسترسی محدود نگهداری شوند.
- access_tokens، refresh_tokens و rate_limits موقت‌اند. انقضا، زنجیرهٔ تعویض و ابطال، وابستگی کلیدها و پایان مسدودی باید پیش از پاک‌سازی بررسی شوند. audit_logs فقط به اندازهٔ نیاز پیگیری رخداد نگهداری شود. اطلاعات شخصی و محتوای خام در گزارش اندازه‌گیری درج نشود. schema_migrations و checksum برای صحت ارتقا حفظ شوند.
- [IndexedDB وب](../web/js/core/db.js) شامل meta، globalCategories و globalConcepts و ۱۲ مخزن شخصی است. personalCategories، personalConcepts، personalRelations، focusConcepts، learningStates، difficultyStates، reviewSessions، reviewSessionItems، reviewHistory، achievements، settings و pendingOps با scopedKey و byUser تفکیک می‌شوند. دادهٔ عمومی برای آفلاین لازم است. پیش از بازسازی کش، صف ارسال، دادهٔ محلی منتشرنشده و جداسازی حساب‌ها بررسی شوند. اندازهٔ JSON یک تخمین محتوایی است و معادل فضای دیسک مرورگر نیست.

#### فهرست ستون‌های بررسی‌شده

مبنای فهرست، تعاریف CREATE و ADD COLUMN در مهاجرت‌های 001 تا 006 و 009 و 011 و فیلدهای ۱۵ مدل Room است. این فهرست جای تطبیق با ساختار نصب‌شده و ردیابی همهٔ مصرف‌کنندگان هر ستون را نمی‌گیرد. فیلدهای بدون پیشنهاد صریح حفظ شوند.

<details>
<summary>سرور، ۲۹ جدول</summary>

| جدول | ستون‌ها |
|---|---|
| `access_tokens` | id, user_id, device_id, refresh_token_id, token_hash, expires_at, revoked_at, created_at |
| `admin_user_profiles` | user_id, first_name, last_name, phone_e164, birth_date, country_code, private_note, created_at, updated_at |
| `admin_vocabulary_drafts` | id, concept_public_id, operation, payload_json, summary_es, summary_fa, updated_by, created_at, updated_at |
| `audit_logs` | id, actor_user_id, device_id, event_type, target_type, target_id, ip_address, details_json, created_at |
| `categories` | id, slug, name, created_at, public_id, owner_user_id, sort_order, is_default, updated_at |
| `concept_categories` | concept_id, category_id |
| `concept_relations` | id, public_id, owner_user_id, owner_scope_key, source_concept_id, source_concept_public_id, target_concept_id, target_concept_public_id, relation_type, is_bidirectional, confidence, source, note, version, client_updated_at, deleted_at, created_at, updated_at |
| `concepts` | id, public_id, owner_user_id, status, created_at, updated_at, grammar_role, is_negative, entry_type, primary_category_id, default_difficulty, active, version, client_created_at, client_updated_at, deleted_at |
| `contents` | id, concept_id, language_code, content_type, content_text, created_at, updated_at, public_id, canonical_key, note, translation_index |
| `devices` | id, user_id, device_uuid, device_name, platform, last_seen_at, revoked_at, created_at, last_synced_revision, last_sync_at |
| `rate_limits` | rate_key, attempts, window_started_at, blocked_until, updated_at |
| `refresh_tokens` | id, user_id, device_id, token_hash, expires_at, revoked_at, created_at, family_id, rotated_from_id, replaced_by_id, used_at |
| `schema_migrations` | version, checksum, applied_at |
| `subscription_admin_requests` | id, target_user_id, request_id, request_hash, response_json, created_at |
| `subscription_policies` | id, policy_version, enforcement_enabled, daily_free_cap, previous_daily_free_cap, daily_cap_effective_from_day, max_free_stage, trial_days, expiring_soon_hours, offline_lease_days, updated_by, updated_at |
| `sync_change_log` | seq, user_id, entity_type, entity_id, operation, payload_json, version, created_at |
| `sync_operations` | id, user_id, device_id, operation_id, entity_type, entity_id, operation, status, result_json, created_at |
| `user_achievements` | id, user_id, achievement_id, unlocked_at, progress, version, updated_at |
| `user_difficulty_states` | id, public_id, user_id, concept_id, concept_public_id, direction, current_difficulty, consecutive_correct, consecutive_wrong, has_reached_very_hard, version, client_updated_at, deleted_at, created_at, updated_at |
| `user_focus_concepts` | id, public_id, user_id, concept_id, concept_public_id, priority, note, version, client_updated_at, deleted_at, created_at, updated_at |
| `user_learning_states` | id, public_id, user_id, concept_id, concept_public_id, direction, stage, next_review_day, last_reviewed_day, sm2_repetitions, sm2_easiness_factor, sm2_interval_days, fsrs_stability, fsrs_difficulty, fsrs_reps, fsrs_lapses, fsrs_state, version, client_created_at, client_updated_at, deleted_at, created_at, updated_at |
| `user_review_history` | id, public_id, user_id, session_id, session_public_id, review_attempt_id, concept_id, concept_public_id, direction, reviewed_at, reviewed_day, is_correct, review_type, mode, attempt_mode, stage_before, quiz_level, options_json, selected_index, correct_index, created_at, quota_day, entitlement_tier |
| `user_review_session_items` | id, public_id, user_id, session_id, session_public_id, position, concept_id, concept_public_id, direction, state, version, created_at, updated_at |
| `user_review_sessions` | id, public_id, user_id, started_at, ended_at, review_type, mode, direction, quiz_level, status, current_position, total_items, version, deleted_at, created_at, updated_at |
| `user_settings` | user_id, setting_key, value_json, updated_at, version |
| `users` | id, email, password_hash, display_name, role, status, created_at, updated_at, subscription_plan, subscription_started_at, subscription_expires_at, subscription_paused_at, subscription_paused_remaining_seconds, subscription_note, subscription_version, time_zone, admin_profile_version, public_id, username, last_login_at, google_sub |
| `vocabulary_changes` | id, revision_id, concept_id, operation, concept_public_id, payload_json, created_at |
| `vocabulary_obsolete_ids` | public_id, merged_into_public_id, revision_number, created_at |
| `vocabulary_revisions` | id, revision_number, published_at, created_by, seed_version, concept_count, snapshot_sha256, snapshot_size_bytes, changelog_fa, changelog_en |

</details>

<details>
<summary>اندروید، ۱۵ مدل</summary>

| مدل | فیلدها |
|---|---|
| [ConceptEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ConceptEntity.kt) | id, entryType, categoryId, active, createdAt, updatedAt, grammarRole, isNegative, scope |
| [ContentEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ContentEntity.kt) | id, conceptId, languageCode, text, canonicalKey, note, translationIndex |
| [CategoryEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/CategoryEntity.kt) | id, name, sortOrder, isDefault |
| [ConceptCategoryEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ConceptCategoryEntity.kt) | conceptId, categoryId |
| [LearningStateEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/LearningStateEntity.kt) | id, conceptId, direction, stage, nextReviewDay, lastReviewedDay, createdAt, updatedAt, sm2Repetitions, sm2EasinessFactor, sm2IntervalDays, fsrsStability, fsrsDifficulty, fsrsReps, fsrsLapses, fsrsState |
| [DifficultyStateEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/DifficultyStateEntity.kt) | id, conceptId, direction, current, consecutiveCorrect, consecutiveWrong, hasReachedVeryHard, updatedAt |
| [ReviewSessionEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ReviewSessionEntity.kt) | id, startedAt, endedAt, reviewType, mode, direction, quizLevel, status, currentPosition, totalItems |
| [ReviewSessionItemEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ReviewSessionItemEntity.kt) | id, sessionId, position, conceptId, direction, state |
| [ReviewHistoryEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ReviewHistoryEntity.kt) | id, sessionId, reviewAttemptId, conceptId, direction, reviewedAt, reviewedDay, isCorrect, reviewType, mode, stageBefore, quizLevel, optionsJson, selectedIndex, correctIndex, quotaDay, entitlementTier |
| [SettingEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/SettingEntity.kt) | key, value |
| [AchievementEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/AchievementEntity.kt) | id, unlockedAt, progress |
| [SyncOutboxEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/SyncOutboxEntity.kt) | id, operationId, entityType, entityId, operation, payloadJson, createdAt, retryCount, lastError |
| [SyncMetadataEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/SyncMetadataEntity.kt) | key, value |
| [ConceptRelationEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/ConceptRelationEntity.kt) | id, sourceConceptId, targetConceptId, relationType, isBidirectional, confidence, source, note, createdAt, updatedAt |
| [FocusConceptEntity](../android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/FocusConceptEntity.kt) | conceptId, isFocused, priority, note, createdAt, updatedAt |

</details>

#### معیار تصمیم و ترتیب آزمون

1. در یک نسخه و مجموعهٔ ثابت، اندازهٔ داده، ایندکس و فضای آزاد سرور را جدا ثبت کنید. طول واقعی JSON را برای عملیات موفق، ردشده، تغییرات هر نوع موجودیت و گزینه‌های غیرتهی جدا بسنجید. سهم دو جدول همگام‌سازی در مبنای قدیمی ۹۵٫۳ MiB است. کل تاریخچه ۱۰٫۸ MiB بوده و فقط بخشی از آن گزینه‌هاست. ابزار فقط‌خواندنی `GET /api/v1/admin/diagnostics/storage` (در تب «محتوا و انتشار» ← «نگهداری و گزارش حجم پایگاه داده» پنل مدیریت وب، پیاده‌سازی‌شده در [`StorageDiagnosticsService`](../src/Services/StorageDiagnosticsService.php)) این اندازه‌گیری را بدون دسترسی به دادهٔ شخصی و بدون تغییر دیتابیس در یک کلیک و با دکمهٔ کپی JSON در دسترس قرار می‌دهد.
2. در اندروید نصب تازه و ارتقا را جدا بسنجید. اسکرین‌شات تنظیمات گوشی برای نسخهٔ ۲٫۹ مقدار **App `26.28 MB`، Data `264 MB`، Cache `614 KB` و جمع `291 MB`** را نشان می‌دهد که در بخش `Data` ترکیبی از فایل‌های SQLite (`yadin_database.db`، `-wal`، `-shm`، صفحات آزاد) و فایل‌های JSON پشتیبان اضطراری (`files/safety_backups/` تا ۳ نسخهٔ کامل و `files/backups/`) قرار دارد؛ اندازهٔ db، WAL، SHM و پوشهٔ بکاپ، page_count، page_size، freelist_count و در صورت دسترسی dbstat باید جداگانه ثبت شود. ایندکس‌های تکی conceptId در دو جدول وضعیت، languageCode در contents و sourceConceptId در روابط تنها نامزد بررسی‌اند. برنامهٔ اجرای کوئری و زمان واقعی قبل و بعد لازم است.
3. به ترتیب یک تغییر در هر آزمایش انجام دهید. ابتدا کاهش ثبت غیرضروری، سپس وضعیت‌های پیش‌فرض، ارجاعات و ایندکس‌ها و در آخر سیاست نگهداری. با تعداد یکسان فلش‌کارت و آزمون در هر دو جهت، رشد پس از ۱۰۰۰ پاسخ، حجم انتقال، سرعت جست‌وجو، شروع مرور و بازیابی را مقایسه کنید. اثر بازپس‌گیری فضای آزاد را جدا گزارش کنید.
4. شرط پذیرش، تطابق صف و شمارندهٔ هر ۲۰ مرحله، سررسید و دشواری، استمرار، دستاورد، سهمیه، آمار، پاسخ‌های معتبر معکوس، پشتیبان و همگام‌سازی دو دستگاه پس از قطع و وصل است. هیچ عملیات حذف، تغییر ساختار یا فشرده‌سازی در این ممیزی اجرا نشده است.

## نگهداری مخزن

**تاریخ بازبینی و بایگانی مرحلهٔ اول و دوم:** ۱۴ دسامبر ۲۰۲۶

## جمع‌بندی

برای جلوگیری از حذف شتاب‌زده و امکان بازگشت سریع، فایل‌های کم‌کاربرد، یک‌بارمصرف یا ادغام‌شده در دو مرحله به پوشهٔ [`archive/`](../archive/) (با حفظ ساختار زیرپوشه‌ها) منتقل شدند تا پس از یکی دو انتشار بدون خطا، دربارهٔ حذف نهایی آن‌ها تصمیم‌گیری شود. پوشهٔ `archive/` در `.htaccess` در برابر دسترسی مستقیم وب مسدود است و در گردش‌کار انتشار `.github/workflows/deploy.yml` نیز کپی نمی‌شود.

- همهٔ آزمون‌های [`related-display.mjs`](../archive/tests/related-display.mjs) به [`tests/domain-algorithms.test.mjs`](../tests/domain-algorithms.test.mjs) منتقل و در چرخهٔ CI فعال شدند.
- آزمون مهاجرت‌های رابطه روی MariaDB (`tests/review138-maria.php` و `tests/review138-fixture.sql`) از گردش‌کار جداگانهٔ `review138.yml` به کار `validate-mariadb` در [گردش‌کار انتشار اصلی](../.github/workflows/deploy.yml) منتقل شد و اکنون پیش‌نیاز اجرای `deploy` است.
- پوشهٔ `public-site/` به دلیل استقرار مستقیم صفحات معرفی روی cPanel و نبود نیاز به نگهداری در این مخزن، به‌طور کامل به `archive/public-site/` منتقل شد.

## فهرست فایل‌های منتقل‌شده به `archive/`

### فاز ۱

| مسیر بایگانی‌شده | وضعیت پیشین و دلیل انتقال |
|---|---|
| [`archive/scripts/enrich_seed_relations.mjs`](../archive/scripts/enrich_seed_relations.mjs) | اسکریپت قدیمی غنی‌سازی بذر ثابت؛ ساخت اندروید اکنون از [`sync_live_seed.py`](../scripts/sync_live_seed.py) و سرور زنده استفاده می‌کند. |
| [`archive/scripts/verify_review136.py`](../archive/scripts/verify_review136.py) و [`archive/tests/test_review136.py`](../archive/tests/test_review136.py) | ابزار و آزمون اختصاصی انتشار ۱۳۷ که اعمال آن در سرور نهایی و تأیید شده است. |
| [`archive/docs/review136/corrections.csv`](../archive/docs/review136/corrections.csv) | سابقهٔ ۸ اصلاح اعمال‌شده در مهاجرت ۰۱۰ (پیوندهای گزارش به مسیر جدید به‌روزرسانی شدند). |
| [`archive/tests/review138.cjs`](../archive/tests/review138.cjs) | آزمون محلی موقت بستهٔ ۰۱۲؛ نسخهٔ واقعی آن در `tests/review138-maria.php` و کار `validate-mariadb` در `deploy.yml` پوشش دارد. |
| [`archive/tests/related-display.mjs`](../archive/tests/related-display.mjs) | اسکریپت موقت نمایش روابط؛ تمام سناریوهای آن به `tests/domain-algorithms.test.mjs` ادغام شد. |
| [`archive/docs/learning-priority/confusable-candidates.csv`](../archive/docs/learning-priority/confusable-candidates.csv) و [`archive/docs/learning-priority/confusable-reference.csv`](../archive/docs/learning-priority/confusable-reference.csv) | جدول‌های میانی تولیدشده در بررسی‌های ۱۳۵ و ۱۳۶ که پس از بایگانی نیز از لینک‌های گزارش در دسترس‌اند. |

### فاز ۲

| مسیر بایگانی‌شده | وضعیت پیشین و دلیل انتقال |
|---|---|
| [`archive/.github/workflows/ftp-host-check.yml`](../archive/.github/workflows/ftp-host-check.yml) | گردش‌کار تشخیصی موقت برای بررسی اتصال FTPS که در جریان عادی انتشار کاربرد ندارد. |
| [`archive/.github/workflows/review138.yml`](../archive/.github/workflows/review138.yml) | گردش‌کار جداگانهٔ بررسی MariaDB؛ اجرای `tests/review138-maria.php` در کار `validate-mariadb` از `deploy.yml` ادغام شد. |
| [`archive/docs/learning-priority/unmatched.csv`](../archive/docs/learning-priority/unmatched.csv) | گزارش خروجی ۴ مورد بدون تطبیق مرحله‌بندی ۱۳۵؛ پیوند گزارش به مسیر آرشیو به‌روزرسانی شد. |
| [`archive/docs/review136/`](../archive/docs/review136/) (`flags.csv`، `gaps.csv`، `isolated.csv`، `screen.csv`) | خروجی‌های تحلیلی و غربالگری مقطع نسخهٔ ۱۳۶ که لینک‌های مستند به مسیر جدید منتقل شدند. |
| [`archive/public-site/`](../archive/public-site/) (`index.html`، `robots.txt`، `sitemap.xml`، `yadin-learn.css` و ۳ صفحهٔ سئو) | فایل‌های ایستا قدیمی که مستقیماً روی cPanel قرار دارند و دیگر در این مخزن تغییر داده نمی‌شوند. |

## فایل‌های فعال یا نگهداری‌شده برای توسعهٔ آینده (حذف‌نشده)

- انتشار اصلی: `index.php`، `.htaccess`، `bootstrap/`، `database/`، `src/`، `web/`، `downloads/` و اسکریپت‌های `scripts/export_android_notes.py`، `scripts/sync_live_seed.py` و `scripts/android_startup.sh`. [گردش‌کار انتشار](../.github/workflows/deploy.yml) · [گردش‌کار اندروید](../.github/workflows/android.yml)
- توسعه و پایش بانک کلمات: `scripts/classify_20_stages.py`، `scripts/rebuild_priority_snapshot.py`، `scripts/confusables.py`، `scripts/audit-relations.mjs`، آزمون‌های `tests/test_classification.py` و `tests/test_confusables.py`، و جدول‌های مرجع `docs/learning-priority/priority-matches-20-stages.csv` و `priority-matches-512.csv`.
- آزمون پایگاه داده MariaDB و پیوست‌های تصویر: `tests/review138-fixture.sql` و `tests/review138-maria.php` (اجراشده در کار `validate-mariadb` در `deploy.yml`) و `docs/screenshots/*` (استفاده‌شده در `README.md`).

## بازگردانی یا پاک‌سازی نهایی

1. برای بازگردانی هر فایل از بایگانی، کافی است آن را از `archive/<path>` به `<path>` برگردانید (تنظیم مسیر نسبی موقت در فایل‌های پایتون و جاوااسکریپت بایگانی‌شده در نظر گرفته شده است).
2. پس از ۱ تا ۲ انتشار پایدار روی وب، سرور و اندروید، می‌توان پوشهٔ `archive/` را در یک کامیت مستقل حذف کرد.

[فهرست فصل‌ها](#toc)

<a id="s18"></a>

# 18. ساخت، آزمون و انتشار

## 📋 گام‌های روال انتشاراتی (Step-by-Step Release Workflow)

### ۱. آزمون و آماده‌سازی داده

از ریشهٔ مخزن با Python 3، JDK 17 و Android SDK 34 اجرا کنید. دریافت بانک منتشرشده به اتصال اینترنت نیاز دارد.

```bash
python3 scripts/sync_live_seed.py
cd android-reference
./gradlew testDebugUnitTest --no-daemon
./gradlew assembleDebug
```

- [اسکریپت دریافت داده](../scripts/sync_live_seed.py) بستهٔ اولیه را از سرور می‌سازد. اگر بستهٔ محلی موجود است، برای دریافت مجدد از `./gradlew assembleDebug -PrefreshLiveSeed=true` استفاده کنید. فایل‌های تولیدشده را در Git ثبت نکنید.
- برای آزمون محلی ماژول از ریشه، در صورت نصب Gradle، دستور `gradle -p android-reference :app:testDebugUnitTest --no-daemon` را اجرا کنید.
- چیدمان Compose، اسکرول، نصب روی نسخهٔ قبلی و حفظ پیشرفت را بررسی کنید.

### ۲. نسخه و امضا

- [نام نسخه](../android-reference/version-name.txt) با قالب دو عدد جداشده با نقطه و [کد ساخت افزایشی](../android-reference/version-code.txt) (شروع بازنشانی امن از `1000`) در [Gradle](../android-reference/app/build.gradle.kts) خوانده می‌شوند. [گردش کار اندروید](../.github/workflows/android.yml) دیگر به `GITHUB_RUN_NUMBER` وابسته نیست و پیش از بیلد، همگامی و کاهش‌نیافتن `versionCode` (نسبت به کامیت پایه و پاسخ زنده `GET /api/v1/app/version`) را کنترل می‌کند. شمارهٔ بازبینی بانک مستقل است.
- شناسهٔ نصب `com.manidigit.yadin` و حداقل سطح API برابر ۲۶ است. برای نصب روی نسخهٔ قبلی، شناسه و گواهی امضا را با نسخهٔ منتشرشده تطبیق دهید.
- گردش کار کلید را از راز `ANDROID_DEBUG_KEYSTORE_BASE64` بازیابی، با `keytool` اثر انگشت `SHA-256` آن را ثبت و پس از ساخت، فایل APK نهایی را با `aapt2` (تطبیق بسته، `versionCode` و `versionName`) و `apksigner` (تطبیق امضا با کلید اصلی) بررسی می‌کند. کلید یا متن Base64 آن را وارد مخزن نکنید.
- خروجی ساخت از ریشه در `android-reference/app/build/outputs/apk/debug/app-debug.apk` است. پس از انتشار فایل `Yadin.apk`، نام نسخه، کد ساخت، حجم و SHA-256 را با پاسخ `GET /api/v1/app/version` مقایسه کنید.

### ۳. مستندات

- [معرفی مشترک پروژه](../README.md) و همین سند را برای قابلیت‌های تغییرکرده بررسی کنید. نام و توضیحات برنامه را در منابع متنی و فراداده تطبیق دهید.
- تغییرات، اصلاحات و مستندات را با تاریخ در [تاریخچهٔ مشترک](../CHANGELOG.md) ثبت کنید. برای توضیحات فارسی و انگلیسی APK از قالب [راهنمای API](#s18) با کد و نام واقعی نسخه استفاده کنید.

## فایل‌های تولیدی اندروید


- `android-reference/app/src/main/assets/seed/vocabulary_seed.json`
- `android-reference/app/src/main/assets/seed/seed_meta.json`
- `android-reference/seed/vocabulary_seed.json.gz`
- `android-reference/seed/seed_manifest.json`


## استقرار API و بانک داده

برای نصب جدید یا ارتقا، نام آخرین مهاجرت را از پوشهٔ [مهاجرت‌ها](../database/migrations/) و وضعیت اعمال آن را از سرور بگیرید. بخش تنظیم گوگل صرفاً پیش‌نیاز همان قابلیت است.

## 3. Database Migrations (cPanel / phpMyAdmin — No SSH)

Migrations are **forward-only** and **non-destructive**:
1. `database/migrations/001_initial_schema.sql` — Baseline schema (never edited).
2. `database/migrations/002_android_compatibility_and_security.sql` — Adds `schema_migrations`, `users.public_id`/`username`, `access_tokens`, token family rotation columns, `rate_limits`, `audit_logs`, Android `categories`/`concepts`/`contents` fields, removes single-translation uniqueness on `contents`, fixes `concepts.owner_user_id` to `ON DELETE CASCADE`, fixes `vocabulary_changes.concept_id` to `ON DELETE SET NULL`, and adds `vocabulary_obsolete_ids`.
3. `database/migrations/003_personal_learning_and_sync.sql` — Creates `user_learning_states`, `user_difficulty_states`, `user_review_sessions`, `user_review_session_items`, `user_review_history`, `user_achievements`, `sync_operations`, and `sync_change_log`.
4. `database/migrations/004_admin_vocabulary_drafts.sql` — Additive table `admin_vocabulary_drafts` for server-side staged global vocabulary edits, additions, and archives prior to manual batch publication (also auto-created safely on first admin draft access via `MigrationRunner` on zero-SSH cPanel deployments).
5. `database/migrations/005_concept_relations_and_focus_pool.sql` — Adds `concepts.grammar_role` and `concepts.is_negative` (+ index `idx_concepts_grammar_role`), creates `concept_relations` (supporting both global `owner_user_id IS NULL` seed/admin edges and private per-user edges via generated `owner_scope_key`), and creates `user_focus_concepts` for per-user Priority / Focus Word Pool tracking.
6. 006–010 — اشتراک و سیاست اجرای آن، روابط اشتباه‌برانگیز، نمایهٔ مدیریت و بازبینی روابط.\n7. `database/migrations/011_google_auth.sql` — Makes `users.password_hash` nullable (`VARCHAR(255) NULL`) for passwordless Google users and adds `users.google_sub VARCHAR(64) NULL` with `UNIQUE KEY uq_users_google_sub (google_sub)`.

8. 012–013 — بازبینی روابط و متن توضیحات نسخه‌های ۱۳۹ و ۱۴۰.
9. `database/migrations/014_sync_storage_optimization.sql` — Adds composite index `idx_sync_change_log_user_entity (user_id, entity_type, entity_id)` so mutable entity change logs replace prior snapshots in O(1) without accumulating intermediate versions.

### Production Migration Procedure (Manual, Admin Panel, or Safe Backup)
1. **Full Backup First:** In cPanel -> **phpMyAdmin**, select the production database -> **Export** -> SQL (include structure & data) and save the `.sql.gz` backup offline before changing anything.
2. **Apply via Web Admin Panel (Recommended for incremental releases such as `011`):** Sign in to the Web Admin Panel; pending migrations are detected automatically via `/api/v1/admin/setup/status` (`migrationsReady: false`) and can be applied cleanly with the database update button without phpMyAdmin or SSH.
3. در phpMyAdmin، پس از تهیهٔ پشتیبان فقط مهاجرت‌های اعمال‌نشده را به ترتیب از روی فهرست ثبت مهاجرت‌ها اجرا و نتیجه را کنترل کنید.
4. **Verify Live Health:** Confirm `GET https://yadin.manico.es/yadin/api/v1/health` and `GET https://yadin.manico.es/yadin/api/v1/ready` return HTTP `200`.

### Google Sign-In Setup Guide (Backend + Web + Android)
Yadin verifies Google OIDC ID tokens directly on the PHP backend (`src/Services/GoogleIdTokenVerifier.php`) using Google's public JWKS keys (no Firebase required). To activate Google Sign-In in production:

1. **Google Cloud Console — OAuth Consent Screen:**
   - Open [Google Cloud Console](https://console.cloud.google.com/) -> **APIs & Services** -> **OAuth consent screen**.
   - Choose **External**, fill in App name (`یادین` / `Yadin`) and support email, keep scopes minimal (`email`, `profile`, `openid`), and publish the consent screen to **Production** so any Gmail user can sign up freely without test-user limits.
2. **Create Web Application OAuth Client ID (Shared Server Audience):**
   - Go to **Credentials** -> **Create Credentials** -> **OAuth client ID** -> **Web application**.
   - Under **Authorized JavaScript origins**, add `https://yadin.manico.es` (and `http://localhost` if testing locally). Leave Authorized redirect URIs empty (Yadin uses Google Identity Services token callback & Credential Manager).
   - Copy the generated Client ID (`*.apps.googleusercontent.com`). This is your **`GOOGLE_WEB_CLIENT_ID`**.
3. **Create Android OAuth Client ID (Same Google Cloud Project):**
   - Go to **Credentials** -> **Create Credentials** -> **OAuth client ID** -> **Android**.
   - Package name: `com.manidigit.yadin`.
   - SHA-1 certificate fingerprint: extract from the release/CI signing keystore (`keytool -list -v -keystore debug.keystore -alias androiddebugkey -storepass android`).
   - Note: Android's `GetSignInWithGoogleOption` still passes `GOOGLE_WEB_CLIENT_ID` (fetched dynamically from `GET /api/v1/auth/config`) as the `serverClientId`, so the issued ID token's `aud` claim matches the Web Client ID without needing an APK rebuild when rotating IDs.
4. **Configure GitHub Secrets / `.env`:**
   - Add `GOOGLE_WEB_CLIENT_ID` (and optionally comma-separated `GOOGLE_ALLOWED_CLIENT_IDS` if multiple client IDs are ever active) in GitHub **Settings -> Secrets and variables -> Actions** so `.github/workflows/deploy.yml` writes them into `.env` on deploy (or add them directly to `.env` for local/manual installs).
5. **Apply Migration `011`:**
   - Deploy and run `011_google_auth.sql` via the Web Admin Panel (or phpMyAdmin), then verify `GET /api/v1/auth/config` returns `"googleEnabled": true`.

### Rollback Procedure
If any issue occurs during migration:
1. Do **not** run partial ad-hoc `DROP` queries on live data.
2. Restore the pre-migration `.sql.gz` backup taken in Step 1 via phpMyAdmin (or cPanel Backup Wizard).
3. Revert the GitHub `main` branch commit to trigger FTPS redeploy of the previous code version.

---

## 4. First-Admin Setup Wizard & Canonical Seed Import

### Recommended Path (Zero-CLI Web Setup Wizard)
1. Ensure `ADMIN_BOOTSTRAP_TOKEN` (>=32-char random secret) is configured in GitHub Secrets and push to `main`. `.github/workflows/deploy.yml` automatically deploys the code and `.env` (and copies verified seed files to `.htaccess`-protected `storage/seed/` only if placed in `android-reference/seed/` locally).
2. Open `https://yadin.manico.es/yadin/` in your browser. When no administrator exists yet, the **Initial Setup Wizard** opens automatically.
3. Enter your `ADMIN_BOOTSTRAP_TOKEN`, verify username/email, use the built-in browser-local **Generate Strong Password & Copy** button, and click **Run Setup & Create Admin**.
   - Calls `POST /api/v1/admin/setup`, applies pending migrations (`001`–`003`) non-destructively, creates the first admin, and permanently locks the endpoint (`409`).
4. Click **Sign in directly**, then click the one-click **Import Seed** banner on the dashboard if bootstrapping a fresh host from `storage/seed/` (calls `POST /api/v1/admin/vocabulary/import-seed` with SHA-256 verification).
5. Remove `ADMIN_BOOTSTRAP_TOKEN` from GitHub Secrets after setup is complete.

### CLI / `curl` Alternative
```bash
curl -X POST "https://yadin.manico.es/yadin/api/v1/admin/setup" \
  -H "Content-Type: application/json" \
  -H "X-Bootstrap-Token: <YOUR_BOOTSTRAP_TOKEN>" \
  -d '{
    "username": "admin",
    "email": "admin@example.com",
    "displayName": "Yadin Admin",
    "password": "<STRONG_PASSWORD_MIN_12_CHARS>"
  }'
```

---

## 5. CI/CD Deployment (GitHub Actions + Explicit FTPS)

`.github/workflows/deploy.yml`:
- Runs `composer validate`, `php -l` across all `.php` files, `php tests/run.php` (self-contained with a temporary SHA-256 seed fixture under `sys_get_temp_dir()`), `node --check`, and `node --test tests/domain-algorithms.test.mjs` on every push.
- Deploys `index.php`, `.htaccess`, `bootstrap/`, `database/`, `downloads/`, `src/`, `vendor/`, `web/`, and runtime `.env` over explicit FTPS (`ssl:verify-certificate true`, `ftp:ssl-force true`, `ftp:ssl-protect-data true`).
- Probes `/yadin/`, `/api/v1/health`, `/api/v1/ready`, and `/api/v1/admin/setup/status` post-deploy and fails if `/yadin/`, `/health`, or `/ready` do not return HTTP `200`.
- Does **not** automatically alter the production database on push.

---

### تحویل APK و توضیحات نسخه

 Self-Hosted Android OTA Release & Auto-Update Workflow (Zero-Touch APK Inspection)
Yadin distributes and updates its Android APK directly from `https://yadin.manico.es/` without requiring users to visit GitHub or admins to manually edit version numbers after uploading:
- **Server Manifest (`AppVersionService` & `AppVersionController`):**
  - `GET /api/v1/app/version` serves the active release manifest (database-independent, `Cache-Control: no-cache, must-revalidate`) resolved from `<STORAGE_PATH>/app/version.json`, `downloads/version.json`, or `app-version.json` (preferring the administrator manifest in storage over redeployed defaults).
  - When a local APK file exists on disk matching `apkUrl` (`public_html/Yadin.apk`, `Yadin.apk`, or `downloads/Yadin.apk`), `AppVersionService` automatically parses `AndroidManifest.xml` inside the APK (via `ZipArchive` with a pure-PHP ZIP fallback + binary AXML parser) to extract `packageId`, `versionCode`, and `versionName`, recomputes `sizeBytes` and `sha256` whenever the file size or modification timestamp changes, and caches the metadata in `<STORAGE_PATH>/app/apk_meta_cache.json`.
  - `PUT /api/v1/admin/app/version` remains available for Admins who also want to set optional Persian/English release notes or toggle `mandatory` enforcement via the Web **Admin Panel -> مدیریت انتشار نسخه اندروید (OTA)** card.
- **Zero-Touch Release Steps:**
  1. Download the signed `app-debug.apk` from GitHub Actions (which reads the monotonic `versionCode` from `android-reference/version-code.txt` starting at `1000` and verifies package ID, `versionCode`, `versionName`, and signing certificate SHA-256 via `aapt2` and `apksigner`) and upload it as `public_html/Yadin.apk` (or `downloads/Yadin.apk`) via cPanel File Manager or FTPS.
  2. Done — `GET /api/v1/app/version` immediately detects the new APK's `versionCode`, `versionName`, `sizeBytes`, and `sha256` automatically without requiring manual Admin Panel entry. *(Optional: Admins can still publish custom `releaseNotesFa` or `mandatory` flags in Admin Panel.)*
- **Android Client OTA Engine (`RemoteAppUpdateRepository`, `SettingsViewModel`, `AppUpdateComponents`):**
  - Silently checks `GET /api/v1/app/version` once database initialization finishes (`MainViewModel.initializeDatabase()`), cleaning up older cached APKs (`cleanupStaleApks`) and verifying cached files by length and SHA-256 (`getCachedApkIfValid`).
  - Surfaces a non-intrusive `AppUpdateTopPill` on `HomeScreen`, a subtle dot badge on the Settings bottom-navigation icon, an `AppUpdateSettingsBadge` on Settings' **درباره یادین** entry, an interactive status/check card in `AboutScreen`, and a Material 3 `AppUpdateBottomSheet` (`Downloading` progress, `Verifying`, `PermissionRequired` Unknown Sources guidance with automatic `ON_RESUME` installer continuation, `ReadyToInstall`, and non-dismissible `mandatory` / `< minSupportedVersionCode` enforcement).
  - Enforces HTTPS-only APK downloads, streaming progress updates, `PK` ZIP/APK header magic check, SHA-256 digest verification, and `FileProvider` (`cache-path="apk_updates/"`) installation intent via `REQUEST_INSTALL_PACKAGES` — preserving all Room data and study progress in-place.

## 6. Verification & Deployment

### Automated Tests

```bash
# 1. PHP syntax check + full backend & web-shell integration tests
find . -path './vendor' -prune -o -name '*.php' -print0 | xargs -0 -n1 php -l
php tests/run.php

# 2. JavaScript syntax check + Android-to-Web domain algorithm parity tests
find web/js -name '*.js' -print0 | xargs -0 -n1 node --check
node --test tests/domain-algorithms.test.mjs
```

### CI & cPanel FTPS Deployment

`.github/workflows/deploy.yml` automatically:
1. Runs PHP lint, `php tests/run.php`, Node.js `node --check`, and `node --test tests/domain-algorithms.test.mjs`.
2. Bundles `index.php`, `.htaccess`, `bootstrap/`, `database/`, `src/`, `vendor/`, and `web/` and deploys over explicit FTPS (`ssl:verify-certificate true`).
3. Probes `https://yadin.manico.es/yadin/`, `/yadin/api/v1/health`, and `/yadin/api/v1/ready` to confirm HTTP 200.

> **Important:** Production database migrations (`002`–`005`) are never run automatically on push. Ensure a full MariaDB backup is taken and migrations are applied manually before enabling live multi-user traffic.

[فهرست فصل‌ها](#toc)

<a id="s19"></a>

# 19. ممیزی و آزمون بازگشت خطا

این موارد گزارش زمان ممیزی هستند. برای بازآزمایی، شناسهٔ خطا، سناریو و آزمون مرتبط را کنار هم بررسی کنید. گزارش قبلی اجرای موفق آزمون، نتیجهٔ اجرای مجدد روی نسخهٔ فعلی نیست.

## بخش اول: جدول خلاصه یافته‌های فنی سرور، کلاینت وب و اندروید (`AUD-01` تا `AUD-31`)

| شناسه | اولویت | عنوان موضوع | فایل(های) درگیر | وضعیت راستی‌آزمایی و اجرا |
|---|---|---|---|---|
| **AUD-01** | **P0 (بحرانی)** | رد شدن بدنه JSON خالی `{}` به دلیل رفتار `array_is_list([])` در PHP 8.1+ | `src/Http/Request.php` | ✅ پیاده‌سازی شد |
| **AUD-02** | **P0 (بحرانی)** | نبود گارد محافظت از آخرین مدیر فعال (ریسک قفل شدن کامل پنل مدیریت) | `src/Services/UserService.php` | ✅ پیاده‌سازی شد |
| **AUD-03** | **P0 (بحرانی)** | ریسک حذف ویرایش‌های همزمان در انتشار پیش‌نویس‌های واژگان عمومی | `src/Services/AdminVocabularyDraftService.php` | ✅ پیاده‌سازی شد |
| **AUD-04** | **P0 (بحرانی)** | جدا بودن تراکنش `personal_concept` از ثبت `recordOperation` در همگام‌سازی | `src/Services/SyncService.php`, `src/Services/PersonalVocabularyService.php` | ✅ پیاده‌سازی شد |
| **AUD-11** | **P0 (بحرانی)** | پاک شدن پیش‌دستانه بانک واژگان (`clearGlobalConcepts`) پیش از اتمام دانلود Snapshot و عدم قابلیت ادامه (Resume) در صورت قطع اینترنت | `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-12** | **P0 (بحرانی)** | توقف کامل `syncAll()` در صورت بروز خطا در یکی از زیرمراحل مستقل | `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-15** | **P0 (بحرانی)** | حذف دائمی واژگان شخصی دارای دسته‌بندی سفارشی هنگام همگام‌سازی اندروید با سرور به علت همگام نشدن دسته‌بندی‌های شخصی از اندروید (`422 VALIDATION_ERROR`) | `CloudSyncManager.kt`, `SyncOutboxRecorder.kt`, `src/Services/PersonalVocabularyService.php` | ✅ پیاده‌سازی شد |
| **AUD-16** | **P0 (بحرانی)** | شکست همگام‌سازی و حذف عملیات در وب هنگام مرور چندباره یک کارت در حالت آفلاین یا پس از بازیابی بکاپ (`VERSION_CONFLICT` کاذب با `serverRecord: null`) | `web/js/core/reviewEngine.js`, `web/js/core/db.js`, `web/js/core/sync.js`, `src/Services/SyncService.php` | ✅ پیاده‌سازی شد |
| **AUD-17** | **P0 (بحرانی)** | کار نکردن افزودن/ویرایش/حذف واژه شخصی و ذخیره تنظیمات در حالت آفلاین در وب + نادیده گرفته شدن واژگان شخصی، دسته‌بندی‌ها و تنظیمات هنگام بازیابی بکاپ JSON در وب | `web/js/main.js` | ✅ پیاده‌سازی شد |
| **AUD-23** | **P0 (بحرانی)** | بازتولید کل Snapshot تاریخچه و پیشرفت در هر بار زدن دکمه «همگام‌سازی اکنون» (`forceFullProgressEnqueue = true`) و تولید بی‌پایان عملیات تکراری با UUID جدید | `SettingsViewModel.kt`, `CloudSyncManager.kt`, `src/Services/SyncService.php` | ✅ پیاده‌سازی شد |
| **AUD-24** | **P0 (بحرانی)** | محدودیت سقف `37,500` عملیات در هر اجرای Sync (`150 × 250`) و ایجاد چرخه معیوب با صف‌های بزرگ‌تر از ۳۷٬۵۰۰ | `CloudSyncManager.kt` | ✅ پیاده‌سازی شد |
| **AUD-25** | **P0 (بحرانی)** | اعلام موفقیت کاذب (`CloudSyncState.Success`) هنگام قطع ارتباط در میانه ارسال یا باقی ماندن عملیات در `sync_outbox` (عدم تفکیک Partial Sync) | `CloudSyncManager.kt`, `SettingsViewModel.kt`, `CloudSyncSection.kt` | ✅ پیاده‌سازی شد |
| **AUD-31** | **P0 (بحرانی)** | عدم تطابق `x.id` محلی وب با `result.entityId` سرور (`effectivePubId` ثبت‌شده توسط دستگاه دیگر) در `_updateLocalVersionAfterApply` و بروز حلقه `VERSION_CONFLICT` بین اندروید و وب | `web/js/core/sync.js`, `src/Services/SyncService.php` | ✅ پیاده‌سازی شد |
| **AUD-05** | **P1 (بالا)** | کنترل همزمانی نسخه (`baseVersion`) و جلوگیری از Lost Update در سطح SQL | `src/Services/SyncService.php`, `src/Services/PersonalVocabularyService.php` | ✅ پیاده‌سازی شد |
| **AUD-06** | **P1 (بالا)** | مقاوم نبودن `RateLimiter` در برابر درخواست‌های کاملاً همزمان (Race Condition) | `src/Security/RateLimiter.php` | ✅ پیاده‌سازی شد |
| **AUD-07** | **P1 (بالا)** | اعتبارسنجی صرفاً ظاهری (Regex) تاریخ‌ها بدون بررسی تقویمی (`checkdate`) | `src/Validation/Validator.php` | ✅ پیاده‌سازی شد |
| **AUD-08** | **P1 (بالا)** | حذف بی‌صدای عملیات‌های `rejected` از صف همگام‌سازی مرورگر بدون انتقال به صف قرنطینه/خطا با قابلیت ارسال مجدد | `web/js/core/sync.js`, `web/js/core/db.js` | ✅ پیاده‌سازی شد |
| **AUD-13** | **P1 (بالا)** | نادیده گرفته شدن موجودیت `review_session_item` در `_applyPulledChange` و نبود Object Store متناظر در IndexedDB وب با وجود جلو رفتن Cursor | `web/js/core/sync.js`, `web/js/core/db.js`, `web/js/core/reviewEngine.js` | ✅ پیاده‌سازی شد |
| **AUD-14** | **P1 (بالا)** | بازنویسی تغییر محلی در هنگام بروز `conflict` بدون ذخیره نسخه محلی در تاریخچه تعارضات | `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-18** | **P1 (بالا)** | محاسبه اشتباه دستاورد «کوییز بی‌نقص» (`perfectQuizCount`) در نسخه وب (شمارش تمام کوییزهای تمام‌شده بدون بررسی نمره ۱۰۰٪ و دوباره‌شماری جلسه فعلی) | `web/js/main.js` | ✅ پیاده‌سازی شد |
| **AUD-19** | **P1 (بالا)** | کندی شدید (۱۵۰ بار اسکن کامل جدول IndexedDB در هر بچ Push) و به‌روز نشدن `version` سایر موجودیت‌ها (`review_session`, `user_setting`, `personal_concept`, `achievement`) در `_updateLocalVersionAfterApply` | `web/js/core/sync.js`, `web/js/core/db.js` | ✅ پیاده‌سازی شد |
| **AUD-20** | **P1 (بالا)** | دریافت مجدد (Echo Pull) تمام تغییراتی که خود دستگاه همین الان Push کرده در `SyncService::pull()` | `src/Services/SyncService.php`, `CloudSyncManager.kt`, `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-21** | **P1 (بالا)** | افتادن دسته‌بندی واژگان شخصی در اندروید هنگام دریافت از سرور به دلیل همگام نشدن دسته‌بندی‌های شخصی وب به اندروید در `upsertServerConceptInTransaction` | `CloudSyncManager.kt`, `CloudApiClient.kt` | ✅ پیاده‌سازی شد |
| **AUD-26** | **P1 (بالا)** | حذف عملیات ناموفق در اندروید (JSON نامعتبر، کد خطای دائمی یا اتمام سقف Retry) بدون انتقال به جدول قرنطینه (`Dead Letter Queue`) | `CloudSyncManager.kt`, `SyncDao.kt` | ✅ پیاده‌سازی شد |
| **AUD-27** | **P1 (بالا)** | تراکنشی نبودن حذف و درج در `SyncOutboxRecorder.enqueueCoalesced()` و بلعیده شدن خطا در `try/catch` | `SyncOutboxRecorder.kt`, `SyncDao.kt` | ✅ پیاده‌سازی شد |
| **AUD-28** | **P1 (بالا)** | جلو رفتن `cursor` در Pull اندروید با وجود اعمال نشدن برخی تغییرات (`applySingleChangeInTransaction == false`) به دلیل نبود موقت رکورد والد | `CloudSyncManager.kt` | ✅ پیاده‌سازی شد |
| **AUD-29** | **P1 (بالا)** | متصل نبودن رکوردهای `SyncOutboxEntity` به `userId` در اندروید (ریسک ارسال داده آفلاین حساب A تحت حساب B پس از تغییر حساب کاربری) | `SyncOutboxEntity.kt`, `SyncDao.kt`, `CloudSyncManager.kt`, `SettingsViewModel.kt` | ✅ پیاده‌سازی شد |
| **AUD-30** | **P1 (بالا)** | پاک‌سازی پیش‌دستانه `clearUserStore` در `syncPersonalVocabulary` (ریسک خالی ماندن دسته‌بندی‌ها یا واژگان شخصی در صورت قطع اینترنت در میانه صفحه‌بندی) | `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-09** | **P2 (متوسط)** | پوشش ناقص ماژول‌های جاوااسکریپت در محاسبه هش کش‌باستینگ (`__YADIN_ASSET_VER__`) | `src/App.php` | ✅ پیاده‌سازی شد |
| **AUD-10** | **P2 (متوسط)** | عدم پاک‌سازی کش واژگان عمومی مرورگر در صورت بازنشانی کامل دیتابیس سرور (`revisionNumber = 0`) | `web/js/core/sync.js` | ✅ پیاده‌سازی شد |
| **AUD-22** | **P2 (متوسط)** | عدم محدودیت سقف تعداد آیتم‌های آرایه `contents` و `categoryIds` در `PersonalVocabularyService::normalizeInput()` | `src/Services/PersonalVocabularyService.php` | ✅ پیاده‌سازی شد |

---

## بخش پنجم: گزارش وضعیت اجرای ۴ فاز

1. **فاز ۱ — تثبیت قطعی موتور همگام‌سازی اندروید، وب و امنیت Backend (`P0` و `P1`) [✅ انجام شد]:**
   - **در اندروید (`CloudSyncManager.kt`, `SettingsViewModel.kt`, `SyncOutboxRecorder.kt`, `SyncDao.kt`, `CloudSyncSection.kt`):**
     - اجرای کامل `AUD-23` (حذف `forceFullProgressEnqueue = true` از دکمه Sync دستی عادی و تولید شناسه قطعی `deterministicSnapshotOpId`)، `AUD-24` (افزایش سقف `MAX_PUSH_LOOPS` به `2000`)، `AUD-25` (گزارش دقیق `remainingPendingCount` تا زمان صفر شدن کامل `sync_outbox`)، `AUD-15` و `AUD-21` (همگام‌سازی دسته‌بندی‌های شخصی و ارسال `categoryName`/`categoryNames`)، `AUD-26` (قرنطینه عملیات‌های مرده در `cloud_dead_letter_ops_<userId>`)، `AUD-27` (تراکنش اتمیک `replaceOutboxItemForEntity` در `enqueueCoalesced`)، `AUD-28` (ایجاد خودکار نشست والد در `review_session_item` هنگام Pull) و `AUD-29` (ایزوله‌سازی `sync_outbox` بر اساس `META_OUTBOX_OWNER_USER_ID` و پاک‌سازی هنگام `onLogout`).
   - **در سرور (`Request.php`, `UserService.php`, `AdminVocabularyDraftService.php`, `SyncService.php`, `PersonalVocabularyService.php`, `RateLimiter.php`, `Validator.php`, `App.php`):**
     - اجرای کامل موارد `AUD-01` تا `AUD-07`، `AUD-09`، `AUD-15` (ایجاد خودکار دسته‌بندی شخصی در هنگام Push واژه شخصی)، `AUD-16` (رفع `VERSION_CONFLICT` کاذب در نبود رکورد قبلی)، `AUD-20` (برگرداندن `prePushCursor` برای حذف Echo Pull و تشخیص تغییرات بدون تغییر در نشست‌ها، آیتم‌ها، دستاوردها و تنظیمات) و `AUD-22`.
   - **در کلاینت وب (`web/js/core/sync.js`, `web/js/core/db.js`, `web/js/core/reviewEngine.js`, `web/js/main.js`):**
     - اجرای کامل موارد `AUD-08`, `AUD-10`, `AUD-11`, `AUD-12`, `AUD-13`, `AUD-14`, `AUD-16`, `AUD-17`, `AUD-18`, `AUD-19`, `AUD-30`, `AUD-31`.
2. **فاز ۲ — تست یکپارچه انتقال دوطرفه اطلاعات (اندروید $\leftrightarrow$ سرور $\leftrightarrow$ وب) [✅ انجام شد]:**
   - راستی‌آزمایی ماتریس ۸ موجودیت با تست‌های خودکار `tests/domain-algorithms.test.mjs` شامل آزمون‌های `YadinSyncManager` برای به‌روزرسانی $O(1)$ نسخه و شناسه کانونیکال هر ۷ موجودیت تغییرپذیر، پیشروی `prePushCursor` بدون Echo Pull، قرنطینه عملیات‌های ردشده و همگام‌سازی غیرمخرب واژگان شخصی.
3. **فاز ۳ — یکسان‌سازی Design System و بازطراحی Mobile-First نسخه وب (`MOB-01` تا `MOB-14`) با حفظ کامل نمای دسکتاپ [✅ انجام شد]:**
   - استخراج توکن‌های `YadinThemeSpec` به متغیرهای CSS (`MOB-07`, `MOB-09`, `MOB-10`)، اصلاح واحدهای Viewport (`100dvh`) و `env(safe-area-inset-bottom)` و رفتار اسکرول موبایل (`MOB-11`, `MOB-12`, `MOB-13`, `MOB-14`)، بازطراحی نوار ناوبری پایین موبایل با آیکون‌های برداری SVG و نشانگر کپسولی Material 3 (`MOB-01`, `MOB-08`)، پیاده‌سازی حالت مطالعه تمام‌صفحه (`MOB-03`)، تبدیل کتابخانه موبایل به کارت‌های عمودی و فیلترهای Bottom Sheet (`MOB-04`, `MOB-05`) و بهینه‌سازی داشبورد و پنل مدیریت موبایل (`MOB-02`, `MOB-06`).
4. **فاز ۴ — کنترل کیفیت نهایی و مستندسازی [✅ انجام شد]:**
   - اجرای موفق تست‌های واحد جاوااسکریپت (`node --test tests/domain-algorithms.test.mjs`) و تست‌های واحد اندروید (`gradle -p android-reference :app:testDebugUnitTest`).

<details>
<summary>ریشه‌یابی صف همگام‌سازی و شواهد فنی هر یافته</summary>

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
| ۱ | واژگان شخصی (`personal_concept`) | `concepts.public_id` (UUID) | ✅ فعال | ✅ فعال | ⚠️ مستقیم بدون صف آفلاین | ⚠️ پاک‌سازی پیش‌دستانه استور (**AUD-30**) | نیاز به یکپارچه‌سازی تراکنش (**AUD-04**)، دسته‌بندی سفارشی (**AUD-15**)، صف آفلاین وب (**AUD-17**) و حذف `clearUserStore` پیش‌دستانه (**AUD-30**) |
| ۲ | دسته‌بندی شخصی | `categories.public_id` (UUID) | ❌ در اندروید همگام نمی‌شود | ❌ در اندروید دریافت نمی‌شود | ✅ فعال (`/me/categories`) | ⚠️ پاک‌سازی پیش‌دستانه استور (**AUD-30**) | **باگ AUD-15، AUD-21 و AUD-30:** همگام‌سازی دسته‌بندی‌های شخصی در اندروید و سرور و Upsert امن در وب |
| ۳ | وضعیت یادگیری (`learning_state`) | `(user_id, concept_public_id, direction)` | ✅ فعال (مستقل در دو جهت) | ⚠️ جلو رفتن Cursor در صورت نبود مفهوم والد (**AUD-28**) | ⚠️ باگ `baseVersion` (**AUD-16**) و عدم تطابق `x.id` با `effectivePubId` (**AUD-31**) | ✅ فعال (محافظت از رکورد تمرین‌شده) | **باگ AUD-16، AUD-28 و AUD-31:** ادغام عملیات‌های معلق، تطبیق کلید `conceptId:direction` پس از Push و محافظت از Cursor |
| ۴ | سطح سختی (`difficulty_state`) | `(user_id, concept_public_id, direction)` | ✅ فعال (`hasReachedVeryHard` یکنواخت) | ✅ فعال | ⚠️ عدم تطابق `x.id` با `effectivePubId` (**AUD-31**) | ✅ فعال | **باگ AUD-31:** به‌روزرسانی `id` و `version` در وب بر اساس کلید ترکیبی `conceptId:direction` |
| ۵ | تاریخچه مرور (`review_history`) | `(user_id, review_attempt_id)` (Append-Only) | ⚠️ بازتولید در هر Sync دستی (**AUD-23**) | ✅ فعال | ✅ فعال | ✅ فعال | حذف بازتولید تکراری در Sync دستی (**AUD-23**) و حفظ دقیق `reviewedDay` |
| ۶ | جلسات مطالعه (`review_session`) | `(user_id, public_id)` | ⚠️ ارسال مجدد باعث افزایش بی‌مورد `version` در سرور می‌شود | ✅ فعال (`upsertSessionSafe` بدون Cascade Delete) | ⚠️ نسخه محلی پس از Push آپدیت نمی‌شود (**AUD-19**) | ✅ فعال | به‌روزرسانی نسخه محلی در وب پس از Push (**AUD-19**) و جلوگیری از افزایش بی‌مورد نسخه در سرور |
| ۷ | آیتم‌های جلسه (`review_session_item`) | `(user_id, public_id)` | ⚠️ ارسال مجدد باعث افزایش بی‌مورد `version` در سرور می‌شود | ⚠️ جلو رفتن Cursor در صورت نبود جلسه والد (**AUD-28**) | ✅ در `reviewEngine.js` تولید می‌شود | ❌ در `_applyPulledChange` وب نادیده گرفته می‌شود | **باگ AUD-13 و AUD-28:** افزودن استور `reviewSessionItems` در وب و رعایت ترتیب والد/فرزند |
| ۸ | دستاوردها (`achievement`) و تنظیمات (`user_setting`) | `(user_id, achievement_id)` / `(user_id, setting_key)` | ✅ فعال (ادغام یکنواخت `max(progress)`) | ✅ فعال (فیلتر کلیدهای محلی بذر) | ⚠️ تنظیمات فاقد صف آفلاین (**AUD-17**) و عدم آپدیت نسخه پس از Push (**AUD-19**) | ✅ فعال (نگاشت دوطرفه کلیدهای اندروید و وب) | **باگ AUD-17، AUD-18 و AUD-19:** اصلاح صف آفلاین تنظیمات، آپدیت نسخه پس از Push و محاسبه دستاورد کوییز بی‌نقص |

---

## بخش سوم: شرح فنی، ریسک و راه‌حل دقیق هر یک از ۳۱ مورد ممیزی (`AUD-01` تا `AUD-31`)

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
  انتقال عملیات‌های ردشده به کلید قرنطینه `sync_quarantined_ops:<userId>` با امکان مشاهده دلیل رد شدن، تلاش مجدد یا پاک‌سازی دستی در رابط کاربری وب.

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

### ۱۹. [AUD-19] بهینه‌سازی `_updateLocalVersionAfterApply` در وب، حذف ۱۵۰ اسکن کامل جدول در هر بچ و به‌روزرسانی نسخه تمام موجودیت‌ها (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/sync.js` — خطوط ۱۹۳ تا ۲۱۴.
* **علت ریشه‌ای:**
  1. فراخوانی `getUserRecords` به ازای هر آیتم در حلقه ۱۵۰ تایی (۱۵۰ اسکن کامل جدول IndexedDB در هر بسته ارسالی).
  2. متد `_updateLocalVersionAfterApply` فقط ۲ موجودیت `learning_state` و `difficulty_state` را بررسی می‌کند و پس از `applied` شدن عملیات‌های `review_session`، `review_session_item`، `achievement`، `user_setting` و `personal_concept`، نسخه (`version`) محلی آن‌ها را به `result.version` ارتقا نمی‌دهد؛ در نتیجه در ویرایش/ارسال بعدی همان رکورد، کلاینت دوباره `baseVersion` قدیمی را می‌فرستد و با `VERSION_CONFLICT` مواجه می‌شود.
* **راه‌حل اجرایی:**
  نگهداری مرجع عملیات ارسال‌شده (`op`) در حلقه نتایج `pushPendingOperations` و به‌روزرسانی مستقیم نسخه محلی (`version = r.version`) در زمان $O(1)$ با `db.get` / `db.putUserRecord` برای تمامی موجودیت‌های نسخه‌دار (`learning_state`, `difficulty_state`, `review_session`, `review_session_item`, `achievement`, `user_setting`, `personal_concept`).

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

### ۳۰. [AUD-30] جلوگیری از پاک‌سازی پیش‌دستانه استورهای محلی در `syncPersonalVocabulary` وب (اولویت: P1)
* **فایل و محل دقیق:** `web/js/core/sync.js` — متد `syncPersonalVocabulary()`، خطوط ۹۴ تا ۱۱۹.
* **علت ریشه‌ای:**
  در خط ۹۷ بلافاصله `await this.db.clearUserStore('personalCategories', userId)` اجرا می‌شود و در خط ۱۱۴ نیز کل `personalConcepts` با `clearUserStore` پاک شده و از نو نوشته می‌شود. اگر در میانه همگام‌سازی یا صفحه‌بندی واژگان شخصی خطایی رخ دهد، یا کاربر رکورد محلی ارسال‌نشده‌ای در استور داشته باشد، پاک‌سازی کامل باعث پرش یا خالی شدن موقت داده‌های شخصی کاربر می‌شود.
* **راه‌حل اجرایی:**
  دریافت کامل تمام صفحات در حافظه، حفظ رکوردهایی که هنوز در `pendingOps` عملیات ارسال‌نشده دارند، انجام Upsert دسته‌ای (`putUserRecordsBatch`) و حذف صرفاً رکوردهایی که از سرور حذف شده‌اند (Diff-based reconciliation) بدون پاک‌سازی کورکورانه کل استور.

---

### ۳۱. [AUD-31] عدم تطابق `x.id` محلی کلاینت وب با `result.entityId` سرور (`effectivePubId`) در `_updateLocalVersionAfterApply` (اولویت: P0)
* **فایل و محل دقیق:** `web/js/core/sync.js` (خطوط ۱۹۳ تا ۲۱۴) و `src/Services/SyncService.php` (خطوط ۳۶۱ تا ۳۶۷ و ۵۱۹ تا ۵۲۴).
* **علت ریشه‌ای:**
  در سرور (`SyncService.php`)، رکوردهای `learning_state` و `difficulty_state` بر اساس کلید یکتای طبیعی `(user_id, concept_id, direction)` جستجو می‌شوند (نه بر اساس `public_id` ارسالی کلاینت). اگر رکوردی قبلاً توسط دستگاه اندروید با `public_id = UUID_ANDROID` در سرور ساخته شده باشد و سپس در وب رکوردی با `id = UUID_WEB` برای همان `(conceptId, direction)` ارسال شود، سرور رکورد موجود را آپدیت کرده و در پاسخ `result.entityId = UUID_ANDROID` (`$effectivePubId`) را برمی‌گرداند. سپس در کلاینت وب (`sync.js:197`)، متد `_updateLocalVersionAfterApply` به دنبال `x.id === result.entityId` (`UUID_WEB === UUID_ANDROID`) می‌گردد، رکورد را پیدا نمی‌کند و نه `id` محلی را با سرور همسان می‌سازد و نه `version` محلی را آپدیت می‌کند! در نتیجه در مرور بعدی همان کارت در وب، دوباره `baseVersion` قدیمی ارسال شده و حلقه `VERSION_CONFLICT` رخ می‌دهد.
* **راه‌حل اجرایی:**
  در `pushPendingOperations`، آبجکت عملیات ارسالی (`op`) نیز به `_updateLocalVersionAfterApply(userId, r, op)` پاس داده شود تا برای `learning_state` و `difficulty_state` رکورد محلی مستقیماً با کلید اصلی IndexedDB یعنی `${userId}:${op.payload.conceptId}:${op.payload.direction}` خوانده شود و هم `record.id = r.entityId` (همسان‌سازی UUID با سرور) و هم `record.version = r.version` روی آن ذخیره گردد.

---

</details>

<details>
<summary>بازبینی ظاهر وب موبایل و اندروید</summary>

## بخش چهارم: یکسان‌سازی Design System و تجربه موبایل نسخه وب با مرجع اندروید (`MOB-01` تا `MOB-14`)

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

### ۴.۳ فهرست کامل آیتم‌های اجرایی بازطراحی موبایل وب (`MOB-01` تا `MOB-14`)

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
| **MOB-11** | **واحدهای مدرن Viewport (`100dvh`/`100svh`) و پایداری در برابر نوار آدرس و کیبورد موبایل** | استفاده از `min-height: 100vh` در `.boot-screen`, `.auth-page`, `.layout` و نبود قفل ارتفاع در حالت مطالعه. | جایگزینی `100vh` با `100dvh` (با fallback به `100vh`) در صفحات اصلی و استفاده از `100dvh` در حالت مطالعه تمام‌صفحه تا با جمع/باز شدن نوار آدرس مرورگر در iOS Safari و Chrome موبایل یا باز شدن کیبورد، دکمه‌های امتیازدهی بریده یا جابه‌جا نشوند. | `web/css/app.css` |
| **MOB-12** | **محاسبه دقیق `env(safe-area-inset-bottom)` در محتوا، Bottom Nav و Toast** | در `.main-area` (`padding-bottom: calc(var(--bottom-nav-h) + 12px)`) و `.toast-root` (`bottom: calc(var(--bottom-nav-h) + 14px)`) مقدار `safe-area-inset-bottom` لحاظ نشده است. | افزودن `+ env(safe-area-inset-bottom, 0px)` به ارتفاع کلی `.bottom-nav`، `padding-bottom` در `.main-area` و موقعیت `bottom` در `.toast-root` تا روی آیفون‌ها و گوشی‌های اندرویدی دارای Home Indicator هیچ دکمه یا پیامی زیر نوار پایین پنهان نشود. | `web/css/app.css` |
| **MOB-13** | **مدیریت دسترس‌پذیری و Tab Order بین Sidebar دسکتاپ و Bottom Nav موبایل** | هر دو المان `sidebar` و `bottomNav` همزمان در DOM حضور دارند و صرفاً با CSS مخفی می‌شوند. | هماهنگ‌سازی وضعیت فوکوس و `aria-hidden` بر اساس Breakpoint فعال و جلوگیری از تداخل نمایش یا فوکوس کیبورد بین Sidebar و Bottom Nav در تبلت‌های باریک. | `web/js/main.js`, `web/css/app.css` |
| **MOB-14** | **کنترل رفتار اسکرول لمسی (`overscroll-behavior` و `touch-action`) در موبایل** | نبود `overscroll-behavior: contain` در مودال‌ها و لیست‌های اسکرول‌پذیر موبایل. | اعمال `overscroll-behavior-y: contain`، `-webkit-overflow-scrolling: touch` و `touch-action: pan-y` در `.modal-card`، پنل فیلترهای کشویی و لیست‌های کتابخانه جهت جلوگیری از فعال شدن ناخواسته Pull-to-Refresh مرورگر هنگام اسکرول داخلی. | `web/css/app.css` |

---

</details>

## کدهای خطای محلی

 فهرست کدهای خطا

| کد | معنی |
|----|------|
| DATA_INTEGRITY_ERROR | وضعیت کارت یا سختی موجود نیست |
| CONCEPT_INACTIVE | مفهوم غیرفعال است |
| DUPLICATE_ATTEMPT | تلاش تکراری با همان شناسه |
| ALREADY_REVIEWED_TODAY | کارت امروز مرور شده |
| NOT_DUE | کارت سررسید نیست |
| NOT_LEARNED | مرور یادگرفته‌ها برای کارتی که LEARNED نیست |
| DUPLICATE_CONCEPT | واژه با همین ترجمه‌ها موجود است |
| VALIDATION_ERROR | ورودی نامعتبر |
| BACKUP_INVALID | فایل پشتیبان نامعتبر |
| BACKUP_UNSUPPORTED_SCHEMA | نسخه فایل پشتیبان پشتیبانی نمی‌شود |
| IMPORT_UNSUPPORTED_FILE | ساختار فایل ورودی پشتیبانی نمی‌شود |
| IMPORT_FILE_TOO_LARGE | فایل بزرگ‌تر از 20 مگابایت |
| TTS_LANGUAGE_UNSUPPORTED | موتور تلفظ زبان را پشتیبانی نمی‌کند |

[فهرست فصل‌ها](#toc)

<a id="s20"></a>

# 20. نمایهٔ تصمیم‌های معماری

شناسه‌های D برای پیگیری علت تغییرات حفظ شده‌اند. تعدادها و نسخه‌های ذکرشده در تصمیم‌های انتشار، فقط مربوط به زمان همان تصمیم‌اند. [متن اولیه و زمینهٔ تصمیم‌ها](https://github.com/manidigit/Yadin-Server/blob/c46ce5e3a8abbf420d261baf5b73bf851b481c25/android-reference/docs/Yadin-Specification1-1.md) در تاریخچهٔ گیت در دسترس است.

<details>
<summary>تصمیم‌های 1 تا 34</summary>

| شناسه | تصمیم یا ارجاع به قاعدهٔ فعلی | منبع |
|---|---|---|
| D01 | پروژه از صفر ساخته می‌شود و روی کد فلش‌لرن ساخته نمی‌شود. اطلاعات لازم از فلش‌لرن برداشته می‌شود. | صاحب پروژه |
| D02 | پیشرفت یادگیری و سختی کلمه برای هر جهت مرور جداگانه نگهداری می‌شود. یعنی هر واژه دو «کارت» دارد: عادی و برعکس. | صاحب پروژه |
| D03 | شمارنده‌های سختی کلمه هم برای هر جهت جداست. | صاحب پروژه |
| D04 | جفت زبانی اولیه اسپانیایی به فارسی است. | صاحب پروژه |
| D05 | آموزش داخل برنامه را پیاده‌ساز می‌نویسد. متن آماده در بخش 10 هست. | صاحب پروژه |
| D06 | زمان سررسید با موتور انتخابی و روز محلی سنجیده می‌شود. | فصل موضوعی |
| D07 | واژه یادگرفته‌شده از صف عادی خارج می‌شود، اما در صورت پاسخ غلط در مرور یادگرفته‌ها به مخزن روزانه (فردا) بازمی‌گردد. | صاحب پروژه |
| D08 | دشواری اولیه از بانک و تغییر بعدی از سابقهٔ همان جهت می‌آید. | فصل موضوعی |
| D09 | سطح آزمون: مبتدی، متوسط، حرفه‌ای. کاربر انتخاب می‌کند. | صاحب پروژه |
| D10 | کیفیت پاسخ به موتور بستگی دارد. فصل ۶. | فصل موضوعی |
| D11 | هنگام افزودن (دستی، گروهی، بازیابی پشتیبان): اگر واژه تکراری باشد ولی بعضی ترجمه‌ها جدید باشند، فقط ترجمه‌های جدید اضافه می‌شود. | صاحب پروژه |
| D12 | طراحی صفحه‌ها و تم همان است که در اسناد و کد فلش‌لرن آمده. بخش 8 خلاصه آن است. | صاحب پروژه |
| D13 | منبع بانک عمومی، نسخهٔ منتشرشدهٔ سرور است. | فصل موضوعی |
| D14 | هر واژه در مرور فلش‌کارت همه ترجمه‌هایش را نشان می‌دهد. | تصمیم‌های Grok |
| D15 | دکمه صدا فقط روی سمت سؤال است و در فلش‌کارت، آزمون و کتابخانه وجود دارد. | تصمیم‌های Grok |
| D16 | رگبار با یک تمرین (فلش‌کارت یا آزمون) در آن روز ثبت می‌شود. | تصمیم‌های Grok |
| D17 | پشتیبان بدون رمز است، نوار پیشرفت دارد و پیام موفقیت «با موفقیت انجام شد» است. | تصمیم‌های Grok |
| D18 | کلید یکتای متن: حذف فاصله ابتدا و انتها، حروف کوچک، یکی‌کردن فاصله‌های پشت‌سرهم، حفظ لهجه و علائم. | تصمیم‌های Grok |
| D19 | حذف واژه نرم است (غیرفعال می‌شود). در کتابخانه با علامت دیده می‌شود. در آمار شمرده نمی‌شود. فعال‌سازی مجدد دارد. | تصمیم‌های Grok |
| D20 | برای مرور از هر نوع، یک واژه که امروز (به وقت محلی) یک بار مرور شده، تا نیمه‌شب دوباره ظاهر نمی‌شود. | کد فلش‌لرن |
| D21 | با پاسخ درست، مرحله روزانه به هفتگی و هفتگی به ماهانه و ماهانه به یادگرفته می‌رود. در هر مرحله فقط یک پاسخ درست لازم است. | کد فلش‌لرن |
| D22 | فاصله مرور: هفتگی 7 روز و ماهانه 30 روز. از شروع روز محاسبه می‌شود. | کد فلش‌لرن |
| D23 | نشانه شکست مسیر و شمارنده شکست ماهانه در یادین وجود ندارد. | gpt.md |
| D24 | سطح آزمون به سختی کلمه وابسته نیست. فهرست گزینه‌های غلط از همه مفاهیم فعال ساخته می‌شود. | gpt.md |
| D25 | قرارداد روابط فعال در فصل ۱۶ آمده است. | فصل موضوعی |
| D26 | کلمات مهم، مثال‌ها و پیوندها در فصل‌های ۴ و ۱۶ مشخص شده‌اند. | فصل موضوعی |
| D27 | بانک اولیه فقط واژه‌های فعال را وارد می‌کند. ۳۴ واژه غیرفعال فایل نادیده گرفته می‌شود. | تصمیم این سند |
| D28 | یادداشت «واژهٔ نمونهٔ اولیه FlashLearn» هنگام وارد کردن بانک اولیه حذف می‌شود. | تصمیم این سند |
| D29 | دسته‌بندی از نسخهٔ بانک دریافت می‌شود. | فصل موضوعی |
| D30 | راهنمایی در مرور مطابق D70 عمل می‌کند. | فصل موضوعی |
| D31 | پاکسازی خودکار واژه‌های غیرفعال وجود ندارد. فقط دکمه دستی در تنظیمات هست. | تصمیم این سند |
| D32 | آمار صفحه پیشرفت براساس جهت انتخاب‌شده (عادی یا برعکس) محاسبه می‌شود. رگبار و دستاوردها سراسری‌اند. | تصمیم این سند |
| D33 | تم‌های شخصی‌ساز (وارد کردن تم از فایل) در نسخه اول نیست. | تصمیم این سند |
| D34 | شمارنده کل درست و کل غلط داخل جدول وضعیت یادگیری نگهداری نمی‌شود. آمار فقط از تاریخچه مرور محاسبه می‌شود. | gpt.md بخش آمار |

</details>

<details>
<summary>تصمیم‌های 35 تا 54</summary>

| شناسه | تصمیم یا ارجاع به قاعدهٔ فعلی | منبع |
|---|---|---|
| D35 | **نظام دستاوردهای مرحله‌ای (Tiered Achievements):** جایگزینی ۸ نشان ثابت با ۲۰ مدال زنجیره‌ای در ۵ شاخه اصلی و ۴ سطح (برنز، نقره، طلا، پلاتین) همراه با ارتقای مرحله‌ای کارت‌ها. | تصمیم پیاده‌سازی ۱.۷.۰ |
| D36 | **تفکیک ساختار تم و فونت وزیرمتن:** تفکیک معماری تم به ماژول‌های مستقل (`Color`, `ThemePalettes`, `Shape`, `Type`, `ThemeTokens`, `YadinTheme`) و استفاده انحصاری از فونت وزیرمتن. | تصمیم پیاده‌سازی ۱.۸.۰ |
| D37 | **ارزیابی قطعی آزمون و حفظ اکسان‌ها:** نمره‌دهی آزمون صرفاً بر اساس برابری ایندکس گزینه انتخابی با گزینه درست (`optionIndex == correctIndex`) بدون برخورد معنایی، و حفظ کامل اکسان‌های اسپانیایی در نرمال‌سازی آزمون. | تصمیم پیاده‌سازی ۱.۹.۰ (ISS-16) |
| D38 | **تفکیک لایه Presentation (معماری SRP):** تقسیم ویومدل ریشه به ۴ ویومدل تخصصی (`ReviewViewModel`, `LibraryViewModel`, `StatisticsViewModel`, `SettingsViewModel`) با حفظ `MainViewModel` به عنوان Facade هماهنگ‌کننده. | تصمیم پیاده‌سازی ۱.۹.۰ (ISS-27) |
| D39 | **اتمیک‌سازی کامل نشست و ثبت پاسخ:** ثبت تمامی گام‌های پاسخ درون تراکنش واحد دیتابیس (`withTransaction`)، رفع ریس وضعیت سشن، و گارد بی‌اثرسازی تکرار (`Idempotency Guard`). | تصمیم پیاده‌سازی ۱.۱۰.۰ (ISS-15) |
| D40 | **ایمن‌سازی بازیابی و گارد پیشرفت:** تفکیک داده‌های واژگان از پیشرفت و منع پاکسازی جداول لایتنر در هنگام بازیابی کلمات (`isReplace`)، تولید خودکار نسخه پشتیبان اضطراری (`Safety Backup`) با سقف ۳ نسخه، و نگاشت کامل شناسه‌ها (`RestoreContext`). | تصمیم پیاده‌سازی ۱.۱۱.۰ (ISS-17) |
| D41 | **صفحه‌بندی نامحدود کتابخانه (Infinite Paging):** حذف سقف سخت ۳۰۰تایی و پیاده‌سازی بارگذاری آفست تدریجی در کتابخانه جهت مرور روان تمامی ۶,۶۶۴ مفهوم مخزن واژگان. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-01) |
| D42 | **فیلترهای جامع کتابخانه و واژگان غیرفعال:** افزودن فیلتر ۴ سطح دشواری متناسب با جهت فعال و فیلتر واژگان فعال/غیرفعال با دکمه اختصاصی فعال‌سازی مجدد کلمه. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-02) |
| D43 | **انتخابگر سیستمی فایل در ورود گروهی:** تعبیه دکمه انتخاب فایل با Android SAF (`ActivityResultContracts.GetContent`) برای پشتیبانی مستقیم از فایل‌های XLSX, CSV, JSON, TXT. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-03) |
| D44 | **فال‌بک اکید آزمون به فلش‌کارت (Strict Fallback):** ممانعت قطعی از تولید آزمون‌های با گزینه‌های ناقص یا پرکردن تصادفی غلط در کمبود گزینه‌های انحرافی و بازگشت خودکار نشست به حالت فلش‌کارت. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-18) |
| D45 | **تفکیک هوشمند اسلش و نشانگرهای Breakdown در پارسر:** منع شکستن عبارات مرکب حاوی اسلش در ترجمه‌ها (مانند «کسی/چیزی») و ثبت دقیق خطوط تفکیک بدون اتمام زودهنگام مدخل. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-19) |
| D46 | **ممانعت از احیای ناخواسته واژگان حذف‌شده در ورود داده:** اعمال شرط صریح `active = 1` در جستجوی کانونیکال جهت پیشگیری از تداخل با کلمات حذف‌شده کاربر. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-20) |
| D47 | **غیرمسدودسازی کامل پشتیبان‌گیری در Dispatchers.IO:** انتقال کامل عملیات خواندن و نوشتن فایل‌های پشتیبان به بافت کورتین پس‌زمینه و حذف هرگونه خطر مسدودسازی UI یا ANR. | تصمیم پیاده‌سازی ۱.۱۲.۰ (ISS-31) |
| D48 | **یکپارچه‌سازی متمرکز جهت زبان (Global Language Direction Rule):** انتخاب و تغییر جهت زبان (اسپانیایی به فارسی یا فارسی به اسپانیایی) منحصراً و فقط در صفحه تنظیمات (`SettingsScreen`) قرار دارد. تغییر آن به‌صورت سراسری در کل برنامه اعمال شده و هیچ کلید سوئیچ محلی یا متفرقه در سایر صفحات نباید وجود داشته باشد. | تصمیم کارفرما / پیاده‌سازی ۱.۱۳.۰ |
| D49 | **مدیریت کورتین جستجو با Debounce و نخ‌امنی TTS:** لغو خودکار Job قبلی در جستجو با تأخیر ۳۰۰ میلی‌ثانیه‌ای (Debounce) جهت ممانعت از مسابقه پاسخ‌ها، و اصلاح `TtsManager` برای عدم بازسازی مکرر موتور گفتار در فراخوانی‌های سریع و گزارش عدم نصب داده‌های صوتی به کاربر. | تصمیم پیاده‌سازی ۱.۱۴.۰ (ممیزی ۸، ۲۱، ۲۲) |
| D50 | **همگام‌سازی ناوبری مرور، حل ریس آزمون، حذف تخریب دیتابیس و ادغام یکنواخت دستاوردها:** اتصال دکمه بازگشت سیستم (`BackHandler`) به لغو و رهاسازی امن نشست (`exitSession`) جهت جلوگیری از معلق ماندن نشست‌های `ACTIVE` (ISS-55)، انتقال استاندارد به خلاصه نشست با `navigateTo` (ISS-56)، انتظار برای خاتمه Job ثبت پاسخ قبل از `completeSession` در آزمون جهت دفع ریس (ISS-41)، حذف `fallbackToDestructiveMigrationOnDowngrade` و افزودن `MIGRATION_2_1` برای صیانت از دیتابیس در تنزل نسخه (ISS-40)، و استفاده از `maxOf` در پیشرفت دستاوردها حین بازیابی بکاپ برای جلوگیری از افت پیشرفت (ISS-37). | تصمیم پیاده‌سازی ۱.۱۵.۰ (حل ISS-40, ISS-41, ISS-55, ISS-56, ISS-37) |
| D51 | **مخزن متمرکز آیکون‌های تم (`YadinIcons`) و کامپوننت‌های پایه سیستم طراحی M3:** ممنوعیت استفاده مستقیم از `Icons.Default.*` یا `Icons.AutoMirrored.*` در صفحات و کامپوننت‌ها؛ تمامی آیکون‌های برنامه منحصراً از طریق شیء متمرکز `YadinIcons` (`YadinTheme.icons`) بر پایه استاندارد Material Icons در ۱۲ دسته‌بندی معنایی تامین می‌شوند و تمامی هدرهای صفحات و کارت‌ها به ترتیب از `YadinScreenHeader` و `YadinSectionHeader` استفاده می‌کنند. | تصمیم کارفرما / پیاده‌سازی ۱.۵۲.۰ تا ۱.۵۵.۰ |
| D52 | **گیج دایره‌ای ۳۶۰ درجه ماندگاری حافظه و ستون‌های کپسولی دو‌بخشی فعالیت مرور:** رسم کامل ۳۶۰ درجه پس‌زمینه `RetentionGaugeCard` با تینت کمرنگ هم‌خانواده، حذف کارت تکراری پیشرفت یادگیری و نمایش سهم پاسخ‌های صحیح داخل ستون‌های کپسولی دو‌بخشی در `DailyReviewChart`. | تصمیم کارفرما / پیاده‌سازی ۱.۵۶.۰ و ۱.۵۷.۰ |
| D53 | **موتورهای مستقل الگوریتم FSRS و SM-2 در کنار الگوریتم یادین:** پشتیبانی از ۳ موتور زمان‌بندی مرور (یادین ۴ مرحله‌ای، SM-2 و FSRS بر پایه مدل DSR با نرخ هدف ماندگاری ۸۵٪/۹۰٪/۹۵٪) همراه با ۴ دکمه کیفیت پاسخ در فلش‌کارت و دیتابیس نسخه ۱۱. | تصمیم کارفرما / پیاده‌سازی ۱.۵۸.۰ |
| D54 | **کالیبراسیون دستاوردهای زنجیره‌ای برای بانک ۷,۰۰۰+ واژه:** ارتقای آستانه‌های ۲۰ نشان زنجیره‌ای متناسب با بانک بزرگ (تا ۵,۰۰۰ واژه، ۱۰۰ آزمون بی‌نقص با حداقل ۵ سؤال، ۵۰۰ واژه سخت و ۳۶۵ روز رگبار). *(تبصره لغو بخش relock توسط تصمیم `D101`: هیچ دستاورد بازشده‌ای دوباره قفل نمی‌شود).* | تصمیم کارفرما / پیاده‌سازی ۱.۵۹.۰ (به‌روزرسانی با D101) |

</details>

<details>
<summary>تصمیم‌های 55 تا 80</summary>

| شناسه | تصمیم یا ارجاع به قاعدهٔ فعلی | منبع |
|---|---|---|
| D55 | **ارتقای بانک پایه به ۷,۸۹۶ مفهوم، طبقه‌بندی ساختاری (`WORD`/`PHRASE`/`SENTENCE`) و فیلتر دو‌ستونه در تنظیمات مرور:** تخصیص دقیق نوع ساختار به کل مدخل‌ها با `VocabularyParser.classifyEntry` و تعبیه فیلتر هم‌سطر «کلمه، اصطلاح و جمله» در کنار «دسته‌بندی موضوعی» در `ReviewSetupScreen`. | تصمیم کارفرما / پیاده‌سازی ۱.۶۰.۰ |
| D56 | **تشخیص کلمات تکراری اسپانیایی با نادیده‌گرفتن حروف تعریف و حفظ جنسیت اسم:** نادیده‌گرفتن حروف تعریف معین (`el, la, los, las`) و علائم نگارشی در محاسبه کلید ادغام (`spanishDedupeKey`) بدون حذف حرف تعریف از عنوان کارت، حفظ فرم دارای حرف تعریف (مانند `El trampolín`) هنگام ادغام، و تفکیک خودکار موارد قطعی از مشکوک. | تصمیم کارفرما / پیاده‌سازی ۱.۶۱.۰ |
| D57 | **پالایش خودکار علائم تعجب/سؤال اسپانیایی (`¡...!` / `¿...?`) و ایزوله‌سازی جهت چپ‌به‌راست (`LTR`):** اصلاح خودکار عدم تطابق یا نقص علائم آغازین و پایانی اسپانیایی با `normalizeSpanishPunctuation` در بانک پایه و سیستم پالایش، و نمایش متون اسپانیایی با ایزوله دوجهته یونیکد (`ltrIsolate`) و `TextDirection.Ltr`. | تصمیم کارفرما / پیاده‌سازی ۱.۶۲.۰ |
| D58 | **پالایش هوشمند فرم‌های اسلش‌دار، تضاد لحن علائم پایانی، املای نزدیک و استانداردسازی نگارشی دوزبانه فارسی:** تشخیص فرم‌های دوگانه اسلش‌دار (`Claro / clara`) با فرم تکی، تفکیک تفاوت‌های نقطه/سه‌نقطه از تضاد لحن (`!` در برابر `...`)، کشف تکراری‌های دارای ترجمه فارسی یکسان و املای نزدیک اسپانیایی (لوانشتاین $\le 2$)، و اعمال خودکار نیم‌فاصله، هماهنگی علامت سؤال/تعجب و حذف نقطه پایانی ترجمه‌های کوتاه در `normalizePersianTranslation`. | تصمیم کارفرما / پیاده‌سازی ۱.۶۳.۰ |
| D59 | **ممیزی خط‌به‌خط و یکپارچه‌سازی کامل الگوریتم‌ها، تنظیمات، آمار، دوزبانه‌سازی و توکن‌های تم (`FULL_CODE_AUDIT_REPORT.md`):** مسدودسازی Swipe فلش‌کارت پیش از برگرداندن کارت، اتصال کامل تنظیمات صوتی (`ttsEnabled`, `ttsAutoPlay`, `ttsSpeechRate`) و ترجیحات مرور/آزمون (`quizAutoAdvanceSeconds`, `showCategoryInReview`, `defaultReviewMode`, `defaultQuizLevel`)، حفظ `consecutiveCorrect` در دکمه «سخت»، اصلاح فرمول `calculateConfusability` بر پایه `entryType` و `concept_categories` همراه با رتبه‌بندی استاندارد ۳ سطح آزمون و جریمه تکرار گزینه‌ها، تفکیک فواصل مرور اول در `SM-2` (`HARD=1, GOOD=2, EASY=4`) و `FSRS` همراه با همگام‌سازی `stability`، اعمال شرط `c.active = 1` و فیلتر `direction` در تمامی کوئری‌های تاریخچه و نمودارهای آمار، حذف کوئری‌های N+1، انتقال ۱۰۰٪ متون هاردکد به فایل‌های `strings.xml` دوزبانه و جایگزینی مقادیر هاردکد طراحی با توکن‌های تم (`ThemeTokens`). | تصمیم کارفرما / پیاده‌سازی ۱.۶۹.۰ |
| D60 | **به‌روزرسانی بانک پایه (`vocabulary_seed.json`) از فایل پشتیبان جدید (`docs/yadin-backup.json`) و همگام‌سازی بذر `7835_v1.70.0`:** ارتقای بانک پایه به ۷,۸۳۵ مفهوم پالایش‌شده، ۲۰,۰۵۴ رکورد محتوا، ۷,۹۶۵ نگاشت دسته‌بندی و ۱۵,۶۷۰ سطح دشواری همراه با حذف ایمن ۲۹۷ مفهوم تکراری ادغام‌شده تمرین‌نشده در `SeedImporter`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۰.۰ |
| D61 | **بازطراحی اصولی و استاندارد معماری تم بر پایه قرارداد مستقل (`YadinThemeSpec`)، رجیستری تم (`YadinThemeRegistry`) و مجموعه آیکون قابل توسعه (`YadinIconSet`):** رفع وابستگی مستقیم `YadinTheme.kt` به `GeminiTheme` و فعال‌سازی پارامتر `themeId` جهت بازیابی پویا از `YadinThemeRegistry`؛ تعریف رابط استاندارد `YadinThemeSpec` (شامل پالت‌های روز/شب، ابعاد، اشکال، سایز آیکون‌ها، مجموعه آیکون `YadinIconSet` و تایپوگرافی)، تبدیل مخزن آیکون‌ها به کلاس قابل بازنویسی `open class YadinIconSet` با پل پویای `YadinIcons`، انتقال رنگ‌های رتبه‌ای دستاوردها (`tierBronze` تا `tierPlatinum`) به `YadinColors` و اتصال صفحه تنظیمات به `YadinThemeRegistry`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۱.۰ |
| D62 | **به‌روزرسانی بانک پایه (`docs/yadin-backup.json` و `vocabulary_seed.json`) به ۷,۸۷۵ مفهوم و کالیبراسیون هدفمند سطح دشواری واژگان تخصصی و جملات طولانی (`7875_v1.72.0`):** همگام‌سازی ۴۱ مفهوم جدید راهنمایی و رانندگی/DGT (مجموع ۷,۸۷۵ مفهوم فعال، ۲۰,۱۴۸ محتوا، ۸,۰۰۹ نگاشت دسته‌بندی و ۱۵,۷۵۰ وضعیت دشواری)، تنظیم سطح دشواری ۳۵۷ مفهوم بسیار تخصصی و کم‌کاربرد (ورزش و ضربات گلف، بیومکانیک و بدنسازی، پزشکی و آناتومی، هواشناسی، اصطلاحات فنی خودرو/DGT، گیاه‌شناسی و مشاغل تخصصی) بر روی `VERY_HARD` (۷۱۴ رکورد در دو جهت با `hasReachedVeryHard = true`)، و تنظیم سطح دشواری ۷۰۳ جمله دارای بیش از ۵ کلمه (`SENTENCE`) بر روی `HARD` (۱,۳۸۵ رکورد در دو جهت بدون تنزل موارد `VERY_HARD`) بدون هیچ‌گونه تغییر در معانی، دسته‌بندی‌ها یا سطح دشواری سایر واژگان؛ همراه با حفظ دقیق متون و پرانتزهای توضیحی در `SeedImporter`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۲.۰ |
| D63 | **کالیبراسیون هوشمند و چهارمعیاره سطح دشواری واژگان و عبارات (`HARD` و `VERY_HARD`) با تراکم متعادل ۲۴.۷۵٪ (`7875_v1.73.0`):** پالایش عبارات و کلمات باقی‌مانده در سطوح آسان و متوسط بر پایه ۴ معیار زبان‌شناختی تأییدشده (۱. اصطلاحات کنایی و عبارات ۴+ کلمه‌ای غیرمبتدی، ۲. ساختارهای گرامری وجه التزامی/شرطی/ضمایر مفعولی دوگانه و زمان‌های کامل، ۳. واژگان چندمعنایی با ۳+ ترجمه همراه با کلمات طولانی و پسوندهای انتزاعی، ۴. اصطلاحات عامیانه و کنایی C1/C2 و واژگان تخصصی اداری/حقوقی/مالی/علمی)؛ ارتقای ۱۰۷ مفهوم جدید به `VERY_HARD` (۲۱۴ رکورد) و ۳۸۴ مفهوم جدید به `HARD` (۷۶۸ رکورد) و تثبیت توزیع کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 3,062 (19.44%)`، `MEDIUM: 8,790 (55.81%)`، `HARD: 2,913 (18.50%)` و `VERY_HARD: 985 (6.25%)` (مجموع سخت و خیلی سخت: ۲۴.۷۵٪). | تصمیم کارفرما / پیاده‌سازی ۱.۷۳.۰ |
| D64 | **انتقال کلمات هم‌آوا و وام‌واژه‌های مشترک فارسی و اسپانیایی به سطح «آسان» (`EASY`) در هر دو جهت (`7875_v1.74.0`):** شناسایی و تنظیم سطح دشواری ۱۶۰ مفهوم تک‌واژه یا اسم همراه با حرف تعریف (`el, la, los, las, un, una`) که در فارسی و اسپانیایی آوا و معنای یکسانی دارند (۱۰۵ وام‌واژه روزمره مانند `El hotel`، `el taxi`، `Pizza`، `Cine`، `el metro`، ۱۲ نام کشور/شهر/جغرافیا مانند `España`، `China`، `Alemania`، `Barcelona`، ۱۳ وام‌واژه رایج پزشکی مانند `Esqueleto`، `Clínica`، `terapia`، `ambulancia` و ۳۰ وام‌واژه تخصصی علمی/پزشکی/فنی مانند `El catalizador`، `Antibiótico`، `Neurona`، `Bronquio`، `Gastritis`، `Hepatitis`، `carburador`، `termostato`) بر روی `EASY` در هر دو جهت `NORMAL` و `REVERSE` با `hasReachedVeryHard = false` (به‌روزرسانی ۲۲۵ رکورد `difficultyStates`: ۶۵ مفهوم در هر دو جهت و ۹۵ مفهوم در جهت دوم) و تثبیت توزیع کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 3,287 (20.87%)`، `MEDIUM: 8,637 (54.84%)`، `HARD: 2,906 (18.45%)` و `VERY_HARD: 920 (5.84%)` (مجموع سخت و خیلی سخت: ۲۴.۲۹٪). | تصمیم کارفرما / پیاده‌سازی ۱.۷۴.۰ |
| D65 | **تقارن و همگام‌سازی ۱۰۰٪ سطوح دشواری اولیه در هر دو جهت یادگیری (`NORMAL` و `REVERSE`) در ابتدای برنامه (`7875_v1.75.0`):** یکسان‌سازی کامل سطح دشواری تمامی ۷,۸۷۵ مفهوم بین دو جهت اسپانیایی به فارسی (`NORMAL`) و فارسی به اسپانیایی (`REVERSE`) در فایل‌های `docs/yadin-backup.json` و `app/src/main/assets/seed/vocabulary_seed.json` (رفع عدم تقارن تاریخی در ۱,۶۷۸ مفهوم در جهت معکوس، صفرسازی شمارنده‌های موقت `consecutiveCorrect = 0` و `consecutiveWrong = 0` و تنظیم دقیق `hasReachedVeryHard = (current == "VERY_HARD")` در کل ۱۵,۷۵۰ رکورد)، پشتیبانی هم‌زمان `SeedImporter.kt` از ساختارهای `"data"` و `"payloads"`، و تثبیت توزیع متقارن هر دو جهت بر روی `EASY: 1,939 مفهوم (3,878 رکورد - 24.62%)`، `MEDIUM: 3,624 مفهوم (7,248 رکورد - 46.02%)`، `HARD: 1,824 مفهوم (3,648 رکورد - 23.16%)` و `VERY_HARD: 488 مفهوم (976 رکورد - 6.20%)`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۵.۰ |
| D66 | **ارتقای کلمات فریبنده، دوستان دروغین (False Friends / Falsos Amigos) و عبارات شامل آن‌ها به سطح «سخت» (`HARD`) در هر دو جهت (`7875_v1.76.0`):** شناسایی ۲۷۱ مفهوم در سطوح آسان و متوسط که به دلیل شباهت ظاهری به واژگان انگلیسی یا معنای متفاوت از انتظار اولیه در اسپانیایی مستعد خطای معنایی هستند (شامل دوستان دروغین کلاسیک مانند `carpeta`، `éxito`، `embarazada`، `asistir`، `atender`، `realizar`، `actual`، `sensible`، `recordar`، `largo`، `ropa`، `vaso`، `fábrica`، `librería`، `lectura`، `delito`، `suceso`، `constipado`، `compromiso`، واژگان با معنای متفاوت از انتظار مانند `partido`، `carrera`، `carta`، `cura`، `planta`، `estación`، `dirección`، `cuadro`، `doblar`، `obra`، `informe`، و افعال ضمیردار/پزشکی مانند `examinarle`، `medirle`، `tomarle`، `escucharle`) و انتقال متقارن آن‌ها (۱۲۰ مفهوم از `EASY` و ۱۵۱ مفهوم از `MEDIUM`، معادل ۵۴۲ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) منحصراً به سطح `HARD` بدون تغییر در متون، یادداشت‌ها یا دسته‌بندی‌ها؛ تثبیت توزیع متقارن کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 1,819 مفهوم (3,638 رکورد - 23.10%)`، `MEDIUM: 3,473 مفهوم (6,946 رکورد - 44.10%)`، `HARD: 2,095 مفهوم (4,190 رکورد - 26.60%)` و `VERY_HARD: 488 مفهوم (976 رکورد - 6.20%)`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۶.۰ |
| D67 | **ارتقای کلمات مشابه ظاهری و آوایی با معنای متفاوت (Paronyms & Minimal Pairs) و عبارات و صرف‌های مشترک آن‌ها به سطح «سخت» (`HARD`) در هر دو جهت (`7875_v1.77.0`):** شناسایی ۲۲۸ مفهوم در سطوح آسان و متوسط شامل ۱. افعال هم‌ریشه/هم‌آوا و دارای صرف مشترک یا نزدیک (مانند `sentir`/`sentar`/`sentarse` با صرف‌های `siento`/`sienta`، `cantar`/`contar` با صرف `cuento`، `creer`/`crear` با صرف `creemos`، `llamar`/`llevar`/`llegar`/`llorar`/`llenar`، `pensar`/`pesar`/`pisar`/`posar`، `esperar`/`respirar`، `dormir`/`morir`، `comprar`/`comparar`، `volver`/`devolver`/`envolver`/`resolver`، `parecer`/`perecer`/`aparecer`، `beber`/`deber`، `perder`/`pedir`/`medir`، `saber`/`caber`، `secar`/`sacar`، `pegar`/`pagar`/`apagar`، `gastar`/`gustar`، `cubrir`/`abrir`، `salir`/`subir`)، ۲. واژگان با اختلاف یک یا دو حرف (`hombre`/`hambre`/`hombro`، `mejor`/`mujer`، `pollo`/`polo`، `cerca`/`cerdo`، `pecho`/`techo`، `queso`/`beso`/`peso`، `pelo`/`palo`، `oveja`/`abeja`/`oreja`، `caballo`/`cabello`، `plato`/`plata`، `vaso`/`paso`، `misa`/`masa`، `sopa`/`ropa`/`copa`، `piel`/`miel`، `cielo`/`celo`/`hielo`، `viejo`/`viaje`، `lento`/`lente`، `frente`/`fuente`/`puente`، `cuarto`/`cuatro`) و ۳. واژگان با تلفظ یا تکیه مشابه (`caro`/`carro`، `pero`/`perro`، `sonar`/`soñar`، `coser`/`cocer`، `cazar`/`casar`/`caza`/`caso`، `sábana`/`sabana`) و انتقال متقارن آن‌ها و عبارات کوتاه تا ۶ کلمه شامل آن‌ها (۵۲ مفهوم از `EASY` و ۱۷۶ مفهوم از `MEDIUM`، معادل ۴۵۶ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE`) به سطح `HARD`؛ تثبیت توزیع متقارن کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 1,767 مفهوم (3,534 رکورد - 22.44%)`، `MEDIUM: 3,297 مفهوم (6,594 رکورد - 41.87%)`، `HARD: 2,323 مفهوم (4,646 رکورد - 29.50%)` و `VERY_HARD: 488 مفهوم (976 رکورد - 6.20%)`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۷.۰ |
| D68 | **پالایش جامع سطح «آسان» و انتقال ۱,۵۵۶ مفهوم (اصطلاحات فنی خودرو و آیین‌نامه رانندگی DGT، واژگان کم‌کاربرد گیاهی/پزشکی/هواشناسی، تله‌های آوایی بین‌المللی و دوستان دروغین با فارسی) به سطح «سخت» (`HARD`) در هر دو جهت (`7875_v1.78.0`):** شناسایی و انتقال متقارن ۱,۵۵۶ مفهوم (۱,۱۸۱ مفهوم از `EASY`، ۳۷۴ مفهوم از `MEDIUM` و ۱ مفهوم `canónigos` از `VERY_HARD`؛ شامل ۴۵۰ تک‌واژه `WORD`، ۸۷۹ عبارت `PHRASE` و ۲۲۷ جمله `SENTENCE`، معادل ۳,۱۱۲ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) به سطح `HARD` در چهار محور: ۱. دوستان دروغین با فارسی و وام‌واژه‌های فرانسوی با معنای متفاوت در اسپانیایی (مانند `furgón`/`furgoneta` مشابه «فرقون»، `saco`، `bomba`، `pila`، `goma`، `mono`، `pasta`، `compresa`، `persiana`، `cómoda`، `lima`، `mango`، `pastilla`)، ۲. تله‌های آوایی بین‌المللی و انگلیسی و عبارات شامل آن‌ها (مانند `trayectoria` شبیه «تراکتور»، `fábrica`، `conductor`/`conducir`، `carrera`، `estación`، `dirección`، `colegio`، `librería`، `lectura`، `realizar`، `actual`، `sensible`، `compromiso`، `argumento`، `discutir`، `educado`، `pretender`، `recordar`، `soportar`، `atender`، `suceso`، `casualidad`، `receta`، `saldo`، `paro`، `borrar`)، ۳. واژگان کم‌کاربرد گیاهی و خوراکی (`canónigos` سنبل‌الطیب خوراکی/کاهوی کوهی، `cúrcuma`، `azafrán`، `berenjena`، `batata`، `semillas de lino`، `nueces de Brasil`)، پزشکی/آناتومی (`bronquio`، `deltoides`، `lóbulo`، `neurona`، `cesárea`، `cirrosis`، `faringitis`، `gastritis`، `antihistamínico`) و هواشناسی (`cúmulonimbos`، `nimboestratos`، `presión atmosférica`، `sensación térmica`)، و ۴. بیش از ۷۵۰ اصطلاح فنی خودرو و آیین‌نامه رانندگی DGT (`inmovilización`، `glorieta`، `calzada`، `arcén`، `alcoholemia`، `tacógrafo`، `catalizador`، `carburador`، `diferencial`، `salpicadero`، `reposacabezas`، `aminorar la marcha`، `fase de aproximación` و ...) با حفظ کلمات روزمره واقعی حمل‌ونقل (`taxi`، `autobús`، `tren`، `metro`، `avión`، `bicicleta`، `aeropuerto`، `calle`) در سطح `EASY`؛ ارتقای `SeedImporter.kt` برای اعمال خودکار ارتقای سختی بذر بر روی کارت‌های تمرین‌شده قبلی بدون تغییر در مرحله لایتنر (`stage`) یا زمان‌بندی مرور؛ و تثبیت توزیع متقارن کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 586 مفهوم (1,172 رکورد - 7.44%)`، `MEDIUM: 2,923 مفهوم (5,846 رکورد - 37.12%)`، `HARD: 3,879 مفهوم (7,758 رکورد - 49.26%)` و `VERY_HARD: 487 مفهوم (974 رکورد - 6.18%)`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۸.۰ |
| D69 | **بازبینی و کالیبراسیون ۴ سطحی پیش‌فرض واژگان (`EASY -> MEDIUM`، `EASY -> HARD`، `EASY -> VERY_HARD`، `MEDIUM -> HARD`، `MEDIUM -> VERY_HARD`) و اجرای قانون مطلق عدم کاهش سطح در هر دو جهت (`7875_v1.79.0`):** ممیزی و کالیبراسیون دقیق سطوح `EASY` و `MEDIUM` بر پایه ۵ انتقال مجاز و قانون غیرقابل‌مذاکره عدم کاهش سطح `HARD` و `VERY_HARD` (بازگرداندن `canónigos` به سطح اصلی `VERY_HARD` با `hasReachedVeryHard = true` و صفر مورد کاهش سطح نسبت به `1.77.0` و `1.78.0`)؛ ارتقای متقارن ۵۱۶ مفهوم (۱,۰۳۲ رکورد `difficultyStates` در دو جهت `NORMAL` و `REVERSE`) نسبت به نسخه ۱.۷۸.۰ شامل: ۸۹ مفهوم `EASY -> MEDIUM` (صفت‌ها، قیدها و واژگان غیرمبتدی نیازمند تمرین مانند `orgulloso`، `incómodo`، `extraño`، `peligroso`، `imposible`)، ۲۰ مفهوم `EASY -> HARD` (کلمات دارای تفاوت فرهنگی/معنایی یا مستعد تداخل مانند `jamón`، `manteca`، `tortilla`، `fresa`، `piña`، `grifo`، `enchufe`، `timbre`، `modales`)، ۵ مفهوم `EASY -> VERY_HARD` (وام‌واژه‌های بسیار کم‌کاربرد/تخصصی مانند `bonsái`، `yurt`، `cólera`، `bistec`)، ۳۵۸ مفهوم `MEDIUM -> HARD` (۱۹۹ واژه، عبارت و جمله دارای ساختار گرامری التزامی/شرطی/ضمایر مفعولی یا معنای غیرشفاف + ۱۵۹ تمرین صرف افعال بی‌قاعده، التزامی و هم‌آوا مانند `ir`/`ser`/`estar`/`tener`/`hacer`/`poder`/`poner`/`decir`/`venir`/`ver`/`dar`/`querer`) و ۴۳ مفهوم `MEDIUM -> VERY_HARD` (اصطلاحات کنایی، عامیانه، ضرب‌المثل‌ها و واژگان بسیار نادر مانند `alcaparras`، `berberecho`، `rodaballo`، `percebe`، `tío`/`tía`، `¡Qué guay!`، `Subirse por las paredes`، `Costar un ojo de la cara`)؛ اصلاح شرط `isPracticedSeedDifficultyUpgrade` در `SeedImporter.kt` به `seedDiff.current.ordinal > existingDiff.current.ordinal` جهت تضمین ارتقای امن کارت‌های تمرین‌شده بدون امکان کاهش سطح؛ و تثبیت توزیع متقارن کل ۱۵,۷۵۰ رکورد سختی روی `EASY: 472 مفهوم (944 رکورد - 5.99%)`، `MEDIUM: 2,611 مفهوم (5,222 رکورد - 33.16%)`، `HARD: 4,256 مفهوم (8,512 رکورد - 54.04%)` و `VERY_HARD: 536 مفهوم (1,072 رکورد - 6.81%)`. | تصمیم کارفرما / پیاده‌سازی ۱.۷۹.۰ |
| D70 | **افزودن گزینه «راهنمایی» و سرنخ هوشمند یادآوری در صفحه فلش‌کارت و آزمون (`FlashcardScreen.kt` و `QuizScreen.kt`):** تعبیه دکمه اختصاصی «راهنمایی» (`flashcard_hint_btn`) در نوار عملیات پایین فلش‌کارت (کنار «نمایش پاسخ») و دکمه آیکونی راهنما در هدر هر دو روی فلش‌کارت (رو و پشت کارت همراه با دکمه تلفظ صوتی `SpeakButton`)؛ طراحی موتور سرنخ هوشمند (`buildFlashcardHintInfo`) که بدون لو دادن کامل جواب، ساختار پاسخ (حرف شروع، تعداد کلمات و تعداد حروف)، الگوی پوشیده حروف (`و •   • • • •`) با قابلیت آشکارسازی تدریجی حرف‌به‌حرف («سرنخ بیشتر / حرف بعدی»)، نشانگر سرنخ درون‌کارتی روی فلش‌کارت، توضیحات کمکی داخل پرانتز، یادداشت‌های گرامری و دسته‌بندی موضوعی را در دیالوگ راهنما (در هر دو حالت فلش‌کارت و آزمون ۴ گزینه‌ای) نمایش می‌دهد و فایل پشتیبان موقت `docs/yadin-backup.json` را پس از همگام‌سازی کامل با سید اصلی حذف می‌کند. | تصمیم کارفرما / پیاده‌سازی ۱.۸۰.۰ |
| D71 | **فیلتر گزینشی صفحه «بررسی و اصلاح ورودی‌ها» (`ImportReviewScreen`) صرفاً برای مدخل‌های مشکل‌دار و رفع شکست کاذب پرانتزهای لاتین در `VocabularyParser`:** تعریف تابع معیار واحد `ParsedEntry.needsManualReview()` (`confidence < 0.90 || possibleCorrection != null || translations.isEmpty()`) تا در ورود دسته‌ای کلمات، مدخل‌های سالم دارای اطمینان ۹۰٪ تا ۱۰۰٪ وارد صفحه بازبینی دستی (`ImportReviewScreen`) نشوند و فقط مدخل‌های دارای مشکل یا ابهام نمایش داده شوند؛ حفظ ایندکس اصلی (`originalIndex`) هر مدخل جهت ادغام دقیق موارد تأیید/اصلاح‌شده در جایگاه اصلی، حذف موارد ردشده و پاک‌سازی هشدارهای برطرف‌شده بدون دست‌زدن به مدخل‌های سالم؛ و افزودن گارد `hasUnbalancedParentheses` در `VocabularyParser.splitPairDetailed` تا جداکننده‌های داخل پرانتز (مانند خط تیره در `قانون سه‌مرحله‌ای تغییر لاین (Retrovisor - Señal - Maniobra)`) به‌اشتباه به‌عنوان جداکننده واژه و ترجمه شکسته نشوند. | تصمیم کارفرما / پیاده‌سازی ۱.۸۱.۰ |
| D72 | **ادغام خودکار واژگان و عبارات مفرد و جمع اسپانیایی با حفظ فرم مفرد و انتقال فرم جمع به یادداشت (`TextUtilities`، `VocabularyAuditService`، `VocabularyParser`، `VocabularyRepository` و `vocabulary_seed.json`):** پیاده‌سازی موتور تشخیص قواعد جمع اسپانیایی (`-s` پس از مصوت، `-es` پس از صامت و `-z -> -ces` در تک‌واژه‌ها و عبارات اسمی تا ۵ کلمه مانند `Testigo` / `Testigos`، `Silla` / `Sillas`، `La luz de emergencia` / `Luces de emergencia` و `La señal de peligro` / `Señales de peligro` با استثناکردن جملات، ضمایر فاعلی و صرف‌های دوم‌شخص مفرد)؛ انتخاب خودکار فرم مفرد در `selectPreferredSpanishHeadword` (همراه با تبدیل حرف تعریف جمع `Los`/`Las` به `El`/`La`)، انتقال فرم جمع و ترجمه‌های آن به فیلد `note` در قالب `فرم جمع: <واژه جمع> (<ترجمه>)` (`formatPluralFormNote` و `mergeNotesWithPluralSupport`)، حفظ بالاترین مرحله مرور و بالاترین سطح دشواری در `VocabularyAuditService.applyAuditFixes`، و ادغام ۶۱ جفت مفرد/جمع در بانک پایه (`7814_v1.82.0`). | تصمیم کارفرما / پیاده‌سازی ۱.۸۲.۰ |
| D73 | **غنی‌سازی جامع ترجمه‌های فارسی تک‌واژه‌ها (`WORD`)، ادغام فرم‌های مذکر و مؤنث با خط کج (`/`) و نرمال‌سازی واژگان جمع به مفرد با انتقال فرم جمع به یادداشت بدون تغییر در سختی یا وضعیت مرور (`7801_v1.83.0`):** ۱. تکمیل معانی رایج، کاربردی و اصلی فارسی منحصراً برای مفاهیم تک‌واژه‌ای (`entryType == "WORD"`) در `vocabulary_seed.json` با افزودن ۱,۷۳۵ معنای جدید به ۱,۰۸۶ تک‌واژه (صفر تک‌واژه تک‌معنایی؛ حفظ ۱۰۰٪ دست‌نخورده بودن `PHRASE` و `SENTENCE` و عدم تغییر در `difficultyStates` و `learningStates`)؛ ۲. پیاده‌سازی توابع تشخیص و قالب‌بندی جفت‌های مذکر و مؤنث اسپانیایی (`isSpanishWordMasculineOfFeminine`، `isSpanishMasculineFemininePair`، `spanishGenderPartnerCandidateKeys` و `formatMasculineFeminineSlashHeadword` با لیست محافظتی `SPANISH_FALSE_GENDER_PAIRS` برای کلمات هم‌ریشه با معنای متفاوت مانند `libro`/`libra`، `plazo`/`plaza`، `cargo`/`carga` و `político`/`política`) در `TextUtilities.kt`، `VocabularyAuditService.kt`، `VocabularyParser.kt` و `VocabularyRepository.kt` جهت نمایش هر دو فرم مذکر و مؤنث در عنوان با خط کج (مانند `Hijo / hija`، `Rojo / roja` و `El director / la directora`)؛ ۳. ادغام ۱۱ جفت مفهوم مذکر/مؤنث و ۲ جفت مفرد/جمع اسلش‌دار (`Claro / clara` + `claros` و `el costo / el coste` + `los costes`) در بانک پایه (تثبیت روی ۷,۸۰۱ مفهوم و ۷۴ شناسه در `obsoleteConceptIds`)، استانداردسازی عنوان ۸۷ تک‌واژه انسانی/شغلی/صفتی به فرم دوگانه اسلش‌دار، و تبدیل ۵۵ تک‌واژه جمع قابل‌شمارش (`Canas -> Cana`، `Pecas -> Peca`، `Sillones -> Sillón`، `Las botas -> La bota`، `Las luces -> La luz` و ...) به فرم مفرد استاندارد با انتقال فرم جمع به یادداشت (`فرم جمع: ...`). | تصمیم کارفرما / پیاده‌سازی ۱.۸۳.۰ |
| D74 | **حذف دکمه‌های «چسباندن» و «نمونه» از تم و کد و افزودن منوی انتخاب سطح سختی واژگان در ورود گروهی (`ImportScreen.kt`، `CategoryDropdown.kt`، `YadinIcons.kt` و `VocabularyRepository.kt`):** ۱. حذف کامل دکمه‌های «چسباندن» (`import_btn_paste`) و «نمونه» (`import_btn_sample`)، متون نمونه (`import_sample_*`) و آیکون `pasteClipboard` از قرارداد آیکون‌های تم (`YadinIcons.kt`)، فایل‌های رشته‌ای دوزبانه (`strings.xml`) و صفحه ورود گروهی (`ImportScreen.kt`)؛ ۲. طراحی کامپوننت استاندارد `ExposedDifficultyDropdown` هم‌ساختار با `ExposedCategoryDropdown` جهت انتخاب سطح سختی کلمات (`آسان`، `متوسط`، `سخت`، `خیلی سخت` با رنگ و آیکون معنایی اختصاصی هر سطح) پیش از پردازش متن و در بخش پیش‌نمایش استخراج؛ ۳. نمایش نشان سطح سختی (`DifficultyBadge`) روی کارت‌های پیش‌نمایش و گزارش خلاصه ورود (`ImportSummary`) و اعمال سطح سختی انتخاب‌شده برای هر دو جهت کارت (`NORMAL` و `REVERSE`) در `VocabularyRepository.importParsedEntries` و `addWord`. | تصمیم کارفرما / پیاده‌سازی ۱.۸۴.۰ |
| D75 | **افزودن قابلیت ناوبری و مرور کارت‌های قبلی و بعدی در فلش‌کارت (`FlashcardScreen.kt`، `ReviewViewModel.kt` و `MainViewModel.kt`):** ۱. نگهداری تاریخچه پاسخ‌های ثبت‌شده فلش‌کارت در نشست جاری (`flashcardUserAnswers: Map<Int, FlashcardAnswerRecord>`) شامل وضعیت درست/غلط و کیفیت انتخابی در حالت SM-2/FSRS؛ ۲. افزودن نوار شماره‌دار بالای صفحه (`LazyRow`) مشابه آزمون چهارگزینه‌ای با رنگ‌بندی کارت جاری، پاسخ درست و پاسخ نادرست و امکان پرش مستقیم به هر کارت (`goToFlashcard`)؛ ۳. افزودن دکمه‌های ناوبری «قبلی» و «کارت بعدی / مشاهده نتیجه مرور» (`previousFlashcard` و `nextFlashcard`) و نمایش وضعیت پاسخ ثبت‌شده به صورت مرور (همراه با امکان پشت‌ورو کردن کارت، پخش صوت و مشاهده راهنما بدون تغییر نمره قبلی) هنگام بازگشت به کارت‌های حل‌شده. | تصمیم کارفرما / پیاده‌سازی ۱.۸۵.۰ |
| D76 | **به‌روزرسانی بانک پایه (`vocabulary_seed.json`) و همگام‌سازی خودکار دیتابیس (`SeedImporter.kt`) از فایل پشتیبان جدید (`docs/yadin-backup.json`) (`8189_v1.86.0`):** ارتقای بانک پایه به ۸,۱۸۹ مفهوم فعال (افزودن ۴۰۶ مفهوم جدید و ادغام/حذف ۱۸ مفهوم تکراری؛ شامل ۲,۰۵۶ تک‌واژه `WORD`، ۴,۲۲۰ عبارت `PHRASE` و ۱,۹۱۳ جمله `SENTENCE`)، ۲۳,۳۶۹ رکورد محتوا (۸,۱۸۹ مدخل اسپانیایی با ۲۲۷ یادداشت مفرد/جمع و توضیح واژه + ۱۵,۱۸۰ ترجمه فارسی پالایش‌شده)، ۸,۲۷۱ نگاشت دسته‌بندی موضوعی در ۱۲ دسته‌بندی، ۱۶,۳۷۸ رکورد وضعیت دشواری (`difficultyStates`) و ۸۶ شناسه منسوخ (`obsoleteConceptIds`)؛ و ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "8189_v1.86.0"`) برای همگام‌سازی کامل متون، ترجمه‌ها، یادداشت‌ها، دسته‌بندی‌ها و سطوح دشواری در دیتابیس محلی. | تصمیم کارفرما / پیاده‌سازی ۱.۸۶.۰ |
| D77 | **افزودن ۵۷۴ مفهوم واژگانی جدید سطح A1 از فایل `docs/es-a1-vocabulary-list.csv` به بانک پایه (`vocabulary_seed.json`) و پاک‌سازی فایل‌های موقت (`8763_v1.87.0`):** ۱. پالایش ۱,۰۰۰ ردیف فایل `docs/es-a1-vocabulary-list.csv`، حفظ کامل و دست‌نخورده ماندن ۴۰۵ واژه موجود در دیتابیس، و ادغام فرم‌های مؤنث/جمع/تکراری داخل لیست با اعمال قانون ادغام مذکر و مؤنث با خط کج (`/`) در عنوان (مانند `el señor / la señora`، `el esposo / la esposa`، `el abuelo / la abuela`، `santo / santa`، `primero / primera`، `el amo / la ama`) و ثبت فرم جمع در فیلد یادداشت (`فرم جمع: ...` برای ۳۱۶ مدخل جدید)؛ ۲. افزودن ۵۷۴ مفهوم جدید تک‌واژه‌ای (`WORD`) همراه با ۲,۱۰۲ ترجمه فارسی رایج و چندمعنایی (افزایش مجموع به ۸,۷۶۳ مفهوم، ۲۶,۰۴۵ رکورد محتوا شامل ۸,۷۶۳ مدخل اسپانیایی و ۱۷,۲۸۲ ترجمه فارسی، ۸,۸۴۵ نگاشت دسته‌بندی و ۱۷,۵۲۶ رکورد وضعیت دشواری)؛ ۳. تنظیم سطح دشواری اولیه تمامی ۵۷۴ واژه جدید بر روی `EASY` در هر دو جهت `NORMAL` و `REVERSE` (افزایش رکوردهای `EASY` به ۲,۸۷۵) و تخصیص هر واژه به دسته‌بندی موضوعی منطبق یا دسته‌بندی «عمومی»؛ ۴. ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "8763_v1.87.0"` و حد آستانه `totalCount < 8700`) و حذف کامل فایل‌های موقت و مرده (`docs/es-a1-vocabulary-list.csv` و `docs/yadin-backup.json`). | تصمیم کارفرما / پیاده‌سازی ۱.۸۷.۰ |
| D78 | **افزودن ۷۵۰ مفهوم واژگانی جدید سطح A2 از فایل `docs/es-a2-vocabulary-list.csv` به بانک پایه (`vocabulary_seed.json`) و پاک‌سازی فایل موقت (`9513_v1.88.0`):** ۱. پالایش ۱,۰۰۰ ردیف فایل `docs/es-a2-vocabulary-list.csv`، حفظ کامل و دست‌نخورده ماندن ۲۴۴ واژه موجود در دیتابیس (بدون هیچ تغییر در سطح سختی یا وضعیت یادگیری)، و ادغام ۶ جفت مؤنث/جمع درون‌لیستی (`la dama` + `las damas`، `vario / varia` + `varios`، `el príncipe / la princesa`، `izquierdo / izquierda`، `cien / ciento` و `tercero / tercera`) با اعمال قانون ادغام مذکر و مؤنث با خط کج (`/`) در عنوان و ثبت فرم جمع در فیلد یادداشت (`فرم جمع: ...` برای ۵۰۹ مدخل جدید، افزایش کل یادداشت‌های اسپانیایی به ۱,۰۵۲ مورد)؛ ۲. افزودن ۷۵۰ مفهوم جدید تک‌واژه‌ای (`WORD`) همراه با ۲,۲۳۵ ترجمه فارسی رایج و چندمعنایی (افزایش مجموع به ۹,۵۱۳ مفهوم شامل ۳,۳۸۰ تک‌واژه `WORD`، ۴,۲۲۰ عبارت `PHRASE` و ۱,۹۱۳ جمله `SENTENCE`، ۲۹,۰۳۰ رکورد محتوا شامل ۹,۵۱۳ مدخل اسپانیایی و ۱۹,۵۱۷ ترجمه فارسی، ۹,۵۹۵ نگاشت دسته‌بندی و ۱۹,۰۲۶ رکورد وضعیت دشواری)؛ ۳. تنظیم سطح دشواری اولیه تمامی ۷۵۰ واژه جدید بر روی `EASY` در هر دو جهت `NORMAL` و `REVERSE` (افزایش رکوردهای `EASY` به ۴,۳۷۵) و تخصیص هر واژه به دسته‌بندی موضوعی منطبق (`افعال پایه: ۲۰۷`، `مکالمه روزمره: ۱۷۶`، `عمومی: ۱۴۴`، `کار و شغل: ۶۵`، `وسایل خانه: ۴۲`، `سفر و ورزش: ۳۱`، `بدن و پزشکی: ۲۶`، `حمل و نقل: ۱۷`، `غذا: ۱۷`، `اعداد و تاریخ: ۱۵` و `خانواده: ۱۰`)؛ ۴. ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "9513_v1.88.0"` و حد آستانه `totalCount < 9400`) و حذف کامل فایل موقت `docs/es-a2-vocabulary-list.csv`. | تصمیم کارفرما / پیاده‌سازی ۱.۸۸.۰ |
| D79 | **افزودن ۸۰۴ مفهوم واژگانی جدید سطح B1 از فایل `docs/es-b1-vocabulary-list.csv` به بانک پایه (`vocabulary_seed.json`) با سطح دشواری «متوسط» (`MEDIUM`) و پاک‌سازی فایل موقت (`10317_v1.89.0`):** ۱. پالایش ۱,۰۰۰ ردیف فایل `docs/es-b1-vocabulary-list.csv`، حفظ کامل و دست‌نخورده ماندن ۱۹۴ واژه موجود در دیتابیس (بدون هیچ تغییر در سطح سختی یا وضعیت یادگیری)، و ادغام ۲ جفت مفرد/جمع درون‌لیستی (`la nota` + `las notas` و `la pata` + `las patas`) با اعمال قانون ادغام مذکر و مؤنث با خط کج (`/`) در عنوان (مانند `el músico / la música`، `el cuñado / la cuñada`، `el periodista / la periodista`، `el enfermero / la enfermera`، `el ingeniero / la ingeniera`) و ثبت فرم جمع در فیلد یادداشت (`فرم جمع: ...` برای ۶۰۱ مدخل جدید، افزایش کل یادداشت‌های اسپانیایی به ۱,۶۵۳ مورد)؛ ۲. افزودن ۸۰۴ مفهوم جدید تک‌واژه‌ای (`WORD`) همراه با ۱,۸۸۳ ترجمه فارسی رایج و چندمعنایی (افزایش مجموع به ۱۰,۳۱۷ مفهوم شامل ۴,۱۸۴ تک‌واژه `WORD`، ۴,۲۲۰ عبارت `PHRASE` و ۱,۹۱۳ جمله `SENTENCE`، ۳۱,۷۱۷ رکورد محتوا شامل ۱۰,۳۱۷ مدخل اسپانیایی و ۲۱,۴۰۰ ترجمه فارسی، ۱۰,۳۹۹ نگاشت دسته‌بندی و ۲۰,۶۳۴ رکورد وضعیت دشواری)؛ ۳. تنظیم سطح دشواری اولیه تمامی ۸۰۴ واژه جدید بر روی `MEDIUM` در هر دو جهت `NORMAL` و `REVERSE` (افزایش رکوردهای `MEDIUM` به ۶,۸۱۶) و تخصیص هر واژه به دسته‌بندی موضوعی منطبق (`افعال پایه: ۱۶۹`، `مکالمه روزمره: ۱۶۹`، `عمومی: ۱۴۰`، `کار و شغل: ۱۱۲`، `وسایل خانه: ۷۲`، `سفر و ورزش: ۴۳`، `بدن و پزشکی: ۲۹`، `غذا: ۲۶`، `حمل و نقل: ۱۹`، `خانواده: ۱۷` و `اعداد و تاریخ: ۸`)؛ ۴. ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "10317_v1.89.0"` و حد آستانه `totalCount < 10200`) و حذف کامل فایل موقت `docs/es-b1-vocabulary-list.csv`. | تصمیم کارفرما / پیاده‌سازی ۱.۸۹.۰ |
| D80 | **افزودن ۱,۷۶۸ مفهوم واژگانی جدید سطح B2 از فایل `docs/es-b2-vocabulary-list.csv` به بانک پایه (`vocabulary_seed.json`) با سطح دشواری «سخت» (`HARD`) و پاک‌سازی فایل موقت (`12085_v1.90.0`):** ۱. پالایش ۲,۰۰۰ ردیف فایل `docs/es-b2-vocabulary-list.csv`، حفظ کامل و دست‌نخورده ماندن واژگان موجود در دیتابیس، غنی‌سازی مفاهیم موجود (`densa`/`denso` و `Específica`/`específico`)، و ادغام فرم‌های مؤنث/جمع درون‌لیستی (`el barón / la baronesa`، `el futuro / futura`، `los pantalones / el pantalón`، `matemático / las matemáticas` و `el montón / los montones`) با اعمال قانون ادغام مذکر و مؤنث با خط کج (`/`) در عنوان و ثبت فرم جمع در فیلد یادداشت (`فرم جمع: ...` برای ۱,۱۷۹ مدخل جدید، افزایش کل یادداشت‌های اسپانیایی به ۲,۸۳۲ مورد)؛ ۲. افزودن ۱,۷۶۸ مفهوم جدید تک‌واژه‌ای (`WORD`) همراه با ۴,۵۰۲ ترجمه فارسی رایج و چندمعنایی بدون کاراکتر اسلش (افزایش مجموع به ۱۲,۰۸۵ مفهوم شامل ۵,۹۵۲ تک‌واژه `WORD`، ۴,۲۲۰ عبارت `PHRASE` و ۱,۹۱۳ جمله `SENTENCE`، ۳۷,۹۸۷ رکورد محتوا شامل ۱۲,۰۸۵ مدخل اسپانیایی و ۲۵,۹۰۲ ترجمه فارسی، ۱۲,۱۶۷ نگاشت دسته‌بندی و ۲۴,۱۷۰ رکورد وضعیت دشواری)؛ ۳. تنظیم سطح دشواری اولیه تمامی ۱,۷۶۸ واژه جدید بر روی `HARD` در هر دو جهت `NORMAL` و `REVERSE` (افزایش مفاهیم `HARD` به ۵,۹۵۷ معادل ۱۱,۹۱۴ رکورد در دو جهت) و تخصیص هر واژه به دسته‌بندی موضوعی منطبق؛ ۴. ارتقای `SeedImporter.kt` (`CURRENT_SEED_VERSION = "12085_v1.90.0"` و حد آستانه `totalCount < 12000`) و حذف کامل فایل موقت `docs/es-b2-vocabulary-list.csv`. | تصمیم کارفرما / پیاده‌سازی ۱.۹۰.۰ |

</details>

<details>
<summary>تصمیم‌های 81 تا 101</summary>

| شناسه | تصمیم یا ارجاع به قاعدهٔ فعلی | منبع |
|---|---|---|
| D81 | **انتخاب چندگانه دسته‌بندی‌های موضوعی در تنظیمات جلسه مرور (`ReviewSetupScreen.kt` و `ExposedMultiCategoryDropdown`):** ارتقای فیلتر «دسته‌بندی موضوعی» در صفحه تنظیمات مرور از حالت تک‌گزینه‌ای به چندانتخابی (`selectedCategoryIds: Set<String>`) با کامپوننت اختصاصی `ExposedMultiCategoryDropdown`؛ امکان انتخاب هم‌زمان چند دسته‌بندی با چک‌باکس داخل منوی کشویی، گزینه «همه دسته‌بندی‌ها»، دکمه تأیید انتخاب و نمایش چیپ‌های قابل‌حذف (`FlowRow`) در زیر منو، و اتصال مستقیم مجموعه دسته‌های انتخابی به `ReviewFilters.categoryIds` جهت شمارش زنده و ساخت جلسه مرور. | تصمیم کارفرما / پیاده‌سازی ۱.۹۱.۰ |
| D82 | **پاک‌سازی، تفکیک و حذف جامع ترجمه‌های فارسی تکراری، ادغامی و ترکیبی در بانک واژگان (`vocabulary_seed.json`) و موتور پالایش (`TextUtilities.kt` و `SeedImporter.kt`) (`12085_v1.92.0`):** ۱. تفکیک ترجمه‌های چندبخشی حاوی ویرگول و اسلش (خارج از پرانتز) به معانی مستقل و پاک‌سازی برچسب‌های جنسیتی/نقش دستوری زائد ناشی از ادغام؛ ۲. حذف تکراری‌های دقیق، نیم‌فاصله‌ای و جابه‌جایی واژگانی (`بازپخش و تکرار` / `تکرار و بازپخش`)؛ ۳. ادغام تعاریف پرانتزی موازی با پایه یکسان (مانند چند تعریف پرانتزی تکراری برای `کفی سواره‌رو (...)` و `برگ سبز خودرو (...)`)؛ ۴. حذف ترجمه‌های جمع تکراری به‌جامانده از ادغام کلمات جمع در حضور فرم مفرد (`چراغ‌ها`، `نظرات`، `جوایز`، `کیک‌ها`، `شیرینی‌ها`) و پیشوندهای طبقه‌بندی تکراری (`میوه ...`، `ادویه ...` در حضور خود واژه)؛ ۵. حذف عبارات ترکیبیِ هم‌پوشان (`A و/یا B` زمانی که اجزای آن در همان مفهوم وجود دارند مانند `هوش و عقل` در حضور `هوش` و `عقل`، یا دو عبارت ترکیبی با جزء مشترک مانند `باوفا و صادق` و `باوفا و صدیق`)؛ ۶. بازشماری پیوسته `translationIndex` از `0` تا `n-1` برای تمامی ۱۲,۰۸۵ مفهوم (تثبیت روی ۲۵,۶۱۶ ترجمه فارسی و ۳۷,۷۰۱ رکورد محتوا بدون تغییر در سایر بخش‌ها) و ارتقای `SeedImporter.kt` (`12085_v1.92.0`). | تصمیم کارفرما / پیاده‌سازی ۱.۹۲.۰ |
| D83 | **ادغام ۳۷ جفت تکراری واقعی در بانک پایه (`vocabulary_seed.json`)، حفظ تمایز واژگان تعجبی/ندایی، و رفع کامل تشخیص‌های کاذب در موتور «بررسی، پالایش و ادغام» (`VocabularyAuditService.kt`، `TextUtilities.kt` و `SeedImporter.kt`) (`12048_v1.93.0` / `1.93.1`):** ۱. شناسایی و ادغام ۳۷ جفت تکراری واقعی بین بانک اولیه و واژگان جدید A1–B2 شامل ۸ جفت هم‌ریشه/املایی (`de repente`، `¡Ay!`/`¡ay!`، `quizá / quizás`/`Quizás`، `adonde / adónde`/`adónde`، `la vacación / las vacaciones`، `el monje / la monja`، `Estoy resfriado / resfriada.` و `la esperanza`/`la esperana`)، ۱۶ جفت مفرد و جمع (`el daño`/`Daños`، `la enfermedad`/`Enfermedades`، `la herramienta`/`Herramientas`، `el pañuelo`/`pañuelos`، `la advertencia`/`Advertencias`، `el animal`/`Animales`، `la dimensión`/`Dimensiones`، `la flecha`/`Flechas`، `la fractura`/`Fracturas`، `el medicamento`/`Medicamentos`، `la pantalla`/`Pantallas`، `el demonio`/`demonios`، `el dado`/`dados`، `la tontería`/`tonterías`، `inútil`/`inútiles` و `todo / toda`/`Todos`) و ۱۳ جفت جمله مذکر و مؤنث گوینده (`Me siento solo / sola.`، `Estoy solo / sola.`، `Estoy lleno / llena.`، `Estoy asustado / asustada.`، `Estoy contento / contenta.`، `Estoy enojado / enojada.`، `Estoy enfadado / enfadada.`، `Estoy preocupado / preocupada.`، `Estoy cansado / cansada.`، `Estoy agotado / agotada.`، `Estoy aburrido / aburrida.`، `Estoy sorprendido / sorprendida.` و `Estoy nervioso / nerviosa.`) همراه با اصلاح ۴ مورد نگارشی (`la cuba`، `ejercito`، `el ancla`، `¡diablos!` و `¡ca!`) و افزودن ۳۷ شناسه ادغام‌شده به `obsoleteConceptIds` (مجموع ۱۲۳ شناسه منسوخ؛ تثبیت بانک پایه روی ۱۲,۰۴۸ مفهوم فعال، ۲۵,۵۶۲ ترجمه فارسی، ۳۷,۶۱۰ رکورد محتوا و ۲۴,۰۹۶ وضعیت دشواری)؛ ۲. حفظ استقلال واژگان تعجبی و ندایی (`¡Increíble!`، `¡Tranquilo!`، `¡Fuego!`، `¡Jesús!`، `¡Maravilloso!`، `¡Magnífico!`) از فرم عادی صفت/اسم با گسترش گارد `hasToneConflict` در تمامی گام‌های `partitionDuplicateGroups`؛ ۳. رفع کامل تشخیص‌های کاذب در `TextUtilities` و `VocabularyAuditService` شامل اصلاح الگوهای نیم‌فاصله برای کلمات ختم‌شده به `بها`/`نهایت`/`نشده` و `آبکشی`، بسط پسوندهای اختصاری اسلش‌دار (`doscientos/as`، `magnífico/a` به فرم کامل کلمه)، افزودن لیست‌های محافظتی `SPANISH_FALSE_PLURAL_PAIRS` (`bien`/`bienes`، `celo`/`celos` و ...) و `SPANISH_DISTINCT_NEAR_SPELLING_PAIRS`، تکمیل `SPANISH_FALSE_GENDER_PAIRS` (`indio`/`india` vs `la India`، `músico`/`música` vs `la música`، `físico`/`física` vs `la física` و ...)، حذف تطابق زیررشته‌ای کاذب (`هند` در `هندی` و `موسیقی` در `موسیقی‌دان`) از `hasPersianTranslationOverlap` همراه با خنثی‌سازی شاخص‌های جنسیتی مستقل (`خانم`/`آقا`/`مؤنث`/`مذکر`) در `neutralizePersianGenderTerms` و پشتیبانی از `usted`/`ustedes` در `isSubjectPronounVerbDrill`؛ ۴. ارتقای `SeedImporter.kt` (`12048_v1.93.0`) برای حذف کامل رکوردهای فرزند مفاهیم منسوخ تمرین‌نشده. | تصمیم کارفرما / پیاده‌سازی ۱.۹۳.۰ و ۱.۹۳.۱ |
| D84 | **همگام‌سازی کامل بانک پایه (`vocabulary_seed.json`) با فایل پشتیبان جدید `docs/yadin-backup.json` (`12362_v1.94.1`)، افزودن ۳۱۴ مفهوم جدید، ادغام ۳۶ مفهوم تکراری، پاک‌سازی یادداشت‌های کاذب و ارتقای `SeedImporter.kt` با انتقال خودکار پیشرفت:** ۱. استخراج و افزودن ۳۱۴ مفهوم واژگانی جدید از فایل پشتیبان و ادغام ۳۶ مفهوم تکراری با شناسه‌های استاندارد بانک پایه (افزودن ۳۶ شناسه به `obsoleteConceptIds` با مجموع ۱۵۹ شناسه منسوخ؛ تثبیت بانک پایه روی **۱۲,۳۶۲ مفهوم فعال** شامل `WORD`: ۶,۱۰۳، `PHRASE`: ۴,۳۴۷ و `SENTENCE`: ۱,۹۱۲، **۲۶,۲۶۰ ترجمه فارسی**، **۳۸,۶۲۲ رکورد محتوا**، **۱۲,۲۱۴ نگاشت دسته‌بندی** و **۲۴,۷۲۴ وضعیت دشواری متقارن** با صفر خطای ممیزی در `testSeedJsonHasZeroAuditIssues`)؛ ۲. پاک‌سازی تمام یادداشت‌های کاذب `فرم جمع:` به‌جامانده از ادغام‌های نادرست قبلی و ۲۱ یادداشت شماره‌دار/قدیمی مخدوش با حفظ ۳۴ یادداشت جمع معتبر جدید؛ ۳. افزودن لیست کلمات دارای تیلده تمایزدهنده اسپانیایی (`SPANISH_DIACRITICAL_TILDE_KEYS`: `cuando`/`cuándo`، `como`/`cómo`، `cual`/`cuál` و ...) و اولویت شناسه قدیمی‌تر (`createdAt`) در `VocabularyAuditService.kt`، افزودن جفت متمایز `material`/`materia` و اصلاح قاعده نیم‌فاصله برای `سازهای` در `TextUtilities.kt`؛ ۴. ارتقای `SeedImporter.kt` (`12362_v1.94.1` و `totalCount < 12300`) برای انتقال خودکار وضعیت یادگیری، سطح دشواری و تاریخچه مرور از شناسه‌های منسوخ/تکراری به شناسه اصلی بانک پایه پیش از حذف قطعی آن‌ها و بازنویسی یادداشت‌های کاذب قدیمی در گوشی کاربر، و حذف فایل موقت `docs/yadin-backup.json`. | تصمیم کارفرما / پیاده‌سازی ۱.۹۴.۰ و ۱.۹۴.۱ |
| D85 | **همگام‌سازی کامل بانک پایه واژگان با پشتیبان جدید (`docs/yadin-custom-backup.json`)، افزودن ۲۳۶ مفهوم جدید (تثبیت روی ۱۲,۵۹۸ مفهوم فعال) و ارتقای `SeedImporter.kt` به `12598_v1.95.0`:** ۱. استخراج و ادغام کامل داده‌های پشتیبان جدید شامل ۲۳۶ مفهوم واژگانی جدید، ثبت ادغام‌های معتبر صورت‌گرفته روی گوشی (`Autopista / Autovía`، `Motocicleta / Moto`، `Práctico / Examen práctico` و `Cilindrada / Centímetros cúbicos`) و ارتقای شناسه‌های منسوخ به ۱۶۳ مورد؛ ۲. تثبیت بانک پایه واژگان (`vocabulary_seed.json`) روی **۱۲,۵۹۸ مفهوم فعال** (`WORD`: ۶,۱۵۳، `PHRASE`: ۴,۴۶۹، `SENTENCE`: ۱,۹۷۶)، **۲۷,۰۷۸ ترجمه فارسی پالایش‌شده**، **۳۹,۶۷۶ رکورد محتوا**، **۱۲,۲۰۷ نگاشت دسته‌بندی** و **۲۵,۱۹۶ وضعیت دشواری متقارن** با تأیید صحت ۱۰۰٪ و صفر مورد خطا یا تکراری در `testSeedJsonHasZeroAuditIssues`؛ ۳. ارتقای `CURRENT_SEED_VERSION = "12598_v1.95.0"` و حد آستانه `totalCount < 12500` در `SeedImporter.kt` همراه با انتقال خودکار پیشرفت مطالعه؛ ۴. حذف فایل موقت پشتیبان. | تصمیم کارفرما / پیاده‌سازی ۱.۹۵.۰ |
| D86 | **اصلاح عنوان نادرست «`El perdón / la perdona`» به «`El perdón`»، افزودن جفت هم‌ریشه کاذب به `SPANISH_FALSE_GENDER_PAIRS` و ارتقای `SeedImporter.kt` به `12598_v1.95.1`:** ۱. تصحیح عنوان اسم مذکر اسپانیایی از ترکیب نادرست «`El perdón / la perdona`» به فرم استاندارد «`El perdón`» در بانک پایه واژگان و حذف ترجمه فعلی نامرتبط «`می‌بخشد (سوم‌شخص مفرد)`»؛ ۲. افزودن جفت «`perdon` به `perdona`» به لیست محافظتی `SPANISH_FALSE_GENDER_PAIRS` در `TextUtilities.kt` جهت جلوگیری از ادغام کاذب اسم «`El perdón`» با فعل صرف‌شده «`perdona`» به عنوان جفت مذکر/مؤنث در الگوریتم پالایش؛ ۳. ارتقای `CURRENT_SEED_VERSION = "12598_v1.95.1"` در `SeedImporter.kt` جهت ادغام خودکار و قطعی کارت تکراری «`perdón`» موجود در گوشی با کارت استاندارد «`El perdón`» و تثبیت دقیق ۱۲,۵۹۸ واژه خالص. | تصمیم کارفرما / پیاده‌سازی ۱.۹۵.۱ |
| D87 | **تفکیک پویای فیلترهای منبع کلمات در صفحه تنظیمات مرور (`ReviewSetupScreen.kt`) بر اساس الگوریتم انتخاب‌شده در تنظیمات (`SpacedRepetitionAlgorithm` و `SmartPracticeFilter`):** ۱. در صورت انتخاب الگوریتم «یادین» (`YADIN`) در تنظیمات، در بخش «منبع کلمات و تکرار فاصله‌دار» صفحه مرور صرفاً ۵ فیلتر لایتنر (`روزانه`، `هفتگی`، `ماهانه`، `تصادفی` و `یادگرفته`) نمایش داده می‌شوند و کارت‌های مرور هوشمند `SM-2` و `FSRS` نمایش داده نمی‌شوند؛ ۲. در صورت انتخاب الگوریتم‌های هوشمند `FSRS` یا `SM-2` در تنظیمات، ۵ فیلتر لایتنر حذف شده و به جای آن‌ها ۳ فیلتر وضعیت تمرین (`SmartPracticeFilter.ALL` کل کلمات، `SmartPracticeFilter.PRACTICED` تمرین‌شده‌ها، و `SmartPracticeFilter.UNPRACTICED` تمرین‌نشده‌ها) نمایش داده می‌شوند و کوئری‌های `LearningDao` (`countFilteredCandidates` و `getFilteredCandidateConceptIds`) مستقیماً بر اساس `practiceFilter` فیلتر می‌شوند. | تصمیم کارفرما / پیاده‌سازی ۱.۹۶.۰ |
| D88 | **به‌روزرسانی مقادیر پیش‌فرض تنظیمات برنامه (`SettingsRepository.kt`، `SettingsViewModel.kt` و `Enums.kt`):** تنظیم مقادیر پیش‌فرض برنامه بر روی: ۱. آستانه پاسخ‌های متوالی تغییر سطح سختی (`difficultyThreshold = 2`)؛ ۲. الگوریتم زمان‌بندی مرور پیش‌فرض (`reviewAlgorithm = FSRS`) با نرخ هدف ماندگاری حافظه (`fsrsDesiredRetention = 0.90`)؛ ۳. جهت پیش‌فرض مطالعه (`appLanguageDirection = NORMAL` / `activePair = es-fa`) و زبان رابط کاربری (`uiLanguage = fa`)؛ ۴. فعال‌سازی دکمه تلفظ صوتی (`ttsEnabled = true`)، پخش خودکار تلفظ در شروع کارت (`ttsAutoPlay = true`) و سرعت خوانش (`ttsSpeechRate = 1.0f`)؛ ۵. عدم نمایش دسته‌بندی روی کارت مرور (`showCategoryInReview = false`)، حالت مرور پیش‌فرض فلش‌کارت تعاملی (`defaultReviewMode = FLASHCARD`)، سطح پیش‌فرض آزمون مبتدی (`defaultQuizLevel = BEGINNER`) و رفتن خودکار به سؤال بعدی آزمون روی ۵ ثانیه (`quizAutoAdvanceSeconds = 5`). | تصمیم کارفرما / پیاده‌سازی ۱.۹۷.۰ |
| D89 | **بازنگری و طبقه‌بندی دقیق سطح دشواری ۴۱۴ واژه، اصطلاح و جمله آخر بانک پایه (`vocabulary_seed.json`) و ارتقای `SeedImporter.kt` به `12598_v1.98.0`:** ۱. بررسی تخصصی ۴۱۴ مفهوم دارای سطح دشواری `EASY` در انتهای بانک واژگان (`concepts[12048:]`، اضافه‌شده به‌صورت گروهی با سطح آسان) بدون هیچ‌گونه تغییر در متن اسپانیایی، ترجمه فارسی، یادداشت، دسته‌بندی یا نوع مدخل؛ ۲. تثبیت ۱۱۲ مفهوم واقعاً پایه (A1/A2) در سطح `EASY` و ارتقای ۳۰۲ مفهوم (۶۰۴ رکورد متقارن در هر دو جهت `NORMAL` و `REVERSE`) به سطوح واقعی شامل ۱۸۵ مفهوم در سطح `MEDIUM` (متوسط)، ۱۰۲ مفهوم در سطح `HARD` (سخت) و ۱۵ مفهوم در سطح `VERY_HARD` (خیلی سخت؛ شامل کدهای تخصصی طبقه‌بندی خودروها `M1`/`M2`/`M3`/`N1`/`MMA`/`Damero`، اصطلاحات عامیانه نادر `Debuten`/`Dar canguelo`/`Lorenzo` و ضرب‌المثل‌های ادبی/جملات چندبندی پیچیده)؛ ۳. توزیع جدید سطح دشواری کل ۱۲,۵۹۸ مفهوم فعال بانک پایه در هر جهت: `EASY: 2,292`، `MEDIUM: 3,506`، `HARD: 6,256` و `VERY_HARD: 544` (مجموعاً ۲۵,۱۹۶ رکورد `difficultyStates`)؛ ۴. ارتقای `CURRENT_SEED_VERSION = "12598_v1.98.0"` در `SeedImporter.kt` جهت همگام‌سازی خودکار سطوح دشواری جدید در گوشی کاربر هنگام به‌روزرسانی. | تصمیم کارفرما / پیاده‌سازی ۱.۹۸.۰ |
| D90 | **کالیبراسیون و ارتقای پله‌های عددی دستاوردهای واژگانی (`VOCABULARY` و `RETENTION`) متناسب با بانک ۱۲,۵۹۸ کلمه‌ای (`Enums.kt`، `ReviewRepository.kt` و `strings.xml`):** ارتقای ۴ سطح برنز، نقره، طلا و پلاتین در دو شاخه وابسته به تعداد واژگان شامل «دایره کلمات» (`FIRST_TEN_WORDS`، `VOCABULARY_BUILDER`، `VOCABULARY_MASTER`، `VOCABULARY_LEGEND`) و «کلمات یادگرفته لایتنر» (`LONG_TERM_MEMORY`، `RETENTION_SILVER`، `RETENTION_GOLD`، `RETENTION_PLATINUM`) از مقادیر قبلی (`100، 500، 2,000، 5,000`) به **`250، 1,500، 5,000، 10,000` واژه** با حفظ پله‌های سه شاخه «رگبار و مداومت» (`7، 30، 100، 365` روز)، «کلمات سخت» (`10، 50، 150، 500` واژه) و «مهارت آزمون» (`5، 20، 50، 100` آزمون با نمره کامل). | تصمیم کارفرما / پیاده‌سازی ۱.۹۹.۰ |
| D91 | **حذف کلمات غیرسررسید از آمار فیلترها و صف مرور در صفحه تنظیمات مرور (`LearningDao.kt`، `ReviewRepository.kt`، `ReviewViewModel.kt` و `ReviewSetupScreen.kt`):** ۱. اعمال قطعی شرط تاریخ سررسید (`(ls.stage != 'LEARNED' AND (ls.nextReviewDay IS NULL OR ls.nextReviewDay <= :todayDayString)) OR (ls.stage = 'LEARNED' AND (ls.sm2Repetitions > 0 OR ls.fsrsReps > 0) AND ls.nextReviewDay IS NOT NULL AND ls.nextReviewDay <= :todayDayString)`) بر روی فیلتر «تمرین‌شده‌ها» (`PRACTICED`) همانند «کل کلمات» (`ALL`) در `getFilteredCandidateConceptIds` و `countFilteredCandidates` تا هیچ واژه‌ای که موعد مرور بعدی‌اش نرسیده است در شمارش کاندیداها یا جلسه مرور وارد نشود و جمع «تمرین‌شده‌ها + تمرین‌نشده‌ها» همواره دقیقاً برابر با «کل کلمات» باشد؛ ۲. افزودن کوئری `getFilteredDifficultyBreakdown` و وضعیت `setupDifficultyCounts` تا اعداد نشان‌های ۴ سطح دشواری (`آسان`، `متوسط`، `سخت`، `خیلی سخت`) در صفحه تنظیمات مرور نیز منحصراً کلمات سررسیدشده‌ی منطبق با منبع، دسته‌بندی و نوع انتخابی را نمایش دهند. | تصمیم کارفرما / پیاده‌سازی ۲.۰.۰ |
| D92 | انتخاب تصادفی تابع واجد شرایط بودن و اولویت‌های فصل ۱۵ است. | فصل موضوعی |
| D93 | ترتیب فعلی صف در فصل ۱۵ تعریف شده است. | فصل موضوعی |
| D94 | **همگام‌سازی کامل بانک پایه واژگان (`vocabulary_seed.json`) با پشتیبان جدید `docs/yadin-backup.json`، ادغام ۱۵ مفهوم تکراری، حفظ شمارنده‌های صفر و ارتقای `SeedImporter.kt` به `13342_v2.3.0`:** ۱. به‌روزرسانی درون‌جا و ایمن بانک پایه بدون پاک‌کردن دیتابیس قبلی یا اختلال در پیشرفت مطالعه و تاریخچه مرور کاربران (افزودن ۷۶۰ مفهوم جدید، اعمال ۴۲۸ تغییر متن اسپانیایی، ۴۸۷ تغییر ترجمه فارسی، ۶۸ تغییر یادداشت، ۵ تغییر دسته‌بندی و ۱ تغییر ساختار واژه روی مفاهیم مشترک)؛ ۲. کنارگذاشتن ۱ مدخل غیرفعال (`Miguel` با شناسه `5f1bf348-0277-5479-8cdf-fe0e29db7dfd`) مطابق تصمیم `D27` و ادغام قطعی تمام ۱۵ مفهوم تکراری در ۱۲ گروه استاندارد `VocabularyAuditService` (`Líquido refrigerante / Anticongelante`، `Motocicleta / Moto`، `Práctico / Examen práctico`، `Cilindrada / Centímetros cúbicos`، `Asimilado de moto / Derivado de moto`، `Máximo / máxima`، `Humo blanco / Humo blanco azulado`، `Caducar / Renovar`، `Desmontar / Cargarse algo` و ۳ جفت مفرد/جمع `El delantero / la delantera`، `Trasero / trasera` و `El inquilino / la inquilina` با انتقال فرم جمع به یادداشت و حفظ شناسه‌های اصلی قبلی)، با ثبت مجموع ۱۷۹ شناسه منسوخ (`obsoleteConceptIds`)؛ ۳. صفر نگه‌داشتن شمارنده‌های دشواری (`consecutiveCorrect = 0`، `consecutiveWrong = 0`) و تقارن ۱۰۰٪ سطوح دشواری در دو جهت (`hasReachedVeryHard = (current == VERY_HARD)`) با توزیع هر جهت: `EASY: 2,906`، `MEDIUM: 3,469`، `HARD: 6,262` و `VERY_HARD: 705` (مجموع ۲۶,۶۸۴ رکورد `difficultyStates`)؛ ۴. تثبیت بانک پایه روی **۱۳,۳۴۲ مفهوم فعال** (`WORD`: ۶,۴۴۲، `PHRASE`: ۴,۸۷۸، `SENTENCE`: ۲,۰۲۲)، **۴۲,۱۵۰ رکورد محتوا** (`۱۳,۳۴۲` مدخل اسپانیایی با `۲,۹۳۰` یادداشت + `۲۸,۸۰۸` ترجمه فارسی) و **۱۲,۲۱۱ نگاشت دسته‌بندی** در ۱۲ دسته‌بندی استاندارد با صفر خطای ممیزی در `VocabularyAuditServiceTest`؛ ۵. ارتقای `CURRENT_SEED_VERSION = "13342_v2.3.0"` و آستانه `totalCount < 13300` در `SeedImporter.kt` و حذف فایل موقت `docs/yadin-backup.json`. | تصمیم کارفرما / پیاده‌سازی ۲.۳.۰ |
| D95 | **بازبینی و طبقه‌بندی دقیق سطح دشواری ۷۲۲ مفهوم تازه‌اضافه‌شده دارای سطح «آسان» (`EASY`) در انتهای بانک پایه (`vocabulary_seed.json`) به «متوسط» و «سخت» (بدون «خیلی سخت») و ارتقای `SeedImporter.kt` به `13342_v2.3.1`:** ۱. بررسی اختصاصی ۷۲۲ مفهوم جدید اضافه‌شده در نسخه ۲.۳.۰ که به‌صورت گروهی با سطح `EASY` ثبت شده بودند (`concepts[12613:]`) بدون هیچ‌گونه دست‌زدن به مفاهیم قبلی (`0..12612`) یا مفاهیم غیرآسان، و بدون هیچ تغییری در متن، ترجمه، یادداشت، دسته‌بندی یا شمارنده‌های صفر (`consecutiveCorrect = 0`، `consecutiveWrong = 0`)؛ ۲. نگه‌داشتن ۸۵ مفهوم پایه روزمره (A1/A2 و وام‌واژه‌های شفاف) در سطح `EASY` و ارتقای متقارن ۶۳۷ مفهوم (۱,۲۷۴ رکورد `difficultyStates` در هر دو جهت `NORMAL` و `REVERSE` با `hasReachedVeryHard = false`) شامل **۳۴۴ مفهوم به سطح `MEDIUM`** (واژگان و عبارات کاربردی B1 در سفر، هتل، سلامت، مسکن و رانندگی عمومی) و **۲۹۳ مفهوم به سطح `HARD`** (اصطلاحات کنایی، ضرب‌المثل‌ها، عبارات محاوره‌ای B2–C2، واژگان تخصصی فنی/آیین‌نامه رانندگی DGT، حقوقی/ملکی/پزشکی و ساختارهای پیچیده گرامری) و **صفر مورد** انتقال به `VERY_HARD`؛ ۳. تثبیت توزیع متقارن جدید کل ۱۳,۳۴۲ مفهوم بانک پایه در هر جهت روی `EASY: 2,269`، `MEDIUM: 3,813`، `HARD: 6,555` و `VERY_HARD: 705` (مجموع ۲۶,۶۸۴ رکورد)؛ ۴. ارتقای `CURRENT_SEED_VERSION = "13342_v2.3.1"` در `SeedImporter.kt` جهت اعمال خودکار ارتقای سطح سختی روی گوشی کاربران با حفظ کامل پیشرفت مطالعه. | تصمیم کارفرما / پیاده‌سازی ۲.۳.۱ |
| D96 | انتشار بانک از سرور و دریافت مستقل از APK انجام می‌شود. | فصل موضوعی |
| D97 | مطالعهٔ محلی اندروید، وب متصل و همگام‌سازی اختیاری مطابق فصل ۱. | فصل موضوعی |
| D98 | حساب رمزی مدیرساخت و ورود گوگل مطابق فصل ۱۳. | فصل موضوعی |
| D99 | قرارداد عملیاتی داده و API به فصل‌های ۴، ۱۲ و ۱۳ منتقل شد. | فصل موضوعی |
| D100 | کالیبراسیون دشواری نباید پیشرفت قبلی کاربر را بازنویسی کند. | فصل موضوعی |
| D101 | حفظ دستاوردها و سختی در دو جهت و همگام‌سازی بدون حذف سوابق. طرح کنونی در فصل ۴ است. | فصل موضوعی |
| D102 | **سطح‌بندی مستقل دشواری کلمات فارسی (`PersianDifficultyClassifier`)، پالایش و ادغام درون‌برنامه‌ای کلمات فارسی (`PersianHygieneEngine` / `PersianLibraryAuditHelper`) و استانداردسازی اصطلاح «کلمه/کلمات» (`Android 4.5`):** ۱. محاسبه مستقل سطح سختی پایه (`EASY`/`MEDIUM`/`HARD`/`VERY_HARD`) و مرحله آموزشی کلمات فارسی برای جهت `REVERSE` بدون هیچ وابستگی به اسپانیایی، به‌همراه تکمیل یک‌باره کارت‌های فارسی تمرین‌نشده در `SeedImporter`، `CloudSyncManager`، `VocabularyRepository` و `ReviewRepository`؛ ۲. اسکن، پالایش نگارش فارسی، استخراج برچسب به یادداشت، ادغام هم‌حوزه کلمات تکراری (عمومی جدا از شخصی) با حفظ لینک‌های `translations` و پیشرفت، ارسال جفت‌های نیم‌فاصله به صف بازبینی دستی و ثبت مسیر جلوگیری از بازگشت کلمات ادغام‌شده؛ ۳. جایگزینی سراسری اصطلاح «کلمه/کلمات» در اندروید و وب. | تصمیم کارفرما / پیاده‌سازی ۴.۵ |
| D103 | **یکپارچه‌سازی پالایش و ادغام سه‌لایه در اندروید و وب بر اساس جهت مطالعه و نظارت هوشمند معنایی روی نیم‌فاصله (`Android 4.6`):** ۱. تعریف قرارداد واحد `tests/fixtures/unified_library_audit_contract.json` (`NORMAL -> es`، `REVERSE -> fa`) برای اجرای کاملاً هم‌تراز در اندروید، وب و تست‌های پایتون؛ ۲. رفع نشت کلمات فارسی به اسکنر اسپانیایی در `VocabularyAuditService.kt` (کاهش صف بازبینی دستی کاذب از `۱۶٬۵۶۳` به موارد واقعاً خراب/مبهم)؛ ۳. پیاده‌سازی تصمیم‌های معنایی نیم‌فاصله (ادغام خودکار `باقیمانده` -> `باقی‌مانده`، `روبهرو` -> `روبه‌رو`، `صاحبخانه` -> `صاحب‌خانه`، `گواهینامهرانندگی` -> `گواهی‌نامه رانندگی` و نگه‌داشتن مستقل `پاسخگو` / `پاسخ‌گو`) به‌همراه پالایش پیام متنی نشت‌کرده و نمایش شمارنده تکراری‌ها (`سلام (۲ مورد)`)؛ ۴. پیاده‌سازی هم‌تراز وب (`persianHygiene.js` و `unifiedLibraryAudit.js`) با خروجی گزارش JSON برای کاتالوگ عمومی فارسی و اعمال مستقیم روی `IndexedDB` برای کلمات شخصی. | تصمیم کارفرما / پیاده‌سازی ۴.۶ |
| D104 | **رفع برخورد کاذب پرانتز در نیم‌فاصله، شفاف‌سازی تفاوت‌های پنهان، اتصال پالایش فارسی وب به صف انتشار سرور و مهاجرت `025` (`Android 4.7`):** ۱. اصلاح `buildZwnjCollapsedKey` در اندروید و وب برای حفظ پرانتز و علائم نگارشی معنادار (جلوگیری از برخورد کاذب «تراشیدن (چوب یا سنگ)» و «تراشیدن چوب یا سنگ»)؛ ۲. نمایش برچسب دقیق تفاوت‌های پنهان (`کاراکتر مخفی`، `نیم‌فاصله اضافه`، `فاصله اضافه`، `حرف عربی`) در `formatDuplicateGroupLabel` و رفع دوبارشماری شمارنده دکمه اعمال پالایش فارسی در وب؛ ۳. اتصال پالایش عمومی فارسی وب به صف واقعی `admin_vocabulary_drafts` از طریق `buildGlobalEsDraftPayloadsFromPersianPlan` و `PUT /api/v1/admin/vocabulary/drafts/batch` (همراه با دکمه ثانویه دانلود پشتیبان JSON) و بایگانی خودکار گره‌های فارسی بدون لینک در `BilingualCatalogHelper::archiveOrphanedGlobalFaConcepts`؛ ۴. افزودن مهاجرت `database/migrations/025_persian_catalog_audit_cleanup.sql` برای اعمال تراکنشی و تکرارپذیر ادغام‌های تأییدشده، حذف متن ویرایشی نشت‌کرده و یکسان‌سازی حروف عربی/کاراکترهای مخفی روی سرور. | تصمیم کارفرما / پیاده‌سازی ۴.۷ |
| D105 | **اصلاح پالایش و سختی افعال فارسی، ویرایش عمومی صرفاً برای مدیر (`role == admin`)، مهاجرت `026`، صوت فارسی بومی+شبکه‌ای و پشتیبان دوزبانه صریح (`Android 4.8`):** ۱. اصلاح برچسب‌های جهت‌محور مودال پالایش، استخراج سالم پرانتز کامل خراب (`(caminar وجه وصفی حال از فعل)`) و نمایش مجزای یادداشت هر ترجمه در `WordDetailScreen`/`FlashcardScreen`؛ ۲. فعال‌سازی دکمه ویرایش کلمات عمومی در اندروید صرفاً برای حساب‌های مدیر (ارسال پیش‌نویس اسپانیایی به `صف انتشار` سرور و ثبت فراداده مستقل فارسی بدون امکان حذف عمومی)؛ ۳. جلوگیری از سطح‌بندی کاذب `VERY_HARD` روی جملات فعلی فارسی مثل «تو درس خواهی داد» در اندروید و پایتون (`TRANSPARENT_EVERYDAY`/`MEDIUM`) و افزودن مهاجرت `026_persian_homograph_and_sense_cleanup.sql` برای تفکیک «مُرد» (`murió`) از «مرد»، اصلاح «mi móvil ha muerto» به «گوشی‌ام خراب شد» و تصحیح «در حال راه رفتن»؛ ۴. افزودن فال‌بک صوتی شبکه‌ای کش‌شده با کش ۱۵ مگابایتی در `TtsManager` برای گوشی‌های فاقد موتور بومی فارسی با خطای بی‌صدا در پخش خودکار؛ ۵. صدور و بازیابی آرایه‌های صریح `persianConcepts` و `translations` در `BackupRepository` با بازنگاشت `RestoreContext` و حفظ سازگاری ۱۰۰٪ با فایل‌های پشتیبان قبلی. | تصمیم کارفرما / پیاده‌سازی ۴.۸ |
| D106 | **تکمیل پارامترهای جاافتاده پشتیبان‌گیری، انتخاب بخشی در وب و هم‌ترازی کامل اندروید ↔ وب (`Android 6.3`):** ۱. افزودن گزینه مستقل `includeFocusWords` (`focusConcepts`) در `BackupOptions` اندروید و رابط انتخاب بخش‌ها در تنظیمات وب (`settingsView.js`) به‌همراه پشتیبانی انتخابی در خروجی اکسل (`CSV`)؛ ۲. حفظ `deletedAt` در `userCardStates` (استفاده از `getAllStates()` به‌جای فقط فعال‌ها)، افزودن `createdAt` در `learningStates`، هم‌راستایی `achievements` و `reviewHistory`/`reviewSessions` با `includeStreakAndProgress`، ثبت اجتماع دستاوردها با `insertAchievement` (جلوگیری از جاافتادن دستاوردها در دیتابیس مقداردهی‌نشده)، استخراج و بازیابی `localPreferences.relatedReview` + همگام‌سازی `ui_language` در اندروید و حذف کلیدهای مخصوص دستگاه (`seedImported`، `seedVersion`، `seedRevision`) هنگام بازیابی؛ ۳. سازگاری کامل دوطرفه بین فرمت اندروید (`format: "yadin-backup"`) و وب (`source: "yadin-web"`، `backupVersion: 4`) در `BackupJsonParser.kt` و `backupMerge.js`/`backupActions.js`، به‌همراه حفظ tombstone کلمات مهم و تمامی `reviewSessionItems` جلسات پایان‌پذیرفته در وب. | تصمیم کارفرما / پیاده‌سازی ۶.۳ |
| D107 | **استانداردسازی هدر و نوار شماره‌دار اسکرول‌شونده جلسه مرور در قالب کامپوننت واحد در اندروید و وب (`Android 6.6`):** ۱. حذف پیاده‌سازی‌های تکراری و ناهماهنگ از `FlashcardScreen.kt` و `QuizScreen.kt` و تعریف کامپوننت واحد `StudySessionHeader` / `StudySessionNumberStrip` (`ui/components/StudySessionHeader.kt`) با وضعیت‌های مشترک (`StudyNavItemStatus`: `PENDING`، `CORRECT`، `WRONG`)، نوار پیشرفت هم‌رنگ (`primary`)، اسکرول خودکار روی شماره فعال (`computeNavScrollTargetIndex`) در هر دو حالت فلش‌کارت و آزمون (رفع ثابت‌ماندن نوار در آزمون چهارگزینه‌ای)، و هدف لمس دسترس‌پذیر `48dp`؛ ۲. پیاده‌سازی هدر مشترک `renderStudySessionHeader` و نوار شماره‌دار اسکرول‌شونده (`.study-nav-strip` و `.study-nav-pill`) در وب (`reviewSessionViews.js` و `reviewViews.js`) برای هر دو حالت فلش‌کارت و آزمون در هر دو جهت (`NORMAL` و `REVERSE`)، همراه با ثبت اندیس‌محور پاسخ‌ها (`answerRecords`) و پرش ایمن (`goToSessionItem`، `previousSessionItem`، `nextSessionItem`) به‌صورت فقط‌خواندنی برای موارد پاسخ‌داده‌شده بدون ثبت تکراری SRS یا مصرف دوباره سهمیه روزانه. | تصمیم کارفرما / پیاده‌سازی ۶.۶ |
| D108 | **جداسازی تست‌های واحد از هاست زنده با بسته آفلاین نسخه‌بندی‌شده، هم‌ترازی دقیق تفکیک هم‌نگاره‌ها/جمع‌های واژه‌شده و مقاوم‌سازی پایش استقرار (`Android 6.8`):** ۱. نگهداری فایل فشرده `seed/vocabulary_seed.json.gz`، `seed/seed_manifest.json` و `assets/seed/seed_meta.json` (نسخه ۱۴۹ / `g23_apply`) در مخزن و حذف وابستگی `unit-tests` در `android.yml` به سرور زنده از طریق `scripts/prepare_seed.py` (تولید اتمی و راستی‌آزمایی SHA-256 آفلاین، تفکیک job میانی `prepare-apk-seed` با انتقال artifact واحد به `build`، ارتقای `scripts/sync_live_seed.py` به نشست Keep-Alive + `gzip` با حفظ کامل تایید گواهی SSL و خطای صریح در `app/build.gradle.kts` به‌جای فال‌بک پنهان)؛ ۲. هم‌ترازی کامل `VocabularyAuditPartitioner.kt` / `SpanishMorphology.kt` و `vocabularyAudit.js` / `vocabularyAuditCleaners.js` / `spanishMorphology.js` برای حفاظت از هم‌نگاره‌های دارای حرف تعریف (`Pasa / la pasa`، `mañana / el mañana`)، جمع‌های واژه‌شده (`El valor / los valores`، `Casco / los cascos`)، اسلش بدون حرف تعریف در برابر حرف تعریف معین (`vero / vera` vs `la vera`)، حفظ نیم‌فاصله ترکیبی در مقایسه فارسی (`موسیقی‌دان / موسیقی`) و جداسازی ۶ جفت غیرتکراری `suspiciousGroups` (`anda / andar`، `ayuda / Ayudar`، `¡Tranquilo! / ¡Tranquila!`، `El perdón / perdone`، `patinazo / Patinar`، `El manual / Manuales`) همراه با پوشش تست مستقل؛ ۳. مقاوم‌سازی `probe()` در `.github/workflows/deploy.yml` با HTTP/1.1 و تفکیک ریست موقت شبکه از خطاهای قطعی HTTP بدون غیرفعال‌کردن SSL. | تصمیم کارفرما / پیاده‌سازی ۶.۸ |
| D109 | **رفع صفحه سفید وب و مقاوم‌سازی استقرار و پایش بدنه پاسخ (`Web / CI-CD`):** ۱. انتقال `bootstrap/app.php` به داخل مرز `try/catch` در `index.php`، افزودن `register_shutdown_function` برای ثبت خطاهای مرگبار PHP و خروج‌های زودهنگام با `PHP_VERSION` و بازگرداندن HTTP `500` ایمن (به‌جای `200` خالی) همراه با سینتکس سازگار با PHP 7.4+ در خود `index.php`، ثبت همیشگی بارگذار PSR-4 `Yadin\` قبل از `vendor/autoload.php` (همراه با `"platform-check": false` در `composer.json`) و محافظت از `date_default_timezone_set` و اسکن `web/js` در `App::renderWebShell()`؛ ۲. حذف `umask 077` سراسری از ساخت `deploy/` و اعمال سطح دسترسی `755`/`644` روی فایل‌های استاتیک و PHP (و نگه‌داشتن `0600` صرفاً برای `.env`)؛ ۳. ارتقای بررسی زنده `.github/workflows/deploy.yml` برای رد پاسخ‌های `HTTP 200` با بدنه خالی و راستی‌آزمایی وجود پوسته HTML (`id="app"`, `web/js/main.js`) و JSON معتبر در `/api/v1/health`، `/api/v1/ready`، `/api/v1/admin/setup/status` و `/downloads/android-notes.json`. | تصمیم کارفرما / رفع نقص وب |
| D110 | **بهینه‌سازی ساخت جلسات مرور ۵۰ و ۱۰۰ تایی وب و حذف قفل شدن مرورگر (`Web`):** ۱. افزودن نمونه‌برداری هدفمند ۲۰۰تایی (تا ۷۰ مورد هم‌دسته و مابقی تصادفی) در `buildBilingualQuizQuestion` و `quizBuilder.js` برای بانک‌های بزرگ‌تر از ۳۵۰ مورد با حفظ اسکن کامل دترمینستیک در کاتالوگ‌های کوچک ($\le 350$) و بازگشت خودکار به اسکن کامل فقط هنگام کمبود گزینه گمراه‌کننده ($\lt 3$) مطابق تصمیم `D44`؛ ۲. کش کران‌دار برای `precomputeSemantic` و `normalizeQuiz` و بهینه‌سازی `levenshteinSimilarity` با بافر مشترک و حذف پیشوند/پسوند یکسان در `QuizDistractorScorer` همراه با کش `WeakMap` برای `buildReverseFaPromptPool`، `extractConceptTexts` و فراداده گزینه‌ها (کاهش زمان ساخت آزمون ۱۰۰ سؤالی دوزبانه از ~۱۰۸ ثانیه به زیر ۱ ثانیه). | تصمیم کارفرما / بهینه‌سازی عملکرد وب |
| D111 | **تک‌اتصالی‌کردن و آپلود اتمی استقرار FTPS برای حذف خطای `421 Too many connections` (`CI-CD`):** محدودکردن `lftp` در `.github/workflows/deploy.yml` به یک اتصال هم‌زمان (`net:connection-limit 1`، `mirror:parallel-transfer-count 1`، `mirror:parallel-directories no`، `ftp:sync-mode yes`)، افزایش زمان انتظار و بازآزمایی با فاصله (`net:timeout 30`، `net:max-retries 5`، `net:reconnect-interval-base 5`)، فعال‌سازی آپلود اتمی با فایل موقت (`xfer:use-temp-file yes`، `*.yadin-tmp`) تا قطع ارتباط باعث حذف یا صفربایت‌شدن `index.php` نشود، و افزودن `--no-perms` به `mirror` با حفظ صریح `chmod 600 .env` و تایید کامل SSL/TLS. | تصمیم کارفرما / رفع شکست استقرار |
| D112 | **جداسازی کامل گردش‌کار وب/سرور و اندروید و جایگزینی `lftp` با آپلودر تک‌اتصالی Python (`CI-CD`):** ۱. حذف `detect-changes` و `android-ci` از `.github/workflows/deploy.yml` (وابستگی صرف به `[validate, validate-mariadb]` و `paths-ignore` برای `android-reference/**`، `docs/**` و `README.md`) و بازگرداندن تریگر مستقل `push` به `.github/workflows/android.yml` همراه با اصلاح شرط `if: inputs.build_apk != false`؛ ۲. جایگزینی `lftp` با `scripts/deploy_ftps.py` (`ReusedSessionFTP_TLS` با یک اتصال کنترلی واقعی، حفظ کامل تایید گواهی SSL/TLS و نشست TLS کانال داده، آپلود اتمی `*.yadin-tmp` → `rename` بدون حذف قبلی `index.php`، ترتیب آپلود دارایی/کد پیش از `index.php`/`.htaccess`/`.env` و پرش ایمن از `vocabulary_seed.json.gz` هم‌حجم) با تست واحد در `tests/test_deploy_ftps.py`. | تصمیم کارفرما / اصلاح نهایی CI/CD |
| D113 | **رفع رد شدن ساخت APK در `android.yml` و رفع `TypeError`/تایم‌اوت TLS 1.3 در `scripts/deploy_ftps.py` (`CI-CD`):** ۱. جایگزینی `inputs.build_apk != false` با `format('{0}', inputs.build_apk) != 'false'` در `prepare-apk-seed`، `build` و `startup` (رفع رفتار `null == false` در GitHub Actions روی `push`/`pull_request`/`workflow_dispatch`)؛ ۲. بازکردن `*ftplib.all_errors` در `main()`، تثبیت کانتکست SSL روی **TLS 1.2** با حفظ کامل `CERT_REQUIRED` و `check_hostname`، اولویت اتصال IPv4 با حفظ نام دامنه برای SNI و افزودن لاگ مرحله‌به‌مرحله اتصال/TLS/لاگین/PASV. | تصمیم کارفرما / رفع رگرسیون `#114`/`#325` |
| D114 | **رفع تایم‌اوت `conn.unwrap()` در `Pure-FTPd` و لاگ دقیق مراحل آپلود (`Web / CI-CD`):** بازنویسی `storbinary` در `ReusedSessionFTP_TLS` (`scripts/deploy_ftps.py`) با محدودکردن `conn.unwrap()` به ۲ ثانیه و خواندن مستقیم پاسخ `226` سرور (`voidresp`) پس از بستن کانال داده، همراه با افزودن برچسب مرحله (`stage=...`) به لاگ خطا و تست واحد در `tests/test_deploy_ftps.py` (بدون هیچ تغییری در اندروید). | تصمیم کارفرما / تمرکز بر استقرار وب |
| D115 | **مهاجرت موتور استقرار وب `scripts/deploy_ftps.py` به `curl` FTPS (`Web / CI-CD`):** با اثبات گیرکردن `Python ftplib` در مرحله `stor_226` روی `Pure-FTPd` (`#327`)، انتقال به `CurlFtpsDeployer` (`curl --config -` با ارسال امن اعتبارنامه فقط از stdin، `--ssl-reqd --tlsv1.2 --tls-max 1.2 --ipv4 --ftp-pasv --ftp-create-dirs`، آپلود دسته‌ای ۲۵تایی با `next` و بازگشت تک‌فایلی، جابه‌جایی اتمی `*.yadin-tmp` با `-RNFR`/`-RNTO` و بازگشت `-*DELE` فقط روی کد `21`، و حفظ پرش ایمن `vocabulary_seed.json.gz` هم‌حجم) منتقل شد (بدون هیچ تغییری در اندروید). | تصمیم کارفرما / گزینه ۲ |
| D116 | **سقف ۲۰ دقیقه‌ای استقرار وب، کنترل تایم‌اوت معتبر `curl`، بازیابی دفاعی `*.yadin-tmp` و لاگ `verbose` ایمن (`Web / CI-CD`):** افزایش `timeout-minutes` در `.github/workflows/deploy.yml` از `10` به `20`، سقف `batch_timeout = 240s` برای بازگشت سریع‌تر از batch معیوب، `max-time = 120s` در تلاش تکی (به‌جای پرچم ناموجود `--ftp-response-timeout` که در `curl` CLI با `exit=2` رد می‌شود)، بررسی `HEAD` و ارتقای مستقیم `*.yadin-tmp` با `RNFR`/`RNTO` فقط در صورت تطابق دقیق با حجم محلی بزرگ‌تر از صفر، و فعال‌سازی `verbose` پاک‌سازی‌شده از `USER`/`PASS`/`ACCT` در تلاش دوم به بعد (بدون هیچ تغییری در اندروید). | تصمیم کارفرما / رفع لغو `#328` |
| D117 | **انتقال وب و آزمون زنده** — در اجرای ۳۲۹ فایل موقت صفر بایت بود. در اجرای ۳۳۱ با MTU برابر ۱۲۰۰ و MSS برابر ۱۱۶۰ روی مسیر IPv4 مقصد FTPS، هر ۱۹۰ فایل ارسال شد ولی اتصال HTTPS پیش از پاسخ قطع شد. همین مقادیر برای مقصد وب هم روی ماشین موقت GitHub اعمال می‌شود. آزمون‌های زنده با IPv4 و TLS 1.2 و کنترل گواهی انجام می‌شوند. تنظیمات TLS سرور و کاربران تغییر نمی‌کند. اگر خطای ۳۵ تکرار شد، مسیر و دسترسی شبکهٔ اجراکننده را جدا از وضعیت API بررسی کنید. | عملیات انتشار وب |
| D118 | **استانداردسازی ترتیب نمایش کلمات مرتبط، ابزارهای اختیاری و یکدست‌سازی مستندات (`Web / Android`):** ۱. حذف جدول تکراری `RELATION_DISPLAY_RANK` در `web/js/domain/relatedReview.js` و ارجاع مستقیم به `sectionOf()`، و تعریف `relationDisplayRank()` در `DomainModels.kt` با ارجاع `displaySpecificityRank()` و `FlashcardFaces.kt:studyRank()` به همان تابع واحد همراه با قرارداد مشترک `tests/fixtures/related_order_contract.json` و تست‌های `tests/related-order-parity.test.mjs` و `StudyRankTest.kt`؛ ۲. افزودن بنچمارک `BUG-07` (`scripts/benchmark_stage_classifier.mjs`: `26.55ms` سرد / `7.32ms` میانهٔ گرم روی ۳۰۰ مورد وب) و اسکریپت فقط‌خواندنی `database/audits/data01_and_v5_preflight_readonly.sql`؛ ۳. حفظ کامل تصمیم `D18` (عدم پاک‌سازی `ي/ى/ك` طبق دستور کارفرما) و نگهداشت ایمن `ARCH-02`. | تصمیم کارفرما / استانداردسازی و مستندسازی |
| D119 | **موج سیزدهم ماژولارسازی وب (`Web` — بدون تغییر رفتار و بدون حذف فایل‌های قدیمی):** ۱. تفکیک `web/js/ui/libraryAuditModal.js` (`1,032` ← `667` خط) به `libraryAuditHelpers.js` (`134` خط) و `libraryAuditReviewCard.js` (`307` خط)؛ ۲. تفکیک `web/js/main.js` (`1,403` ← `1,032` خط) به `core/appState.js` (`223` خط، یکسان‌سازی منبع `adminPersianCatalogQuery` و `shadowStats`)، `core/studyShortcuts.js` (`37` خط) و `ui/appLayoutRenderer.js` (`112` خط) همراه با حذف `27` import بی‌مصرف و حفظ قراردادهای داخلی مورد آزمون در `main.js` (`latestHydrateSeq`، `buildBilingualCatalogIndex(`، `faMetadata: faMetaList`)؛ ۳. صفر چرخه وابستگی، `170/170` تست Node (شامل ESM) و `103/103` تست Python سبز. | تصمیم کارفرما / استانداردسازی کدها |
| D120 | **موج چهاردهم ماژولارسازی چندفایلی وب (`Web` — ۶ فایل طولانی، بدون تغییر رفتار و بدون حذف هیچ فایلی):** تفکیک `auditActions.js` (`996` ← `529`، استخراج `auditMergeHelpers.js` `518`)، `vocabularyAudit.js` (`924` ← `374`، استخراج `vocabularyAuditGrouping.js` `349` و `vocabularyAuditPlan.js` `217` با بازصادرسازی `buildAuditExecutionPlan`)، `adminActions.js` (`909` ← `292`، استخراج `adminDiagnosticsActions.js` `321` با تجمیع ۳ نسخه کپی کلیپ‌بورد در `copyJsonWithFallback`، `adminPersianCatalogActions.js` `187` و `adminDraftActions.js` `157`)، `adminView.js` (`902` ← `256`، استخراج `adminStagingCard.js` `153`، `adminUsersAndPolicyCards.js` `357` و `adminSnapshotDiagDetails.js` `189`)، `batchImportModal.js` (`876` ← `599`، استخراج `batchImportHelpers.js` `78` و `batchImportSubViews.js` `245`)، و `settingsView.js` (`803` ← `630`، استخراج `settingsGuideData.js` `186`). تمام قراردادهای تست محافظت‌شده Python/Node حفظ شد؛ صفر چرخه وابستگی، صفر import بی‌مصرف در ۱۸ فایل، `170/170` تست Node (شامل ESM) و `103/103` تست Python سبز. | تصمیم کارفرما / استانداردسازی کدها |
| D121 | **موج پانزدهم ماژولارسازی ۴ فایل طولانی بعدی وب (`Web` — بدون تغییر رفتار و بدون حذف هیچ فایلی):** تفکیک `reviewEngine.js` (`890` ← `543`، استخراج `reviewAnswerProcessor.js` `354`)، `bilingualReview.js` (`813` ← `568`، استخراج `bilingualQuizDistractors.js` `129` و `bilingualCardState.js` `179`)، `globalWordModals.js` (`708` ← `217`، استخراج `promotePersonalModal.js` `259` و `difficultyCalibrationModal.js` `244`) و `fileReaders.js` (`688` ← `458`، استخراج `xlsxReader.js` `250`) با صفر چرخه وابستگی، `170/170` تست Node و `103/103` تست Python سبز. | تصمیم کارفرما / استانداردسازی کدها |
| D122 | **موج شانزدهم ماژولارسازی ۶ فایل طولانی اندروید (`Android` — کاتلین، بدون تغییر رفتار و بدون حذف هیچ فایلی):** تفکیک `ReviewRepository.kt` (`1,951` ← `1,290`، استخراج `ReviewBilingualQueueHelper.kt` `271`، `ReviewSessionCardLoader.kt` `342` و `ReviewStageResolver.kt` `159`)، `VocabularyRepository.kt` (`1,616` ← `1,007`، استخراج `VocabularyWordDetailLoader.kt` `425` و `VocabularyAdminRepository.kt` `294`)، `SeedImporter.kt` (`1,299` ← `884`، استخراج `SeedPayloadJsonParser.kt` `332` و `SeedBilingualCatalogSyncer.kt` `161`)، `SettingsScreen.kt` (`1,114` ← `389`، استخراج `SettingsPreferenceCards.kt` `585` و `SettingsSeedUpdateCard.kt` `346`)، `SpanishMorphology.kt` (`1,098` ← `867`، استخراج `SpanishMorphologyTables.kt` `235`) و `BackupScreen.kt` (`1,023` ← `362`، استخراج `BackupScreenSections.kt` `764`) با حفظ قراردادهای تست (`loadDeduplicatedReversePromptQueue`، `resolveV5CutoverConfig`) و صفر خطای ایستای کاتلین (آکولاد/پرانتز/importهای بی‌مصرف)؛ اجرای `:app:testDebugUnitTest` به‌دلیل نبود کش آفلاین `com.android.application:8.5.2` در CI گیت‌هاب تایید می‌شود. | تصمیم کارفرما / استانداردسازی کدها |
| D123 | **موج هفدهم ماژولارسازی ۷ فایل طولانی وب و اندروید (`Android 7.2` — بدون تغییر رفتار و بدون حذف هیچ فایلی):** تفکیک `web/js/main.js` (`1,032` ← `515`، استخراج `actions/appCoreActions.js` `431` و `core/appBootstrap.js` `191`)، `ReviewRepository.kt` (`1,290` ← `795`، استخراج `ReviewAnswerProcessor.kt` `365` و `ReviewSessionSelectionHelper.kt` `280`)، `VocabularyRepository.kt` (`1,007` ← `651`، استخراج `VocabularyWordCrudHelper.kt` `465`)، `FlashcardScreen.kt` (`1,016` ← `250`، استخراج `FlashcardDialogs.kt` `408` و `FlashcardBottomControls.kt` `483`)، `LibraryAuditDialogs.kt` (`1,009` ← `513`، استخراج `LibraryAuditReviewComponents.kt` `541`)، `MainActivity.kt` (`999` ← `609`، استخراج `AppRouteAdapters.kt` `439`) و `WordDetailScreen.kt` (`980` ← `537`، استخراج `WordDetailComponents.kt` `448`) با حفظ کامل قراردادهای تست (`latestHydrateSeq`، `buildBilingualCatalogIndex(`، `faMetadata: faMetaList`، `loadDeduplicatedReversePromptQueue`، `isCatalogReadyForDirection`، `isReadOnlyConcept`، `word_readonly_bilingual_badge`)؛ صفر چرخه وابستگی، صفر import بی‌مصرف، **`170/170`** تست Node، **`103/103`** تست Python و تایید ایستای کاتلین (بیلد Gradle در CI گیت‌هاب). | تصمیم کارفرما / استانداردسازی کدها |
| D124 | **موج هجدهم ماژولارسازی ۳ سرویس طولانی سرور (`PHP` — بدون تغییر رفتار و بدون حذف هیچ فایلی):** تفکیک `src/Services/PersonalVocabularyService.php` (`1,056` ← `639`، استخراج `PersonalVocabularyHelper.php` `522`)، `src/Services/VocabularyQueryService.php` (`1,375` ← `881`، استخراج `VocabularyRelationDiagnosticsHelper.php` `573`) و `src/Services/SyncService.php` (`3,232` ← `979`، استخراج `SyncPayloadFormatters.php` `473`، `SyncUserCardStateHelper.php` `462`، `SyncReviewApplierHelper.php` `969` و `SyncPersonalApplierHelper.php` `626`) با بارگذاری خودکار PSR-4 و حفظ کامل تمام قراردادهای تست ممیزی (`RELATION_SCOPE_PERSONAL`، نشانگر صفحه `getGlobalRelations`، `user_review_attempts`، `'cursorExpired'`، `reconciliation_status`، `applyUserCardState`، `dualWriteUserCardState*`، `getCutoverStatus` و `readUserCardStateMap`)؛ اکنون تمام فایل‌های `src/Services/*.php` زیر `1,000` خط هستند و **`170/170`** تست Node، **`103/103`** تست Python و بررسی همگام‌سازی نسخه `7.2` سبز شدند (بدون تغییر کد اندروید). | تصمیم کارفرما / استانداردسازی کدها |
| D125 | **رفع خطای کامپایل کاتلین در `WordDetailComponents.kt` (`Android 7.3`):** اصلاح نام مدل‌های `LearningProgress`/`DifficultyProgress` به `LearningState`/`DifficultyState` (تعریف‌شده در `DomainModels.kt`) و تبدیل فراخوانی‌های `?.let` به شرط‌های صریح `if (learning != null)` / `if (difficulty != null)` برای `StageBadge` و `DifficultyBadge` در `WordLearningStateCard`، همراه با تایید صفر خطای import در کل کدهای کاتلین، عبور **`170/170`** تست Node، **`103/103`** تست Python و همگام‌سازی نسخه `7.3`. | رفع باگ کامپایل پس از موج ۱۷ |

</details>

### پیوست تجدیدنظر معماری چندزبانه (`2026-12-21`)
- **[`MULTILINGUAL_LEARNING_AUDIT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-multilingual-learning-audit):** تصویب استقلال کامل آموزشی فارسی (مرحله، سختی، دسته، پالایش مستقل)، تغییر کلید `user_card_state` به `(user_id, prompt_entry_id, target_language)` و اجرای اولویت سه‌باکتی دوطرفه جهت مقابل بدون انتقال وضعیت؛ وضعیت مرحله ۱ در [`V5_MULTILINGUAL_STAGE1_REPORT.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#src-v5-multilingual-stage1-report) و مراحل 2A تا ۴ در [بخش ۳ آرشیو یکپارچه](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#section-3-reports) ثبت شده‌اند. *(متن کامل تمام این اسناد بدون هیچ حذف یا خلاصه‌سازی در [`YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md) نگهداری می‌شود.)*

### پیوست تجمیع مستندات و نمایه وضعیت یکپارچه (`2026-12-23`)
برای جلوگیری از پراکندگی اسناد، بدون حذف یا خلاصه‌سازی هیچ بخشی از سه سند اصلی (`README.md`، `CHANGELOG.md` و همین سند)، تمامی ۱۸ سند متنی فرعی پوشه `docs/` به‌صورت بایت‌به‌بایت (با کنترل SHA-256) در فایل واحد **[`YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md)** تجمیع شدند.

- **فایل‌های فعال نگهداری‌شده در مسیر اصلی (وابسته به اسکریپت/تست/تصاویر):** [`CONFUSABLE_WORDS_ARCHITECTURE.md`](CONFUSABLE_WORDS_ARCHITECTURE.md) (خوانده‌شده در `scripts/confusables.py`)، `corrections_018.json`، `V5_STEP2_AMBIGUITY_AUDIT.json`، `V5_STEP4_SHADOW_METRICS.json`، `V5_STAGE2A_MIGRATION_SIMULATION.json`، `V5_STAGE2A_PERSIAN_SAMPLES.json`، `learning-priority/*.csv` و `screenshots/*.jpg`.
- **خلاصه وضعیت جاری (جزئیات کامل در بخش ۰ [`YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md`](YADIN_CONSOLIDATED_ARCHIVE_AND_STATUS.md#status-overview)):**
  - **انجام شده:** `HIST-01..04`، `BUG-01..06` (از جمله تأیید کامل کش در `sync.js` و تست یکپارچه `ReviewQueueRoomIntegrationTest.kt`، اصلاح نسخه `Room 19` و `Android 7.8` / `1002`)، مراحل ۱ تا ۴ معماری چندزبانه V5، موج‌های ۱ تا ۱۹ ماژولارسازی وب، اندروید و سرور (`D119`–`D129`)، **بهینه‌سازی‌های سرعت و حجم `D130` (حذف `material-icons-extended`، R8/ProGuard، بکاپ `.json.gz` و خوانش جریانی `JsonReader`، `wal_checkpoint`/`VACUUM` در SQLite، و فشرده‌سازی gzip + `modulepreload` وب)**، استانداردسازی هدر و نوار شماره‌دار مرور (`D107`)، جداسازی تست‌های واحد از هاست زنده (`D108`)، رفع صفحه سفید وب و بهینه‌سازی جلسات مرور ۵۰/۱۰۰ تایی (`D109`–`D110`)، جداسازی کامل پایپ‌لاین وب و اندروید (`D112`–`D113`: اجرای سبز استقرار وب `#332` و اجرای سبز بیلد اندروید `#115` با اصلاح MTU در `D117`)، **استانداردسازی ترتیب نمایش کلمات مرتبط در وب و اندروید با تست قرارداد مشترک (`D118`)**، بنچمارک وب `BUG-07` (`26.55ms` سرد / `7.32ms` میانهٔ گرم برای ۳۰۰ مورد)، و آماده شدن کوئری‌های فقط‌خواندنی `DATA-01` و پیش‌پرواز `phpMyAdmin` (`database/audits/data01_and_v5_preflight_readonly.sql`).
  - **باقی‌مانده / در حال پایش:** اجرای فقط‌خواندنی `database/audits/data01_and_v5_preflight_readonly.sql` در phpMyAdmin برای تأیید نهایی `DATA-01`، بررسی بصری بند ۵ فصل ۱۷ روی دستگاه واقعی، پایش ۱۴ تا ۳۰ روزه پس از استقرار سبز `#332`، نگهداری دوره‌ای دیتابیس زنده از پنل مدیریت، تست عملی مالک محصول روی مرورگر و گوشی واقعی، و تکمیل دسته‌بندی تدریجی `UNCLASSIFIED` فارسی همراه با بازبینی موارد جداشده از ۴۸۷ مدخل ترکیبی.
  - **لغو/حفظ‌شده طبق تصمیم کارفرما:** پاک‌سازی حروف عربی قدیمی `ي/ى/ك` انجام نمی‌شود (`D18` محفوظ است)؛ `ARCH-02` بدون حذف `historicalGlobalIds` نگه داشته شده (کاربر قدیمی به‌جز مالک وجود ندارد). تجمیع سرور-ساید `shadowComparison` اختیاری باقی است.

[فهرست فصل‌ها](#toc)

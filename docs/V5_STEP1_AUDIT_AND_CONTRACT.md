# گزارش گام ۱: ممیزی کامل، اندازه‌گیری خط مبنا و قرارداد داده (معماری نسخه ۵)

- **تاریخ:** `2026-12-20`
- **مرجع طراحی:** `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی برای شروع پیاده‌سازی)
- **وضعیت گام:** تکمیل‌شده (داده‌های اندازه‌گیری و خط مبنای بذر ۱۴۴ تاریخی و معتبرند)
- **تجدیدنظر معماری (`2026-12-21`):** مطابق ممیزی `docs/MULTILINGUAL_LEARNING_AUDIT.md` و گزارش `docs/V5_MULTILINGUAL_STAGE1_REPORT.md`، تصمیمات اولیه این فایل درباره «خالی‌بودن `priority_stage` مدخل فارسی (`NULL`)»، «محاسبه لایه جهت معکوس از روی مدخل‌های اسپانیایی» و «کلید سه‌گانه `(user_id, concept_id, direction)`» **جایگزین شده‌اند** و در مهاجرت افزایشی `023+` با استقلال کامل برنامه فارسی و کلید `(user_id, prompt_entry_id, target_language)` اجرا می‌شوند.
- **محدوده این گام:** بدون تغییر رفتار سرور زنده، اپلیکیشن وب یا اپلیکیشن اندروید و بدون حذف تاریخچه خام؛ صرفاً ممیزی کد و داده، ثبت خط مبنا، تدوین قرارداد داده و ایجاد مجموعه آزمون‌های پذیرش بخش ۵٫۲.

---

## ۱. وضعیت اسکیما و لایه‌های فعلی (Inventory)

### ۱٫۱ دیتابیس سرور (MariaDB) — مهاجرت‌های `001` تا `020`
- **آخرین نسخه مهاجرت اجراشده روی بذر زنده:** `020_expand_abbreviated_gender_forms.sql` (انتشار `rev_gender_format_020` در نسخه `144`).
- **جدول `concepts` فعلی:**
  - ستون‌ها: `id`، `public_id`، `owner_user_id` (`NULL` برای عمومی)، `entry_type`، `grammar_role`، `is_negative`، `primary_category_id`، `default_difficulty`، `priority_stage TINYINT UNSIGNED NULL`، `status`، `active`، `version`، `created_at`، `updated_at`، `deleted_at`.
  - فاقد `language_code`، `full_text` و `owner_scope_key` است؛ یک مدخل صرفاً نماینده یک واژه/عبارت اسپانیایی و ترجمه‌های وابسته آن است.
- **جدول `contents` فعلی:**
  - ستون‌ها: `id`، `public_id`، `concept_id`، `language_code` (`'es'`/`'fa'`)، `content_type` (`'term'`/`'source'`/`'translation'`)، `content_text`، `canonical_key`، `note`، `translation_index`، `created_at`، `updated_at`.
  - تمام معادل‌های فارسی هر کارت به‌صورت ردیف‌های جداگانه داخل `contents` نگهداری می‌شوند و امکان اشتراک‌گذاری یک مدخل فارسی مستقل میان چند مدخل اسپانیایی وجود ندارد.
- **جدول `concept_relations` فعلی:**
  - ستون‌ها: `id`، `public_id`، `owner_user_id`، `owner_scope_key` (در `TestDatabase.php` و مهاجرت‌های متناظر)، `source_concept_id`، `source_concept_public_id`، `target_concept_id`، `target_concept_public_id`، `relation_type`، `is_bidirectional`، `confidence`، `source`، `note`، `deleted_at`، `version`، `client_updated_at`، `created_at`، `updated_at`.
- **جداول وضعیت کاربر فعلی:**
  - `user_learning_states` و `user_difficulty_states` مجزا هستند؛ هنوز جدول مشترک `user_card_state` ساخته نشده است.
  - جدول‌های `user_daily_stats` (مهاجرت `015`) و `user_review_attempts` (مهاجرت‌های `015` و `016`) در سرور ایجاد شده و دو‌نویسی روی آن‌ها در `SyncService.php` فعال است.
  - **تأیید ممیزی ستون‌های حذف‌شده:** جست‌وجوی سراسری روی `src/`، `web/js/`، `android-reference/app/src/main/`، `database/` و `tests/` نشان داد ستون‌های `monthly_wrong_count` و `has_path_failure` **در هیچ‌یک از فایل‌های کد و مهاجرت وجود ندارند** (تأیید عملی تصمیم بخش ۶ نسخه ۵).

### ۱٫۲ دیتابیس اندروید (`android-reference` / Room)
- **نسخه فعلی `YadinDatabase.kt`:** **`version = 16`** (`MIGRATION_15_16` ستون `priorityStage` را به `concepts` افزوده است). نسخه بعدی برای کاتالوگ/وضعیت جدید `17` خواهد بود.
- **نکات بحرانی Room و `SeedImporter`:**
  - در `YadinDatabase.kt` گزینه `fallbackToDestructiveMigration()` وجود دارد که برای کاربر واقعی در ارتقای مسیر واقعی خطرناک است و باید با مهاجرت صریح `MIGRATION_16_17` و آزمون مهاجرت محافظت شود.
  - `SeedImporter.shouldImportSeed()` (خطوط ۵۱۴-۵۴۴) زمانی که `learningCount < totalCount * 2` یا `difficultyCount < totalCount * 2` باشد بازسازی بذر را فعال می‌کند و در `SeedImporter` (خطوط ۹۰۲-۹۵۹) برای همه واژگان (بیش از ۱۳ هزار واژه × ۲ جهت ≈ ۲۶٬۹۰۰+ ردیف) ردیف پیش‌فرض `LearningStateEntity` و `DifficultyStateEntity` را پیشاپیش درج می‌کند.
  - `CloudSyncManager.upsertServerConceptInTransaction` نیز برای هر واژه جدید همگام‌سازی‌شده ردیف‌های دست‌نخورده پیش‌فرض درج می‌کند.
  - `LearningEligibilityQueryBuilder.kt` و `LearningDao.kt` بیشتر کوئری‌های صف مرور و شمارش آمار را با `INNER JOIN learning_states ls ON ls.conceptId = c.id` شروع می‌کنند؛ بنابراین با تنبل‌شدن `user_card_state` (عدم ذخیره ردیف برای کارت‌های تمرین‌نشده)، همه آن کوئری‌ها باید از `concepts` به همراه `LEFT JOIN user_card_state` شروع شوند.

### ۱٫۳ دیتابیس وب (`web/js/core/db.js`) و محیط تست (`tests/TestDatabase.php`)
- **IndexedDB وب:** `DB_VERSION = 3` با انبارهای `globalCategories`، `globalConcepts`، `learningStates`، `difficultyStates`، `pendingOps` و سایر انبارهای کاربری. هم‌اکنون کل کاتالوگ درون `globalConcepts` با آرایه `contents` و وضعیت‌ها در `learningStates` / `difficultyStates` با کلید `${conceptId}:${direction}` نگهداری می‌شود.
- **`tests/TestDatabase.php`:** آینه SQLite از اسکیمای MariaDB (`001`–`019`) است.

---

## ۲. نتایج آزمون‌های خط مبنا (پیش از تغییرات نسخه ۵)

| بستر | دستور اجراشده | نتیجه واقعی |
|---|---|---|
| اندروید (JUnit / Robolectric) | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **۱۸۳ آزمون موفق، ۰ خطا، ۰ ردشده** (۲۴ کلاس تست در `testDebugUnitTest`) |
| دامنه وب (Node.js `v22`) | `node --test tests/domain-algorithms.test.mjs` | **۵۰ آزمون موفق، ۰ خطا** |
| پایتون (`unittest`) | `python3 -m unittest discover -s tests -v` | **۱۲ آزمون موفق، ۰ خطا** |
| بک‌اند PHP (`tests/run.php`) | بررسی اجرای `php` | **اجرا نشد** (`php` CLI در محیط فعلی کانتینر نصب نیست؛ بازبینی ایستا انجام شد و اجرای نهایی نیازمند محیط PHP/CI است) |

---

## ۳. نتایج ممیزی تجربی روی بذر زنده (`vocabulary_seed.json` — نسخه ۱۴۴)

این اندازه‌گیری به‌صورت فقط‌خواندنی روی بذر همگام‌سازی‌شده سرور در `android-reference/app/src/main/assets/seed/vocabulary_seed.json` (`rev_gender_format_020`، تاریخ `2026-12-19`) انجام شد:

| شاخص | مقدار اندازه‌گیری‌شده | توضیح و اثر بر طراحی |
|---|---|---|
| دسته‌بندی‌ها (`categories`) | **۱۲** | دسته‌های پایه عمومی |
| کل مفاهیم عمومی فعال (`concepts`) | **۱۳٬۴۵۷** | ۱۰۰٪ دارای `priorityStage` بین `۱` تا `۲۰` (`۰` مقدار `NULL`) |
| کل ردیف‌های `contents` | **۴۲٬۶۴۰** | `۱۳٬۴۵۷` ردیف `es` + `۲۹٬۱۸۳` ردیف `fa` |
| نسبت `es` در هر مفهوم | **دقیقاً ۱ به ازای هر مفهوم** | برخورد `es` دقیق یا پس از `cleanText`: **۰ مورد** |
| ردیف‌های `fa` در هر مفهوم | **۱ تا ۲۷** (میانگین ≈ ۲٫۱۷) | ۵٬۵۴۰ کارت تک‌معنایی؛ ۷٬۹۱۷ کارت چندمعنایی (`>= ۲`) |
| متن‌های **یکتای دقیق** فارسی (`fa`) | **۲۵٬۰۳۷** (به‌جای ۲۹٬۱۸۳) | حذف **۴٬۱۴۶ ردیف تکراری فارسی (`۱۴٫۲٪`)** با ادغام دقیق متنی |
| متن‌های `fa` مشترک بین `N >= 2` واژه اسپانیایی | **۲٬۸۶۶ متن فارسی** | توزیع اشتراک: `۲` واژه (`۲٬۰۶۶`)، `۳` واژه (`۵۱۱`)، `۴` واژه (`۱۸۷`)، `۵` واژه (`۵۲`)، `۶` (`۳۰`)، `۷` (`۱۳`)، `۸` (`۳`)، `۱۰` (`۳`)، `۱۴` (`۱`: «فوق‌العاده») |
| یادداشت‌های متصل به `contents` | `۲٬۸۵۰` روی `es`؛ **`۷۵` روی `fa`** | نشان می‌دهد ۷۵ یادداشت اختصاصی زوج ترجمه (مانند «فرم جمع: ...») باید هنگام انتقال به `translations.note` حفظ شوند و گم نشوند |
| تفاوت‌های نگارشی `fa` (`clean_text` فقط فاصله/ي/ك) | **۰ گروه** | بذر ۱۴۴ از نظر `cleanText` یکدست است |
| جفت‌های `fa` صرفاً متفاوت در نیم‌فاصله (`ZWNJ`) | **۵ جفت** | نمونه: `روبهرو`/`رو‌به‌رو`، `صاحبخانه`/`صاحب‌خانه`، `گواهینامه رانندگی`/`گواهی‌نامه رانندگی`، `پاسخگو`/`پاسخ‌گو`، `باقیمانده`/`باقی‌مانده` |
| گروه‌های `fa` با تفاوت نقطه‌گذاری/اعراب/نیم‌فاصله | **۱۴۲ گروه** | عمدتاً تفاوت `سلام` vs `سلام!` یا `گوش کن` vs `گوش کن!`؛ مطابق بخش ۶ نسخه ۵ با کلید دقیق دودویی جدا می‌مانند |
| ردیف‌های `fa` حاوی جداکننده‌های `،`، `,`، `/`، `;`، `؛` | **۴۸۷ ردیف** | `۲۴۴ WORD`، `۱۳۰ PHRASE`، `۱۱۳ SENTENCE` (بیشتر دارای پرانتز توضیحی یا جمله کامل‌اند؛ فقط در بخش‌هایی مانند `شیر، شیره...` یا `نتیجه داده است / برخورد کرده است` چندمعنایی مرکب‌اند) |
| ردیف‌های `es` حاوی `/` یا جداکننده | **۱٬۱۹۲ ردیف** | عمدتاً فرم‌های دوگانه جنسیتی استانداردشده در مهاجرت ۰۲۰ (`El psiquiatra / la psiquiatra`، `Pelirrojo / pelirroja`) |
| کل روابط (`concept_relations`) | **۱۷٬۵۸۶** | `USED_IN: 6,430`، `EXAMPLE_OF: 4,352`، `SYNONYM: 3,303`، `CONTRAST: 1,039`، `RELATED_TO: 981`، `INFLECTED_FORM: 763`، `DERIVED_FROM: 361`، `ANTONYM: 198`، `NEGATIVE_FORM: 159` |
| روابط متقارن (`SYNONYM`/`ANTONYM`/`CONTRAST`/`RELATED_TO`) | **۵٬۵۲۱ ردیف** | **۰** زوج تکراری دوطرفه در بذر ۱۴۴، اما **۴۳ ردیف** دارای `source_concept_id > target_concept_id` که در گام ۲ استاندارد (`source < target`) می‌شوند |

### ۳٫۱ کوئری‌های آماده ممیزی دیتابیس زنده MariaDB (برای داده‌های کاربران واقعی)
چون بذر git شامل داده‌های شخصی کاربران و تاریخچه پاسخ‌های زنده سرور نیست، اجرای فقط‌خواندنی کوئری‌های زیر روی نسخه پشتیبان MariaDB برای آمار واقعی `user_learning_states`، `user_difficulty_states` و مدخل‌های شخصی پیش از گام ۲ لازم است:

```sql
-- الف) تفکیک مدخل‌های فعال عمومی و شخصی و وضعیت ترجمه‌های فارسی
SELECT CASE WHEN c.owner_user_id IS NULL THEN 'global' ELSE 'personal' END AS scope,
       COUNT(DISTINCT c.id) AS active_concepts,
       COUNT(ct.id) AS fa_rows,
       COUNT(DISTINCT BINARY ct.content_text) AS distinct_binary_fa
FROM concepts c
LEFT JOIN contents ct ON ct.concept_id = c.id AND ct.language_code = 'fa' AND TRIM(ct.content_text) <> ''
WHERE c.deleted_at IS NULL AND c.active = 1
GROUP BY scope;

-- ب) سنجش هم‌پوشانی واژگان شخصی با عمومی و درون هر کاربر (آمادگی کلید یکتای دودویی)
SELECT c.owner_user_id, ct.language_code, COUNT(*) AS rows_cnt, COUNT(DISTINCT BINARY ct.content_text) AS distinct_cnt
FROM concepts c
JOIN contents ct ON ct.concept_id = c.id
WHERE c.deleted_at IS NULL AND c.active = 1 AND c.owner_user_id IS NOT NULL
GROUP BY c.owner_user_id, ct.language_code
HAVING rows_cnt > distinct_cnt;

-- ج) شمارش ردیف‌های دست‌نخورده و تمرین‌شده در وضعیت‌های فعلی کاربران
SELECT
  COUNT(*) AS total_ls,
  SUM(CASE WHEN last_reviewed_day IS NULL AND stage = 'DAILY' AND sm2_repetitions = 0 AND fsrs_reps = 0 THEN 1 ELSE 0 END) AS untouched_ls,
  SUM(CASE WHEN last_reviewed_day IS NOT NULL OR stage <> 'DAILY' OR sm2_repetitions > 0 OR fsrs_reps > 0 THEN 1 ELSE 0 END) AS practiced_ls
FROM user_learning_states WHERE deleted_at IS NULL;

-- د) کشف زوج‌های معکوس یا تکراری در روابط متقارن روی سرور زنده (شامل شخصی)
SELECT COALESCE(owner_user_id, 0) AS owner_uid, relation_type,
       LEAST(source_concept_id, target_concept_id) AS id_a,
       GREATEST(source_concept_id, target_concept_id) AS id_b,
       COUNT(*) AS pair_count
FROM concept_relations
WHERE deleted_at IS NULL AND relation_type IN ('SYNONYM','ANTONYM','CONTRAST','RELATED_TO')
GROUP BY owner_uid, relation_type, id_a, id_b
HAVING pair_count > 1;
```

---

## ۴. نقشه کامل وابستگی‌های کد به مدل قدیم

| لایه | فایل‌های کلیدی | وابستگی شکننده به ساختار فعلی | تغییر موردنیاز در گام‌های ۲ و ۳ |
|---|---|---|---|
| سرور | `VocabularyPublisherService.php`، `AdminVocabularyDraftService.php`، `SeedImportService.php` | فرض یک مدخل `es` به همراه آرایه `contents` و `DELETE FROM contents` | نشر مدخل‌های `es`/`fa` در `concepts` + مدیریت `translations` + سازگاری موقت پاسخ قدیمی |
| سرور | `VocabularyQueryService.php` | شمارش `concepts` بدون تفکیک زبان و هیدراته صرفاً از `contents` | ارائه کاتالوگ دو‌زبانه + پیوندهای `translations` و حفظ سازگاری کلاینت‌های قدیمی در بازه گذار |
| سرور | `PersonalVocabularyService.php` | ساخت/ویرایش مدخل شخصی فقط با `contents` و بدون مدخل/پیوند فارسی | ساخت یا اتصال مدخل فارسی در همان `owner_scope_key` کاربر و ساخت پیوند در `translations` |
| سرور | `SyncService.php` | همگام‌سازی جداگانه `learning_state` و `difficulty_state`؛ نبود کنترل مالکیت دو طرف پیوند `translations` | افزودن/نگاشت `user_card_state`، کنترل مالکیت پیوند/مدخل، و حفظ سازگاری `learning_state`/`difficulty_state` تا گام ۵ |
| وب | `web/js/core/db.js`، `web/js/core/sync.js`، `web/js/main.js` | ذخیره کل کاتالوگ با `contents`، انبارهای `learningStates` و `difficultyStates`، پیش‌فرض گرفتن نبود `languageCode` | نگاشت `translations` (دوسویه در حافظه)، وضعیت مشترک کارت، و حفظ کارکرد آفلاین |
| وب | `web/js/core/reviewEngine.js`، `web/js/ui/reviewViews.js` | کلید کارت معکوس همچنان `esConcept.id` است و `buildQuizQuestion` فقط `es` یا `fa` تک‌کارت را حذف می‌کند | پرسش معکوس بر پایه `faConcept.id`، پاسخ معتبر از کل مجموعه `translations` (گزینه A)، منع گزینه‌های انحرافی هم‌معنی در همه مراحل، تبدیل به فلش‌کارت در `< 3` گزینه |
| اندروید | `YadinDatabase.kt`، `ConceptEntity.kt`، `LearningStateEntity.kt`، `DifficultyStateEntity.kt` | Room v16، پیش‌ساخت ردیف‌ها در `SeedImporter`، `INNER JOIN learning_states` در `LearningDao` و `LearningEligibilityQueryBuilder` | ارتقا به Room v17 با `concepts.languageCode`، `translations`، `user_card_state` تنبل، و بازنویسی کوئری‌ها با `LEFT JOIN user_card_state` |
| اندروید | `ReviewRepository.kt`، `VocabularyRepository.kt`، `CloudSyncManager.kt`، `RemoteSeedUpdateRepository.kt` | جهت معکوس روی شناسه اسپانیایی است؛ یکتایی واژگان شخصی فقط روی `es` چک می‌شود؛ `SyncOutboxRecorder` دو جدول جدا می‌فرستد | تفکیک شناسه سؤال بر اساس جهت (`es_id` در عادی / `fa_id` در معکوس)، ارزیابی گزینه A، اولویت لایه متقارن از پیوندهای `es`، و همگام‌سازی یکپارچه |

---

## ۵. قرارداد داده (Data Contract) برای گام‌های ۲ تا ۵

### ۵٫۱ جدول `concepts` (دوزبانه و بدون تکرار دقیق)
1. **ستون‌های افزوده/اصلی:** `language_code` (`'es'` یا `'fa'`)، `full_text` (متن اصلی تمیزشده با حفظ نشانه‌ها)، `owner_scope_key` (`0` برای عمومی، `user_id` برای شخصی؛ یا `NULL`/شناسه کاربر در Room و وب)، `priority_stage` (`1..20` به‌صورت مستقل برای مدخل‌های عمومی هر زبان فعال شامل `'es'` و `'fa'` مطابق تجدیدنظر `2026-12-21` در `MULTILINGUAL_LEARNING_AUDIT.md`، و `NULL` / `UNCLASSIFIED` برای مدخل‌های فاقد شواهد کافی و شخصی‌ها). *(تصمیم قدیمی‌تر مبنی بر `NULL` دائمی `fa` جایگزین شد.)*
2. **قانون یکتایی (تصمیم بخش ۶ نسخه ۵):** یکتایی دودویی دقیق (`utf8mb4_bin` در MariaDB / `COLLATE BINARY` در SQLite) روی `(owner_scope_key, language_code, full_text)` پس از نرمال‌سازی تمیزشده استاندارد (`trim` + `NFC` + یکسان‌سازی `ي/ى/ك` + حذف `ZWSP` + فشرده‌سازی فاصله و نیم‌فاصله تکراری). تفاوت در نقطه‌گذاری (`سلام` vs `سلام!`) یا نیم‌فاصله (`صاحبخانه` vs `صاحب‌خانه`) دو مدخل مستقل باقی می‌ماند.
3. **مدیریت هم‌نامی در دامنه شخصی و عمومی:** اگر کاربر واژه شخصی دقیقاً هم‌نام یک واژه عمومی بسازد، هر دو در دو `owner_scope_key` مجزا می‌مانند و پیوندهای شخصی کاربر فقط به `owner_scope_key = user_id` محدود می‌شوند. اگر دو دستگاه یک کاربر هم‌زمان واژه شخصی دقیقاً یکسان بسازند، روی سرور تحت همان کلید یکتای `(user_id, language_code, full_text)` به یک شناسه نهایی همگرا می‌شوند.

### ۵٫۲ جدول `translations` (پیوند دوسویه اسمی بدون وضعیت یادگیری)
1. **ستون‌ها:** `id`, `public_id` (`CHAR(36)`), `owner_user_id` (`NULL` عمومی / `user_id` شخصی), `owner_scope_key`, `es_id`, `fa_id`, `es_order`, `fa_order`, `note` (`TEXT NULL` — برای حفظ ۷۵ یادداشت زوجی موجود و نکات معنایی اختصاصی بدون تکثیر مدخل), `example` (`TEXT NULL`), `source` (`'SEED' | 'ADMIN' | 'USER'`), `version`, `client_updated_at`, `created_at`, `updated_at`, `deleted_at`.
2. **قیدها و ایندکس‌ها:**
   - یکتای دودویی/شناسه‌ای فعال: `(owner_scope_key, es_id, fa_id)` (یا حفظ تاریخچه حذف نرم با شناسه یکتای بازگردانی‌شده هنگام افزودن دوباره همان جفت در همان دامنه).
   - ایندکس جهت عادی (`es -> fa`): `(es_id, owner_scope_key, deleted_at, es_order, fa_id)`.
   - ایندکس جهت معکوس (`fa -> es`): `(fa_id, owner_scope_key, deleted_at, fa_order, es_id)`.
   - **منع پیوند متقاطع غیرمجاز:** هیچ پیوند عمومی نمی‌تواند به مدخل شخصی کاربر اشاره کند، و مدخل شخصی کاربر دیگر هرگز نباید در پاسخ‌های یا فهرست‌های کاربر اول دیده شود.
3. **عدم ذخیره وضعیت یادگیری روی پیوند:** هیچ ستون `stage`/`next_review_day`/`streak` روی `translations` قرار نمی‌گیرد. افزودن یا حذف یک معادل فارسی روی یک مدخل اسپانیایی سررسید و پارامترهای `user_card_state` آن مدخل را تغییر نمی‌دهد (مگر وقتی آخرین پیوند فعال یک مدخل قطع شود).

### ۵٫۳ جدول `concept_relations` (استانداردسازی روابط متقارن)
1. **انواع متقارن (`SYNONYM`, `ANTONYM`, `CONTRAST`, `RELATED_TO`):** هنگام درج و مهاجرت، الزام می‌شود `source_concept_id < target_concept_id` (و هم‌راستاسازی `public_id` متناظر) و `is_bidirectional = 1`.
2. **انواع جهت‌دار (`NEGATIVE_FORM`, `INFLECTED_FORM`, `DERIVED_FROM`, `EXAMPLE_OF`, `USED_IN`):** جهت معنایی اصلی حفظ می‌شود و `is_bidirectional = 0`.
3. **ایندکس‌ها:** یکتایی `(owner_scope_key, source_concept_id, target_concept_id, relation_type)` (روی ردیف‌های فعال) و ایندکس معکوس `(target_concept_id, relation_type)` برای واکشی سریع در جهت رفت و برگشت.

### ۵٫۴ جدول `user_card_state` (وضعیت تنبل ادغام‌شده)
1. **کلید یکتا:** در مهاجرت اولیه `022` به‌صورت `(user_id, concept_id, direction)` ساخته شد؛ طبق تجدیدنظر چندزبانه `2026-12-21` (`MULTILINGUAL_LEARNING_AUDIT.md`) در مهاجرت افزایشی جدید (`023+`) به **`(user_id, prompt_entry_id, target_language)`** به همراه `public_id` یکتا برای هر مسیر ارتقا می‌یابد.
2. **اصل تنبل‌بودن (Lazy Creation):** تا زمانی که کاربر روی `(concept_id, direction)` پاسخی ثبت نکرده یا دشواری آن را دستی تغییر نداده باشد، هیچ ردیفی ایجاد نمی‌شود. کارت تمرین‌نشده در کوئری‌ها با `LEFT JOIN user_card_state` شناسایی می‌شود (`stage` ضمنی `'DAILY'`، `difficulty` ضمنی از `concepts.default_difficulty`).
3. **ستون‌های نگهداری‌شده:**
   - زمان‌بندی و الگوریتم: `stage` (`DAILY|WEEKLY|MONTHLY|LEARNED`), `next_review_day`, `last_reviewed_day`, `sm2_repetitions`, `sm2_interval_days`, `sm2_ease_factor`, `fsrs_stability`, `fsrs_difficulty`, `fsrs_reps`, `fsrs_lapses`, `fsrs_state`, `consecutive_wrong`.
   - دشواری: `difficulty`, `difficulty_consecutive_correct`, `difficulty_consecutive_wrong`, `has_reached_very_hard`.
   - شمارنده‌های تجمعی ادغام دو دستگاه: `total_reviews`, `total_correct`, `lapses`, `last_attempt_at` (ms epoch), `last_device_id`.
   - همگام‌سازی: `rev` (یا `version` در دوره سازگاری پیش از سوییچ کامل)، `client_updated_at`, `updated_at`, `deleted_at`.
   - **حذف‌شده‌ها:** ستون‌های `monthly_wrong_count` و `has_path_failure` وجود نخواهند داشت.
4. **سازگاری API در دوره گذار (گام‌های ۲ تا ۴):** در پاسخ‌های همگام‌سازی سرور، نگاشت دوطرفه برای کلاینت‌های قدیمی (`learning_state` و `difficulty_state`) تا پایان دوره کنترل گام ۵ حفظ می‌شود.

### ۵٫۵ قوانین مرور، انتخاب، ارزیابی و مهاجرت سوابق (گزینه A)
1. **انتخاب و هویت کارت:**
   - در جهت `NORMAL`، شناسه کارت `concept_id` یک مدخل با `language_code = 'es'` است و مجموعه پاسخ‌های معتبر برابر همه مدخل‌های `fa` دارای پیوند فعال در دامنه کاربر (`owner_user_id IS NULL OR owner_user_id = current_user_id`).
   - در جهت `REVERSE`، شناسه کارت `concept_id` یک مدخل با `language_code = 'fa'` است و مجموعه پاسخ‌های معتبر برابر همه مدخل‌های `es` دارای پیوند فعال در دامنه کاربر.
2. **ارزیابی گزینه A:** چه در فلش‌کارت و چه در آزمون چندگزینه‌ای، دانستن یا انتخاب **هر یک** از معادل‌های معتبر در مجموعه پاسخ‌های سؤال برابر **پاسخ صحیح** است و **دقیقاً یک بار** وضعیت `(user_id, prompt_concept_id, direction)` را به‌روز می‌کند؛ وضعیت مستقل مدخل‌های زبان مقصد دست‌نخورده می‌ماند.
3. **گزینه‌های انحرافی آزمون چندگزینه‌ای (فرامرحله‌ای):**
   - هر گزینه انحرافی باید از مجموعه پاسخ‌های معتبر `prompt_concept_id` در **کل دامنه مجاز کاربر بدون محدودیت فیلتر مرحله (`priority_stage`)** حذف شود (مثلاً اگر `hola` در مرحله ۱ و معادل دیگر در مرحله ۱۰ باشد، آن معادل هیچ‌گاه به‌عنوان گزینه غلط نمایش داده نمی‌شود).
   - تکرار متنی بین گزینه‌ها مجاز نیست. اگر پس از حذف معادل‌های معتبر و هم‌نام‌ها کمتر از **۳ گزینه انحرافی سالم** باقی بماند، سؤال بدون ثبت خطا یا تلاش اضافی به‌صورت **فلش‌کارت** ارائه می‌شود.
4. **اولویت و محاسبه لایه جهت معکوس (`REVERSE`) — تجدیدنظر `2026-12-21`:** بخش زیر طبق `docs/MULTILINGUAL_LEARNING_AUDIT.md` جایگزین شده است؛ هر زبان پروفایل مستقل (`priority_stage`, `default_difficulty`, `categoryIds`) خود را دارد و در هر دو جهت (`es -> fa` و `fa -> es`) اولویت سه‌باکتی (باکت ۱: سررسیدهای ضروری مسیر جاری؛ باکت ۲: کل نامزدهای مجاز دارای سابقه پاسخ واقعی در جهت مقابل روی مدخل‌های پیوندشده، بدون سهم ثابت و یکتا روی `prompt_entry_id`؛ باکت ۳: سایر نامزدها طبق الگوریتم معمول) اجرا می‌شود. *(قواعد پیشین وابسته به کمینه مرحله `es` برای `fa` منسوخ شدند.)*
5. **سیاست کلاینت آفلاین:** دستگاه آفلاین بر پایه نسخه کاتالوگ محلی خود (`pinned_revision`) آزمون می‌سازد و تلاش را با `attempt_id` و `prompt_concept_id` ثبت می‌کند؛ در بازگشت آنلاین بدون تغییر معادلِ پاسخ‌شده، تنها یک بار شمارش می‌شود.
6. **مهاجرت داده‌های قدیمی بدون از دست دادن سابقه (موارد مبهم):**
   - **تبدیل قطعی ۱ به ۱:** همه ردیف‌های جهت `NORMAL` (با `es_id` یکسان) و همه مدخل‌های `fa` یکتا در جهت `REVERSE` به‌طور مستقیم با حفظ تمام پارامترهای سررسید/دشواری منتقل می‌شوند.
   - **چند کارت قدیمی `es` به یک مدخل `fa` (`N به ۱` — شامل ۲٬۸۶۶ متن `fa` مشترک در کاتالوگ):** در اجرای آزمایشی گام ۴، برای گزارش مقایسه با قاعده محافظه‌کارانه (کمترین سطح لایتنر + زودترین سررسید معتبر در میان کارت‌های واقعاً تمرین‌شدهٔ مرتبط، بدون دست‌کاری عددی فیلدهای FSRS/SM-2 و در صورت ابهام ثبت در جدول/گزارش موارد مبهم بدون حذف خاموش) بررسی می‌شود.
   - **ردیف‌های مرکب قدیمی (`۱ به چند` مانند «خانه، منزل»):** در صورت نبود شاهد تاریخچه که نشان دهد کاربر کدام زیرمفهوم را پاسخ داده است، در آمار/گزارش ابهام ثبت می‌شود و موفقیت روی آن به همه اجزا تکثیر نمی‌شود.

---

## ۶. پرسش‌ها و موارد نیازمند تصمیم پیش از گام ۲ (کاتالوگ)

بر اساس داده‌های واقعی استخراج‌شده در ممیزی بالا، پیش از اجرای اسکریپت‌های کاتالوگ در گام ۲ لطفاً موارد زیر را تأیید فرمایید:
1. **۷۵ یادداشت متصل به ردیف‌های `fa` (مانند `فرم جمع: Edificios`) در بذر ۱۴۴:** قرارداد داده پیشنهادی این یادداشت‌ها را هنگام مهاجرت به ستون `translations.note` منتقل می‌کند تا هیچ اطلاعاتی حذف نشود و هم‌زمان مدخل `fa` پاک بماند. تأیید می‌فرمایید؟
2. **۵ جفت `fa` صرفاً متفاوت در نیم‌فاصله (`روبهرو` / `رو‌به‌رو` و ...) و ۲۴۴ واژه ترکیبی `WORD` دارای ویرگول/اسلش:** آیا مطابق تصمیم بخش ۶ نسخه ۵، در گام ۲ فعلاً **فقط ادغام دقیق دودویی** اجرا شود و این ۵ مورد + ردیف‌های ترکیبی صرفاً در **گزارش ممیزی و صفحه بررسی مدیریتی** ثبت شوند تا اصلاح غیرخودکار انجام گیرد؟
3. **سیاست ارتقای Room v16 → v17 در اندروید:** در کنار مهاجرت صریح `MIGRATION_16_17`، نگهداری یک نقشه بازگشت (`migration_audit` یا پشتیبان پیش‌مهاجرت) در SQLite اندروید برای حفظ پیشرفت آفلاین کاربر در صورت قطع ناگهانی در میانه مهاجرت گام ۲/۳ توصیه می‌شود.

---

## ۷. مجموعه آزمون‌های پذیرش بخش ۵٫۲ (پیاده‌سازی‌شده در گام ۱)

همه ۱۳ سناریوی جدول بخش ۵٫۲ نسخه ۵ در فایل `tests/test_v5_acceptance.py` بر پایه اسکیمای قراردادی SQLite و قوانین موتور نسخه ۵ پیاده‌سازی و اجرا شده‌اند و به‌عنوان معیار پذیرش برای گام‌های ۲ تا ۵ عمل می‌کنند.

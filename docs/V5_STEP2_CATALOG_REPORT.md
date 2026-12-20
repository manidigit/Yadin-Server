# گزارش گام ۲ معماری نسخه ۵ — کاتالوگ دوزبانه (`concepts` + `translations`) و مهاجرت بدون حذف

تاریخ: `2026-12-20`
مرجع: `docs/yadin-db-new-architecture-proposal.md` (نسخه ۵ نهایی) و `docs/V5_STEP1_AUDIT_AND_CONTRACT.md`

---

## ۱. تصمیم‌های تأییدشده گام ۲

1. **حفظ کامل یادداشت‌های سطح فارسی:** هر `75` مقدار `contents.note` متصل به ردیف‌های فارسی (مانند `فرم جمع: Edificios`) بدون حذف به `translations.note` منتقل و در همگام‌سازی دوجانبه حفظ می‌شود.
2. **ادغام فقط با تطابق دقیق دودویی (`utf8mb4_bin` / `COLLATE BINARY` پس از `cleanText`):** هیچ ادغام خودکاری روی نیم‌فاصله (`ZWNJ`) و هیچ شکافتن خودکاری روی ردیف‌های فارسیِ ترکیبی انجام نمی‌شود؛ همه موارد در گزارش ممیزی ابهام (`docs/V5_STEP2_AMBIGUITY_AUDIT.json`) ثبت شده‌اند.
3. **ارتقای غیراخلال‌گر Room در اندروید (`v16 -> v17`):** جدول‌های `translations` و `catalog_migration_audit` بدون حذف هیچ‌یک از جدول‌ها یا ردیف‌های پیشرفت کاربر اضافه شده‌اند.

---

## ۲. تغییرات اسکیما و قرارداد شناسه قطعی

### ۲.۱. قرارداد شناسه قطعی UUID v5 (یکسان در سرور، پایتون و اندروید)

- **مفهوم فارسی (`fa`):**
  `yadin:deterministic:fa:{scopeKey}:{cleanedFaText}`
  - سرور/MariaDB/پایتون: `scopeKey = "0"` برای کاتالوگ عمومی (`owner_user_id IS NULL`) و مقدار عددی `owner_user_id` برای واژگان شخصی.
  - اندروید محلی (`BilingualCatalogSupport`): `scopeKey = "0"` برای `scope = "global"` (هم‌نام و هم‌شناسه دقیق با سرور) و `"personal"` برای واژگان شخصی محلی تا هیچ‌گاه با `"0"` برخورد نکند.
- **پیوند ترجمه (`translations`):**
  `yadin:deterministic:tr:{scopeKey}:{lower(esId)}:{lower(faId)}`
- الگوریتم: `SHA-1` نسخه ۵ مطابق RFC 4122 (`version = 5`, `variant = 10xx`).

### ۲.۲. بک‌اند (MariaDB 10.6+ و آینه SQLite در تست‌ها)

- `database/migrations/021_bilingual_concepts_and_translations.sql` (مهاجرت `021` تکرارپذیر/idempotent بدون تغییر در مهاجرت‌های `001` تا `020`):
  - افزودن `owner_scope_key`، `language_code`، `full_text` (`utf8mb4_bin`) و `active_unique_hash` روی `concepts`.
  - ایجاد جدول `translations` (دوسویه، بدون ستون وضعیت یادگیری) با ایندکس‌های پوشش‌دهنده دو جهت و کلید یکتای `(owner_scope_key, es_id, fa_id)`.
  - ایجاد جدول‌های `catalog_id_mappings` و `catalog_ambiguity_audit` برای ردیابی و بازگشت‌پذیری.
  - پر کردن `full_text` مفاهیم `es`، یکتاسازی دقیق دودویی مفاهیم `fa`، ساخت پیوندهای `translations` با حفظ `note` و کمینه `es_order`، و استانداردسازی روابط متقارن `concept_relations` (`source < target` با ادغام ویژگی‌های ردیف معکوس قبل از حذف).
- `tests/TestDatabase.php`: هم‌ترازسازی کامل آینه SQLite 3.40.1 با اسکیمای `021` شامل ستون تولیدشده `owner_scope_key`، ایندکس یکتای جزئی `uq_concepts_active_scope_lang_text` و ایندکس‌های جستجو.
- `src/Support/Uuid.php`: افزودن `bilingualConceptId` و `translationId`.
- `src/Support/BilingualCatalogHelper.php`: کمک‌تابع‌های استانداردسازی روابط متقارن و همگام‌سازی `translations`.
- **سرویس‌های به‌روزرسانی‌شده بک‌اند:**
  - `src/Services/VocabularyQueryService.php`
  - `src/Services/VocabularyPublisherService.php`
  - `src/Services/AdminVocabularyDraftService.php`
  - `src/Services/StorageDiagnosticsService.php`
  - `src/Services/SeedImportService.php`
  - `src/Services/PersonalVocabularyService.php`
  - `src/Services/SyncService.php`

### ۲.۳. اندروید (Room `v16 -> v17` + نگهداری دوگانه)

- **موجودیت‌ها، DAO و ابزار مشترک:**
  - `ConceptEntity.kt`: افزودن `languageCode = "es"` و `fullText: String? = null` و ۳ ایندکس Room.
  - `ConceptRelationEntity.kt`: افزودن ایندکس `[targetConceptId, relationType]`.
  - `TranslationEntity.kt`: جدول جدید `translations` با کلید خارجی `ON DELETE CASCADE` به `concepts(id)` و ۶ ایندکس دقیق.
  - `CatalogMigrationAuditEntity.kt`: جدول جدید `catalog_migration_audit` با ۳ ایندکس.
  - `TranslationDao.kt`: عملیات خواندن/نوشتن/حذف نرم/پاک‌سازی ترجمه‌ها و مفاهیم `fa`.
  - `BilingualCatalogSupport.kt`: تولید UUID v5 هم‌تراز با سرور، `extractEsFullText`، `isSymmetricRelation`، `canonicalizeRelation` و `syncConceptTranslations`.
- **جدول‌های DAO فیلترشده روی `languageCode = 'es'`:**
  - `ConceptDao.kt`: فیلتر `languageCode = 'es'` روی شمارش، واکشی و دسته‌بندی؛ افزودن `getConceptsByLanguage`؛ و به‌روزرسانی `searchConceptsFiltered` و `searchConcepts` با `LEFT JOIN contents` + `EXISTS (SELECT 1 FROM translations ...)` تا پیوندهای فارسیِ بدون ردیف `contents` نیز قابل جستجو باشند.
  - `LearningDao.kt`: فیلتر `AND c.languageCode = 'es'` روی تمام ۱۷ کوئری متصل به `concepts c`.
  - `LearningEligibilityQueryBuilder.kt`: افزودن `AND c.languageCode = 'es'`.
  - `FocusConceptDao.kt`: افزودن `AND c.languageCode = 'es'` روی هر ۴ کوئری واژگان متمرکز.
- **پایگاه داده (`YadinDatabase.kt`):**
  - ارتقا به `version = 17` و ثبت `MIGRATION_16_17` (بازطراحی و انطباق کامل نام ستون‌ها، کلیدهای خارجی و نام ایندکس‌ها با `YadinDatabase_Impl.java` تولیدشده توسط KSP).
  - رفع خطای کامپایل smart-cast روی `tr.note` و `tr.deletedAt` درون حلقه درج `translations` با انتقال به متغیرهای محلی تغییرناپذیر.
  - نگهداری دست‌نخورده تمام جدول‌های پیشرفت کاربر (`learning_states`, `difficulty_states`, `focus_concepts`, `review_sessions`, `review_session_items`, `review_history`).
- **نگهداری دوگانه در مخازن و سرویس‌های اندروید:**
  - `SeedImporter.kt`: پرکردن `fullText` مفاهیم `es`، یکتاسازی سریع در حافظه و درج دسته‌ای (`chunked(500)`) مفاهیم `fa` و `translations` با حفظ `note` و `esOrder`، حذف ترجمه‌های مفاهیم منسوخ و استانداردسازی روابط بذر.
  - `CloudSyncManager.kt`: حذف نرم ترجمه‌ها هنگام حذف واژه شخصی یا غیرفعال‌شدن بدون محتوا، همگام‌سازی ترجمه‌ها در `upsertServerConceptInTransaction` و استانداردسازی روابط شخصی و سروری.
  - `RemoteSeedUpdateRepository.kt`: حذف نرم ترجمه‌ها در حذف افزایشی و استانداردسازی یال‌های موجود و ورودی.
  - `VocabularyRepository.kt`: استانداردسازی `addUserRelation`، پاک‌سازی ترجمه‌ها در `purgeInactiveWords`، همگام‌سازی در `addWord`/`updateWord` و حذف نرم در `deleteWord`.
  - `BackupRepository.kt`: پاک‌سازی ترجمه‌ها در بازیابی جایگزین (`isReplace && hasVocabInData`)، استانداردسازی روابط و همگام‌سازی دسته‌ای مفاهیم `fa` و `translations` پس از بازیابی محتواها.
  - `VocabularyAuditService.kt`: همگام‌سازی ترجمه‌ها پس از اصلاح/ادغام و حذف ترجمه‌های مفاهیم تکراریِ حذف‌شده.

---

## ۳. گزارش ممیزی ابهام کاتالوگ (بذر نسخه `144` / `rev_gender_format_020`)

ابزار تولید گزارش: `scripts/generate_catalog_ambiguity_report.py`
خروجی کامل: `docs/V5_STEP2_AMBIGUITY_AUDIT.json`

| شاخص | مقدار |
| --- | ---: |
| مفاهیم اسپانیایی (`es`) | `13,457` |
| ردیف‌های فارسی در `contents` | `29,183` |
| مفاهیم فارسی یکتا پس از حذف تکرار دقیق دودویی | `25,037` |
| ردیف‌های تکراری دقیقِ حذف‌شده | `4,146` |
| پیوندهای فعال `translations` | `29,183` |
| مفاهیم فارسی مشترک بین چند واژه `es` | `2,866` |
| یادداشت‌های `fa` حفظ‌شده در `translations.note` | `75` |
| جفت‌های صرفاً متفاوت در نیم‌فاصله (`ZWNJ`) — ادغام‌نشده | `5` |
| ردیف‌های فارسی ترکیبی (دارای جداکننده) — شکافته‌نشده | `487` (`244 WORD`, `130 PHRASE`, `113 SENTENCE`) |
| کل روابط `concept_relations` | `17,586` |
| روابط متقارن معکوس (`source > target`) جهت استانداردسازی | `43` |

---

## ۴. نتایج واقعی راستی‌آزمایی و آزمون‌ها

| مجموعه آزمون | دستور | نتیجه |
| --- | --- | --- |
| گزارش ابهام کاتالوگ | `python3 scripts/generate_catalog_ambiguity_report.py` | **موفق (`exit 0`)** — تولید `docs/V5_STEP2_AMBIGUITY_AUDIT.json` با ارقام جدول بالا |
| آزمون‌های پایتون + SQLite | `python3 -m unittest discover -s tests -v` | **موفق (`29/29`, `3.675s`)** — شامل ۱۳ آزمون پذیرش v5 و ۴ آزمون جدید `test_v5_step2_catalog.py` |
| آزمون‌های دامنه وب | `node --test tests/domain-algorithms.test.mjs` | **موفق (`50/50`, `498.8ms`)** |
| آزمون‌های اندروید + کامپایل Room v17 | `bash android-reference/gradlew -p android-reference :app:testDebugUnitTest -PexcludeLiveSeedSync=true` | **موفق (`185/185` در ۲۴ مجموعه، `0` خطا، `0` ردشده)** — شامل `MigrationTest` بازطراحی‌شده با JUnit 4 خالص + Proxy روی `SupportSQLiteDatabase` |
| آزمون زنده PHP (`tests/run.php`) | — | **اجرا نشد (محدودیت محیط):** دستور `php` روی این کانتینر نصب نیست (`php=MISSING`)؛ اعتبار اسکیما و مهاجرت `021` از طریق SQLite و بازبینی ایستا تأیید شد. |

### نکته درباره `MigrationTest.kt` در اندروید

پروژه `android-reference` وابستگی Robolectric یا `androidx.test:core` ندارد (`app/build.gradle.kts` صرفاً `junit:4.13.2` دارد). بنابراین بدون افزودن وابستگی سنگین ناخواسته به `build.gradle.kts`، `MigrationTest.kt` به صورت JUnit 4 خالص نگهداری شد و علاوه بر بررسی نسخه‌ها، اجرای `MIGRATION_16_17` با اعتبارسنجی دقیق SQL و نام ایندکس‌ها (هم‌تراز با `YadinDatabase_Impl.java` تولیدشده توسط KSP)، انطباق UUID v5 با قرارداد سرور و استانداردسازی روابط متقارن را آزمون می‌کند.

---

## ۵. ضمانت بازگشت‌پذیری و آمادگی برای گام ۳

- مهاجرت‌های `001` تا `020` و جدول‌های `contents` دست‌نخورده باقی مانده‌اند تا مسیر بازگشت (rollback) و مقایسه سایه‌ای گام ۴ محفوظ باشد.
- هیچ ستون وضعیت یادگیری به `translations` اضافه نشده و رفتار انتخاب کارت و آزمون در گام ۲ تغییر نکرده است.
- گام بعدی: **گام ۳ (مرور)** — تنها پس از تأیید صریح کاربر آغاز خواهد شد.

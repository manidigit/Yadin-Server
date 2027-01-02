# نقشهٔ راه معماری یکپارچه و بهینه‌سازی دیتابیس یادین (v2 · فاز B)

آخرین به‌روزرسانی: **۲ ژانویه ۲۰۲۷** · هم‌راستا با:
- **Android:** `8.4` (`versionCode 1008`) · **Room:** `20` (مهاجرت غیرمخرب `19 → 20`)
- **Catalog:** `schemaVersion 2` · `seedRevision 151` (`unified_v2_151`)
- **Web:** `IndexedDB v5` (`yadin_web_v1`)
- **Server:** `PHP 8.3` / `MariaDB 10.6` · مهاجرت غیرمخرب `027_unified_v2_schema_and_retention.sql`
- **Contract:** [`tests/fixtures/shared-data-contract.v2.json`](../tests/fixtures/shared-data-contract.v2.json) (`syncProtocolVersion: 2`)

---

## ۱. وضعیت فازها

| فاز | وضعیت | خلاصه |
| --- | --- | --- |
| **فاز A (ممیزی و طراحی)** | تکمیل و تأیید شده | تحلیل `vocabulary_seed.json.gz` (rev 150) در برابر `yadin-content-refined.sqlite.gz` و طراحی معماری واحد |
| **فاز B (پیاده‌سازی غیرمخرب v2)** | **تکمیل شده** | پیاده‌سازی قرارداد مشترک v2، کاتالوگ `unified_v2_151`، Room `20`، MariaDB `027`، IndexedDB `v5`، تک‌نویسی `user_card_state`، خواندن تنبل، CI آفلاین اندروید و دیپلوی دستی سرور |
| **فاز C (پاک‌سازی فیزیکی / تخریبی)** | **اجرا نشده (نیازمند تأیید جداگانه)** | حذف فیزیکی جدول‌های قدیمی (`DROP TABLE`)، پاک‌سازی آرشیوهای تاریخی و حذف فایل مرجع کمکی |

---

## ۲. مقایسهٔ واقعی حجم و شمارش کاتالوگ (rev 150 → rev 151)

> تمام اعداد زیر به‌طور مستقیم از خروجی `scripts/build_catalog_v2.py` و فایل‌های مخزن اندازه‌گیری شده‌اند.

| شاخص | مبنای `offline_150` (v1) | جدید `unified_v2_151` (v2) | تغییر |
| --- | --- | --- | --- |
| **JSON خام** | `32,523,523` B (`31.02 MB`) | `20,249,148` B (`19.31 MB`) | **`-37.7%`** |
| **فایل فشرده `.json.gz`** | `7,197,834` B (`6.86 MB`) | `5,090,692` B (`4.85 MB`) | **`-29.3%`** |
| **فایل خام داخل APK assets** | `vocabulary_seed.json` (تکراری) | **حذف شده (فقط `.json.gz`)** | صرفه‌جویی مضاعف |
| **پیش‌ساختن ردیف‌های خالی وضعیت در نصب تازه** | `105,254` ردیف (`learning_states` + `difficulty_states`) | **`0` ردیف (Lazy)** | **`-100%`** |
| **مفاهیم اسپانیایی (`es`)** | `13,833` | `13,833` | حفظ ۱۰۰٪ |
| **مفاهیم فارسی (`fa`)** | `24,961` | `24,961` | حفظ ۱۰۰٪ |
| **ترجمه‌ها (`translations`)** | `29,539` | `29,539` (`3,505` دارای یادداشت) | حفظ ۱۰۰٪ |
| **روابط (`relations`)** | `19,533` | `19,533` (`0` یتیم / خودارجاع / تکراری) | حفظ ۱۰۰٪ |
| **یادداشت‌های اسپانیایی (`concepts.note`)** | در `contents` | `3,226` منتقل‌شده به `concepts.note` | حفظ ۱۰۰٪ |
| **نگاشت شناسه‌های قدیمی (`idAliases`)** | — | `1,336` (`faId → serverFaId`) | جدول `catalog_id_aliases` |
| **شناسه‌های بازنشسته (`retiredGlobalIds`)** | `246` | `246` | حفظ ۱۰۰٪ |
| **دسته‌بندی‌ها / نگاشت‌ها** | `12` / `12,137` | `12` / `12,137` | حفظ ۱۰۰٪ |

- **`gzSha256` (rev 151):** `2a9105fc97ac95108343a39bb10deac22a69081272f7f40ea893069714a2eb6c`
- **`rawSha256` (rev 151):** `f3374841d8a6d16dd23b16a8c2a1aa6472a5d28a13a1b822a6fd1a5474b77dbd`
- **مبنای مرجع:** `android-reference/seed/vocabulary_seed.json.gz` (نسخهٔ ۱۵۰) مرجع قطعی بوده است؛ فایل کمکی `yadin-content-refined.sqlite.gz` بدون تغییر باقی مانده و ۲۴ مورد `NEEDS_REVIEW` دست‌نخورده حفظ شده‌اند.
- **موارد اندازه‌گیری‌نشده در این محیط:** حجم نهایی APK امضاشده و حجم واقعی دیتابیس زنده MariaDB (نیازمند اجرای GitHub Actions / بررسی سرور زنده).

---

## ۳. معماری یکپارچهٔ لایه‌ها در فاز B

1. **محتوای اصلی (Catalog v2):**
   - ساختار منطقی مشترک: `concepts` (ES و FA مستقل با `defaultDifficulty` و `note`)، `translations` (چندبه‌چند با `esOrder` / `faOrder` / `note`)، `concept_relations`، `categories`، `concept_categories` و `catalog_id_aliases`.
   - `contents` و `difficultyStates` از بذر v2 حذف شده‌اند.
2. **وضعیت یادگیری (Lazy Canonical State):**
   - `user_card_state` تنها مرجع فعال خواندن و نوشتن است (`legacyDualWrite = false`، `lazyCardStateReads = true`، `reviewMode = bilingual`).
   - برای کارت‌های دست‌نخورده هیچ ردیفی ایجاد نمی‌شود؛ خواندن تنبل `stage = DAILY` و `difficulty = concept.defaultDifficulty` را برمی‌گرداند.
   - نوشتن دوگانه روی `learning_states` / `difficulty_states` صرفاً با فعال‌سازی صریح پرچم انجام می‌شود.
3. **مهاجرت‌های غیرمخرب:**
   - **Android Room `19 → 20` (`YadinMigration19To20.kt`):** افزودن `concepts.defaultDifficulty`، `concepts.note`، `user_card_state.promptLanguage`، ایجاد `catalog_id_aliases`، انتقال صرفاً ردیف‌های تمرین‌شده/ویرایش‌شده به `user_card_state`، هم‌ترازی `totalReviews`/`totalCorrect`/`lapses` از `review_history` صرفاً برای ردیف‌های دارای `totalReviews = 0`. بدون `fallbackToDestructiveMigration` و بدون `DROP TABLE`.
   - **MariaDB `027` (`027_unified_v2_schema_and_retention.sql`):** افزودن `concepts.note` و ایندکس‌های ترکیبی، ایجاد `catalog_id_aliases`، انتقال یادداشت ES، هم‌ترازی ایمن `user_card_state`، و ایندکس‌های نگهداری (`sync_operations`, `sync_change_log`, `audit_logs`, `access_tokens`, `refresh_tokens`).
   - **Web IndexedDB `v4 → v5` (`web/js/core/db.js`):** افزودن `globalTranslations` و `catalogIdAliases`، انتقال تکرارپذیر ردیف‌های تمرین‌شده/ویرایش‌شده به `userCardStates`، هم‌پوشانی `userCardStates` روی `learningMap`/`difficultyMap` هنگام هیدراتاسیون، و حذف شرط `v5EnqueueUserCardStateSync`.
4. **نگهداری داده‌های پررشد (Retention Policy):**
   - `sync_operations`: ۲ روز · `sync_change_log`: ۳۰ روز · `audit_logs`: ۹۰ روز · `vocabulary_changes` payload: ۳۰ روز · `access_tokens` منقضی: ۲۴ ساعت · `refresh_tokens` منقضی: ۷ روز · `rate_limits`: ۲ روز · `completed review_session_items`: ۷ روز · **`user_review_history` و `user_daily_stats`: دائمی**.
5. **محافظت‌های کاتالوگ:**
   - Android (`SeedImporter.kt`) و Server (`SeedImportService.php`): جریان فشرده `GZIPInputStream`، رد کردن دانگرید (`incomingRevision < installedRevision`)، رد کردن تعارض هم‌نسخه با SHA-256 متفاوت، حفظ رکوردهای شخصی (`owner_user_id IS NOT NULL`) و هم‌ترازی ارجاعات از طریق `catalog_id_aliases`.

---

## ۴. بیلد آفلاین اندروید و GitHub Actions

- **`.github/workflows/android.yml`:** بیلد و تست اندروید به‌طور کامل از سرور زنده مستقل است؛ بررسی `--check-live-version-code` پشت ورودی اختیاری `check_live_version_code` (پیش‌فرض `false`) قرار گرفته و `prepare_seed.py` فایل `.json.gz` داخل مخزن را آفلاین تأیید می‌کند.
- **`.github/workflows/deploy.yml`:** استقرار FTPS روی هاست فقط با اجرای دستی **`workflow_dispatch`** مجاز است (پوش عادی روی `main` فقط `validate` و `validate-mariadb` را اجرا می‌کند). مقدار پیش‌فرض تولید `.env` روی `V5_LEGACY_DUAL_WRITE=false` تنظیم شده است.

```bash
# بازسازی و اعتبارسنجی کاتالوگ v2 و تست‌های محلی
python3 scripts/prepare_seed.py && python3 scripts/prepare_seed.py --verify-only
python3 -m unittest tests/test_prepare_seed.py tests/test_v5_step2_catalog.py tests/test_v5_step5_cutover.py tests/test_shared_contract_v2.py tests/test_db_optimization_audit.py tests/test_android_version_sync.py -v
node --test tests/*.test.mjs
python3 scripts/bump_android_version.py --check-sync
```

---

## ۵. کارهای باقی‌مانده برای فاز C (نیازمند تأیید صریح پس از تست عملی)

- اجرای تست‌های **CI-only** در GitHub Actions: `php -l` / `php tests/run.php` / `php tests/phase2-db-optimization.php` / تست‌های `mariadb:10.6` (`review138-maria`, `stage2a-sql-audit-maria`, `snapshot-relations-maria`, `stage2b-migration-maria`) / `./gradlew testDebugUnitTest` / `assembleDebug` و شبیه‌ساز Android 14.
- نصب و تست دستی ارتقای درجا (`Room 19 → 20` و `IndexedDB v4 → v5`) روی ۲ دستگاه واقعی کاربران.
- بررسی و تصمیم‌گیری نهایی دربارهٔ حذف فیزیکی جدول‌های قدیمی (`contents`, `learning_states`, `difficulty_states`, `g23_restore`, `catalog_id_mappings`, `catalog_ambiguity_audit`, `user_card_state_reconciliation`, `catalog_migration_audit`).
- پاک‌سازی فایل مرجع کمکی `yadin-content-refined.sqlite.gz` و فایل اضافهٔ ریشه `=` پس از اتمام دورهٔ پایش.
- بررسی وضعیت ۲۴ مورد `NEEDS_REVIEW` در صورت تصمیم به پالایش معنایی آینده.

# گزارش ممیزی، ریشه‌یابی و راهکار اصلاح ناسازگاری شناسه‌های داخلی و عمومی (Dual-ID)

> **به‌روزرسانی وضعیت (`2026-12-22`):**
> - اصلاح هفت رابطه معیوب (۶ اصلاح UUID + اصلاح جهت و UUID رابطه `prometen → Prometer`) در مهاجرت افزایشی، تراکنشی و قابل اجرای مجدد **`database/migrations/023_fix_migration017_dual_id_relations.sql`** و فیکسچر `tests/review138-maria.php` پیاده‌سازی شده و آزمون MariaDB آن در `tests/stage2b-migration-maria.php` اضافه شده است (در انتظار استقرار و سبزشدن CI).
> - مهاجرت‌های قبلاً اجراشده (`001` تا `022`) دست‌نخورده باقی مانده‌اند.
> - این اصلاح کاملاً از مهاجرت مرحله 2B (`024_stage2b_multilingual_learning_state.sql`) جدا نگه داشته شده است؛ جزئیات کامل در **`docs/V5_STAGE2B_IMPLEMENTATION_REPORT.md`**.

---

## ۱. خلاصه اجرایی و علت ریشه‌ای (Root Cause)

در ممیزی نسخه ۱۴۴، اختلاف ۶۳ رابطه برطرف شد و Manifest و Snapshot هر دو دقیقاً ۱۷٬۵۹۳ رابطه دارند؛ اما ۷ رابطه همچنان دارای ۱۳ شناسه عمومی مفقود هستند.

بررسی مستقل تمام ۲۲ مهاجرت، تمام سرویس‌های نوشتن/همگام‌سازی و داده‌های مرجع مخزن نشان داد که **این مشکل دو جزء هم‌زمان دارد**:

1. **خطای بازنویسی غیرشرطی در مهاجرت `017_vocabulary_audit_and_relations_fix.sql` (خطوط ۱۰۲۰ تا ۱۰۴۷):**
   در جدول موقت `y017_rel_updates`:
   ```sql
   LEFT JOIN concepts cs ON cs.public_id = COALESCE(u.new_src_pub, r.source_concept_public_id) AND cs.owner_user_id IS NULL AND cs.active = 1
   LEFT JOIN concepts ct ON ct.public_id = COALESCE(u.new_dst_pub, r.target_concept_public_id) AND ct.owner_user_id IS NULL AND ct.active = 1
   SET u.rel_id = r.id,
       u.src_id = COALESCE(cs.id, r.source_concept_id),
       u.dst_id = COALESCE(ct.id, r.target_concept_id),
   ```
   و سپس:
   ```sql
   SET r.source_concept_id = u.src_id,
       r.source_concept_public_id = COALESCE(u.new_src_pub, r.source_concept_public_id),
       r.target_concept_id = u.dst_id,
       r.target_concept_public_id = COALESCE(u.new_dst_pub, r.target_concept_public_id),
   ```
   هنگامی که `u.new_src_pub` یا `u.new_dst_pub` در جدول `concepts` پیدا نشد (`cs.id IS NULL` یا `ct.id IS NULL`)، شناسه عددی داخلی (`source_concept_id` / `target_concept_id`) با `COALESCE` روی مقدار قبلی باقی ماند، **اما** شناسه عمومی ذخیره‌شده (`source_concept_public_id` / `target_concept_public_id`) با UUID ناموجود بازنویسی شد.

2. **علت ایجاد UUIDهای اشتباه (الگوی بازسازی از پیشوند ۸ کاراکتری):**
   تطابق تمام UUIDهای مهاجرت `017` با `docs/learning-priority/priority-matches-20-stages.csv` و `database/migrations/008_confusable_contrasts.sql` نشان داد که **هر ۱۳ شناسه مفقود دقیقاً ۸ کاراکتر اول (پیشوند `time_low`) را با UUID واقعی مشترک دارند**، اما ۲۴ کاراکتر باقی‌مانده کاملاً متفاوت و با نسخه ساختگی UUIDv5 (`-5xxx-`) ساخته شده‌اند — حتی برای واژه‌هایی که UUID واقعی آن‌ها v4 (`-4xxx-`) است (مثل `subió`، `dependen`، `Gustar` و `Quitan`). تنها `Subir` (`c516c941-e578-49cc-bc4b-be10f296a365`) سالم مانده بود زیرا UUID کامل آن از قبل در مهاجرت `008_confusable_contrasts.sql` موجود بود.

---

## ۲. بررسی تمام ۲۲ مهاجرت و سایر بخش‌های مهاجرت `017`

| محدوده بررسی | نتیجه |
|---|---|
| `017` – بلوک `y017_rel_remaps` (خطوط ۹۴۳ تا ۹۷۷) | **سالم.** تمام UUIDها با مرجع تطابق دقیق دارند و شرط `rm.src_id IS NOT NULL AND rm.dst_id IS NOT NULL` مانع از fallback عددی شده است. |
| `017` – بلوک `y017_rel_updates` (خطوط ۹۹۵ تا ۱۰۰۱) | **معیوب.** دقیقاً ۷ رابطه و ۱۳ انتهای آن‌ها دارای UUID بازسازی‌شده از پیشوند هستند. |
| `017` – بلوک `y017_rel_updates` (خط ۱۰۰۲: `866d4768` – `séptimo / séptima` ↔ `siete`) | **سالم.** هر دو UUID با `priority-matches-20-stages.csv` تطابق دقیق دارند. |
| `017` – درج `CONTRAST`های منتخب (خطوط ۱۰۶۲ تا ۱۰۶۴) | **سالم.** تمام ۶ UUID با مرجع تطابق دقیق دارند. |
| `017` – بلوک `y017_upserts` (خطوط ۱۱۴۴، ۱۱۷۷، ۱۱۸۴، ۱۲۶۷، ۱۳۴۱، ۱۴۹۳، ۱۵۰۵، ۱۶۱۵، ۱۷۰۷، ۱۷۰۹، ۱۸۱۶، ۱۸۵۰، ۱۸۵۴) | همان ۱۳ UUID اشتباه در `y017_upserts` نیز تکرار شده‌اند، اما چون `INSERT ... vocabulary_changes` با `INNER JOIN concepts c ON c.public_id = u.concept_pub` انجام شده، به‌صورت بی‌خطر نادیده گرفته شده‌اند. |
| سایر ۲۱ مهاجرت (`001` تا `016` و `018` تا `022`) | **صفر** مورد ناهمخوانی پیشوند (prefix mismatch) یافت شد. |
| `tests/review138-maria.php` (خط ۹۶ و ۱۴۰) | شناسه اشتباه `2ee77e0b-bf8a-5fd5-bc8e-48269925a198` برای `subió` در داده تستی کپی شده بوده است (در مرحله اصلاح پس از تأیید باید هم‌زمان اصلاح شود؛ فعلاً تغییر داده نشده است). |

---

## ۳. جدول کامل هفت رابطه مشکل‌دار و مقایسه معنایی

> **نکته حیاتی:** شناسه‌های عددی واقعی سرور (`concepts.id`)، متن واقعی ذخیره‌شده (`concepts.full_text`) و وضعیت واقعی جهت هر رابطه روی دیتابیس عملیاتی باید **پس از استقرار** از طریق ابزار ممیزی پنل مدیریت (`GET /api/v1/admin/diagnostics/snapshot/dual-id-audit`) یا اسکریپت `database/audits/dual_id_integrity_audit.sql` استخراج و ثبت شوند؛ زیرا این محیط به دیتابیس عملیاتی دسترسی ندارد. جدول زیر مقادیر مرجع مخزن و مقادیر اشتباه مهاجرت `017` را ثبت می‌کند:

| شناسه عمومی رابطه | مبدأ اشتباه در `017` | مبدأ واقعی مرجع (`priority-20-stages`) | واژه مبدأ | مقصد اشتباه در `017` | مقصد واقعی مرجع (`priority-20-stages`) | واژه مقصد | نوع/جهت مورد انتظار |
|---|---|---|---|---|---|---|---|
| `0b0eb7c7-ff7d-435c-b013-34390bdaecaa` | `2ee77e0b-bf8a-5fd5-bc8e-48269925a198` ❌ | `2ee77e0b-c7e1-4a20-a837-7a42e7522ca0` | `subió` | `c516c941-e578-49cc-bc4b-be10f296a365` ✅ | `c516c941-e578-49cc-bc4b-be10f296a365` | `Subir` | `INFLECTED_FORM`, `bi=0` (`subió → Subir`) |
| `af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7` | `d8a3ee25-6052-514b-b658-c5812420092a` ❌ | `d8a3ee25-4814-4102-8c08-e55bd160b333` | `dependen` | `e66c2bb4-621a-5fb3-9e92-e174576d72b1` ❌ | `e66c2bb4-d8eb-5150-b2f9-b3100116a395` | `depender` | `INFLECTED_FORM`, `bi=0` (`dependen → depender`) |
| `c71ed12c-bf08-412f-a37f-6ab227c10207` | `44895497-5e6b-55eb-9da6-fb5b474484d9` ❌ | `44895497-0513-470b-b5f5-a5f7d3028014` | `indican` | `b1388f06-0570-5591-8a9b-677ef3a9c4ff` ❌ | `b1388f06-f358-5abd-acc2-d98eef259b3e` | `indicar` | `INFLECTED_FORM`, `bi=0` (`indican → indicar`) |
| `61d7bd9c-7691-4e2d-ab47-62f1bfd5c872` | `78442270-e340-540d-b779-20389c3eb913` ❌ | `78442270-f750-48da-befc-0bd4b89e4816` | `participan` | `9d087181-91f2-53bc-ac99-362506d9f1a8` ❌ | `9d087181-73a4-5b43-9a87-658955043b43` | `participar` | `INFLECTED_FORM`, `bi=0` (`participan → participar`) |
| `e3c3747e-fd85-49f5-af4b-9a01db115a46` | `7c0f137d-003f-5a84-9053-8a6ad0042f34` ❌ | `7c0f137d-74d6-40de-9392-24c99df9b1d3` | `prometen` | `163333f1-fb1f-545a-b39b-d20cd70065ff` ❌ | `163333f1-3218-5c32-b911-64ffaf7cd9a2` | `Prometer` | `INFLECTED_FORM`, `bi=0` (`prometen → Prometer`) |
| `3fcea680-8976-48ea-bc76-10edcc58970a` | `0bf89355-4347-5e22-944c-5f63bb2457f9` ❌ | `0bf89355-94cc-41eb-920e-091bf054e501` | `gustan` | `e488edb6-fbdf-53a2-82fa-2246a64d5fa3` ❌ | `e488edb6-4c0b-4e10-936d-de985079be3e` | `Gustar` | `INFLECTED_FORM`, `bi=0` (`gustan → Gustar`) |
| `7530540d-c40d-479c-978e-54cbc82fef40` | `18943996-ac7c-522e-9ef8-437e5841d581` ❌ | `18943996-57dd-4ba2-8da6-cc5585743443` | `Quitan` | `b27fbdf0-6902-5462-aa04-7eb7d8029758` ❌ | `b27fbdf0-1089-5417-9b12-94503b06619e` | `quitar` | `INFLECTED_FORM`, `bi=0` (`Quitan → quitar`) |

---

## ۴. بررسی جهت رابطه `INFLECTED_FORM` (صرف فعل ↔ مصدر)

- بر اساس قرارداد رسمی مخزن در مهاجرت `012_review138.sql` (خطوط ۸۵ تا ۱۳۵) و آزمون `tests/review138-maria.php` (خطوط ۹۶ تا ۱۹۲):
  - `source` = صورت صرف‌شده فعل (`subió`, `dependen`, `indican`, `participan`, `prometen`, `gustan`, `Quitan`)
  - `target` = مصدر / ریشه (`Subir`, `depender`, `indicar`, `participar`, `Prometer`, `Gustar`, `quitar`)
  - `is_bidirectional = 0` (یک‌طرفه)
- بنابراین **جهت در نظر گرفته‌شده در خطوط ۹۹۵ تا ۱۰۰۱ مهاجرت `017` با قرارداد مخزن سازگار است.**
- اما از آن‌جا که پیش از مهاجرت `017` این ۷ ردیف از نوع متقارن/دوطرفه (`CONTRAST`) بوده‌اند و `y017_rel_updates` در اتصال به UUIDهای اشتباه شکست خورد، **ممکن است در دیتابیس عملیاتی ترتیب فعلی `source_concept_id` و `target_concept_id` برعکس (`مصدر → صرف`) ذخیره شده باشد.** ابزار ممیزی پنل مدیریت و SQL به‌صراحت وضعیت را با برچسب‌های `DIRECTION_OK`، `DIRECTION_REVERSED`، `TYPE_OR_BIDIR_MISMATCH` و `NEEDS_MANUAL_REVIEW` گزارش می‌کنند.

---

## ۵. بررسی مسیرهای ایجاد، واردسازی، انتشار، ویرایش و همگام‌سازی

| مسیر / کلاس | نحوه نگهداری جفت شناسه عددی و عمومی | ارزیابی |
|---|---|---|
| `SeedImportService::addExistingVocabularyRelations` | `public_id => id` را از `concepts` می‌خواند، موارد ناموجود را رد می‌کند و جفت را با `canonicalizeRelationEndpoints()` می‌نویسد. | امن در برابر ناهمخوانی. |
| `SeedImportService::import` | نقشه `$importedConceptPublicIds` را از درج همان تراکنش می‌سازد و جفت را با `canonicalizeRelationEndpoints()` می‌نویسد. | امن در برابر ناهمخوانی. |
| `VocabularyPublisherService::replaceGlobalOutgoingRelations` | `SELECT id FROM concepts WHERE public_id = :pub AND owner_user_id IS NULL`؛ در صورت نبود `id` رد می‌شود و جفت یک‌جا نوشته می‌شود. | امن در برابر ناهمخوانی. |
| `SyncService::applyPersonalRelation` | هر دو انتها را با `resolveAccessibleConceptId()` بررسی می‌کند و در صورت نبود یکی، درخواست را با `CONCEPT_NOT_ACCESSIBLE` رد می‌کند. | امن در برابر ناهمخوانی. (در `delete` مقدار ذخیره‌شده ردیف برای لاگ خوانده می‌شود.) |
| `BilingualCatalogHelper::syncConceptTranslations` | `$faId` و `$faPub` را هم‌زمان از ردیف `concepts` می‌گیرد و هنگام درج `translations` با هم ذخیره می‌کند. هیچ `UPDATE concepts SET public_id` در کد وجود ندارد. | امن در برابر ناهمخوانی در درج‌های جدید. |
| `PersonalVocabularyService` / `AdminVocabularyDraftService` | فقط با `concepts.public_id` کار می‌کنند و مستقیماً `concept_relations` را تغییر نمی‌دهند. | امن. |
| `VocabularyQueryService::hydrateConcepts` و `getGlobalRelations` | اعتبارسنجی و JOIN با `concepts.id` انجام می‌شود، **اما خروجی API و فیلتر `conceptId` در `getGlobalRelations` هنوز از `r.source_concept_public_id` و `r.target_concept_public_id` ذخیره‌شده استفاده می‌کنند.** | علت ظاهر شدن UUIDهای اشتباه در خروجی API به‌رغم عبور از اعتبارسنجی عددی. |

---

## ۶. جدول `translations` و سایر جدول‌های دارای جفت شناسه داخلی/عمومی

فهرست کامل جدول‌های دارای هر دو شناسه عددی و عمومی که اکنون در ممیزی فقط‌خواندنی (SQL و پنل مدیریت) بررسی می‌شوند:
- `concept_relations` (`source_concept_id`/`source_concept_public_id`, `target_concept_id`/`target_concept_public_id`)
- `translations` (`es_id`/`es_public_id`, `fa_id`/`fa_public_id` + تطابق زبان `es`/`fa` و `owner_scope_key`)
- `vocabulary_changes` (`concept_id`/`concept_public_id`)
- `catalog_id_mappings` (`legacy_content_id`/`legacy_content_public_id`, `es_concept_id`/`es_concept_public_id`, `fa_concept_id`/`fa_concept_public_id`)
- `user_learning_states` (`concept_id`/`concept_public_id`)
- `user_difficulty_states` (`concept_id`/`concept_public_id`)
- `user_focus_concepts` (`concept_id`/`concept_public_id`)
- `user_review_session_items` (`concept_id`/`concept_public_id`, `session_id`/`session_public_id`)
- `user_review_history` (`concept_id`/`concept_public_id`, `session_id`/`session_public_id`)
- `user_card_state` (`concept_id`/`concept_public_id`)

---

## ۷. ارزیابی معماری پیشگیری: استخراج `public_id` از جدول مرجع به‌جای نگهداری تکراری

**وضعیت فعلی:** در `buildRelationValidityClause()` هر دو جدول `concepts sc` و `concepts tc` از قبل با کلید اصلی (`sc.id = r.source_concept_id` و `tc.id = r.target_concept_id`) JOIN شده‌اند. بنابراین خواندن `sc.public_id` و `tc.public_id` در کوئری‌های خواندن:
- **هزینه JOIN اضافی ندارد** (صفر بار جدید روی MariaDB 10.6 با `ATTR_EMULATE_PREPARES = false`).
- **یک منبع حقیقت واحد (Single Source of Truth)** ایجاد می‌کند تا حتی در صورت خطای مهاجرتی قدیمی، API هرگز UUID ناموجود یا ناهمخوان برنگرداند.
- **نیازی به تغییر فوری اسکیما یا حذف ستون ندارد.**

**مقایسه دو گزینه:**

| گزینه | مزایا | معایب / ریسک | توصیه |
|---|---|---|---|
| **الف) استفاده از `sc.public_id` / `tc.public_id` در لایه خواندن (با حفظ موقت ستون‌های فعلی)** | تغییر بسیار کم‌ریسک، صفر تغییر اسکیما، صفر ریسک روی `SyncService` / موبایل / اسکریپت‌های قدیمی، امکان مقایسه هم‌زمان با ابزار ممیزی. | اگر فقط این کار انجام شود و داده‌های معیوب اصلاح نشوند، ناهماهنگی در دیتابیس پنهان می‌ماند. | **پیشنهاد کوتاه‌مدت (فقط پس از اصلاح و تأیید داده‌های واقعی در دیتابیس!).** |
| **ب) حذف کامل ستون‌های `*_public_id` از جدول‌های رابط (`concept_relations`, `translations`, ...)** | حذف ریشه‌ای تکرار در سطح دیتابیس. | تغییر سنگین اسکیما (DDL)، ریسک شکستن مهاجرت‌های قدیمی، گزارش‌های SQL دستی و کوئری‌های فیلتر/ایندکس‌شده در MariaDB 10.6؛ نیازمند برنامه بازگشت کامل. | **به تعویق بیفتد** تا پس از تکمیل فازهای اصلی و پایداری کامل. |

**اقدامات پیشگیری از تکرار در مهاجرت‌ها و واردسازی‌های آینده:**
1. ممنوعیت تولید/بازنویسی دستی UUID از روی پیشوند ۸ کاراکتری؛ هر مهاجرت باید فقط از `concepts.public_id` کاملِ استخراج‌شده از خروجی واقعی دیتابیس استفاده کند.
2. ممنوعیت الگوی `COALESCE(cs.id, r.source_concept_id)` هم‌زمان با `COALESCE(u.new_src_pub, r.source_concept_public_id)`؛ در تمام مهاجرت‌های آتی شرط `cs.id IS NOT NULL AND ct.id IS NOT NULL` (همچون `y017_rel_remaps`) الزامی باشد و در صورت نبود ردیف، مهاجرت یا رکورد متوقف و گزارش شود.
3. اجرای خودکار `GET /api/v1/admin/diagnostics/snapshot/dual-id-audit` و `scripts/verify_snapshot_pagination.py` پس از هر استقرار.
4. حفظ آزمون رگرسیون `tests/snapshot-relations-maria.php` در پایپ‌لاین GitHub Actions.

---

## ۸. ابزارهای ممیزی اضافه‌شده (آماده استفاده پس از استقرار)

1. **اسکریپت SQL فقط‌خواندنی:** `database/audits/dual_id_integrity_audit.sql` (با `SET SESSION TRANSACTION READ ONLY;` و صفر دستور نوشتن/DDL).
2. **سرویس بک‌اند فقط‌خواندنی:** `src/Services/DualIdIntegrityAuditService.php` و endpoint جدید پنل مدیریت:
   - `GET /api/v1/admin/diagnostics/snapshot/dual-id-audit`
   - همچنین خلاصه `dualIdIntegrity` در خروجی `GET /api/v1/admin/diagnostics/snapshot/relations-audit` اضافه شده است.
3. **رابط کاربری پنل مدیریت:** دکمه «ممیزی شناسه‌های داخلی و عمومی» همراه با جدول دقیق هفت رابطه (شناسه عددی، متن واقعی، `public_id` واقعی، `public_id` ذخیره‌شده، مرجع مورد انتظار و `directionCheck.status`) و خروجی JSON قابل کپی.
4. **Verifier کاتالوگ:** `scripts/verify_snapshot_pagination.py` اکنون علاوه بر کنترل‌های قبلی، موارد زیر را نیز شناسایی می‌کند:
   - `internalVsPublicIdSuspectCount` (تشخیص اختلاف شناسه داخلی و عمومی از روی ناسازگاری مدخل متصل‌شده با `sourceConceptId`/`targetConceptId`، حتی اگر UUID اشتباه در کاتالوگ موجود باشد)
   - `prefixMatchCandidates` (پیشنهاد UUIDهای هم‌پیشوند ۸ کاراکتری برای شناسه‌های مفقود)
   - `endpointTupleMismatchCount` (تطابق دقیق `(sourceConceptId, targetConceptId, relationType, isBidirectional)` بین `/snapshot` و `/vocabulary/relations`)
5. **آزمون رگرسیون MariaDB و Python:** بخش جدید در `tests/snapshot-relations-maria.php` و `tests/test_stage2a_multilingual_audit.py`.

---

## ۹. راهکار اصلاح پیشنهادی (فقط برای تأیید بعدی — هنوز اجرا نشده)

**هیچ مهاجرت یا تغییری در دیتابیس عملیاتی ایجاد یا اجرا نشده است.** مراحل امن پس از استقرار نسخه ممیزی:

1. در پنل مدیریت روی **«ممیزی شناسه‌های داخلی و عمومی»** کلیک کنید (یا `database/audits/dual_id_integrity_audit.sql` را اجرا کنید) و خروجی JSON کامل را دریافت کنید.
2. برای هر ۷ رابطه و هر مورد احتمالی دیگر در `concept_relations`، `translations` و جدول‌های دیگر بررسی کنید:
   - آیا `source.realText` و `target.realText` واقعاً همان جفت صرف/مصدر مورد انتظار هستند؟
   - آیا `directionCheck.status` برابر `DIRECTION_OK` است یا `DIRECTION_REVERSED`؟
   - آیا `expectedExistsInConcepts` برای هر دو انتها `true` است؟
   - آیا در `translations` یا سایر جدول‌های دو‌شناسه‌ای مورد مغایر دیگری وجود دارد؟
3. پس از تأیید صریح خروجی واقعی، **یک مهاجرت مستقل و کوچکِ forward-only** نوشته می‌شود که:
   - برای هر ردیف تأییدشده، **با بررسی متن و وجود هر دو انتها (`INNER JOIN`)**، اگر `DIRECTION_OK` بود فقط `source_concept_public_id` / `target_concept_public_id` را از `concepts.public_id` همان `id` همگام‌سازی می‌کند؛
   - اگر `DIRECTION_REVERSED` بود، با `NOT EXISTS` بررسی برخورد یکتایی (`uq_concept_relations_edge`)، هر دو جفت عددی و عمومی را به‌صورت اتمیک جابه‌جا می‌کند تا جهت به `صرف فعل → مصدر` اصلاح شود؛
   - در صورت وجود هرگونه تعارض یا `NEEDS_MANUAL_REVIEW`، هیچ تغییری روی آن ردیف اعمال نمی‌کند و صرفاً گزارش می‌دهد؛
   - نسخه `version` و رکورد `vocabulary_revisions` / `vocabulary_changes` را برای همگام‌سازی کلاینت‌ها به‌درستی ثبت می‌کند.
   - هم‌زمان fixture اشتباه در `tests/review138-maria.php` اصلاح می‌شود.
4. پس از استقرار اصلاح، مجدداً `verify_snapshot_pagination.py` و `dual-id-audit` اجرا می‌شوند تا صفر بودن تمام مغایرت‌ها و حفظ تعداد ۱۷٬۵۹۳ رابطه تأیید شود.

---

## ۱۰. تأییدیه توقف مرحله 2B و مهاجرت `023`

- **مرحله 2B:** متوقف است و هیچ کدی برای آن تغییر نکرده است.
- **مهاجرت `023`:** ایجاد یا اجرا نشده است.
- **مهاجرت‌های قبلی (`001` تا `022`):** بدون هیچ‌گونه ویرایش.

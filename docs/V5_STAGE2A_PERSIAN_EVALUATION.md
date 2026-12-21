# ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (مرحله 2A — نسخه ۲)

- **استقلال از داده اسپانیایی:** `spanishDataUsed = False`
- **تعادل‌سازی مصنوعی مراحل:** `False`
- **ماهیت امتیاز (`rule_score`):** امتیاز خام قاعده‌مند `[0.0, 1.0]` (**غیرکالیبره‌شده — احتمال واقعی صحت نیست؛ `calibrated_probability = null`**)
- **منبع پیکره بسامد:** Prototype heuristic tiers informed by general Persian everyday/formal progression (no bundled external Bijankhan/Hamshahri frequency table is installed in this repository; statistical corpus-backed calibration is required in Stage 2B once live FA concepts are exported).
- **وضعیت کاتالوگ زنده:** live /api/v1/vocabulary/snapshot returns HTTP 500 inside VocabularyQueryService::hydrateConcepts() (verified: cursor=999999999 -> 200 [], cursor=0|1|10000 -> 500; changes?sinceRevision=0 delete -> 200, sinceRevision=143 upsert -> 500).

## ۱. نتایج لایه مستقل پالایش پیش از طبقه‌بندی (`persian_preprocessing_stage2a.py`)

- کل رکوردهای خام ورودی از مخزن: **`1560`**
- حذف‌شده به‌عنوان نویز غیرواژگانی: **`868`**
  - `GRAMMAR_META_EXPLANATION`: **12**
  - `SPANISH_PROSE_OR_LATIN`: **831**
  - `SQL_FRAGMENT`: **25**
- تکرار دقیق نرمال‌شده حذف‌شده: **`48`**
- پذیرفته‌شده برای بررسی: **`644`** (تک‌مدخل تمیز: **`189`**، مرکب/مبهم نگه‌داشته‌شده بدون شکستن خودکار: **`455`**)
- خوشه‌های تنوع نگارشی/نیم‌فاصله (فقط گزارش، **صفر** ادغام خودکار): **`6`**

### نمونه نویزهای حذف‌شده پیش از طبقه‌بندی

| # | متن خام | دلیل حذف | منبع |
|---:|---|---|---|
| 1 | `قطار، سبک و سطح زندگی (مثلاً tren de vida)، سیستم چرخ‌دنده ی` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 2 | `رد شدن در آزمون یا امتحان (در زبان عامیانه اسپانیا: dar/reci` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 3 | `قطار، سبک و سطح زندگی (مثلاً tren de vida)، سیستم چرخ‌دنده ی` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 4 | `حرکت قیچی‌برگردان در فوتبال (chilena / bicicleta)` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 5 | `بلند، طولانی، دست‌ودلباز و سخاوتمند، طول، درازا، برو گمشو!، ` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 6 | `لیوان یا فنجان (در صورت تشابه آوایی با taza، اما tasa به معن` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 7 | `تسلط، مهار و مهارت (در زبان محاوره برخی مناطق آمریکای لاتین:` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 8 | `عوارض سالانه تردد خودرو (مالیات شهرداری وسایل نقلیه موتوری /` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 9 | `وسیله نقلیه جابه‌جایی فردی (VMP، مانند اسکوتر برقی و تک‌چرخ ` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 10 | `کارت مشخصات فنی خودرو (برگه سبز فنی / Tarjeta de ITV)` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 11 | `کلاس تمرینی عضلات پایین‌تنه، شکم و پا (GAP)` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 12 | `قانون سه‌مرحله‌ای تغییر لاین (Retrovisor - Señal - Maniobra:` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 13 | `خودروی امدادی و دارای حق تقدم عبور (در اصطلاحات راهنمایی و ر` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 14 | `شرق (مشرق، با حروف بزرگ: Este)` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |
| 15 | `ام (فعل کمکی اول‌شخص مفرد زمان حال کامل از haber، مانند he c` | `SPANISH_PROSE_OR_LATIN` | `repo_ambiguity_audit` |

## ۲. ارزیابی کاملاً غیرچرخه‌ای روی داده واقعی مخزن (خارج از واژه‌نامه کالیبراسیون)

- مدخل‌های مخزن که با واژه‌نامه کالیبراسیون هم‌پوشانی داشتند و **از معیار اعتبارسنجی کنار گذاشته شدند**: **`16`**
- کل مدخل‌های واقعی خارج از واژه‌نامه ارزیابی‌شده: **`628`**
- طبقه‌بندی‌شده با `rule_score >= 0.55`: **`48`**
- **`UNCLASSIFIED`** (کمبود شواهد بسامدی/واژگانی خارج از واژه‌نامه): **`580`**

### ماتریس متقاطع خارج از واژه‌نامه (`مرحله × سختی پایه`)

| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD |
|---|---:|---:|---:|---:|---:|
| `1` | 1 | 1 | 0 | 0 | 0 |
| `2` | 2 | 2 | 0 | 0 | 0 |
| `3` | 1 | 0 | 1 | 0 | 0 |
| `4` | 1 | 0 | 1 | 0 | 0 |
| `5` | 5 | 0 | 5 | 0 | 0 |
| `8` | 1 | 0 | 1 | 0 | 0 |
| `9` | 16 | 0 | 8 | 0 | 8 |
| `10` | 1 | 0 | 0 | 0 | 1 |
| `11` | 1 | 0 | 1 | 0 | 0 |
| `13` | 3 | 0 | 0 | 1 | 2 |
| `14` | 5 | 0 | 2 | 0 | 3 |
| `17` | 11 | 0 | 0 | 0 | 11 |
| `UNCLASSIFIED` | 580 | 49 | 210 | 236 | 85 |

### دلایل `UNCLASSIFIED` در ارزیابی خارج از واژه‌نامه
- `oov_single_word_missing_corpus_frequency`: **50**
- `insufficient_verified_persian_corpus_evidence`: **138**
- `ambiguous_compound_low_corpus_coverage`: **390**
- `unknown`: **2**

## ۳. مقایسه آزمایشی چند آستانه روی بنچمارک مستقل خارج از واژه‌نامه (`48` نمونه برچسب‌دار)

> آستانه `0.55` صرفاً آزمایشی است. تمام `48` آیتم بنچمارک در آزمون واحد با `assert` تأیید شده‌اند که هیچ اشتراکی با `STAGE_LEXICONS` ندارند.

| آستانه آزمایشی | پوشش (`%`) | نرخ `UNCLASSIFIED` (`%`) | دقت وضعیت طبقه‌بندی (`%`) | یادآوری قابل‌طبقه‌بندی‌ها (`%`) | ویژگی تشخیص OOV (`%`) | دقت بازه مرحله روی طبقه‌بندی‌شده‌ها (`%`) | `FP` (OOV اشتباهی) | `FN` (ازدست‌رفته) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| `0.35` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.45` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.55` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.65` | 39.58 | 60.42 | 100.0 | 63.33 | 100.0 | 89.47 | 0 | 11 |
| `0.75` | 37.5 | 62.5 | 100.0 | 60.0 | 100.0 | 94.44 | 0 | 12 |

### نمونه خروجی‌های خارج از واژه‌نامه (آستانه آزمایشی `0.55`)

| # | متن فارسی | وضعیت موردانتظار | مرحله پیش‌بینی | سختی مستقل | `rule_score` (خام) | بازه هدف |
|---:|---|---|---:|---|---:|---|
| 1 | می‌خواهم آب بنوشم | `CLASSIFIED` | `2` | `EASY` | `0.79` | `1–4` |
| 2 | امروز به خانه می‌روم | `CLASSIFIED` | `5` | `MEDIUM` | `0.81` | `1–4` |
| 3 | می‌توانم کمک کنم | `CLASSIFIED` | `2` | `EASY` | `0.79` | `1–5` |
| 4 | نمی‌دانم کجا است | `CLASSIFIED` | `2` | `EASY` | `0.79` | `1–4` |
| 5 | دیروز باران آمد | `CLASSIFIED` | `3` | `MEDIUM` | `0.79` | `2–5` |
| 6 | فردا به فرودگاه می‌روم | `CLASSIFIED` | `5` | `MEDIUM` | `0.81` | `2–6` |
| 7 | لطفاً این را توضیح دهید | `CLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.29` | `3–7` |
| 8 | چند نفر در جلسه هستند | `CLASSIFIED` | `7` | `MEDIUM` | `0.82` | `5–9` |
| 9 | باید این فرم را امضا کنید | `CLASSIFIED` | `10` | `HARD` | `0.79` | `8–12` |
| 10 | اگر وقت دارید تماس بگیرید | `CLASSIFIED` | `UNCLASSIFIED` | `HARD` | `0.18` | `8–13` |
| 11 | این قرارداد هنوز امضا نشده است | `CLASSIFIED` | `9` | `VERY_HARD` | `0.74` | `11–16` |
| 12 | آزمایش خون نشان می‌دهد التهاب دارد | `CLASSIFIED` | `UNCLASSIFIED` | `VERY_HARD` | `0.33` | `12–15` |
| 13 | هنگام سبقت گرفتن فاصله ایمنی را رعایت کنید | `CLASSIFIED` | `UNCLASSIFIED` | `VERY_HARD` | `0.21` | `13–16` |
| 14 | متهم در دادگاه حکم استیناف را دریافت کرد | `CLASSIFIED` | `15` | `VERY_HARD` | `0.84` | `14–17` |
| 15 | علی‌رغم ملاحظات قبلی موضوع متعاقباً ابلاغ می‌شود | `CLASSIFIED` | `17` | `VERY_HARD` | `0.80` | `16–19` |
| 16 | آینه بغل ماشین شکسته است | `CLASSIFIED` | `UNCLASSIFIED` | `VERY_HARD` | `0.24` | `12–16` |
| 17 | حکم تخلیه از دادگاه صادر شد | `CLASSIFIED` | `15` | `VERY_HARD` | `0.84` | `13–17` |
| 18 | داروسازی بالینی و تجویز آنتی‌بیوتیک | `CLASSIFIED` | `UNCLASSIFIED` | `VERY_HARD` | `0.24` | `12–16` |
| 19 | به‌صورت تلفنی سفارش دادم | `CLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` | `4–8` |
| 20 | سفر کاری لغو شد | `CLASSIFIED` | `4` | `HARD` | `0.82` | `4–9` |
| 21 | خرید اینترنتی پرداخت شد | `CLASSIFIED` | `4` | `HARD` | `0.82` | `4–10` |
| 22 | پزشک دارو تجویز کرد | `CLASSIFIED` | `13` | `VERY_HARD` | `0.84` | `12–16` |
| 23 | در صورت تخلف جریمه می‌شوید | `CLASSIFIED` | `15` | `VERY_HARD` | `0.84` | `13–17` |
| 24 | تغییر پارادایم علمی در فلسفه | `CLASSIFIED` | `UNCLASSIFIED` | `VERY_HARD` | `0.24` | `17–20` |
| 25 | بررسی آنتروپی در ترمودینامیک | `CLASSIFIED` | `20` | `VERY_HARD` | `0.84` | `18–20` |
| 26 | درآمد و هزینه ماهانه خانه | `CLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.35` | `4–9` |
| 27 | آب‌وهوای بهاری شهر زیبا است | `CLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.29` | `3–7` |
| 28 | دفتر کار جدید نزدیک ایستگاه است | `CLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.32` | `4–8` |
| 29 | درخواست استیناف و وکالت رسمی | `CLASSIFIED` | `15` | `VERY_HARD` | `0.84` | `14–17` |
| 30 | او به این نتیجه رسید | `CLASSIFIED` | `6` | `MEDIUM` | `0.82` | `5–11` |
| 31 | گلپر کوهی تازه | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.27` | `UNCLASSIFIED` |
| 32 | سماور برنجی قدیمی | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` | `UNCLASSIFIED` |
| 33 | ترخون خشک‌شده | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.24` | `UNCLASSIFIED` |
| 34 | زعفران قائنات | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` | `UNCLASSIFIED` |
| 35 | کاسنی وحشی | `UNCLASSIFIED` | `UNCLASSIFIED` | `MEDIUM` | `0.18` | `UNCLASSIFIED` |


# ارزیابی الگوریتم طبقه‌بندی و سختی مستقل فارسی (مرحله 2A)

- **زبان هدف:** `fa` (استقلال کامل از داده اسپانیایی: `spanishDataUsed = False`)
- **تعادل‌سازی مصنوعی مراحل:** `False` (تعداد هر مرحله طبیعی و تابع ویژگی‌های زبانی است)
- **آستانه اطمینان (`UNCLASSIFIED` زیر آستانه):** `0.55`
- **منبع ارزیابی:** `repo_artifacts_and_native_lexicon (live /vocabulary/snapshot currently returns HTTP 500 INTERNAL_ERROR)`
- **کل مدخل‌های ارزیابی‌شده:** `2016` (طبقه‌بندی‌شده: `1315`، `UNCLASSIFIED`: `701`)

## ۱. منابع پیکره، توزیع مراحل و استقلال سختی از مرحله

### منابع ورودی
- `repo_ambiguity_audit`: **512** مدخل
- `repo_migrations_fa`: **188** مدخل
- `repo_learning_groups`: **37** مدخل
- `persian_native_calibration_lexicon`: **1225** مدخل
- `probe_homograph`: **5** مدخل
- `probe_compositional`: **8** مدخل
- `probe_subjunctive`: **1** مدخل
- `probe_conditional`: **1** مدخل
- `probe_subordinate`: **1** مدخل
- `probe_passive`: **1** مدخل
- `probe_medical`: **1** مدخل
- `probe_driving`: **1** مدخل
- `probe_legal`: **1** مدخل
- `probe_semi_opaque`: **1** مدخل
- `probe_formal`: **1** مدخل
- `probe_unclassified_oov`: **32** مدخل

### ماتریس متقاطع «مرحله (۱ تا ۲۰ + UNCLASSIFIED) × سختی پایه»

| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD | تعداد نمونه انسانی |
|---|---:|---:|---:|---:|---:|---:|
| `1` | 165 | 163 | 0 | 2 | 0 | 30 |
| `2` | 124 | 115 | 2 | 7 | 0 | 30 |
| `3` | 118 | 96 | 21 | 1 | 0 | 30 |
| `4` | 77 | 46 | 31 | 0 | 0 | 30 |
| `5` | 64 | 25 | 38 | 0 | 1 | 30 |
| `6` | 69 | 0 | 69 | 0 | 0 | 30 |
| `7` | 59 | 0 | 58 | 1 | 0 | 30 |
| `8` | 73 | 0 | 68 | 5 | 0 | 30 |
| `9` | 66 | 0 | 54 | 2 | 10 | 30 |
| `10` | 49 | 0 | 48 | 0 | 1 | 30 |
| `11` | 51 | 0 | 49 | 2 | 0 | 30 |
| `12` | 45 | 0 | 42 | 3 | 0 | 30 |
| `13` | 50 | 0 | 34 | 13 | 3 | 30 |
| `14` | 49 | 0 | 29 | 15 | 5 | 30 |
| `15` | 48 | 0 | 29 | 13 | 6 | 30 |
| `16` | 43 | 0 | 37 | 4 | 2 | 30 |
| `17` | 57 | 0 | 19 | 16 | 22 | 30 |
| `18` | 32 | 0 | 0 | 4 | 28 | 30 |
| `19` | 39 | 0 | 30 | 5 | 4 | 30 |
| `20` | 37 | 0 | 16 | 10 | 11 | 30 |
| `UNCLASSIFIED` | 701 | 59 | 271 | 280 | 91 | 30 |

### توزیع اطمینان و دلایل `UNCLASSIFIED`
- بازه اطمینان `<0.55_UNCLASSIFIED`: **701**
- بازه اطمینان `0.90_to_1.00`: **1245**
- بازه اطمینان `0.75_to_0.89`: **49**
- بازه اطمینان `0.55_to_0.74`: **21**
- دلیل `UNCLASSIFIED` (`oov_single_word_missing_corpus_frequency`): **65**
- دلیل `UNCLASSIFIED` (`insufficient_verified_persian_corpus_evidence`): **191**
- دلیل `UNCLASSIFIED` (`ambiguous_compound_low_corpus_coverage`): **443**
- دلیل `UNCLASSIFIED` (`unknown`): **2**

## ۲. نمونه‌های بررسی انسانی (حداقل ۳۰ نمونه برای هر مرحله ۱ تا ۲۰ + نمونه‌های مرزی و دشوار)

> برای جلوگیری از حجیم‌شدن بیش از حد این جدول در پاسخ کوتاه، نسخه کامل JSON تمام نمونه‌ها با جزئیات فاکتورهای زبانی در `docs/V5_STAGE2A_PERSIAN_SAMPLES.json` ذخیره شده و ۳۰ نمونه هر مرحله در ادامه درج شده است.

### مرحله `1` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | چقدر؟ / چه مقدار؟ | `WORD` | `EASY` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 2 | آره | `WORD` | `EASY` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 3 | شیر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 4 | چشم | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 5 | » در « | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 6 | تلفن | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 7 | خوب | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 8 | در « | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 9 | غذا | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 10 | ناهار | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 11 | کارت | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 12 | لطفا کمک کنید | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 13 | بله لطفاً | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 14 | خسته نباشید | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 15 | خواهش میکنم | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 16 | خواهش می‌کنم | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 17 | شب بخیر | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 18 | صبح بخیر | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 19 | متوجه نمی‌شوم | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 20 | مشکلی نیست | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 21 | نه ممنون | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 22 | آب | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 23 | آبی | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 24 | آدم | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 25 | آمدن | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 26 | آن | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 27 | آنجا | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 28 | آنها | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 29 | آن‌ها | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |
| 30 | اتاق | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_1` |

### مرحله `2` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | بهتر کنار آمدن | `PHRASE` | `EASY` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=1)` |
| 2 | شماره تلفن | `PHRASE` | `EASY` | `0.87` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=1)` |
| 3 | می‌توانم کمک کنم | `PHRASE` | `EASY` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=2)` |
| 4 | می‌خواهم آب بنوشم | `SENTENCE` | `EASY` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=2)` |
| 5 | نمی‌دانم کجا است | `PHRASE` | `EASY` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=1,grammar=2)` |
| 6 | جواب دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | حالت چطوره | `PHRASE` | `EASY` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 8 | خرید کردن | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 9 | زندگی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | قیمتش چنده | `PHRASE` | `EASY` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 11 | نگاه کردن | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 12 | پیدا کردن | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 13 | کار کردن | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 14 | گوش دادن | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 15 | دست | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 16 | دور | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 17 | روی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 18 | سر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 19 | شکر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 20 | پر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 21 | کره | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 22 | کلاه | `WORD` | `EASY` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 23 | خالی | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 24 | اسم شما چیست | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 25 | ساعت چند است | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 26 | چند سالتان است | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 27 | ساعت مچی | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 28 | کجا می‌روید | `PHRASE` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 29 | آدرس | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |
| 30 | آسان | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_2` |

### مرحله `3` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | همسر (شوهر / زن) | `WORD` | `MEDIUM` | `0.87` | `NEUTRAL` | `دارای جداکننده` |
| 2 | دیروز باران آمد | `PHRASE` | `MEDIUM` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=3,grammar=1)` |
| 3 | انتظار کشیدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | باز کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 5 | تمام کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 6 | توضیح دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 7 | تکرار کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 8 | شروع کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 9 | صبر کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 10 | فکر کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 11 | کمک کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 12 | یاد دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 13 | یاد گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 14 | کلاس | `WORD` | `EASY` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 15 | گل | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 16 | راه رفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 17 | مترو | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 18 | میدان | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 19 | زن و شوهر | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 20 | اتاق یک‌تخته | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 21 | سمت راست | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 22 | سمت چپ | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 23 | پول خرد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 24 | چراغ قرمز | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 25 | کیف مدرسه | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 26 | آزاد | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 27 | آسمان | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 28 | آفتاب | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 29 | آماده | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |
| 30 | آوردن | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_3` |

### مرحله `4` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | کار کردن دستگاه | `PHRASE` | `MEDIUM` | `0.82` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 2 | انتخاب کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 3 | تغییر دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 4 | تماس گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 5 | جستجو کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | سفارش دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 7 | عوض کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | لغو کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 9 | پرداخت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 10 | پس دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | پیام دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 12 | گم شده | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 13 | تلفن همراه | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 14 | صاحب‌خانه | `WORD` | `EASY` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 15 | از دیروز | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 16 | اشتباه است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 17 | با هم | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 18 | بدون شما | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 19 | برای من | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 20 | به جای | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 21 | به خاطر | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 22 | بهتر است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 23 | تا فردا | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 24 | درباره این | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 25 | درست است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 26 | دیر است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 27 | زود است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 28 | لازم است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 29 | ممکن است | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |
| 30 | کارت ملی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_4` |

### مرحله `5` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | ظرفیت خالی (در دانشگاه، هتل یا پارکینگ) | `WORD` | `VERY_HARD` | `0.80` | `NEUTRAL` | `دارای جداکننده` |
| 2 | تعیین کردن (قرار، قیمت یا تاریخ) | `WORD` | `MEDIUM` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 3 | تولد او / شما چه زمانی است؟ | `SENTENCE` | `MEDIUM` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 4 | همسر (شوهر / زن در اشاره محترمانه) | `WORD` | `MEDIUM` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 5 | خیلی بد کنار آمدن | `PHRASE` | `MEDIUM` | `0.87` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=5)` |
| 6 | عصر امروز / امروز غروب | `PHRASE` | `MEDIUM` | `0.81` | `NEUTRAL` | `دارای جداکننده` |
| 7 | امروز به خانه می‌روم | `SENTENCE` | `MEDIUM` | `0.81` | `NEUTRAL` | `rule:compositional_ceiling(tokens=2,grammar=5)` |
| 8 | فردا به فرودگاه می‌روم | `SENTENCE` | `MEDIUM` | `0.81` | `NEUTRAL` | `rule:compositional_ceiling(tokens=3,grammar=5)` |
| 9 | به یاد آوردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | احساس کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | باور کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 12 | ترجیح دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 13 | تشکر کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 14 | تصمیم گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 15 | تعجب کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 16 | تلاش کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 17 | توافق کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 18 | درک کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 19 | دعوت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 20 | دوست داشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 21 | شک داشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 22 | عذرخواهی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 23 | علاقه داشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 24 | فراموش کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 25 | قول دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 26 | متوجه شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 27 | مخالفت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 28 | معرفی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 29 | نیاز داشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 30 | پیدا شد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |

### مرحله `6` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | بلافاصله (en seguida / enseguida) | `WORD` | `MEDIUM` | `0.87` | `NEUTRAL` | `دارای جداکننده` |
| 2 | ارسال کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | اضافه کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | بررسی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | تنظیم کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | ثبت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | حذف کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | دریافت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 9 | ذخیره کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | مقایسه کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | حقوق | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 12 | حساب بانکی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 13 | آرامش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 14 | احتمالاً | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 15 | احساس | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 16 | اخلاق | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 17 | اصلاً | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 18 | امید | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 19 | باور | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 20 | بحث | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 21 | بدهی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 22 | بلافاصله | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 23 | بودجه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 24 | تجربه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 25 | تدریجاً | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 26 | ترس | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 27 | تقریباً | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 28 | جالب | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 29 | حتماً | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |
| 30 | خاص | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_6` |

### مرحله `7` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | آماده کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 2 | اجرا کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | برنامه‌ریزی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | تکمیل کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | قرارداد کار | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | مدیریت کردن | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | مذاکره کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | موافقت کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 9 | گزارش دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | بیمه کاری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 11 | حقوق ماهانه | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 12 | دفتر کار | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 13 | مدرک تحصیلی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 14 | آزمون | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 15 | آموزش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 16 | استخدام | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 17 | اضافه‌کار | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 18 | املا | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 19 | بازنشستگی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 20 | باهوش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 21 | تحقیق | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 22 | ترجمه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 23 | تلفظ | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 24 | تمرین | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 25 | جدی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 26 | جلسه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 27 | حرفه‌ای | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 28 | حسابدار | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 29 | دقیق | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |
| 30 | رئیس | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_7` |

### مرحله `8` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | پنجره کوچک (شیشه خودرو، هواپیما یا قطار) | `WORD` | `HARD` | `0.80` | `NEUTRAL` | `دارای جداکننده` |
| 2 | خط ارتباطی (تلفن، مترو یا اینترنت) | `WORD` | `MEDIUM` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 3 | تنگ | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 4 | سنگ | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 5 | شور | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 6 | پلاستیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 7 | ساختمان | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 8 | شکل « | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 9 | اجاق گاز | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 10 | ماشین لباسشویی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 11 | آب‌پز | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 12 | آجر | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 13 | آپارتمان | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 14 | اتو | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 15 | ارتفاع | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 16 | انباری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 17 | اندازه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 18 | باغ | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 19 | بخاری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 20 | تاریک | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 21 | تازه‌نفس | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 22 | ترش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 23 | تلخ | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 24 | تند | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 25 | جاروبرقی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 26 | حجم | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 27 | حیاط | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 28 | خام | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 29 | خشک | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |
| 30 | خط | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_8` |

### مرحله `9` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | اسباب‌کشی کردن، نقل مکان کردن (mudarse)، تغییر دادن، عوض کردن (لباس، پوست یا پر)، تغییر مکان زندگی دادن، لباس عوض کردن | `WORD` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 2 | متوقف کردن، نگه داشتن، بازداشت کردن، دستگیر کردن، ایستادن، توقف کردن، متوقف شدن | `WORD` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 3 | خب، در واقع در این مورد هم به کمک نیاز دارم. | `SENTENCE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 4 | خب، نمی‌توانم باقی پول را به شما برگردانم (باقی پول ندارم) | `SENTENCE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 5 | حرکت کردن، تکان خوردن، جابه‌جا شدن | `WORD` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 6 | هیچ ایده‌ای ندارم، اصلاً خبر ندارم | `PHRASE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 7 | تقابل باز و بسته کردن | `PHRASE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | سرد بودن / احساس سرما کردن | `WORD` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 9 | در پول غلت زدن | `PHRASE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | آوردن و بردن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | تأثیر بد گذاشتن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 12 | تأثیر خوب گذاشتن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 13 | نوبت اینترنتی گرفتن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 14 | نوبت حضوری گرفتن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 15 | بد نگهداری‌شده | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 16 | تمدید کردن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 17 | نوسازی کردن | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 18 | این قرارداد هنوز امضا نشده است | `SENTENCE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 19 | اطمینان دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 20 | انتقاد کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 21 | تشویق کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 22 | توصیه کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 23 | حمایت کردن | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 24 | دفاع کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 25 | هشدار دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 26 | یادآوری کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 27 | بنابراین | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 28 | آداب و رسوم | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_9` |
| 29 | از طرف دیگر | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_9` |
| 30 | به طور کلی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_9` |

### مرحله `10` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | خب حال خوبی ندارم؛ سه روز است که تب بالا، سرفه خشک و سردرد شدید دارم | `SENTENCE` | `VERY_HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 2 | ایجاد کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | باعث شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | تأثیر گذاشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | تاثیر گذاشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | جلوگیری کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | مجبور شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | نسبت دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 9 | اعتماد به نفس | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 10 | احترام متقابل | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 11 | لازم بودن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 12 | مربوط بودن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 13 | نقطه ضعف | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 14 | نقطه قوت | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 15 | وابسته بودن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 16 | آشتی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 17 | اجباری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 18 | اختیاری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 19 | ارتباط | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 20 | ازدواج | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 21 | استعداد | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 22 | استقلال | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 23 | امکان‌پذیر | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 24 | ایمن | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 25 | باید | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 26 | توانایی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 27 | خطرناک | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 28 | دوستی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 29 | رابطه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |
| 30 | سوءتفاهم | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_10` |

### مرحله `11` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | آنجا، آن حوالی یا نزدیک مخاطب | `WORD` | `MEDIUM` | `0.79` | `NEUTRAL` | `دارای جداکننده` |
| 2 | ارزش زحمت داشتن (valer / merecer la pena) | `WORD` | `HARD` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 3 | بازتاب دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | تحلیل کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | رعایت کردن | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | نقد کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | پوشش دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | آب و هوا | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 9 | آموزش عمومی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 10 | اداره مالیات | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 11 | امنیت سایبری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 12 | حقوق شهروندی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 13 | شبکه اجتماعی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 14 | محیط زیست | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 15 | مصاحبه خبری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 16 | منابع طبیعی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 17 | هوش مصنوعی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 18 | پیشرفت علمی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 19 | کاهش یافتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 20 | گسترش یافتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 21 | آلودگی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 22 | آگاهی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 23 | اصلاحات | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 24 | اطلاع‌رسانی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 25 | اقتصاد | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 26 | انتخابات | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 27 | انتشار | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 28 | انرژی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 29 | بازیافت | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |
| 30 | بیکاری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_11` |

### مرحله `12` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | اثبات کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 2 | اشاره کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | بیان کردن | `PHRASE` | `HARD` | `0.94` | `SPOKEN_EVERYDAY` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | تأکید کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | تاکید کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | تشریح کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | تضمین کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | رد کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 9 | دقیقاً | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 10 | منحصراً | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 11 | » بخش « | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 12 | از نظر ساختاری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 13 | بر اساس شواهد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 14 | به طور مستقل | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 15 | در مقایسه با | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 16 | توضیح مفصل | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 17 | دلیل منطقی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 18 | زاویه دید | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 19 | فهرست مطالب | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 20 | مطابق با | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 21 | مقایسه تطبیقی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 22 | ارزیابی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 23 | استدلال | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 24 | بخش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 25 | برآورد | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 26 | تعریف | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 27 | جمع‌بندی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 28 | خلاصه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 29 | دیدگاه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |
| 30 | سنجش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_12` |

### مرحله `13` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | گلویتان عفونت کرده است، یک آنتی‌بیوتیک برایتان می‌نویسم | `SENTENCE` | `VERY_HARD` | `0.84` | `NEUTRAL` | `دارای جداکننده` |
| 2 | باید این فرم را امضا کنید | `SENTENCE` | `HARD` | `0.79` | `NEUTRAL` | `rule:compositional_ceiling(tokens=10,grammar=13)` |
| 3 | چند نفر در جلسه هستند | `SENTENCE` | `MEDIUM` | `0.82` | `NEUTRAL` | `rule:compositional_ceiling(tokens=7,grammar=13)` |
| 4 | آزمایش خون | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 5 | بستری شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | تجویز کردن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | تزریق کردن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | فشار خون | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 9 | مرخص شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | معاینه کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | گچ گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 12 | التهاب | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 13 | بیهوشی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 14 | جراحی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 15 | ریه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 16 | عفونت | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 17 | فیزیوتراپی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 18 | پانسمان | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 19 | کبد | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 20 | کلینیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 21 | کلیه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 22 | اورژانس پزشکی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 23 | ایمنی بدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 24 | بیمارستان تخصصی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 25 | سیستم عصبی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 26 | ضربان قلب | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 27 | عوارض جانبی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 28 | مراقبت ویژه | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 29 | آزمایش | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |
| 30 | آنتی‌بیوتیک | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_13` |

### مرحله `14` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | نرمی، روانی و ملایمت (در فرمان دادن، گاز دادن یا ترمز گرفتن) | `WORD` | `VERY_HARD` | `0.84` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 2 | دنده‌های سبک (دنده‌های چهار، پنج و شش) | `PHRASE` | `VERY_HARD` | `0.84` | `NEUTRAL` | `دارای جداکننده` |
| 3 | مجموعه پدال‌های خودرو (کلاچ، ترمز و گاز) | `WORD` | `VERY_HARD` | `0.84` | `SPOKEN_EVERYDAY` | `دارای جداکننده` |
| 4 | رد کردن استدلال | `PHRASE` | `MEDIUM` | `0.74` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | حجم موتور | `PHRASE` | `MEDIUM` | `0.87` | `NEUTRAL` | `rule:compositional_ceiling(tokens=14,grammar=1)` |
| 6 | گواهینامه رانندگی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 7 | آینه بغل | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 8 | دور زدن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره، فعل مرکب (SEMI_OPAQUE)` |
| 9 | سبقت گرفتن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | عابر پیاده | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 11 | معاینه فنی | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 12 | نمره منفی | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 13 | چراغ راهنما | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 14 | کمربند ایمنی | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 15 | باربند | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 16 | بوق | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 17 | تایر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 18 | ترمز | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 19 | دنده | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 20 | لاستیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 21 | کامیون | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_14` |
| 22 | کلاچ | `WORD` | `HARD` | `0.94` | `SPOKEN_EVERYDAY` | `register:spoken_everyday` |
| 23 | گواهی‌نامه رانندگی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 24 | بیمه شخص ثالث | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 25 | تجاوز به سرعت | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 26 | گردش به چپ | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 27 | اتوبوس بین‌شهری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 28 | تصادف زنجیره‌ای | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 29 | توقف ممنوع | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |
| 30 | حداکثر سرعت | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_14` |

### مرحله `15` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | متهم در دادگاه حکم استیناف را دریافت کرد | `SENTENCE` | `VERY_HARD` | `0.84` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 2 | بند قرارداد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | تمدید قرارداد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | رای دادگاه | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 5 | طرفین قرارداد | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | فسخ قرارداد | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | مقررات گمرکی | `PHRASE` | `VERY_HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 8 | ابلاغیه | `WORD` | `VERY_HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 9 | احضاریه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_13` |
| 10 | استیناف | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 11 | بخشنامه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 12 | تخلف | `WORD` | `VERY_HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 13 | تعرفه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 14 | دادستان | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 15 | دادگاه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 16 | شکواییه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 17 | صلاحیت | `WORD` | `VERY_HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 18 | قاضی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 19 | محضر | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 20 | مفاصاحساب | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 21 | وکالت | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 22 | وکالت‌نامه | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_15` |
| 23 | دفتر اسناد رسمی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 24 | اعتراض قانونی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 25 | بدهی مالیاتی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 26 | تمدید اقامت | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 27 | جریمه نقدی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 28 | سند رسمی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 29 | قانون مدنی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |
| 30 | قانون کار | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_15` |

### مرحله `16` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | رو به رو شدن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 2 | از دست دادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 3 | بر عهده گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 4 | به دست آوردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 5 | به عهده داشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 6 | در نظر گرفتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 7 | پشت سر گذاشتن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 8 | بازسازی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 9 | تداعی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 10 | تضعیف کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 11 | تفسیر کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 12 | تفکیک کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 13 | تقویت کردن | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 14 | تلقی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 15 | توجیه کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 16 | جا افتادن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 17 | دست کشیدن | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره، فعل مرکب (SEMI_OPAQUE)` |
| 18 | روبه‌رو شدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 19 | صرف‌نظر کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 20 | مبتنی بر | `PHRASE` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 21 | منوط به | `PHRASE` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 22 | پی‌ریزی کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 23 | مستلزم | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 24 | کاربردی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 25 | به یاد سپردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 26 | متأثر از | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 27 | متاثر از | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 28 | ناشی از | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 29 | کنار آمدن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |
| 30 | انتزاعی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_16` |

### مرحله `17` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | قطار، سبک و سطح زندگی (مثلاً tren de vida)، سیستم چرخ‌دنده یا ارابه فرود، مجموعه محور و چرخ‌های خودرو (tren delantero) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 2 | (صفت جمع مؤنث؛ مثلاً bebidas destiladas به معنای نوشیدنی‌های تقطیری/الکل‌های مقطر، یا aguas destiladas به معنای آب‌های مقطر) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 3 | نزدیک به... (در شرف انجام کاری بودن؛ مثلاً estoy a punto de salir: همین الان می‌خواهم بیرون بروم) | `PHRASE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 4 | (صفت مفعولی مؤنث از ingerir؛ مثلاً در مورد غذا، دارو یا الکل) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 5 | عوض کردن...، تغییر دادن... (مثلاً تغییر لباس، مسیر، شغل یا نظر) | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 6 | موقع قورت دادن گلودرد دارم، بنابراین برای تسکین آن آب‌نمک قرقره می‌کنم | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 7 | حجم جابه‌جایی (مثلاً حجم سیلندر موتور یا جابه‌جایی آب/هوا) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 8 | فردا باران خواهد آمد، بنابراین به بارانی‌هایشان نیاز خواهند داشت | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده` |
| 9 | (صفت مؤنث؛ مثلاً fuerza centrífuga به معنای نیروی گریز از مرکز) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 10 | خوشحالی و میل (مثلاً mucho gusto: خوشبختم / con mucho gusto: با کمال میل) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 11 | عمداً، با قصد قبلی، اتفاقاً یا به مناسبت | `PHRASE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 12 | مجوز و گواهینامه (مثلاً گواهینامه رانندگی یا کار) | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `register:written_formal` |
| 13 | اتفاقاً، به مناسبت، عمداً (در برخی کاربردها) | `PHRASE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 14 | امروز دوشنبه است، بنابراین فردا سه‌شنبه است | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 15 | باران بند آمد، بنابراین رفتیم بیرون | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 16 | نتیجه دادن (آمار یا محاسبات؛ مثلاً el estudio arroja datos positivos) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 17 | همین (برای تأکید، مثلاً ahora mismo: همین الان) | `WORD` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 18 | سیستم ثبت سوابق رانندگان متخلف | `PHRASE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `register:written_formal` |
| 19 | درسته!، دقیقاً همینه! | `PHRASE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `دارای جداکننده` |
| 20 | علی‌رغم ملاحظات قبلی موضوع متعاقباً ابلاغ می‌شود | `SENTENCE` | `VERY_HARD` | `0.80` | `WRITTEN_FORMAL` | `register:written_formal` |
| 21 | استناد کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 22 | بدین وسیله | `PHRASE` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 23 | تشکیک کردن | `PHRASE` | `VERY_HARD` | `0.94` | `WRITTEN_FORMAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 24 | تصریح کردن | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)` |
| 25 | حائز اهمیت | `PHRASE` | `VERY_HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 26 | شایان ذکر | `PHRASE` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 27 | اساساً | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 28 | استنباط | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 29 | استنتاج | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 30 | تبیین | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |

### مرحله `18` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | از این گوش شنیدن و از آن گوش در کردن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 2 | خود را به آب و آتش زدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 3 | آب پاکی روی دست کسی ریختن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 4 | دست به سیاه و سفید نزدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 5 | آب از آب تکان نخورد | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 6 | به آب و آتش زدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 7 | سر و کله پیدا شدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 8 | سنگ جلو پای کسی انداختن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 9 | مو لای درز آن نرفتن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 10 | پا در یک کفش کردن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 11 | یک بام و دو هوا | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 12 | آب در هاون کوبیدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 13 | آسمان به زمین آمدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 14 | از کاه کوه ساختن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 15 | جان به لب شدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 16 | حساب کار دستش آمدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 17 | دست به دست دادن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 18 | دست روی دست گذاشتن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 19 | دل به دریا زدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 20 | سر از پا نشناختن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 21 | مرغ یک پا دارد | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 22 | کاسه داغ‌تر از آش | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 23 | توی ذوق زدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 24 | تیر خلاص زدن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 25 | زیر بار نرفتن | `IDIOM` | `HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 26 | سر به هوا | `IDIOM` | `HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 27 | سنگ تمام گذاشتن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `فعل مرکب (IDIOMATIC_FIGURATIVE)` |
| 28 | پشت گوش انداختن | `IDIOM` | `HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |
| 29 | رنگ باختن | `IDIOM` | `VERY_HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 30 | پوست کلفت | `IDIOM` | `HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_18` |

### مرحله `19` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | تغییر پارادایم | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 2 | دور باطل | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `هم‌نگاره` |
| 3 | فلسفه اخلاق | `PHRASE` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 4 | استحاله | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 5 | ذهنیت | `WORD` | `VERY_HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 6 | ساختارگرایی | `WORD` | `VERY_HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 7 | عینیت | `WORD` | `VERY_HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 8 | متافیزیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 9 | پدیدارشناسی | `WORD` | `VERY_HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_19` |
| 10 | مصادره به مطلوب | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 11 | تسلسل منطقی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 12 | تشتت آرا | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 13 | حاکمیت قانون | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 14 | روان‌شناسی تحلیلی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 15 | قیاس مع‌الفارق | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 16 | همبستگی ساختاری | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 17 | هم‌سویی معنایی | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 18 | اقتدارگرایی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 19 | انسان‌شناسی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 20 | بازتعریف | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 21 | برون‌داد | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 22 | تغییرناپذیری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 23 | تقلیل‌گرایی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 24 | تلازم | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 25 | تمامیت‌خواهی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 26 | تکثرگرایی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 27 | جامعه‌شناسی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 28 | جهان‌شمولیت | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 29 | خودبسندگی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |
| 30 | عقلانیت | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_19` |

### مرحله `20` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | آب که از سر گذشت چه یک وجب چه صد وجب | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 2 | کوه به کوه نمی‌رسد آدم به آدم می‌رسد | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 3 | آنچه شرط بلاغ است با تو می‌گویم | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 4 | تا تنور گرم است باید نان چسباند | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 5 | صبر تلخ است ولیکن بر شیرین دارد | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `فعل مرکب (TRANSPARENT_EVERYDAY)` |
| 6 | هر که بامش بیش برفش بیشتر | `SENTENCE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 7 | از ماست که بر ماست | `PHRASE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 8 | با یک گل بهار نمی‌شود | `PHRASE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 9 | جوجه را آخر پاییز می‌شمارند | `PHRASE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 10 | کار از محکم‌کاری عیب نمی‌کند | `PHRASE` | `VERY_HARD` | `0.94` | `LITERARY_ARCHAIC` | `exact_corpus_match:stage_20` |
| 11 | مشت نمونه خروار است | `PHRASE` | `VERY_HARD` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 12 | آنتروپی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 13 | آنژیوگرافی | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 14 | الکترولیز | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 15 | ترمودینامیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 16 | دیفرانسیل | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 17 | لاجرم | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 18 | مستحضر | `WORD` | `HARD` | `0.94` | `WRITTEN_FORMAL` | `register:written_formal` |
| 19 | میکروبیوم | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 20 | هموستاز | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 21 | ژئوپلیتیک | `WORD` | `HARD` | `0.94` | `NEUTRAL` | `domain_marker:stage_20` |
| 22 | نسبیت عام | `PHRASE` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 23 | بی‌مهابا | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 24 | تشریف‌فرمایی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 25 | دیرینه‌شناسی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 26 | دیوان‌سالاری | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 27 | رعیت | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 28 | سراسیمه | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 29 | سنجش‌ناپذیر | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |
| 30 | مباهی | `WORD` | `MEDIUM` | `0.94` | `NEUTRAL` | `exact_corpus_match:stage_20` |

### مرحله `UNCLASSIFIED` (30 نمونه)

| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |
|---:|---|---|---|---:|---|---|
| 1 | گاز دادن، شتاب گرفتن، فشردن پدال گاز و افزایش سرعت، تسریع کردن کار، سرعت بخشیدن، تندتر تپیدن نبض یا ضربان قلب، عجله کردن و بی‌قرار شدن | `WORD` | `VERY_HARD` | `0.32` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 2 | خودروی امدادی و دارای حق تقدم عبور (در اصطلاحات راهنمایی و رانندگی مانند Vehículo prioritario، نظیر پلیس، آتش‌نشانی و آمبولانس در حال ماموریت فوریتی) | `WORD` | `VERY_HARD` | `0.24` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 3 | داشبورد، داشبورد جلوی کابین خودرو، گل‌پخش‌کن درشکه و کالسکه‌های قدیمی، داشبورد خودرو، پنل جلویی کابین اتومبیل، صفحه جلوی کابین خودرو یا وسیله نقلیه | `WORD` | `HARD` | `0.18` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 4 | گرچه میمون لباس حریر بپوشد باز هم میمون است (خرک همان خر است اما پالانش عوض شده / تغییر ظاهر هویت را عوض نمی‌کند) | `SENTENCE` | `HARD` | `0.20` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 5 | (از pegarse؛ هم برای چسبیدن جسم یا لکه، هم به صورت مجازی برای عادت کردن یا گرفتن لحن/کلام/بیماری از دیگران) | `PHRASE` | `HARD` | `0.22` | `SPOKEN_EVERYDAY` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 6 | برف‌پاک‌کن، تیغه و بازوی برف‌پاک‌کن شیشه خودرو، تیغه‌های پاک‌کننده شیشه جلو، تیغه‌های شیشه‌پاک‌کن خودرو، تیغه پاک‌کننده شیشه جلو، برف‌پاک‌کن خودرو | `PHRASE` | `HARD` | `0.29` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 7 | سنت خانوادگی این است که هر کریسمس با همه دخترعموها، پسرعموها و همسایه‌ها صحنه زنده ولادت عیسی را بازسازی کنیم | `SENTENCE` | `HARD` | `0.22` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 8 | تسلط، مهار و مهارت (در زبان محاوره برخی مناطق آمریکای لاتین: tener embrague یعنی دست‌فرمان یا تسلط بالا داشتن بر کاری) | `WORD` | `HARD` | `0.24` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 9 | در ادامه، معانی فارسی هر یک از خطوط اسپانیایی مربوط به این بخش به صورت خط‌به‌خط آورده شده است | `PHRASE` | `VERY_HARD` | `0.30` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 10 | وعده‌های غذایی خانوادگی همیشه با نشستن طولانی سر سفره و میز، پر از خاطرات و خنده به پایان می‌رسد | `SENTENCE` | `HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 11 | شوخی نبودن و دست‌کم نگرفتنی بودن (به معنی چیز بسیار مهم، جدی یا ارزشمند بودن در جمله منفی) | `SENTENCE` | `HARD` | `0.29` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 12 | قبل از شیرجه زدن در آب سرد استخر، نفس عمیقی کشیدم و سینه را پر از هوا کردم | `SENTENCE` | `VERY_HARD` | `0.32` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 13 | نوار مورب سفید در چراغ تراموا/اتوبوس (به معنای اجازه گردش به چپ یا راست مطابق جهت نوار) | `PHRASE` | `HARD` | `0.23` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 14 | هفت تا، البته اگر زبانی را که در آن صومعه تبت یاد گرفتم حساب کنی. اما مهم نیست. | `SENTENCE` | `VERY_HARD` | `0.27` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 15 | پدر و مادرم وقتی ۱۰ ساله بودم طلاق گرفتند، اما به خاطر ما رابطه خوبی با هم دارند | `SENTENCE` | `HARD` | `0.24` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 16 | پسرخوانده، خواهر زیستی خود را از طریق شبکه‌های اجتماعی پیدا کرد و با هیجان به او زنگ زد | `SENTENCE` | `VERY_HARD` | `0.27` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 17 | بیل یا پارو، تیغه یا پره (در ابزار و ماشین‌آلات)، قسمت پهن راکت یا چوب بازی | `WORD` | `HARD` | `0.21` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 18 | شمع موتور، شمع (واحد شدت روشنایی)، شمع روشنایی، شمع موتور خودرو، شمع جرقه یا شمع گرم‌کن | `WORD` | `HARD` | `0.23` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 19 | لیوان یا فنجان (در صورت تشابه آوایی با taza، اما tasa به معنی نرخ و عوارض دولتی است) | `WORD` | `HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 20 | مادر مجرد بودن آسان نیست، اما او با تلاش و عشق فراوان سه فرزندش را بزرگ می‌کند | `SENTENCE` | `HARD` | `0.31` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 21 | مادر پس از سال‌ها غیبت، فرزند ناخلف بازگشته‌اش را با یک شام بزرگ و اشک‌های شوق پذیرفت | `SENTENCE` | `HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 22 | ملکه علائم راهنمایی و رانندگی (اصطلاح تخصصی برای تابلوی ایست / Stop به عنوان مهم‌ترین و قاطع‌ترین تابلوی راهنمایی) | `PHRASE` | `HARD` | `0.20` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 23 | کجا چمدان یا بارم را تحویل دهم (چک‌این کنم)؟، کجا فاکتور صادر کنم یا صورت‌حساب بدهم؟ | `SENTENCE` | `HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 24 | گواهینامه A (مجوز رانندگی تمام انواع موتورسیکلت‌های سنگین بدون محدودیت قدرت، پس از داشتن ۲ سال سابقه در A2) | `PHRASE` | `VERY_HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 25 | آفرین، دست‌مریزاد، محشر بود (اصطلاح تحسینی اسپانیایی برگرفته از chapeau فرانسوی به نشانه کلاه از سر برداشتن) | `WORD` | `VERY_HARD` | `0.29` | `SPOKEN_EVERYDAY` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 26 | بازیکن پست ۱۰ بعد از ثبت یک ترای دیدنی توسط بازیکن جناح، ضربه تبدیلی را زد | `SENTENCE` | `VERY_HARD` | `0.28` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 27 | برای حفظ تعادل، ابتدا پاشنه و سپس پنجه پا را روی زمین می‌گذارم و راه می‌روم | `SENTENCE` | `HARD` | `0.23` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 28 | به جایی نرسیدن و راه به جایی نبردن (طرح، پرونده یا شکایتی که شانس موفقیت ندارد) | `PHRASE` | `VERY_HARD` | `0.26` | `NEUTRAL` | `فعل مرکب (SEMI_OPAQUE)، دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 29 | خودروی باری سبک (با حداکثر وزن ناخالص تا ۳.۵ تن / وانت و ون باری سبک) | `WORD` | `HARD` | `0.25` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |
| 30 | خویشاوندی نسبی تا درجه سوم (مانند عمو، عمه، دایی، خاله، برادرزاده و خواهرزاده در استثنائات بیمه) | `PHRASE` | `HARD` | `0.29` | `NEUTRAL` | `دارای جداکننده، ambiguous_compound_low_corpus_coverage` |


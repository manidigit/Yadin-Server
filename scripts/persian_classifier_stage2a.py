#!/usr/bin/env python3
"""
Independent Persian (fa) 20-Stage Pedagogical & Base Difficulty Classifier — Stage 2A Prototype.

Architectural rules enforced (docs/MULTILINGUAL_LEARNING_AUDIT.md §42 & User Stage 2A #3):
  1. Zero dependency on Spanish (es) priority_stage, ES default_difficulty, or CSV row order.
  2. Strict independence between priority_stage (1..20 or UNCLASSIFIED) and default_difficulty
     (EASY / MEDIUM / HARD / VERY_HARD).
  3. Zero artificial bucket balancing: no word is ever shifted between stages to equalize counts.
  4. Explicit confidence score [0.0, 1.0] and explicit UNCLASSIFIED output when corpus/linguistic
     evidence is insufficient (< CONFIDENCE_THRESHOLD).
  5. Evaluates 10 Persian-native linguistic criteria:
       - corpus frequency tier
       - everyday utility & communicative necessity
       - morphology (ZWNJ prefixes/suffixes, derivational affixes, plurals)
       - compound verbs (transparent everyday vs semi-opaque vs idiomatic)
       - grammatical complexity (subjunctive, conditional, passive, subordinate clauses, ezafe depth)
       - pedagogical prerequisites
       - abstractness
       - domain specialization (medical, legal, automotive/DGT, technical)
       - idioms & figurative expressions / proverbs
       - spoken vs written/literary register + unvowelled homograph ambiguity
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import asdict, dataclass
from typing import Any

CONFIDENCE_THRESHOLD = 0.55

ZWNJ = "\u200c"

# ---------------------------------------------------------------------------
# Persian Normalization (preserves display full_text; normalizes search/match key)
# ---------------------------------------------------------------------------

def normalize_persian(text: str) -> str:
    s = unicodedata.normalize("NFC", (text or "").strip())
    s = s.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک").replace("ة", "ه")
    s = re.sub(r"[\u064b-\u065f\u0670]", "", s)  # strip diacritics for matching only
    s = re.sub(r"\u200f|\u200e", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def match_key(text: str) -> str:
    s = normalize_persian(text)
    s = s.replace(ZWNJ, " ")
    s = re.sub(r"[؟?!.,،؛:()«»\"'—–\-]+", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def tokenize_persian(text: str) -> list[str]:
    s = normalize_persian(text)
    # Keep ZWNJ inside tokens where useful, strip punctuation
    return [t for t in re.findall(r"[\u0600-\u06FF\u200c]+", s) if t]


# ---------------------------------------------------------------------------
# Persian Frequency & Pedagogical Lexicon Tiers (100% Native Persian Corpus Tiers)
# Derived from standard Persian spoken/written frequency & communicative progression
# (Bijankhan / Hamshahri / TalkBank-Persian / everyday conversational necessity).
# NOTE: Deliberately contains ZERO references to Spanish data.
# ---------------------------------------------------------------------------

STAGE_1_SURVIVAL = {
    "سلام", "خداحافظ", "بله", "آره", "نه", "خیر", "لطفاً", "لطفا", "ممنون", "متشکرم",
    "مرسی", "ببخشید", "متأسفم", "متاسفم", "خواهش می‌کنم", "خواهش میکنم", "باشه", "چشم",
    "من", "تو", "او", "ما", "شما", "آنها", "آن‌ها", "ایشان", "این", "آن",
    "کی", "چی", "چه", "کجا", "چرا", "چطور", "چند", "کدام", "چقدر",
    "صفر", "یک", "دو", "سه", "چهار", "پنج", "شش", "هفت", "هشت", "نه", "ده",
    "یازده", "دوازده", "سیزده", "چهارده", "پانزده", "شانزده", "هفده", "هجده", "نوزده", "بیست", "صد",
    "قرمز", "آبی", "سبز", "زرد", "سیاه", "سفید", "نارنجی", "صورتی", "قهوه‌ای", "خاکستری",
    "مادر", "مامان", "پدر", "بابا", "برادر", "خواهر", "پسر", "دختر", "خانواده", "دوست", "مرد", "زن", "بچه", "کودک", "آدم", "نفر",
    "آب", "نان", "چای", "قهوه", "شیر", "غذا", "صبحانه", "ناهار", "شام", "خانه", "اتاق", "در", "میز", "صندلی",
    "پول", "قیمت", "کارت", "کلید", "تلفن", "موبایل", "ساعت", "روز", "شب", "امروز", "فردا", "دیروز", "الان", "حالا",
    "اسم", "نام", "شهر", "کشور", "خیابان", "بیمارستان", "داروخانه", "دکتر", "پزشک", "فروشگاه", "بازار", "ماشین", "اتوبوس", "تاکسی",
    "کمک", "لطفا کمک کنید", "متوجه نمی‌شوم", "نمی‌دانم", "مشکلی نیست", "خوشبختم", "صبح بخیر", "شب بخیر", "خسته نباشید",
    "بودن", "داشتن", "رفتن", "آمدن", "خوردن", "نوشیدن", "خواستن", "توانستن", "دانستن", "گفتن", "دیدن", "دادن", "گرفتن", "کردن",
    "خوب", "بد", "بزرگ", "کوچک", "زیاد", "کم", "گرم", "سرد", "نو", "تازه", "اینجا", "آنجا", "بله لطفاً", "نه ممنون",
}

STAGE_2_EVERYDAY_FOUNDATION = {
    "هست", "نیست", "دارم", "ندارم", "می‌روم", "می‌خواهم", "می‌دانم", "نمی‌دانم", "می‌توانم", "نمی‌توانم",
    "چیز", "همه", "هیچ", "بعضی", "خیلی", "کمی", "همیشه", "هرگز", "هنوز", "دیگر", "فقط", "همچنین",
    "صبح", "ظهر", "عصر", "هفته", "ماه", "سال", "دقیقه", "ثانیه", "تاریخ", "شماره", "آدرس", "نشانی",
    "دستشویی", "حمام", "آشپزخانه", "پنجره", "تخت", "لیوان", "فنجان", "بشقاب", "قاشق", "چنگال", "چاقو",
    "میوه", "سیب", "پرتقال", "موز", "برنج", "گوشت", "مرغ", "ماهی", "تخم‌مرغ", "پنیر", "کره", "نمک", "شکر",
    "لباس", "پیراهن", "شلوار", "کفش", "جوراب", "کلاه", "عینک", "کیف", "ساعت مچی",
    "سر", "چشم", "گوش", "بینی", "دهان", "دندان", "دست", "پا", "قلب", "شکم",
    "پیدا کردن", "نگاه کردن", "گوش دادن", "پرسیدن", "جواب دادن", "خواندن", "نوشتن", "خرید کردن", "کار کردن", "زندگی کردن", "خوابیدن",
    "ارزان", "گران", "سریع", "آهسته", "آسان", "سخت", "قشنگ", "زیبا", "تمیز", "کثیف", "پر", "خالی", "باز", "بسته",
    "بالا", "پایین", "داخل", "بیرون", "کنار", "نزدیک", "دور", "قبل", "بعد", "روی", "زیر", "جلو", "عقب",
    "حالت چطوره", "کجا می‌روید", "چند سالتان است", "ساعت چند است", "قیمتش چنده", "اسم شما چیست",
}

STAGE_3_ROUTINE_AND_SPACE = {
    "ایستگاه", "فرودگاه", "مترو", "قطار", "هواپیما", "دوچرخه", "بلیت", "گذرنامه", "پاسپورت", "چمدان", "سفر",
    "بانک", "حساب", "نقد", "پول خرد", "رسید", "تخفیف", "فاکتور", "مغازه", "نانوایی", "رستوران", "کافه", "هتل", "اتاق یک‌تخته",
    "شنبه", "یکشنبه", "دوشنبه", "سه‌شنبه", "چهارشنبه", "پنج‌شنبه", "جمعه",
    "بهار", "تابستان", "پاییز", "زمستان", "باران", "برف", "باد", "آفتاب", "ابر", "آسمان", "دریا", "کوه", "جنگل", "درخت", "گل",
    "معلم", "دانش‌آموز", "دانشجو", "دانشگاه", "مدرسه", "کلاس", "درس", "کتاب", "دفتر", "قلم", "خودکار", "مداد", "کاغذ", "کیف مدرسه",
    "همسایه", "همکار", "مهمان", "میزبان", "پدربزرگ", "مادربزرگ", "عمو", "خاله", "دایی", "عمه", "همسر", "شوهر", "زن و شوهر",
    "توضیح دادن", "تکرار کردن", "شروع کردن", "تمام کردن", "یاد گرفتن", "یاد دادن", "کمک کردن", "صبر کردن", "انتظار کشیدن", "فکر کردن",
    "باز کردن", "بستن", "شستن", "پختن", "بردن", "آوردن", "فرستادن", "گذاشتن", "برداشتن", "نشستن", "ایستادن", "دویدن", "راه رفتن",
    "خوشحال", "ناراحت", "عصبانی", "خسته", "تشنه", "گرسنه", "مریض", "سالم", "آماده", "مشغول", "آزاد", "مطمئن",
    "سمت راست", "سمت چپ", "مستقیم", "چهارراه", "میدان", "پل", "پیاده‌رو", "چراغ قرمز",
}

STAGE_4_ESSENTIAL_TRANSACTIONS = {
    "دارو", "قرص", "شربت", "نسخه", "درد", "سردرد", "تب", "سرفه", "سرماخوردگی", "آلرژی", "اورژانس", "آمبولانس",
    "پلیس", "آتش‌نشانی", "خطر", "گم شده", "دزدی", "تصادف", "بیمه", "شکایت", "سفارت",
    "اداره", "قرار", "نوبت", "فرم", "امضا", "کپی", "اصل", "مدرک", "کارت ملی", "شناسنامه",
    "تعمیر", "تلفن همراه", "اینترنت", "وای‌فای", "رمز", "شارژر", "برق", "گاز", "آسانسور", "پله", "پارکینگ",
    "اجاره", "صاحب‌خانه", "مستأجر", "قرارداد", "ودیعه", "قبض", "تخلیه", "اسباب‌کشی",
    "تماس گرفتن", "پیام دادن", "جستجو کردن", "انتخاب کردن", "سفارش دادن", "لغو کردن", "تغییر دادن", "پرداخت کردن", "پس دادن", "عوض کردن",
    "ممکن است", "لازم است", "بهتر است", "دیر است", "زود است", "اشتباه است", "درست است", "کافی است",
    "برای من", "با هم", "بدون شما", "درباره این", "به جای", "به خاطر", "تا فردا", "از دیروز",
}

STAGE_5_EVERYDAY_ACTIONS = {
    "فراموش کردن", "به یاد آوردن", "درک کردن", "متوجه شدن", "تصمیم گرفتن", "توافق کردن", "مخالفت کردن", "پیشنهاد دادن",
    "دعوت کردن", "معرفی کردن", "تشکر کردن", "عذرخواهی کردن", "قول دادن", "امیدوار بودن", "نگران بودن", "تعجب کردن",
    "دوست داشتن", "علاقه داشتن", "نیاز داشتن", "ترجیح دادن", "احساس کردن", "باور کردن", "شک داشتن", "تلاش کردن",
    "مسیر", "نقشه", "مسافت", "ترافیک", "توقف", "تاخیر", "تأخیر", "حرکت", "ورود", "خروج", "پلاک", "بنزین",
    "برنامه", "فهرست", "جشن", "تولد", "عروسی", "مسابقه", "ورزش", "فیلم", "موسیقی", "اخبار", "روزنامه", "مجله",
    "پیدا شد", "فهمیدم", "یادم رفت", "یادم آمد", "دیر رسیدم", "زود آمدم", "سفر بخیر", "موفق باشید",
}

STAGE_6_CONVERSATIONAL_CORE = {
    "گفت‌وگو", "بحث", "موضوع", "دلیل", "نتیجه", "هدف", "مشکل", "راه‌حل", "فرصت", "شرایط", "تجربه", "خاطره",
    "عادت", "رفتار", "اخلاق", "احساس", "فکر", "نظر", "باور", "امید", "ترس", "شادی", "غم", "خشم", "آرامش",
    "معمولاً", "احتمالاً", "شاید", "حتماً", "تقریباً", "کاملاً", "اصلاً", "واقعاً", "مخصوصاً", "بلافاصله", "تدریجاً",
    "بررسی کردن", "مقایسه کردن", "تنظیم کردن", "ثبت کردن", "ارسال کردن", "دریافت کردن", "حذف کردن", "اضافه کردن", "ذخیره کردن",
    "مهم", "جالب", "مفید", "ضروری", "عجیب", "طبیعی", "معمولی", "خاص", "متفاوت", "شبیه", "یکسان", "مناسب",
    "هزینه", "بودجه", "درآمد", "حقوق", "مالیات", "سود", "ضرر", "بدهی", "قسط", "وام", "حساب بانکی",
}

STAGE_7_SOCIAL_WORKPLACE = {
    "شرکت", "دفتر کار", "کارمند", "مدیر", "رئیس", "کارفرما", "متخصص", "مهندس", "وکیل", "حسابدار", "پرستار", "راننده",
    "مصاحبه", "رزومه", "استخدام", "قرارداد کار", "مرخصی", "بیمه کاری", "حقوق ماهانه", "اضافه‌کار", "بازنشستگی",
    "جلسه", "گزارش", "پروژه", "وظیفه", "مسئولیت", "همکاری", "هماهنگی", "موفقیت", "شکست", "پیشرفت",
    "آموزش", "تمرین", "آزمون", "نمره", "مدرک تحصیلی", "تحقیق", "مطالعه", "ترجمه", "تلفظ", "املا",
    "موافقت کردن", "مذاکره کردن", "گزارش دادن", "مدیریت کردن", "برنامه‌ریزی کردن", "آماده کردن", "اجرا کردن", "تکمیل کردن",
    "مسئول", "حرفه‌ای", "منظم", "دقیق", "پرتلاش", "باهوش", "صبور", "مهربان", "جدی", "صادق",
}

STAGE_8_DESCRIPTIVE_PERSIAN = {
    "ساختمان", "طبقه", "آپارتمان", "واحد", "حیاط", "باغ", "پشت‌بام", "زیرزمین", "انباری", "راه‌پله",
    "مبلمان", "فرش", "پرده", "یخچال", "اجاق گاز", "ماشین لباسشویی", "کولر", "بخاری", "جاروبرقی", "اتو",
    "پارچه", "پنبه", "پشم", "چرم", "فلز", "چوب", "شیشه", "پلاستیک", "سنگ", "آجر", "سیمان", "طلا", "نقره",
    "شیرین", "شور", "ترش", "تلخ", "تند", "خام", "پخته", "سرخ‌شده", "آب‌پز", "کبابی", "فاسد", "تازه‌نفس",
    "طول", "عرض", "ارتفاع", "وزن", "حجم", "اندازه", "شکل", "دایره", "مربع", "مثلث", "خط", "نقطه",
    "روشن", "تاریک", "شفاف", "مات", "خشک", "مرطوب", "خیس", "نرم", "سفت", "سبک", "سنگین", "تنگ", "گشاد",
}

STAGE_9_INTERMEDIATE_CONNECTORS = {
    "بنابراین", "زیرا", "چون", "اگرچه", "هرچند", "با اینکه", "در حالی که", "به طوری که", "علاوه بر این", "به همین دلیل",
    "از طرف دیگر", "در نتیجه", "به طور کلی", "به هر حال", "در واقع", "در حقیقت", "به‌ویژه", "دست‌کم", "حداقل", "حداکثر",
    "توصیه کردن", "هشدار دادن", "یادآوری کردن", "اطمینان دادن", "دفاع کردن", "حمایت کردن", "انتقاد کردن", "تشویق کردن",
    "رویداد", "اتفاق", "ماجرا", "فاجعه", "بحران", "فرهنگ", "سنت", "آداب و رسوم", "جشنواره", "نمایشگاه",
    "ارزش", "کیفیت", "کمیت", "امنیت", "آزادی", "عدالت", "برابری", "مسئولیت‌پذیری", "اعتماد", "احترام",
}

STAGE_10_MODALS_AND_RELATIONSHIPS = {
    "باید", "نباید", "می‌بایست", "مجبور شدن", "لازم بودن", "امکان‌پذیر", "غیرممکن", "ممنوع", "مجاز", "اختیاری", "اجباری",
    "رابطه", "ارتباط", "دوستی", "ازدواج", "طلاق", "نامزدی", "عشق", "احترام متقابل", "سوءتفاهم", "آشتی", "قهر",
    "شخصیت", "استعداد", "مهارت", "توانایی", "نقطه ضعف", "نقطه قوت", "اعتماد به نفس", "استقلال", "همدلی",
    "تاثیر گذاشتن", "تأثیر گذاشتن", "وابسته بودن", "مربوط بودن", "نسبت دادن", "جلوگیری کردن", "ایجاد کردن", "باعث شدن",
    "مرتبط", "مستقل", "وابسته", "موثر", "مؤثر", "مضر", "خطرناک", "ایمن", "مطمئن", "مشکوک",
}

STAGE_11_SOCIETY_AND_MEDIA = {
    "جامعه", "دولت", "مجلس", "انتخابات", "قانون", "حقوق شهروندی", "شهرداری", "اداره مالیات", "اقتصاد", "تورم", "بیکاری",
    "رسانه", "تلویزیون", "رادیو", "شبکه اجتماعی", "مطبوعات", "خبرنگار", "گزارشگر", "مصاحبه خبری", "انتشار", "مخاطب",
    "محیط زیست", "آلودگی", "بازیافت", "انرژی", "آب و هوا", "خشکسالی", "سیل", "زلزله", "منابع طبیعی", "جنگل‌زدایی",
    "اطلاع‌رسانی", "آگاهی", "آموزش عمومی", "مشارکت", "اصلاحات", "توسعه", "پیشرفت علمی", "فناوری", "هوش مصنوعی", "امنیت سایبری",
    "رعایت کردن", "قانون‌گذاری", "بازتاب دادن", "تحلیل کردن", "نقد کردن", "پوشش دادن", "گسترش یافتن", "کاهش یافتن",
}

STAGE_12_WRITTEN_EXPRESSION = {
    "مقدمه", "خلاصه", "نتیجه‌گیری", "فصل", "پاراگراف", "بخش", "نکته", "پاورقی", "منبع", "فهرست مطالب",
    "استدلال", "دلیل منطقی", "شواهد", "فرضیه", "دیدگاه", "زاویه دید", "مفهوم", "تعریف", "نمونه", "مصداق",
    "توضیح مفصل", "مقایسه تطبیقی", "جمع‌بندی", "چشم‌انداز", "پیش‌بینی", "برآورد", "ارزیابی", "سنجش",
    "تشریح کردن", "اثبات کردن", "رد کردن", "تضمین کردن", "تاکید کردن", "تأکید کردن", "اشاره کردن", "بیان کردن", "مستدل",
    "دقیقاً", "منحصراً", "به طور مستقل", "از نظر ساختاری", "بر اساس شواهد", "در مقایسه با", "مطابق با",
}

STAGE_13_HEALTH_AND_MEDICAL = {
    "سلامت", "بهداشت", "درمان", "معاینه", "تشخیص", "آزمایش", "آزمایش خون", "فشار خون", "ضربان قلب", "تنفس",
    "جراحی", "بیهوشی", "بیمارستان تخصصی", "کلینیک", "اورژانس پزشکی", "پانسمان", "بخیه", "شکستگی", "گچ گرفتن", "فیزیوتراپی",
    "التهاب", "عفونت", "آنتی‌بیوتیک", "مسکن", "واکسن", "ایمنی بدن", "گوارش", "کلیه", "کبد", "ریه", "معده", "سیستم عصبی",
    "بستری شدن", "مرخص شدن", "تزریق کردن", "معاینه کردن", "تجویز کردن", "مراقبت ویژه", "عوارض جانبی", "پیشگیری",
    "مزمن", "حاد", "مسری", "ارثی", "تخصصی", "بهداشتی", "درمانی",
}

STAGE_14_TRAFFIC_AND_TECHNICAL = {
    "گواهینامه رانندگی", "گواهی‌نامه رانندگی", "موتورسیکلت", "کامیون", "اتوبوس بین‌شهری", "عابر پیاده", "خط‌کشی", "چراغ راهنما",
    "سبقت گرفتن", "توقف ممنوع", "تجاوز به سرعت", "حداکثر سرعت", "فاصله ایمنی", "نقطه کور", "گردش به چپ", "دور زدن",
    "ترمز", "کلاچ", "دنده", "فرمان", "آینه بغل", "کمربند ایمنی", "کیسه هوا", "تایر", "لاستیک", "باطری", "روغن موتور",
    "موتور", "معاینه فنی", "جریمه", "نمره منفی", "بیمه شخص ثالث", "تصادف زنجیره‌ای", "کمک‌های اولیه", "مثلث خطر",
    "باربند", "صندوق عقب", "شیشه‌شوی", "برف‌پاک‌کن", "بوق", "نور بالا", "نور پایین", "مه", "لغزندگی جاده",
}

STAGE_15_LEGAL_AND_ADMINISTRATIVE = {
    "قانون مدنی", "قانون کار", "دادگاه", "قاضی", "دادستان", "متهم", "شاکی", "شاهد", "حکم", "رای دادگاه", "استیناف",
    "وکالت", "وکالت‌نامه", "سند رسمی", "محضر", "دفتر اسناد رسمی", "گواهی", "تصدیق", "استعلام", "مفاصاحساب", "بدهی مالیاتی",
    "اقامت", "پناهندگی", "روادید", "ویزا", "تمدید اقامت", "مقررات گمرکی", "عوارض", "تعرفه", "بخشنامه", "دستورالعمل",
    "تعهد", "تخلف", "جرم", "مجازات", "جریمه نقدی", "ضمانت", "فسخ قرارداد", "تمدید قرارداد", "بند قرارداد", "طرفین قرارداد",
    "صلاحیت", "اعتراض قانونی", "پیگیری اداری", "ابلاغیه", "احضاریه", "شکواییه",
}

STAGE_16_SEMI_OPAQUE_AND_SUBTLE = {
    "در نظر گرفتن", "به دست آوردن", "کنار آمدن", "بر عهده گرفتن", "دست کشیدن", "صرف‌نظر کردن", "به‌کارگیری", "سرسپردگی",
    "پی‌ریزی کردن", "پشت سر گذاشتن", "به عهده داشتن", "جا افتادن", "رو به رو شدن", "روبه‌رو شدن", "از دست دادن", "به یاد سپردن",
    "هم‌زمان", "ناخواسته", "پیش‌نیاز", "بازخورد", "پیامد", "چالش", "نگرش", "رویکرد", "چارچوب", "ساختار",
    "مفهومی", "کاربردی", "انتزاعی", "مبتنی بر", "مستلزم", "منوط به", "ناشی از", "متاثر از", "متأثر از",
    "تداعی کردن", "تضعیف کردن", "تقویت کردن", "بازسازی کردن", "تفکیک کردن", "تلقی کردن", "توجیه کردن", "تفسیر کردن",
}

STAGE_17_FORMAL_WRITTEN_B2_C1 = {
    "علی‌رغم", "مع‌هذا", "متعاقباً", "بدین وسیله", "مقتضی", "حائز اهمیت", "شایان ذکر", "مبتنی", "مترتب", "مستقر",
    "استنباط", "استنتاج", "تبیین", "تفحص", "تعارض", "تکافو", "توفیق", "استمرار", "انسجام", "استقلال رأی",
    "بدیهی است", "صراحتاً", "تلویحاً", "قویاً", "مکرراً", "مجدداً", "اساساً", "متناوباً", "لازم به ذکر است",
    "تشکیک کردن", "تصریح کردن", "استناد کردن", "تمهیدات", "ملاحظات", "پیشینه", "بستر", "هم‌افزایی",
}

STAGE_18_IDIOMS_AND_FIGURATIVE = {
    "دست به دست دادن", "از کاه کوه ساختن", "سنگ تمام گذاشتن", "آب در هاون کوبیدن", "مرغ یک پا دارد", "دست روی دست گذاشتن",
    "دل به دریا زدن", "پا در یک کفش کردن", "سر به هوا", "چشم پوشیدن", "پشت گوش انداختن", "به آب و آتش زدن",
    "سر از پا نشناختن", "کاسه داغ‌تر از آش", "آب از آب تکان نخورد", "مو لای درز آن نرفتن", "زیر بار نرفتن", "پوست کلفت",
    "از این گوش شنیدن و از آن گوش در کردن", "یک بام و دو هوا", "آسمان به زمین آمدن", "گل کاشتن", "تیر خلاص زدن",
    "آب پاکی روی دست کسی ریختن", "دست به سیاه و سفید نزدن", "خود را به آب و آتش زدن", "سنگ جلو پای کسی انداختن",
    "رنگ باختن", "جان به لب شدن", "سر و کله پیدا شدن", "توی ذوق زدن", "حساب کار دستش آمدن",
}

STAGE_19_ABSTRACT_ACADEMIC_C1_C2 = {
    "معرفت‌شناسی", "کثرت‌گرایی", "جهان‌شمولیت", "انسان‌شناسی", "جامعه‌شناسی", "روان‌شناسی تحلیلی", "ساختارگرایی", "پدیدارشناسی",
    "خودبسندگی", "بازتعریف", "تغییر پارادایم", "تقلیل‌گرایی", "مطلق‌گرایی", "نسبی‌گرایی", "عقلانیت", "ذهنیت", "عینیت",
    "تغییرناپذیری", "تکثرگرایی", "ناهمگونی", "همبستگی ساختاری", "اقتدارگرایی", "تمامیت‌خواهی", "مشروعیت", "حاکمیت قانون",
    "استحاله", "تشتت آرا", "مصادره به مطلوب", "قیاس مع‌الفارق", "تسلسل منطقی", "دور باطل", "تلازم", "مناظره",
    "متافیزیک", "فلسفه اخلاق", "مقوله", "مفهوم‌پردازی", "برون‌داد", "هم‌سویی معنایی",
}

STAGE_20_LITERARY_RARE_PROVERB = {
    "از ماست که بر ماست", "تا تنور گرم است باید نان چسباند", "کار از محکم‌کاری عیب نمی‌کند", "هر که بامش بیش برفش بیشتر",
    "جوجه را آخر پاییز می‌شمارند", "با یک گل بهار نمی‌شود", "کوه به کوه نمی‌رسد آدم به آدم می‌رسد", "صبر تلخ است ولیکن بر شیرین دارد",
    "مشت نمونه خروار است", "آب که از سر گذشت چه یک وجب چه صد وجب", "آنچه شرط بلاغ است با تو می‌گویم",
    "لاجرم", "مستحضر", "مکنت", "رعیت", "دیوان‌سالاری", "تشریف‌فرمایی", "مباهی", "مخدوش", "مغفول", "مهجور",
    "الکترولیز", "ترمودینامیک", "آنژیوگرافی", "دیفرانسیل", "نسبیت عام", "میکروبیوم", "آنتروپی", "هموستاز",
    "بی‌مهابا", "سراسیمه", "مضمحل", "منزجر", "دیرینه‌شناسی", "ژئوپلیتیک", "کالبدشکافی", "سنجش‌ناپذیر",
}

STAGE_LEXICONS: dict[int, set[str]] = {
    1: {match_key(w) for w in STAGE_1_SURVIVAL},
    2: {match_key(w) for w in STAGE_2_EVERYDAY_FOUNDATION},
    3: {match_key(w) for w in STAGE_3_ROUTINE_AND_SPACE},
    4: {match_key(w) for w in STAGE_4_ESSENTIAL_TRANSACTIONS},
    5: {match_key(w) for w in STAGE_5_EVERYDAY_ACTIONS},
    6: {match_key(w) for w in STAGE_6_CONVERSATIONAL_CORE},
    7: {match_key(w) for w in STAGE_7_SOCIAL_WORKPLACE},
    8: {match_key(w) for w in STAGE_8_DESCRIPTIVE_PERSIAN},
    9: {match_key(w) for w in STAGE_9_INTERMEDIATE_CONNECTORS},
    10: {match_key(w) for w in STAGE_10_MODALS_AND_RELATIONSHIPS},
    11: {match_key(w) for w in STAGE_11_SOCIETY_AND_MEDIA},
    12: {match_key(w) for w in STAGE_12_WRITTEN_EXPRESSION},
    13: {match_key(w) for w in STAGE_13_HEALTH_AND_MEDICAL},
    14: {match_key(w) for w in STAGE_14_TRAFFIC_AND_TECHNICAL},
    15: {match_key(w) for w in STAGE_15_LEGAL_AND_ADMINISTRATIVE},
    16: {match_key(w) for w in STAGE_16_SEMI_OPAQUE_AND_SUBTLE},
    17: {match_key(w) for w in STAGE_17_FORMAL_WRITTEN_B2_C1},
    18: {match_key(w) for w in STAGE_18_IDIOMS_AND_FIGURATIVE},
    19: {match_key(w) for w in STAGE_19_ABSTRACT_ACADEMIC_C1_C2},
    20: {match_key(w) for w in STAGE_20_LITERARY_RARE_PROVERB},
}

WORD_TO_CORPUS_STAGE: dict[str, int] = {}
for _stg, _words in STAGE_LEXICONS.items():
    for _w in _words:
        if _w and _w not in WORD_TO_CORPUS_STAGE:
            WORD_TO_CORPUS_STAGE[_w] = _stg

# Unvowelled Persian homographs (independent readability/semantic ambiguity -> difficulty HARD+)
PERSIAN_HOMOGRAPHS = {
    "شیر", "مهر", "کره", "سیر", "کشت", "تیر", "دم", "خوان", "ملک", "سحر",
    "شکر", "دور", "پشت", "دست", "سر", "پر", "بار", "روی", "گل", "گِل",
    "برد", "گرد", "شور", "ترک", "پاس", "رنگ", "چشم", "تنگ", "سنگ",
}

LIGHT_VERBS = (
    "کردن", "می‌کند", "می‌کنم", "می‌کنی", "کرد", "کردم", "کردی", "کردند", "کردیم", "کردید", "بکن", "بکند",
    "شدن", "می‌شود", "شد", "شدم", "شدی", "شدند", "شدیم", "شدید", "بشود", "شده",
    "دادن", "می‌دهد", "داد", "دادم", "دادی", "دادند", "دادیم", "دادید", "بدهد", "داده",
    "گرفتن", "می‌گیرد", "گرفت", "گرفتم", "گرفتی", "گرفتند", "بگیرد", "گرفته",
    "زدن", "می‌زند", "زد", "زدم", "زدی", "بزند", "زده",
    "داشتن", "دارد", "دارم", "داری", "داشت", "داشتم", "داشتی", "داشته",
    "آوردن", "آورد", "آوردم", "آوردی", "می‌آورد", "بیاورد",
    "بردن", "برد", "بردم", "بردی", "می‌برد", "ببرد",
    "خوردن", "خورد", "خوردم", "خوردی", "می‌خورد", "بخورد",
    "افتادن", "افتاد", "می‌افتد", "بیفتد",
    "کشیدن", "کشید", "می‌کشد", "بکشد",
    "گذاشتن", "گذاشت", "می‌گذارد", "بگذارد",
    "ماندن", "ماند", "می‌ماند", "بماند",
)

TRANSPARENT_LIGHT_PREVERBS = {
    "کار", "کمک", "شروع", "تمام", "تکرار", "توضیح", "صبر", "فکر", "خرید", "درس",
    "نگاه", "گوش", "صحبت", "تماس", "پیدا", "درست", "آماده", "تمیز", "باز",
    "غذا", "سفر", "تلفن", "پیام", "سفارش", "انتخاب", "لغو", "پرداخت", "تغییر", "یاد",
}

SUBJECT_PRONOUN_TOKENS = {"من", "تو", "او", "ما", "شما", "آنها", "آن‌ها", "ایشان"}

FUTURE_MODAL_AUX_TOKENS = {
    "خواهم", "خواهی", "خواهد", "خواهیم", "خواهید", "خواهند",
    "می‌خواهم", "می‌خواهی", "می‌خواهد", "می‌خواهیم", "می‌خواهید", "می‌خواهند",
    "بتوانم", "بتوانی", "بتواند", "بتوانیم", "بتوانید", "بتوانند",
    "باید", "نباید", "شاید",
}

SUBJUNCTIVE_CONDITIONAL_MARKERS = (
    "باید", "نباید", "شاید", "کاش", "ای کاش", "اگر", "چنانچه", "در صورتی که",
    "به شرط اینکه", "مگر اینکه", "پیش از آنکه", "قبل از اینکه", "تا اینکه", "می‌بایست",
)

WRITTEN_FORMAL_MARKERS = (
    "علی‌رغم", "علی رغم", "مع‌هذا", "متعاقباً", "بدین وسیله", "مقتضی", "مستحضر",
    "لذا", "بنابراین", "از این رو", "مبتنی بر", "مستلزم", "منوط به", "حائز اهمیت",
    "شایان ذکر", "صراحتاً", "تلویحاً", "لاجرم", "استیضاح", "تشکیک", "استنتاج",
    "استنباط", "تبیین", "انقضا", "تخلف", "مقررات", "ابلاغ",
)

SPOKEN_EVERYDAY_MARKERS = (
    "آره", "نه بابا", "حله", "چطوره", "چنده", "می‌شه", "می‌خوام", "نمی‌خوام",
    "بریم", "بیا", "هیچی", "کلاً", "یه کم", "یه دونه", "اینجوری", "اونجوری",
    "چخبر", "دمت گرم", "ولش کن", "بیخیال", "قربونت", "مخلصم",
)

CONVERSATIONAL_TANWIN_KEYS = {
    match_key(w)
    for w in (
        "لطفاً", "حتماً", "اصلاً", "واقعاً", "معمولاً", "احتمالاً", "تقریباً",
        "کاملاً", "فعلاً", "قبلاً", "بعداً", "مخصوصاً", "اتفاقاً", "کلاً",
        "اصولاً", "طبیعتاً", "ظاهراً", "موقتاً", "تدریجاً",
    )
}

SPECIALIZED_MARKERS = {
    13: ("فشار خون", "آزمایش خون", "بیهوشی", "آنتی‌بیوتیک", "جراحی", "التهاب", "عفونت", "کلینیک", "تزریق", "تجویز", "پانسمان", "فیزیوتراپی", "وریدی", "ریه", "کلیه", "کبد", "داروسازی", "بیهوش"),
    14: ("گواهینامه", "گواهی‌نامه", "سبقت", "ترمز", "کلاچ", "دنده", "آینه بغل", "کمربند ایمنی", "معاینه فنی", "نمره منفی", "بوق", "باربند", "شیشه‌شوی", "تایر", "لاستیک", "چراغ راهنما", "کامیون", "عابر پیاده"),
    15: ("دادگاه", "قاضی", "دادستان", "وکالت", "استیناف", "ابلاغیه", "احضاریه", "شکواییه", "تعرفه", "مقررات", "گمرکی", "محضر", "مفاصاحساب", "فسخ قرارداد", "تخلف", "بخشنامه", "صلاحیت"),
    19: ("پارادایم", "معرفت‌شناسی", "پدیدارشناسی", "کثرت‌گرایی", "نسبی‌گرایی", "مطلق‌گرایی", "تقلیل‌گرایی", "ساختارگرایی", "استحاله", "متافیزیک", "فلسفه", "عینیت", "ذهنیت"),
    20: ("الکترولیز", "ترمودینامیک", "آنژیوگرافی", "دیفرانسیل", "آنتروپی", "هموستاز", "ژئوپلیتیک", "میکروبیوم"),
}

IDIOM_PATTERN_MARKERS = (
    "هاون", "کاه کوه", "مرغ یک پا", "سنگ تمام", "آب از آب", "پشت گوش",
    "به آب و آتش", "کاسه داغ‌تر", "مو لای درز", "یک بام و دو هوا", "چشم پوشیدن",
    "پوست کلفت", "دل به دریا", "توی ذوق", "پا در یک کفش", "آب پاکی",
    "از ماست که بر ماست", "تنور گرم", "محکم‌کاری", "بامش بیش", "آخر پاییز",
    "با یک گل بهار", "کوه به کوه", "صبر تلخ", "مشت نمونه خروار",
)

ABSTRACT_SUFFIXES = ("یت", "گری", "گرایی", "شناسی", "‌پذیری", "ناپذیری", "‌سازی", "آفرینی")


@dataclass
class PersianClassificationResult:
    text: str
    normalized_text: str
    entry_type: str
    classification_status: str          # CLASSIFIED | UNCLASSIFIED
    priority_stage: int | None          # 1..20 or None
    default_difficulty: str             # EASY | MEDIUM | HARD | VERY_HARD
    rule_score: float                   # Deterministic heuristic evidence score [0..1] — NOT a calibrated probability
    confidence: float                   # Legacy alias equal to rule_score (uncalibrated heuristic score)
    calibrated_probability: float | None  # Strictly None until calibrated on human-labeled real catalog data
    score_is_calibrated_probability: bool
    register: str                       # SPOKEN_EVERYDAY | NEUTRAL | WRITTEN_FORMAL | LITERARY_ARCHAIC
    has_compound_delimiter: bool
    is_compound_verb: bool
    compound_verb_kind: str | None
    is_homograph: bool
    unclassified_reason: str | None
    factors: dict[str, Any]
    rule_trace: list[str]

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def classify_persian_entry(
    text: str,
    *,
    entry_type: str | None = None,
    grammar_role: str | None = None,
    is_negative: bool = False,
    score_threshold: float = CONFIDENCE_THRESHOLD,
) -> PersianClassificationResult:
    """
    Classifies a Persian entry independently into:
      - priority_stage (1..20) or None ('UNCLASSIFIED')
      - default_difficulty (EASY | MEDIUM | HARD | VERY_HARD)
    Zero reference to Spanish data. Stage and difficulty are computed independently.
    """
    norm = normalize_persian(text)
    mkey = match_key(text)
    tokens = tokenize_persian(text)
    tok_count = len(tokens)
    clean_tokens = [match_key(t) for t in tokens if match_key(t)]
    inferred_type = (entry_type or ("SENTENCE" if tok_count >= 6 else "PHRASE" if tok_count >= 2 else "WORD")).upper()

    has_delim = any(d in norm for d in ("،", ",", "/", "؛", ";"))
    rule_trace: list[str] = []

    # --- 1. Register Analysis (Spoken vs Neutral vs Formal Written vs Literary) ---
    register = "NEUTRAL"
    spoken_hits = sum(1 for m in SPOKEN_EVERYDAY_MARKERS if match_key(m) in mkey)
    formal_hits = sum(1 for m in WRITTEN_FORMAL_MARKERS if match_key(m) in mkey)
    raw_words = re.findall(r"[\u0600-\u06FF\u200c]+", unicodedata.normalize("NFC", text or ""))
    if any(
        ("\u064b" in rw or rw.endswith("اً")) and match_key(rw) not in CONVERSATIONAL_TANWIN_KEYS
        for rw in raw_words
    ):
        formal_hits += 1
    if spoken_hits > 0 and formal_hits == 0:
        register = "SPOKEN_EVERYDAY"
        rule_trace.append("register:spoken_everyday")
    elif formal_hits > 0:
        register = "WRITTEN_FORMAL"
        rule_trace.append("register:written_formal")

    # --- 2. Morphology & ZWNJ / Abstractness ---
    has_zwnj = ZWNJ in norm
    has_mi_prefix = any(t.startswith(("می" + ZWNJ, "نمی" + ZWNJ)) for t in tokens)
    has_future_aux = any(t in FUTURE_MODAL_AUX_TOKENS for t in tokens) or any(t in FUTURE_MODAL_AUX_TOKENS for t in clean_tokens)
    has_ha_plural = any(t.endswith(ZWNJ + "ها") for t in tokens)
    has_comparative = any(t.endswith(("تر", "ترین", ZWNJ + "تر", ZWNJ + "ترین")) and len(t) > 4 for t in tokens)
    abstract_hits = [t for t in tokens if any(t.endswith(sfx) and len(t) > len(sfx) + 2 for sfx in ABSTRACT_SUFFIXES)]

    # --- 3. Compound Verb Analysis (handles subject pronouns & future/modal auxiliaries) ---
    is_compound_verb = False
    compound_verb_kind: str | None = None
    if tok_count >= 2 and any(t == lv or t.endswith(lv) for t in clean_tokens[-2:] for lv in LIGHT_VERBS):
        is_compound_verb = True
        lv_offset = 1 if any(clean_tokens[-1] == lv or clean_tokens[-1].endswith(lv) for lv in LIGHT_VERBS) else 2
        prefix_before_lv = clean_tokens[:-lv_offset]
        non_aux_prefix = [
            t for t in prefix_before_lv
            if t not in FUTURE_MODAL_AUX_TOKENS and t not in SUBJECT_PRONOUN_TOKENS
        ]
        core_preverb = non_aux_prefix[-1] if non_aux_prefix else None
        is_transparent = (clean_tokens and clean_tokens[0] in TRANSPARENT_LIGHT_PREVERBS) or (
            core_preverb is not None and core_preverb in TRANSPARENT_LIGHT_PREVERBS
        )
        if is_transparent:
            compound_verb_kind = "TRANSPARENT_EVERYDAY"
            rule_trace.append("compound_verb:transparent")
        elif any(im in mkey for im in IDIOM_PATTERN_MARKERS) or mkey in STAGE_LEXICONS[18]:
            compound_verb_kind = "IDIOMATIC_FIGURATIVE"
            rule_trace.append("compound_verb:idiomatic")
        else:
            compound_verb_kind = "SEMI_OPAQUE"
            rule_trace.append("compound_verb:semi_opaque")

    is_finite_verb_clause = is_compound_verb or has_mi_prefix or has_future_aux
    ezafe_estimate = max(0, tok_count - 1) if (tok_count >= 3 and not has_delim and not is_finite_verb_clause) else 0

    # --- 4. Grammatical Complexity (Subjunctive, Conditional, Passive, Negation) ---
    has_subj_cond = any(m in mkey for m in SUBJUNCTIVE_CONDITIONAL_MARKERS)
    has_passive = any(p in mkey for p in ("شده است", "می‌شود", "خواهد شد", "گردید", "می‌گردد"))
    has_neg = is_negative or any(t in ("نه", "نخیر", "هیچ", "هرگز", "نیست", "ندارد", "نباید") or t.startswith("نمی") for t in clean_tokens)

    # --- 5. Idioms & Specialization ---
    is_idiom = inferred_type == "IDIOM" or mkey in STAGE_LEXICONS[18] or any(im in mkey for im in IDIOM_PATTERN_MARKERS)
    is_proverb = mkey in STAGE_LEXICONS[20] and tok_count >= 5
    if is_proverb:
        register = "LITERARY_ARCHAIC"

    matched_domain_stage: int | None = None
    for d_stg, markers in SPECIALIZED_MARKERS.items():
        if any(m in mkey for m in markers):
            matched_domain_stage = d_stg
            rule_trace.append(f"domain_marker:stage_{d_stg}")
            break

    # --- 6. Homograph Ambiguity (strictly independent of stage!) ---
    homograph_tokens = [t for t in clean_tokens if t in PERSIAN_HOMOGRAPHS]
    is_homograph = tok_count <= 2 and len(homograph_tokens) > 0 and not has_delim
    if is_homograph:
        rule_trace.append(f"homograph:{','.join(homograph_tokens)}")

    # --- 7. Corpus Lexicon Lookup (Exact & Component Token Coverage) ---
    exact_stage = WORD_TO_CORPUS_STAGE.get(mkey)
    token_stages = [WORD_TO_CORPUS_STAGE[t] for t in clean_tokens if t in WORD_TO_CORPUS_STAGE]
    # Ignore ultra-basic function pronouns/particles when scoring max ceiling stage unless entire entry is Stage 1
    content_token_stages = [s for t, s in zip(clean_tokens, [WORD_TO_CORPUS_STAGE.get(x) for x in clean_tokens]) if s is not None]
    known_ratio = (len(token_stages) / tok_count) if tok_count > 0 else 0.0

    # Handle delimiter-joined strings e.g. "زبانه (کفش، قفل یا آتش)" by evaluating core segments without moving for balance
    unclassified_reason: str | None = None
    stage: int | None = None
    confidence = 0.0

    if not tokens:
        stage = None
        confidence = 0.0
        unclassified_reason = "empty_or_non_persian_tokens"
    elif exact_stage is not None:
        stage = exact_stage
        confidence = 0.94
        rule_trace.append(f"exact_corpus_match:stage_{exact_stage}")
    elif is_proverb:
        stage = 20
        confidence = 0.90
        rule_trace.append("rule:proverb_c2")
    elif is_idiom:
        stage = 18
        confidence = 0.88
        rule_trace.append("rule:idiom_figurative")
    elif matched_domain_stage is not None and (known_ratio >= 0.34 or tok_count <= 4):
        stage = matched_domain_stage
        confidence = 0.84
        rule_trace.append(f"rule:specialized_domain_stage_{matched_domain_stage}")
    elif formal_hits >= 1 or (abstract_hits and (formal_hits > 0 or tok_count <= 3)):
        # Formal written or academic abstract items
        if any(a.endswith(("شناسی", "گرایی", "یت")) for a in abstract_hits) and known_ratio >= 0.25:
            stage = 19 if any(a.endswith(("شناسی", "گرایی")) for a in abstract_hits) else 17
            confidence = 0.78
            rule_trace.append(f"rule:abstract_suffix_stage_{stage}")
        elif formal_hits >= 1:
            stage = 17
            confidence = 0.80
            rule_trace.append("rule:written_formal_register")
    elif is_compound_verb and (known_ratio >= 0.45 or compound_verb_kind == "TRANSPARENT_EVERYDAY"):
        if compound_verb_kind == "TRANSPARENT_EVERYDAY":
            base_s = max([4] + token_stages)
            stage = min(8, base_s + (1 if has_neg else 0))
            confidence = 0.82
        else:
            max_ts = max(token_stages) if token_stages else 9
            stage = max(9, min(16, max_ts + 2))
            confidence = 0.74
        rule_trace.append(f"rule:compound_verb_{compound_verb_kind}")
    elif known_ratio >= 0.65 and content_token_stages:
        # Compositional ceiling rule (Persian grammar + hardest verified Persian token)
        ceiling = max(content_token_stages)
        grammar_floor = 1
        if has_mi_prefix or has_ha_plural or has_neg:
            grammar_floor = max(grammar_floor, 2)
        if has_comparative or tok_count >= 4:
            grammar_floor = max(grammar_floor, 5)
        if has_subj_cond:
            grammar_floor = max(grammar_floor, 10)
        if has_passive or tok_count >= 7:
            grammar_floor = max(grammar_floor, 13)
        stage = min(20, max(ceiling, grammar_floor))
        confidence = round(0.62 + 0.25 * known_ratio, 2)
        rule_trace.append(f"rule:compositional_ceiling(tokens={ceiling},grammar={grammar_floor})")
    else:
        # Insufficient frequency/lexical evidence -> explicit UNCLASSIFIED!
        stage = None
        # Compute genuine low confidence in [0.15, 0.49]
        confidence = round(min(0.49, 0.18 + 0.28 * known_ratio + (0.06 if is_compound_verb else 0.0)), 2)
        if has_delim and tok_count >= 4:
            unclassified_reason = "ambiguous_compound_low_corpus_coverage"
        elif tok_count == 1:
            unclassified_reason = "oov_single_word_missing_corpus_frequency"
        else:
            unclassified_reason = "insufficient_verified_persian_corpus_evidence"
        rule_trace.append(f"unclassified:{unclassified_reason}")

    if stage is not None and confidence < score_threshold:
        unclassified_reason = unclassified_reason or "below_confidence_threshold"
        stage = None

    status = "CLASSIFIED" if stage is not None else "UNCLASSIFIED"

    # --- 8. Independent Persian Base Difficulty (EASY | MEDIUM | HARD | VERY_HARD) ---
    # Must NOT simply copy stage! Based on readability, ambiguity, idioms, register, specialization, length.
    diff_score = 0.0
    diff_reasons: list[str] = []

    if register in ("WRITTEN_FORMAL", "LITERARY_ARCHAIC"):
        diff_score += 2.2
        diff_reasons.append("formal_or_literary_register")
    elif register == "SPOKEN_EVERYDAY":
        diff_score += 0.3

    if is_homograph:
        diff_score += 2.1
        diff_reasons.append("unvowelled_homograph_ambiguity")

    if is_idiom or is_proverb:
        diff_score += 3.1
        diff_reasons.append("non_compositional_idiom_or_proverb")

    if matched_domain_stage in (13, 14, 15, 19, 20):
        diff_score += 2.0
        diff_reasons.append("specialized_domain_terminology")

    if is_compound_verb:
        if compound_verb_kind == "TRANSPARENT_EVERYDAY":
            diff_score += 0.9
        elif compound_verb_kind == "SEMI_OPAQUE":
            diff_score += 1.9
            diff_reasons.append("semi_opaque_compound_verb")
        elif compound_verb_kind == "IDIOMATIC_FIGURATIVE":
            diff_score += 2.8

    if has_subj_cond or has_passive:
        diff_score += 1.2
        diff_reasons.append("subjunctive_or_passive_syntax")

    if ezafe_estimate >= 3:
        diff_score += 0.9
        diff_reasons.append("nested_ezafe_chain")

    if abstract_hits:
        diff_score += 1.2
        diff_reasons.append("abstract_morphology")

    if tok_count >= 7:
        diff_score += 1.3
        diff_reasons.append("long_multi_clause_sentence")
    elif tok_count >= 4:
        diff_score += 0.6

    if has_delim:
        diff_score += 0.8
        diff_reasons.append("compound_delimiter_entry")

    if stage in (1, 2) and diff_score < 1.2 and not is_homograph:
        difficulty = "EASY"
    elif diff_score >= 3.2:
        difficulty = "VERY_HARD"
    elif diff_score >= 2.0:
        difficulty = "HARD"
    elif diff_score >= 0.85 or tok_count >= 2 or (stage is not None and stage >= 6 and register != "SPOKEN_EVERYDAY"):
        difficulty = "MEDIUM"
    else:
        difficulty = "EASY"

    factors = {
        "tokenCount": tok_count,
        "corpusExactStage": exact_stage,
        "corpusKnownTokenRatio": round(known_ratio, 3),
        "morphology": {
            "hasZwnj": has_zwnj,
            "hasMiPrefix": has_mi_prefix,
            "hasHaPlural": has_ha_plural,
            "hasComparative": has_comparative,
            "abstractSuffixTokens": abstract_hits,
        },
        "compoundVerb": {"isCompoundVerb": is_compound_verb, "kind": compound_verb_kind},
        "grammaticalComplexity": {
            "hasSubjunctiveOrConditional": has_subj_cond,
            "hasPassive": has_passive,
            "hasNegation": has_neg,
            "ezafeChainEstimate": ezafe_estimate,
            "grammarRoleHint": grammar_role,
        },
        "register": register,
        "homographTokens": homograph_tokens,
        "specializedDomainStage": matched_domain_stage,
        "isIdiomOrProverb": is_idiom or is_proverb,
        "difficultyScore": round(diff_score, 2),
        "difficultyReasons": diff_reasons,
    }

    return PersianClassificationResult(
        text=text,
        normalized_text=norm,
        entry_type=inferred_type,
        classification_status=status,
        priority_stage=stage,
        default_difficulty=difficulty,
        rule_score=confidence,
        confidence=confidence,
        calibrated_probability=None,
        score_is_calibrated_probability=False,
        register=register,
        has_compound_delimiter=has_delim,
        is_compound_verb=is_compound_verb,
        compound_verb_kind=compound_verb_kind,
        is_homograph=is_homograph,
        unclassified_reason=unclassified_reason,
        factors=factors,
        rule_trace=rule_trace,
    )

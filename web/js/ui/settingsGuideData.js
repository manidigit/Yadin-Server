/**
 * 20-stage learning roadmap data and About/Help card for the settings view.
 * Extracted from web/js/ui/settingsView.js for modular reuse.
 */

import { el, svgIcon } from '../core/dom.js';
import { geminiSectionHead } from './viewConstants.js';

const PHASES_20 = [
  {
    title: 'فاز اول: بقای زبانی، زمان حال و ارتباطات پایه (مراحل ۱ تا ۶ — سطح A1)',
    stages: [
      'مرحله ۱ (سطح ۰ تا A1 پایه): احوال‌پرسی و تعارفات ضروری، ضمایر فاعلی پایه، حروف اضافه و ربط حیاتی، اعداد ۱ تا ۲۰، رنگ‌های اصلی، اعضای درجه‌یک خانواده، نیازهای فوری روزمره و پرکاربردترین افعال فقط در حالت مصدر (بدون صرف).',
      'مرحله ۲ (سطح A1): خوراکی‌ها و نوشیدنی‌های رایج، روزهای هفته، قیدهای زمان پایه، صفت‌های دوقطبی پرکاربرد، کلمات پایه حرکت و جهت، به همراه صرف حال ساده فقط برای اول‌شخص و دوم‌شخص مفرد و عبارات ۲ تا ۴ کلمه‌ای ضروری.',
      'مرحله ۳ (سطح A1): مکان‌ها و حمل‌ونقل شهری، اعضای اصلی بدن و نیاز پزشکی فوری، وسایل ضروری منزل، به همراه صرف حال ساده برای سوم‌شخص مفرد و خطاب محترمانه، ساختارهای مکانی و دردی پایه، و مصدرهای رده دوم.',
      'مرحله ۴ (سطح A1 تکمیلی): درخواست‌های کوتاه خرید و رستوران، پوشاک پایه، آب‌وهوای روزمره و قیدهای مکان پایه، به همراه صرف حال ساده برای تمامی ضمایر جمع، افعال بازتابی ساده و صورت‌های امری خیلی کوتاه و پرتکرار روزمره.',
      'مرحله ۵ (سطح A1–A2): تکمیل کلمات خانه و شغل‌های رایج، قیدهای مقدار و تکرار، جملات پرسشی و منفی روزمره با واژه‌های پرسشی، مصدر افعال سطح متوسط، صرف افعال بی‌قاعده پرتکرار در حال ساده و ساختارهای توانی و الزامی با مصدر.',
      'مرحله ۶ (سطح A1+–A2): کلمات و عبارات متوسط آشپزی، لوازم و امور منزل، روابط خانوادگی گسترده‌تر، ترکیب‌های کوتاه «فعل و مفعول مستقیم» در موقعیت‌های روزمره و افعال بیان علاقه و احساس در سطح پایه.',
    ],
  },
  {
    title: 'فاز دوم: آینده نزدیک، استمرار و ورود به زمان‌های گذشته (مراحل ۷ تا ۱۲ — سطح A2 تا B1)',
    stages: [
      'مرحله ۷ (سطح A2 پایه): کلمات کاربردی متوسط در سفر، تفریح و محیط کار، عبارات موقعیتی کوتاه، ساختار آینده نزدیک (قصد و برنامه‌ریزی) به عنوان پل ورود به آینده و مصدر افعال سطح متوسط.',
      'مرحله ۸ (سطح A2): صفت‌های توصیفی رفتار و کیفیت اشیا، احساسات روزمره، جملات کوتاه مکالمه‌ای (تا حدود ۶ کلمه در سطح متوسط) و ساختار حال استمراری برای توصیف کارهای در حال انجام.',
      'مرحله ۹ (سطح A2 تکمیلی): قیدها و نشانه‌های گذشته نزدیک یا نامعین، ربط‌دهنده‌های پایه گفتگو، جملات مکالمه‌ای واقعی، ساختار ماضی نقلی (گذشته متصل به حال) برای تمام ضمایر و صفت‌های مفعولی بی‌قاعده پرکاربرد.',
      'مرحله ۱۰ (سطح B1 پایه): نشانه‌های زمانی گذشته قطعی و دور، تک‌واژه‌های سطح بالاتر روزمره در خوراکی‌ها و امور منزل، و صرف گذشته ساده (ماضی مطلق) برای تمام ضمایر در افعال باقاعده و بی‌قاعده اصلی.',
      'مرحله ۱۱ (سطح B1): اسم‌ها، صفت‌ها و قیدهای سطح بالاتر در مفاهیم عمومی و ویژگی‌های شخصیتی، مصدر افعال سطح بالاتر، و صرف گذشته استمراری برای تمام ضمایر جهت بیان عادت‌ها، خاطرات و توصیف پس‌زمینه.',
      'مرحله ۱۲ (سطح B1 تکمیلی): کلمات سطح بالاتر در کسب‌وکار، سفر، ورزش و سلامت غیرعامی، ربط‌دهنده‌های روایتی، صورت‌های فعلی غیرمصدر سطح بالاتر و جملات روایتی با ترکیب هم‌زمان گذشته ساده و گذشته استمراری.',
    ],
  },
  {
    title: 'فاز سوم: آینده، شرطی، وجه التزامی و عبارات پیچیده (مراحل ۱۳ تا ۱۶ — سطح B1+ تا B2)',
    stages: [
      'مرحله ۱۳ (سطح B1+): عبارت‌ها و جملات سطح بالاتر در مکالمات روزمره، تعاملات اداری، قول‌وقرارها، خرید و رستوران، به همراه صرف آینده ساده در تمام ضمایر (باقاعده و بی‌قاعده اصلی).',
      'مرحله ۱۴ (سطح B2 پایه): درخواست‌های مؤدبانه و رسمی، توصیه‌ها و هشدارها، عبارت‌های کاربردی خودرو و قوانین حرکت، به همراه صرف زمان شرطی برای تمام ضمایر و صورت‌های کامل امری رسمی و منفی.',
      'مرحله ۱۵ (سطح B2): عبارت‌های ۲ تا ۵ کلمه‌ای سطح بالاتر در کار، قراردادها، پزشکی، سفر و مقررات شهر، به همراه صرف وجه التزامی حال در تمام ضمایر و ساختارهای بیان آرزو، تردید، الزام، احساس و هدف.',
      'مرحله ۱۶ (سطح B2 تکمیلی): اصطلاحات نیمه‌شفاف رایج، عبارت‌های فعلی مرکب و هم‌آیی‌های طبیعی گفتار بومی، به همراه جملات مرکب چندبندی و ترکیب‌های فعلی استمراری و تکراری رایج.',
    ],
  },
  {
    title: 'فاز چهارم: اصطلاحات بومی، زبان رسمی، ضرب‌المثل‌ها و کلمات تخصصی (مراحل ۱۷ تا ۲۰ — سطح B2+ تا C1/C2)',
    stages: [
      'مرحله ۱۷ (سطح B2+ تا C1): اصطلاحات کنایی و غیرشفاف، تعابیر خودمانی و محاوره‌ای بومی، کاربردهای استعاری افعال و تک‌واژه‌ها و عبارات دشوار روزمره که معنای مستقیم لغوی ندارند.',
      'مرحله ۱۸ (سطح C1): کلمات و عبارت‌های کوتاه رسمی، ادبی و انتزاعی در حوزه‌های اقتصاد، حقوق، علوم، ادبیات و مفاهیم کم‌تکرار، به همراه مصدرها و صرف‌های رسمی یا ادبی مثل التزامی گذشته.',
      'مرحله ۱۹ (سطح C1–C2): جملات کامل بلند و چندبخشی در روایت‌ها و متون دقیق، ضرب‌المثل‌ها و تعابیر فرهنگی، ترکیب چند بند دستوری با ضمایر موصولی پیچیده و زمان‌های مرکب گذشته، شرطی و التزامی.',
      'مرحله ۲۰ (سطح C2 تخصصی — قله تسلط): کلمات و اصطلاحات کاملاً تخصصی و فنی دقیق (پزشکی بالینی، حقوق، فنی خودرو، مهندسی و مالی)، ساختارهای رسمی مجهول و ترکیب‌های اسمی‌شده تخصصی.',
    ],
  },
];

export function renderSettingsAboutAndHelpCard(currentVerName) {
  const webGuideWrap = el('div', { className: 'stack', style: { display: 'none', gap: '10px', paddingTop: '6px' } },
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۱. شروع سریع در ۳ گام'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'در تنظیمات، جهت مطالعه (اسپانیایی ↔ فارسی) و موتور مرور (یادین، SM-2 یا FSRS) را انتخاب کنید؛ سپس از تب «مرور» حالت فلش‌کارت یا آزمون ۴ گزینه‌ای و سقف کلمات جلسه را مشخص کرده و تمرین را شروع کنید.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۲. تفاوت ۳ موتور تکرار فاصله‌دار (یادین، SM-2، FSRS)'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block', whiteSpace: 'pre-line' } },
        '• یادین (لایتنر): ۴ مرحله ثابت (روزانه ۱ روز، هفتگی ۷ روز، ماهانه ۳۰ روز، یادگرفته)؛ با هر پاسخ غلط به روزانه بازمی‌گردد.\n• SM-2: زمان‌بندی پویا با ضریب آسانی (EF) اختصاصی و ۴ درجه کیفیت پاسخ.\n• FSRS مدرن: مدل سه‌مؤلفه‌ای حافظه (پایداری، دشواری و احتمال بازیابی) با نرخ ماندگاری قابل تنظیم (۸۵٪ تا ۹۵٪).'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۳. کتابخانه، سطل زباله و مدیریت دسته‌بندی‌های شخصی'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'جستجو در کتابخانه بدون نیاز به اعراب اسپانیایی (آکسان/تیلده) یا نیم‌فاصله فارسی کار می‌کند. با فیلتر «سطل زباله» می‌توانید کلمات شخصی حذف‌شده را مشاهده و با یک کلیک بازیابی کنید. در پنجره «مدیریت دسته‌ها» نیز امکان ساخت، تغییر نام و حذف دسته‌های شخصی وجود دارد.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۴. ورود گروهی هوشمند (متن و فایل‌های اکسل، CSV، JSON و TXT)'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'می‌توانید کلمات را با چسباندن متن یا آپلود فایل‌های TXT، CSV، TSV، JSON و XLSX وارد کنید؛ دسته‌های موجود در فایل به‌طور خودکار ساخته می‌شوند. پیش از ثبت نهایی، موارد مشکوک در صفحه «بازبینی دستی» (همراه با دکمه انتقال متن دوم به یادداشت) به شما نمایش داده می‌شوند و سیاست‌های ادغام، رد، جایگزینی یا ثبت جداگانه برای تکراری‌ها در دسترس است.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۵. پالایش و ادغام هوشمند کتابخانه'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'ابزار «پالایش و ادغام» به‌صورت خودکار علائم اسپانیایی (¿/¡)، نیم‌فاصله فارسی و جفت‌های تکراری (هم‌کلید، El/La، مفرد/جمع، مذکر/مؤنث) را شناسایی کرده و هنگام ادغام، بالاترین پیشرفت لایتنر/SM-2/FSRS، بیشترین سطح سختی، ستاره‌های مخزن مهم و ارتباط‌های معنایی کلمات را بدون از دست رفتن اطلاعات ترکیب می‌کند.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۶. مخزن کلمات مهم (★)، روابط معنایی و همگام‌سازی OTA'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block' } },
        'کلمات دشوار یا کلیدی را با ستاره (★) به مخزن کلمات مهم اضافه کنید تا هر زمان خواستید بدون دستکاری فواصل SRS تمرین آزاد انجام دهید. تمام تغییرات کتابخانه، دسته‌ها، سطل زباله و پیشرفت شما بین وب و اندروید دوطرفه همگام‌سازی می‌شوند.'
      )
    ),
    el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
      el('strong', { style: { display: 'block', fontSize: '0.85rem', marginBottom: '4px' } }, '۷. مسیر ۲۰ مرحله‌ای و تفاوت «اولویت مرحله‌ای» با «فیلتر کردن»'),
      el('span', { className: 'muted', style: { fontSize: '0.78rem', lineHeight: '1.7', display: 'block', marginBottom: '8px' } },
        'بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ لغت، اصطلاح و جمله در یک مسیر آموزشی ۲۰ مرحله‌ای مرتب شده‌اند تا افراد مبتدی از لغات پایه شروع کنند و سردرگم نشوند. این مراحل قفل اجباری ندارند و اگر در مرحله‌ای کلمه نباشد برنامه خودکار از مرحله بعد می‌آورد. همچنین اولویت فقط ترتیب را منظم می‌کند؛ زبان‌آموزان متوسط یا پیشرفته که نمی‌خواهند از صفر شروع کنند، می‌توانند از فیلترهای بالای صفحه مرور یا کتابخانه استفاده کنند تا فقط روی موضوع، سطح سختی یا جملات دلخواه تمرکز کنند.'
      ),
      (() => {
        const stagesWrap = el('div', { className: 'stack', style: { display: 'none', gap: '8px', marginTop: '8px' } },
          ...PHASES_20.map((phase) =>
            el('div', {
              className: 'surface-card',
              style: { padding: '10px 12px', borderRadius: '10px', background: 'var(--surface)' },
            },
              el('strong', { style: { display: 'block', fontSize: '0.8rem', marginBottom: '6px', color: 'var(--primary)' } }, phase.title),
              el('div', { className: 'stack', style: { gap: '4px' } },
                ...phase.stages.map((st) =>
                  el('span', { className: 'muted', style: { fontSize: '0.75rem', lineHeight: '1.65', display: 'block' } }, st)
                )
              )
            )
          )
        );

        let stagesOpen = false;
        const toggleStagesBtn = el('button', {
          type: 'button',
          className: 'btn btn-secondary btn-sm',
          style: { borderRadius: '10px', alignSelf: 'flex-start' },
          onClick: () => {
            stagesOpen = !stagesOpen;
            stagesWrap.style.display = stagesOpen ? 'flex' : 'none';
            toggleStagesBtn.textContent = stagesOpen
              ? 'بستن جزئیات ۲۰ سطح آموزشی'
              : 'مشاهده جزئیات ۲۰ سطح آموزشی (مراحل ۱ تا ۲۰)';
          },
        }, 'مشاهده جزئیات ۲۰ سطح آموزشی (مراحل ۱ تا ۲۰)');

        return el('div', { className: 'stack', style: { gap: '6px' } }, toggleStagesBtn, stagesWrap);
      })()
    )
  );

  let guideOpen = false;
  const toggleGuideBtn = el('button', {
    type: 'button',
    className: 'btn btn-secondary btn-sm',
    style: { borderRadius: '12px' },
    onClick: () => {
      guideOpen = !guideOpen;
      webGuideWrap.style.display = guideOpen ? 'flex' : 'none';
      toggleGuideBtn.textContent = guideOpen ? 'بستن راهنمای جامع' : 'مشاهده راهنمای جامع یادین';
    },
  }, 'مشاهده راهنمای جامع یادین');

  return el('div', { className: 'gemini-card stack', style: { gap: '14px' } },
    geminiSectionHead(
      'درباره و راهنمای جامع یادین',
      'sparkles',
      'tone-purple',
      el('span', { className: 'status-pill tone-blue' }, `نسخه ${currentVerName}`)
    ),
    el('p', { className: 'muted', style: { margin: 0, fontSize: '0.86rem', lineHeight: '1.7' } },
      'یادین یک اپلیکیشن و برنامهٔ پیشرفته، جامع و کاربردی برای یادگیری کلمات، اصطلاحات و جملات زبان اسپانیایی است که بر پایه سه موتور علمی تکرار فاصله‌دار (لایتنر یادین، SuperMemo 2 و FSRS مدرن)، بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ واژه در مسیر آموزشی ۲۰ مرحله‌ای، شبکه روابط معنایی و ریشه‌شناسی، و همگام‌سازی ابری دوطرفه بین اندروید و وب‌اپلیکیشن طراحی شده است.'
    ),
    el('div', { className: 'grid-2', style: { gap: '10px' } },
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '📚 بیش از ۱۳٬۰۰۰ واژه و اصطلاح'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'بیش از ۱۳٬۰۰۰ تا ۱۴٬۰۰۰ واژه، اصطلاح و جمله در ۲۴ دسته موضوعی و مسیر ۲۰ مرحله‌ای به همراه تلفظ صوتی (TTS).')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '🧠 الگوریتم‌های سه‌گانه SRS'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'امکان انتخاب آزاد میان لایتنر ۴ مرحله‌ای، SM-2 پویا، و FSRS با مدل پایداری حافظه (DSR).')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '☁️ همگام‌سازی ابری دوطرفه'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'پشتیبانی از چندین دستگاه، ذخیره امن ابری پیشرفت، و هماهنگی بلادرنگ وب با اندروید.')
      ),
      el('div', { className: 'surface-card', style: { padding: '12px', borderRadius: '12px', background: 'var(--surface-variant)' } },
        el('strong', { style: { display: 'block', fontSize: '0.86rem', marginBottom: '4px' } }, '⭐ مخزن کلمات مهم'),
        el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'امکان نشان‌دار کردن کلمات کلیدی برای تمرین آزاد و بدون محدودیت زمانی.')
      )
    ),
    webGuideWrap,
    el('div', { className: 'row-between', style: { flexWrap: 'wrap', gap: '8px', paddingTop: '4px' } },
      el('span', { className: 'muted', style: { fontSize: '0.78rem' } }, 'توسعه‌داده‌شده توسط manidigit • yadin.manico.es'),
      el('div', { className: 'row', style: { gap: '8px', flexWrap: 'wrap' } },
        toggleGuideBtn,
        el('a', {
          href: 'https://github.com/manidigit/Yadin-Server',
          target: '_blank',
          rel: 'noopener noreferrer',
          className: 'btn btn-secondary btn-sm',
          style: { borderRadius: '12px' }
        }, svgIcon('sparkles', 15), 'گیت‌هاب پروژه')
      )
    )
  );
}

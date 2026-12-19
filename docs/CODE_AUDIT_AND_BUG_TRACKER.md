# یادین | گزارش بازبینی کد و پیگیری باگ‌ها

تاریخ بررسی ۲۰۲۶-۱۲-۱۹ · شاخه main · [نسخه مبنا 232ae597](https://github.com/manidigit/Yadin-Server/commit/232ae597193835cdd12d821bab6ed85cc55b17fd)

این گزارش بر پایه خواندن مسیرهای منتخب کد است. تست‌ها اجرا نشده‌اند و داده‌های هاست و گوشی بررسی نشده‌اند. شواهد به نسخه ثابت پیوند دارند. این سند وضعیت اجرا را پیگیری می‌کند و جایگزین [مشخصات محصول](Yadin-Specification.md) یا [قواعد مرور](REVIEW_SELECTION_SYSTEM.md) نیست.

اولویت‌ها از P1 (صحت داده)، P2 (رفتار و پوشش آزمون) تا P3 (بهبود قابل برنامه‌ریزی) مرتب شده‌اند. ابتدا BUG-02 و BUG-03 را با هم بررسی کنید. اگر نسخه ناقص معتبر ثبت شود، بررسی مجدد کش هم ممکن است از آن عبور کند.

## ۱. اصلاحات قبلی و حدود اعتبار آن‌ها

- [x] **HIST-01 | مرحله آموزشی داده‌محور شده است.** [VocabularyPublisherService.php L179–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/src/Services/VocabularyPublisherService.php#L179-L185) مقدار ورودی، مرحله قبلی و طبقه‌بندی خودکار را به ترتیب بررسی می‌کند. [ReviewRepository.kt L144–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L144-L185) و [priorityPilot.js L24–46](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/domain/priorityPilot.js#L24-L46) از مرحله ذخیره‌شده استفاده می‌کنند. نبود مرحله می‌تواند به طبقه‌بندی محلی منجر شود. ادعای قرار گرفتن همیشگی کلمه جدید در انتهای صف دیگر مبنا ندارد. کنترل داده را در DATA-01 ببینید.
- [x] **HIST-02 | شروط تکراری اندروید تجمیع شده‌اند.** [LearningDao.kt L136–439](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/LearningDao.kt#L136-L439) شمارش و انتخاب را به LearningEligibilityQueryBuilder می‌سپارد. برابری نتیجه نهایی پس از اعمال اشتراک و امکان ساخت سؤال همچنان به آزمون نیاز دارد.
- [x] **HIST-03 | تعریف Random و اندازه پیش‌فرض اصلاح شده‌اند.** [Yadin-Specification.md L813–856](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L813-L856) برای Random کارت آموخته‌شده، مرورشده امروز و دارای موعد آینده را کنار می‌گذارد. پیش‌فرض ۲۰ کارت با [ReviewRepository.kt L78–84](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L78-L84) و [reviewEngine.js L880–902](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L880-L902) منطبق است. تناقض دیگری در BUG-06 باز است.
- [x] **HIST-04 | دو تابع قدیمی از ReviewRepository حذف شده‌اند.** resolveOppositeProgressTier و selectPrioritizedInterleavedTiers در این فایل نیستند. [ReviewRepositoryQueueTest.kt L458–530](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L458-L530) مسیر ساخت جلسه را آزمایش می‌کند. محدودیت این آزمون در BUG-05 آمده است.

## ۲. ایرادهای قابل مشاهده در کد و سند

### BUG-02 · P1 · ثبت نسخه پیش از احراز تکمیل دانلود

- [ ] باز · [sync.js L191–211](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L191-L211)
- **سناریو و اثر** — اگر پاسخ صفحه‌بندی زودتر تمام شود، مثلاً ۱۲٬۰۰۰ از ۱۳٬۴۶۵ رکورد، برنامه پیشرفت دانلود را پاک و نسخه محلی را ثبت می‌کند. فقط دو نشانگر تکمیل مشروط هستند. نشانگر روابط هم بدون این کنترل جلو می‌رود. این مسیر علت اثبات‌شده اختلاف قبلی گوشی و وب نیست.
- **اصلاح** — پیش از ثبت نسخه، کامل بودن مجموعه و تعلق صفحات به همان نسخه را بررسی کنید. نشانگرهای موفقیت را پس از اعتبارسنجی و در یک تراکنش ثبت کنید. در شکست، نسخه معتبر قبلی را حفظ و از آخرین نقطه معتبر ادامه دهید. چون داده‌ها حین دانلود نوشته می‌شوند، برای جلوگیری از نمایش مجموعه مخلوط، جایگزینی مرحله‌ای را هم بررسی کنید.
- **آزمون پذیرش** — پایان زودهنگام، قطع شبکه، تغییر نسخه وسط دانلود و راه‌اندازی مجدد نباید موفقیت کاذب ایجاد کنند. پس از دریافت کامل، نسخه و نشانگرها باید سازگار شوند. تکمیل روابط را مستقل کنترل کنید.

### BUG-03 · P1 · تعداد دریافتی با تعداد شناسه یکتا اشتباه گرفته می‌شود

- [ ] باز · [sync.js L162–207](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L162-L207)
- **سناریو و اثر** — loaded با طول هر صفحه افزایش می‌یابد. دو صفحه ۵۰۰تایی با ۱۰۰ شناسه مشترک، شمارنده ۱۰۰۰ و فقط ۹۰۰ شناسه یکتا تولید می‌کنند. وقوع واقعی تکرار روی هاست تأیید نشده است.
- **اصلاح** — همراه BUG-02، شناسه‌های معتبر و یکتای همان نسخه را پس از ذخیره و با همان تعریف شمارش سرور مقایسه کنید. شمارش کل کش ممکن است رکوردهای قدیمی را هم حساب کند. ادامه دانلود باید سابقه صفحات قبلی را حفظ کند.
- **آزمون پذیرش** — صفحه تکراری، هم‌پوشانی پس از ادامه دانلود و رکورد قدیمی اضافه نباید جای شناسه مفقود را بگیرند. مجموعه کامل بدون تکرار پذیرفته شود.

### BUG-01 · P1 · یک مرحله معتبر می‌تواند برای پذیرش کل کش کافی باشد

- [ ] باز · [sync.js L104–129](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/sync.js#L104-L129)
- **سناریو و اثر** — با نسخه محلی برابر سرور، تعداد کافی و سایر شروط برقرار، existing.some با یک رکورد معتبر هم درست است. حتی بدون نشانگر ارتقای مرحله، خروج زودهنگام می‌تواند بازخوانی را دور بزند. طبقه‌بندی محلی ممکن است نقص را پنهان کند.
- **اصلاح** — نشانگر معتبر را فقط پس از تکمیل BUG-02 و BUG-03 بنویسید. برای کش‌های قدیمی، پوشش رکوردهای عمومی مشمول را طبق قرارداد سرور بسنجید. مقادیر خالی مجاز و کلمات شخصی نباید حلقه دانلود بسازند.
- **آزمون پذیرش** — کش دارای یک مرحله معتبر و هزاران مرحله مفقود باید ترمیم شود. کش کامل در اجرای بعدی دوباره دانلود نشود. کتابخانه خالی و مرحله‌های ۰ و ۲۱ هم آزموده شوند.

### BUG-06 · P2 · نسخه Room در مشخصات قدیمی است

- [ ] باز · [Yadin-Specification.md L169–170](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L169-L170) نسخه ۱۵ را معرفی می‌کند، در حالی که [YadinDatabase.kt L51–54](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L51-L54) نسخه ۱۶ و [YadinDatabase.kt L545–553](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L545-L553) مهاجرت مربوط را نشان می‌دهد.
- **اثر و اصلاح** — توسعه‌دهنده ممکن است مهاجرت بعدی را از نسخه اشتباه طراحی کند. نسخه و توضیح ستون priorityStage را با طرح واقعی تطبیق دهید. [Yadin-Specification.md L4139–4152](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L4139-L4152) و [Yadin-Specification.md L4280–4285](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/docs/Yadin-Specification.md#L4280-L4285) را به‌عنوان سوابق تاریخی از قواعد جاری جدا نگه دارید.
- **آزمون پذیرش** — نسخه جاری سند با Room و آخرین مهاجرت منطبق باشد. اعداد تاریخی با تاریخ و محدوده اعتبار مشخص بمانند.

## ۳. ریسک‌ها و موارد نیازمند تصمیم یا آزمون

### BUG-04 · P2 · سهم مرحله بالاتر در جلسه کوچک

- [ ] نیازمند تصمیم محصول · [ReviewRepository.kt L964–980](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L964-L980) و [reviewEngine.js L728–739](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L728-L739)
- **رفتار** — در حالت تقسیم سهم، اگر هر دو گروه موجود باشند، حداقل یک کارت تمرین‌شده از مراحل بالاتر رزرو می‌شود. در ظرفیت یک، سهم بالاتر ۱۰۰٪ و در ظرفیت دو، ۵۰٪ است. این نتیجه محاسبه قطعی است. خطا بودن آن به قاعده مدنظر محصول بستگی دارد.
- **پیشنهاد** — در ظرفیت یک، اولویت را به مرحله جاری یا قبلی بدهید و در نبود آن از بالاتر پر کنید. برای جلسات تک‌کارتی مکرر خطر عقب‌افتادن مرور مراحل بالاتر را بسنجید. بدون تصمیم محصول قاعده ۷۰/۳۰ تغییر نکند.
- **آزمون پذیرش** — ظرفیت ۰، ۱، ۲، ۳، ۵ و ۲۰، آخرین سهم رایگان، نبود هر گروه و فیلتر فعال را روی هر دو نسخه مقایسه کنید. در ظرفیت ۲۰ با کاندید کافی و تقسیم فعال، نسبت ۱۴ به ۶ حفظ شود.

### BUG-05 · P2 · نبود تضمین اجرای SQL واقعی در تست بررسی‌شده

- [ ] شکاف آزمون · [ReviewRepositoryQueueTest.kt L43–65](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L43-L65) و [ReviewRepositoryQueueTest.kt L138–202](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/test/java/com/manidigit/yadin/data/repository/ReviewRepositoryQueueTest.kt#L138-L202)
- **ریسک** — Proxy و queryCandidateIds بخشی از رفتار DAO را بازسازی می‌کنند. قبولی این تست به‌تنهایی صحت اجرای SQL روی Room را اثبات نمی‌کند.
- **اصلاح و پذیرش** — تست واحد را حفظ کنید. یک تست یکپارچه با Room در حافظه و DAO واقعی اضافه کنید. برای همه انواع مرور، دو جهت، موعد امروز و فردا، کلمه شخصی، مرحله خالی و فیلترها، شناسه و شمارش را قبل از سقف جلسه مقایسه کنید. سپس محدودیت اشتراک و کمبود گزینه آزمون را جداگانه بسنجید.

### BUG-07 · P3 · هزینه طبقه‌بندی محلی

- [ ] نیازمند اندازه‌گیری · [ReviewRepository.kt L144–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L144-L185)
- **ریسک** — شناسه‌های فاقد مرحله در دسته‌های ۳۰۰تایی پردازش می‌شوند. برای ۱۳٬۴۶۵ شناسه متمایز، ۴۵ فراخوانی دسته‌ای لازم است. کندی واقعی اندازه‌گیری نشده است.
- **اصلاح و پذیرش** — ابتدا DATA-01 را بررسی کنید. در اجرای سرد و تکراری با ۰، ۳۰۰، ۱۰۰۰ و ۱۳٬۴۶۵ مرحله مفقود، تعداد کوئری، زمان و حافظه را ثبت کنید. تنها در صورت هزینه محسوس، کش وابسته به نسخه داده و طبقه‌بند را بررسی کنید. تغییر مرحله روی سرور باید کش قدیمی را بی‌اعتبار کند.

### DATA-01 · P1 · کنترل مهاجرت‌های ۰۱۸ و ۰۱۹

- [ ] بررسی نشده روی هاست · [CHANGELOG.md L7–10](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/CHANGELOG.md#L7-L10) و [VocabularyPublisherService.php L179–185](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/src/Services/VocabularyPublisherService.php#L179-L185)
- **ریسک** — اصلاح کنترل checksum مهاجرت ۰۱۸، صحت مرحله ۳۲ کلمه جداشده را اثبات نمی‌کند.
- **اقدام و پذیرش** — ابتدا فقط خواندنی، وضعیت اجرای مهاجرت‌ها، شناسه‌های خروجی ۰۱۸، مرحله معتبر ۱ تا ۲۰ برای موارد مشمول و استثناهای مجاز را بررسی کنید. همان شناسه‌ها را در خروجی کامل، تغییرات مربوط به نسخه انتشار، وب و اندروید مقایسه کنید. اختلاف‌ها را قبل از هر اصلاح داده ثبت کنید. ویرایش بدون ارسال مرحله باید مقدار تأییدشده را حفظ کند.

### ARCH-01 · P2 · اختلاف احتمالی دو موتور مرور

- [ ] پوشش مشترک · [ReviewRepository.kt L887–1004](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt#L887-L1004) و [reviewEngine.js L694–775](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/web/js/core/reviewEngine.js#L694-L775)
- **اقدام و پذیرش** — داده آزمایشی مشترک با تاریخ، جهت، پیشرفت، فیلتر، اشتراک و مرحله یکسان بسازید. تعداد، صلاحیت، سهم و ترتیب اولویت را در هر دو موتور بسنجید. در تساوی تصادفی، قواعد را مقایسه کنید. اختلاف واقعی بین دو موتور در این گزارش اثبات نشده است.

### ARCH-02 · P3 · وابستگی مهاجرت قدیمی به شناسه‌های تاریخی

- [ ] بهبود اختیاری · [YadinDatabase.kt L525–539](https://github.com/manidigit/Yadin-Server/blob/232ae597193835cdd12d821bab6ed85cc55b17fd/android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt#L525-L539)
- **ریسک و اقدام** — حذف historicalGlobalIds می‌تواند ارتقای ۱۴ به ۱۵ را مختل کند. فقط اگر انتقال فهرست به فایل داده توجیه داشت، برابری مجموعه شناسه‌ها و ارتقای مستقیم از نصب قدیمی تا نسخه جاری را با حفظ مالکیت و سوابق مرور آزمایش کنید. حذف فهرست پیش‌نیاز رفع باگ‌های جاری نیست.

## ۴. ترتیب اجرا و پیگیری

| ترتیب | موارد | شرط پایان |
|---|---|---|
| ۱ | DATA-01 و بازتولید BUG-01 تا BUG-03 | ثبت وضعیت واقعی و نمونه شکست قابل تکرار |
| ۲ | BUG-02 و BUG-03، سپس BUG-01 | دانلود ناقص معتبر نشود و ترمیم کش قابل تکرار باشد |
| ۳ | BUG-05 و ARCH-01 | اجرای تست واقعی Room و سناریوهای مشترک وب و اندروید |
| ۴ | BUG-04 | ثبت تصمیم محصول و نتیجه تست ظرفیت‌های مرزی |
| ۵ | BUG-06 | تطبیق سند با طرح جاری، مستقل از تغییر کد |
| ۶ | BUG-07 و ARCH-02 | ثبت اندازه‌گیری و تصمیم مستدل برای تغییر یا حفظ وضعیت |

در پایان هر مرحله، پیش از شروع مرحله بعد، همین سند و مستندات مرتبط را به‌روز کنید. شناسه‌ها را ثابت نگه دارید. برای بستن هر مورد، تاریخ، لینک کامیت یا گزارش بررسی، آزمون اجراشده و نتیجه را کنار همان مورد ثبت کنید. انتشار روی هاست و تأیید روی دستگاه را جدا از اصلاح کد گزارش دهید.

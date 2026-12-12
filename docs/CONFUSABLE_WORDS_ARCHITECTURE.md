# واژگان اشتباه‌برانگیز اسپانیایی برای فارسی‌زبانان

## قرارداد آموزشی

این مجموعهٔ مرجع از دو فهرست آموزشی تشکیل شده و رتبه‌بندی آماری خطاهای کاربران نیست. در هر سطر جدول، صورت‌ها با «·» از هم جدا شده‌اند. ترتیب توضیح فارسی مطابق ترتیب صورت‌هاست. خانواده‌ها برای مقایسه‌اند و همهٔ اعضای یک خانواده لزوماً هم‌ریشه یا قابل اتصال به هم نیستند.

طبق [معماری روابط](LINGUISTIC_RELATIONS_ARCHITECTURE.md) و [جدول روابط](../database/migrations/005_concept_relations_and_focus_pool.sql)، تقابل تأییدشدهٔ دو شناسهٔ مستقل با CONTRAST دوسویه ذخیره می‌شود. HOMOPHONE، PARONYM_CONTRAST و NUANCE_DISTINCTION در اینجا توصیف آموزشی‌اند. هیچ مقدار جدیدی به ENUM اضافه نمی‌شود. رابطۀ صرفی و اشتقاقی موجود محفوظ است. برای چند معنای یک شناسه، مثال بافتی لازم است و یال به خود ممنوع است.

## کشف، امتیاز و انتشار

۱. از کل فهرست منتشرشده، شناسه و متن اصلی را حفظ کنید. برای جست‌وجو، حروف کوچک، NFC، فاصلهٔ استاندارد و شکل بدون حرف تعریف را نمایه کنید. قبل از جداسازی صورت‌ها، el / la مرکب را تشخیص دهید. برای el capital و la capital کلید کامل مقدم است. صورت دارای چند شناسه، غایب یا با معنای نامشخص باید گزارش شود.

۲. نمایه‌های مستقل برای تفاوت تکیه، جابه‌جایی دو حرف مجاور، حذف یا تغییر یک حرف، و تلفظ بسازید. ñ حرف مستقل است. در کلید پایه h خاموش با حفظ ch و b/v بررسی می‌شود. ادغام ll/y مخصوص yeísmo و ادغام s با z و c پیش از e/i مخصوص seseo است. شباهت نوشتاری به‌تنهایی شاهد هم‌آوایی نیست.

۳. امتیازها برای صف بازبینی‌اند و احتمال اندازه‌گیری‌شده نیستند. جفت تأییدشده ۹۵، اختلاف آکسان ۹۰، جابه‌جایی ۸۸، شباهت آوایی ۸۵، وابسته به لهجه ۷۵ و ویرایش یک حرف ۶۰. در هم‌پوشانی بیشترین امتیاز حفظ شود. تساوی با مرحلهٔ پایین‌تر و سپس شناسه شکسته شود. فقط جفت‌های صریح جدول‌های مرجع با تطبیق یکتا و بازبینی منتشر شوند. گروه‌های چندتایی، موارد گویشی، ترجمه‌های مشترک و کشف خودکار صرفاً نامزدند. جفت مرتب‌شدهٔ شناسه‌ها کلید جلوگیری از تکرار است. وجود مترادف، متضاد، تقابل دستی یا حذف قبلی در هر جهت مانع درج خودکار است.

۴. در مرور فلش‌کارت، کارت مرتبط تنها از مخزن مجاز و در محدودهٔ تحمل دو مرحله انتخاب می‌شود. ترتیب موعدها، جهت معکوس، سقف اشتراک و تاریخ آینده تغییر نمی‌کنند. در آزمون، شباهت تنها معیار پیشنهاد گزینه است. گزینهٔ مترادف، ترجمهٔ مشترک، پاسخ دوم معتبر یا هم‌آوای تشخیص‌ناپذیر در سؤال صرفاً شنیداری رد شود. برای por/para و ser/estar جملهٔ دارای بافت لازم است. ارائهٔ گزینه به معنی تمرین آن نیست. این سند مجوز تغییر موتور آزمون نیست.

۵. پس از هر انتشار واژه، تطبیق و گزارش نامزدها دوباره ساخته شود. کنترل پذیرش شامل حفظ ñ، جدایی هم‌نویسه از هم‌آوا، تکرارپذیری، نبود خودارجاعی، نبود تکرار معکوس، حفاظت از دادهٔ شخصی و بررسی موارد حل‌نشده است. تعداد شناسایی‌شده، مبهم و منتشرشده جداگانه گزارش شوند. برای برآورد دقت، نمونهٔ بازبینی‌شدهٔ مستقل از مثال‌های مرجع لازم است.

## ۱. تله‌های دیداری و املایی

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| preciso · precio | دقیق یا لازم (precisa مؤنث) · قیمت |
| cuarto · cuatro | اتاق یا چهارم · چهار |
| miedo · medio | ترس · نیم یا وسیله (media مؤنث) |
| forma · firma | شکل · امضا یا شرکت |
| ahora · ahorra | اکنون · پس‌انداز می‌کند |
| hombre · hombro | مرد · شانه |
| hombre · hambre | مرد · گرسنگی |
| pared · padre | دیوار · پدر |
| piel · pie | پوست · پا از مچ به پایین |
| nube · nueve | ابر · نه |
| pueblo · prueba | روستا یا مردم · امتحان یا مدرک |
| cielo · celo | آسمان · غیرت، اشتیاق یا چسب نواری |
| casa · cosa | خانه · چیز |
| cama · caja | تخت · جعبه |
| calle · llave | خیابان · کلید |
| mesa · misa | میز · مراسم عشای ربانی |
| peso · piso | وزن · طبقه یا آپارتمان |
| piso · paso | طبقه · قدم |
| pelo · palo | مو · چوب |
| pelo · pero | مو · اما |
| mano · mono | دست · میمون |
| mapa · masa | نقشه · خمیر یا توده |
| boca · bota | دهان · چکمه |
| copa · capa | جام · لایه |
| cama · cara | تخت · صورت |
| cara · carta | صورت · نامه یا منو |
| carta · corta | نامه · کوتاه یا می‌بُرد |
| puerta · huerta | در · باغ سبزیجات |
| baño · daño | حمام · آسیب |
| sueño · dueño | خواب · صاحب |
| brazo · abrazo | بازو · آغوش |
| silla · sello | صندلی · تمبر |
| huevo · hueco | تخم‌مرغ · فضای خالی |
| fuego · juego | آتش · بازی |
| hoja · ojo | برگ · چشم |
| viaje · traje | سفر · کت‌وشلوار |
| leche · lecho | شیر · بستر |
| calor · color | گرما · رنگ |
| dolor · olor | درد · بو |
| fruta · ruta | میوه · مسیر |
| parte · arte | بخش · هنر |
| suerte · muerte | شانس · مرگ |
| guerra · tierra | جنگ · زمین |
| gente · gerente | مردم · مدیر |
| lento · viento | آهسته · باد |
| precio · premio | قیمت · جایزه |
| marzo · marco | مارس · قاب |
| piedra · pierna | سنگ · پا |
| espalda · espada | پشت · شمشیر |
| bolsillo · bolígrafo | جیب · خودکار |
| cocina · oficina | آشپزخانه · اداره |
| ventana · ventaja | پنجره · مزیت |

## ۲. تمایزهای آوایی و حرفی

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| pero · perro | اما · سگ |
| caro · carro | گران · گاری یا خودرو |
| cero · cerro | صفر · تپه |
| coro · corro | گروه کر · می‌دوم |
| consejo · conejo | توصیه یا شورا · خرگوش |
| pescado · pecado | ماهی صیدشده · گناه |
| sonar · soñar | صدا دادن · خواب دیدن |
| año · ano | سال · مقعد |

## ۳. افعال نزدیک

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| surgir · sugerir | پدید آمدن · پیشنهاد دادن |
| sugerir · dirigir | پیشنهاد دادن · هدایت کردن |
| llevar · llegar | بردن یا پوشیدن · رسیدن |
| llorar · llover | گریه کردن · باریدن |
| esperar · expirar | منتظر ماندن یا امید داشتن · منقضی شدن |
| contar · cantar | شمردن یا تعریف کردن · آواز خواندن |
| probar · aprobar | امتحان کردن · تأیید کردن یا قبول شدن |
| deber · beber | باید یا بدهکار بودن · نوشیدن |
| morir · morder | مردن · گاز گرفتن |
| sentir · sentar | حس کردن · نشاندن (sentarse یعنی نشستن) |
| pedir · perder | درخواست کردن · گم کردن |
| poder · poner | توانستن · گذاشتن |
| poner · pasar | گذاشتن · گذشتن |
| venir · vivir | آمدن · زندگی کردن |
| volver · volar | برگشتن · پرواز کردن |
| traer · tratar | آوردن · رفتار یا تلاش کردن |
| querer · creer | خواستن · باور کردن |
| creer · crear | باور کردن · آفریدن |
| comprar · comparar | خریدن · مقایسه کردن |
| comprar · cobrar | خریدن · پول گرفتن |
| pagar · pegar | پرداختن · چسباندن یا زدن |
| sacar · secar | بیرون آوردن · خشک کردن |
| dejar · alejar | رها کردن · دور کردن |
| tomar · tocar | گرفتن · لمس کردن |
| cambiar · caminar | عوض کردن · راه رفتن |
| llamar · llegar | صدا زدن · رسیدن |
| buscar · bajar | جست‌وجو · پایین رفتن |
| subir · saber | بالا رفتن · دانستن |
| comer · correr | خوردن · دویدن |
| coger · recoger | گرفتن · جمع کردن |
| vender · vencer | فروختن · شکست دادن |
| ganar · gastar | کسب کردن · خرج کردن |
| abrir · cubrir | باز کردن · پوشاندن |
| cerrar · serrar | بستن · اره کردن |
| quedar · quitar | ماندن · برداشتن |
| evitar · invitar | اجتناب · دعوت |
| aceptar · acertar | پذیرفتن · درست حدس زدن |
| aprender · prender | یاد گرفتن · روشن کردن |
| entender · atender | فهمیدن · رسیدگی |
| encender · entender | روشن کردن · فهمیدن |
| apagar · pagar | خاموش کردن · پرداخت |
| aparecer · parecer | ظاهر شدن · به نظر رسیدن |
| desaparecer · despedir | ناپدید شدن · اخراج یا بدرقه |
| permitir · prometer | اجازه دادن · قول دادن |
| ocupar · preocupar | اشغال کردن · نگران کردن |
| recordar · acordar | به یاد آوردن · توافق |
| realizar · revisar | انجام دادن · بررسی |
| encontrar · enfrentar | یافتن · مواجه شدن |
| intentar · imitar | تلاش · تقلید |
| explicar · explorar | توضیح · کاوش |
| elegir · exigir | انتخاب · مطالبه |
| recibir · escribir | دریافت · نوشتن |
| aparecer · apreciar | ظاهر شدن · ارزش قائل شدن |
| olvidar · obligar | فراموش کردن · مجبور کردن |
| arreglar · regalar | تعمیر کردن · هدیه دادن |
| enseñar · señalar | آموزش دادن · اشاره کردن |
| conducir · conocer | رانندگی · شناخت |
| despedirse · despertarse | خداحافظی · بیدار شدن |

## ۴. پایان واژه و جنس دستوری

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| el puerto · la puerta | بندر · در |
| el libro · libre | کتاب · آزاد |
| el cuento · la cuenta | داستان · حساب |
| el suelo · la suela | کف زمین · زیرهٔ کفش |
| el punto · la punta | نقطه · نوک |
| el bolso · la bolsa | کیف دستی · کیسه |
| el barco · la barca | کشتی · قایق کوچک |
| el manzano · la manzana | درخت سیب · سیب یا بلوک شهری |
| el capital · la capital | سرمایه · پایتخت |
| el cura · la cura | کشیش · درمان |
| el cometa · la cometa | دنباله‌دار · بادبادک |
| el cólera · la cólera | وبا · خشم |
| el frente · la frente | جبهه · پیشانی |
| el orden · la orden | نظم · دستور |
| el pendiente · la pendiente | گوشواره · شیب |
| el guía · la guía | راهنمای مرد · کتاب راهنما یا راهنمای زن |
| el corte · la corte | برش · دربار |
| el editorial · la editorial | سرمقاله · انتشارات |
| el radio · la radio | شعاع · رادیو |
| el parte · la parte | گزارش رسمی · بخش |
| el policía · la policía | مأمور مرد · نیروی پلیس یا مأمور زن |
| el margen · la margen | حاشیه · کرانه (برای کرانه هر دو جنس ممکن است) |
| el banco · la banca | بانک یا نیمکت · نظام بانکی |
| el modo · la moda | روش · مد |
| el río · la ría | رودخانه · خور دریایی |
| el plato · la plata | بشقاب · نقره |
| el ramo · la rama | دسته‌گل · شاخه |
| el vaso · la base | لیوان · پایه، فقط شباهت آوایی نسبی |

## ۵. هم‌آواها

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| hola · ola | سلام · موج |
| hora · ora | ساعت · دعا می‌کند |
| hecho · echo | واقعیت یا انجام‌شده · می‌اندازم |
| haber · a ver | فعل کمکی · ببینیم |
| habría · abría | وجود می‌داشت · باز می‌کرد |
| hasta · asta | تا · شاخ یا میله |
| honda · onda | عمیق یا فلاخن · موج |
| bello · vello | زیبا · موی بدن |
| votar · botar | رأی دادن · پرتاب کردن |
| tuvo · tubo | داشت · لوله |
| vaca · baca | گاو · باربند |
| bienes · vienes | دارایی‌ها · می‌آیی |
| vasto · basto | وسیع · زمخت |
| barón · varón | لقب اشرافی · مرد |
| grabar · gravar | ضبط کردن · مالیات وضع کردن |
| revelar · rebelar | آشکار کردن · شوراندن |
| sabia · savia | زن دانا · شیرهٔ گیاه |
| hierba · hierva | علف · بجوشد |
| deshecho · desecho | ازهم‌پاشیده · دورریز |
| huso · uso | دوک یا منطقهٔ زمانی · استفاده |

## ۶. وابسته به لهجه و بافت

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| casar · cazar | ازدواج کردن · شکار کردن |
| coser · cocer | دوختن · پختن |
| vaso · bazo | لیوان · طحال |
| vez · ves | دفعه · می‌بینی |
| siento · ciento | احساس می‌کنم · صد در ترکیب عددی |
| casa · caza | خانه · شکار |
| vaya · valla | برود یا عجب · حصار |
| calló · cayó | ساکت شد · افتاد |
| pollo · poyo | مرغ · سکوی سنگی |
| haya · halla | صورت haber یا راش · پیدا می‌کند |
| rayar · rallar | خط انداختن · رنده کردن |
| arroyo · arrollo | جویبار · زیر می‌گیرم |

## ۷. آکسان، نقش و زمان

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| el · él | حرف تعریف · او |
| tu · tú | ملکی · تو |
| mi · mí | ملکی · من پس از حرف اضافه |
| si · sí | اگر · بله |
| te · té | ضمیر · چای |
| de · dé | از · بدهد |
| se · sé | ضمیر · می‌دانم یا باش |
| mas · más | اما · بیشتر |
| aun · aún | حتی · هنوز |
| que · qué | که · چه |
| como · cómo | مانند یا می‌خورم · چگونه |
| cuando · cuándo | وقتی · چه زمانی |
| donde · dónde | جایی که · کجا |
| quien · quién | کسی که · چه کسی |
| cual · cuál | موصولی · کدام |
| cuanto · cuánto | هرقدر · چقدر |
| esta · está | این · هست |
| estas · estás | این‌ها مؤنث · هستی |
| este · esté | این · باشد |
| papa · papá | سیب‌زمینی یا پاپ · بابا |
| mama · mamá | پستان یا شیر می‌مکد · مادر |
| hablo · habló | صحبت می‌کنم · صحبت کرد |
| compro · compró | می‌خرم · خرید |
| trabajo · trabajó | کار می‌کنم · کار کرد |
| paso · pasó | عبور می‌کنم · عبور کرد یا اتفاق افتاد |
| llego · llegó | می‌رسم · رسید |
| tomo · tomó | می‌گیرم · گرفت |
| pago · pagó | می‌پردازم · پرداخت |
| cambio · cambió | تغییر می‌دهم · تغییر داد |
| canto · cantó | آواز می‌خوانم · خواند |
| miro · miró | نگاه می‌کنم · نگاه کرد |
| cocino · cocinó | آشپزی می‌کنم · آشپزی کرد |
| término · termino · terminó | پایان · تمام می‌کنم · تمام کرد |
| práctico · practico · practicó | کاربردی · تمرین می‌کنم · تمرین کرد |
| público · publico · publicó | عمومی · منتشر می‌کنم · منتشر کرد |
| médico · medico · medicó | پزشک · دارو می‌دهم · دارو داد |
| número · numero · numeró | عدد · شماره می‌گذارم · شماره گذاشت |
| ánimo · animo · animó | روحیه · تشویق می‌کنم · تشویق کرد |
| círculo · circulo · circuló | دایره · در حرکت هستم · حرکت کرد |
| hábito · habito · habitó | عادت · سکونت دارم · سکونت داشت |
| cálculo · calculo · calculó | محاسبه · حساب می‌کنم · حساب کرد |

## ۸. تمایز کاربردی برای فارسی‌زبانان

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| ser · estar | هویت یا توصیف · وضعیت یا مکان اشخاص و اشیا |
| saber · conocer | دانستن یا بلد بودن · آشنایی |
| ver · mirar | دیدن · نگاه کردن |
| oír · escuchar | شنیدن · گوش دادن |
| pedir · preguntar | درخواست کردن · سؤال پرسیدن |
| traer · llevar | آوردن · بردن |
| ir · venir | رفتن · آمدن |
| volver · devolver | برگشتن · پس دادن |
| quedar · quedarse | قرار گذاشتن · ماندن |
| hacer · hacerse | انجام دادن · شدن |
| poner · ponerse | گذاشتن · پوشیدن یا تغییر حالت |
| conocer · encontrarse | آشنا شدن · دیدار یا برخورد |
| esperar · aguardar | امید داشتن یا انتظار · منتظر ماندن |
| aprender · estudiar | یادگیری · مطالعه |
| enseñar · mostrar | آموزش یا نشان دادن · نمایش |
| ganar · cobrar | کسب درآمد · دریافت پول |
| pagar · cobrar | پرداخت · دریافت |
| gastar · costar | خرج کردن · قیمت داشتن |
| alquilar · prestar | اجاره کردن یا دادن · قرض دادن |
| prestar · pedir prestado | قرض دادن · قرض گرفتن |
| buscar · encontrar | جست‌وجو · یافتن |
| recordar · acordarse de | به یاد آوردن با مفعول مستقیم · ساختار ضمیری |
| acabar · terminar | تمام کردن با کاربردهای هم‌پوشان، acabar de برای تازگی عمل |
| tardar · durar | زمان لازم برای انجام · مدت استمرار |
| faltar · perder | کم بودن یا غیبت · از دست دادن |
| querer · amar | خواستن یا دوست داشتن · عشق ورزیدن |
| gustar · querer | خوش آمدن · خواستن یا دوست داشتن |
| necesitar · hacer falta | نیاز داشتن · لازم بودن |
| quedar · caber | اندازه بودن · جا شدن |
| subir · aumentar | بالا رفتن · افزایش |
| bajar · reducir | پایین آمدن · کاهش دادن |
| entrar · meter | وارد شدن · داخل گذاشتن |
| salir · sacar | خارج شدن · بیرون آوردن |
| caer · tirar | افتادن · انداختن |
| romper · romperse | شکستن چیزی · شکسته شدن |
| despertar · despertarse | بیدار کردن · بیدار شدن |
| dormir · dormirse | خوابیدن · به خواب رفتن |

## ۹. دستور و گفتار پیوسته

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| por · para | علت یا مسیر · هدف یا مقصد |
| a · en | به · در |
| de · desde | از · از مبدأ |
| hasta · hacia | تا · به سمت |
| entre · dentro de | میان · داخل |
| sobre · encima de | روی یا درباره · بالای |
| bajo · debajo de | زیر با ساختارهای متفاوت |
| antes · antes de | قبل · قبل از |
| después · después de | بعد · بعد از |
| mientras · durante | در حالی که · در طول |
| muy · mucho | خیلی · زیاد |
| tan · tanto | تا این حد · این مقدار |
| también · tampoco | همچنین · همچنین نه |
| ya · todavía | دیگر یا اکنون · هنوز |
| aunque · sin embargo | اگرچه · با این حال |
| entonces · así que | آن وقت یا پس · بنابراین |
| porque · por qué · porqué · por que | چون · چرا · دلیل · ترکیب por و que |
| sino · si no | بلکه · اگر نه |
| a veces · cada vez | گاهی · هر بار |
| otra vez · de nuevo | یک بار دیگر · مجدداً |
| va a ser · va a hacer | قرار است باشد · قرار است انجام دهد |
| me voy · voy | از اینجا می‌روم · می‌روم |
| me quedo · quedo | می‌مانم · قرار می‌گذارم |
| se cayó · se calló | افتاد · ساکت شد |
| para mí · para mi | برای من · برای ... من |
| de más · demás | اضافه · بقیه |
| a parte · aparte | به بخشی · جداگانه |
| también · tan bien | همچنین · آن‌قدر خوب |
| tampoco · tan poco | همچنین نه · این‌قدر کم |
| a bordo · abordo | سوار بر وسیله · به موضوعی می‌پردازم |
| sin fin · sinfín | بی‌پایان · انبوه |
| con que · con qué | با آنچه · با چه چیزی |
| adonde · a dónde | به جایی که · به کجا |

## ۱۰. صرف و هم‌نویسی

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| soy · estoy | هستم در دو ساختار |
| era · estaba | بود با دو کاربرد |
| iba · había | می‌رفتم · وجود داشت |
| hago · hay | انجام می‌دهم · وجود دارد |
| tengo · vengo | دارم · می‌آیم |
| pongo · salgo | می‌گذارم · بیرون می‌روم |
| quiero · puedo | می‌خواهم · می‌توانم |
| sé · soy | می‌دانم · هستم |
| supe · pude | فهمیدم · توانستم |
| tuve · tuve que | داشتم · مجبور شدم |
| vine · vi | آمدم · دیدم |
| vio · dio | دید · داد |
| dijo · dejó | گفت · رها کرد |
| trajo · trabajó | آورد · کار کرد |
| quiso · hizo | خواست · انجام داد |
| hubo · tuvo | وجود داشت · داشت |
| ha · a | فعل کمکی · به |
| he · eh | فعل کمکی · حرف ندا |
| has · haz | فعل کمکی · انجام بده |

برای vino (شراب یا آمد)، fui و fue (گذشتهٔ ser یا ir)، hice (انجام دادم یا ساختم)، suelo (کف یا معمولاً انجام می‌دهم)، banco (بانک یا نیمکت) و lo siento (متأسفم یا آن را حس می‌کنم) مثال جداگانه لازم است. solo هم صفت «تنها» و هم قید «فقط» است. sólo را در بافت رفع ابهام و solamente را برای معنای قیدی معرفی کنید. در echo de menos، فعل از echar است. has hecho درست است و has echo در این معنا غلط املایی است. también no معادل عمومی tampoco نیست. la colmilla به‌عنوان جفت استاندارد el colmillo (دندان نیش) تأیید نشده است.

## ۱۱. خانواده‌های دیداری و پیشوندها

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| precio · preciso · precioso · premio · previo · preferir | قیمت · دقیق · زیبا · جایزه · قبلی · ترجیح دادن |
| pero · perro · pelo · peso · pecho · peor | اما · سگ · مو · وزن · سینه · بدتر |
| caro · carro · cara · carta · carne · carga · cargo | گران · گاری · صورت · نامه · گوشت · بار · سِمت |
| puerta · puerto · puente · fuente · fuerte · suerte · muerte | در · بندر · پل · منبع · قوی · شانس · مرگ |
| tiempo · tipo · templo · temprano · temporada · temperatura | زمان · نوع · معبد · زود · فصل · دما |
| hambre · hombre · hombro · nombre · sombra · alfombra | گرسنگی · مرد · شانه · نام · سایه · فرش |
| cuento · cuenta · cuánto · cuando · cuarto · cuatro · cuerpo · cuero | داستان · حساب · چقدر · وقتی · اتاق · چهار · بدن · چرم |
| suelo · sueño · sueldo · dueño · suelto | کف · خواب · حقوق · صاحب · رها |
| trato · trapo · tramo · trago · traje · trabajo · tráfico | رفتار · دستمال · قطعهٔ مسیر · جرعه · کت‌وشلوار · کار · ترافیک |
| seguro · seguir · seguido · segundo · seguridad · conseguir | مطمئن · ادامه دادن · پیوسته · دوم · امنیت · کسب کردن |
| poner · ponerse · proponer · suponer · disponer · componer · imponer · oponer · exponer · reponer · posponer | گذاشتن · پوشیدن · پیشنهاد · فرض · ترتیب دادن · تشکیل · تحمیل · مقابل گذاشتن · ارائه · جایگزینی · تعویق |
| tener · mantener · obtener · detener · contener · retener · sostener · entretener · abstenerse | داشتن · حفظ · کسب · توقف · دربرداشتن · نگه داشتن · حمایت · سرگرم کردن · خودداری |
| venir · prevenir · intervenir · convenir · provenir · sobrevenir | آمدن · پیشگیری · مداخله · مناسب بودن · ناشی شدن · ناگهان رخ دادن |
| hacer · deshacer · rehacer · satisfacer · hacerse · deshacerse de | انجام · بازکردن · دوباره ساختن · راضی کردن · شدن · خلاص شدن از |
| llevar · llevarse · levantar · levantarse · llegar · llenar | بردن · با خود بردن · بلند کردن · برخاستن · رسیدن · پر کردن |

pertenecer (تعلق داشتن) و conseguir (به دست آوردن) تنها برای مقایسهٔ دیداری با گروه‌های tener و venir مطرح‌اند.

## ۱۲. مکالمه در اسپانیا

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| billete · entrada · ticket · tique | بلیت سفر · بلیت ورود · رسید یا بلیت با دو نگارش |
| cuenta · factura · recibo | صورت‌حساب · فاکتور · رسید |
| precio · coste · valor | قیمت · هزینه · ارزش |
| dinero · efectivo · cambio | پول · نقد · باقی پول |
| tarjeta · cartera | کارت · کیف پول |
| cita · reunión · visita | قرار · جلسه · دیدار |
| dirección · domicilio · sentido | نشانی یا جهت · محل سکونت · جهت حرکت |
| calle · carretera · camino | خیابان · جاده · راه |
| coche · vehículo · moto | خودرو · وسیلهٔ نقلیه · موتور |
| piso · planta · suelo | آپارتمان · طبقه · کف |
| alquiler · arrendamiento | اجاره در کاربرد روزمره و رسمی |
| dueño · propietario · casero | صاحب · مالک · صاحب‌خانه |
| habitación · cuarto · salón | اتاق · اتاق · پذیرایی |
| aseo · baño · ducha | سرویس بهداشتی · حمام · دوش |
| colegio · escuela · instituto | مدرسه · مدرسه · دبیرستان |
| médico · médico de cabecera · especialista | پزشک · پزشک خانواده · متخصص |
| farmacia · droguería | داروخانه · فروشگاه شوینده و لوازم بهداشت |
| oficina · despacho | اداره · دفتر کار |
| trabajo · empleo · puesto | کار · اشتغال · موقعیت شغلی |
| paro · salario · sueldo | بیکاری یا مقرری · دستمزد · حقوق |
| desayuno · almuerzo · comida · cena | صبحانه · میان‌وعده یا ناهار بسته به منطقه · غذا یا ناهار · شام |
| pescado · pez | ماهی صیدشده · ماهی به‌عنوان جانور |
| carne · carnet · carné | گوشت · کارت یا گواهینامه با دو نگارش |
| tienda · mercado · supermercado | مغازه · بازار · سوپرمارکت |

## ۱۳. انتقال معنایی از زبان دیگر

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| embarazada · avergonzada | باردار · خجالت‌زده |
| embargar · embarcar | توقیف اموال · سوار شدن به وسیلهٔ سفر |
| constipado · estreñido | سرماخورده در اسپانیا · دچار یبوست |
| éxito · salida | موفقیت · خروج |
| sopa · jabón | سوپ · صابون |
| ropa · cuerda | لباس · طناب |
| carpeta · alfombra | پوشه · فرش |
| librería · biblioteca | کتاب‌فروشی · کتابخانه |
| actual · real · verdadero | کنونی · واقعی · حقیقی |
| sensible · sensato | حساس · عاقل |
| atender · asistir · ayudar | رسیدگی · حضور یا یاری · کمک |
| recordar · grabar | به یاد آوردن · ضبط کردن |
| soportar · apoyar | تحمل · حمایت |
| delito · deleite | جرم · لذت |

در فارسی و انگلیسی منشأ خطا را جدا ثبت کنید. همهٔ نمونه‌ها دوست دروغین قطعی نیستند. برخی فقط دامنهٔ معنایی متفاوت دارند. نمونهٔ فارسی، fábrica به معنی کارخانه در برابر «فابریک» و furgón به معنی ون باری در برابر «فرغون» است. نمونهٔ انگلیسی، exit در برابر éxito و taller انگلیسی در برابر taller اسپانیایی به معنی کارگاه است.

| صورت‌های اسپانیایی | راهنمای فارسی |
|---|---|
| bomba · saco · vaso · banda · marca | پمپ یا بمب · گونی یا کت منطقه‌ای · لیوان · گروه یا نوار · برند یا اثر |
| dieta · motor · local · arena · copa | رژیم یا فوق‌العادهٔ مأموریت · موتور · محل کسب یا محلی · ماسه · جام |
| fútbol · disco · plato · pasta · gas · gimnasio | فوتبال · صفحه یا دیسک · بشقاب یا غذا · خمیر، پاستا یا پول در محاوره · گاز · باشگاه ورزشی |

## اجرای نسخهٔ ۱۳۵

فرمان `python3 scripts/confusables.py audit` گزارش‌های بازتولیدپذیر را خارج از مسیر مهاجرت تولید می‌کند. در فهرست ۱۳٬۴۵۹ شناسه، [۴٬۰۲۸ نامزد الگوریتمی](learning-priority/confusable-candidates.csv) و [۳۶۴ ردیف مرجع](learning-priority/confusable-reference.csv) بررسی شدند. این دو مجموعه هم‌پوشانی دارند. در رتبه‌بندی نامزدها، تساوی مرحله با صورت الفبایی شکسته شده است.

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

## انتشار نسخهٔ ۱۳۷

[گزارش مرحله‌ای و صف‌های بازبینی](review136/README.md) نتایج ممیزی نسخهٔ ۱۳۶ و انتشار مهاجرت ۰۱۰ را ثبت می‌کند. اکنون هر ۱۳۱ جفت مرجع از نوع CONTRAST هستند. ۳۳ جفت تازه نیز درج شدند. آمار نسخهٔ ۱۳۵ در بالا سابقهٔ تاریخی است.

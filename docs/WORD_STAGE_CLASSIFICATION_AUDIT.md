# ممیزی طبقه‌بندی واژگان یادین در ۲۰ مرحله

تاریخ ۲۰۲۶-۱۲-۱۲ · نسخهٔ واژگان ۱۳۵ · [مبنای بررسی 3369781b](https://github.com/manidigit/Yadin-Server/tree/3369781b80636fe4c6377c67c69632279a7727f8)

**قواعد اصلاح شدند.** آزمون‌های tests/test_classification.py ترتیب حذف حرف تعریف، سقف عبارت کوتاه و بارگذاری ۵۱۲ شناسهٔ مستقل از خروجی را کنترل می‌کنند. بخش‌های بعد شرح خطای پیش از اصلاح‌اند. این گزارش خطای تولید فهرست را ثبت می‌کند. هیچ اصلاحی روی داده یا برنامه اعمال نشده است.

## نمونهٔ گزارش‌شده

در مرور روزانه، کارت دوم از ۳۰ کارت عبارت `el / la alguacil` را با برچسب «خیلی سخت» نشان داد. [ردیف ۲۷۰ فهرست](learning-priority/priority-matches-20-stages.csv#L270) با شناسهٔ `97584a76-8443-5ad6-8853-3ba87477e6c8`، نوع WORD و دستهٔ «کار و شغل» در مرحلهٔ ۱ قرار دارد. همین شناسه در مرحلهٔ اول [وب](../web/js/domain/priorityPilot.js#L4) و [اندروید](../android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PriorityPilot.kt#L9) آمده است. بنابراین حتی انتخاب درست از مرحلهٔ اول می‌تواند این کارت را وارد جلسه کند. بدون وضعیت حساب و صف همان جلسه علت دقیق جایگاه دوم مشخص نیست.

## مسیر خطا در تولید فهرست

۱. [پاک‌سازی و تفکیک](../scripts/classify_20_stages.py#L42-L58) برای کل عبارت، حرف تعریف دوتایی را درست حذف می‌کند و به `alguacil` می‌رسد. اما [خط ۷۸۳](../scripts/classify_20_stages.py#L780-L788) برای ساختن گزینهٔ دیگر ابتدا متن اصلی را از / جدا می‌کند. بخش اول `el` است. حذف حرف تعریف به فاصلهٔ بعد از آن نیاز دارد، پس این بخش دست‌نخورده می‌ماند.

۲. [حلقهٔ تطبیق](../scripts/classify_20_stages.py#L804-L821) به‌ترتیب متن کامل، اسم بدون حرف تعریف و بخش اول را می‌آزماید. دو مورد اول تطبیق ندارند. [el در فهرست پایه](../scripts/classify_20_stages.py#L87) است و تابع فوراً ۱ برمی‌گرداند.

۳. در نتیجه [قاعدهٔ واژگان خیلی سخت](../scripts/classify_20_stages.py#L873-L878) اجرا نمی‌شود. برای این اسم با دسته و دشواری فعلی، انتظار آزمون پس از رفع خطا مرحلهٔ ۱۸ است. این عدد برای همهٔ اسم‌ها یا همهٔ موارد خیلی سخت تجویز نمی‌شود.

## دامنهٔ بررسی

[خروجی CSV](learning-priority/priority-matches-20-stages.csv) شامل ۱۳٬۴۵۹ شناسهٔ یکتا بود. ترتیب تمام شناسه‌ها در هر دو فایل برنامه با CSV یکسان بود. برای تکرار شمارش، ستون spanish_text را پس از خواندن استاندارد CSV با الگوی زیر، بدون حساسیت به بزرگی حروف بررسی و بر اساس stage گروه‌بندی کنید. ستون دشواری از default_difficulty می‌آید و مستقل از سابقهٔ شخصی است.

```regex
^(el\s*/\s*la|la\s*/\s*el|los\s*/\s*las|las\s*/\s*los|un\s*/\s*una)\s+
```

| مرحله | کل مدخل | مطابق الگو | کل VERY_HARD | اشتراک دو ستون قبل |
|---:|---:|---:|---:|---:|
| 1 | 332 | 79 | 3 | 3 |
| 2 | 419 | 0 | 0 | 0 |
| 3 | 327 | 1 | 1 | 0 |
| 4 | 1005 | 1 | 0 | 0 |
| 5 | 710 | 2 | 0 | 0 |
| 6 | 1213 | 0 | 0 | 0 |
| 7 | 406 | 2 | 2 | 0 |
| 8 | 354 | 0 | 3 | 0 |
| 9 | 84 | 0 | 2 | 0 |
| 10 | 1175 | 0 | 3 | 0 |
| 11 | 2230 | 0 | 4 | 0 |
| 12 | 876 | 0 | 3 | 0 |
| 13 | 1003 | 0 | 1 | 0 |
| 14 | 1790 | 0 | 6 | 0 |
| 15 | 410 | 0 | 78 | 0 |
| 16 | 118 | 0 | 2 | 0 |
| 17 | 274 | 0 | 206 | 0 |
| 18 | 325 | 0 | 280 | 0 |
| 19 | 69 | 0 | 9 | 0 |
| 20 | 339 | 0 | 190 | 0 |

از ۸۵ تطبیق، ۷۹ مورد در مرحلهٔ اول‌اند (۲۳٫۸٪ از ۳۳۲ مدخل). هر سه مدخل خیلی سخت این مرحله یعنی `el / la imbécil`، `el / la fiscal` و `el / la alguacil` در این گروه قرار دارند. تطبیق الگو به‌تنهایی خطا را اثبات نمی‌کند. مثلاً اگر خود اسم زودتر تطبیق داشته باشد، تابع اصلاً به گزینهٔ el نمی‌رسد. شش نمونهٔ خارج از مرحلهٔ اول برای کنترل رگرسیون عبارت‌اند از paciente (۳)، cliente (۴)، estudiante و periodista (۵)، turista و guía (۷). صفر در جدول فقط نبود این الگو را نشان می‌دهد.

## دو ریسک مستقل در قواعد دیگر

- [خواندن اولویت‌های دستی](../scripts/classify_20_stages.py#L990-L1005) برای شناسه‌های جداگانه داخل کوتیشن طراحی شده است. فایل فعلی چندین شناسه را با ویرگول در یک رشته نگه می‌دارد. تطبیق داخلی آن رشته را نمی‌پذیرد. در مقایسه بر اساس شناسه، مرحلهٔ ۱۵۷ مدخل از [۵۱۲ مورد اولیه](learning-priority/priority-matches-512.csv) متفاوت است. این اختلاف‌ها لزوماً خطا نیستند. [قاعدهٔ حفظ مرحله](../scripts/classify_20_stages.py#L823-L827) هم مشروط است. پیشنهاد می‌شود مرجع دستی مستقیماً از CSV خوانده شود و دلیل تغییر هر مرحله ثبت شود.
- [عبارت‌های کوتاه روزمره](../scripts/classify_20_stages.py#L922-L925) ممکن است پیش از اعمال [سقف دشواری](../scripts/classify_20_stages.py#L980-L985) مستقیماً مرحلهٔ ۶ بگیرند. آزمون پیشنهادی برای عبارت ساختگی `añadir agua plutonio` با دشواری MEDIUM و مرحلهٔ فرضی ۲۰ برای plutonio باید بررسی کند که عبارت زودتر از ۲۰ معرفی نشود، مگر با استثنای صریح در [نقشهٔ راه](20_STAGE_SPANISH_LEARNING_ROADMAP.md).

## اصلاح پیشنهادی و معیار پذیرش

1. متن کامل را برای تطبیق صریح نگه دارید. پیش از استخراج اولین صورت جایگزین، حرف تعریف مرکب را از ابتدای عبارت حذف کنید. حرف تعریف جداشده نباید به‌تنهایی مرحلهٔ اسم را تعیین کند. متن نمایشی و شناسه ثابت بمانند.
2. برای `alguacil`، `el alguacil`، `El/La alguacil` و `el / la alguacil` با مشخصات یکسان، خروجی یکسان ۱۸ را بررسی کنید. `el` مستقل، `él / ella` و `un / una` باید در مرحلهٔ ۱ باقی بمانند. شش نمونهٔ کنترل بالا و سه مورد خیلی سخت را جداگانه آزمایش کنید.
3. روی ورودی ثابت نسخهٔ ۱۳۵، خروجی قبل و بعد را به تفکیک شناسه، مرحلهٔ قدیم و جدید و قاعدهٔ مؤثر مقایسه کنید. ورودی زندهٔ مورد نیاز اسکریپت در مسیر محلی /tmp/yadin_live_rev135.json است. این ممیزی از خروجی منتشرشده استفاده کرده است. تغییر دسته‌جمعی ۷۹ مورد بدون بررسی مجاز نیست.
4. برای هر شناسه دقیقاً یک مرحله از ۱ تا ۲۰ و تطابق نگاشت شناسه به مرحله در CSV، وب و اندروید را بررسی کنید. در آزمون انتخاب خودکار با مخزن محدود به مرحلهٔ اول، alguacil نباید عضو آن مخزن باشد. این شرط ممنوعیت نمایش آن در هر جلسهٔ روزانه نیست.

**تصمیم محصول** طبق [سیاست فعلی](LEARNING_PRIORITY_PILOT.md)، تقدم مرورهای موعدرسیده بر تازه‌ها حفظ می‌شود. هیچ تغییری در زمان‌بندی، جهت معکوس، کارت‌های مرتبط، فیلترها یا سوابق یادگیری در دامنهٔ این اصلاح نیست.

## پیوست — ۷۹ نامزد بازبینی مرحلهٔ اول به ترتیب CSV

1. `El/La psiquiatra`
2. `El/La terapeuta`
3. `El/La surfista`
4. `El/La remitente`
5. `El/La dentista`
6. `El/La conserje`
7. `El/La astronauta`
8. `El/La gimnasta`
9. `El/La principiante`
10. `El/La especialista`
11. `El/La gilipollas`
12. `El/La cantante`
13. `El/La acompañante`
14. `El/La ciclista`
15. `El/La motorista`
16. `El/La mañana`
17. `El/La orden`
18. `El/La amante`
19. `el / la comandante`
20. `el / la coronel`
21. `el / la teniente`
22. `el / la virgen`
23. `el / la militar`
24. `el / la familiar`
25. `el / la modelo`
26. `el / la criminal`
27. `el / la cobarde`
28. `el / la pariente`
29. `el / la sargento`
30. `el / la poeta`
31. `el / la imbécil`
32. `el / la culpable`
33. `el / la camarada`
34. `el / la piloto`
35. `el / la responsable`
36. `El / la profesional`
37. `El / la colega`
38. `el / la asistente`
39. `el / la fiscal`
40. `el / la alguacil`
41. `El / la escolar`
42. `el / la adolescente`
43. `el / la guarda`
44. `El / la pirata`
45. `el / la rival`
46. `el / la rebelde`
47. `el / la representante`
48. `el / la árabe`
49. `el / la ayudante`
50. `el / la habitante`
51. `el / la delincuente`
52. `el / la canalla`
53. `el / la comercial`
54. `el/la cómplice`
55. `el/la almirante`
56. `el/la hipócrita`
57. `el/la intelectual`
58. `el/la terrorista`
59. `el/la sinvergüenza`
60. `el/la profeta`
61. `el/la entusiasta`
62. `El/la mártir`
63. `el/la visitante`
64. `el/la espía`
65. `el/la traficante`
66. `el/la centinela`
67. `el/la residente`
68. `el/la alférez`
69. `el/la creyente`
70. `el/la homicida`
71. `el/la pretendiente`
72. `el/la atleta`
73. `el/la aprendiz`
74. `el/la patriota`
75. `el/la auxiliar`
76. `el/la granuja`
77. `el/la lila`
78. `el/la dependiente`
79. `el/la maya`

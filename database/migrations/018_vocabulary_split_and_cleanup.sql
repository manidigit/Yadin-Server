-- 018: جداسازی مدخل‌های ترکیبی، اصلاح نگارش و غیرفعال‌سازی مدخل‌های تکراری
-- فقط واژگان عمومی را تغییر می‌دهد. جداول کاربران (پیشرفت مرور) دست‌نخورده می‌مانند.
-- هر مدخل فقط وقتی تغییر می‌کند که متن فعلی آن با متن مورد انتظار یکی باشد. اجرای دوباره اثری ندارد.
SET NAMES utf8mb4;
START TRANSACTION;

CREATE TEMPORARY TABLE y018_ops (
    concept_pub CHAR(36) PRIMARY KEY,
    expected_es VARCHAR(512) NOT NULL,
    new_es VARCHAR(512) NOT NULL,
    clear_note TINYINT(1) NOT NULL,
    rewrite_fa TINYINT(1) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TEMPORARY TABLE y018_fa (
    concept_pub CHAR(36) NOT NULL,
    idx INT NOT NULL,
    txt VARCHAR(512) NOT NULL,
    PRIMARY KEY (concept_pub, idx)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TEMPORARY TABLE y018_new (
    concept_pub CHAR(36) PRIMARY KEY,
    source_pub CHAR(36) NOT NULL,
    new_es VARCHAR(512) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TEMPORARY TABLE y018_deact (
    concept_pub CHAR(36) PRIMARY KEY,
    expected_es VARCHAR(512) NOT NULL,
    merged_into CHAR(36) NOT NULL
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

CREATE TEMPORARY TABLE y018_touched (
    concept_pub CHAR(36) PRIMARY KEY
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

INSERT INTO y018_ops (concept_pub, expected_es, new_es, clear_note, rewrite_fa) VALUES
('d34e8e32-3541-5856-a29d-5af1f3b36173', 'Alerta amarilla / naranja', 'la alerta amarilla', 1, 1),
('46e07ed9-7b87-4d6a-bbda-59f921f28573', 'Arrancador / Pinzas de arranque', 'el arrancador', 1, 1),
('5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', 'Buen día / Buenos días', 'buen día', 1, 1),
('da27e4d1-3a15-5dad-ae8d-176fe0a17751', 'Caducar / Renovar', 'caducar', 1, 1),
('84e5784d-3418-4b86-9acc-9bbdb1a9f99d', 'Caja fuerte / Caja de seguridad', 'la caja fuerte', 1, 1),
('95c9b54f-ddf5-52cc-8242-aacf11148291', 'Caminar / Andar', 'caminar', 1, 1),
('5a5acf4f-f163-44e8-8a4d-d1344d6a9181', 'Cilindrada / Centímetros cúbicos', 'la cilindrada', 1, 1),
('e7688601-040a-4e6f-8037-ebb63aa09cf5', 'Condiciones favorables / desfavorables', 'condiciones favorables', 1, 1),
('6becd011-5e27-44c2-acc3-f25a7aec3ce3', 'Dar buena / mala impresión', 'dar buena impresión', 1, 1),
('e8562486-906c-4a31-b4d7-e68fd84bc50c', 'Desmontar / Cargarse algo', 'desmontar', 1, 1),
('108c0059-ab74-4ddf-bc8f-1ee41c15ee12', 'El almuerzo / la comida', 'el almuerzo', 1, 1),
('98daa048-d8f4-48cf-bf08-228953a2060f', 'El coche / el auto', 'el coche', 1, 1),
('a1495605-c528-47d4-a9df-d8de8f5028fc', 'En seguida / Enseguida', 'enseguida', 0, 0),
('06fb0d70-045b-4566-8e13-3dfaf8ba39fb', 'Estafador / Especulador', 'el estafador', 1, 1),
('df2dc145-e7b9-4ae2-8862-8e661521ac22', 'Estoy aburrido / aburrida.', 'Estoy aburrido / aburrida', 0, 0),
('b0990107-5bc8-4f0a-b189-1a08261813ab', 'Estoy agotado / agotada.', 'Estoy agotado / agotada', 0, 1),
('fdba67ba-498d-4429-a7b7-cdb386139803', 'Estoy asustado / asustada.', 'Estoy asustado / asustada', 0, 0),
('e75eb0d5-5d10-46ec-8b3d-7f96faf4df78', 'Estoy cansado / cansada.', 'Estoy cansado / cansada', 0, 0),
('1069feed-606e-4156-9ef9-51036f940794', 'Estoy contento / contenta.', 'Estoy contento / contenta', 0, 1),
('3d61386d-747b-46a5-b35d-ecbb810ff941', 'Estoy enfadado / enfadada.', 'Estoy enfadado / enfadada', 0, 0),
('63f7f734-d625-4bcf-a4f6-974765410856', 'Estoy enojado / enojada.', 'Estoy enojado / enojada', 0, 0),
('3eb57a43-306c-40c1-bf67-9de1c8f83668', 'Estoy lleno / llena.', 'Estoy lleno / llena', 0, 0),
('06902b71-e0e1-4007-bc53-1be9eb0d3152', 'Estoy nervioso / nerviosa.', 'Estoy nervioso / nerviosa', 0, 0),
('d1005d25-8f1b-4b18-ab43-3c23b7a80ab2', 'Estoy petado / reventado', 'estoy petado', 1, 1),
('7ccd9eb1-0f40-4c6e-a369-de521de067fe', 'Estoy preocupado / preocupada.', 'Estoy preocupado / preocupada', 0, 0),
('a0e8b732-7695-477e-aa21-a682b7f6f934', 'Estoy resfriado / resfriada', 'Estoy resfriado / resfriada', 0, 0),
('00837d80-3bd7-40ff-a610-b7d2a1ed03d5', 'Estoy seco / fibrado', 'estoy seco', 1, 1),
('e98ce62d-c141-4694-8cd8-d14d314db881', 'Estoy solo / sola.', 'Estoy solo / sola', 0, 0),
('8702e371-6c83-4a16-a474-ee3b4a0ed2a1', 'Estoy sorprendido / sorprendida.', 'Estoy sorprendido / sorprendida', 0, 0),
('740a0e97-bda1-4e26-a646-e8f537753932', 'Gasoil / Diésel', 'el gasoil', 1, 1),
('74e633c6-c60f-4254-86ce-b71bdb8b0e25', 'Hervidor / Tetera eléctrica', 'el hervidor', 1, 1),
('5fe0b00c-8351-5916-b826-93f49dc197db', 'Llevar mejor / fatal', 'llevar mejor', 1, 1),
('ea4e441a-11e6-474b-9d89-2bc5bbbfb847', 'Líquido refrigerante / Anticongelante', 'el líquido refrigerante', 1, 1),
('c36d51ee-5821-425e-b6ab-78db730714e7', 'Mal mantenido / Dejado', 'mal mantenido', 1, 1),
('7ba83dce-dd05-41c6-ae80-cce9a34cc4df', 'Me siento solo / sola.', 'Me siento solo / sola', 0, 0),
('88672e7d-cd79-452a-a3c8-7fc2032cd649', 'Nadar en billetes / Estar forrado de dinero', 'nadar en billetes', 1, 1),
('33868b29-bc29-46d4-aeb5-6292e7f75f1f', 'Número de colegiado / Estar colegiado', 'el número de colegiado', 1, 1),
('2629712c-391e-4911-802a-1ba930b77865', 'Padrino / madrina', 'el padrino / la madrina', 0, 1),
('633f9a2f-1599-434c-959d-d9a7b6bbf00e', 'Pedir cita (online / presencial)', 'pedir cita online', 1, 1),
('68aec384-8a03-4508-a4c2-8b0d65d41ed4', 'Práctico / Examen práctico', 'práctico / práctica', 1, 1),
('d9615f75-4d35-4416-92de-bfd9dad6ca4f', 'Resignarse / Conformarse', 'resignarse', 1, 1),
('978c32c8-bbf8-4725-a2a6-9bc919595cc3', 'Sanidad pública / privada', 'la sanidad pública', 1, 1),
('00b834da-0f66-4cf5-b8e7-dc7f41a27e1e', 'Teléfono / Móvil', 'el teléfono', 1, 1),
('e11ef31c-a6d9-4527-b308-19ece082db39', 'Tío bueno / Qué pasa, tío', 'tío bueno', 1, 1),
('75231b52-ff47-5142-be75-a00b24f1859f', 'el complejo / complejo/a', 'el complejo', 1, 1),
('02d152f0-8105-44b4-aa79-1d3fdb3a9545', 'el sueldo / el salario', 'el sueldo', 1, 1),
('9acc0bae-a06d-5636-ba60-559baa747362', 'el vacío / vacío/a', 'el vacío', 1, 1),
('377f4021-8e36-46fe-ba10-a79557ad2f9d', 'es súper mono / súper mona', 'es súper mono / súper mona', 0, 0),
('be382848-b11a-4493-967a-1513614762a4', 'para vuestros gustos / para gustos, los colores', 'para gustos, los colores', 1, 1);

INSERT INTO y018_fa (concept_pub, idx, txt) VALUES
('d34e8e32-3541-5856-a29d-5af1f3b36173', 0, 'هشدار زرد'),
('46e07ed9-7b87-4d6a-bbda-59f921f28573', 0, 'جامپ‌استارتر'),
('5bcee5cd-fffb-4b6b-9dc0-078ca26ea0ca', 0, 'روز بخیر'),
('da27e4d1-3a15-5dad-ae8d-176fe0a17751', 0, 'منقضی شدن'),
('84e5784d-3418-4b86-9acc-9bbdb1a9f99d', 0, 'گاوصندوق'),
('95c9b54f-ddf5-52cc-8242-aacf11148291', 0, 'راه رفتن'),
('95c9b54f-ddf5-52cc-8242-aacf11148291', 1, 'قدم زدن'),
('5a5acf4f-f163-44e8-8a4d-d1344d6a9181', 0, 'حجم موتور'),
('e7688601-040a-4e6f-8037-ebb63aa09cf5', 0, 'شرایط مساعد'),
('6becd011-5e27-44c2-acc3-f25a7aec3ce3', 0, 'تأثیر خوب گذاشتن'),
('e8562486-906c-4a31-b4d7-e68fd84bc50c', 0, 'پیاده کردن قطعات'),
('e8562486-906c-4a31-b4d7-e68fd84bc50c', 1, 'پیاده شدن'),
('e8562486-906c-4a31-b4d7-e68fd84bc50c', 2, 'رد کردن استدلال'),
('108c0059-ab74-4ddf-bc8f-1ee41c15ee12', 0, 'ناهار'),
('98daa048-d8f4-48cf-bf08-228953a2060f', 0, 'خودرو'),
('98daa048-d8f4-48cf-bf08-228953a2060f', 1, 'واگن'),
('98daa048-d8f4-48cf-bf08-228953a2060f', 2, 'کالسکه'),
('06fb0d70-045b-4566-8e13-3dfaf8ba39fb', 0, 'کلاهبردار'),
('b0990107-5bc8-4f0a-b189-1a08261813ab', 0, 'خیلی خسته و کوفته‌ام'),
('1069feed-606e-4156-9ef9-51036f940794', 0, 'خوشحالم'),
('1069feed-606e-4156-9ef9-51036f940794', 1, 'راضی‌ام'),
('d1005d25-8f1b-4b18-ab43-3c23b7a80ab2', 0, 'داغانم'),
('d1005d25-8f1b-4b18-ab43-3c23b7a80ab2', 1, 'خیلی حجیم شده‌ام'),
('00837d80-3bd7-40ff-a610-b7d2a1ed03d5', 0, 'بدنم خشک و کات است'),
('740a0e97-bda1-4e26-a646-e8f537753932', 0, 'گازوئیل'),
('74e633c6-c60f-4254-86ce-b71bdb8b0e25', 0, 'کتری برقی'),
('5fe0b00c-8351-5916-b826-93f49dc197db', 0, 'بهتر کنار آمدن'),
('ea4e441a-11e6-474b-9d89-2bc5bbbfb847', 0, 'مایع خنک‌کننده'),
('c36d51ee-5821-425e-b6ab-78db730714e7', 0, 'بد نگهداری‌شده'),
('88672e7d-cd79-452a-a3c8-7fc2032cd649', 0, 'در پول غلت زدن'),
('33868b29-bc29-46d4-aeb5-6292e7f75f1f', 0, 'شماره نظام'),
('2629712c-391e-4911-802a-1ba930b77865', 0, 'پدرخوانده و مادرخواندهٔ تعمیدی'),
('2629712c-391e-4911-802a-1ba930b77865', 1, 'ساقدوش'),
('2629712c-391e-4911-802a-1ba930b77865', 2, 'حامی'),
('633f9a2f-1599-434c-959d-d9a7b6bbf00e', 0, 'نوبت اینترنتی گرفتن'),
('68aec384-8a03-4508-a4c2-8b0d65d41ed4', 0, 'عملی'),
('68aec384-8a03-4508-a4c2-8b0d65d41ed4', 1, 'کاربردی'),
('d9615f75-4d35-4416-92de-bfd9dad6ca4f', 0, 'تسلیم شدن'),
('978c32c8-bbf8-4725-a2a6-9bc919595cc3', 0, 'بهداشت و درمان دولتی'),
('00b834da-0f66-4cf5-b8e7-dc7f41a27e1e', 0, 'تلفن'),
('00b834da-0f66-4cf5-b8e7-dc7f41a27e1e', 1, 'شماره تلفن'),
('e11ef31c-a6d9-4527-b308-19ece082db39', 0, 'مرد جذاب'),
('75231b52-ff47-5142-be75-a00b24f1859f', 0, 'مجتمع'),
('75231b52-ff47-5142-be75-a00b24f1859f', 1, 'عقدهٔ روانی'),
('02d152f0-8105-44b4-aa79-1d3fdb3a9545', 0, 'حقوق'),
('9acc0bae-a06d-5636-ba60-559baa747362', 0, 'خلأ'),
('9acc0bae-a06d-5636-ba60-559baa747362', 1, 'تهیگی'),
('be382848-b11a-4493-967a-1513614762a4', 0, 'سلیقه‌ها متفاوت است');

INSERT INTO y018_new (concept_pub, source_pub, new_es) VALUES
('57dd5ede-43b9-5bee-ae22-29bac1ff730a', 'd34e8e32-3541-5856-a29d-5af1f3b36173', 'la alerta naranja'),
('3b28ab5a-b43c-52a3-942e-f495ced86a20', '46e07ed9-7b87-4d6a-bbda-59f921f28573', 'las pinzas de arranque'),
('1a2aad75-2e76-5957-a76c-635353b0369a', 'da27e4d1-3a15-5dad-ae8d-176fe0a17751', 'renovar'),
('a860cf63-9f74-5836-8002-0513d7d87bf2', '84e5784d-3418-4b86-9acc-9bbdb1a9f99d', 'la caja de seguridad'),
('b3b7dc52-d193-525f-9cd0-130e6d400334', '95c9b54f-ddf5-52cc-8242-aacf11148291', 'andar'),
('96f5f448-558b-541d-84b7-dc6d00fb2375', '5a5acf4f-f163-44e8-8a4d-d1344d6a9181', 'los centímetros cúbicos'),
('5c67ca75-7cfc-5335-ab2a-35460ba29af1', 'e7688601-040a-4e6f-8037-ebb63aa09cf5', 'condiciones desfavorables'),
('a90c5eb5-68ff-5fb9-9b6f-cf50ccfcbf63', '6becd011-5e27-44c2-acc3-f25a7aec3ce3', 'dar mala impresión'),
('9adc720f-08c4-508a-98f8-9a6cfdfc972d', 'e8562486-906c-4a31-b4d7-e68fd84bc50c', 'cargarse algo'),
('cb7a449b-6b6d-5381-9771-00403bebc208', '108c0059-ab74-4ddf-bc8f-1ee41c15ee12', 'la comida'),
('0f6e0859-1b96-5e7e-89e8-f5eb1ca2a8a7', '98daa048-d8f4-48cf-bf08-228953a2060f', 'el auto'),
('4d3201d6-832a-5a26-ba67-f76775276e3b', '06fb0d70-045b-4566-8e13-3dfaf8ba39fb', 'el especulador'),
('0e6cb12a-c7cc-51eb-8ef7-57a01b019120', 'd1005d25-8f1b-4b18-ab43-3c23b7a80ab2', 'estoy reventado'),
('77570b1a-5d6c-511a-bfd7-a235138c2483', '00837d80-3bd7-40ff-a610-b7d2a1ed03d5', 'estoy fibrado'),
('530bb348-3c02-5579-9e32-fe95da5e5c8b', '740a0e97-bda1-4e26-a646-e8f537753932', 'el diésel'),
('7f468d39-4ada-5d19-a000-1bc78d1f8bae', '74e633c6-c60f-4254-86ce-b71bdb8b0e25', 'la tetera eléctrica'),
('e3be32cf-3f77-57a7-accf-48aaa2dfd677', '5fe0b00c-8351-5916-b826-93f49dc197db', 'llevar fatal'),
('0e1653b2-a57a-5f05-90ee-eaa263fb7c34', 'ea4e441a-11e6-474b-9d89-2bc5bbbfb847', 'el anticongelante'),
('a13e2054-a665-50db-8ec9-2439502e9f0b', 'c36d51ee-5821-425e-b6ab-78db730714e7', 'dejado'),
('68f8b5ab-316f-5628-9854-d9fbd5e1fdf8', '88672e7d-cd79-452a-a3c8-7fc2032cd649', 'estar forrado'),
('d5c7543b-5438-59b0-86bd-43de38253152', '33868b29-bc29-46d4-aeb5-6292e7f75f1f', 'estar colegiado'),
('7cd11588-80c8-53c1-8a8a-80a9316bec0a', '633f9a2f-1599-434c-959d-d9a7b6bbf00e', 'pedir cita presencial'),
('0110d247-da67-531a-94c3-ba7542c2ae75', '68aec384-8a03-4508-a4c2-8b0d65d41ed4', 'el examen práctico'),
('2fc1f16e-42a1-5b26-8528-7124a7072fbd', '68aec384-8a03-4508-a4c2-8b0d65d41ed4', 'el práctico'),
('523b0b76-7632-5b16-8670-1a0e7921643b', 'd9615f75-4d35-4416-92de-bfd9dad6ca4f', 'conformarse'),
('992bc4f4-4035-5456-a10b-e4f86faa52ea', '978c32c8-bbf8-4725-a2a6-9bc919595cc3', 'la sanidad privada'),
('43c48d77-42d3-59fa-8752-f35709d524e5', '00b834da-0f66-4cf5-b8e7-dc7f41a27e1e', 'el móvil'),
('fc5c7f3b-0586-5a3a-a934-e03fb9efdd94', 'e11ef31c-a6d9-4527-b308-19ece082db39', '¿qué pasa, tío?'),
('b3a6d39c-b733-52ae-834d-04f99547342d', '75231b52-ff47-5142-be75-a00b24f1859f', 'complejo / compleja'),
('c3c7558a-0e84-5b64-98e9-baba9e9138ea', '02d152f0-8105-44b4-aa79-1d3fdb3a9545', 'el salario'),
('9c565a2a-dc91-57b4-80cb-b194b5e0fbe2', '9acc0bae-a06d-5636-ba60-559baa747362', 'vacío / vacía'),
('1e594b62-8494-5d16-99ba-bf957ab7dfbb', 'be382848-b11a-4493-967a-1513614762a4', 'para vuestros gustos');

INSERT INTO y018_fa (concept_pub, idx, txt) VALUES
('57dd5ede-43b9-5bee-ae22-29bac1ff730a', 0, 'هشدار نارنجی'),
('3b28ab5a-b43c-52a3-942e-f495ced86a20', 0, 'کابل باتری‌به‌باتری'),
('1a2aad75-2e76-5957-a76c-635353b0369a', 0, 'تمدید کردن'),
('1a2aad75-2e76-5957-a76c-635353b0369a', 1, 'نوسازی کردن'),
('a860cf63-9f74-5836-8002-0513d7d87bf2', 0, 'صندوق امانات'),
('b3b7dc52-d193-525f-9cd0-130e6d400334', 0, 'راه رفتن'),
('b3b7dc52-d193-525f-9cd0-130e6d400334', 1, 'کار کردن دستگاه'),
('b3b7dc52-d193-525f-9cd0-130e6d400334', 2, 'سپری شدن'),
('96f5f448-558b-541d-84b7-dc6d00fb2375', 0, 'سانتی‌متر مکعب'),
('5c67ca75-7cfc-5335-ab2a-35460ba29af1', 0, 'شرایط نامساعد'),
('a90c5eb5-68ff-5fb9-9b6f-cf50ccfcbf63', 0, 'تأثیر بد گذاشتن'),
('9adc720f-08c4-508a-98f8-9a6cfdfc972d', 0, 'خراب کردن چیزی'),
('cb7a449b-6b6d-5381-9771-00403bebc208', 0, 'غذا'),
('cb7a449b-6b6d-5381-9771-00403bebc208', 1, 'ناهار'),
('0f6e0859-1b96-5e7e-89e8-f5eb1ca2a8a7', 0, 'خودرو'),
('4d3201d6-832a-5a26-ba67-f76775276e3b', 0, 'سوداگر'),
('0e6cb12a-c7cc-51eb-8ef7-57a01b019120', 0, 'از پا افتاده‌ام'),
('77570b1a-5d6c-511a-bfd7-a235138c2483', 0, 'عضلاتم تفکیک‌شده است'),
('530bb348-3c02-5579-9e32-fe95da5e5c8b', 0, 'گازوئیل'),
('530bb348-3c02-5579-9e32-fe95da5e5c8b', 1, 'دیزل'),
('7f468d39-4ada-5d19-a000-1bc78d1f8bae', 0, 'کتری برقی'),
('7f468d39-4ada-5d19-a000-1bc78d1f8bae', 1, 'قوری برقی'),
('e3be32cf-3f77-57a7-accf-48aaa2dfd677', 0, 'خیلی بد کنار آمدن'),
('0e1653b2-a57a-5f05-90ee-eaa263fb7c34', 0, 'ضدیخ'),
('a13e2054-a665-50db-8ec9-2439502e9f0b', 0, 'رهاشده'),
('a13e2054-a665-50db-8ec9-2439502e9f0b', 1, 'رسیدگی‌نشده'),
('68f8b5ab-316f-5628-9854-d9fbd5e1fdf8', 0, 'پولدار بودن'),
('d5c7543b-5438-59b0-86bd-43de38253152', 0, 'عضو رسمی نظام صنفی بودن'),
('7cd11588-80c8-53c1-8a8a-80a9316bec0a', 0, 'نوبت حضوری گرفتن'),
('0110d247-da67-531a-94c3-ba7542c2ae75', 0, 'آزمون عملی'),
('2fc1f16e-42a1-5b26-8528-7124a7072fbd', 0, 'راهنمای کشتی در بندر'),
('523b0b76-7632-5b16-8670-1a0e7921643b', 0, 'قانع شدن'),
('992bc4f4-4035-5456-a10b-e4f86faa52ea', 0, 'بهداشت و درمان خصوصی'),
('43c48d77-42d3-59fa-8752-f35709d524e5', 0, 'تلفن همراه'),
('43c48d77-42d3-59fa-8752-f35709d524e5', 1, 'انگیزهٔ جرم'),
('fc5c7f3b-0586-5a3a-a934-e03fb9efdd94', 0, 'چه خبر رفیق؟'),
('b3a6d39c-b733-52ae-834d-04f99547342d', 0, 'پیچیده'),
('c3c7558a-0e84-5b64-98e9-baba9e9138ea', 0, 'دستمزد'),
('9c565a2a-dc91-57b4-80cb-b194b5e0fbe2', 0, 'خالی'),
('9c565a2a-dc91-57b4-80cb-b194b5e0fbe2', 1, 'پوچ'),
('1e594b62-8494-5d16-99ba-bf957ab7dfbb', 0, 'مطابق سلیقهٔ شما');

INSERT INTO y018_deact (concept_pub, expected_es, merged_into) VALUES
('aca38c3c-f6e3-4845-a48d-40b35ebbf2b2', 'Hora / Minuto / Segundo', '8dbcea22-59ba-44b6-958e-000c44e3965f');


-- ۱. فقط مدخل‌هایی که هنوز متن مورد انتظار را دارند (یا قبلاً اصلاح شده‌اند) نگه داشته می‌شوند
CREATE TEMPORARY TABLE y018_ok_ops (concept_pub CHAR(36) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO y018_ok_ops (concept_pub)
SELECT o.concept_pub
FROM y018_ops o
JOIN concepts c ON c.public_id = o.concept_pub AND c.owner_user_id IS NULL AND c.active = 1
JOIN contents t ON t.concept_id = c.id AND t.language_code = 'es' AND t.content_type = 'term'
WHERE t.content_text IN (o.expected_es, o.new_es);
DELETE FROM y018_ops WHERE concept_pub NOT IN (SELECT concept_pub FROM y018_ok_ops);

DELETE FROM y018_new WHERE source_pub NOT IN (SELECT concept_pub FROM y018_ok_ops);

CREATE TEMPORARY TABLE y018_ok_deact (concept_pub CHAR(36) PRIMARY KEY) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO y018_ok_deact (concept_pub)
SELECT d.concept_pub
FROM y018_deact d
JOIN concepts c ON c.public_id = d.concept_pub AND c.owner_user_id IS NULL AND c.active = 1
JOIN contents t ON t.concept_id = c.id AND t.language_code = 'es' AND t.content_type = 'term'
WHERE t.content_text = d.expected_es;
DELETE FROM y018_deact WHERE concept_pub NOT IN (SELECT concept_pub FROM y018_ok_deact);

CREATE TEMPORARY TABLE y018_env (rev_num BIGINT UNSIGNED NOT NULL) ENGINE=InnoDB;
INSERT INTO y018_env (rev_num)
SELECT v.n
FROM (SELECT COALESCE(MAX(revision_number), 0) + 1 AS n FROM vocabulary_revisions) v
WHERE ((SELECT COUNT(*) FROM y018_ops) + (SELECT COUNT(*) FROM y018_new) + (SELECT COUNT(*) FROM y018_deact)) > 0
  AND NOT EXISTS (SELECT 1 FROM vocabulary_revisions WHERE seed_version = 'rev_split_018');

-- ۲. مدخل‌های جدید (دسته‌بندی و ویژگی‌ها از مدخل اصلی کپی می‌شود)
INSERT INTO concepts (public_id, owner_user_id, entry_type, grammar_role, is_negative, primary_category_id, default_difficulty, status, active, version)
SELECT n.concept_pub, NULL, s.entry_type, s.grammar_role, s.is_negative, s.primary_category_id, s.default_difficulty, 'published', 1, 1
FROM y018_new n
JOIN concepts s ON s.public_id = n.source_pub AND s.owner_user_id IS NULL
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND NOT EXISTS (SELECT 1 FROM concepts x WHERE x.public_id = n.concept_pub);

INSERT IGNORE INTO concept_categories (concept_id, category_id)
SELECT c.id, cc.category_id
FROM y018_new n
JOIN concepts c ON c.public_id = n.concept_pub
JOIN concepts s ON s.public_id = n.source_pub
JOIN concept_categories cc ON cc.concept_id = s.id
WHERE EXISTS (SELECT 1 FROM y018_env);

INSERT IGNORE INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index)
SELECT UUID(), c.id, 'es', 'term', n.new_es, LEFT(LOWER(TRIM(REPLACE(REPLACE(REPLACE(n.new_es, 'ي', 'ی'), 'ى', 'ی'), 'ك', 'ک'))), 512), NULL, 0
FROM y018_new n JOIN concepts c ON c.public_id = n.concept_pub
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND NOT EXISTS (SELECT 1 FROM contents t WHERE t.concept_id = c.id AND t.language_code = 'es' AND t.content_type = 'term');

-- ۳. اصلاح متن اسپانیایی مدخل‌های موجود
UPDATE contents t
JOIN concepts c ON c.id = t.concept_id
JOIN y018_ops o ON o.concept_pub = c.public_id
SET t.content_text = o.new_es,
    t.canonical_key = LEFT(LOWER(TRIM(REPLACE(REPLACE(REPLACE(o.new_es, 'ي', 'ی'), 'ى', 'ی'), 'ك', 'ک'))), 512),
    t.note = IF(o.clear_note = 1, NULL, t.note)
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND t.language_code = 'es' AND t.content_type = 'term';

-- ۴. بازنویسی ترجمه‌های فارسی
CREATE TEMPORARY TABLE y018_fa_targets (concept_id BIGINT UNSIGNED PRIMARY KEY) ENGINE=InnoDB;
INSERT INTO y018_fa_targets (concept_id)
SELECT c.id FROM concepts c JOIN y018_ops o ON o.concept_pub = c.public_id AND o.rewrite_fa = 1
WHERE EXISTS (SELECT 1 FROM y018_env);
INSERT IGNORE INTO y018_fa_targets (concept_id)
SELECT c.id FROM concepts c JOIN y018_new n ON n.concept_pub = c.public_id
WHERE EXISTS (SELECT 1 FROM y018_env);

DELETE FROM contents
WHERE language_code = 'fa' AND content_type = 'translation'
  AND concept_id IN (SELECT concept_id FROM y018_fa_targets);

INSERT INTO contents (public_id, concept_id, language_code, content_type, content_text, canonical_key, note, translation_index)
SELECT UUID(), c.id, 'fa', 'translation', f.txt, LEFT(LOWER(TRIM(REPLACE(REPLACE(REPLACE(f.txt, 'ي', 'ی'), 'ى', 'ی'), 'ك', 'ک'))), 512), NULL, f.idx
FROM y018_fa f
JOIN concepts c ON c.public_id = f.concept_pub AND c.owner_user_id IS NULL
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND (EXISTS (SELECT 1 FROM y018_ops o WHERE o.concept_pub = f.concept_pub AND o.rewrite_fa = 1)
       OR EXISTS (SELECT 1 FROM y018_new n WHERE n.concept_pub = f.concept_pub))
  AND NOT EXISTS (SELECT 1 FROM contents t WHERE t.concept_id = c.id AND t.language_code = 'fa' AND t.content_type = 'translation' AND t.translation_index = f.idx);

-- ۵. غیرفعال‌سازی مدخل ترکیبی که همهٔ واژه‌هایش از قبل مدخل جدا دارند (تاریخچه حذف نمی‌شود)
UPDATE concepts c JOIN y018_deact d ON d.concept_pub = c.public_id
SET c.active = 0,
    c.status = 'archived',
    c.deleted_at = COALESCE(c.deleted_at, UTC_TIMESTAMP()),
    c.version = c.version + 1
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND c.owner_user_id IS NULL
  AND (c.active = 1 OR c.status <> 'archived');

INSERT IGNORE INTO vocabulary_obsolete_ids (public_id, merged_into_public_id, revision_number, created_at)
SELECT d.concept_pub, d.merged_into, e.rev_num, UTC_TIMESTAMP()
FROM y018_deact d JOIN y018_env e ON 1 = 1;

-- ۶. افزایش نسخه و انتشار تغییرات
INSERT INTO y018_touched (concept_pub)
SELECT concept_pub FROM y018_ops UNION SELECT concept_pub FROM y018_new;

UPDATE concepts c JOIN y018_ops o ON o.concept_pub = c.public_id
SET c.version = c.version + 1
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND c.owner_user_id IS NULL;

INSERT INTO vocabulary_revisions (revision_number, seed_version, concept_count, changelog_fa, changelog_en, published_at)
SELECT e.rev_num, 'rev_split_018',
       (SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND active = 1 AND status = 'published'),
       'جداسازی مدخل‌های ترکیبی، اصلاح نگارش و حذف مدخل‌های تکراری',
       'Split combined entries, normalise spelling and deactivate duplicate entries',
       UTC_TIMESTAMP()
FROM y018_env e;

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, c.id, c.public_id, 'delete', NULL, UTC_TIMESTAMP()
FROM y018_deact d
JOIN concepts c ON c.public_id = d.concept_pub
JOIN vocabulary_revisions vr ON vr.seed_version = 'rev_split_018'
WHERE EXISTS (SELECT 1 FROM y018_env)
  AND c.active = 0;

INSERT IGNORE INTO vocabulary_changes (revision_id, concept_id, concept_public_id, operation, payload_json, created_at)
SELECT vr.id, c.id, c.public_id, 'upsert', NULL, UTC_TIMESTAMP()
FROM y018_touched t
JOIN concepts c ON c.public_id = t.concept_pub AND c.owner_user_id IS NULL AND c.active = 1 AND c.status = 'published'
JOIN vocabulary_revisions vr ON vr.seed_version = 'rev_split_018'
WHERE EXISTS (SELECT 1 FROM y018_env);

DROP TEMPORARY TABLE y018_touched;
DROP TEMPORARY TABLE y018_deact;
DROP TEMPORARY TABLE y018_new;
DROP TEMPORARY TABLE y018_fa;
DROP TEMPORARY TABLE y018_ops;
DROP TEMPORARY TABLE y018_env;
DROP TEMPORARY TABLE y018_fa_targets;
DROP TEMPORARY TABLE y018_ok_deact;
DROP TEMPORARY TABLE y018_ok_ops;

COMMIT;

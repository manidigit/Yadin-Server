START TRANSACTION;
CREATE TEMPORARY TABLE y139_manual (lhs VARCHAR(80),rhs VARCHAR(80),label VARCHAR(255)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO y139_manual VALUES
('se','Sé','Sé با علامت تکیه یعنی «می‌دانم» یا در امر «باش». No lo sé یعنی نمی‌دانم. در Se lava، واژهٔ se ضمیر است.'),
('Mi / Mis','mi','Mi casa یعنی خانه‌ام. Mis casas یعنی خانه‌هایم. صفت ملکی با تعداد اسم بعد از خودش هماهنگ می‌شود. برای معنی «من» بعد از حرف اضافه، mí تکیه دارد.'),
('el/la auxiliar','Él / ella','در el auxiliar، کلمهٔ el حرف تعریف است. Él با علامت تکیه ضمیر «او» است. Ella هم ضمیر مؤنث است.'),
('el papá','el papa / la papa','Papá یعنی بابا. El papa پاپ است و la papa در بسیاری از کشورهای آمریکای لاتین یعنی سیب‌زمینی.'),
('cómo','Como','¿Cómo estás? یعنی حالت چطور است؟ Como در «مثل تو» یعنی como tú بدون علامت تکیه می‌آید.'),
('qué','que','در ¿Qué quieres? یعنی «چه می‌خواهی؟» روی qué علامت تکیه می‌آید. در Creo que sí یعنی «فکر کنم بله» از que استفاده می‌کنیم.'),
('donde','dónde','¿Dónde vives? یعنی کجا زندگی می‌کنی؟ در la casa donde vivo یعنی خانه‌ای که در آن زندگی می‌کنم، donde بدون علامت است.'),
('cual','cuál','در ¿Cuál prefieres? یعنی «کدام را ترجیح می‌دهی؟» از cuál استفاده می‌شود. در tal cual یعنی «همان‌طور که هست» علامت تکیه نداریم.'),
('hola','la ola','Hola یعنی سلام و ola یعنی موج. چون h تلفظ نمی‌شود، این دو هم‌آوا هستند.'),
('La casa','la caza','Casa خانه است و caza شکار. در بخش‌هایی از اسپانیا s و z متفاوت تلفظ می‌شوند و در بسیاری از مناطق هم‌آوا هستند.'),
('el perro / la perra','Pero','Perro یعنی سگ و pero یعنی اما. در perro صدای r چند لرزش دارد و در pero یک ضربهٔ کوتاه است.'),
('El carro','Caro / cara','Carro گاری یا در بسیاری از کشورها خودرو است. Caro یعنی گران. صدای rr در carro را با r در caro مقایسه کن.'),
('el haz / la haz','has','در haz de luz، واژهٔ haz به معنی پرتو است. در ¿Has visto? یعنی «دیده‌ای؟» از فعل کمکی haber استفاده می‌کنیم.'),
('El año','el ano','Año به معنی سال است و ano به معنی مقعد. ñ یک حرف مستقل اسپانیایی است.'),
('la pena','la peña','Pena می‌تواند غم یا افسوس باشد. Peña می‌تواند صخره یا گروه هواداران باشد. به تفاوت n و ñ دقت کن.'),
('la mesa','misa','Mesa یعنی میز. Misa مراسم عشای ربانی است. به e و i توجه کن.'),
('El peso','El piso','Peso یعنی وزن. Piso در اسپانیا می‌تواند آپارتمان یا طبقه باشد. به e و i توجه کن.'),
('hacia','hacía','Hacia یعنی به‌سوی. Hacía از فعل hacer است. Hacía frío یعنی هوا سرد بود.'),
('aun','aún','Aún به معنی هنوز است. در aun así یعنی «با این حال» روی aun علامت تکیه نمی‌آید.'),
('sonar','soñar','Sonar یعنی صدا دادن و soñar یعنی خواب دیدن یا رؤیا داشتن.'),
('la cara','Caro / cara','در la cara اسم به معنی صورت است. در una camisa cara، صفت cara یعنی گران.'),
('La pérdida','perdido / perdida','Pérdida اسم به معنی از دست دادن یا زیان است. Perdida در estoy perdida یعنی گم شده‌ام و گوینده زن است.'),
('Cana','la caña','Cana تار موی سفید است. Caña می‌تواند نی گیاه باشد. صدای n و ñ را مقایسه کن.'),
('el mono / la mona','Moño','Mono در اینجا میمون است. Moño مدل موی گوجه‌ای است.'),
('la llegada','llegado / llegada','La llegada یعنی ورود. در ha llegado یعنی «رسیده است»، llegado بخشی از زمان مرکب است.'),
('llamado / llamada','la llamada','Una llamada یعنی یک تماس. در una chica llamada Ana، کلمهٔ llamada به معنی «به نام» است.'),
('visto / vista','Vista','He visto یعنی دیده‌ام. La vista اسم است و می‌تواند بینایی یا منظره باشد.'),
('entrado / entrada','La entrada','Ha entrado یعنی وارد شده است. La entrada می‌تواند ورودی یا بلیت باشد.'),
('la suma','sumo/a','La suma حاصل جمع است. در de suma importancia، صفت suma یعنی بسیار زیاد.'),
('el pato / la pata','la pata','La pata می‌تواند اردک ماده یا پای حیوان باشد. معنی را از جمله تشخیص بده.'),
('Baca','la vaca','Baca باربند خودروست و vaca گاو ماده. در اسپانیایی معیار b و v صدای یکسانی دارند.'),
('Taza','La tasa','Taza فنجان است و tasa نرخ یا عوارض. در لهجه‌هایی که z و s یک صدا دارند این دو هم‌آوا هستند.'),
('el despacho','Despacio','Despacho می‌تواند دفتر کار باشد. Despacio یعنی آهسته. در اولی ch و در دومی ci می‌بینی.'),
('el hombre','el hambre','Hombre یعنی مرد و hambre یعنی گرسنگی. با اینکه می‌گوییم el hambre، این اسم مؤنث است.'),
('Uno / una','Uña','Una با n یعنی یک. Uña با ñ یعنی ناخن.'),
('Un / una','Uña','Una uña یعنی یک ناخن. Una حرف تعریف است و uña اسم.'),
('Un / una','Uno / una','قبل از اسم مذکر مفرد معمولاً un می‌آید. Un libro یعنی یک کتاب. وقتی اسم را تکرار نمی‌کنی می‌توانی بگویی quiero uno.'),
('junto / junta','la junta','Junto a یعنی کنار. La junta می‌تواند به معنی هیئت یا شورا باشد.'),
('El almuerzo / la comida','comido/a','La comida می‌تواند غذا یا وعدهٔ غذایی باشد. He comido یعنی غذا خورده‌ام.'),
('La salida','salido/a','La salida یعنی خروجی یا حرکت. Ha salido یعنی بیرون رفته است.'),
('Trasero','Trasero / trasera','Trasero و trasera در نقش صفت از نظر جنس با اسم هماهنگ می‌شوند. Asiento trasero یعنی صندلی عقب.'),
('Secundario / secundaria','secundario/a','این دو مدخل صورت‌های یک صفت را نشان می‌دهند. در ارزیابی، secundaria یعنی ثانویه.'),
('Heroína','el héroe / la heroína','در معنی قهرمان، héroe برای مرد و heroína برای زن به کار می‌رود.'),
('Atrapado','atrapado/a','Atrapado و atrapada دو صورت یک صفت‌اند و به معنی گرفتار یا گیر افتاده به کار می‌روند.'),
('el complejo / complejo/a','el vacío / vacío/a','Complejo در نقش صفت یعنی پیچیده و vacío یعنی خالی. این دو صفت مترادف یا متضاد نیستند.');
CREATE TEMPORARY TABLE y139_entries (rid CHAR(36) PRIMARY KEY,src BIGINT,dst BIGINT,lhs VARCHAR(90),rhs VARCHAR(90),old_note VARCHAR(255)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO y139_entries
SELECT r.public_id,a.id,b.id,x.content_text,y.content_text,r.note
FROM concept_relations r
JOIN concepts a ON a.id=r.source_concept_id AND a.owner_user_id IS NULL AND a.active=1 AND a.status='published'
JOIN concepts b ON b.id=r.target_concept_id AND b.owner_user_id IS NULL AND b.active=1 AND b.status='published'
JOIN contents x ON x.concept_id=a.id AND x.language_code='es' AND x.content_type='term'
JOIN contents y ON y.concept_id=b.id AND y.language_code='es' AND y.content_type='term'
WHERE r.owner_user_id IS NULL AND r.deleted_at IS NULL AND r.source='SEED' AND r.relation_type='CONTRAST'
 AND r.is_bidirectional=1 AND r.note LIKE '% ≠ %' AND (r.note LIKE '%اولین تفاوت در نویسهٔ%' OR r.note LIKE '%به محل علامت تکیه و املای دو شکل دقت کن.' OR r.note LIKE '%به طول و املای دو شکل دقت کن.')
 AND (SELECT MAX(revision_number) FROM vocabulary_revisions)=139;
CREATE TEMPORARY TABLE y139_forms AS
SELECT e.*,LOWER(TRIM(SUBSTRING_INDEX(REGEXP_REPLACE(e.lhs,'^(el/la |el |la |los |las |un |una )',''),'/',1))) AS a,LOWER(TRIM(SUBSTRING_INDEX(REGEXP_REPLACE(e.rhs,'^(el/la |el |la |los |las |un |una )',''),'/',1))) AS b,m.label AS special
FROM y139_entries e LEFT JOIN y139_manual m ON HEX(e.lhs)=HEX(m.lhs) AND HEX(e.rhs)=HEX(m.rhs);
CREATE TEMPORARY TABLE y139_pos (n INT PRIMARY KEY);
INSERT INTO y139_pos VALUES (1),(2),(3),(4),(5),(6),(7),(8),(9),(10),(11),(12),(13),(14),(15),(16),(17),(18),(19),(20),(21),(22),(23),(24),(25),(26),(27),(28),(29),(30);
CREATE TEMPORARY TABLE y139_notes (rid CHAR(36) PRIMARY KEY,src BIGINT,dst BIGINT,old_note VARCHAR(255),new_note VARCHAR(255)) DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;
INSERT INTO y139_notes
SELECT rid,src,dst,old_note,COALESCE(special,
 CASE WHEN CHAR_LENGTH(a)=CHAR_LENGTH(b) AND HEX(a)<>HEX(b)
 THEN (SELECT CONCAT('در «',a,'» حرف «',SUBSTR(a,n,1),'» را با «',SUBSTR(b,n,1),'» در «',b,'» مقایسه کن.')
 FROM y139_pos WHERE n<=CHAR_LENGTH(a) AND HEX(SUBSTR(a,n,1))<>HEX(SUBSTR(b,n,1))
 AND SUBSTR(a,n,1)<>' ' AND SUBSTR(b,n,1)<>' ' ORDER BY n LIMIT 1)
 WHEN HEX(a)=HEX(b) THEN CONCAT('شکل «',a,'» در هر دو مدخل دیده می‌شود. برای تشخیص کاربرد به جمله توجه کن.')
 WHEN HEX(LEFT(a,CHAR_LENGTH(b)))=HEX(b) THEN CONCAT('در پایان «',a,'» بخش «',SUBSTR(a,CHAR_LENGTH(b)+1),'» اضافه می‌شود. آن را با «',b,'» مقایسه کن.')
 WHEN HEX(LEFT(b,CHAR_LENGTH(a)))=HEX(a) THEN CONCAT('در پایان «',b,'» بخش «',SUBSTR(b,CHAR_LENGTH(a)+1),'» اضافه می‌شود. آن را با «',a,'» مقایسه کن.')
 WHEN HEX(RIGHT(a,3))=HEX(RIGHT(b,3)) THEN CONCAT('پایان هر دو «',RIGHT(a,3),'» است. به تفاوت آغاز «',a,'» و «',b,'» توجه کن.')
 ELSE NULL END,
 CONCAT('پایان دو شکل را مقایسه کن. «',a,'» به «',RIGHT(a,3),'» و «',b,'» به «',RIGHT(b,3),'» ختم می‌شود.'))
FROM y139_forms WHERE special IS NOT NULL OR (a<>'' AND b<>'');
UPDATE concept_relations r JOIN y139_notes u ON r.public_id=u.rid
SET r.note=u.new_note,r.version=r.version+1
WHERE r.source='SEED' AND r.owner_user_id IS NULL AND r.deleted_at IS NULL
 AND r.relation_type='CONTRAST' AND HEX(r.note)=HEX(u.old_note);
INSERT INTO vocabulary_revisions (revision_number,seed_version,concept_count,changelog_fa,changelog_en,published_at)
SELECT v.n, CONCAT('rev_',v.n),
(SELECT COUNT(*) FROM concepts WHERE owner_user_id IS NULL AND active=1 AND status='published'),
'اصلاح توضیح‌های املایی و دستوری','Spelling and usage explanations',UTC_TIMESTAMP()
FROM (SELECT GREATEST(126,COALESCE(MAX(revision_number),0))+1 AS n FROM vocabulary_revisions) v
WHERE EXISTS (SELECT 1 FROM y139_notes);

INSERT INTO vocabulary_changes (revision_id,concept_id,concept_public_id,operation,payload_json,created_at)
SELECT DISTINCT LAST_INSERT_ID(),c.id,c.public_id,'upsert',NULL,UTC_TIMESTAMP()
FROM concepts c JOIN y139_notes d ON c.id=d.src OR c.id=d.dst
WHERE c.owner_user_id IS NULL AND c.active=1 AND c.status='published';
DROP TEMPORARY TABLE y139_notes;
DROP TEMPORARY TABLE y139_pos;
DROP TEMPORARY TABLE y139_forms;
DROP TEMPORARY TABLE y139_entries;
DROP TEMPORARY TABLE y139_manual;
COMMIT;

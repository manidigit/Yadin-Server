SET NAMES utf8mb4;
CREATE TABLE concepts(id INTEGER PRIMARY KEY, public_id TEXT,owner_user_id INTEGER,active INTEGER DEFAULT 1,status TEXT DEFAULT 'published');
CREATE TABLE contents(concept_id INTEGER,language_code VARCHAR(12),content_type VARCHAR(24),content_text TEXT,translation_index INT DEFAULT 0);
CREATE TABLE concept_relations(public_id CHAR(36) CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci PRIMARY KEY,source_concept_id INTEGER,source_concept_public_id TEXT,target_concept_id INTEGER,target_concept_public_id TEXT,relation_type TEXT,is_bidirectional INT,confidence REAL,source TEXT,note VARCHAR(255),owner_user_id INT,deleted_at TEXT,version INT DEFAULT 1);
CREATE TABLE vocabulary_revisions(id INTEGER PRIMARY KEY AUTO_INCREMENT,revision_number INTEGER UNIQUE,seed_version TEXT,concept_count INT,changelog_fa TEXT,changelog_en TEXT,published_at TEXT);
CREATE TABLE vocabulary_changes(revision_id INT,concept_id INT,concept_public_id TEXT,operation TEXT,payload_json TEXT,created_at TEXT,UNIQUE(revision_id,concept_id));
INSERT INTO vocabulary_revisions(revision_number) VALUES(138);
INSERT INTO concepts(id,public_id) VALUES(1,'5ed2bd42-1288-45a2-b268-fa0569733b7b');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(1,'es','term','Traer'),(1,'fa','translation','ترجمه0');
INSERT INTO concepts(id,public_id) VALUES(2,'f278a1ab-7a31-4b46-b7b7-6b3f49933595');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(2,'es','term','Llevar'),(2,'fa','translation','ترجمه1');
INSERT INTO concepts(id,public_id) VALUES(3,'3');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(3,'es','term','beber'),(3,'fa','translation','ترجمه2');
INSERT INTO concepts(id,public_id) VALUES(4,'4');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(4,'es','term','Deber'),(4,'fa','translation','ترجمه3');
INSERT INTO concepts(id,public_id) VALUES(5,'5');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(5,'es','term','Pedir'),(5,'fa','translation','ترجمه4');
INSERT INTO concepts(id,public_id) VALUES(6,'6');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(6,'es','term','Preguntar'),(6,'fa','translation','ترجمه5');
INSERT INTO concepts(id,public_id) VALUES(7,'7');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(7,'es','term','vosotros abrid'),(7,'fa','translation','ترجمه6');
INSERT INTO concepts(id,public_id) VALUES(8,'8');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(8,'es','term','Abrir'),(8,'fa','translation','ترجمه7');
INSERT INTO concepts(id,public_id) VALUES(9,'9');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(9,'es','term','la ropa'),(9,'fa','translation','ترجمه8');
INSERT INTO concepts(id,public_id) VALUES(10,'10');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(10,'es','term','la roca'),(10,'fa','translation','ترجمه9');
INSERT INTO concepts(id,public_id) VALUES(11,'11');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(11,'es','term','café'),(11,'fa','translation','ترجمه10');
INSERT INTO concepts(id,public_id) VALUES(12,'12');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(12,'es','term','Cafetera'),(12,'fa','translation','ترجمه11');
INSERT INTO concepts(id,public_id) VALUES(13,'13');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(13,'es','term','café'),(13,'fa','translation','ترجمه12');
INSERT INTO concepts(id,public_id) VALUES(14,'14');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(14,'es','term','Pa'),(14,'fa','translation','ترجمه13');
INSERT INTO concepts(id,public_id) VALUES(15,'15');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(15,'es','term','para'),(15,'fa','translation','ترجمه14');
INSERT INTO concepts(id,public_id) VALUES(16,'16');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(16,'es','term','cumple'),(16,'fa','translation','ترجمه15');
INSERT INTO concepts(id,public_id) VALUES(17,'17');
INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(17,'es','term','El cumpleaños'),(17,'fa','translation','ترجمه16');
INSERT INTO concept_relations(public_id,source_concept_id,target_concept_id,relation_type,is_bidirectional,source,note,owner_user_id) VALUES
('dd4d8311-cbc2-4ef5-932c-62e34e1cb679',1,2,'SYNONYM',1,'SEED','معنی مشترک: پوشیدن',NULL),
('5fafe8db-f1eb-4016-b820-2a2aa24b9541',1,2,'ANTONYM',1,'SEED','متضاد',NULL),
('g',3,4,'CONTRAST',1,'SEED','تشابه املایی / تلفظی',NULL),
('private',3,4,'CONTRAST',1,'SEED','تشابه املایی / تلفظی',8),
('reverse',10,9,'RELATED_TO',1,'SEED','old',NULL);
UPDATE concepts SET owner_user_id=18 WHERE id=16;

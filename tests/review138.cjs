const { DatabaseSync } = require('node:sqlite');
const assert = require('node:assert/strict');
const db = new DatabaseSync(':memory:');
const src = require('node:fs').readFileSync(process.argv[2], 'utf8');
const sql = src.replaceAll(' DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci','').replace('START TRANSACTION','BEGIN').replaceAll('DROP TEMPORARY','DROP')
 .replaceAll('UTC_TIMESTAMP()', 'CURRENT_TIMESTAMP').replaceAll('LAST_INSERT_ID()', '(SELECT MAX(id) FROM vocabulary_revisions)')
 .replaceAll('CHAR_LENGTH(', 'LENGTH(').replaceAll('GREATEST(', 'MAX(').replaceAll('LEAST(', 'MIN(')
 .replace(/UPDATE concept_relations r JOIN y138_updates[^;]*?WHERE r.source/, `UPDATE concept_relations AS r SET relation_type=u.kind,note=u.label,version=r.version+1 FROM y138_updates u WHERE r.public_id=u.rid AND r.source`);
db.function('SUBSTRING_INDEX',(s,d,n)=>s?.split(d).slice(0,n).join(d)??null);
db.exec(`CREATE TABLE concepts(id INTEGER PRIMARY KEY, public_id TEXT,owner_user_id INTEGER,active INTEGER DEFAULT 1,status TEXT DEFAULT 'published');
CREATE TABLE contents(concept_id INTEGER,language_code TEXT,content_type TEXT,content_text TEXT,translation_index INT DEFAULT 0);
CREATE TABLE concept_relations(public_id TEXT PRIMARY KEY,source_concept_id INTEGER,source_concept_public_id TEXT,target_concept_id INTEGER,target_concept_public_id TEXT,relation_type TEXT,is_bidirectional INT,confidence REAL,source TEXT,note TEXT,owner_user_id INT,deleted_at TEXT,version INT DEFAULT 1);
CREATE TABLE vocabulary_revisions(id INTEGER PRIMARY KEY,revision_number INTEGER UNIQUE,seed_version TEXT,concept_count INT,changelog_fa TEXT,changelog_en TEXT,published_at TEXT);
CREATE TABLE vocabulary_changes(revision_id INT,concept_id INT,concept_public_id TEXT,operation TEXT,payload_json TEXT,created_at TEXT,UNIQUE(revision_id,concept_id));
INSERT INTO vocabulary_revisions(revision_number) VALUES(138);`);
const names=['Traer','Llevar','beber','Deber','Pedir','Preguntar','vosotros abrid','Abrir','la ropa','la roca','café','Cafetera','café','Pa','para','cumple','El cumpleaños'];
const ids=['5ed2bd42-1288-45a2-b268-fa0569733b7b','f278a1ab-7a31-4b46-b7b7-6b3f49933595'];
names.forEach((s,i)=>{
 db.prepare('INSERT INTO concepts(id,public_id) VALUES(?,?)').run(i+1,ids[i]||String(i+1));
 db.prepare("INSERT INTO contents(concept_id,language_code,content_type,content_text) VALUES(?,'es','term',?),(?,'fa','translation',?)").run(i+1,s,i+1,'ترجمه'+i);
});
db.exec(`INSERT INTO concept_relations(public_id,source_concept_id,target_concept_id,relation_type,is_bidirectional,source,note,owner_user_id) VALUES
('dd4d8311-cbc2-4ef5-932c-62e34e1cb679',1,2,'SYNONYM',1,'SEED','معنی مشترک: پوشیدن',NULL),
('5fafe8db-f1eb-4016-b820-2a2aa24b9541',1,2,'ANTONYM',1,'SEED','متضاد',NULL),
('g',3,4,'CONTRAST',1,'SEED','تشابه املایی / تلفظی',NULL),
('private',3,4,'CONTRAST',1,'SEED','تشابه املایی / تلفظی',8),
('reverse',10,9,'RELATED_TO',1,'SEED','old',NULL);
UPDATE concepts SET owner_user_id=18 WHERE id=16;`);
db.exec(sql);
const one=q=>Object.values(db.prepare(q).get())[0];
assert.equal(one('SELECT COUNT(*) FROM concept_relations'),7);
assert.equal(one("SELECT COUNT(*) FROM concept_relations WHERE relation_type='CONTRAST'"),4);
assert.equal(one("SELECT version FROM concept_relations WHERE public_id='private'"),1);
assert.equal(one("SELECT COUNT(*) FROM vocabulary_changes"),8);
assert.equal(one("SELECT MAX(revision_number) FROM vocabulary_revisions"),139);
assert.equal(one("SELECT COUNT(*) FROM concept_relations WHERE relation_type='INFLECTED_FORM' AND is_bidirectional=0"),1);
db.exec(sql);
assert.equal(one('SELECT COUNT(*) FROM vocabulary_changes'),8);
assert.equal(one('SELECT COUNT(*) FROM concept_relations'),7);
console.log('PASS revision, duplicates, reverse, private, ambiguous, direction, both endpoints, replay');

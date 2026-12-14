import csv
import sqlite3
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[2]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

class ReviewedRelations(unittest.TestCase):
    def test_patch(self):
        db = sqlite3.connect(':memory:')
        db.create_function('GREATEST',2,max)
        db.create_function('LAST_INSERT_ID',0,lambda: 1)
        db.create_function('CONCAT',2,lambda a,b:a+str(b))
        db.create_function('UTC_TIMESTAMP',0,lambda: '2026-12-12')
        db.executescript("""
        CREATE TABLE vocabulary_revisions(id INTEGER PRIMARY KEY,revision_number INTEGER,seed_version TEXT,concept_count INTEGER,changelog_fa TEXT,changelog_en TEXT,published_at TEXT);
        CREATE TABLE vocabulary_changes(revision_id INTEGER,concept_id INTEGER,concept_public_id TEXT,operation TEXT,payload_json TEXT,created_at TEXT);
        CREATE TABLE concepts(id INTEGER PRIMARY KEY, public_id TEXT UNIQUE,owner_user_id INTEGER,active INTEGER,status TEXT DEFAULT 'published');
        CREATE TABLE contents(concept_id INTEGER, language_code TEXT, content_text TEXT);
        CREATE TABLE concept_relations(public_id TEXT UNIQUE,source_concept_id INTEGER,source_concept_public_id TEXT,
          target_concept_id INTEGER,target_concept_public_id TEXT, relation_type TEXT,is_bidirectional INTEGER,
          confidence REAL,source TEXT,note TEXT,owner_user_id INTEGER,deleted_at TEXT,version INTEGER DEFAULT 1);
        """)
        with (ROOT/'archive/docs/review136/corrections.csv').open(encoding='utf8') as f:
            rows = list(csv.reader(f))
        self.assertEqual(len(rows),8)
        for i,(k,a,b,u,v,t,n,m) in enumerate(rows):
            for j,c,w in ((2*i,a,u),(2*i+1,b,v)):
                db.execute("INSERT INTO concepts(id,public_id,owner_user_id,active) VALUES (?,?,NULL,1)",(j,c))
                db.execute("INSERT INTO contents VALUES (?,'es',?)",(j,w))
            db.execute("INSERT INTO concept_relations VALUES (?,?,?,?,?,?,1,1,'SEED',?,NULL,NULL,1)",(k,2*i,a,2*i+1,b,t,n))
        patch = (ROOT/'database/migrations/010_reviewed_contrasts.sql').read_text(encoding='utf8')
        patch = patch.replace('START TRANSACTION','BEGIN').replace('DROP TEMPORARY TABLE','DROP TABLE')
        db.executescript("UPDATE concept_relations SET owner_user_id=1;"+patch)
        self.assertEqual(db.execute("SELECT SUM(version) FROM concept_relations").fetchone()[0],8)
        db.executescript("UPDATE concept_relations SET owner_user_id=NULL;"+patch+patch)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM vocabulary_revisions').fetchone()[0],1)
        self.assertEqual(db.execute('SELECT COUNT(*) FROM vocabulary_changes').fetchone()[0],16)
        for k,*_,note in rows:
            self.assertEqual(db.execute("SELECT relation_type,version,note FROM concept_relations WHERE public_id=?",(k,)).fetchone(),('CONTRAST',2,note))

        import re
        additions = re.findall(r"SELECT '([^']+)' AS rid, '([^']+)' AS aid, '([^']+)' AS bid, '([^']+)' AS lhs, '([^']+)' AS rhs",patch)
        self.assertEqual(len(additions),33)
        seen = {}
        for _,a,b,u,v in additions:
            for cid,word in ((a,u),(b,v)):
                if cid in seen: continue
                j = 100+len(seen)
                seen[cid] = j
                db.execute("INSERT INTO concepts VALUES (?,?,NULL,1,'published')",(j,cid))
                db.execute("INSERT INTO contents VALUES (?,'es',?)",(j,word))
        db.create_function("LAST_INSERT_ID",0,lambda: 2)
        db.executescript(patch+patch)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM concept_relations").fetchone()[0],41)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM vocabulary_revisions").fetchone()[0],2)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM vocabulary_changes WHERE revision_id=2").fetchone()[0],len(seen))

    def test_sounds(self):
        from scripts.confusables import sound
        for a,b in [('gira','jira'),('kilo','quilo'),('casa','kasa'),('cena','zena'),('hola','ola')]:
            self.assertEqual(sound(a),sound(b))
        for a,b in [('chico','cico'),('guerra','jerra'),('güero','guero'),('caza','casa'),('pero','perro'),('año','ano')]:
            self.assertNotEqual(sound(a),sound(b))
        self.assertEqual(sound('casa',True),sound('caza',True))

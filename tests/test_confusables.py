import csv
import sqlite3
import unittest

from scripts.confusables import CSV, candidates, reference, sql


class ContrastTests(unittest.TestCase):
    def test_scoring(self):
        words = {'cuarto','cuatro','año','ano','hola','ola','casa','caza','sí','si','calló','cayó'}
        scores = candidates(words)
        self.assertEqual(scores[('cuarto','cuatro')][0], 88)
        self.assertEqual(scores[('ano','año')][0], 60)
        self.assertEqual(scores[('hola','ola')][0], 85)
        self.assertEqual(scores[('casa','caza')][0], 75)
        self.assertEqual(scores[('si','sí')][0], 90)
        self.assertEqual(scores[('calló','cayó')][0], 75)

    def test_database_guards(self):
        with CSV.open(encoding='utf-8-sig', newline='') as f:
            rows = {r['concept_id']: r for r in csv.DictReader(f)}
        edges, report = reference(rows)
        self.assertTrue({'cuarto ↔ cuatro', 'pero ↔ perro', 'preciso ↔ precio'} <= set(edges.values()))
        self.assertIn(('ambiguous', 'peso', 'piso'), report)
        self.assertTrue(all(a < b for a,b in edges))
        db = sqlite3.connect(':memory:')
        db.executescript("""
        CREATE TABLE concepts(id INTEGER PRIMARY KEY, public_id TEXT UNIQUE,owner_user_id INTEGER,active INTEGER);
        CREATE TABLE contents(concept_id INTEGER, language_code TEXT, content_text TEXT);
        CREATE TABLE concept_relations(public_id TEXT UNIQUE,source_concept_id INTEGER,source_concept_public_id TEXT,
          target_concept_id INTEGER,target_concept_public_id TEXT, relation_type TEXT,is_bidirectional INTEGER,
          confidence REAL,source TEXT,note TEXT,owner_user_id INTEGER);
        """)
        mapping = {cid:i for i,cid in enumerate(rows,1)}
        db.executemany("INSERT INTO concepts VALUES (?,?,NULL,1)", [(i,c) for c,i in mapping.items()])
        db.executemany("INSERT INTO contents VALUES (?,'es',?)", [(i,rows[c]['spanish_text']) for c,i in mapping.items()])
        statement = sql(rows, edges)
        db.execute(statement)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM concept_relations").fetchone()[0], len(edges))
        db.execute("DELETE FROM concept_relations")
        a,b = next(iter(edges))
        db.execute("INSERT INTO concept_relations(source_concept_id,target_concept_id,relation_type) VALUES(?,?,'SYNONYM')",
                   (mapping[b],mapping[a]))
        db.execute(statement)
        db.execute(statement)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM concept_relations").fetchone()[0],len(edges))
        db.execute("DELETE FROM concept_relations")
        db.execute("UPDATE concepts SET owner_user_id=1 WHERE id=?", (mapping[a],))
        db.execute("UPDATE contents SET content_text='changed' WHERE concept_id=?", (mapping[b],))
        db.execute(statement)
        self.assertEqual(db.execute("SELECT COUNT(*) FROM concept_relations").fetchone()[0],
                         sum(a not in pair and b not in pair for pair in edges))

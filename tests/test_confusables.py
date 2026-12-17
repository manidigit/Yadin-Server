import csv
import sqlite3
import unittest

from pathlib import Path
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

        filtered = candidates({'oeste', 'peste', 'nueve', 'nuevo'})
        self.assertNotIn(('oeste', 'peste'), filtered)
        self.assertEqual(filtered[('nueve', 'nuevo')][0], 60)

    def test_database_guards(self):
        with CSV.open(encoding='utf-8-sig', newline='') as f:
            rows = {r['concept_id']: r for r in csv.DictReader(f)}
        edges, report = reference(rows)
        self.assertTrue({
            'cuarto ↔ cuatro',
            'pero ↔ perro',
            'preciso ↔ precio',
            'nueve ↔ nuevo',
            'noble ↔ nube',
            'mientras ↔ mentira',
        } <= set(edges.values()))
        self.assertIn(('ambiguous', 'peso', 'piso'), report)
        self.assertIn(('matched', 'noble', 'nube'), report)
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

    def test_migration_017_integrity(self):
        mig = Path(__file__).resolve().parents[1] / 'database/migrations/017_vocabulary_audit_and_relations_fix.sql'
        text = mig.read_text(encoding='utf8')
        self.assertIn('FROM (SELECT GREATEST(140, COALESCE(MAX(revision_number), 0)) + 1 AS n FROM vocabulary_revisions) v', text)
        self.assertNotIn('DELIMITER', text.upper())
        for forbidden in ('\u0633\u0627\u0645\u0627\u0646\u0647', '\u0628\u0627\u0633\u0646'):
            self.assertNotIn(forbidden, text)
        # Verify balanced single/double quotes and statement count matching MigrationRunner::splitSqlStatements
        stmts, cur = [], []
        in_s = in_d = in_lc = in_bc = False
        i, n = 0, len(text)
        while i < n:
            ch = text[i]
            nxt = text[i + 1] if i + 1 < n else ''
            if in_lc:
                if ch == '\n':
                    in_lc = False
                i += 1
                continue
            if in_bc:
                if ch == '*' and nxt == '/':
                    in_bc = False
                    i += 2
                    continue
                i += 1
                continue
            if not in_s and not in_d:
                if ch == '-' and nxt == '-':
                    in_lc = True
                    i += 2
                    continue
                if ch == '/' and nxt == '*':
                    in_bc = True
                    i += 2
                    continue
            if ch == "'" and not in_d and (i == 0 or text[i - 1] != '\\'):
                in_s = not in_s
            elif ch == '"' and not in_s and (i == 0 or text[i - 1] != '\\'):
                in_d = not in_d
            elif ch == ';' and not in_s and not in_d:
                t = ''.join(cur).strip()
                if t:
                    stmts.append(t)
                cur = []
                i += 1
                continue
            cur.append(ch)
            i += 1
        self.assertFalse(in_s or in_d or in_lc or in_bc)
        self.assertGreaterEqual(len(stmts), 50)
        self.assertEqual(stmts[0], 'START TRANSACTION')
        self.assertEqual(stmts[-1], 'COMMIT')


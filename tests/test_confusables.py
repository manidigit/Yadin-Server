import csv
import json
import re
import sqlite3
import unittest

from pathlib import Path
from scripts.confusables import candidates, sql


def split_sql_statements(text: str):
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
    return stmts, (in_s or in_d or in_lc or in_bc)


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
        rows = {
            '00000000-0000-0000-0000-000000000001': {'concept_id': '00000000-0000-0000-0000-000000000001', 'spanish_text': 'cuarto'},
            '00000000-0000-0000-0000-000000000002': {'concept_id': '00000000-0000-0000-0000-000000000002', 'spanish_text': 'cuatro'},
            '00000000-0000-0000-0000-000000000003': {'concept_id': '00000000-0000-0000-0000-000000000003', 'spanish_text': 'pero'},
            '00000000-0000-0000-0000-000000000004': {'concept_id': '00000000-0000-0000-0000-000000000004', 'spanish_text': 'perro'},
            '00000000-0000-0000-0000-000000000005': {'concept_id': '00000000-0000-0000-0000-000000000005', 'spanish_text': 'noble'},
            '00000000-0000-0000-0000-000000000006': {'concept_id': '00000000-0000-0000-0000-000000000006', 'spanish_text': 'nube'},
        }
        edges = {
            ('00000000-0000-0000-0000-000000000001', '00000000-0000-0000-0000-000000000002'): 'cuarto ↔ cuatro',
            ('00000000-0000-0000-0000-000000000003', '00000000-0000-0000-0000-000000000004'): 'pero ↔ perro',
            ('00000000-0000-0000-0000-000000000005', '00000000-0000-0000-0000-000000000006'): 'noble ↔ nube',
        }
        self.assertTrue(all(a < b for a, b in edges))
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
        stmts, unclosed = split_sql_statements(text)
        self.assertFalse(unclosed)
        self.assertGreaterEqual(len(stmts), 50)
        self.assertEqual(stmts[0], 'START TRANSACTION')
        self.assertEqual(stmts[-1], 'COMMIT')

    def test_migration_018_integrity_and_bundles(self):
        root = Path(__file__).resolve().parents[1]
        mig_text = (root / 'database/migrations/018_vocabulary_split_and_cleanup.sql').read_text(encoding='utf8')
        self.assertNotIn('DELIMITER', mig_text.upper())
        for forbidden in ('\u0633\u0627\u0645\u0627\u0646\u0647', '\u0628\u0627\u0633\u0646'):
            self.assertNotIn(forbidden, mig_text)
        self.assertIn("c.status = 'archived'", mig_text)
        self.assertIn('c.deleted_at = COALESCE(c.deleted_at, UTC_TIMESTAMP())', mig_text)
        stmts, unclosed = split_sql_statements(mig_text)
        self.assertFalse(unclosed)
        self.assertGreaterEqual(len(stmts), 20)
        self.assertEqual(stmts[0], 'SET NAMES utf8mb4')
        self.assertEqual(stmts[1], 'START TRANSACTION')
        self.assertEqual(stmts[-1], 'COMMIT')

        android_bundle = json.loads(
            (root / 'android-reference/app/src/main/assets/corrections/018.json').read_text(encoding='utf8')
        )

        web_js_text = (root / 'web/js/domain/correction018Data.js').read_text(encoding='utf8')
        for entry in android_bundle['entries']:
            self.assertIn(entry['sourceId'], web_js_text)
            for tgt in entry['targets']:
                self.assertIn(tgt['id'], web_js_text)
                self.assertIn(tgt['es'], web_js_text)

        ops_ids = set(re.findall(r"\('([0-9a-f-]{36})',\s*'[^']+',\s*'[^']+',\s*[01],\s*[01]\)", mig_text))
        new_ids = set(re.findall(r"\('([0-9a-f-]{36})',\s*'[0-9a-f-]{36}',\s*'[^']+'\)", mig_text))
        deact_ids = set(re.findall(r"\('([0-9a-f-]{36})',\s*'[^']+',\s*'[0-9a-f-]{36}'\)", mig_text))
        self.assertEqual(len(new_ids), 32)
        preexisting_targets = {'517d74dd-453b-4eb7-bea7-d361f03346e7'}
        for entry in android_bundle['entries']:
            sid = entry['sourceId']
            if entry.get('deactivated'):
                self.assertIn(sid, deact_ids)
            else:
                self.assertIn(sid, ops_ids)
            for tgt in entry['targets']:
                if tgt['id'] != sid and not entry.get('deactivated'):
                    self.assertTrue(tgt['id'] in new_ids or tgt['id'] in preexisting_targets, tgt['id'])

        for fa_txt in re.findall(r"\('[0-9a-f-]{36}',\s*\d+,\s*'([^']+)'\)", mig_text):
            self.assertNotIn('\u200b', fa_txt)
            self.assertNotIn('\u064a', fa_txt)
            self.assertNotIn('\u0649', fa_txt)
            self.assertNotIn('\u0643', fa_txt)
            self.assertNotIn('  ', fa_txt)



import csv
import re
import unittest
from pathlib import Path
from scripts.classify_20_stages import classify_item, load_manual_stages


ROOT = Path(__file__).resolve().parent.parent
CSV_PATH = ROOT / "docs" / "learning-priority" / "priority-matches-20-stages.csv"
MIGRATION_018_PATH = ROOT / "database" / "migrations" / "018_vocabulary_split_and_cleanup.sql"
LEGACY_ARCHIVED_GLOBAL_IDS = (
    "27bc6876-2c5c-499b-86cd-3b9aad6bad5f",
    "d12cda86-9f2c-44bf-bdfe-df11d3f2c23f",
    "cf9f0b43-11e7-407c-886e-2bfeaad3fba8",
    "32eacec1-3d9d-486c-a39d-083179ac4bd0",
    "21a9bd73-040a-4f55-9c4e-8f2bc361df51",
    "fe0e877d-45f9-4568-af0d-76eab12cfb95",
    "f9e175f0-6c6e-4dc0-bf27-9731a38855a1",
    "00d283de-5b0a-404b-aef4-a6addad3e75c",
    "07d95ff5-17d8-410d-8451-bf2dc52f2a4f",
    "8ee1ac79-3864-4912-a3e0-d8350ea8377c",
    "a6cab207-5c66-4ea5-a120-0967ad4b960e",
    "d30dcf18-a755-4c38-9589-6ba3777094c5",
    "31abe1fc-5378-4bc9-bc20-c0aec9d417c1",
    "071d9972-0066-448c-9035-950b67a35ade",
    "6fd4739b-d4bc-42ae-a942-fe82dbca731c",
    "44ff3c5e-4b60-453d-98ff-cccef0c22367",
    "a2121db6-c4e4-4431-abe6-420c08946bc1",
    "3245bebf-2eca-4cdb-a154-78a9a3620d8f",
    "950176db-a162-40c2-94f6-8dcd4913ace6",
    "7e9a8589-e5a9-4cdc-931a-b4636621282a",
    "f13e2b3b-eb4e-40f6-8705-14d452de9875",
    "877c362e-8982-4a17-89eb-6336cffcb68f",
    "569327be-7849-47e1-abd4-dda2b6f22dde",
    "bc7600d0-dcd1-48c7-9637-5609eee257fc",
    "4afc1033-4cac-4e5b-95a8-c7cc45f7c40e",
    "aca38c3c-f6e3-4845-a48d-40b35ebbf2b2",
)


class StageTest(unittest.TestCase):
    def stage(self, text, phrase=False):
        item = dict(id='sample', contents=[dict(languageCode='es', text=text)],
                    defaultDifficulty='MEDIUM' if phrase else 'VERY_HARD',
                    entryType='PHRASE' if phrase else 'WORD', categoryId=1)
        return classify_item(item, {1: 'کار و شغل'}, {}, {}, {'plutonio': 20})

    def test_articles(self):
        for word in ['el / la alguacil', 'El/La alguacil', 'el alguacil / la alguacil', 'el alguacil', 'alguacil']:
            self.assertEqual(self.stage(word), 18)
        for word in ['el', 'él / ella', 'un / una']:
            self.assertEqual(self.stage(word), 1)
        self.assertEqual(self.stage('El/La paciente'), 3)
        self.assertEqual(self.stage('El paciente / la paciente'), 3)

    def test_ceiling(self):
        self.assertEqual(self.stage('añadir agua plutonio', True), 20)

    def test_manual(self):
        self.assertEqual(len(load_manual_stages()), 512)

    def test_snapshot_catalog_syncs_migrations_017_and_018(self):
        with CSV_PATH.open(encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))

        self.assertEqual(len(rows), 13465)
        stage_by_id = {row["concept_id"]: int(row["stage"]) for row in rows}
        self.assertEqual(len(stage_by_id), 13465)
        self.assertTrue(all(1 <= stage <= 20 for stage in stage_by_id.values()))

        sql18 = MIGRATION_018_PATH.read_text(encoding="utf-8")
        match = re.search(r"INSERT INTO y018_new.*?VALUES(.*?);", sql18, re.S)
        self.assertIsNotNone(match)
        new_ids = re.findall(r"\('([0-9a-f-]{36})'", match.group(1))
        self.assertEqual(len(new_ids), 32)
        for cid in new_ids:
            self.assertIn(cid, stage_by_id)

        self.assertEqual(stage_by_id["5c67ca75-7cfc-5335-ab2a-35460ba29af1"], 14)
        self.assertEqual(stage_by_id["517d74dd-453b-4eb7-bea7-d361f03346e7"], 1)

        for archived_id in LEGACY_ARCHIVED_GLOBAL_IDS:
            self.assertNotIn(archived_id, stage_by_id)

    def test_migration_020_expands_all_abbreviated_gender_forms(self):
        mig20 = (ROOT / "database" / "migrations" / "020_expand_abbreviated_gender_forms.sql").read_text(encoding="utf-8")
        pairs = re.findall(r"\('([0-9a-f-]{36})',\s*'((?:[^']|'')*)',\s*'((?:[^']|'')*)'\)", mig20)
        self.assertEqual(len(pairs), 400)

        with CSV_PATH.open(encoding="utf-8") as handle:
            rows = list(csv.DictReader(handle))
        text_by_id = {row["concept_id"]: row["spanish_text"] for row in rows}

        self.assertEqual(text_by_id["ab5111a5-e6f3-56f4-8b97-1c46b520e5f6"], "robado / robada")
        self.assertEqual(text_by_id["6e9dc0a0-13aa-4f14-a7c3-11924d124b10"], "El conserje / la conserje")
        self.assertEqual(text_by_id["b199280b-d428-5fa7-9a32-8bbbdea7a98a"], "irlandés / irlandesa")
        self.assertEqual(text_by_id["59a238f7-d769-514f-b239-e772e72aaee7"], "doscientos / doscientas")

        for cid, old_es, new_es in pairs:
            old_es = old_es.replace("''", "'")
            new_es = new_es.replace("''", "'")
            self.assertNotEqual(old_es, new_es)
            self.assertEqual(text_by_id.get(cid), new_es)

        compact = [r["spanish_text"] for r in rows if re.search(r"\S/\S", r["spanish_text"]) and "km/h" not in r["spanish_text"]]
        self.assertEqual(compact, [])



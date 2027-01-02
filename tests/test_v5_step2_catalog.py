"""Step 2 bilingual catalog, UUID parity, migration 021 static checks, and seed backfill tests."""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import sqlite3
import sys
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))

import generate_catalog_ambiguity_report as audit_script

MIGRATION_021 = ROOT / "database" / "migrations" / "021_bilingual_concepts_and_translations.sql"
PHP_UUID = ROOT / "src" / "Support" / "Uuid.php"
KOTLIN_SUPPORT = (
    ROOT
    / "android-reference"
    / "app"
    / "src"
    / "main"
    / "java"
    / "com"
    / "manidigit"
    / "yadin"
    / "data"
    / "local"
    / "database"
    / "BilingualCatalogSupport.kt"
)
SEED_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json"
SEED_GZ_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json.gz"


def mariadb_style_uuid_v5(seed: str) -> str:
    """Exact mirror of MariaDB 021 SQL SHA1 + ELT(LOCATE(...)) formula."""
    h = hashlib.sha1(seed.encode("utf-8")).hexdigest().lower()
    variant_map = dict(zip("0123456789abcdef", "89ab89ab89ab89ab"))
    return f"{h[0:8]}-{h[8:12]}-5{h[13:16]}-{variant_map[h[16]]}{h[17:20]}-{h[20:32]}"


class TestStep2BilingualCatalog(unittest.TestCase):
    def test_deterministic_uuid_v5_parity_across_specs(self) -> None:
        samples = [
            "خانه",
            "کتاب",
            "می‌روم",
            "میروم",
            "سلام، خوبی؟",
            "آب / آب‌وهوا",
            "el / la",
        ]
        for text in samples:
            seed_fa = f"yadin:deterministic:fa:0:{text}"
            py_id = audit_script.deterministic_fa_id(0, text)
            sql_id = mariadb_style_uuid_v5(seed_fa)
            self.assertEqual(py_id, sql_id, f"FA UUID mismatch for {text}")
            self.assertRegex(
                py_id,
                r"^[0-9a-f]{8}-[0-9a-f]{4}-5[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$",
            )

            es_id = "11111111-2222-3333-4444-555555555555"
            seed_tr = f"yadin:deterministic:tr:0:{es_id.lower()}:{py_id.lower()}"
            self.assertEqual(
                audit_script.deterministic_tr_id(0, es_id, py_id),
                mariadb_style_uuid_v5(seed_tr),
            )

        # Verify PHP and Kotlin seed prefixes match
        php_src = PHP_UUID.read_text(encoding="utf-8")
        kt_src = KOTLIN_SUPPORT.read_text(encoding="utf-8")
        self.assertIn("yadin:deterministic:{$lang}:{$scopeKey}:{$cleanText}", php_src)
        self.assertIn("yadin:deterministic:tr:", php_src)
        self.assertIn("yadin:deterministic:fa:$key:$cleanedFaText", kt_src)
        self.assertIn("yadin:deterministic:tr:$key:", kt_src)
        self.assertIn("ELT(LOCATE(SUBSTR(fa_agg.h, 17, 1)", MIGRATION_021.read_text(encoding="utf-8"))

    def test_migration_021_static_safety(self) -> None:
        sql = MIGRATION_021.read_text(encoding="utf-8")
        # MariaDB MigrationRunner compatibility: no DELIMITER, no SHOW TABLES LIKE
        self.assertIsNone(re.search(r"\bDELIMITER\b", sql, re.IGNORECASE))
        self.assertIsNone(re.search(r"SHOW\s+TABLES\s+LIKE", sql, re.IGNORECASE))

        # Required structures
        for required in [
            "owner_scope_key",
            "language_code",
            "utf8mb4_bin",
            "active_unique_hash",
            "CREATE TABLE IF NOT EXISTS translations",
            "CREATE TABLE IF NOT EXISTS catalog_id_mappings",
            "CREATE TABLE IF NOT EXISTS catalog_ambiguity_audit",
            "uq_concepts_active_scope_lang_hash",
            "uq_translations_scope_pair",
            "idx_concept_relations_target_type",
            "'COMPOUND_FA'",
            "'ZWNJ_PAIR'",
        ]:
            self.assertIn(required, sql, f"Missing required clause in 021: {required}")

        # Must never alter user progress tables
        for forbidden_alter in [
            "ALTER TABLE learning_states",
            "ALTER TABLE difficulty_states",
            "ALTER TABLE review_history",
            "ALTER TABLE review_sessions",
            "ALTER TABLE focus_concepts",
        ]:
            self.assertNotIn(forbidden_alter, sql)

    def test_live_seed_rev144_sqlite_backfill_and_idempotency(self) -> None:
        if SEED_GZ_PATH.exists():
            with gzip.open(SEED_GZ_PATH, "rt", encoding="utf-8") as fh:
                raw = json.load(fh)
        elif SEED_PATH.exists():
            raw = json.loads(SEED_PATH.read_text(encoding="utf-8"))
        else:
            self.fail(f"Seed missing at {SEED_GZ_PATH} and {SEED_PATH}; run scripts/prepare_seed.py first.")
        meta = raw.get("metadata") or {}
        payload = raw.get("data") or raw.get("payloads", {}).get("VOCABULARY") or raw
        schema_version = int(meta.get("schemaVersion") or 1)
        concepts = payload["concepts"]
        contents = payload.get("contents") or []
        translations_v2 = payload.get("translations") or []
        relations = payload["relations"]

        if schema_version >= 2:
            es_concepts = [c for c in concepts if (c.get("languageCode") or "").lower() == "es"]
            fa_concepts = [c for c in concepts if (c.get("languageCode") or "").lower() == "fa"]
            self.assertEqual(len(contents), 0, "v2 catalog must not ship redundant contents array")
            self.assertEqual(len(payload.get("difficultyStates") or []), 0, "v2 catalog must not ship difficultyStates")
            self.assertEqual(len(es_concepts), 13833)
            self.assertEqual(len(fa_concepts), 24961)
            self.assertEqual(len(translations_v2), 29539)
            self.assertEqual(len(relations), 19533)
            self.assertEqual(sum(1 for t in translations_v2 if (t.get("note") or "").strip()), 3505)
            self.assertEqual(sum(1 for c in es_concepts if (c.get("note") or "").strip()), 3226)
            self.assertTrue(all(1 <= c["priorityStage"] <= 20 for c in fa_concepts if c.get("priorityStage") is not None))
            es_ids = {c["id"] for c in es_concepts}
            fa_ids = {c["id"] for c in fa_concepts}
            all_ids = es_ids | fa_ids
            self.assertTrue(all(t["esId"] in es_ids and t["faId"] in fa_ids for t in translations_v2))
            self.assertTrue(all(r["sourceConceptId"] in all_ids and r["targetConceptId"] in all_ids for r in relations))
            self.assertEqual(len(payload.get("idAliases") or []), 1336)
            return

        conn = sqlite3.connect(":memory:")
        conn.execute("PRAGMA foreign_keys = ON")
        conn.executescript(
            """
            CREATE TABLE concepts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_user_id INTEGER NULL,
                owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
                language_code TEXT NOT NULL DEFAULT 'es',
                full_text TEXT COLLATE BINARY NULL,
                entry_type TEXT NOT NULL DEFAULT 'WORD',
                active INTEGER NOT NULL DEFAULT 1,
                deleted_at TEXT NULL
            );
            CREATE UNIQUE INDEX uq_concepts_active_scope_lang_text
                ON concepts (owner_scope_key, language_code, full_text)
                WHERE deleted_at IS NULL AND active = 1 AND full_text IS NOT NULL;

            CREATE TABLE translations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_user_id INTEGER NULL,
                owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,
                es_id INTEGER NOT NULL,
                fa_id INTEGER NOT NULL,
                es_public_id TEXT NOT NULL,
                fa_public_id TEXT NOT NULL,
                es_order INTEGER NOT NULL DEFAULT 0,
                fa_order INTEGER NOT NULL DEFAULT 0,
                note TEXT NULL,
                source TEXT NOT NULL DEFAULT 'SEED',
                deleted_at TEXT NULL,
                UNIQUE (owner_scope_key, es_id, fa_id),
                FOREIGN KEY (es_id) REFERENCES concepts(id) ON DELETE CASCADE,
                FOREIGN KEY (fa_id) REFERENCES concepts(id) ON DELETE CASCADE
            );

            CREATE TABLE concept_relations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_scope_key INTEGER NOT NULL DEFAULT 0,
                source_concept_id INTEGER NOT NULL,
                target_concept_id INTEGER NOT NULL,
                relation_type TEXT NOT NULL,
                is_bidirectional INTEGER NOT NULL DEFAULT 0,
                UNIQUE (owner_scope_key, source_concept_id, target_concept_id, relation_type)
            );
            """
        )

        # Insert ES concepts
        es_text_map: dict[str, str] = {}
        for ct in sorted(contents, key=lambda r: (r["conceptId"], r.get("translationIndex", 0), r["id"])):
            if ct["languageCode"].lower() != "fa" and ct["conceptId"] not in es_text_map:
                es_text_map[ct["conceptId"]] = audit_script.clean_text_v5(ct["text"])

        conn.executemany(
            "INSERT INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, active) VALUES (?, NULL, 'es', ?, ?, ?)",
            [
                (
                    c["id"],
                    es_text_map.get(c["id"], ""),
                    c.get("entryType", "WORD"),
                    1 if c.get("active", True) else 0,
                )
                for c in concepts
            ],
        )
        es_row_id_by_pub = dict(conn.execute("SELECT public_id, id FROM concepts WHERE language_code = 'es'").fetchall())

        def run_backfill_once() -> None:
            fa_rows = []
            tr_rows = []
            for ct in contents:
                if ct["languageCode"].lower() != "fa":
                    continue
                es_pub = ct["conceptId"]
                es_row_id = es_row_id_by_pub.get(es_pub)
                if es_row_id is None:
                    continue
                cleaned_fa = audit_script.clean_text_v5(ct["text"])
                if not cleaned_fa:
                    continue
                fa_pub = audit_script.deterministic_fa_id(0, cleaned_fa)
                fa_rows.append((fa_pub, cleaned_fa))
            conn.executemany(
                "INSERT OR IGNORE INTO concepts (public_id, owner_user_id, language_code, full_text, entry_type, active) VALUES (?, NULL, 'fa', ?, 'WORD', 1)",
                fa_rows,
            )
            fa_row_id_by_pub = dict(conn.execute("SELECT public_id, id FROM concepts WHERE language_code = 'fa'").fetchall())
            for ct in contents:
                if ct["languageCode"].lower() != "fa":
                    continue
                es_pub = ct["conceptId"]
                es_row_id = es_row_id_by_pub.get(es_pub)
                if es_row_id is None:
                    continue
                cleaned_fa = audit_script.clean_text_v5(ct["text"])
                if not cleaned_fa:
                    continue
                fa_pub = audit_script.deterministic_fa_id(0, cleaned_fa)
                fa_row_id = fa_row_id_by_pub[fa_pub]
                tr_pub = audit_script.deterministic_tr_id(0, es_pub, fa_pub)
                note = (ct.get("notes") or ct.get("note") or "")
                note = note.strip() or None
                tr_rows.append((tr_pub, es_row_id, fa_row_id, es_pub, fa_pub, ct.get("translationIndex", 0), note))
            conn.executemany(
                """
                INSERT INTO translations (public_id, owner_user_id, es_id, fa_id, es_public_id, fa_public_id, es_order, note)
                VALUES (?, NULL, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(owner_scope_key, es_id, fa_id) DO UPDATE SET
                    es_order = MIN(translations.es_order, excluded.es_order),
                    note = COALESCE(translations.note, excluded.note)
                """,
                tr_rows,
            )

        run_backfill_once()
        es_count_1 = conn.execute("SELECT COUNT(*) FROM concepts WHERE language_code = 'es'").fetchone()[0]
        fa_count_1 = conn.execute("SELECT COUNT(*) FROM concepts WHERE language_code = 'fa'").fetchone()[0]
        tr_count_1 = conn.execute("SELECT COUNT(*) FROM translations").fetchone()[0]
        note_count_1 = conn.execute("SELECT COUNT(*) FROM translations WHERE note IS NOT NULL").fetchone()[0]

        # Re-run to verify idempotency
        run_backfill_once()
        self.assertEqual(es_count_1, conn.execute("SELECT COUNT(*) FROM concepts WHERE language_code = 'es'").fetchone()[0])
        self.assertEqual(fa_count_1, conn.execute("SELECT COUNT(*) FROM concepts WHERE language_code = 'fa'").fetchone()[0])
        self.assertEqual(tr_count_1, conn.execute("SELECT COUNT(*) FROM translations").fetchone()[0])
        self.assertEqual(note_count_1, conn.execute("SELECT COUNT(*) FROM translations WHERE note IS NOT NULL").fetchone()[0])

        # Verify baseline counts: exact on rev-144 or rev-149 snapshot, non-shrinking on newer live seeds
        meta_path = SEED_PATH.parent / "seed_meta.json"
        seed_meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
        seed_rev = int(seed_meta.get("seedRevision") or 0)
        is_rev144_snapshot = seed_rev == 144 and len(relations) == 17586
        is_rev149_snapshot = seed_rev == 149 and len(relations) == 19139
        if is_rev144_snapshot:
            self.assertEqual(es_count_1, 13457)
            self.assertEqual(fa_count_1, 25037)
            self.assertEqual(tr_count_1, 29183)
            self.assertEqual(note_count_1, 75)
        elif is_rev149_snapshot:
            self.assertEqual(es_count_1, 13834)
            self.assertEqual(fa_count_1, 25005)
            self.assertEqual(tr_count_1, 29540)
            self.assertEqual(note_count_1, 2409)
        elif seed_rev == 150:
            self.assertEqual((es_count_1, fa_count_1, tr_count_1, note_count_1), (13833, 24961, 29539, 3505))
            self.assertEqual(len(relations), 19533)
            links = [r for r in contents if r["languageCode"] == "fa"]
            self.assertEqual(len({r["faId"] for r in links}), 24961)
            self.assertEqual(len({r["translationId"] for r in links}), 29539)
            self.assertTrue(all(1 <= r["faStage"] <= 20 for r in links))
        else:
            self.assertGreaterEqual(es_count_1, 13457)
            self.assertGreaterEqual(fa_count_1, 25000)
            self.assertGreaterEqual(tr_count_1, 29183)
            self.assertGreaterEqual(note_count_1, 75)

        # Verify canonical symmetric relation check
        reversed_sym = sum(
            1
            for r in relations
            if r.get("relationType") in audit_script.SYMMETRIC_RELATIONS
            and r.get("sourceConceptId", "") > r.get("targetConceptId", "")
        )
        if is_rev144_snapshot:
            self.assertEqual(reversed_sym, 43)
        elif is_rev149_snapshot:
            self.assertEqual(reversed_sym, 2911)
        else:
            self.assertGreaterEqual(reversed_sym, 0)
            self.assertLessEqual(reversed_sym, len(relations))

        conn.close()


if __name__ == "__main__":
    unittest.main()

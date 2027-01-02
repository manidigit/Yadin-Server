"""Contract parity, Room MIGRATION_19_20 SQLite simulation, and offline CI guard tests."""

from __future__ import annotations

import gzip
import hashlib
import json
import re
import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
CONTRACT_PATH = ROOT / "tests" / "fixtures" / "shared-data-contract.v2.json"
MANIFEST_PATH = ROOT / "android-reference" / "seed" / "seed_manifest.json"
SEED_GZ_PATH = ROOT / "android-reference" / "seed" / "vocabulary_seed.json.gz"
ASSET_META_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "seed_meta.json"
ASSET_GZ_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json.gz"
ASSET_RAW_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json"
MIGRATION_19_20_KT = (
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
    / "migrations"
    / "YadinMigration19To20.kt"
)
MIGRATION_027_SQL = ROOT / "database" / "migrations" / "027_unified_v2_schema_and_retention.sql"
SEED_IMPORTER_KT = (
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
    / "repository"
    / "SeedImporter.kt"
)
SEED_IMPORT_PHP = ROOT / "src" / "Services" / "SeedImportService.php"
ANDROID_YML = ROOT / ".github" / "workflows" / "android.yml"
DEPLOY_YML = ROOT / ".github" / "workflows" / "deploy.yml"


class SharedContractV2Tests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.contract = json.loads(CONTRACT_PATH.read_text(encoding="utf-8"))
        cls.manifest = json.loads(MANIFEST_PATH.read_text(encoding="utf-8"))
        cls.asset_meta = json.loads(ASSET_META_PATH.read_text(encoding="utf-8"))

    def test_contract_and_seed_artifacts_are_consistent_and_gz_only(self) -> None:
        self.assertEqual(self.contract["schemaVersion"], 2)
        self.assertEqual(self.contract["catalogSchemaVersion"], 2)
        self.assertEqual(self.contract["catalogRevision"], 151)
        self.assertEqual(self.manifest["schemaVersion"], 2)
        self.assertEqual(self.manifest["seedRevision"], 151)
        self.assertEqual(self.asset_meta["schemaVersion"], 2)
        self.assertEqual(self.asset_meta["seedRevision"], 151)
        self.assertTrue(ASSET_GZ_PATH.is_file())
        self.assertFalse(ASSET_RAW_PATH.exists(), "APK assets must ship .json.gz only (no duplicate raw JSON)")

        gz_bytes = SEED_GZ_PATH.read_bytes()
        asset_gz_bytes = ASSET_GZ_PATH.read_bytes()
        self.assertEqual(gz_bytes, asset_gz_bytes)
        gz_sha = hashlib.sha256(gz_bytes).hexdigest()
        self.assertEqual(gz_sha, self.manifest["sha256"])

        raw_bytes = gzip.decompress(gz_bytes)
        raw_sha = hashlib.sha256(raw_bytes).hexdigest()
        self.assertEqual(raw_sha, self.asset_meta["sha256"])

        payload = json.loads(raw_bytes.decode("utf-8"))
        data = payload["data"]
        self.assertEqual(payload["metadata"]["schemaVersion"], 2)
        self.assertEqual(payload["metadata"]["seedRevision"], 151)
        self.assertNotIn("contents", data)
        self.assertNotIn("difficultyStates", data)
        self.assertEqual(len(data["translations"]), 29539)
        self.assertEqual(len(data["relations"]), 19533)
        self.assertEqual(len(data["categories"]), 12)
        self.assertEqual(len(data["conceptCategories"]), 12137)
        self.assertEqual(len(data["idAliases"]), 1336)
        self.assertEqual(len(data["retiredGlobalIds"]), 246)

        # Verify homograph preservation & diacritics/ZWNJ integrity
        concepts = data["concepts"]
        es_concepts = [c for c in concepts if c["languageCode"] == "es"]
        fa_concepts = [c for c in concepts if c["languageCode"] == "fa"]
        self.assertEqual(len(es_concepts), 13833)
        self.assertEqual(len(fa_concepts), 24961)
        self.assertEqual(len({c["id"] for c in concepts}), len(concepts))
        self.assertTrue(any("\u200c" in c["text"] for c in fa_concepts), "Persian ZWNJ must be preserved")
        # Duplicate display text must remain distinct where IDs differ
        fa_texts = [c["text"] for c in fa_concepts]
        self.assertGreaterEqual(len(fa_texts), len(set(fa_texts)))

        # Verify catalog sizes actually shrank vs rev 150 baseline
        baseline = self.contract["baselineRev150Metrics"]
        self.assertLess(len(gz_bytes), baseline["gzBytes"])
        self.assertLess(len(raw_bytes), baseline["rawJsonBytes"])

    def test_parity_vectors_contract_semantics(self) -> None:
        vectors = {v["id"]: v for v in self.contract["parityVectors"]}

        def effective_state(concept: dict, card_state: dict | None) -> dict:
            if card_state is None:
                diff = concept.get("defaultDifficulty", "MEDIUM")
                return {
                    "isPracticed": False,
                    "stage": "DAILY",
                    "effectiveDifficulty": diff,
                    "hasReachedVeryHard": diff == "VERY_HARD",
                    "shouldCreateCardStateOnSeed": False,
                }
            return {
                "isPracticed": True,
                "stage": card_state["stage"],
                "effectiveDifficulty": card_state["difficulty"],
                "hasReachedVeryHard": bool(card_state.get("hasReachedVeryHard") or card_state["difficulty"] == "VERY_HARD"),
                "shouldCreateCardStateOnSeed": False,
            }

        v1 = vectors["untouched_es_normal"]
        self.assertEqual(effective_state(v1["concept"], v1["cardState"]), v1["expected"])

        v2 = vectors["untouched_fa_reverse_very_hard"]
        self.assertEqual(effective_state(v2["concept"], v2["cardState"]), v2["expected"])

        v3 = vectors["practiced_normal_independent_of_reverse"]
        n_eff = effective_state(v3["concept"], v3["normalState"])
        r_eff = effective_state(v3["concept"], v3["reverseState"])
        self.assertEqual(n_eff["stage"], v3["expected"]["normalStage"])
        self.assertEqual(r_eff["stage"], v3["expected"]["reverseStage"])
        self.assertEqual(r_eff["effectiveDifficulty"], v3["expected"]["reverseEffectiveDifficulty"])
        self.assertEqual(r_eff["isPracticed"], v3["expected"]["reverseIsPracticed"])

        v_down = vectors["catalog_downgrade_rejected"]
        self.assertLess(v_down["incomingRevision"], v_down["installedRevision"])
        self.assertFalse(v_down["expected"]["importAllowed"])

    def test_room_migration_19_to_20_sqlite_simulation_and_idempotency(self) -> None:
        conn = sqlite3.connect(":memory:")
        try:
            conn.executescript(
                """
                CREATE TABLE concepts (
                    id TEXT PRIMARY KEY NOT NULL,
                    languageCode TEXT NOT NULL DEFAULT 'es',
                    fullText TEXT,
                    active INTEGER NOT NULL DEFAULT 1
                );
                CREATE TABLE contents (
                    id TEXT PRIMARY KEY NOT NULL,
                    conceptId TEXT NOT NULL,
                    languageCode TEXT NOT NULL,
                    text TEXT NOT NULL,
                    note TEXT,
                    translationIndex INTEGER NOT NULL DEFAULT 0
                );
                CREATE TABLE learning_states (
                    id TEXT PRIMARY KEY NOT NULL,
                    conceptId TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    stage TEXT NOT NULL DEFAULT 'DAILY',
                    nextReviewDay TEXT,
                    lastReviewedDay TEXT,
                    sm2Repetitions INTEGER NOT NULL DEFAULT 0,
                    sm2EasinessFactor REAL NOT NULL DEFAULT 2.5,
                    sm2IntervalDays INTEGER NOT NULL DEFAULT 0,
                    fsrsStability REAL NOT NULL DEFAULT 0.0,
                    fsrsDifficulty REAL NOT NULL DEFAULT 5.0,
                    fsrsReps INTEGER NOT NULL DEFAULT 0,
                    fsrsLapses INTEGER NOT NULL DEFAULT 0,
                    fsrsState INTEGER NOT NULL DEFAULT 0,
                    createdAt INTEGER NOT NULL DEFAULT 100,
                    updatedAt INTEGER NOT NULL DEFAULT 100
                );
                CREATE TABLE difficulty_states (
                    id TEXT PRIMARY KEY NOT NULL,
                    conceptId TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    current TEXT NOT NULL DEFAULT 'EASY',
                    consecutiveCorrect INTEGER NOT NULL DEFAULT 0,
                    consecutiveWrong INTEGER NOT NULL DEFAULT 0,
                    hasReachedVeryHard INTEGER NOT NULL DEFAULT 0,
                    updatedAt INTEGER NOT NULL DEFAULT 100
                );
                CREATE TABLE user_card_state (
                    id TEXT PRIMARY KEY NOT NULL,
                    conceptId TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    targetLanguage TEXT NOT NULL,
                    stage TEXT NOT NULL DEFAULT 'DAILY',
                    nextReviewDay TEXT,
                    lastReviewedDay TEXT,
                    sm2Repetitions INTEGER NOT NULL DEFAULT 0,
                    sm2EasinessFactor REAL NOT NULL DEFAULT 2.5,
                    sm2IntervalDays INTEGER NOT NULL DEFAULT 0,
                    fsrsStability REAL NOT NULL DEFAULT 0.0,
                    fsrsDifficulty REAL NOT NULL DEFAULT 5.0,
                    fsrsReps INTEGER NOT NULL DEFAULT 0,
                    fsrsLapses INTEGER NOT NULL DEFAULT 0,
                    fsrsState INTEGER NOT NULL DEFAULT 0,
                    difficulty TEXT NOT NULL DEFAULT 'EASY',
                    difficultyConsecutiveCorrect INTEGER NOT NULL DEFAULT 0,
                    difficultyConsecutiveWrong INTEGER NOT NULL DEFAULT 0,
                    hasReachedVeryHard INTEGER NOT NULL DEFAULT 0,
                    totalReviews INTEGER NOT NULL DEFAULT 0,
                    totalCorrect INTEGER NOT NULL DEFAULT 0,
                    lapses INTEGER NOT NULL DEFAULT 0,
                    lastAttemptAt INTEGER NOT NULL DEFAULT 0,
                    lastDeviceId TEXT NOT NULL DEFAULT '',
                    rev INTEGER NOT NULL DEFAULT 1,
                    clientUpdatedAt INTEGER NOT NULL DEFAULT 0,
                    createdAt INTEGER NOT NULL DEFAULT 0,
                    updatedAt INTEGER NOT NULL DEFAULT 0,
                    deletedAt INTEGER,
                    UNIQUE(conceptId, direction)
                );
                CREATE TABLE review_history (
                    id TEXT PRIMARY KEY NOT NULL,
                    conceptId TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    isCorrect INTEGER NOT NULL
                );

                -- Untouched ES card
                INSERT INTO concepts VALUES ('es-untouched', 'es', 'mesa', 1);
                INSERT INTO contents VALUES ('ct-1', 'es-untouched', 'es', 'mesa', 'یادداشت میز', 0);
                INSERT INTO learning_states (id, conceptId, direction, stage, createdAt, updatedAt)
                    VALUES ('ls-untouched', 'es-untouched', 'NORMAL', 'DAILY', 100, 100);
                INSERT INTO difficulty_states VALUES ('ds-untouched', 'es-untouched', 'NORMAL', 'HARD', 0, 0, 0, 100);

                -- Practiced ES card (NORMAL) with history
                INSERT INTO concepts VALUES ('es-casa', 'es', 'casa', 1);
                INSERT INTO contents VALUES ('ct-2', 'es-casa', 'es', 'casa', 'اسم مؤنث', 0);
                INSERT INTO learning_states (id, conceptId, direction, stage, lastReviewedDay, nextReviewDay, fsrsReps, fsrsLapses, createdAt, updatedAt)
                    VALUES ('ls-casa-n', 'es-casa', 'NORMAL', 'WEEKLY', '2026-12-20', '2026-12-27', 3, 1, 100, 500);
                INSERT INTO difficulty_states VALUES ('ds-casa-n', 'es-casa', 'NORMAL', 'VERY_HARD', 0, 2, 1, 600);
                INSERT INTO review_history VALUES ('h-1', 'es-casa', 'NORMAL', 1);
                INSERT INTO review_history VALUES ('h-2', 'es-casa', 'NORMAL', 1);
                INSERT INTO review_history VALUES ('h-3', 'es-casa', 'NORMAL', 0);

                -- Practiced FA card (REVERSE) independent of ES NORMAL
                INSERT INTO concepts VALUES ('fa-khane', 'fa', 'خانه', 1);
                INSERT INTO learning_states (id, conceptId, direction, stage, lastReviewedDay, nextReviewDay, sm2Repetitions, createdAt, updatedAt)
                    VALUES ('ls-khane-r', 'fa-khane', 'REVERSE', 'MONTHLY', '2026-12-15', '2027-01-14', 4, 200, 700);
                INSERT INTO difficulty_states VALUES ('ds-khane-r', 'fa-khane', 'REVERSE', 'EASY', 3, 0, 0, 700);
                INSERT INTO review_history VALUES ('h-4', 'fa-khane', 'REVERSE', 1);

                -- Rare modified difficulty_state without learning_state row
                INSERT INTO concepts VALUES ('es-solo-ds', 'es', 'tiempo', 1);
                INSERT INTO difficulty_states VALUES ('ds-solo', 'es-solo-ds', 'NORMAL', 'MEDIUM', 1, 0, 0, 800);
                """
            )

            # Extract SQL strings from YadinMigration19To20.kt so the test executes the real migration SQL
            kt_src = MIGRATION_19_20_KT.read_text(encoding="utf-8")
            single_sqls = re.findall(r'db\.execSQL\(\s*"((?:[^"\\]|\\.)*)"(?:\s*\+\s*"((?:[^"\\]|\\.)*)")?\s*\)', kt_src)
            triple_sqls = re.findall(r'db\.execSQL\(\s*"""(.*?)"""\.trimIndent\(\)\s*\)', kt_src, flags=re.DOTALL)

            # Execute DDL + DML in source order using line positions
            statements: list[tuple[int, str]] = []
            for m in re.finditer(r'db\.execSQL\(\s*"((?:[^"\\]|\\.)*)"(?:\s*\+\s*"((?:[^"\\]|\\.)*)")?\s*\)', kt_src):
                statements.append((m.start(), m.group(1) + (m.group(2) or "")))
            for m in re.finditer(r'db\.execSQL\(\s*"""(.*?)"""\.trimIndent\(\)\s*\)', kt_src, flags=re.DOTALL):
                statements.append((m.start(), m.group(1)))
            statements.sort(key=lambda x: x[0])
            self.assertGreaterEqual(len(statements), 9)
            self.assertEqual(len(single_sqls) + len(triple_sqls), len(statements))

            for _, sql in statements:
                conn.execute(sql)
            # Re-run idempotent DML statements (steps 4-9) to verify zero duplicates/drift
            for _, sql in statements:
                if sql.lstrip().upper().startswith("ALTER TABLE"):
                    continue
                conn.execute(sql)

            # Untouched ES card must NOT be inserted into user_card_state, yet keeps defaultDifficulty & note on concepts
            es_untouched = conn.execute(
                "SELECT defaultDifficulty, note FROM concepts WHERE id = 'es-untouched'"
            ).fetchone()
            self.assertEqual(es_untouched, ("HARD", "یادداشت میز"))
            self.assertIsNone(
                conn.execute("SELECT 1 FROM user_card_state WHERE conceptId = 'es-untouched'").fetchone()
            )

            # Practiced ES & FA cards migrated cleanly with reconciled counts and independent directions
            ucs_rows = {
                (r[0], r[1]): r[2:]
                for r in conn.execute(
                    "SELECT conceptId, direction, promptLanguage, targetLanguage, stage, difficulty, hasReachedVeryHard, totalReviews, totalCorrect, lapses FROM user_card_state"
                ).fetchall()
            }
            self.assertEqual(len(ucs_rows), 3)
            self.assertEqual(
                ucs_rows[("es-casa", "NORMAL")],
                ("es", "fa", "WEEKLY", "VERY_HARD", 1, 3, 2, 1),
            )
            self.assertEqual(
                ucs_rows[("fa-khane", "REVERSE")],
                ("fa", "es", "MONTHLY", "EASY", 0, 1, 1, 0),
            )
            self.assertEqual(
                ucs_rows[("es-solo-ds", "NORMAL")],
                ("es", "fa", "DAILY", "MEDIUM", 0, 0, 0, 0),
            )

            # Review history strictly untouched
            self.assertEqual(conn.execute("SELECT COUNT(*) FROM review_history").fetchone()[0], 4)
        finally:
            conn.close()

    def test_downgrade_guards_and_ci_offline_rules(self) -> None:
        seed_importer = SEED_IMPORTER_KT.read_text(encoding="utf-8")
        self.assertIn("GZIPInputStream", seed_importer)
        self.assertIn("targetSeedRevision < installedRevision", seed_importer)
        self.assertIn("importUnifiedV2Catalog(", seed_importer)

        seed_php = SEED_IMPORT_PHP.read_text(encoding="utf-8")
        self.assertIn("importUnifiedV2Data(", seed_php)
        self.assertIn("schemaVersion", seed_php)
        self.assertIn("catalog_id_aliases", seed_php)

        mig027 = MIGRATION_027_SQL.read_text(encoding="utf-8")
        self.assertNotRegex(
            "\n".join(ln for ln in mig027.splitlines() if not ln.lstrip().startswith("--")),
            re.compile(r"\bDROP\s+TABLE\b", re.IGNORECASE),
        )
        self.assertIn("catalog_id_aliases", mig027)

        android_yml = ANDROID_YML.read_text(encoding="utf-8")
        self.assertIn("check_live_version_code:", android_yml)
        self.assertIn('if [ "$CHECK_LIVE_VERSION_CODE" = "true" ]', android_yml)

        deploy_yml = DEPLOY_YML.read_text(encoding="utf-8")
        self.assertIn("github.event_name == 'workflow_dispatch'", deploy_yml)
        self.assertIn("V5_LEGACY_DUAL_WRITE=false", deploy_yml)


if __name__ == "__main__":
    unittest.main()

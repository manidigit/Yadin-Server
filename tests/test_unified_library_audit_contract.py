import json
import pathlib
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
FIXTURE_PATH = REPO_ROOT / "tests" / "fixtures" / "unified_library_audit_contract.json"
V5_AUDIT_PATH = REPO_ROOT / "docs" / "V5_STEP2_AMBIGUITY_AUDIT.json"


class UnifiedLibraryAuditContractTest(unittest.TestCase):
    def setUp(self) -> None:
        self.fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))

    def test_fixture_schema_and_direction_map(self) -> None:
        self.assertEqual(self.fixture.get("schema"), "yadin.unified_library_audit_contract.v1")
        self.assertEqual(self.fixture.get("directionLanguageMap"), {"NORMAL": "es", "REVERSE": "fa"})
        self.assertGreaterEqual(len(self.fixture.get("hygieneCases", [])), 10)
        self.assertGreaterEqual(len(self.fixture.get("zwnjPairCases", [])), 5)
        self.assertGreaterEqual(len(self.fixture.get("duplicateLabelCases", [])), 2)

    def test_all_real_v5_zwnj_pairs_have_curated_ai_decisions(self) -> None:
        if not V5_AUDIT_PATH.exists():
            self.skipTest("docs/V5_STEP2_AMBIGUITY_AUDIT.json not present")
        v5_audit = json.loads(V5_AUDIT_PATH.read_text(encoding="utf-8"))
        curated_keys = {
            row["zwnjCollapsedKey"]: row
            for row in self.fixture.get("semanticZwnjDecisions", [])
        }
        for pair in v5_audit.get("zwnjPairs", []):
            key = pair.get("normalizedKey", "").replace(" ", "").replace("\u200c", "")
            self.assertIn(
                key,
                curated_keys,
                f"Real ZWNJ pair '{key}' missing from shared AI-supervised contract fixture",
            )
            self.assertIn(curated_keys[key]["decision"], {"AUTO_MERGE", "KEEP_SEPARATE", "MANUAL_REVIEW"})

    def test_android_and_web_implement_curated_rules_and_editorial_noise(self) -> None:
        kt_text = (
            REPO_ROOT
            / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianHygieneEngine.kt"
        ).read_text(encoding="utf-8")
        js_text = (
            (REPO_ROOT / "web/js/domain/persianHygiene.js").read_text(encoding="utf-8")
            + "\n"
            + (REPO_ROOT / "web/js/domain/persianHygieneRules.js").read_text(encoding="utf-8")
            + "\n"
            + (REPO_ROOT / "web/js/domain/persianAuditPlanner.js").read_text(encoding="utf-8")
        )

        for rule in self.fixture["semanticZwnjDecisions"]:
            key = rule["zwnjCollapsedKey"]
            self.assertIn(key, kt_text, f"Android missing curated ZWNJ rule {key}")
            self.assertIn(key, js_text, f"Web missing curated ZWNJ rule {key}")
            if rule.get("canonicalForm"):
                self.assertIn(rule["canonicalForm"], kt_text)
                self.assertIn(rule["canonicalForm"], js_text)

        for noise in self.fixture["editorialNoiseSubstrings"]:
            self.assertIn(noise, kt_text)
            self.assertIn(noise, js_text)

    def test_android_and_web_forbidden_word_absent_in_modified_audit_files(self) -> None:
        paths = [
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianHygieneEngine.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianLibraryAuditHelper.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditPartitioner.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditFixApplier.kt",
            REPO_ROOT / "web/js/domain/persianHygiene.js",
            REPO_ROOT / "web/js/domain/persianHygieneRules.js",
            REPO_ROOT / "web/js/domain/persianAuditPlanner.js",
            REPO_ROOT / "web/js/domain/unifiedLibraryAudit.js",
        ]
        for p in paths:
            self.assertNotIn("واژگان", p.read_text(encoding="utf-8"), f"Forbidden word found in {p}")

    def test_migration_025_and_orphan_archival_contracts(self) -> None:
        mig_path = REPO_ROOT / "database/migrations/025_persian_catalog_audit_cleanup.sql"
        self.assertTrue(mig_path.exists(), "Migration 025 SQL file is missing")
        sql = mig_path.read_text(encoding="utf-8")
        self.assertNotIn("واژگان", sql)
        self.assertIn("START TRANSACTION;", sql)
        self.assertIn("COMMIT;", sql)
        self.assertIn("fix_025_persian_catalog_audit", sql)
        self.assertIn("باقی‌مانده", sql)
        self.assertIn("روبه‌رو", sql)
        self.assertIn("صاحب‌خانه", sql)
        self.assertIn("گواهی‌نامه رانندگی", sql)
        self.assertIn("uq_translations_scope_pair", sql)
        # Ensure curated separate meaning پاسخگو / پاسخ‌گو is NEVER in the merge VALUES list
        merge_block = sql.split("INSERT INTO y025_zwnj_merges")[1].split(";")[0]
        self.assertNotIn("پاسخگو", merge_block)
        self.assertNotIn("پاسخ‌گو", merge_block)

        helper_php = (REPO_ROOT / "src/Support/BilingualCatalogHelper.php").read_text(encoding="utf-8")
        pub_php = (REPO_ROOT / "src/Services/VocabularyPublisherService.php").read_text(encoding="utf-8")
        self.assertIn("function archiveOrphanedGlobalFaConcepts", helper_php)
        self.assertIn("archiveOrphanedGlobalFaConcepts", pub_php)
        # Ensure archiveOrphanedGlobalFaConcepts uses alias-free ANSI UPDATE (valid on both SQLite & MariaDB)
        fn_body = helper_php.split("function archiveOrphanedGlobalFaConcepts")[1]
        self.assertIn("UPDATE concepts\n", fn_body)
        self.assertNotIn("UPDATE concepts fa", fn_body)
        self.assertNotIn("fa.status", fn_body)

        import re
        import sqlite3

        sql_match = re.search(r'"(UPDATE concepts\s+SET[\s\S]+?)"\s*\);', fn_body)
        self.assertIsNotNone(sql_match, "Could not extract archiveOrphanedGlobalFaConcepts SQL")
        archive_sql = sql_match.group(1)

        conn = sqlite3.connect(":memory:")
        try:
            conn.executescript(
                """
                CREATE TABLE concepts (
                    id INTEGER PRIMARY KEY,
                    owner_user_id INTEGER NULL,
                    language_code TEXT NOT NULL,
                    status TEXT NOT NULL,
                    active INTEGER NOT NULL,
                    version INTEGER NOT NULL DEFAULT 1,
                    deleted_at TEXT NULL,
                    updated_at TEXT NULL
                );
                CREATE TABLE translations (
                    id INTEGER PRIMARY KEY,
                    owner_scope_key INTEGER NOT NULL DEFAULT 0,
                    es_id INTEGER NOT NULL,
                    fa_id INTEGER NOT NULL,
                    deleted_at TEXT NULL
                );
                INSERT INTO concepts (id, owner_user_id, language_code, status, active) VALUES
                    (1, NULL, 'es', 'published', 1),
                    (2, NULL, 'fa', 'published', 1),
                    (3, NULL, 'fa', 'published', 1),
                    (4, 99, 'fa', 'published', 1);
                INSERT INTO translations (id, owner_scope_key, es_id, fa_id, deleted_at) VALUES
                    (1, 0, 1, 2, NULL),
                    (2, 0, 1, 3, '2026-01-01 00:00:00');
                """
            )
            conn.execute(archive_sql, {"now": "2026-12-25 00:00:00", "now2": "2026-12-25 00:00:00"})
            rows = dict(conn.execute("SELECT id, active FROM concepts ORDER BY id").fetchall())
            self.assertEqual(rows, {1: 1, 2: 1, 3: 0, 4: 1})
        finally:
            conn.close()

        # Guard against InnoDB 1071 (3072-byte max key length) on utf8mb4 PRIMARY KEY columns in migration 025
        self.assertNotRegex(sql, r"VARCHAR\((?:[7-9]\d{2}|\d{4,})\)[^\n,]*PRIMARY KEY")
        self.assertIn("text_hash CHAR(64) NOT NULL PRIMARY KEY", sql)
        # Guard against MariaDB multi-table DELETE utf8mb4 OOM bug (DB 5: Needed 4294967264 bytes)
        self.assertNotRegex(sql, r"DELETE\s+[a-zA-Z_][a-zA-Z0-9_]*\s+FROM\s+contents\b")
        self.assertIn("y025_prompt_content_ids", sql)
        self.assertIn("y025_dup_content_ids", sql)


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""Contract & safety verification for MariaDB Migration 026."""

import pathlib
import re
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
MIG_026 = REPO_ROOT / "database" / "migrations" / "026_persian_homograph_and_sense_cleanup.sql"


class Migration026ContractTest(unittest.TestCase):
    def setUp(self) -> None:
        self.assertTrue(MIG_026.exists(), "Migration 026 SQL file is missing")
        self.sql = MIG_026.read_text(encoding="utf-8")

    def test_transaction_and_revision_markers_present(self) -> None:
        self.assertIn("START TRANSACTION;", self.sql)
        self.assertIn("COMMIT;", self.sql)
        self.assertIn("fix_026_persian_homograph_and_sense_cleanup", self.sql)
        self.assertIn("WHERE EXISTS (SELECT 1 FROM y026_touched_es)", self.sql)

    def test_homograph_and_sense_fixes_present_with_binary_casts(self) -> None:
        self.assertIn("مُرد", self.sql)
        self.assertIn("CAST(r.dst_fa_text AS BINARY)", self.sql)
        self.assertIn("CAST(fa.full_text AS BINARY) = CAST('تو درس خواهی داد' AS BINARY)", self.sql)
        self.assertIn("گوشی‌ام خراب شد", self.sql)
        self.assertIn("در حال راه رفتن", self.sql)
        self.assertIn("وجه وصفی حال از فعل caminar", self.sql)

    def test_global_only_scope_and_mariadb_safety_guards(self) -> None:
        # Never touch personal concepts or personal translations
        self.assertIn("owner_user_id IS NULL", self.sql)
        self.assertIn("owner_scope_key = 0", self.sql)
        # Never use forbidden word
        self.assertNotIn("واژگان", self.sql)
        # Never use multi-table DELETE against contents (MariaDB OOM bug guard)
        self.assertNotRegex(self.sql, r"DELETE\s+[a-zA-Z_][a-zA-Z0-9_]*\s+FROM\s+contents\b")
        self.assertIn("y026_dup_content_ids", self.sql)
        # Guard InnoDB 3072-byte max key length
        self.assertNotRegex(self.sql, r"VARCHAR\((?:[7-9]\d{2}|\d{4,})\)[^\n,]*PRIMARY KEY")
        # Clean up all temporary tables before COMMIT
        self.assertIn("DROP TEMPORARY TABLE y026_sense_rewrites;", self.sql)
        self.assertIn("DROP TEMPORARY TABLE y026_touched_es;", self.sql)


if __name__ == "__main__":
    unittest.main()

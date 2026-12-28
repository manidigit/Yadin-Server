#!/usr/bin/env python3
"""Tests for the strictly read-only database optimization audit CLI."""

from __future__ import annotations

import hashlib
import json
import sqlite3
import subprocess
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import db_optimization_audit as audit  # noqa: E402


SCHEMA_SQL = """
CREATE TABLE concepts (
    id INTEGER PRIMARY KEY,
    public_id TEXT NOT NULL UNIQUE,
    language_code TEXT NOT NULL,
    full_text TEXT
);
CREATE TABLE contents (
    id INTEGER PRIMARY KEY,
    concept_id INTEGER NOT NULL,
    language_code TEXT NOT NULL,
    content_type TEXT NOT NULL,
    content_text TEXT NOT NULL,
    note TEXT
);
CREATE TABLE translations (
    id INTEGER PRIMARY KEY,
    es_id INTEGER NOT NULL,
    fa_id INTEGER NOT NULL,
    es_public_id TEXT NOT NULL,
    fa_public_id TEXT NOT NULL,
    deleted_at TEXT
);
CREATE TABLE concept_relations (
    id INTEGER PRIMARY KEY,
    source_concept_id INTEGER NOT NULL,
    target_concept_id INTEGER NOT NULL,
    source_concept_public_id TEXT NOT NULL,
    target_concept_public_id TEXT NOT NULL
);
CREATE TABLE user_learning_states (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    direction TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'DAILY',
    next_review_day TEXT,
    last_reviewed_day TEXT,
    sm2_repetitions INTEGER NOT NULL DEFAULT 0,
    sm2_interval_days INTEGER NOT NULL DEFAULT 0,
    fsrs_reps INTEGER NOT NULL DEFAULT 0,
    fsrs_lapses INTEGER NOT NULL DEFAULT 0,
    fsrs_state INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
);
CREATE TABLE user_difficulty_states (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    direction TEXT NOT NULL,
    current_difficulty TEXT NOT NULL DEFAULT 'EASY',
    consecutive_correct INTEGER NOT NULL DEFAULT 0,
    consecutive_wrong INTEGER NOT NULL DEFAULT 0,
    has_reached_very_hard INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
);
CREATE TABLE user_card_state (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    concept_id INTEGER NOT NULL,
    direction TEXT NOT NULL,
    stage TEXT NOT NULL DEFAULT 'DAILY',
    next_review_day TEXT,
    sm2_repetitions INTEGER NOT NULL DEFAULT 0,
    sm2_interval_days INTEGER NOT NULL DEFAULT 0,
    fsrs_reps INTEGER NOT NULL DEFAULT 0,
    fsrs_lapses INTEGER NOT NULL DEFAULT 0,
    fsrs_state INTEGER NOT NULL DEFAULT 0,
    difficulty TEXT NOT NULL DEFAULT 'EASY',
    has_reached_very_hard INTEGER NOT NULL DEFAULT 0,
    deleted_at TEXT
);
CREATE TABLE user_card_state_reconciliation (
    id INTEGER PRIMARY KEY,
    reconciliation_status TEXT NOT NULL
);
CREATE TABLE user_review_history (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    review_attempt_id TEXT NOT NULL,
    is_correct INTEGER NOT NULL DEFAULT 0,
    options_json TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE user_daily_stats (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    stat_day TEXT NOT NULL,
    reviewed INTEGER NOT NULL DEFAULT 0,
    correct INTEGER NOT NULL DEFAULT 0
);
CREATE TABLE user_review_attempts (
    id INTEGER PRIMARY KEY,
    user_id INTEGER NOT NULL,
    attempt_id TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE user_review_sessions (
    id INTEGER PRIMARY KEY,
    status TEXT NOT NULL
);
CREATE TABLE user_review_session_items (
    id INTEGER PRIMARY KEY,
    session_id INTEGER NOT NULL
);
CREATE TABLE sync_operations (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL
);
CREATE TABLE sync_change_log (
    id INTEGER PRIMARY KEY,
    entity_type TEXT NOT NULL,
    created_at TEXT NOT NULL
);
CREATE TABLE vocabulary_changes (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL
);
CREATE TABLE audit_logs (
    id INTEGER PRIMARY KEY,
    created_at TEXT NOT NULL
);
CREATE TABLE access_tokens (
    id INTEGER PRIMARY KEY,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE refresh_tokens (
    id INTEGER PRIMARY KEY,
    expires_at TEXT NOT NULL,
    revoked_at TEXT,
    created_at TEXT NOT NULL
);
CREATE TABLE rate_limits (
    id INTEGER PRIMARY KEY,
    window_started_at TEXT NOT NULL
);
CREATE TABLE vocabulary_revisions (
    revision_number INTEGER PRIMARY KEY,
    seed_version TEXT
);
CREATE TABLE g23_restore (
    id INTEGER PRIMARY KEY,
    before_rows TEXT NOT NULL
);
"""


def _create_db(path: Path, seed_sql: str = "") -> None:
    conn = sqlite3.connect(path)
    try:
        conn.executescript(SCHEMA_SQL)
        if seed_sql:
            conn.executescript(seed_sql)
        conn.commit()
    finally:
        conn.close()


class DbOptimizationAuditTest(unittest.TestCase):
    def test_scan_repository_finds_expected_tables_deps_and_defect(self) -> None:
        report = audit.scan_repository(ROOT)
        self.assertTrue(report["readOnly"])
        self.assertFalse(report["legacyCleanupPermitted"])
        self.assertEqual(report["migrationTableCount"], 36)
        self.assertEqual(report["runtimeTableCount"], 1)
        self.assertEqual(report["totalTableCount"], 37)
        self.assertIn("g23_restore", report["runtimeTables"])

        php_deps = report["phpDependencies"]
        for table in (
            "contents",
            "user_learning_states",
            "user_difficulty_states",
            "user_card_state",
        ):
            self.assertGreater(len(php_deps[table]["read"]), 0, table)
            self.assertGreater(len(php_deps[table]["write"]), 0, table)

        # Dynamic INSERT IGNORE / INSERT OR IGNORE INTO write in SyncService.php
        self.assertTrue(
            any(loc.startswith("src/Services/SyncService.php:") for loc in php_deps["user_review_attempts"]["write"]),
            php_deps["user_review_attempts"]["write"],
        )

        g23_files = {item["file"] for item in report["g23Dependencies"]}
        self.assertIn("src/Services/G23Preview.php", g23_files)
        self.assertIn("src/Services/G23Merge.php", g23_files)
        g23_tables = {item["table"] for item in report["g23Dependencies"]}
        self.assertTrue(
            {"contents", "concepts", "translations", "concept_relations", "user_card_state", "g23_restore"}.issubset(
                g23_tables
            )
        )

        self.assertEqual(report["knownDefects"], [])

        app_php = (ROOT / "src" / "App.php").read_text(encoding="utf-8")
        self.assertIn("/api/v1/admin/g23-merge", app_php)
        self.assertIn("/api/v1/admin/g23-preview/page", app_php)
        self.assertIn("/api/v1/admin/diagnostics/optimization", app_php)
        self.assertIn("/api/v1/admin/diagnostics/auth-cleanup-preview", app_php)
        self.assertIn("/api/v1/admin/users/{id}/learning-summary/compare", app_php)

        translator = (ROOT / "src" / "Services" / "LegacyIngressTranslator.php").read_text(encoding="utf-8")
        self.assertIn("public const ACTIVATED = false;", translator)

        sync_php = (ROOT / "src" / "Services" / "SyncService.php").read_text(encoding="utf-8")
        self.assertIn("'cursorExpired'", sync_php)
        self.assertIn("reconciliation_status", sync_php)
        self.assertNotIn("resolution_status", sync_php)

        web_sync = (ROOT / "web" / "js" / "core" / "sync.js").read_text(encoding="utf-8")
        self.assertIn("cursorExpired", web_sync)

        android_models = (ROOT / "android-reference" / "app" / "src" / "main" / "java" / "com" / "manidigit" / "yadin" / "data" / "remote" / "CloudModels.kt").read_text(encoding="utf-8")
        self.assertIn("val cursorExpired: Boolean = false", android_models)

        self.assertGreater(len(report["webDualWriteRefs"]), 0)
        self.assertGreater(len(report["androidUserCardStateRefs"]), 0)

    def test_sqlite_aligned_fixture_passes_parity_gates_and_never_mutates_file(self) -> None:
        seed = """
        INSERT INTO concepts (id, public_id, language_code, full_text) VALUES
          (1, 'es-1', 'es', 'hola'),
          (2, 'fa-1', 'fa', 'سلام');
        INSERT INTO contents (id, concept_id, language_code, content_type, content_text, note) VALUES
          (10, 1, 'es', 'term', 'hola', NULL),
          (11, 1, 'fa', 'translation', 'سلام', '');
        INSERT INTO translations (id, es_id, fa_id, es_public_id, fa_public_id, deleted_at) VALUES
          (1, 1, 2, 'es-1', 'fa-1', NULL);
        INSERT INTO concept_relations (id, source_concept_id, target_concept_id, source_concept_public_id, target_concept_public_id) VALUES
          (1, 1, 2, 'es-1', 'fa-1');
        INSERT INTO user_learning_states (id, user_id, concept_id, direction, stage, next_review_day, last_reviewed_day, sm2_repetitions, sm2_interval_days, fsrs_reps, fsrs_lapses, fsrs_state, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'STAGE_2', '2026-12-30', '2026-12-28', 2, 4, 2, 0, 2, NULL),
          (2, 7, 2, 'FA_TO_ES', 'DAILY', NULL, NULL, 0, 0, 0, 0, 0, NULL);
        INSERT INTO user_difficulty_states (id, user_id, concept_id, direction, current_difficulty, consecutive_correct, consecutive_wrong, has_reached_very_hard, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'HARD', 0, 2, 1, NULL),
          (2, 7, 2, 'FA_TO_ES', 'EASY', 0, 0, 0, NULL);
        INSERT INTO user_card_state (id, user_id, concept_id, direction, stage, next_review_day, sm2_repetitions, sm2_interval_days, fsrs_reps, fsrs_lapses, fsrs_state, difficulty, has_reached_very_hard, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'STAGE_2', '2026-12-30', 2, 4, 2, 0, 2, 'HARD', 1, NULL);
        INSERT INTO user_card_state_reconciliation (id, reconciliation_status) VALUES
          (1, 'MATCHED'), (2, 'MATCHED');
        INSERT INTO user_review_history (id, user_id, review_attempt_id, is_correct, options_json, created_at) VALUES
          (1, 7, 'att-1', 1, NULL, datetime('now', '-1 days'));
        INSERT INTO user_daily_stats (id, user_id, stat_day, reviewed, correct) VALUES
          (1, 7, '2026-12-28', 1, 1);
        INSERT INTO user_review_attempts (id, user_id, attempt_id, created_at) VALUES
          (1, 7, 'att-1', datetime('now', '-1 days'));
        INSERT INTO vocabulary_revisions (revision_number, seed_version) VALUES
          (149, 'g23_apply'), (150, 'g23_undo');
        INSERT INTO g23_restore (id, before_rows) VALUES (1, '{}');
        """
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "aligned.sqlite"
            _create_db(db_path, seed)
            before_sha = hashlib.sha256(db_path.read_bytes()).hexdigest()

            report = audit.audit_sqlite_readonly(db_path)

            after_sha = hashlib.sha256(db_path.read_bytes()).hexdigest()
            self.assertEqual(before_sha, after_sha)

        self.assertTrue(report["readOnly"])
        self.assertFalse(report["legacyCleanupPermitted"])
        self.assertTrue(report["allStateParityGatesPass"])
        self.assertEqual(report["contentsRedundancy"]["nonEsFaRows"], 0)
        self.assertEqual(report["contentsRedundancy"]["nonTermTranslationTypeRows"], 0)
        self.assertEqual(report["contentsRedundancy"]["unmatchedTextRows"], 0)
        self.assertEqual(report["learningStateParity"]["missingPracticedInUcs"], 0)
        self.assertEqual(report["difficultyStateParity"]["missingNonDefaultInUcs"], 0)
        self.assertEqual(report["difficultyStateParity"]["veryHardRegressions"], 0)
        self.assertEqual(report["historyAndStats"]["reviewedDrift"], 0)
        self.assertEqual(report["historyAndStats"]["correctDrift"], 0)
        self.assertEqual(report["historyAndStats"]["last90dMissingFromAttempts"], 0)
        self.assertEqual(report["dualIdSummary"]["translationsMismatches"], 0)
        self.assertEqual(report["dualIdSummary"]["conceptRelationsMismatches"], 0)
        self.assertEqual(report["reconciliationSummary"]["byStatus"], {"MATCHED": 2})
        self.assertFalse(report["g23RollbackSafety"]["undoCurrentlyActive"])

    def test_sqlite_divergent_fixture_detects_all_discrepancies(self) -> None:
        seed = """
        INSERT INTO concepts (id, public_id, language_code, full_text) VALUES
          (1, 'es-1', 'es', 'hola'),
          (2, 'fa-1', 'fa', 'سلام');
        INSERT INTO contents (id, concept_id, language_code, content_type, content_text, note) VALUES
          (10, 1, 'es', 'term', 'hola-old', 'has note'),
          (11, 1, 'fa', 'translation', 'ترجمه-دیگر', NULL),
          (12, 1, 'en', 'term', 'hello', NULL),
          (13, 1, 'es', 'example', 'hola amigo', NULL);
        INSERT INTO translations (id, es_id, fa_id, es_public_id, fa_public_id, deleted_at) VALUES
          (1, 1, 2, 'es-WRONG', 'fa-1', NULL);
        INSERT INTO concept_relations (id, source_concept_id, target_concept_id, source_concept_public_id, target_concept_public_id) VALUES
          (1, 1, 2, 'es-1', 'fa-WRONG');
        INSERT INTO user_learning_states (id, user_id, concept_id, direction, stage, next_review_day, last_reviewed_day, sm2_repetitions, sm2_interval_days, fsrs_reps, fsrs_lapses, fsrs_state, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'STAGE_3', '2026-12-31', '2026-12-28', 3, 7, 3, 1, 2, NULL),
          (2, 7, 2, 'FA_TO_ES', 'STAGE_2', '2026-12-29', '2026-12-27', 1, 2, 1, 0, 1, NULL),
          (3, 8, 1, 'ES_TO_FA', 'DAILY', NULL, '2026-12-20', 0, 0, 0, 0, 0, '2026-12-25 00:00:00');
        INSERT INTO user_difficulty_states (id, user_id, concept_id, direction, current_difficulty, consecutive_correct, consecutive_wrong, has_reached_very_hard, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'VERY_HARD', 0, 4, 1, NULL),
          (2, 7, 2, 'FA_TO_ES', 'MEDIUM', 1, 0, 0, NULL),
          (3, 8, 1, 'ES_TO_FA', 'EASY', 0, 0, 0, '2026-12-25 00:00:00');
        INSERT INTO user_card_state (id, user_id, concept_id, direction, stage, next_review_day, sm2_repetitions, sm2_interval_days, fsrs_reps, fsrs_lapses, fsrs_state, difficulty, has_reached_very_hard, deleted_at) VALUES
          (1, 7, 1, 'ES_TO_FA', 'STAGE_1', '2026-12-29', 1, 1, 1, 0, 1, 'EASY', 0, NULL),
          (2, 8, 1, 'ES_TO_FA', 'DAILY', NULL, 0, 0, 0, 0, 0, 'EASY', 0, NULL);
        INSERT INTO user_card_state_reconciliation (id, reconciliation_status) VALUES
          (1, 'PENDING'), (2, 'MISMATCH');
        INSERT INTO user_review_history (id, user_id, review_attempt_id, is_correct, options_json, created_at) VALUES
          (1, 7, 'att-1', 1, '["a","b","c","d"]', datetime('now', '-2 days')),
          (2, 7, 'att-2', 0, NULL, datetime('now', '-5 days'));
        INSERT INTO user_daily_stats (id, user_id, stat_day, reviewed, correct) VALUES
          (1, 7, '2026-12-26', 1, 0);
        INSERT INTO user_review_attempts (id, user_id, attempt_id, created_at) VALUES
          (1, 7, 'att-1', datetime('now', '-2 days'));
        INSERT INTO user_review_sessions (id, status) VALUES (1, 'COMPLETED'), (2, 'ACTIVE');
        INSERT INTO user_review_session_items (id, session_id) VALUES (1, 1), (2, 1), (3, 2);
        INSERT INTO sync_change_log (id, entity_type, created_at) VALUES
          (1, 'review_history', datetime('now', '-20 days')),
          (2, 'learning_state', datetime('now', '-1 days'));
        INSERT INTO access_tokens (id, expires_at, revoked_at, created_at) VALUES
          (1, datetime('now', '-2 days'), NULL, datetime('now', '-3 days')),
          (2, datetime('now', '+2 days'), NULL, datetime('now'));
        INSERT INTO refresh_tokens (id, expires_at, revoked_at, created_at) VALUES
          (1, datetime('now', '+10 days'), datetime('now', '-1 days'), datetime('now', '-5 days'));
        INSERT INTO rate_limits (id, window_started_at) VALUES
          (1, datetime('now', '-3 days'));
        INSERT INTO vocabulary_revisions (revision_number, seed_version) VALUES
          (149, 'g23_apply');
        INSERT INTO g23_restore (id, before_rows) VALUES (1, '{"concepts":[]}');
        """
        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "divergent.sqlite"
            _create_db(db_path, seed)
            report = audit.audit_sqlite_readonly(db_path)

        self.assertFalse(report["allStateParityGatesPass"])
        self.assertFalse(report["legacyCleanupPermitted"])

        ct = report["contentsRedundancy"]
        self.assertEqual(ct["nonEsFaRows"], 1)
        self.assertEqual(ct["nonTermTranslationTypeRows"], 1)
        self.assertEqual(ct["rowsWithNote"], 1)
        self.assertEqual(ct["unmatchedTextRows"], 2)

        lp = report["learningStateParity"]
        self.assertEqual(lp["missingPracticedInUcs"], 1)
        self.assertEqual(lp["stageMismatches"], 1)
        self.assertEqual(lp["nextReviewDayMismatches"], 1)
        self.assertEqual(lp["sm2Mismatches"], 1)
        self.assertEqual(lp["fsrsMismatches"], 1)
        self.assertEqual(lp["softDeleteMismatches"], 1)

        dp = report["difficultyStateParity"]
        self.assertEqual(dp["missingNonDefaultInUcs"], 1)
        self.assertEqual(dp["difficultyMismatches"], 1)
        self.assertEqual(dp["veryHardRegressions"], 1)
        self.assertEqual(dp["softDeleteMismatches"], 1)

        hs = report["historyAndStats"]
        self.assertEqual(hs["rowsWithOptionsJson"], 1)
        self.assertEqual(hs["optionsJsonBytes"], len('["a","b","c","d"]'))
        self.assertEqual(hs["reviewedDrift"], 1)
        self.assertEqual(hs["correctDrift"], 1)
        self.assertEqual(hs["last90dMissingFromAttempts"], 1)
        self.assertEqual(hs["closedSessionItemsCount"], 2)

        gr = report["growthTables"]
        self.assertEqual(gr["sync_change_log"]["reviewHistoryOlderThan14d"], 1)
        self.assertEqual(gr["access_tokens"]["expiredOrRevoked"], 1)
        self.assertEqual(gr["refresh_tokens"]["expiredOrRevoked"], 1)
        self.assertEqual(gr["rate_limits"]["totalRows"], 1)

        self.assertEqual(report["dualIdSummary"]["translationsMismatches"], 1)
        self.assertEqual(report["dualIdSummary"]["conceptRelationsMismatches"], 1)
        self.assertEqual(
            report["reconciliationSummary"]["byStatus"],
            {"PENDING": 1, "MISMATCH": 1},
        )
        self.assertTrue(report["g23RollbackSafety"]["undoCurrentlyActive"])
        self.assertEqual(report["g23RollbackSafety"]["g23RestoreBlobBytes"], len('{"concepts":[]}'))

    def test_cli_scan_repo_json_and_sqlite_mode_ro(self) -> None:
        proc = subprocess.run(
            [sys.executable, str(SCRIPTS_DIR / "db_optimization_audit.py"), "--scan-repo", "--format", "json"],
            check=True,
            capture_output=True,
            text=True,
        )
        data = json.loads(proc.stdout)
        self.assertEqual(data["totalTableCount"], 37)

        with tempfile.TemporaryDirectory() as tmp:
            db_path = Path(tmp) / "ro.sqlite"
            _create_db(db_path)
            conn = sqlite3.connect(f"file:{db_path.resolve()}?mode=ro", uri=True)
            try:
                conn.execute("PRAGMA query_only = ON")
                with self.assertRaises(sqlite3.OperationalError):
                    conn.execute("INSERT INTO vocabulary_revisions (revision_number, seed_version) VALUES (1, 'x')")
            finally:
                conn.close()

            proc2 = subprocess.run(
                [sys.executable, str(SCRIPTS_DIR / "db_optimization_audit.py"), "--sqlite", str(db_path)],
                check=True,
                capture_output=True,
                text=True,
            )
            data2 = json.loads(proc2.stdout)
            self.assertTrue(data2["readOnly"])
            self.assertFalse(data2["legacyCleanupPermitted"])
            self.assertTrue(data2["allStateParityGatesPass"])


if __name__ == "__main__":
    unittest.main()

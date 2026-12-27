import sqlite3
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestStep3BilingualReviewAndCardState(unittest.TestCase):

    def test_migration_022_static_safety_and_no_deprecated_columns(self):
        sql = (ROOT / "database/migrations/022_user_card_state_v5.sql").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE IF NOT EXISTS user_card_state", sql)
        self.assertIn("INSERT IGNORE INTO user_card_state", sql)
        self.assertIn("UNIQUE KEY uq_user_card_state_key (user_id, concept_id, direction)", sql)
        self.assertIn("ls.last_reviewed_day IS NOT NULL", sql)
        sql_code = "\n".join(line for line in sql.splitlines() if not line.strip().startswith("--"))
        # Explicitly deprecated in Version 5 Section 3.4 & 6
        self.assertNotIn("monthly_wrong_count", sql_code.lower())
        self.assertNotIn("has_path_failure", sql_code.lower())
        # Non-destructive: never drops legacy tables
        self.assertNotIn("drop table", sql_code.lower())

    def test_test_database_php_mirrors_user_card_state(self):
        php = (ROOT / "tests/TestDatabase.php").read_text(encoding="utf-8")
        self.assertIn("CREATE TABLE user_card_state", php)
        self.assertIn("idx_user_card_state_due", php)
        self.assertIn("idx_user_card_state_rev", php)
        self.assertNotIn("monthly_wrong_count", php.lower())
        self.assertNotIn("has_path_failure", php.lower())

    def test_sync_service_dual_writes_and_accepts_user_card_state(self):
        src = (ROOT / "src/Services/SyncService.php").read_text(encoding="utf-8")
        self.assertIn("'user_card_state' => $this->applyUserCardState(", src)
        self.assertIn("dualWriteUserCardStateFromLearning(", src)
        self.assertIn("dualWriteUserCardStateFromDifficulty(", src)
        self.assertIn("recordUserCardStateAttempt(", src)
        self.assertIn("userCardStateTableExists()", src)

    def test_android_v18_schema_and_migration_static_parity(self):
        db_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/YadinDatabase.kt").read_text(encoding="utf-8")
        m18_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/local/database/migrations/YadinMigration17To18.kt").read_text(encoding="utf-8")
        self.assertRegex(db_kt, r"version\s*=\s*(1[89]|[2-9]\d)")
        self.assertIn("UserCardStateEntity::class", db_kt)
        self.assertIn("abstract fun userCardStateDao(): UserCardStateDao", db_kt)
        self.assertIn("MIGRATION_17_18", db_kt)
        self.assertIn("val MIGRATION_17_18 = object : Migration(17, 18)", m18_kt)
        entity_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/local/entity/UserCardStateEntity.kt").read_text(encoding="utf-8")
        entity_code = "\n".join(line for line in entity_kt.splitlines() if not line.strip().startswith("*"))
        self.assertNotIn("monthlyWrongCount", entity_code)
        self.assertNotIn("hasPathFailure", entity_code)

    def test_sqlite_lazy_backfill_skips_untouched_and_is_idempotent(self):
        conn = sqlite3.connect(":memory:")
        try:
            conn.executescript(
                """
                CREATE TABLE user_learning_states (
                    id TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    concept_id INTEGER NOT NULL,
                    concept_public_id TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    stage TEXT NOT NULL,
                    next_review_day TEXT,
                    last_reviewed_day TEXT,
                    sm2_repetitions INTEGER NOT NULL,
                    sm2_easiness_factor REAL NOT NULL,
                    sm2_interval_days INTEGER NOT NULL,
                    fsrs_stability REAL NOT NULL,
                    fsrs_difficulty REAL NOT NULL,
                    fsrs_reps INTEGER NOT NULL,
                    fsrs_lapses INTEGER NOT NULL,
                    fsrs_state INTEGER NOT NULL,
                    version INTEGER NOT NULL,
                    client_updated_at INTEGER NOT NULL,
                    deleted_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL
                );
                CREATE TABLE user_difficulty_states (
                    id TEXT PRIMARY KEY,
                    user_id INTEGER NOT NULL,
                    concept_id INTEGER NOT NULL,
                    direction TEXT NOT NULL,
                    current_difficulty TEXT NOT NULL,
                    consecutive_correct INTEGER NOT NULL,
                    consecutive_wrong INTEGER NOT NULL,
                    has_reached_very_hard INTEGER NOT NULL,
                    client_updated_at INTEGER NOT NULL,
                    deleted_at TEXT
                );
                CREATE TABLE user_card_state (
                    public_id TEXT NOT NULL,
                    user_id INTEGER NOT NULL,
                    concept_id INTEGER NOT NULL,
                    concept_public_id TEXT NOT NULL,
                    direction TEXT NOT NULL,
                    target_language TEXT NOT NULL,
                    stage TEXT NOT NULL,
                    next_review_day TEXT,
                    last_reviewed_day TEXT,
                    sm2_repetitions INTEGER NOT NULL,
                    sm2_easiness_factor REAL NOT NULL,
                    sm2_interval_days INTEGER NOT NULL,
                    fsrs_stability REAL NOT NULL,
                    fsrs_difficulty REAL NOT NULL,
                    fsrs_reps INTEGER NOT NULL,
                    fsrs_lapses INTEGER NOT NULL,
                    fsrs_state INTEGER NOT NULL,
                    difficulty TEXT NOT NULL,
                    difficulty_consecutive_correct INTEGER NOT NULL,
                    difficulty_consecutive_wrong INTEGER NOT NULL,
                    has_reached_very_hard INTEGER NOT NULL,
                    total_reviews INTEGER NOT NULL,
                    total_correct INTEGER NOT NULL,
                    lapses INTEGER NOT NULL,
                    last_attempt_at INTEGER NOT NULL,
                    last_device_id INTEGER NOT NULL,
                    rev INTEGER NOT NULL,
                    client_updated_at INTEGER NOT NULL,
                    deleted_at TEXT,
                    created_at TEXT NOT NULL,
                    updated_at TEXT NOT NULL,
                    UNIQUE (user_id, concept_id, direction)
                );

                -- Untouched card (MUST NOT be backfilled)
                INSERT INTO user_learning_states VALUES ('untouched', 1, 10, 'es-10', 'NORMAL', 'DAILY', NULL, NULL, 0, 2.5, 0, 0.0, 5.0, 0, 0, 0, 1, 100, NULL, '2026-12-20', '2026-12-20');
                INSERT INTO user_difficulty_states VALUES ('d-untouched', 1, 10, 'NORMAL', 'EASY', 0, 0, 0, 100, NULL);

                -- Practiced card (MUST be backfilled with merged difficulty)
                INSERT INTO user_learning_states VALUES ('practiced', 1, 11, 'fa-11', 'REVERSE', 'MONTHLY', '2027-01-19', '2026-12-20', 3, 2.6, 30, 18.5, 4.2, 4, 1, 2, 5, 999, NULL, '2026-12-01', '2026-12-20');
                INSERT INTO user_difficulty_states VALUES ('d-practiced', 1, 11, 'REVERSE', 'HARD', 1, 0, 1, 1001, NULL);

                -- Default learning but manually flagged difficulty (MUST be backfilled)
                INSERT INTO user_learning_states VALUES ('flagged', 1, 12, 'es-12', 'NORMAL', 'DAILY', NULL, NULL, 0, 2.5, 0, 0.0, 5.0, 0, 0, 0, 1, 200, NULL, '2026-12-20', '2026-12-20');
                INSERT INTO user_difficulty_states VALUES ('d-flagged', 1, 12, 'NORMAL', 'HARD', 0, 2, 0, 300, NULL);
                """
            )

            backfill_sql = """
                INSERT OR IGNORE INTO user_card_state
                SELECT
                    ls.id, ls.user_id, ls.concept_id, ls.concept_public_id, ls.direction,
                    CASE WHEN ls.direction = 'REVERSE' THEN 'es' ELSE 'fa' END,
                    ls.stage, ls.next_review_day, ls.last_reviewed_day,
                    ls.sm2_repetitions, ls.sm2_easiness_factor, ls.sm2_interval_days,
                    ls.fsrs_stability, ls.fsrs_difficulty, ls.fsrs_reps, ls.fsrs_lapses, ls.fsrs_state,
                    COALESCE(ds.current_difficulty, 'EASY'),
                    COALESCE(ds.consecutive_correct, 0),
                    COALESCE(ds.consecutive_wrong, 0),
                    COALESCE(ds.has_reached_very_hard, 0),
                    0, 0, ls.fsrs_lapses, 0, 0,
                    ls.version, MAX(ls.client_updated_at, COALESCE(ds.client_updated_at, 0)),
                    ls.deleted_at, ls.created_at, ls.updated_at
                FROM user_learning_states ls
                LEFT JOIN user_difficulty_states ds
                  ON ds.user_id = ls.user_id AND ds.concept_id = ls.concept_id AND ds.direction = ls.direction AND ds.deleted_at IS NULL
                WHERE ls.deleted_at IS NULL
                  AND (
                      ls.last_reviewed_day IS NOT NULL
                      OR ls.stage <> 'DAILY'
                      OR ls.sm2_repetitions > 0
                      OR ls.fsrs_reps > 0
                      OR COALESCE(ds.has_reached_very_hard, 0) = 1
                      OR COALESCE(ds.consecutive_correct, 0) > 0
                      OR COALESCE(ds.consecutive_wrong, 0) > 0
                      OR COALESCE(ds.current_difficulty, 'EASY') <> 'EASY'
                  )
            """
            # Run twice for idempotency
            conn.execute(backfill_sql)
            conn.execute(backfill_sql)

            rows = conn.execute(
                "SELECT public_id, target_language, stage, difficulty, has_reached_very_hard, client_updated_at FROM user_card_state ORDER BY concept_id"
            ).fetchall()
            self.assertEqual(len(rows), 2)
            self.assertEqual(rows[0], ("practiced", "es", "MONTHLY", "HARD", 1, 1001))
            self.assertEqual(rows[1], ("flagged", "fa", "DAILY", "HARD", 0, 300))
        finally:
            conn.close()


if __name__ == "__main__":
    unittest.main()

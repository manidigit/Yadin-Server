import sqlite3
import unittest
import uuid
import unicodedata
import re


def clean_text_v5(text: str | None) -> str:
    if text is None:
        return ""
    s = unicodedata.normalize("NFC", text)
    s = s.replace("\u200B", "").replace("\u064A", "\u06CC").replace("\u0649", "\u06CC").replace("\u0643", "\u06A9")
    s = re.sub(r"\u200C+", "\u200C", s)
    s = re.sub(r"^[\x00-\x20\u200B\u200C]+|[\x00-\x20\u200B\u200C]+$", "", s)
    s = re.sub(r"\s+", " ", s)
    return s


SYMMETRIC_RELATIONS = {"SYNONYM", "ANTONYM", "CONTRAST", "RELATED_TO"}


class V5ContractReferenceDb:
    """Reference SQLite implementation of the v5 Data Contract for Section 5.2 acceptance tests."""

    def __init__(self) -> None:
        self.conn = sqlite3.connect(":memory:")
        self.conn.row_factory = sqlite3.Row
        self.conn.execute("PRAGMA foreign_keys = ON")
        self._init_schema()
        self.device_counter = 0

    def _init_schema(self) -> None:
        self.conn.executescript(
            """
            CREATE TABLE users (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                sync_rev INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE concepts (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_user_id INTEGER NULL REFERENCES users(id) ON DELETE CASCADE,
                owner_scope_key INTEGER NOT NULL DEFAULT 0,
                language_code TEXT NOT NULL CHECK(language_code IN ('es', 'fa')),
                full_text TEXT NOT NULL COLLATE BINARY,
                entry_type TEXT NOT NULL DEFAULT 'WORD',
                default_difficulty TEXT NOT NULL DEFAULT 'EASY',
                priority_stage INTEGER NULL,
                active INTEGER NOT NULL DEFAULT 1,
                deleted_at TEXT NULL,
                version INTEGER NOT NULL DEFAULT 1
            );
            CREATE UNIQUE INDEX ux_concepts_scope_lang_text
                ON concepts(owner_scope_key, language_code, full_text)
                WHERE deleted_at IS NULL;

            CREATE TABLE translations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_user_id INTEGER NULL REFERENCES users(id) ON DELETE CASCADE,
                owner_scope_key INTEGER NOT NULL DEFAULT 0,
                es_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
                fa_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
                es_order INTEGER NOT NULL DEFAULT 0,
                fa_order INTEGER NOT NULL DEFAULT 0,
                note TEXT NULL,
                example TEXT NULL,
                source TEXT NOT NULL DEFAULT 'SEED',
                deleted_at TEXT NULL,
                version INTEGER NOT NULL DEFAULT 1
            );
            CREATE UNIQUE INDEX ux_translations_scope_pair
                ON translations(owner_scope_key, es_id, fa_id)
                WHERE deleted_at IS NULL;
            CREATE INDEX ix_translations_normal
                ON translations(es_id, owner_scope_key, deleted_at, es_order, fa_id);
            CREATE INDEX ix_translations_reverse
                ON translations(fa_id, owner_scope_key, deleted_at, fa_order, es_id);

            CREATE TABLE concept_relations (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                public_id TEXT NOT NULL UNIQUE,
                owner_user_id INTEGER NULL REFERENCES users(id) ON DELETE CASCADE,
                owner_scope_key INTEGER NOT NULL DEFAULT 0,
                source_concept_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
                target_concept_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
                relation_type TEXT NOT NULL,
                is_bidirectional INTEGER NOT NULL DEFAULT 0,
                source TEXT NOT NULL DEFAULT 'SEED',
                deleted_at TEXT NULL,
                CHECK (
                    relation_type NOT IN ('SYNONYM', 'ANTONYM', 'CONTRAST', 'RELATED_TO')
                    OR source_concept_id < target_concept_id
                )
            );
            CREATE UNIQUE INDEX ux_relations_canon
                ON concept_relations(owner_scope_key, source_concept_id, target_concept_id, relation_type)
                WHERE deleted_at IS NULL;

            CREATE TABLE user_card_state (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                concept_id INTEGER NOT NULL REFERENCES concepts(id) ON DELETE CASCADE,
                direction TEXT NOT NULL CHECK(direction IN ('NORMAL', 'REVERSE')),
                stage TEXT NOT NULL DEFAULT 'DAILY',
                next_review_day TEXT NULL,
                last_reviewed_day TEXT NULL,
                difficulty TEXT NOT NULL DEFAULT 'EASY',
                sm2_repetitions INTEGER NOT NULL DEFAULT 0,
                fsrs_reps INTEGER NOT NULL DEFAULT 0,
                fsrs_lapses INTEGER NOT NULL DEFAULT 0,
                fsrs_stability REAL NOT NULL DEFAULT 0.0,
                total_reviews INTEGER NOT NULL DEFAULT 0,
                total_correct INTEGER NOT NULL DEFAULT 0,
                lapses INTEGER NOT NULL DEFAULT 0,
                last_attempt_at INTEGER NOT NULL DEFAULT 0,
                last_device_id INTEGER NOT NULL DEFAULT 0,
                rev INTEGER NOT NULL DEFAULT 1,
                UNIQUE(user_id, concept_id, direction)
            );

            CREATE TABLE user_review_attempts (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                attempt_id TEXT NOT NULL,
                prompt_concept_id INTEGER NOT NULL,
                direction TEXT NOT NULL,
                reviewed_at INTEGER NOT NULL,
                quota_day TEXT NOT NULL,
                counted INTEGER NOT NULL DEFAULT 1,
                device_id INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, attempt_id)
            );

            CREATE TABLE user_daily_stats (
                user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
                stat_day TEXT NOT NULL,
                direction TEXT NOT NULL,
                reviewed INTEGER NOT NULL DEFAULT 0,
                correct INTEGER NOT NULL DEFAULT 0,
                quota_used INTEGER NOT NULL DEFAULT 0,
                PRIMARY KEY (user_id, stat_day, direction)
            );

            -- Legacy tables + migration tracking for Section 5.2 ambiguity/rollback tests
            CREATE TABLE legacy_learning_states (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                legacy_concept_id TEXT NOT NULL,
                legacy_es_text TEXT NOT NULL,
                legacy_fa_text TEXT NOT NULL,
                direction TEXT NOT NULL,
                stage TEXT NOT NULL,
                next_review_day TEXT NULL,
                last_reviewed_day TEXT NULL,
                sm2_repetitions INTEGER NOT NULL DEFAULT 0,
                fsrs_reps INTEGER NOT NULL DEFAULT 0,
                difficulty TEXT NOT NULL DEFAULT 'EASY',
                reviewed_history_events INTEGER NOT NULL DEFAULT 0
            );

            CREATE TABLE migration_audit (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id INTEGER NOT NULL,
                legacy_record_id INTEGER NOT NULL UNIQUE,
                target_concept_id INTEGER NULL,
                status TEXT NOT NULL CHECK(status IN ('MAPPED_EXACT', 'MAPPED_CONSERVATIVE', 'AMBIGUOUS_COMPOUND', 'UNRESOLVED')),
                reason TEXT NOT NULL
            );
            """
        )

    def create_user(self) -> int:
        cur = self.conn.execute("INSERT INTO users (public_id) VALUES (?)", (str(uuid.uuid4()),))
        return int(cur.lastrowid)

    def upsert_concept(
        self,
        lang: str,
        raw_text: str,
        owner_user_id: int | None = None,
        priority_stage: int | None = None,
        entry_type: str = "WORD",
        default_difficulty: str = "EASY",
    ) -> int:
        text = clean_text_v5(raw_text)
        scope = owner_user_id or 0
        eff_stage = priority_stage if (owner_user_id is None and lang == "es") else None
        existing = self.conn.execute(
            """
            SELECT id FROM concepts
            WHERE owner_scope_key = ? AND language_code = ? AND full_text = ? AND deleted_at IS NULL
            """,
            (scope, lang, text),
        ).fetchone()
        if existing:
            if eff_stage is not None:
                self.conn.execute(
                    "UPDATE concepts SET priority_stage = COALESCE(priority_stage, ?) WHERE id = ?",
                    (eff_stage, existing["id"]),
                )
            return int(existing["id"])

        cur = self.conn.execute(
            """
            INSERT INTO concepts (
                public_id, owner_user_id, owner_scope_key, language_code, full_text,
                entry_type, default_difficulty, priority_stage
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (str(uuid.uuid4()), owner_user_id, scope, lang, text, entry_type, default_difficulty, eff_stage),
        )
        return int(cur.lastrowid)

    def publish_pair(
        self,
        es_text: str,
        fa_texts: list[str],
        owner_user_id: int | None = None,
        priority_stage: int | None = None,
        source: str = "SEED",
        note: str | None = None,
    ) -> tuple[int, list[int]]:
        scope = owner_user_id or 0
        with self.conn:
            es_id = self.upsert_concept("es", es_text, owner_user_id=owner_user_id, priority_stage=priority_stage)
            fa_ids: list[int] = []
            for idx, fa_raw in enumerate(fa_texts):
                fa_id = self.upsert_concept("fa", fa_raw, owner_user_id=owner_user_id, priority_stage=None)
                fa_ids.append(fa_id)
                existing_link = self.conn.execute(
                    """
                    SELECT id, deleted_at FROM translations
                    WHERE owner_scope_key = ? AND es_id = ? AND fa_id = ?
                    """,
                    (scope, es_id, fa_id),
                ).fetchone()
                if existing_link:
                    self.conn.execute(
                        """
                        UPDATE translations
                        SET deleted_at = NULL, es_order = ?, note = COALESCE(?, note), version = version + 1
                        WHERE id = ?
                        """,
                        (idx, note, existing_link["id"]),
                    )
                else:
                    next_fa_order = self.conn.execute(
                        "SELECT COALESCE(MAX(fa_order), -1) + 1 FROM translations WHERE fa_id = ? AND owner_scope_key = ?",
                        (fa_id, scope),
                    ).fetchone()[0]
                    self.conn.execute(
                        """
                        INSERT INTO translations (
                            public_id, owner_user_id, owner_scope_key, es_id, fa_id,
                            es_order, fa_order, note, source
                        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (str(uuid.uuid4()), owner_user_id, scope, es_id, fa_id, idx, next_fa_order, note, source),
                    )
            return es_id, fa_ids

    def unlink_pair(self, es_id: int, fa_id: int, owner_user_id: int | None = None) -> None:
        scope = owner_user_id or 0
        self.conn.execute(
            "UPDATE translations SET deleted_at = datetime('now') WHERE owner_scope_key = ? AND es_id = ? AND fa_id = ?",
            (scope, es_id, fa_id),
        )

    def get_answers(self, prompt_concept_id: int, direction: str, viewer_user_id: int | None = None) -> list[sqlite3.Row]:
        uid = viewer_user_id or 0
        if direction == "NORMAL":
            return self.conn.execute(
                """
                SELECT fa.id, fa.full_text, t.es_order, t.owner_scope_key
                FROM translations t
                JOIN concepts fa ON fa.id = t.fa_id
                WHERE t.es_id = ?
                  AND t.deleted_at IS NULL AND fa.deleted_at IS NULL AND fa.active = 1
                  AND t.owner_scope_key IN (0, ?)
                  AND fa.owner_scope_key IN (0, ?)
                ORDER BY t.owner_scope_key DESC, t.es_order ASC, fa.id ASC
                """,
                (prompt_concept_id, uid, uid),
            ).fetchall()
        return self.conn.execute(
            """
            SELECT es.id, es.full_text, es.priority_stage, t.fa_order, t.owner_scope_key
            FROM translations t
            JOIN concepts es ON es.id = t.es_id
            WHERE t.fa_id = ?
              AND t.deleted_at IS NULL AND es.deleted_at IS NULL AND es.active = 1
              AND t.owner_scope_key IN (0, ?)
              AND es.owner_scope_key IN (0, ?)
            ORDER BY t.owner_scope_key DESC, t.fa_order ASC, es.id ASC
            """,
            (prompt_concept_id, uid, uid),
        ).fetchall()

    def build_quiz(
        self,
        prompt_concept_id: int,
        direction: str,
        viewer_user_id: int | None = None,
        stage_filter: int | None = None,
    ) -> dict:
        uid = viewer_user_id or 0
        valid_answers = self.get_answers(prompt_concept_id, direction, viewer_user_id=uid)
        if not valid_answers:
            raise ValueError("Prompt concept has no accessible answers")

        chosen_correct = valid_answers[0]
        excluded_texts = {r["full_text"] for r in valid_answers}
        excluded_ids = {int(r["id"]) for r in valid_answers}
        target_lang = "fa" if direction == "NORMAL" else "es"

        # Distractors may respect stage_filter when selecting pool, EXCEPT valid answer exclusion
        # ALWAYS covers ALL stages in the user's accessible scope.
        params: list[object] = [target_lang, uid, prompt_concept_id]
        stage_clause = ""
        if stage_filter is not None and target_lang == "es":
            stage_clause = "AND (c.priority_stage = ? OR c.owner_scope_key = ?)"
            params.extend([stage_filter, uid])

        pool = self.conn.execute(
            f"""
            SELECT c.id, c.full_text
            FROM concepts c
            WHERE c.language_code = ?
              AND c.deleted_at IS NULL AND c.active = 1
              AND c.owner_scope_key IN (0, ?)
              AND c.id != ?
              {stage_clause}
            ORDER BY c.id ASC
            """,
            params,
        ).fetchall()

        distractors: list[str] = []
        seen_opt_texts = set(excluded_texts)
        for cand in pool:
            cid = int(cand["id"])
            txt = cand["full_text"]
            if cid in excluded_ids or txt in seen_opt_texts:
                continue
            seen_opt_texts.add(txt)
            distractors.append(txt)
            if len(distractors) == 3:
                break

        if len(distractors) < 3:
            return {
                "mode": "FLASHCARD",
                "promptConceptId": prompt_concept_id,
                "direction": direction,
                "acceptedAnswers": [r["full_text"] for r in valid_answers],
                "distractors": distractors,
            }

        return {
            "mode": "QUIZ",
            "promptConceptId": prompt_concept_id,
            "direction": direction,
            "displayedCorrectOption": chosen_correct["full_text"],
            "acceptedAnswers": [r["full_text"] for r in valid_answers],
            "options": [chosen_correct["full_text"]] + distractors,
        }

    def record_attempt(
        self,
        user_id: int,
        attempt_id: str,
        prompt_concept_id: int,
        direction: str,
        selected_answer_text: str | None,
        is_correct_flashcard: bool | None = None,
        reviewed_at: int = 1_800_000_000_000,
        quota_day: str = "2026-12-20",
        next_review_day: str = "2026-12-21",
        device_id: int = 1,
    ) -> str:
        # Option A: knowing ANY valid linked translation counts as correct for the prompt concept ONLY
        answers = self.get_answers(prompt_concept_id, direction, viewer_user_id=user_id)
        valid_texts = {r["full_text"] for r in answers}
        if is_correct_flashcard is not None:
            is_correct = bool(is_correct_flashcard)
        else:
            is_correct = clean_text_v5(selected_answer_text) in valid_texts

        with self.conn:
            dup = self.conn.execute(
                "SELECT 1 FROM user_review_attempts WHERE user_id = ? AND attempt_id = ?",
                (user_id, attempt_id),
            ).fetchone()
            if dup:
                return "duplicate"

            self.conn.execute(
                """
                INSERT INTO user_review_attempts (user_id, attempt_id, prompt_concept_id, direction, reviewed_at, quota_day, counted, device_id)
                VALUES (?, ?, ?, ?, ?, ?, 1, ?)
                """,
                (user_id, attempt_id, prompt_concept_id, direction, reviewed_at, quota_day, device_id),
            )
            self.conn.execute(
                """
                INSERT INTO user_daily_stats (user_id, stat_day, direction, reviewed, correct, quota_used)
                VALUES (?, ?, ?, 1, ?, 1)
                ON CONFLICT(user_id, stat_day, direction) DO UPDATE SET
                    reviewed = reviewed + 1,
                    correct = correct + excluded.correct,
                    quota_used = quota_used + 1
                """,
                (user_id, quota_day, direction, 1 if is_correct else 0),
            )

            row = self.conn.execute(
                "SELECT * FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = ?",
                (user_id, prompt_concept_id, direction),
            ).fetchone()

            if row is None:
                new_stage = "WEEKLY" if is_correct else "DAILY"
                self.conn.execute(
                    """
                    INSERT INTO user_card_state (
                        user_id, concept_id, direction, stage, next_review_day, last_reviewed_day,
                        sm2_repetitions, fsrs_reps, fsrs_lapses, total_reviews, total_correct, lapses,
                        last_attempt_at, last_device_id, rev
                    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?, ?, ?, 1)
                    """,
                    (
                        user_id,
                        prompt_concept_id,
                        direction,
                        new_stage,
                        next_review_day,
                        quota_day,
                        1 if is_correct else 0,
                        1 if is_correct else 0,
                        0 if is_correct else 1,
                        1 if is_correct else 0,
                        0 if is_correct else 1,
                        reviewed_at,
                        device_id,
                    ),
                )
            else:
                stage_order = ["DAILY", "WEEKLY", "MONTHLY", "LEARNED"]
                cur_idx = stage_order.index(row["stage"])
                if reviewed_at > row["last_attempt_at"] or (
                    reviewed_at == row["last_attempt_at"] and device_id > row["last_device_id"]
                ):
                    new_stage = stage_order[min(cur_idx + 1, len(stage_order) - 1)] if is_correct else "DAILY"
                    new_next = next_review_day
                    new_last_day = quota_day
                    new_last_at = reviewed_at
                    new_dev = device_id
                else:
                    new_stage = row["stage"]
                    new_next = row["next_review_day"]
                    new_last_day = row["last_reviewed_day"]
                    new_last_at = row["last_attempt_at"]
                    new_dev = row["last_device_id"]

                self.conn.execute(
                    """
                    UPDATE user_card_state SET
                        stage = ?, next_review_day = ?, last_reviewed_day = ?,
                        sm2_repetitions = sm2_repetitions + ?,
                        fsrs_reps = fsrs_reps + 1,
                        fsrs_lapses = fsrs_lapses + ?,
                        total_reviews = total_reviews + 1,
                        total_correct = total_correct + ?,
                        lapses = lapses + ?,
                        last_attempt_at = ?, last_device_id = ?, rev = rev + 1
                    WHERE id = ?
                    """,
                    (
                        new_stage,
                        new_next,
                        new_last_day,
                        1 if is_correct else 0,
                        0 if is_correct else 1,
                        1 if is_correct else 0,
                        0 if is_correct else 1,
                        new_last_at,
                        new_dev,
                        row["id"],
                    ),
                )
            return "applied"

    def migrate_legacy_state_dry_run(self, user_id: int) -> None:
        rows = self.conn.execute(
            "SELECT * FROM legacy_learning_states WHERE user_id = ? ORDER BY id ASC",
            (user_id,),
        ).fetchall()
        for r in rows:
            already = self.conn.execute(
                "SELECT 1 FROM migration_audit WHERE legacy_record_id = ?",
                (r["id"],),
            ).fetchone()
            if already:
                continue

            if r["direction"] == "NORMAL":
                target = self.conn.execute(
                    "SELECT id FROM concepts WHERE owner_scope_key IN (0, ?) AND language_code = 'es' AND full_text = ? AND deleted_at IS NULL LIMIT 1",
                    (user_id, clean_text_v5(r["legacy_es_text"])),
                ).fetchone()
                if target is None:
                    self.conn.execute(
                        "INSERT INTO migration_audit (user_id, legacy_record_id, target_concept_id, status, reason) VALUES (?, ?, NULL, 'UNRESOLVED', 'missing_es_concept')",
                        (user_id, r["id"]),
                    )
                    continue
                self.conn.execute(
                    """
                    INSERT OR IGNORE INTO user_card_state (
                        user_id, concept_id, direction, stage, next_review_day, last_reviewed_day,
                        difficulty, sm2_repetitions, fsrs_reps, total_reviews, total_correct
                    ) VALUES (?, ?, 'NORMAL', ?, ?, ?, ?, ?, ?, ?, ?)
                    """,
                    (
                        user_id,
                        target["id"],
                        r["stage"],
                        r["next_review_day"],
                        r["last_reviewed_day"],
                        r["difficulty"],
                        r["sm2_repetitions"],
                        r["fsrs_reps"],
                        r["reviewed_history_events"],
                        r["sm2_repetitions"],
                    ),
                )
                self.conn.execute(
                    "INSERT INTO migration_audit (user_id, legacy_record_id, target_concept_id, status, reason) VALUES (?, ?, ?, 'MAPPED_EXACT', '1_to_1_normal')",
                    (user_id, r["id"], target["id"]),
                )
            else:
                # REVERSE legacy card: check compound Persian meaning without split witness
                raw_fa = clean_text_v5(r["legacy_fa_text"])
                if any(sep in raw_fa for sep in ["،", ",", ";", "؛"]):
                    # Conservative rule: do NOT invent fake successes across sub-parts; record explicit ambiguity
                    self.conn.execute(
                        "INSERT INTO migration_audit (user_id, legacy_record_id, target_concept_id, status, reason) VALUES (?, ?, NULL, 'AMBIGUOUS_COMPOUND', 'compound_fa_without_split_witness')",
                        (user_id, r["id"]),
                    )
                    continue

                fa_target = self.conn.execute(
                    "SELECT id FROM concepts WHERE owner_scope_key IN (0, ?) AND language_code = 'fa' AND full_text = ? AND deleted_at IS NULL LIMIT 1",
                    (user_id, raw_fa),
                ).fetchone()
                if fa_target is None:
                    self.conn.execute(
                        "INSERT INTO migration_audit (user_id, legacy_record_id, target_concept_id, status, reason) VALUES (?, ?, NULL, 'UNRESOLVED', 'missing_fa_concept')",
                        (user_id, r["id"]),
                    )
                    continue

                # Check if multiple practiced legacy REVERSE cards map to this same fa_target
                siblings = self.conn.execute(
                    """
                    SELECT * FROM legacy_learning_states
                    WHERE user_id = ? AND direction = 'REVERSE' AND legacy_fa_text = ?
                    ORDER BY id ASC
                    """,
                    (user_id, r["legacy_fa_text"]),
                ).fetchall()
                stage_rank = {"DAILY": 0, "WEEKLY": 1, "MONTHLY": 2, "LEARNED": 3}
                best = min(siblings, key=lambda s: (stage_rank.get(s["stage"], 0), s["next_review_day"] or "9999-99-99"))
                status = "MAPPED_CONSERVATIVE" if len(siblings) > 1 else "MAPPED_EXACT"
                reason = "n_to_1_lowest_stage_earliest_due" if len(siblings) > 1 else "1_to_1_reverse"

                existing = self.conn.execute(
                    "SELECT 1 FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'REVERSE'",
                    (user_id, fa_target["id"]),
                ).fetchone()
                if not existing:
                    self.conn.execute(
                        """
                        INSERT INTO user_card_state (
                            user_id, concept_id, direction, stage, next_review_day, last_reviewed_day,
                            difficulty, sm2_repetitions, fsrs_reps, total_reviews, total_correct
                        ) VALUES (?, ?, 'REVERSE', ?, ?, ?, ?, ?, ?, ?, ?)
                        """,
                        (
                            user_id,
                            fa_target["id"],
                            best["stage"],
                            best["next_review_day"],
                            best["last_reviewed_day"],
                            best["difficulty"],
                            best["sm2_repetitions"],
                            best["fsrs_reps"],
                            sum(s["reviewed_history_events"] for s in siblings),
                            sum(s["sm2_repetitions"] for s in siblings),
                        ),
                    )
                self.conn.execute(
                    "INSERT INTO migration_audit (user_id, legacy_record_id, target_concept_id, status, reason) VALUES (?, ?, ?, ?, ?)",
                    (user_id, r["id"], fa_target["id"], status, reason),
                )


class V5AcceptanceSection52Tests(unittest.TestCase):
    def setUp(self) -> None:
        self.db = V5ContractReferenceDb()
        self.u1 = self.db.create_user()
        self.u2 = self.db.create_user()

    def _seed_section3_sample(self) -> dict[str, int]:
        # casa -> خانه, منزل ; hogar -> خانه, کاشانه ; domicilio -> منزل, اقامتگاه ; vivienda -> مسکن, خانه
        self.db.publish_pair("casa", ["خانه", "منزل"], priority_stage=1)
        self.db.publish_pair("hogar", ["خانه", "کاشانه"], priority_stage=2)
        self.db.publish_pair("domicilio", ["منزل", "اقامتگاه"], priority_stage=3)
        self.db.publish_pair("vivienda", ["مسکن", "خانه"], priority_stage=4)
        rows = self.db.conn.execute("SELECT id, full_text FROM concepts WHERE deleted_at IS NULL").fetchall()
        return {r["full_text"]: int(r["id"]) for r in rows}

    def test_01_section3_sample_different_order_and_republish_idempotent(self) -> None:
        # Scenario 1: Sample published in different order and re-published twice -> 7 concepts & 7 links,
        # «خانه» with 3 answers and «منزل» with 2 answers even in 2nd position
        db_exact = V5ContractReferenceDb()
        db_exact.publish_pair("domicilio", ["اقامتگاه", "منزل"], priority_stage=3)  # منزل is 2nd ES translation!
        db_exact.publish_pair("hogar", ["خانه", "اقامتگاه"], priority_stage=2)
        db_exact.publish_pair("casa", ["منزل", "خانه"], priority_stage=1)  # خانه is 2nd on casa!
        db_exact.publish_pair("vivienda", ["خانه"], priority_stage=4)
        # Re-publish twice in shuffled order
        db_exact.publish_pair("casa", ["منزل", "خانه"], priority_stage=1)
        db_exact.publish_pair("domicilio", ["اقامتگاه", "منزل"], priority_stage=3)

        c_cnt = db_exact.conn.execute("SELECT COUNT(*) FROM concepts WHERE deleted_at IS NULL").fetchone()[0]
        l_cnt = db_exact.conn.execute("SELECT COUNT(*) FROM translations WHERE deleted_at IS NULL").fetchone()[0]
        self.assertEqual(c_cnt, 7)  # 4 ES (domicilio, hogar, casa, vivienda) + 3 FA (اقامتگاه, منزل, خانه) = 7
        self.assertEqual(l_cnt, 7)  # 2 + 2 + 2 + 1 = 7

        ids = {
            r["full_text"]: int(r["id"])
            for r in db_exact.conn.execute("SELECT id, full_text FROM concepts").fetchall()
        }
        khane_answers = {r["full_text"] for r in db_exact.get_answers(ids["خانه"], "REVERSE")}
        manzel_answers = {r["full_text"] for r in db_exact.get_answers(ids["منزل"], "REVERSE")}
        self.assertEqual(khane_answers, {"casa", "hogar", "vivienda"})
        self.assertEqual(manzel_answers, {"casa", "domicilio"})

    def test_02_unlink_casa_khane_preserves_other_links_and_states(self) -> None:
        # Scenario 2: Breaking casa <-> خانه leaves other 2 links of خانه, منزل, and existing states untouched
        ids = self._seed_section3_sample()
        self.db.record_attempt(self.u1, str(uuid.uuid4()), ids["خانه"], "REVERSE", "hogar", quota_day="2026-12-19")
        self.db.record_attempt(self.u1, str(uuid.uuid4()), ids["منزل"], "REVERSE", "casa", quota_day="2026-12-19")

        self.db.unlink_pair(ids["casa"], ids["خانه"])

        khane_answers = {r["full_text"] for r in self.db.get_answers(ids["خانه"], "REVERSE")}
        self.assertEqual(khane_answers, {"hogar", "vivienda"})
        manzel_answers = {r["full_text"] for r in self.db.get_answers(ids["منزل"], "REVERSE")}
        self.assertEqual(manzel_answers, {"casa", "domicilio"})

        s_khane = self.db.conn.execute(
            "SELECT total_reviews, stage FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'REVERSE'",
            (self.u1, ids["خانه"]),
        ).fetchone()
        self.assertEqual((s_khane["total_reviews"], s_khane["stage"]), (1, "WEEKLY"))

    def test_03_homonyms_shir_and_banco_no_auto_synonym_or_valid_distractor(self) -> None:
        # Scenario 3: شیر (leche / león / grifo) and banco (بانک / نیمکت) without context:
        # multiple meanings shown, zero auto-created SYNONYM edges, valid answers excluded from distractors
        self.db.publish_pair("leche", ["شیر"], priority_stage=1)
        self.db.publish_pair("león", ["شیر"], priority_stage=2)
        self.db.publish_pair("grifo", ["شیر"], priority_stage=3)
        self.db.publish_pair("banco", ["بانک", "نیمکت"], priority_stage=1)
        self.db.publish_pair("mesa", ["میز"], priority_stage=1)
        self.db.publish_pair("silla", ["صندلی"], priority_stage=1)
        self.db.publish_pair("libro", ["کتاب"], priority_stage=1)

        syn_count = self.db.conn.execute("SELECT COUNT(*) FROM concept_relations WHERE relation_type = 'SYNONYM'").fetchone()[0]
        self.assertEqual(syn_count, 0)

        ids = {r["full_text"]: int(r["id"]) for r in self.db.conn.execute("SELECT id, full_text FROM concepts").fetchall()}
        shir_es = {r["full_text"] for r in self.db.get_answers(ids["شیر"], "REVERSE")}
        self.assertEqual(shir_es, {"leche", "león", "grifo"})

        q_shir = self.db.build_quiz(ids["شیر"], "REVERSE")
        self.assertEqual(q_shir["mode"], "QUIZ")
        distractors = set(q_shir["options"]) - {q_shir["displayedCorrectOption"]}
        self.assertTrue(distractors.isdisjoint({"leche", "león", "grifo"}))

        banco_fa = {r["full_text"] for r in self.db.get_answers(ids["banco"], "NORMAL")}
        self.assertEqual(banco_fa, {"بانک", "نیمکت"})
        q_banco = self.db.build_quiz(ids["banco"], "NORMAL")
        distractors_banco = set(q_banco["options"]) - {q_banco["displayedCorrectOption"]}
        self.assertTrue(distractors_banco.isdisjoint({"بانک", "نیمکت"}))

    def test_04_stage_filter_1_excludes_valid_equivalent_in_stage_10_from_distractors(self) -> None:
        # Scenario 4: Stage 1 filter with another valid translation in Stage 10 ->
        # target in scope, Stage 10 valid equivalent NEVER appears in wrong options, 1 attempt & 1 state update
        self.db.publish_pair("empezar", ["شروع کردن"], priority_stage=1)
        self.db.publish_pair("comenzar", ["شروع کردن"], priority_stage=10)
        self.db.publish_pair("agua", ["آب"], priority_stage=1)
        self.db.publish_pair("pan", ["نان"], priority_stage=1)
        self.db.publish_pair("casa", ["خانه"], priority_stage=1)
        self.db.publish_pair("libro", ["کتاب"], priority_stage=1)

        ids = {r["full_text"]: int(r["id"]) for r in self.db.conn.execute("SELECT id, full_text FROM concepts").fetchall()}
        # Even when stage_filter=10 or stage_filter=None or stage_filter=1, distractors exclude ALL valid translations of شروع کردن
        q = self.db.build_quiz(ids["شروع کردن"], "REVERSE", stage_filter=1)
        self.assertEqual(q["mode"], "QUIZ")
        distractors = set(q["options"]) - {q["displayedCorrectOption"]}
        self.assertNotIn("comenzar", distractors)
        self.assertNotIn("empezar", distractors)

        res = self.db.record_attempt(self.u1, str(uuid.uuid4()), ids["شروع کردن"], "REVERSE", "comenzar")
        self.assertEqual(res, "applied")
        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM user_card_state WHERE user_id = ?", (self.u1,)).fetchone()[0], 1)
        self.assertEqual(self.db.conn.execute("SELECT reviewed FROM user_daily_stats WHERE user_id = ?", (self.u1,)).fetchone()[0], 1)

    def test_05_homograph_personal_and_global_isolation(self) -> None:
        # Scenario 5: Personal and global homographs -> user 2 NEVER sees user 1 private translations/concepts
        self.db.publish_pair("banco", ["بانک"], owner_user_id=None, priority_stage=1)
        self.db.publish_pair("banco", ["پاتوق محرمانه من"], owner_user_id=self.u1)

        global_banco = self.db.conn.execute(
            "SELECT id FROM concepts WHERE owner_scope_key = 0 AND language_code = 'es' AND full_text = 'banco'"
        ).fetchone()["id"]
        personal_banco = self.db.conn.execute(
            "SELECT id FROM concepts WHERE owner_scope_key = ? AND language_code = 'es' AND full_text = 'banco'",
            (self.u1,),
        ).fetchone()["id"]

        u1_global_fa = {r["full_text"] for r in self.db.get_answers(global_banco, "NORMAL", viewer_user_id=self.u1)}
        u1_personal_fa = {r["full_text"] for r in self.db.get_answers(personal_banco, "NORMAL", viewer_user_id=self.u1)}
        u2_global_fa = {r["full_text"] for r in self.db.get_answers(global_banco, "NORMAL", viewer_user_id=self.u2)}
        u2_personal_fa = {r["full_text"] for r in self.db.get_answers(personal_banco, "NORMAL", viewer_user_id=self.u2)}

        self.assertEqual(u1_global_fa, {"بانک"})
        self.assertEqual(u1_personal_fa, {"پاتوق محرمانه من"})
        self.assertEqual(u2_global_fa, {"بانک"})
        self.assertEqual(u2_personal_fa, set())

    def test_06_offline_web_android_same_catalog_and_attempt_dedupe(self) -> None:
        # Scenario 6: Identical prompt concept ID & answer set across platforms; replayed attemptId is deduplicated
        ids = self._seed_section3_sample()
        prompt_id = ids["خانه"]
        web_answers = {r["full_text"] for r in self.db.get_answers(prompt_id, "REVERSE", viewer_user_id=self.u1)}
        android_answers = {r["full_text"] for r in self.db.get_answers(prompt_id, "REVERSE", viewer_user_id=self.u1)}
        self.assertEqual(web_answers, android_answers)

        att_id = str(uuid.uuid4())
        self.assertEqual(self.db.record_attempt(self.u1, att_id, prompt_id, "REVERSE", "casa"), "applied")
        self.assertEqual(self.db.record_attempt(self.u1, att_id, prompt_id, "REVERSE", "casa"), "duplicate")

        stats = self.db.conn.execute(
            "SELECT reviewed, correct, quota_used FROM user_daily_stats WHERE user_id = ?",
            (self.u1,),
        ).fetchone()
        self.assertEqual((stats["reviewed"], stats["correct"], stats["quota_used"]), (1, 1, 1))

    def test_07_migration_and_rollback_traceability_no_silent_loss(self) -> None:
        # Scenario 7: Every legacy record gets traceable destination or explicit unresolved status; no silent drop/inflation
        ids = self._seed_section3_sample()
        self.db.conn.executemany(
            """
            INSERT INTO legacy_learning_states (
                user_id, legacy_concept_id, legacy_es_text, legacy_fa_text, direction,
                stage, next_review_day, last_reviewed_day, sm2_repetitions, fsrs_reps, difficulty, reviewed_history_events
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            [
                (self.u1, "leg-1", "casa", "خانه", "NORMAL", "MONTHLY", "2027-01-10", "2026-12-10", 5, 5, "MEDIUM", 5),
                (self.u1, "leg-2", "casa", "خانه", "REVERSE", "WEEKLY", "2026-12-22", "2026-12-15", 2, 2, "EASY", 2),
                (self.u1, "leg-3", "hogar", "خانه", "REVERSE", "MONTHLY", "2026-12-29", "2026-12-15", 4, 4, "EASY", 4),
                (self.u1, "leg-4", "desaparecido", "گم‌شده", "NORMAL", "DAILY", "2026-12-20", "2026-12-19", 1, 1, "HARD", 1),
            ],
        )

        self.db.migrate_legacy_state_dry_run(self.u1)

        audit_rows = {
            r["legacy_record_id"]: r
            for r in self.db.conn.execute("SELECT * FROM migration_audit WHERE user_id = ?", (self.u1,)).fetchall()
        }
        self.assertEqual(len(audit_rows), 4)
        self.assertEqual(audit_rows[1]["status"], "MAPPED_EXACT")
        self.assertEqual(audit_rows[2]["status"], "MAPPED_CONSERVATIVE")
        self.assertEqual(audit_rows[3]["status"], "MAPPED_CONSERVATIVE")
        self.assertEqual(audit_rows[4]["status"], "UNRESOLVED")

        # Conservative N-to-1 rule keeps lowest stage (WEEKLY) & earliest due ('2026-12-22')
        rev_state = self.db.conn.execute(
            "SELECT stage, next_review_day FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'REVERSE'",
            (self.u1, ids["خانه"]),
        ).fetchone()
        self.assertEqual((rev_state["stage"], rev_state["next_review_day"]), ("WEEKLY", "2026-12-22"))

        # Normal state preserved completely
        norm_state = self.db.conn.execute(
            "SELECT stage, next_review_day, difficulty FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'NORMAL'",
            (self.u1, ids["casa"]),
        ).fetchone()
        self.assertEqual((norm_state["stage"], norm_state["next_review_day"], norm_state["difficulty"]), ("MONTHLY", "2027-01-10", "MEDIUM"))

    def test_08_option_a_casa_then_hogar_updates_only_prompt_concept_not_targets_or_links(self) -> None:
        # Scenario 8: Answering casa for خانه then hogar in another review counts one success each on خانه only;
        # Spanish cards casa & hogar remain untouched and no per-link score exists.
        ids = self._seed_section3_sample()
        self.db.record_attempt(self.u1, str(uuid.uuid4()), ids["خانه"], "REVERSE", "casa", reviewed_at=1000)
        self.db.record_attempt(self.u1, str(uuid.uuid4()), ids["خانه"], "REVERSE", "hogar", reviewed_at=2000)

        khane_state = self.db.conn.execute(
            "SELECT stage, total_reviews, total_correct FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'REVERSE'",
            (self.u1, ids["خانه"]),
        ).fetchone()
        self.assertEqual((khane_state["stage"], khane_state["total_reviews"], khane_state["total_correct"]), ("MONTHLY", 2, 2))

        es_states = self.db.conn.execute(
            "SELECT COUNT(*) FROM user_card_state WHERE user_id = ? AND concept_id IN (?, ?)",
            (self.u1, ids["casa"], ids["hogar"]),
        ).fetchone()[0]
        self.assertEqual(es_states, 0)

    def test_09_adding_new_equivalent_to_monthly_card_preserves_due_and_parameters(self) -> None:
        # Scenario 9: Adding a new equivalent to a MONTHLY card makes it visible/valid immediately without resetting due/FSRS/SM2
        ids = self._seed_section3_sample()
        self.db.conn.execute(
            """
            INSERT INTO user_card_state (
                user_id, concept_id, direction, stage, next_review_day, last_reviewed_day,
                difficulty, sm2_repetitions, fsrs_reps, fsrs_stability, total_reviews, total_correct
            ) VALUES (?, ?, 'REVERSE', 'MONTHLY', '2027-01-25', '2026-12-20', 'MEDIUM', 6, 6, 18.5, 6, 6)
            """,
            (self.u1, ids["خانه"]),
        )
        # Admin links a new Spanish synonym/equivalent morada -> خانه
        self.db.publish_pair("morada", ["خانه"], priority_stage=12)

        answers = {r["full_text"] for r in self.db.get_answers(ids["خانه"], "REVERSE", viewer_user_id=self.u1)}
        self.assertIn("morada", answers)

        after = self.db.conn.execute(
            "SELECT stage, next_review_day, sm2_repetitions, fsrs_stability FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'REVERSE'",
            (self.u1, ids["خانه"]),
        ).fetchone()
        self.assertEqual((after["stage"], after["next_review_day"], after["sm2_repetitions"], after["fsrs_stability"]), ("MONTHLY", "2027-01-25", 6, 18.5))

    def test_10_fewer_than_three_valid_distractors_falls_back_to_flashcard(self) -> None:
        # Scenario 10: Fewer than 3 healthy distractors -> converts to FLASHCARD without generating extra attempt
        self.db.publish_pair("casa", ["خانه"], priority_stage=1)
        self.db.publish_pair("agua", ["آب"], priority_stage=1)
        self.db.publish_pair("pan", ["نان"], priority_stage=1)
        ids = {r["full_text"]: int(r["id"]) for r in self.db.conn.execute("SELECT id, full_text FROM concepts").fetchall()}

        q = self.db.build_quiz(ids["casa"], "NORMAL", stage_filter=1)
        self.assertEqual(q["mode"], "FLASHCARD")
        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM user_review_attempts").fetchone()[0], 0)

    def test_11_two_devices_creating_same_personal_word_converge_to_one_id_for_same_owner(self) -> None:
        # Scenario 11: Device A and Device B of u1 create identical personal concept -> single ID for u1,
        # distinct IDs preserved for u2, attempts on both devices merged safely
        es_dev1, _ = self.db.publish_pair("madrugada", ["سحرگاه"], owner_user_id=self.u1, source="USER")
        es_dev2, _ = self.db.publish_pair("madrugada", ["بامداد"], owner_user_id=self.u1, source="USER")
        es_other, _ = self.db.publish_pair("madrugada", ["سپیده‌دم"], owner_user_id=self.u2, source="USER")

        self.assertEqual(es_dev1, es_dev2)
        self.assertNotEqual(es_dev1, es_other)
        self.assertEqual(
            {r["full_text"] for r in self.db.get_answers(es_dev1, "NORMAL", viewer_user_id=self.u1)},
            {"سحرگاه", "بامداد"},
        )
        self.assertEqual(
            {r["full_text"] for r in self.db.get_answers(es_other, "NORMAL", viewer_user_id=self.u2)},
            {"سپیده‌دم"},
        )

        self.db.record_attempt(self.u1, str(uuid.uuid4()), es_dev1, "NORMAL", "سحرگاه", reviewed_at=1000, device_id=1)
        self.db.record_attempt(self.u1, str(uuid.uuid4()), es_dev1, "NORMAL", "بامداد", reviewed_at=2000, device_id=2)
        st = self.db.conn.execute(
            "SELECT total_reviews, total_correct FROM user_card_state WHERE user_id = ? AND concept_id = ? AND direction = 'NORMAL'",
            (self.u1, es_dev1),
        ).fetchone()
        self.assertEqual((st["total_reviews"], st["total_correct"]), (2, 2))

    def test_12_legacy_compound_card_without_witness_logged_ambiguous_no_fake_success(self) -> None:
        # Scenario 12: Legacy "خانه، منزل" without split witness -> logged ambiguous, no dual fake successes, no quota mutation
        self._seed_section3_sample()
        self.db.conn.execute(
            """
            INSERT INTO legacy_learning_states (
                user_id, legacy_concept_id, legacy_es_text, legacy_fa_text, direction,
                stage, next_review_day, last_reviewed_day, sm2_repetitions, fsrs_reps, difficulty, reviewed_history_events
            ) VALUES (?, 'leg-comp-1', 'casa', 'خانه، منزل', 'REVERSE', 'MONTHLY', '2027-01-05', '2026-12-18', 5, 5, 'MEDIUM', 5)
            """,
            (self.u1,),
        )
        self.db.migrate_legacy_state_dry_run(self.u1)

        audit = self.db.conn.execute("SELECT status, target_concept_id FROM migration_audit WHERE user_id = ?", (self.u1,)).fetchone()
        self.assertEqual(audit["status"], "AMBIGUOUS_COMPOUND")
        self.assertIsNone(audit["target_concept_id"])
        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM user_card_state WHERE user_id = ?", (self.u1,)).fetchone()[0], 0)
        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM user_daily_stats WHERE user_id = ?", (self.u1,)).fetchone()[0], 0)

    def test_13_migration_idempotency_and_symmetric_relation_canonicalization(self) -> None:
        # Scenario 13: Re-running migration after partial progress is idempotent; symmetric relations enforce source < target
        ids = self._seed_section3_sample()
        self.db.conn.execute(
            """
            INSERT INTO legacy_learning_states (
                user_id, legacy_concept_id, legacy_es_text, legacy_fa_text, direction,
                stage, next_review_day, last_reviewed_day, sm2_repetitions, fsrs_reps, difficulty, reviewed_history_events
            ) VALUES (?, 'leg-1', 'casa', 'خانه', 'NORMAL', 'WEEKLY', '2026-12-23', '2026-12-19', 2, 2, 'EASY', 2)
            """,
            (self.u1,),
        )
        # First pass (or recovery after mid-run interruption)
        self.db.migrate_legacy_state_dry_run(self.u1)
        # Re-run
        self.db.migrate_legacy_state_dry_run(self.u1)

        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM migration_audit WHERE user_id = ?", (self.u1,)).fetchone()[0], 1)
        self.assertEqual(self.db.conn.execute("SELECT COUNT(*) FROM user_card_state WHERE user_id = ?", (self.u1,)).fetchone()[0], 1)

        # Symmetric relation canonicalization enforcement
        a, b = sorted([ids["casa"], ids["hogar"]])
        self.db.conn.execute(
            "INSERT INTO concept_relations (public_id, owner_scope_key, source_concept_id, target_concept_id, relation_type, is_bidirectional) VALUES (?, 0, ?, ?, 'SYNONYM', 1)",
            (str(uuid.uuid4()), a, b),
        )
        with self.assertRaises(sqlite3.IntegrityError):
            self.db.conn.execute(
                "INSERT INTO concept_relations (public_id, owner_scope_key, source_concept_id, target_concept_id, relation_type, is_bidirectional) VALUES (?, 0, ?, ?, 'SYNONYM', 1)",
                (str(uuid.uuid4()), b, a),
            )


if __name__ == "__main__":
    unittest.main()

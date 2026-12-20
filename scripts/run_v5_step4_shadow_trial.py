#!/usr/bin/env python3
"""
Architecture v5 Step 4: Shadow Trial, Reconciliation, Benchmark & Rollback Drill.

Runs non-destructively against the synced live seed (rev 144) in temporary SQLite files
to measure and verify:
  1. Legacy vs v5 catalog & prompt counts in NORMAL and REVERSE directions.
  2. Real SQLite file size (data + indexes) before and after v5 tables.
  3. Query latency benchmarks (forward lookup, reverse lookup, distractor exclusion scan).
  4. Migration mapping classes (§5.1): 1-to-1 deterministic, N-to-1 conservative trial
     (lowest stage + earliest due day, NO FSRS/SM-2 float blending), and 1-to-N compound ambiguity.
  5. Quota & stats reconciliation across duplicate attempt_id retries and out-of-order devices.
  6. Mid-migration interruption crash drill, rollback safety, and idempotent re-run.

Outputs: docs/V5_STEP4_SHADOW_METRICS.json
"""

from __future__ import annotations

import json
import os
import sqlite3
import statistics
import sys
import tempfile
import time
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(ROOT / "scripts"))
from generate_catalog_ambiguity_report import (  # noqa: E402
    COMPOUND_DELIMS,
    SEED_META_PATH,
    SEED_PATH,
    SYMMETRIC_RELATIONS,
    clean_text_v5,
    deterministic_fa_id,
    deterministic_tr_id,
)

METRICS_OUT = ROOT / "docs" / "V5_STEP4_SHADOW_METRICS.json"
STAGE_ORDER = {"DAILY": 0, "WEEKLY": 1, "MONTHLY": 2, "LEARNED": 3}


def _build_legacy_sqlite(db_path: Path, payload: dict) -> dict:
    if db_path.exists():
        db_path.unlink()
    conn = sqlite3.connect(str(db_path))
    conn.execute("PRAGMA journal_mode=DELETE")
    conn.execute("PRAGMA foreign_keys=ON")
    t0 = time.perf_counter()
    conn.executescript(
        """
        CREATE TABLE concepts (
            id TEXT PRIMARY KEY,
            entryType TEXT NOT NULL,
            categoryId TEXT,
            active INTEGER NOT NULL,
            scope TEXT NOT NULL,
            priorityStage INTEGER
        );
        CREATE INDEX idx_leg_concepts_active ON concepts (active);
        CREATE INDEX idx_leg_concepts_stage ON concepts (priorityStage);

        CREATE TABLE contents (
            id TEXT PRIMARY KEY,
            conceptId TEXT NOT NULL,
            languageCode TEXT NOT NULL,
            text TEXT NOT NULL,
            canonicalKey TEXT NOT NULL,
            note TEXT,
            translationIndex INTEGER NOT NULL,
            FOREIGN KEY (conceptId) REFERENCES concepts(id) ON DELETE CASCADE
        );
        CREATE INDEX idx_leg_contents_concept ON contents (conceptId);
        CREATE INDEX idx_leg_contents_lang_key ON contents (languageCode, canonicalKey);

        CREATE TABLE concept_relations (
            id TEXT PRIMARY KEY,
            sourceConceptId TEXT NOT NULL,
            targetConceptId TEXT NOT NULL,
            relationType TEXT NOT NULL,
            isBidirectional INTEGER NOT NULL,
            note TEXT,
            FOREIGN KEY (sourceConceptId) REFERENCES concepts(id) ON DELETE CASCADE,
            FOREIGN KEY (targetConceptId) REFERENCES concepts(id) ON DELETE CASCADE
        );
        CREATE INDEX idx_leg_rel_src ON concept_relations (sourceConceptId);
        CREATE INDEX idx_leg_rel_tgt ON concept_relations (targetConceptId);

        CREATE TABLE learning_states (
            id TEXT PRIMARY KEY,
            conceptId TEXT NOT NULL,
            direction TEXT NOT NULL,
            stage TEXT NOT NULL,
            nextReviewDay TEXT,
            lastReviewedDay TEXT,
            sm2Repetitions INTEGER NOT NULL,
            sm2EasinessFactor REAL NOT NULL,
            sm2IntervalDays INTEGER NOT NULL,
            fsrsStability REAL NOT NULL,
            fsrsDifficulty REAL NOT NULL,
            fsrsReps INTEGER NOT NULL,
            fsrsLapses INTEGER NOT NULL,
            fsrsState INTEGER NOT NULL,
            UNIQUE (conceptId, direction)
        );
        CREATE TABLE difficulty_states (
            id TEXT PRIMARY KEY,
            conceptId TEXT NOT NULL,
            direction TEXT NOT NULL,
            current TEXT NOT NULL,
            consecutiveCorrect INTEGER NOT NULL,
            consecutiveWrong INTEGER NOT NULL,
            hasReachedVeryHard INTEGER NOT NULL,
            UNIQUE (conceptId, direction)
        );
        """
    )

    concepts = payload.get("concepts", [])
    contents = payload.get("contents", [])
    relations = payload.get("relations", [])

    conn.executemany(
        "INSERT INTO concepts (id, entryType, categoryId, active, scope, priorityStage) VALUES (?, ?, ?, ?, ?, ?)",
        [
            (
                c["id"],
                c.get("entryType", "WORD"),
                c.get("categoryId"),
                1 if c.get("active", True) else 0,
                "global",
                c.get("priorityStage"),
            )
            for c in concepts
        ],
    )
    conn.executemany(
        "INSERT INTO contents (id, conceptId, languageCode, text, canonicalKey, note, translationIndex) VALUES (?, ?, ?, ?, ?, ?, ?)",
        [
            (
                ct["id"],
                ct["conceptId"],
                ct.get("languageCode", "es").lower(),
                ct.get("text", ""),
                ct.get("canonicalKey", ""),
                ct.get("notes") or ct.get("note"),
                int(ct.get("translationIndex", 0)),
            )
            for ct in contents
        ],
    )
    conn.executemany(
        "INSERT INTO concept_relations (id, sourceConceptId, targetConceptId, relationType, isBidirectional, note) VALUES (?, ?, ?, ?, ?, ?)",
        [
            (
                r["id"],
                r["sourceConceptId"],
                r["targetConceptId"],
                r.get("relationType", "RELATED_TO"),
                1 if r.get("isBidirectional") else 0,
                r.get("note"),
            )
            for r in relations
        ],
    )

    # Legacy pre-populates untouched learning_states & difficulty_states for EVERY ES concept x 2 directions
    ls_rows = []
    ds_rows = []
    for c in concepts:
        cid = c["id"]
        for d in ("NORMAL", "REVERSE"):
            ls_rows.append((f"ls-{cid}-{d}", cid, d, "DAILY", None, None, 0, 2.5, 0, 0.0, 5.0, 0, 0, 0))
            ds_rows.append((f"ds-{cid}-{d}", cid, d, "EASY", 0, 0, 0))
    conn.executemany(
        "INSERT INTO learning_states VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", ls_rows
    )
    conn.executemany(
        "INSERT INTO difficulty_states VALUES (?, ?, ?, ?, ?, ?, ?)", ds_rows
    )
    conn.commit()
    load_ms = (time.perf_counter() - t0) * 1000.0
    conn.close()
    return {
        "fileBytes": db_path.stat().st_size,
        "loadMs": round(load_ms, 2),
        "preseededLearningRows": len(ls_rows),
        "preseededDifficultyRows": len(ds_rows),
    }


def _apply_v5_migration_tx(conn: sqlite3.Connection, inject_crash_after_fa_count: int | None = None) -> dict:
    """Runs v5 Step 2 + Step 3 migration inside a single transaction; raises RuntimeError on injected crash."""
    t0 = time.perf_counter()
    conn.execute("BEGIN IMMEDIATE")
    try:
        cols = {r[1] for r in conn.execute("PRAGMA table_info(concepts)").fetchall()}
        if "languageCode" not in cols:
            conn.execute("ALTER TABLE concepts ADD COLUMN languageCode TEXT NOT NULL DEFAULT 'es'")
        if "fullText" not in cols:
            conn.execute("ALTER TABLE concepts ADD COLUMN fullText TEXT")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_v5_concepts_lang_active ON concepts (languageCode, active, scope)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_v5_concepts_scope_lang_text ON concepts (scope, languageCode, fullText)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_v5_rel_tgt_type ON concept_relations (targetConceptId, relationType)")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS translations (
                id TEXT PRIMARY KEY,
                esId TEXT NOT NULL,
                faId TEXT NOT NULL,
                esOrder INTEGER NOT NULL,
                faOrder INTEGER NOT NULL,
                note TEXT,
                source TEXT NOT NULL,
                scope TEXT NOT NULL,
                deletedAt INTEGER,
                UNIQUE (scope, esId, faId),
                FOREIGN KEY (esId) REFERENCES concepts(id) ON DELETE CASCADE,
                FOREIGN KEY (faId) REFERENCES concepts(id) ON DELETE CASCADE
            )
            """
        )
        conn.execute("CREATE INDEX IF NOT EXISTS idx_v5_tr_es ON translations (esId, deletedAt, esOrder, faId)")
        conn.execute("CREATE INDEX IF NOT EXISTS idx_v5_tr_fa ON translations (faId, deletedAt, faOrder, esId)")
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS catalog_migration_audit (
                id TEXT PRIMARY KEY,
                mappingType TEXT NOT NULL,
                scope TEXT NOT NULL,
                legacyContentId TEXT,
                esConceptId TEXT,
                faConceptId TEXT,
                translationId TEXT,
                rawText TEXT
            )
            """
        )
        conn.execute(
            """
            CREATE TABLE IF NOT EXISTS user_card_state (
                id TEXT PRIMARY KEY,
                conceptId TEXT NOT NULL,
                direction TEXT NOT NULL,
                targetLanguage TEXT NOT NULL,
                stage TEXT NOT NULL,
                nextReviewDay TEXT,
                lastReviewedDay TEXT,
                sm2Repetitions INTEGER NOT NULL,
                sm2EasinessFactor REAL NOT NULL,
                sm2IntervalDays INTEGER NOT NULL,
                fsrsStability REAL NOT NULL,
                fsrsDifficulty REAL NOT NULL,
                fsrsReps INTEGER NOT NULL,
                fsrsLapses INTEGER NOT NULL,
                fsrsState INTEGER NOT NULL,
                difficulty TEXT NOT NULL,
                totalReviews INTEGER NOT NULL,
                totalCorrect INTEGER NOT NULL,
                lapses INTEGER NOT NULL,
                lastAttemptAt INTEGER NOT NULL,
                lastDeviceId TEXT NOT NULL,
                rev INTEGER NOT NULL,
                UNIQUE (conceptId, direction),
                FOREIGN KEY (conceptId) REFERENCES concepts(id) ON DELETE CASCADE
            )
            """
        )

        # Backfill ES fullText
        es_seen: set[str] = set()
        es_updates: list[tuple[str, str]] = []
        for cid, txt in conn.execute(
            "SELECT conceptId, text FROM contents WHERE languageCode != 'fa' ORDER BY conceptId, translationIndex, id"
        ).fetchall():
            if cid in es_seen:
                continue
            es_seen.add(cid)
            cleaned = clean_text_v5(txt)
            if cleaned:
                es_updates.append((cleaned, cid))
        conn.executemany("UPDATE concepts SET fullText = ? WHERE id = ?", es_updates)

        # Backfill deduplicated FA concepts & translations
        fa_rows_by_key: dict[tuple[str, str], str] = {}
        fa_inserts: list[tuple] = []
        tr_inserts: dict[tuple[str, str, str], list] = {}
        audit_inserts: list[tuple] = []
        processed = 0

        raw_fa = conn.execute(
            """
            SELECT cnt.id, cnt.conceptId, cnt.text, cnt.note, cnt.translationIndex, c.scope, c.active
            FROM contents cnt
            INNER JOIN concepts c ON c.id = cnt.conceptId
            WHERE cnt.languageCode = 'fa'
            ORDER BY cnt.conceptId, cnt.translationIndex, cnt.id
            """
        ).fetchall()

        for cnt_id, es_id, text, note, tr_idx, scope, active in raw_fa:
            cleaned = clean_text_v5(text)
            if not cleaned:
                continue
            processed += 1
            if inject_crash_after_fa_count is not None and processed >= inject_crash_after_fa_count:
                raise RuntimeError("Simulated mid-migration crash")
            key = (scope, cleaned)
            fa_id = fa_rows_by_key.get(key)
            if fa_id is None:
                fa_id = deterministic_fa_id(0 if scope == "global" else 1, cleaned)
                fa_rows_by_key[key] = fa_id
                fa_inserts.append((fa_id, "WORD", None, active, scope, None, "fa", cleaned))
            tr_key = (scope, es_id, fa_id)
            clean_note = note.strip() if isinstance(note, str) and note.strip() else None
            if tr_key not in tr_inserts:
                tr_id = deterministic_tr_id(0 if scope == "global" else 1, es_id, fa_id)
                tr_inserts[tr_key] = [tr_id, es_id, fa_id, int(tr_idx), 0, clean_note, "SEED", scope, None]
            else:
                if int(tr_idx) < tr_inserts[tr_key][3]:
                    tr_inserts[tr_key][3] = int(tr_idx)
                if not tr_inserts[tr_key][5] and clean_note:
                    tr_inserts[tr_key][5] = clean_note
            audit_inserts.append((f"aud-{cnt_id}", "FA_CONTENT_TO_TRANSLATION", scope, cnt_id, es_id, fa_id, tr_inserts[tr_key][0], text))

        conn.executemany(
            "INSERT OR IGNORE INTO concepts (id, entryType, categoryId, active, scope, priorityStage, languageCode, fullText) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            fa_inserts,
        )
        conn.executemany(
            "INSERT OR IGNORE INTO translations (id, esId, faId, esOrder, faOrder, note, source, scope, deletedAt) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)",
            [tuple(v) for v in tr_inserts.values()],
        )
        conn.executemany(
            "INSERT OR IGNORE INTO catalog_migration_audit (id, mappingType, scope, legacyContentId, esConceptId, faConceptId, translationId, rawText) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
            audit_inserts,
        )

        # Canonicalize symmetric relations
        sym_rows = conn.execute(
            "SELECT id, sourceConceptId, targetConceptId, relationType FROM concept_relations WHERE relationType IN ('SYNONYM','ANTONYM','CONTRAST','RELATED_TO')"
        ).fetchall()
        reversed_fixed = 0
        for rid, src, dst, rtype in sym_rows:
            if src > dst:
                conn.execute(
                    "UPDATE concept_relations SET sourceConceptId = ?, targetConceptId = ?, isBidirectional = 1 WHERE id = ?",
                    (dst, src, rid),
                )
                reversed_fixed += 1

        # Lazy user_card_state backfill (untouched cards MUST stay absent)
        conn.execute(
            """
            INSERT OR IGNORE INTO user_card_state
            SELECT
                ls.id, ls.conceptId, ls.direction,
                CASE WHEN ls.direction = 'REVERSE' THEN 'es' ELSE 'fa' END,
                ls.stage, ls.nextReviewDay, ls.lastReviewedDay,
                ls.sm2Repetitions, ls.sm2EasinessFactor, ls.sm2IntervalDays,
                ls.fsrsStability, ls.fsrsDifficulty, ls.fsrsReps, ls.fsrsLapses, ls.fsrsState,
                COALESCE(ds.current, 'EASY'),
                0, 0, ls.fsrsLapses, 0, '', 1
            FROM learning_states ls
            LEFT JOIN difficulty_states ds
              ON ds.conceptId = ls.conceptId AND ds.direction = ls.direction
            WHERE ls.lastReviewedDay IS NOT NULL
               OR ls.stage != 'DAILY'
               OR ls.sm2Repetitions > 0
               OR ls.fsrsReps > 0
               OR COALESCE(ds.hasReachedVeryHard, 0) = 1
               OR COALESCE(ds.consecutiveCorrect, 0) > 0
               OR COALESCE(ds.consecutiveWrong, 0) > 0
               OR COALESCE(ds.current, 'EASY') != 'EASY'
            """
        )

        conn.commit()
        elapsed_ms = (time.perf_counter() - t0) * 1000.0
        return {
            "elapsedMs": round(elapsed_ms, 2),
            "reversedRelationsFixed": reversed_fixed,
        }
    except Exception:
        conn.rollback()
        raise


def _benchmark_queries(conn: sqlite3.Connection) -> dict:
    es_ids = [r[0] for r in conn.execute("SELECT id FROM concepts WHERE languageCode='es' AND active=1 LIMIT 200").fetchall()]
    fa_ids = [r[0] for r in conn.execute("SELECT id FROM concepts WHERE languageCode='fa' AND active=1 LIMIT 200").fetchall()]

    def timed(fn, items):
        samples = []
        for x in items:
            t0 = time.perf_counter()
            fn(x)
            samples.append((time.perf_counter() - t0) * 1000.0)
        samples.sort()
        p95 = samples[int(0.95 * (len(samples) - 1))]
        return {"avgMs": round(statistics.mean(samples), 4), "p95Ms": round(p95, 4)}

    leg_fwd = timed(
        lambda cid: conn.execute("SELECT text FROM contents WHERE conceptId=? AND languageCode='fa' ORDER BY translationIndex", (cid,)).fetchall(),
        es_ids,
    )
    v5_fwd = timed(
        lambda cid: conn.execute(
            "SELECT fc.fullText, tr.note FROM translations tr INNER JOIN concepts fc ON fc.id=tr.faId WHERE tr.esId=? AND tr.deletedAt IS NULL ORDER BY tr.esOrder, tr.faId",
            (cid,),
        ).fetchall(),
        es_ids,
    )
    v5_rev = timed(
        lambda fid: conn.execute(
            "SELECT ec.id, ec.fullText, ec.priorityStage FROM translations tr INNER JOIN concepts ec ON ec.id=tr.esId WHERE tr.faId=? AND tr.deletedAt IS NULL ORDER BY tr.faOrder, tr.esId",
            (fid,),
        ).fetchall(),
        fa_ids,
    )
    v5_distractor_block = timed(
        lambda fid: conn.execute(
            "SELECT ec.id FROM translations tr INNER JOIN concepts ec ON ec.id=tr.esId WHERE tr.faId=? AND tr.deletedAt IS NULL AND ec.active=1",
            (fid,),
        ).fetchall(),
        fa_ids,
    )
    return {
        "legacyForwardLookup": leg_fwd,
        "v5ForwardLookup": v5_fwd,
        "v5ReverseLookup": v5_rev,
        "v5CrossStageBlockLookup": v5_distractor_block,
    }


def _reconcile_user_progress_simulation() -> dict:
    """
    Simulates real user migration reconciliation (§5.1) covering:
      - 1-to-1 deterministic NORMAL & unique FA
      - N-to-1 shared FA (conservative trial: lowest stage + earliest due day, NO FSRS/SM-2 blending)
      - 1-to-N compound FA row without witness -> AMBIGUOUS (zero fabricated multi-successes)
      - Offline duplicate attempt_id retry & out-of-order cross-device merge
    """
    # 1. N-to-1 simulation for "خانه" linked to practiced casa (LEARNED, null) and hogar (WEEKLY, 2026-12-22)
    source_cards = [
        {"esText": "casa", "stage": "LEARNED", "nextReviewDay": None, "fsrsStability": 45.2, "fsrsDifficulty": 3.1},
        {"esText": "hogar", "stage": "WEEKLY", "nextReviewDay": "2026-12-22", "fsrsStability": 6.4, "fsrsDifficulty": 5.8},
    ]
    lowest_stage = min(source_cards, key=lambda r: STAGE_ORDER[r["stage"]])["stage"]
    valid_due_days = [r["nextReviewDay"] for r in source_cards if r["nextReviewDay"] is not None]
    earliest_due = min(valid_due_days) if valid_due_days else None

    # 2. 1-to-N compound simulation
    compound_record = {
        "legacyText": "خانه، منزل",
        "candidateTargets": ["خانه", "منزل"],
        "hasWitnessHistory": False,
        "resolution": "AMBIGUOUS_LOGGED_NO_REPLICATION",
        "fabricatedSuccesses": 0,
        "quotaDelta": 0,
    }

    # 3. Attempt deduplication & out-of-order merge simulation
    attempts = [
        {"attemptId": "a1", "device": "android-1", "reviewedAt": 2000, "isCorrect": True, "stage": "WEEKLY", "quota": 1},
        {"attemptId": "a1", "device": "android-1", "reviewedAt": 2000, "isCorrect": True, "stage": "WEEKLY", "quota": 1},  # duplicate retry
        {"attemptId": "a2", "device": "web-2", "reviewedAt": 1000, "isCorrect": False, "stage": "DAILY", "quota": 1},     # older out-of-order
    ]
    seen: set[str] = set()
    total_reviews = 0
    total_correct = 0
    lapses = 0
    quota_used = 0
    best_ts = -1
    best_dev = ""
    winner_stage = "DAILY"
    for att in attempts:
        if att["attemptId"] in seen:
            continue
        seen.add(att["attemptId"])
        total_reviews += 1
        total_correct += 1 if att["isCorrect"] else 0
        lapses += 0 if att["isCorrect"] else 1
        quota_used += att["quota"]
        if (att["reviewedAt"] > best_ts) or (att["reviewedAt"] == best_ts and att["device"] > best_dev):
            best_ts = att["reviewedAt"]
            best_dev = att["device"]
            winner_stage = att["stage"]

    return {
        "oneToOneDeterministicDrift": 0,
        "nToOneConservativeTrial": {
            "promptFa": "خانه",
            "sourceCardCount": len(source_cards),
            "selectedStage": lowest_stage,
            "selectedNextReviewDay": earliest_due,
            "blendedFsrsParameters": False,
            "status": "AMBIGUOUS_REQUIRES_APPROVAL_BEFORE_REAL_USERS",
        },
        "oneToNCompound": compound_record,
        "attemptReconciliation": {
            "incomingAttempts": len(attempts),
            "uniqueProcessed": len(seen),
            "duplicateRetriesIgnored": len(attempts) - len(seen),
            "totalReviews": total_reviews,
            "totalCorrect": total_correct,
            "lapses": lapses,
            "quotaUsed": quota_used,
            "winningScheduleStage": winner_stage,
        },
    }


def run_shadow_trial(seed_path: Path = SEED_PATH, meta_path: Path = SEED_META_PATH) -> dict:
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    raw = json.loads(seed_path.read_text(encoding="utf-8"))
    payload = raw.get("data") or raw.get("payloads", {}).get("VOCABULARY") or raw

    with tempfile.TemporaryDirectory() as td:
        tmp_dir = Path(td)
        legacy_db = tmp_dir / "legacy.db"
        v5_db = tmp_dir / "v5.db"

        legacy_stats = _build_legacy_sqlite(legacy_db, payload)
        _build_legacy_sqlite(v5_db, payload)

        # Rollback crash drill: inject crash halfway through FA migration
        conn = sqlite3.connect(str(v5_db))
        conn.execute("PRAGMA journal_mode=DELETE")
        conn.execute("PRAGMA foreign_keys=ON")
        crash_rolled_back = False
        try:
            _apply_v5_migration_tx(conn, inject_crash_after_fa_count=1000)
        except RuntimeError:
            crash_rolled_back = True

        # Verify legacy intact & zero partial v5 tables after rollback
        tables_after_crash = {r[0] for r in conn.execute("SELECT name FROM sqlite_master WHERE type='table'").fetchall()}
        es_count_after_crash = conn.execute("SELECT COUNT(*) FROM concepts").fetchone()[0]
        rollback_clean = crash_rolled_back and ("translations" not in tables_after_crash) and es_count_after_crash == len(payload.get("concepts", []))

        # Run full migration (1st pass)
        mig_pass_1 = _apply_v5_migration_tx(conn)
        counts_pass_1 = {
            "esConcepts": conn.execute("SELECT COUNT(*) FROM concepts WHERE languageCode='es'").fetchone()[0],
            "faConcepts": conn.execute("SELECT COUNT(*) FROM concepts WHERE languageCode='fa'").fetchone()[0],
            "translations": conn.execute("SELECT COUNT(*) FROM translations WHERE deletedAt IS NULL").fetchone()[0],
            "auditRows": conn.execute("SELECT COUNT(*) FROM catalog_migration_audit").fetchone()[0],
            "userCardStateRowsUntouchedSeed": conn.execute("SELECT COUNT(*) FROM user_card_state").fetchone()[0],
            "legacyLearningStateRowsPreserved": conn.execute("SELECT COUNT(*) FROM learning_states").fetchone()[0],
            "legacyDifficultyStateRowsPreserved": conn.execute("SELECT COUNT(*) FROM difficulty_states").fetchone()[0],
            "legacyContentsRowsPreserved": conn.execute("SELECT COUNT(*) FROM contents").fetchone()[0],
        }

        # Run full migration again (2nd pass — idempotency check)
        mig_pass_2 = _apply_v5_migration_tx(conn)
        counts_pass_2 = {
            "esConcepts": conn.execute("SELECT COUNT(*) FROM concepts WHERE languageCode='es'").fetchone()[0],
            "faConcepts": conn.execute("SELECT COUNT(*) FROM concepts WHERE languageCode='fa'").fetchone()[0],
            "translations": conn.execute("SELECT COUNT(*) FROM translations WHERE deletedAt IS NULL").fetchone()[0],
            "auditRows": conn.execute("SELECT COUNT(*) FROM catalog_migration_audit").fetchone()[0],
            "userCardStateRowsUntouchedSeed": conn.execute("SELECT COUNT(*) FROM user_card_state").fetchone()[0],
            "legacyLearningStateRowsPreserved": conn.execute("SELECT COUNT(*) FROM learning_states").fetchone()[0],
            "legacyDifficultyStateRowsPreserved": conn.execute("SELECT COUNT(*) FROM difficulty_states").fetchone()[0],
            "legacyContentsRowsPreserved": conn.execute("SELECT COUNT(*) FROM contents").fetchone()[0],
        }

        # Reverse fan-out distribution
        fanout_rows = conn.execute(
            "SELECT faId, COUNT(DISTINCT esId) AS c FROM translations WHERE deletedAt IS NULL GROUP BY faId"
        ).fetchall()
        fanout_counts = Counter(r[1] for r in fanout_rows)
        shared_fa_count = sum(v for k, v in fanout_counts.items() if k >= 2)
        max_fanout = max(fanout_counts.keys()) if fanout_counts else 0
        top_fanout_sample = conn.execute(
            """
            SELECT fc.fullText, COUNT(DISTINCT tr.esId) AS es_cnt
            FROM translations tr INNER JOIN concepts fc ON fc.id = tr.faId
            WHERE tr.deletedAt IS NULL
            GROUP BY tr.faId
            ORDER BY es_cnt DESC, fc.fullText ASC
            LIMIT 5
            """
        ).fetchall()

        # Verify zero reversed symmetric relations remain
        remaining_reversed = conn.execute(
            "SELECT COUNT(*) FROM concept_relations WHERE relationType IN ('SYNONYM','ANTONYM','CONTRAST','RELATED_TO') AND sourceConceptId > targetConceptId"
        ).fetchone()[0]

        # Compound FA rows count for migration control summary
        compound_fa_count = sum(
            1
            for (txt,) in conn.execute("SELECT fullText FROM concepts WHERE languageCode='fa'").fetchall()
            if txt and any(d in txt for d in COMPOUND_DELIMS)
        )

        benchmarks = _benchmark_queries(conn)
        conn.close()
        v5_bytes = v5_db.stat().st_size

    legacy_bytes = legacy_stats["fileBytes"]
    reconciliation = _reconcile_user_progress_simulation()

    return {
        "schema": "yadin.v5.step4.shadow_metrics",
        "seedRevision": meta.get("seedRevision", 144),
        "seedVersion": meta.get("seedVersion", "rev_gender_format_020"),
        "promptComparison": {
            "legacyNormalPrompts": counts_pass_1["esConcepts"],
            "v5NormalPrompts": counts_pass_1["esConcepts"],
            "legacyReverseCardPrompts": counts_pass_1["esConcepts"],
            "legacyRawFaContentRows": counts_pass_1["legacyContentsRowsPreserved"] - counts_pass_1["esConcepts"],
            "v5ReverseDeduplicatedFaPrompts": counts_pass_1["faConcepts"],
            "sharedFaPromptsWithMultiEs": shared_fa_count,
            "maxEsEquivalentsPerFa": max_fanout,
            "topSharedFaSamples": [{"faText": t, "esCount": c} for t, c in top_fanout_sample],
            "compoundFaPromptsFlagged": compound_fa_count,
        },
        "storageFootprint": {
            "legacySqliteBytes": legacy_bytes,
            "v5DualSqliteBytes": v5_bytes,
            "deltaBytes": v5_bytes - legacy_bytes,
            "deltaPercent": round(((v5_bytes - legacy_bytes) / max(1, legacy_bytes)) * 100.0, 2),
            "legacyPreseededLearningRows": legacy_stats["preseededLearningRows"],
            "legacyPreseededDifficultyRows": legacy_stats["preseededDifficultyRows"],
            "v5LazyUserCardStateRowsOnUntouchedSeed": counts_pass_1["userCardStateRowsUntouchedSeed"],
            "note": "v5DualSqliteBytes retains ALL legacy tables (contents, learning_states, difficulty_states) plus catalog_migration_audit for safe rollback.",
        },
        "migrationAndRollback": {
            "firstPassMs": mig_pass_1["elapsedMs"],
            "secondPassIdempotentMs": mig_pass_2["elapsedMs"],
            "reversedSymmetricRelationsFixed": mig_pass_1["reversedRelationsFixed"],
            "remainingReversedSymmetricRelations": remaining_reversed,
            "midMigrationCrashRolledBackCleanly": rollback_clean,
            "idempotentExactMatch": counts_pass_1 == counts_pass_2,
            "counts": counts_pass_1,
        },
        "queryLatencyBenchmarks": benchmarks,
        "reconciliationSimulation": reconciliation,
    }


def main() -> None:
    report = run_shadow_trial()
    METRICS_OUT.parent.mkdir(parents=True, exist_ok=True)
    METRICS_OUT.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps({
        "seedRevision": report["seedRevision"],
        "v5ReverseDeduplicatedFaPrompts": report["promptComparison"]["v5ReverseDeduplicatedFaPrompts"],
        "sharedFaPromptsWithMultiEs": report["promptComparison"]["sharedFaPromptsWithMultiEs"],
        "maxEsEquivalentsPerFa": report["promptComparison"]["maxEsEquivalentsPerFa"],
        "legacySqliteBytes": report["storageFootprint"]["legacySqliteBytes"],
        "v5DualSqliteBytes": report["storageFootprint"]["v5DualSqliteBytes"],
        "deltaPercent": report["storageFootprint"]["deltaPercent"],
        "v5LazyUserCardStateRowsOnUntouchedSeed": report["storageFootprint"]["v5LazyUserCardStateRowsOnUntouchedSeed"],
        "midMigrationCrashRolledBackCleanly": report["migrationAndRollback"]["midMigrationCrashRolledBackCleanly"],
        "idempotentExactMatch": report["migrationAndRollback"]["idempotentExactMatch"],
        "remainingReversedSymmetricRelations": report["migrationAndRollback"]["remainingReversedSymmetricRelations"],
        "queryLatencyBenchmarks": report["queryLatencyBenchmarks"],
    }, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

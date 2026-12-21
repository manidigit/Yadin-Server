#!/usr/bin/env python3
"""
Stage 2A verification tests:
  1. Read-only SQL audit script safety & completeness
  2. Dry-run migration reconciliation simulator invariants
  3. Independent Persian 20-stage & base difficulty classifier + >=30 samples/stage
  4. Stage 2A scope boundary (no 023 migration written yet)
"""

from __future__ import annotations

import inspect
import json
import re
import sys
import unittest
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
SCRIPTS_DIR = REPO_ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import persian_classifier_stage2a as pc  # noqa: E402
import stage2a_migration_audit as sma  # noqa: E402


class Stage2AReadOnlySqlAuditTest(unittest.TestCase):
    def test_sql_audit_is_strictly_read_only_and_covers_required_sections(self) -> None:
        sql_path = REPO_ROOT / "database" / "audits" / "stage2a_pre_migration_readonly_audit.sql"
        self.assertTrue(sql_path.exists(), "Read-only Stage 2A SQL audit must exist")
        raw = sql_path.read_text(encoding="utf-8")

        self.assertIn("SET SESSION TRANSACTION READ ONLY;", raw)

        # Strip SQL line comments before scanning for write keywords
        non_comment = "\n".join(line for line in raw.splitlines() if not line.lstrip().startswith("--"))
        forbidden_dml_ddl = re.compile(
            r"\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE\s+TABLE|REPLACE\s+INTO)\b",
            re.IGNORECASE,
        )
        self.assertIsNone(
            forbidden_dml_ddl.search(non_comment),
            "Read-only audit SQL must contain zero mutating DDL/DML statements",
        )

        for required_token in (
            "MAPPED_EXACT",
            "MAPPED_CONSERVATIVE",
            "AMBIGUOUS_COMPOUND",
            "UNRESOLVED",
            "ONE_TO_ONE",
            "N_TO_ONE",
            "ONE_TO_N",
            "ZERO_TARGET",
            "duplicate_attempt_id_rows",
            "cards_with_stage_drop",
            "cards_with_earlier_due_shift",
            "GROUP BY user_id, direction",
        ):
            self.assertIn(required_token, raw, f"Missing required SQL audit section/column: {required_token}")

    def test_no_stage2b_migration_created_yet(self) -> None:
        migrations_023 = list((REPO_ROOT / "database" / "migrations").glob("023*.sql"))
        self.assertEqual(migrations_023, [], "Stage 2A must not create operational migration 023 yet")


class Stage2AMigrationSimulatorTest(unittest.TestCase):
    def test_simulator_conservation_and_safety_invariants(self) -> None:
        dataset = sma.build_realistic_multiuser_fixture()
        report = sma.run_readonly_audit(dataset)

        self.assertEqual(report["mode"], "READ_ONLY_DRY_RUN_SIMULATION")
        self.assertFalse(report["operationalDatabaseModified"])
        self.assertTrue(report["invariants"]["conservationOk"])
        self.assertEqual(report["invariants"]["crossDirectionTransferCount"], 0)
        self.assertEqual(report["invariants"]["artificialFsrsSm2BlendCount"], 0)
        self.assertEqual(report["invariants"]["ambiguousHistoryDeletedCount"], 0)
        self.assertEqual(report["invariants"]["ambiguousHistoryDuplicatedCount"], 0)

        totals = report["summaryTotals"]
        self.assertEqual(
            totals["mappedExact"] + totals["mappedConservative"] + totals["ambiguousCompound"] + totals["unresolved"],
            totals["totalInputRows"],
        )
        self.assertEqual(
            totals["cardinalityOneToOne"] + totals["cardinalityNToOne"] + totals["cardinalityOneToN"] + totals["cardinalityNoTarget"],
            totals["totalInputRows"],
        )
        self.assertGreater(totals["potentialLevelDrops"], 0)
        self.assertGreater(totals["potentialDueDateShifts"], 0)
        self.assertGreater(totals["duplicateHistoryAttemptRows"], 0)

        # Verify committed JSON simulation matches fixture run
        sim_json_path = REPO_ROOT / "docs" / "V5_STAGE2A_MIGRATION_SIMULATION.json"
        self.assertTrue(sim_json_path.exists())
        committed = json.loads(sim_json_path.read_text(encoding="utf-8"))
        self.assertEqual(committed["summaryTotals"], report["summaryTotals"])

    def test_replay_isolates_directions_and_deduplicates_attempts(self) -> None:
        attempts = [
            # Opposite direction attempts MUST NEVER leak into REVERSE replay
            {"attempt_id": "n-1", "direction": "NORMAL", "reviewed_at": 1000, "reviewed_day": "2026-12-01", "is_correct": True},
            {"attempt_id": "n-2", "direction": "NORMAL", "reviewed_at": 2000, "reviewed_day": "2026-12-02", "is_correct": True},
            # Valid REVERSE attempts + 1 duplicate retry
            {"attempt_id": "r-1", "direction": "REVERSE", "reviewed_at": 1500, "reviewed_day": "2026-12-01", "is_correct": True},
            {"attempt_id": "r-1", "direction": "REVERSE", "reviewed_at": 1500, "reviewed_day": "2026-12-01", "is_correct": True},
            {"attempt_id": "r-2", "direction": "REVERSE", "reviewed_at": 2500, "reviewed_day": "2026-12-05", "is_correct": False},
        ]
        res = sma.replay_history_chronologically(attempts, expected_direction="REVERSE")
        self.assertEqual(res["cross_direction_skipped"], 2)
        self.assertEqual(res["duplicate_attempts_deduped"], 1)
        self.assertEqual(res["unique_replayed_attempts"], 2)
        self.assertEqual(res["stage"], "DAILY")
        self.assertFalse(res["blended_parameters"])


class Stage2APersianClassifierTest(unittest.TestCase):
    def test_classifier_signature_has_no_spanish_parameters(self) -> None:
        sig = inspect.signature(pc.classify_persian_entry)
        param_names = set(sig.parameters.keys())
        self.assertTrue(param_names.isdisjoint({"es_text", "es_stage", "es_difficulty", "spanish_text"}))

    def test_stage_and_difficulty_independence_and_unclassified(self) -> None:
        # Low-stage unvowelled homograph -> early stage or low stage with HARD difficulty
        homograph = pc.classify_persian_entry("شیر")
        self.assertEqual(homograph.priority_stage, 1)
        self.assertEqual(homograph.default_difficulty, "HARD")
        self.assertTrue(homograph.is_homograph)

        # Idiom -> Stage 18 VERY_HARD
        idiom = pc.classify_persian_entry("آب در هاون کوبیدن", entry_type="IDIOM")
        self.assertEqual(idiom.priority_stage, 18)
        self.assertEqual(idiom.default_difficulty, "VERY_HARD")

        # Everyday tanwin words ("لطفاً", "بله لطفاً") must stay Stage 1 EASY NEUTRAL, not WRITTEN_FORMAL
        polite = pc.classify_persian_entry("لطفاً")
        self.assertEqual(polite.priority_stage, 1)
        self.assertEqual(polite.default_difficulty, "EASY")
        self.assertNotEqual(polite.register, "WRITTEN_FORMAL")
        polite_phrase = pc.classify_persian_entry("بله لطفاً")
        self.assertEqual(polite_phrase.priority_stage, 1)
        self.assertEqual(polite_phrase.default_difficulty, "EASY")
        self.assertNotEqual(polite_phrase.register, "WRITTEN_FORMAL")

        # Formal written -> Stage 17
        formal = pc.classify_persian_entry("متعاقباً")
        self.assertEqual(formal.priority_stage, 17)
        self.assertEqual(formal.register, "WRITTEN_FORMAL")

        # Low-evidence / OOV item -> explicit UNCLASSIFIED
        oov = pc.classify_persian_entry("سماور برنجی قدیمی")
        self.assertEqual(oov.classification_status, "UNCLASSIFIED")
        self.assertIsNone(oov.priority_stage)
        self.assertLess(oov.confidence, pc.CONFIDENCE_THRESHOLD)
        self.assertIsNotNone(oov.unclassified_reason)

    def test_persian_evaluation_samples_cover_all_20_stages_with_30_plus_items(self) -> None:
        samples_path = REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_SAMPLES.json"
        self.assertTrue(samples_path.exists())
        data = json.loads(samples_path.read_text(encoding="utf-8"))

        self.assertFalse(data["spanishDataUsed"])
        self.assertFalse(data["artificialBucketBalancingUsed"])
        self.assertGreaterEqual(data["minimumSamplesPerStage1to20"], 30)
        self.assertGreater(data["unclassifiedCount"], 0)

        # Natural uneven distribution (not balanced artificially)
        counts_1_to_20 = [data["stageCounts"][str(s)] for s in range(1, 21)]
        self.assertGreater(max(counts_1_to_20) - min(counts_1_to_20), 20)

        for stg in [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]:
            self.assertGreaterEqual(
                len(data["samplesPerStage"].get(stg, [])),
                30,
                f"Stage {stg} must have >= 30 review samples",
            )


if __name__ == "__main__":
    unittest.main()

#!/usr/bin/env python3
"""
Stage 2A Revision-2 Verification Tests:
  1. Read-only SQL audit strictness (validates active/published/deleted/owner/lang,
     uses fa.id/es.id instead of raw tr.fa_id, separates already-FA-keyed REVERSE rows).
  2. Static check preventing tautological assertions (`or True`, `assert True`).
  3. Real negative test blocking cross-direction history leakage (`ValueError`).
  4. Migration simulator confirmation-review policy (zero permanent auto-downgrade,
     zero approximate FSRS/SM-2 formula replay, full legacy row preservation).
  5. Standalone Persian preprocessing layer before classification.
  6. Non-circular out-of-lexicon evaluation, uncalibrated score labeling & threshold sweep.
  7. Stage 2A scope boundary (no 023*.sql created).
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

import evaluate_persian_stage2a as ep  # noqa: E402
import persian_classifier_stage2a as pc  # noqa: E402
import persian_preprocessing_stage2a as pp  # noqa: E402
import stage2a_migration_audit as sma  # noqa: E402


class Stage2ARev2SqlAuditTest(unittest.TestCase):
    def test_sql_audit_is_read_only_and_validates_target_owner_status_and_fa_keyed_rows(self) -> None:
        sql_path = REPO_ROOT / "database" / "audits" / "stage2a_pre_migration_readonly_audit.sql"
        self.assertTrue(sql_path.exists())
        raw = sql_path.read_text(encoding="utf-8")

        self.assertIn("SET SESSION TRANSACTION READ ONLY;", raw)
        non_comment = "\n".join(line for line in raw.splitlines() if not line.lstrip().startswith("--"))

        # Must contain zero mutating DDL/DML statements
        forbidden_dml_ddl = re.compile(
            r"\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE\s+TABLE|REPLACE\s+INTO)\b",
            re.IGNORECASE,
        )
        self.assertIsNone(forbidden_dml_ddl.search(non_comment))

        # Must NOT count raw tr.fa_id as a valid target!
        self.assertNotIn("COUNT(DISTINCT tr.fa_id)", non_comment)
        self.assertIn("fa_from_es.id", non_comment)
        self.assertIn("es_from_fa.id", non_comment)

        for required_token in (
            "owner_scope_key",
            "status = 'published'",
            "active = 1",
            "deleted_at IS NULL",
            "ALREADY_FA_KEYED_REVERSE",
            "LEGACY_ES_KEYED_REVERSE",
            "already_fa_keyed_reverse_rows",
            "rows_with_filtered_invalid_links",
            "invalid_or_orphan_translation_links",
            "n_to_1_confirmation_review_workload_by_user",
            "learned_rows_protected_from_auto_downgrade",
            "MAPPED_EXACT",
            "MAPPED_CONSERVATIVE",
            "AMBIGUOUS_COMPOUND",
            "UNRESOLVED",
            "GROUP BY user_id, direction",
        ):
            self.assertIn(required_token, non_comment, f"Missing required SQL audit guard/column: {required_token}")

    def test_no_stage2b_migration_created_yet(self) -> None:
        migrations_023 = list((REPO_ROOT / "database" / "migrations").glob("023*.sql"))
        self.assertEqual(migrations_023, [], "Stage 2A must not create operational migration 023 yet")


class Stage2ARev2MigrationPolicyAndTautologyTest(unittest.TestCase):
    def test_no_tautological_or_true_assertions_in_stage2a_scripts(self) -> None:
        tautology_re = re.compile(r"\bor\s+True\b|\bassert\s+True\b")
        for rel in ("scripts/stage2a_migration_audit.py", "scripts/persian_preprocessing_stage2a.py", "scripts/evaluate_persian_stage2a.py"):
            content = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIsNone(tautology_re.search(content), f"Tautological assertion found in {rel}")

    def test_negative_cross_direction_leak_is_strictly_blocked(self) -> None:
        contaminated_attempts = [
            {"attempt_id": "n-1", "direction": "NORMAL", "reviewed_at": 1000, "reviewed_day": "2026-12-01", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
            {"attempt_id": "r-1", "direction": "REVERSE", "reviewed_at": 1500, "reviewed_day": "2026-12-01", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        ]
        with self.assertRaises(ValueError):
            sma.assess_history_replayability(contaminated_attempts, expected_direction="REVERSE", strict_direction=True)

        # In audit/non-strict inspection mode, cross-direction attempts are explicitly counted & excluded
        res = sma.assess_history_replayability(contaminated_attempts, expected_direction="REVERSE", strict_direction=False)
        self.assertEqual(res["crossDirectionBlockedCount"], 1)
        self.assertEqual(res["crossDirectionBlockedAttemptIds"], ["n-1"])
        self.assertEqual(res["uniqueAttempts"], 1)
        self.assertFalse(res["approximateFormulaExecuted"])
        self.assertFalse(res["blendedParameters"])

    def test_missing_algorithm_metadata_marks_non_replayable_never_approximates(self) -> None:
        legacy_fsrs_attempts = [
            {"attempt_id": "f-1", "direction": "REVERSE", "reviewed_at": 1000, "reviewed_day": "2026-12-01", "is_correct": True, "review_type": "FSRS"},
        ]
        res = sma.assess_history_replayability(legacy_fsrs_attempts, expected_direction="REVERSE", strict_direction=True)
        self.assertEqual(res["replayStatus"], "NON_REPLAYABLE_MISSING_ALGORITHM_METADATA")
        self.assertIn("missing:algorithm_version", res["missingMetadataReasons"])
        self.assertIn("missing:desired_retention", res["missingMetadataReasons"])
        self.assertIn("missing:fsrs_rating", res["missingMetadataReasons"])
        self.assertTrue(res["requiresRealAppEngine"])
        self.assertFalse(res["approximateFormulaExecuted"])

    def test_simulator_enforces_confirmation_review_and_filters_invalid_targets(self) -> None:
        dataset = sma.build_realistic_multiuser_fixture()
        report = sma.run_readonly_audit(dataset)

        self.assertEqual(report["nToOneIncompleteHistoryPolicy"], "CONFIRMATION_REVIEW")
        self.assertFalse(report["operationalDatabaseModified"])
        self.assertTrue(report["invariants"]["conservationOk"])
        self.assertEqual(report["invariants"]["crossDirectionTransferCount"], 0)
        self.assertEqual(report["invariants"]["approximateFormulaExecutedCount"], 0)
        self.assertEqual(report["invariants"]["artificialFsrsSm2BlendCount"], 0)
        self.assertTrue(report["invariants"]["legacyRowsPreservedForConfirmationReview"])

        totals = report["summaryTotals"]
        self.assertEqual(
            totals["mappedExact"] + totals["mappedConservative"] + totals["ambiguousCompound"] + totals["unresolved"],
            totals["totalInputRows"],
        )
        self.assertEqual(
            totals["cardinalityOneToOne"] + totals["cardinalityNToOne"] + totals["cardinalityOneToN"] + totals["cardinalityNoTarget"],
            totals["totalInputRows"],
        )
        # Confirms deleted FA link & wrong-owner personal link were filtered out!
        self.assertEqual(totals["rowsWithFilteredInvalidLinks"], 2)
        # Confirms already-FA-keyed REVERSE rows were separated!
        self.assertEqual(totals["alreadyFaKeyedReverseRows"], 2)
        # Confirms zero automatic permanent downgrades under CONFIRMATION_REVIEW!
        self.assertEqual(totals["permanentAutoDowngradesApplied"], 0)
        self.assertGreater(totals["confirmationReviewGroups"], 0)
        self.assertGreater(totals["learnedRowsProtectedFromAutoDowngrade"], 0)

        sim_json_path = REPO_ROOT / "docs" / "V5_STAGE2A_MIGRATION_SIMULATION.json"
        self.assertTrue(sim_json_path.exists())
        committed = json.loads(sim_json_path.read_text(encoding="utf-8"))
        self.assertEqual(committed["summaryTotals"], report["summaryTotals"])


class Stage2ARev2PersianPreprocessingAndValidationTest(unittest.TestCase):
    def test_preprocessing_layer_rejects_noise_and_never_auto_merges_or_splits(self) -> None:
        batch = pp.preprocess_batch([
            {"text": "» در «", "source": "sql"},
            {"text": "SELECT full_text FROM concepts", "source": "sql"},
            {"text": "شرق (مشرق، با حروف بزرگ: Este)", "source": "audit"},
            {"text": "فرم جمع مکسر کتاب‌ها", "source": "notes"},
            {"text": "خانه (مفرد)", "source": "clean"},
            {"text": "خانه، منزل", "source": "compound"},
            {"text": "صاحب‌خانه", "source": "zwnj"},
            {"text": "صاحبخانه", "source": "zwnj"},
            {"text": "لطفاً", "source": "dup"},
            {"text": "لطفا", "source": "dup"},
        ])
        self.assertFalse(batch["autoSemanticMergePerformed"])
        self.assertFalse(batch["autoSemanticSplitPerformed"])
        self.assertEqual(batch["rejectedNoiseCount"], 4)
        self.assertEqual(batch["exactDuplicatesSkippedCount"], 1)  # لطفاً / لطفا
        self.assertEqual(batch["ambiguousCompoundHoldCount"], 1)   # خانه، منزل kept intact
        self.assertEqual(batch["orthographicVariantClusterCount"], 1)  # صاحب‌خانه / صاحبخانه reported, NOT merged

        by_head = {row["headword"]: row for row in batch["accepted"]}
        self.assertEqual(by_head["خانه"]["extracted_note"], "مفرد")
        self.assertIn("خانه، منزل", by_head)
        self.assertIn("صاحب‌خانه", by_head)
        self.assertIn("صاحبخانه", by_head)

    def test_classifier_outputs_uncalibrated_rule_score_and_no_spanish_params(self) -> None:
        sig = inspect.signature(pc.classify_persian_entry)
        self.assertTrue(set(sig.parameters.keys()).isdisjoint({"es_text", "es_stage", "es_difficulty", "spanish_text"}))

        polite = pc.classify_persian_entry("بله لطفاً")
        self.assertEqual(polite.priority_stage, 1)
        self.assertEqual(polite.default_difficulty, "EASY")
        self.assertNotEqual(polite.register, "WRITTEN_FORMAL")
        self.assertFalse(polite.score_is_calibrated_probability)
        self.assertIsNone(polite.calibrated_probability)
        self.assertEqual(polite.rule_score, polite.confidence)

        formal = pc.classify_persian_entry("متعاقباً")
        self.assertEqual(formal.priority_stage, 17)
        self.assertEqual(formal.register, "WRITTEN_FORMAL")

        homograph = pc.classify_persian_entry("شیر")
        self.assertEqual(homograph.priority_stage, 1)
        self.assertEqual(homograph.default_difficulty, "HARD")

    def test_non_circular_holdout_disjoint_and_threshold_comparison_persisted(self) -> None:
        cal_keys = set(pc.WORD_TO_CORPUS_STAGE.keys())
        for text, _, _, _, _ in ep.OUT_OF_LEXICON_HOLDOUT:
            self.assertNotIn(pc.match_key(text), cal_keys, f"Holdout leakage for: {text}")

        eval_path = REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_SAMPLES.json"
        self.assertTrue(eval_path.exists())
        data = json.loads(eval_path.read_text(encoding="utf-8"))

        self.assertFalse(data["spanishDataUsed"])
        self.assertFalse(data["artificialBucketBalancingUsed"])
        self.assertFalse(data["scoreIsCalibratedProbability"])
        self.assertTrue(data["outOfLexiconRepoEvaluation"]["strictlyDisjointFromCalibrationLexicon"])
        self.assertTrue(data["independentHoldoutBenchmark"]["strictlyDisjointFromCalibrationLexicon"])
        self.assertGreater(data["preprocessingSummary"]["rejectedNoiseCount"], 0)
        self.assertGreater(data["outOfLexiconRepoEvaluation"]["excludedInLexiconRepoMatches"], 0)

        thresholds = [row["threshold"] for row in data["independentHoldoutBenchmark"]["thresholdComparison"]]
        self.assertEqual(thresholds, [0.35, 0.45, 0.55, 0.65, 0.75])


if __name__ == "__main__":
    unittest.main()

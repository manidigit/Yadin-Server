#!/usr/bin/env python3
"""
Stage 2A Revision-3 Verification Tests:
  1. Read-only SQL audit strictness (validates active/published/deleted/owner/lang AND target_language
     across Sections 2-5; removes hardcoded valid_fa_count=1 and OR bypass; reports future_due_rows_preserved).
  2. Static check preventing tautological assertions (`or True`, `assert True`).
  3. Real negative test blocking cross-direction history leakage (`ValueError`).
  4. Migration simulator confirmation-review policy (zero permanent auto-downgrade,
     preserves valid future due dates, enforces queueAdmissionPolicy, zero approximate replay).
  5. Standalone Persian preprocessing layer before classification.
  6. Disjoint v3 Persian holdout (zero overlap with BOTH STAGE_LEXICONS and PREVIOUS_V2_HOLDOUT_ITEMS),
     granular exact / ±1 / in-range / coverage metrics, standalone vs compound-hold split,
     and explicit PENDING_REAL_HUMAN_REVIEW status.
  7. Snapshot diagnostics backend/UI/verifier script, CI wiring (no row skipping), and strict 023/024 separation.
"""

from __future__ import annotations

import inspect
import json
import py_compile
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


class Stage2ARev3SqlAuditAndCiTest(unittest.TestCase):
    def test_sql_audit_is_read_only_and_independently_validates_target_language_and_links(self) -> None:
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

        # Must NOT count raw tr.fa_id or reintroduce the hardcoded valid_fa_count = 1 bug!
        self.assertNotIn("COUNT(DISTINCT tr.fa_id)", non_comment)
        self.assertNotIn("valid_fa_count", non_comment)
        self.assertIn("fa_from_es.id", non_comment)
        self.assertIn("es_from_fa.id", non_comment)

        for required_token in (
            "owner_scope_key",
            "status = 'published'",
            "active = 1",
            "deleted_at IS NULL",
            "target_lang_is_valid",
            "INVALID_TARGET_LANGUAGE",
            "invalid_target_language_rows",
            "ALREADY_FA_KEYED_REVERSE",
            "LEGACY_ES_KEYED_REVERSE",
            "already_fa_keyed_reverse_rows",
            "rows_with_filtered_invalid_links",
            "invalid_or_orphan_translation_links",
            "valid_es_to_fa_count",
            "fa_has_valid_es",
            "structurally_valid_target_count",
            "cl.raw_tr_target_count > cl.structurally_valid_target_count",
            "eligible_reverse_cards",
            "future_due_rows_preserved",
            "n_to_1_confirmation_review_workload_by_user",
            "learned_rows_protected_from_auto_downgrade",
            "ucs.target_language = 'es'",
            "MAPPED_EXACT",
            "MAPPED_CONSERVATIVE",
            "AMBIGUOUS_COMPOUND",
            "UNRESOLVED",
            "GROUP BY user_id, direction",
        ):
            self.assertIn(required_token, non_comment, f"Missing required SQL audit guard/column: {required_token}")

    def test_mariadb_sql_audit_test_and_ci_workflow_wired(self) -> None:
        maria_test = REPO_ROOT / "tests" / "stage2a-sql-audit-maria.php"
        self.assertTrue(maria_test.exists())
        maria_src = maria_test.read_text(encoding="utf-8")
        self.assertIn("stage2a_pre_migration_readonly_audit.sql", maria_src)
        self.assertIn("future_due_rows_preserved", maria_src)
        self.assertIn("INVALID_TARGET_LANGUAGE", maria_src)

        workflow = (REPO_ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        self.assertIn("tests/bilingual-review.test.mjs", workflow)
        self.assertIn("tests/test_stage2a_multilingual_audit.py", workflow)
        self.assertIn("tests/stage2a-sql-audit-maria.php", workflow)

    def test_stage2b_and_relation_fix_migrations_are_strictly_separated(self) -> None:
        m023 = REPO_ROOT / "database" / "migrations" / "023_fix_migration017_dual_id_relations.sql"
        m024 = REPO_ROOT / "database" / "migrations" / "024_stage2b_multilingual_learning_state.sql"
        self.assertTrue(m023.exists(), "Expected migration 023 for the 7 broken relations fix")
        self.assertTrue(m024.exists(), "Expected migration 024 for Stage 2B learning state")

        sql_023 = m023.read_text(encoding="utf-8")
        sql_024 = m024.read_text(encoding="utf-8")
        # Strict separation: 023 must NEVER touch user learning state tables; 024 must NEVER modify concept_relations
        self.assertNotIn("user_card_state", sql_023)
        self.assertNotIn("user_learning_states", sql_023)
        self.assertNotIn("UPDATE concept_relations", sql_024)
        self.assertIn("prompt_entry_id", sql_024)
        self.assertIn("user_card_state_reconciliation", sql_024)


class Stage2ARev3MigrationPolicyAndTautologyTest(unittest.TestCase):
    def test_no_tautological_or_true_assertions_in_stage2a_scripts(self) -> None:
        tautology_re = re.compile(r"\bor\s+True\b|\bassert\s+True\b")
        for rel in (
            "scripts/stage2a_migration_audit.py",
            "scripts/persian_preprocessing_stage2a.py",
            "scripts/evaluate_persian_stage2a.py",
            "scripts/verify_snapshot_pagination.py",
        ):
            content = (REPO_ROOT / rel).read_text(encoding="utf-8")
            self.assertIsNone(tautology_re.search(content), f"Tautological assertion found in {rel}")

    def test_negative_cross_direction_leak_is_strictly_blocked(self) -> None:
        contaminated_attempts = [
            {"attempt_id": "n-1", "direction": "NORMAL", "reviewed_at": 1000, "reviewed_day": "2026-12-01", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
            {"attempt_id": "r-1", "direction": "REVERSE", "reviewed_at": 1500, "reviewed_day": "2026-12-01", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        ]
        with self.assertRaises(ValueError):
            sma.assess_history_replayability(contaminated_attempts, expected_direction="REVERSE", strict_direction=True)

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

    def test_confirmation_review_preserves_future_due_dates_and_uses_backlog_policy(self) -> None:
        replay = {"replayStatus": "NO_HISTORY"}
        future_plan = sma.build_confirmation_review_plan(
            [
                {"id": 1, "concept_id": 11, "stage": "LEARNED", "next_review_day": "2026-12-28"},
                {"id": 2, "concept_id": 12, "stage": "WEEKLY", "next_review_day": "2027-01-05"},
            ],
            reference_day="2026-12-21",
            target_fa_id=101,
            target_fa_text="خانه",
            replay_assessment=replay,
        )
        self.assertEqual(future_plan["dueDateOrigin"], "PRESERVED_EARLIEST_LEGACY_DUE")
        self.assertEqual(future_plan["dueStatus"], "FUTURE_DUE_PRESERVED")
        self.assertEqual(future_plan["confirmationDueDay"], "2026-12-28")
        self.assertEqual(future_plan["latestPeerDueDay"], "2027-01-05")
        self.assertFalse(future_plan["immediateForcedDueApplied"])
        self.assertFalse(future_plan["queueAdmissionPolicy"]["preemptsOverdueDailyCore"])
        self.assertEqual(future_plan["queueAdmissionPolicy"]["maxPerSessionHardCap"], 3)
        self.assertEqual(future_plan["queueAdmissionPolicy"]["deferredWhenOverdueBacklogExceeds"], 20)

        overdue_plan = sma.build_confirmation_review_plan(
            [{"id": 3, "concept_id": 13, "stage": "MONTHLY", "next_review_day": "2026-12-10"}],
            reference_day="2026-12-21",
            target_fa_id=102,
            target_fa_text="کتاب",
            replay_assessment=replay,
        )
        self.assertEqual(overdue_plan["dueDateOrigin"], "PRESERVED_EARLIEST_LEGACY_DUE")
        self.assertEqual(overdue_plan["dueStatus"], "ALREADY_DUE_OR_OVERDUE")
        self.assertEqual(overdue_plan["confirmationDueDay"], "2026-12-10")
        self.assertFalse(overdue_plan["immediateForcedDueApplied"])

        missing_due_plan = sma.build_confirmation_review_plan(
            [{"id": 4, "concept_id": 14, "stage": "DAILY", "next_review_day": None}],
            reference_day="2026-12-21",
            target_fa_id=103,
            target_fa_text="آب",
            replay_assessment=replay,
        )
        self.assertEqual(missing_due_plan["dueDateOrigin"], "DEFAULT_NO_LEGACY_DUE")
        self.assertEqual(missing_due_plan["dueStatus"], "NO_LEGACY_DUE_DEFAULTED")
        self.assertEqual(missing_due_plan["confirmationDueDay"], "2026-12-21")
        self.assertFalse(missing_due_plan["immediateForcedDueApplied"])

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
        self.assertTrue(report["invariants"]["futureDueDatesPreservedNoForcedImmediateDue"])

        totals = report["summaryTotals"]
        self.assertEqual(
            totals["mappedExact"] + totals["mappedConservative"] + totals["ambiguousCompound"] + totals["unresolved"],
            totals["totalInputRows"],
        )
        self.assertEqual(
            totals["cardinalityOneToOne"] + totals["cardinalityNToOne"] + totals["cardinalityOneToN"] + totals["cardinalityNoTarget"],
            totals["totalInputRows"],
        )
        self.assertEqual(totals["rowsWithFilteredInvalidLinks"], 2)
        self.assertEqual(totals["alreadyFaKeyedReverseRows"], 2)
        self.assertEqual(totals["permanentAutoDowngradesApplied"], 0)
        self.assertEqual(totals["immediateForcedDueAppliedCount"], 0)
        self.assertGreater(totals["futureDueDatesPreserved"], 0)
        self.assertGreater(totals["confirmationReviewGroups"], 0)
        self.assertGreater(totals["learnedRowsProtectedFromAutoDowngrade"], 0)

        sim_json_path = REPO_ROOT / "docs" / "V5_STAGE2A_MIGRATION_SIMULATION.json"
        self.assertTrue(sim_json_path.exists())
        committed = json.loads(sim_json_path.read_text(encoding="utf-8"))
        self.assertEqual(committed["summaryTotals"], report["summaryTotals"])


class Stage2ARev3PersianPreprocessingAndValidationTest(unittest.TestCase):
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
        self.assertEqual(batch["exactDuplicatesSkippedCount"], 1)
        self.assertEqual(batch["ambiguousCompoundHoldCount"], 1)
        self.assertEqual(batch["orthographicVariantClusterCount"], 1)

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

        future_everyday = pc.classify_persian_entry("تو درس خواهی داد")
        self.assertEqual(future_everyday.default_difficulty, "MEDIUM")
        self.assertLessEqual(future_everyday.priority_stage or 99, 6)
        self.assertEqual(future_everyday.compound_verb_kind, "TRANSPARENT_EVERYDAY")

    def test_v3_holdout_disjoint_from_lexicon_and_v2_and_reports_granular_metrics(self) -> None:
        cal_keys = set(pc.WORD_TO_CORPUS_STAGE.keys())
        prev_v2_keys = {pc.match_key(t) for t in ep.PREVIOUS_V2_HOLDOUT_ITEMS}
        self.assertEqual(len(ep.OUT_OF_LEXICON_HOLDOUT), 48)
        for text, _, _, _, _, _ in ep.OUT_OF_LEXICON_HOLDOUT:
            mk = pc.match_key(text)
            self.assertNotIn(mk, cal_keys, f"Lexicon leakage for: {text}")
            self.assertNotIn(mk, prev_v2_keys, f"V2 holdout overlap for: {text}")

        eval_path = REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_SAMPLES.json"
        self.assertTrue(eval_path.exists())
        data = json.loads(eval_path.read_text(encoding="utf-8"))

        self.assertFalse(data["spanishDataUsed"])
        self.assertFalse(data["artificialBucketBalancingUsed"])
        self.assertFalse(data["scoreIsCalibratedProbability"])
        self.assertEqual(data["humanValidationStatus"], "PENDING_REAL_HUMAN_REVIEW")
        self.assertFalse(data["authoritativeHumanValidationClaimed"])

        repo_eval = data["outOfLexiconRepoEvaluation"]
        self.assertTrue(repo_eval["strictlyDisjointFromCalibrationLexicon"])
        self.assertGreater(repo_eval["excludedInLexiconRepoMatches"], 0)
        standalone = repo_eval["publicationReadyStandalone"]
        compound = repo_eval["ambiguousCompoundHold"]
        self.assertTrue(compound["excludedFromPublicationReadyMetrics"])
        self.assertEqual(standalone["totalEvaluated"] + compound["totalHeld"], repo_eval["totalOutOfLexiconEvaluated"])

        bench = data["independentHoldoutBenchmark"]
        self.assertTrue(bench["strictlyDisjointFromCalibrationLexicon"])
        self.assertTrue(bench["strictlyDisjointFromPreviousV2Holdout"])
        self.assertEqual(bench["humanValidationStatus"], "PENDING_REAL_HUMAN_REVIEW")
        self.assertFalse(bench["authoritativeHumanValidationClaimed"])

        thresholds = [row["threshold"] for row in bench["thresholdComparison"]]
        self.assertEqual(thresholds, [0.35, 0.45, 0.55, 0.65, 0.75])
        for row in bench["thresholdComparison"]:
            for metric_key in (
                "exactStageCorrect",
                "exactStageAccuracyOnClassifiedPct",
                "withinOneStageCorrect",
                "withinOneStageAccuracyOnClassifiedPct",
                "inRangeStageCorrect",
                "stageCheckedCount",
                "stageInExpectedRangeOnClassifiedPct",
            ):
                self.assertIn(metric_key, row)


class Stage2ARev3SnapshotDiagnosticsAndVerifierTest(unittest.TestCase):
    def test_snapshot_diagnostics_backend_ui_and_verifier_present_without_row_skipping(self) -> None:
        logger_src = (REPO_ROOT / "src" / "Support" / "SnapshotDiagnosticsLogger.php").read_text(encoding="utf-8")
        self.assertIn("SNAPSHOT_DIAGNOSTICS_ENABLED", logger_src)
        self.assertIn("Env::bool('SNAPSHOT_DIAGNOSTICS_ENABLED', true)", logger_src)
        self.assertIn("DEFAULT_MAX_ENTRIES = 100", logger_src)
        self.assertIn("MAX_FILE_BYTES", logger_src)
        self.assertIn("Require all denied", logger_src)
        self.assertIn("[redacted-email]", logger_src)

        env_ex = (REPO_ROOT / ".env.example").read_text(encoding="utf-8")
        for line in env_ex.splitlines():
            stripped = line.strip()
            self.assertFalse(
                stripped.startswith("SNAPSHOT_DIAGNOSTICS_"),
                f"Optional SNAPSHOT_DIAGNOSTICS key must stay commented in .env.example: {stripped}",
            )

        app_src = (REPO_ROOT / "src" / "App.php").read_text(encoding="utf-8")
        for route in (
            "/api/v1/admin/diagnostics/snapshot",
            "/api/v1/admin/diagnostics/snapshot/probe",
        ):
            self.assertIn(route, app_src)

        controller_src = (REPO_ROOT / "src" / "Controllers" / "VocabularyController.php").read_text(encoding="utf-8")
        self.assertIn("function snapshotDiagnostics(", controller_src)
        self.assertIn("function probeSnapshot(", controller_src)
        self.assertIn("function clearSnapshotDiagnostics(", controller_src)

        admin_view_src = (REPO_ROOT / "web" / "js" / "ui" / "adminView.js").read_text(encoding="utf-8")
        admin_dir_src = (REPO_ROOT / "web" / "js" / "ui" / "adminDirectory.js").read_text(encoding="utf-8")
        self.assertIn("snapshotDiagCard", admin_view_src)
        self.assertIn("snapshotDiagCard", admin_dir_src)

        verifier = REPO_ROOT / "scripts" / "verify_snapshot_pagination.py"
        self.assertTrue(verifier.exists())
        py_compile.compile(str(verifier), doraise=True)
        verifier_src = verifier.read_text(encoding="utf-8")
        self.assertIn("/vocabulary/manifest", verifier_src)
        self.assertIn("/vocabulary/snapshot", verifier_src)
        self.assertIn("hasMore", verifier_src)

    def test_hydrate_concepts_two_branch_relations_fix_and_probe_wiring(self) -> None:
        query_src = (REPO_ROOT / "src" / "Services" / "VocabularyQueryService.php").read_text(encoding="utf-8")
        hydrate_start = query_src.index("public function hydrateConcepts(")
        hydrate_end = query_src.index("    /**\n     * Paginated list of active global relations")
        hydrate_body_raw = query_src[hydrate_start:hydrate_end]
        hydrate_body = "\n".join(
            line for line in hydrate_body_raw.splitlines() if not line.lstrip().startswith("//")
        )

        # Must remove the crashing MariaDB OR query and string-bound array_merge($ids, $ids)
        self.assertNotIn("OR (target_concept_id IN", hydrate_body)
        self.assertNotIn("array_merge($ids, $ids)", hydrate_body)
        self.assertNotIn("ORDER BY id ASC", hydrate_body)

        # Must NOT introduce forbidden workarounds or drop personal relations
        self.assertNotIn("memory_limit", query_src)
        self.assertNotIn("catch (", hydrate_body)
        self.assertNotIn("owner_user_id IS NULL", hydrate_body)

        # Must use two independent branches with explicit aliases, shared relation contract, PDO::PARAM_INT, and numeric ksort
        self.assertIn("hydrateConcepts:select_relations_source", hydrate_body)
        self.assertIn("hydrateConcepts:select_relations_target", hydrate_body)
        self.assertIn("WHERE r.source_concept_id IN ({$placeholders})", hydrate_body)
        self.assertIn("WHERE r.target_concept_id IN ({$placeholders})", hydrate_body)
        self.assertIn("AND r.is_bidirectional = 1", hydrate_body)
        self.assertIn("self::buildRelationValidityClause(", hydrate_body)
        self.assertIn("$this->bindIntList($relSourceStmt, $ids);", hydrate_body)
        self.assertIn("$this->bindIntList($relTargetStmt, $ids);", hydrate_body)
        self.assertIn("ksort($uniqueRelationsById, SORT_NUMERIC);", hydrate_body)
        self.assertIn("PDO::PARAM_INT", query_src)
        self.assertIn("public function probeRelationsForCursor(", query_src)
        self.assertIn("public function auditGlobalRelationsBreakdown(", query_src)

        # Core shared relation contract must NEVER hardcode 'es' and must pair unowned global relations with both global endpoints
        contract_start = query_src.index("public static function buildRelationValidityClause(")
        contract_end = query_src.index("public function getManifest(")
        contract_body = query_src[contract_start:contract_end]
        self.assertNotIn("'es'", contract_body)
        self.assertNotIn("'es'", hydrate_body)
        self.assertNotIn("({$relAlias}.owner_user_id = ? OR {$relAlias}.owner_user_id IS NULL)", contract_body)
        self.assertIn("{$relAlias}.owner_user_id IS NULL", contract_body)
        self.assertIn("AND {$srcAlias}.owner_user_id IS NULL", contract_body)
        self.assertIn("AND {$tgtAlias}.owner_user_id IS NULL", contract_body)
        self.assertEqual(contract_body.count("$params[] = ['value' => $ownerUserId, 'type' => PDO::PARAM_INT];"), 3)

        app_src = (REPO_ROOT / "src" / "App.php").read_text(encoding="utf-8")
        self.assertIn("/api/v1/admin/diagnostics/snapshot/probe-relations", app_src)
        self.assertIn("/api/v1/admin/diagnostics/snapshot/relations-audit", app_src)
        self.assertIn("setUnexpectedErrorHandler(", app_src)

        router_src = (REPO_ROOT / "src" / "Http" / "Router.php").read_text(encoding="utf-8")
        self.assertIn("function setUnexpectedErrorHandler(", router_src)
        self.assertIn("router:route_pipeline", router_src)
        self.assertIn("router:global_pipeline", router_src)

        index_src = (REPO_ROOT / "index.php").read_text(encoding="utf-8")
        self.assertIn("index:bootstrap", index_src)

        logger_src = (REPO_ROOT / "src" / "Support" / "SnapshotDiagnosticsLogger.php").read_text(encoding="utf-8")
        self.assertIn("logFileExists", logger_src)
        self.assertIn("logDirWritable", logger_src)
        self.assertIn("error_log(", logger_src)

        controller_src = (REPO_ROOT / "src" / "Controllers" / "VocabularyController.php").read_text(encoding="utf-8")
        self.assertIn("function probeRelations(", controller_src)
        self.assertIn("function relationsAudit(", controller_src)
        self.assertIn("'/api/v1/vocabulary/relations'", controller_src)

        personal_src = (REPO_ROOT / "src" / "Services" / "PersonalVocabularyService.php").read_text(encoding="utf-8")
        self.assertEqual(
            personal_src.count("VocabularyQueryService::RELATION_SCOPE_PERSONAL"),
            3,
            "All 3 PersonalVocabularyService::hydrateConcepts callers must pass RELATION_SCOPE_PERSONAL",
        )

        api_js = (REPO_ROOT / "web" / "js" / "core" / "api.js").read_text(encoding="utf-8")
        self.assertIn("adminProbeSnapshotRelations(", api_js)
        self.assertIn("adminSnapshotRelationsAudit(", api_js)
        admin_actions_js = (REPO_ROOT / "web" / "js" / "actions" / "adminActions.js").read_text(encoding="utf-8")
        self.assertIn("probeAdminSnapshotRelations:", admin_actions_js)
        self.assertIn("runAdminSnapshotRelationsAudit:", admin_actions_js)
        admin_view_js = (REPO_ROOT / "web" / "js" / "ui" / "adminView.js").read_text(encoding="utf-8")
        self.assertIn("تست دو شاخه روابط", admin_view_js)
        self.assertIn("ممیزی علت مغایرت روابط", admin_view_js)

        discrepancy_sql = REPO_ROOT / "database" / "audits" / "snapshot_relations_discrepancy_audit.sql"
        self.assertTrue(discrepancy_sql.exists())
        sql_raw = discrepancy_sql.read_text(encoding="utf-8")
        self.assertIn("SET SESSION TRANSACTION READ ONLY;", sql_raw)
        non_comment = "\n".join(line for line in sql_raw.splitlines() if not line.lstrip().startswith("--"))
        self.assertIsNone(re.search(r"\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE\s+TABLE|REPLACE\s+INTO)\b", non_comment, re.IGNORECASE))

        maria_rel_test = REPO_ROOT / "tests" / "snapshot-relations-maria.php"
        self.assertTrue(maria_rel_test.exists())
        maria_rel_src = maria_rel_test.read_text(encoding="utf-8")
        self.assertIn("PDO::ATTR_EMULATE_PREPARES => false", maria_rel_src)
        self.assertIn("auditGlobalRelationsBreakdown(", maria_rel_src)
        self.assertIn("RELATION_SCOPE_PERSONAL", maria_rel_src)
        workflow = (REPO_ROOT / ".github" / "workflows" / "deploy.yml").read_text(encoding="utf-8")
        self.assertIn("tests/snapshot-relations-maria.php", workflow)
        self.assertIn("tests/snapshot-resilience.test.mjs", workflow)

    def test_verify_snapshot_pagination_retry_and_integrity_checks(self) -> None:
        import verify_snapshot_pagination as vsp

        # 1. Transient 500 recovers within max 3 retries + exact integrity passes
        calls: list[str] = []
        sleeps: list[float] = []

        def fake_happy_with_retry(url: str, timeout: int) -> tuple[int, dict]:
            calls.append(url)
            if "/manifest" in url:
                return 200, {"revisionNumber": 144, "conceptCount": 2, "translationCount": 3, "relationsCount": 1}
            if "/snapshot?" in url:
                if calls.count(url) == 1:
                    return 500, {"error": {"code": "INTERNAL_ERROR", "correlationId": "cid-1"}}
                return 200, {
                    "revisionNumber": 144,
                    "categories": [],
                    "hasMore": False,
                    "nextCursor": None,
                    "items": [
                        {
                            "id": "c1",
                            "priorityStage": 1,
                            "contents": [{"languageCode": "es"}, {"languageCode": "fa"}, {"languageCode": "fa"}],
                            "relations": [{"id": "r1", "sourceConceptId": "c1", "targetConceptId": "c2", "isBidirectional": True}],
                        },
                        {
                            "id": "c2",
                            "priorityStage": 2,
                            "contents": [{"languageCode": "es"}, {"languageCode": "fa"}],
                            "relations": [{"id": "r1", "sourceConceptId": "c1", "targetConceptId": "c2", "isBidirectional": True}],
                        },
                    ],
                }
            if "/relations?" in url:
                return 200, {
                    "revisionNumber": 144,
                    "hasMore": False,
                    "nextCursor": None,
                    "items": [{"id": "r1", "sourceConceptId": "c1", "targetConceptId": "c2", "isBidirectional": True}],
                }
            return 404, {}

        ok_report = vsp.verify_snapshot_pagination(
            "https://example.test",
            getter=fake_happy_with_retry,
            sleep_fn=sleeps.append,
            rand_fn=lambda: 0.5,
        )
        self.assertTrue(ok_report["ok"], ok_report)
        self.assertEqual(ok_report["retriedRequestsCount"], 1)
        self.assertEqual(ok_report["snapshot"]["faContentRowsTotal"], 3)
        self.assertEqual(ok_report["snapshot"]["faContentRowsMinusManifestTranslationCount"], 0)
        self.assertEqual(ok_report["snapshot"]["invalidEndpointRelationCount"], 0)
        self.assertEqual(ok_report["snapshot"]["bidirectionalMismatchCount"], 0)
        self.assertTrue(ok_report["snapshot"]["relationsMatchManifest"])

        # 2. Permanent 422 MUST NOT be retried
        perm_calls: list[str] = []

        def fake_422(url: str, timeout: int) -> tuple[int, dict]:
            perm_calls.append(url)
            if "/manifest" in url:
                return 200, {"revisionNumber": 1, "conceptCount": 1, "relationsCount": 0}
            return 422, {"error": {"code": "VALIDATION_ERROR"}}

        perm_report = vsp.verify_snapshot_pagination(
            "https://example.test",
            getter=fake_422,
            sleep_fn=lambda _: None,
            rand_fn=lambda: 0.5,
        )
        self.assertFalse(perm_report["ok"])
        self.assertEqual(perm_report["retriedRequestsCount"], 0)
        self.assertEqual(len([c for c in perm_calls if "/snapshot?" in c]), 1)

        # 3. Detects missing endpoint, bidirectional mismatch, and revision drift
        def fake_bad_integrity(url: str, timeout: int) -> tuple[int, dict]:
            if "/manifest" in url:
                return 200, {"revisionNumber": 10, "conceptCount": 2, "relationsCount": 2}
            if "/snapshot?" in url:
                return 200, {
                    "revisionNumber": 11,  # drifted!
                    "categories": [],
                    "hasMore": False,
                    "items": [
                        {
                            "id": "c1",
                            "contents": [{"languageCode": "es"}],
                            "relations": [
                                {"id": "r-missing", "sourceConceptId": "c1", "targetConceptId": "c999", "isBidirectional": True},
                                {"id": "r-asym", "sourceConceptId": "c1", "targetConceptId": "c2", "isBidirectional": True},
                            ],
                        },
                        {"id": "c2", "contents": [{"languageCode": "es"}], "relations": []},
                    ],
                }
            return 200, {"revisionNumber": 10, "hasMore": False, "items": []}

        bad_report = vsp.verify_snapshot_pagination(
            "https://example.test",
            getter=fake_bad_integrity,
            sleep_fn=lambda _: None,
        )
        self.assertFalse(bad_report["ok"])
        self.assertFalse(bad_report["snapshot"]["revisionConsistent"])
        self.assertEqual(bad_report["snapshot"]["invalidEndpointRelationCount"], 1)
        self.assertEqual(bad_report["snapshot"]["missingConceptIdsCount"], 1)
        self.assertEqual(bad_report["snapshot"]["bidirectionalMismatchCount"], 1)
        self.assertEqual(bad_report["relations"]["snapshotOnlyRelationIdsCount"], 2)

    def test_dual_id_audit_contracts_and_verifier_drift_detection(self) -> None:
        import verify_snapshot_pagination as vsp

        # 1. Read-only SQL audit safety checks
        dual_sql = REPO_ROOT / "database" / "audits" / "dual_id_integrity_audit.sql"
        self.assertTrue(dual_sql.exists())
        sql_raw = dual_sql.read_text(encoding="utf-8")
        self.assertIn("SET SESSION TRANSACTION READ ONLY;", sql_raw)
        non_comment = "\n".join(line for line in sql_raw.splitlines() if not line.lstrip().startswith("--"))
        self.assertIsNone(re.search(r"\b(INSERT|UPDATE|DELETE|ALTER|DROP|TRUNCATE|CREATE\s+TABLE|REPLACE\s+INTO)\b", non_comment, re.IGNORECASE))
        for rel_pub in (
            "0b0eb7c7-ff7d-435c-b013-34390bdaecaa",
            "af0e25d4-de6f-40cd-8e2f-cf99d5e6f0c7",
            "c71ed12c-bf08-412f-a37f-6ab227c10207",
            "61d7bd9c-7691-4e2d-ab47-62f1bfd5c872",
            "e3c3747e-fd85-49f5-af4b-9a01db115a46",
            "3fcea680-8976-48ea-bc76-10edcc58970a",
            "7530540d-c40d-479c-978e-54cbc82fef40",
        ):
            self.assertIn(rel_pub, sql_raw)

        # 2. Admin panel API/backend/UI wiring
        app_src = (REPO_ROOT / "src" / "App.php").read_text(encoding="utf-8")
        self.assertIn("/api/v1/admin/diagnostics/snapshot/dual-id-audit", app_src)
        ctrl_src = (REPO_ROOT / "src" / "Controllers" / "VocabularyController.php").read_text(encoding="utf-8")
        self.assertIn("function dualIdAudit(", ctrl_src)
        svc_src = (REPO_ROOT / "src" / "Services" / "DualIdIntegrityAuditService.php").read_text(encoding="utf-8")
        self.assertIn("class DualIdIntegrityAuditService", svc_src)
        self.assertIn("KNOWN_MIGRATION_017_RELATIONS", svc_src)
        self.assertIsNone(re.search(r"\b(INSERT\s+INTO|UPDATE\s+\w+\s+SET|DELETE\s+FROM|ALTER\s+TABLE|DROP\s+TABLE)\b", svc_src, re.IGNORECASE))
        api_js = (REPO_ROOT / "web" / "js" / "core" / "api.js").read_text(encoding="utf-8")
        self.assertIn("adminSnapshotDualIdAudit(", api_js)
        admin_actions_js = (REPO_ROOT / "web" / "js" / "actions" / "adminActions.js").read_text(encoding="utf-8")
        self.assertIn("runAdminSnapshotDualIdAudit:", admin_actions_js)
        admin_view_js = (REPO_ROOT / "web" / "js" / "ui" / "adminView.js").read_text(encoding="utf-8")
        self.assertIn("ممیزی شناسه‌های داخلی و عمومی", admin_view_js)

        # 3. Verifier detects prefix-reconstructed missing UUIDs, attachment mismatch (even if wrong UUID exists), and endpoint tuple mismatch
        real_src = "2ee77e0b-c7e1-4a20-a837-7a42e7522ca0"
        wrong_src = "2ee77e0b-bf8a-5fd5-bc8e-48269925a198"
        real_dst = "c516c941-e578-49cc-bc4b-be10f296a365"
        other_id = "aaaaaaaa-0000-4000-8000-000000000001"

        def fake_drift(url: str, timeout: int) -> tuple[int, dict]:
            if "/manifest" in url:
                return 200, {"revisionNumber": 144, "conceptCount": 3, "relationsCount": 2}
            if "/snapshot?" in url:
                return 200, {
                    "revisionNumber": 144,
                    "categories": [],
                    "hasMore": False,
                    "items": [
                        {
                            "id": real_src,
                            "contents": [{"languageCode": "es"}],
                            "relations": [
                                {
                                    "id": "0b0eb7c7-ff7d-435c-b013-34390bdaecaa",
                                    "sourceConceptId": wrong_src,
                                    "targetConceptId": real_dst,
                                    "relationType": "INFLECTED_FORM",
                                    "isBidirectional": False,
                                },
                                {
                                    "id": "rel-tuple-drift",
                                    "sourceConceptId": other_id,
                                    "targetConceptId": real_dst,
                                    "relationType": "INFLECTED_FORM",
                                    "isBidirectional": False,
                                },
                            ],
                        },
                        {"id": real_dst, "contents": [{"languageCode": "es"}], "relations": []},
                        {"id": other_id, "contents": [{"languageCode": "es"}], "relations": []},
                    ],
                }
            return 200, {
                "revisionNumber": 144,
                "hasMore": False,
                "items": [
                    {
                        "id": "0b0eb7c7-ff7d-435c-b013-34390bdaecaa",
                        "sourceConceptId": wrong_src,
                        "targetConceptId": real_dst,
                        "relationType": "INFLECTED_FORM",
                        "isBidirectional": False,
                    },
                    {
                        "id": "rel-tuple-drift",
                        "sourceConceptId": real_src,  # differs from snapshot's other_id!
                        "targetConceptId": real_dst,
                        "relationType": "INFLECTED_FORM",
                        "isBidirectional": False,
                    },
                ],
            }

        drift_report = vsp.verify_snapshot_pagination("https://example.test", getter=fake_drift, sleep_fn=lambda _: None)
        self.assertFalse(drift_report["ok"])
        self.assertEqual(drift_report["snapshot"]["internalVsPublicIdSuspectCount"], 2)
        self.assertEqual(drift_report["snapshot"]["prefixMatchCandidates"].get(wrong_src), [real_src])
        self.assertEqual(drift_report["relations"]["endpointTupleMismatchCount"], 1)
        self.assertFalse(drift_report["relations"]["ok"])


if __name__ == "__main__":
    unittest.main()

import re
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


class TestV5Step5Cutover(unittest.TestCase):

    def test_php_cutover_config_defaults_are_rollback_safe(self):
        cfg = (ROOT / "src/Support/V5CutoverConfig.php").read_text(encoding="utf-8")
        self.assertIn("MODE_LEGACY = 'legacy'", cfg)
        self.assertIn("MODE_SHADOW = 'shadow'", cfg)
        self.assertIn("MODE_BILINGUAL = 'bilingual'", cfg)
        self.assertIn("N_TO_ONE_CONSERVATIVE = 'conservative'", cfg)
        self.assertIn("MIN_MONITORING_WINDOW_DAYS = 14", cfg)
        self.assertIn("DEFAULT_MONITORING_WINDOW_DAYS = 30", cfg)
        self.assertIn("Env::bool('V5_LAZY_CARD_STATE_READS', true)", cfg)
        self.assertIn("Env::bool('V5_LEGACY_DUAL_WRITE', false)", cfg)
        self.assertIn("'legacyCleanupPermitted' => false", cfg)

    def test_env_example_documents_safe_cutover_flags(self):
        env_ex = (ROOT / ".env.example").read_text(encoding="utf-8")
        self.assertIn("V5_BILINGUAL_REVIEW_MODE=bilingual", env_ex)
        self.assertIn("V5_LAZY_CARD_STATE_READS=true", env_ex)
        self.assertIn("V5_LEGACY_DUAL_WRITE=false", env_ex)
        self.assertIn("V5_N_TO_ONE_RULE=conservative", env_ex)
        self.assertIn("V5_MONITORING_WINDOW_DAYS=30", env_ex)

    def test_app_ready_endpoint_and_sync_service_expose_cutover_status(self):
        app_php = (ROOT / "src/App.php").read_text(encoding="utf-8")
        self.assertIn("use Yadin\\Support\\V5CutoverConfig;", app_php)
        self.assertIn("'v5Cutover' => V5CutoverConfig::statusSnapshot(", app_php)

        sync_php = (ROOT / "src/Services/SyncService.php").read_text(encoding="utf-8")
        self.assertIn("function getCutoverStatus()", sync_php)
        self.assertIn("function readUserCardStateMap(", sync_php)
        self.assertIn("V5CutoverConfig::isLazyCardStateReadsEnabled()", sync_php)

    def test_android_cutover_config_and_settings_wired_safely(self):
        cfg_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/config/V5CutoverConfig.kt").read_text(encoding="utf-8")
        self.assertIn("BilingualReviewCutoverMode.BILINGUAL", cfg_kt)
        self.assertIn("val lazyCardStateReads: Boolean = true", cfg_kt)
        self.assertIn("val legacyDualWrite: Boolean = false", cfg_kt)
        self.assertIn("N_TO_ONE_CONSERVATIVE = \"conservative\"", cfg_kt)
        self.assertIn("MIN_MONITORING_WINDOW_DAYS = 14", cfg_kt)
        self.assertIn("DEFAULT_MONITORING_WINDOW_DAYS = 30", cfg_kt)

        settings_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/repository/SettingsRepository.kt").read_text(encoding="utf-8")
        self.assertIn("getV5CutoverConfig()", settings_kt)
        self.assertIn("setV5BilingualReviewMode(", settings_kt)

        engine_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/BilingualReviewEngine.kt").read_text(encoding="utf-8")
        self.assertIn("fun resolveQuizWithCutover(", engine_kt)

    def test_legacy_tables_never_dropped_in_migrations_021_022(self):
        for mig_name in (
            "021_bilingual_concepts_and_translations.sql",
            "022_user_card_state_v5.sql",
            "027_unified_v2_schema_and_retention.sql",
        ):
            sql_raw = (ROOT / "database/migrations" / mig_name).read_text(encoding="utf-8")
            sql_no_comments = "\n".join(
                line for line in sql_raw.splitlines() if not line.lstrip().startswith("--")
            )
            self.assertIsNone(
                re.search(r"\bDROP\s+TABLE\b", sql_no_comments, flags=re.IGNORECASE),
                f"{mig_name} must not DROP any table during Phase B",
            )

    def test_web_and_android_ui_session_layers_wire_cutover_flags(self):
        main_js = (ROOT / "web/js/main.js").read_text(encoding="utf-8")
        review_actions_js = (ROOT / "web/js/actions/reviewActions.js").read_text(encoding="utf-8")
        self.assertIn("buildBilingualCatalogIndex(", main_js)
        self.assertIn("v5CutoverMode: v5Mode", review_actions_js)
        self.assertIn("bilingualCatalog: activeBilingualCatalog", review_actions_js)
        self.assertIn("userCardStateMap.set(key, res.userCardState)", review_actions_js)

        views_js = (
            (ROOT / "web/js/ui/reviewViews.js").read_text(encoding="utf-8")
            + "\n"
            + (ROOT / "web/js/ui/reviewSessionViews.js").read_text(encoding="utf-8")
        )
        self.assertIn("actions.getEffectiveV5CutoverMode?.() || state.settings?.v5BilingualReviewMode || 'bilingual'", views_js)
        self.assertIn("bilingualCatalog: state.bilingualCatalog || null", views_js)

        deploy_yml = (ROOT / ".github/workflows/deploy.yml").read_text(encoding="utf-8")
        self.assertIn("github.event_name == 'workflow_dispatch'", deploy_yml)
        self.assertIn("V5_BILINGUAL_REVIEW_MODE=bilingual", deploy_yml)
        self.assertIn("V5_LAZY_CARD_STATE_READS=true", deploy_yml)
        self.assertIn("V5_LEGACY_DUAL_WRITE=false", deploy_yml)

        repo_kt = (
            (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt").read_text(encoding="utf-8")
            + "\n"
            + (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewQuizGenerator.kt").read_text(encoding="utf-8")
        )
        self.assertIn("resolveCutoverConfig = ::resolveV5CutoverConfig", repo_kt)
        self.assertIn("val cutoverConfig = resolveCutoverConfig()", repo_kt)
        self.assertIn("database?.translationDao()", repo_kt)
        self.assertIn("trDao.getActiveEsForFa(", repo_kt)
        self.assertIn("if (item.conceptId in bilingualBlockedIds) return true", repo_kt)

    def test_bidirectional_user_card_state_sync_and_reverse_fa_queue_wired(self):
        db_js = (ROOT / "web/js/core/db.js").read_text(encoding="utf-8")
        self.assertIn("const DB_VERSION = 5;", db_js)
        self.assertIn("'userCardStates',", db_js)
        self.assertIn("'globalTranslations'", db_js)
        self.assertIn("'catalogIdAliases'", db_js)

        sync_js = (ROOT / "web/js/core/sync.js").read_text(encoding="utf-8")
        sync_pp_js = (ROOT / "web/js/core/syncPushPullHelpers.js").read_text(encoding="utf-8")
        self.assertIn("pushPendingOperationsFlow", sync_js)
        self.assertIn("applyPulledChange", sync_js)
        self.assertIn("user_card_state: 8,", sync_pp_js)
        self.assertIn("case 'user_card_state':", sync_pp_js)

        spb_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/sync/SyncPayloadBuilder.kt").read_text(encoding="utf-8")
        self.assertIn('const val ENTITY_USER_CARD_STATE = "user_card_state"', spb_kt)
        self.assertIn("fun userCardStatePayload(", spb_kt)

        outbox_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/sync/SyncOutboxRecorder.kt").read_text(encoding="utf-8")
        self.assertIn("fun recordUserCardState(", outbox_kt)

        csm_kt = (
            (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt").read_text(encoding="utf-8")
            + "\n"
            + (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncChangeApplier.kt").read_text(encoding="utf-8")
        )
        self.assertIn("SyncPayloadBuilder.ENTITY_USER_CARD_STATE ->", csm_kt)

        tr_dao = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/TranslationDao.kt").read_text(encoding="utf-8")
        self.assertIn("fun getAllActiveTranslations()", tr_dao)

    def test_ci_canonical_relations_and_user_card_state_changelog_fixes(self):
        run_php = (ROOT / "tests/run.php").read_text(encoding="utf-8")
        self.assertIn("($relSrc === $globalTargetId && $relTgt === $globalNewId)", run_php)

        pub_php = (ROOT / "src/Services/VocabularyPublisherService.php").read_text(encoding="utf-8")
        self.assertIn("target_concept_id = :sid_sym2", pub_php)
        self.assertIn("if ($tidInt === $sourceInternalId)", pub_php)

        query_php = (ROOT / "src/Services/VocabularyQueryService.php").read_text(encoding="utf-8")
        self.assertNotIn("OR (target_concept_id IN ({$placeholders}) AND is_bidirectional = 1)", query_php)
        self.assertNotIn("array_merge($ids, $ids)", query_php)
        self.assertIn("WHERE r.source_concept_id IN ({$placeholders})", query_php)
        self.assertIn("WHERE r.target_concept_id IN ({$placeholders})", query_php)
        self.assertIn("AND r.is_bidirectional = 1", query_php)
        self.assertIn("buildRelationValidityClause(", query_php)
        self.assertIn("PDO::PARAM_INT", query_php)
        self.assertIn("ksort($uniqueRelationsById, SORT_NUMERIC)", query_php)

        m021 = (ROOT / "database/migrations/021_bilingual_concepts_and_translations.sql").read_text(encoding="utf-8")
        self.assertNotIn("@tmp_id", m021)
        self.assertNotIn("@tmp_pub", m021)
        self.assertIn("UPDATE concept_relations r", m021)

        sync_php = (ROOT / "src/Services/SyncService.php").read_text(encoding="utf-8")
        self.assertIn("'sm2Repetitions' => $sm2Reps,", sync_php)
        self.assertIn("'fsrsStability' => $fsrsStab,", sync_php)
        self.assertIn("'totalReviews' => $totalReviews,", sync_php)
        self.assertIn("'hasReachedVeryHard' => $effectiveVh === 1,", sync_php)
        self.assertIn("elseif ($effectiveVh !== $existingVh)", sync_php)

        tdb_php = (ROOT / "tests/TestDatabase.php").read_text(encoding="utf-8")
        self.assertEqual(
            tdb_php.count("owner_scope_key INTEGER GENERATED ALWAYS AS (COALESCE(owner_user_id, 0)) STORED,"),
            3,
        )


if __name__ == "__main__":
    unittest.main()

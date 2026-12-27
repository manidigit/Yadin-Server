"""Regression & security contract tests for independent Persian catalog admin API and UI."""

from pathlib import Path
import unittest

ROOT = Path(__file__).resolve().parent.parent


class TestPersianCatalogAdmin(unittest.TestCase):
    def test_routes_wired_with_admin_chain_and_rate_limit(self) -> None:
        app_php = (ROOT / "src/App.php").read_text(encoding="utf-8")
        self.assertIn("PersianCatalogAdminService", app_php)
        self.assertIn("'/api/v1/admin/vocabulary/persian'", app_php)
        self.assertIn("listPersianCatalog", app_php)
        self.assertIn("updatePersianCatalog", app_php)
        self.assertIn("'admin_persian_read'", app_php)
        self.assertIn("'admin_persian_write'", app_php)
        self.assertIn("$adminChain", app_php)

    def test_controller_exposes_persian_catalog_handlers(self) -> None:
        ctrl = (ROOT / "src/Controllers/VocabularyController.php").read_text(encoding="utf-8")
        self.assertIn("function listPersianCatalog", ctrl)
        self.assertIn("function updatePersianCatalog", ctrl)
        self.assertIn("requirePersianAdminService", ctrl)
        self.assertIn("PersianCatalogAdminService", ctrl)

    def test_service_enforces_strict_isolation_and_auditability(self) -> None:
        svc = (ROOT / "src/Services/PersianCatalogAdminService.php").read_text(encoding="utf-8")
        # Strictly targets global active non-deleted Persian entries only
        self.assertIn("owner_user_id IS NULL", svc)
        self.assertIn("language_code = 'fa'", svc)
        self.assertIn("deleted_at IS NULL", svc)
        # Strict parameterized integer binds for MariaDB native prepares
        self.assertIn("PDO::PARAM_INT", svc)
        self.assertIn("LIMIT :limit OFFSET :offset", svc)
        # Dry-run, atomic transaction, revision bump, vocabulary_changes, audit log
        self.assertIn("$dryRun", svc)
        self.assertIn("beginTransaction()", svc)
        self.assertIn("rollBack()", svc)
        self.assertIn("vocabulary_revisions", svc)
        self.assertIn("vocabulary_changes", svc)
        self.assertIn("admin_persian_catalog_updated", svc)
        # Never leaks numeric internal category ID in diff JSON
        self.assertIn("$diff['primaryCategoryId'] = ['from' => $oldCatPub, 'to' => $newCatPub]", svc)
        # Never auto-copies Spanish metadata columns into Persian concepts
        self.assertNotIn("es.priority_stage", svc)
        self.assertNotIn("es.default_difficulty", svc)
        self.assertNotIn("es.primary_category_id", svc)
        self.assertNotIn("es.grammar_role", svc)

    def test_web_admin_client_and_ui_wire_safely_without_inner_html(self) -> None:
        api_js = (ROOT / "web/js/core/api.js").read_text(encoding="utf-8")
        admin_actions_js = (ROOT / "web/js/actions/adminActions.js").read_text(encoding="utf-8")
        card_js = (ROOT / "web/js/ui/adminPersianCatalogCard.js").read_text(encoding="utf-8")
        admin_view = (ROOT / "web/js/ui/adminView.js").read_text(encoding="utf-8")
        admin_dir = (ROOT / "web/js/ui/adminDirectory.js").read_text(encoding="utf-8")

        self.assertIn("adminListPersianCatalog", api_js)
        self.assertIn("adminUpdatePersianCatalog", api_js)
        self.assertIn("'/admin/vocabulary/persian'", api_js)

        self.assertIn("loadAdminPersianCatalog", admin_actions_js)
        self.assertIn("setAdminPersianCatalogEdit", admin_actions_js)
        self.assertIn("previewAdminPersianCatalogEdits", admin_actions_js)
        self.assertIn("saveAdminPersianCatalogEdits", admin_actions_js)
        self.assertIn("state.user?.role !== 'admin'", admin_actions_js)

        # Safe DOM construction only
        self.assertNotIn("innerHTML", card_js)
        self.assertNotIn("outerHTML", card_js)
        self.assertIn("renderPersianCatalogCard", card_js)
        self.assertIn("UNCLASSIFIED", card_js)
        self.assertIn("data-admin-filter", card_js)

        self.assertIn("renderPersianCatalogCard", admin_view)
        self.assertIn("persianCatalogCard", admin_view)
        self.assertIn("parts.persianCatalogCard", admin_dir)
        self.assertIn("adminFilter", admin_dir)

    def test_cross_language_changes_isolation_and_full_fa_payload(self) -> None:
        query_svc = (ROOT / "src/Services/VocabularyQueryService.php").read_text(encoding="utf-8")
        admin_svc = (ROOT / "src/Services/PersianCatalogAdminService.php").read_text(encoding="utf-8")
        ctrl = (ROOT / "src/Controllers/VocabularyController.php").read_text(encoding="utf-8")
        app_php = (ROOT / "src/App.php").read_text(encoding="utf-8")

        # getChanges must isolate by c.language_code = :lang and payload languageCode
        self.assertIn("c.owner_user_id IS NULL AND c.language_code = :lang", query_svc)
        self.assertIn("$payloadLang !== $lang", query_svc)
        # hydrateConcepts must not query t.es_id IN (...) for fa rows and must handle nullable $languageCode safely
        self.assertIn("($languageCode === null || strtolower(trim($languageCode)) !== 'fa') && \\Yadin\\Support\\BilingualCatalogHelper::hasBilingualSchema", query_svc)
        # Compact persian-metadata endpoint wired safely
        self.assertIn("function getCustomizedPersianMetadata", query_svc)
        self.assertIn("function persianMetadata", ctrl)
        self.assertIn("parseCatalogLanguage", ctrl)
        self.assertIn("'/api/v1/vocabulary/persian-metadata'", app_php)
        # Persian admin service stores full hydrated fa concept payload, not partial diff
        self.assertIn("'fullText' => (string) ($freshRow['full_text']", admin_svc)
        self.assertIn("'priorityStage' =>", admin_svc)
        self.assertIn("'defaultDifficulty' =>", admin_svc)
        self.assertNotIn("'diff' => $entry['diff'],", admin_svc)

    def test_web_and_android_sync_independent_persian_metadata(self) -> None:
        api_js = (ROOT / "web/js/core/api.js").read_text(encoding="utf-8")
        sync_js = (ROOT / "web/js/core/sync.js").read_text(encoding="utf-8")
        sync_global_helpers_js = (ROOT / "web/js/core/syncGlobalHelpers.js").read_text(encoding="utf-8")
        bilingual_js = (ROOT / "web/js/domain/bilingualReview.js").read_text(encoding="utf-8")
        main_js = (ROOT / "web/js/main.js").read_text(encoding="utf-8")
        models_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/remote/CloudModels.kt").read_text(encoding="utf-8")
        client_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/remote/CloudApiClient.kt").read_text(encoding="utf-8")
        dao_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/TranslationDao.kt").read_text(encoding="utf-8")
        sync_kt = (ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/data/sync/CloudSyncManager.kt").read_text(encoding="utf-8")

        self.assertIn("vocabularyPersianMetadata", api_js)
        self.assertIn("'/vocabulary/persian-metadata'", api_js)
        self.assertIn("_syncGlobalPersianMetadata", sync_js)
        self.assertIn("syncGlobalPersianMetadataFlow", sync_js)
        self.assertIn("global_fa_metadata", sync_global_helpers_js)
        self.assertIn("faMetadata = null", bilingual_js)
        self.assertIn("faMetadata: faMetaList", main_js)

        self.assertIn("ServerPersianMetadataPage", models_kt)
        self.assertIn("parsePersianMetadataPage", models_kt)
        self.assertIn("fetchPersianMetadata", client_kt)
        self.assertIn("/vocabulary/persian-metadata", client_kt)
        self.assertIn("clearCustomizedGlobalFaMetadata", dao_kt)
        self.assertIn("updateGlobalFaMetadataById", dao_kt)
        self.assertIn("updateGlobalFaMetadataByText", dao_kt)
        self.assertIn("syncServerPersianMetadataSafely", sync_kt)


if __name__ == "__main__":
    unittest.main()

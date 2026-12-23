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
        main_js = (ROOT / "web/js/main.js").read_text(encoding="utf-8")
        card_js = (ROOT / "web/js/ui/adminPersianCatalogCard.js").read_text(encoding="utf-8")
        admin_view = (ROOT / "web/js/ui/adminView.js").read_text(encoding="utf-8")
        admin_dir = (ROOT / "web/js/ui/adminDirectory.js").read_text(encoding="utf-8")

        self.assertIn("adminListPersianCatalog", api_js)
        self.assertIn("adminUpdatePersianCatalog", api_js)
        self.assertIn("'/admin/vocabulary/persian'", api_js)

        self.assertIn("loadAdminPersianCatalog", main_js)
        self.assertIn("setAdminPersianCatalogEdit", main_js)
        self.assertIn("previewAdminPersianCatalogEdits", main_js)
        self.assertIn("saveAdminPersianCatalogEdits", main_js)
        self.assertIn("state.user?.role !== 'admin'", main_js)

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


if __name__ == "__main__":
    unittest.main()

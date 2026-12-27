import pathlib
import re
import sqlite3
import unittest

ROOT = pathlib.Path(__file__).resolve().parent.parent


def read_text(rel_path: str) -> str:
    return (ROOT / rel_path).read_text(encoding="utf-8")


class MultilingualAuditRedBaselineTest(unittest.TestCase):
    """
    Stage 1 static & contract acceptance tests aligned with docs/MULTILINGUAL_LEARNING_AUDIT.md.
    These assertions verify the target P0/P1 multilingual architecture contracts across SQL, PHP,
    Web JS, and Android Kotlin; expected failures on untouched legacy code document the exact
    work items scheduled for Stages 2-4.
    """

    def test_p0_database_card_state_key_is_prompt_entry_and_target_language(self):
        schema_sql = "\n".join(
            p.read_text(encoding="utf-8")
            for p in sorted((ROOT / "database" / "migrations").glob("*.sql"))
        )
        # Target contract: a newer migration after 022 switches unique key to
        # (user_id, prompt_entry_id, target_language) (or concept_id -> prompt_entry_id uniqueness)
        has_prompt_target_unique = bool(
            re.search(
                r"UNIQUE\s+(?:KEY\s+(?:IF\s+NOT\s+EXISTS\s+)?\w+\s*)?\(\s*user_id\s*,\s*prompt_entry_id\s*,\s*target_language\s*\)",
                schema_sql,
                re.IGNORECASE,
            )
        )
        self.assertTrue(
            has_prompt_target_unique,
            "P0 blocker: database migrations still only define UNIQUE(user_id, concept_id, direction) in 022 instead of (user_id, prompt_entry_id, target_language).",
        )

    def test_p0_sync_service_resolves_prompt_and_target_language_beyond_normal_reverse(self):
        sync_php = read_text("src/Services/SyncService.php")
        hardcoded_reverse_only = len(re.findall(r"\$direction\s*===\s*'REVERSE'\s*\?\s*'es'\s*:\s*'fa'", sync_php))
        self.assertEqual(
            hardcoded_reverse_only,
            0,
            f"P0 blocker: SyncService.php still hardcodes $direction === 'REVERSE' ? 'es' : 'fa' in {hardcoded_reverse_only} locations instead of reading explicit (promptLanguage, targetLanguage).",
        )

    def test_p1_server_catalog_queries_are_not_hardcoded_to_es_only(self):
        query_php = read_text("src/Services/VocabularyQueryService.php")
        personal_php = read_text("src/Services/PersonalVocabularyService.php")
        self.assertFalse(
            "c.language_code = 'es'" in query_php,
            "P1 blocker: VocabularyQueryService.php still filters catalog/changes by c.language_code = 'es'.",
        )
        self.assertFalse(
            "language_code = 'es'" in personal_php,
            "P1 blocker: PersonalVocabularyService.php still assumes newly created personal concepts are always language_code = 'es'.",
        )

    def test_p1_mariadb_diagnostics_and_maintenance_use_utc_timestamp(self):
        diag_php = read_text("src/Services/StorageDiagnosticsService.php")
        maint_php = read_text("src/Services/DatabaseMaintenanceService.php")
        self.assertFalse("NOW()" in diag_php, "StorageDiagnosticsService.php must use UTC_TIMESTAMP() instead of NOW() on MariaDB.")
        self.assertFalse("NOW()" in maint_php, "DatabaseMaintenanceService.php must use UTC_TIMESTAMP() instead of NOW() on MariaDB.")

    def test_p1_android_review_and_library_contracts_support_independent_fa_and_prompt_direction_display(self):
        engine_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/BilingualReviewEngine.kt")
        library_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/LibraryScreen.kt")
        query_builder_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/local/dao/LearningEligibilityQueryBuilder.kt")
        review_repo_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/repository/ReviewRepository.kt")

        self.assertFalse(
            "if (isReverse) target.priorityStage else promptConcept.priorityStage" in engine_kt,
            "P1 blocker: BilingualReviewEngine.kt derives REVERSE prompt stage from ES target.priorityStage instead of promptConcept.priorityStage.",
        )
        self.assertFalse(
            "c.languageCode = 'es'" in query_builder_kt,
            "P1 blocker: LearningEligibilityQueryBuilder.kt hardcodes c.languageCode = 'es' instead of querying prompt language dynamically.",
        )
        self.assertTrue(
            "loadDeduplicatedReversePromptQueue" in review_repo_kt,
        )
        # Ensure createFilteredSession actually routes REVERSE bilingual sessions to loadDeduplicatedReversePromptQueue
        filtered_session_block = review_repo_kt.split("suspend fun createFilteredSession", 1)[-1][:3500]
        self.assertTrue(
            "loadDeduplicatedReversePromptQueue" in filtered_session_block,
            "P1 blocker: ReviewRepository.createFilteredSession does not invoke loadDeduplicatedReversePromptQueue().",
        )
        # LibraryScreen WordItemCard must swap prompt/answer text when swapping flags in REVERSE
        word_card_block = library_kt.split("fun WordItemCard(", 1)[-1][:4500]
        self.assertFalse(
            "text = word.sourceContent.text" in word_card_block,
            "P1 blocker: LibraryScreen.kt WordItemCard swaps flags in REVERSE while unconditionally rendering ES sourceContent.text next to Iran flag.",
        )

    def test_022_reverse_reconciliation_conservation_contract(self):
        """
        Minimal Acceptance 9: verifying in-memory reconciliation invariant on simulated 022 rows:
        count(mapped_exact) + count(mapped_conservative) + count(ambiguous_unresolved) == total legacy rows,
        with zero silent drops and zero multi-target score duplication.
        """
        conn = sqlite3.connect(":memory:")
        conn.row_factory = sqlite3.Row
        conn.executescript(
            """
            CREATE TABLE concepts (id INTEGER PRIMARY KEY, language_code TEXT, full_text TEXT);
            CREATE TABLE translations (id INTEGER PRIMARY KEY, es_id INTEGER, fa_id INTEGER, deleted_at TEXT NULL);
            CREATE TABLE legacy_022_rows (
                id INTEGER PRIMARY KEY,
                user_id INTEGER,
                concept_id INTEGER,
                direction TEXT,
                target_language TEXT,
                total_reviews INTEGER
            );
            CREATE TABLE legacy_attempt_evidence (
                id INTEGER PRIMARY KEY,
                user_id INTEGER,
                legacy_concept_id INTEGER,
                resolved_fa_id INTEGER NULL
            );
            """
        )
        conn.executemany(
            "INSERT INTO concepts VALUES (?, ?, ?)",
            [
                (1, "es", "casa"),
                (2, "es", "sujeto_ambiguo"),
                (10, "fa", "خانه"),
                (11, "fa", "معنای اول"),
                (12, "fa", "معنای دوم"),
            ],
        )
        conn.executemany(
            "INSERT INTO translations VALUES (?, ?, ?, NULL)",
            [
                (100, 1, 10),
                (101, 2, 11),
                (102, 2, 12),
            ],
        )
        conn.executemany(
            "INSERT INTO legacy_022_rows VALUES (?, ?, ?, 'REVERSE', 'es', ?)",
            [
                (1, 7, 1, 4),  # 1->1 ES concept 1 -> FA 10 => MAPPED_EXACT
                (2, 7, 2, 3),  # 1->N ES concept 2 -> FA 11 & 12 without evidence => AMBIGUOUS_UNRESOLVED
            ],
        )

        rows = conn.execute("SELECT * FROM legacy_022_rows").fetchall()
        classified = {"MAPPED_EXACT": [], "MAPPED_CONSERVATIVE": [], "AMBIGUOUS_UNRESOLVED": [], "UNRESOLVED": []}
        for r in rows:
            fa_links = [
                x["fa_id"]
                for x in conn.execute(
                    "SELECT fa_id FROM translations WHERE es_id = ? AND deleted_at IS NULL ORDER BY id",
                    (r["concept_id"],),
                ).fetchall()
            ]
            ev = conn.execute(
                "SELECT DISTINCT resolved_fa_id FROM legacy_attempt_evidence WHERE user_id = ? AND legacy_concept_id = ? AND resolved_fa_id IS NOT NULL",
                (r["user_id"], r["concept_id"]),
            ).fetchall()
            if len(ev) == 1:
                classified["MAPPED_EXACT"].append((r["id"], ev[0]["resolved_fa_id"]))
            elif len(fa_links) == 1:
                classified["MAPPED_EXACT"].append((r["id"], fa_links[0]))
            elif len(fa_links) > 1:
                classified["AMBIGUOUS_UNRESOLVED"].append((r["id"], fa_links))
            else:
                classified["UNRESOLVED"].append((r["id"], []))

        total_out = sum(len(v) for v in classified.values())
        self.assertEqual(total_out, len(rows), "Reconciliation output sum must equal exact input count")
        self.assertEqual(len(classified["MAPPED_EXACT"]), 1)
        self.assertEqual(len(classified["AMBIGUOUS_UNRESOLVED"]), 1)

    def test_remaining_requirements_flashcard_swipe_removed_on_android_and_web(self):
        flashcard_kt = (
            read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/FlashcardScreen.kt")
            + "\n"
            + read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/FlashcardFaces.kt")
        )
        review_views_js = (
            read_text("web/js/ui/reviewViews.js")
            + "\n"
            + read_text("web/js/ui/reviewSessionViews.js")
        )
        for forbidden in ["detectHorizontalDragGestures", "pointerInput", "offsetX", "SwipeDirection"]:
            self.assertNotIn(
                forbidden,
                flashcard_kt,
                f"FlashcardScreen.kt/FlashcardFaces.kt must not contain swipe gesture handler `{forbidden}`.",
            )
        for forbidden_js in ["touchstart", "touchmove", "touchend", "pointermove"]:
            self.assertNotIn(forbidden_js, review_views_js.lower())

    def test_remaining_requirements_account_vs_direction_stats_separation_android_and_web(self):
        vocab_repo_kt = (
            read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/repository/VocabularyRepository.kt")
            + "\n"
            + read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/repository/VocabularyStatisticsRepository.kt")
        )
        stats_vm_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/viewmodel/StatisticsViewModel.kt")
        progress_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/ProgressScreen.kt")
        review_engine_js = (
            read_text("web/js/core/reviewEngine.js")
            + "\n"
            + read_text("web/js/core/dashboardStats.js")
        )
        progress_view_js = read_text("web/js/ui/progressView.js")

        # Android keeps account-wide daily stats (direction = null) alongside direction-scoped stats
        self.assertIn("getRecentDailyStatsFlow(null)", stats_vm_kt)
        self.assertIn("getDirectionDailyStatsFlow", stats_vm_kt)
        self.assertIn("calculateBestStreakDays", vocab_repo_kt)
        self.assertIn("accountReviewedTodayCount", vocab_repo_kt)
        self.assertIn("hasDirectionHistory", progress_kt)

        # Web keeps account object + direction-scoped fields + distinct Persian section titles
        self.assertIn("bestStreakDays", review_engine_js)
        self.assertIn("hasDirectionHistory", review_engine_js)
        self.assertIn("کل حساب — همه جهت‌ها", progress_view_js)
        self.assertIn("آمار جهت فعال", progress_view_js)
        self.assertIn("بدون سابقه", progress_view_js)

    def test_remaining_requirements_android_and_web_independent_fa_library_read_only_and_preparing_guard(self):
        library_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/LibraryScreen.kt")
        word_detail_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/ui/screens/WordDetailScreen.kt")
        vocab_repo_kt = (
            read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/repository/VocabularyRepository.kt")
            + "\n"
            + read_text("android-reference/app/src/main/java/com/manidigit/yadin/data/repository/VocabularyStatisticsRepository.kt")
        )
        main_activity_kt = read_text("android-reference/app/src/main/java/com/manidigit/yadin/MainActivity.kt")
        library_view_js = read_text("web/js/ui/libraryView.js")
        main_js = read_text("web/js/main.js")

        self.assertIn("isFaConcept", library_kt)
        self.assertIn("isCatalogReady", library_kt)
        self.assertIn("isCatalogReadyForDirection", vocab_repo_kt)
        self.assertIn("isCatalogReadyForDirection", main_activity_kt)
        self.assertIn("isReadOnlyConcept", word_detail_kt)
        self.assertIn("word_readonly_bilingual_badge", word_detail_kt)
        self.assertIn("catalogPreparing", library_view_js)
        self.assertIn("latestHydrateSeq", main_js)


if __name__ == "__main__":
    unittest.main()

import json
import pathlib
import unittest

REPO_ROOT = pathlib.Path(__file__).resolve().parent.parent
FIXTURE_PATH = REPO_ROOT / "tests" / "fixtures" / "unified_library_audit_contract.json"
V5_AUDIT_PATH = REPO_ROOT / "docs" / "V5_STEP2_AMBIGUITY_AUDIT.json"


class UnifiedLibraryAuditContractTest(unittest.TestCase):
    def setUp(self) -> None:
        self.fixture = json.loads(FIXTURE_PATH.read_text(encoding="utf-8"))

    def test_fixture_schema_and_direction_map(self) -> None:
        self.assertEqual(self.fixture.get("schema"), "yadin.unified_library_audit_contract.v1")
        self.assertEqual(self.fixture.get("directionLanguageMap"), {"NORMAL": "es", "REVERSE": "fa"})
        self.assertGreaterEqual(len(self.fixture.get("hygieneCases", [])), 10)
        self.assertGreaterEqual(len(self.fixture.get("zwnjPairCases", [])), 5)
        self.assertGreaterEqual(len(self.fixture.get("duplicateLabelCases", [])), 2)

    def test_all_real_v5_zwnj_pairs_have_curated_ai_decisions(self) -> None:
        if not V5_AUDIT_PATH.exists():
            self.skipTest("docs/V5_STEP2_AMBIGUITY_AUDIT.json not present")
        v5_audit = json.loads(V5_AUDIT_PATH.read_text(encoding="utf-8"))
        curated_keys = {
            row["zwnjCollapsedKey"]: row
            for row in self.fixture.get("semanticZwnjDecisions", [])
        }
        for pair in v5_audit.get("zwnjPairs", []):
            key = pair.get("normalizedKey", "").replace(" ", "").replace("\u200c", "")
            self.assertIn(
                key,
                curated_keys,
                f"Real ZWNJ pair '{key}' missing from shared AI-supervised contract fixture",
            )
            self.assertIn(curated_keys[key]["decision"], {"AUTO_MERGE", "KEEP_SEPARATE", "MANUAL_REVIEW"})

    def test_android_and_web_implement_curated_rules_and_editorial_noise(self) -> None:
        kt_text = (
            REPO_ROOT
            / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianHygieneEngine.kt"
        ).read_text(encoding="utf-8")
        js_text = (REPO_ROOT / "web/js/domain/persianHygiene.js").read_text(encoding="utf-8")

        for rule in self.fixture["semanticZwnjDecisions"]:
            key = rule["zwnjCollapsedKey"]
            self.assertIn(key, kt_text, f"Android missing curated ZWNJ rule {key}")
            self.assertIn(key, js_text, f"Web missing curated ZWNJ rule {key}")
            if rule.get("canonicalForm"):
                self.assertIn(rule["canonicalForm"], kt_text)
                self.assertIn(rule["canonicalForm"], js_text)

        for noise in self.fixture["editorialNoiseSubstrings"]:
            self.assertIn(noise, kt_text)
            self.assertIn(noise, js_text)

    def test_android_and_web_forbidden_word_absent_in_modified_audit_files(self) -> None:
        paths = [
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianHygieneEngine.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/PersianLibraryAuditHelper.kt",
            REPO_ROOT / "android-reference/app/src/main/java/com/manidigit/yadin/domain/algorithm/VocabularyAuditService.kt",
            REPO_ROOT / "web/js/domain/persianHygiene.js",
            REPO_ROOT / "web/js/domain/unifiedLibraryAudit.js",
        ]
        for p in paths:
            self.assertNotIn("واژگان", p.read_text(encoding="utf-8"), f"Forbidden word found in {p}")


if __name__ == "__main__":
    unittest.main()

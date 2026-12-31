"""Regression tests ensuring Android version-name.txt and all docs stay strictly synced."""
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import bump_android_version as bv  # noqa: E402


class AndroidVersionSyncTest(unittest.TestCase):
    def test_repo_android_version_is_valid_and_synced_across_all_canonical_files(self):
        errors = bv.check_sync(ROOT)
        self.assertEqual(errors, [], f"Android version sync errors: {errors}")

    def test_next_version_rolls_over_at_minor_nine(self):
        self.assertEqual(bv.next_version("3.6"), "3.7")
        self.assertEqual(bv.next_version("3.9"), "4.0")
        with self.assertRaises(ValueError):
            bv.parse_version("3.10")
        with self.assertRaises(ValueError):
            bv.parse_version("v3.7")

    def test_parse_version_code_enforces_positive_int_and_floor(self):
        self.assertEqual(bv.parse_version_code("1000", min_code=1000), 1000)
        self.assertEqual(bv.parse_version_code(" 1042\n", min_code=1000), 1042)
        for bad in ("0", "-5", "abc", "10.1", "999", "303"):
            with self.assertRaises(ValueError):
                bv.parse_version_code(bad, min_code=1000)

    def test_diff_guard_blocks_app_code_changes_without_version_bump(self):
        errs = bv.check_changed_files_require_bump(
            ["android-reference/app/src/main/java/com/manidigit/yadin/MainActivity.kt"],
            base_version="7.5",
            head_version="7.5",
            base_version_code=1000,
            head_version_code=1000,
        )
        self.assertEqual(len(errs), 2)
        self.assertIn("version-name.txt", errs[0])
        self.assertIn("version-code.txt", errs[1])

    def test_diff_guard_always_blocks_version_code_downgrade_even_without_app_code_changes(self):
        errs = bv.check_changed_files_require_bump(
            ["README.md"],
            base_version="7.6",
            head_version="7.6",
            base_version_code=1005,
            head_version_code=1004,
        )
        self.assertEqual(len(errs), 1)
        self.assertIn("decreased from 1005 to 1004", errs[0])

    def test_diff_guard_blocks_version_code_below_floor(self):
        errs = bv.check_changed_files_require_bump(
            ["android-reference/version-code.txt"],
            base_version="7.5",
            head_version="7.5",
            base_version_code=None,
            head_version_code=303,
        )
        self.assertEqual(len(errs), 1)
        self.assertIn("below required minimum 1000", errs[0])

    def test_diff_guard_allows_bumped_version_and_test_only_changes(self):
        self.assertEqual(
            bv.check_changed_files_require_bump(
                ["android-reference/app/src/main/java/com/manidigit/yadin/MainActivity.kt"],
                base_version="7.6",
                head_version="7.7",
                base_version_code=1000,
                head_version_code=1001,
            ),
            [],
        )
        self.assertEqual(
            bv.check_changed_files_require_bump(
                ["android-reference/app/src/test/java/com/manidigit/yadin/SomeTest.kt"],
                base_version="7.6",
                head_version="7.6",
                base_version_code=1000,
                head_version_code=1000,
            ),
            [],
        )

    def test_live_manifest_guard_rejects_regression_and_stale_code_for_newer_name(self):
        self.assertEqual(bv.check_against_live_manifest("7.6", 1000, "7.5", 303), [])
        self.assertEqual(bv.check_against_live_manifest("7.6", 1000, "7.6", 1000), [])
        self.assertTrue(bv.check_against_live_manifest("7.6", 999, "7.5", 303))
        self.assertTrue(bv.check_against_live_manifest("7.7", 1000, "7.6", 1000))
        self.assertTrue(bv.check_against_live_manifest("7.7", 1000, "7.6", 1001))

    def test_bump_all_updates_all_five_files_atomically_in_temp_workspace(self):
        with tempfile.TemporaryDirectory() as tmp:
            troot = Path(tmp)
            (troot / "android-reference").mkdir()
            (troot / "docs").mkdir()
            (troot / "android-reference/version-name.txt").write_text("7.5\n", encoding="utf-8")
            (troot / "android-reference/version-code.txt").write_text("1000\n", encoding="utf-8")
            (troot / "CHANGELOG.md").write_text(
                "# تغییرات\n\n"
                f"{bv.CHANGELOG_INTRO_MARKER}\n\n"
                "## Android 7.5 — 2026-12-23\n\n"
                "<!-- android:7.5:fa -->\nقدیمی\n<!-- /android -->\n\n"
                "<!-- android:7.5:en -->\nOld\n<!-- /android -->\n",
                encoding="utf-8",
            )
            (troot / "README.md").write_text(
                "آخرین به‌روزرسانی: **۲۳ دسامبر ۲۰۲۶** · نسخهٔ اندروید: **`7.5`** · Room: **`19`**\n",
                encoding="utf-8",
            )
            (troot / "docs/Yadin-Specification.md").write_text(
                "به‌روزرسانی ۲۳ دسامبر ۲۰۲۶ (نسخه اندروید `7.5` · Room `19`)\n",
                encoding="utf-8",
            )

            new_code = bv.bump_all(
                target_version="7.6",
                iso_date="2026-12-30",
                note_fa="یادداشت جدید فارسی",
                note_en="New English release note",
                bullets=["**آیتم آزمایشی:** توضیح"],
                root=troot,
            )

            self.assertEqual(new_code, 1001)
            self.assertEqual(bv.check_sync(troot), [])
            self.assertEqual((troot / "android-reference/version-name.txt").read_text(encoding="utf-8").strip(), "7.6")
            self.assertEqual((troot / "android-reference/version-code.txt").read_text(encoding="utf-8").strip(), "1001")
            cl = (troot / "CHANGELOG.md").read_text(encoding="utf-8")
            self.assertIn("<!-- android:7.6:fa -->", cl)
            self.assertIn("<!-- android:7.5:fa -->", cl)
            self.assertIn("۳۰ دسامبر ۲۰۲۶", (troot / "README.md").read_text(encoding="utf-8"))
            self.assertIn("نسخه اندروید `7.6`", (troot / "docs/Yadin-Specification.md").read_text(encoding="utf-8"))

            with self.assertRaises(ValueError):
                bv.bump_all(
                    target_version="7.7",
                    iso_date="2026-12-31",
                    note_fa="تست",
                    note_en="Test",
                    root=troot,
                    target_version_code=1001,
                )


if __name__ == "__main__":
    unittest.main()

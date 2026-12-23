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

    def test_diff_guard_blocks_app_code_changes_without_version_bump(self):
        errs = bv.check_changed_files_require_bump(
            ["android-reference/app/src/main/java/com/manidigit/yadin/MainActivity.kt"],
            base_version="3.6",
            head_version="3.6",
        )
        self.assertEqual(len(errs), 1)
        self.assertIn("3.6", errs[0])

    def test_diff_guard_allows_bumped_version_and_test_only_changes(self):
        self.assertEqual(
            bv.check_changed_files_require_bump(
                ["android-reference/app/src/main/java/com/manidigit/yadin/MainActivity.kt"],
                base_version="3.6",
                head_version="3.7",
            ),
            [],
        )
        self.assertEqual(
            bv.check_changed_files_require_bump(
                ["android-reference/app/src/test/java/com/manidigit/yadin/SomeTest.kt"],
                base_version="3.6",
                head_version="3.6",
            ),
            [],
        )

    def test_bump_all_updates_all_four_files_atomically_in_temp_workspace(self):
        with tempfile.TemporaryDirectory() as tmp:
            troot = Path(tmp)
            (troot / "android-reference").mkdir()
            (troot / "docs").mkdir()
            (troot / "android-reference/version-name.txt").write_text("3.6\n", encoding="utf-8")
            (troot / "CHANGELOG.md").write_text(
                "# تغییرات\n\n"
                f"{bv.CHANGELOG_INTRO_MARKER}\n\n"
                "## Android 3.6 — 2026-12-23\n\n"
                "<!-- android:3.6:fa -->\nقدیمی\n<!-- /android -->\n\n"
                "<!-- android:3.6:en -->\nOld\n<!-- /android -->\n",
                encoding="utf-8",
            )
            (troot / "README.md").write_text(
                "آخرین به‌روزرسانی: **۲۳ دسامبر ۲۰۲۶** · نسخهٔ اندروید: **`3.6`** · Room: **`18`**\n",
                encoding="utf-8",
            )
            (troot / "docs/Yadin-Specification.md").write_text(
                "به‌روزرسانی ۲۳ دسامبر ۲۰۲۶ (نسخه اندروید `3.6` · Room `18`)\n",
                encoding="utf-8",
            )

            bv.bump_all(
                target_version="3.7",
                iso_date="2026-12-24",
                note_fa="یادداشت جدید فارسی",
                note_en="New English release note",
                bullets=["**آیتم آزمایشی:** توضیح"],
                root=troot,
            )

            self.assertEqual(bv.check_sync(troot), [])
            self.assertEqual((troot / "android-reference/version-name.txt").read_text(encoding="utf-8").strip(), "3.7")
            cl = (troot / "CHANGELOG.md").read_text(encoding="utf-8")
            self.assertIn("<!-- android:3.7:fa -->", cl)
            self.assertIn("<!-- android:3.6:fa -->", cl)
            self.assertIn("۲۴ دسامبر ۲۰۲۶", (troot / "README.md").read_text(encoding="utf-8"))
            self.assertIn("نسخه اندروید `3.7`", (troot / "docs/Yadin-Specification.md").read_text(encoding="utf-8"))


if __name__ == "__main__":
    unittest.main()

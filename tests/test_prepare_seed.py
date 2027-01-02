"""Unit tests for deterministic offline seed materialization and checksum verification."""

from __future__ import annotations

import gzip
import hashlib
import json
import shutil
import sys
import tempfile
import unittest
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
SCRIPTS_DIR = ROOT / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import prepare_seed  # noqa: E402


def _build_fixture_repo(base_dir: Path) -> tuple[Path, Path, Path, Path]:
    seed_dir = base_dir / "android-reference" / "seed"
    asset_dir = base_dir / "android-reference" / "app" / "src" / "main" / "assets" / "seed"
    seed_dir.mkdir(parents=True, exist_ok=True)
    asset_dir.mkdir(parents=True, exist_ok=True)

    payload = {
        "metadata": {
            "schemaVersion": 1,
            "seedRevision": 149,
            "seedVersion": "g23_apply",
            "conceptCount": 2,
            "relationCount": 1,
        },
        "data": {
            "categories": [{"id": "cat-1", "name": "عمومی"}],
            "concepts": [{"id": "c-1"}, {"id": "c-2"}],
            "contents": [],
            "difficultyStates": [],
            "conceptCategories": [],
            "relations": [{"id": "r-1"}],
            "obsoleteConceptIds": [],
        },
    }
    raw_bytes = (json.dumps(payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    raw_sha = hashlib.sha256(raw_bytes).hexdigest()

    gz_path = seed_dir / "vocabulary_seed.json.gz"
    with gzip.GzipFile(filename=gz_path, mode="wb", compresslevel=6, mtime=0) as gz:
        gz.write(raw_bytes)
    gz_bytes = gz_path.read_bytes()
    gz_sha = hashlib.sha256(gz_bytes).hexdigest()

    manifest_path = seed_dir / "seed_manifest.json"
    manifest_path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "seedRevision": 149,
                "seedVersion": "g23_apply",
                "conceptCount": 2,
                "relationCount": 1,
                "sizeBytes": len(gz_bytes),
                "sha256": gz_sha,
                "compressed": True,
                "downloadUrl": "https://yadin.manico.es/yadin/api/v1/vocabulary/snapshot",
            },
            indent=2,
        ),
        encoding="utf-8",
    )

    meta_path = asset_dir / "seed_meta.json"
    meta_path.write_text(
        json.dumps(
            {
                "schemaVersion": 1,
                "seedRevision": 149,
                "seedVersion": "g23_apply",
                "conceptCount": 2,
                "relationCount": 1,
                "sha256": raw_sha,
            },
            indent=2,
        ),
        encoding="utf-8",
    )
    asset_json_path = asset_dir / "vocabulary_seed.json"
    return manifest_path, gz_path, meta_path, asset_json_path


class PrepareSeedTests(unittest.TestCase):
    def test_repo_committed_seed_artifacts_pass_offline_verification(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            # Verify against the actual committed repository files in a copy so existing files stay untouched
            tmp_root = Path(tmp) / "repo"
            src_android = ROOT / "android-reference"
            dst_seed = tmp_root / "android-reference" / "seed"
            dst_asset = tmp_root / "android-reference" / "app" / "src" / "main" / "assets" / "seed"
            dst_seed.mkdir(parents=True, exist_ok=True)
            dst_asset.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src_android / "seed" / "seed_manifest.json", dst_seed / "seed_manifest.json")
            shutil.copy2(src_android / "seed" / "vocabulary_seed.json.gz", dst_seed / "vocabulary_seed.json.gz")
            shutil.copy2(src_android / "app" / "src" / "main" / "assets" / "seed" / "seed_meta.json", dst_asset / "seed_meta.json")

            res1 = prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=False)
            self.assertEqual(res1["status"], "materialized")
            manifest = json.loads((dst_seed / "seed_manifest.json").read_text(encoding="utf-8"))
            if int(manifest.get("schemaVersion") or 1) >= 2:
                self.assertTrue((dst_asset / "vocabulary_seed.json.gz").is_file())
                self.assertFalse((dst_asset / "vocabulary_seed.json").exists())
            else:
                self.assertTrue((dst_asset / "vocabulary_seed.json").is_file())

            res2 = prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=True)
            self.assertEqual(res2["status"], "verified")
            self.assertEqual(res1["seedRevision"], res2["seedRevision"])

    def test_verify_only_rejects_missing_or_corrupted_seed(self) -> None:
        with tempfile.TemporaryDirectory() as tmp:
            tmp_root = Path(tmp)
            _, gz_path, _, asset_json_path = _build_fixture_repo(tmp_root)

            # --verify-only fails if vocabulary_seed.json has not been materialized yet
            with self.assertRaisesRegex(RuntimeError, "verify-only"):
                prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=True)

            # Normal materialization creates valid file
            prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=False)
            self.assertTrue(asset_json_path.is_file())
            self.assertEqual(prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=True)["status"], "verified")

            # Tampering with materialized JSON causes non-zero verification error
            asset_json_path.write_text('{"corrupt": true}', encoding="utf-8")
            with self.assertRaisesRegex(RuntimeError, "SHA-256 mismatch"):
                prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=True)

            # Re-materializing heals tampered uncompressed JSON from verified .gz
            healed = prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=False)
            self.assertEqual(healed["status"], "materialized")

            # Corrupting .gz archive fails loudly instead of falling back
            gz_path.write_bytes(b"not-a-valid-gzip")
            asset_json_path.unlink()
            with self.assertRaisesRegex(RuntimeError, "size mismatch|SHA-256 mismatch"):
                prepare_seed.verify_and_materialize_seed(tmp_root, verify_only=False)


if __name__ == "__main__":
    unittest.main()

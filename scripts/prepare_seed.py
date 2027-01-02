#!/usr/bin/env python3
"""
Deterministic offline seed materializer and cryptographic verifier.

Verifies the Git-tracked compressed vocabulary archive (seed/vocabulary_seed.json.gz),
its package manifest (seed/seed_manifest.json), and bundled metadata
(app/src/main/assets/seed/seed_meta.json), then atomically materializes
app/src/main/assets/seed/vocabulary_seed.json for JVM unit tests and APK packaging
without making any network requests.
"""

from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import os
import re
import sys
import tempfile
from pathlib import Path
from typing import Any

SHA256_HEX_RE = re.compile(r"^[0-9a-f]{64}$")


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def sha256_file(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as fh:
        while True:
            chunk = fh.read(65536)
            if not chunk:
                break
            digest.update(chunk)
    return digest.hexdigest()


def _load_json_object(path: Path, label: str) -> dict[str, Any]:
    if not path.is_file() or path.stat().st_size == 0:
        raise RuntimeError(f"Missing or empty {label}: {path}")
    try:
        parsed = json.loads(path.read_text(encoding="utf-8"))
    except (OSError, UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Invalid JSON in {label} ({path}): {exc}") from exc
    if not isinstance(parsed, dict):
        raise RuntimeError(f"Expected JSON object in {label}: {path}")
    return parsed


def _require_sha256(obj: dict[str, Any], label: str) -> str:
    val = str(obj.get("sha256") or "").strip().lower()
    if not SHA256_HEX_RE.match(val):
        raise RuntimeError(f"Invalid or missing sha256 in {label}: {val!r}")
    return val


def verify_and_materialize_seed(repo_root: Path, verify_only: bool = False) -> dict[str, Any]:
    android_dir = repo_root / "android-reference"
    manifest_path = android_dir / "seed" / "seed_manifest.json"
    gz_path = android_dir / "seed" / "vocabulary_seed.json.gz"
    meta_path = android_dir / "app" / "src" / "main" / "assets" / "seed" / "seed_meta.json"
    asset_json_path = android_dir / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json"

    manifest = _load_json_object(manifest_path, "seed_manifest.json")
    meta = _load_json_object(meta_path, "seed_meta.json")

    if not gz_path.is_file() or gz_path.stat().st_size == 0:
        raise RuntimeError(f"Missing or empty compressed seed archive: {gz_path}")

    manifest_rev = int(manifest.get("seedRevision") or 0)
    meta_rev = int(meta.get("seedRevision") or 0)
    manifest_ver = str(manifest.get("seedVersion") or "").strip()
    meta_ver = str(meta.get("seedVersion") or "").strip()
    manifest_count = int(manifest.get("conceptCount") or 0)
    meta_count = int(meta.get("conceptCount") or 0)
    manifest_rel_count = int(manifest.get("relationCount") or 0)
    meta_rel_count = int(meta.get("relationCount") or 0)

    if manifest_rev <= 0 or manifest_rev != meta_rev:
        raise RuntimeError(
            f"Seed revision mismatch: seed_manifest.json={manifest_rev}, seed_meta.json={meta_rev}"
        )
    if not manifest_ver or manifest_ver != meta_ver:
        raise RuntimeError(
            f"Seed version mismatch: seed_manifest.json={manifest_ver!r}, seed_meta.json={meta_ver!r}"
        )
    if manifest_count <= 0 or manifest_count != meta_count:
        raise RuntimeError(
            f"Seed conceptCount mismatch: seed_manifest.json={manifest_count}, seed_meta.json={meta_count}"
        )
    if manifest_rel_count < 0 or manifest_rel_count != meta_rel_count:
        raise RuntimeError(
            f"Seed relationCount mismatch: seed_manifest.json={manifest_rel_count}, seed_meta.json={meta_rel_count}"
        )

    expected_gz_size = int(manifest.get("sizeBytes") or 0)
    actual_gz_size = gz_path.stat().st_size
    if expected_gz_size <= 0 or actual_gz_size != expected_gz_size:
        raise RuntimeError(
            f"Compressed seed size mismatch for {gz_path}: expected {expected_gz_size} bytes, got {actual_gz_size}"
        )

    expected_gz_sha = _require_sha256(manifest, "seed_manifest.json")
    actual_gz_sha = sha256_file(gz_path)
    if actual_gz_sha != expected_gz_sha:
        raise RuntimeError(
            f"Compressed seed SHA-256 mismatch for {gz_path}: expected {expected_gz_sha}, got {actual_gz_sha}"
        )

    expected_json_sha = _require_sha256(meta, "seed_meta.json")
    schema_version = int(manifest.get("schemaVersion") or meta.get("schemaVersion") or 1)

    if schema_version >= 2:
        asset_gz_path = asset_json_path.parent / "vocabulary_seed.json.gz"
        expected_total_count = int(meta.get("totalConceptCount") or manifest.get("totalConceptCount") or 0)
        if verify_only:
            if not asset_gz_path.is_file() or asset_gz_path.stat().st_size == 0:
                raise RuntimeError(
                    f"Expected gzipped v2 seed asset to exist in --verify-only mode: {asset_gz_path}"
                )
            if asset_json_path.exists():
                raise RuntimeError(
                    f"Uncompressed duplicate seed asset must not exist alongside v2 gzip asset: {asset_json_path}"
                )
            if sha256_file(asset_gz_path) != expected_gz_sha:
                raise RuntimeError(f"Gzipped seed asset SHA-256 mismatch for {asset_gz_path}")
            try:
                with gzip.open(gz_path, "rb") as gz:
                    decompressed_bytes = gz.read()
            except OSError as exc:
                raise RuntimeError(f"Failed to decompress {gz_path}: {exc}") from exc
            if sha256_bytes(decompressed_bytes) != expected_json_sha:
                raise RuntimeError(
                    f"Decompressed v2 archive SHA-256 does not match seed_meta.json ({expected_json_sha})"
                )
            return {
                "status": "verified",
                "seedRevision": meta_rev,
                "seedVersion": meta_ver,
                "conceptCount": meta_count,
                "gzSha256": actual_gz_sha,
                "jsonSha256": expected_json_sha,
            }

        # Fast path when gzipped asset matches and no duplicate raw JSON remains
        if (
            asset_gz_path.is_file()
            and asset_gz_path.stat().st_size == expected_gz_size
            and sha256_file(asset_gz_path) == expected_gz_sha
            and not asset_json_path.exists()
        ):
            return {
                "status": "up-to-date",
                "seedRevision": meta_rev,
                "seedVersion": meta_ver,
                "conceptCount": meta_count,
                "gzSha256": actual_gz_sha,
                "jsonSha256": expected_json_sha,
            }

        try:
            with gzip.open(gz_path, "rb") as gz:
                decompressed_bytes = gz.read()
        except OSError as exc:
            raise RuntimeError(f"Failed to decompress {gz_path}: {exc}") from exc

        actual_json_sha = sha256_bytes(decompressed_bytes)
        if actual_json_sha != expected_json_sha:
            raise RuntimeError(
                f"Decompressed v2 seed SHA-256 mismatch: expected {expected_json_sha}, got {actual_json_sha}"
            )
        try:
            parsed_seed = json.loads(decompressed_bytes.decode("utf-8"))
            data_obj = parsed_seed.get("data", {})
            concepts = data_obj.get("concepts", [])
            if "contents" in data_obj or "difficultyStates" in data_obj:
                raise RuntimeError("Schema v2 catalog must not contain legacy contents or difficultyStates.")
            if not isinstance(concepts, list):
                raise RuntimeError("Decompressed v2 seed concepts is not a list.")
            if expected_total_count > 0 and len(concepts) != expected_total_count:
                raise RuntimeError(
                    f"Decompressed v2 totalConceptCount mismatch: expected {expected_total_count}, got {len(concepts)}"
                )
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise RuntimeError(f"Decompressed v2 seed is not valid UTF-8 JSON: {exc}") from exc

        asset_gz_path.parent.mkdir(parents=True, exist_ok=True)
        fd, tmp_name = tempfile.mkstemp(
            prefix=".vocabulary_seed_gz_",
            suffix=".tmp",
            dir=str(asset_gz_path.parent),
        )
        tmp_path = Path(tmp_name)
        try:
            with os.fdopen(fd, "wb") as out_fh:
                out_fh.write(gz_path.read_bytes())
            if sha256_file(tmp_path) != expected_gz_sha:
                raise RuntimeError("Staging gzipped seed SHA-256 verification failed before atomic swap")
            os.replace(tmp_path, asset_gz_path)
        finally:
            if tmp_path.exists():
                tmp_path.unlink(missing_ok=True)
        if asset_json_path.exists():
            asset_json_path.unlink(missing_ok=True)
        return {
            "status": "materialized",
            "seedRevision": meta_rev,
            "seedVersion": meta_ver,
            "conceptCount": meta_count,
            "gzSha256": actual_gz_sha,
            "jsonSha256": actual_json_sha,
        }

    if verify_only:
        if not asset_json_path.is_file() or asset_json_path.stat().st_size == 0:
            raise RuntimeError(
                f"Expected materialized seed asset to exist in --verify-only mode: {asset_json_path}"
            )
        actual_asset_sha = sha256_file(asset_json_path)
        if actual_asset_sha != expected_json_sha:
            raise RuntimeError(
                f"Materialized seed SHA-256 mismatch for {asset_json_path}: expected {expected_json_sha}, got {actual_asset_sha}"
            )
        try:
            with gzip.open(gz_path, "rb") as gz:
                decompressed_bytes = gz.read()
        except OSError as exc:
            raise RuntimeError(f"Failed to decompress {gz_path}: {exc}") from exc
        if sha256_bytes(decompressed_bytes) != expected_json_sha:
            raise RuntimeError(
                f"Decompressed archive SHA-256 does not match seed_meta.json ({expected_json_sha})"
            )
        if decompressed_bytes != asset_json_path.read_bytes():
            raise RuntimeError(f"Decompressed archive bytes do not match {asset_json_path}")
        return {
            "status": "verified",
            "seedRevision": meta_rev,
            "seedVersion": meta_ver,
            "conceptCount": meta_count,
            "gzSha256": actual_gz_sha,
            "jsonSha256": actual_asset_sha,
        }

    # Fast path if already materialized with matching SHA-256
    if asset_json_path.is_file() and asset_json_path.stat().st_size > 0:
        if sha256_file(asset_json_path) == expected_json_sha:
            return {
                "status": "up-to-date",
                "seedRevision": meta_rev,
                "seedVersion": meta_ver,
                "conceptCount": meta_count,
                "gzSha256": actual_gz_sha,
                "jsonSha256": expected_json_sha,
            }

    try:
        with gzip.open(gz_path, "rb") as gz:
            decompressed_bytes = gz.read()
    except OSError as exc:
        raise RuntimeError(f"Failed to decompress {gz_path}: {exc}") from exc

    actual_json_sha = sha256_bytes(decompressed_bytes)
    if actual_json_sha != expected_json_sha:
        raise RuntimeError(
            f"Decompressed seed SHA-256 mismatch: expected {expected_json_sha}, got {actual_json_sha}"
        )

    try:
        parsed_seed = json.loads(decompressed_bytes.decode("utf-8"))
        concepts = parsed_seed.get("data", {}).get("concepts", [])
        if not isinstance(concepts, list) or len(concepts) != meta_count:
            raise RuntimeError(
                f"Decompressed seed concept count mismatch: expected {meta_count}, got {len(concepts) if isinstance(concepts, list) else 'invalid'}"
            )
    except (UnicodeDecodeError, json.JSONDecodeError) as exc:
        raise RuntimeError(f"Decompressed seed is not valid UTF-8 JSON: {exc}") from exc

    asset_json_path.parent.mkdir(parents=True, exist_ok=True)
    fd, tmp_name = tempfile.mkstemp(
        prefix=".vocabulary_seed_",
        suffix=".tmp",
        dir=str(asset_json_path.parent),
    )
    tmp_path = Path(tmp_name)
    try:
        with os.fdopen(fd, "wb") as out_fh:
            out_fh.write(decompressed_bytes)
        if sha256_file(tmp_path) != expected_json_sha:
            raise RuntimeError("Staging seed file SHA-256 verification failed before atomic swap")
        os.replace(tmp_path, asset_json_path)
    finally:
        if tmp_path.exists():
            tmp_path.unlink(missing_ok=True)

    return {
        "status": "materialized",
        "seedRevision": meta_rev,
        "seedVersion": meta_ver,
        "conceptCount": meta_count,
        "gzSha256": actual_gz_sha,
        "jsonSha256": actual_json_sha,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        description="Verify and materialize offline Android vocabulary seed from gzipped archive."
    )
    parser.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parent.parent),
        help="Repository root directory",
    )
    parser.add_argument(
        "--verify-only",
        action="store_true",
        help="Require materialized seed JSON to already exist and pass full SHA-256 + byte equality verification.",
    )
    args = parser.parse_args(argv)

    repo_root = Path(args.root).resolve()
    try:
        result = verify_and_materialize_seed(repo_root, verify_only=args.verify_only)
    except RuntimeError as exc:
        print(f"ERROR: {exc}", file=sys.stderr)
        return 1

    print(
        f"Offline seed {result['status']}: rev={result['seedRevision']} "
        f"({result['seedVersion']}), concepts={result['conceptCount']}, "
        f"sha256={result['jsonSha256'][:12]}..."
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

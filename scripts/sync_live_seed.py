#!/usr/bin/env python3
"""
Fetches the latest published global vocabulary database directly from the live Yadin server
(https://yadin.manico.es/yadin/api/v1) and materializes the Android seed artifacts for build/testing
without keeping stale static database blobs in Git.
"""

from __future__ import annotations

import argparse
import datetime
import gzip
import hashlib
import http.client
import json
import os
import random
import re
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
import uuid
from pathlib import Path
from typing import Any

DEFAULT_API_BASE = "https://yadin.manico.es/yadin/api/v1"
YADIN_UUID_NAMESPACE = uuid.UUID("7f3b8c10-5b2e-4f9a-9c71-82b1d4e60901")


def clean_seed_field(text: str) -> str:
    """Normalize individual fields only, preserving interior punctuation and identities."""
    original = text.strip()
    if re.match(r'^(?:https?://|/\S+/\S+)', original, re.I):
        return original
    clean = re.sub(r'^(?:[•-]\s+|[/*]+\s*|_{2,}\s*)+', '', original)
    clean = re.sub(r'[/\s*]+$|_{2,}$', '', clean).strip()
    return clean if any(c.isalpha() for c in clean) else original


def fetch_json(url: str, retries: int = 8, timeout: int = 45) -> Any:
    last_err: Exception | None = None
    for attempt in range(1, retries + 1):
        req = urllib.request.Request(
            url,
            headers={
                "Accept": "application/json",
                "Cache-Control": "no-cache",
                "Connection": "close",
                "User-Agent": "Yadin-Live-Seed-Sync/1.0",
            },
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as resp:
                raw = resp.read().decode("utf-8")
                return json.loads(raw)
        except (
            urllib.error.HTTPError,
            urllib.error.URLError,
            http.client.HTTPException,
            OSError,
            json.JSONDecodeError,
            UnicodeDecodeError,
        ) as err:
            if isinstance(err, urllib.error.HTTPError) and err.code < 500 and err.code not in (404, 408, 429):
                raise
            # Production may briefly return 404 during a simultaneous deployment.
            if isinstance(err, urllib.error.HTTPError) and err.code == 404 and attempt >= 4:
                raise
            last_err = err
            if attempt < retries:
                delay = min(2.0 * (1.5 ** (attempt - 1)), 20.0) + random.uniform(0.1, 0.7)
                print(
                    f"Warning: transient fetch error on attempt {attempt}/{retries} for {url} "
                    f"({type(err).__name__}: {err}); retrying in {delay:.1f}s ...",
                    file=sys.stderr,
                )
                time.sleep(delay)
    raise RuntimeError(f"Failed to fetch {url}: {last_err}")


def fetch_paginated(
    endpoint_url: str,
    initial_limit: int,
    min_limit: int = 100,
    page_delay_s: float = 0.05,
) -> list[dict[str, Any]]:
    collected: list[dict[str, Any]] = []
    cursor = "0"
    current_limit = initial_limit
    while True:
        qs = urllib.parse.urlencode({"cursor": cursor, "limit": current_limit})
        page_url = f"{endpoint_url}?{qs}"
        try:
            page = fetch_json(page_url)
        except RuntimeError:
            if current_limit <= min_limit:
                raise
            next_limit = max(min_limit, current_limit // 2)
            print(
                f"Warning: reducing page limit from {current_limit} to {next_limit} for {endpoint_url} at cursor={cursor} ...",
                file=sys.stderr,
            )
            current_limit = next_limit
            continue

        items = page.get("items") or []
        collected.extend(items)
        if not page.get("hasMore") or not page.get("nextCursor"):
            break
        cursor = str(page["nextCursor"])
        if page_delay_s > 0:
            time.sleep(page_delay_s)
    return collected


def iso_to_epoch_ms(iso_str: str | None, fallback_ms: int) -> int:
    if not iso_str or not isinstance(iso_str, str):
        return fallback_ms
    try:
        cleaned = iso_str.strip()
        if cleaned.endswith("Z"):
            cleaned = cleaned[:-1] + "+00:00"
        dt = datetime.datetime.fromisoformat(cleaned)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=datetime.timezone.utc)
        return int(dt.timestamp() * 1000)
    except Exception:
        return fallback_ms


def deterministic_uuid(key: str) -> str:
    return str(uuid.uuid5(YADIN_UUID_NAMESPACE, key))


def main() -> int:
    parser = argparse.ArgumentParser(description="Build fresh Android vocabulary seed from live Yadin server.")
    parser.add_argument(
        "--api-base",
        default=os.environ.get("YADIN_API_BASE_URL", DEFAULT_API_BASE).rstrip("/"),
        help="Yadin API v1 base URL",
    )
    parser.add_argument(
        "--root",
        default=str(Path(__file__).resolve().parent.parent),
        help="Repository root directory",
    )
    parser.add_argument(
        "--skip-gz",
        action="store_true",
        help="Skip generating android-reference/seed/vocabulary_seed.json.gz and seed_manifest.json",
    )
    args = parser.parse_args()

    api_base = args.api_base.rstrip("/")
    repo_root = Path(args.root).resolve()
    asset_seed_dir = repo_root / "android-reference" / "app" / "src" / "main" / "assets" / "seed"
    pkg_seed_dir = repo_root / "android-reference" / "seed"

    print(f"Fetching live manifest from {api_base}/vocabulary/manifest ...")
    manifest = fetch_json(f"{api_base}/vocabulary/manifest")
    seed_revision = int(manifest.get("seedRevision") or manifest.get("revisionNumber") or 0)
    if seed_revision <= 0:
        raise RuntimeError(f"Server returned invalid vocabulary revision: {manifest}")

    seed_version = str(manifest.get("seedVersion") or f"rev_{seed_revision}").strip() or f"rev_{seed_revision}"
    published_at = str(manifest.get("publishedAt") or datetime.datetime.now(datetime.timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ"))
    changelog_fa = (manifest.get("changelogFa") or f"همگام‌سازی خودکار بانک واژگان از سرور یادین (بازبینی {seed_revision}).").strip()
    changelog_en = (manifest.get("changelogEn") or f"Live vocabulary database synced from Yadin server (revision {seed_revision}).").strip()

    print(f"Fetching categories from {api_base}/vocabulary/categories ...")
    cats_resp = fetch_json(f"{api_base}/vocabulary/categories")
    raw_categories = cats_resp.get("items") or []
    categories = [
        {
            "id": str(cat["id"]).strip().lower(),
            "name": str(cat["name"]).strip(),
            "sortOrder": int(cat.get("sortOrder", idx)),
            "isDefault": bool(cat.get("isDefault", False)),
        }
        for idx, cat in enumerate(raw_categories)
        if cat.get("id") and cat.get("name")
    ]

    print(f"Fetching full snapshot from {api_base}/vocabulary/snapshot ...")
    raw_concepts = fetch_paginated(f"{api_base}/vocabulary/snapshot", initial_limit=500)

    print(f"Fetched {len(raw_concepts)} concepts. Fetching global relations ...")
    raw_relations = fetch_paginated(f"{api_base}/vocabulary/relations", initial_limit=500)

    now_ms = int(time.time() * 1000)
    concepts: list[dict[str, Any]] = []
    contents: list[dict[str, Any]] = []
    difficulty_states: list[dict[str, Any]] = []
    concept_categories: list[dict[str, str]] = []
    seen_cc: set[tuple[str, str]] = set()
    valid_concept_ids: set[str] = set()

    for c in raw_concepts:
        cid = str(c.get("id") or "").strip().lower()
        if not cid or cid in valid_concept_ids:
            continue
        valid_concept_ids.add(cid)

        primary_cat = c.get("categoryId")
        if isinstance(primary_cat, str) and primary_cat.strip():
            primary_cat = primary_cat.strip().lower()
        else:
            primary_cat = None

        created_ms = c.get("clientCreatedAt")
        if not isinstance(created_ms, int):
            created_ms = iso_to_epoch_ms(c.get("createdAt"), now_ms)
        updated_ms = c.get("clientUpdatedAt")
        if not isinstance(updated_ms, int):
            updated_ms = iso_to_epoch_ms(c.get("updatedAt"), created_ms)

        raw_stage = c.get("priorityStage")
        priority_stage: int | None = None
        if isinstance(raw_stage, int) and not isinstance(raw_stage, bool) and 1 <= raw_stage <= 20:
            priority_stage = raw_stage

        concepts.append(
            {
                "id": cid,
                "categoryId": primary_cat,
                "entryType": str(c.get("entryType") or "WORD").upper(),
                "grammarRole": c.get("grammarRole"),
                "isNegative": bool(c.get("isNegative", False)),
                "priorityStage": priority_stage,
                "active": bool(c.get("active", True)),
                "createdAt": int(created_ms),
                "updatedAt": int(updated_ms),
            }
        )

        # Ordered contents matching VocabularyAuditServiceTest key sequence
        raw_contents = sorted(
            c.get("contents") or [],
            key=lambda row: (str(row.get("languageCode") or ""), int(row.get("translationIndex") or 0)),
        )
        for idx, ct in enumerate(raw_contents):
            ct_id = str(ct.get("id") or deterministic_uuid(f"content:{cid}:{idx}")).strip().lower()
            lang = str(ct.get("languageCode") or "es").strip().lower()
            text = str(ct.get("text") or "")
            canonical = str(ct.get("canonicalKey") or "").strip() or text.strip().lower()
            if lang in ("es", "fa"):
                cleaned = clean_seed_field(text)
                if cleaned != text:
                    canonical = cleaned.lower()
                    text = cleaned
            note = ct.get("note")
            if isinstance(note, str):
                note = note.strip() or None
            else:
                note = None
            trans_idx = int(ct.get("translationIndex") or 0)
            contents.append(
                {
                    "id": ct_id,
                    "conceptId": cid,
                    "languageCode": lang,
                    "text": text,
                    "canonicalKey": canonical,
                    "note": note,
                    "translationIndex": trans_idx,
                }
            )

        # Symmetric initial difficulty states
        diff = str(c.get("defaultDifficulty") or "EASY").strip().upper()
        if diff not in {"EASY", "MEDIUM", "HARD", "VERY_HARD"}:
            diff = "EASY"
        for direction in ("NORMAL", "REVERSE"):
            difficulty_states.append(
                {
                    "id": deterministic_uuid(f"diff:{cid}:{direction}"),
                    "conceptId": cid,
                    "direction": direction,
                    "current": diff,
                    "consecutiveCorrect": 0,
                    "consecutiveWrong": 0,
                    "hasReachedVeryHard": diff == "VERY_HARD",
                }
            )

        # Category joins
        cat_ids = list(c.get("categoryIds") or [])
        if primary_cat and primary_cat not in cat_ids:
            cat_ids.insert(0, primary_cat)
        for cat_id in cat_ids:
            if not isinstance(cat_id, str) or not cat_id.strip():
                continue
            norm_cat = cat_id.strip().lower()
            pair = (cid, norm_cat)
            if pair not in seen_cc:
                seen_cc.add(pair)
                concept_categories.append({"conceptId": cid, "categoryId": norm_cat})

    relations: list[dict[str, Any]] = []
    seen_rel_edges: set[tuple[str, str, str]] = set()
    for rel in raw_relations:
        rid = str(rel.get("id") or "").strip().lower()
        src = str(rel.get("sourceConceptId") or "").strip().lower()
        tgt = str(rel.get("targetConceptId") or "").strip().lower()
        rtype = str(rel.get("relationType") or "").strip().upper()
        if not rid or not src or not tgt or src == tgt:
            continue
        if src not in valid_concept_ids or tgt not in valid_concept_ids:
            continue
        edge = (src, tgt, rtype)
        if edge in seen_rel_edges:
            continue
        seen_rel_edges.add(edge)
        relations.append(
            {
                "id": rid,
                "sourceConceptId": src,
                "targetConceptId": tgt,
                "relationType": rtype,
                "isBidirectional": bool(rel.get("isBidirectional", False)),
                "confidence": float(rel.get("confidence", 1.0)),
                "source": str(rel.get("source") or "SEED"),
                "note": rel.get("note"),
            }
        )

    seed_payload = {
        "metadata": {
            "schemaVersion": 1,
            "seedRevision": seed_revision,
            "seedVersion": seed_version,
            "conceptCount": len(concepts),
            "relationCount": len(relations),
            "publishedAt": published_at,
            "sourceApi": api_base,
        },
        "data": {
            "categories": categories,
            "concepts": concepts,
            "contents": contents,
            "difficultyStates": difficulty_states,
            "conceptCategories": concept_categories,
            "relations": relations,
            "obsoleteConceptIds": [],
        },
    }

    asset_seed_dir.mkdir(parents=True, exist_ok=True)
    asset_json_path = asset_seed_dir / "vocabulary_seed.json"
    asset_meta_path = asset_seed_dir / "seed_meta.json"

    json_bytes = (json.dumps(seed_payload, ensure_ascii=False, indent=2) + "\n").encode("utf-8")
    asset_json_path.write_bytes(json_bytes)
    asset_sha = hashlib.sha256(json_bytes).hexdigest()

    meta_payload = {
        "schemaVersion": 1,
        "seedRevision": seed_revision,
        "seedVersion": seed_version,
        "conceptCount": len(concepts),
        "relationCount": len(relations),
        "updatedAt": published_at[:10],
        "sha256": asset_sha,
    }
    asset_meta_path.write_text(json.dumps(meta_payload, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    if not args.skip_gz:
        pkg_seed_dir.mkdir(parents=True, exist_ok=True)
        gz_path = pkg_seed_dir / "vocabulary_seed.json.gz"
        manifest_path = pkg_seed_dir / "seed_manifest.json"
        with gzip.GzipFile(filename=gz_path, mode="wb", compresslevel=6, mtime=0) as gz:
            gz.write(json_bytes)
        gz_bytes = gz_path.read_bytes()
        gz_sha = hashlib.sha256(gz_bytes).hexdigest()
        pkg_manifest = {
            "schemaVersion": 1,
            "seedRevision": seed_revision,
            "seedVersion": seed_version,
            "conceptCount": len(concepts),
            "updatedAt": published_at[:10],
            "sizeBytes": len(gz_bytes),
            "sha256": gz_sha,
            "compressed": True,
            "downloadUrl": f"{api_base}/vocabulary/snapshot",
            "changelogFa": changelog_fa,
            "changelogEn": changelog_en,
            "relationCount": len(relations),
        }
        manifest_path.write_text(json.dumps(pkg_manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")

    print(
        f"Synced live vocabulary rev={seed_revision} ({seed_version}): "
        f"{len(concepts)} concepts, {len(contents)} contents, {len(relations)} relations."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

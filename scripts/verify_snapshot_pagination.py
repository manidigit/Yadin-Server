#!/usr/bin/env python3
"""
End-to-end paginated catalog verifier for /api/v1/vocabulary/snapshot (and optional /relations).

Reads /api/v1/vocabulary/manifest first, then pages from cursor=0 until hasMore=false.
Verifies:
  - HTTP 200 and valid JSON on every page
  - Strict monotonic cursor advancement (prevents infinite loops)
  - Zero duplicate concept public IDs
  - categories array present on cursor=0
  - Content completeness counts (es / fa / relations / priorityStage)
  - Exact reconciliation against manifest.conceptCount (fails non-zero if mismatched or incomplete)
  - Optional binary-narrowing hint when a page fails with HTTP 500
"""

from __future__ import annotations

import argparse
import json
import sys
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any


def _http_get_json(url: str, timeout: int = 30) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "YadinSnapshotVerifier/1.0"})
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8", errors="replace")
            return resp.status, json.loads(raw)
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="replace")
        try:
            payload = json.loads(body)
        except json.JSONDecodeError:
            payload = {"rawBody": body[:400]}
        return exc.code, payload


def verify_snapshot_pagination(
    base_url: str,
    *,
    limit: int = 200,
    max_pages: int = 500,
    check_relations: bool = True,
    timeout: int = 30,
) -> dict[str, Any]:
    api_base = base_url.rstrip("/")
    manifest_url = f"{api_base}/api/v1/vocabulary/manifest"
    m_status, manifest = _http_get_json(manifest_url, timeout=timeout)
    if m_status != 200:
        return {
            "ok": False,
            "stage": "manifest",
            "status": m_status,
            "error": manifest,
        }

    expected_concepts = int(manifest.get("conceptCount") or 0)
    expected_rev = int(manifest.get("revisionNumber") or 0)
    expected_relations = manifest.get("relationsCount")

    cursor = 0
    seen_ids: set[str] = set()
    duplicates = 0
    pages = 0
    total_items = 0
    categories_present_on_first = False
    es_contents_count = 0
    fa_contents_count = 0
    missing_fa_concepts: list[str] = []
    missing_es_concepts: list[str] = []
    concepts_with_relations = 0
    concepts_with_priority_stage = 0
    revisions_seen: set[int] = set()
    t0 = time.monotonic()

    while True:
        pages += 1
        if pages > max_pages:
            return {
                "ok": False,
                "stage": "snapshot_max_pages_exceeded",
                "cursor": cursor,
                "pages": pages,
                "totalItems": total_items,
            }

        qs = urllib.parse.urlencode({"cursor": cursor, "limit": limit})
        url = f"{api_base}/api/v1/vocabulary/snapshot?{qs}"
        status, payload = _http_get_json(url, timeout=timeout)
        if status != 200:
            err = payload.get("error") if isinstance(payload, dict) else None
            return {
                "ok": False,
                "stage": "snapshot_page_failed",
                "status": status,
                "failingCursor": cursor,
                "limit": limit,
                "pagesCompleted": pages - 1,
                "itemsCollectedBeforeFailure": total_items,
                "correlationId": err.get("correlationId") if isinstance(err, dict) else None,
                "hint": f"Open Admin Panel -> Snapshot Diagnostics or POST /api/v1/admin/diagnostics/snapshot/probe with cursor={cursor}, limit=1",
                "error": payload,
            }

        if cursor == 0:
            cats = payload.get("categories")
            categories_present_on_first = isinstance(cats, list)

        rev = int(payload.get("revisionNumber") or 0)
        revisions_seen.add(rev)

        items = payload.get("items")
        if not isinstance(items, list):
            return {
                "ok": False,
                "stage": "snapshot_invalid_items_type",
                "failingCursor": cursor,
                "status": status,
            }

        for item in items:
            cid = str(item.get("id") or "")
            if not cid or cid in seen_ids:
                duplicates += 1
            else:
                seen_ids.add(cid)

            contents = item.get("contents") or []
            has_es = any((c.get("languageCode") == "es") for c in contents if isinstance(c, dict))
            has_fa = any((c.get("languageCode") == "fa") for c in contents if isinstance(c, dict))
            if has_es:
                es_contents_count += 1
            elif len(missing_es_concepts) < 20:
                missing_es_concepts.append(cid)
            if has_fa:
                fa_contents_count += 1
            elif len(missing_fa_concepts) < 20:
                missing_fa_concepts.append(cid)
            if item.get("relations"):
                concepts_with_relations += 1
            if item.get("priorityStage") is not None:
                concepts_with_priority_stage += 1

        total_items += len(items)
        has_more = bool(payload.get("hasMore"))
        next_cursor = payload.get("nextCursor")

        if not has_more:
            break

        if next_cursor is None or not str(next_cursor).isdigit():
            return {
                "ok": False,
                "stage": "snapshot_invalid_next_cursor",
                "cursor": cursor,
                "nextCursor": next_cursor,
            }

        next_cursor_int = int(next_cursor)
        if next_cursor_int <= cursor:
            return {
                "ok": False,
                "stage": "snapshot_non_monotonic_cursor",
                "cursor": cursor,
                "nextCursor": next_cursor_int,
            }
        cursor = next_cursor_int

    relations_report: dict[str, Any] | None = None
    relations_ok = True
    if check_relations:
        rel_cursor = 0
        rel_total = 0
        rel_pages = 0
        rel_seen: set[str] = set()
        rel_dups = 0
        while True:
            rel_pages += 1
            qs = urllib.parse.urlencode({"cursor": rel_cursor, "limit": 500})
            st, rpayload = _http_get_json(f"{api_base}/api/v1/vocabulary/relations?{qs}", timeout=timeout)
            if st != 200:
                relations_ok = False
                relations_report = {"ok": False, "status": st, "failingCursor": rel_cursor, "error": rpayload}
                break
            ritems = rpayload.get("items") or []
            for ri in ritems:
                rid = str(ri.get("id") or "")
                if not rid or rid in rel_seen:
                    rel_dups += 1
                else:
                    rel_seen.add(rid)
            rel_total += len(ritems)
            if not rpayload.get("hasMore"):
                relations_report = {
                    "ok": rel_dups == 0 and (expected_relations is None or rel_total == int(expected_relations)),
                    "pages": rel_pages,
                    "totalRelations": rel_total,
                    "expectedRelations": expected_relations,
                    "duplicates": rel_dups,
                }
                relations_ok = bool(relations_report["ok"])
                break
            rnext = int(rpayload.get("nextCursor") or 0)
            if rnext <= rel_cursor:
                relations_ok = False
                relations_report = {"ok": False, "stage": "relations_non_monotonic_cursor", "cursor": rel_cursor}
                break
            rel_cursor = rnext

    elapsed = round(time.monotonic() - t0, 2)
    count_matches = total_items == expected_concepts
    rev_consistent = len(revisions_seen) == 1 and expected_rev in revisions_seen
    ok = count_matches and duplicates == 0 and categories_present_on_first and rev_consistent and relations_ok

    return {
        "ok": ok,
        "elapsedSeconds": elapsed,
        "manifest": {
            "revisionNumber": expected_rev,
            "conceptCount": expected_concepts,
            "persianConceptCount": manifest.get("persianConceptCount"),
            "translationCount": manifest.get("translationCount"),
            "relationsCount": expected_relations,
            "catalogModelVersion": manifest.get("catalogModelVersion"),
        },
        "snapshot": {
            "pages": pages,
            "totalItems": total_items,
            "uniqueConceptIds": len(seen_ids),
            "duplicates": duplicates,
            "countMatchesManifest": count_matches,
            "revisionConsistent": rev_consistent,
            "revisionsSeen": sorted(revisions_seen),
            "categoriesPresentOnFirstPage": categories_present_on_first,
            "conceptsWithEsContents": es_contents_count,
            "conceptsWithFaContents": fa_contents_count,
            "conceptsWithRelations": concepts_with_relations,
            "conceptsWithPriorityStage": concepts_with_priority_stage,
            "sampleMissingEsIds": missing_es_concepts,
            "sampleMissingFaIds": missing_fa_concepts,
        },
        "relations": relations_report,
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Verify complete paginated /api/v1/vocabulary/snapshot retrieval.")
    parser.add_argument("--base-url", required=True, help="API base URL, e.g. https://yadin.manico.es/yadin")
    parser.add_argument("--limit", type=int, default=200, help="Page size (1..500, default 200)")
    parser.add_argument("--skip-relations", action="store_true", help="Skip /vocabulary/relations pagination check")
    parser.add_argument("--timeout", type=int, default=30, help="Per-request HTTP timeout in seconds")
    args = parser.parse_args(argv)

    limit = max(1, min(500, args.limit))
    report = verify_snapshot_pagination(
        args.base_url,
        limit=limit,
        check_relations=not args.skip_relations,
        timeout=args.timeout,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())

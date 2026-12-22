#!/usr/bin/env python3
"""
End-to-end paginated catalog verifier for /api/v1/vocabulary/snapshot and /relations.

Reads /api/v1/vocabulary/manifest first, then pages from cursor=0 until hasMore=false.
Verifies:
  - Bounded retry (max 3) with exponential backoff + jitter for transient read-only errors ONLY
    (HTTP 429/500/502/503/504, URLError, TimeoutError, JSONDecodeError). Never retries 400/401/403/404/405/409/422.
  - Strict monotonic cursor advancement (never advances cursor before fetch + validation succeed)
  - Zero duplicate concept public IDs
  - Revision consistency across ALL snapshot AND /vocabulary/relations pages matching manifest.revisionNumber
  - categories array present on cursor=0
  - Content completeness counts (es / fa / faContentRowsTotal vs manifest.translationCount / priorityStage)
  - Relation contract verification:
      * Snapshot unique relation IDs == manifest.relationsCount
      * Both sourceConceptId and targetConceptId exist in received snapshot concepts
      * Bidirectional completeness (isBidirectional=true appears on both distinct endpoints; directed on source only)
      * Internal-vs-public ID drift detection (attached concept ID must match sourceConceptId, or targetConceptId when bidirectional — catches drift even when wrong UUID exists in snapshot!)
      * 8-char UUID prefix candidate hints for missing endpoint UUIDs
      * Per-concept duplicate relation ID count == 0
      * Exact set AND endpoint-tuple equality between Snapshot relations and /vocabulary/relations
  - Note: For full DB-side numeric-vs-public ID comparison (including translations & other dual-ID tables),
    call the authenticated admin endpoint GET /api/v1/admin/diagnostics/snapshot/dual-id-audit.
"""

from __future__ import annotations

import argparse
import json
import random
import time
import urllib.error
import urllib.parse
import urllib.request
from typing import Any, Callable

TRANSIENT_HTTP_STATUSES = frozenset({429, 500, 502, 503, 504})
PERMANENT_HTTP_STATUSES = frozenset({400, 401, 403, 404, 405, 409, 422})


def is_transient_status(status: int) -> bool:
    if status in PERMANENT_HTTP_STATUSES:
        return False
    return status in TRANSIENT_HTTP_STATUSES


def _http_get_json_once(url: str, timeout: int = 30) -> tuple[int, dict[str, Any]]:
    req = urllib.request.Request(
        url,
        headers={"Accept": "application/json", "User-Agent": "YadinSnapshotVerifier/2.0"},
    )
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


def _fetch_json_with_retry(
    url: str,
    *,
    timeout: int = 30,
    max_retries: int = 3,
    base_delay_sec: float = 0.25,
    jitter_ratio: float = 0.25,
    retried_requests: list[dict[str, Any]],
    getter: Callable[[str, int], tuple[int, dict[str, Any]]] = _http_get_json_once,
    sleep_fn: Callable[[float], None] = time.sleep,
    rand_fn: Callable[[], float] = random.random,
) -> tuple[int, dict[str, Any]]:
    safe_max = max(0, min(3, int(max_retries)))
    attempt = 0
    while True:
        try:
            status, payload = getter(url, timeout)
            if status == 200:
                return status, payload
            if attempt >= safe_max or not is_transient_status(status):
                return status, payload
            reason = f"http_{status}"
        except (urllib.error.URLError, TimeoutError, json.JSONDecodeError) as exc:
            if attempt >= safe_max:
                return 0, {"error": {"code": type(exc).__name__, "message": str(exc)[:260]}}
            reason = type(exc).__name__

        exp_delay = base_delay_sec * (2 ** attempt)
        jitter = exp_delay * jitter_ratio * (rand_fn() * 2.0 - 1.0)
        delay_sec = max(0.01, round(exp_delay + jitter, 4))
        attempt += 1
        retried_requests.append({
            "url": url,
            "attempt": attempt,
            "reason": reason,
            "delaySeconds": delay_sec,
        })
        sleep_fn(delay_sec)


def verify_snapshot_pagination(
    base_url: str,
    *,
    limit: int = 200,
    max_pages: int = 500,
    check_relations: bool = True,
    timeout: int = 30,
    max_retries: int = 3,
    base_delay_sec: float = 0.25,
    getter: Callable[[str, int], tuple[int, dict[str, Any]]] = _http_get_json_once,
    sleep_fn: Callable[[float], None] = time.sleep,
    rand_fn: Callable[[], float] = random.random,
) -> dict[str, Any]:
    api_base = base_url.rstrip("/")
    retried_requests: list[dict[str, Any]] = []

    def fetch(url: str) -> tuple[int, dict[str, Any]]:
        return _fetch_json_with_retry(
            url,
            timeout=timeout,
            max_retries=max_retries,
            base_delay_sec=base_delay_sec,
            retried_requests=retried_requests,
            getter=getter,
            sleep_fn=sleep_fn,
            rand_fn=rand_fn,
        )

    manifest_url = f"{api_base}/api/v1/vocabulary/manifest"
    m_status, manifest = fetch(manifest_url)
    if m_status != 200:
        return {
            "ok": False,
            "stage": "manifest",
            "status": m_status,
            "retriedRequestsCount": len(retried_requests),
            "retriedRequests": retried_requests,
            "error": manifest,
        }

    expected_concepts = int(manifest.get("conceptCount") or 0)
    expected_rev = int(manifest.get("revisionNumber") or 0)
    expected_relations = manifest.get("relationsCount")
    expected_translations = manifest.get("translationCount")

    cursor = 0
    seen_ids: set[str] = set()
    duplicates = 0
    pages = 0
    total_items = 0
    categories_present_on_first = False
    es_contents_count = 0
    fa_contents_count = 0
    fa_content_rows_total = 0
    missing_fa_concepts: list[str] = []
    missing_es_concepts: list[str] = []
    concepts_with_relations = 0
    concepts_with_priority_stage = 0
    revisions_seen: set[int] = set()

    # Relation integrity accumulators
    snapshot_relations_by_id: dict[str, dict[str, Any]] = {}
    relation_attached_concepts: dict[str, set[str]] = {}
    per_concept_duplicate_relations = 0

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
                "retriedRequestsCount": len(retried_requests),
                "retriedRequests": retried_requests,
            }

        qs = urllib.parse.urlencode({"cursor": cursor, "limit": limit})
        url = f"{api_base}/api/v1/vocabulary/snapshot?{qs}"
        status, payload = fetch(url)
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
                "retriedRequestsCount": len(retried_requests),
                "retriedRequests": retried_requests,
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
                "retriedRequestsCount": len(retried_requests),
                "retriedRequests": retried_requests,
            }

        for item in items:
            cid = str(item.get("id") or "")
            if not cid or cid in seen_ids:
                duplicates += 1
            else:
                seen_ids.add(cid)

            contents = item.get("contents") or []
            has_es = False
            has_fa = False
            for c in contents:
                if not isinstance(c, dict):
                    continue
                lang = c.get("languageCode")
                if lang == "es":
                    has_es = True
                elif lang == "fa":
                    has_fa = True
                    fa_content_rows_total += 1
            if has_es:
                es_contents_count += 1
            elif len(missing_es_concepts) < 20:
                missing_es_concepts.append(cid)
            if has_fa:
                fa_contents_count += 1
            elif len(missing_fa_concepts) < 20:
                missing_fa_concepts.append(cid)

            rels = item.get("relations") or []
            if rels:
                concepts_with_relations += 1
                seen_on_concept: set[str] = set()
                for rel in rels:
                    if not isinstance(rel, dict):
                        continue
                    rid = str(rel.get("id") or "")
                    if not rid:
                        continue
                    if rid in seen_on_concept:
                        per_concept_duplicate_relations += 1
                    else:
                        seen_on_concept.add(rid)
                    if rid not in snapshot_relations_by_id:
                        snapshot_relations_by_id[rid] = rel
                    if cid:
                        relation_attached_concepts.setdefault(rid, set()).add(cid)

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
                "retriedRequestsCount": len(retried_requests),
                "retriedRequests": retried_requests,
            }

        next_cursor_int = int(next_cursor)
        if next_cursor_int <= cursor:
            return {
                "ok": False,
                "stage": "snapshot_non_monotonic_cursor",
                "cursor": cursor,
                "nextCursor": next_cursor_int,
                "retriedRequestsCount": len(retried_requests),
                "retriedRequests": retried_requests,
            }
        cursor = next_cursor_int

    # Index seen concept UUIDs by 8-char prefix to flag prefix-reconstructed wrong UUIDs (e.g. migration 017 bug)
    seen_by_prefix: dict[str, list[str]] = {}
    for cid_seen in seen_ids:
        if len(cid_seen) >= 8:
            seen_by_prefix.setdefault(cid_seen[:8].lower(), []).append(cid_seen)

    # Validate snapshot relation endpoints, internal-vs-public ID attachment symmetry, and prefix hints
    missing_concept_ids: set[str] = set()
    invalid_endpoint_relation_count = 0
    sample_invalid_endpoint_relations: list[dict[str, Any]] = []
    bidirectional_mismatches: list[dict[str, Any]] = []
    internal_vs_public_suspects: list[dict[str, Any]] = []
    prefix_match_candidates: dict[str, list[str]] = {}

    for rid, rel in snapshot_relations_by_id.items():
        src = str(rel.get("sourceConceptId") or "")
        tgt = str(rel.get("targetConceptId") or "")
        is_bi = bool(rel.get("isBidirectional"))
        attached = relation_attached_concepts.get(rid, set())
        expected_attached = {src, tgt} if (is_bi and src != tgt) else {src}

        # Check attachment mismatch even when endpoints are missing: if attached concept ID is
        # outside {src, tgt} (or != src for directed), numeric FK and stored public_id have diverged!
        unexpected_attached = attached - expected_attached
        if unexpected_attached:
            if len(internal_vs_public_suspects) < 50:
                internal_vs_public_suspects.append({
                    "id": rid,
                    "relationType": rel.get("relationType"),
                    "isBidirectional": is_bi,
                    "sourceConceptId": src,
                    "targetConceptId": tgt,
                    "attachedConcepts": sorted(attached),
                    "unexpectedAttachedConcepts": sorted(unexpected_attached),
                })

        src_missing = not src or src not in seen_ids
        tgt_missing = not tgt or tgt not in seen_ids
        if src_missing or tgt_missing:
            invalid_endpoint_relation_count += 1
            if src_missing and src:
                missing_concept_ids.add(src)
                cands = seen_by_prefix.get(src[:8].lower()) if len(src) >= 8 else None
                if cands:
                    prefix_match_candidates[src] = sorted(cands)
            if tgt_missing and tgt:
                missing_concept_ids.add(tgt)
                cands = seen_by_prefix.get(tgt[:8].lower()) if len(tgt) >= 8 else None
                if cands:
                    prefix_match_candidates[tgt] = sorted(cands)
            if len(sample_invalid_endpoint_relations) < 50:
                sample_invalid_endpoint_relations.append({
                    "id": rid,
                    "relationType": rel.get("relationType"),
                    "isBidirectional": is_bi,
                    "sourceConceptId": src,
                    "targetConceptId": tgt,
                    "srcMissing": src_missing,
                    "tgtMissing": tgt_missing,
                    "attachedConcepts": sorted(attached),
                    "unexpectedAttachedConcepts": sorted(unexpected_attached),
                    "srcPrefixCandidates": seen_by_prefix.get(src[:8].lower(), []) if (src_missing and len(src) >= 8) else [],
                    "tgtPrefixCandidates": seen_by_prefix.get(tgt[:8].lower(), []) if (tgt_missing and len(tgt) >= 8) else [],
                })
            continue

        if attached != expected_attached:
            if len(bidirectional_mismatches) < 50:
                bidirectional_mismatches.append({
                    "id": rid,
                    "isBidirectional": is_bi,
                    "expectedConcepts": sorted(expected_attached),
                    "actualConcepts": sorted(attached),
                })

    snapshot_rel_ids = set(snapshot_relations_by_id.keys())
    snapshot_rel_matches_manifest = (
        expected_relations is None or len(snapshot_rel_ids) == int(expected_relations)
    )

    relations_report: dict[str, Any] | None = None
    relations_ok = True
    relations_revisions_seen: set[int] = set()
    endpoint_rel_ids: set[str] = set()
    if check_relations:
        rel_cursor = 0
        rel_total = 0
        rel_pages = 0
        rel_dups = 0
        endpoint_tuple_mismatches: list[dict[str, Any]] = []
        while True:
            rel_pages += 1
            qs = urllib.parse.urlencode({"cursor": rel_cursor, "limit": 500})
            st, rpayload = fetch(f"{api_base}/api/v1/vocabulary/relations?{qs}")
            if st != 200:
                relations_ok = False
                relations_report = {"ok": False, "status": st, "failingCursor": rel_cursor, "error": rpayload}
                break
            rrev = rpayload.get("revisionNumber")
            if rrev is not None:
                relations_revisions_seen.add(int(rrev))
            ritems = rpayload.get("items") or []
            for ri in ritems:
                rid = str(ri.get("id") or "")
                if not rid or rid in endpoint_rel_ids:
                    rel_dups += 1
                else:
                    endpoint_rel_ids.add(rid)
                    snap_rel = snapshot_relations_by_id.get(rid)
                    if snap_rel is not None:
                        snap_tuple = (
                            str(snap_rel.get("sourceConceptId") or ""),
                            str(snap_rel.get("targetConceptId") or ""),
                            str(snap_rel.get("relationType") or ""),
                            bool(snap_rel.get("isBidirectional")),
                        )
                        ep_tuple = (
                            str(ri.get("sourceConceptId") or ""),
                            str(ri.get("targetConceptId") or ""),
                            str(ri.get("relationType") or ""),
                            bool(ri.get("isBidirectional")),
                        )
                        if snap_tuple != ep_tuple and len(endpoint_tuple_mismatches) < 50:
                            endpoint_tuple_mismatches.append({
                                "id": rid,
                                "snapshot": {
                                    "sourceConceptId": snap_tuple[0],
                                    "targetConceptId": snap_tuple[1],
                                    "relationType": snap_tuple[2],
                                    "isBidirectional": snap_tuple[3],
                                },
                                "relationsEndpoint": {
                                    "sourceConceptId": ep_tuple[0],
                                    "targetConceptId": ep_tuple[1],
                                    "relationType": ep_tuple[2],
                                    "isBidirectional": ep_tuple[3],
                                },
                            })
            rel_total += len(ritems)
            if not rpayload.get("hasMore"):
                snapshot_only = snapshot_rel_ids - endpoint_rel_ids
                endpoint_only = endpoint_rel_ids - snapshot_rel_ids
                rel_rev_consistent = (
                    not relations_revisions_seen
                    or (len(relations_revisions_seen) == 1 and expected_rev in relations_revisions_seen)
                )
                relations_report = {
                    "ok": (
                        rel_dups == 0
                        and (expected_relations is None or rel_total == int(expected_relations))
                        and len(snapshot_only) == 0
                        and len(endpoint_only) == 0
                        and len(endpoint_tuple_mismatches) == 0
                        and rel_rev_consistent
                    ),
                    "pages": rel_pages,
                    "totalRelations": rel_total,
                    "uniqueEndpointRelationIds": len(endpoint_rel_ids),
                    "expectedRelations": expected_relations,
                    "duplicates": rel_dups,
                    "revisionConsistent": rel_rev_consistent,
                    "revisionsSeen": sorted(relations_revisions_seen),
                    "snapshotOnlyRelationIdsCount": len(snapshot_only),
                    "endpointOnlyRelationIdsCount": len(endpoint_only),
                    "endpointTupleMismatchCount": len(endpoint_tuple_mismatches),
                    "sampleEndpointTupleMismatches": endpoint_tuple_mismatches,
                    "sampleSnapshotOnlyIds": sorted(snapshot_only)[:20],
                    "sampleEndpointOnlyIds": sorted(endpoint_only)[:20],
                }
                relations_ok = bool(relations_report["ok"])
                break
            rnext_raw = rpayload.get("nextCursor")
            if rnext_raw is None or not str(rnext_raw).isdigit():
                relations_ok = False
                relations_report = {"ok": False, "stage": "relations_invalid_next_cursor", "cursor": rel_cursor, "nextCursor": rnext_raw}
                break
            rnext = int(rnext_raw)
            if rnext <= rel_cursor:
                relations_ok = False
                relations_report = {"ok": False, "stage": "relations_non_monotonic_cursor", "cursor": rel_cursor}
                break
            rel_cursor = rnext

    elapsed = round(time.monotonic() - t0, 2)
    count_matches = total_items == expected_concepts
    rev_consistent = len(revisions_seen) == 1 and expected_rev in revisions_seen
    translation_delta = (
        fa_content_rows_total - int(expected_translations)
        if expected_translations is not None
        else None
    )
    relation_integrity_ok = (
        snapshot_rel_matches_manifest
        and invalid_endpoint_relation_count == 0
        and len(bidirectional_mismatches) == 0
        and len(internal_vs_public_suspects) == 0
        and per_concept_duplicate_relations == 0
    )
    ok = (
        count_matches
        and duplicates == 0
        and categories_present_on_first
        and rev_consistent
        and relation_integrity_ok
        and relations_ok
    )

    return {
        "ok": ok,
        "elapsedSeconds": elapsed,
        "retriedRequestsCount": len(retried_requests),
        "retriedRequests": retried_requests,
        "manifest": {
            "revisionNumber": expected_rev,
            "conceptCount": expected_concepts,
            "persianConceptCount": manifest.get("persianConceptCount"),
            "translationCount": expected_translations,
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
            "faContentRowsTotal": fa_content_rows_total,
            "faContentRowsMinusManifestTranslationCount": translation_delta,
            "conceptsWithRelations": concepts_with_relations,
            "conceptsWithPriorityStage": concepts_with_priority_stage,
            "uniqueRelationIds": len(snapshot_rel_ids),
            "relationsMatchManifest": snapshot_rel_matches_manifest,
            "invalidEndpointRelationCount": invalid_endpoint_relation_count,
            "internalVsPublicIdSuspectCount": len(internal_vs_public_suspects),
            "sampleInternalVsPublicIdSuspects": internal_vs_public_suspects,
            "prefixMatchCandidatesCount": len(prefix_match_candidates),
            "prefixMatchCandidates": prefix_match_candidates,
            "missingConceptIdsCount": len(missing_concept_ids),
            "sampleMissingConceptIds": sorted(missing_concept_ids)[:50],
            "sampleInvalidEndpointRelations": sample_invalid_endpoint_relations,
            "bidirectionalMismatchCount": len(bidirectional_mismatches),
            "sampleBidirectionalMismatches": bidirectional_mismatches,
            "perConceptDuplicateRelations": per_concept_duplicate_relations,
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
    parser.add_argument("--max-retries", type=int, default=3, help="Max transient read-only retries (0..3, default 3)")
    args = parser.parse_args(argv)

    limit = max(1, min(500, args.limit))
    report = verify_snapshot_pagination(
        args.base_url,
        limit=limit,
        check_relations=not args.skip_relations,
        timeout=args.timeout,
        max_retries=args.max_retries,
    )
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0 if report.get("ok") else 1


if __name__ == "__main__":
    raise SystemExit(main())

#!/usr/bin/env python3
"""Build YADIN unified bilingual catalog v2 (schemaVersion=2) from baseline seed rev 150.

Reads the existing seed rev 150 package (`android-reference/seed/vocabulary_seed.json.gz`),
preserves ALL authoritative rev 150 data (ES/FA concepts, defaultDifficulty, priorityStage,
faType, es_order, fa_order, notes, 19,533 relations including the corrected EXAMPLE_OF edge,
246 retiredGlobalIds, and all 1,416 faId -> serverFaId aliases), removes the redundant
`contents` and `difficultyStates` arrays, and writes a clean, deterministic gzipped
catalog package (schemaVersion=2, seedRevision=151).

Strictly no personal user data, review history, sync logs, or audit tables are included.
"""
from __future__ import annotations

import argparse
import gzip
import hashlib
import json
import sys
from collections import Counter
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parents[1]
VALID_DIFFS = {"EASY", "MEDIUM", "HARD", "VERY_HARD"}
VALID_ENTRY_TYPES = {"WORD", "PHRASE", "SENTENCE", "IDIOM", "COLLOCATION", "STRUCTURE"}
VALID_RELATION_TYPES = {
    "USED_IN", "INFLECTED_FORM", "SYNONYM", "ANTONYM", "CONTRAST",
    "EXAMPLE_OF", "RELATED_TO", "DERIVED_FROM", "NEGATIVE_FORM",
}
SYMMETRIC_REL_TYPES = {"SYNONYM", "ANTONYM", "CONTRAST", "RELATED_TO"}


def sha256_bytes(data: bytes) -> str:
    return hashlib.sha256(data).hexdigest()


def build_v2_payload(seed_v1: dict[str, Any], target_revision: int = 151, published_at: str = "2027-01-02T15:40:00Z") -> dict[str, Any]:
    src = seed_v1.get("data") or {}
    categories_in = src.get("categories") or []
    concepts_in = src.get("concepts") or []
    contents_in = src.get("contents") or []
    diff_in = src.get("difficultyStates") or []
    cc_in = src.get("conceptCategories") or []
    rels_in = src.get("relations") or []
    retired_in = sorted({str(x).strip() for x in (src.get("retiredGlobalIds") or []) if str(x).strip()})
    obsolete_in = sorted({str(x).strip() for x in (src.get("obsoleteConceptIds") or []) if str(x).strip()})

    # Default difficulty lookup for ES concepts (verified NORMAL == REVERSE for 100% of rev 150)
    es_default_diff: dict[str, str] = {}
    for ds in diff_in:
        cid = str(ds.get("conceptId") or "").strip()
        cur = str(ds.get("current") or ds.get("currentDifficulty") or "MEDIUM").strip().upper()
        if cur not in VALID_DIFFS:
            cur = "MEDIUM"
        direction = str(ds.get("direction") or "NORMAL").strip().upper()
        if cid and (cid not in es_default_diff or direction == "NORMAL"):
            es_default_diff[cid] = cur

    # Separate ES contents (concept text + note) and FA contents (denormalized FA concept + translation link)
    es_text_by_id: dict[str, str] = {}
    es_note_by_id: dict[str, str] = {}
    fa_concepts_by_id: dict[str, dict[str, Any]] = {}
    translations: list[dict[str, Any]] = []
    aliases: dict[str, dict[str, str]] = {}

    for ct in contents_in:
        lang = str(ct.get("languageCode") or "").strip().lower()
        cid = str(ct.get("conceptId") or "").strip()
        text = str(ct.get("text") or "")
        note_raw = ct.get("note")
        note = str(note_raw).strip() if note_raw is not None else ""

        if lang == "es":
            idx = int(ct.get("translationIndex") or 0)
            if cid not in es_text_by_id or idx == 0:
                es_text_by_id[cid] = text
            if note and cid not in es_note_by_id:
                es_note_by_id[cid] = note
        elif lang == "fa":
            local_fa_id = str(ct.get("faId") or "").strip()
            server_fa_id = str(ct.get("serverFaId") or local_fa_id).strip()
            canonical_fa_id = server_fa_id or local_fa_id
            if not canonical_fa_id or not cid:
                continue

            if local_fa_id and server_fa_id and local_fa_id != server_fa_id:
                aliases[local_fa_id] = {
                    "legacyId": local_fa_id,
                    "canonicalId": server_fa_id,
                    "languageCode": "fa",
                    "reason": "seed150_faId_to_serverFaId",
                }

            fa_type = str(ct.get("faType") or "WORD").strip().upper()
            if fa_type not in VALID_ENTRY_TYPES:
                fa_type = "WORD"
            fa_diff = str(ct.get("faDifficulty") or "MEDIUM").strip().upper()
            if fa_diff not in VALID_DIFFS:
                fa_diff = "MEDIUM"
            fa_stage_raw = ct.get("faStage")
            fa_stage = int(fa_stage_raw) if isinstance(fa_stage_raw, int) and 1 <= fa_stage_raw <= 20 else None

            if canonical_fa_id not in fa_concepts_by_id:
                item: dict[str, Any] = {
                    "id": canonical_fa_id,
                    "languageCode": "fa",
                    "text": text,
                    "entryType": fa_type,
                    "defaultDifficulty": fa_diff,
                    "active": True,
                }
                if fa_stage is not None:
                    item["priorityStage"] = fa_stage
                fa_concepts_by_id[canonical_fa_id] = item
            else:
                existing_fa = fa_concepts_by_id[canonical_fa_id]
                if existing_fa["text"] != text:
                    raise RuntimeError(f"Conflicting FA text for {canonical_fa_id}")
                if existing_fa["defaultDifficulty"] != fa_diff:
                    raise RuntimeError(f"Conflicting FA defaultDifficulty for {canonical_fa_id}")

            tr_id = str(ct.get("translationId") or ct.get("id") or "").strip()
            es_order = int(ct.get("translationIndex") or 0)
            fa_order = int(ct.get("faOrder") or 0)
            example_raw = ct.get("example")
            example = str(example_raw).strip() if example_raw is not None else ""

            tr: dict[str, Any] = {
                "id": tr_id,
                "esId": cid,
                "faId": canonical_fa_id,
                "esOrder": es_order,
                "faOrder": fa_order,
            }
            if note:
                tr["note"] = note
            if example:
                tr["example"] = example
            translations.append(tr)

    # Canonical concepts: ES first (sorted by id), then FA (sorted by id)
    concepts_out: list[dict[str, Any]] = []
    es_count = 0
    for c in sorted(concepts_in, key=lambda x: str(x.get("id") or "")):
        cid = str(c.get("id") or "").strip()
        if not cid:
            continue
        etype = str(c.get("entryType") or "WORD").strip().upper()
        if etype not in VALID_ENTRY_TYPES:
            etype = "WORD"
        item = {
            "id": cid,
            "languageCode": "es",
            "text": es_text_by_id.get(cid, ""),
            "entryType": etype,
            "defaultDifficulty": es_default_diff.get(cid, "MEDIUM"),
            "active": bool(c.get("active", True)),
        }
        pstage = c.get("priorityStage")
        if isinstance(pstage, int) and 1 <= pstage <= 20:
            item["priorityStage"] = pstage
        cat_id = c.get("categoryId")
        if cat_id:
            item["categoryId"] = str(cat_id)
        grole = c.get("grammarRole")
        if grole:
            item["grammarRole"] = str(grole)
        if c.get("isNegative"):
            item["isNegative"] = True
        es_note = es_note_by_id.get(cid, "")
        if es_note:
            item["note"] = es_note
        if c.get("createdAt") is not None:
            item["createdAt"] = int(c["createdAt"])
        if c.get("updatedAt") is not None:
            item["updatedAt"] = int(c["updatedAt"])
        concepts_out.append(item)
        es_count += 1

    fa_count = 0
    for fid in sorted(fa_concepts_by_id):
        concepts_out.append(fa_concepts_by_id[fid])
        fa_count += 1

    # Deduplicate/verify translations by (esId, faId)
    seen_pairs: set[tuple[str, str]] = set()
    for tr in translations:
        pair = (tr["esId"], tr["faId"])
        if pair in seen_pairs:
            raise RuntimeError(f"Duplicate translation pair {pair}")
        seen_pairs.add(pair)
    translations.sort(key=lambda x: (x["esId"], x["esOrder"], x["faId"]))

    # Normalize categories
    categories_out = []
    for idx, cat in enumerate(categories_in):
        categories_out.append({
            "id": str(cat["id"]),
            "name": str(cat["name"]),
            "sortOrder": int(cat.get("sortOrder", idx)),
            "isDefault": bool(cat.get("isDefault", False)),
        })

    # Normalize conceptCategories
    cc_out = sorted(
        ({"conceptId": str(x["conceptId"]), "categoryId": str(x["categoryId"])} for x in cc_in),
        key=lambda x: (x["conceptId"], x["categoryId"]),
    )

    # Build alias lookup (legacy faId -> canonical serverFaId)
    alias_map = {k: v["canonicalId"] for k, v in aliases.items()}

    # Validate & sort relations (keep exact rev 150 set including corrected EXAMPLE_OF edge,
    # remapping legacy faId endpoints to canonical serverFaId where applicable)
    rels_out: list[dict[str, Any]] = []
    rel_remapped_count = 0
    for r in rels_in:
        rtype = str(r.get("relationType") or "").strip().upper()
        if rtype not in VALID_RELATION_TYPES:
            raise RuntimeError(f"Unknown relationType: {rtype}")
        raw_src = str(r["sourceConceptId"])
        raw_tgt = str(r["targetConceptId"])
        src_id = alias_map.get(raw_src, raw_src)
        tgt_id = alias_map.get(raw_tgt, raw_tgt)
        if src_id != raw_src or tgt_id != raw_tgt:
            rel_remapped_count += 1
        if src_id == tgt_id:
            raise RuntimeError(f"Self-relation detected on {src_id}")
        rel: dict[str, Any] = {
            "id": str(r["id"]),
            "sourceConceptId": src_id,
            "targetConceptId": tgt_id,
            "relationType": rtype,
            "isBidirectional": bool(r.get("isBidirectional", rtype in SYMMETRIC_REL_TYPES)),
        }
        if r.get("confidence") is not None:
            rel["confidence"] = r["confidence"]
        if r.get("source"):
            rel["source"] = str(r["source"])
        if r.get("note"):
            rel["note"] = str(r["note"])
        rels_out.append(rel)
    rels_out.sort(key=lambda x: (x["sourceConceptId"], x["targetConceptId"], x["relationType"], x["id"]))

    aliases_out = [aliases[k] for k in sorted(aliases)]

    metadata = {
        "schemaVersion": 2,
        "catalogSchemaVersion": 2,
        "syncProtocolVersion": 2,
        "seedRevision": target_revision,
        "seedVersion": f"unified_v2_{target_revision}",
        "conceptCount": es_count,
        "esConceptCount": es_count,
        "faConceptCount": fa_count,
        "totalConceptCount": es_count + fa_count,
        "translationCount": len(translations),
        "relationCount": len(rels_out),
        "categoryCount": len(categories_out),
        "retiredGlobalIdCount": len(retired_in),
        "faIdAliasCount": len(aliases_out),
        "publishedAt": published_at,
    }

    return {
        "metadata": metadata,
        "data": {
            "categories": categories_out,
            "concepts": concepts_out,
            "translations": translations,
            "conceptCategories": cc_out,
            "relations": rels_out,
            "retiredGlobalIds": retired_in,
            "obsoleteConceptIds": obsolete_in,
            "idAliases": aliases_out,
        },
    }


def validate_v2(payload: dict[str, Any]) -> dict[str, Any]:
    meta = payload["metadata"]
    data = payload["data"]
    assert meta["schemaVersion"] == 2
    assert "contents" not in data, "contents must not exist in v2 catalog"
    assert "difficultyStates" not in data, "difficultyStates must not exist in v2 catalog"

    concepts = data["concepts"]
    ids = {c["id"] for c in concepts}
    assert len(ids) == len(concepts), "Duplicate concept IDs"
    lang_counts = Counter(c["languageCode"] for c in concepts)
    diff_counts = Counter((c["languageCode"], c["defaultDifficulty"]) for c in concepts)
    stage_counts = Counter(c.get("priorityStage") for c in concepts if c["languageCode"] == "es")
    assert all(d in VALID_DIFFS for c in concepts for d in [c["defaultDifficulty"]])
    assert all(c["text"] != "" for c in concepts), "Empty concept text found"

    es_ids = {c["id"] for c in concepts if c["languageCode"] == "es"}
    fa_ids = {c["id"] for c in concepts if c["languageCode"] == "fa"}

    for tr in data["translations"]:
        assert tr["esId"] in es_ids, f"Orphan translation esId {tr['esId']}"
        assert tr["faId"] in fa_ids, f"Orphan translation faId {tr['faId']}"

    for r in data["relations"]:
        assert r["sourceConceptId"] in ids, f"Orphan relation src {r['sourceConceptId']}"
        assert r["targetConceptId"] in ids, f"Orphan relation tgt {r['targetConceptId']}"
        assert r["sourceConceptId"] != r["targetConceptId"]

    for a in data["idAliases"]:
        assert a["canonicalId"] in fa_ids, f"Alias canonicalId missing: {a['canonicalId']}"

    return {
        "esConcepts": lang_counts["es"],
        "faConcepts": lang_counts["fa"],
        "totalConcepts": len(concepts),
        "translations": len(data["translations"]),
        "relations": len(data["relations"]),
        "categories": len(data["categories"]),
        "conceptCategories": len(data["conceptCategories"]),
        "retiredGlobalIds": len(data["retiredGlobalIds"]),
        "idAliases": len(data["idAliases"]),
        "esDifficulty": {d: diff_counts[("es", d)] for d in sorted(VALID_DIFFS)},
        "faDifficulty": {d: diff_counts[("fa", d)] for d in sorted(VALID_DIFFS)},
        "esStagesPresent": len(stage_counts),
        "esNotes": sum(1 for c in concepts if c["languageCode"] == "es" and c.get("note")),
        "translationNotes": sum(1 for t in data["translations"] if t.get("note")),
    }


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Build YADIN unified bilingual catalog v2.")
    parser.add_argument("--input", type=Path, default=ROOT / "android-reference" / "seed" / "vocabulary_seed.json.gz")
    parser.add_argument("--output-dir", type=Path, default=None, help="If omitted, dry-run only.")
    parser.add_argument("--revision", type=int, default=151)
    parser.add_argument("--published-at", type=str, default="2027-01-02T15:40:00Z")
    parser.add_argument("--write-in-place", action="store_true", help="Write directly into android-reference seed paths.")
    args = parser.parse_args(argv)

    in_gz = args.input.read_bytes()
    in_raw = gzip.decompress(in_gz)
    seed_v1 = json.loads(in_raw.decode("utf-8"))
    if (seed_v1.get("metadata") or {}).get("schemaVersion") == 2:
        print("Input is already schemaVersion 2; aborting rebuild.", file=sys.stderr)
        return 1

    v2 = build_v2_payload(seed_v1, target_revision=args.revision, published_at=args.published_at)
    summary = validate_v2(v2)

    out_raw = json.dumps(v2, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
    out_gz = gzip.compress(out_raw, compresslevel=9, mtime=0)
    raw_sha = sha256_bytes(out_raw)
    gz_sha = sha256_bytes(out_gz)

    report = {
        "before": {
            "gzBytes": len(in_gz),
            "rawBytes": len(in_raw),
            "gzSha256": sha256_bytes(in_gz),
            "rawSha256": sha256_bytes(in_raw),
        },
        "after": {
            "gzBytes": len(out_gz),
            "rawBytes": len(out_raw),
            "gzSha256": gz_sha,
            "rawSha256": raw_sha,
        },
        "validation": summary,
    }
    print(json.dumps(report, ensure_ascii=False, indent=2))

    if args.write_in_place:
        seed_dir = ROOT / "android-reference" / "seed"
        asset_dir = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed"
        seed_dir.mkdir(parents=True, exist_ok=True)
        asset_dir.mkdir(parents=True, exist_ok=True)

        (seed_dir / "vocabulary_seed.json.gz").write_bytes(out_gz)
        meta = v2["metadata"]
        manifest = {
            "schemaVersion": 2,
            "catalogSchemaVersion": 2,
            "syncProtocolVersion": 2,
            "seedRevision": meta["seedRevision"],
            "seedVersion": meta["seedVersion"],
            "conceptCount": meta["esConceptCount"],
            "esConceptCount": meta["esConceptCount"],
            "faConceptCount": meta["faConceptCount"],
            "totalConceptCount": meta["totalConceptCount"],
            "persianCount": meta["faConceptCount"],
            "translationCount": meta["translationCount"],
            "relationCount": meta["relationCount"],
            "categoryCount": meta["categoryCount"],
            "retiredGlobalIdCount": meta["retiredGlobalIdCount"],
            "faIdAliasCount": meta["faIdAliasCount"],
            "publishedAt": meta["publishedAt"],
            "updatedAt": meta["publishedAt"][:10],
            "sha256": gz_sha,
            "sizeBytes": len(out_gz),
            "rawSha256": raw_sha,
            "rawSizeBytes": len(out_raw),
            "compressed": True,
            "changelogFa": "معماری واحد دوزبانه نسخه ۲ (حذف contents و difficultyStates تکراری، استقلال مفاهیم فارسی و اسپانیایی و Lazy Initialization)",
            "changelogEn": "Unified bilingual catalog schema v2 (removed duplicate contents & difficultyStates, independent ES/FA concepts)",
            "downloadUrl": "https://yadin.manico.es/yadin/api/v1/vocabulary/snapshot",
        }
        seed_meta = {
            "schemaVersion": 2,
            "catalogSchemaVersion": 2,
            "syncProtocolVersion": 2,
            "seedRevision": meta["seedRevision"],
            "seedVersion": meta["seedVersion"],
            "conceptCount": meta["esConceptCount"],
            "esConceptCount": meta["esConceptCount"],
            "faConceptCount": meta["faConceptCount"],
            "totalConceptCount": meta["totalConceptCount"],
            "persianCount": meta["faConceptCount"],
            "translationCount": meta["translationCount"],
            "relationCount": meta["relationCount"],
            "publishedAt": meta["publishedAt"],
            "updatedAt": meta["publishedAt"][:10],
            "compressed": True,
            "gzSha256": gz_sha,
            "gzSizeBytes": len(out_gz),
            "sha256": raw_sha,
        }
        (seed_dir / "seed_manifest.json").write_text(json.dumps(manifest, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (asset_dir / "seed_meta.json").write_text(json.dumps(seed_meta, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        (asset_dir / "vocabulary_seed.json.gz").write_bytes(out_gz)
    elif args.output_dir is not None:
        args.output_dir.mkdir(parents=True, exist_ok=True)
        (args.output_dir / "vocabulary_seed.json.gz").write_bytes(out_gz)

    return 0


if __name__ == "__main__":
    raise SystemExit(main())

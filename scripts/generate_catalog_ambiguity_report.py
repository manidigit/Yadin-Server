#!/usr/bin/env python3
"""
Generate the Step 2 catalog ambiguity and migration parity audit report
from the synced vocabulary seed (android-reference/app/src/main/assets/seed/vocabulary_seed.json).

Never auto-splits compound Persian entries or auto-merges ZWNJ-only pairs.
"""

from __future__ import annotations

import hashlib
import json
import re
import unicodedata
from collections import Counter, defaultdict
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
SEED_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "vocabulary_seed.json"
SEED_META_PATH = ROOT / "android-reference" / "app" / "src" / "main" / "assets" / "seed" / "seed_meta.json"
REPORT_PATH = ROOT / "docs" / "V5_STEP2_AMBIGUITY_AUDIT.json"

SYMMETRIC_RELATIONS = {"SYNONYM", "ANTONYM", "CONTRAST", "RELATED_TO"}
COMPOUND_DELIMS = ("،", ",", "/", "؛", ";")


def clean_text_v5(text: str | None) -> str:
    if text is None:
        return ""
    s = unicodedata.normalize("NFC", text)
    s = s.replace("\u200B", "").replace("\u064A", "\u06CC").replace("\u0649", "\u06CC").replace("\u0643", "\u06A9")
    s = re.sub(r"\u200C+", "\u200C", s)
    s = re.sub(r"^[\x00-\x20\u200B\u200C]+|[\x00-\x20\u200B\u200C]+$", "", s)
    s = re.sub(r"\s+", " ", s)
    return s


def deterministic_uuid_v5(seed: str) -> str:
    digest = bytearray(hashlib.sha1(seed.encode("utf-8")).digest()[:16])
    digest[6] = (digest[6] & 0x0F) | 0x50
    digest[8] = (digest[8] & 0x3F) | 0x80
    hex_str = digest.hex()
    return f"{hex_str[0:8]}-{hex_str[8:12]}-{hex_str[12:16]}-{hex_str[16:20]}-{hex_str[20:32]}"


def deterministic_fa_id(scope_key: int, cleaned_fa: str) -> str:
    return deterministic_uuid_v5(f"yadin:deterministic:fa:{scope_key}:{cleaned_fa}")


def deterministic_tr_id(scope_key: int, es_public_id: str, fa_public_id: str) -> str:
    return deterministic_uuid_v5(
        f"yadin:deterministic:tr:{scope_key}:{es_public_id.strip().lower()}:{fa_public_id.strip().lower()}"
    )


def build_report(seed_path: Path = SEED_PATH, meta_path: Path = SEED_META_PATH) -> dict:
    meta = json.loads(meta_path.read_text(encoding="utf-8")) if meta_path.exists() else {}
    raw = json.loads(seed_path.read_text(encoding="utf-8"))
    payload = raw.get("data") or raw.get("payloads", {}).get("VOCABULARY") or raw

    concepts = payload.get("concepts", [])
    contents = payload.get("contents", [])
    relations = payload.get("relations", [])

    concept_by_id = {c["id"]: c for c in concepts}
    es_text_by_id: dict[str, str] = {}
    for ct in sorted(contents, key=lambda r: (r["conceptId"], r.get("translationIndex", 0), r["id"])):
        if ct.get("languageCode", "").lower() != "fa":
            cid = ct["conceptId"]
            if cid not in es_text_by_id:
                cleaned = clean_text_v5(ct.get("text"))
                if cleaned:
                    es_text_by_id[cid] = cleaned

    fa_nodes: dict[str, dict] = {}
    translations: dict[tuple[str, str], dict] = {}
    fa_notes: list[dict] = []
    compound_fa_rows: list[dict] = []
    compound_by_entry_type: Counter[str] = Counter()
    fa_content_rows = 0
    raw_fa_notes_count = 0

    for ct in contents:
        if ct.get("languageCode", "").lower() != "fa":
            continue
        es_id = ct["conceptId"]
        if es_id not in concept_by_id:
            continue
        fa_content_rows += 1
        cleaned_fa = clean_text_v5(ct.get("text"))
        if not cleaned_fa:
            continue
        note = (ct.get("notes") or ct.get("note") or "")
        note = note.strip() if isinstance(note, str) else ""
        if note:
            raw_fa_notes_count += 1
            fa_notes.append(
                {
                    "contentId": ct["id"],
                    "esConceptId": es_id,
                    "esText": es_text_by_id.get(es_id, ""),
                    "faText": cleaned_fa,
                    "note": note,
                }
            )

        fa_id = deterministic_fa_id(0, cleaned_fa)
        entry_type = concept_by_id[es_id].get("entryType", "WORD")
        if cleaned_fa not in fa_nodes:
            fa_nodes[cleaned_fa] = {
                "faConceptId": fa_id,
                "faText": cleaned_fa,
                "linkedEsIds": set(),
            }
        fa_nodes[cleaned_fa]["linkedEsIds"].add(es_id)

        tr_key = (es_id, fa_id)
        if tr_key not in translations:
            translations[tr_key] = {
                "id": deterministic_tr_id(0, es_id, fa_id),
                "esId": es_id,
                "faId": fa_id,
                "faText": cleaned_fa,
                "esOrder": ct.get("translationIndex", 0),
                "note": note or None,
                "entryType": entry_type,
            }
        else:
            existing = translations[tr_key]
            existing["esOrder"] = min(existing["esOrder"], ct.get("translationIndex", 0))
            if not existing["note"] and note:
                existing["note"] = note

        if any(d in cleaned_fa for d in COMPOUND_DELIMS):
            compound_by_entry_type[entry_type] += 1
            compound_fa_rows.append(
                {
                    "contentId": ct["id"],
                    "esConceptId": es_id,
                    "esText": es_text_by_id.get(es_id, ""),
                    "faConceptId": fa_id,
                    "faText": cleaned_fa,
                    "entryType": entry_type,
                    "delimiters": [d for d in COMPOUND_DELIMS if d in cleaned_fa],
                }
            )

    # ZWNJ-only pairs across deduplicated FA concepts
    by_no_zwnj: dict[str, list[dict]] = defaultdict(list)
    for node in fa_nodes.values():
        stripped = node["faText"].replace("\u200C", "")
        by_no_zwnj[stripped].append(node)

    zwnj_pairs: list[dict] = []
    for norm_key, items in sorted(by_no_zwnj.items()):
        if len(items) < 2:
            continue
        sorted_items = sorted(items, key=lambda n: n["faConceptId"])
        for i in range(len(sorted_items)):
            for j in range(i + 1, len(sorted_items)):
                a, b = sorted_items[i], sorted_items[j]
                zwnj_pairs.append(
                    {
                        "normalizedKey": norm_key,
                        "a": {
                            "faConceptId": a["faConceptId"],
                            "faText": a["faText"],
                            "linkedEsCount": len(a["linkedEsIds"]),
                            "esSamples": [es_text_by_id.get(eid, eid) for eid in sorted(a["linkedEsIds"])[:3]],
                        },
                        "b": {
                            "faConceptId": b["faConceptId"],
                            "faText": b["faText"],
                            "linkedEsCount": len(b["linkedEsIds"]),
                            "esSamples": [es_text_by_id.get(eid, eid) for eid in sorted(b["linkedEsIds"])[:3]],
                        },
                    }
                )

    shared_fa_count = sum(1 for n in fa_nodes.values() if len(n["linkedEsIds"]) > 1)
    reversed_symmetric = 0
    for rel in relations:
        if rel.get("relationType") in SYMMETRIC_RELATIONS:
            src = rel.get("sourceConceptId", "")
            tgt = rel.get("targetConceptId", "")
            if src > tgt:
                reversed_symmetric += 1

    return {
        "schema": "yadin.v5.step2.ambiguity_audit",
        "seedRevision": meta.get("seedRevision"),
        "seedVersion": meta.get("seedVersion"),
        "summary": {
            "esConceptCount": len(concepts),
            "faContentRows": fa_content_rows,
            "deduplicatedFaConceptCount": len(fa_nodes),
            "eliminatedExactDuplicates": fa_content_rows - len(fa_nodes),
            "activeTranslationLinks": len(translations),
            "sharedFaConceptCount": shared_fa_count,
            "preservedFaNotesCount": raw_fa_notes_count,
            "preservedTranslationNotesCount": sum(1 for t in translations.values() if t["note"]),
            "zwnjPairCount": len(zwnj_pairs),
            "compoundFaRowCount": len(compound_fa_rows),
            "compoundFaByEntryType": dict(sorted(compound_by_entry_type.items())),
            "totalRelations": len(relations),
            "reversedSymmetricRelationsToCanonicalize": reversed_symmetric,
        },
        "zwnjPairs": zwnj_pairs,
        "preservedFaNotesSample": fa_notes[:20],
        "compoundFaRows": compound_fa_rows,
    }


def main() -> None:
    report = build_report()
    REPORT_PATH.parent.mkdir(parents=True, exist_ok=True)
    REPORT_PATH.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report["summary"], ensure_ascii=False, indent=2))


if __name__ == "__main__":
    main()

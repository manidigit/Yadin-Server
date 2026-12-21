#!/usr/bin/env python3
"""
Standalone Persian (fa) Preprocessing & Hygiene Layer — Stage 2A Revision 2.

Runs STRICTLY BEFORE the independent Persian classifier (`persian_classifier_stage2a.py`).
Performs NO automatic semantic merging or splitting of ambiguous/compound entries.

Responsibilities:
  1. Normalize encoding/orthography (Arabic Yeh/Kaf -> Persian, ZWSP removal, collapse spaces/ZWNJ,
     trim quotes/brackets) while preserving `raw_text` verbatim for audit traceability.
  2. Reject non-lexical noise BEFORE classification:
       - `EMPTY_OR_PUNCT_ONLY`
       - `SQL_FRAGMENT` (quotes/guillemets/SQL keywords/operators leaked from migration files)
       - `SPANISH_PROSE_OR_LATIN` (mixed Latin/Spanish explanations or grammatical glosses)
       - `GRAMMAR_META_EXPLANATION` (editorial contrast hints like «به جای», «در «...»», «معنی دوم:», «جمعِ»)
  3. Separate trailing explanatory parenthetical notes into `extracted_note` WITHOUT altering meaning
     (ONLY when parenthetical looks like a short usage gloss; compound multi-meaning slashes/commas
     inside or outside parens are preserved verbatim and flagged `AMBIGUOUS_COMPOUND_HOLD`).
  4. Detect duplicate orthographic / ZWNJ variants via normalized `dedupe_key` and keep ONE canonical
     representative while recording all variants (`orthographic_variants`) WITHOUT semantic merging.
  5. Flag compound/delimiter multi-meaning entries (`has_compound_delimiter = True`, `review_flag = 'AMBIGUOUS_COMPOUND_HOLD'`)
     so neither preprocessing nor classification splits or merges them automatically.
"""

from __future__ import annotations

import re
import unicodedata
from dataclasses import asdict, dataclass, field
from typing import Any

ZWNJ = "\u200c"
ZWSP = "\u200b"

COMPOUND_DELIMITERS = ("،", ",", "/", "؛", ";")

SQL_NOISE_PATTERNS = (
    re.compile(r"\b(SELECT|INSERT|UPDATE|DELETE|WHERE|FROM|JOIN|VALUES|INTO|CASE|WHEN|THEN|END|COALESCE|NULL|HEX|CAST|BINARY)\b", re.IGNORECASE),
    re.compile(r"[`]|--|/\*|\*/|:=|<>"),
    # Unbalanced or pure guillemet/quote fragments such as "» در «", "در «", "«", "»"
    re.compile(r"^[\s«»\"'()\[\]—–\-.,،؛:/؟?!]+$"),
    re.compile(r"^[»«]\s*\S{0,8}\s*[«»]?$"),
    re.compile(r"^\S{1,6}\s+[«»]$"),
    re.compile(r"^[«»]\s+\S{1,6}$"),
    re.compile(r"^»\s*\S{1,12}\s*«$"),
)

GRAMMAR_META_MARKERS = (
    "فرم جمع",
    "شکل جمع",
    "جمعِ",
    "جمع مکسر",
    "فعل ماضی",
    "فعل مضارع",
    "مقایسه کن",
    "دقت کن",
    "ببینید",
    "توضیح:",
    "نکته:",
    "مثال:",
    "معنی اول",
    "معنی دوم",
    "کاربرد در جمله",
    "حرف تعریف",
    "صفت ملکی",
    "ضمیر فاعلی",
    "حالت رسمی",
    "حالت غیررسمی",
    "در زبان اسپانیایی",
    "به اسپانیایی",
    "در اسپانیایی",
    "ترجمه تحت‌اللفظی",
    "مترادف با",
    "متضاد با",
    "نباید با",
    "اشتباه نگیرید",
    "در عبارت",
    "مخفف",
)

# Short safe usage tags that can be separated cleanly from a headword into `extracted_note`
SAFE_NOTE_KEYWORDS = (
    "مذکر", "مؤنث", "مونث", "جمع", "مفرد", "رسمی", "محاوره", "محاوره‌ای",
    "عامیانه", "ادبی", "مؤدبانه", "مودبانه", "صمیمی", "قدیمی", "اسپانیا", "آمریکای لاتین",
    "پزشکی", "حقوقی", "رانندگی", "فنی", "ورزشی", "مجازاً", "مثال",
)

# Trailing parenthetical group
TRAILING_PAREN_RE = re.compile(r"^(?P<head>.+?)\s*\((?P<note>[^()]{1,80})\)\s*$")
LATIN_LETTER_RE = re.compile(r"[A-Za-zÀ-ÿ]")
PERSIAN_CHAR_RE = re.compile(r"[\u0600-\u06FF]")


@dataclass
class PreprocessedPersianItem:
    raw_text: str
    cleaned_text: str
    headword: str
    extracted_note: str | None
    normalized_key: str
    zwnj_collapsed_key: str
    status: str                           # CLEAN | AMBIGUOUS_COMPOUND_HOLD | REJECTED_NOISE | DUPLICATE_VARIANT
    rejection_reason: str | None
    source: str
    concept_id: str | None
    entry_type_hint: str | None
    has_compound_delimiter: bool
    is_orthographic_variant: bool
    canonical_representative: str | None
    flags: list[str] = field(default_factory=list)

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


def normalize_persian_display(text: str) -> str:
    """Normalizes encoding and Arabic/Persian characters while preserving meaningful ZWNJ & punctuation."""
    s = unicodedata.normalize("NFC", text or "")
    s = s.replace(ZWSP, "").replace("\u200e", "").replace("\u200f", "")
    s = s.replace("\r", " ").replace("\n", " ").replace("\t", " ")
    s = s.replace("ي", "ی").replace("ى", "ی").replace("ك", "ک").replace("ة", "ه")
    s = re.sub(rf"{ZWNJ}+", ZWNJ, s)
    s = re.sub(r"\s+", " ", s).strip()
    # Trim stray outer ASCII spaces or unmatched leading/trailing ZWNJ
    s = s.strip(f" {ZWNJ}")
    return s


def build_normalized_key(text: str) -> str:
    """Key for exact normalized deduplication (strips diacritics & collapses whitespace, keeps ZWNJ)."""
    s = normalize_persian_display(text)
    s = re.sub(r"[\u064b-\u065f\u0670]", "", s)
    s = re.sub(r"\s+", " ", s).strip()
    return s


def build_zwnj_collapsed_key(text: str) -> str:
    """Key for detecting orthographic/ZWNJ variants WITHOUT auto-merging semantically distinct words."""
    s = build_normalized_key(text).replace(ZWNJ, "").replace(" ", "")
    s = re.sub(r"[؟?!.,،؛:()«»\"'—–\-]+", "", s)
    return s


def _looks_like_safe_usage_note(note: str) -> bool:
    """Only strips parenthetical into `extracted_note` if it is a pure grammatical/register label (no compound gloss)."""
    if any(d in note for d in COMPOUND_DELIMITERS):
        return False
    n_clean = build_normalized_key(note)
    if any(k == n_clean or n_clean.startswith(k + " ") for k in SAFE_NOTE_KEYWORDS):
        return True
    # Pure gender/register tags separated by spaces without 'یا'
    if "یا" not in n_clean and len(n_clean.split()) <= 2 and all(tok in SAFE_NOTE_KEYWORDS for tok in n_clean.split()):
        return True
    return False


def preprocess_persian_record(
    raw_text: str,
    *,
    source: str,
    concept_id: str | None = None,
    entry_type_hint: str | None = None,
) -> PreprocessedPersianItem:
    cleaned = normalize_persian_display(raw_text)
    norm_key = build_normalized_key(cleaned)
    zwnj_key = build_zwnj_collapsed_key(cleaned)
    flags: list[str] = []

    if not cleaned or not PERSIAN_CHAR_RE.search(cleaned):
        return PreprocessedPersianItem(
            raw_text=raw_text,
            cleaned_text=cleaned,
            headword="",
            extracted_note=None,
            normalized_key=norm_key,
            zwnj_collapsed_key=zwnj_key,
            status="REJECTED_NOISE",
            rejection_reason="EMPTY_OR_PUNCT_ONLY",
            source=source,
            concept_id=concept_id,
            entry_type_hint=entry_type_hint,
            has_compound_delimiter=False,
            is_orthographic_variant=False,
            canonical_representative=None,
            flags=["rejected:empty_or_non_persian"],
        )

    # 1. Detect SQL / migration comment fragments
    if any(pat.search(cleaned) for pat in SQL_NOISE_PATTERNS) or cleaned.count("«") != cleaned.count("»"):
        return PreprocessedPersianItem(
            raw_text=raw_text,
            cleaned_text=cleaned,
            headword="",
            extracted_note=None,
            normalized_key=norm_key,
            zwnj_collapsed_key=zwnj_key,
            status="REJECTED_NOISE",
            rejection_reason="SQL_FRAGMENT",
            source=source,
            concept_id=concept_id,
            entry_type_hint=entry_type_hint,
            has_compound_delimiter=False,
            is_orthographic_variant=False,
            canonical_representative=None,
            flags=["rejected:sql_or_markup_fragment"],
        )

    # 2. Reject mixed Spanish/Latin prose & editorial glosses
    if LATIN_LETTER_RE.search(cleaned):
        return PreprocessedPersianItem(
            raw_text=raw_text,
            cleaned_text=cleaned,
            headword="",
            extracted_note=None,
            normalized_key=norm_key,
            zwnj_collapsed_key=zwnj_key,
            status="REJECTED_NOISE",
            rejection_reason="SPANISH_PROSE_OR_LATIN",
            source=source,
            concept_id=concept_id,
            entry_type_hint=entry_type_hint,
            has_compound_delimiter=False,
            is_orthographic_variant=False,
            canonical_representative=None,
            flags=["rejected:contains_latin_or_spanish_prose"],
        )

    # 3. Reject editorial / grammar meta explanations that are NOT standalone Persian headwords
    if any(m in cleaned for m in GRAMMAR_META_MARKERS):
        return PreprocessedPersianItem(
            raw_text=raw_text,
            cleaned_text=cleaned,
            headword="",
            extracted_note=None,
            normalized_key=norm_key,
            zwnj_collapsed_key=zwnj_key,
            status="REJECTED_NOISE",
            rejection_reason="GRAMMAR_META_EXPLANATION",
            source=source,
            concept_id=concept_id,
            entry_type_hint=entry_type_hint,
            has_compound_delimiter=False,
            is_orthographic_variant=False,
            canonical_representative=None,
            flags=["rejected:grammar_meta_explanation"],
        )

    # 4. Separate ONLY safe grammatical/register parenthetical tags into `extracted_note`.
    # Multi-meaning parentheticals (e.g. "رگه (معدن، سنگ یا چوب)") stay intact and flagged!
    headword = cleaned
    extracted_note: str | None = None
    paren_match = TRAILING_PAREN_RE.match(cleaned)
    if paren_match:
        cand_head = paren_match.group("head").strip()
        cand_note = paren_match.group("note").strip()
        if cand_head and _looks_like_safe_usage_note(cand_note):
            headword = cand_head
            extracted_note = cand_note
            norm_key = build_normalized_key(headword)
            zwnj_key = build_zwnj_collapsed_key(headword)
            flags.append("note_separated_safe_label")
        else:
            flags.append("parenthetical_kept_ambiguous")

    # 5. Detect compound delimiters (never split automatically!)
    has_delim = any(d in headword for d in COMPOUND_DELIMITERS)
    if has_delim:
        flags.append("ambiguous_compound_delimiter")
        status = "AMBIGUOUS_COMPOUND_HOLD"
    elif "parenthetical_kept_ambiguous" in flags:
        status = "AMBIGUOUS_COMPOUND_HOLD"
    else:
        status = "CLEAN"

    # Strip trailing period/question/exclamation ONLY from headword? Preserve question mark for questions!
    return PreprocessedPersianItem(
        raw_text=raw_text,
        cleaned_text=cleaned,
        headword=headword,
        extracted_note=extracted_note,
        normalized_key=norm_key,
        zwnj_collapsed_key=zwnj_key,
        status=status,
        rejection_reason=None,
        source=source,
        concept_id=concept_id,
        entry_type_hint=entry_type_hint,
        has_compound_delimiter=has_delim,
        is_orthographic_variant=False,
        canonical_representative=None,
        flags=flags,
    )


def preprocess_batch(raw_records: list[dict[str, Any]]) -> dict[str, Any]:
    """
    Processes a batch of raw Persian records, separates noise, deduplicates exact normalized
    keys, and reports orthographic/ZWNJ variant pairs WITHOUT auto-merging distinct meanings.
    """
    accepted: list[dict[str, Any]] = []
    rejected: list[dict[str, Any]] = []
    duplicates: list[dict[str, Any]] = []
    seen_exact: dict[str, str] = {}
    zwnj_groups: dict[str, list[str]] = {}
    rejection_counts: dict[str, int] = {}

    for rec in raw_records:
        item = preprocess_persian_record(
            str(rec.get("text", "")),
            source=str(rec.get("source", "unknown")),
            concept_id=rec.get("conceptId"),
            entry_type_hint=rec.get("entryType"),
        )
        if item.status == "REJECTED_NOISE":
            rsn = item.rejection_reason or "UNKNOWN"
            rejection_counts[rsn] = rejection_counts.get(rsn, 0) + 1
            rejected.append(item.to_dict())
            continue

        if item.normalized_key in seen_exact:
            item.status = "DUPLICATE_VARIANT"
            item.is_orthographic_variant = True
            item.canonical_representative = seen_exact[item.normalized_key]
            item.flags.append("deduplicated_exact_normalized_key")
            duplicates.append(item.to_dict())
            continue

        seen_exact[item.normalized_key] = item.headword
        zwnj_groups.setdefault(item.zwnj_collapsed_key, []).append(item.headword)
        accepted.append(item.to_dict())

    # Report ZWNJ / spacing variant clusters WITHOUT merging them automatically!
    variant_clusters = [
        {"zwnjCollapsedKey": k, "forms": forms, "policy": "MANUAL_REVIEW_NO_AUTO_MERGE"}
        for k, forms in sorted(zwnj_groups.items())
        if len(forms) > 1
    ]
    variant_form_set = {f for c in variant_clusters for f in c["forms"]}
    for row in accepted:
        if row["headword"] in variant_form_set:
            row["is_orthographic_variant"] = True
            row["flags"].append("zwnj_variant_cluster_member")

    return {
        "schema": "yadin.v5.stage2a.persian_preprocessing",
        "autoSemanticMergePerformed": False,
        "autoSemanticSplitPerformed": False,
        "totalInputRecords": len(raw_records),
        "acceptedCount": len(accepted),
        "cleanStandaloneCount": sum(1 for r in accepted if r["status"] == "CLEAN"),
        "ambiguousCompoundHoldCount": sum(1 for r in accepted if r["status"] == "AMBIGUOUS_COMPOUND_HOLD"),
        "rejectedNoiseCount": len(rejected),
        "exactDuplicatesSkippedCount": len(duplicates),
        "rejectionBreakdown": dict(sorted(rejection_counts.items())),
        "orthographicVariantClusterCount": len(variant_clusters),
        "orthographicVariantClusters": variant_clusters,
        "accepted": accepted,
        "rejectedSample": rejected[:40],
        "duplicatesSample": duplicates[:40],
    }

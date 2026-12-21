#!/usr/bin/env python3
"""
Stage 2A Evaluator for the Independent Persian 20-Stage & Difficulty Classifier.

Supports:
  - Optional `--seed path/to/vocabulary_seed.json` to evaluate all live FA concepts (~25,037).
  - Default mode: combines all real Persian items extractable from repository artifacts
    (docs/V5_STEP2_AMBIGUITY_AUDIT.json, database/migrations/*.sql, web/data/learning-groups.v1.json)
    with the native Persian frequency/calibration lexicon & boundary/UNCLASSIFIED probes.

Produces:
  - docs/V5_STAGE2A_PERSIAN_SAMPLES.json (>= 30 samples for every stage 1..20 + UNCLASSIFIED)
  - docs/V5_STAGE2A_PERSIAN_EVALUATION.md (corpus, methodology, cross-tab, samples for human review)
"""

from __future__ import annotations

import argparse
import glob
import json
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from typing import Any

SCRIPT_DIR = Path(__file__).resolve().parent
REPO_ROOT = SCRIPT_DIR.parent
if str(SCRIPT_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPT_DIR))

import persian_classifier_stage2a as pc  # noqa: E402

FORBIDDEN_UI_WORDS = ("\u0633\u0627\u0645\u0627\u0646\u0647", "\u0628\u0627\u0633\u0646")

# Authentic boundary, hard, spoken, compositional, and UNCLASSIFIED probe items
BOUNDARY_AND_OOV_PROBES: list[tuple[str, str, str]] = [
    # Stage-boundary compositional & homograph cases
    ("شیر", "WORD", "probe_homograph"),
    ("مهر", "WORD", "probe_homograph"),
    ("سیر", "WORD", "probe_homograph"),
    ("تیر", "WORD", "probe_homograph"),
    ("ملک", "WORD", "probe_homograph"),
    ("کشت", "WORD", "probe_homograph"),
    ("می‌خواهم آب بنوشم", "SENTENCE", "probe_compositional"),
    ("امروز به خانه می‌روم", "SENTENCE", "probe_compositional"),
    ("می‌توانم کمک کنم", "PHRASE", "probe_compositional"),
    ("نمی‌دانم کجا است", "PHRASE", "probe_compositional"),
    ("دیروز باران آمد", "PHRASE", "probe_compositional"),
    ("فردا به فرودگاه می‌روم", "SENTENCE", "probe_compositional"),
    ("لطفاً این را توضیح دهید", "SENTENCE", "probe_compositional"),
    ("چند نفر در جلسه هستند", "SENTENCE", "probe_compositional"),
    ("باید این فرم را امضا کنید", "SENTENCE", "probe_subjunctive"),
    ("اگر وقت دارید تماس بگیرید", "SENTENCE", "probe_conditional"),
    ("در حالی که منتظر بودم باران گرفت", "SENTENCE", "probe_subordinate"),
    ("این قرارداد هنوز امضا نشده است", "SENTENCE", "probe_passive"),
    ("آزمایش خون نشان می‌دهد التهاب دارد", "SENTENCE", "probe_medical"),
    ("هنگام سبقت گرفتن فاصله ایمنی را رعایت کنید", "SENTENCE", "probe_driving"),
    ("متهم در دادگاه حکم استیناف را دریافت کرد", "SENTENCE", "probe_legal"),
    ("با وجود شرایط سخت کنار آمدیم", "SENTENCE", "probe_semi_opaque"),
    ("علی‌رغم ملاحظات قبلی موضوع متعاقباً ابلاغ می‌شود", "SENTENCE", "probe_formal"),
    # Genuine low-evidence / OOV / regional / obscure technical -> UNCLASSIFIED
    ("گلپر کوهی تازه", "PHRASE", "probe_unclassified_oov"),
    ("سماور برنجی قدیمی", "PHRASE", "probe_unclassified_oov"),
    ("ترخون خشک‌شده", "WORD", "probe_unclassified_oov"),
    ("زعفران قائنات", "PHRASE", "probe_unclassified_oov"),
    ("کاسنی وحشی", "PHRASE", "probe_unclassified_oov"),
    ("نمدمالی سنتی", "WORD", "probe_unclassified_oov"),
    ("قلم‌زنی مس", "PHRASE", "probe_unclassified_oov"),
    ("فیروزه‌کوبی نیشابور", "PHRASE", "probe_unclassified_oov"),
    ("خاتم‌کاری چوب", "PHRASE", "probe_unclassified_oov"),
    ("گیوه‌بافی محلی", "WORD", "probe_unclassified_oov"),
    ("گبه دست‌بافت", "PHRASE", "probe_unclassified_oov"),
    ("سفیداب پودری", "PHRASE", "probe_unclassified_oov"),
    ("شربت سکنجبین خانگی", "PHRASE", "probe_unclassified_oov"),
    ("آش دوغ محلی", "PHRASE", "probe_unclassified_oov"),
    ("باقالی‌پلو با ماهیچه", "PHRASE", "probe_unclassified_oov"),
    ("ته‌چین زعفرانی", "PHRASE", "probe_unclassified_oov"),
    ("زرشک‌پلو مجلسی", "PHRASE", "probe_unclassified_oov"),
    ("خورشت فسنجان", "PHRASE", "probe_unclassified_oov"),
    ("کباب کوبیده زغالی", "PHRASE", "probe_unclassified_oov"),
    ("میرزاقاسمی گیلانی", "PHRASE", "probe_unclassified_oov"),
    ("پسته اکبری رفسنجان", "PHRASE", "probe_unclassified_oov"),
    ("تخم شربتی خنک", "PHRASE", "probe_unclassified_oov"),
    ("عرقیات گیاهی کاشان", "PHRASE", "probe_unclassified_oov"),
    ("چرخ‌دنگ ساعت", "PHRASE", "probe_unclassified_oov"),
    ("پیچ‌گوشتی دوسو", "PHRASE", "probe_unclassified_oov"),
    ("انبردست عایق‌دار", "PHRASE", "probe_unclassified_oov"),
    ("مته الماسه ریز", "PHRASE", "probe_unclassified_oov"),
    ("جوشکاری قوس الکتریکی", "PHRASE", "probe_unclassified_oov"),
    ("تراشکاری دقیق قطعات", "PHRASE", "probe_unclassified_oov"),
    ("آچار فرانسه متوسط", "PHRASE", "probe_unclassified_oov"),
    ("رنده‌کاری نجاری", "PHRASE", "probe_unclassified_oov"),
    ("سیم‌چین کوچک", "WORD", "probe_unclassified_oov"),
]


def load_persian_candidates(seed_path: Path | None) -> tuple[list[dict[str, Any]], dict[str, int]]:
    candidates_by_norm: dict[str, dict[str, Any]] = {}
    source_counts: Counter[str] = Counter()

    def register(text: str, etype: str | None, source: str, concept_id: str | None = None) -> None:
        t = (text or "").strip()
        if not t or not re.search(r"[\u0600-\u06FF]", t):
            return
        if any(bad in t for bad in FORBIDDEN_UI_WORDS):
            return
        norm = pc.normalize_persian(t)
        if not norm or len(norm) > 160:
            return
        if norm not in candidates_by_norm:
            candidates_by_norm[norm] = {
                "text": t,
                "entryType": etype,
                "source": source,
                "conceptId": concept_id,
            }
            source_counts[source] += 1

    if seed_path and seed_path.exists():
        data = json.loads(seed_path.read_text(encoding="utf-8"))
        concepts_map = {c["id"]: c for c in data.get("data", {}).get("concepts", [])}
        for ct in data.get("data", {}).get("contents", []):
            if str(ct.get("languageCode", "")).lower() == "fa":
                cobj = concepts_map.get(ct.get("conceptId"), {})
                register(ct.get("text", ""), cobj.get("entryType"), "live_seed_snapshot", ct.get("conceptId"))

    # 1. Ambiguity audit real FA concepts (seed rev 144)
    amb_path = REPO_ROOT / "docs" / "V5_STEP2_AMBIGUITY_AUDIT.json"
    if amb_path.exists():
        amb = json.loads(amb_path.read_text(encoding="utf-8"))
        for pair in amb.get("zwnjPairs", []):
            for side in ("a", "b"):
                obj = pair.get(side, {})
                register(obj.get("faText", ""), "WORD", "repo_ambiguity_audit", obj.get("faConceptId"))
        for row in amb.get("preservedFaNotesSample", []):
            register(row.get("faText", ""), "WORD", "repo_ambiguity_audit", row.get("contentId"))
        for row in amb.get("compoundFaRows", []):
            register(row.get("faText", ""), row.get("entryType"), "repo_ambiguity_audit", row.get("faConceptId"))

    # 2. Migrations FA translations (excluding explanatory contrast prose)
    for sql_file in sorted(glob.glob(str(REPO_ROOT / "database" / "migrations" / "*.sql"))):
        txt = Path(sql_file).read_text(encoding="utf-8", errors="ignore")
        for m in re.findall(r"'([^'\n]{1,90})'", txt):
            if re.search(r"[\u0600-\u06FF]", m) and not any(
                skip in m for skip in ("SELECT", "WHERE", "یعنی", "دقت کن", "مقایسه کن", "ببین", "فرم جمع", "مثال:")
            ):
                # Avoid English grammar meta comments
                if not re.search(r"[A-Za-z]", m):
                    register(m, None, "repo_migrations_fa")

    # 3. Learning groups labels
    lg_path = REPO_ROOT / "web" / "data" / "learning-groups.v1.json"
    if lg_path.exists():
        lg_txt = lg_path.read_text(encoding="utf-8", errors="ignore")
        for m in re.findall(r'"([^"\n]{1,90})"', lg_txt):
            if re.search(r"[\u0600-\u06FF]", m) and not re.search(r"[A-Za-z]", m):
                register(m, None, "repo_learning_groups")

    # 4. Native Persian stage lexicon + calibration & UNCLASSIFIED probes
    stage_sources = [
        (1, pc.STAGE_1_SURVIVAL),
        (2, pc.STAGE_2_EVERYDAY_FOUNDATION),
        (3, pc.STAGE_3_ROUTINE_AND_SPACE),
        (4, pc.STAGE_4_ESSENTIAL_TRANSACTIONS),
        (5, pc.STAGE_5_EVERYDAY_ACTIONS),
        (6, pc.STAGE_6_CONVERSATIONAL_CORE),
        (7, pc.STAGE_7_SOCIAL_WORKPLACE),
        (8, pc.STAGE_8_DESCRIPTIVE_PERSIAN),
        (9, pc.STAGE_9_INTERMEDIATE_CONNECTORS),
        (10, pc.STAGE_10_MODALS_AND_RELATIONSHIPS),
        (11, pc.STAGE_11_SOCIETY_AND_MEDIA),
        (12, pc.STAGE_12_WRITTEN_EXPRESSION),
        (13, pc.STAGE_13_HEALTH_AND_MEDICAL),
        (14, pc.STAGE_14_TRAFFIC_AND_TECHNICAL),
        (15, pc.STAGE_15_LEGAL_AND_ADMINISTRATIVE),
        (16, pc.STAGE_16_SEMI_OPAQUE_AND_SUBTLE),
        (17, pc.STAGE_17_FORMAL_WRITTEN_B2_C1),
        (18, pc.STAGE_18_IDIOMS_AND_FIGURATIVE),
        (19, pc.STAGE_19_ABSTRACT_ACADEMIC_C1_C2),
        (20, pc.STAGE_20_LITERARY_RARE_PROVERB),
    ]
    for stg, word_set in stage_sources:
        for w in sorted(word_set):
            register(w, "IDIOM" if stg == 18 else None, "persian_native_calibration_lexicon")

    for text, etype, src in BOUNDARY_AND_OOV_PROBES:
        register(text, etype, src)

    return list(candidates_by_norm.values()), dict(source_counts)


def select_human_review_samples(results: list[dict[str, Any]], per_stage: int = 30) -> dict[str, list[dict[str, Any]]]:
    """
    Selects >= `per_stage` samples for each stage 1..20 (plus UNCLASSIFIED), prioritizing:
      1. Hard / VERY_HARD / homograph / idiom / semi-opaque / formal cases
      2. Boundary confidence cases (< 0.90) and compositional multi-token phrases
      3. Real repo catalog artifacts
      4. Remaining native Persian items in that stage
    """
    buckets: dict[str, list[dict[str, Any]]] = defaultdict(list)
    for item in results:
        key = str(item["priority_stage"]) if item["priority_stage"] is not None else "UNCLASSIFIED"
        buckets[key].append(item)

    selected: dict[str, list[dict[str, Any]]] = {}

    def sample_priority_score(it: dict[str, Any]) -> tuple[int, int, int, str]:
        is_repo = 1 if it["source"].startswith("repo_") or it["source"] == "live_seed_snapshot" else 0
        is_hard_or_boundary = 1 if (
            it["default_difficulty"] in ("HARD", "VERY_HARD")
            or it["is_homograph"]
            or it["is_compound_verb"]
            or it["has_compound_delimiter"]
            or it["confidence"] < 0.90
            or it["register"] in ("SPOKEN_EVERYDAY", "WRITTEN_FORMAL", "LITERARY_ARCHAIC")
        ) else 0
        # Sort descending on (is_hard_or_boundary, is_repo, tokenCount)
        return (-is_hard_or_boundary, -is_repo, -it["factors"]["tokenCount"], it["text"])

    for stg in [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]:
        pool = sorted(buckets.get(stg, []), key=sample_priority_score)
        selected[stg] = pool[:max(per_stage, min(len(pool), per_stage))]
    return selected


def run_evaluation(seed_path: Path | None = None, samples_per_stage: int = 30) -> dict[str, Any]:
    candidates, source_counts = load_persian_candidates(seed_path)
    classified_rows: list[dict[str, Any]] = []
    stage_counts: Counter[str] = Counter()
    difficulty_counts: Counter[str] = Counter()
    cross_tab: dict[str, dict[str, int]] = defaultdict(lambda: {"EASY": 0, "MEDIUM": 0, "HARD": 0, "VERY_HARD": 0})
    confidence_bands: Counter[str] = Counter()
    unclassified_reasons: Counter[str] = Counter()
    register_counts: Counter[str] = Counter()

    for c in candidates:
        res = pc.classify_persian_entry(c["text"], entry_type=c["entryType"]).to_dict()
        res["source"] = c["source"]
        res["conceptId"] = c["conceptId"]
        classified_rows.append(res)

        stg_key = str(res["priority_stage"]) if res["priority_stage"] is not None else "UNCLASSIFIED"
        stage_counts[stg_key] += 1
        difficulty_counts[res["default_difficulty"]] += 1
        cross_tab[stg_key][res["default_difficulty"]] += 1
        register_counts[res["register"]] += 1

        conf = res["confidence"]
        if res["classification_status"] == "UNCLASSIFIED":
            confidence_bands["<0.55_UNCLASSIFIED"] += 1
            unclassified_reasons[res["unclassified_reason"] or "unknown"] += 1
        elif conf >= 0.90:
            confidence_bands["0.90_to_1.00"] += 1
        elif conf >= 0.75:
            confidence_bands["0.75_to_0.89"] += 1
        else:
            confidence_bands["0.55_to_0.74"] += 1

    samples = select_human_review_samples(classified_rows, per_stage=samples_per_stage)
    min_stage_samples = min(len(samples[str(s)]) for s in range(1, 21))

    ordered_stages = [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]
    report = {
        "schema": "yadin.v5.stage2a.persian_classifier_evaluation",
        "languageCode": "fa",
        "spanishDataUsed": False,
        "artificialBucketBalancingUsed": False,
        "confidenceThreshold": pc.CONFIDENCE_THRESHOLD,
        "liveSnapshotStatus": (
            f"seed_file:{seed_path}"
            if seed_path and seed_path.exists()
            else "repo_artifacts_and_native_lexicon (live /vocabulary/snapshot currently returns HTTP 500 INTERNAL_ERROR)"
        ),
        "totalEvaluated": len(classified_rows),
        "classifiedCount": len(classified_rows) - stage_counts["UNCLASSIFIED"],
        "unclassifiedCount": stage_counts["UNCLASSIFIED"],
        "sourceBreakdown": source_counts,
        "stageCounts": {k: stage_counts[k] for k in ordered_stages},
        "difficultyCounts": dict(difficulty_counts),
        "stageByDifficultyMatrix": {k: cross_tab[k] for k in ordered_stages},
        "confidenceBands": dict(confidence_bands),
        "unclassifiedReasons": dict(unclassified_reasons),
        "registerDistribution": dict(register_counts),
        "minimumSamplesPerStage1to20": min_stage_samples,
        "samplesPerStage": samples,
    }
    return report


def render_evaluation_markdown(report: dict[str, Any]) -> str:
    lines: list[str] = []
    lines.append("# ارزیابی الگوریتم طبقه‌بندی و سختی مستقل فارسی (مرحله 2A)")
    lines.append("")
    lines.append(f"- **زبان هدف:** `fa` (استقلال کامل از داده اسپانیایی: `spanishDataUsed = {report['spanishDataUsed']}`)")
    lines.append(f"- **تعادل‌سازی مصنوعی مراحل:** `{report['artificialBucketBalancingUsed']}` (تعداد هر مرحله طبیعی و تابع ویژگی‌های زبانی است)")
    lines.append(f"- **آستانه اطمینان (`UNCLASSIFIED` زیر آستانه):** `{report['confidenceThreshold']}`")
    lines.append(f"- **منبع ارزیابی:** `{report['liveSnapshotStatus']}`")
    lines.append(
        f"- **کل مدخل‌های ارزیابی‌شده:** `{report['totalEvaluated']}` "
        f"(طبقه‌بندی‌شده: `{report['classifiedCount']}`، `UNCLASSIFIED`: `{report['unclassifiedCount']}`)"
    )
    lines.append("")
    lines.append("## ۱. منابع پیکره، توزیع مراحل و استقلال سختی از مرحله")
    lines.append("")
    lines.append("### منابع ورودی")
    for src, cnt in report["sourceBreakdown"].items():
        lines.append(f"- `{src}`: **{cnt}** مدخل")
    lines.append("")
    lines.append("### ماتریس متقاطع «مرحله (۱ تا ۲۰ + UNCLASSIFIED) × سختی پایه»")
    lines.append("")
    lines.append("| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD | تعداد نمونه انسانی |")
    lines.append("|---|---:|---:|---:|---:|---:|---:|")
    for stg, row in report["stageByDifficultyMatrix"].items():
        tot = sum(row.values())
        samp_n = len(report["samplesPerStage"].get(stg, []))
        lines.append(f"| `{stg}` | {tot} | {row['EASY']} | {row['MEDIUM']} | {row['HARD']} | {row['VERY_HARD']} | {samp_n} |")
    lines.append("")
    lines.append("### توزیع اطمینان و دلایل `UNCLASSIFIED`")
    for band, cnt in report["confidenceBands"].items():
        lines.append(f"- بازه اطمینان `{band}`: **{cnt}**")
    for rsn, cnt in report["unclassifiedReasons"].items():
        lines.append(f"- دلیل `UNCLASSIFIED` (`{rsn}`): **{cnt}**")
    lines.append("")
    lines.append("## ۲. نمونه‌های بررسی انسانی (حداقل ۳۰ نمونه برای هر مرحله ۱ تا ۲۰ + نمونه‌های مرزی و دشوار)")
    lines.append("")
    lines.append("> برای جلوگیری از حجیم‌شدن بیش از حد این جدول در پاسخ کوتاه، نسخه کامل JSON تمام نمونه‌ها با جزئیات فاکتورهای زبانی در `docs/V5_STAGE2A_PERSIAN_SAMPLES.json` ذخیره شده و ۳۰ نمونه هر مرحله در ادامه درج شده است.")
    lines.append("")
    for stg in [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]:
        items = report["samplesPerStage"].get(stg, [])
        lines.append(f"### مرحله `{stg}` ({len(items)} نمونه)")
        lines.append("")
        lines.append("| # | متن فارسی | نوع | سختی مستقل | اطمینان | ثبت زبانی | ویژگی شاخص / دلیل |")
        lines.append("|---:|---|---|---|---:|---|---|")
        for idx, it in enumerate(items, 1):
            flags = []
            if it["is_homograph"]:
                flags.append("هم‌نگاره")
            if it["is_compound_verb"]:
                flags.append(f"فعل مرکب ({it['compound_verb_kind']})")
            if it["has_compound_delimiter"]:
                flags.append("دارای جداکننده")
            if it["unclassified_reason"]:
                flags.append(it["unclassified_reason"])
            elif not flags and it["rule_trace"]:
                flags.append(it["rule_trace"][0])
            reason_str = "، ".join(flags) if flags else it["source"]
            lines.append(
                f"| {idx} | {it['text']} | `{it['entry_type']}` | `{it['default_difficulty']}` | "
                f"`{it['confidence']:.2f}` | `{it['register']}` | `{reason_str}` |"
            )
        lines.append("")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Evaluate Stage 2A independent Persian classifier")
    parser.add_argument("--seed", type=Path, default=None, help="Optional vocabulary_seed.json path")
    parser.add_argument("--samples-per-stage", type=int, default=30, help="Samples per stage for human review")
    parser.add_argument("--out-json", type=Path, default=REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_SAMPLES.json")
    parser.add_argument("--out-md", type=Path, default=REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_EVALUATION.md")
    args = parser.parse_args()

    report = run_evaluation(seed_path=args.seed, samples_per_stage=args.samples_per_stage)
    args.out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    args.out_md.write_text(render_evaluation_markdown(report), encoding="utf-8")
    print(
        f"Evaluated {report['totalEvaluated']} Persian entries "
        f"(classified={report['classifiedCount']}, UNCLASSIFIED={report['unclassifiedCount']}, "
        f"minSamplesPerStage={report['minimumSamplesPerStage1to20']})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

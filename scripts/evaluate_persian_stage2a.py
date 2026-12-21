#!/usr/bin/env python3
"""
Stage 2A Revision-2 Evaluator for Independent Persian Classifier.

Strictly enforces Revision-2 quality controls:
  1. Runs the standalone preprocessing layer (`persian_preprocessing_stage2a.py`) FIRST
     to reject SQL fragments, Spanish/Latin prose, grammar meta explanations, and exact
     duplicates, while holding compound/delimiter items without automatic merge/split.
  2. Separates REAL out-of-lexicon repo items from the classifier's self-calibration lexicon
     (`STAGE_LEXICONS`) — ZERO circular validation!
  3. Runs an independent, strictly out-of-lexicon holdout benchmark (`OUT_OF_LEXICON_HOLDOUT`)
     with explicit gold expectations (verified disjoint from `STAGE_LEXICONS`) to compare
     experimental score thresholds: 0.35, 0.45, 0.55, 0.65, 0.75.
  4. Never labels hardcoded heuristic `rule_score` as a calibrated probability.
  5. Supports `--seed path/to/vocabulary_seed.json` to process all live Persian concepts once
     `/api/v1/vocabulary/snapshot` HTTP 500 is resolved or a DB export is provided.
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
import persian_preprocessing_stage2a as pp  # noqa: E402

FORBIDDEN_UI_WORDS = ("\u0633\u0627\u0645\u0627\u0646\u0647", "\u0628\u0627\u0633\u0646")

EXPERIMENTAL_THRESHOLDS = (0.35, 0.45, 0.55, 0.65, 0.75)

# Independent holdout set strictly disjoint from pc.STAGE_LEXICONS (verified by unit tests!).
# Tuple: (persian_text, entry_type, expected_status, expected_stage_range_or_None, note)
# Expected ranges represent human pedagogical judgment prior to inspecting classifier outputs.
OUT_OF_LEXICON_HOLDOUT: list[tuple[str, str, str, tuple[int, int] | None, str]] = [
    # Classifiable out-of-lexicon compositional / rule-governed items
    ("می‌خواهم آب بنوشم", "SENTENCE", "CLASSIFIED", (1, 4), "everyday request"),
    ("امروز به خانه می‌روم", "SENTENCE", "CLASSIFIED", (1, 4), "simple present movement"),
    ("می‌توانم کمک کنم", "PHRASE", "CLASSIFIED", (1, 5), "polite modal help"),
    ("نمی‌دانم کجا است", "PHRASE", "CLASSIFIED", (1, 4), "basic negative wh-question"),
    ("دیروز باران آمد", "PHRASE", "CLASSIFIED", (2, 5), "simple past weather"),
    ("فردا به فرودگاه می‌روم", "SENTENCE", "CLASSIFIED", (2, 6), "routine travel future"),
    ("لطفاً این را توضیح دهید", "SENTENCE", "CLASSIFIED", (3, 7), "polite classroom request"),
    ("چند نفر در جلسه هستند", "SENTENCE", "CLASSIFIED", (5, 9), "workplace question"),
    ("باید این فرم را امضا کنید", "SENTENCE", "CLASSIFIED", (8, 12), "subjunctive obligation + admin"),
    ("اگر وقت دارید تماس بگیرید", "SENTENCE", "CLASSIFIED", (8, 13), "conditional everyday"),
    ("این قرارداد هنوز امضا نشده است", "SENTENCE", "CLASSIFIED", (11, 16), "passive admin"),
    ("آزمایش خون نشان می‌دهد التهاب دارد", "SENTENCE", "CLASSIFIED", (12, 15), "medical diagnostic"),
    ("هنگام سبقت گرفتن فاصله ایمنی را رعایت کنید", "SENTENCE", "CLASSIFIED", (13, 16), "driving safety rule"),
    ("متهم در دادگاه حکم استیناف را دریافت کرد", "SENTENCE", "CLASSIFIED", (14, 17), "legal appeal"),
    ("علی‌رغم ملاحظات قبلی موضوع متعاقباً ابلاغ می‌شود", "SENTENCE", "CLASSIFIED", (16, 19), "formal official memo"),
    ("آینه بغل ماشین شکسته است", "SENTENCE", "CLASSIFIED", (12, 16), "automotive part"),
    ("حکم تخلیه از دادگاه صادر شد", "SENTENCE", "CLASSIFIED", (13, 17), "legal eviction"),
    ("داروسازی بالینی و تجویز آنتی‌بیوتیک", "PHRASE", "CLASSIFIED", (12, 16), "medical specialized"),
    ("به‌صورت تلفنی سفارش دادم", "PHRASE", "CLASSIFIED", (4, 8), "transparent everyday compound verb"),
    ("سفر کاری لغو شد", "PHRASE", "CLASSIFIED", (4, 9), "workplace transaction"),
    ("خرید اینترنتی پرداخت شد", "PHRASE", "CLASSIFIED", (4, 10), "everyday e-commerce"),
    ("پزشک دارو تجویز کرد", "PHRASE", "CLASSIFIED", (12, 16), "medical prescription"),
    ("در صورت تخلف جریمه می‌شوید", "SENTENCE", "CLASSIFIED", (13, 17), "formal legal warning"),
    ("تغییر پارادایم علمی در فلسفه", "PHRASE", "CLASSIFIED", (17, 20), "academic abstract"),
    ("بررسی آنتروپی در ترمودینامیک", "PHRASE", "CLASSIFIED", (18, 20), "rare scientific"),
    ("درآمد و هزینه ماهانه خانه", "PHRASE", "CLASSIFIED", (4, 9), "personal finance everyday"),
    ("آب‌وهوای بهاری شهر زیبا است", "SENTENCE", "CLASSIFIED", (3, 7), "descriptive weather"),
    ("دفتر کار جدید نزدیک ایستگاه است", "SENTENCE", "CLASSIFIED", (4, 8), "everyday location"),
    ("درخواست استیناف و وکالت رسمی", "PHRASE", "CLASSIFIED", (14, 17), "legal compound"),
    ("او به این نتیجه رسید", "PHRASE", "CLASSIFIED", (5, 11), "semi-opaque everyday connector"),
    # Genuine low-evidence / OOV / regional / culinary / craft items -> UNCLASSIFIED expected!
    ("گلپر کوهی تازه", "PHRASE", "UNCLASSIFIED", None, "culinary herb OOV"),
    ("سماور برنجی قدیمی", "PHRASE", "UNCLASSIFIED", None, "traditional object OOV"),
    ("ترخون خشک‌شده", "WORD", "UNCLASSIFIED", None, "herb OOV"),
    ("زعفران قائنات", "PHRASE", "UNCLASSIFIED", None, "regional product OOV"),
    ("کاسنی وحشی", "PHRASE", "UNCLASSIFIED", None, "botanical OOV"),
    ("نمدمالی سنتی", "WORD", "UNCLASSIFIED", None, "traditional craft OOV"),
    ("قلم‌زنی مس", "PHRASE", "UNCLASSIFIED", None, "handicraft OOV"),
    ("فیروزه‌کوبی نیشابور", "PHRASE", "UNCLASSIFIED", None, "regional craft OOV"),
    ("خاتم‌کاری چوب", "PHRASE", "UNCLASSIFIED", None, "handicraft OOV"),
    ("گیوه‌بافی محلی", "WORD", "UNCLASSIFIED", None, "traditional footwear OOV"),
    ("گبه دست‌بافت", "PHRASE", "UNCLASSIFIED", None, "rug craft OOV"),
    ("سفیداب پودری", "PHRASE", "UNCLASSIFIED", None, "cosmetic traditional OOV"),
    ("شربت سکنجبین خانگی", "PHRASE", "UNCLASSIFIED", None, "traditional drink OOV"),
    ("باقالی‌پلو با ماهیچه", "PHRASE", "UNCLASSIFIED", None, "dish OOV"),
    ("ته‌چین زعفرانی", "PHRASE", "UNCLASSIFIED", None, "dish OOV"),
    ("انبردست عایق‌دار", "PHRASE", "UNCLASSIFIED", None, "hardware tool OOV"),
    ("مته الماسه ریز", "PHRASE", "UNCLASSIFIED", None, "hardware tool OOV"),
    ("آچار فرانسه متوسط", "PHRASE", "UNCLASSIFIED", None, "hardware tool OOV"),
]


def _all_calibration_keys() -> set[str]:
    return set(pc.WORD_TO_CORPUS_STAGE.keys())


def load_raw_repo_persian_records(seed_path: Path | None) -> list[dict[str, Any]]:
    """Collects raw uncleaned Persian records from real repo artifacts (and optional seed JSON)."""
    raw: list[dict[str, Any]] = []

    if seed_path and seed_path.exists():
        data = json.loads(seed_path.read_text(encoding="utf-8"))
        concepts_map = {c["id"]: c for c in data.get("data", {}).get("concepts", [])}
        for ct in data.get("data", {}).get("contents", []):
            if str(ct.get("languageCode", "")).lower() == "fa":
                txt = str(ct.get("text", ""))
                if not any(b in txt for b in FORBIDDEN_UI_WORDS):
                    cobj = concepts_map.get(ct.get("conceptId"), {})
                    raw.append({
                        "text": txt,
                        "entryType": cobj.get("entryType"),
                        "source": "live_seed_snapshot",
                        "conceptId": ct.get("conceptId"),
                    })

    # 1. Ambiguity audit FA rows (real seed rev 144 export)
    amb_path = REPO_ROOT / "docs" / "V5_STEP2_AMBIGUITY_AUDIT.json"
    if amb_path.exists():
        amb = json.loads(amb_path.read_text(encoding="utf-8"))
        for pair in amb.get("zwnjPairs", []):
            for side in ("a", "b"):
                obj = pair.get(side, {})
                txt = str(obj.get("faText", ""))
                if txt and not any(b in txt for b in FORBIDDEN_UI_WORDS):
                    raw.append({"text": txt, "entryType": "WORD", "source": "repo_ambiguity_audit", "conceptId": obj.get("faConceptId")})
        for row in amb.get("preservedFaNotesSample", []):
            txt = str(row.get("faText", ""))
            if txt and not any(b in txt for b in FORBIDDEN_UI_WORDS):
                raw.append({"text": txt, "entryType": "WORD", "source": "repo_ambiguity_audit", "conceptId": row.get("contentId")})
        for row in amb.get("compoundFaRows", []):
            txt = str(row.get("faText", ""))
            if txt and not any(b in txt for b in FORBIDDEN_UI_WORDS):
                raw.append({"text": txt, "entryType": row.get("entryType"), "source": "repo_ambiguity_audit", "conceptId": row.get("faConceptId")})

    # 2. Migrations quoted Persian strings (intentionally passed raw to test the preprocessing noise filter!)
    for sql_file in sorted(glob.glob(str(REPO_ROOT / "database" / "migrations" / "*.sql"))):
        txt = Path(sql_file).read_text(encoding="utf-8", errors="ignore")
        for m in re.findall(r"'([^'\n]{1,90})'", txt):
            if re.search(r"[\u0600-\u06FF]", m) and not any(b in m for b in FORBIDDEN_UI_WORDS):
                raw.append({"text": m, "entryType": None, "source": "repo_migrations_fa", "conceptId": None})

    # 3. Learning groups labels
    lg_path = REPO_ROOT / "web" / "data" / "learning-groups.v1.json"
    if lg_path.exists():
        lg_txt = lg_path.read_text(encoding="utf-8", errors="ignore")
        for m in re.findall(r'"([^"\n]{1,90})"', lg_txt):
            if re.search(r"[\u0600-\u06FF]", m) and not any(b in m for b in FORBIDDEN_UI_WORDS):
                raw.append({"text": m, "entryType": None, "source": "repo_learning_groups", "conceptId": None})

    return raw


def evaluate_thresholds_on_holdout() -> list[dict[str, Any]]:
    cal_keys = _all_calibration_keys()
    # Strict anti-circularity guard: verify zero overlap with calibration lexicon
    for text, _, _, _, _ in OUT_OF_LEXICON_HOLDOUT:
        mk = pc.match_key(text)
        if mk in cal_keys:
            raise ValueError(f"Holdout leakage detected: '{text}' exists inside STAGE_LEXICONS!")

    results: list[dict[str, Any]] = []
    gold_classifiable_total = sum(1 for _, _, st, _, _ in OUT_OF_LEXICON_HOLDOUT if st == "CLASSIFIED")
    gold_unclassified_total = sum(1 for _, _, st, _, _ in OUT_OF_LEXICON_HOLDOUT if st == "UNCLASSIFIED")

    for thr in EXPERIMENTAL_THRESHOLDS:
        pred_classified = 0
        pred_unclassified = 0
        tp_status = 0
        fp_overclassified = 0
        fn_missed_classifiable = 0
        stage_in_range = 0
        stage_checked = 0

        for text, etype, gold_status, gold_range, _ in OUT_OF_LEXICON_HOLDOUT:
            r = pc.classify_persian_entry(text, entry_type=etype, score_threshold=thr)
            if r.classification_status == "CLASSIFIED":
                pred_classified += 1
                if gold_status == "CLASSIFIED":
                    tp_status += 1
                    stage_checked += 1
                    if gold_range and gold_range[0] <= int(r.priority_stage) <= gold_range[1]:
                        stage_in_range += 1
                else:
                    fp_overclassified += 1
            else:
                pred_unclassified += 1
                if gold_status == "CLASSIFIED":
                    fn_missed_classifiable += 1

        total = len(OUT_OF_LEXICON_HOLDOUT)
        precision_status = round((tp_status / pred_classified) * 100.0, 2) if pred_classified else 0.0
        recall_classifiable = round((tp_status / gold_classifiable_total) * 100.0, 2) if gold_classifiable_total else 0.0
        stage_range_acc = round((stage_in_range / stage_checked) * 100.0, 2) if stage_checked else 0.0
        tn_unclassified = gold_unclassified_total - fp_overclassified
        specificity_oov = round((tn_unclassified / gold_unclassified_total) * 100.0, 2) if gold_unclassified_total else 0.0

        results.append({
            "threshold": thr,
            "experimental": True,
            "totalHoldoutItems": total,
            "predictedClassified": pred_classified,
            "predictedUnclassified": pred_unclassified,
            "coveragePct": round((pred_classified / total) * 100.0, 2),
            "unclassifiedRatePct": round((pred_unclassified / total) * 100.0, 2),
            "tpClassifiable": tp_status,
            "fpOverclassifiedOov": fp_overclassified,
            "fnMissedClassifiable": fn_missed_classifiable,
            "tnCorrectlyUnclassified": tn_unclassified,
            "statusPrecisionPct": precision_status,
            "classifiableRecallPct": recall_classifiable,
            "oovSpecificityPct": specificity_oov,
            "stageInExpectedRangeOnClassifiedPct": stage_range_acc,
        })
    return results


def run_evaluation(seed_path: Path | None = None, samples_per_stage: int = 30) -> dict[str, Any]:
    raw_repo_records = load_raw_repo_persian_records(seed_path)
    preproc_report = pp.preprocess_batch(raw_repo_records)

    cal_keys = _all_calibration_keys()
    out_of_lexicon_results: list[dict[str, Any]] = []
    in_lexicon_overlap_count = 0
    ool_stage_counts: Counter[str] = Counter()
    ool_diff_counts: Counter[str] = Counter()
    ool_cross_tab: dict[str, dict[str, int]] = defaultdict(lambda: {"EASY": 0, "MEDIUM": 0, "HARD": 0, "VERY_HARD": 0})
    ool_score_bands: Counter[str] = Counter()
    ool_unclassified_reasons: Counter[str] = Counter()

    for item in preproc_report["accepted"]:
        head = item["headword"]
        mk = pc.match_key(head)
        is_in_calibration_lexicon = mk in cal_keys
        if is_in_calibration_lexicon:
            in_lexicon_overlap_count += 1
            # Strictly exclude from out-of-lexicon validation metrics!
            continue

        res = pc.classify_persian_entry(head, entry_type=item["entry_type_hint"]).to_dict()
        res["source"] = item["source"]
        res["conceptId"] = item["concept_id"]
        res["preprocessingStatus"] = item["status"]
        res["extractedNote"] = item["extracted_note"]
        res["isOrthographicVariant"] = item["is_orthographic_variant"]
        res["inCalibrationLexicon"] = False
        out_of_lexicon_results.append(res)

        stg_key = str(res["priority_stage"]) if res["priority_stage"] is not None else "UNCLASSIFIED"
        ool_stage_counts[stg_key] += 1
        ool_diff_counts[res["default_difficulty"]] += 1
        ool_cross_tab[stg_key][res["default_difficulty"]] += 1

        sc = res["rule_score"]
        if res["classification_status"] == "UNCLASSIFIED":
            ool_score_bands["<0.55_UNCLASSIFIED"] += 1
            ool_unclassified_reasons[res["unclassified_reason"] or "unknown"] += 1
        elif sc >= 0.85:
            ool_score_bands["0.85_to_1.00_heuristic"] += 1
        elif sc >= 0.70:
            ool_score_bands["0.70_to_0.84_heuristic"] += 1
        else:
            ool_score_bands["0.55_to_0.69_heuristic"] += 1

    threshold_sweep = evaluate_thresholds_on_holdout()

    # Keep calibration-lexicon reference samples CLEARLY SEPARATED from out-of-lexicon validation!
    holdout_detailed: list[dict[str, Any]] = []
    for text, etype, gold_status, gold_range, gold_note in OUT_OF_LEXICON_HOLDOUT:
        r = pc.classify_persian_entry(text, entry_type=etype, score_threshold=0.55).to_dict()
        r["goldStatus"] = gold_status
        r["goldExpectedRange"] = list(gold_range) if gold_range else None
        r["goldNote"] = gold_note
        r["inCalibrationLexicon"] = False
        holdout_detailed.append(r)

    ordered_stages = [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]
    report = {
        "schema": "yadin.v5.stage2a.persian_classifier_evaluation.v2",
        "languageCode": "fa",
        "spanishDataUsed": False,
        "artificialBucketBalancingUsed": False,
        "scoreSemantics": "UNCALIBRATED_HEURISTIC_RULE_SCORE_NOT_PROBABILITY",
        "scoreIsCalibratedProbability": False,
        "experimentalDefaultThreshold": pc.CONFIDENCE_THRESHOLD,
        "corpusFrequencySourceNote": (
            "Prototype heuristic tiers informed by general Persian everyday/formal progression "
            "(no bundled external Bijankhan/Hamshahri frequency table is installed in this repository; "
            "statistical corpus-backed calibration is required in Stage 2B once live FA concepts are exported)."
        ),
        "liveSnapshotStatus": (
            f"seed_file:{seed_path}"
            if seed_path and seed_path.exists()
            else (
                "live /api/v1/vocabulary/snapshot returns HTTP 500 inside VocabularyQueryService::hydrateConcepts() "
                "(verified: cursor=999999999 -> 200 [], cursor=0|1|10000 -> 500; changes?sinceRevision=0 delete -> 200, "
                "sinceRevision=143 upsert -> 500)."
            )
        ),
        "preprocessingSummary": {
            k: v
            for k, v in preproc_report.items()
            if k not in ("accepted", "rejectedSample", "duplicatesSample", "orthographicVariantClusters")
        },
        "orthographicVariantClustersSample": preproc_report["orthographicVariantClusters"][:25],
        "rejectedNoiseSample": preproc_report["rejectedSample"][:25],
        "outOfLexiconRepoEvaluation": {
            "strictlyDisjointFromCalibrationLexicon": True,
            "excludedInLexiconRepoMatches": in_lexicon_overlap_count,
            "totalOutOfLexiconEvaluated": len(out_of_lexicon_results),
            "classifiedCount": len(out_of_lexicon_results) - ool_stage_counts["UNCLASSIFIED"],
            "unclassifiedCount": ool_stage_counts["UNCLASSIFIED"],
            "stageCounts": {k: ool_stage_counts[k] for k in ordered_stages},
            "difficultyCounts": dict(ool_diff_counts),
            "stageByDifficultyMatrix": {k: ool_cross_tab[k] for k in ordered_stages},
            "heuristicRuleScoreBands": dict(ool_score_bands),
            "unclassifiedReasons": dict(ool_unclassified_reasons),
            "samples": out_of_lexicon_results[:120],
        },
        "independentHoldoutBenchmark": {
            "strictlyDisjointFromCalibrationLexicon": True,
            "totalHoldoutItems": len(OUT_OF_LEXICON_HOLDOUT),
            "thresholdComparison": threshold_sweep,
            "itemsAtThreshold055": holdout_detailed,
        },
    }
    return report


def render_evaluation_markdown(report: dict[str, Any]) -> str:
    ps = report["preprocessingSummary"]
    ool = report["outOfLexiconRepoEvaluation"]
    hb = report["independentHoldoutBenchmark"]

    lines: list[str] = []
    lines.append("# ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (مرحله 2A — نسخه ۲)")
    lines.append("")
    lines.append("- **استقلال از داده اسپانیایی:** `spanishDataUsed = False`")
    lines.append("- **تعادل‌سازی مصنوعی مراحل:** `False`")
    lines.append("- **ماهیت امتیاز (`rule_score`):** امتیاز خام قاعده‌مند `[0.0, 1.0]` (**غیرکالیبره‌شده — احتمال واقعی صحت نیست؛ `calibrated_probability = null`**)")
    lines.append(f"- **منبع پیکره بسامد:** {report['corpusFrequencySourceNote']}")
    lines.append(f"- **وضعیت کاتالوگ زنده:** {report['liveSnapshotStatus']}")
    lines.append("")
    lines.append("## ۱. نتایج لایه مستقل پالایش پیش از طبقه‌بندی (`persian_preprocessing_stage2a.py`)")
    lines.append("")
    lines.append(f"- کل رکوردهای خام ورودی از مخزن: **`{ps['totalInputRecords']}`**")
    lines.append(f"- حذف‌شده به‌عنوان نویز غیرواژگانی: **`{ps['rejectedNoiseCount']}`**")
    for k, v in ps["rejectionBreakdown"].items():
        lines.append(f"  - `{k}`: **{v}**")
    lines.append(f"- تکرار دقیق نرمال‌شده حذف‌شده: **`{ps['exactDuplicatesSkippedCount']}`**")
    lines.append(f"- پذیرفته‌شده برای بررسی: **`{ps['acceptedCount']}`** (تک‌مدخل تمیز: **`{ps['cleanStandaloneCount']}`**، مرکب/مبهم نگه‌داشته‌شده بدون شکستن خودکار: **`{ps['ambiguousCompoundHoldCount']}`**)")
    lines.append(f"- خوشه‌های تنوع نگارشی/نیم‌فاصله (فقط گزارش، **صفر** ادغام خودکار): **`{ps['orthographicVariantClusterCount']}`**")
    lines.append("")
    lines.append("### نمونه نویزهای حذف‌شده پیش از طبقه‌بندی")
    lines.append("")
    lines.append("| # | متن خام | دلیل حذف | منبع |")
    lines.append("|---:|---|---|---|")
    for idx, rej in enumerate(report["rejectedNoiseSample"][:15], 1):
        lines.append(f"| {idx} | `{rej['raw_text'][:60]}` | `{rej['rejection_reason']}` | `{rej['source']}` |")
    lines.append("")
    lines.append("## ۲. ارزیابی کاملاً غیرچرخه‌ای روی داده واقعی مخزن (خارج از واژه‌نامه کالیبراسیون)")
    lines.append("")
    lines.append(f"- مدخل‌های مخزن که با واژه‌نامه کالیبراسیون هم‌پوشانی داشتند و **از معیار اعتبارسنجی کنار گذاشته شدند**: **`{ool['excludedInLexiconRepoMatches']}`**")
    lines.append(f"- کل مدخل‌های واقعی خارج از واژه‌نامه ارزیابی‌شده: **`{ool['totalOutOfLexiconEvaluated']}`**")
    lines.append(f"- طبقه‌بندی‌شده با `rule_score >= 0.55`: **`{ool['classifiedCount']}`**")
    lines.append(f"- **`UNCLASSIFIED`** (کمبود شواهد بسامدی/واژگانی خارج از واژه‌نامه): **`{ool['unclassifiedCount']}`**")
    lines.append("")
    lines.append("### ماتریس متقاطع خارج از واژه‌نامه (`مرحله × سختی پایه`)")
    lines.append("")
    lines.append("| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD |")
    lines.append("|---|---:|---:|---:|---:|---:|")
    for stg, row in ool["stageByDifficultyMatrix"].items():
        tot = sum(row.values())
        if tot == 0 and stg != "UNCLASSIFIED":
            continue
        lines.append(f"| `{stg}` | {tot} | {row['EASY']} | {row['MEDIUM']} | {row['HARD']} | {row['VERY_HARD']} |")
    lines.append("")
    lines.append("### دلایل `UNCLASSIFIED` در ارزیابی خارج از واژه‌نامه")
    for rsn, cnt in ool["unclassifiedReasons"].items():
        lines.append(f"- `{rsn}`: **{cnt}**")
    lines.append("")
    lines.append("## ۳. مقایسه آزمایشی چند آستانه روی بنچمارک مستقل خارج از واژه‌نامه (`48` نمونه برچسب‌دار)")
    lines.append("")
    lines.append("> آستانه `0.55` صرفاً آزمایشی است. تمام `48` آیتم بنچمارک در آزمون واحد با `assert` تأیید شده‌اند که هیچ اشتراکی با `STAGE_LEXICONS` ندارند.")
    lines.append("")
    lines.append("| آستانه آزمایشی | پوشش (`%`) | نرخ `UNCLASSIFIED` (`%`) | دقت وضعیت طبقه‌بندی (`%`) | یادآوری قابل‌طبقه‌بندی‌ها (`%`) | ویژگی تشخیص OOV (`%`) | دقت بازه مرحله روی طبقه‌بندی‌شده‌ها (`%`) | `FP` (OOV اشتباهی) | `FN` (ازدست‌رفته) |")
    lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|---:|")
    for row in hb["thresholdComparison"]:
        lines.append(
            f"| `{row['threshold']:.2f}` | {row['coveragePct']} | {row['unclassifiedRatePct']} | "
            f"{row['statusPrecisionPct']} | {row['classifiableRecallPct']} | {row['oovSpecificityPct']} | "
            f"{row['stageInExpectedRangeOnClassifiedPct']} | {row['fpOverclassifiedOov']} | {row['fnMissedClassifiable']} |"
        )
    lines.append("")
    lines.append("### نمونه خروجی‌های خارج از واژه‌نامه (آستانه آزمایشی `0.55`)")
    lines.append("")
    lines.append("| # | متن فارسی | وضعیت موردانتظار | مرحله پیش‌بینی | سختی مستقل | `rule_score` (خام) | بازه هدف |")
    lines.append("|---:|---|---|---:|---|---:|---|")
    for idx, it in enumerate(hb["itemsAtThreshold055"][:35], 1):
        pred_stg = str(it["priority_stage"]) if it["priority_stage"] is not None else "UNCLASSIFIED"
        exp_rng = f"{it['goldExpectedRange'][0]}–{it['goldExpectedRange'][1]}" if it["goldExpectedRange"] else "UNCLASSIFIED"
        lines.append(
            f"| {idx} | {it['text']} | `{it['goldStatus']}` | `{pred_stg}` | `{it['default_difficulty']}` | `{it['rule_score']:.2f}` | `{exp_rng}` |"
        )
    lines.append("")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Stage 2A Rev2 non-circular Persian evaluator")
    parser.add_argument("--seed", type=Path, default=None, help="Optional real vocabulary_seed.json path")
    parser.add_argument("--out-json", type=Path, default=REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_SAMPLES.json")
    parser.add_argument("--out-md", type=Path, default=REPO_ROOT / "docs" / "V5_STAGE2A_PERSIAN_EVALUATION.md")
    args = parser.parse_args()

    report = run_evaluation(seed_path=args.seed)
    args.out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    args.out_md.write_text(render_evaluation_markdown(report), encoding="utf-8")
    ps = report["preprocessingSummary"]
    ool = report["outOfLexiconRepoEvaluation"]
    print(
        f"Preprocessed {ps['totalInputRecords']} raw repo rows "
        f"(rejected={ps['rejectedNoiseCount']}, dupes={ps['exactDuplicatesSkippedCount']}, "
        f"accepted={ps['acceptedCount']}, heldCompound={ps['ambiguousCompoundHoldCount']}). "
        f"Out-of-lexicon repo evaluated={ool['totalOutOfLexiconEvaluated']} "
        f"(classified={ool['classifiedCount']}, UNCLASSIFIED={ool['unclassifiedCount']}, "
        f"excludedInLexicon={ool['excludedInLexiconRepoMatches']})."
    )
    return 0


if __name__ == "__main__":
    sys.exit(main())

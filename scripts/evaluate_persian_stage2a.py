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

# Previous v2 holdout keys recorded explicitly so v3 stays 100% disjoint from earlier evaluation items.
PREVIOUS_V2_HOLDOUT_ITEMS: tuple[str, ...] = (
    "می‌خواهم آب بنوشم", "امروز به خانه می‌روم", "می‌توانم کمک کنم", "نمی‌دانم کجا است",
    "دیروز باران آمد", "فردا به فرودگاه می‌روم", "لطفاً این را توضیح دهید", "چند نفر در جلسه هستند",
    "باید این فرم را امضا کنید", "اگر وقت دارید تماس بگیرید", "این قرارداد هنوز امضا نشده است",
    "آزمایش خون نشان می‌دهد التهاب دارد", "هنگام سبقت گرفتن فاصله ایمنی را رعایت کنید",
    "متهم در دادگاه حکم استیناف را دریافت کرد", "علی‌رغم ملاحظات قبلی موضوع متعاقباً ابلاغ می‌شود",
    "آینه بغل ماشین شکسته است", "حکم تخلیه از دادگاه صادر شد", "داروسازی بالینی و تجویز آنتی‌بیوتیک",
    "به‌صورت تلفنی سفارش دادم", "سفر کاری لغو شد", "خرید اینترنتی پرداخت شد", "پزشک دارو تجویز کرد",
    "در صورت تخلف جریمه می‌شوید", "تغییر پارادایم علمی در فلسفه", "بررسی آنتروپی در ترمودینامیک",
    "درآمد و هزینه ماهانه خانه", "آب‌وهوای بهاری شهر زیبا است", "دفتر کار جدید نزدیک ایستگاه است",
    "درخواست استیناف و وکالت رسمی", "او به این نتیجه رسید", "گلپر کوهی تازه", "سماور برنجی قدیمی",
    "ترخون خشک‌شده", "زعفران قائنات", "کاسنی وحشی", "نمدمالی سنتی", "قلم‌زنی مس",
    "فیروزه‌کوبی نیشابور", "خاتم‌کاری چوب", "گیوه‌بافی محلی", "گبه دست‌بافت", "سفیداب پودری",
    "شربت سکنجبین خانگی", "باقالی‌پلو با ماهیچه", "ته‌چین زعفرانی", "انبردست عایق‌دار",
    "مته الماسه ریز", "آچار فرانسه متوسط",
)

# Fresh v3 draft benchmark — strictly disjoint from pc.STAGE_LEXICONS AND PREVIOUS_V2_HOLDOUT_ITEMS.
# Status: DRAFT_PENDING_HUMAN_REVIEW (NOT definitive human validation until real human reviewers sign off).
# Tuple: (persian_text, entry_type, expected_status, target_stage_or_None, expected_range_or_None, note)
OUT_OF_LEXICON_HOLDOUT: list[tuple[str, str, str, int | None, tuple[int, int] | None, str]] = [
    # Classifiable compositional / domain-governed items (30 items)
    ("ببخشید ساعت چند است", "SENTENCE", "CLASSIFIED", 2, (1, 4), "basic time question"),
    ("من گرسنه هستم", "SENTENCE", "CLASSIFIED", 1, (1, 3), "basic physical state"),
    ("این صندلی خالی است", "SENTENCE", "CLASSIFIED", 2, (1, 4), "simple demonstrative"),
    ("او برادر کوچک من است", "SENTENCE", "CLASSIFIED", 2, (1, 4), "family intro"),
    ("اتوبوس الان می‌آید", "SENTENCE", "CLASSIFIED", 3, (1, 5), "present transit"),
    ("نان تازه خریدیم", "PHRASE", "CLASSIFIED", 3, (2, 5), "simple past shopping"),
    ("پنجره اتاق باز است", "SENTENCE", "CLASSIFIED", 3, (2, 5), "home description"),
    ("شماره تلفن شما چیست", "SENTENCE", "CLASSIFIED", 3, (2, 6), "polite contact query"),
    ("جلسه ساعت ده شروع می‌شود", "SENTENCE", "CLASSIFIED", 6, (4, 8), "schedule announcement"),
    ("پاسپورت من گم شده است", "SENTENCE", "CLASSIFIED", 7, (5, 10), "travel emergency"),
    ("فقط با کارت پرداخت می‌کنم", "SENTENCE", "CLASSIFIED", 6, (4, 9), "everyday payment"),
    ("نباید اینجا پارک کنید", "SENTENCE", "CLASSIFIED", 8, (6, 11), "modal prohibition"),
    ("اگر باران ببارد نمی‌رویم", "SENTENCE", "CLASSIFIED", 9, (7, 12), "conditional negative"),
    ("گزارش مالی هفته گذشته آماده شد", "SENTENCE", "CLASSIFIED", 10, (8, 13), "office passive past"),
    ("بیمار نیاز به جراحی فوری دارد", "SENTENCE", "CLASSIFIED", 13, (11, 15), "clinical urgent care"),
    ("نتیجه آزمایش فردا ارسال می‌شود", "SENTENCE", "CLASSIFIED", 12, (10, 15), "medical passive"),
    ("چراغ راهنمایی قرمز شد", "SENTENCE", "CLASSIFIED", 11, (9, 14), "traffic event"),
    ("راننده موظف به بستن کمربند است", "SENTENCE", "CLASSIFIED", 13, (11, 16), "driving regulation"),
    ("قرارداد اجاره برای یک سال تمدید شد", "SENTENCE", "CLASSIFIED", 13, (11, 16), "housing lease passive"),
    ("شکایت رسمی به دادگاه ارائه شد", "SENTENCE", "CLASSIFIED", 14, (12, 17), "legal filing"),
    ("این بند قرارداد قابل فسخ است", "SENTENCE", "CLASSIFIED", 15, (13, 18), "legal contract clause"),
    ("با عنایت به مصوبه اخیر مهلت تمدید گردید", "SENTENCE", "CLASSIFIED", 17, (15, 19), "formal bureaucratic decree"),
    ("بدین‌وسیله مراتب قدردانی خود را اعلام می‌داریم", "SENTENCE", "CLASSIFIED", 18, (16, 20), "official letter formula"),
    ("ارزیابی همبستگی متغیرها در رگرسیون خطی", "PHRASE", "CLASSIFIED", 17, (15, 20), "statistics academic"),
    ("واکنش اکسیداسیون در شیمی آلی", "PHRASE", "CLASSIFIED", 18, (16, 20), "scientific chemistry"),
    ("تحلیل معرفت‌شناختی متن کلاسیک", "PHRASE", "CLASSIFIED", 19, (17, 20), "philosophy specialized"),
    ("تورم سالانه بر قدرت خرید اثر گذاشت", "SENTENCE", "CLASSIFIED", 11, (8, 14), "economics news"),
    ("کارت بانکی من مسدود شده است", "SENTENCE", "CLASSIFIED", 9, (6, 12), "banking issue"),
    ("بلیت قطار را اینترنتی رزرو کردم", "SENTENCE", "CLASSIFIED", 6, (4, 9), "everyday booking"),
    ("لطفا قبض برق را پرداخت کنید", "SENTENCE", "CLASSIFIED", 7, (5, 10), "utility bill request"),
    # Genuine low-evidence / OOV / regional / culinary / tool items -> UNCLASSIFIED expected (18 items)
    ("آویشن شیرازی تازه", "PHRASE", "UNCLASSIFIED", None, None, "regional herb OOV"),
    ("کوزه سفالی لعاب‌دار", "PHRASE", "UNCLASSIFIED", None, None, "craft pottery OOV"),
    ("زنجبیل پرورده", "PHRASE", "UNCLASSIFIED", None, None, "specialty food OOV"),
    ("هل سبز اکبر", "PHRASE", "UNCLASSIFIED", None, None, "spice variety OOV"),
    ("گل‌گاوزبان کوهی", "PHRASE", "UNCLASSIFIED", None, None, "herbal tea OOV"),
    ("میناکاری اصفهان", "PHRASE", "UNCLASSIFIED", None, None, "regional craft OOV"),
    ("معرق‌کاری چوب گردو", "PHRASE", "UNCLASSIFIED", None, None, "woodwork craft OOV"),
    ("سرمه‌دوزی سنتی", "WORD", "UNCLASSIFIED", None, None, "embroidery craft OOV"),
    ("پته‌دوزی کرمان", "PHRASE", "UNCLASSIFIED", None, None, "regional textile OOV"),
    ("جاجیم پشمی رنگارنگ", "PHRASE", "UNCLASSIFIED", None, None, "woven rug OOV"),
    ("حنا برگ خشک", "PHRASE", "UNCLASSIFIED", None, None, "botanical powder OOV"),
    ("عرقیات گیاهی کاشان", "PHRASE", "UNCLASSIFIED", None, None, "regional distillate OOV"),
    ("مرصع‌پلو مجلسی", "PHRASE", "UNCLASSIFIED", None, None, "traditional dish OOV"),
    ("قیمه‌نثار قزوین", "PHRASE", "UNCLASSIFIED", None, None, "regional dish OOV"),
    ("دم‌باریک فنردار", "PHRASE", "UNCLASSIFIED", None, None, "hardware tool OOV"),
    ("گچ‌بر استیل کوچک", "PHRASE", "UNCLASSIFIED", None, None, "masonry tool OOV"),
    ("آچار آلن شش‌پر", "PHRASE", "UNCLASSIFIED", None, None, "hardware tool OOV"),
    ("میخ‌کش دو‌سر", "PHRASE", "UNCLASSIFIED", None, None, "carpentry tool OOV"),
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
    prev_v2_keys = {pc.match_key(t) for t in PREVIOUS_V2_HOLDOUT_ITEMS}
    # Strict anti-circularity guard: verify zero overlap with calibration lexicon OR previous v2 holdout
    for text, _, _, _, _, _ in OUT_OF_LEXICON_HOLDOUT:
        mk = pc.match_key(text)
        if mk in cal_keys:
            raise ValueError(f"Holdout leakage detected: '{text}' exists inside STAGE_LEXICONS!")
        if mk in prev_v2_keys:
            raise ValueError(f"Holdout leakage detected: '{text}' appeared in previous v2 holdout!")

    results: list[dict[str, Any]] = []
    gold_classifiable_total = sum(1 for _, _, st, _, _, _ in OUT_OF_LEXICON_HOLDOUT if st == "CLASSIFIED")
    gold_unclassified_total = sum(1 for _, _, st, _, _, _ in OUT_OF_LEXICON_HOLDOUT if st == "UNCLASSIFIED")

    for thr in EXPERIMENTAL_THRESHOLDS:
        pred_classified = 0
        pred_unclassified = 0
        tp_status = 0
        fp_overclassified = 0
        fn_missed_classifiable = 0
        exact_stage_correct = 0
        within_one_stage_correct = 0
        stage_in_range = 0
        stage_checked = 0

        for text, etype, gold_status, gold_target, gold_range, _ in OUT_OF_LEXICON_HOLDOUT:
            r = pc.classify_persian_entry(text, entry_type=etype, score_threshold=thr)
            if r.classification_status == "CLASSIFIED":
                pred_classified += 1
                if gold_status == "CLASSIFIED":
                    tp_status += 1
                    stage_checked += 1
                    pred_stage = int(r.priority_stage)
                    if gold_target is not None:
                        if pred_stage == gold_target:
                            exact_stage_correct += 1
                        if abs(pred_stage - gold_target) <= 1:
                            within_one_stage_correct += 1
                    if gold_range and gold_range[0] <= pred_stage <= gold_range[1]:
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
        exact_acc = round((exact_stage_correct / stage_checked) * 100.0, 2) if stage_checked else 0.0
        within_one_acc = round((within_one_stage_correct / stage_checked) * 100.0, 2) if stage_checked else 0.0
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
            "exactStageCorrect": exact_stage_correct,
            "exactStageAccuracyOnClassifiedPct": exact_acc,
            "withinOneStageCorrect": within_one_stage_correct,
            "withinOneStageAccuracyOnClassifiedPct": within_one_acc,
            "inRangeStageCorrect": stage_in_range,
            "stageCheckedCount": stage_checked,
            "stageInExpectedRangeOnClassifiedPct": stage_range_acc,
        })
    return results


def run_evaluation(seed_path: Path | None = None, samples_per_stage: int = 30) -> dict[str, Any]:
    raw_repo_records = load_raw_repo_persian_records(seed_path)
    preproc_report = pp.preprocess_batch(raw_repo_records)

    cal_keys = _all_calibration_keys()
    out_of_lexicon_results: list[dict[str, Any]] = []
    standalone_results: list[dict[str, Any]] = []
    compound_hold_results: list[dict[str, Any]] = []
    in_lexicon_overlap_count = 0
    ool_stage_counts: Counter[str] = Counter()
    ool_diff_counts: Counter[str] = Counter()
    ool_cross_tab: dict[str, dict[str, int]] = defaultdict(lambda: {"EASY": 0, "MEDIUM": 0, "HARD": 0, "VERY_HARD": 0})
    standalone_stage_counts: Counter[str] = Counter()
    standalone_cross_tab: dict[str, dict[str, int]] = defaultdict(lambda: {"EASY": 0, "MEDIUM": 0, "HARD": 0, "VERY_HARD": 0})
    standalone_unclassified_reasons: Counter[str] = Counter()
    compound_hold_stage_counts: Counter[str] = Counter()
    ool_score_bands: Counter[str] = Counter()
    ool_unclassified_reasons: Counter[str] = Counter()

    for item in preproc_report["accepted"]:
        head = item["headword"]
        mk = pc.match_key(head)
        is_in_calibration_lexicon = mk in cal_keys
        if is_in_calibration_lexicon:
            in_lexicon_overlap_count += 1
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

        if item["status"] == "AMBIGUOUS_COMPOUND_HOLD":
            compound_hold_results.append(res)
            compound_hold_stage_counts[stg_key] += 1
        else:
            standalone_results.append(res)
            standalone_stage_counts[stg_key] += 1
            standalone_cross_tab[stg_key][res["default_difficulty"]] += 1
            if res["classification_status"] == "UNCLASSIFIED":
                standalone_unclassified_reasons[res["unclassified_reason"] or "unknown"] += 1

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

    holdout_detailed: list[dict[str, Any]] = []
    for text, etype, gold_status, gold_target, gold_range, gold_note in OUT_OF_LEXICON_HOLDOUT:
        r = pc.classify_persian_entry(text, entry_type=etype, score_threshold=0.55).to_dict()
        r["goldStatus"] = gold_status
        r["goldTargetStage"] = gold_target
        r["goldExpectedRange"] = list(gold_range) if gold_range else None
        r["goldNote"] = gold_note
        r["inCalibrationLexicon"] = False
        r["inPreviousV2Holdout"] = False
        holdout_detailed.append(r)

    ordered_stages = [str(s) for s in range(1, 21)] + ["UNCLASSIFIED"]
    standalone_total = len(standalone_results)
    standalone_classified = standalone_total - standalone_stage_counts["UNCLASSIFIED"]
    report = {
        "schema": "yadin.v5.stage2a.persian_classifier_evaluation.v3",
        "languageCode": "fa",
        "spanishDataUsed": False,
        "artificialBucketBalancingUsed": False,
        "scoreSemantics": "UNCALIBRATED_HEURISTIC_RULE_SCORE_NOT_PROBABILITY",
        "scoreIsCalibratedProbability": False,
        "humanValidationStatus": "PENDING_REAL_HUMAN_REVIEW",
        "authoritativeHumanValidationClaimed": False,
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
                "live /api/v1/vocabulary/snapshot returns HTTP 500 for cursor=0|1|10000 while cursor=5000 and out-of-range return 200; "
                "cPanel-friendly authenticated admin diagnostics & live probe added in Stage 2A Rev 3."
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
            "publicationReadyStandalone": {
                "totalEvaluated": standalone_total,
                "classifiedCount": standalone_classified,
                "unclassifiedCount": standalone_stage_counts["UNCLASSIFIED"],
                "coveragePct": round((standalone_classified / standalone_total) * 100.0, 2) if standalone_total else 0.0,
                "stageByDifficultyMatrix": {k: standalone_cross_tab[k] for k in ordered_stages},
                "unclassifiedReasons": dict(standalone_unclassified_reasons),
                "samples": standalone_results[:80],
            },
            "ambiguousCompoundHold": {
                "excludedFromPublicationReadyMetrics": True,
                "totalHeld": len(compound_hold_results),
                "classifiedBeforeSplitCount": len(compound_hold_results) - compound_hold_stage_counts["UNCLASSIFIED"],
                "unclassifiedCount": compound_hold_stage_counts["UNCLASSIFIED"],
                "samples": compound_hold_results[:40],
            },
            "samples": out_of_lexicon_results[:120],
        },
        "independentHoldoutBenchmark": {
            "benchmarkVersion": "v3_fresh_draft",
            "strictlyDisjointFromCalibrationLexicon": True,
            "strictlyDisjointFromPreviousV2Holdout": True,
            "humanValidationStatus": "PENDING_REAL_HUMAN_REVIEW",
            "authoritativeHumanValidationClaimed": False,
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
    lines.append("# ارزیابی اصلاح‌شده الگوریتم طبقه‌بندی مستقل فارسی (مرحله 2A — نسخه ۳)")
    lines.append("")
    lines.append("- **استقلال از داده اسپانیایی:** `spanishDataUsed = False`")
    lines.append("- **تعادل‌سازی مصنوعی مراحل:** `False`")
    lines.append("- **وضعیت اعتبارسنجی انسانی:** **`PENDING_REAL_HUMAN_REVIEW` (ادعای اعتبارسنجی انسانی قطعی نمی‌شود)**")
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
    lines.append(f"- پذیرفته‌شده برای بررسی: **`{ps['acceptedCount']}`** (تک‌مدخل تمیز آماده ارزیابی انتشار: **`{ps['cleanStandaloneCount']}`**، مرکب/مبهم نگه‌داشته‌شده در صف جداگانه: **`{ps['ambiguousCompoundHoldCount']}`**)")
    lines.append(f"- خوشه‌های تنوع نگارشی/نیم‌فاصله (فقط گزارش، **صفر** ادغام خودکار): **`{ps['orthographicVariantClusterCount']}`**")
    lines.append("")
    pub = ool["publicationReadyStandalone"]
    hold = ool["ambiguousCompoundHold"]
    lines.append("## ۲. ارزیابی غیرچرخه‌ای روی داده واقعی مخزن (تفکیک‌شده)")
    lines.append("")
    lines.append(f"- هم‌پوشان با واژه‌نامه کالیبراسیون (کنار گذاشته شده از معیارها): **`{ool['excludedInLexiconRepoMatches']}`**")
    lines.append(f"- **مدخل‌های مستقل آماده انتشار (`CLEAN_STANDALONE`):** `{pub['totalEvaluated']}` — طبقه‌بندی‌شده: **`{pub['classifiedCount']}`** (`{pub['coveragePct']}%`)، `UNCLASSIFIED`: **`{pub['unclassifiedCount']}`**")
    lines.append(f"- **صف مجزای مرکب/مبهم (`AMBIGUOUS_COMPOUND_HOLD` — خارج از معیار آماده انتشار):** `{hold['totalHeld']}` — طبقه‌بندی‌شده پیش از شکستن: `{hold['classifiedBeforeSplitCount']}`، `UNCLASSIFIED`: `{hold['unclassifiedCount']}`")
    lines.append("")
    lines.append("### ماتریس متقاطع مدخل‌های مستقل آماده انتشار (`مرحله × سختی پایه`)")
    lines.append("")
    lines.append("| مرحله | کل | EASY | MEDIUM | HARD | VERY_HARD |")
    lines.append("|---|---:|---:|---:|---:|---:|")
    for stg, row in pub["stageByDifficultyMatrix"].items():
        tot = sum(row.values())
        if tot == 0 and stg != "UNCLASSIFIED":
            continue
        lines.append(f"| `{stg}` | {tot} | {row['EASY']} | {row['MEDIUM']} | {row['HARD']} | {row['VERY_HARD']} |")
    lines.append("")
    lines.append("### دلایل `UNCLASSIFIED` روی مدخل‌های مستقل آماده انتشار")
    for rsn, cnt in pub["unclassifiedReasons"].items():
        lines.append(f"- `{rsn}`: **{cnt}**")
    lines.append("")
    lines.append(f"## ۳. مقایسه چند آستانه روی بنچمارک مستقل جدید (`v3_fresh_draft` — `{hb['totalHoldoutItems']}` نمونه)")
    lines.append("")
    lines.append("> این مجموعه جدید **صفر** هم‌پوشانی با `STAGE_LEXICONS` و **صفر** هم‌پوشانی با ۴۸ نمونه نسخه ۲ دارد (بررسی‌شده با آزمون واحد). به دلیل نبود بازبینی انسانی واقعی، این جدول **پیش‌نویس فنی** است و ادعای اعتبارسنجی انسانی قطعی ندارد.")
    lines.append("")
    lines.append("| آستانه | پوشش (`%`) | طبقه‌بندی‌شده | دقت مرحله دقیق | دقت `±۱` مرحله | دقت در بازه | `FP` | `FN` |")
    lines.append("|---:|---:|---:|---:|---:|---:|---:|---:|")
    for row in hb["thresholdComparison"]:
        chk = row["stageCheckedCount"]
        lines.append(
            f"| `{row['threshold']:.2f}` | {row['coveragePct']}% | `{row['predictedClassified']}/{row['totalHoldoutItems']}` | "
            f"`{row['exactStageCorrect']}/{chk}` ({row['exactStageAccuracyOnClassifiedPct']}%) | "
            f"`{row['withinOneStageCorrect']}/{chk}` ({row['withinOneStageAccuracyOnClassifiedPct']}%) | "
            f"`{row['inRangeStageCorrect']}/{chk}` ({row['stageInExpectedRangeOnClassifiedPct']}%) | "
            f"{row['fpOverclassifiedOov']} | {row['fnMissedClassifiable']} |"
        )
    lines.append("")
    lines.append("### نمونه خروجی‌های `v3_fresh_draft` (آستانه آزمایشی `0.55`)")
    lines.append("")
    lines.append("| # | متن فارسی | وضعیت موردانتظار | مرحله هدف | بازه هدف | پیش‌بینی | سختی | `rule_score` |")
    lines.append("|---:|---|---|---:|---|---:|---|---:|")
    for idx, it in enumerate(hb["itemsAtThreshold055"][:35], 1):
        pred_stg = str(it["priority_stage"]) if it["priority_stage"] is not None else "UNCLASSIFIED"
        tgt_stg = str(it["goldTargetStage"]) if it["goldTargetStage"] is not None else "-"
        exp_rng = f"{it['goldExpectedRange'][0]}–{it['goldExpectedRange'][1]}" if it["goldExpectedRange"] else "UNCLASSIFIED"
        lines.append(
            f"| {idx} | {it['text']} | `{it['goldStatus']}` | `{tgt_stg}` | `{exp_rng}` | `{pred_stg}` | `{it['default_difficulty']}` | `{it['rule_score']:.2f}` |"
        )
    lines.append("")
    return "\n".join(lines) + "\n"


def main() -> int:
    parser = argparse.ArgumentParser(description="Stage 2A Rev2 non-circular Persian evaluator")
    parser.add_argument("--seed", type=Path, default=None, help="Optional real vocabulary_seed.json path")
    parser.add_argument("--out-json", type=Path, default=None, help="Optional JSON output path")
    parser.add_argument("--out-md", type=Path, default=None, help="Optional Markdown output path")
    args = parser.parse_args()

    report = run_evaluation(seed_path=args.seed)
    if args.out_json is not None:
        args.out_json.write_text(json.dumps(report, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
    if args.out_md is not None:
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

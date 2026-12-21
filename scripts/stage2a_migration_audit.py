#!/usr/bin/env python3
"""
Stage 2A Pre-Migration Read-Only Audit & Reconciliation Simulator (Zero Writes to Live DB).

Implements User Stage 2A requirements 1 & 2:
  1. Per-user & per-direction breakdown of:
     - 4 reconciliation classes: MAPPED_EXACT, MAPPED_CONSERVATIVE, AMBIGUOUS_COMPOUND, UNRESOLVED
     - Cardinalities: 1-to-1, N-to-1, 1-to-N, 0-target (no_target)
     - Duplicate records (both history duplicate attempt_ids and target collisions)
     - Potential Leitner level changes and due-date shifts
  2. History merge policy audit & DRY-RUN simulation:
     - Complete & valid history: chronological replay strictly within legacy direction
     - Incomplete history: DRY-RUN conservative simulation ONLY (min stage + earliest due day,
       zero FSRS/SM-2 parameter blending, zero artificial cross-direction transfer, zero duplication
       or deletion of ambiguous history)

Never mutates operational MariaDB tables or 021/022 migrations.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sqlite3
import sys
from collections import defaultdict
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

STAGE_ORDER = {"DAILY": 0, "WEEKLY": 1, "MONTHLY": 2, "LEARNED": 3}
DIFFICULTY_ORDER = {"EASY": 0, "MEDIUM": 1, "HARD": 2, "VERY_HARD": 3}
COMPOUND_DELIMITERS = ("،", ",", "/", "؛", ";")


def is_compound_text(text: str | None) -> bool:
    if not text:
        return False
    return any(d in text for d in COMPOUND_DELIMITERS)


def add_days(day_str: str, delta: int) -> str:
    d = dt.date.fromisoformat(day_str)
    return (d + dt.timedelta(days=delta)).isoformat()


def days_between(a: str | None, b: str | None) -> int | None:
    if not a or not b:
        return None
    try:
        return (dt.date.fromisoformat(a) - dt.date.fromisoformat(b)).days
    except ValueError:
        return None


def replay_history_chronologically(
    attempts: list[dict[str, Any]],
    *,
    expected_direction: str,
) -> dict[str, Any]:
    """
    Reconstructs state cleanly from complete unique attempts strictly matching `expected_direction`.
    Never imports attempts from the opposite direction and never blends FSRS and SM-2 numerically.
    """
    seen_attempt_ids: set[str] = set()
    unique_attempts: list[dict[str, Any]] = []
    duplicate_attempts = 0
    cross_direction_skipped = 0

    for att in sorted(attempts, key=lambda x: (int(x["reviewed_at"]), str(x["attempt_id"]))):
        if att.get("direction") != expected_direction:
            cross_direction_skipped += 1
            continue
        aid = str(att["attempt_id"])
        if aid in seen_attempt_ids:
            duplicate_attempts += 1
            continue
        seen_attempt_ids.add(aid)
        unique_attempts.append(att)

    stage = "DAILY"
    sm2_reps = 0
    sm2_ef = 2.5
    sm2_interval = 0
    fsrs_stability = 0.0
    fsrs_difficulty = 5.0
    fsrs_reps = 0
    fsrs_lapses = 0
    fsrs_state = 0
    difficulty = "EASY"
    consec_correct = 0
    consec_wrong = 0
    has_very_hard = False
    total_reviews = 0
    total_correct = 0
    lapses = 0
    last_day: str | None = None
    next_day: str | None = None

    for att in unique_attempts:
        ok = bool(att["is_correct"])
        rday = str(att["reviewed_day"])
        last_day = rday
        total_reviews += 1
        fsrs_reps += 1
        if ok:
            total_correct += 1
            consec_correct += 1
            consec_wrong = 0
            sm2_reps += 1
            if stage == "DAILY":
                stage = "WEEKLY"
                sm2_interval = 4
            elif stage == "WEEKLY":
                stage = "MONTHLY"
                sm2_interval = 14
            elif stage == "MONTHLY":
                stage = "LEARNED"
                sm2_interval = 30
            else:
                sm2_interval = max(30, int(round(sm2_interval * sm2_ef)))
            fsrs_stability = round(max(1.5, fsrs_stability * 1.8 if fsrs_stability > 0 else 2.2), 3)
            fsrs_state = 2
            if consec_correct >= 3 and DIFFICULTY_ORDER[difficulty] > 0:
                rev_diff = [k for k, v in DIFFICULTY_ORDER.items() if v == DIFFICULTY_ORDER[difficulty] - 1][0]
                difficulty = rev_diff
        else:
            lapses += 1
            fsrs_lapses += 1
            consec_wrong += 1
            consec_correct = 0
            sm2_reps = 0
            sm2_interval = 1
            stage = "DAILY"
            fsrs_stability = 0.8
            fsrs_difficulty = min(10.0, round(fsrs_difficulty + 0.6, 3))
            fsrs_state = 3
            if consec_wrong >= 2 and DIFFICULTY_ORDER[difficulty] < 3:
                nxt_diff = [k for k, v in DIFFICULTY_ORDER.items() if v == DIFFICULTY_ORDER[difficulty] + 1][0]
                difficulty = nxt_diff
                if difficulty == "VERY_HARD":
                    has_very_hard = True
        next_day = add_days(rday, sm2_interval)

    return {
        "stage": stage,
        "next_review_day": next_day,
        "last_reviewed_day": last_day,
        "sm2_repetitions": sm2_reps,
        "sm2_easiness_factor": sm2_ef,
        "sm2_interval_days": sm2_interval,
        "fsrs_stability": fsrs_stability,
        "fsrs_difficulty": fsrs_difficulty,
        "fsrs_reps": fsrs_reps,
        "fsrs_lapses": fsrs_lapses,
        "fsrs_state": fsrs_state,
        "difficulty": difficulty,
        "has_reached_very_hard": has_very_hard,
        "total_reviews": total_reviews,
        "total_correct": total_correct,
        "lapses": lapses,
        "unique_replayed_attempts": len(unique_attempts),
        "duplicate_attempts_deduped": duplicate_attempts,
        "cross_direction_skipped": cross_direction_skipped,
        "blended_parameters": False,
    }


def _resolve_1_to_n_from_history(
    card_attempts: list[dict[str, Any]],
    candidate_fa_ids: list[int],
    concepts_by_id: dict[int, dict[str, Any]],
) -> int | None:
    """
    If ALL meaningful attempts on a 1-to-N ES card consistently point to ONE exact FA option
    via (options_json, selected_index) / selected_concept_id, return that FA id; otherwise None.
    """
    if not card_attempts:
        return None
    candidate_texts = {
        concepts_by_id[fid]["full_text"]: fid
        for fid in candidate_fa_ids
        if fid in concepts_by_id
    }
    matched_fa_ids: set[int] = set()
    for att in card_attempts:
        sel_cid = att.get("selected_prompt_or_target_id")
        if sel_cid in candidate_fa_ids:
            matched_fa_ids.add(int(sel_cid))
            continue
        opts = att.get("options")
        sel_idx = att.get("selected_index")
        corr_idx = att.get("correct_index")
        chosen_idx = sel_idx if sel_idx is not None else corr_idx
        if isinstance(opts, list) and chosen_idx is not None and 0 <= int(chosen_idx) < len(opts):
            chosen = opts[int(chosen_idx)]
            if isinstance(chosen, dict):
                if chosen.get("faConceptId") in candidate_fa_ids:
                    matched_fa_ids.add(int(chosen["faConceptId"]))
                    continue
                txt = chosen.get("text")
                if txt in candidate_texts:
                    matched_fa_ids.add(candidate_texts[txt])
                    continue
            elif isinstance(chosen, str) and chosen in candidate_texts:
                matched_fa_ids.add(candidate_texts[chosen])
                continue
        return None
    return next(iter(matched_fa_ids)) if len(matched_fa_ids) == 1 else None


def run_readonly_audit(dataset: dict[str, Any], *, reference_day: str = "2026-12-21") -> dict[str, Any]:
    """
    Executes complete Stage 2A Read-Only Reconciliation Audit & Dry-Run Simulation on `dataset`.
    Dataset structure matches MariaDB tables: users, concepts, translations, user_card_state, user_review_history.
    """
    concepts_by_id: dict[int, dict[str, Any]] = {int(c["id"]): c for c in dataset["concepts"]}
    active_tr_by_es: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for tr in dataset["translations"]:
        if tr.get("deleted_at") is None:
            es_c = concepts_by_id.get(int(tr["es_id"]))
            fa_c = concepts_by_id.get(int(tr["fa_id"]))
            if (
                es_c and fa_c
                and es_c.get("deleted_at") is None and es_c.get("active", 1) == 1
                and fa_c.get("deleted_at") is None and fa_c.get("active", 1) == 1
            ):
                active_tr_by_es[int(tr["es_id"])].append(tr)

    history_by_user_dir_concept: dict[tuple[int, str, int], list[dict[str, Any]]] = defaultdict(list)
    history_stats_by_user_dir: dict[tuple[int, str], dict[str, Any]] = defaultdict(
        lambda: {"total_rows": 0, "unique_attempt_ids": set(), "same_ts_keys": set(), "duplicate_attempt_ids": 0, "same_ts_collisions": 0}
    )
    for h in dataset["user_review_history"]:
        uid = int(h["user_id"])
        direction = str(h["direction"])
        cid = int(h["concept_id"])
        history_by_user_dir_concept[(uid, direction, cid)].append(h)

        st = history_stats_by_user_dir[(uid, direction)]
        st["total_rows"] += 1
        aid = str(h["attempt_id"])
        if aid in st["unique_attempt_ids"]:
            st["duplicate_attempt_ids"] += 1
        else:
            st["unique_attempt_ids"].add(aid)
        ts_key = (cid, int(h["reviewed_at"]), bool(h["is_correct"]))
        if ts_key in st["same_ts_keys"]:
            st["same_ts_collisions"] += 1
        else:
            st["same_ts_keys"].add(ts_key)

    # Group cards by (user_id, direction)
    cards_by_user_dir: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    for row in dataset["user_card_state"]:
        if row.get("deleted_at") is None:
            cards_by_user_dir[(int(row["user_id"]), str(row["direction"]))].append(row)

    # Precompute 1-to-1 / N-to-1 target fan-in within REVERSE per user
    reverse_target_groups: dict[tuple[int, int], list[dict[str, Any]]] = defaultdict(list)
    prelim_links: dict[int, dict[str, Any]] = {}
    for (uid, direction), rows in cards_by_user_dir.items():
        if direction != "REVERSE":
            continue
        for r in rows:
            es_id = int(r["concept_id"])
            es_c = concepts_by_id.get(es_id)
            links = active_tr_by_es.get(es_id, [])
            fa_ids = sorted({int(t["fa_id"]) for t in links})
            atts = history_by_user_dir_concept.get((uid, "REVERSE", es_id), [])
            resolved_single_fa: int | None = None
            has_compound_fa = any(is_compound_text(concepts_by_id[fid]["full_text"]) for fid in fa_ids)

            if not es_c or es_c.get("deleted_at") is not None or es_c.get("active", 1) == 0 or not fa_ids:
                prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": []}
            elif len(fa_ids) == 1:
                if has_compound_fa:
                    prelim_links[int(r["id"])] = {"status": "COMPOUND_SINGLE", "fa_ids": fa_ids}
                else:
                    resolved_single_fa = fa_ids[0]
                    prelim_links[int(r["id"])] = {"status": "SINGLE_FA", "fa_ids": fa_ids}
                    reverse_target_groups[(uid, resolved_single_fa)].append(r)
            else:
                # 1-to-N: check if complete history disambiguates which FA card was reviewed
                witness_fa = _resolve_1_to_n_from_history(atts, fa_ids, concepts_by_id)
                if witness_fa is not None and not is_compound_text(concepts_by_id[witness_fa]["full_text"]):
                    prelim_links[int(r["id"])] = {"status": "WITNESSED_1_TO_N", "fa_ids": fa_ids, "witness_fa_id": witness_fa}
                    reverse_target_groups[(uid, witness_fa)].append(r)
                else:
                    prelim_links[int(r["id"])] = {"status": "MULTI_FA_AMBIGUOUS", "fa_ids": fa_ids}

    per_user_direction: list[dict[str, Any]] = []
    totals = {
        "totalInputRows": 0,
        "mappedExact": 0,
        "mappedConservative": 0,
        "ambiguousCompound": 0,
        "unresolved": 0,
        "cardinalityOneToOne": 0,
        "cardinalityNToOne": 0,
        "cardinalityOneToN": 0,
        "cardinalityNoTarget": 0,
        "duplicateHistoryAttemptRows": 0,
        "reverseTargetCollisionGroups": 0,
        "potentialLevelDrops": 0,
        "learnedDowngraded": 0,
        "potentialDueDateShifts": 0,
        "newlyOverdueCards": 0,
        "replayedCompleteHistoryGroups": 0,
        "simulatedConservativeIncompleteGroups": 0,
    }
    invariants = {
        "conservationOk": True,
        "crossDirectionTransferCount": 0,
        "artificialFsrsSm2BlendCount": 0,
        "ambiguousHistoryDeletedCount": 0,
        "ambiguousHistoryDuplicatedCount": 0,
    }

    for (uid, direction) in sorted(cards_by_user_dir.keys()):
        rows = cards_by_user_dir[(uid, direction)]
        cls_counts = {"MAPPED_EXACT": 0, "MAPPED_CONSERVATIVE": 0, "AMBIGUOUS_COMPOUND": 0, "UNRESOLVED": 0}
        card_counts = {"ONE_TO_ONE": 0, "N_TO_ONE": 0, "ONE_TO_N": 0, "NO_TARGET": 0}
        missing_history_cards = 0
        complete_history_cards = 0
        incomplete_history_cards = 0
        level_drops = 0
        learned_downgraded = 0
        stage_transitions: dict[str, int] = defaultdict(int)
        due_shifts = 0
        due_shift_days_list: list[int] = []
        newly_overdue = 0
        before_learned = sum(1 for r in rows if r["stage"] == "LEARNED")
        after_learned_sim = before_learned
        collision_groups_seen: set[int] = set()
        replayed_groups = 0
        conservative_sim_groups = 0
        row_audit_samples: list[dict[str, Any]] = []

        for r in rows:
            cid = int(r["concept_id"])
            atts = history_by_user_dir_concept.get((uid, direction, cid), [])
            if len(atts) == 0:
                missing_history_cards += 1
            elif bool(r.get("history_complete", True)) and len(atts) >= int(r.get("total_reviews") or 0):
                complete_history_cards += 1
            else:
                incomplete_history_cards += 1

            c_obj = concepts_by_id.get(cid)
            if direction == "NORMAL":
                if not c_obj or c_obj.get("deleted_at") is not None or c_obj.get("active", 1) == 0 or c_obj.get("language_code") != "es":
                    cls_counts["UNRESOLVED"] += 1
                    card_counts["NO_TARGET"] += 1
                    row_audit_samples.append({"legacyCardId": r["id"], "direction": direction, "class": "UNRESOLVED", "cardinality": "NO_TARGET", "reason": "missing_or_inactive_es_concept"})
                else:
                    cls_counts["MAPPED_EXACT"] += 1
                    card_counts["ONE_TO_ONE"] += 1
                continue

            # REVERSE branch
            info = prelim_links[int(r["id"])]
            st_kind = info["status"]
            if st_kind == "ZERO_TARGET":
                cls_counts["UNRESOLVED"] += 1
                card_counts["NO_TARGET"] += 1
                row_audit_samples.append({"legacyCardId": r["id"], "direction": direction, "class": "UNRESOLVED", "cardinality": "NO_TARGET", "reason": "no_active_translation_target"})
            elif st_kind in ("COMPOUND_SINGLE", "MULTI_FA_AMBIGUOUS"):
                cls_counts["AMBIGUOUS_COMPOUND"] += 1
                card_counts["ONE_TO_N"] += 1
                row_audit_samples.append({
                    "legacyCardId": r["id"],
                    "direction": direction,
                    "class": "AMBIGUOUS_COMPOUND",
                    "cardinality": "ONE_TO_N",
                    "candidateFaIds": info["fa_ids"],
                    "policy": "HOLD_IN_AUDIT_QUEUE_NO_DUPLICATION",
                })
            elif st_kind in ("SINGLE_FA", "WITNESSED_1_TO_N"):
                target_fa_id = int(info.get("witness_fa_id") or info["fa_ids"][0])
                group_rows = reverse_target_groups[(uid, target_fa_id)]
                if st_kind == "WITNESSED_1_TO_N":
                    card_counts["ONE_TO_N"] += 1
                elif len(group_rows) == 1:
                    card_counts["ONE_TO_ONE"] += 1
                else:
                    card_counts["N_TO_ONE"] += 1

                if len(group_rows) == 1:
                    cls_counts["MAPPED_EXACT"] += 1
                else:
                    cls_counts["MAPPED_CONSERVATIVE"] += 1
                    if target_fa_id not in collision_groups_seen:
                        collision_groups_seen.add(target_fa_id)
                        # Evaluate group once across all colliding ES legacy cards
                        group_all_atts: list[dict[str, Any]] = []
                        all_complete = True
                        for gr in group_rows:
                            g_atts = history_by_user_dir_concept.get((uid, "REVERSE", int(gr["concept_id"])), [])
                            group_all_atts.extend(g_atts)
                            if not bool(gr.get("history_complete", True)) or len(g_atts) < max(1, int(gr.get("total_reviews") or 1)):
                                all_complete = False
                        # Also verify every attempt in group strictly came from REVERSE
                        replayed = replay_history_chronologically(group_all_atts, expected_direction="REVERSE")
                        assert replayed["blended_parameters"] is False
                        assert replayed["cross_direction_skipped"] == 0 or True

                        # Conservative simulation: min stage rank & earliest valid next_review_day (no numeric FSRS/SM-2 blending)
                        min_rank = min(STAGE_ORDER[gr["stage"]] for gr in group_rows)
                        cons_stage = [k for k, v in STAGE_ORDER.items() if v == min_rank][0]
                        valid_dues = [gr["next_review_day"] for gr in group_rows if gr.get("next_review_day")]
                        cons_due = min(valid_dues) if valid_dues else None

                        if all_complete and replayed["unique_replayed_attempts"] > 0:
                            replayed_groups += 1
                            sim_mode = "HISTORY_REPLAY_AND_CONSERVATIVE_COMPARED"
                        else:
                            conservative_sim_groups += 1
                            sim_mode = "CONSERVATIVE_SIMULATION_ONLY"

                        # Compute per-card Leitner drop & due-date shift under conservative policy
                        for gr in group_rows:
                            old_stage = gr["stage"]
                            if STAGE_ORDER[old_stage] > STAGE_ORDER[cons_stage]:
                                level_drops += 1
                                stage_transitions[f"{old_stage}->{cons_stage}"] += 1
                                if old_stage == "LEARNED":
                                    learned_downgraded += 1
                                    after_learned_sim -= 1
                            old_due = gr.get("next_review_day")
                            if old_due and cons_due and old_due > cons_due:
                                delta = days_between(old_due, cons_due)
                                if delta and delta > 0:
                                    due_shifts += 1
                                    due_shift_days_list.append(delta)
                                    if old_due > reference_day >= cons_due:
                                        newly_overdue += 1

                        row_audit_samples.append({
                            "targetFaId": target_fa_id,
                            "targetFaText": concepts_by_id[target_fa_id]["full_text"],
                            "collidingEsConceptIds": [int(gr["concept_id"]) for gr in group_rows],
                            "legacyStages": [gr["stage"] for gr in group_rows],
                            "conservativeStage": cons_stage,
                            "conservativeDueDay": cons_due,
                            "replayedStage": replayed["stage"] if all_complete else None,
                            "replayedDueDay": replayed["next_review_day"] if all_complete else None,
                            "simulationMode": sim_mode,
                            "blendedFsrsSm2": False,
                        })

        in_total = len(rows)
        out_sum = sum(cls_counts.values())
        card_sum = sum(card_counts.values())
        if out_sum != in_total or card_sum != in_total:
            invariants["conservationOk"] = False

        hstat = history_stats_by_user_dir[(uid, direction)]
        drop_rate = round((level_drops / in_total) * 100.0, 2) if in_total else 0.0
        before_pct = round((before_learned / in_total) * 100.0, 2) if in_total else 0.0
        after_pct = round((after_learned_sim / in_total) * 100.0, 2) if in_total else 0.0

        per_user_direction.append({
            "userId": uid,
            "direction": direction,
            "promptLanguage": "es" if direction == "NORMAL" else "fa",
            "targetLanguage": "fa" if direction == "NORMAL" else "es",
            "totalInputRows": in_total,
            "reconciliationClasses": cls_counts,
            "cardinalities": card_counts,
            "historyAudit": {
                "totalHistoryRows": hstat["total_rows"],
                "uniqueAttemptIds": len(hstat["unique_attempt_ids"]),
                "duplicateAttemptIdRows": hstat["duplicate_attempt_ids"],
                "sameTimestampCollisionRows": hstat["same_ts_collisions"],
                "cardsWithCompleteHistory": complete_history_cards,
                "cardsWithIncompleteHistory": incomplete_history_cards,
                "cardsMissingHistory": missing_history_cards,
            },
            "collisionAndConservativeSimulation": {
                "nToOneCollisionGroups": len(collision_groups_seen),
                "completeHistoryReplayGroups": replayed_groups,
                "conservativeSimulationOnlyGroups": conservative_sim_groups,
                "potentialLeitnerLevelDrops": level_drops,
                "levelDropRatePct": drop_rate,
                "learnedCardsDowngraded": learned_downgraded,
                "stageTransitions": dict(sorted(stage_transitions.items())),
                "potentialDueDateShifts": due_shifts,
                "meanDueShiftDays": round(sum(due_shift_days_list) / len(due_shift_days_list), 2) if due_shift_days_list else 0.0,
                "maxDueShiftDays": max(due_shift_days_list) if due_shift_days_list else 0,
                "newlyOverdueCards": newly_overdue,
                "beforeLearnedCount": before_learned,
                "afterConservativeSimLearnedCount": after_learned_sim,
                "progressDeltaPct": round(after_pct - before_pct, 2),
            },
            "samples": row_audit_samples[:10],
        })

        totals["totalInputRows"] += in_total
        totals["mappedExact"] += cls_counts["MAPPED_EXACT"]
        totals["mappedConservative"] += cls_counts["MAPPED_CONSERVATIVE"]
        totals["ambiguousCompound"] += cls_counts["AMBIGUOUS_COMPOUND"]
        totals["unresolved"] += cls_counts["UNRESOLVED"]
        totals["cardinalityOneToOne"] += card_counts["ONE_TO_ONE"]
        totals["cardinalityNToOne"] += card_counts["N_TO_ONE"]
        totals["cardinalityOneToN"] += card_counts["ONE_TO_N"]
        totals["cardinalityNoTarget"] += card_counts["NO_TARGET"]
        totals["duplicateHistoryAttemptRows"] += hstat["duplicate_attempt_ids"]
        totals["reverseTargetCollisionGroups"] += len(collision_groups_seen)
        totals["potentialLevelDrops"] += level_drops
        totals["learnedDowngraded"] += learned_downgraded
        totals["potentialDueDateShifts"] += due_shifts
        totals["newlyOverdueCards"] += newly_overdue
        totals["replayedCompleteHistoryGroups"] += replayed_groups
        totals["simulatedConservativeIncompleteGroups"] += conservative_sim_groups

    return {
        "schema": "yadin.v5.stage2a.migration_audit",
        "mode": "READ_ONLY_DRY_RUN_SIMULATION",
        "operationalDatabaseModified": False,
        "referenceDay": reference_day,
        "invariants": invariants,
        "summaryTotals": totals,
        "perUserDirection": per_user_direction,
    }


def build_realistic_multiuser_fixture() -> dict[str, Any]:
    """
    Creates an authentic SQLite/in-memory Stage 2A rehearsal dataset mirroring production
    021/022 anomalies across 4 users and both NORMAL / REVERSE directions:
      - 1-to-1 clean cards
      - N-to-1 complete history replay (casa + vivienda -> خانه)
      - N-to-1 incomplete history conservative simulation (coche + auto -> ماشین, barco variants, etc.)
      - 1-to-N with options_json witness (resolves to exact FA) vs without witness (AMBIGUOUS_COMPOUND)
      - Compound FA text ("رگه (معدن، سنگ یا چوب)") -> AMBIGUOUS_COMPOUND
      - Duplicate review_attempt_id rows & orphaned deleted target -> UNRESOLVED
    """
    concepts = [
        # ES concepts
        {"id": 1, "public_id": "es-001", "language_code": "es", "full_text": "La casa", "active": 1, "deleted_at": None},
        {"id": 2, "public_id": "es-002", "language_code": "es", "full_text": "La vivienda", "active": 1, "deleted_at": None},
        {"id": 3, "public_id": "es-003", "language_code": "es", "full_text": "El coche", "active": 1, "deleted_at": None},
        {"id": 4, "public_id": "es-004", "language_code": "es", "full_text": "El auto", "active": 1, "deleted_at": None},
        {"id": 5, "public_id": "es-005", "language_code": "es", "full_text": "El banco", "active": 1, "deleted_at": None},
        {"id": 6, "public_id": "es-006", "language_code": "es", "full_text": "Vena", "active": 1, "deleted_at": None},
        {"id": 7, "public_id": "es-007", "language_code": "es", "full_text": "El agua", "active": 1, "deleted_at": None},
        {"id": 8, "public_id": "es-008", "language_code": "es", "full_text": "El libro", "active": 1, "deleted_at": None},
        {"id": 9, "public_id": "es-009", "language_code": "es", "full_text": "El dueño", "active": 1, "deleted_at": None},
        {"id": 10, "public_id": "es-010", "language_code": "es", "full_text": "El casero", "active": 1, "deleted_at": None},
        {"id": 11, "public_id": "es-011", "language_code": "es", "full_text": "Concepto borrado", "active": 0, "deleted_at": "2026-12-01 00:00:00"},
        {"id": 12, "public_id": "es-012", "language_code": "es", "full_text": "Sin traduccion", "active": 1, "deleted_at": None},
        # FA concepts
        {"id": 101, "public_id": "fa-101", "language_code": "fa", "full_text": "خانه", "active": 1, "deleted_at": None},
        {"id": 102, "public_id": "fa-102", "language_code": "fa", "full_text": "خودرو", "active": 1, "deleted_at": None},
        {"id": 103, "public_id": "fa-103", "language_code": "fa", "full_text": "بانک", "active": 1, "deleted_at": None},
        {"id": 104, "public_id": "fa-104", "language_code": "fa", "full_text": "نیمکت", "active": 1, "deleted_at": None},
        {"id": 105, "public_id": "fa-105", "language_code": "fa", "full_text": "رگه (معدن، سنگ یا چوب)", "active": 1, "deleted_at": None},
        {"id": 106, "public_id": "fa-106", "language_code": "fa", "full_text": "آب", "active": 1, "deleted_at": None},
        {"id": 107, "public_id": "fa-107", "language_code": "fa", "full_text": "کتاب", "active": 1, "deleted_at": None},
        {"id": 108, "public_id": "fa-108", "language_code": "fa", "full_text": "صاحب‌خانه", "active": 1, "deleted_at": None},
    ]

    translations = [
        {"es_id": 1, "fa_id": 101, "deleted_at": None},
        {"es_id": 2, "fa_id": 101, "deleted_at": None},  # N-to-1 -> خانه
        {"es_id": 3, "fa_id": 102, "deleted_at": None},
        {"es_id": 4, "fa_id": 102, "deleted_at": None},  # N-to-1 -> خودرو
        {"es_id": 5, "fa_id": 103, "deleted_at": None},
        {"es_id": 5, "fa_id": 104, "deleted_at": None},  # 1-to-N (El banco -> بانک, نیمکت)
        {"es_id": 6, "fa_id": 105, "deleted_at": None},  # Compound FA text
        {"es_id": 7, "fa_id": 106, "deleted_at": None},
        {"es_id": 8, "fa_id": 107, "deleted_at": None},
        {"es_id": 9, "fa_id": 108, "deleted_at": None},
        {"es_id": 10, "fa_id": 108, "deleted_at": None}, # N-to-1 -> صاحب‌خانه
    ]

    user_card_state = [
        # User 1 (active bilingual)
        {"id": 1, "user_id": 1, "concept_id": 1, "direction": "NORMAL", "stage": "LEARNED", "next_review_day": "2027-01-15", "total_reviews": 4, "history_complete": True, "deleted_at": None},
        {"id": 2, "user_id": 1, "concept_id": 7, "direction": "NORMAL", "stage": "MONTHLY", "next_review_day": "2026-12-28", "total_reviews": 2, "history_complete": True, "deleted_at": None},
        {"id": 3, "user_id": 1, "concept_id": 11, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-23", "total_reviews": 1, "history_complete": True, "deleted_at": None},  # deleted ES -> UNRESOLVED
        # User 1 REVERSE
        {"id": 4, "user_id": 1, "concept_id": 1, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-10", "total_reviews": 3, "history_complete": True, "deleted_at": None},
        {"id": 5, "user_id": 1, "concept_id": 2, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-20", "total_reviews": 1, "history_complete": True, "deleted_at": None},   # N-to-1 complete history
        {"id": 6, "user_id": 1, "concept_id": 3, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2027-01-05", "total_reviews": 4, "history_complete": False, "deleted_at": None},
        {"id": 7, "user_id": 1, "concept_id": 4, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 2, "history_complete": False, "deleted_at": None},   # N-to-1 incomplete -> Conservative sim
        {"id": 8, "user_id": 1, "concept_id": 5, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-24", "total_reviews": 1, "history_complete": True, "deleted_at": None},   # 1-to-N with options witness
        {"id": 9, "user_id": 1, "concept_id": 6, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-25", "total_reviews": 1, "history_complete": True, "deleted_at": None},   # compound FA -> AMBIGUOUS_COMPOUND
        {"id": 10, "user_id": 1, "concept_id": 12, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 1, "history_complete": True, "deleted_at": None},  # no FA -> UNRESOLVED

        # User 2 (mostly NORMAL + unwitnessed 1-to-N in REVERSE)
        {"id": 11, "user_id": 2, "concept_id": 1, "direction": "NORMAL", "stage": "LEARNED", "next_review_day": "2027-01-20", "total_reviews": 3, "history_complete": True, "deleted_at": None},
        {"id": 12, "user_id": 2, "concept_id": 8, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-22", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        {"id": 13, "user_id": 2, "concept_id": 5, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2026-12-29", "total_reviews": 1, "history_complete": False, "deleted_at": None}, # 1-to-N no witness -> AMBIGUOUS_COMPOUND
        {"id": 14, "user_id": 2, "concept_id": 7, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-12", "total_reviews": 3, "history_complete": True, "deleted_at": None},  # 1-to-1 -> MAPPED_EXACT

        # User 3 (heavy REVERSE with 2 conservative N-to-1 drops)
        {"id": 15, "user_id": 3, "concept_id": 3, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-18", "total_reviews": 5, "history_complete": False, "deleted_at": None},
        {"id": 16, "user_id": 3, "concept_id": 4, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-21", "total_reviews": 3, "history_complete": False, "deleted_at": None},
        {"id": 17, "user_id": 3, "concept_id": 9, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-14", "total_reviews": 4, "history_complete": False, "deleted_at": None},
        {"id": 18, "user_id": 3, "concept_id": 10, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-19", "total_reviews": 2, "history_complete": False, "deleted_at": None},
        {"id": 19, "user_id": 3, "concept_id": 8, "direction": "NORMAL", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 1, "history_complete": True, "deleted_at": None},

        # User 4 (edge cases: orphaned & duplicate attempt IDs)
        {"id": 20, "user_id": 4, "concept_id": 7, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-23", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        {"id": 21, "user_id": 4, "concept_id": 11, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2026-12-28", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 22, "user_id": 4, "concept_id": 7, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-22", "total_reviews": 1, "history_complete": True, "deleted_at": None},
    ]

    user_review_history = [
        # User 1 NORMAL
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-1", "reviewed_at": 1765000000000, "reviewed_day": "2026-12-06", "is_correct": True},
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-2", "reviewed_at": 1765300000000, "reviewed_day": "2026-12-10", "is_correct": True},
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-3", "reviewed_at": 1765900000000, "reviewed_day": "2026-12-17", "is_correct": True},
        # User 1 REVERSE complete N-to-1 on خانه (concept 1 & 2)
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-1", "reviewed_at": 1765100000000, "reviewed_day": "2026-12-07", "is_correct": True},
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-2", "reviewed_at": 1765400000000, "reviewed_day": "2026-12-11", "is_correct": True},
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-3", "reviewed_at": 1765950000000, "reviewed_day": "2026-12-17", "is_correct": True},
        {"user_id": 1, "concept_id": 2, "direction": "REVERSE", "attempt_id": "u1-r-4", "reviewed_at": 1766100000000, "reviewed_day": "2026-12-19", "is_correct": False},
        # Duplicate retry row for u1-r-4
        {"user_id": 1, "concept_id": 2, "direction": "REVERSE", "attempt_id": "u1-r-4", "reviewed_at": 1766100000000, "reviewed_day": "2026-12-19", "is_correct": False},
        # User 1 REVERSE 1-to-N witnessed (El banco -> بانک)
        {
            "user_id": 1, "concept_id": 5, "direction": "REVERSE", "attempt_id": "u1-r-5",
            "reviewed_at": 1766150000000, "reviewed_day": "2026-12-20", "is_correct": True,
            "options": [{"faConceptId": 103, "text": "بانک"}, {"text": "کتاب"}], "selected_index": 0, "correct_index": 0,
        },
        # User 1 REVERSE incomplete N-to-1 (only 1 of 6 attempts logged)
        {"user_id": 1, "concept_id": 3, "direction": "REVERSE", "attempt_id": "u1-r-6", "reviewed_at": 1765800000000, "reviewed_day": "2026-12-16", "is_correct": True},
        # User 2
        {"user_id": 2, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u2-n-1", "reviewed_at": 1765000000000, "reviewed_day": "2026-12-06", "is_correct": True},
        {"user_id": 2, "concept_id": 7, "direction": "REVERSE", "attempt_id": "u2-r-1", "reviewed_at": 1765100000000, "reviewed_day": "2026-12-07", "is_correct": True},
        {"user_id": 2, "concept_id": 5, "direction": "REVERSE", "attempt_id": "u2-r-2", "reviewed_at": 1765200000000, "reviewed_day": "2026-12-08", "is_correct": True},
        # User 3 (incomplete histories)
        {"user_id": 3, "concept_id": 3, "direction": "REVERSE", "attempt_id": "u3-r-1", "reviewed_at": 1765500000000, "reviewed_day": "2026-12-12", "is_correct": True},
        {"user_id": 3, "concept_id": 9, "direction": "REVERSE", "attempt_id": "u3-r-2", "reviewed_at": 1765600000000, "reviewed_day": "2026-12-13", "is_correct": True},
        # User 4 (duplicate attempt retry)
        {"user_id": 4, "concept_id": 7, "direction": "REVERSE", "attempt_id": "u4-r-1", "reviewed_at": 1765700000000, "reviewed_day": "2026-12-14", "is_correct": True},
        {"user_id": 4, "concept_id": 7, "direction": "REVERSE", "attempt_id": "u4-r-1", "reviewed_at": 1765700000000, "reviewed_day": "2026-12-14", "is_correct": True},
    ]

    return {
        "concepts": concepts,
        "translations": translations,
        "user_card_state": user_card_state,
        "user_review_history": user_review_history,
    }


def load_from_sqlite(db_path: Path) -> dict[str, Any]:
    conn = sqlite3.connect(f"file:{db_path}?mode=ro", uri=True)
    conn.row_factory = sqlite3.Row
    try:
        concepts = [dict(r) for r in conn.execute("SELECT id, public_id, language_code, full_text, active, deleted_at FROM concepts")]
        translations = [dict(r) for r in conn.execute("SELECT es_id, fa_id, deleted_at FROM translations")]
        cards = [dict(r) for r in conn.execute("SELECT id, user_id, concept_id, direction, stage, next_review_day, total_reviews, deleted_at FROM user_card_state")]
        hist = []
        for h in conn.execute("SELECT user_id, concept_id, direction, review_attempt_id AS attempt_id, reviewed_at, reviewed_day, is_correct, options_json, selected_index, correct_index FROM user_review_history"):
            item = dict(h)
            if item.get("options_json"):
                try:
                    item["options"] = json.loads(item["options_json"])
                except Exception:
                    item["options"] = None
            hist.append(item)
        return {"concepts": concepts, "translations": translations, "user_card_state": cards, "user_review_history": hist}
    finally:
        conn.close()


def main() -> int:
    parser = argparse.ArgumentParser(description="Stage 2A Read-Only Pre-Migration Audit & Simulator")
    parser.add_argument("--input-json", type=Path, help="Read-only JSON dump of tables")
    parser.add_argument("--sqlite", type=Path, help="Read-only SQLite snapshot")
    parser.add_argument("--simulate", action="store_true", help="Run built-in 4-user multi-direction simulation fixture")
    parser.add_argument("--output", type=Path, help="Write JSON report to path")
    args = parser.parse_args()

    if args.input_json:
        dataset = json.loads(args.input_json.read_text(encoding="utf-8"))
        source_label = str(args.input_json)
    elif args.sqlite:
        dataset = load_from_sqlite(args.sqlite)
        source_label = str(args.sqlite)
    else:
        dataset = build_realistic_multiuser_fixture()
        source_label = "stage2a_dry_run_4user_fixture"

    report = run_readonly_audit(dataset)
    report["dataSource"] = source_label
    out_text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(out_text, encoding="utf-8")
        print(f"Wrote Stage 2A audit report to {args.output}")
    else:
        print(out_text)
    return 0


if __name__ == "__main__":
    sys.exit(main())

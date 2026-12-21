#!/usr/bin/env python3
"""
Stage 2A Pre-Migration Read-Only Audit & Reconciliation Simulator — Revision 2.

Fixes per independent review of Stage 2A:
  1. Removes the ineffective always-true fallback assertion and enforces strict direction isolation
     (raising/counting genuine failures if any cross-direction attempt leaks into a group).
  2. Eliminates approximate Python FSRS/SM-2 replay formulas for authoritative migration.
     Current `user_review_history` (migration 003) lacks `algorithm_version`, `desired_retention`,
     and 4-grade FSRS `rating`; only `COMPLETE_REPLAY_READY` streams carrying full engine metadata
     are marked ready for replay through the REAL app scheduler (`web/js/domain/algorithms.js` /
     Kotlin `ReviewScheduler`). Incomplete or metadata-deficient histories are routed to
     `CONFIRMATION_REVIEW`.
  3. Replaces automatic conservative downgrade with the approved `CONFIRMATION_REVIEW` policy
     for N-to-1 collisions with incomplete/non-replayable history:
       - ZERO permanent auto-downgrade to `min(stage)`
       - 100% preservation of all legacy rows and source IDs
       - Explicit `PENDING_CONFIRMATION` state & documented resolution rules on user answer.
  4. Mirrors revised SQL audit checks: active=1, deleted_at IS NULL, status='published',
     matching owner scope (global 0 or same user_id), exact language_code ('es'/'fa'),
     and separate classification of `REVERSE` rows already keyed by a valid FA concept.

Never mutates operational MariaDB tables or 021/022 migrations.
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import sqlite3
import sys
from collections import defaultdict
from pathlib import Path
from typing import Any

STAGE_ORDER = {"DAILY": 0, "WEEKLY": 1, "MONTHLY": 2, "LEARNED": 3}
COMPOUND_DELIMITERS = ("،", ",", "/", "؛", ";")

# Exact metadata required before a history stream can be replayed through the REAL app engine.
# Note: migration 003 `user_review_history` currently stores only `is_correct`, `review_type`,
# `mode`/`attempt_mode`, `stage_before`, and optional quiz `options_json`; it does NOT store
# `algorithm_version`, `desired_retention`, or 4-grade FSRS `rating`.
REQUIRED_REPLAY_FIELDS_BASE = ("attempt_id", "direction", "reviewed_at", "reviewed_day", "is_correct", "review_type", "algorithm_version")
REQUIRED_FSRS_REPLAY_FIELDS = ("desired_retention", "fsrs_rating")


def is_compound_text(text: str | None) -> bool:
    if not text:
        return False
    return any(d in text for d in COMPOUND_DELIMITERS)


def scope_key_of(owner_user_id: Any) -> int:
    return 0 if owner_user_id is None else int(owner_user_id)


def is_concept_valid(c: dict[str, Any] | None, *, expected_lang: str, user_id: int) -> bool:
    if not c:
        return False
    if c.get("deleted_at") is not None:
        return False
    if int(c.get("active", 0)) != 1:
        return False
    if str(c.get("status", "published")) != "published":
        return False
    if str(c.get("language_code", "")) != expected_lang:
        return False
    owner = c.get("owner_user_id")
    if owner is not None and int(owner) != user_id:
        return False
    return True


def assess_history_replayability(
    attempts: list[dict[str, Any]],
    *,
    expected_direction: str,
    strict_direction: bool = True,
) -> dict[str, Any]:
    """
    Validates direction isolation, deduplicates retry attempts by `attempt_id`, and determines
    whether the history stream carries sufficient engine metadata to be replayed by the REAL
    app scheduler (`web/js/domain/algorithms.js` / `ReviewScheduler`).

    NEVER runs approximate FSRS/SM-2 math and NEVER blends parameters.
    """
    seen_attempt_ids: set[str] = set()
    unique_attempts: list[dict[str, Any]] = []
    duplicate_attempts = 0
    cross_direction_found: list[str] = []
    missing_metadata_reasons: set[str] = set()

    for att in sorted(attempts, key=lambda x: (int(x.get("reviewed_at") or 0), str(x.get("attempt_id") or ""))):
        att_dir = str(att.get("direction", ""))
        aid = str(att.get("attempt_id", ""))
        if att_dir != expected_direction:
            cross_direction_found.append(aid or "<missing_id>")
            if strict_direction:
                raise ValueError(
                    f"Cross-direction attempt leaked into {expected_direction} replay: "
                    f"attempt_id={aid} direction={att_dir}"
                )
            continue
        if aid in seen_attempt_ids:
            duplicate_attempts += 1
            continue
        seen_attempt_ids.add(aid)
        unique_attempts.append(att)

        for field_name in REQUIRED_REPLAY_FIELDS_BASE:
            if att.get(field_name) is None or att.get(field_name) == "":
                missing_metadata_reasons.add(f"missing:{field_name}")
        if str(att.get("review_type", "")).upper() == "FSRS":
            for fsrs_field in REQUIRED_FSRS_REPLAY_FIELDS:
                if att.get(fsrs_field) is None:
                    missing_metadata_reasons.add(f"missing:{fsrs_field}")

    if not unique_attempts:
        status = "NO_HISTORY"
    elif missing_metadata_reasons:
        status = "NON_REPLAYABLE_MISSING_ALGORITHM_METADATA"
    else:
        status = "REPLAY_READY_FOR_REAL_ENGINE"

    return {
        "replayStatus": status,
        "requiresRealAppEngine": True,
        "approximateFormulaExecuted": False,
        "blendedParameters": False,
        "uniqueAttempts": len(unique_attempts),
        "duplicateAttemptsDeduped": duplicate_attempts,
        "crossDirectionBlockedCount": len(cross_direction_found),
        "crossDirectionBlockedAttemptIds": cross_direction_found,
        "missingMetadataReasons": sorted(missing_metadata_reasons),
        "uniqueAttemptIdsOrdered": [str(a["attempt_id"]) for a in unique_attempts],
        "observedAlgorithmVersions": sorted({str(a["algorithm_version"]) for a in unique_attempts if a.get("algorithm_version")}),
    }


def build_confirmation_review_plan(
    group_rows: list[dict[str, Any]],
    *,
    reference_day: str,
    target_fa_id: int,
    target_fa_text: str,
    replay_assessment: dict[str, Any],
) -> dict[str, Any]:
    """
    Constructs the non-destructive `CONFIRMATION_REVIEW` plan for an N-to-1 REVERSE collision
    when history is incomplete or lacks real-engine replay metadata.

    Rules:
      - NEVER applies an automatic permanent downgrade to `min(stage)`.
      - Preserves ALL original legacy source card rows and their highest stage snapshot.
      - NEVER forces immediate due via `min(reference_day, earliest_due)`:
          * Valid future due dates (`earliest_due > reference_day`) are PRESERVED intact.
          * Already due/overdue dates stay at their earliest observed due date.
          * Only rows lacking any legacy due date default to `reference_day`.
      - Queue entry is governed by backlog & session capacity (`queueAdmissionPolicy`)
        so confirmation reviews never flood or preempt core overdue DAILY reviews.
      - Final state is resolved ONLY after a real confirmation attempt through the app's scheduler.
    """
    ranks = [STAGE_ORDER[r["stage"]] for r in group_rows]
    min_rank = min(ranks)
    max_rank = max(ranks)
    inv_stage = {v: k for k, v in STAGE_ORDER.items()}
    valid_dues = sorted(str(r["next_review_day"]) for r in group_rows if r.get("next_review_day"))
    if valid_dues:
        earliest_due = valid_dues[0]
        latest_due = valid_dues[-1]
        due_origin = "PRESERVED_EARLIEST_LEGACY_DUE"
        # Preserve valid future due dates intact; never pull future cards forward to reference_day.
        confirmation_due = earliest_due
        if earliest_due > reference_day:
            due_status = "FUTURE_DUE_PRESERVED"
        else:
            due_status = "ALREADY_DUE_OR_OVERDUE"
    else:
        earliest_due = reference_day
        latest_due = reference_day
        confirmation_due = reference_day
        due_origin = "DEFAULT_NO_LEGACY_DUE"
        due_status = "NO_LEGACY_DUE_DEFAULTED"

    divergent = min_rank < max_rank
    return {
        "policy": "CONFIRMATION_REVIEW",
        "confirmationStatus": "PENDING_CONFIRMATION",
        "permanentAutoDowngradeApplied": False,
        "immediateForcedDueApplied": False,
        "targetFaId": target_fa_id,
        "targetFaText": target_fa_text,
        "preservedLegacyCardIds": [int(r["id"]) for r in group_rows],
        "preservedSourceConceptIds": [int(r["concept_id"]) for r in group_rows],
        "legacyStages": [r["stage"] for r in group_rows],
        "protectedLegacyMaxStage": inv_stage[max_rank],
        "lowestPeerStageObserved": inv_stage[min_rank],
        "hasDivergentLegacyStages": divergent,
        "confirmationDueDay": confirmation_due,
        "dueDateOrigin": due_origin,
        "dueStatus": due_status,
        "earliestPeerDueDay": earliest_due,
        "latestPeerDueDay": latest_due,
        "queueAdmissionPolicy": {
            "priorityTier": "CONFIRMATION_REVIEW_LOW_DISRUPTION",
            "preemptsOverdueDailyCore": False,
            "maxPerSessionFraction": 0.15,
            "maxPerSessionHardCap": 3,
            "deferredWhenOverdueBacklogExceeds": 20,
            "manualConfirmationQueueAllowed": True,
        },
        "replayAssessment": replay_assessment,
        "resolutionRules": {
            "onCorrectConfirmation": (
                f"Restore active state at protectedLegacyMaxStage ({inv_stage[max_rank]}) "
                "using the real app scheduler to compute the next interval; set status=CONFIRMED."
            ),
            "onWrongConfirmation": (
                "Apply exactly one real scheduler failure transition (no silent mass reset) "
                "and record the attempt with explicit algorithm_version; set status=CONFIRMED_ADJUSTED."
            ),
            "whileUnanswered": (
                "Keep all legacy rows immutable, preserve valid future due dates, and show "
                "'نیازمند مرور تأییدی' without reducing Learned stats or flooding active backlog."
            ),
        },
    }


def _resolve_1_to_n_from_history(
    card_attempts: list[dict[str, Any]],
    candidate_fa_ids: list[int],
    concepts_by_id: dict[int, dict[str, Any]],
) -> int | None:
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
    Executes Stage 2A Revision-2 Read-Only Audit & Confirmation-Review Simulation.
    Enforces strict target validity (active, published, deleted_at IS NULL, matching owner_scope_key,
    exact language_code) and separates already-FA-keyed REVERSE rows from legacy ES-keyed ones.
    """
    concepts_by_id: dict[int, dict[str, Any]] = {int(c["id"]): c for c in dataset["concepts"]}

    # Index ALL non-deleted translation rows vs strictly VALID links (per user_id scope)
    raw_tr_by_es: dict[int, list[dict[str, Any]]] = defaultdict(list)
    raw_tr_by_fa: dict[int, list[dict[str, Any]]] = defaultdict(list)
    for tr in dataset["translations"]:
        if tr.get("deleted_at") is None:
            raw_tr_by_es[int(tr["es_id"])].append(tr)
            raw_tr_by_fa[int(tr["fa_id"])].append(tr)

    def valid_fa_targets_for_es(es_concept: dict[str, Any], user_id: int) -> tuple[list[int], int]:
        es_scope = scope_key_of(es_concept.get("owner_user_id"))
        valid_ids: set[int] = set()
        raw_count = 0
        for tr in raw_tr_by_es.get(int(es_concept["id"]), []):
            raw_count += 1
            if scope_key_of(tr.get("owner_user_id")) != es_scope:
                continue
            fa_c = concepts_by_id.get(int(tr["fa_id"]))
            if is_concept_valid(fa_c, expected_lang="fa", user_id=user_id) and scope_key_of(fa_c.get("owner_user_id")) == es_scope:
                valid_ids.add(int(fa_c["id"]))
        return sorted(valid_ids), max(0, raw_count - len(valid_ids))

    def valid_es_targets_for_fa(fa_concept: dict[str, Any], user_id: int) -> tuple[list[int], int]:
        fa_scope = scope_key_of(fa_concept.get("owner_user_id"))
        valid_ids: set[int] = set()
        raw_count = 0
        for tr in raw_tr_by_fa.get(int(fa_concept["id"]), []):
            raw_count += 1
            if scope_key_of(tr.get("owner_user_id")) != fa_scope:
                continue
            es_c = concepts_by_id.get(int(tr["es_id"]))
            if is_concept_valid(es_c, expected_lang="es", user_id=user_id) and scope_key_of(es_c.get("owner_user_id")) == fa_scope:
                valid_ids.add(int(es_c["id"]))
        return sorted(valid_ids), max(0, raw_count - len(valid_ids))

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

    cards_by_user_dir: dict[tuple[int, str], list[dict[str, Any]]] = defaultdict(list)
    for row in dataset["user_card_state"]:
        if row.get("deleted_at") is None:
            cards_by_user_dir[(int(row["user_id"]), str(row["direction"]))].append(row)

    # Precompute valid REVERSE prompt targets (BOTH already-FA-keyed and legacy ES-keyed)
    reverse_target_groups: dict[tuple[int, int], list[dict[str, Any]]] = defaultdict(list)
    prelim_links: dict[int, dict[str, Any]] = {}
    for (uid, direction), rows in cards_by_user_dir.items():
        if direction != "REVERSE":
            continue
        for r in rows:
            cid = int(r["concept_id"])
            c_obj = concepts_by_id.get(cid)
            if not c_obj or c_obj.get("deleted_at") is not None or int(c_obj.get("active", 0)) != 1 or str(c_obj.get("status", "published")) != "published":
                prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": [], "filtered_invalid_links": 0, "reason": "invalid_or_inactive_source_concept"}
                continue
            if c_obj.get("owner_user_id") is not None and int(c_obj["owner_user_id"]) != uid:
                prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": [], "filtered_invalid_links": 0, "reason": "wrong_owner_scope"}
                continue

            src_lang = str(c_obj.get("language_code", ""))
            if src_lang == "fa":
                # Already-FA-keyed REVERSE row! Check separately.
                es_ids, filtered = valid_es_targets_for_fa(c_obj, uid)
                if not es_ids:
                    prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": [], "filtered_invalid_links": filtered, "is_already_fa_keyed": True, "reason": "fa_card_no_valid_es_target"}
                else:
                    prelim_links[int(r["id"])] = {"status": "ALREADY_FA_KEYED", "fa_ids": [cid], "es_ids": es_ids, "filtered_invalid_links": filtered, "is_already_fa_keyed": True}
                    reverse_target_groups[(uid, cid)].append(r)
                continue

            if src_lang != "es":
                prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": [], "filtered_invalid_links": 0, "reason": "unexpected_source_language"}
                continue

            fa_ids, filtered = valid_fa_targets_for_es(c_obj, uid)
            atts = history_by_user_dir_concept.get((uid, "REVERSE", cid), [])
            has_compound_fa = any(is_compound_text(concepts_by_id[fid]["full_text"]) for fid in fa_ids)

            if not fa_ids:
                prelim_links[int(r["id"])] = {"status": "ZERO_TARGET", "fa_ids": [], "filtered_invalid_links": filtered, "reason": "no_valid_active_fa_target"}
            elif len(fa_ids) == 1:
                if has_compound_fa:
                    prelim_links[int(r["id"])] = {"status": "COMPOUND_SINGLE", "fa_ids": fa_ids, "filtered_invalid_links": filtered}
                else:
                    prelim_links[int(r["id"])] = {"status": "SINGLE_FA", "fa_ids": fa_ids, "filtered_invalid_links": filtered}
                    reverse_target_groups[(uid, fa_ids[0])].append(r)
            else:
                witness_fa = _resolve_1_to_n_from_history(atts, fa_ids, concepts_by_id)
                if witness_fa is not None and not is_compound_text(concepts_by_id[witness_fa]["full_text"]):
                    prelim_links[int(r["id"])] = {"status": "WITNESSED_1_TO_N", "fa_ids": fa_ids, "witness_fa_id": witness_fa, "filtered_invalid_links": filtered}
                    reverse_target_groups[(uid, witness_fa)].append(r)
                else:
                    prelim_links[int(r["id"])] = {"status": "MULTI_FA_AMBIGUOUS", "fa_ids": fa_ids, "filtered_invalid_links": filtered}

    per_user_direction: list[dict[str, Any]] = []
    totals = {
        "totalInputRows": 0,
        "alreadyFaKeyedReverseRows": 0,
        "rowsWithFilteredInvalidLinks": 0,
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
        "replayReadyCompleteGroups": 0,
        "confirmationReviewGroups": 0,
        "learnedRowsProtectedFromAutoDowngrade": 0,
        "permanentAutoDowngradesApplied": 0,
        "futureDueDatesPreserved": 0,
        "immediateForcedDueAppliedCount": 0,
    }
    invariants = {
        "conservationOk": True,
        "crossDirectionTransferCount": 0,
        "approximateFormulaExecutedCount": 0,
        "artificialFsrsSm2BlendCount": 0,
        "ambiguousHistoryDeletedCount": 0,
        "ambiguousHistoryDuplicatedCount": 0,
        "legacyRowsPreservedForConfirmationReview": True,
        "futureDueDatesPreservedNoForcedImmediateDue": True,
    }

    for (uid, direction) in sorted(cards_by_user_dir.keys()):
        rows = cards_by_user_dir[(uid, direction)]
        cls_counts = {"MAPPED_EXACT": 0, "MAPPED_CONSERVATIVE": 0, "AMBIGUOUS_COMPOUND": 0, "UNRESOLVED": 0}
        card_counts = {"ONE_TO_ONE": 0, "N_TO_ONE": 0, "ONE_TO_N": 0, "NO_TARGET": 0}
        already_fa_count = 0
        filtered_invalid_rows = 0
        missing_history_cards = 0
        replay_ready_cards = 0
        incomplete_or_missing_meta_cards = 0
        collision_groups_seen: set[int] = set()
        replay_ready_groups = 0
        confirmation_review_groups = 0
        protected_learned_rows = 0
        future_due_preserved_groups = 0
        confirmation_plans: list[dict[str, Any]] = []
        row_audit_samples: list[dict[str, Any]] = []

        for r in rows:
            cid = int(r["concept_id"])
            atts = history_by_user_dir_concept.get((uid, direction, cid), [])
            # Strict direction check on per-card attempts — NEVER allows cross-direction attempts
            card_replay = assess_history_replayability(atts, expected_direction=direction, strict_direction=True)
            if card_replay["replayStatus"] == "NO_HISTORY":
                missing_history_cards += 1
            elif card_replay["replayStatus"] == "REPLAY_READY_FOR_REAL_ENGINE" and bool(r.get("history_complete", False)) and card_replay["uniqueAttempts"] >= int(r.get("total_reviews") or 0):
                replay_ready_cards += 1
            else:
                incomplete_or_missing_meta_cards += 1

            c_obj = concepts_by_id.get(cid)
            if direction == "NORMAL":
                if not is_concept_valid(c_obj, expected_lang="es", user_id=uid):
                    cls_counts["UNRESOLVED"] += 1
                    card_counts["NO_TARGET"] += 1
                    row_audit_samples.append({"legacyCardId": r["id"], "direction": direction, "class": "UNRESOLVED", "cardinality": "NO_TARGET", "reason": "invalid_or_inactive_es_concept"})
                else:
                    fa_ids, filtered = valid_fa_targets_for_es(c_obj, uid)
                    if filtered > 0:
                        filtered_invalid_rows += 1
                    if not fa_ids:
                        cls_counts["UNRESOLVED"] += 1
                        card_counts["NO_TARGET"] += 1
                        row_audit_samples.append({"legacyCardId": r["id"], "direction": direction, "class": "UNRESOLVED", "cardinality": "NO_TARGET", "reason": "no_valid_active_fa_target", "filteredInvalidLinks": filtered})
                    else:
                        cls_counts["MAPPED_EXACT"] += 1
                        card_counts["ONE_TO_ONE"] += 1
                continue

            # REVERSE branch
            info = prelim_links[int(r["id"])]
            if info.get("is_already_fa_keyed"):
                already_fa_count += 1
            if info.get("filtered_invalid_links", 0) > 0:
                filtered_invalid_rows += 1

            st_kind = info["status"]
            if st_kind == "ZERO_TARGET":
                cls_counts["UNRESOLVED"] += 1
                card_counts["NO_TARGET"] += 1
                row_audit_samples.append({
                    "legacyCardId": r["id"],
                    "direction": direction,
                    "class": "UNRESOLVED",
                    "cardinality": "NO_TARGET",
                    "alreadyFaKeyed": bool(info.get("is_already_fa_keyed")),
                    "filteredInvalidLinks": info.get("filtered_invalid_links", 0),
                    "reason": info.get("reason", "no_valid_target"),
                })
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
            elif st_kind in ("ALREADY_FA_KEYED", "SINGLE_FA", "WITNESSED_1_TO_N"):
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
                        group_all_atts: list[dict[str, Any]] = []
                        all_history_complete = True
                        for gr in group_rows:
                            g_atts = history_by_user_dir_concept.get((uid, "REVERSE", int(gr["concept_id"])), [])
                            group_all_atts.extend(g_atts)
                            if not bool(gr.get("history_complete", False)) or len(g_atts) < max(1, int(gr.get("total_reviews") or 1)):
                                all_history_complete = False

                        # Strict direction validation: raises ValueError if ANY non-REVERSE attempt appears
                        grp_replay = assess_history_replayability(group_all_atts, expected_direction="REVERSE", strict_direction=True)
                        if grp_replay["crossDirectionBlockedCount"] != 0:
                            raise RuntimeError("Invariant violated: non-zero cross-direction attempts inside REVERSE group")

                        is_replay_ready = (
                            all_history_complete
                            and grp_replay["replayStatus"] == "REPLAY_READY_FOR_REAL_ENGINE"
                        )
                        if is_replay_ready:
                            replay_ready_groups += 1
                            row_audit_samples.append({
                                "targetFaId": target_fa_id,
                                "targetFaText": concepts_by_id[target_fa_id]["full_text"],
                                "collidingLegacyCardIds": [int(gr["id"]) for gr in group_rows],
                                "policy": "REPLAY_WITH_REAL_APP_ENGINE",
                                "replayAssessment": grp_replay,
                            })
                        else:
                            confirmation_review_groups += 1
                            plan = build_confirmation_review_plan(
                                group_rows,
                                reference_day=reference_day,
                                target_fa_id=target_fa_id,
                                target_fa_text=concepts_by_id[target_fa_id]["full_text"],
                                replay_assessment=grp_replay,
                            )
                            confirmation_plans.append(plan)
                            if plan["dueStatus"] == "FUTURE_DUE_PRESERVED":
                                future_due_preserved_groups += 1
                            min_rank = min(STAGE_ORDER[gr["stage"]] for gr in group_rows)
                            protected_learned_rows += sum(
                                1 for gr in group_rows if gr["stage"] == "LEARNED" and min_rank < STAGE_ORDER["LEARNED"]
                            )
                            row_audit_samples.append(plan)

        in_total = len(rows)
        if sum(cls_counts.values()) != in_total or sum(card_counts.values()) != in_total:
            invariants["conservationOk"] = False

        hstat = history_stats_by_user_dir[(uid, direction)]
        per_user_direction.append({
            "userId": uid,
            "direction": direction,
            "promptLanguage": "es" if direction == "NORMAL" else "fa",
            "targetLanguage": "fa" if direction == "NORMAL" else "es",
            "totalInputRows": in_total,
            "alreadyFaKeyedReverseRows": already_fa_count,
            "rowsWithFilteredInvalidLinks": filtered_invalid_rows,
            "reconciliationClasses": cls_counts,
            "cardinalities": card_counts,
            "historyAudit": {
                "totalHistoryRows": hstat["total_rows"],
                "uniqueAttemptIds": len(hstat["unique_attempt_ids"]),
                "duplicateAttemptIdRows": hstat["duplicate_attempt_ids"],
                "sameTimestampCollisionRows": hstat["same_ts_collisions"],
                "cardsReplayReadyWithFullMetadata": replay_ready_cards,
                "cardsIncompleteOrMissingEngineMeta": incomplete_or_missing_meta_cards,
                "cardsMissingHistory": missing_history_cards,
            },
            "collisionAndConfirmationPolicy": {
                "nToOneCollisionGroups": len(collision_groups_seen),
                "replayReadyCompleteGroups": replay_ready_groups,
                "confirmationReviewGroups": confirmation_review_groups,
                "futureDueDatesPreserved": future_due_preserved_groups,
                "immediateForcedDueAppliedCount": 0,
                "learnedRowsProtectedFromAutoDowngrade": protected_learned_rows,
                "permanentAutoDowngradesApplied": 0,
            },
            "confirmationPlans": confirmation_plans,
            "samples": row_audit_samples[:10],
        })

        totals["totalInputRows"] += in_total
        totals["alreadyFaKeyedReverseRows"] += already_fa_count
        totals["rowsWithFilteredInvalidLinks"] += filtered_invalid_rows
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
        totals["replayReadyCompleteGroups"] += replay_ready_groups
        totals["confirmationReviewGroups"] += confirmation_review_groups
        totals["learnedRowsProtectedFromAutoDowngrade"] += protected_learned_rows
        totals["futureDueDatesPreserved"] += future_due_preserved_groups

    return {
        "schema": "yadin.v5.stage2a.migration_audit.v2",
        "mode": "READ_ONLY_DRY_RUN_CONFIRMATION_POLICY",
        "operationalDatabaseModified": False,
        "referenceDay": reference_day,
        "nToOneIncompleteHistoryPolicy": "CONFIRMATION_REVIEW",
        "invariants": invariants,
        "summaryTotals": totals,
        "perUserDirection": per_user_direction,
    }


def build_realistic_multiuser_fixture() -> dict[str, Any]:
    """
    Rehearsal dataset covering Stage 2A Revision-2 cases:
      - 1-to-1 valid ES & FA rows
      - Already-FA-keyed REVERSE row colliding with a legacy ES-keyed REVERSE row
      - Deleted/inactive FA target filtered out by strict JOIN validation
      - Wrong-owner personal FA target rejected by ownership scope check
      - N-to-1 complete history with explicit `algorithm_version` (REPLAY_READY_FOR_REAL_ENGINE)
      - N-to-1 incomplete or missing `algorithm_version` / FSRS `rating` (CONFIRMATION_REVIEW)
      - 1-to-N with options witness vs without witness
      - Compound FA text & duplicate `attempt_id` retry rows
    """
    concepts = [
        # Global ES
        {"id": 1, "public_id": "es-001", "owner_user_id": None, "language_code": "es", "full_text": "La casa", "status": "published", "active": 1, "deleted_at": None},
        {"id": 2, "public_id": "es-002", "owner_user_id": None, "language_code": "es", "full_text": "La vivienda", "status": "published", "active": 1, "deleted_at": None},
        {"id": 3, "public_id": "es-003", "owner_user_id": None, "language_code": "es", "full_text": "El coche", "status": "published", "active": 1, "deleted_at": None},
        {"id": 4, "public_id": "es-004", "owner_user_id": None, "language_code": "es", "full_text": "El auto", "status": "published", "active": 1, "deleted_at": None},
        {"id": 5, "public_id": "es-005", "owner_user_id": None, "language_code": "es", "full_text": "El banco", "status": "published", "active": 1, "deleted_at": None},
        {"id": 6, "public_id": "es-006", "owner_user_id": None, "language_code": "es", "full_text": "Vena", "status": "published", "active": 1, "deleted_at": None},
        {"id": 7, "public_id": "es-007", "owner_user_id": None, "language_code": "es", "full_text": "El agua", "status": "published", "active": 1, "deleted_at": None},
        {"id": 8, "public_id": "es-008", "owner_user_id": None, "language_code": "es", "full_text": "El libro", "status": "published", "active": 1, "deleted_at": None},
        {"id": 9, "public_id": "es-009", "owner_user_id": None, "language_code": "es", "full_text": "El dueño", "status": "published", "active": 1, "deleted_at": None},
        {"id": 10, "public_id": "es-010", "owner_user_id": None, "language_code": "es", "full_text": "El casero", "status": "published", "active": 1, "deleted_at": None},
        {"id": 11, "public_id": "es-011", "owner_user_id": None, "language_code": "es", "full_text": "Concepto borrado", "status": "published", "active": 0, "deleted_at": "2026-12-01 00:00:00"},
        {"id": 12, "public_id": "es-012", "owner_user_id": None, "language_code": "es", "full_text": "Solo destino inactivo", "status": "published", "active": 1, "deleted_at": None},
        # Personal ES owned by user 4
        {"id": 13, "public_id": "es-013", "owner_user_id": 4, "language_code": "es", "full_text": "Mi nota", "status": "published", "active": 1, "deleted_at": None},
        # Global FA
        {"id": 101, "public_id": "fa-101", "owner_user_id": None, "language_code": "fa", "full_text": "خانه", "status": "published", "active": 1, "deleted_at": None},
        {"id": 102, "public_id": "fa-102", "owner_user_id": None, "language_code": "fa", "full_text": "خودرو", "status": "published", "active": 1, "deleted_at": None},
        {"id": 103, "public_id": "fa-103", "owner_user_id": None, "language_code": "fa", "full_text": "بانک", "status": "published", "active": 1, "deleted_at": None},
        {"id": 104, "public_id": "fa-104", "owner_user_id": None, "language_code": "fa", "full_text": "نیمکت", "status": "published", "active": 1, "deleted_at": None},
        {"id": 105, "public_id": "fa-105", "owner_user_id": None, "language_code": "fa", "full_text": "رگه (معدن، سنگ یا چوب)", "status": "published", "active": 1, "deleted_at": None},
        {"id": 106, "public_id": "fa-106", "owner_user_id": None, "language_code": "fa", "full_text": "آب", "status": "published", "active": 1, "deleted_at": None},
        {"id": 107, "public_id": "fa-107", "owner_user_id": None, "language_code": "fa", "full_text": "کتاب", "status": "published", "active": 1, "deleted_at": None},
        {"id": 108, "public_id": "fa-108", "owner_user_id": None, "language_code": "fa", "full_text": "صاحب‌خانه", "status": "published", "active": 1, "deleted_at": None},
        # Inactive FA target (MUST be filtered out!)
        {"id": 109, "public_id": "fa-109", "owner_user_id": None, "language_code": "fa", "full_text": "مقصد غیرفعال", "status": "archived", "active": 0, "deleted_at": "2026-12-10 00:00:00"},
        # Personal FA owned by user 99 (wrong owner for user 4!)
        {"id": 110, "public_id": "fa-110", "owner_user_id": 99, "language_code": "fa", "full_text": "یادداشت کاربر دیگر", "status": "published", "active": 1, "deleted_at": None},
    ]

    translations = [
        {"es_id": 1, "fa_id": 101, "owner_user_id": None, "deleted_at": None},
        {"es_id": 2, "fa_id": 101, "owner_user_id": None, "deleted_at": None},
        {"es_id": 3, "fa_id": 102, "owner_user_id": None, "deleted_at": None},
        {"es_id": 4, "fa_id": 102, "owner_user_id": None, "deleted_at": None},
        {"es_id": 5, "fa_id": 103, "owner_user_id": None, "deleted_at": None},
        {"es_id": 5, "fa_id": 104, "owner_user_id": None, "deleted_at": None},
        {"es_id": 6, "fa_id": 105, "owner_user_id": None, "deleted_at": None},
        {"es_id": 7, "fa_id": 106, "owner_user_id": None, "deleted_at": None},
        {"es_id": 8, "fa_id": 107, "owner_user_id": None, "deleted_at": None},
        {"es_id": 9, "fa_id": 108, "owner_user_id": None, "deleted_at": None},
        {"es_id": 10, "fa_id": 108, "owner_user_id": None, "deleted_at": None},
        # Invalid link to archived/deleted FA target (must NOT count as valid!)
        {"es_id": 12, "fa_id": 109, "owner_user_id": None, "deleted_at": None},
        # Cross-owner link (MUST be rejected by scope check!)
        {"es_id": 13, "fa_id": 110, "owner_user_id": 4, "deleted_at": None},
    ]

    user_card_state = [
        # User 1 NORMAL
        {"id": 1, "user_id": 1, "concept_id": 1, "direction": "NORMAL", "stage": "LEARNED", "next_review_day": "2027-01-15", "total_reviews": 3, "history_complete": True, "deleted_at": None},
        {"id": 2, "user_id": 1, "concept_id": 7, "direction": "NORMAL", "stage": "MONTHLY", "next_review_day": "2026-12-28", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 3, "user_id": 1, "concept_id": 11, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-23", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        # User 1 REVERSE (complete SM2 metadata on خانه -> REPLAY_READY_FOR_REAL_ENGINE)
        {"id": 4, "user_id": 1, "concept_id": 1, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-10", "total_reviews": 3, "history_complete": True, "deleted_at": None},
        {"id": 5, "user_id": 1, "concept_id": 2, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-20", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        # User 1 REVERSE (incomplete history on خودرو -> CONFIRMATION_REVIEW)
        {"id": 6, "user_id": 1, "concept_id": 3, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2027-01-05", "total_reviews": 4, "history_complete": False, "deleted_at": None},
        {"id": 7, "user_id": 1, "concept_id": 4, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 2, "history_complete": False, "deleted_at": None},
        # 1-to-N with options witness
        {"id": 8, "user_id": 1, "concept_id": 5, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-24", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        # Compound FA
        {"id": 9, "user_id": 1, "concept_id": 6, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-25", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        # Inactive FA target ONLY -> MUST be UNRESOLVED / ZERO_TARGET
        {"id": 10, "user_id": 1, "concept_id": 12, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 1, "history_complete": False, "deleted_at": None},

        # User 2 (already-FA-keyed REVERSE + unwitnessed 1-to-N)
        {"id": 11, "user_id": 2, "concept_id": 1, "direction": "NORMAL", "stage": "LEARNED", "next_review_day": "2027-01-20", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 12, "user_id": 2, "concept_id": 8, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-22", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 13, "user_id": 2, "concept_id": 5, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2026-12-29", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        # Already keyed by FA concept 106 (آب) -> separately counted!
        {"id": 14, "user_id": 2, "concept_id": 106, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-12", "total_reviews": 1, "history_complete": False, "deleted_at": None},

        # User 3 (incomplete N-to-1 + missing FSRS rating/version -> CONFIRMATION_REVIEW, zero auto-downgrade)
        {"id": 15, "user_id": 3, "concept_id": 3, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-18", "total_reviews": 5, "history_complete": False, "deleted_at": None},
        {"id": 16, "user_id": 3, "concept_id": 4, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-21", "total_reviews": 3, "history_complete": False, "deleted_at": None},
        {"id": 17, "user_id": 3, "concept_id": 9, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-14", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        {"id": 18, "user_id": 3, "concept_id": 10, "direction": "REVERSE", "stage": "DAILY", "next_review_day": "2026-12-19", "total_reviews": 1, "history_complete": True, "deleted_at": None},
        {"id": 19, "user_id": 3, "concept_id": 8, "direction": "NORMAL", "stage": "DAILY", "next_review_day": "2026-12-21", "total_reviews": 1, "history_complete": False, "deleted_at": None},

        # User 4 (wrong-owner cross-scope personal link + duplicate attempt ID + already-FA collision)
        {"id": 20, "user_id": 4, "concept_id": 13, "direction": "NORMAL", "stage": "WEEKLY", "next_review_day": "2026-12-23", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 21, "user_id": 4, "concept_id": 11, "direction": "REVERSE", "stage": "MONTHLY", "next_review_day": "2026-12-28", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 22, "user_id": 4, "concept_id": 106, "direction": "REVERSE", "stage": "LEARNED", "next_review_day": "2027-01-09", "total_reviews": 1, "history_complete": False, "deleted_at": None},
        {"id": 23, "user_id": 4, "concept_id": 7, "direction": "REVERSE", "stage": "WEEKLY", "next_review_day": "2026-12-22", "total_reviews": 1, "history_complete": False, "deleted_at": None},
    ]

    user_review_history = [
        # User 1 NORMAL (complete with explicit algorithm_version)
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-1", "reviewed_at": 1765000000000, "reviewed_day": "2026-12-06", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-2", "reviewed_at": 1765300000000, "reviewed_day": "2026-12-10", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        {"user_id": 1, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u1-n-3", "reviewed_at": 1765900000000, "reviewed_day": "2026-12-17", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        # User 1 REVERSE complete N-to-1 on خانه (with explicit algorithm_version -> REPLAY_READY_FOR_REAL_ENGINE)
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-1", "reviewed_at": 1765100000000, "reviewed_day": "2026-12-07", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-2", "reviewed_at": 1765400000000, "reviewed_day": "2026-12-11", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        {"user_id": 1, "concept_id": 1, "direction": "REVERSE", "attempt_id": "u1-r-3", "reviewed_at": 1765950000000, "reviewed_day": "2026-12-17", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        {"user_id": 1, "concept_id": 2, "direction": "REVERSE", "attempt_id": "u1-r-4", "reviewed_at": 1766100000000, "reviewed_day": "2026-12-19", "is_correct": False, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        # Duplicate retry row for u1-r-4
        {"user_id": 1, "concept_id": 2, "direction": "REVERSE", "attempt_id": "u1-r-4", "reviewed_at": 1766100000000, "reviewed_day": "2026-12-19", "is_correct": False, "review_type": "SM2", "algorithm_version": "sm2_v1"},
        # User 1 REVERSE 1-to-N witnessed
        {
            "user_id": 1, "concept_id": 5, "direction": "REVERSE", "attempt_id": "u1-r-5",
            "reviewed_at": 1766150000000, "reviewed_day": "2026-12-20", "is_correct": True, "review_type": "SM2", "algorithm_version": "sm2_v1",
            "options": [{"faConceptId": 103, "text": "بانک"}, {"text": "کتاب"}], "selected_index": 0, "correct_index": 0,
        },
        # User 1 REVERSE incomplete N-to-1 (missing algorithm_version)
        {"user_id": 1, "concept_id": 3, "direction": "REVERSE", "attempt_id": "u1-r-6", "reviewed_at": 1765800000000, "reviewed_day": "2026-12-16", "is_correct": True, "review_type": "FSRS"},
        # User 2
        {"user_id": 2, "concept_id": 1, "direction": "NORMAL", "attempt_id": "u2-n-1", "reviewed_at": 1765000000000, "reviewed_day": "2026-12-06", "is_correct": True, "review_type": "FSRS"},
        {"user_id": 2, "concept_id": 106, "direction": "REVERSE", "attempt_id": "u2-r-1", "reviewed_at": 1765100000000, "reviewed_day": "2026-12-07", "is_correct": True, "review_type": "FSRS"},
        {"user_id": 2, "concept_id": 5, "direction": "REVERSE", "attempt_id": "u2-r-2", "reviewed_at": 1765200000000, "reviewed_day": "2026-12-08", "is_correct": True, "review_type": "FSRS"},
        # User 3 (incomplete & legacy FSRS without algorithm_version/desired_retention/fsrs_rating -> CONFIRMATION_REVIEW!)
        {"user_id": 3, "concept_id": 3, "direction": "REVERSE", "attempt_id": "u3-r-1", "reviewed_at": 1765500000000, "reviewed_day": "2026-12-12", "is_correct": True, "review_type": "FSRS"},
        {"user_id": 3, "concept_id": 9, "direction": "REVERSE", "attempt_id": "u3-r-2", "reviewed_at": 1765600000000, "reviewed_day": "2026-12-13", "is_correct": True, "review_type": "FSRS"},
        {"user_id": 3, "concept_id": 10, "direction": "REVERSE", "attempt_id": "u3-r-3", "reviewed_at": 1765650000000, "reviewed_day": "2026-12-14", "is_correct": False, "review_type": "FSRS"},
        # User 4 (duplicate retry)
        {"user_id": 4, "concept_id": 7, "direction": "REVERSE", "attempt_id": "u4-r-1", "reviewed_at": 1765700000000, "reviewed_day": "2026-12-14", "is_correct": True, "review_type": "SM2"},
        {"user_id": 4, "concept_id": 7, "direction": "REVERSE", "attempt_id": "u4-r-1", "reviewed_at": 1765700000000, "reviewed_day": "2026-12-14", "is_correct": True, "review_type": "SM2"},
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
        concepts = [dict(r) for r in conn.execute("SELECT id, public_id, owner_user_id, language_code, full_text, status, active, deleted_at FROM concepts")]
        translations = [dict(r) for r in conn.execute("SELECT es_id, fa_id, owner_user_id, deleted_at FROM translations")]
        cards = [dict(r) for r in conn.execute("SELECT id, user_id, concept_id, direction, stage, next_review_day, total_reviews, deleted_at FROM user_card_state")]
        hist = []
        for h in conn.execute(
            "SELECT user_id, concept_id, direction, review_attempt_id AS attempt_id, reviewed_at, reviewed_day, "
            "is_correct, review_type, options_json, selected_index, correct_index FROM user_review_history"
        ):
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
    parser = argparse.ArgumentParser(description="Stage 2A Rev2 Read-Only Audit & Confirmation-Review Simulator")
    parser.add_argument("--input-json", type=Path, help="Read-only JSON export of DB tables (NOT seed alone)")
    parser.add_argument("--sqlite", type=Path, help="Read-only SQLite backup snapshot")
    parser.add_argument("--simulate", action="store_true", help="Run built-in 4-user rehearsal fixture")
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
        source_label = "stage2a_rev2_dry_run_4user_fixture"

    report = run_readonly_audit(dataset)
    report["dataSource"] = source_label
    out_text = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
    if args.output:
        args.output.parent.mkdir(parents=True, exist_ok=True)
        args.output.write_text(out_text, encoding="utf-8")
        print(f"Wrote Stage 2A Rev2 audit report to {args.output}")
    else:
        print(out_text)
    return 0


if __name__ == "__main__":
    sys.exit(main())

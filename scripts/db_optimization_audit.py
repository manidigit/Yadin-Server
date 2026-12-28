#!/usr/bin/env python3
"""Strictly read-only database optimization, dependency, redundancy, and G23 audit CLI.

Capabilities:
  1. --scan-repo: Scans database/migrations/*.sql, src/, web/js/, and android-reference/
     to produce an exact inventory of tables, read/write dependency sites, known column
     mismatches, Dual-Write entry points, and G23 dependencies.
  2. --sqlite <path>: Opens a SQLite database strictly in read-only mode (mode=ro +
     PRAGMA query_only=ON) and reports aggregate redundancy, Dual-Write parity,
     growth rates, dual-ID integrity, and G23 rollback safety (zero PII, zero writes).

Usage:
  python3 scripts/db_optimization_audit.py --scan-repo [--format json|markdown]
  python3 scripts/db_optimization_audit.py --sqlite path/to/db.sqlite [--format json|markdown]
"""

from __future__ import annotations

import argparse
import json
import re
import sqlite3
import sys
from pathlib import Path
from typing import Any

TRACKED_TABLES = [
    "contents",
    "user_learning_states",
    "user_difficulty_states",
    "user_card_state",
    "user_card_state_reconciliation",
    "catalog_id_mappings",
    "catalog_ambiguity_audit",
    "vocabulary_obsolete_ids",
    "g23_restore",
    "sync_operations",
    "sync_change_log",
    "vocabulary_changes",
    "audit_logs",
    "user_review_attempts",
    "user_review_history",
    "user_review_sessions",
    "user_review_session_items",
    "user_daily_stats",
    "access_tokens",
    "refresh_tokens",
    "rate_limits",
]

GROWTH_TABLES = [
    "sync_operations",
    "sync_change_log",
    "vocabulary_changes",
    "audit_logs",
    "user_review_attempts",
    "user_review_history",
    "access_tokens",
    "refresh_tokens",
    "rate_limits",
]

WRITE_RE = re.compile(
    r"(?:\bINSERT\s+(?:OR\s+IGNORE\s+|IGNORE\s+)?INTO|['\"]\s*INTO|\bUPDATE|\bDELETE\s+FROM|\bTRUNCATE\s+TABLE|\bCREATE\s+TABLE|\bDROP\s+TABLE|\bALTER\s+TABLE)\s+[`\"]?([a-zA-Z_][a-zA-Z0-9_]*)[`\"]?",
    re.IGNORECASE,
)
READ_RE = re.compile(
    r"\b(FROM|JOIN)\s+[`\"]?([a-zA-Z_][a-zA-Z0-9_]*)[`\"]?",
    re.IGNORECASE,
)
CREATE_TABLE_RE = re.compile(
    r"CREATE\s+TABLE\s+(?:IF\s+NOT\s+EXISTS\s+)?[`\"]?([a-zA-Z_][a-zA-Z0-9_]*)[`\"]?",
    re.IGNORECASE,
)


def scan_repository(root: Path) -> dict[str, Any]:
    migrations_dir = root / "database" / "migrations"
    migration_tables: dict[str, str] = {}
    if migrations_dir.is_dir():
        for sql_file in sorted(migrations_dir.glob("*.sql")):
            text = sql_file.read_text(encoding="utf-8", errors="ignore")
            for m in CREATE_TABLE_RE.finditer(text):
                name = m.group(1)
                migration_tables.setdefault(name, sql_file.name)

    runtime_tables: dict[str, str] = {}
    php_deps: dict[str, dict[str, list[str]]] = {
        t: {"read": [], "write": []} for t in TRACKED_TABLES
    }
    g23_dependencies: list[dict[str, Any]] = []
    known_defects: list[dict[str, str]] = []

    php_dir = root / "src"
    if php_dir.is_dir():
        for php_file in sorted(php_dir.rglob("*.php")):
            if php_file.name == "DatabaseOptimizationDiagnosticsService.php":
                continue
            rel = php_file.relative_to(root).as_posix()
            lines = php_file.read_text(encoding="utf-8", errors="ignore").splitlines()
            for lineno, line in enumerate(lines, start=1):
                for m in CREATE_TABLE_RE.finditer(line):
                    tname = m.group(1)
                    if tname not in migration_tables:
                        runtime_tables.setdefault(tname, f"{rel}:{lineno}")
                for m in WRITE_RE.finditer(line):
                    tname = m.group(1)
                    if tname in php_deps:
                        loc = f"{rel}:{lineno}"
                        if loc not in php_deps[tname]["write"]:
                            php_deps[tname]["write"].append(loc)
                for m in READ_RE.finditer(line):
                    tname = m.group(2)
                    if tname in php_deps:
                        loc = f"{rel}:{lineno}"
                        if loc not in php_deps[tname]["read"]:
                            php_deps[tname]["read"].append(loc)
                if php_file.name in {"G23Preview.php", "G23Merge.php"}:
                    for tname in (
                        "contents",
                        "concepts",
                        "translations",
                        "concept_relations",
                        "user_card_state",
                        "vocabulary_revisions",
                        "vocabulary_changes",
                        "g23_restore",
                    ):
                        if re.search(rf"\b{re.escape(tname)}\b", line):
                            g23_dependencies.append(
                                {"file": rel, "line": lineno, "table": tname}
                            )
                if "resolution_status" in line and "user_card_state_reconciliation" in line:
                    known_defects.append(
                        {
                            "kind": "column_name_mismatch",
                            "location": f"{rel}:{lineno}",
                            "detail": "Queries 'resolution_status' on user_card_state_reconciliation, but migration 024 defines 'reconciliation_status'.",
                        }
                    )

    web_dual_write_refs: list[str] = []
    web_dir = root / "web" / "js"
    if web_dir.is_dir():
        for js_file in sorted(web_dir.rglob("*.js")):
            rel = js_file.relative_to(root).as_posix()
            for lineno, line in enumerate(
                js_file.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1
            ):
                if re.search(r"keepLegacyDualWrite|v5EnqueueUserCardStateSync|'user_card_state'", line):
                    web_dual_write_refs.append(f"{rel}:{lineno}")

    android_ucs_refs: list[str] = []
    android_dir = root / "android-reference" / "app" / "src" / "main" / "java"
    if android_dir.is_dir():
        for kt_file in sorted(android_dir.rglob("*.kt")):
            rel = kt_file.relative_to(root).as_posix()
            for lineno, line in enumerate(
                kt_file.read_text(encoding="utf-8", errors="ignore").splitlines(), start=1
            ):
                if re.search(r"userCardStateDao|ENTITY_USER_CARD_STATE|user_card_state", line):
                    android_ucs_refs.append(f"{rel}:{lineno}")

    return {
        "readOnly": True,
        "legacyCleanupPermitted": False,
        "migrationTableCount": len(migration_tables),
        "runtimeTableCount": len(runtime_tables),
        "totalTableCount": len(migration_tables) + len(runtime_tables),
        "migrationTables": dict(sorted(migration_tables.items())),
        "runtimeTables": runtime_tables,
        "phpDependencies": php_deps,
        "g23Dependencies": g23_dependencies,
        "webDualWriteRefs": web_dual_write_refs,
        "androidUserCardStateRefs": android_ucs_refs,
        "knownDefects": known_defects,
    }


def _table_exists(conn: sqlite3.Connection, name: str) -> bool:
    row = conn.execute(
        "SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = ?", (name,)
    ).fetchone()
    return row is not None


def _scalar(conn: sqlite3.Connection, sql: str) -> Any:
    row = conn.execute(sql).fetchone()
    return row[0] if row is not None else 0


def audit_sqlite_readonly(db_path: Path) -> dict[str, Any]:
    uri = f"file:{db_path.resolve()}?mode=ro"
    conn = sqlite3.connect(uri, uri=True)
    conn.row_factory = sqlite3.Row
    try:
        conn.execute("PRAGMA query_only = ON")
        tables = [
            r[0]
            for r in conn.execute(
                "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' ORDER BY name"
            ).fetchall()
        ]
        existing = set(tables)

        table_counts = {
            t: int(_scalar(conn, f'SELECT COUNT(*) FROM "{t}"'))
            for t in tables
            if re.fullmatch(r"[A-Za-z0-9_]+", t)
        }

        contents_audit: dict[str, Any] = {"available": False}
        if {"contents", "concepts"}.issubset(existing):
            total_ct = int(_scalar(conn, "SELECT COUNT(*) FROM contents"))
            non_es_fa = int(
                _scalar(conn, "SELECT COUNT(*) FROM contents WHERE language_code NOT IN ('es','fa')")
            )
            non_term_tr = int(
                _scalar(conn, "SELECT COUNT(*) FROM contents WHERE content_type NOT IN ('term','translation')")
            )
            with_note = int(
                _scalar(conn, "SELECT COUNT(*) FROM contents WHERE note IS NOT NULL AND TRIM(note) <> ''")
            )
            unmatched = 0
            if "translations" in existing:
                es_un = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM contents ct
                           JOIN concepts c ON c.id = ct.concept_id
                           WHERE ct.language_code = 'es' AND ct.content_type = 'term'
                             AND (c.full_text IS NULL OR TRIM(c.full_text) <> TRIM(ct.content_text))""",
                    )
                )
                fa_un = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM contents ct
                           WHERE ct.language_code = 'fa' AND ct.content_type = 'translation'
                             AND NOT EXISTS (
                               SELECT 1 FROM translations tr
                               JOIN concepts fa ON fa.id = tr.fa_id
                               WHERE tr.es_id = ct.concept_id AND tr.deleted_at IS NULL
                                 AND TRIM(fa.full_text) = TRIM(ct.content_text)
                             )""",
                    )
                )
                unmatched = es_un + fa_un
            contents_audit = {
                "available": True,
                "totalRows": total_ct,
                "nonEsFaRows": non_es_fa,
                "nonTermTranslationTypeRows": non_term_tr,
                "rowsWithNote": with_note,
                "unmatchedTextRows": unmatched,
            }

        learning_parity: dict[str, Any] = {"available": False}
        if {"user_learning_states", "user_card_state"}.issubset(existing):
            row = conn.execute(
                """SELECT
                     COUNT(*) AS total_rows,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND (ls.last_reviewed_day IS NOT NULL OR ls.stage <> 'DAILY' OR ls.sm2_repetitions > 0 OR ls.fsrs_reps > 0 OR ls.fsrs_lapses > 0) AND u.id IS NULL THEN 1 ELSE 0 END), 0) AS missing_practiced,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND ls.stage <> u.stage THEN 1 ELSE 0 END), 0) AS stage_mismatch,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND COALESCE(ls.next_review_day,'') <> COALESCE(u.next_review_day,'') THEN 1 ELSE 0 END), 0) AS due_mismatch,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND (ls.sm2_repetitions <> u.sm2_repetitions OR ls.sm2_interval_days <> u.sm2_interval_days) THEN 1 ELSE 0 END), 0) AS sm2_mismatch,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NULL AND u.id IS NOT NULL AND (ls.fsrs_reps <> u.fsrs_reps OR ls.fsrs_lapses <> u.fsrs_lapses OR ls.fsrs_state <> u.fsrs_state) THEN 1 ELSE 0 END), 0) AS fsrs_mismatch,
                     COALESCE(SUM(CASE WHEN ls.deleted_at IS NOT NULL AND u.id IS NOT NULL AND u.deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS soft_delete_mismatch
                   FROM user_learning_states ls
                   LEFT JOIN user_card_state u
                     ON u.user_id = ls.user_id AND u.concept_id = ls.concept_id AND u.direction = ls.direction"""
            ).fetchone()
            learning_parity = {
                "available": True,
                "legacyTotalRows": int(row["total_rows"] or 0),
                "ucsTotalRows": table_counts.get("user_card_state", 0),
                "missingPracticedInUcs": int(row["missing_practiced"] or 0),
                "stageMismatches": int(row["stage_mismatch"] or 0),
                "nextReviewDayMismatches": int(row["due_mismatch"] or 0),
                "sm2Mismatches": int(row["sm2_mismatch"] or 0),
                "fsrsMismatches": int(row["fsrs_mismatch"] or 0),
                "softDeleteMismatches": int(row["soft_delete_mismatch"] or 0),
            }

        difficulty_parity: dict[str, Any] = {"available": False}
        if {"user_difficulty_states", "user_card_state"}.issubset(existing):
            row = conn.execute(
                """SELECT
                     COUNT(*) AS total_rows,
                     COALESCE(SUM(CASE WHEN ds.deleted_at IS NULL AND (ds.current_difficulty <> 'EASY' OR ds.consecutive_correct > 0 OR ds.consecutive_wrong > 0 OR ds.has_reached_very_hard = 1) AND u.id IS NULL THEN 1 ELSE 0 END), 0) AS missing_non_default,
                     COALESCE(SUM(CASE WHEN ds.deleted_at IS NULL AND u.id IS NOT NULL AND ds.current_difficulty <> u.difficulty THEN 1 ELSE 0 END), 0) AS diff_mismatch,
                     COALESCE(SUM(CASE WHEN ds.deleted_at IS NULL AND u.id IS NOT NULL AND ds.has_reached_very_hard = 1 AND u.has_reached_very_hard = 0 THEN 1 ELSE 0 END), 0) AS vh_regressions,
                     COALESCE(SUM(CASE WHEN ds.deleted_at IS NOT NULL AND u.id IS NOT NULL AND u.deleted_at IS NULL THEN 1 ELSE 0 END), 0) AS soft_delete_mismatch
                   FROM user_difficulty_states ds
                   LEFT JOIN user_card_state u
                     ON u.user_id = ds.user_id AND u.concept_id = ds.concept_id AND u.direction = ds.direction"""
            ).fetchone()
            difficulty_parity = {
                "available": True,
                "legacyTotalRows": int(row["total_rows"] or 0),
                "missingNonDefaultInUcs": int(row["missing_non_default"] or 0),
                "difficultyMismatches": int(row["diff_mismatch"] or 0),
                "veryHardRegressions": int(row["vh_regressions"] or 0),
                "softDeleteMismatches": int(row["soft_delete_mismatch"] or 0),
            }

        history_stats: dict[str, Any] = {"available": False}
        if "user_review_history" in existing:
            h = conn.execute(
                """SELECT COUNT(*) AS total_rows,
                          COALESCE(SUM(is_correct), 0) AS ok_sum,
                          COALESCE(SUM(CASE WHEN options_json IS NOT NULL AND options_json <> '' THEN 1 ELSE 0 END), 0) AS opts_rows,
                          COALESCE(SUM(LENGTH(CAST(COALESCE(options_json,'') AS BLOB))), 0) AS opts_bytes
                   FROM user_review_history"""
            ).fetchone()
            ds_rev = 0
            ds_ok = 0
            if "user_daily_stats" in existing:
                d = conn.execute(
                    "SELECT COALESCE(SUM(reviewed), 0) AS rev, COALESCE(SUM(correct), 0) AS ok FROM user_daily_stats"
                ).fetchone()
                ds_rev = int(d["rev"] or 0)
                ds_ok = int(d["ok"] or 0)
            missing_attempts = 0
            if "user_review_attempts" in existing:
                missing_attempts = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM user_review_history h
                           WHERE h.created_at >= datetime('now', '-90 days')
                             AND NOT EXISTS (
                               SELECT 1 FROM user_review_attempts a
                               WHERE a.user_id = h.user_id AND a.attempt_id = h.review_attempt_id
                             )""",
                    )
                )
            closed_items = 0
            if {"user_review_sessions", "user_review_session_items"}.issubset(existing):
                closed_items = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM user_review_session_items i
                           JOIN user_review_sessions s ON s.id = i.session_id
                           WHERE s.status IN ('COMPLETED','ABANDONED')""",
                    )
                )
            history_stats = {
                "available": True,
                "historyRows": int(h["total_rows"] or 0),
                "historyCorrect": int(h["ok_sum"] or 0),
                "rowsWithOptionsJson": int(h["opts_rows"] or 0),
                "optionsJsonBytes": int(h["opts_bytes"] or 0),
                "dailyStatsReviewed": ds_rev,
                "dailyStatsCorrect": ds_ok,
                "reviewedDrift": int(h["total_rows"] or 0) - ds_rev,
                "correctDrift": int(h["ok_sum"] or 0) - ds_ok,
                "last90dMissingFromAttempts": missing_attempts,
                "closedSessionItemsCount": closed_items,
            }

        growth: dict[str, Any] = {}
        for t in GROWTH_TABLES:
            if t not in existing:
                growth[t] = {"available": False}
                continue
            time_col = "window_started_at" if t == "rate_limits" else "created_at"
            r = conn.execute(
                f"""SELECT COUNT(*) AS total_rows,
                           COALESCE(SUM(CASE WHEN {time_col} >= datetime('now', '-1 days') THEN 1 ELSE 0 END), 0) AS d1,
                           COALESCE(SUM(CASE WHEN {time_col} >= datetime('now', '-7 days') THEN 1 ELSE 0 END), 0) AS d7,
                           COALESCE(SUM(CASE WHEN {time_col} >= datetime('now', '-30 days') THEN 1 ELSE 0 END), 0) AS d30
                    FROM "{t}" """
            ).fetchone()
            entry: dict[str, Any] = {
                "available": True,
                "totalRows": int(r["total_rows"] or 0),
                "rowsLast24h": int(r["d1"] or 0),
                "rowsLast7d": int(r["d7"] or 0),
                "rowsLast30d": int(r["d30"] or 0),
            }
            if t in {"access_tokens", "refresh_tokens"}:
                entry["expiredOrRevoked"] = int(
                    _scalar(
                        conn,
                        f'SELECT COUNT(*) FROM "{t}" WHERE expires_at < datetime(\'now\') OR revoked_at IS NOT NULL',
                    )
                )
            elif t == "sync_change_log":
                entry["reviewHistoryOlderThan14d"] = int(
                    _scalar(
                        conn,
                        "SELECT COUNT(*) FROM sync_change_log WHERE entity_type = 'review_history' AND created_at < datetime('now', '-14 days')",
                    )
                )
            growth[t] = entry

        reconciliation: dict[str, Any] = {"available": False, "byStatus": {}}
        if "user_card_state_reconciliation" in existing:
            by_status = {
                str(r["reconciliation_status"]): int(r["cnt"])
                for r in conn.execute(
                    "SELECT reconciliation_status, COUNT(*) AS cnt FROM user_card_state_reconciliation GROUP BY reconciliation_status"
                ).fetchall()
            }
            reconciliation = {
                "available": True,
                "total": sum(by_status.values()),
                "byStatus": by_status,
            }

        dual_id: dict[str, Any] = {"available": False}
        if "concepts" in existing:
            tr_m = 0
            if "translations" in existing:
                tr_m = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM translations t
                           LEFT JOIN concepts es_c ON es_c.id = t.es_id
                           LEFT JOIN concepts fa_c ON fa_c.id = t.fa_id
                           WHERE es_c.id IS NULL OR fa_c.id IS NULL
                              OR es_c.public_id <> t.es_public_id
                              OR fa_c.public_id <> t.fa_public_id""",
                    )
                )
            rel_m = 0
            if "concept_relations" in existing:
                rel_m = int(
                    _scalar(
                        conn,
                        """SELECT COUNT(*) FROM concept_relations r
                           LEFT JOIN concepts src ON src.id = r.source_concept_id
                           LEFT JOIN concepts tgt ON tgt.id = r.target_concept_id
                           WHERE src.id IS NULL OR tgt.id IS NULL
                              OR src.public_id <> r.source_concept_public_id
                              OR tgt.public_id <> r.target_concept_public_id""",
                    )
                )
            dual_id = {
                "available": True,
                "translationsMismatches": tr_m,
                "conceptRelationsMismatches": rel_m,
            }

        g23: dict[str, Any] = {
            "latestRevision": None,
            "latestSeedVersion": None,
            "g23RestoreTableExists": "g23_restore" in existing,
            "g23RestoreRowCount": table_counts.get("g23_restore", 0),
            "g23RestoreBlobBytes": 0,
            "undoCurrentlyActive": False,
        }
        if "vocabulary_revisions" in existing:
            r = conn.execute(
                "SELECT revision_number, seed_version FROM vocabulary_revisions ORDER BY revision_number DESC LIMIT 1"
            ).fetchone()
            if r is not None:
                g23["latestRevision"] = int(r["revision_number"])
                g23["latestSeedVersion"] = r["seed_version"]
        if g23["g23RestoreTableExists"]:
            g23["g23RestoreBlobBytes"] = int(
                _scalar(conn, "SELECT COALESCE(SUM(LENGTH(before_rows)), 0) FROM g23_restore")
            )
        g23["undoCurrentlyActive"] = (
            g23["latestSeedVersion"] == "g23_apply"
            and g23["g23RestoreTableExists"]
            and g23["g23RestoreRowCount"] > 0
        )

        gates_pass = (
            learning_parity.get("available") is True
            and difficulty_parity.get("available") is True
            and learning_parity.get("missingPracticedInUcs") == 0
            and learning_parity.get("stageMismatches") == 0
            and learning_parity.get("nextReviewDayMismatches") == 0
            and difficulty_parity.get("missingNonDefaultInUcs") == 0
            and difficulty_parity.get("veryHardRegressions") == 0
        )

        return {
            "readOnly": True,
            "legacyCleanupPermitted": False,
            "tableCount": len(tables),
            "tableCounts": table_counts,
            "contentsRedundancy": contents_audit,
            "learningStateParity": learning_parity,
            "difficultyStateParity": difficulty_parity,
            "reconciliationSummary": reconciliation,
            "historyAndStats": history_stats,
            "growthTables": growth,
            "dualIdSummary": dual_id,
            "g23RollbackSafety": g23,
            "allStateParityGatesPass": gates_pass,
        }
    finally:
        conn.close()


def format_markdown_scan(report: dict[str, Any]) -> str:
    lines = [
        "# Read-Only Database Optimization Audit (Repo Scan)",
        "",
        f"- Migration tables: **{report['migrationTableCount']}**",
        f"- Runtime-created tables: **{report['runtimeTableCount']}** ({', '.join(report['runtimeTables'].keys()) or 'none'})",
        f"- Total schema + runtime tables: **{report['totalTableCount']}**",
        f"- Legacy cleanup permitted: **{report['legacyCleanupPermitted']}**",
        "",
        "## PHP Read/Write Dependencies",
        "",
        "| Table | Reads | Writes |",
        "| --- | ---: | ---: |",
    ]
    for table, rw in report["phpDependencies"].items():
        lines.append(f"| `{table}` | {len(rw['read'])} | {len(rw['write'])} |")
    if report["knownDefects"]:
        lines.extend(["", "## Known Defects", ""])
        for defect in report["knownDefects"]:
            lines.append(f"- **{defect['kind']}** at `{defect['location']}`: {defect['detail']}")
    return "\n".join(lines) + "\n"


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Strictly read-only Yadin DB optimization audit.")
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--scan-repo", action="store_true", help="Scan repo migrations and code dependencies.")
    group.add_argument("--sqlite", type=Path, help="Inspect a SQLite database strictly in read-only mode.")
    parser.add_argument("--root", type=Path, default=Path(__file__).resolve().parents[1])
    parser.add_argument("--format", choices=("json", "markdown"), default="json")
    args = parser.parse_args(argv)

    if args.scan_repo:
        report = scan_repository(args.root)
        if args.format == "markdown":
            print(format_markdown_scan(report), end="")
        else:
            print(json.dumps(report, ensure_ascii=False, indent=2))
        return 0

    report = audit_sqlite_readonly(args.sqlite)
    print(json.dumps(report, ensure_ascii=False, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

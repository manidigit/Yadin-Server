#!/usr/bin/env python3
"""Single-source Android version bumper and CI sync guard for Yadin.

Keeps these five files strictly synchronized:
  1. android-reference/version-name.txt
  2. android-reference/version-code.txt (monotonic integer >= 1000)
  3. CHANGELOG.md  (heading + <!-- android:X.Y:fa --> / <!-- android:X.Y:en -->)
  4. README.md     (نسخهٔ اندروید: **`X.Y`**)
  5. docs/Yadin-Specification.md  (نسخه اندروید `X.Y`)
"""
from __future__ import annotations

import argparse
import datetime as dt
import json
import re
import subprocess
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
VERSION_RE = re.compile(r"^[1-9][0-9]*\.[0-9]$")
VERSION_CODE_RE = re.compile(r"^[1-9][0-9]*$")

VERSION_FILE = "android-reference/version-name.txt"
VERSION_CODE_FILE = "android-reference/version-code.txt"
MIN_VERSION_CODE = 1000
DEFAULT_LIVE_VERSION_URL = "https://yadin.manico.es/yadin/api/v1/app/version"
CHANGELOG_FILE = "CHANGELOG.md"
README_FILE = "README.md"
SPEC_FILE = "docs/Yadin-Specification.md"

README_VERSION_RE = re.compile(r"(نسخهٔ اندروید:\s*\*\*`)([1-9][0-9]*\.[0-9])(`\*\*)")
SPEC_VERSION_RE = re.compile(r"(نسخه اندروید\s*`)([1-9][0-9]*\.[0-9])(`)")
SPEC_DATE_RE = re.compile(r"(به‌روزرسانی\s+)([^\(]+?)(\s*\(نسخه اندروید)")
CHANGELOG_INTRO_MARKER = "مرجع مشترک تغییرات اندروید، وب و سرور. نام مسیرها در گزارش‌های قدیمی مربوط به زمان همان انتشار است."

PERSIAN_MONTHS = {
    1: "ژانویه",
    2: "فوریه",
    3: "مارس",
    4: "آوریل",
    5: "مه",
    6: "ژوئن",
    7: "ژوئیه",
    8: "اوت",
    9: "سپتامبر",
    10: "اکتبر",
    11: "نوامبر",
    12: "دسامبر",
}
PERSIAN_DIGITS = str.maketrans("0123456789", "۰۱۲۳۴۵۶۷۸۹")

sys.path.insert(0, str(ROOT / "scripts"))
import export_android_notes  # noqa: E402


def parse_version(version: str) -> tuple[int, int]:
    v = version.strip()
    if not VERSION_RE.match(v):
        raise ValueError(f"Invalid Android version '{version}'. Expected major.minor with one minor digit (e.g. 3.7, 4.0).")
    major, minor = v.split(".", 1)
    return int(major), int(minor)


def parse_version_code(raw: str, min_code: int = 1) -> int:
    value = raw.strip()
    if not VERSION_CODE_RE.match(value):
        raise ValueError(f"Invalid Android versionCode '{raw}'. Expected a positive integer (e.g. 1000).")
    code = int(value)
    if code < min_code:
        raise ValueError(f"Android versionCode {code} is below required minimum {min_code}.")
    return code


def next_version(current: str) -> str:
    major, minor = parse_version(current)
    if minor >= 9:
        return f"{major + 1}.0"
    return f"{major}.{minor + 1}"


def format_persian_date(iso_date: str) -> str:
    parsed = dt.date.fromisoformat(iso_date)
    day = str(parsed.day).translate(PERSIAN_DIGITS)
    year = str(parsed.year).translate(PERSIAN_DIGITS)
    return f"{day} {PERSIAN_MONTHS[parsed.month]} {year}"


def read_current_version(root: Path = ROOT) -> str:
    ver = (root / VERSION_FILE).read_text(encoding="utf-8").strip()
    parse_version(ver)
    return ver


def read_current_version_code(root: Path = ROOT, min_code: int = MIN_VERSION_CODE) -> int:
    raw = (root / VERSION_CODE_FILE).read_text(encoding="utf-8").strip()
    return parse_version_code(raw, min_code=min_code)


def check_sync(root: Path = ROOT) -> list[str]:
    errors: list[str] = []
    try:
        ver = read_current_version(root)
    except Exception as exc:
        return [f"{VERSION_FILE}: {exc}"]

    try:
        read_current_version_code(root, min_code=MIN_VERSION_CODE)
    except Exception as exc:
        errors.append(f"{VERSION_CODE_FILE}: {exc}")

    changelog = (root / CHANGELOG_FILE).read_text(encoding="utf-8")
    try:
        notes = export_android_notes.catalog(changelog)
    except Exception as exc:
        errors.append(f"{CHANGELOG_FILE}: invalid Android release notes ({exc})")
        notes = {}

    entry = notes.get(ver)
    if not entry:
        errors.append(f"{CHANGELOG_FILE}: missing <!-- android:{ver}:fa --> / <!-- android:{ver}:en --> blocks")
    else:
        if not entry.get("releaseNotesFa"):
            errors.append(f"{CHANGELOG_FILE}: missing Persian release note for {ver}")
        if not entry.get("releaseNotesEn"):
            errors.append(f"{CHANGELOG_FILE}: missing English release note for {ver}")

    if f"## Android {ver} " not in changelog and f"## Android {ver}\n" not in changelog:
        errors.append(f"{CHANGELOG_FILE}: missing heading '## Android {ver} — YYYY-MM-DD'")

    readme = (root / README_FILE).read_text(encoding="utf-8")
    rm = README_VERSION_RE.search(readme)
    if not rm:
        errors.append(f"{README_FILE}: could not find Android version marker")
    elif rm.group(2) != ver:
        errors.append(f"{README_FILE}: version is '{rm.group(2)}' but {VERSION_FILE} is '{ver}'")

    spec = (root / SPEC_FILE).read_text(encoding="utf-8")
    sm = SPEC_VERSION_RE.search(spec)
    if not sm:
        errors.append(f"{SPEC_FILE}: could not find Android version marker")
    elif sm.group(2) != ver:
        errors.append(f"{SPEC_FILE}: version is '{sm.group(2)}' but {VERSION_FILE} is '{ver}'")

    return errors


def check_changed_files_require_bump(
    changed_files: list[str],
    base_version: str | None,
    head_version: str,
    base_version_code: int | None = None,
    head_version_code: int | None = None,
) -> list[str]:
    """Fail if Android app production files changed without incrementing version-name.txt and version-code.txt, or if versionCode ever decreases."""
    errors: list[str] = []
    if head_version_code is not None and head_version_code < MIN_VERSION_CODE:
        errors.append(
            f"{VERSION_CODE_FILE} ({head_version_code}) is below required minimum {MIN_VERSION_CODE}."
        )
    if base_version_code is not None and head_version_code is not None and head_version_code < base_version_code:
        errors.append(
            f"{VERSION_CODE_FILE} decreased from {base_version_code} to {head_version_code}. "
            f"Android rejects downgrades; versionCode must be strictly monotonic."
        )

    app_code_changed = [
        p for p in changed_files
        if p.startswith("android-reference/app/src/main/")
    ]
    if not app_code_changed:
        return errors

    sample = ", ".join(app_code_changed[:5])
    if base_version is not None:
        try:
            base_tuple = parse_version(base_version)
            head_tuple = parse_version(head_version)
        except ValueError as exc:
            errors.append(str(exc))
            return errors
        if head_tuple <= base_tuple:
            errors.append(
                f"Android app code changed ({sample}) but {VERSION_FILE} stayed at '{head_version}' (base: '{base_version}'). "
                f"Run: python3 scripts/bump_android_version.py --auto --fa \"...\" --en \"...\""
            )

    if base_version_code is not None and head_version_code is not None and head_version_code <= base_version_code:
        errors.append(
            f"Android app code changed ({sample}) but {VERSION_CODE_FILE} stayed at {head_version_code} (base: {base_version_code}). "
            f"Run: python3 scripts/bump_android_version.py --auto --fa \"...\" --en \"...\""
        )

    return errors


def check_against_live_manifest(
    candidate_version: str,
    candidate_code: int,
    live_version_name: str | None,
    live_version_code: int | None,
) -> list[str]:
    """Validate candidate versionName/versionCode against the published server manifest."""
    errors: list[str] = []
    if candidate_code < MIN_VERSION_CODE:
        errors.append(f"Candidate versionCode {candidate_code} is below minimum {MIN_VERSION_CODE}.")
    if live_version_code is None:
        return errors
    if candidate_code < live_version_code:
        errors.append(
            f"Candidate versionCode {candidate_code} is lower than live server versionCode {live_version_code}."
        )
    elif live_version_name:
        try:
            if parse_version(candidate_version) > parse_version(live_version_name) and candidate_code <= live_version_code:
                errors.append(
                    f"Candidate versionName {candidate_version} is newer than live {live_version_name}, "
                    f"but versionCode {candidate_code} is not greater than live versionCode {live_version_code}."
                )
        except ValueError:
            pass
    return errors


def fetch_live_manifest(url: str = DEFAULT_LIVE_VERSION_URL, timeout: float = 10.0) -> dict[str, object]:
    sep = "&" if "?" in url else "?"
    bust_url = f"{url}{sep}_t={int(time.time())}"
    req = urllib.request.Request(
        bust_url,
        headers={
            "Cache-Control": "no-cache, no-store, must-revalidate",
            "Pragma": "no-cache",
            "User-Agent": "Yadin-CI-VersionGuard/1.0",
        },
    )
    with urllib.request.urlopen(req, timeout=timeout) as resp:
        payload = json.loads(resp.read().decode("utf-8"))
    if not isinstance(payload, dict):
        raise ValueError("Live version manifest is not a JSON object.")
    return payload


def bump_all(
    target_version: str,
    iso_date: str,
    note_fa: str,
    note_en: str,
    bullets: list[str] | None = None,
    root: Path = ROOT,
    target_version_code: int | None = None,
) -> int:
    current = read_current_version(root)
    cur_tuple = parse_version(current)
    tgt_tuple = parse_version(target_version)
    if tgt_tuple <= cur_tuple:
        raise ValueError(f"Target version '{target_version}' must be greater than current version '{current}'.")
    if not note_fa.strip() or not note_en.strip():
        raise ValueError("Both --fa and --en release notes are required.")

    code_path = root / VERSION_CODE_FILE
    if code_path.exists():
        current_code = parse_version_code(code_path.read_text(encoding="utf-8"), min_code=1)
    else:
        current_code = MIN_VERSION_CODE - 1

    if target_version_code is None:
        new_code = max(MIN_VERSION_CODE, current_code + 1)
    else:
        new_code = parse_version_code(str(target_version_code), min_code=MIN_VERSION_CODE)
        if new_code <= current_code:
            raise ValueError(f"Target versionCode '{new_code}' must be greater than current versionCode '{current_code}'.")

    persian_date = format_persian_date(iso_date)

    # 1. android-reference/version-name.txt and version-code.txt
    (root / VERSION_FILE).write_text(f"{target_version}\n", encoding="utf-8")
    code_path.write_text(f"{new_code}\n", encoding="utf-8")

    # 2. CHANGELOG.md (prepend new release block directly below intro, preserving all history)
    changelog_path = root / CHANGELOG_FILE
    changelog = changelog_path.read_text(encoding="utf-8")
    bullet_lines = ""
    if bullets:
        bullet_lines = "\n" + "\n".join(f"- {b.strip()}" for b in bullets if b.strip()) + "\n"
    new_block = (
        f"## Android {target_version} — {iso_date}\n\n"
        f"<!-- android:{target_version}:fa -->\n"
        f"{note_fa.strip()}\n"
        f"<!-- /android -->\n\n"
        f"<!-- android:{target_version}:en -->\n"
        f"{note_en.strip()}\n"
        f"<!-- /android -->\n"
        f"{bullet_lines}"
    )
    if CHANGELOG_INTRO_MARKER in changelog:
        idx = changelog.index(CHANGELOG_INTRO_MARKER) + len(CHANGELOG_INTRO_MARKER)
        rest = changelog[idx:].lstrip("\n")
        updated_changelog = f"{changelog[:idx]}\n\n{new_block}\n{rest}"
    else:
        first_release = changelog.find("\n## ")
        if first_release >= 0:
            updated_changelog = f"{changelog[:first_release]}\n\n{new_block}\n{changelog[first_release + 1:]}"
        else:
            updated_changelog = f"{new_block}\n{changelog}"
    export_android_notes.catalog(updated_changelog)
    changelog_path.write_text(updated_changelog, encoding="utf-8")

    # 3. README.md
    readme_path = root / README_FILE
    readme = readme_path.read_text(encoding="utf-8")
    readme_updated, n_readme = README_VERSION_RE.subn(rf"\g<1>{target_version}\g<3>", readme, count=1)
    if n_readme != 1:
        raise ValueError(f"Could not update Android version marker in {README_FILE}")
    readme_updated = re.sub(
        r"(آخرین به‌روزرسانی:\s*\*\*)([^*]+?)(\*\*)",
        rf"\g<1>{persian_date}\g<3>",
        readme_updated,
        count=1,
    )
    readme_path.write_text(readme_updated, encoding="utf-8")

    # 4. docs/Yadin-Specification.md
    spec_path = root / SPEC_FILE
    spec = spec_path.read_text(encoding="utf-8")
    spec_updated, n_spec = SPEC_VERSION_RE.subn(rf"\g<1>{target_version}\g<3>", spec, count=1)
    if n_spec != 1:
        raise ValueError(f"Could not update Android version marker in {SPEC_FILE}")
    spec_updated = SPEC_DATE_RE.subn(rf"\g<1>{persian_date}\g<3>", spec_updated, count=1)[0]
    spec_path.write_text(spec_updated, encoding="utf-8")

    errors = check_sync(root)
    if errors:
        raise RuntimeError("Post-bump sync check failed: " + "; ".join(errors))
    return new_code


def _git_output(args: list[str], root: Path = ROOT) -> str | None:
    try:
        res = subprocess.run(
            ["git", *args],
            cwd=root,
            capture_output=True,
            text=True,
            check=False,
        )
        if res.returncode != 0:
            return None
        return res.stdout
    except OSError:
        return None


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(description="Bump or verify Yadin Android version across code and docs.")
    parser.add_argument("version", nargs="?", help="Target version (e.g. 3.7). Omit with --auto.")
    parser.add_argument("--auto", action="store_true", help="Increment current minor version by 0.1 (3.9 -> 4.0).")
    parser.add_argument("--version-code", type=int, default=None, help="Explicit monotonic Android versionCode (>= 1000). Defaults to current + 1.")
    parser.add_argument("--date", default=dt.date.today().isoformat(), help="Release date YYYY-MM-DD.")
    parser.add_argument("--fa", default="", help="Persian release note for CHANGELOG android marker.")
    parser.add_argument("--en", default="", help="English release note for CHANGELOG android marker.")
    parser.add_argument("--bullet", action="append", default=[], help="Optional bullet line(s) for CHANGELOG section.")
    parser.add_argument("--check-sync", action="store_true", help="Verify all 5 canonical files match version-name.txt and version-code.txt.")
    parser.add_argument("--check-git-diff", nargs=2, metavar=("BASE_SHA", "HEAD_SHA"), help="Verify Android app/src/main changes bumped version-name.txt and version-code.txt.")
    parser.add_argument("--check-live-version-code", nargs="?", const=DEFAULT_LIVE_VERSION_URL, default=None, metavar="URL", help="Verify local versionCode against published server manifest URL.")
    parser.add_argument("--strict-live", action="store_true", help="Fail if the live manifest URL cannot be reached during --check-live-version-code.")
    args = parser.parse_args(argv)

    if args.check_sync:
        errors = check_sync(ROOT)
        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"OK: Android version {read_current_version(ROOT)} (versionCode {read_current_version_code(ROOT)}) is synced across all canonical files.")
        return 0

    if args.check_live_version_code:
        try:
            head_ver = read_current_version(ROOT)
            head_code = read_current_version_code(ROOT, min_code=MIN_VERSION_CODE)
        except Exception as exc:
            print(f"ERROR: Invalid local version files: {exc}", file=sys.stderr)
            return 1
        try:
            manifest = fetch_live_manifest(args.check_live_version_code)
        except (urllib.error.URLError, TimeoutError, ValueError, json.JSONDecodeError) as exc:
            msg = f"Live version manifest check could not reach {args.check_live_version_code}: {exc}"
            if args.strict_live:
                print(f"ERROR: {msg}", file=sys.stderr)
                return 1
            print(f"::warning::{msg}", file=sys.stderr)
            return 0
        raw_live_code = manifest.get("versionCode")
        live_code = int(raw_live_code) if isinstance(raw_live_code, (int, str)) and str(raw_live_code).isdigit() else None
        raw_live_name = manifest.get("versionName")
        live_name = str(raw_live_name).strip() if isinstance(raw_live_name, str) and raw_live_name.strip() else None
        live_errors = check_against_live_manifest(head_ver, head_code, live_name, live_code)
        if live_errors:
            for err in live_errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"OK: Candidate {head_ver} ({head_code}) passed live manifest guard (live={live_name} ({live_code})).")
        return 0

    if args.check_git_diff:
        base_sha, head_sha = args.check_git_diff
        errors = check_sync(ROOT)
        if errors:
            for err in errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        zero_sha = set(base_sha) == {"0"}
        if not base_sha or zero_sha:
            print("INFO: No valid base commit SHA; skipped diff bump check (sync check passed).")
            return 0
        diff_out = _git_output(["diff", "--name-only", base_sha, head_sha])
        if diff_out is None:
            print("INFO: Base commit unavailable in shallow clone; skipped diff bump check (sync check passed).")
            return 0
        changed = [line.strip() for line in diff_out.splitlines() if line.strip()]
        base_ver_raw = _git_output(["show", f"{base_sha}:{VERSION_FILE}"])
        base_ver = base_ver_raw.strip() if base_ver_raw else None
        head_ver = read_current_version(ROOT)
        base_code_raw = _git_output(["show", f"{base_sha}:{VERSION_CODE_FILE}"])
        base_code: int | None = None
        if base_code_raw and base_code_raw.strip().isdigit():
            base_code = int(base_code_raw.strip())
        head_code = read_current_version_code(ROOT, min_code=MIN_VERSION_CODE)
        diff_errors = check_changed_files_require_bump(
            changed,
            base_ver,
            head_ver,
            base_version_code=base_code,
            head_version_code=head_code,
        )
        if diff_errors:
            for err in diff_errors:
                print(f"ERROR: {err}", file=sys.stderr)
            return 1
        print(f"OK: Android version diff check passed (base={base_ver} ({base_code}), head={head_ver} ({head_code})).")
        return 0

    if args.auto:
        target = next_version(read_current_version(ROOT))
    elif args.version:
        target = args.version.strip()
    else:
        parser.error("Provide target version, --auto, --check-sync, --check-git-diff, or --check-live-version-code.")

    new_code = bump_all(
        target_version=target,
        iso_date=args.date,
        note_fa=args.fa,
        note_en=args.en,
        bullets=args.bullet,
        root=ROOT,
        target_version_code=args.version_code,
    )
    print(f"Bumped Android version to {target} (versionCode {new_code}) and synced version-code.txt, CHANGELOG.md, README.md, and docs/Yadin-Specification.md.")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

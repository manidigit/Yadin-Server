#!/usr/bin/env python3
"""Sequential lftp and alternative curl FTPS deployment for Yadin shared hosting.

Uses curl's battle-tested OpenSSL/FTPS state machine to avoid:
- lftp mirror deleting live files before upload completion & 421 storms
- Python ftplib.FTP_TLS hanging on Pure-FTPd stor_226 / close_notify

Passwords are passed via LFTP_PASSWORD or curl stdin, never via argv or
disk, and TLS certificate + hostname verification remain strictly enforced.
"""

from __future__ import annotations

import os
import posixpath
import re
import subprocess
import sys
import time
import urllib.parse
from pathlib import Path
from typing import Callable

TEMP_SUFFIX = ".yadin-tmp"
SAFE_REMOTE_DIR_RE = re.compile(r"^[A-Za-z0-9._/-]+$")
SKIP_IF_SAME_SIZE_NAMES = frozenset({"vocabulary_seed.json.gz"})

# Never retry TLS certificate verification failures or authentication errors.
TLS_CERT_EXIT_CODES = frozenset({51, 60, 77, 83})
AUTH_EXIT_CODES = frozenset({67})
QUOTE_ERROR_EXIT_CODE = 21

TIMEOUT_EXIT_CODE = 28

DEFAULT_BATCH_SIZE = 25
DEFAULT_CONNECT_TIMEOUT = 15
DEFAULT_FILE_MAX_TIME = 90
DEFAULT_RETRY_MAX_TIME = 120
DEFAULT_MAX_BATCH_TIMEOUT = 240
DEFAULT_MAX_RETRIES = 3

REDACT_FTP_CMD_RE = re.compile(r"(?im)^([>*\s]*)(PASS|USER|ACCT)\s+.*$")


def validate_remote_dir(remote_dir: str) -> str:
    cleaned = remote_dir.strip()
    if not cleaned or not SAFE_REMOTE_DIR_RE.fullmatch(cleaned):
        raise ValueError("FTP_REMOTE_DIR is empty or contains unsupported characters.")
    if cleaned == "/":
        return "/"
    return "/" + cleaned.strip("/") if cleaned.startswith("/") else cleaned.strip("/")


def escape_curl_config_value(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"')


def build_ftp_url(host: str, remote_dir: str, rel_posix: str) -> str:
    """Build an RFC 3986 FTP URL respecting absolute vs. relative remote_dir."""
    norm_dir = validate_remote_dir(remote_dir)
    clean_rel = rel_posix.lstrip("/")
    if norm_dir == "/":
        path_part = clean_rel
        prefix = "//"
    elif norm_dir.startswith("/"):
        path_part = posixpath.join(norm_dir, clean_rel).lstrip("/")
        prefix = "//"
    else:
        path_part = posixpath.join(norm_dir, clean_rel)
        prefix = "/"
    encoded_path = urllib.parse.quote(path_part, safe="/")
    return f"ftp://{host.strip()}{prefix}{encoded_path}"


def collect_deploy_files(deploy_dir: Path) -> list[tuple[str, Path]]:
    """Collect files ordered so assets/deps upload before PHP entrypoints."""
    if not deploy_dir.is_dir():
        raise FileNotFoundError(f"Deploy directory does not exist: {deploy_dir}")

    entries: list[tuple[str, Path]] = []
    for path in deploy_dir.rglob("*"):
        if not path.is_file():
            continue
        rel = path.relative_to(deploy_dir).as_posix()
        entries.append((rel, path))

    def sort_key(item: tuple[str, Path]) -> tuple[int, str]:
        rel = item[0]
        if rel in (".htaccess", "index.php"):
            return (3, rel)
        if rel.startswith(("bootstrap/", "database/", "src/")):
            return (2, rel)
        if rel.startswith("web/"):
            return (1, rel)
        return (0, rel)

    entries.sort(key=sort_key)
    return entries


def sanitize_stderr(text: str, secret_values: tuple[str, ...], max_lines: int = 18) -> str:
    cleaned = REDACT_FTP_CMD_RE.sub(r"\1\2 ***", text or "")
    for secret in secret_values:
        if secret and len(secret) >= 3:
            cleaned = cleaned.replace(secret, "***")
    lines = [line.strip() for line in cleaned.splitlines() if line.strip()]
    if len(lines) > max_lines:
        lines = lines[-max_lines:]
    return " | ".join(lines)[:900]


def parse_ftp_content_length(headers: str) -> int | None:
    match = re.search(r"(?im)^Content-Length:\s*(\d+)\s*$", headers or "")
    return int(match.group(1)) if match else None


def build_common_curl_options(user: str, password: str, connect_timeout: int, max_time: int) -> list[str]:
    user_pair = escape_curl_config_value(f"{user}:{password}")
    return [
        f'user = "{user_pair}"',
        "ssl-reqd",
        "tlsv1.2",
        'tls-max = "1.2"',
        "ipv4",
        "ftp-pasv",
        "ftp-create-dirs",
        "silent",
        "show-error",
        f"connect-timeout = {int(connect_timeout)}",
        f"max-time = {int(max_time)}",
    ]


def build_upload_config_block(
    *,
    host: str,
    user: str,
    password: str,
    remote_dir: str,
    rel_posix: str,
    local_path: Path,
    chmod_mode: str | None = None,
    connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
    max_time: int = DEFAULT_FILE_MAX_TIME,
    include_delete_before_rename: bool = False,
    verbose: bool = False,
) -> str:
    filename = posixpath.basename(rel_posix)
    tmp_name = f"{filename}{TEMP_SUFFIX}"
    tmp_rel = f"{rel_posix}{TEMP_SUFFIX}"
    url = build_ftp_url(host, remote_dir, tmp_rel)
    lines = build_common_curl_options(user, password, connect_timeout, max_time)
    if verbose:
        lines.append("verbose")
    lines.append(f'url = "{escape_curl_config_value(url)}"')
    lines.append(f'upload-file = "{escape_curl_config_value(str(local_path))}"')
    if include_delete_before_rename:
        lines.append(f'quote = "-*DELE {escape_curl_config_value(filename)}"')
    lines.append(f'quote = "-RNFR {escape_curl_config_value(tmp_name)}"')
    lines.append(f'quote = "-RNTO {escape_curl_config_value(filename)}"')
    if chmod_mode:
        lines.append(f'quote = "-*SITE CHMOD {escape_curl_config_value(chmod_mode)} {escape_curl_config_value(filename)}"')
    return "\n".join(lines)


def build_promote_config(
    *,
    host: str,
    user: str,
    password: str,
    remote_dir: str,
    rel_posix: str,
    chmod_mode: str | None = None,
    connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
    max_time: int = 45,
    include_delete_before_rename: bool = False,
) -> str:
    """Promote an already-complete *.yadin-tmp via HEAD (no data channel) + RNFR/RNTO."""
    filename = posixpath.basename(rel_posix)
    tmp_name = f"{filename}{TEMP_SUFFIX}"
    tmp_rel = f"{rel_posix}{TEMP_SUFFIX}"
    url = build_ftp_url(host, remote_dir, tmp_rel)
    lines = build_common_curl_options(user, password, connect_timeout, max_time)
    lines.append("head")
    lines.append(f'url = "{escape_curl_config_value(url)}"')
    if include_delete_before_rename:
        lines.append(f'quote = "-*DELE {escape_curl_config_value(filename)}"')
    lines.append(f'quote = "-RNFR {escape_curl_config_value(tmp_name)}"')
    lines.append(f'quote = "-RNTO {escape_curl_config_value(filename)}"')
    if chmod_mode:
        lines.append(f'quote = "-*SITE CHMOD {escape_curl_config_value(chmod_mode)} {escape_curl_config_value(filename)}"')
    return "\n".join(lines) + "\n"


def build_head_config(
    *,
    host: str,
    user: str,
    password: str,
    remote_dir: str,
    rel_posix: str,
    connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
    max_time: int = 30,
) -> str:
    url = build_ftp_url(host, remote_dir, rel_posix)
    lines = build_common_curl_options(user, password, connect_timeout, max_time)
    lines.append("head")
    lines.append(f'url = "{escape_curl_config_value(url)}"')
    return "\n".join(lines) + "\n"


def build_batch_upload_config(
    *,
    host: str,
    user: str,
    password: str,
    remote_dir: str,
    items: list[tuple[str, Path, str | None]],
    connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
    max_time: int = DEFAULT_FILE_MAX_TIME,
) -> str:
    blocks = [
        build_upload_config_block(
            host=host,
            user=user,
            password=password,
            remote_dir=remote_dir,
            rel_posix=rel_posix,
            local_path=local_path,
            chmod_mode=chmod_mode,
            connect_timeout=connect_timeout,
            max_time=max_time,
        )
        for rel_posix, local_path, chmod_mode in items
    ]
    return "\nnext\n".join(blocks) + "\n"


class CurlFtpsDeployer:
    def __init__(
        self,
        host: str,
        user: str,
        password: str,
        remote_dir: str,
        batch_size: int = DEFAULT_BATCH_SIZE,
        max_retries: int = DEFAULT_MAX_RETRIES,
        connect_timeout: int = DEFAULT_CONNECT_TIMEOUT,
        max_time: int = DEFAULT_FILE_MAX_TIME,
        runner: Callable[..., subprocess.CompletedProcess[str]] = subprocess.run,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self.host = host.strip()
        self.user = user
        self.password = password
        self.remote_dir = validate_remote_dir(remote_dir)
        self.batch_size = max(1, batch_size)
        self.max_retries = max(1, max_retries)
        self.connect_timeout = connect_timeout
        self.max_time = max_time
        self._runner = runner
        self._sleep = sleep_fn
        self._secrets = (password, f"{user}:{password}")

    def _run_curl(self, config_text: str, timeout: int) -> subprocess.CompletedProcess[str]:
        return self._runner(
            ["curl", "--config", "-"],
            input=config_text,
            text=True,
            capture_output=True,
            check=False,
            timeout=timeout,
        )

    def _is_fatal_non_retryable(self, returncode: int) -> bool:
        return returncode in TLS_CERT_EXIT_CODES or returncode in AUTH_EXIT_CODES

    def _remote_file_size(self, rel_posix: str) -> int | None:
        cfg = build_head_config(
            host=self.host,
            user=self.user,
            password=self.password,
            remote_dir=self.remote_dir,
            rel_posix=rel_posix,
            connect_timeout=self.connect_timeout,
        )
        try:
            proc = self._run_curl(cfg, timeout=45)
        except subprocess.TimeoutExpired:
            return None
        if proc.returncode != 0:
            return None
        return parse_ftp_content_length(proc.stdout)

    def _try_promote_existing_temp(
        self,
        rel_posix: str,
        local_size: int,
        chmod_mode: str | None = None,
    ) -> bool:
        if local_size <= 0:
            return False
        tmp_rel = f"{rel_posix}{TEMP_SUFFIX}"
        remote_tmp_size = self._remote_file_size(tmp_rel)
        if remote_tmp_size is None:
            print(f"[TMP-CHECK] {tmp_rel} not readable; re-uploading.", flush=True)
            return False
        if remote_tmp_size != local_size:
            print(
                f"[TMP-CHECK] {tmp_rel} remote_size={remote_tmp_size} (expected {local_size}); re-uploading.",
                flush=True,
            )
            return False

        for include_dele in (False, True):
            cfg = build_promote_config(
                host=self.host,
                user=self.user,
                password=self.password,
                remote_dir=self.remote_dir,
                rel_posix=rel_posix,
                chmod_mode=chmod_mode,
                connect_timeout=self.connect_timeout,
                include_delete_before_rename=include_dele,
            )
            try:
                proc = self._run_curl(cfg, timeout=60)
            except subprocess.TimeoutExpired:
                return False
            if proc.returncode == 0:
                print(f"[RECOVER] Promoted complete temp {tmp_rel} ({remote_tmp_size} bytes) -> {rel_posix}", flush=True)
                return True
            if self._is_fatal_non_retryable(proc.returncode):
                err_detail = sanitize_stderr(proc.stderr, self._secrets)
                raise RuntimeError(f"Non-retryable FTPS error promoting {rel_posix}: curl exit {proc.returncode}: {err_detail}")
            if proc.returncode != QUOTE_ERROR_EXIT_CODE:
                return False
        return False

    def _upload_single_file(self, rel_posix: str, local_path: Path, chmod_mode: str | None = None) -> None:
        delete_before_rename = False
        last_err = ""
        local_size = local_path.stat().st_size
        for attempt in range(1, self.max_retries + 1):
            attempt_max_time = max(self.max_time, DEFAULT_RETRY_MAX_TIME)
            cfg = build_upload_config_block(
                host=self.host,
                user=self.user,
                password=self.password,
                remote_dir=self.remote_dir,
                rel_posix=rel_posix,
                local_path=local_path,
                chmod_mode=chmod_mode,
                connect_timeout=self.connect_timeout,
                max_time=attempt_max_time,
                include_delete_before_rename=delete_before_rename,
                verbose=(attempt >= 2),
            ) + "\n"
            timed_out = False
            try:
                proc = self._run_curl(cfg, timeout=attempt_max_time + 30)
            except subprocess.TimeoutExpired:
                timed_out = True
                last_err = f"curl subprocess timed out after {attempt_max_time + 30}s"
            else:
                if proc.returncode == 0:
                    return
                err_detail = sanitize_stderr(proc.stderr, self._secrets)
                last_err = f"curl exit {proc.returncode}: {err_detail}" if err_detail else f"curl exit {proc.returncode}"
                if self._is_fatal_non_retryable(proc.returncode):
                    raise RuntimeError(f"Non-retryable FTPS error uploading {rel_posix}: {last_err}")
                if proc.returncode == TIMEOUT_EXIT_CODE:
                    timed_out = True
                elif proc.returncode == QUOTE_ERROR_EXIT_CODE and not delete_before_rename:
                    # Server may reject RNTO over an existing file; upload temp then DELE + RNFR/RNTO.
                    delete_before_rename = True

            if timed_out and self._try_promote_existing_temp(rel_posix, local_size, chmod_mode):
                return

            if attempt < self.max_retries:
                delay = min(2 * attempt, 6)
                print(f"Retrying {rel_posix} (attempt {attempt}/{self.max_retries}) in {delay}s after: {last_err}", flush=True)
                self._sleep(delay)

        raise RuntimeError(f"Failed to upload {rel_posix} after {self.max_retries} attempts: {last_err}")

    def _upload_batch(self, batch: list[tuple[str, Path, str | None]]) -> None:
        if len(batch) == 1:
            rel_posix, local_path, chmod_mode = batch[0]
            self._upload_single_file(rel_posix, local_path, chmod_mode)
            print(f"[OK]   {rel_posix}", flush=True)
            return

        cfg = build_batch_upload_config(
            host=self.host,
            user=self.user,
            password=self.password,
            remote_dir=self.remote_dir,
            items=batch,
            connect_timeout=self.connect_timeout,
            max_time=self.max_time,
        )
        batch_timeout = min(DEFAULT_MAX_BATCH_TIMEOUT, max(120, len(batch) * 12))
        try:
            proc = self._run_curl(cfg, timeout=batch_timeout)
        except subprocess.TimeoutExpired:
            print(f"[FALLBACK] Batch of {len(batch)} files timed out; retrying per file...", flush=True)
        else:
            if proc.returncode == 0:
                for rel_posix, _path, _mode in batch:
                    print(f"[OK]   {rel_posix}", flush=True)
                return
            err_detail = sanitize_stderr(proc.stderr, self._secrets)
            msg = f"curl exit {proc.returncode}: {err_detail}" if err_detail else f"curl exit {proc.returncode}"
            if self._is_fatal_non_retryable(proc.returncode):
                raise RuntimeError(f"Non-retryable FTPS error in batch: {msg}")
            print(f"[FALLBACK] Batch of {len(batch)} files failed ({msg}); retrying per file...", flush=True)

        for rel_posix, local_path, chmod_mode in batch:
            self._upload_single_file(rel_posix, local_path, chmod_mode)
            print(f"[OK]   {rel_posix}", flush=True)

    def deploy(self, deploy_dir: Path, env_file: Path | None = None) -> tuple[int, int]:
        files = collect_deploy_files(deploy_dir)
        pending: list[tuple[str, Path, str | None]] = []
        skipped = 0
        start = time.monotonic()

        for rel_posix, local_path in files:
            filename = posixpath.basename(rel_posix)
            if filename in SKIP_IF_SAME_SIZE_NAMES:
                local_size = local_path.stat().st_size
                remote_size = self._remote_file_size(rel_posix)
                if remote_size is not None and remote_size == local_size:
                    skipped += 1
                    print(f"[SKIP] {rel_posix} (same size: {local_size} bytes)", flush=True)
                    continue
            pending.append((rel_posix, local_path, None))

        uploaded = 0
        for i in range(0, len(pending), self.batch_size):
            batch = pending[i : i + self.batch_size]
            self._upload_batch(batch)
            uploaded += len(batch)

        if env_file is not None and env_file.is_file():
            self._upload_single_file(".env", env_file, chmod_mode="600")
            uploaded += 1
            print("[OK]   .env (chmod 600 requested)", flush=True)

        elapsed = time.monotonic() - start
        print(f"FTPS deploy complete (curl): uploaded={uploaded}, skipped={skipped}, elapsed={elapsed:.1f}s", flush=True)
        return uploaded, skipped


def lftp_plan(deploy_dir: Path, env_file: Path | None, remote: str) -> str:
    import secrets

    remote = validate_remote_dir(remote)
    files = collect_deploy_files(deploy_dir)
    if not files:
        raise ValueError("Empty deployment")
    if env_file is not None:
        if not env_file.is_file():
            raise FileNotFoundError("Missing runtime configuration")
        files.append((".env", env_file))
    lines = [
        "set cmd:fail-exit yes",
        "set net:connection-limit 1",
        "set net:timeout 35",
        "set net:max-retries 2",
        "set net:reconnect-interval-base 10",
        "set ftp:ssl-force yes",
        "set ftp:ssl-protect-data yes",
        "set ftp:ssl-protect-list yes",
        "set ssl:verify-certificate yes",
        "set ftp:passive-mode yes",
        "set ftp:use-mlsd yes",
        "set xfer:clobber yes",
        f'cd "{remote}"',
    ]
    made = set()
    token = secrets.token_hex(16)
    for index, (rel, local) in enumerate(files):
        if not re.fullmatch(r"[a-zA-Z0-9_@.+/-]+", rel) or local.is_symlink():
            raise ValueError("Unsupported deploy path")
        source = local.resolve().as_posix()
        if any(c in source for c in '"$\\`\r\n'):
            raise ValueError("Unsafe local path")
        folder, name = posixpath.split(rel)
        if folder and folder not in made:
            lines.append(f'mkdir -p "./{folder}"')
            made.add(folder)
        tmp = posixpath.join(folder, f".yadin-{token}-{index}.tmp")
        lines.extend([f'echo "Uploading {index+1}/{len(files)} {rel}"',
                      f'put "{source}" -o "./{tmp}"'])
        if rel == ".env":
            lines.append(f'chmod 600 "./{tmp}"')
        lines.append(f'mv "./{tmp}" "./{rel}"')
    return "\n".join(lines + ["bye", ""])


def deploy_lftp(deploy_dir: Path, env_file: Path | None) -> None:
    plan = lftp_plan(deploy_dir, env_file, os.environ["FTP_REMOTE_DIR"])
    host = os.environ["FTP_HOST"].strip()
    if not re.fullmatch(r"[a-zA-Z0-9.-]+(:[0-9]+)?", host):
        raise ValueError("Invalid FTP host")
    result = subprocess.run(
        ["lftp", "--norc", "--env-password", "-u", os.environ["FTP_USER"], "ftp://" + host],
        env={**os.environ, "LFTP_PASSWORD": os.environ["FTP_PASSWORD"]},
        text=True, input=plan,
    )
    if result.returncode:
        raise RuntimeError(f"lftp exited with status {result.returncode}")


def main() -> int:
    for var in ("FTP_HOST", "FTP_USER", "FTP_PASSWORD", "FTP_REMOTE_DIR"):
        val = os.environ.get(var, "")
        if not val.strip():
            print(f"Missing required environment variable: {var}", file=sys.stderr)
            return 1
        if "\r" in val or "\n" in val:
            print(f"Environment variable contains invalid newline: {var}", file=sys.stderr)
            return 1

    deploy_dir = Path(os.environ.get("DEPLOY_DIR", "deploy"))
    env_path_raw = os.environ.get("ENV_FILE", ".env").strip()
    env_file = Path(env_path_raw) if env_path_raw else None

    deployer = CurlFtpsDeployer(
        host=os.environ["FTP_HOST"],
        user=os.environ["FTP_USER"],
        password=os.environ["FTP_PASSWORD"],
        remote_dir=os.environ["FTP_REMOTE_DIR"],
    )
    try:
        if os.environ.get("DEPLOY_CLIENT") == "lftp":
            deploy_lftp(deploy_dir, env_file)
        else:
            deployer.deploy(deploy_dir, env_file=env_file)
    except (ValueError, FileNotFoundError, RuntimeError, OSError) as exc:
        print(f"FTPS deploy failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

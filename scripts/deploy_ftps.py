#!/usr/bin/env python3
"""Single-connection atomic FTPS deployer for Yadin shared hosting.

Replaces lftp mirror to prevent `421 Too many connections (8) from this IP`
and to ensure live files (especially index.php and .env) are never deleted
or truncated before a replacement upload completes.
"""

from __future__ import annotations

import ftplib
import os
import posixpath
import re
import socket
import ssl
import sys
import time
from pathlib import Path
from typing import Callable

TEMP_SUFFIX = ".yadin-tmp"
SAFE_REMOTE_DIR_RE = re.compile(r"^[A-Za-z0-9._/-]+$")
SKIP_IF_SAME_SIZE_NAMES = frozenset({"vocabulary_seed.json.gz"})


class ReusedSessionFTP_TLS(ftplib.FTP_TLS):
    """Explicit FTPS client that reuses the control TLS session on data sockets.

    Many shared-hosting FTPS servers (Pure-FTPd / ProFTPD / cPanel) require
    TLS session resumption on passive data channels and skip TLS close_notify
    on upload completion. Certificate verification remains strictly enabled.
    """

    last_stage: str = "init"

    def ntransfercmd(self, cmd: str, rest: int | None = None):
        self.last_stage = "data_connect"
        conn, size = ftplib.FTP.ntransfercmd(self, cmd, rest)
        if self._prot_p:
            self.last_stage = "data_tls"
            session = getattr(self.sock, "session", None)
            conn = self.context.wrap_socket(
                conn,
                server_hostname=self.host,
                session=session,
            )
        return conn, size

    def storbinary(self, cmd: str, fp, blocksize: int = 32768, callback=None, rest=None):
        self.last_stage = "type_i"
        self.voidcmd("TYPE I")
        with self.transfercmd(cmd, rest) as conn:
            self.last_stage = "stor_send"
            while True:
                buf = fp.read(blocksize)
                if not buf:
                    break
                conn.sendall(buf)
                if callback:
                    callback(buf)
            # Pure-FTPd often skips TLS close_notify on upload data sockets,
            # causing stdlib FTP_TLS.storbinary's conn.unwrap() to block until timeout.
            if isinstance(conn, ssl.SSLSocket):
                self.last_stage = "stor_unwrap"
                prev_timeout = conn.gettimeout()
                try:
                    conn.settimeout(2.0)
                    conn.unwrap()
                except (TimeoutError, ssl.SSLEOFError, ssl.SSLZeroReturnError, OSError):
                    pass
                finally:
                    try:
                        conn.settimeout(prev_timeout)
                    except OSError:
                        pass
        self.last_stage = "stor_226"
        return self.voidresp()


def create_ftps_ssl_context() -> ssl.SSLContext:
    """Create a strict TLS 1.2 context compatible with shared-hosting FTPS.

    Python 3.14 / OpenSSL 3.x TLS 1.3 hybrid post-quantum ClientHello packets
    can exceed MTU and stall silently behind strict shared-hosting firewalls.
    Certificate and hostname verification remain strictly enforced.
    """
    ctx = ssl.create_default_context()
    ctx.minimum_version = ssl.TLSVersion.TLSv1_2
    ctx.maximum_version = ssl.TLSVersion.TLSv1_2
    return ctx


def resolve_ipv4_address(host: str) -> str:
    try:
        infos = socket.getaddrinfo(host, 21, socket.AF_INET, socket.SOCK_STREAM)
        if infos:
            return str(infos[0][4][0])
    except socket.gaierror:
        pass
    return host


def validate_remote_dir(remote_dir: str) -> str:
    cleaned = remote_dir.strip()
    if not cleaned or not SAFE_REMOTE_DIR_RE.fullmatch(cleaned):
        raise ValueError("FTP_REMOTE_DIR is empty or contains unsupported characters.")
    if cleaned == "/":
        return "/"
    return "/" + cleaned.strip("/") if cleaned.startswith("/") else cleaned.strip("/")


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


def is_auth_error(exc: BaseException) -> bool:
    if isinstance(exc, ftplib.error_perm):
        code = str(exc).strip()[:3]
        return code in ("530", "534", "535")
    return False


def is_ssl_verification_error(exc: BaseException) -> bool:
    return isinstance(exc, ssl.SSLCertVerificationError)


def is_rename_target_exists_error(exc: BaseException) -> bool:
    if not isinstance(exc, (ftplib.error_perm, ftplib.error_temp)):
        return False
    msg = str(exc).lower()
    return any(tok in msg for tok in ("exist", "550", "553"))


class FtpsDeployer:
    def __init__(
        self,
        host: str,
        user: str,
        password: str,
        remote_dir: str,
        timeout: int = 30,
        max_retries: int = 3,
        ftp_factory: Callable[[], ftplib.FTP_TLS] | None = None,
        sleep_fn: Callable[[float], None] = time.sleep,
    ) -> None:
        self.host = host.strip()
        self.user = user
        self.password = password
        self.remote_dir = validate_remote_dir(remote_dir)
        self.timeout = timeout
        self.max_retries = max_retries
        self._use_default_factory = ftp_factory is None
        self._ftp_factory = ftp_factory or self._default_ftp_factory
        self._sleep = sleep_fn
        self._ftp: ftplib.FTP_TLS | None = None
        self._home_dir: str = "/"
        self._ensured_dirs: set[str] = set()
        self._dir_sizes_cache: dict[str, dict[str, int]] = {}

    def _default_ftp_factory(self) -> ftplib.FTP_TLS:
        return ReusedSessionFTP_TLS(context=create_ftps_ssl_context())

    def _remote_path(self, rel_posix: str) -> str:
        rel_clean = rel_posix.lstrip("/")
        base = self.remote_dir if self.remote_dir.startswith("/") else posixpath.normpath(posixpath.join(self._home_dir, self.remote_dir))
        if base == "/":
            return "/" + rel_clean if rel_clean else "/"
        return posixpath.join(base, rel_clean) if rel_clean else base

    def connect(self) -> ftplib.FTP_TLS:
        if self._ftp is not None:
            return self._ftp
        ftp = self._ftp_factory()
        connect_addr = resolve_ipv4_address(self.host) if self._use_default_factory else self.host
        t0 = time.monotonic()
        banner = ftp.connect(connect_addr, 21, timeout=self.timeout)
        # Preserve logical hostname for TLS SNI and certificate hostname verification.
        ftp.host = self.host
        print(f"[CONN] Connected in {time.monotonic() - t0:.2f}s (banner={str(banner).strip()[:120]})", flush=True)
        t1 = time.monotonic()
        ftp.auth()
        sock = getattr(ftp, "sock", None)
        tls_ver = sock.version() if sock is not None and hasattr(sock, "version") else "unknown"
        print(f"[TLS] Handshake OK in {time.monotonic() - t1:.2f}s ({tls_ver})", flush=True)
        ftp.login(self.user, self.password)
        print("[LOGIN] Authenticated OK", flush=True)
        ftp.prot_p()
        ftp.set_pasv(True)
        print("[PASV] PROT P + passive mode OK", flush=True)
        try:
            self._home_dir = ftp.pwd() or "/"
        except Exception:
            self._home_dir = "/"
        self._ftp = ftp
        self._ensured_dirs.clear()
        self._dir_sizes_cache.clear()
        return ftp

    def close(self) -> None:
        ftp = self._ftp
        self._ftp = None
        self._home_dir = "/"
        self._ensured_dirs.clear()
        self._dir_sizes_cache.clear()
        if ftp is None:
            return
        try:
            ftp.quit()
        except Exception:
            try:
                ftp.close()
            except Exception:
                pass

    def _ensure_remote_dir(self, ftp: ftplib.FTP_TLS, remote_dir: str) -> None:
        if not remote_dir or remote_dir in ("/", ".") or remote_dir in self._ensured_dirs:
            return
        parts = [p for p in remote_dir.split("/") if p]
        cur = "/" if remote_dir.startswith("/") else ""
        for part in parts:
            cur = f"{cur}{part}" if cur in ("", "/") else f"{cur}/{part}"
            if cur in self._ensured_dirs:
                continue
            try:
                ftp.mkd(cur)
            except ftplib.error_perm:
                # Directory already exists (or parent check follows via cwd).
                pass
            ftp.cwd(cur)
            self._ensured_dirs.add(cur)

    def _remote_dir_sizes(self, ftp: ftplib.FTP_TLS, remote_dir: str) -> dict[str, int]:
        if remote_dir in self._dir_sizes_cache:
            return self._dir_sizes_cache[remote_dir]
        sizes: dict[str, int] = {}
        try:
            for name, facts in ftp.mlsd(remote_dir):
                if facts.get("type") == "file" and "size" in facts:
                    try:
                        sizes[name] = int(facts["size"])
                    except ValueError:
                        pass
        except Exception:
            # Server may not support MLSD; fall back to empty map (safe re-upload).
            sizes = {}
        self._dir_sizes_cache[remote_dir] = sizes
        return sizes

    def _atomic_upload_once(self, rel_posix: str, local_path: Path, chmod_mode: str | None = None) -> str:
        self._last_stage = "connect"
        ftp = self.connect()
        remote_target = self._remote_path(rel_posix)
        remote_parent = posixpath.dirname(remote_target)
        filename = posixpath.basename(remote_target)
        self._last_stage = "mkd_cwd"
        self._ensure_remote_dir(ftp, remote_parent)

        local_size = local_path.stat().st_size
        if filename in SKIP_IF_SAME_SIZE_NAMES:
            self._last_stage = "mlsd"
            sizes = self._remote_dir_sizes(ftp, remote_parent)
            if sizes.get(filename) == local_size:
                return "skipped"

        tmp_target = f"{remote_target}{TEMP_SUFFIX}"
        self._last_stage = "stor"
        with local_path.open("rb") as fh:
            ftp.storbinary(f"STOR {tmp_target}", fh, blocksize=32768)

        self._last_stage = "rename"
        try:
            ftp.rename(tmp_target, remote_target)
        except (ftplib.error_perm, ftplib.error_temp) as exc:
            if not is_rename_target_exists_error(exc):
                try:
                    ftp.delete(tmp_target)
                except Exception:
                    pass
                raise
            # Fallback for servers that reject RNTO over an existing file.
            ftp.delete(remote_target)
            ftp.rename(tmp_target, remote_target)

        if chmod_mode:
            self._last_stage = "chmod"
            try:
                ftp.sendcmd(f"SITE CHMOD {chmod_mode} {remote_target}")
            except (ftplib.error_perm, ftplib.error_temp) as exc:
                print(f"Warning: SITE CHMOD {chmod_mode} skipped for {rel_posix}: {exc}", flush=True)

        return "uploaded"

    def upload_file(self, rel_posix: str, local_path: Path, chmod_mode: str | None = None) -> str:
        last_exc: BaseException | None = None
        last_stage = "unknown"
        for attempt in range(1, self.max_retries + 1):
            try:
                return self._atomic_upload_once(rel_posix, local_path, chmod_mode=chmod_mode)
            except Exception as exc:
                last_exc = exc
                ftp_stage = getattr(self._ftp, "last_stage", None) if self._ftp is not None else None
                last_stage = ftp_stage if self._last_stage == "stor" and ftp_stage else self._last_stage
                if is_ssl_verification_error(exc) or is_auth_error(exc):
                    raise
                self.close()
                if attempt < self.max_retries:
                    delay = min(3 * attempt, 10)
                    print(
                        f"Retrying {rel_posix} [stage={last_stage}] (attempt {attempt}/{self.max_retries}) in {delay}s after: {exc}",
                        flush=True,
                    )
                    self._sleep(delay)
        assert last_exc is not None
        raise RuntimeError(
            f"Failed to upload {rel_posix} [stage={last_stage}] after {self.max_retries} attempts: {last_exc}"
        ) from last_exc

    def deploy(self, deploy_dir: Path, env_file: Path | None = None) -> tuple[int, int]:
        files = collect_deploy_files(deploy_dir)
        uploaded = 0
        skipped = 0
        start = time.monotonic()
        try:
            for rel_posix, local_path in files:
                status = self.upload_file(rel_posix, local_path)
                if status == "skipped":
                    skipped += 1
                    print(f"[SKIP] {rel_posix} (same size)", flush=True)
                else:
                    uploaded += 1
                    print(f"[OK]   {rel_posix}", flush=True)

            if env_file is not None and env_file.is_file():
                self.upload_file(".env", env_file, chmod_mode="600")
                uploaded += 1
                print("[OK]   .env (chmod 600 requested)", flush=True)
        finally:
            self.close()

        elapsed = time.monotonic() - start
        print(f"FTPS deploy complete: uploaded={uploaded}, skipped={skipped}, elapsed={elapsed:.1f}s", flush=True)
        return uploaded, skipped


def main() -> int:
    for var in ("FTP_HOST", "FTP_USER", "FTP_PASSWORD", "FTP_REMOTE_DIR"):
        if not os.environ.get(var, "").strip():
            print(f"Missing required environment variable: {var}", file=sys.stderr)
            return 1

    deploy_dir = Path(os.environ.get("DEPLOY_DIR", "deploy"))
    env_path_raw = os.environ.get("ENV_FILE", ".env").strip()
    env_file = Path(env_path_raw) if env_path_raw else None

    deployer = FtpsDeployer(
        host=os.environ["FTP_HOST"],
        user=os.environ["FTP_USER"],
        password=os.environ["FTP_PASSWORD"],
        remote_dir=os.environ["FTP_REMOTE_DIR"],
        timeout=30,
        max_retries=3,
    )
    try:
        deployer.deploy(deploy_dir, env_file=env_file)
    except (ValueError, FileNotFoundError, RuntimeError, ssl.SSLCertVerificationError, OSError, socket.error, *ftplib.all_errors) as exc:
        print(f"FTPS deploy failed: {exc}", file=sys.stderr)
        return 1
    return 0


if __name__ == "__main__":
    raise SystemExit(main())

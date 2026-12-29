import ftplib
import ssl
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import deploy_ftps as df  # noqa: E402


class FakeFtp:
    def __init__(self, *, mlsd_data=None, rename_fail_once_550=False, fail_stor_times=0, fail_auth=False, fail_ssl=False, reject_chmod=False):
        self.ops: list[tuple] = []
        self.mlsd_data = mlsd_data or {}
        self.rename_fail_once_550 = rename_fail_once_550
        self._did_rename_fail = False
        self.fail_stor_times = fail_stor_times
        self.fail_auth = fail_auth
        self.fail_ssl = fail_ssl
        self.reject_chmod = reject_chmod
        self.closed = False
        self.files: dict[str, bytes] = {}

    def connect(self, host, port, timeout=30):
        self.ops.append(("connect", host, port, timeout))

    def auth(self):
        if self.fail_ssl:
            raise ssl.SSLCertVerificationError("certificate verify failed")
        self.ops.append(("auth",))

    def login(self, user, password):
        if self.fail_auth:
            raise ftplib.error_perm("530 Login incorrect")
        self.ops.append(("login", user))

    def prot_p(self):
        self.ops.append(("prot_p",))

    def set_pasv(self, val):
        self.ops.append(("pasv", val))

    def mkd(self, path):
        self.ops.append(("mkd", path))

    def cwd(self, path):
        self.ops.append(("cwd", path))

    def pwd(self):
        return "/home/u123"

    def mlsd(self, path):
        return iter(self.mlsd_data.get(path, []))

    def storbinary(self, cmd, fh, blocksize=32768):
        if self.fail_stor_times > 0:
            self.fail_stor_times -= 1
            raise EOFError("connection reset mid-transfer")
        target = cmd.split(" ", 1)[1]
        data = fh.read()
        self.files[target] = data
        self.ops.append(("stor", target, len(data)))

    def rename(self, src, dst):
        if self.rename_fail_once_550 and not self._did_rename_fail:
            self._did_rename_fail = True
            raise ftplib.error_perm("550 Target file already exists")
        self.files[dst] = self.files.pop(src, b"")
        self.ops.append(("rename", src, dst))

    def delete(self, path):
        self.files.pop(path, None)
        self.ops.append(("delete", path))

    def sendcmd(self, cmd):
        if self.reject_chmod and cmd.startswith("SITE CHMOD"):
            raise ftplib.error_perm("500 SITE CHMOD not allowed")
        self.ops.append(("cmd", cmd))

    def quit(self):
        self.closed = True
        self.ops.append(("quit",))

    def close(self):
        self.closed = True


class DeployFtpsTests(unittest.TestCase):
    def test_validate_remote_dir_rejects_unsafe_values(self):
        with self.assertRaises(ValueError):
            df.validate_remote_dir("")
        with self.assertRaises(ValueError):
            df.validate_remote_dir("public_html; rm -rf /")
        self.assertEqual(df.validate_remote_dir("/"), "/")
        self.assertEqual(df.validate_remote_dir("/public_html/yadin/"), "/public_html/yadin")

    def test_atomic_upload_order_and_env_chmod(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            deploy_dir = root / "deploy"
            (deploy_dir / "src").mkdir(parents=True)
            (deploy_dir / "web").mkdir(parents=True)
            (deploy_dir / "storage" / "seed").mkdir(parents=True)
            (deploy_dir / "index.php").write_text("<?php echo 'ok';", encoding="utf-8")
            (deploy_dir / ".htaccess").write_text("RewriteEngine On", encoding="utf-8")
            (deploy_dir / "src" / "App.php").write_text("<?php class App {}", encoding="utf-8")
            (deploy_dir / "web" / "main.js").write_text("console.log(1);", encoding="utf-8")
            seed_file = deploy_dir / "storage" / "seed" / "vocabulary_seed.json.gz"
            seed_file.write_bytes(b"12345")
            env_file = root / ".env"
            env_file.write_text("APP_ENV=production\n", encoding="utf-8")

            fake = FakeFtp(
                mlsd_data={
                    "/yadin/storage/seed": [("vocabulary_seed.json.gz", {"type": "file", "size": "5"})],
                },
                reject_chmod=True,
            )
            sleeps: list[float] = []
            deployer = df.FtpsDeployer(
                "ftp.example.com",
                "user",
                "pass",
                "/yadin",
                ftp_factory=lambda: fake,
                sleep_fn=sleeps.append,
            )
            uploaded, skipped = deployer.deploy(deploy_dir, env_file=env_file)

            self.assertEqual(skipped, 1)
            self.assertEqual(uploaded, 5)
            self.assertTrue(fake.closed)
            self.assertEqual(sleeps, [])

            renamed = [op[2] for op in fake.ops if op[0] == "rename"]
            self.assertEqual(
                renamed,
                [
                    "/yadin/web/main.js",
                    "/yadin/src/App.php",
                    "/yadin/.htaccess",
                    "/yadin/index.php",
                    "/yadin/.env",
                ],
            )
            # Never deletes any file during a normal atomic rename.
            self.assertFalse(any(op[0] == "delete" for op in fake.ops))
            self.assertEqual(fake.files["/yadin/index.php"], b"<?php echo 'ok';")
            self.assertEqual(fake.files["/yadin/.env"], b"APP_ENV=production\n")

    def test_rename_550_falls_back_after_temp_upload_completes(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            deploy_dir = root / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "index.php").write_text("<?php echo 'new';", encoding="utf-8")

            fake = FakeFtp(rename_fail_once_550=True)
            deployer = df.FtpsDeployer("ftp.example.com", "u", "p", "/yadin", ftp_factory=lambda: fake)
            deployer.deploy(deploy_dir)

            seq = [op[0] for op in fake.ops if op[0] in ("stor", "delete", "rename")]
            self.assertEqual(seq, ["stor", "delete", "rename"])
            self.assertEqual(fake.files["/yadin/index.php"], b"<?php echo 'new';")

    def test_transient_error_reconnects_and_retries_without_losing_target(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            deploy_dir = root / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "index.php").write_text("<?php echo 'ok';", encoding="utf-8")

            instances: list[FakeFtp] = []

            def factory():
                inst = FakeFtp(fail_stor_times=1 if not instances else 0)
                instances.append(inst)
                return inst

            sleeps: list[float] = []
            deployer = df.FtpsDeployer("ftp.example.com", "u", "p", "/yadin", ftp_factory=factory, sleep_fn=sleeps.append)
            uploaded, skipped = deployer.deploy(deploy_dir)

            self.assertEqual((uploaded, skipped), (1, 0))
            self.assertEqual(len(instances), 2)
            self.assertTrue(instances[0].closed)
            self.assertTrue(instances[1].closed)
            self.assertEqual(sleeps, [3])

    def test_never_retries_auth_or_ssl_verification_failures(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "index.php").write_text("<?php", encoding="utf-8")

            for kwargs, expected in (
                ({"fail_auth": True}, ftplib.error_perm),
                ({"fail_ssl": True}, ssl.SSLCertVerificationError),
            ):
                count = 0

                def factory(kw=kwargs):
                    nonlocal count
                    count += 1
                    return FakeFtp(**kw)

                deployer = df.FtpsDeployer("ftp.example.com", "u", "p", "/yadin", ftp_factory=factory, sleep_fn=lambda _: None)
                with self.assertRaises(expected):
                    deployer.deploy(deploy_dir)
                self.assertEqual(count, 1)

    def test_relative_remote_dir_anchored_to_login_pwd(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            (deploy_dir / "src").mkdir(parents=True)
            (deploy_dir / "web").mkdir(parents=True)
            (deploy_dir / "src" / "A.php").write_text("<?php", encoding="utf-8")
            (deploy_dir / "web" / "b.js").write_text("1", encoding="utf-8")

            fake = FakeFtp()
            deployer = df.FtpsDeployer("ftp.example.com", "u", "p", "public_html/yadin", ftp_factory=lambda: fake)
            deployer.deploy(deploy_dir)

            renamed = [op[2] for op in fake.ops if op[0] == "rename"]
            self.assertEqual(
                renamed,
                [
                    "/home/u123/public_html/yadin/web/b.js",
                    "/home/u123/public_html/yadin/src/A.php",
                ],
            )

    def test_ssl_context_pins_tls12_with_strict_verification(self):
        ctx = df.create_ftps_ssl_context()
        self.assertEqual(ctx.minimum_version, ssl.TLSVersion.TLSv1_2)
        self.assertEqual(ctx.maximum_version, ssl.TLSVersion.TLSv1_2)
        self.assertEqual(ctx.verify_mode, ssl.CERT_REQUIRED)
        self.assertTrue(ctx.check_hostname)

    def test_main_catches_ftplib_errors_without_type_error(self):
        env = {
            "FTP_HOST": "ftp.example.com",
            "FTP_USER": "user",
            "FTP_PASSWORD": "secret",
            "FTP_REMOTE_DIR": "/yadin",
            "DEPLOY_DIR": "deploy",
            "ENV_FILE": "",
        }
        with mock.patch.dict("os.environ", env, clear=True):
            with mock.patch.object(df.FtpsDeployer, "deploy", side_effect=ftplib.error_perm("530 Login incorrect")):
                self.assertEqual(df.main(), 1)

    def test_storbinary_ignores_pure_ftpd_unwrap_timeout_and_reads_226(self):
        import io

        class FakeSslSocket:
            def __init__(self):
                self.sent = bytearray()
                self.timeouts = []
                self.timeout = 30.0
                self.closed = False

            def __enter__(self):
                return self

            def __exit__(self, *_args):
                self.closed = True

            def sendall(self, data):
                self.sent.extend(data)

            def gettimeout(self):
                return self.timeout

            def settimeout(self, val):
                self.timeouts.append(val)
                self.timeout = val

            def unwrap(self):
                raise TimeoutError("The read operation timed out")

        conn = FakeSslSocket()
        ftp = df.ReusedSessionFTP_TLS()
        with mock.patch.object(df.ssl, "SSLSocket", FakeSslSocket), \
             mock.patch.object(ftp, "voidcmd", return_value="200 OK") as mock_voidcmd, \
             mock.patch.object(ftp, "transfercmd", return_value=conn), \
             mock.patch.object(ftp, "voidresp", return_value="226 Transfer complete") as mock_voidresp:
            resp = ftp.storbinary("STOR /yadin/test.json.yadin-tmp", io.BytesIO(b"hello world"))

        self.assertEqual(resp, "226 Transfer complete")
        self.assertEqual(bytes(conn.sent), b"hello world")
        self.assertEqual(conn.timeouts, [2.0, 30.0])
        self.assertTrue(conn.closed)
        self.assertEqual(ftp.last_stage, "stor_226")
        mock_voidcmd.assert_called_once_with("TYPE I")
        mock_voidresp.assert_called_once()


if __name__ == "__main__":
    unittest.main()

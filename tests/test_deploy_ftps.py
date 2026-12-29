import subprocess
import sys
import tempfile
import unittest
from pathlib import Path
from unittest import mock

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))

import deploy_ftps as df  # noqa: E402


class DeployFtpsCurlTests(unittest.TestCase):
    def test_validate_remote_dir_and_build_ftp_url(self):
        with self.assertRaises(ValueError):
            df.validate_remote_dir("")
        with self.assertRaises(ValueError):
            df.validate_remote_dir("public_html; rm -rf /")
        self.assertEqual(df.build_ftp_url("ftp.example.com", "/", "index.php"), "ftp://ftp.example.com//index.php")
        self.assertEqual(
            df.build_ftp_url("ftp.example.com", "/public_html/yadin/", "web/app.js"),
            "ftp://ftp.example.com//public_html/yadin/web/app.js",
        )
        self.assertEqual(
            df.build_ftp_url("ftp.example.com", "public_html/yadin", "downloads/android-notes.json"),
            "ftp://ftp.example.com/public_html/yadin/downloads/android-notes.json",
        )

    def test_config_enforces_strict_tls12_and_never_uses_insecure(self):
        cfg = df.build_upload_config_block(
            host="ftp.example.com",
            user="u",
            password='p"w\\d',
            remote_dir="/yadin",
            rel_posix="downloads/android-notes.json",
            local_path=Path("/tmp/android-notes.json"),
            chmod_mode="600",
        )
        self.assertIn('user = "u:p\\"w\\\\d"', cfg)
        self.assertIn("ssl-reqd", cfg)
        self.assertIn("tlsv1.2", cfg)
        self.assertIn('tls-max = "1.2"', cfg)
        self.assertIn("ipv4", cfg)
        self.assertIn("ftp-pasv", cfg)
        self.assertIn("ftp-create-dirs", cfg)
        self.assertIn('url = "ftp://ftp.example.com//yadin/downloads/android-notes.json.yadin-tmp"', cfg)
        self.assertIn('quote = "-RNFR android-notes.json.yadin-tmp"', cfg)
        self.assertIn('quote = "-RNTO android-notes.json"', cfg)
        self.assertIn('quote = "-*SITE CHMOD 600 android-notes.json"', cfg)
        self.assertNotIn("insecure", cfg)
        self.assertNotIn("DELE ", cfg)

    def test_deploy_orders_files_skips_matching_seed_and_uploads_env_last(self):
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
            (deploy_dir / "storage" / "seed" / "vocabulary_seed.json.gz").write_bytes(b"12345")
            env_file = root / ".env"
            env_file.write_text("APP_ENV=production\n", encoding="utf-8")

            calls: list[tuple[list[str], str]] = []

            def fake_runner(cmd, input="", **_kwargs):
                calls.append((cmd, input))
                if "head\n" in input:
                    return subprocess.CompletedProcess(cmd, 0, stdout="Content-Length: 5\r\n", stderr="")
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            deployer = df.CurlFtpsDeployer("ftp.example.com", "user", "secretpw", "/yadin", runner=fake_runner, sleep_fn=lambda _: None)
            uploaded, skipped = deployer.deploy(deploy_dir, env_file=env_file)

            self.assertEqual((uploaded, skipped), (5, 1))
            # Credentials only in stdin config, never in argv.
            for cmd, _cfg in calls:
                self.assertEqual(cmd, ["curl", "--config", "-"])
                self.assertNotIn("secretpw", " ".join(cmd))

            batch_cfg = calls[1][1]
            self.assertLess(batch_cfg.index("web/main.js"), batch_cfg.index("src/App.php"))
            self.assertLess(batch_cfg.index("src/App.php"), batch_cfg.index(".htaccess"))
            self.assertLess(batch_cfg.index(".htaccess"), batch_cfg.index("index.php"))
            env_cfg = calls[2][1]
            self.assertIn(".env.yadin-tmp", env_cfg)
            self.assertIn('quote = "-*SITE CHMOD 600 .env"', env_cfg)

    def test_batch_failure_falls_back_to_single_file_and_quote_error_retries_with_dele(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "a.js").write_text("1", encoding="utf-8")
            (deploy_dir / "b.js").write_text("2", encoding="utf-8")

            seen: list[str] = []

            def fake_runner(cmd, input="", **_kwargs):
                seen.append(input)
                if "\nnext\n" in input:
                    return subprocess.CompletedProcess(cmd, 56, stdout="", stderr="transient drop")
                if "b.js" in input and "-*DELE b.js" not in input:
                    return subprocess.CompletedProcess(cmd, 21, stdout="", stderr="QUOT command failed")
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            sleeps: list[float] = []
            deployer = df.CurlFtpsDeployer("ftp.example.com", "u", "p", "/yadin", runner=fake_runner, sleep_fn=sleeps.append)
            uploaded, skipped = deployer.deploy(deploy_dir)

            self.assertEqual((uploaded, skipped), (2, 0))
            self.assertEqual(len(seen), 4)
            self.assertIn('quote = "-*DELE b.js"', seen[3])
            self.assertEqual(sleeps, [2])

    def test_never_retries_auth_or_tls_verification_errors(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "index.php").write_text("<?php", encoding="utf-8")

            for code in (51, 60, 67, 77, 83):
                count = 0

                def fake_runner(cmd, input="", c=code, **_kwargs):
                    nonlocal count
                    count += 1
                    return subprocess.CompletedProcess(cmd, c, stdout="", stderr="fatal secretpw error")

                deployer = df.CurlFtpsDeployer("ftp.example.com", "u", "secretpw", "/yadin", runner=fake_runner, sleep_fn=lambda _: None)
                with self.assertRaises(RuntimeError) as ctx:
                    deployer.deploy(deploy_dir)
                self.assertEqual(count, 1)
                self.assertNotIn("secretpw", str(ctx.exception))

    def test_timeout_promotes_matching_temp_file_without_reuploading(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            payload = b'{"notes":"ok"}'
            (deploy_dir / "notes.json").write_bytes(payload)

            seen: list[str] = []

            def fake_runner(cmd, input="", **_kwargs):
                seen.append(input)
                if "upload-file" in input:
                    return subprocess.CompletedProcess(cmd, 28, stdout="", stderr="curl: (28) FTP response timeout")
                if "head\n" in input and "-RNFR" not in input:
                    return subprocess.CompletedProcess(cmd, 0, stdout=f"Content-Length: {len(payload)}\r\n", stderr="")
                if "head\n" in input and "-RNFR notes.json.yadin-tmp" in input:
                    return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
                return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="unexpected")

            sleeps: list[float] = []
            deployer = df.CurlFtpsDeployer("ftp.example.com", "u", "secretpw", "/yadin", runner=fake_runner, sleep_fn=sleeps.append)
            uploaded, skipped = deployer.deploy(deploy_dir)

            self.assertEqual((uploaded, skipped), (1, 0))
            self.assertEqual(len(seen), 3)
            self.assertIn("max-time = 120", seen[0])
            self.assertNotIn("ftp-response-timeout", seen[0])
            self.assertIn("notes.json.yadin-tmp", seen[1])
            self.assertIn('quote = "-RNTO notes.json"', seen[2])
            self.assertNotIn("upload-file", seen[2])
            self.assertEqual(sleeps, [])

    def test_timeout_with_zero_byte_temp_retries_and_enables_redacted_verbose(self):
        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            (deploy_dir / "android-notes.json").write_bytes(b"hello world")

            seen: list[str] = []
            uploads = 0

            def fake_runner(cmd, input="", **_kwargs):
                nonlocal uploads
                seen.append(input)
                if "upload-file" in input:
                    uploads += 1
                    if uploads == 1:
                        return subprocess.CompletedProcess(cmd, 28, stdout="", stderr="curl: (28) FTP response timeout")
                    return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")
                if "head\n" in input:
                    return subprocess.CompletedProcess(cmd, 0, stdout="Content-Length: 0\r\n", stderr="")
                return subprocess.CompletedProcess(cmd, 1, stdout="", stderr="unexpected")

            sleeps: list[float] = []
            deployer = df.CurlFtpsDeployer("ftp.example.com", "u", "p", "/yadin", runner=fake_runner, sleep_fn=sleeps.append)
            uploaded, skipped = deployer.deploy(deploy_dir)

            self.assertEqual((uploaded, skipped), (1, 0))
            self.assertEqual(uploads, 2)
            self.assertEqual(len(seen), 3)
            self.assertNotIn("verbose\n", seen[0])
            self.assertIn("verbose\n", seen[2])
            self.assertEqual(sleeps, [2])

    def test_sanitize_stderr_redacts_ftp_credentials_and_batch_timeout_is_capped(self):
        raw = "\n".join(
            [
                "> USER realuser@example.com",
                "> PASS supersecret123",
                "> ACCT account-secret",
                "< 230 OK",
                "> STOR android-notes.json.yadin-tmp",
                "curl: (28) FTP response timeout supersecret123",
            ]
        )
        cleaned = df.sanitize_stderr(raw, ("supersecret123", "realuser@example.com:supersecret123"))
        self.assertNotIn("realuser@example.com", cleaned)
        self.assertNotIn("supersecret123", cleaned)
        self.assertNotIn("account-secret", cleaned)
        self.assertIn("> USER ***", cleaned)
        self.assertIn("> PASS ***", cleaned)
        self.assertIn("> ACCT ***", cleaned)
        self.assertIn("> STOR android-notes.json.yadin-tmp", cleaned)

        with tempfile.TemporaryDirectory() as tmp:
            deploy_dir = Path(tmp) / "deploy"
            deploy_dir.mkdir()
            for i in range(25):
                (deploy_dir / f"f{i:02d}.js").write_text("x", encoding="utf-8")
            timeouts: list[int] = []

            def fake_runner(cmd, input="", timeout=None, **_kwargs):
                timeouts.append(timeout)
                return subprocess.CompletedProcess(cmd, 0, stdout="", stderr="")

            deployer = df.CurlFtpsDeployer("ftp.example.com", "u", "p", "/yadin", runner=fake_runner, sleep_fn=lambda _: None)
            deployer.deploy(deploy_dir)
            self.assertEqual(timeouts, [240])

    def test_serial_lftp_plan(self):
        with tempfile.TemporaryDirectory() as tmp:
            root = Path(tmp)
            stage = root / "deploy"
            (stage / "web").mkdir(parents=True)
            for path in (stage / "web/app.js", stage / "index.php", root / ".env"):
                path.write_text("test")
            plan = df.lftp_plan(stage, root / ".env", "/")
            for setting in ("cmd:fail-exit yes", "net:connection-limit 1",
                            "ftp:ssl-force yes", "ftp:ssl-protect-data yes",
                            "ssl:verify-certificate yes"):
                self.assertIn(setting, plan)
            self.assertEqual(plan.count("\nput "), 3)
            self.assertEqual(plan.count("\nmv "), 3)
            self.assertLess(plan.index("./web/app.js"), plan.index("./index.php"))
            self.assertLess(plan.index("./index.php"), plan.index("chmod 600"))
            self.assertTrue(plan.endswith(' "./.env"\nbye\n'))
            self.assertNotIn("rm ", plan)
            (stage / "bad;name").touch()
            with self.assertRaises(ValueError):
                df.lftp_plan(stage, None, "/")

    def test_main_returns_1_on_deploy_error(self):
        env = {
            "FTP_HOST": "ftp.example.com",
            "FTP_USER": "user",
            "FTP_PASSWORD": "secret",
            "FTP_REMOTE_DIR": "/yadin",
            "DEPLOY_DIR": "deploy",
            "ENV_FILE": "",
        }
        with mock.patch.dict("os.environ", env, clear=True):
            with mock.patch.object(df.CurlFtpsDeployer, "deploy", side_effect=RuntimeError("boom")):
                self.assertEqual(df.main(), 1)


if __name__ == "__main__":
    unittest.main()

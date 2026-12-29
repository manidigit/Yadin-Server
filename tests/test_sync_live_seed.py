from __future__ import annotations

import gzip
import http.client
import json
import ssl
import sys
import unittest
from pathlib import Path
from unittest import mock
import urllib.error

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import sync_live_seed  # noqa: E402


class SyncLiveSeedTests(unittest.TestCase):
    def test_fetch_json_retries_on_ssl_eof_remote_disconnected_and_incomplete_read(self) -> None:
        attempts = {"count": 0}

        class FakeSession(sync_live_seed.LiveSeedHttpSession):
            def get_bytes(self, url: str) -> tuple[int, dict[str, str], bytes]:
                attempts["count"] += 1
                if attempts["count"] == 1:
                    raise ssl.SSLEOFError(8, "EOF occurred in violation of protocol (_ssl.c:1000)")
                if attempts["count"] == 2:
                    raise http.client.RemoteDisconnected("Remote end closed connection without response")
                if attempts["count"] == 3:
                    raise http.client.IncompleteRead(b'{"items": [')
                return 200, {"content-type": "application/json"}, json.dumps({"ok": True, "items": [1, 2]}).encode("utf-8")

        fake_session = FakeSession()
        with mock.patch.object(sync_live_seed.time, "sleep") as sleep_mock:
            result = sync_live_seed.fetch_json("https://example.test/api", retries=5, session=fake_session)

        self.assertEqual(result, {"ok": True, "items": [1, 2]})
        self.assertEqual(attempts["count"], 4)
        self.assertEqual(sleep_mock.call_count, 3)

    def test_fetch_json_never_retries_ssl_cert_verification_error(self) -> None:
        class BadCertSession(sync_live_seed.LiveSeedHttpSession):
            def get_bytes(self, url: str) -> tuple[int, dict[str, str], bytes]:
                raise ssl.SSLCertVerificationError(1, "certificate verify failed")

        with mock.patch.object(sync_live_seed.time, "sleep") as sleep_mock:
            with self.assertRaises(ssl.SSLCertVerificationError):
                sync_live_seed.fetch_json("https://example.test/api", retries=5, session=BadCertSession())

        sleep_mock.assert_not_called()

    def test_fetch_json_does_not_retry_permanent_client_error(self) -> None:
        class ForbiddenSession(sync_live_seed.LiveSeedHttpSession):
            def get_bytes(self, url: str) -> tuple[int, dict[str, str], bytes]:
                return 403, {}, b"forbidden"

        with mock.patch.object(sync_live_seed.time, "sleep") as sleep_mock:
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                sync_live_seed.fetch_json("https://example.test/api", retries=5, session=ForbiddenSession())

        self.assertEqual(ctx.exception.code, 403)
        sleep_mock.assert_not_called()

    def test_session_reuses_keep_alive_connection_and_decompresses_gzip(self) -> None:
        payload = json.dumps({"ok": True}).encode("utf-8")
        gz_payload = gzip.compress(payload)
        created_conns: list[object] = []

        class FakeResp:
            def __init__(self, body: bytes) -> None:
                self.status = 200
                self._body = body

            def getheaders(self):
                return [("Content-Encoding", "gzip"), ("Connection", "keep-alive")]

            def read(self) -> bytes:
                return self._body

        class FakeHTTPSConn:
            def __init__(self, host, port=None, timeout=45, context=None) -> None:
                self.requests: list[tuple[str, str, dict[str, str]]] = []
                created_conns.append(self)

            def request(self, method: str, path: str, headers=None) -> None:
                self.requests.append((method, path, dict(headers or {})))

            def getresponse(self) -> FakeResp:
                return FakeResp(gz_payload)

            def close(self) -> None:
                pass

        with mock.patch.object(sync_live_seed.http.client, "HTTPSConnection", FakeHTTPSConn):
            session = sync_live_seed.LiveSeedHttpSession()
            res1 = sync_live_seed.fetch_json("https://example.test/a", session=session)
            res2 = sync_live_seed.fetch_json("https://example.test/b", session=session)

        self.assertEqual(res1, {"ok": True})
        self.assertEqual(res2, {"ok": True})
        self.assertEqual(len(created_conns), 1)
        self.assertEqual(created_conns[0].requests[0][2].get("Connection"), "keep-alive")
        self.assertIn("gzip", created_conns[0].requests[0][2].get("Accept-Encoding", ""))

    def test_fetch_paginated_reduces_page_limit_on_persistent_failure(self) -> None:
        calls: list[str] = []

        def fake_fetch_json(url: str, retries: int = 8, timeout: int = 45, session=None):
            calls.append(url)
            if "cursor=100" in url and "limit=500" in url:
                raise RuntimeError("Failed after retries: RemoteDisconnected")
            if "cursor=0" in url:
                return {"items": [{"id": 1}], "hasMore": True, "nextCursor": "100"}
            if "cursor=100" in url and "limit=250" in url:
                return {"items": [{"id": 2}], "hasMore": False, "nextCursor": None}
            raise AssertionError(f"Unexpected URL: {url}")

        with (
            mock.patch.object(sync_live_seed, "fetch_json", side_effect=fake_fetch_json),
            mock.patch.object(sync_live_seed.time, "sleep"),
        ):
            items = sync_live_seed.fetch_paginated(
                "https://example.test/api/v1/vocabulary/relations",
                initial_limit=500,
                min_limit=100,
                page_delay_s=0.0,
            )

        self.assertEqual(items, [{"id": 1}, {"id": 2}])
        self.assertEqual(
            calls,
            [
                "https://example.test/api/v1/vocabulary/relations?cursor=0&limit=500",
                "https://example.test/api/v1/vocabulary/relations?cursor=100&limit=500",
                "https://example.test/api/v1/vocabulary/relations?cursor=100&limit=250",
            ],
        )


if __name__ == "__main__":
    unittest.main()

from __future__ import annotations

import http.client
import io
import json
import sys
import unittest
import urllib.error
from pathlib import Path
from unittest import mock

SCRIPTS_DIR = Path(__file__).resolve().parent.parent / "scripts"
if str(SCRIPTS_DIR) not in sys.path:
    sys.path.insert(0, str(SCRIPTS_DIR))

import sync_live_seed  # noqa: E402


class FakeResponse:
    def __init__(self, payload: dict) -> None:
        self._body = json.dumps(payload).encode("utf-8")

    def read(self) -> bytes:
        return self._body

    def __enter__(self) -> "FakeResponse":
        return self

    def __exit__(self, exc_type, exc, tb) -> bool:
        return False


class SyncLiveSeedTests(unittest.TestCase):
    def test_fetch_json_retries_on_remote_disconnected_and_incomplete_read(self) -> None:
        seen_headers: list[dict[str, str]] = []
        attempts = {"count": 0}

        def fake_urlopen(req, timeout=0):
            attempts["count"] += 1
            seen_headers.append(dict(req.header_items()))
            if attempts["count"] == 1:
                raise http.client.RemoteDisconnected("Remote end closed connection without response")
            if attempts["count"] == 2:
                raise http.client.IncompleteRead(b'{"items": [')
            if attempts["count"] == 3:
                raise ConnectionResetError("Connection reset by peer")
            return FakeResponse({"ok": True, "items": [1, 2]})

        with (
            mock.patch.object(sync_live_seed.urllib.request, "urlopen", side_effect=fake_urlopen),
            mock.patch.object(sync_live_seed.time, "sleep") as sleep_mock,
        ):
            result = sync_live_seed.fetch_json("https://example.test/api", retries=5)

        self.assertEqual(result, {"ok": True, "items": [1, 2]})
        self.assertEqual(attempts["count"], 4)
        self.assertEqual(sleep_mock.call_count, 3)
        self.assertEqual(seen_headers[0].get("Connection"), "close")

    def test_fetch_json_does_not_retry_permanent_client_error(self) -> None:
        def fake_urlopen(req, timeout=0):
            raise urllib.error.HTTPError(
                req.full_url,
                403,
                "Forbidden",
                hdrs=None,
                fp=io.BytesIO(b"forbidden"),
            )

        with (
            mock.patch.object(sync_live_seed.urllib.request, "urlopen", side_effect=fake_urlopen),
            mock.patch.object(sync_live_seed.time, "sleep") as sleep_mock,
        ):
            with self.assertRaises(urllib.error.HTTPError) as ctx:
                sync_live_seed.fetch_json("https://example.test/api", retries=5)

        self.assertEqual(ctx.exception.code, 403)
        sleep_mock.assert_not_called()

    def test_fetch_paginated_reduces_page_limit_on_persistent_failure(self) -> None:
        calls: list[str] = []

        def fake_fetch_json(url: str, retries: int = 8, timeout: int = 45):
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

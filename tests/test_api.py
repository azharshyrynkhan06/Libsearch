import concurrent.futures
import http.cookiejar
import json
import tempfile
import threading
import unittest
import urllib.error
import urllib.request
from pathlib import Path

import server


class ReservationTests(unittest.TestCase):
    def setUp(self):
        temp = tempfile.TemporaryDirectory()
        self.addCleanup(temp.cleanup)
        original = server.DATABASE
        self.addCleanup(setattr, server, "DATABASE", original)
        server.DATABASE = Path(temp.name) / "test.sqlite3"
        server.initialize()
        self.http = server.ThreadingHTTPServer(("127.0.0.1", 0), server.Handler)
        self.addCleanup(self.http.server_close)
        threading.Thread(target=self.http.serve_forever, daemon=True).start()
        self.addCleanup(self.http.shutdown)
        self.base = f"http://127.0.0.1:{self.http.server_port}"
        self.a = self.client()
        self.b = self.client()

    def client(self):
        browser = urllib.request.build_opener(
            urllib.request.HTTPCookieProcessor(http.cookiejar.CookieJar())
        )
        self.request(browser, "/api/state")
        return browser

    def request(self, browser, path, method="GET"):
        try:
            response = browser.open(urllib.request.Request(self.base + path, method=method), timeout=5)
        except urllib.error.HTTPError as error:
            response = error
        with response:
            return response.status, json.load(response)

    def test_create(self):
        status, data = self.request(self.a, "/api/reservations/1", "POST")
        self.assertEqual(status, 200)
        self.assertEqual(data["state"]["stock"]["1"], 3)

    def test_persistence(self):
        self.request(self.a, "/api/reservations/1", "POST")
        self.assertIn("1", self.request(self.a, "/api/state")[1]["reservations"])

    def test_duplicate(self):
        self.request(self.a, "/api/reservations/1", "POST")
        self.assertEqual(self.request(self.a, "/api/reservations/1", "POST")[0], 409)

    def test_unavailable(self):
        self.assertEqual(self.request(self.a, "/api/reservations/4", "POST")[0], 409)

    def test_unknown(self):
        self.assertEqual(self.request(self.a, "/api/reservations/999", "POST")[0], 404)

    def test_cancel(self):
        self.request(self.a, "/api/reservations/7", "POST")
        result = self.request(self.a, "/api/reservations/7", "DELETE")[1]["state"]
        self.assertEqual(result["stock"]["7"], 1)
        self.assertEqual(result["reservations"], {})

    def test_separate_sessions(self):
        self.request(self.a, "/api/reservations/7", "POST")
        result = self.request(self.b, "/api/reservations/7", "DELETE")[1]["state"]
        self.assertEqual(result["stock"]["7"], 0)
        self.assertIn("7", self.request(self.a, "/api/state")[1]["reservations"])

    def test_last_copy(self):
        with concurrent.futures.ThreadPoolExecutor() as pool:
            calls = [pool.submit(self.request, browser, "/api/reservations/7", "POST")
                     for browser in (self.a, self.b)]
            self.assertEqual(sorted(call.result()[0] for call in calls), [200, 409])

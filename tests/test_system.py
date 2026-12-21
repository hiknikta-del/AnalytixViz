"""Автоматизоване функціональне, API та RBAC-тестування системи AnalytixViz v2.0."""
from __future__ import annotations

import json
import os
import sys
import tempfile
import threading
import unittest
from urllib import error, parse, request

sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))

from analytics import build_histogram, detect_schema, moving_average, numeric_summary, ols_regression, parse_csv_bytes, pearson_r
from db import hash_password, verify_password
from server import create_server


class TestAnalyticsMath(unittest.TestCase):
    def test_numeric_summary_and_outliers(self):
        vals = [10.0, 12.0, 13.0, 14.0, 15.0, 16.0, 100.0]
        s = numeric_summary(vals)
        self.assertEqual(s["median"], 14.0)
        self.assertGreaterEqual(s["outliers_count"], 1)

    def test_pearson_ols_and_sma(self):
        xs = [1.0, 2.0, 3.0, 4.0, 5.0]
        ys = [3.0, 5.0, 7.0, 9.0, 11.0]
        self.assertAlmostEqual(pearson_r(xs, ys), 1.0, places=6)
        self.assertAlmostEqual(ols_regression(xs, ys)["r2"], 1.0, places=4)
        self.assertEqual(moving_average([10, 20, 30, 40, 50], window=3), [None, None, 20.0, 30.0, 40.0])

    def test_histogram_and_csv_semicolon(self):
        self.assertEqual(build_histogram([float(i) for i in range(1, 33)])["bin_count"], 6)
        raw = "date;category;amount\n2026-01-01;A;100,5\n2026-01-02;B;200,0\n".encode("utf-8-sig")
        headers, rows = parse_csv_bytes(raw)
        self.assertEqual(rows[0]["amount"], 100.5)
        self.assertEqual({c["name"]: c["type"] for c in detect_schema(headers, rows)}["date"], "date")


class TestRBACAndSecurity(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        os.environ["ANALYTIX_QUIET"] = "1"
        cls.tmp = tempfile.TemporaryDirectory()
        cls.db_path = os.path.join(cls.tmp.name, "test.db")
        cls.server = create_server("127.0.0.1", 0, db_path=cls.db_path)
        cls.base = f"http://127.0.0.1:{cls.server.server_address[1]}"
        cls.thread = threading.Thread(target=cls.server.serve_forever, daemon=True)
        cls.thread.start()

    @classmethod
    def tearDownClass(cls):
        cls.server.shutdown()
        cls.server.server_close()
        cls.tmp.cleanup()

    def _req(self, method: str, path: str, body: dict | None = None, token: str = ""):
        data = json.dumps(body).encode("utf-8") if body is not None else None
        headers = {"Content-Type": "application/json"}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        req = request.Request(self.base + path, data=data, headers=headers, method=method)
        try:
            with request.urlopen(req) as resp:
                raw = resp.read()
                ctype = resp.headers.get("Content-Type", "")
                return resp.status, (json.loads(raw.decode("utf-8")) if "application/json" in ctype else raw.decode("utf-8"))
        except error.HTTPError as e:
            return e.code, json.loads(e.read().decode("utf-8"))

    def _login(self, u: str, p: str) -> str:
        st, d = self._req("POST", "/api/auth/login", {"username": u, "password": p})
        self.assertEqual(st, 200)
        return d["token"]

    def test_01_password_hash(self):
        h = hash_password("TestPass123!")
        self.assertTrue(verify_password("TestPass123!", h))
        self.assertFalse(verify_password("Wrong!", h))

    def test_02_private_charts_hidden_from_guest_and_viewer(self):
        _, g_charts = self._req("GET", "/api/charts")
        self.assertTrue(all(c["dataset_is_public"] for c in g_charts["charts"]))

        v_tok = self._login("viewer", "viewer123")
        _, v_charts = self._req("GET", "/api/charts", token=v_tok)
        self.assertTrue(all(c["dataset_is_public"] for c in v_charts["charts"]))

        an_tok = self._login("analyst", "analyst123")
        _, an_charts = self._req("GET", "/api/charts", token=an_tok)
        self.assertTrue(any(not c["dataset_is_public"] for c in an_charts["charts"]))

        adm_tok = self._login("admin", "admin123")
        _, adm_charts = self._req("GET", "/api/charts", token=adm_tok)
        self.assertGreaterEqual(len(adm_charts["charts"]), len(an_charts["charts"]))

    def test_03_viewer_blocked_with_403(self):
        v_tok = self._login("viewer", "viewer123")
        st_ds, _ = self._req("POST", "/api/datasets", {"name": "Blocked", "source_type": "csv", "content": "a,b\n1,2"}, token=v_tok)
        self.assertEqual(st_ds, 403)
        st_ch, _ = self._req("POST", "/api/charts", {"dataset_id": 1, "title": "No", "chart_type": "bar", "x_field": "region", "y_field": "profit"}, token=v_tok)
        self.assertEqual(st_ch, 403)
        st_ex, _ = self._req("GET", "/api/datasets/1/export?format=csv", token=v_tok)
        self.assertEqual(st_ex, 403)
        st_aud, _ = self._req("GET", "/api/audit", token=v_tok)
        self.assertEqual(st_aud, 403)

    def test_04_admin_user_role_management(self):
        adm_tok = self._login("admin", "admin123")
        an_tok = self._login("analyst", "analyst123")
        self.assertEqual(self._req("GET", "/api/users", token=an_tok)[0], 403)
        st, users = self._req("GET", "/api/users", token=adm_tok)
        self.assertEqual(st, 200)
        viewer = next(u for u in users["users"] if u["username"] == "viewer")
        self.assertEqual(self._req("PATCH", f"/api/users/{viewer['id']}/role", {"role": "analyst"}, token=adm_tok)[0], 200)
        self.assertEqual(self._req("PATCH", f"/api/users/{viewer['id']}/role", {"role": "viewer"}, token=adm_tok)[0], 200)

    def test_05_register_defaults_to_viewer_and_security_guards(self):
        st, reg = self._req("POST", "/api/auth/register", {"username": "new_user", "email": "new@test.local", "password": "password1"})
        self.assertEqual(st, 201)
        self.assertEqual(reg["user"]["role"], "viewer")
        self.assertEqual(self._req("GET", "/api/datasets/1/records?search=" + parse.quote("' OR 1=1 --"))[1]["total"], 0)
        self.assertIn(self._req("GET", "/../../server.py")[0], (403, 404))


if __name__ == "__main__":
    unittest.main(verbosity=2)
import json
import os
import tempfile
import threading
import unittest
from http.server import ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen

import server


class PublicReleaseSecurityTests(unittest.TestCase):
    def setUp(self):
        self.temp_dir = tempfile.TemporaryDirectory()
        self.original_db_path = server.DB_PATH
        self.original_email = os.environ.get("EASE_ADMIN_EMAIL")
        self.original_password = os.environ.get("EASE_ADMIN_PASSWORD")
        server.DB_PATH = os.path.join(self.temp_dir.name, "ease_db.json")
        os.environ["EASE_ADMIN_EMAIL"] = "admin@example.test"
        os.environ["EASE_ADMIN_PASSWORD"] = "test-only-admin-password"
        server.SESSIONS.clear()
        server.load_db()
        self.httpd = ThreadingHTTPServer(("127.0.0.1", 0), server.EASERequestHandler)
        self.thread = threading.Thread(target=self.httpd.serve_forever, daemon=True)
        self.thread.start()
        self.base_url = f"http://127.0.0.1:{self.httpd.server_port}"

    def tearDown(self):
        self.httpd.shutdown()
        self.httpd.server_close()
        self.thread.join()
        server.SESSIONS.clear()
        server.DB_PATH = self.original_db_path
        if self.original_email is None:
            os.environ.pop("EASE_ADMIN_EMAIL", None)
        else:
            os.environ["EASE_ADMIN_EMAIL"] = self.original_email
        if self.original_password is None:
            os.environ.pop("EASE_ADMIN_PASSWORD", None)
        else:
            os.environ["EASE_ADMIN_PASSWORD"] = self.original_password
        self.temp_dir.cleanup()

    def request(self, path, method="GET", payload=None, cookie=None):
        data = json.dumps(payload).encode("utf-8") if payload is not None else None
        headers = {}
        if data is not None:
            headers["Content-Type"] = "application/json"
        if cookie:
            headers["Cookie"] = cookie
        request = Request(self.base_url + path, data=data, headers=headers, method=method)
        return urlopen(request)

    def test_password_hash_and_public_user(self):
        hashed = server.hash_password("correct horse battery")
        user = {"password_hash": hashed, "password": "legacy", "name": "Test"}
        self.assertNotEqual(hashed, "correct horse battery")
        self.assertTrue(server.verify_password(user, "correct horse battery"))
        self.assertFalse(server.verify_password(user, "incorrect"))
        self.assertEqual(server.public_user(user), {"name": "Test"})

    def test_state_requires_sign_in_and_login_never_returns_hash(self):
        with self.assertRaises(HTTPError) as response:
            self.request("/api/state")
        self.assertEqual(response.exception.code, 401)

        response = self.request(
            "/api/login",
            method="POST",
            payload={
                "identifier": "admin@example.test",
                "password": "test-only-admin-password",
            },
        )
        data = json.loads(response.read())
        self.assertNotIn("password_hash", data["user"])
        self.assertNotIn("password", data["user"])
        cookie = response.headers["Set-Cookie"].split(";", 1)[0]
        state = json.loads(self.request("/api/state", cookie=cookie).read())
        self.assertNotIn("password_hash", state["users"][0])

    def test_password_reset_and_admin_mutations_require_authorization(self):
        with self.assertRaises(HTTPError) as response:
            self.request(
                "/api/password-reset",
                method="POST",
                payload={"identifier": "admin@example.test", "new_password": "attacker-value"},
            )
        self.assertEqual(response.exception.code, 403)

    def test_registration_hashes_password_and_state_is_role_scoped(self):
        response = self.request(
            "/api/login",
            method="POST",
            payload={
                "identifier": "admin@example.test",
                "password": "test-only-admin-password",
            },
        )
        admin_cookie = response.headers["Set-Cookie"].split(";", 1)[0]
        self.request(
            "/api/valid-emails",
            method="POST",
            payload={"email": "student123@g.batstate-u.edu.ph"},
            cookie=admin_cookie,
        )
        self.request(
            "/api/valid-emails",
            method="POST",
            payload={"email": "adviser@g.batstate-u.edu.ph"},
            cookie=admin_cookie,
        )
        self.request(
            "/api/register",
            method="POST",
            payload={
                "role": "adviser",
                "name": "Test Adviser",
                "email": "adviser@g.batstate-u.edu.ph",
                "password": "test-only-adviser-password",
            },
        )
        response = self.request(
            "/api/register",
            method="POST",
            payload={
                "role": "student",
                "name": "Test Student",
                "email": "student123@g.batstate-u.edu.ph",
                "password": "test-only-student-password",
            },
        )
        registered = json.loads(response.read())
        self.assertNotIn("password_hash", registered["user"])
        self.assertNotIn("password", registered["user"])

        response = self.request(
            "/api/login",
            method="POST",
            payload={
                "identifier": "student123@g.batstate-u.edu.ph",
                "password": "test-only-student-password",
            },
        )
        student_cookie = response.headers["Set-Cookie"].split(";", 1)[0]
        state = json.loads(self.request("/api/state", cookie=student_cookie).read())
        self.assertEqual({user["role"] for user in state["users"]}, {"student", "adviser"})
        self.assertEqual(state["valid_emails"], [])
        self.assertTrue(all("password_hash" not in user for user in state["users"]))

        with self.assertRaises(HTTPError) as response:
            self.request(
                "/api/periods",
                method="POST",
                payload={"name": "Unauthorized"},
            )
        self.assertEqual(response.exception.code, 403)


if __name__ == "__main__":
    unittest.main()

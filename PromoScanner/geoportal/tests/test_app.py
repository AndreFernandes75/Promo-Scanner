import os

os.environ["SESSION_SECRET"] = "test-secret-key-with-more-than-thirty-two-chars-12345"
os.environ["COOKIE_SECURE"] = "false"

import bcrypt
import pytest
from fastapi.testclient import TestClient

import app as geoportal_app


def _hash(pw: str) -> str:
    return bcrypt.hashpw(pw.encode("utf-8"), bcrypt.gensalt(rounds=4)).decode("utf-8")


class FakeRepo:
    def __init__(self):
        self.users = {
            "admin": {
                "id": 1,
                "username": "admin",
                "email": "admin@promoscanner.com",
                "password": _hash("AdminPass123!"),
                "role": "Admin",
            },
            "shopping": {
                "id": 38,
                "username": "shopping",
                "email": "shopping@promoscanner.com",
                "password": _hash("ShopperPass123!"),
                "role": "Shopper",
            },
        }
        self.logs = [
            {
                "id": 100,
                "username": "shopping",
                "action_type": "SUBMETER",
                "latitude": 40.8586,
                "longitude": -8.5872,
                "accuracy": 18.0,
                "data_hora": "30/11/2026 21:17:08",
                "dia_iso": "2026-11-30",
                "ts": "2026-11-30T21:17:08",
            }
        ]
        self.summary_rows = [
            {
                "username": "shopping",
                "insignia": "Intermarché",
                "loja": "Ovar",
                "dia": "2026-11-30",
                "artigos": 511,
                "promocoes": 112,
                "primeira": "11:32",
                "ultima": "14:15",
            }
        ]
        self.last_days = None

    def find_user_by_login(self, login: str):
        key = login.strip().lower()
        for u in self.users.values():
            if u["username"].lower() == key or u["email"].lower() == key:
                return dict(u)
        return None

    def find_user_by_username(self, username: str):
        u = self.users.get(username.strip().lower())
        return dict(u) if u else None

    def fetch_gps_logs(self, days: int):
        self.last_days = days
        return list(self.logs)

    def fetch_summary(self, semana: str | None):
        sem = semana if geoportal_app.is_valid_semana(semana) else "202649"
        return sem, list(self.summary_rows)

    def ping(self):
        return True


@pytest.fixture
def client():
    fake = FakeRepo()
    geoportal_app.rate_limiter._attempts.clear()
    geoportal_app.app.dependency_overrides[geoportal_app.get_repo] = lambda: fake
    with TestClient(geoportal_app.app) as c:
        c._fake_repo = fake
        yield c
    geoportal_app.app.dependency_overrides.clear()


def test_helpers():
    assert geoportal_app.is_admin_role("Admin")
    assert geoportal_app.is_admin_role(" admin ")
    assert not geoportal_app.is_admin_role("Shopper")
    assert not geoportal_app.is_admin_role(None)

    assert geoportal_app.clamp_days(None) == geoportal_app.DEFAULT_DAYS
    assert geoportal_app.clamp_days(0) == geoportal_app.DEFAULT_DAYS
    assert geoportal_app.clamp_days(7) == 7
    assert geoportal_app.clamp_days(9999) == geoportal_app.MAX_DAYS

    assert geoportal_app.is_valid_semana("202649")
    assert not geoportal_app.is_valid_semana("202649; DROP TABLE users")
    assert not geoportal_app.is_valid_semana("abc")


def test_index_and_health(client):
    r = client.get("/")
    assert r.status_code == 200
    assert "text/html" in r.headers["content-type"]
    assert "Geoportal de Terreno" in r.text

    h = client.get("/health")
    assert h.status_code == 200
    assert h.json() == {"status": "ok"}


def test_protected_endpoints_require_auth(client):
    for path in ("/api/me", "/api/logs", "/api/summary"):
        r = client.get(path)
        assert r.status_code == 401


def test_login_admin_sets_httponly_cookie_and_grants_access(client):
    r = client.post("/api/login", json={"login": "admin", "password": "AdminPass123!"})
    assert r.status_code == 200
    assert r.json() == {"username": "admin", "role": "Admin"}
    set_cookie = r.headers.get("set-cookie", "").lower()
    assert "geoportal_session=" in set_cookie
    assert "httponly" in set_cookie
    assert "samesite=strict" in set_cookie

    assert client.get("/api/me").json() == {"username": "admin", "role": "Admin"}

    logs_r = client.get("/api/logs?days=999")
    assert logs_r.status_code == 200
    assert len(logs_r.json()) == 1
    assert client._fake_repo.last_days == geoportal_app.MAX_DAYS

    sum_r = client.get("/api/summary")
    assert sum_r.status_code == 200
    assert sum_r.json()["semana"] == "202649"
    assert len(sum_r.json()["recolhas"]) == 1

    # Logout limpa sessão
    assert client.post("/api/logout").status_code == 200
    assert client.get("/api/me").status_code == 401


def test_login_shopper_is_forbidden(client):
    r = client.post("/api/login", json={"login": "shopping", "password": "ShopperPass123!"})
    assert r.status_code == 403
    assert geoportal_app.COOKIE_NAME not in r.cookies


def test_login_wrong_password_and_rate_limit(client):
    for _ in range(geoportal_app.RATE_LIMIT_MAX):
        r = client.post("/api/login", json={"login": "admin", "password": "wrong"})
        assert r.status_code == 401
    blocked = client.post("/api/login", json={"login": "admin", "password": "AdminPass123!"})
    assert blocked.status_code == 429


def test_tampered_cookie_is_rejected(client):
    client.cookies.set(geoportal_app.COOKIE_NAME, "invalid.token.value")
    assert client.get("/api/me").status_code == 401


def test_revoked_admin_role_loses_access_immediately(client):
    r = client.post("/api/login", json={"login": "admin", "password": "AdminPass123!"})
    assert r.status_code == 200
    client._fake_repo.users["admin"]["role"] = "Shopper"
    assert client.get("/api/me").status_code == 403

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
            "andre": {
                "id": 32,
                "username": "andre",
                "email": "andre",
                "password": _hash("andre"),
                "role": "Admin",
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
                "semana": "202649",
                "username": "shopping",
                "insignia": "Intermarché",
                "loja": "Ovar",
                "dia": "2026-11-30",
                "artigos": 511,
                "promocoes": 112,
                "primeira": "11:32",
                "ultima": "14:15",
            },
            {
                "semana": "202648",
                "username": "shopping",
                "insignia": "Lidl",
                "loja": "Ovar",
                "dia": "2026-11-24",
                "artigos": 640,
                "promocoes": 85,
                "primeira": "09:15",
                "ultima": "13:10",
            },
        ]
        self.last_days = None
        self.last_range = None

    def find_user_by_login(self, login: str):
        key = login.strip().lower()
        for u in self.users.values():
            if u["username"].lower() == key or u["email"].lower() == key:
                return dict(u)
        return None

    def find_user_by_username(self, username: str):
        u = self.users.get(username.strip().lower())
        return dict(u) if u else None

    def fetch_gps_logs(self, days: int, start_date: str | None = None, end_date: str | None = None):
        self.last_days = days
        self.last_range = (start_date, end_date)
        if start_date and end_date:
            return [r for r in self.logs if start_date <= r["dia_iso"] <= end_date]
        return list(self.logs)

    def resolve_week_bounds(self, semana: str):
        for w in self.fetch_weeks():
            if w["semana"] == semana:
                return w["start_date"], w["end_date"]
        return geoportal_app.iso_week_date_bounds(semana)

    def fetch_summary(
        self,
        semana: str | None,
        start_date: str | None = None,
        end_date: str | None = None,
    ):
        if geoportal_app.is_valid_semana(semana):
            rows = [r for r in self.summary_rows if r["semana"] == semana]
            if start_date and end_date:
                rows = [r for r in rows if start_date <= r["dia"] <= end_date]
            return semana, rows
        if start_date and end_date:
            rows = [r for r in self.summary_rows if start_date <= r["dia"] <= end_date]
            sems = sorted({r["semana"] for r in rows})
            sem_lbl = sems[0] if len(sems) == 1 else (f"{sems[0]}..{sems[-1]}" if sems else None)
            return sem_lbl, rows
        return "202649", [r for r in self.summary_rows if r["semana"] == "202649"]

    def fetch_weeks(self):
        return [
            {"semana": "202649", "artigos": 511, "shoppers": 1, "start_date": "2026-11-30", "end_date": "2026-11-30"},
            {"semana": "202648", "artigos": 640, "shoppers": 1, "start_date": "2026-11-23", "end_date": "2026-11-27"},
        ]

    def ping(self):
        return True

    def update_admin_password(self, username: str, bcrypt_hash: str) -> bool:
        u = self.users.get(username.strip().lower())
        if not u or not geoportal_app.is_admin_role(u.get("role")):
            return False
        u["password"] = bcrypt_hash
        return True


class FakeMailer:
    def __init__(self):
        self.sent: list[dict[str, str]] = []

    def send_reset_code(self, to_email: str, username: str, code: str) -> None:
        self.sent.append({"to": to_email, "username": username, "code": code})


@pytest.fixture
def client():
    fake = FakeRepo()
    fake_mailer = FakeMailer()
    geoportal_app.rate_limiter._attempts.clear()
    geoportal_app.forgot_rate_limiter._attempts.clear()
    geoportal_app.reset_code_store._entries.clear()
    geoportal_app.app.dependency_overrides[geoportal_app.get_repo] = lambda: fake
    geoportal_app.app.dependency_overrides[geoportal_app.get_mailer] = lambda: fake_mailer
    with TestClient(geoportal_app.app) as c:
        c._fake_repo = fake
        c._fake_mailer = fake_mailer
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
    for path in ("/api/me", "/api/logs", "/api/summary", "/api/weeks"):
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


def test_index_renders_password_eye_toggle_and_forgot_password_ui(client):
    html = client.get("/").text
    assert 'data-pw-toggle="loginPass"' in html
    assert 'data-pw-toggle="resetNewPass"' in html
    assert 'data-pw-toggle="resetConfirmPass"' in html
    assert "fa-eye" in html
    assert "Esqueceu-se da palavra-passe?" in html
    assert 'id="forgotCard"' in html


def test_mask_email():
    assert geoportal_app.mask_email("gabriella.carpinteira@jeronimo-martins.com") == "ga***a@jeronimo-martins.com"
    assert geoportal_app.mask_email("ab@test.pt") == "a***@test.pt"
    assert geoportal_app.mask_email("andre") == "***"


def test_forgot_and_reset_password_full_flow(client):
    # 1. Pedir código usando o username 'admin' -> resolve para admin@promoscanner.com
    r1 = client.post("/api/forgot-password", json={"login": "admin"})
    assert r1.status_code == 200
    body1 = r1.json()
    assert body1["ok"] is True
    assert body1["masked_email"] == "ad***n@promoscanner.com"
    assert len(client._fake_mailer.sent) == 1
    sent_code = client._fake_mailer.sent[0]["code"]
    assert len(sent_code) == 6 and sent_code.isdigit()

    # 2. Código inválido é rejeitado com 400 em PT
    bad_code = client.post(
        "/api/reset-password",
        json={"login": "admin", "code": "000000" if sent_code != "000000" else "111111", "new_password": "NovaPassword2026!"},
    )
    assert bad_code.status_code == 400
    assert "inválido" in bad_code.json()["detail"].lower()

    # 3. Password demasiado curta é rejeitada
    short_pw = client.post(
        "/api/reset-password",
        json={"login": "admin", "code": sent_code, "new_password": "123"},
    )
    assert short_pw.status_code == 400

    # 4. Código correto atualiza a password e permite login imediato
    ok_reset = client.post(
        "/api/reset-password",
        json={"login": "admin", "code": sent_code, "new_password": "NovaPassword2026!"},
    )
    assert ok_reset.status_code == 200
    assert ok_reset.json()["ok"] is True

    login_new = client.post("/api/login", json={"login": "admin", "password": "NovaPassword2026!"})
    assert login_new.status_code == 200


def test_forgot_password_rejects_shopper_unknown_and_invalid_email(client):
    # Shopper não pode redefinir pelo Geoportal
    r_shopper = client.post("/api/forgot-password", json={"login": "shopping"})
    assert r_shopper.status_code == 404

    # Desconhecido
    r_unknown = client.post("/api/forgot-password", json={"login": "inexistente@test.com"})
    assert r_unknown.status_code == 404

    # Admin sem email válido (ex.: andre com email='andre')
    r_no_email = client.post("/api/forgot-password", json={"login": "andre"})
    assert r_no_email.status_code == 400
    assert "email válido" in r_no_email.json()["detail"].lower()


def test_reset_password_expired_code_and_forgot_rate_limit(client):
    client.post("/api/forgot-password", json={"login": "admin"})
    sent_code = client._fake_mailer.sent[-1]["code"]
    geoportal_app.reset_code_store._entries["admin"]["expires_at"] = -1.0
    exp = client.post(
        "/api/reset-password",
        json={"login": "admin", "code": sent_code, "new_password": "NovaPassword2026!"},
    )
    assert exp.status_code == 400
    assert "expirou" in exp.json()["detail"].lower()

    geoportal_app.forgot_rate_limiter._attempts.clear()
    for i in range(geoportal_app.FORGOT_RATE_LIMIT_MAX):
        if "admin" in geoportal_app.reset_code_store._entries:
            geoportal_app.reset_code_store._entries["admin"]["last_sent_at"] = -1e9
        assert client.post("/api/forgot-password", json={"login": "admin"}).status_code == 200
    if "admin" in geoportal_app.reset_code_store._entries:
        geoportal_app.reset_code_store._entries["admin"]["last_sent_at"] = -1e9
    assert client.post("/api/forgot-password", json={"login": "admin"}).status_code == 429


def test_forgot_password_deduplicates_double_send_and_reuses_active_code(client):
    # 1. Duplo pedido imediato (< cooldown): envia apenas 1 email!
    r1 = client.post("/api/forgot-password", json={"login": "admin"})
    r2 = client.post("/api/forgot-password", json={"login": "admin"})
    assert r1.status_code == 200 and r2.status_code == 200
    assert len(client._fake_mailer.sent) == 1
    first_code = client._fake_mailer.sent[0]["code"]

    # 2. Reenvio explícito após cooldown enquanto o código ainda não expirou:
    # envia exatamente o MESMO código de 6 dígitos para nunca invalidar o 1.º email!
    geoportal_app.reset_code_store._entries["admin"]["last_sent_at"] -= 60
    r3 = client.post("/api/forgot-password", json={"login": "admin"})
    assert r3.status_code == 200
    assert len(client._fake_mailer.sent) == 2
    assert client._fake_mailer.sent[1]["code"] == first_code

    # O código do 1.º/2.º email funciona à primeira
    ok = client.post(
        "/api/reset-password",
        json={"login": "admin", "code": first_code, "new_password": "MesmoCodigoOk2026!"},
    )
    assert ok.status_code == 200


def test_date_range_and_historical_weeks_tracking(client):
    assert geoportal_app.parse_iso_date_range("2026-12-18", "2026-12-14") == ("2026-12-14", "2026-12-18")
    assert geoportal_app.parse_iso_date_range("2026-12-15", None) == ("2026-12-15", "2026-12-15")
    assert geoportal_app.parse_iso_date_range("invalid", "2026-12-15") is None

    html = client.get("/").text
    assert 'id="rangeStart"' in html
    assert 'id="rangeEnd"' in html
    assert 'id="weekSelect"' in html
    assert 'id="sidebarWeekSelect"' in html
    assert 'id="weekQuickChips"' in html

    client.post("/api/login", json={"login": "admin", "password": "AdminPass123!"})

    # 1. Lista de semanas históricas disponíveis
    weeks_r = client.get("/api/weeks")
    assert weeks_r.status_code == 200
    assert [w["semana"] for w in weeks_r.json()["weeks"]] == ["202649", "202648"]

    # 2. Intervalo de datas numa semana anterior devolve as recolhas dessa semana (não bloqueia na semana atual)
    sum_prev = client.get("/api/summary?start=2026-11-23&end=2026-11-27")
    assert sum_prev.status_code == 200
    assert sum_prev.json()["semana"] == "202648"
    assert len(sum_prev.json()["recolhas"]) == 1
    assert sum_prev.json()["recolhas"][0]["loja"] == "Ovar"
    assert sum_prev.json()["recolhas"][0]["artigos"] == 640

    # 3. Intervalo multi-semana devolve ambas as semanas
    sum_multi = client.get("/api/summary?start=2026-11-20&end=2026-12-01")
    assert sum_multi.status_code == 200
    assert sum_multi.json()["semana"] == "202648..202649"
    assert len(sum_multi.json()["recolhas"]) == 2

    # 4. Filtro explícito por semana anterior (sem precisar de passar datas!) em /api/summary e /api/logs
    sum_sem = client.get("/api/summary?semana=202648")
    assert sum_sem.json()["semana"] == "202648"
    assert len(sum_sem.json()["recolhas"]) == 1

    logs_sem = client.get("/api/logs?semana=202649")
    assert logs_sem.status_code == 200
    assert len(logs_sem.json()) == 1
    assert client._fake_repo.last_range == ("2026-11-30", "2026-11-30")

    logs_r = client.get("/api/logs?start=2026-11-30&end=2026-11-30")
    assert logs_r.status_code == 200
    assert len(logs_r.json()) == 1
    assert client._fake_repo.last_range == ("2026-11-30", "2026-11-30")

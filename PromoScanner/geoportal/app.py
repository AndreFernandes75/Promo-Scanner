"""
Geoportal GPS — Serviço isolado (só leitura) para monitorização de shoppers.

Corre separado do backend da app móvel (spring_pingodoce):
- Acesso à BD apenas com utilizador de leitura (geoportal_ro) + transação read-only.
- Autenticação própria contra a tabela users (BCrypt), restrita a role Admin.
- Sessão assinada em cookie HttpOnly + Secure + SameSite=Strict (12h).
- Limite de tentativas de login por IP.
"""

from __future__ import annotations

import os
import re
import time
from collections import defaultdict, deque
from contextlib import contextmanager
from pathlib import Path
from typing import Any, Callable, Iterator

import bcrypt
import psycopg2
from fastapi import Depends, FastAPI, HTTPException, Request, Response, status
from fastapi.responses import FileResponse, JSONResponse
from itsdangerous import BadSignature, SignatureExpired, URLSafeTimedSerializer
from psycopg2.extras import RealDictCursor
from psycopg2.pool import ThreadedConnectionPool
from pydantic import BaseModel

# ============================================================
# Configuração
# ============================================================
DEFAULT_DAYS = 14
MAX_DAYS = 120
MAX_LOGS = 5000
SEMANA_RE = re.compile(r"^\d{6}$")

COOKIE_NAME = "geoportal_session"
SESSION_SALT = "geoportal-admin-session-v1"
STATIC_DIR = Path(__file__).resolve().parent / "static"


def _env_bool(name: str, default: bool) -> bool:
    raw = os.getenv(name)
    if raw is None:
        return default
    return raw.strip().lower() in ("1", "true", "yes", "on")


def get_session_secret() -> str:
    secret = os.getenv("SESSION_SECRET", "").strip()
    if len(secret) < 32:
        raise RuntimeError(
            "SESSION_SECRET tem de estar definida com pelo menos 32 caracteres."
        )
    return secret


COOKIE_SECURE = _env_bool("COOKIE_SECURE", True)
SESSION_MAX_AGE = int(os.getenv("SESSION_MAX_AGE", str(12 * 3600)))
RATE_LIMIT_MAX = int(os.getenv("LOGIN_RATE_LIMIT_MAX", "5"))
RATE_LIMIT_WINDOW = int(os.getenv("LOGIN_RATE_LIMIT_WINDOW", "60"))


# ============================================================
# Helpers puros (testáveis unitariamente)
# ============================================================
def is_admin_role(role: str | None) -> bool:
    return bool(role and role.strip().lower() == "admin")


def clamp_days(days: int | None) -> int:
    if days is None or days < 1:
        return DEFAULT_DAYS
    return min(days, MAX_DAYS)


def is_valid_semana(semana: str | None) -> bool:
    return bool(semana and SEMANA_RE.match(semana))


def verify_bcrypt_password(plain: str, hashed: str | None) -> bool:
    if not plain or not hashed:
        return False
    try:
        # Normaliza $2y$ (PHP/algumas libs) para $2b$ se necessário
        norm = "$2b$" + hashed[4:] if hashed.startswith("$2y$") else hashed
        return bcrypt.checkpw(plain.encode("utf-8"), norm.encode("utf-8"))
    except Exception:
        return False


# ============================================================
# Rate limiter simples em memória (por IP)
# ============================================================
class LoginRateLimiter:
    def __init__(self, max_attempts: int = RATE_LIMIT_MAX, window_s: int = RATE_LIMIT_WINDOW):
        self.max_attempts = max_attempts
        self.window_s = window_s
        self._attempts: dict[str, deque[float]] = defaultdict(deque)

    def _prune(self, key: str, now: float) -> deque[float]:
        q = self._attempts[key]
        cutoff = now - self.window_s
        while q and q[0] <= cutoff:
            q.popleft()
        return q

    def is_blocked(self, key: str, now: float | None = None) -> bool:
        now = time.monotonic() if now is None else now
        return len(self._prune(key, now)) >= self.max_attempts

    def record_failure(self, key: str, now: float | None = None) -> None:
        now = time.monotonic() if now is None else now
        q = self._prune(key, now)
        q.append(now)

    def reset(self, key: str) -> None:
        self._attempts.pop(key, None)


rate_limiter = LoginRateLimiter()


def client_ip(request: Request) -> str:
    # Cloudflare Tunnel / nginx enviam o IP real do cliente nestes cabeçalhos
    cf_ip = request.headers.get("cf-connecting-ip")
    if cf_ip:
        return cf_ip.strip()
    x_real = request.headers.get("x-real-ip")
    if x_real:
        return x_real.strip()
    xff = request.headers.get("x-forwarded-for")
    if xff:
        return xff.split(",")[0].strip()
    return request.client.host if request.client else "unknown"


# ============================================================
# Sessão assinada (cookie HttpOnly)
# ============================================================
def _serializer() -> URLSafeTimedSerializer:
    return URLSafeTimedSerializer(get_session_secret(), salt=SESSION_SALT)


def sign_session(username: str) -> str:
    return _serializer().dumps({"u": username})


def unsign_session(token: str) -> str | None:
    try:
        data = _serializer().loads(token, max_age=SESSION_MAX_AGE)
        u = data.get("u") if isinstance(data, dict) else None
        return u if isinstance(u, str) and u.strip() else None
    except (BadSignature, SignatureExpired):
        return None


# ============================================================
# Repositório PostgreSQL (estritamente só leitura)
# ============================================================
class PostgresReadOnlyRepo:
    def __init__(self) -> None:
        self._pool: ThreadedConnectionPool | None = None

    def _ensure_pool(self) -> ThreadedConnectionPool:
        if self._pool is None:
            self._pool = ThreadedConnectionPool(
                minconn=1,
                maxconn=5,
                host=os.getenv("DB_HOST", "db"),
                port=int(os.getenv("DB_PORT", "5432")),
                dbname=os.getenv("DB_NAME", "pingodoce"),
                user=os.getenv("DB_USER", "geoportal_ro"),
                password=os.getenv("DB_PASSWORD", ""),
                options="-c default_transaction_read_only=on -c statement_timeout=15000",
                connect_timeout=5,
            )
        return self._pool

    @contextmanager
    def _cursor(self) -> Iterator[Any]:
        pool = self._ensure_pool()
        conn = pool.getconn()
        try:
            conn.set_session(readonly=True, autocommit=True)
            with conn.cursor(cursor_factory=RealDictCursor) as cur:
                yield cur
        finally:
            pool.putconn(conn)

    def find_user_by_login(self, login: str) -> dict[str, Any] | None:
        sql = (
            "SELECT id, username, password, role "
            "FROM users "
            "WHERE LOWER(TRIM(username)) = LOWER(TRIM(%s)) "
            "   OR LOWER(TRIM(email)) = LOWER(TRIM(%s)) "
            "LIMIT 1"
        )
        with self._cursor() as cur:
            cur.execute(sql, (login, login))
            row = cur.fetchone()
            return dict(row) if row else None

    def find_user_by_username(self, username: str) -> dict[str, Any] | None:
        sql = (
            "SELECT id, username, role "
            "FROM users "
            "WHERE LOWER(TRIM(username)) = LOWER(TRIM(%s)) "
            "LIMIT 1"
        )
        with self._cursor() as cur:
            cur.execute(sql, (username,))
            row = cur.fetchone()
            return dict(row) if row else None

    def fetch_gps_logs(self, days: int) -> list[dict[str, Any]]:
        sql = (
            "SELECT id, username, action_type, latitude, longitude, accuracy, "
            "to_char(COALESCE(recorded_at, created_at), 'DD/MM/YYYY HH24:MI:SS') AS data_hora, "
            "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD') AS dia_iso, "
            "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD\"T\"HH24:MI:SS') AS ts "
            "FROM shoppers_gps_logs "
            "WHERE COALESCE(recorded_at, created_at) >= now() - (%s * interval '1 day') "
            "ORDER BY COALESCE(recorded_at, created_at) DESC, id DESC "
            f"LIMIT {MAX_LOGS}"
        )
        with self._cursor() as cur:
            cur.execute(sql, (days,))
            return [dict(r) for r in cur.fetchall()]

    def fetch_summary(self, semana: str | None) -> tuple[str | None, list[dict[str, Any]]]:
        with self._cursor() as cur:
            sem = semana
            if not is_valid_semana(sem):
                cur.execute("SELECT MAX(semana) AS sem FROM cabaz_semanal")
                row = cur.fetchone()
                sem = row["sem"] if row else None
            if not sem:
                return None, []
            sql = (
                "SELECT u.username, li.insignia, li.loja, "
                "to_char(r.data_recolha, 'YYYY-MM-DD') AS dia, "
                "COUNT(*) AS artigos, "
                "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) AS promocoes, "
                "to_char(MIN(r.data_recolha), 'HH24:MI') AS primeira, "
                "to_char(MAX(r.data_recolha), 'HH24:MI') AS ultima "
                "FROM cabaz_recolha r "
                "JOIN users u ON u.id = r.user_id "
                "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id "
                "WHERE r.semana = %s "
                "GROUP BY u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') "
                "ORDER BY dia DESC, u.username"
            )
            cur.execute(sql, (sem,))
            return sem, [dict(r) for r in cur.fetchall()]

    def ping(self) -> bool:
        with self._cursor() as cur:
            cur.execute("SELECT 1")
            return True


_repo = PostgresReadOnlyRepo()


def get_repo() -> Any:
    return _repo


# ============================================================
# Aplicação FastAPI
# ============================================================
app = FastAPI(title="PromoScanner Geoportal", docs_url=None, redoc_url=None, openapi_url=None)


@app.middleware("http")
async def add_security_headers(request: Request, call_next: Callable[..., Any]) -> Response:
    response = await call_next(request)
    response.headers.setdefault("Strict-Transport-Security", "max-age=31536000; includeSubDomains")
    response.headers.setdefault("X-Content-Type-Options", "nosniff")
    response.headers.setdefault("X-Frame-Options", "DENY")
    response.headers.setdefault("Referrer-Policy", "strict-origin-when-cross-origin")
    response.headers.setdefault("Permissions-Policy", "geolocation=(), microphone=(), camera=()")
    return response


class LoginPayload(BaseModel):
    login: str
    password: str


def require_admin(request: Request, repo: Any = Depends(get_repo)) -> dict[str, Any]:
    raw_cookie = request.cookies.get(COOKIE_NAME)
    if not raw_cookie:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Não autenticado.")
    username = unsign_session(raw_cookie)
    if not username:
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Sessão expirada.")
    user = repo.find_user_by_username(username)
    if not user or not is_admin_role(user.get("role")):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Sem permissões de administrador.",
        )
    return {"username": user["username"], "role": user["role"]}


@app.get("/", include_in_schema=False)
def index() -> FileResponse:
    return FileResponse(
        STATIC_DIR / "index.html",
        media_type="text/html; charset=utf-8",
        headers={"Cache-Control": "no-store"},
    )


@app.get("/health")
def health(repo: Any = Depends(get_repo)) -> JSONResponse:
    try:
        repo.ping()
        return JSONResponse({"status": "ok"})
    except Exception:
        return JSONResponse({"status": "db_error"}, status_code=503)


@app.post("/api/login")
def login(
    payload: LoginPayload,
    request: Request,
    response: Response,
    repo: Any = Depends(get_repo),
) -> dict[str, str]:
    ip = client_ip(request)
    if rate_limiter.is_blocked(ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas tentativas. Aguarde um minuto.",
        )

    login_str = (payload.login or "").strip()
    if not login_str or not payload.password:
        rate_limiter.record_failure(ip)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Credenciais inválidas.")

    user = repo.find_user_by_login(login_str)
    if not user or not verify_bcrypt_password(payload.password, user.get("password")):
        rate_limiter.record_failure(ip)
        raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Credenciais inválidas.")

    if not is_admin_role(user.get("role")):
        rate_limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Esta conta não tem permissões de administrador.",
        )

    rate_limiter.reset(ip)
    token = sign_session(user["username"])
    response.set_cookie(
        key=COOKIE_NAME,
        value=token,
        max_age=SESSION_MAX_AGE,
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
        path="/",
    )
    return {"username": user["username"], "role": user["role"]}


@app.post("/api/logout")
def logout(response: Response) -> dict[str, bool]:
    response.delete_cookie(
        key=COOKIE_NAME,
        path="/",
        httponly=True,
        secure=COOKIE_SECURE,
        samesite="strict",
    )
    return {"ok": True}


@app.get("/api/me")
def me(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return admin


@app.get("/api/logs")
def logs(
    days: int | None = None,
    admin: dict[str, Any] = Depends(require_admin),
    repo: Any = Depends(get_repo),
) -> list[dict[str, Any]]:
    return repo.fetch_gps_logs(clamp_days(days))


@app.get("/api/summary")
def summary(
    semana: str | None = None,
    admin: dict[str, Any] = Depends(require_admin),
    repo: Any = Depends(get_repo),
) -> dict[str, Any]:
    sem, recolhas = repo.fetch_summary(semana)
    return {"semana": sem, "recolhas": recolhas}

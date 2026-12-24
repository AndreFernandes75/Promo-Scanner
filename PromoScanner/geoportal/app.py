"""
Geoportal GPS — Serviço isolado (só leitura) para monitorização de shoppers.

Corre separado do backend da app móvel (spring_pingodoce):
- Acesso à BD apenas com utilizador de leitura (geoportal_ro) + transação read-only.
- Autenticação própria contra a tabela users (BCrypt), restrita a role Admin.
- Sessão assinada em cookie HttpOnly + Secure + SameSite=Strict (12h).
- Limite de tentativas de login por IP.
"""

from __future__ import annotations

import hashlib
import hmac
import json
import os
import re
import secrets
import smtplib
import time
import urllib.error
import urllib.request
from collections import defaultdict, deque
from contextlib import contextmanager
from datetime import date, timedelta
from email.message import EmailMessage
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
MAX_RANGE_DAYS = 180
MAX_LOGS = 5000
MAX_RANGE_LOGS = 10000
SEMANA_RE = re.compile(r"^\d{6}$")
ISO_DATE_RE = re.compile(r"^\d{4}-\d{2}-\d{2}$")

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
FORGOT_RATE_LIMIT_MAX = int(os.getenv("FORGOT_RATE_LIMIT_MAX", "5"))
FORGOT_RATE_LIMIT_WINDOW = int(os.getenv("FORGOT_RATE_LIMIT_WINDOW", "300"))
RESET_CODE_TTL_SECONDS = int(os.getenv("RESET_CODE_TTL_SECONDS", "600"))
RESET_CODE_SEND_COOLDOWN_SECONDS = int(os.getenv("RESET_CODE_SEND_COOLDOWN_SECONDS", "25"))
RESET_CODE_MAX_ATTEMPTS = int(os.getenv("RESET_CODE_MAX_ATTEMPTS", "5"))
RESET_CODE_RE = re.compile(r"^\d{6}$")
MIN_PASSWORD_LEN = 6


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


def iso_week_date_bounds(semana: str | None) -> tuple[str, str] | None:
    if not is_valid_semana(semana):
        return None
    assert semana is not None
    year = int(semana[:4])
    week = int(semana[4:])
    try:
        d_start = date.fromisocalendar(year, week, 1)
        d_end = date.fromisocalendar(year, week, 7)
        return d_start.isoformat(), d_end.isoformat()
    except ValueError:
        return None


def parse_iso_date_range(start: str | None, end: str | None) -> tuple[str, str] | None:
    """Valida e normaliza um intervalo [start, end] (YYYY-MM-DD, inclusivo),
    trocando caso start > end e limitando a amplitude máxima a MAX_RANGE_DAYS."""
    s_raw = (start or "").strip()
    e_raw = (end or "").strip()
    if not s_raw and not e_raw:
        return None
    if not s_raw:
        s_raw = e_raw
    if not e_raw:
        e_raw = s_raw
    if not (ISO_DATE_RE.match(s_raw) and ISO_DATE_RE.match(e_raw)):
        return None
    try:
        d1 = date.fromisoformat(s_raw)
        d2 = date.fromisoformat(e_raw)
    except ValueError:
        return None
    if d1 > d2:
        d1, d2 = d2, d1
    if (d2 - d1).days > MAX_RANGE_DAYS:
        d1 = d2 - timedelta(days=MAX_RANGE_DAYS)
    return d1.isoformat(), d2.isoformat()


def mask_email(email: str) -> str:
    clean = (email or "").strip()
    if "@" not in clean:
        return "***"
    local, domain = clean.split("@", 1)
    if len(local) <= 2:
        masked_local = local[:1] + "***"
    else:
        masked_local = local[:2] + "***" + local[-1:]
    return f"{masked_local}@{domain}"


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
forgot_rate_limiter = LoginRateLimiter(
    max_attempts=FORGOT_RATE_LIMIT_MAX,
    window_s=FORGOT_RATE_LIMIT_WINDOW,
)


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
            "SELECT id, username, email, password, role "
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

    def fetch_gps_logs(
        self,
        days: int,
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> list[dict[str, Any]]:
        if start_date and end_date:
            sql = (
                "SELECT id, username, action_type, latitude, longitude, accuracy, "
                "to_char(COALESCE(recorded_at, created_at), 'DD/MM/YYYY HH24:MI:SS') AS data_hora, "
                "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD') AS dia_iso, "
                "to_char(COALESCE(recorded_at, created_at), 'YYYY-MM-DD\"T\"HH24:MI:SS') AS ts "
                "FROM shoppers_gps_logs "
                "WHERE COALESCE(recorded_at, created_at) >= %s::date "
                "  AND COALESCE(recorded_at, created_at) < (%s::date + interval '1 day') "
                "ORDER BY COALESCE(recorded_at, created_at) DESC, id DESC "
                f"LIMIT {MAX_RANGE_LOGS}"
            )
            with self._cursor() as cur:
                cur.execute(sql, (start_date, end_date))
                return [dict(r) for r in cur.fetchall()]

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

    def resolve_week_bounds(self, semana: str) -> tuple[str, str] | None:
        if not is_valid_semana(semana):
            return None
        sql = (
            "SELECT to_char(MIN(data_recolha)::date, 'YYYY-MM-DD') AS start_date, "
            "       to_char(MAX(data_recolha)::date, 'YYYY-MM-DD') AS end_date "
            "FROM cabaz_recolha "
            "WHERE semana = %s AND data_recolha IS NOT NULL"
        )
        with self._cursor() as cur:
            cur.execute(sql, (semana,))
            row = cur.fetchone()
            if row and row.get("start_date") and row.get("end_date"):
                s_db, e_db = str(row["start_date"]), str(row["end_date"])
                iso_b = iso_week_date_bounds(semana)
                if iso_b:
                    return min(s_db, iso_b[0]), max(e_db, iso_b[1])
                return s_db, e_db
        return iso_week_date_bounds(semana)

    def fetch_summary(
        self,
        semana: str | None,
        start_date: str | None = None,
        end_date: str | None = None,
    ) -> tuple[str | None, list[dict[str, Any]]]:
        with self._cursor() as cur:
            if is_valid_semana(semana):
                if start_date and end_date:
                    sql_sem_range = (
                        "SELECT r.semana, u.username, li.insignia, li.loja, "
                        "to_char(r.data_recolha, 'YYYY-MM-DD') AS dia, "
                        "COUNT(*) AS artigos, "
                        "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) AS promocoes, "
                        "to_char(MIN(r.data_recolha), 'HH24:MI') AS primeira, "
                        "to_char(MAX(r.data_recolha), 'HH24:MI') AS ultima "
                        "FROM cabaz_recolha r "
                        "JOIN users u ON u.id = r.user_id "
                        "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id "
                        "WHERE r.semana = %s "
                        "  AND r.data_recolha >= %s::date "
                        "  AND r.data_recolha < (%s::date + interval '1 day') "
                        "GROUP BY r.semana, u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') "
                        "ORDER BY dia DESC, u.username"
                    )
                    cur.execute(sql_sem_range, (semana, start_date, end_date))
                    return semana, [dict(r) for r in cur.fetchall()]

                sql = (
                    "SELECT r.semana, u.username, li.insignia, li.loja, "
                    "to_char(r.data_recolha, 'YYYY-MM-DD') AS dia, "
                    "COUNT(*) AS artigos, "
                    "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) AS promocoes, "
                    "to_char(MIN(r.data_recolha), 'HH24:MI') AS primeira, "
                    "to_char(MAX(r.data_recolha), 'HH24:MI') AS ultima "
                    "FROM cabaz_recolha r "
                    "JOIN users u ON u.id = r.user_id "
                    "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id "
                    "WHERE r.semana = %s "
                    "GROUP BY r.semana, u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') "
                    "ORDER BY dia DESC, u.username"
                )
                cur.execute(sql, (semana,))
                return semana, [dict(r) for r in cur.fetchall()]

            if start_date and end_date:
                sql_range = (
                    "SELECT r.semana, u.username, li.insignia, li.loja, "
                    "to_char(r.data_recolha, 'YYYY-MM-DD') AS dia, "
                    "COUNT(*) AS artigos, "
                    "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) AS promocoes, "
                    "to_char(MIN(r.data_recolha), 'HH24:MI') AS primeira, "
                    "to_char(MAX(r.data_recolha), 'HH24:MI') AS ultima "
                    "FROM cabaz_recolha r "
                    "JOIN users u ON u.id = r.user_id "
                    "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id "
                    "WHERE r.data_recolha >= %s::date "
                    "  AND r.data_recolha < (%s::date + interval '1 day') "
                    "GROUP BY r.semana, u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') "
                    "ORDER BY dia DESC, u.username"
                )
                cur.execute(sql_range, (start_date, end_date))
                rows = [dict(r) for r in cur.fetchall()]
                semanas = sorted({str(r["semana"]) for r in rows if r.get("semana")})
                if len(semanas) == 1:
                    sem_label = semanas[0]
                elif len(semanas) > 1:
                    sem_label = f"{semanas[0]}..{semanas[-1]}"
                else:
                    sem_label = None
                return sem_label, rows

            cur.execute("SELECT MAX(semana) AS sem FROM cabaz_semanal")
            row = cur.fetchone()
            sem = row["sem"] if row else None
            if not sem:
                return None, []
            sql_default = (
                "SELECT r.semana, u.username, li.insignia, li.loja, "
                "to_char(r.data_recolha, 'YYYY-MM-DD') AS dia, "
                "COUNT(*) AS artigos, "
                "SUM(CASE WHEN r.tem_promocao THEN 1 ELSE 0 END) AS promocoes, "
                "to_char(MIN(r.data_recolha), 'HH24:MI') AS primeira, "
                "to_char(MAX(r.data_recolha), 'HH24:MI') AS ultima "
                "FROM cabaz_recolha r "
                "JOIN users u ON u.id = r.user_id "
                "LEFT JOIN lojas_insignias li ON li.id = r.loja_insignia_id "
                "WHERE r.semana = %s "
                "GROUP BY r.semana, u.username, li.insignia, li.loja, to_char(r.data_recolha, 'YYYY-MM-DD') "
                "ORDER BY dia DESC, u.username"
            )
            cur.execute(sql_default, (sem,))
            return sem, [dict(r) for r in cur.fetchall()]

    def fetch_weeks(self) -> list[dict[str, Any]]:
        sql = (
            "WITH all_sems AS ("
            "  SELECT DISTINCT semana FROM cabaz_semanal WHERE semana ~ '^\\d{6}$' "
            "  UNION "
            "  SELECT DISTINCT semana FROM cabaz_recolha WHERE semana ~ '^\\d{6}$'"
            ") "
            "SELECT s.semana, "
            "COALESCE(COUNT(r.id), 0) AS artigos, "
            "COALESCE(COUNT(DISTINCT r.user_id), 0) AS shoppers, "
            "to_char(MIN(r.data_recolha)::date, 'YYYY-MM-DD') AS start_date, "
            "to_char(MAX(r.data_recolha)::date, 'YYYY-MM-DD') AS end_date "
            "FROM all_sems s "
            "LEFT JOIN cabaz_recolha r ON r.semana = s.semana AND r.data_recolha IS NOT NULL "
            "GROUP BY s.semana "
            "ORDER BY s.semana DESC "
            "LIMIT 52"
        )
        with self._cursor() as cur:
            cur.execute(sql)
            items = [dict(r) for r in cur.fetchall()]
        for it in items:
            if not it.get("start_date") or not it.get("end_date"):
                iso_b = iso_week_date_bounds(str(it.get("semana") or ""))
                if iso_b:
                    it["start_date"], it["end_date"] = iso_b[0], iso_b[1]
        return items

    def ping(self) -> bool:
        with self._cursor() as cur:
            cur.execute("SELECT 1")
            return True

    def _write_conn(self) -> Any:
        conn = psycopg2.connect(
            host=os.getenv("DB_HOST", "db"),
            port=int(os.getenv("DB_PORT", "5432")),
            dbname=os.getenv("DB_NAME", "pingodoce"),
            user=os.getenv("DB_USER", "geoportal_ro"),
            password=os.getenv("DB_PASSWORD", ""),
            options="-c statement_timeout=10000",
            connect_timeout=5,
        )
        conn.set_session(readonly=False, autocommit=True)
        return conn

    def save_admin_reset_digest(self, username: str, digest: str, ttl_s: int) -> None:
        try:
            conn = self._write_conn()
            try:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT public.geoportal_save_admin_reset_code(%s, %s, %s)",
                        (username, digest, int(ttl_s)),
                    )
            finally:
                conn.close()
        except Exception:
            pass

    def verify_admin_reset_digest(self, username: str, digest: str) -> str | None:
        try:
            conn = self._write_conn()
            try:
                with conn.cursor() as cur:
                    cur.execute(
                        "SELECT public.geoportal_verify_admin_reset_code(%s, %s)",
                        (username, digest),
                    )
                    row = cur.fetchone()
                    return str(row[0]) if row and row[0] else None
            finally:
                conn.close()
        except Exception:
            return None

    def update_admin_password(self, username: str, bcrypt_hash: str) -> bool:
        """Invoca apenas a função SECURITY DEFINER geoportal_update_admin_password
        (restrita a contas Admin), mantendo todas as restantes operações read-only."""
        conn = self._write_conn()
        try:
            with conn.cursor() as cur:
                cur.execute(
                    "SELECT public.geoportal_update_admin_password(%s, %s)",
                    (username, bcrypt_hash),
                )
                row = cur.fetchone()
                return bool(row and row[0])
        finally:
            conn.close()


_repo = PostgresReadOnlyRepo()


def get_repo() -> Any:
    return _repo


class ResetCodeStore:
    """Guarda códigos OTP de 6 dígitos com deduplicação de envio e reutilização do código
    ativo durante a janela de validade (evitando enviar 2 códigos distintos)."""

    def __init__(
        self,
        ttl_s: int = RESET_CODE_TTL_SECONDS,
        max_attempts: int = RESET_CODE_MAX_ATTEMPTS,
        cooldown_s: int = RESET_CODE_SEND_COOLDOWN_SECONDS,
    ) -> None:
        self.ttl_s = ttl_s
        self.max_attempts = max_attempts
        self.cooldown_s = cooldown_s
        self._entries: dict[str, dict[str, Any]] = {}

    def digest_for(self, username: str, code: str) -> str:
        ukey = username.strip().lower()
        key = get_session_secret().encode("utf-8")
        msg = f"{ukey}:{code.strip()}".encode("utf-8")
        return hmac.new(key, msg, hashlib.sha256).hexdigest()

    def issue(self, username: str, now: float | None = None) -> tuple[str, str, bool]:
        """Devolve (code, digest, should_send_email).
        - Se já foi enviado há menos de cooldown_s segundos: não envia 2.º email (should_send=False).
        - Se existe código ainda válido (não expirado): reutiliza exatamente o mesmo código e renova o TTL."""
        now = time.monotonic() if now is None else now
        ukey = username.strip().lower()
        existing = self._entries.get(ukey)
        if existing and now <= existing["expires_at"]:
            if now - existing["last_sent_at"] < self.cooldown_s:
                return existing["code"], existing["digest"], False
            existing["expires_at"] = now + self.ttl_s
            existing["last_sent_at"] = now
            return existing["code"], existing["digest"], True

        code = f"{secrets.randbelow(900000) + 100000:06d}"
        digest = self.digest_for(ukey, code)
        self._entries[ukey] = {
            "code": code,
            "digest": digest,
            "expires_at": now + self.ttl_s,
            "last_sent_at": now,
            "attempts": 0,
        }
        return code, digest, True

    def rollback_send(self, username: str) -> None:
        ukey = username.strip().lower()
        entry = self._entries.get(ukey)
        if entry:
            entry["last_sent_at"] = -1e9

    def verify(self, username: str, code: str, now: float | None = None) -> str:
        """Devolve 'ok', 'expired', 'missing' ou 'invalid'."""
        now = time.monotonic() if now is None else now
        ukey = username.strip().lower()
        entry = self._entries.get(ukey)
        if not entry:
            return "missing"
        if now > entry["expires_at"]:
            self._entries.pop(ukey, None)
            return "expired"
        expected = self.digest_for(ukey, code)
        if hmac.compare_digest(entry["digest"], expected):
            self._entries.pop(ukey, None)
            return "ok"
        entry["attempts"] += 1
        if entry["attempts"] >= self.max_attempts:
            self._entries.pop(ukey, None)
        return "invalid"


reset_code_store = ResetCodeStore()


class RecoveryMailer:
    """Envia o código de 6 dígitos via relay HTTPS assinado (quando a firewall bloqueia SMTP 587)
    ou via SMTP direto caso configurado."""

    def send_reset_code(self, to_email: str, username: str, code: str) -> None:
        subject = "PromoScanner Geoportal — Código de recuperação de palavra-passe"
        body = (
            f"Olá {username},\n\n"
            "Recebemos um pedido para redefinir a palavra-passe da sua conta de administrador "
            "no Geoportal PromoScanner (https://geoportal.levelsourcelda.com).\n\n"
            f"O seu código de recuperação (válido por 10 minutos) é:\n\n"
            f"    {code}\n\n"
            "Se não solicitou esta alteração, pode ignorar este email em segurança.\n"
        )

        relay_url = os.getenv("MAIL_RELAY_URL", "").strip()
        relay_secret = os.getenv("MAIL_RELAY_SECRET", "").strip()
        if relay_url and relay_secret:
            payload_bytes = json.dumps(
                {"to": to_email, "subject": subject, "text": body},
                ensure_ascii=False,
            ).encode("utf-8")
            ts = str(int(time.time()))
            sig = hmac.new(
                relay_secret.encode("utf-8"),
                ts.encode("ascii") + b"." + payload_bytes,
                hashlib.sha256,
            ).hexdigest()
            req = urllib.request.Request(
                relay_url,
                data=payload_bytes,
                headers={
                    "Content-Type": "application/json; charset=utf-8",
                    "X-Relay-Timestamp": ts,
                    "X-Relay-Signature": sig,
                    "User-Agent": "PromoScanner-Geoportal/1.0",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=15) as resp:
                if resp.status >= 400:
                    raise RuntimeError(f"Mail relay HTTP {resp.status}")
            return

        smtp_host = os.getenv("SMTP_HOST", "").strip()
        smtp_port = int(os.getenv("SMTP_PORT", "587"))
        smtp_user = os.getenv("SMTP_USER", "").strip()
        smtp_pass = os.getenv("SMTP_PASSWORD", "").strip()
        if not (smtp_host and smtp_user and smtp_pass):
            raise RuntimeError("Serviço de email não configurado (MAIL_RELAY_URL ou SMTP_HOST).")

        msg = EmailMessage()
        msg["From"] = smtp_user
        msg["To"] = to_email
        msg["Subject"] = subject
        msg.set_content(body)
        with smtplib.SMTP(smtp_host, smtp_port, timeout=12) as server:
            server.ehlo()
            server.starttls()
            server.ehlo()
            server.login(smtp_user, smtp_pass)
            server.send_message(msg)


_mailer = RecoveryMailer()


def get_mailer() -> Any:
    return _mailer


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


class ForgotPasswordPayload(BaseModel):
    login: str


class ResetPasswordPayload(BaseModel):
    login: str
    code: str
    new_password: str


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
        headers={
            "Cache-Control": "no-store, no-cache, must-revalidate, max-age=0",
            "Pragma": "no-cache",
        },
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


def _resolve_admin_with_email(login_raw: str, ip: str, limiter: LoginRateLimiter, repo: Any) -> dict[str, Any]:
    login_str = (login_raw or "").strip()
    if not login_str:
        limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Introduza o seu utilizador ou email de administrador.",
        )
    user = repo.find_user_by_login(login_str)
    if not user or not is_admin_role(user.get("role")):
        limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Não foi encontrada nenhuma conta de administrador com esse utilizador ou email.",
        )
    email = (user.get("email") or "").strip()
    if "@" not in email:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Esta conta não tem um endereço de email válido associado. Contacte o suporte técnico.",
        )
    return user


@app.post("/api/forgot-password")
def forgot_password(
    payload: ForgotPasswordPayload,
    request: Request,
    repo: Any = Depends(get_repo),
    mailer: Any = Depends(get_mailer),
) -> dict[str, Any]:
    ip = client_ip(request)
    if forgot_rate_limiter.is_blocked(ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiados pedidos de recuperação. Aguarde alguns minutos.",
        )

    user = _resolve_admin_with_email(payload.login, ip, forgot_rate_limiter, repo)
    email = user["email"].strip()
    username = user["username"].strip()

    code, digest, should_send = reset_code_store.issue(username)
    if should_send:
        forgot_rate_limiter.record_failure(ip)
        if hasattr(repo, "save_admin_reset_digest"):
            repo.save_admin_reset_digest(username, digest, RESET_CODE_TTL_SECONDS)
        try:
            mailer.send_reset_code(email, username, code)
        except Exception as exc:
            reset_code_store.rollback_send(username)
            # Devolver 500 JSON (nunca 502/503, que o Cloudflare substitui por página HTML própria)
            raise HTTPException(
                status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
                detail="Não foi possível enviar o email de recuperação neste momento. Tente novamente.",
            ) from exc

    masked = mask_email(email)
    return {
        "ok": True,
        "masked_email": masked,
        "message": f"Enviámos um código de 6 dígitos para {masked} (válido por 10 minutos).",
    }


@app.post("/api/reset-password")
def reset_password(
    payload: ResetPasswordPayload,
    request: Request,
    repo: Any = Depends(get_repo),
) -> dict[str, Any]:
    ip = client_ip(request)
    if rate_limiter.is_blocked(ip):
        raise HTTPException(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            detail="Demasiadas tentativas. Aguarde um minuto.",
        )

    code = (payload.code or "").strip()
    if not RESET_CODE_RE.match(code):
        rate_limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Introduza o código de 6 dígitos recebido por email.",
        )

    new_pw = payload.new_password or ""
    if len(new_pw) < MIN_PASSWORD_LEN:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"A nova palavra-passe deve ter pelo menos {MIN_PASSWORD_LEN} caracteres.",
        )

    user = _resolve_admin_with_email(payload.login, ip, rate_limiter, repo)
    username = user["username"].strip()
    verdict = reset_code_store.verify(username, code)
    if verdict == "missing" and hasattr(repo, "verify_admin_reset_digest"):
        db_verdict = repo.verify_admin_reset_digest(
            username, reset_code_store.digest_for(username, code)
        )
        if db_verdict in ("ok", "expired", "invalid"):
            verdict = db_verdict
    if verdict == "expired":
        rate_limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="O código expirou (validade de 10 minutos). Solicite um novo código.",
        )
    if verdict != "ok":
        rate_limiter.record_failure(ip)
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Código de recuperação inválido. Verifique o código recebido por email.",
        )

    bcrypt_hash = bcrypt.hashpw(new_pw.encode("utf-8"), bcrypt.gensalt(rounds=10)).decode("utf-8")
    if not repo.update_admin_password(username, bcrypt_hash):
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Não foi possível guardar a nova palavra-passe.",
        )

    rate_limiter.reset(ip)
    return {
        "ok": True,
        "message": "Palavra-passe atualizada com sucesso. Já pode iniciar sessão.",
    }


@app.get("/api/me")
def me(admin: dict[str, Any] = Depends(require_admin)) -> dict[str, Any]:
    return admin


@app.get("/api/logs")
def logs(
    days: int | None = None,
    semana: str | None = None,
    start: str | None = None,
    end: str | None = None,
    admin: dict[str, Any] = Depends(require_admin),
    repo: Any = Depends(get_repo),
) -> list[dict[str, Any]]:
    parsed = parse_iso_date_range(start, end)
    if parsed:
        return repo.fetch_gps_logs(clamp_days(days), start_date=parsed[0], end_date=parsed[1])
    if is_valid_semana(semana) and hasattr(repo, "resolve_week_bounds"):
        assert semana is not None
        wb = repo.resolve_week_bounds(semana)
        if wb:
            return repo.fetch_gps_logs(clamp_days(days), start_date=wb[0], end_date=wb[1])
    return repo.fetch_gps_logs(clamp_days(days))


@app.get("/api/summary")
def summary(
    semana: str | None = None,
    start: str | None = None,
    end: str | None = None,
    admin: dict[str, Any] = Depends(require_admin),
    repo: Any = Depends(get_repo),
) -> dict[str, Any]:
    parsed = parse_iso_date_range(start, end)
    if is_valid_semana(semana):
        if parsed:
            sem, recolhas = repo.fetch_summary(semana, start_date=parsed[0], end_date=parsed[1])
        else:
            sem, recolhas = repo.fetch_summary(semana)
    elif parsed:
        sem, recolhas = repo.fetch_summary(None, start_date=parsed[0], end_date=parsed[1])
    else:
        sem, recolhas = repo.fetch_summary(semana)
    return {"semana": sem, "recolhas": recolhas}


@app.get("/api/weeks")
def weeks(
    admin: dict[str, Any] = Depends(require_admin),
    repo: Any = Depends(get_repo),
) -> dict[str, Any]:
    return {"weeks": repo.fetch_weeks()}

"""Модуль роботи з реляційною базою даних SQLite для системи AnalytixViz."""
from __future__ import annotations

import hashlib
import hmac
import json
import os
import secrets
import sqlite3
from datetime import datetime, timedelta, timezone
from typing import Any, Optional

DB_PATH = os.environ.get("ANALYTIX_DB_PATH", os.path.join(os.path.dirname(os.path.abspath(__file__)), "analytics_viz.db"))
PBKDF2_ITERATIONS = 600_000
SESSION_TTL_HOURS = 24
VALID_ROLES = ("admin", "analyst", "viewer")


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat()


def get_connection(db_path: Optional[str] = None) -> sqlite3.Connection:
    conn = sqlite3.connect(db_path or DB_PATH, timeout=15.0)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON;")
    conn.execute("PRAGMA journal_mode = WAL;")
    return conn


def hash_password(password: str, salt: Optional[bytes] = None) -> str:
    """Хешування пароля за алгоритмом PBKDF2-HMAC-SHA256 (OWASP)."""
    if salt is None:
        salt = secrets.token_bytes(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt.hex()}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt_hex, dk_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        iterations = int(iter_str)
        salt = bytes.fromhex(salt_hex)
        expected = bytes.fromhex(dk_hex)
    except ValueError:
        return False
    actual = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt, iterations)
    return hmac.compare_digest(actual, expected)


def hash_token(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


SCHEMA_SQL = """
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    username TEXT NOT NULL UNIQUE,
    email TEXT NOT NULL UNIQUE,
    password_hash TEXT NOT NULL,
    role TEXT NOT NULL CHECK (role IN ('admin', 'analyst', 'viewer')) DEFAULT 'viewer',
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS sessions (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    token_hash TEXT NOT NULL UNIQUE,
    user_id INTEGER NOT NULL,
    created_at TEXT NOT NULL,
    expires_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS datasets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    owner_id INTEGER NOT NULL,
    name TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    source_type TEXT NOT NULL CHECK (source_type IN ('csv', 'json', 'seed')) DEFAULT 'csv',
    columns_json TEXT NOT NULL,
    row_count INTEGER NOT NULL DEFAULT 0,
    is_public INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    FOREIGN KEY (owner_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS data_records (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id INTEGER NOT NULL,
    row_index INTEGER NOT NULL,
    payload_json TEXT NOT NULL,
    FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS saved_charts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    dataset_id INTEGER NOT NULL,
    user_id INTEGER NOT NULL,
    title TEXT NOT NULL,
    chart_type TEXT NOT NULL CHECK (
        chart_type IN ('bar', 'line', 'pie', 'scatter', 'histogram', 'heatmap')
    ),
    x_field TEXT,
    y_field TEXT,
    group_field TEXT,
    aggregation TEXT NOT NULL DEFAULT 'sum' CHECK (
        aggregation IN ('sum', 'avg', 'count', 'min', 'max', 'median', 'none')
    ),
    config_json TEXT NOT NULL DEFAULT '{}',
    created_at TEXT NOT NULL,
    FOREIGN KEY (dataset_id) REFERENCES datasets (id) ON DELETE CASCADE,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    user_id INTEGER,
    action TEXT NOT NULL,
    entity_type TEXT NOT NULL,
    entity_id INTEGER,
    details TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    FOREIGN KEY (user_id) REFERENCES users (id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_data_records_dataset_row ON data_records (dataset_id, row_index);
CREATE INDEX IF NOT EXISTS idx_saved_charts_dataset ON saved_charts (dataset_id);
CREATE INDEX IF NOT EXISTS idx_sessions_token ON sessions (token_hash);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at DESC);
"""


def init_db(db_path: Optional[str] = None) -> None:
    with get_connection(db_path) as conn:
        conn.executescript(SCHEMA_SQL)
        conn.commit()


def log_action(
    conn: sqlite3.Connection,
    user_id: Optional[int],
    action: str,
    entity_type: str,
    entity_id: Optional[int] = None,
    details: str = "",
) -> None:
    conn.execute(
        """INSERT INTO audit_logs (user_id, action, entity_type, entity_id, details, created_at)
           VALUES (?, ?, ?, ?, ?, ?)""",
        (user_id, action, entity_type, entity_id, details, utc_now_iso()),
    )


def create_user(
    conn: sqlite3.Connection,
    username: str,
    email: str,
    password: str,
    role: str = "viewer",
) -> int:
    if role not in VALID_ROLES:
        raise ValueError(f"Некоректна роль: {role}")
    pw_hash = hash_password(password)
    cur = conn.execute(
        """INSERT INTO users (username, email, password_hash, role, created_at)
           VALUES (?, ?, ?, ?, ?)""",
        (username.strip(), email.strip().lower(), pw_hash, role, utc_now_iso()),
    )
    user_id = int(cur.lastrowid)
    log_action(conn, user_id, "CREATE_USER", "user", user_id, f"Реєстрація користувача {username} (роль: {role})")
    return user_id


def create_session(conn: sqlite3.Connection, user_id: int) -> tuple[str, str]:
    raw_token = secrets.token_urlsafe(32)
    t_hash = hash_token(raw_token)
    now = datetime.now(timezone.utc)
    expires = now + timedelta(hours=SESSION_TTL_HOURS)
    conn.execute(
        """INSERT INTO sessions (token_hash, user_id, created_at, expires_at)
           VALUES (?, ?, ?, ?)""",
        (t_hash, user_id, now.replace(microsecond=0).isoformat(), expires.replace(microsecond=0).isoformat()),
    )
    return raw_token, expires.replace(microsecond=0).isoformat()


def get_user_by_token(conn: sqlite3.Connection, raw_token: str) -> Optional[dict[str, Any]]:
    if not raw_token:
        return None
    t_hash = hash_token(raw_token)
    row = conn.execute(
        """SELECT u.id, u.username, u.email, u.role, s.expires_at
           FROM sessions s
           JOIN users u ON u.id = s.user_id
           WHERE s.token_hash = ?""",
        (t_hash,),
    ).fetchone()
    if not row:
        return None
    if row["expires_at"] < utc_now_iso():
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (t_hash,))
        return None
    return {
        "id": row["id"],
        "username": row["username"],
        "email": row["email"],
        "role": row["role"],
        "expires_at": row["expires_at"],
    }


def delete_session(conn: sqlite3.Connection, raw_token: str) -> None:
    if raw_token:
        conn.execute("DELETE FROM sessions WHERE token_hash = ?", (hash_token(raw_token),))


def insert_dataset(
    conn: sqlite3.Connection,
    owner_id: int,
    name: str,
    description: str,
    source_type: str,
    columns: list[dict[str, Any]],
    rows: list[dict[str, Any]],
    is_public: int = 1,
) -> int:
    now = utc_now_iso()
    cur = conn.execute(
        """INSERT INTO datasets (owner_id, name, description, source_type, columns_json, row_count, is_public, created_at, updated_at)
           VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
        (owner_id, name.strip(), description.strip(), source_type, json.dumps(columns, ensure_ascii=False), len(rows), is_public, now, now),
    )
    dataset_id = int(cur.lastrowid)
    conn.executemany(
        """INSERT INTO data_records (dataset_id, row_index, payload_json)
           VALUES (?, ?, ?)""",
        [(dataset_id, idx, json.dumps(r, ensure_ascii=False)) for idx, r in enumerate(rows)],
    )
    vis = "публічний" if is_public else "приватний"
    log_action(
        conn,
        owner_id,
        "CREATE_DATASET",
        "dataset",
        dataset_id,
        f"Додано {vis} набір «{name}» ({len(rows)} записів, {len(columns)} полів)",
    )
    return dataset_id


def load_dataset_records(conn: sqlite3.Connection, dataset_id: int) -> list[dict[str, Any]]:
    rows = conn.execute(
        "SELECT payload_json FROM data_records WHERE dataset_id = ? ORDER BY row_index ASC",
        (dataset_id,),
    ).fetchall()
    return [json.loads(r["payload_json"]) for r in rows]


def get_dataset_meta(conn: sqlite3.Connection, dataset_id: int) -> Optional[dict[str, Any]]:
    row = conn.execute(
        """SELECT d.id, d.owner_id, u.username AS owner_name, d.name, d.description,
                  d.source_type, d.columns_json, d.row_count, d.is_public, d.created_at, d.updated_at
           FROM datasets d
           JOIN users u ON u.id = d.owner_id
           WHERE d.id = ?""",
        (dataset_id,),
    ).fetchone()
    if not row:
        return None
    d = dict(row)
    d["columns"] = json.loads(d.pop("columns_json"))
    d["is_public"] = bool(d["is_public"])
    return d

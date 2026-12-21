"""Веб-сервер та REST API інформаційної системи AnalytixViz v2.0 (стандартна бібліотека Python 3)."""
from __future__ import annotations

import base64
import csv
import io
import json
import mimetypes
import os
import re
import sqlite3
import sys
import traceback
from http import cookies
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from typing import Any, Optional
from urllib.parse import parse_qs, unquote, urlparse

from analytics import (
    analyze_chart,
    apply_filters,
    compute_dataset_statistics,
    detect_schema,
    parse_csv_bytes,
    parse_json_bytes,
    to_float,
)
from db import (
    DB_PATH,
    VALID_ROLES,
    create_session,
    create_user,
    delete_session,
    get_connection,
    get_dataset_meta,
    get_user_by_token,
    hash_password,
    hash_token,
    insert_dataset,
    load_dataset_records,
    log_action,
    utc_now_iso,
    verify_password,
)
from seed_data import seed_database

STATIC_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "static")
MAX_BODY_BYTES = 15 * 1024 * 1024  # 15 МБ


class ApiError(Exception):
    def __init__(self, status: int, message: str):
        super().__init__(message)
        self.status = status
        self.message = message


def parse_json_body(handler: BaseHTTPRequestHandler) -> dict[str, Any]:
    length = int(handler.headers.get("Content-Length", "0") or "0")
    if length > MAX_BODY_BYTES:
        raise ApiError(413, "Розмір запиту перевищує дозволені 15 МБ.")
    if length == 0:
        return {}
    raw = handler.rfile.read(length)
    try:
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ApiError(400, "Очікується JSON-об'єкт у тілі запиту.")
        return data
    except json.JSONDecodeError as exc:
        raise ApiError(400, f"Некоректний формат JSON: {exc.msg}")


def extract_token(handler: BaseHTTPRequestHandler) -> str:
    auth_header = handler.headers.get("Authorization", "")
    if auth_header.startswith("Bearer "):
        return auth_header[7:].strip()
    cookie_header = handler.headers.get("Cookie", "")
    if cookie_header:
        jar = cookies.SimpleCookie()
        try:
            jar.load(cookie_header)
            if "session_token" in jar:
                return jar["session_token"].value
        except cookies.CookieError:
            pass
    return ""


def parse_range_filters(qs: dict[str, list[str]]) -> dict[str, dict[str, Optional[float]]]:
    ranges: dict[str, dict[str, Optional[float]]] = {}
    for k, vals in qs.items():
        if not vals or vals[0] == "":
            continue
        if k.startswith("min_"):
            field = k[4:]
            ranges.setdefault(field, {})["min"] = to_float(vals[0])
        elif k.startswith("max_"):
            field = k[4:]
            ranges.setdefault(field, {})["max"] = to_float(vals[0])
    return ranges


def parse_eq_filters(qs: dict[str, list[str]]) -> dict[str, str]:
    raw_json = qs.get("filters", [""])[0]
    if not raw_json:
        return {}
    try:
        parsed = json.loads(raw_json)
        if isinstance(parsed, dict):
            return {str(k): str(v) for k, v in parsed.items() if v not in (None, "")}
    except json.JSONDecodeError:
        pass
    return {}


def safe_int(raw: str, default: int) -> int:
    try:
        return int(raw)
    except (TypeError, ValueError):
        return default


class AnalytixHandler(BaseHTTPRequestHandler):
    server_version = "AnalytixViz/2.0"

    def log_message(self, format: str, *args: Any) -> None:
        if os.environ.get("ANALYTIX_QUIET") == "1":
            return
        sys.stderr.write("[%s] %s\n" % (self.log_date_time_string(), format % args))

    def send_json(self, status: int, payload: Any, set_cookie: Optional[str] = None) -> None:
        body = json.dumps(payload, ensure_ascii=False).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Referrer-Policy", "same-origin")
        self.send_header("Cache-Control", "no-store")
        if set_cookie:
            self.send_header("Set-Cookie", set_cookie)
        self.end_headers()
        self.wfile.write(body)

    def send_csv(self, filename: str, headers: list[str], rows: list[dict[str, Any]]) -> None:
        buf = io.StringIO()
        writer = csv.DictWriter(buf, fieldnames=headers, extrasaction="ignore")
        writer.writeheader()
        for r in rows:
            writer.writerow(r)
        body = ("\ufeff" + buf.getvalue()).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "text/csv; charset=utf-8")
        self.send_header("Content-Disposition", f'attachment; filename="{filename}"')
        self.send_header("Content-Length", str(len(body)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.end_headers()
        self.wfile.write(body)

    def serve_static(self, rel_path: str) -> None:
        if rel_path in ("", "/"):
            rel_path = "index.html"
        rel_path = rel_path.lstrip("/")
        static_root = os.path.realpath(STATIC_DIR)
        full_path = os.path.realpath(os.path.join(static_root, rel_path))
        if not full_path.startswith(static_root + os.sep) and full_path != os.path.join(static_root, "index.html"):
            raise ApiError(403, "Доступ заборонено.")
        if not os.path.isfile(full_path):
            # Якщо запитано конкретний ресурс із розширенням (.js, .jsx, .css, .png), віддаємо 404 замість HTML
            _, ext = os.path.splitext(rel_path)
            if ext and ext.lower() not in (".html",):
                raise ApiError(404, f"Статичний файл не знайдено: /{rel_path}")
            full_path = os.path.join(static_root, "index.html")
        ctype, _ = mimetypes.guess_type(full_path)
        if full_path.endswith(".js"):
            ctype = "application/javascript; charset=utf-8"
        elif full_path.endswith(".jsx"):
            ctype = "text/plain; charset=utf-8"
        elif full_path.endswith(".css"):
            ctype = "text/css; charset=utf-8"
        elif full_path.endswith(".html"):
            ctype = "text/html; charset=utf-8"
        elif full_path.endswith(".svg"):
            ctype = "image/svg+xml"
        elif full_path.endswith(".json"):
            ctype = "application/json; charset=utf-8"
        with open(full_path, "rb") as f:
            data = f.read()
        self.send_response(200)
        self.send_header("Content-Type", ctype or "application/octet-stream")
        self.send_header("Content-Length", str(len(data)))
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Cache-Control", "no-cache")
        self.end_headers()
        self.wfile.write(data)

    def current_user(self, conn: sqlite3.Connection) -> Optional[dict[str, Any]]:
        return get_user_by_token(conn, extract_token(self))

    def require_user(self, conn: sqlite3.Connection) -> dict[str, Any]:
        user = self.current_user(conn)
        if not user:
            raise ApiError(401, "Потрібна авторизація для виконання цієї дії.")
        return user

    def require_roles(self, conn: sqlite3.Connection, allowed: tuple[str, ...], message: str) -> dict[str, Any]:
        user = self.require_user(conn)
        if user["role"] not in allowed:
            raise ApiError(403, message)
        return user

    def check_dataset_read(self, meta: Optional[dict[str, Any]], user: Optional[dict[str, Any]]) -> dict[str, Any]:
        if not meta:
            raise ApiError(404, "Набір даних не знайдено.")
        if not meta["is_public"] and (not user or (user["id"] != meta["owner_id"] and user["role"] != "admin")):
            raise ApiError(403, "Немає доступу до приватного набору даних.")
        return meta

    def dispatch(self, method: str) -> None:
        parsed = urlparse(self.path)
        path = unquote(parsed.path)
        qs = parse_qs(parsed.query, keep_blank_values=False)

        if not path.startswith("/api/"):
            if method == "GET":
                self.serve_static(path)
                return
            raise ApiError(405, "Метод не підтримується.")

        with get_connection(self.server.db_path) as conn:
            # --- Здоров'я системи ---
            if path == "/api/health" and method == "GET":
                self.send_json(200, {"status": "ok", "service": "AnalytixViz", "version": "2.0", "timestamp": utc_now_iso()})
                return

            # --- Автентифікація ---
            if path == "/api/auth/me" and method == "GET":
                user = self.current_user(conn)
                self.send_json(200, {"user": user})
                return

            if path == "/api/auth/register" and method == "POST":
                body = parse_json_body(self)
                username = str(body.get("username", "")).strip()
                email = str(body.get("email", "")).strip().lower()
                password = str(body.get("password", ""))
                if len(username) < 3 or len(username) > 40:
                    raise ApiError(400, "Ім'я користувача має містити від 3 до 40 символів.")
                if not re.match(r"^[^@\s]+@[^@\s]+\.[^@\s]+$", email):
                    raise ApiError(400, "Некоректна адреса електронної пошти.")
                if len(password) < 6:
                    raise ApiError(400, "Пароль має містити щонайменше 6 символів.")
                # Принцип найменших привілеїв: нові акаунти отримують роль viewer
                default_role = "viewer"
                try:
                    user_id = create_user(conn, username, email, password, role=default_role)
                    token, expires_at = create_session(conn, user_id)
                    conn.commit()
                except sqlite3.IntegrityError:
                    raise ApiError(409, "Користувач із таким логіном або email вже існує.")
                cookie = f"session_token={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400"
                self.send_json(
                    201,
                    {
                        "user": {"id": user_id, "username": username, "email": email, "role": default_role},
                        "token": token,
                        "expires_at": expires_at,
                    },
                    set_cookie=cookie,
                )
                return

            if path == "/api/auth/login" and method == "POST":
                body = parse_json_body(self)
                login = str(body.get("username", "")).strip()
                password = str(body.get("password", ""))
                row = conn.execute(
                    "SELECT id, username, email, password_hash, role FROM users WHERE username = ? OR email = ?",
                    (login, login.lower()),
                ).fetchone()
                if not row or not verify_password(password, row["password_hash"]):
                    raise ApiError(401, "Невірний логін або пароль.")
                token, expires_at = create_session(conn, row["id"])
                log_action(conn, row["id"], "LOGIN", "user", row["id"], "Успішний вхід до системи")
                conn.commit()
                cookie = f"session_token={token}; Path=/; HttpOnly; SameSite=Lax; Max-Age=86400"
                self.send_json(
                    200,
                    {
                        "user": {"id": row["id"], "username": row["username"], "email": row["email"], "role": row["role"]},
                        "token": token,
                        "expires_at": expires_at,
                    },
                    set_cookie=cookie,
                )
                return

            if path == "/api/auth/logout" and method == "POST":
                tok = extract_token(self)
                user = self.current_user(conn)
                if tok:
                    delete_session(conn, tok)
                if user:
                    log_action(conn, user["id"], "LOGOUT", "user", user["id"], "Вихід із системи")
                conn.commit()
                cookie = "session_token=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0"
                self.send_json(200, {"ok": True}, set_cookie=cookie)
                return

            if path == "/api/auth/change-password" and method == "POST":
                user = self.require_user(conn)
                body = parse_json_body(self)
                current_password = str(body.get("current_password") or "")
                new_password = str(body.get("new_password") or "")
                if not current_password:
                    raise ApiError(400, "Введіть поточний пароль.")
                if len(new_password) < 6:
                    raise ApiError(400, "Новий пароль має містити щонайменше 6 символів.")
                if len(new_password) > 128:
                    raise ApiError(400, "Новий пароль занадто довгий (максимум 128 символів).")
                row = conn.execute(
                    "SELECT password_hash FROM users WHERE id = ?",
                    (user["id"],),
                ).fetchone()
                if not row or not verify_password(current_password, row["password_hash"]):
                    raise ApiError(400, "Поточний пароль вказано невірно.")
                if current_password == new_password:
                    raise ApiError(400, "Новий пароль має відрізнятися від поточного.")
                new_hash = hash_password(new_password)
                conn.execute(
                    "UPDATE users SET password_hash = ? WHERE id = ?",
                    (new_hash, user["id"]),
                )
                # Інвалідуємо інші активні сесії, поточну лишаємо живою
                current_token = extract_token(self)
                if current_token:
                    conn.execute(
                        "DELETE FROM sessions WHERE user_id = ? AND token_hash != ?",
                        (user["id"], hash_token(current_token)),
                    )
                log_action(conn, user["id"], "CHANGE_PASSWORD", "user", user["id"], "Користувач змінив власний пароль")
                conn.commit()
                self.send_json(200, {"ok": True})
                return

            if path == "/api/auth/subscription" and method == "POST":
                user = self.require_user(conn)
                body = parse_json_body(self)
                action = str(body.get("action") or "").strip().lower()
                if action not in ("activate", "cancel"):
                    raise ApiError(400, "Некоректна дія. Дозволено: activate або cancel.")
                if user["role"] == "admin":
                    raise ApiError(400, "Адміністратор має постійний рівень доступу і не потребує підписки.")
                if action == "activate":
                    new_role = "analyst"
                    audit_action = "ACTIVATE_SUBSCRIPTION"
                    details = f"Активація демо-підписки Analyst (100% OFF): {user['role']} → analyst"
                else:
                    new_role = "viewer"
                    audit_action = "CANCEL_SUBSCRIPTION"
                    details = f"Скасування демо-підписки Analyst: {user['role']} → viewer"
                if user["role"] != new_role:
                    conn.execute("UPDATE users SET role = ? WHERE id = ?", (new_role, user["id"]))
                    log_action(conn, user["id"], audit_action, "user", user["id"], details)
                    conn.commit()
                updated_user = dict(user)
                updated_user["role"] = new_role
                self.send_json(200, {"ok": True, "user": updated_user, "plan": new_role})
                return

            # --- Керування користувачами (лише admin) ---
            if path == "/api/users" and method == "GET":
                self.require_roles(conn, ("admin",), "Перегляд списку користувачів дозволений лише адміністратору.")
                rows = conn.execute(
                    """SELECT u.id, u.username, u.email, u.role, u.created_at,
                              (SELECT COUNT(*) FROM datasets d WHERE d.owner_id = u.id) AS datasets_count,
                              (SELECT COUNT(*) FROM saved_charts sc WHERE sc.user_id = u.id) AS charts_count
                       FROM users u
                       ORDER BY u.id ASC"""
                ).fetchall()
                self.send_json(200, {"users": [dict(r) for r in rows]})
                return

            m = re.match(r"^/api/users/(\d+)/role$", path)
            if m and method == "PATCH":
                admin = self.require_roles(conn, ("admin",), "Змінювати ролі може лише адміністратор.")
                target_id = int(m.group(1))
                body = parse_json_body(self)
                new_role = str(body.get("role", "")).strip().lower()
                if new_role not in VALID_ROLES:
                    raise ApiError(400, f"Некоректна роль. Дозволено: {', '.join(VALID_ROLES)}.")
                target = conn.execute("SELECT id, username, role FROM users WHERE id = ?", (target_id,)).fetchone()
                if not target:
                    raise ApiError(404, "Користувача не знайдено.")
                if target_id == admin["id"] and new_role != "admin":
                    raise ApiError(400, "Неможливо зняти права адміністратора з власного облікового запису.")
                conn.execute("UPDATE users SET role = ? WHERE id = ?", (new_role, target_id))
                log_action(
                    conn,
                    admin["id"],
                    "UPDATE_USER_ROLE",
                    "user",
                    target_id,
                    f"Зміна ролі {target['username']}: {target['role']} → {new_role}",
                )
                conn.commit()
                self.send_json(200, {"ok": True, "id": target_id, "username": target["username"], "role": new_role})
                return

            m = re.match(r"^/api/users/(\d+)$", path)
            if m and method == "DELETE":
                admin = self.require_roles(conn, ("admin",), "Видаляти користувачів може лише адміністратор.")
                target_id = int(m.group(1))
                if target_id == admin["id"]:
                    raise ApiError(400, "Неможливо видалити власний обліковий запис.")
                target = conn.execute("SELECT id, username, role FROM users WHERE id = ?", (target_id,)).fetchone()
                if not target:
                    raise ApiError(404, "Користувача не знайдено.")
                conn.execute("DELETE FROM users WHERE id = ?", (target_id,))
                log_action(conn, admin["id"], "DELETE_USER", "user", target_id, f"Видалено користувача {target['username']}")
                conn.commit()
                self.send_json(200, {"ok": True})
                return

            # --- Набори даних ---
            if path == "/api/datasets" and method == "GET":
                user = self.current_user(conn)
                if user and user["role"] == "admin":
                    rows = conn.execute(
                        """SELECT d.id, d.owner_id, u.username AS owner_name, d.name, d.description,
                                  d.source_type, d.columns_json, d.row_count, d.is_public, d.created_at, d.updated_at
                           FROM datasets d JOIN users u ON u.id = d.owner_id
                           ORDER BY d.id ASC"""
                    ).fetchall()
                elif user:
                    rows = conn.execute(
                        """SELECT d.id, d.owner_id, u.username AS owner_name, d.name, d.description,
                                  d.source_type, d.columns_json, d.row_count, d.is_public, d.created_at, d.updated_at
                           FROM datasets d JOIN users u ON u.id = d.owner_id
                           WHERE d.is_public = 1 OR d.owner_id = ?
                           ORDER BY d.id ASC""",
                        (user["id"],),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT d.id, d.owner_id, u.username AS owner_name, d.name, d.description,
                                  d.source_type, d.columns_json, d.row_count, d.is_public, d.created_at, d.updated_at
                           FROM datasets d JOIN users u ON u.id = d.owner_id
                           WHERE d.is_public = 1
                           ORDER BY d.id ASC"""
                    ).fetchall()
                datasets = []
                for r in rows:
                    d = dict(r)
                    d["columns"] = json.loads(d.pop("columns_json"))
                    d["is_public"] = bool(d["is_public"])
                    datasets.append(d)
                self.send_json(200, {"datasets": datasets})
                return

            if path == "/api/datasets" and method == "POST":
                user = self.require_roles(
                    conn,
                    ("admin", "analyst"),
                    "Імпорт наборів даних заборонено для ролі viewer (403 Forbidden).",
                )
                body = parse_json_body(self)
                name = str(body.get("name", "")).strip()
                description = str(body.get("description", "")).strip()
                source_type = str(body.get("source_type", "csv")).lower()
                is_public = 1 if body.get("is_public", True) else 0
                raw_content = body.get("content", "")
                if not name:
                    raise ApiError(400, "Вкажіть назву набору даних.")
                if source_type not in ("csv", "json"):
                    raise ApiError(400, "Підтримуються лише формати csv та json.")
                if not isinstance(raw_content, str) or not raw_content.strip():
                    raise ApiError(400, "Файл або вміст даних порожній.")
                raw_bytes = base64.b64decode(raw_content) if body.get("is_base64") else raw_content.encode("utf-8")
                try:
                    headers, rows = parse_csv_bytes(raw_bytes) if source_type == "csv" else parse_json_bytes(raw_bytes)
                except Exception as exc:
                    raise ApiError(400, f"Помилка розбору даних: {exc}")
                if len(rows) > 25_000:
                    raise ApiError(400, "Максимальна кількість рядків для завантаження — 25 000.")
                schema = detect_schema(headers, rows)
                ds_id = insert_dataset(conn, user["id"], name, description, source_type, schema, rows, is_public=is_public)
                conn.commit()
                self.send_json(201, {"dataset": get_dataset_meta(conn, ds_id)})
                return

            m = re.match(r"^/api/datasets/(\d+)$", path)
            if m:
                ds_id = int(m.group(1))
                if method == "GET":
                    user = self.current_user(conn)
                    meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                    self.send_json(200, {"dataset": meta})
                    return
                if method == "PATCH":
                    user = self.require_roles(
                        conn,
                        ("admin", "analyst"),
                        "Редагування наборів даних заборонено для ролі viewer.",
                    )
                    meta = get_dataset_meta(conn, ds_id)
                    if not meta:
                        raise ApiError(404, "Набір даних не знайдено.")
                    if user["id"] != meta["owner_id"] and user["role"] != "admin":
                        raise ApiError(403, "Редагувати набір може лише власник або адміністратор.")
                    body = parse_json_body(self)
                    new_name = str(body.get("name", meta["name"])).strip() or meta["name"]
                    new_desc = str(body.get("description", meta["description"])).strip()
                    new_pub = 1 if bool(body.get("is_public", meta["is_public"])) else 0
                    conn.execute(
                        "UPDATE datasets SET name = ?, description = ?, is_public = ?, updated_at = ? WHERE id = ?",
                        (new_name, new_desc, new_pub, utc_now_iso(), ds_id),
                    )
                    log_action(
                        conn,
                        user["id"],
                        "UPDATE_DATASET",
                        "dataset",
                        ds_id,
                        f"Оновлено «{new_name}» (публічний={bool(new_pub)})",
                    )
                    conn.commit()
                    self.send_json(200, {"dataset": get_dataset_meta(conn, ds_id)})
                    return
                if method == "DELETE":
                    user = self.require_roles(
                        conn,
                        ("admin", "analyst"),
                        "Видалення наборів даних заборонено для ролі viewer.",
                    )
                    meta = get_dataset_meta(conn, ds_id)
                    if not meta:
                        raise ApiError(404, "Набір даних не знайдено.")
                    if user["id"] != meta["owner_id"] and user["role"] != "admin":
                        raise ApiError(403, "Видаляти набір може лише власник або адміністратор.")
                    conn.execute("DELETE FROM datasets WHERE id = ?", (ds_id,))
                    log_action(conn, user["id"], "DELETE_DATASET", "dataset", ds_id, f"Видалено «{meta['name']}»")
                    conn.commit()
                    self.send_json(200, {"ok": True})
                    return

            # --- Записи (пагінація, сортування, фільтрація) ---
            m = re.match(r"^/api/datasets/(\d+)/records$", path)
            if m and method == "GET":
                ds_id = int(m.group(1))
                user = self.current_user(conn)
                meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                rows = load_dataset_records(conn, ds_id)
                filtered = apply_filters(
                    rows,
                    search=qs.get("search", [""])[0],
                    eq_filters=parse_eq_filters(qs),
                    range_filters=parse_range_filters(qs),
                )
                sort_by = qs.get("sort_by", [""])[0]
                sort_dir = qs.get("sort_dir", ["asc"])[0].lower() == "desc"
                if sort_by and any(c["name"] == sort_by for c in meta["columns"]):
                    col_type = next(c["type"] for c in meta["columns"] if c["name"] == sort_by)
                    if col_type == "numeric":
                        filtered.sort(key=lambda r: (to_float(r.get(sort_by)) is None, to_float(r.get(sort_by)) or 0.0), reverse=sort_dir)
                    else:
                        filtered.sort(key=lambda r: str(r.get(sort_by, "")).lower(), reverse=sort_dir)
                page = max(1, safe_int(qs.get("page", ["1"])[0], 1))
                page_size = max(5, min(200, safe_int(qs.get("page_size", ["25"])[0], 25)))
                total = len(filtered)
                start = (page - 1) * page_size
                self.send_json(
                    200,
                    {
                        "columns": meta["columns"],
                        "records": filtered[start : start + page_size],
                        "total": total,
                        "page": page,
                        "page_size": page_size,
                        "total_pages": max(1, (total + page_size - 1) // page_size),
                    },
                )
                return

            # --- Унікальні значення поля для фільтрів ---
            m = re.match(r"^/api/datasets/(\d+)/distinct$", path)
            if m and method == "GET":
                ds_id = int(m.group(1))
                user = self.current_user(conn)
                meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                rows = load_dataset_records(conn, ds_id)
                result: dict[str, list[str]] = {}
                for c in meta["columns"]:
                    if c["type"] in ("categorical", "date") and c["unique_count"] <= 60:
                        vals = sorted({str(r.get(c["name"], "")) for r in rows if r.get(c["name"]) not in (None, "")})
                        result[c["name"]] = vals
                self.send_json(200, {"values": result})
                return

            # --- Статистика та кореляція ---
            m = re.match(r"^/api/datasets/(\d+)/stats$", path)
            if m and method == "GET":
                ds_id = int(m.group(1))
                user = self.current_user(conn)
                meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                rows = load_dataset_records(conn, ds_id)
                filtered = apply_filters(
                    rows,
                    search=qs.get("search", [""])[0],
                    eq_filters=parse_eq_filters(qs),
                    range_filters=parse_range_filters(qs),
                )
                stats = compute_dataset_statistics(meta["columns"], filtered)
                stats["dataset_name"] = meta["name"]
                stats["dataset_id"] = ds_id
                stats["owner_name"] = meta["owner_name"]
                stats["description"] = meta["description"]
                stats["is_public"] = meta["is_public"]
                stats["total_unfiltered_rows"] = meta["row_count"]
                self.send_json(200, stats)
                return

            # --- Аналітика та дані для графіків ---
            m = re.match(r"^/api/datasets/(\d+)/analyze$", path)
            if m and method == "GET":
                ds_id = int(m.group(1))
                user = self.current_user(conn)
                meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                rows = load_dataset_records(conn, ds_id)
                filtered = apply_filters(
                    rows,
                    search=qs.get("search", [""])[0],
                    eq_filters=parse_eq_filters(qs),
                    range_filters=parse_range_filters(qs),
                )
                chart_type = qs.get("chart_type", ["bar"])[0]
                if chart_type not in ("bar", "line", "pie", "scatter", "histogram", "heatmap"):
                    raise ApiError(400, f"Невідомий тип діаграми: {chart_type}")
                agg = qs.get("agg", ["sum"])[0]
                if agg not in ("sum", "avg", "count", "min", "max", "median", "none"):
                    raise ApiError(400, f"Невідома функція агрегації: {agg}")
                ma_window = safe_int(qs.get("ma_window", ["3"])[0], 3)
                bins_str = qs.get("bins", [""])[0]
                bins = int(bins_str) if bins_str.isdigit() else None
                limit = safe_int(qs.get("limit", ["20"])[0], 20)
                try:
                    chart_data = analyze_chart(
                        filtered,
                        meta["columns"],
                        chart_type=chart_type,
                        x_field=qs.get("x", [""])[0] or None,
                        y_field=qs.get("y", [""])[0] or None,
                        group_field=qs.get("group", [""])[0] or None,
                        aggregation=agg,
                        ma_window=ma_window,
                        bins=bins,
                        limit=limit,
                    )
                except ValueError as exc:
                    raise ApiError(400, str(exc))
                chart_data["total_rows_after_filter"] = len(filtered)
                self.send_json(200, chart_data)
                return

            # --- Експорт CSV / JSON (лише analyst та admin) ---
            m = re.match(r"^/api/datasets/(\d+)/export$", path)
            if m and method == "GET":
                user = self.require_roles(
                    conn,
                    ("admin", "analyst"),
                    "Експорт сирих даних доступний лише аналітикам та адміністратору.",
                )
                ds_id = int(m.group(1))
                meta = self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                rows = load_dataset_records(conn, ds_id)
                filtered = apply_filters(
                    rows,
                    search=qs.get("search", [""])[0],
                    eq_filters=parse_eq_filters(qs),
                    range_filters=parse_range_filters(qs),
                )
                fmt = qs.get("format", ["csv"])[0].lower()
                log_action(conn, user["id"], "EXPORT_DATA", "dataset", ds_id, f"Експорт {fmt} ({len(filtered)} рядків)")
                conn.commit()
                if fmt == "json":
                    self.send_json(200, {"dataset": meta["name"], "count": len(filtered), "records": filtered})
                else:
                    headers = [c["name"] for c in meta["columns"]]
                    self.send_csv(f"dataset_{ds_id}_export.csv", headers, filtered)
                return

            # --- Збережені графіки (ВИПРАВЛЕНО БАГ БЕЗПЕКИ: фільтрація за d.is_public = 1 OR d.owner_id = ?) ---
            if path == "/api/charts" and method == "GET":
                user = self.current_user(conn)
                ds_filter = qs.get("dataset_id", [""])[0]
                clauses: list[str] = []
                params: list[Any] = []

                if user and user["role"] == "admin":
                    pass
                elif user:
                    clauses.append("(d.is_public = 1 OR d.owner_id = ?)")
                    params.append(user["id"])
                else:
                    clauses.append("d.is_public = 1")

                if ds_filter.isdigit():
                    clauses.append("sc.dataset_id = ?")
                    params.append(int(ds_filter))

                where_sql = f"WHERE {' AND '.join(clauses)}" if clauses else ""
                rows = conn.execute(
                    f"""SELECT sc.*, d.name AS dataset_name, d.is_public AS dataset_is_public,
                               d.owner_id AS dataset_owner_id, u.username AS author_name
                        FROM saved_charts sc
                        JOIN datasets d ON d.id = sc.dataset_id
                        JOIN users u ON u.id = sc.user_id
                        {where_sql}
                        ORDER BY sc.id DESC""",
                    tuple(params),
                ).fetchall()
                charts = []
                for r in rows:
                    c = dict(r)
                    c["config"] = json.loads(c.pop("config_json") or "{}")
                    c["dataset_is_public"] = bool(c["dataset_is_public"])
                    charts.append(c)
                self.send_json(200, {"charts": charts})
                return

            if path == "/api/charts" and method == "POST":
                user = self.require_roles(
                    conn,
                    ("admin", "analyst"),
                    "Збереження графіків заборонено для ролі viewer (403 Forbidden).",
                )
                body = parse_json_body(self)
                ds_id = safe_int(str(body.get("dataset_id", 0)), 0)
                self.check_dataset_read(get_dataset_meta(conn, ds_id), user)
                title = str(body.get("title", "")).strip()
                chart_type = str(body.get("chart_type", "bar"))
                if not title:
                    raise ApiError(400, "Вкажіть назву графіка.")
                if chart_type not in ("bar", "line", "pie", "scatter", "histogram", "heatmap"):
                    raise ApiError(400, "Некоректний тип діаграми.")
                agg = str(body.get("aggregation", "sum"))
                if agg not in ("sum", "avg", "count", "min", "max", "median", "none"):
                    agg = "sum"
                cfg = body.get("config", {})
                cur = conn.execute(
                    """INSERT INTO saved_charts
                       (dataset_id, user_id, title, chart_type, x_field, y_field, group_field, aggregation, config_json, created_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                    (
                        ds_id,
                        user["id"],
                        title,
                        chart_type,
                        body.get("x_field") or "",
                        body.get("y_field") or "",
                        body.get("group_field") or "",
                        agg,
                        json.dumps(cfg if isinstance(cfg, dict) else {}, ensure_ascii=False),
                        utc_now_iso(),
                    ),
                )
                cid = int(cur.lastrowid)
                log_action(conn, user["id"], "SAVE_CHART", "chart", cid, f"Збережено графік «{title}»")
                conn.commit()
                self.send_json(201, {"id": cid, "title": title})
                return

            m = re.match(r"^/api/charts/(\d+)$", path)
            if m and method == "DELETE":
                user = self.require_roles(
                    conn,
                    ("admin", "analyst"),
                    "Видалення графіків заборонено для ролі viewer.",
                )
                cid = int(m.group(1))
                row = conn.execute("SELECT id, user_id, title FROM saved_charts WHERE id = ?", (cid,)).fetchone()
                if not row:
                    raise ApiError(404, "Збережений графік не знайдено.")
                if row["user_id"] != user["id"] and user["role"] != "admin":
                    raise ApiError(403, "Видаляти графік може лише автор або адміністратор.")
                conn.execute("DELETE FROM saved_charts WHERE id = ?", (cid,))
                log_action(conn, user["id"], "DELETE_CHART", "chart", cid, f"Видалено графік «{row['title']}»")
                conn.commit()
                self.send_json(200, {"ok": True})
                return

            # --- Журнал аудиту (лише admin) ---
            if path == "/api/audit" and method == "GET":
                self.require_roles(conn, ("admin",), "Доступ до журналу дій дозволений лише адміністратору.")
                action_filter = qs.get("action", [""])[0].strip()
                if action_filter:
                    rows = conn.execute(
                        """SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
                                  COALESCE(u.username, 'system') AS username
                           FROM audit_logs a
                           LEFT JOIN users u ON u.id = a.user_id
                           WHERE a.action = ?
                           ORDER BY a.id DESC
                           LIMIT 200""",
                        (action_filter,),
                    ).fetchall()
                else:
                    rows = conn.execute(
                        """SELECT a.id, a.action, a.entity_type, a.entity_id, a.details, a.created_at,
                                  COALESCE(u.username, 'system') AS username
                           FROM audit_logs a
                           LEFT JOIN users u ON u.id = a.user_id
                           ORDER BY a.id DESC
                           LIMIT 200"""
                    ).fetchall()
                self.send_json(200, {"logs": [dict(r) for r in rows]})
                return

            raise ApiError(404, f"Маршрут не знайдено: {method} {path}")

    def _handle(self, method: str) -> None:
        try:
            self.dispatch(method)
        except ApiError as err:
            self.send_json(err.status, {"error": err.message})
        except Exception as exc:
            traceback.print_exc()
            self.send_json(500, {"error": f"Внутрішня помилка сервера: {exc}"})

    def do_GET(self) -> None:
        self._handle("GET")

    def do_POST(self) -> None:
        self._handle("POST")

    def do_PATCH(self) -> None:
        self._handle("PATCH")

    def do_DELETE(self) -> None:
        self._handle("DELETE")

    def do_OPTIONS(self) -> None:
        self.send_response(204)
        self.send_header("Allow", "GET, POST, PATCH, DELETE, OPTIONS")
        self.end_headers()


def create_server(host: str = "127.0.0.1", port: int = 8000, db_path: Optional[str] = None) -> ThreadingHTTPServer:
    target_db = db_path or DB_PATH
    seed_database(target_db)
    httpd = ThreadingHTTPServer((host, port), AnalytixHandler)
    httpd.db_path = target_db  # type: ignore[attr-defined]
    return httpd


if __name__ == "__main__":
    host = os.environ.get("ANALYTIX_HOST", "127.0.0.1")
    port = int(os.environ.get("ANALYTIX_PORT", "8000"))
    server = create_server(host, port)
    print(f"AnalytixViz v2.0 запущено: http://{host}:{port}")
    print("Демо-облікові записи:")
    print("  admin   / admin123   (Адміністратор)")
    print("  analyst / analyst123 (Аналітик)")
    print("  viewer  / viewer123  (Спостерігач)")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nЗупинка сервера...")
    finally:
        server.server_close()

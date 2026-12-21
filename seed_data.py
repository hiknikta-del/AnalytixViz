"""Ініціалізація бази даних початковими демонстраційними наборами даних та користувачами."""
from __future__ import annotations

import csv
import json
import os
import random

from analytics import detect_schema
from db import create_user, get_connection, init_db, insert_dataset, utc_now_iso

SAMPLE_DIR = os.path.join(os.path.dirname(os.path.abspath(__file__)), "sample_data")


def _generate_sales_rows(seed: int = 42) -> list[dict]:
    rng = random.Random(seed)
    regions = ["Львівська", "Київська", "Харківська", "Одеська", "Дніпропетровська", "Івано-Франківська"]
    categories = {
        "Ноутбуки": [("Ultrabook 14", 31500), ("Workstation 15", 48000), ("StudentBook 15", 22900)],
        "Монітори": [("IPS 27 QHD", 11800), ("Office 24 FHD", 5900), ("Wide 34 Curve", 18400)],
        "Периферія": [("Механічна клавіатура", 3400), ("Бездротова миша", 1650), ("Вебкамера FullHD", 2100)],
        "Мережі": [("Wi-Fi 6 Роутер", 3900), ("Комутатор 8-порт", 2400), ("Mesh-система", 7200)],
        "Накопичувачі": [("SSD NVMe 1TB", 3100), ("Зовнішній HDD 2TB", 3600), ("SSD SATA 512GB", 1850)],
    }
    rows = []
    start_month = (2025, 1)
    for m_idx in range(24):
        year = start_month[0] + (start_month[1] - 1 + m_idx) // 12
        month = (start_month[1] - 1 + m_idx) % 12 + 1
        period = f"{year:04d}-{month:02d}"
        season_mult = 1.25 if month in (11, 12) else (0.88 if month in (6, 7) else 1.0)
        growth = 1.0 + 0.015 * m_idx
        for _ in range(5):
            region = rng.choice(regions)
            cat = rng.choice(list(categories.keys()))
            prod, base_price = rng.choice(categories[cat])
            unit_price = round(base_price * rng.uniform(0.94, 1.08), 0)
            units = max(2, int(round(rng.randint(3, 18) * season_mult * growth * (1.15 if region in ("Київська", "Львівська") else 0.92))))
            revenue = round(units * unit_price, 2)
            margin_pct = rng.uniform(0.16, 0.34)
            cost = round(revenue * (1.0 - margin_pct), 2)
            profit = round(revenue - cost, 2)
            rating = round(min(5.0, max(3.2, rng.gauss(4.4, 0.38))), 2)
            rows.append({
                "period": period,
                "region": region,
                "category": cat,
                "product": prod,
                "units": units,
                "unit_price": unit_price,
                "revenue": revenue,
                "cost": cost,
                "profit": profit,
                "rating": rating,
            })
    rows.sort(key=lambda r: (r["period"], r["region"]))
    return rows


def _generate_students_rows(seed: int = 101) -> list[dict]:
    rng = random.Random(seed)
    groups = ["ОІ-31", "ОІ-32", "ОІ-33", "КН-31", "КН-32"]
    rows = []
    for i in range(1, 81):
        grp = rng.choice(groups)
        study_hours = round(max(2.0, min(28.0, rng.gauss(14.5, 5.2))), 1)
        attendance_pct = round(max(42.0, min(100.0, rng.gauss(82.0, 12.5))), 1)
        sleep_hours = round(max(4.5, min(9.5, rng.gauss(6.9, 1.0))), 1)
        lab_score = round(max(35.0, min(100.0, 42 + 1.8 * study_hours + 0.25 * attendance_pct + rng.gauss(0, 6.5))), 1)
        exam_score = round(max(30.0, min(100.0, 18 + 0.52 * lab_score + 0.9 * study_hours + 0.12 * attendance_pct + 1.8 * (sleep_hours - 6.5) + rng.gauss(0, 5.2))), 1)
        total_score = round(0.55 * lab_score + 0.45 * exam_score, 1)
        status = "Відмінно" if total_score >= 88 else ("Добре" if total_score >= 71 else ("Задовільно" if total_score >= 50 else "Потребує уваги"))
        rows.append({
            "student_id": f"ST-{i:03d}",
            "group_name": grp,
            "study_hours": study_hours,
            "attendance_pct": attendance_pct,
            "sleep_hours": sleep_hours,
            "lab_score": lab_score,
            "exam_score": exam_score,
            "total_score": total_score,
            "status": status,
        })
    return rows


def _generate_energy_rows(seed: int = 202) -> list[dict]:
    rng = random.Random(seed)
    buildings = ["Головний корпус", "Корпус АСУ", "Наукова бібліотека", "Гуртожиток №1"]
    temp_profile = [-2.5, -1.2, 3.8, 9.6, 15.1, 18.8, 20.4, 19.7, 14.3, 8.5, 3.1, -0.8]
    base_elec = {"Головний корпус": 4200, "Корпус АСУ": 2950, "Наукова бібліотека": 1850, "Гуртожиток №1": 3100}
    rows = []
    for year in (2025, 2026):
        for m in range(1, 13):
            period = f"{year:04d}-{m:02d}"
            temp = round(temp_profile[m - 1] + rng.uniform(-1.3, 1.3), 1)
            for bld in buildings:
                elec = round(base_elec[bld] * (1.08 if m in (11, 12, 1, 2) else 0.94) + rng.gauss(0, 180), 1)
                heating = round(max(0.0, (16.5 - temp) * (4.1 if bld == "Головний корпус" else 2.7) + rng.gauss(0, 3.0)), 2)
                occ = round(max(35.0, min(98.0, rng.gauss(68.0 if m in (7, 8) else 86.0, 6.5))), 1)
                cost = round(elec * 7.8 + heating * 2150.0, 2)
                rows.append({
                    "period": period,
                    "building": bld,
                    "avg_temp_c": temp,
                    "electricity_kwh": elec,
                    "heating_gcal": heating,
                    "occupancy_pct": occ,
                    "cost_uah": cost,
                })
    return rows


def _generate_private_forecast_rows(seed: int = 303) -> list[dict]:
    rng = random.Random(seed)
    channels = ["Direct", "Organic", "Partner", "Email"]
    rows = []
    for q in ("2026-Q1", "2026-Q2", "2026-Q3", "2026-Q4"):
        for ch in channels:
            budget = round(rng.uniform(18000, 75000), 2)
            leads = int(round(budget / rng.uniform(220, 460)))
            conv_rate = round(rng.uniform(4.2, 16.5), 2)
            expected_rev = round(leads * (conv_rate / 100.0) * rng.uniform(4200, 6800), 2)
            rows.append({
                "quarter": q,
                "channel": ch,
                "budget_uah": budget,
                "leads": leads,
                "conversion_pct": conv_rate,
                "expected_revenue": expected_rev,
            })
    return rows


def write_csv(filename: str, rows: list[dict]) -> None:
    os.makedirs(SAMPLE_DIR, exist_ok=True)
    path = os.path.join(SAMPLE_DIR, filename)
    if not rows:
        return
    headers = list(rows[0].keys())
    with open(path, "w", encoding="utf-8-sig", newline="") as f:
        writer = csv.DictWriter(f, fieldnames=headers, delimiter=",")
        writer.writeheader()
        writer.writerows(rows)


def seed_database(db_path: str | None = None, force: bool = False) -> None:
    init_db(db_path)
    sales = _generate_sales_rows()
    students = _generate_students_rows()
    energy = _generate_energy_rows()
    private_forecast = _generate_private_forecast_rows()

    write_csv("sales_electronics_2025_2026.csv", sales)
    write_csv("students_performance.csv", students)
    write_csv("campus_energy_2025_2026.csv", energy)

    with get_connection(db_path) as conn:
        existing_users = conn.execute("SELECT COUNT(*) AS cnt FROM users").fetchone()["cnt"]
        if existing_users > 0 and not force:
            # М'яка міграція: гарантуємо наявність демо-акаунта viewer у старих БД
            viewer_exists = conn.execute("SELECT id FROM users WHERE username = ?", ("viewer",)).fetchone()
            if not viewer_exists:
                create_user(conn, "viewer", "viewer@analytix.local", "viewer123", role="viewer")
                conn.commit()
            return

        if force:
            conn.executescript(
                "DELETE FROM audit_logs; DELETE FROM saved_charts; DELETE FROM data_records; DELETE FROM datasets; DELETE FROM sessions; DELETE FROM users;"
            )

        admin_id = create_user(conn, "admin", "admin@analytix.local", "admin123", role="admin")
        analyst_id = create_user(conn, "analyst", "analyst@analytix.local", "analyst123", role="analyst")
        create_user(conn, "viewer", "viewer@analytix.local", "viewer123", role="viewer")

        ds1_id = insert_dataset(
            conn,
            admin_id,
            "Продажі інтернет-магазину електроніки (2025–2026)",
            "Помісячні транзакції за 6 областями України та 5 товарними категоріями (виручка, собівартість, прибуток, рейтинг).",
            "seed",
            detect_schema(list(sales[0].keys()), sales),
            sales,
            is_public=1,
        )
        ds2_id = insert_dataset(
            conn,
            analyst_id,
            "Успішність студентів та фактори навчання",
            "Аналітична вибірка показників навчання: години самопідготовки, відвідуваність, тривалість сну, оцінки за лабораторні та іспит.",
            "seed",
            detect_schema(list(students[0].keys()), students),
            students,
            is_public=1,
        )
        ds3_id = insert_dataset(
            conn,
            admin_id,
            "Моніторинг енергоспоживання кампусу (2025–2026)",
            "Споживання електроенергії та теплової енергії навчальними корпусами залежно від температури повітря.",
            "seed",
            detect_schema(list(energy[0].keys()), energy),
            energy,
            is_public=1,
        )
        ds4_id = insert_dataset(
            conn,
            analyst_id,
            "Внутрішній прогноз бюджету (приватний набір)",
            "Приватний робочий набір аналітика для демонстрації контролю доступу RBAC і приховування приватних графіків.",
            "seed",
            detect_schema(list(private_forecast[0].keys()), private_forecast),
            private_forecast,
            is_public=0,
        )

        now = utc_now_iso()
        preset_charts = [
            (ds1_id, admin_id, "Динаміка виручки за місяцями (SMA-3)", "line", "period", "revenue", "", "sum", json.dumps({"ma_window": 3})),
            (ds1_id, admin_id, "Сумарний прибуток за регіонами", "bar", "region", "profit", "", "sum", json.dumps({})),
            (ds1_id, admin_id, "Структура продажів за категоріями", "pie", "category", "revenue", "", "sum", json.dumps({"donut": True})),
            (ds1_id, admin_id, "Регресія: Виручка vs Прибуток", "scatter", "revenue", "profit", "category", "none", json.dumps({})),
            (ds2_id, analyst_id, "Зв’язок годин навчання та підсумкового балу", "scatter", "study_hours", "total_score", "status", "none", json.dumps({})),
            (ds3_id, admin_id, "Витрати на енергоносії за корпусами", "bar", "building", "cost_uah", "", "sum", json.dumps({})),
            (ds4_id, analyst_id, "[Приватний] Прогноз доходу за каналами", "bar", "channel", "expected_revenue", "", "sum", json.dumps({})),
        ]
        for row in preset_charts:
            conn.execute(
                """INSERT INTO saved_charts
                   (dataset_id, user_id, title, chart_type, x_field, y_field, group_field, aggregation, config_json, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (*row, now),
            )
        conn.commit()


if __name__ == "__main__":
    seed_database()
    print("Базу даних ініціалізовано, тестові CSV згенеровано у sample_data/.")

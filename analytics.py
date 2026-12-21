"""Модуль статистичного аналізу, агрегації та підготовки даних для візуалізації."""
from __future__ import annotations

import csv
import io
import json
import math
import re
from collections import defaultdict
from datetime import datetime
from statistics import mean, median
from typing import Any, Optional

DATE_PATTERNS = ("%Y-%m-%d", "%Y-%m", "%d.%m.%Y", "%Y/%m/%d", "%Y-%m-%d %H:%M:%S")


def to_float(value: Any) -> Optional[float]:
    if value is None or isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        v = float(value)
        return None if (math.isnan(v) or math.isinf(v)) else v
    s = str(value).strip()
    if s == "" or s.lower() in ("null", "none", "nan", "-", "n/a"):
        return None
    s = s.replace("\u00a0", "").replace(" ", "")
    if "," in s and "." not in s:
        s = s.replace(",", ".")
    elif "," in s and "." in s:
        s = s.replace(",", "")
    try:
        v = float(s)
        return None if (math.isnan(v) or math.isinf(v)) else v
    except ValueError:
        return None


def is_date_string(value: Any) -> bool:
    if value is None:
        return False
    s = str(value).strip()
    if len(s) < 6:
        return False
    for fmt in DATE_PATTERNS:
        try:
            datetime.strptime(s, fmt)
            return True
        except ValueError:
            continue
    return False


def parse_csv_bytes(raw: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    text = raw.decode("utf-8-sig", errors="replace").strip()
    if not text:
        raise ValueError("Файл CSV порожній.")
    first_line = text.splitlines()[0]
    delimiter = ";" if first_line.count(";") > first_line.count(",") else (
        "\t" if first_line.count("\t") > first_line.count(",") else ","
    )
    reader = csv.DictReader(io.StringIO(text), delimiter=delimiter)
    if not reader.fieldnames:
        raise ValueError("Не вдалося визначити заголовки стовпців CSV.")
    headers = [re.sub(r"\s+", " ", (h or f"col_{i}").strip()) for i, h in enumerate(reader.fieldnames)]
    rows: list[dict[str, Any]] = []
    for raw_row in reader:
        cleaned: dict[str, Any] = {}
        has_data = False
        for orig_h, clean_h in zip(reader.fieldnames, headers):
            val = raw_row.get(orig_h, "")
            if isinstance(val, str):
                val = val.strip()
            if val != "" and val is not None:
                has_data = True
            num = to_float(val)
            cleaned[clean_h] = num if (num is not None and not re.match(r"^\d{4}-\d{2}", str(val))) else val
        if has_data:
            rows.append(cleaned)
    if not rows:
        raise ValueError("CSV не містить рядків із даними.")
    return headers, rows


def parse_json_bytes(raw: bytes) -> tuple[list[str], list[dict[str, Any]]]:
    data = json.loads(raw.decode("utf-8-sig"))
    if isinstance(data, dict):
        if "records" in data and isinstance(data["records"], list):
            data = data["records"]
        elif "data" in data and isinstance(data["data"], list):
            data = data["data"]
        else:
            data = [data]
    if not isinstance(data, list) or not data or not all(isinstance(r, dict) for r in data):
        raise ValueError("JSON повинен містити непорожній масив об'єктів.")
    headers: list[str] = []
    for r in data:
        for k in r.keys():
            ks = str(k).strip()
            if ks not in headers:
                headers.append(ks)
    rows: list[dict[str, Any]] = []
    for r in data:
        cleaned = {}
        for h in headers:
            val = r.get(h)
            if isinstance(val, (dict, list)):
                cleaned[h] = json.dumps(val, ensure_ascii=False)
            else:
                cleaned[h] = val
        rows.append(cleaned)
    return headers, rows


def detect_schema(headers: list[str], rows: list[dict[str, Any]]) -> list[dict[str, Any]]:
    schema: list[dict[str, Any]] = []
    sample = rows[:500]
    for h in headers:
        non_empty = [r.get(h) for r in sample if r.get(h) not in (None, "")]
        if not non_empty:
            col_type = "categorical"
        else:
            num_count = sum(1 for v in non_empty if to_float(v) is not None and not is_date_string(v))
            date_count = sum(1 for v in non_empty if is_date_string(v))
            ratio_num = num_count / len(non_empty)
            ratio_date = date_count / len(non_empty)
            if ratio_date >= 0.8:
                col_type = "date"
            elif ratio_num >= 0.8:
                col_type = "numeric"
            else:
                col_type = "categorical"
        unique_count = len({str(v) for v in non_empty})
        schema.append({
            "name": h,
            "type": col_type,
            "unique_count": unique_count,
            "missing_count": sum(1 for r in rows if r.get(h) in (None, "")),
        })
    return schema


def quantile(sorted_vals: list[float], p: float) -> float:
    """Лінійна інтерполяція квантиля p ∈ [0, 1] для відсортованого списку."""
    n = len(sorted_vals)
    if n == 0:
        return 0.0
    if n == 1:
        return sorted_vals[0]
    pos = p * (n - 1)
    lo = int(math.floor(pos))
    hi = int(math.ceil(pos))
    frac = pos - lo
    return sorted_vals[lo] + frac * (sorted_vals[hi] - sorted_vals[lo])


def numeric_summary(values: list[float]) -> dict[str, Any]:
    if not values:
        return {}
    s_vals = sorted(values)
    n = len(s_vals)
    mu = mean(s_vals)
    med = median(s_vals)
    var = sum((x - mu) ** 2 for x in s_vals) / (n - 1) if n > 1 else 0.0
    std = math.sqrt(var)
    q1 = quantile(s_vals, 0.25)
    q3 = quantile(s_vals, 0.75)
    iqr = q3 - q1
    lower_fence = q1 - 1.5 * iqr
    upper_fence = q3 + 1.5 * iqr
    outliers = [x for x in s_vals if x < lower_fence or x > upper_fence]
    return {
        "count": n,
        "sum": round(sum(s_vals), 4),
        "min": round(s_vals[0], 4),
        "max": round(s_vals[-1], 4),
        "mean": round(mu, 4),
        "median": round(med, 4),
        "variance": round(var, 4),
        "std": round(std, 4),
        "q1": round(q1, 4),
        "q3": round(q3, 4),
        "iqr": round(iqr, 4),
        "outliers_count": len(outliers),
        "lower_fence": round(lower_fence, 4),
        "upper_fence": round(upper_fence, 4),
    }


def apply_filters(
    rows: list[dict[str, Any]],
    search: str = "",
    eq_filters: Optional[dict[str, str]] = None,
    range_filters: Optional[dict[str, dict[str, Optional[float]]]] = None,
) -> list[dict[str, Any]]:
    result = rows
    if eq_filters:
        for field, expected in eq_filters.items():
            if expected is None or expected == "":
                continue
            exp_s = str(expected)
            result = [r for r in result if str(r.get(field, "")) == exp_s]
    if range_filters:
        for field, bounds in range_filters.items():
            lo = bounds.get("min")
            hi = bounds.get("max")
            if lo is not None:
                result = [r for r in result if (v := to_float(r.get(field))) is not None and v >= lo]
            if hi is not None:
                result = [r for r in result if (v := to_float(r.get(field))) is not None and v <= hi]
    if search:
        q = search.strip().lower()
        if q:
            result = [
                r for r in result
                if any(q in str(v).lower() for v in r.values() if v is not None)
            ]
    return result


def compute_dataset_statistics(columns: list[dict[str, Any]], rows: list[dict[str, Any]]) -> dict[str, Any]:
    numeric_cols = [c["name"] for c in columns if c["type"] == "numeric"]
    cat_cols = [c["name"] for c in columns if c["type"] in ("categorical", "date")]

    num_stats: dict[str, Any] = {}
    for col in numeric_cols:
        vals = [v for r in rows if (v := to_float(r.get(col))) is not None]
        if vals:
            s = numeric_summary(vals)
            s["missing"] = len(rows) - len(vals)
            num_stats[col] = s

    cat_stats: dict[str, Any] = {}
    for col in cat_cols:
        freq: dict[str, int] = defaultdict(int)
        missing = 0
        for r in rows:
            val = r.get(col)
            if val in (None, ""):
                missing += 1
            else:
                freq[str(val)] += 1
        top = sorted(freq.items(), key=lambda kv: kv[1], reverse=True)[:8]
        cat_stats[col] = {
            "unique": len(freq),
            "missing": missing,
            "top_values": [{"label": k, "count": v} for k, v in top],
        }

    corr = pearson_matrix(rows, numeric_cols)
    return {
        "row_count": len(rows),
        "column_count": len(columns),
        "numeric_stats": num_stats,
        "categorical_stats": cat_stats,
        "correlation": corr,
    }


def pearson_r(xs: list[float], ys: list[float]) -> Optional[float]:
    n = len(xs)
    if n < 2 or n != len(ys):
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    num = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    den_x = sum((x - mx) ** 2 for x in xs)
    den_y = sum((y - my) ** 2 for y in ys)
    denom = math.sqrt(den_x * den_y)
    if denom == 0:
        return None
    return max(-1.0, min(1.0, num / denom))


def pearson_matrix(rows: list[dict[str, Any]], numeric_cols: list[str]) -> dict[str, Any]:
    cols = numeric_cols[:10]
    matrix: list[list[Optional[float]]] = []
    for c1 in cols:
        row_vals: list[Optional[float]] = []
        for c2 in cols:
            if c1 == c2:
                row_vals.append(1.0)
                continue
            xs: list[float] = []
            ys: list[float] = []
            for r in rows:
                v1 = to_float(r.get(c1))
                v2 = to_float(r.get(c2))
                if v1 is not None and v2 is not None:
                    xs.append(v1)
                    ys.append(v2)
            r_val = pearson_r(xs, ys)
            row_vals.append(round(r_val, 4) if r_val is not None else None)
        matrix.append(row_vals)
    return {"fields": cols, "matrix": matrix}


def ols_regression(xs: list[float], ys: list[float]) -> Optional[dict[str, float]]:
    """Метод найменших квадратів (OLS): y = a + b * x, коефіцієнт детермінації R^2."""
    n = len(xs)
    if n < 2 or n != len(ys):
        return None
    mx = sum(xs) / n
    my = sum(ys) / n
    sxx = sum((x - mx) ** 2 for x in xs)
    if sxx == 0:
        return None
    sxy = sum((x - mx) * (y - my) for x, y in zip(xs, ys))
    slope = sxy / sxx
    intercept = my - slope * mx
    ss_res = sum((y - (intercept + slope * x)) ** 2 for x, y in zip(xs, ys))
    ss_tot = sum((y - my) ** 2 for y in ys)
    r2 = 1.0 - (ss_res / ss_tot) if ss_tot != 0 else 1.0
    r = pearson_r(xs, ys)
    se = math.sqrt(ss_res / (n - 2)) if n > 2 else 0.0
    return {
        "slope": round(slope, 6),
        "intercept": round(intercept, 6),
        "r2": round(max(0.0, min(1.0, r2)), 4),
        "r": round(r, 4) if r is not None else 0.0,
        "std_error": round(se, 4),
        "n": n,
    }


def moving_average(values: list[float], window: int = 3) -> list[Optional[float]]:
    if window < 2:
        return [round(v, 4) for v in values]
    out: list[Optional[float]] = []
    for i in range(len(values)):
        if i + 1 < window:
            out.append(None)
        else:
            chunk = values[i + 1 - window : i + 1]
            out.append(round(sum(chunk) / window, 4))
    return out


def aggregate_values(values: list[float], agg: str) -> float:
    if agg == "count":
        return float(len(values))
    if not values:
        return 0.0
    if agg == "sum":
        return sum(values)
    if agg == "avg":
        return mean(values)
    if agg == "min":
        return min(values)
    if agg == "max":
        return max(values)
    if agg == "median":
        return median(values)
    return sum(values)


def build_histogram(values: list[float], bins: Optional[int] = None) -> dict[str, Any]:
    if not values:
        return {"bins": [], "counts": [], "bin_count": 0, "summary": {}}
    n = len(values)
    v_min = min(values)
    v_max = max(values)
    if bins is None or bins <= 0:
        # Правило Стерджеса: k = ceil(1 + log2(n))
        bins = max(3, min(20, int(math.ceil(1 + math.log2(max(n, 2))))))
    else:
        bins = max(2, min(40, int(bins)))
    if v_max == v_min:
        return {
            "labels": [f"{v_min:.2f}"],
            "counts": [n],
            "edges": [v_min, v_max],
            "bin_count": 1,
            "summary": numeric_summary(values),
        }
    width = (v_max - v_min) / bins
    counts = [0] * bins
    for v in values:
        idx = int((v - v_min) / width)
        if idx >= bins:
            idx = bins - 1
        counts[idx] += 1
    edges = [round(v_min + i * width, 4) for i in range(bins + 1)]
    labels = [f"{edges[i]:.1f}–{edges[i+1]:.1f}" for i in range(bins)]
    return {
        "labels": labels,
        "counts": counts,
        "edges": edges,
        "bin_count": bins,
        "summary": numeric_summary(values),
    }


def analyze_chart(
    rows: list[dict[str, Any]],
    columns: list[dict[str, Any]],
    chart_type: str,
    x_field: Optional[str] = None,
    y_field: Optional[str] = None,
    group_field: Optional[str] = None,
    aggregation: str = "sum",
    ma_window: int = 3,
    bins: Optional[int] = None,
    limit: int = 20,
) -> dict[str, Any]:
    col_names = {c["name"] for c in columns}
    if chart_type == "heatmap":
        numeric_cols = [c["name"] for c in columns if c["type"] == "numeric"]
        return {"chart_type": "heatmap", "correlation": pearson_matrix(rows, numeric_cols)}

    if chart_type == "histogram":
        if not y_field or y_field not in col_names:
            raise ValueError("Необхідно вказати коректне числове поле для гістограми.")
        vals = [v for r in rows if (v := to_float(r.get(y_field))) is not None]
        hist = build_histogram(vals, bins=bins)
        hist["chart_type"] = "histogram"
        hist["field"] = y_field
        return hist

    if chart_type == "scatter":
        if not x_field or x_field not in col_names or not y_field or y_field not in col_names:
            raise ValueError("Необхідно вказати обидва числові поля X та Y для діаграми розсіювання.")
        points: list[dict[str, Any]] = []
        xs: list[float] = []
        ys: list[float] = []
        for r in rows:
            xv = to_float(r.get(x_field))
            yv = to_float(r.get(y_field))
            if xv is not None and yv is not None:
                xs.append(xv)
                ys.append(yv)
                pt: dict[str, Any] = {"x": xv, "y": yv}
                if group_field and group_field in col_names:
                    pt["group"] = str(r.get(group_field, "Інше"))
                points.append(pt)
        reg = ols_regression(xs, ys)
        return {
            "chart_type": "scatter",
            "x_field": x_field,
            "y_field": y_field,
            "group_field": group_field or "",
            "points": points[:1500],
            "regression": reg,
            "x_summary": numeric_summary(xs),
            "y_summary": numeric_summary(ys),
        }

    # bar, line, pie
    if not x_field or x_field not in col_names:
        raise ValueError("Необхідно вказати поле категорії або дати (вісь X).")
    if aggregation != "count" and (not y_field or y_field not in col_names):
        raise ValueError("Необхідно вказати числове поле метрики (вісь Y).")

    buckets: dict[str, list[float]] = defaultdict(list)
    for r in rows:
        key = str(r.get(x_field, "Не вказано") or "Не вказано")
        if aggregation == "count":
            buckets[key].append(1.0)
        else:
            v = to_float(r.get(y_field))
            if v is not None:
                buckets[key].append(v)

    col_meta = next((c for c in columns if c["name"] == x_field), {"type": "categorical"})
    items = [(k, round(aggregate_values(vs, aggregation), 4)) for k, vs in buckets.items()]

    if col_meta["type"] == "date" or chart_type == "line":
        items.sort(key=lambda kv: kv[0])
    else:
        items.sort(key=lambda kv: kv[1], reverse=True)
        if limit > 0 and len(items) > limit:
            if chart_type == "pie" and limit >= 5:
                top_items = items[: limit - 1]
                other_sum = round(sum(v for _, v in items[limit - 1 :]), 4)
                top_items.append(("Інше", other_sum))
                items = top_items
            else:
                items = items[:limit]

    labels = [k for k, _ in items]
    values = [v for _, v in items]

    result: dict[str, Any] = {
        "chart_type": chart_type,
        "x_field": x_field,
        "y_field": y_field or "count",
        "aggregation": aggregation,
        "labels": labels,
        "values": values,
        "summary": numeric_summary(values),
    }

    if chart_type == "line" and len(values) >= 2:
        ma = moving_average(values, window=max(2, min(7, int(ma_window or 3))))
        idx_x = [float(i) for i in range(len(values))]
        reg = ols_regression(idx_x, values)
        result["moving_average"] = ma
        result["ma_window"] = max(2, min(7, int(ma_window or 3)))
        result["trend"] = reg
        result["trend_values"] = (
            [round(reg["intercept"] + reg["slope"] * i, 4) for i in range(len(values))]
            if reg else []
        )

    # Підтримка групованої стовпчикової або мультилінійної діаграми
    if group_field and group_field in col_names and group_field != x_field and chart_type in ("bar", "line"):
        g_buckets: dict[str, dict[str, list[float]]] = defaultdict(lambda: defaultdict(list))
        for r in rows:
            xk = str(r.get(x_field, "Не вказано") or "Не вказано")
            if xk not in labels:
                continue
            gk = str(r.get(group_field, "Інше") or "Інше")
            if aggregation == "count":
                g_buckets[gk][xk].append(1.0)
            else:
                v = to_float(r.get(y_field))
                if v is not None:
                    g_buckets[gk][xk].append(v)
        series = []
        top_groups = sorted(
            g_buckets.keys(),
            key=lambda g: sum(aggregate_values(g_buckets[g][lbl], aggregation) for lbl in labels),
            reverse=True,
        )[:6]
        for g in top_groups:
            series.append({
                "name": g,
                "values": [round(aggregate_values(g_buckets[g].get(lbl, []), aggregation), 4) for lbl in labels],
            })
        result["group_field"] = group_field
        result["series"] = series

    if chart_type == "pie":
        total = sum(v for v in values if v > 0) or 1.0
        result["percentages"] = [round((v / total) * 100.0, 2) for v in values]

    return result

from __future__ import annotations

from pathlib import Path
from typing import Any

import numpy as np
import pandas as pd


SAMPLE_CATALOG: list[dict[str, Any]] = [
    {
        "id": "ecommerce_sales",
        "filename": "ecommerce_sales_raw.csv",
        "file_type": "csv",
        "dimensions": "1,240 x 7",
        "issue_code": "SAMPLE_ECOMMERCE",
    },
    {
        "id": "hr_employees",
        "filename": "hr_employee_records.xlsx",
        "file_type": "xlsx",
        "dimensions": "850 x 9",
        "issue_code": "SAMPLE_HR",
    },
]


def list_samples() -> list[dict[str, Any]]:
    return [dict(item) for item in SAMPLE_CATALOG]


def _format_idr(amount: int) -> str:
    return "Rp " + f"{amount:,}".replace(",", ".")


def _build_ecommerce_dataframe() -> pd.DataFrame:
    rng = np.random.default_rng(42)

    # First 12 rows closely mirror the approved wireframe reference preview
    seed_rows: list[list[Any]] = [
        ["ORD-1001", "12/05/2025", " Budi Santoso ", "jakarta", "Electronics", "Rp 150.000", None],
        ["ORD-1001", "12/05/2025", " Budi Santoso ", "jakarta", "Electronics", "Rp 150.000", None],
        ["ORD-1002", "2025-05-13", "Siti Aminah", "JAKARTA", "Fashion", "Rp 85.000", "gift wrap"],
        ["ORD-1003", "14/05/2025", "dewi lestari ", "Bandung", "Home", "Rp 220.500", None],
        ["ORD-1004", "2025-05-14", "Agus Salim", "bandung", "Electronics", None, "refund pending"],
        ["ORD-1005", "15/05/2025", " rina wijaya", "Surabaya", "Fashion", "Rp 48.500.000", "bulk order"],
        ["ORD-1006", "2025-05-16", "Andi Pratama", "SURABAYA", "Home", "Rp 99.000", None],
        ["ORD-1007", "16/05/2025", "Maya Sari ", "Jakarta", "Beauty", "Rp 130.000", None],
        ["ORD-1008", "2025-05-17", "tono Wijaya", "jakarta", "Electronics", None, None],
        ["ORD-1009", "17/05/2025", "Lina Kusuma", "Medan", "Beauty", "Rp 175.000", "express"],
        ["ORD-1010", "2025-05-18", " Hendra ", "medan", "Home", "Rp 64.000", None],
        ["ORD-1011", "18/05/2025", "Putri Ayu", "Bandung", "Fashion", "Rp 110.000", None],
    ]

    first_names = [
        "Budi", "Siti", "Dewi", "Agus", "Rina", "Andi", "Maya", "Tono",
        "Lina", "Hendra", "Putri", "Fajar", "Nadia", "Rizky", "Dian", "Arief",
        "Wulan", "Bagus", "Intan", "Bayu",
    ]
    last_names = [
        "Santoso", "Aminah", "Lestari", "Salim", "Wijaya", "Pratama", "Sari",
        "Kusuma", "Ayu", "Hidayat", "Saputra", "Permata", "Nugroho", "Rahmawati",
        "Setiawan", "Utami",
    ]
    city_variants = [
        "Jakarta", "jakarta", "JAKARTA",
        "Bandung", "bandung", "BANDUNG",
        "Surabaya", "surabaya", "SURABAYA",
        "Medan", "medan", "Semarang", "Yogyakarta",
    ]
    categories = ["Electronics", "Fashion", "Home", "Beauty", "Sports"]
    notes_pool = [None, None, None, None, "express", "gift wrap", "fragile", "cod", "promo"]

    # 12 seed + 1210 generated + 18 extra exact duplicates = 1240 rows (19 total duplicates)
    generated_rows: list[list[Any]] = []
    null_indices = set(rng.choice(1210, size=10, replace=False).tolist())
    outlier_indices = set(rng.choice(1210, size=18, replace=False).tolist()) - null_indices

    for idx in range(1210):
        order_id = f"ORD-{1012 + idx}"
        day = int(rng.integers(1, 29))
        month = int(rng.integers(1, 13))
        if idx % 2 == 0:
            order_date = f"{day:02d}/{month:02d}/2025"
        else:
            order_date = f"2025-{month:02d}-{day:02d}"

        fname = first_names[int(rng.integers(0, len(first_names)))]
        lname = last_names[int(rng.integers(0, len(last_names)))]
        name = f"{fname} {lname}"
        case_roll = float(rng.random())
        if case_roll < 0.12:
            name = name.lower()
        elif case_roll < 0.18:
            name = name.upper()
        ws_roll = float(rng.random())
        if ws_roll < 0.08:
            name = " " + name + " "
        elif ws_roll < 0.14:
            name = name + " "
        elif ws_roll < 0.18:
            name = " " + name

        city = city_variants[int(rng.integers(0, len(city_variants)))]
        category = categories[int(rng.integers(0, len(categories)))]

        if idx in null_indices:
            amount_str = None
        elif idx in outlier_indices:
            outlier_val = int(rng.integers(12_000, 48_500)) * 1000
            amount_str = _format_idr(outlier_val)
        else:
            base_val = int(round(float(rng.lognormal(mean=11.7, sigma=0.45)) / 500.0)) * 500
            base_val = max(12_000, min(base_val, 850_000))
            amount_str = _format_idr(base_val)

        note = notes_pool[int(rng.integers(0, len(notes_pool)))]
        if idx in outlier_indices:
            note = "bulk order"

        generated_rows.append([order_id, order_date, name, city, category, amount_str, note])

    all_rows = seed_rows + generated_rows
    # Append 18 exact duplicates from generated_rows so total exact duplicate rows = 19
    dup_source_indices = rng.choice(len(generated_rows), size=18, replace=False).tolist()
    for src_i in dup_source_indices:
        all_rows.append(list(generated_rows[src_i]))

    columns = [
        "order_id",
        "order_date",
        "customer_name",
        "city",
        "category",
        "amount_idr",
        "notes",
    ]
    return pd.DataFrame(all_rows, columns=columns)


def _build_hr_dataframes() -> tuple[pd.DataFrame, pd.DataFrame]:
    rng = np.random.default_rng(108)

    first_names = [
        "Aditya", "Bintang", "Citra", "Dimas", "Eka", "Farhan", "Gita", "Hana",
        "Ilham", "Joko", "Kartika", "Lukman", "Melati", "Naufal", "Olivia", "Prasetyo",
    ]
    last_names = [
        "Wibowo", "Siregar", "Maulana", "Kurniawan", "Putri", "Gunawan",
        "Purnama", "Syahputra", "Hartono", "Susanto", "Fauzi", "Anggraini",
    ]
    dept_variants = [
        "Engineering", "engineering", "ENGINEERING",
        "Data", "data", "Finance", "finance", "Operations", "Marketing",
    ]
    city_variants = [
        "Jakarta", "jakarta", "Bandung", "bandung", "Surabaya", "SURABAYA", "Yogyakarta",
    ]

    unique_count = 836
    salary_nulls = set(rng.choice(unique_count, size=24, replace=False).tolist())
    salary_outliers = set(rng.choice(unique_count, size=14, replace=False).tolist()) - salary_nulls
    perf_nulls = set(rng.choice(unique_count, size=12, replace=False).tolist())
    perf_outliers = set(rng.choice(unique_count, size=8, replace=False).tolist()) - perf_nulls

    rows: list[list[Any]] = []
    for idx in range(unique_count):
        emp_id = f"EMP-{2001 + idx}"
        fname = first_names[int(rng.integers(0, len(first_names)))]
        lname = last_names[int(rng.integers(0, len(last_names)))]
        full_name = f"{fname} {lname}"
        email = f"{fname.lower()}.{lname.lower()}{idx}@company.id"

        r_case = float(rng.random())
        if r_case < 0.14:
            full_name = full_name.lower()
        elif r_case < 0.20:
            full_name = full_name.upper()
        if float(rng.random()) < 0.16:
            full_name = " " + full_name + " "

        dept = dept_variants[int(rng.integers(0, len(dept_variants)))]
        city = city_variants[int(rng.integers(0, len(city_variants)))]

        day = int(rng.integers(1, 29))
        month = int(rng.integers(1, 13))
        year = int(rng.integers(2019, 2026))
        join_date = f"{day:02d}/{month:02d}/{year}" if idx % 2 == 0 else f"{year}-{month:02d}-{day:02d}"

        if idx in salary_nulls:
            salary_str = None
        elif idx in salary_outliers:
            sal_val = int(rng.integers(55_000, 95_000)) * 1000
            salary_str = _format_idr(sal_val)
        else:
            sal_val = int(round(float(rng.lognormal(mean=16.1, sigma=0.32)) / 100_000.0)) * 100_000
            sal_val = max(5_500_000, min(sal_val, 28_000_000))
            salary_str = _format_idr(sal_val)

        if idx in perf_nulls:
            perf = None
        elif idx in perf_outliers:
            perf = float(rng.choice([9.8, 11.5, -1.2, 10.4]))
        else:
            perf = round(float(np.clip(rng.normal(loc=3.9, scale=0.45), 2.1, 5.0)), 2)

        # ~82% NULL in resign_date represents active employees (domain meaning!)
        if float(rng.random()) < 0.18:
            r_day = int(rng.integers(1, 29))
            r_month = int(rng.integers(1, 13))
            resign_date = f"2025-{r_month:02d}-{r_day:02d}"
        else:
            resign_date = None

        rows.append([emp_id, full_name, dept, join_date, salary_str, perf, city, email, resign_date])

    dup_indices = rng.choice(unique_count, size=14, replace=False).tolist()
    for d_i in dup_indices:
        rows.append(list(rows[d_i]))

    employees_df = pd.DataFrame(
        rows,
        columns=[
            "emp_id",
            "Full Name",
            "department",
            "join_date",
            "monthly_salary_idr",
            "performance_score",
            "work_city",
            "email",
            "resign_date",
        ],
    )

    budget_df = pd.DataFrame(
        [
            ["Engineering", "Jakarta", 420, "Rp 8.400.000.000"],
            ["Data", "Jakarta", 95, "Rp 2.150.000.000"],
            ["Finance", "Jakarta", 60, "Rp 1.050.000.000"],
            ["Operations", "Bandung", 155, "Rp 1.900.000.000"],
            ["Marketing", "Surabaya", 120, "Rp 1.650.000.000"],
        ],
        columns=["department", "hub_city", "headcount_target", "annual_budget_idr"],
    )
    return employees_df, budget_df


def generate_sample_file(sample_id: str, dest_dir: Path) -> tuple[Path, str, str]:
    dest_dir.mkdir(parents=True, exist_ok=True)
    if sample_id == "ecommerce_sales":
        df = _build_ecommerce_dataframe()
        filename = "ecommerce_sales_raw.csv"
        out_path = dest_dir / filename
        df.to_csv(out_path, index=False)
        return out_path, filename, "csv"
    if sample_id == "hr_employees":
        employees_df, budget_df = _build_hr_dataframes()
        filename = "hr_employee_records.xlsx"
        out_path = dest_dir / filename
        with pd.ExcelWriter(out_path, engine="openpyxl") as writer:
            employees_df.to_excel(writer, sheet_name="employees_q4", index=False)
            budget_df.to_excel(writer, sheet_name="department_budget", index=False)
        return out_path, filename, "xlsx"
    raise ValueError(f"Unknown sample dataset: {sample_id}")

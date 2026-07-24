#!/usr/bin/env python3
"""Validate and sync an exported TravelTracker CSV into the repo canonical CSV."""

from __future__ import annotations

import argparse
import csv
from collections import OrderedDict
from pathlib import Path
from typing import Iterable

CSV_COLUMNS = [
    "entry_id",
    "trip_id",
    "state",
    "customer",
    "project_name",
    "work_date",
    "trip_start_date",
    "trip_end_date",
    "hours_worked",
    "regular_hours",
    "overtime_hours",
    "regular_rate",
    "overtime_rate",
    "gross_pay",
    "quarter",
    "year",
    "notes",
    "created_at",
    "updated_at",
]

NUMERIC_COLUMNS = {
    "hours_worked",
    "regular_hours",
    "overtime_hours",
    "regular_rate",
    "overtime_rate",
    "gross_pay",
}


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(
        description="Sync a browser-exported TravelTracker CSV into data/travel-log.csv."
    )
    parser.add_argument("--input", required=True, help="Path to the exported CSV from the web app.")
    parser.add_argument(
        "--output",
        default=str(root / "data" / "travel-log.csv"),
        help="Destination canonical CSV path inside the repo.",
    )
    parser.add_argument(
        "--mode",
        choices=("merge", "replace"),
        default="merge",
        help="Merge by entry_id or replace the canonical file completely.",
    )
    return parser.parse_args()


def read_csv_rows(path: Path) -> list[dict[str, str]]:
    with path.open("r", newline="", encoding="utf-8-sig") as handle:
      reader = csv.DictReader(handle)
      if reader.fieldnames != CSV_COLUMNS:
          raise ValueError(
              f"Unexpected columns in {path}. Expected exactly: {', '.join(CSV_COLUMNS)}"
          )
      rows = [normalize_row(row) for row in reader]
      validate_rows(rows, path)
      return rows


def normalize_row(row: dict[str, str]) -> dict[str, str]:
    normalized = {column: (row.get(column, "") or "").strip() for column in CSV_COLUMNS}
    normalized["state"] = normalized["state"].upper()
    for column in NUMERIC_COLUMNS:
        if normalized[column]:
            normalized[column] = f"{float(normalized[column]):.2f}"
    return normalized


def validate_rows(rows: Iterable[dict[str, str]], path: Path) -> None:
    seen = set()
    for index, row in enumerate(rows, start=2):
        if not row["entry_id"]:
            raise ValueError(f"{path}:{index} is missing entry_id")
        if row["entry_id"] in seen:
            raise ValueError(f"{path}:{index} duplicates entry_id {row['entry_id']}")
        seen.add(row["entry_id"])
        for column in ("trip_id", "state", "customer", "project_name", "work_date"):
            if not row[column]:
                raise ValueError(f"{path}:{index} is missing required value for {column}")


def merge_rows(existing_rows: list[dict[str, str]], new_rows: list[dict[str, str]]) -> list[dict[str, str]]:
    merged: OrderedDict[str, dict[str, str]] = OrderedDict()
    for row in existing_rows:
        merged[row["entry_id"]] = row
    for row in new_rows:
        merged[row["entry_id"]] = row
    return sort_rows(list(merged.values()))


def sort_rows(rows: list[dict[str, str]]) -> list[dict[str, str]]:
    return sorted(rows, key=lambda row: (row["work_date"], row["trip_id"], row["entry_id"]))


def write_csv_rows(path: Path, rows: list[dict[str, str]]) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.DictWriter(handle, fieldnames=CSV_COLUMNS)
        writer.writeheader()
        writer.writerows(rows)


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).expanduser().resolve()
    output_path = Path(args.output).expanduser().resolve()

    new_rows = read_csv_rows(input_path)
    existing_rows = read_csv_rows(output_path) if output_path.exists() else []

    final_rows = new_rows if args.mode == "replace" else merge_rows(existing_rows, new_rows)
    write_csv_rows(output_path, final_rows)

    print(f"Synced {len(new_rows)} input row(s) into {output_path}")
    print(f"Canonical CSV now contains {len(final_rows)} row(s)")


if __name__ == "__main__":
    main()

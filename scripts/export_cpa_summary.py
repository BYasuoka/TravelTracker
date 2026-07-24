#!/usr/bin/env python3
"""Create a quarterly CPA summary CSV from the canonical travel log."""

from __future__ import annotations

import argparse
import csv
from collections import defaultdict
from pathlib import Path


def parse_args() -> argparse.Namespace:
    root = Path(__file__).resolve().parents[1]
    parser = argparse.ArgumentParser(description="Export a CPA summary from data/travel-log.csv.")
    parser.add_argument(
        "--input",
        default=str(root / "data" / "travel-log.csv"),
        help="Path to the canonical repo CSV.",
    )
    parser.add_argument(
        "--output",
        default=str(root / "exports" / "travel-log-quarterly-summary.csv"),
        help="Path for the generated summary CSV.",
    )
    return parser.parse_args()


def main() -> None:
    args = parse_args()
    input_path = Path(args.input).expanduser().resolve()
    output_path = Path(args.output).expanduser().resolve()
    output_path.parent.mkdir(parents=True, exist_ok=True)

    grouped = defaultdict(lambda: {"entry_count": 0, "regular_hours": 0.0, "overtime_hours": 0.0, "gross_pay": 0.0})

    with input_path.open("r", newline="", encoding="utf-8-sig") as handle:
        reader = csv.DictReader(handle)
        for row in reader:
            key = (row["year"], row["quarter"], row["state"], row["customer"])
            grouped[key]["entry_count"] += 1
            grouped[key]["regular_hours"] += float(row["regular_hours"] or 0)
            grouped[key]["overtime_hours"] += float(row["overtime_hours"] or 0)
            grouped[key]["gross_pay"] += float(row["gross_pay"] or 0)

    with output_path.open("w", newline="", encoding="utf-8") as handle:
        writer = csv.writer(handle)
        writer.writerow(
            ["year", "quarter", "state", "customer", "entry_count", "regular_hours", "overtime_hours", "gross_pay"]
        )
        for key in sorted(grouped):
            bucket = grouped[key]
            writer.writerow(
                [
                    *key,
                    bucket["entry_count"],
                    f"{bucket['regular_hours']:.2f}",
                    f"{bucket['overtime_hours']:.2f}",
                    f"{bucket['gross_pay']:.2f}",
                ]
            )

    print(f"Wrote quarterly CPA summary to {output_path}")


if __name__ == "__main__":
    main()

#!/usr/bin/env python3
"""Compare one week's two published CSVs offline with Python 3.9+."""

import csv
import sys
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal
from pathlib import Path


@dataclass(frozen=True)
class Row:
    week: date
    rank: int
    repo: str
    category: str
    start: int
    end: int
    net: int
    growth: Decimal
    estimated: bool


# The two published exports use different names for the same columns.
LEADERBOARD = (
    "week_ending", "rank", "repository", "category", "start_stars",
    "end_stars", "net_stars", "growth_percent", "estimated",
)
MAP = (
    "Week ending", "Rank", "Repository", "Category", "Starting stars",
    "Ending stars", "Net gain", "Growth (%)", "Estimated",
)


def read_rows(path, columns):
    with path.open(encoding="utf-8-sig", newline="") as source:
        for record in csv.DictReader(source):
            week, rank, repo, category, start, end, net, growth, flag = (
                record[key] for key in columns
            )
            if flag.lower() not in ("true", "false"):
                raise ValueError(f"Invalid estimate flag for {repo}")
            yield Row(
                date.fromisoformat(week), int(rank), repo, category, int(start),
                int(end), int(net), Decimal(growth), flag.lower() == "true",
            )


def load_edition(folder):
    leaders = list(read_rows(folder / "leaderboard.csv", LEADERBOARD))
    rows = list(read_rows(folder / "map.csv", MAP))
    if len(leaders) != 10 or leaders != rows[:10]:
        raise ValueError("The map must begin with the published top ten")
    if [row.rank for row in leaders] != list(range(1, 11)):
        raise ValueError("Expected the published ranks 1 through 10")

    week = leaders[0].week
    if week.weekday() != 6 or any(row.week != week for row in rows):
        raise ValueError("Expected a single Sunday edition")
    if len({row.repo.casefold() for row in rows}) != len(rows):
        raise ValueError("Duplicate repository")
    for previous, row in zip(rows, rows[1:]):
        if previous.rank >= row.rank or previous.growth < row.growth:
            raise ValueError(f"Unexpected growth order at {row.repo}")
    for row in rows:
        if row.start <= 0 or row.net <= 0 or row.end - row.start != row.net:
            raise ValueError(f"Inconsistent star counts for {row.repo}")
        # The exported percentage is rounded to two decimal places.
        if abs(Decimal(row.net) * 100 / row.start - row.growth) > Decimal("0.005"):
            raise ValueError(f"Inconsistent growth for {row.repo}")
        if row.rank > 10 and row.net < 100:
            raise ValueError(f"Unexpected map inclusion for {row.repo}")
    return rows


def compare(rows, show_lists=False):
    if len(rows) < 10:
        raise ValueError("At least ten rows are required")
    by_net = sorted(rows, key=lambda row: row.net, reverse=True)
    if len(by_net) > 10 and by_net[9].net == by_net[10].net:
        raise ValueError("Tie at the net cutoff. Check the source before quoting.")

    growth, net = rows[:10], by_net[:10]
    if show_lists:
        for label, top in (("Percentage growth", growth), ("Net stars on the map", net)):
            print(f"\n{label}")
            for row in top:
                note = " (estimated start)" if row.estimated else ""
                print(f"{row.repo}  +{row.net:,}  +{row.growth:.2f}%{note}")
        print()
    shared = [row.repo for row in growth if row in net]
    print(f"{len(rows)} rows | {len(shared)} in both top tens | {', '.join(shared)}")


if __name__ == "__main__":
    folder = Path(sys.argv[1]) if len(sys.argv) > 1 else Path(__file__).resolve().parent
    rows = load_edition(folder)
    week = rows[0].week
    print(f"{week - timedelta(days=7)} to {week}")
    compare(rows, show_lists=True)
    compare([row for row in rows if not row.estimated])
    print(f"Source: https://www.skillleaderboard.com/weekly/{week}")

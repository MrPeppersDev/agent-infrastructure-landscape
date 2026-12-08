#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Regression tests for scripts/cron_capability_incremental.py: only cells
with cited benchmark data open a review PR (#500–#505 were no-op pins).

    python3 scripts/test_capability_incremental.py
"""
from __future__ import annotations

import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cron_capability_incremental as c  # noqa: E402

SLUG = c.CELL_SLUG


def rec(value, status="real-data", citation="https://example.com/bench", prov=None):
    return {"id": "x", "cells": {SLUG: {"value": value, "status": status, "citation": citation}}, "_provenance": {SLUG: prov or {"source": "scrape", "verified": True}}}


CASES = [
    ("cited benchmark result", rec("SWE-bench Verified 72.1% (vendor model card, 2026-10)"), True),
    ("placeholder (LLM unverified)", rec("(LLM unverified)", status="estimate", citation=None, prov={"source": "llm", "verified": False}), False),
    ("not applicable note", rec("not applicable — serverless compute infrastructure, not a capable system", prov={"source": "llm", "verified": False}), False),
    ("general estimate without a benchmark", rec("general capability estimate — no specific benchmark recalled", prov={"source": "llm", "verified": False}), False),
    ("unverified LLM provenance", rec("MMLU 88%", prov={"source": "llm", "verified": False}), False),
    ("no citation", rec("MMLU 88%", citation=None), False),
]


def over_cap_rows_reach_a_later_run() -> bool:
    """3 rows changed on 2026-12-07, cap 2. Day 2 must open the third one."""
    ts = "2026-12-07T10:00:00+00:00"
    records = []
    for i in "abc":
        r = rec("SWE-bench Verified 72.1% (vendor model card)", prov={"source": "scrape", "verified": True, "scraped_at": ts})
        r["id"] = i
        r["name"] = i
        records.append(r)
    saved = (c.load_landscape, c.affected_via_git, c.open_pr_for, getattr(c, "list_handled", None))
    opened: list[str] = []
    c.load_landscape = lambda: {"records": records}
    c.affected_via_git = lambda today, hours=24: set()
    c.open_pr_for = lambda record, today, dry_run: opened.append(record["id"])
    c.list_handled = lambda since: set(opened)  # stands in for `gh pr list`
    try:
        c.main(["--today", "2026-12-08", "--max-emit", "2"])
        c.main(["--today", "2026-12-09", "--max-emit", "2"])
    finally:
        c.load_landscape, c.affected_via_git, c.open_pr_for = saved[:3]
        if saved[3] is not None:
            c.list_handled = saved[3]
    return sorted(opened) == ["a", "b", "c"]


def handled_parsing() -> bool:
    since = dt.datetime(2026, 12, 1, tzinfo=dt.timezone.utc)
    prs = [
        {"title": "capability-incremental: review foo-bar (2026-12-05)", "createdAt": "2026-12-05T14:00:00Z"},
        {"title": "capability-incremental: review old (2026-11-01)", "createdAt": "2026-11-01T14:00:00Z"},
        {"title": "something else", "createdAt": "2026-12-05T14:00:00Z"},
    ]
    return c.handled_from_prs(prs, since) == {"foo-bar"}


def main() -> int:
    fails = [name for name, r, want in CASES if c.has_benchmark_data(r) != want]
    for name, fn in (("over-cap rows reach a later run", over_cap_rows_reach_a_later_run),
                     ("handled ids parsed from PR titles", handled_parsing)):
        if not fn():
            fails.append(name)
    for f in fails:
        print("FAIL:", f)
    total = len(CASES) + 2
    print(f"capability-incremental: {total - len(fails)}/{total} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

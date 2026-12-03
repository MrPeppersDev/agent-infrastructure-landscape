#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Regression tests for scripts/cron_capability_incremental.py: only cells
with cited benchmark data open a review PR (#500–#505 were no-op pins).

    python3 scripts/test_capability_incremental.py
"""
from __future__ import annotations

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


def main() -> int:
    fails = [name for name, r, want in CASES if c.has_benchmark_data(r) != want]
    for f in fails:
        print("FAIL:", f)
    print(f"capability-incremental filter: {len(CASES) - len(fails)}/{len(CASES)} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

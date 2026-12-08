# SPDX-License-Identifier: Apache-2.0
"""Lifecycle labels from build_stack_index.lifecycle().

A quiet repository makes a record "stale" only when the repo is the
product. Run: python3 scripts/test_stack_index_lifecycle.py
"""
import datetime as dt
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import build_stack_index as b  # noqa: E402

TODAY = dt.date(2026, 12, 2)


def rec(gh: str, **kw):
    return {"name": "X", "url": "https://x.test", "cells": {"gh": {"value": gh}, "desc": {"value": "A tool."}}, **kw}


cases = [
    ("quiet repo, 12+ months → stale", rec("o/r — ~1k stars, last commit 2025-04"), "stale"),
    ("recent repo → active", rec("o/r — ~1k stars, last commit 2026-10"), "active"),
    ("quiet repo that does not track the product → active",
     rec("o/r — ~1k stars, last commit 2025-04; issues and docs only, so repo commits do not track the product"), "active"),
    ("research-complete → research-code, whatever the repo date",
     rec("o/r — ~1k stars, last commit 2023-07", decay_cause="research-complete"), "research-code"),
    ("an archived repo is archived even with the exemption phrase",
     rec("o/r — archived; repo commits do not track the product, last commit 2024-01"), "archived"),
]
failures = 0
for name, r, want in cases:
    got = b.lifecycle(r, TODAY)["status"]
    ok = got == want
    failures += not ok
    print(f"  {'PASS' if ok else 'FAIL'} {name}" + ("" if ok else f" (got {got})"))
print(f"stack-index lifecycle: {len(cases) - failures}/{len(cases)} passed")
sys.exit(1 if failures else 0)

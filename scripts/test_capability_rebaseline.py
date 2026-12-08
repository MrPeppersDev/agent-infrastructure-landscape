#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Regression test for scripts/capability_rebaseline.py: the prior baseline is
the newest file dated before today, so a same-day re-run doesn't diff
against its own earlier output.

    python3 scripts/test_capability_rebaseline.py
"""
from __future__ import annotations

import datetime as dt
import sys
import tempfile
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import capability_rebaseline as r  # noqa: E402


def main() -> int:
    fails = []
    with tempfile.TemporaryDirectory() as tmp:
        d = Path(tmp)
        r.BASELINE_DIR = d
        for day in ("2026-11-29", "2026-12-06", "2026-12-13"):
            (d / f"rebaseline-{day}.json").write_text("{}")
        (d / "capability-sweep-2026-12-06.json").write_text("{}")  # other family: ignored

        def prior(day: str):
            p = r.find_prior_baseline(dt.date.fromisoformat(day))
            return p.name if p else None

        checks = [
            ("first run of the week uses last week's", prior("2026-12-13") == "rebaseline-2026-12-06.json"),
            ("same-day re-run skips today's own file", prior("2026-12-06") == "rebaseline-2026-11-29.json"),
            ("later day ignores future-dated files", prior("2026-12-07") == "rebaseline-2026-12-06.json"),
            ("nothing earlier gives None", prior("2026-11-29") is None),
        ]
        for name, ok in checks:
            if not ok:
                fails.append(name)
                print("FAIL:", name)
    print(f"capability-rebaseline: {len(checks) - len(fails)}/{len(checks)} passed")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

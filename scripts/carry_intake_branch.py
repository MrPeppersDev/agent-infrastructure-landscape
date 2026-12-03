#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
carry_intake_branch.py — copy the records an intake bot branch adds onto the
current checkout, for when the bot researched a submission but couldn't open
its PR (or its branch is too far behind main to merge cleanly).

It reads data/landscape.json from each given git ref, takes the records whose
ids aren't in the working copy, appends them, and canonicalises. Then run
`make build && make validate && make lint` and review every filled cell
before opening the PR (docs/operations/RUNBOOK.md, "A bot researched a
submission but couldn't open the PR").

    git fetch origin intake/444-mnemoverse
    python3 scripts/carry_intake_branch.py origin/intake/444-mnemoverse
"""
from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
LANDSCAPE = ROOT / "data" / "landscape.json"


def records_at(ref: str) -> list[dict]:
    raw = subprocess.check_output(["git", "show", f"{ref}:data/landscape.json"], cwd=ROOT)
    return json.loads(raw)["records"]


def main(refs: list[str]) -> int:
    if not refs:
        print(__doc__.strip().splitlines()[-1], file=sys.stderr)
        return 2
    data = json.loads(LANDSCAPE.read_text())
    have = {r["id"] for r in data["records"]}
    added = []
    for ref in refs:
        new = [r for r in records_at(ref) if r["id"] not in have]
        if not new:
            print(f"{ref}: no records missing from the working copy")
        for r in new:
            data["records"].append(r)
            have.add(r["id"])
            added.append((ref, r["id"], r["name"]))
    if not added:
        return 1
    LANDSCAPE.write_text(json.dumps(data, indent=2, ensure_ascii=False) + "\n")
    sys.path.insert(0, str(ROOT / "scripts"))
    import apply_reverify  # noqa: E402

    apply_reverify.canonicalize()
    for ref, rid, name in added:
        print(f"added {rid} ({name}) from {ref}")
    print("next: make build && make validate && make lint, then review every filled cell")
    return 0


if __name__ == "__main__":
    sys.exit(main(sys.argv[1:]))

# SPDX-License-Identifier: Apache-2.0
"""Checks on the memory and vector price files.

1. Every `record` names a catalog record. Prices attach to stack picks by
   record id, so a renamed or merged record would silently lose its price.
2. Plans with an included allowance are listed smallest first. The estimators
   take the first plan that fits, so a larger plan listed first would be
   chosen over a cheaper one.

Run: python3 scripts/test_pricing_records.py
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ids = {r["id"] for r in json.loads((ROOT / "data/landscape.json").read_text())["records"]}
failures = 0
for name in ("memory.json", "vector.json"):
    for v in json.loads((ROOT / "data/pricing" / name).read_text())["vendors"]:
        rec = v.get("record")
        if not rec:
            print(f"FAIL: {name}: {v['system']} has no record id")
            failures += 1
        elif rec not in ids:
            print(f"FAIL: {name}: {v['system']} points at unknown record {rec}")
            failures += 1
CAPS = ("adds", "retrievals", "credits", "tokens", "agents", "storage_gb", "write_units", "read_units")
for name in ("memory.json", "vector.json"):
    for v in json.loads((ROOT / "data/pricing" / name).read_text())["vendors"]:
        capped = [p for p in v.get("plans", []) if any(k in p for k in CAPS) and "usd" in p]
        for a, b in zip(capped, capped[1:]):
            worse = [k for k in ("usd",) + CAPS if k in a and k in b and b[k] < a[k]]
            if worse:
                print(f"FAIL: {name}: {v['system']}: plan {b['name']} is listed after {a['name']} but is smaller in {', '.join(worse)}")
                failures += 1
print(f"pricing records: {failures} failures")
sys.exit(1 if failures else 0)

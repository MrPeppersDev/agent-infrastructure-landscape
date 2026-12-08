# SPDX-License-Identifier: Apache-2.0
"""Every `record` in the memory and vector price files names a catalog record.

Prices attach to stack picks by record id, so a renamed or merged record
would silently lose its price. Run: python3 scripts/test_pricing_records.py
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
print(f"pricing records: {failures} failures")
sys.exit(1 if failures else 0)

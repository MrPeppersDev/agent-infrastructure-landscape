#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
Regression test for scripts/cron_vendor_price_sweep.py.

Two bugs: host normalisation used str.lstrip("www."), which strips
characters (so "wandb.ai" lost its "w"), and the row cap was applied before
the pricing-page lookup, so unmapped rows used up the whole budget.

    python3 scripts/test_vendor_price_sweep.py
"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import cron_vendor_price_sweep as sweep  # noqa: E402


def main() -> int:
    fails: list[str] = []

    # (a) host normalisation: a prefix is removed, not a character set.
    saved = dict(sweep.VENDOR_PRICING_PAGES)
    sweep.VENDOR_PRICING_PAGES.update({
        "weaviate.io": "https://weaviate.io/pricing",
        "wandb.ai": "https://wandb.ai/site/pricing",
    })
    try:
        for url, want in [
            ("https://www.weaviate.io/", "https://weaviate.io/pricing"),
            ("https://wandb.ai/x", "https://wandb.ai/site/pricing"),
            ("https://www.wandb.ai/x", "https://wandb.ai/site/pricing"),
            ("https://www.x.ai/api", saved["x.ai"]),
            ("https://unknown.example/", None),
        ]:
            got = sweep.lookup_pricing_page(url)
            if got != want:
                fails.append(f"lookup_pricing_page({url!r}) = {got!r}, want {want!r}")
    finally:
        sweep.VENDOR_PRICING_PAGES.clear()
        sweep.VENDOR_PRICING_PAGES.update(saved)

    # (b) the cap applies to rows that have a pricing page, not to all rows.
    real_host = next(iter(sweep.VENDOR_PRICING_PAGES))
    hosted = [{"id": f"u{i}", "url": f"https://unmapped{i}.example/"} for i in range(30)]
    hosted.append({"id": "mapped-a", "url": f"https://{real_host}/"})
    hosted.append({"id": "mapped-b", "url": f"https://www.{real_host}/"})
    hosted.append({"id": "mapped-c", "url": f"https://{real_host}/c"})
    got_ids = [r["id"] for r, _page in sweep.rows_to_check(hosted, 2)]
    if got_ids != ["mapped-a", "mapped-b"]:
        fails.append(f"rows_to_check cap: got {got_ids}, want ['mapped-a', 'mapped-b']")
    if sweep.rows_to_check([{"id": "n", "url": None}], 5):
        fails.append("rows_to_check should skip rows without a url")

    for f in fails:
        print("FAIL:", f)
    print(f"vendor price sweep: {len(fails)} failures")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

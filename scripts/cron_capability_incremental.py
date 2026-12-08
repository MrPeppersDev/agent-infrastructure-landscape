#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
cron_capability_incremental.py — re-score `capability_composite_score` for
rows whose `capability_benchmark_sources` cell changed in the past 24h.

Phase 2 / Gate 6 (issue #100). Companion workflow:
`.github/workflows/capability-incremental.yml`.

What "changed in the past 24h" means
------------------------------------

For each row with a populated `capability-benchmark-sources` cell, the
script asks three questions in priority order:

1. Does `_provenance[capability-benchmark-sources].scraped_at` (or
   `edited_at` / `generated_at`) fall in the past 24h? If yes — affected.
2. (Removed 2026-12-02: the row's `last_verified_at` used to count, so
   every re-verified or newly added row was pinned even when this cell
   hadn't changed — #500–#505.)
3. Otherwise, does `git log --since=24h -p data/landscape.json` show
   the row id in a diff hunk that also touches `capability-benchmark-sources`?
   If yes — affected.

Only cells holding cited benchmark data are pinned (`has_benchmark_data`):
unverified LLM estimates, "not applicable" notes and empty placeholders
can't justify a re-score, so they never open a PR.

Step 3 is the cheap-but-imprecise fallback. The Python implementation
greps the diff for the row id and the cell slug appearing within the
same hunk. False positives are tolerable — they just cause a no-op
auto-PR that the reviewer closes.

Scoring
-------

The recommender consumes the existing `capability-composite-score` cell
value verbatim — there is **no** in-script formula for "what should the
score be?" Phase 2 / Gate 1 backfilled scores from benchmarks via LLM
prompts, but live re-scoring requires a benchmark-data pipeline that
doesn't exist yet. So this script's job for now is to **detect** affected
rows and open an auto-PR that records *which* benchmark-source field
changed and parks the score question for human review.

Per spec §5: "Every daily run produces auto-PRs or auto-issues — never
direct writes to data/landscape.json." This script writes nothing to the
catalog. It opens a draft PR with a placeholder JSON diff (no-op) and a
PR body that includes the benchmark-sources delta.

Usage
-----

    python3 scripts/cron_capability_incremental.py [--dry-run]
"""

from __future__ import annotations

import argparse
import datetime as dt
import json
import os
import re
import subprocess
import sys
from pathlib import Path
from typing import Any

ROOT = Path(__file__).resolve().parent.parent
LANDSCAPE = ROOT / "data" / "landscape.json"
CELL_SLUG = "capability-benchmark-sources"
SCORE_SLUG = "capability-composite-score"


def load_landscape() -> dict[str, Any]:
    return json.loads(LANDSCAPE.read_text(encoding="utf-8"))


def iso_within_24h(iso: str | None, today: dt.datetime, hours: int = 24) -> bool:
    if not iso:
        return False
    try:
        # Accept date-only or full ISO.
        if "T" in iso:
            t = dt.datetime.fromisoformat(iso.replace("Z", "+00:00"))
        else:
            t = dt.datetime.fromisoformat(iso + "T00:00:00+00:00")
    except ValueError:
        return False
    delta = today - t
    return delta.total_seconds() < hours * 3600 and delta.total_seconds() >= 0


def per_cell_changed_at(record: dict[str, Any]) -> str | None:
    prov = (record.get("_provenance") or {}).get(CELL_SLUG)
    if not prov:
        return None
    # CellProvenance variants — try each timestamp key.
    for key in ("scraped_at", "edited_at", "generated_at"):
        ts = prov.get(key)
        if ts:
            return ts
    return None


def affected_via_git(today: dt.datetime, hours: int = 24) -> set[str]:
    """Run `git log --since=24h -p data/landscape.json` and find row ids
    whose hunks also touched the capability-benchmark-sources cell.
    """
    since = (today - dt.timedelta(hours=hours)).strftime("%Y-%m-%dT%H:%M:%S")
    try:
        proc = subprocess.run(
            ["git", "log", f"--since={since}", "-p", "--", "data/landscape.json"],
            capture_output=True, text=True, cwd=str(ROOT),
        )
    except Exception as e:  # noqa: BLE001
        print(f"cron_capability_incremental: git log failed: {e}", file=sys.stderr)
        return set()
    if proc.returncode != 0 or not proc.stdout:
        return set()

    affected: set[str] = set()
    current_id: str | None = None
    seen_cell_in_record = False
    for line in proc.stdout.splitlines():
        # rough heuristic: track the most-recently-seen "id" line; flag if a
        # capability-benchmark-sources line appears within ~200 lines of it.
        stripped = line.strip()
        if (stripped.startswith('"id":') or stripped.startswith('+"id":') or
                stripped.startswith('-"id":')):
            # parse the JSON-string value
            try:
                _, val = stripped.lstrip("+-").split(":", 1)
                val = val.strip().rstrip(",").strip('"')
                current_id = val
                seen_cell_in_record = False
            except ValueError:
                current_id = None
        elif CELL_SLUG in stripped and current_id and not seen_cell_in_record:
            affected.add(current_id)
            seen_cell_in_record = True
    return affected


PLACEHOLDER = re.compile(r"^\s*(\(llm unverified\)|not applicable|n/a|none|unknown|searched not found)", re.I)
NO_BENCHMARK = re.compile(r"no specific benchmark|general capability estimate", re.I)


def has_benchmark_data(record: dict[str, Any]) -> bool:
    """True when the sources cell holds cited benchmark data a human could
    re-score from: real-data status or a verified provenance, a value that
    isn't a placeholder, and a citation URL."""
    cell = (record.get("cells") or {}).get(CELL_SLUG) or {}
    value = str(cell.get("value") or "")
    if not value or PLACEHOLDER.search(value) or NO_BENCHMARK.search(value):
        return False
    prov = (record.get("_provenance") or {}).get(CELL_SLUG) or {}
    if prov.get("source") == "llm" and not prov.get("verified"):
        return False
    return bool(cell.get("citation")) and (cell.get("status") == "real-data" or prov.get("verified") is True)


def find_affected(today: dt.datetime, hours: int = 24) -> list[dict[str, Any]]:
    """Return list of records whose capability-benchmark-sources changed
    in the past `hours` hours. Each entry is the raw record (used by the PR body).
    """
    data = load_landscape()
    records = data.get("records") or []

    affected_ids: set[str] = set()
    for rec in records:
        cells = rec.get("cells") or {}
        bs = cells.get(CELL_SLUG) or {}
        if not bs.get("value"):
            continue
        # 1. per-cell timestamp
        ts = per_cell_changed_at(rec)
        if iso_within_24h(ts, today, hours):
            affected_ids.add(rec["id"])

    # 3. git fallback (cell-level hunks)
    affected_ids.update(affected_via_git(today, hours))

    return [r for r in records if r.get("id") in affected_ids and has_benchmark_data(r)]


# ---------------------------------------------------------------------------
# PR rendering
# ---------------------------------------------------------------------------


def render_pr_body(record: dict[str, Any]) -> str:
    cells = record.get("cells") or {}
    bs = cells.get(CELL_SLUG, {})
    score_cell = cells.get(SCORE_SLUG, {})
    prov = (record.get("_provenance") or {}).get(CELL_SLUG, {})

    lines = [
        f"## Auto-PR — capability re-score request for `{record['id']}`",
        "",
        f"Row **{record.get('name','?')}** had its `{CELL_SLUG}` cell change recently. "
        "Phase 2 / Gate 6 (issue #100) requires a re-score review — the recommender "
        f"reads `{SCORE_SLUG}` verbatim, so a sources change should be reflected in the "
        "score (or explicitly noted as not).",
        "",
        "### Current state",
        "",
        f"- `{CELL_SLUG}`:",
        "  ```",
        f"  {bs.get('value','(empty)')[:500]}",
        "  ```",
        f"- `{SCORE_SLUG}`: `{score_cell.get('value','(empty)')}`",
        f"- provenance: source=`{prov.get('source','?')}` verified=`{prov.get('verified','?')}`",
        "",
        "### Proposed change",
        "",
        "_No automatic numeric change applied — this PR is a **review pin**. "
        "Live benchmark re-scoring is Gate 8's responsibility; for now the maintainer "
        "should either:_",
        "",
        "- update the score manually if the new sources warrant it, or",
        "- close this PR with a comment if the sources change is cosmetic.",
        "",
        "_Auto-opened by `scripts/cron_capability_incremental.py` "
        "(Phase 2 / Gate 6). Daily runs move signal, not state._",
    ]
    return "\n".join(lines)


TITLE_PREFIX = "capability-incremental: review "


def handled_from_prs(prs: list[dict[str, Any]], since: dt.datetime) -> set[str]:
    """Row ids that already have a review PR (open, merged or closed)
    created at or after `since`. Title format: `<prefix><id> (<date>)`."""
    handled: set[str] = set()
    for pr in prs:
        title = str(pr.get("title") or "")
        if not title.startswith(TITLE_PREFIX) or " (" not in title:
            continue
        try:
            created = dt.datetime.fromisoformat(str(pr.get("createdAt")).replace("Z", "+00:00"))
        except ValueError:
            continue
        if created >= since:
            handled.add(title[len(TITLE_PREFIX):].rsplit(" (", 1)[0])
    return handled


def list_handled(since: dt.datetime) -> set[str]:
    """Ask GitHub which rows already got a review PR since `since`. On any
    failure return an empty set: the PR-title dedupe in open_pr_for still
    stops same-day duplicates."""
    proc = subprocess.run(
        ["gh", "pr", "list", "--state", "all", "--limit", "500",
         "--search", f"\"{TITLE_PREFIX.strip()}\" in:title",
         "--json", "title,createdAt"],
        capture_output=True, text=True, cwd=str(ROOT),
    )
    if proc.returncode != 0:
        print(f"cron_capability_incremental: gh pr list failed: {proc.stderr.strip()}", file=sys.stderr)
        return set()
    try:
        return handled_from_prs(json.loads(proc.stdout or "[]"), since)
    except json.JSONDecodeError:
        return set()


def split_by_cap(affected: list[dict[str, Any]], handled: set[str], max_emit: int):
    """Drop rows that already have a PR, then split into (emit, left_over)."""
    pending = [r for r in affected if r["id"] not in handled]
    return pending[:max_emit], pending[max_emit:]


# ---------------------------------------------------------------------------
# Branch + PR side-effects
# ---------------------------------------------------------------------------


def open_pr_for(record: dict[str, Any], today: dt.date, dry_run: bool) -> None:
    rec_id = record["id"]
    branch = f"capability-incremental/{today.isoformat()}/{rec_id}"
    title = f"capability-incremental: review {rec_id} ({today.isoformat()})"
    body = render_pr_body(record)

    if dry_run:
        print(f"[dry-run] would open PR: {title}")
        return

    # Dedupe — if an open PR with this exact title already exists, skip.
    existing = subprocess.run(
        ["gh", "pr", "list", "--state", "open",
         "--search", f"\"{title}\" in:title", "--json", "number", "--jq", "length"],
        capture_output=True, text=True, cwd=str(ROOT),
    )
    if existing.returncode == 0 and existing.stdout.strip() not in ("", "0"):
        print(f"skip: already-open PR for {rec_id}")
        return

    # Create branch + empty commit + PR. Empty commit keeps the PR as a
    # review-pin without touching landscape.json (signal not state).
    subprocess.run(["git", "checkout", "-b", branch], capture_output=True, text=True, cwd=str(ROOT))
    subprocess.run(
        ["git", "commit", "--allow-empty", "-m",
         f"capability-incremental: review pin for {rec_id}\n\n{title}"],
        capture_output=True, text=True, cwd=str(ROOT),
    )
    subprocess.run(["git", "push", "-u", "origin", branch], capture_output=True, text=True, cwd=str(ROOT))
    subprocess.run(
        ["gh", "pr", "create", "--title", title, "--body", body, "--draft"],
        capture_output=True, text=True, cwd=str(ROOT),
    )
    # Return to whatever branch we were on before; CI runs detached anyway.
    subprocess.run(["git", "checkout", "-"], capture_output=True, text=True, cwd=str(ROOT))


# ---------------------------------------------------------------------------
# Main
# ---------------------------------------------------------------------------


def run(args: argparse.Namespace) -> int:
    if args.today:
        today_dt = dt.datetime.fromisoformat(args.today + "T00:00:00+00:00")
    else:
        today_dt = dt.datetime.now(dt.timezone.utc)
    today = today_dt.date()

    # Look back --window-hours, not 24h: rows over the --max-emit cap on an
    # earlier run are still inside the window and get picked up, because rows
    # that already have a review PR are skipped.
    affected = find_affected(today_dt, args.window_hours)
    print(
        f"cron_capability_incremental: {len(affected)} row(s) affected "
        f"(window={args.window_hours}h, today={today.isoformat()}).",
        file=sys.stderr,
    )
    if args.output:
        args.output.write_text(
            json.dumps([{"id": r["id"], "name": r.get("name")} for r in affected], indent=2) + "\n",
            encoding="utf-8",
        )
    if not affected:
        return 0
    handled = set() if args.dry_run else list_handled(today_dt - dt.timedelta(hours=args.window_hours))
    emit, left_over = split_by_cap(affected, handled, args.max_emit)
    for rec in emit:
        open_pr_for(rec, today, args.dry_run)
    if left_over:
        print(
            f"cron_capability_incremental: capped at {args.max_emit}; "
            f"{len(left_over)} more will be picked up by the next run "
            f"(they stay in the {args.window_hours}h window and have no PR yet).",
            file=sys.stderr,
        )
    return 0


def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    p = argparse.ArgumentParser(description=__doc__,
                                formatter_class=argparse.RawDescriptionHelpFormatter)
    p.add_argument("--today", default=None,
                   help="Override today (ISO date). Default: actual UTC today.")
    p.add_argument("--max-emit", type=int, default=20,
                   help="Cap on PRs opened per run (default: 20).")
    p.add_argument("--window-hours", type=int, default=168,
                   help="Look-back window for changed cells (default: 168 = 7 days). "
                        "Wider than a day so rows over --max-emit are seen again.")
    p.add_argument("--output", type=Path, default=None,
                   help="Optional: write JSON list of affected rows to PATH.")
    p.add_argument("--dry-run", action="store_true",
                   help="Do full compute, but skip every git/gh side-effect.")
    return p.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    return run(parse_args(argv))


if __name__ == "__main__":
    sys.exit(main())

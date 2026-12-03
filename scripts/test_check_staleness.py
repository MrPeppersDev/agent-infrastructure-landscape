# SPDX-License-Identifier: Apache-2.0
"""
test_check_staleness.py — unit tests for scripts/check_staleness.py.

Focus: the reserved-namespace guard in extract_repo (#168), which stops
github.com product/docs routes (features/, copilot/, …) from being parsed
as `owner/repo` and 404-flagged as abandoned.

Run:  python3 scripts/test_check_staleness.py
"""

from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
from check_staleness import extract_repo, is_paper, known_lifecycle, not_found_entry, sort_key  # noqa: E402
import _staleness_issue_bodies as bodies  # noqa: E402


def _rec(citation=None, url=None, value=None):
    return {"cells": {"gh": {"citation": citation, "value": value}}, "url": url}


def test_arxiv_records_are_papers():
    assert is_paper({"id": "lora--arxiv-2106-09685", "url": "https://arxiv.org/abs/2106.09685"})
    assert is_paper({"id": "x", "url": "https://openreview.net/forum?id=abc"})
    assert not is_paper({"id": "mem0--mem0-ai", "url": "https://mem0.ai"})


def test_recorded_lifecycle_is_skipped():
    idx = {"records": {"a": {"status": "maintenance"}, "b": {"status": "active"}}}
    assert known_lifecycle("a", idx) == "maintenance"
    assert known_lifecycle("b", idx) is None
    assert known_lifecycle("missing", idx) is None


def test_real_repo_from_citation():
    got = extract_repo(_rec(citation="https://github.com/openai/retro"))
    assert got == ("openai", "retro", "https://github.com/openai/retro"), got


def test_real_repo_strips_trailing_path_and_git():
    assert extract_repo(_rec(citation="https://github.com/danijar/crafter/tree/main"))[:2] == ("danijar", "crafter")
    assert extract_repo(_rec(citation="https://github.com/allenai/RL4LMs.git"))[:2] == ("allenai", "RL4LMs")


def test_reserved_features_copilot_is_not_a_repo():
    # github-copilot-agent-mode: url is github.com/features/copilot (#168 false positive)
    assert extract_repo(_rec(url="https://github.com/features/copilot")) is None


def test_reserved_copilot_route_is_not_a_repo():
    # github-copilot-custom-instructions: gh citation github.com/copilot/customizing-copilot
    assert extract_repo(_rec(citation="https://github.com/copilot/customizing-copilot")) is None


def test_reserved_is_skipped_but_real_candidate_still_wins():
    # If a reserved URL and a real repo are both present, the real repo is returned.
    rec = _rec(citation="https://github.com/features/copilot",
               url="https://github.com/octocat/Hello-World")
    assert extract_repo(rec) == ("octocat", "Hello-World", "https://github.com/octocat/Hello-World")


def test_reserved_matching_is_case_insensitive():
    assert extract_repo(_rec(citation="https://github.com/Features/Copilot")) is None


def test_no_github_url_returns_none():
    assert extract_repo(_rec(url="https://magnitude.run/")) is None



def test_not_found_has_no_invented_day_count():
    e = not_found_entry({"id": "x--y", "name": "X"}, "https://github.com/a/b")
    assert e["severity"] == "not-found" and e["days_since"] is None, e


def test_not_found_sorts_first_and_handles_missing_days():
    rows = [
        {"severity": "stale", "days_since": 400},
        not_found_entry({"id": "n"}, "u"),
        {"severity": "abandoned", "days_since": 900},
    ]
    assert [r["severity"] for r in sorted(rows, key=sort_key)] == ["not-found", "abandoned", "stale"]


def test_not_found_issue_title_says_so():
    assert bodies.issue_title(not_found_entry({"id": "x--y"}, "u")) == "stale-row: x--y (repository not found)"
    assert bodies.issue_title({"id": "x--y", "severity": "stale", "days_since": 400}) == "stale-row: x--y (stale, 400d since last commit)"


def test_issue_bodies_render_both_kinds(tmp=None):
    import json, tempfile, pathlib
    with tempfile.TemporaryDirectory() as td:
        rep = pathlib.Path(td) / "r.json"
        rep.write_text(json.dumps([not_found_entry({"id": "n--a", "name": "N"}, "https://github.com/a/b"),
                                   {"id": "s--b", "name": "S", "repo": "https://github.com/c/d", "last_commit": "2024-01-01",
                                    "days_since": 800, "severity": "abandoned", "signal": "github-api 2024-01-01"}]))
        assert bodies.main(["x", str(rep), td]) == 0
        nf = (pathlib.Path(td) / "0.md").read_text()
        ab = (pathlib.Path(td) / "1.md").read_text()
        assert "Days since last commit" not in nf and "repository wasn't found" in nf and "moved" in nf, nf[:400]
        assert "**Days since last commit:** 800" in ab, ab[:400]


def main():
    tests = [v for k, v in sorted(globals().items()) if k.startswith("test_") and callable(v)]
    failed = 0
    for t in tests:
        try:
            t()
            print(f"  PASS {t.__name__}")
        except AssertionError as e:
            failed += 1
            print(f"  FAIL {t.__name__}: {e}")
    print(f"\n{len(tests) - failed}/{len(tests)} passed")
    sys.exit(1 if failed else 0)


if __name__ == "__main__":
    main()

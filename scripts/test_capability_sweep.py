#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""Offline tests for capability_sweep.py's stdlib paths (#128/#129): the
benchmark-mention parser, URL extraction and the benchmark-maxima refresh.
Run: python3 scripts/test_capability_sweep.py"""
from __future__ import annotations

import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))
import capability_sweep as cs  # noqa: E402

FAMILIES = {"swe-bench-verified": "code", "aider-polyglot": "code", "osworld": "agentic", "ruler": "longcontext"}

CELL = (
    "swe-bench-verified: 80.9% (Claude Opus 4.5, 2025-11-24) https://www.anthropic.com/news/claude-opus-4-5 · "
    "osworld 66.3% (Claude Opus 4.5, 2025-11-24) https://www.anthropic.com/news/claude-opus-4-5 · "
    "aider-polyglot: 89.0% (2025-11) https://aider.chat/docs/leaderboards/ · "
    "mmlu: 92.0% (excluded family) https://example.org/x"
)


def test_parse_scores_whole_numbers() -> None:
    got = [(o.id, o.score, o.family) for o in cs.parse_naive_observations(CELL, FAMILIES)]
    assert got == [
        ("swe-bench-verified", 80.9, "code"),
        ("osworld", 66.3, "agentic"),
        ("aider-polyglot", 89.0, "code"),
    ], got


def test_parse_variants() -> None:
    assert [(o.id, o.score) for o in cs.parse_naive_observations("SWE-bench Verified: 74.4%", FAMILIES)] == [("swe-bench-verified", 74.4)]
    assert [(o.id, o.score) for o in cs.parse_naive_observations("RULER ~ 95%", FAMILIES)] == [("ruler", 95.0)]
    assert cs.parse_naive_observations("general capability estimate — no specific benchmark", FAMILIES) == []


def test_canonical_ids_fold_versions_and_variants() -> None:
    fam = dict(FAMILIES, **{"osworld-2": "agentic", "terminal-bench": "agentic", "terminal-bench-2": "agentic",
                            "tau-bench": "agentic", "longbench": "longcontext", "longbench-v2": "longcontext"})
    excluded = frozenset({"arc-agi", "arc-agi-2", "hle", "terminal-bench-3", "terminal-bench-hard"})
    cases = {
        "swe-bench-verified": "swe-bench-verified",
        "SWE-Bench Verified": "swe-bench-verified",
        "osworld-2.1": "osworld-2",
        "OSWorld 2.0": "osworld-2",
        "OSWorld V2.1": "osworld-2",
        "osworld-verified": "osworld",
        "terminal-bench-4.0": "terminal-bench",
        "Terminal-Bench 2.1": "terminal-bench-2",
        "Terminal-Bench 3.0": None,
        "terminal-bench-hard": None,
        "tau-bench-telecom": "tau-bench",
        "arc-agi-2": None,
        "hle-diamond": None,
        "longbench-v2": "longbench-v2",
        "swe-bench": None,
        "swe": None,
    }
    got = {k: cs.canonical_benchmark_id(k, fam, excluded) for k in cases}
    assert got == cases, {k: (got[k], v) for k, v in cases.items() if got[k] != v}
    # The regex path uses the same folding.
    parsed = [(o.id, o.score) for o in cs.parse_naive_observations(
        "osworld-2.1: 81.8% · terminal-bench-4.0: 66.0% · terminal-bench-3.0: 30.0% · hle: 67.7%", fam, excluded=excluded)]
    assert parsed == [("osworld-2", 81.8), ("terminal-bench", 66.0)], parsed
    # The real file: every excluded id resolves to None, every classified id to itself.
    real_fam, real_excl = cs.load_benchmark_families(), cs.load_excluded_benchmark_ids()
    assert real_excl and not (set(real_fam) & real_excl)
    assert all(cs.canonical_benchmark_id(k, real_fam, real_excl) == k for k in real_fam)
    assert all(cs.canonical_benchmark_id(k, real_fam, real_excl) is None for k in real_excl)
    assert cs.canonical_benchmark_id("Terminal-Bench-Science 0.1", real_fam, real_excl) is None


def test_extract_urls_and_placeholders() -> None:
    assert cs.extract_urls(CELL) == [
        "https://www.anthropic.com/news/claude-opus-4-5",
        "https://aider.chat/docs/leaderboards/",
        "https://example.org/x",
    ]
    assert cs.is_placeholder_text("not applicable — hardware maker")
    assert not cs.is_placeholder_text(CELL)


def test_maxima_from_catalog_cells() -> None:
    records = [
        {"id": "a", "cells": {"capability-benchmark-sources": {"value": CELL}}},
        {"id": "b", "cells": {"capability-benchmark-sources": {"value": "swe-bench-verified: 85.0% (x) https://e.org · osworld: 61.0% https://e.org"}}},
        {"id": "c", "cells": {"capability-benchmark-sources": {"value": "not applicable — robot maker"}}},
        {"id": "d", "cells": {}},
        # An estimate without a source URL must not move a ceiling.
        {"id": "e", "cells": {"capability-benchmark-sources": {"value": "SWE-bench Verified ~99% (2026), inherits frontier model"}}},
    ]
    got = cs.compute_benchmark_maxima(records, FAMILIES)
    assert list(got) == ["aider-polyglot", "osworld", "swe-bench-verified"], list(got)
    assert got["swe-bench-verified"] == {"max": 85.0, "min": 0.0, "rows": 2, "top_row": "b"}, got["swe-bench-verified"]
    assert got["osworld"] == {"max": 66.3, "min": 0.0, "rows": 2, "top_row": "a"}
    assert got["aider-polyglot"]["rows"] == 1


if __name__ == "__main__":
    test_parse_scores_whole_numbers()
    test_parse_variants()
    test_canonical_ids_fold_versions_and_variants()
    test_extract_urls_and_placeholders()
    test_maxima_from_catalog_cells()
    print("capability_sweep: parser, URL extraction and maxima refresh ok")

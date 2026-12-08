#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
Regression test for the release-watch filter (scripts/model_release_watch.py).

Fixtures are real feed titles from the issues the bot opened in November
2026: the 37 closed as out of scope on 2026-11-30 must be rejected, and the
clear agent-infrastructure releases must still be accepted.

    python3 scripts/test_model_release_watch.py
"""
from __future__ import annotations

import calendar
import sys
import time
from pathlib import Path
from types import SimpleNamespace

sys.path.insert(0, str(Path(__file__).resolve().parent))
import model_release_watch as mrw  # noqa: E402

NOW = calendar.timegm((2026, 11, 30, 12, 0, 0))

REJECT = [  # closed 2026-11-30 as out of scope
    "Rewarding defenders with bigger bug bounties",
    "DevRev delivers autonomous self-service with GPT-6.1 Sol",
    "Introducing Images 2.6",
    "The Wizard of Open Weights: Chris Alexiuk Makes AI Easy With Open Models",
    "‘Hogwarts Legacy’ Gets a Magical NVIDIA DLSS 5 Upgrade on GeForce NOW",
    "WhatsApp Events Brings People Together Beyond the Group Chat",
    "Merge builds product and business tools with OpenAI technology",
    "Give Your Muse a Voice",
    "How NVIDIA Open Source Tools Are Helping Researchers Build Next-Generation 6G Networks",
    "Design the Muse App, Just for You",
    "ChatGPT Enterprise now available in AWS Marketplace",
    "Introducing Businesses in ChatGPT",
    "Using GPT-4 to deliver a new customer service standard",
    "Fine-tuning GPT-4o webinar",
    "Introducing ChatGPT Wallet",
    "A step toward defining the Standard Model on a lattice",
    "More ways to move care forward with ChatGPT for Healthcare",
    "The King’s Trust and OpenAI launch £1m partnership",
    "NVIDIA Sweeps MLPerf Training and Endpoints as Vera Rubin Debuts With Leading Performance",
    "At Holiday Extras, dots get to work before anyone asks",
    "NVIDIA DGX Spark Developer Kit Turns a Desk Into a Supercomputing Lab",
    "Introducing Direct: An App Just for Messaging",
    "Introducing OpenAI for Chile",
    "Astra for Law leads in legal intelligence",
    "How VistaPrint helps small businesses get the word out",
    "Introducing ChatGPT for Sales",
    "The Gemini app is now available on lower-memory Android devices.",
    "Meta Welcomes Loblaw as First Canadian Retail Partner to Muse",
    "Forum, a Dedicated App for Facebook Groups, Is Now Available in Indonesia",
    "Meta premieres India’s First Government-Led Microdrama Series on Scams Awareness",
    "Hebbia sees improvements in financial research with GPT-6 Astra",
    "Advancing Science Together: Highlights From the Open Source AI For Science Summit",
    "Researchers Are Using Meta’s Open-Weight AI Models to Transform Medicine",
    "Richpanel helps companies automate 50% of support in 30 days",
    "GPT-6 models demonstrate intrinsic protein-design capabilities",
    "Clay helps sales teams win with Codex and ChatGPT",
    "Instagram for TV Comes to India, Introducing New Ways to Watch Reels Together",
    # filed 2026-11-30 / 12-01, closed 2026-12-02
    "We're rolling out a new model training control for Search Services History.",
    "‘KING’ Shah Rukh Khan at House of Instagram: Storytelling Lessons, Creative Risk",
    "NVIDIA Advances Wireless Networks as Platforms for Physical AI",
    "New Ways to Find, Start, and Join Communities on Threads",
]

ACCEPT = [  # kept open: model, API, agent and open-source releases
    "Introducing GPT-6.2 Astra and Sol",
    "Introducing Tool Retrieval in the Gemini API",
    "GPT‑6 Cyber: Advancing the frontier of aligned cybersecurity agents",  # U+2011 hyphen, as in the feed
    "Gemini Omni 1.2 Flash: Fast and cost-effective with longer clips",
    "NVIDIA Expands Open Source Commitment With OpenShell Donation and New AI Infrastructure",
    "Introducing Muse in the UK: A Personal AI Agent You Control",
    "NVIDIA Announces Model Risk Bench to Help Identify and Mitigate Safety Risks",
]


def entry(title: str, days_old: float = 1, summary: str = "") -> SimpleNamespace:
    return SimpleNamespace(title=title, summary=summary, published_parsed=time.gmtime(NOW - days_old * 86400))


def check_cap_keeps_unopened_entry_unseen() -> list[str]:
    """The entry that hits max_emit must stay unseen so a later run opens it."""
    import types
    fails: list[str] = []
    titles = ["Introducing GPT-6.2 Astra and Sol", "Introducing Tool Retrieval in the Gemini API",
              "Gemini Omni 1.2 Flash: Fast and cost-effective with longer clips"]
    now_t = time.gmtime()
    entries = [SimpleNamespace(id=f"e{i}", title=t, summary="", published_parsed=now_t)
               for i, t in enumerate(titles)]
    fake = types.ModuleType("feedparser")
    fake.parse = lambda url: SimpleNamespace(bozo=False, entries=entries)
    saved_fp, saved_open = sys.modules.get("feedparser"), mrw.open_issue
    sys.modules["feedparser"] = fake
    mrw.open_issue = lambda *a, **k: True
    try:
        feed = {"url": "https://example.test/feed", "vendor": "Example"}
        seen, opened = mrw.process_feed(feed, set(), prime_only=False, dry_run=True,
                                        max_emit=2, emitted_so_far=0)
        if opened != 2:
            fails.append(f"cap: expected 2 opened, got {opened}")
        if "e2" in seen:
            fails.append("cap: third entry was marked seen although never opened")
        seen2, opened2 = mrw.process_feed(feed, seen, prime_only=False, dry_run=True,
                                          max_emit=2, emitted_so_far=0)
        if opened2 != 1 or "e2" not in seen2:
            fails.append(f"cap: second run should open the third entry (opened={opened2})")
    finally:
        mrw.open_issue = saved_open
        if saved_fp is None:
            sys.modules.pop("feedparser", None)
        else:
            sys.modules["feedparser"] = saved_fp
    return fails


def main() -> int:
    fails = []
    fails += check_cap_keeps_unopened_entry_unseen()
    for t in REJECT:
        if mrw.is_release_shaped(entry(t), now=NOW):
            fails.append(f"should reject: {t}")
    for t in ACCEPT:
        if not mrw.is_release_shaped(entry(t), now=NOW):
            fails.append(f"should accept: {t}")
    if mrw.is_release_shaped(entry("Introducing GPT-6.2 Astra and Sol", days_old=45), now=NOW):
        fails.append("should reject posts older than MAX_AGE_DAYS")
    if not mrw.is_release_shaped(SimpleNamespace(title="Introducing GPT-6.2 Astra and Sol", summary=""), now=NOW):
        fails.append("should accept an undated entry")
    for f in fails:
        print("FAIL:", f)
    print(f"release-watch filter: {len(REJECT)} rejects, {len(ACCEPT)} accepts, {len(fails)} failures")
    return 1 if fails else 0


if __name__ == "__main__":
    sys.exit(main())

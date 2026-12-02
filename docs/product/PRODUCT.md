# Product

This page says what the AI Agent Stack catalog is for, who it's for, what it deliberately doesn't do, and how we'll know it's working. It is the reference for specs: every spec's "Users" section points at a persona here. Last reviewed 2026-11-30.

## Vision

An engineer building an AI agent can choose, check and keep current every layer of their stack (model, framework, memory, retrieval, tools, guardrails, evals, hosting) from one source whose every fact links to a primary source and a date.

## Problem

- The agent stack changes fast. Between 2025 and November 2026 the catalog recorded 54 acquisitions, 23 renames, 15 shutdowns and 24 archived repositories among 1,000 systems (stack index, 2026-11-03). Most of these don't break a build; they surface later as a pricing change, a hosted tier switching off, or an unmaintained dependency.
- The comparison material engineers find is mostly vendor-written or one-off: landscape maps updated quarterly at best, blog posts that rank their own product. Few cite sources or dates.
- Existing checkers cover one slice: model-name deprecations, or security vulnerabilities in packages. None we found covers lifecycle events (acquired, renamed, shut down) across every layer, with citations ([competitor scan](#competitors), 2026-11-30).

## Personas

None of these has been validated with users yet. Evidence so far: 9 GitHub stars, 25 npm downloads in 30 days, 5 vendor submissions, no feedback through the site's forms (2026-11-30). The research plan below is how each gets confirmed or dropped.

| ID | Persona | Job to be done | Main surfaces | Evidence |
|---|---|---|---|---|
| P1 | **Stack chooser**: engineer or tech lead starting an agent project | "Give me a defensible pick per layer, with reasons, that fit together" | `/build`, `/choose`, `plan_stack` | Hypothesis |
| P2 | **Stack maintainer**: team running an agent in production | "Tell me when something in my stack is acquired, renamed, shut down or drifts" | GitHub Action, `/check`, `/changes`, feeds | Hypothesis |
| P3 | **Coding agent** acting for P1 or P2 | Up-to-date facts past its training cutoff, as tool calls | MCP server, hosted endpoint, `context_pack` | Hypothesis |
| P4 | **Reviewer**: security, procurement, architecture board | "One sheet per vendor: licence, compliance, lifecycle, sources" | Security-review sheet, system pages | Hypothesis |
| P5 | **Vendor** | "List my product correctly and keep it current" | Intake and correction forms | **Observed**: 5 submissions, Nov 2026 |
| P6 | **Analyst or writer** | Trend data with sources | Dataset releases, `/api`, analyses | Hypothesis |

## Value proposition

What we offer that the alternatives don't, as of 2026-11-30:

1. **Every layer, one record format.** 1,000 systems across 38 sections, each with the same 99 cells, a tier and a lifecycle.
2. **A source and a date on every fact.** Secondary sources are capped at medium confidence; unknown stays visible ("not checked", "not published").
3. **Lifecycle events, not just deprecations.** Acquisitions, renames, shutdowns and archived repositories, with the date and the announcement.
4. **Answers fitted to the rest of your stack.** Picks and replacements rank by documented integrations with what you already run; adoption is only a tiebreaker.
5. **The same logic everywhere.** Web, MCP, hosted MCP, CLI and CI give the same answer (`docs/architecture/ARCHITECTURE.md` §2).

## Non-goals

- **Not a security scanner.** We don't scan for vulnerabilities (CVEs) or produce a full AI bill of materials; tools such as Cisco AI BOM, Mend AI-BOM and agent-bom do. We may export our lifecycle data to them.
- **Not a benchmark leaderboard.** We cite published benchmark results; we don't run our own model evaluations.
- **Not a marketplace or paid placement.** No vendor pays to be listed or ranked.
- **Not an exhaustive census.** The catalog is a curated, cited sample; scope rules are in `MAINTAINER.md` §1.

## Success metrics

| Metric | Source | Baseline (2026-11-30) | Target (2027-03-31) |
|---|---|---|---|
| Weekly site visitors | Cloudflare Web Analytics | Not measured (token not set) | Baseline set, then +50% |
| `landscape-mcp` downloads / 30 days | npm API, `/status` | 25 | 500 |
| Repos using the Action | GitHub code search for `agent-infrastructure-landscape@v1` | 0 (not yet released) | 25 |
| Hosted MCP requests / week | Cloudflare Worker analytics | Not measured | Baseline set |
| Outside submissions and corrections / month | Issues with intake or correction labels | 5 (Nov) | 15 |
| Median days from submission to merged PR | Issue and PR timestamps | 16+ (none merged yet) | ≤ 3 |
| Share of records verified in the last 6 months | Stack index, gate 6 | 100% of cells < 6 months | ≥ 90% |
| Data corrections reported by outsiders, accepted | Correction issues | 0 | Tracked, no target |

Adoption metrics measure reach. The quality metric that matters most is the last-but-one: if the data goes stale, nothing else holds.

## Competitors

Scan on 2026-11-30 (web search, competitors' READMEs and pages). Sources and details: [`research/2026-11-30-competitor-scan.md`](research/2026-11-30-competitor-scan.md).

| Category | Examples | Overlap | Our difference |
|---|---|---|---|
| CI checks for AI dependencies | AgenticPress check (on Marketplace), AI Sec Watch tools, AI model deprecation check, LLMIntel MCP | Action + CLI + MCP, "is my AI dependency deprecated?" | Every layer, not just model ids; acquisitions and renames; cited; replacements fitted to the stack |
| AI bills of materials | Cisco AI BOM, Mend AI-BOM, agent-bom | Inventory of a company's AI components | They inventory and scan for vulnerabilities; we judge lifecycle and fit. Possible data partner |
| Landscape maps and guides | StackOne's map (135 tools, quarterly), DevTools Stack Review guide, Atlan directory | "Which tool for which layer" | Ours is cited, dated and maintained by bots weekly, not a static article |

## Research plan

1. **Analytics**: page views and the most-used pages, once the beacon token is set.
2. **Five interviews**: the five vendors who submitted, plus people who starred the repo. Guide: [`research/interview-guide.md`](research/interview-guide.md).
3. **On-site prompt**: three questions ("What are you deciding? Did this help? What was missing?"). Proposal: [`research/onsite-survey.md`](research/onsite-survey.md); needs a spec before it's built.
4. Review each persona's evidence column monthly and drop or merge personas the data doesn't support.

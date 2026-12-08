---
spec: 0003
title: Stacks in use (what real projects combine, from public evidence)
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-02
updated: 2026-12-02
issue: maintainer request, 2026-12-02 ("track and show popular stacks based on open source reports or other avenues we can see easily that show how things are being used in real life")
adrs: [ADR-0004]
---

# Stacks in use

## Summary

A page and an API that show which catalogued systems real projects use together. It draws on two kinds of public evidence: the dependency files of a sample of public open-source agent projects on GitHub, and the cited production write-ups the catalog already keeps. Every number says where it comes from, how big the sample is, and when it was collected.

## Problem

The catalog says what each system is and whether it's alive, but not what people actually pick. Engineers choosing a stack (persona P1) want to know what's common and what's commonly combined. Today they rely on vendor-written "agent stack" posts and star counts ([competitor scan](../product/research/2026-11-30-competitor-scan.md)). Adoption stays a tiebreaker in our recommendations (CLAUDE.md writing rules), but "what do teams like mine use?" is a fair question, and public evidence can answer part of it.

## Users and use cases

| Persona | Use |
|---|---|
| P1 Stack chooser | "Which vector store do agent projects that use LangGraph actually pair with?" |
| P2 Stack maintainer | "Is our combination common or unusual?" |
| P6 Analyst | Trend data with a stated method |
| P5 Vendor | Sees where their product shows up, with links |

## Goals and non-goals

- Goal: show usage from evidence anyone can check: a public repository's dependency file, or a cited write-up.
- Goal: state the sample, method, date and limits on the page itself.
- Non-goal: claiming market share. A sample of public GitHub projects is not the market; private and production code is invisible.
- Non-goal: changing rankings in the choosers or planner. Usage is shown, not used to rank (adoption stays a labelled tiebreaker).
- Non-goal (v1): per-system usage on system pages, an MCP tool, history over time. Candidates for v2.

## Requirements

**Open-source sample**
- **R1** A collector MUST search GitHub for public repositories with agent-related topics (configurable; v1: `ai-agents`, `ai-agent`, `llm-agent`, `llm-agents`, `agentic-ai`, `multi-agent`, `rag`, `mcp`), at least 50 stars, pushed within the last 12 months. Forks and archived repositories are excluded.
- **R2** It MUST exclude repositories that are themselves catalogued systems (the stack index's repo map), so a framework's own repo doesn't count as using itself.
- **R3** For each repository it MUST read the supported manifests (`package.json`, `requirements*.txt`, `pyproject.toml`, MCP configs) up to two directories deep, skipping vendored, test and build folders. It MUST match dependencies to catalog records with the stack check's own parser and package map ([spec 0002](0002-stack-check.md) R1–R2), so the two features agree.
- **R4** It MUST record, per repository, the full name, URL, stars, last push date, matched topics, the manifest paths read, and the matched systems.
- **R5** It MUST stay within the workflow token's API limits (search: 30 requests a minute; core: 1,000 an hour per repository) and cap the sample (v1: 400 repositories). It MUST NOT fail the site deploy on errors; it writes what it has, plus error counts.
- **R6** It MUST run in GitHub Actions at site-build time and at most once a week, reusing the week's result from the Actions cache. It MUST NOT commit to `main` ([ADR-0004](../adr/0004-protect-main-bots-via-prs.md)).

**Aggregation**
- **R7** Per system: the number of sampled stack repositories (2 or more matched systems) using it, its share, its layer (the stack check's 15 layers), and up to 3 example repositories with links.
- **R8** Combinations: pairs of systems from different layers used together in at least 3 repositories, with count and lift (how much more often than chance). Lift MUST be labelled as a statistic of the sample, not a recommendation.
- **R9** Stack shapes: exact sets of systems across the core layers (framework, durable execution, model, memory, vector store, observability), shown when 2 or more repositories share one.
- **R10** Production write-ups: per catalogued system, the number of the catalog's cited production write-ups (`data/blueprints/evidence.json`) that name it, with links, under the catalog's name for the system. Components the catalog doesn't track are counted separately, never grouped as one system.

**Presentation**
- **R11** A page `/stacks` MUST show, in order: what the page is, the sample and date; most used per layer; common combinations; common stack shapes; production write-ups; the sampled repositories; method and limits.
- **R12** The same data MUST be published at `/api/stacks-in-use.json`.
- **R13** Without collected data (local and PR builds), the page MUST say the sample isn't available in this build and still show the production write-ups.
- **R14** Copy MUST follow the writing rules: sources and dates on every number, "unknown" visible, no hype, and adoption is never called a reason to pick.

## Acceptance criteria

- [x] **AC1 (R3, R7–R9)** `mcp/src/test-wild.ts` feeds fixture repositories and manifests through matching and aggregation and checks counts, shares, pairs with lift, shapes and examples.
- [x] **AC2 (R2)** The same test: a repository in the index's repo map is excluded.
- [x] **AC3 (R5)** The same test, with a fake `fetch`: a failing repository is counted as an error and collection continues.
- [x] **AC4 (R10)** The same test against the real `evidence.json`: distinct write-ups per system, catalog names, uncatalogued components counted apart.
- [x] **AC5 (R11, R13)** `web/scripts/smoke.mjs` opens `/stacks` and sees the production write-ups and either the sample or the not-available note; checked with and without a sample file locally.
- [x] **AC6 (R6)** First live collection, 2026-12-02: 637 repositories found, 400 fetched, 357 with a manifest, 209 with a catalogued system, **133 stacks** (2+ systems), 0 errors. It exposed four general-purpose packages mapped to specific products (`torch` → FSDP and others), fixed with an `exclude` list in `taxonomy/package-aliases.json`; the cache key now includes the package map so fixes re-collect.

## Design

```mermaid
flowchart LR
  gh["GitHub search API<br>topics, ≥50 stars, pushed ≤12 months"] --> repos["≤400 repos<br>minus catalogued systems' own repos"]
  repos --> tree["git tree (1 call each)"] --> raw["manifests from raw.githubusercontent.com"]
  raw --> parse["parseManifest + package map<br>(same as the stack check)"]
  parse --> agg["aggregate: per system, pairs + lift, shapes"]
  ev[("evidence.json<br>cited write-ups")] --> page
  agg --> json[("data/stacks-in-use.json<br>build-time, cached weekly")] --> page["/stacks + /api/stacks-in-use.json"]
```

- Code: `mcp/src/wild.ts` (pure matching and aggregation), `mcp/src/collect-wild.ts` (network collector with an injected `fetch`), `web/src/routes/stacks/` and `web/src/routes/api/stacks-in-use.json/`.
- Workflow: `pages.yml` steps before the web build; cache key = ISO week; the workflow's read-only `GITHUB_TOKEN`; a failed collection isn't cached.
- `data/stacks-in-use.json` is gitignored, like `data/bot-status.json`.
- Shipped with it: the official model SDKs (`openai`, `anthropic`, `google-genai`, `mistralai`) now map to their model families in `taxonomy/package-aliases.json`. `openai` used to map to OpenAI Embeddings, which would have mislabelled most projects.

## Rollout and operations

The page reads "not available" until the first collection. If the collector misbehaves, remove the workflow steps; the page falls back to write-ups only. Runbook entry: "`/stacks` says the open-source sample isn't available".

## Success metrics

- The sample has at least 100 repositories with 2 or more matched systems.
- `/stacks` appears in the top 10 pages in analytics within a month of the analytics token being set.

## Open questions

- v2: per-system usage on system pages is specified in [spec 0014](0014-usage-on-system-pages.md). Still open: an MCP tool; a monthly history of shares; deps.dev dependents counts as a second public signal.
- Topic choice biases the sample (for example, `rag` pulls in retrieval-heavy projects). The method section says so; the topic list is configurable.

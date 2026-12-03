---
spec: 0005
title: Single-layer choosers and alternatives (web /choose and /alternatives, MCP, CLI)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Single-layer choosers and alternatives

> **Retrospective spec.** It describes what the choosers do as of 2026-12-03, written from the code (`mcp/src/chooser.ts`, `mcp/src/chooser-infra.ts`, `mcp/src/server.ts`, `worker/src/handler.ts`, `cli/src/landscape.ts`, `web/src/routes/choose/`, `web/src/routes/alternatives/`, `web/src/lib/alternatives.ts`) and its tests (`mcp/src/test-chooser.ts`, `mcp/src/test-infra.ts`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them.

## Summary

A chooser turns a few answers about what you are building into three cited picks for one layer, an "also consider" list and a "might fit, unconfirmed" list. There are three: the memory-layer chooser (`/choose`), the agent-framework chooser (`/choose/framework`) and the data-store chooser (`/choose/data`: vectors, graph, embeddings). "Alternatives" ranks live systems that do what a given system does, for replacing an archived or acquired dependency. All of it runs in the browser, from an agent (MCP), in a terminal (CLI) and on the hosted endpoint, from one logic module per chooser.

## Problem

A catalog of about 964 systems is too big to read. An engineer who knows one requirement ("self-hosted, open source, MCP") wants a short list that is honest about what the catalog knows. Most rows have empty cells, so a chooser that treats empty as "no" hides good options, and one that treats empty as "yes" recommends things it can't back up. See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P1 Stack chooser | A defensible pick for one layer | Answers the `/choose` form, shares the URL, compares the fitting systems in the table |
| P3 Coding agent | The same answer as a tool call | Calls `choose_memory_layer`, `choose_framework_or_store`, `find_alternatives` |
| P2 Stack maintainer | A replacement for an archived or acquired dependency | Follows the "more alternatives" link from the stack check, or runs `landscape alternatives <id>` |

## Goals and non-goals

- Goal: every reason is a catalogued cell value with its citation.
- Goal: a must-have counts as met only when a cell confirms it; unknown stays visible as "unconfirmed".
- Goal: archived, deprecated and shut-down systems are never recommended.
- Goal: ranking by fit. Adoption (GitHub stars) is a labelled tiebreaker and is never scored in the choosers.
- Non-goal: one chooser for every layer. The whole stack is the planner's job (spec 0004), which reuses the framework and data scoring.
- Non-goal: a verdict on quality. Scores order the list; they are not a rating.

## Requirements (as built)

**Items**
- **R1** The choosers MUST read a catalog record as a `ChooserItem` (`toItem`): its section (primary section, else the first), tier, short description and type, the cited facts (licence, deployment, MCP, pricing, latest release, GitHub, contradiction text, runtimes, API surface, SDK languages, protocols, maturity, compliance), the memory taxonomy (storage, memory unit, conflict handling, retrieval), lifecycle status, release date and stars.
- **R2** A cell whose status is `not-applicable`, `no-data` or `depth-floor-reached` MUST read as empty. HTML tags MUST be stripped from cell values.
- **R3** Open source MUST be a three-state value. An empty licence cell is `unknown`. A licence that starts with proprietary, closed, commercial, not applicable, n/a, Elastic, BSL, business source or SSPL is `no`. A licence naming MIT, Apache 2, BSD, MPL, LGPL, AGPL, GPL, ISC or Unlicense is `yes`. Anything else is `no`.
- **R4** Self-host and managed MUST each be a three-state value read from the deployment cell. When the cell opens with a class ("Managed-only", "managed cloud only", "cloud-only", "cloud-managed") the class wins: self-host `no`, managed `yes`. "Self-hosted only" and "local-only" give self-host `yes`, managed `no`. Otherwise keywords decide, and "both" gives yes for both. With no deployment cell, an open-source licence plus a GitHub repo gives self-host `yes`, and managed stays `unknown`.
- **R5** MCP support MUST be a three-state value. A `protocol-support` cell that names `mcp-server` or `mcp-client` gives `yes`. Otherwise the MCP cell is read: empty or "not documented", "unclear", "unknown" gives `unknown`; "no", "not supported", "none", "n/a" gives `no`; yes, native, first-party, official, built-in, supported, MCP server or community gives `yes`; anything else `unknown`.
- **R6** Stars MUST be parsed from the GitHub cell, including "~12k stars" forms. A record with no star figure has `null`.
- **R7** Each item MUST carry a documentation depth: 2 when at least 80% of 10 decision facts (licence, deployment, MCP, pricing, release, GitHub, SDK languages, protocols, maturity, compliance) are filled, 1 at 50% or more, 0 below. Depth MUST be a tiebreaker, never a filter.
- **R8** Lifecycle status MUST come from `data/stack-index.json` when given. Without it, a record with a `decay_cause` is severity 1 for `research-complete` and 3 for any other cause, and a record without one is `active`, severity 0.

**Ranking (shared)**
- **R9** Systems with severity 3 or more MUST be ruled out. A system with severity 1 or more and a status other than `active` MUST carry a warning ("status — note") and lose its severity in points.
- **R10** A requested must-have MUST be handled three ways: `no` rules the system out, `yes` adds a cited reason ("<label>: <cell value>"), `unknown` adds the label to the system's unconfirmed list.
- **R11** A system with an unconfirmed hard must-have MUST NOT be a pick while one that confirms them all exists. It MUST go to the "might fit" list. Unconfirmed soft preferences (conflict handling, memory model) MUST only lower confidence and leave it in the main list. The hard must-haves are self-host, managed, open source, MCP and, in the framework and data chooser, the SDK language.
- **R12** Results MUST be sorted by score, then documentation depth, then GitHub stars, then name (`byScoreThenDepth`). Stars MUST NOT add to the score.
- **R13** Each chooser MUST return three picks, the next six as "also consider" (ranks 4 to 9) and up to eight "might fit" systems, plus the pool size, the number ruled out and the ids of every system that was not ruled out (`fitIds`, used for the comparison table).
- **R14** At most seven reasons MUST be kept per system. The adoption reason MUST read "Adoption (tiebreaker): …" and come after the fit reasons.
- **R15** A recent release (within 6 months of today) MUST add 1 point and a cited reason. Each of licence, deployment, GitHub and release that the record fills MUST add 0.25. Tier 1, 2 and 3 MUST add 3, 2 and 1.

**Memory chooser (`chooser.ts`)**
- **R16** Answers: `building` (`app` or `coding`), `hosting` (`self`, `managed`, `any`), `oss`, `mcp`, `conflict` (`history`, `latest`, `llm`, `any`) and `shape` (`facts`, `conversations`, `documents`, `relationships`, `any`). Defaults: `app`, `any`, false, false, `any`, `any`.
- **R17** The pool MUST be the app sections (Dedicated memory layers, Framework-embedded memory, Platform-provider memory, Retrieval-as-memory hybrids) or the coding sections (Coding-agent memory, File-backed / editor paradigms, Claude Code memory mechanisms).
- **R18** A conflict answer MUST add 4 points when the system's conflict-handling values match: `history` matches bi-temporal, document-version, grounded-ranking; `latest` matches overwrite, last-write-wins, deterministic-overwrite; `llm` matches llm-arbitrate. A system with no conflict values MUST be marked "how it handles changing facts" unconfirmed.
- **R19** A shape answer MUST add 3 points when the memory unit or storage matches: `facts` (fact or profile), `conversations` (episode, turn, summary, trajectory), `documents` (document, chunk, file), `relationships` (graph storage or graph-traversal retrieval). A system with neither unit nor storage values MUST be marked "its memory model" unconfirmed.
- **R20** For `building: app`, systems in Dedicated memory layers MUST get 1 point.
- **R21** For memory built into a framework or platform (Framework-embedded memory, Platform-provider memory), the adoption reason MUST say it measures the host framework: "Adoption of the host framework (tiebreaker)".
- **R22** The answers MUST round-trip through URL parameters. Only non-default answers are written. A value outside the allowed set MUST be ignored and the default used (`answersToParams`, `paramsToAnswers`).

**Framework and data choosers (`chooser-infra.ts`)**
- **R23** Answers: `kind` (`framework` or `data`), `need`, `language` (`python`, `typescript`, `any`), `hosting`, `oss`, `mcp` and, for data only, `existing`. Defaults: need `library` for framework and `vectors` for data.
- **R24** Needs MUST be: framework `library`, `durable`, `tools`, `nocode`, `sandbox`; data `vectors`, `graph`, `embeddings`. Each need draws from named sections and may narrow by a name or type pattern. `library` MUST exclude protocols, MCP servers, coding assistants, durable-execution engines, tool and auth platforms, computer-use and no-code products and similar (`NOT_A_FRAMEWORK`). An unknown need MUST fall back to the first need of the kind.
- **R25** The SDK language MUST be a three-state value. When the `sdk-languages` cell is filled it decides (TypeScript also matches JavaScript). Otherwise the runtimes and API-surface cells decide: a language match is `yes`; a language-agnostic API (any language, REST, HTTP, gRPC, OpenAPI) is `yes`; the type label or description naming the language is `yes`; no such cells is `unknown`; a runtimes cell with no match is `no`.
- **R26** With `existing` on a data need, a system whose name or description names Postgres or pgvector, MongoDB, Elasticsearch or OpenSearch, Redis, Supabase, SQLite, ClickHouse, Cassandra or Astra MUST add 3 points and a reason.
- **R27** One product per brand (first word of the name) and per GitHub repository MUST be recommended, so "Qdrant" and "Qdrant Cloud", or "pgvector" and "PostgreSQL pgvector", are one choice. The best-ranked system keeps the slot, and a "might fit" system whose brand or repo is already taken is dropped.
- **R28** The answers MUST round-trip through URL parameters in the same way as R22, for the kind's own defaults.

**Alternatives (`chooser.ts`)**
- **R29** `alternatives(target, candidates, n)` MUST return up to `n` (default 5) live systems that do what the target does. It MUST skip the target, systems with severity 3 or more, other packagings of the same product (same GitHub repo, same website host or same brand), and any system with a similarity under 2.
- **R30** Similarity MUST be: 2 for the same section; for each of storage, retrieval, conflict handling and memory unit, twice the overlap coefficient (shared values over the smaller set, ignoring "none", "none-trivial" and "out-of-scope"); 0.7 for both open source, 0.4 for both self-hostable, 0.3 for both managed, 0.4 for both MCP. Then tier adjusts it (+0.8, +0.5, +0.2 for tiers 1 to 3; -0.6, -1 for tiers 4 and 5), and severity 2 or more subtracts 1.
- **R31** Stars MUST add at most 0.6 to similarity (`(log10(stars) − 2) × 0.2`, from 100 stars up). Each result MUST list what it shares in plain words (up to 7), its warning, licence and release date. Ties MUST break on stars, then name.
- **R32** `alternativesFor` MUST draw candidates from the target's product family, so the web, the MCP server, the worker and the CLI agree.

**Surfaces**
- **R33 (Web `/choose`)** MUST be prerendered, hold slim items for the memory pools only, sync answers to the URL, and show picks, also-consider and might-fit lists beside a comparison table of the pool with an "only systems that fit my answers" filter and a compare bar.
- **R34 (Web `/choose/framework`, `/choose/data`)** MUST be prerendered for those two kinds and return 404 for any other. They MUST share one page, and the kind's tabs switch without a reload.
- **R35 (Web `/alternatives`)** MUST list every system that has an alternatives page, grouped by family. **`/alternatives/[id]`** MUST show up to 8 alternatives with a compare link each and the official migration note, and MUST redirect a moved id (308) to the kept record. Pages exist for every record in the memory, agents and data families, plus every record with severity 2 or more, so the stack check's "more alternatives" link always resolves.
- **R36 (MCP)** `choose_memory_layer` MUST take the R16 answers and return picks (id, name, section, reasons, unconfirmed, warning, url), also-consider (id, name, warning), might-fit, pool size and ruled-out count. `choose_framework_or_store` MUST take the R23 answers and refuse an unknown `need` with an error that lists the valid ones. `find_alternatives` MUST take an id and a limit of 1 to 20 (default 5), draw from the target's family, and return the target's status, the migration note and the alternatives. The stdio server and the hosted endpoint MUST resolve a moved id to the kept record first.
- **R37 (Worker)** The hosted endpoint MUST serve the same three tools on the same logic, with the same `need` check and the same redirect resolution for ids. Its choose tools return also-consider as names only.
- **R38 (CLI)** `landscape choose` (`--coding`, `--hosting`, `--oss`, `--mcp`, `--conflict`, `--shape`, `--json`), `landscape choose-stack <framework|data>` (`--need`, `--language`, `--hosting`, `--oss`, `--mcp`, `--existing`, `--json`) and `landscape alternatives <id>` (`-l/--limit`, `--json`). `choose-stack` MUST reject an unknown kind or need. `alternatives` MUST map a moved id through the redirect table and, when the migration note's action is `migrate`, print the official path first.

## Acceptance criteria (as tested)

Run with `cd mcp && npm test` (`test-chooser.js`, `test-infra.js`), against the real catalog.

- [x] **AC1 (R13, R9)** `mcp/src/test-chooser.ts`: default answers give 3 picks, none with severity 3 or more.
- [x] **AC2 (R10, R14)** The same test: every default pick has at least one reason with a citation.
- [x] **AC3 (R10, R11)** The same test: with self-host, open source and MCP, every pick confirms all three, and every "might fit" system has at least one unconfirmed item.
- [x] **AC4 (R18, R19)** The same test: `conflict: history` with `shape: relationships` puts Zep & Graphiti first. **Gap:** this is a catalog-dependent pick, not a check of the 4 and 3 point weights.
- [x] **AC5 (R22)** The same test: non-default answers round-trip through URL parameters.
- [x] **AC6 (R29)** The same test: alternatives to Flowise Memory skip the target and archived systems, and each has reasons. Alternatives to "Mem0 MCP (official)" include no other Mem0 packaging.
- [x] **AC7 (R30)** The same test: alternatives to Chroma include at least one of Qdrant, Milvus, Weaviate, Pinecone or LanceDB.
- [x] **AC8 (R32)** The same test: `alternativesFor` returns at least one and at most `n` results.
- [x] **AC9 (R24)** `mcp/src/test-infra.ts`: every need of both kinds has a non-empty pool and recommends nothing with severity 3 or more.
- [x] **AC10 (R27)** The same test: for every need, the picks and also-consider list hold one product per brand and one per GitHub repository.
- [x] **AC11 (R10, R11)** The same test: data with self-host and open source gives picks that confirm both.
- [x] **AC12 (R26)** The same test: with `existing`, the first data pick is a Postgres, Mongo, Elastic, OpenSearch, Redis or Supabase option.
- [x] **AC13 (R24)** The same test: `framework/library` leaves out the Model Context Protocol and Agent2Agent and keeps LangGraph.
- [x] **AC14 (R28)** The same test: framework answers (Python, open source) round-trip through URL parameters.
- [x] **AC15 (R11, R25)** The same test: framework with TypeScript has picks or might-fit systems, and Mastra or the Vercel AI SDK is among them.
- [x] **AC16 (R12, R14, R15)** The same test ("fit-first"): a documented record with a recent release and 50 stars outranks an undocumented record with 150,000 stars. The first reason is a must-have, not adoption. The last reason starts "Adoption (tiebreaker)". With equal fit, more stars rank first.
- [x] **AC17 (R33, R34)** `web/scripts/smoke.mjs`: `/choose/framework` has picks, `/choose/data?existing=true` honours the parameter, and the `/choose` compare bar appears.
- [x] **AC18 (R37)** `worker/test/handler.test.ts`: `find_alternatives` carries the migration note for an archived system.
- [ ] **AC19 (R3 to R5)** **Gap:** no direct test of the three-state parsing of licence, deployment and MCP cells (the managed-only rule, "both", the protocol cell). It is only exercised through the real catalog.
- [ ] **AC20 (R7, R12)** **Gap:** no test of depth tiers (80% and 50%) or that depth breaks a score tie before stars.
- [ ] **AC21 (R17, R20, R21)** **Gap:** no test for `building: coding`, the Dedicated-layer bonus or the host-framework adoption label.
- [ ] **AC22 (R25)** **Gap:** no direct test of `languageTri` (sdk-languages first, then runtimes, then type label).
- [ ] **AC23 (R31)** **Gap:** no test of the stars term in alternatives, or of the tie-break order.
- [ ] **AC24 (R8)** **Gap:** no test of the `decay_cause` fallback.
- [ ] **AC25 (R36, R38)** **Gap:** no direct test of the stdio MCP choose tools or the CLI commands, and none for the `need` error. The worker test covers `find_alternatives` only.
- [ ] **AC26 (R35)** **Gap:** no smoke test for `/alternatives` pages or the 308 redirect.

## Design

```mermaid
flowchart LR
  rec[("Catalog records<br>and stack index")] --> item["toItem<br>three-state facts, depth"]
  ans["Answers"] --> score["score<br>rule out, unconfirmed,<br>fit points"]
  item --> score
  score --> sort["Sort<br>score, depth, stars, name"]
  sort --> res["3 picks<br>also consider<br>might fit"]
  item --> alt["alternatives<br>shared design, same family"]
  res --> out{{"Surface"}}
  alt --> out
  out --> web["/choose, /alternatives"] & mcp["MCP tools"] & cli["landscape choose,<br>choose-stack, alternatives"]
  score -. reused by .-> plan["Stack planner"]
```

**Two scorers, one rule set.** `chooser.ts` scores memory systems with memory-specific answers (conflict handling, memory shape, building). `chooser-infra.ts` scores everything else, with language and "existing database" instead. Both rule out on a `no`, collect an unconfirmed list for an unknown, add cited reasons, and sort with `byScoreThenDepth`. The stack planner calls `scoreInfraDetailed` for every layer, including memory, so a memory pick in `/build` can differ from `/choose`.

**Pages are prerendered with slim items.** Each page's server load keeps only the records in its sections and only the cells the chooser reads, so the page doesn't ship the full catalog.

**Dates.** The "recent release" bonus is measured against today's date at run time, so scores move as the calendar does.

## Test plan

`test-chooser.js` and `test-infra.js` run in `npm test` in `mcp/` and use real catalog data, so they assert invariants (honesty rules, one product per brand, round-trips) and a few well-known picks. The fit-first test builds synthetic items to isolate the ranking rule. The smoke test and the worker test cover the web and hosted surfaces.

## Rollout and operations

- A new need or section: add it to `NEEDS` (and `FW_SECTIONS` or the pool lists) so the web pages, MCP error text and CLI all pick it up.
- A change to scoring weights moves picks on the site and in the planner's golden stacks (spec 0004). Review and re-record those.
- Rolling back is reverting the code change. Nothing is stored.

## Known gaps

- Test gaps AC4 (weights), AC19 to AC26.
- The memory chooser doesn't collapse several packagings of one product into one choice. The framework and data choosers and the planner do (R27, spec 0004 R13).
- In alternatives, stars add up to 0.6 to the similarity score (R31). That is a small adoption weight, unlike the choosers, where stars only break ties.
- The CLI `choose` and `stack` commands cast `--hosting`, `--conflict` and `--shape` to the answer types without checking the values.
- The hosted endpoint's choose tools return less than the stdio server (also-consider as names, no pool size or ruled-out count).
- Release recency depends on today's date, so scores and the recorded golden stacks drift with the calendar.

## Success metrics

Chooser use and the share of `/choose` visits that lead to a system page or a compare: see [`PRODUCT.md`](../product/PRODUCT.md#success-metrics).

## Open questions

- Should the memory chooser keep one packaging per brand, as the other choosers do?

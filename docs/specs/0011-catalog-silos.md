---
spec: 0011
title: Catalog silos (focused views on the web, in exports, in MCP, the hosted endpoint and the CLI)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Catalog silos

> **Retrospective spec.** It describes what catalog silos do as of 2026-12-08, written from the code (`taxonomy/silos.json`, `web/src/lib/silos.ts`, `web/src/routes/catalogs/`, `web/scripts/generate-exports.mjs`, `mcp/src/data.ts`, `mcp/src/server.ts`, `worker/src/handler.ts`, `worker/src/index.ts`, `cli/src/landscape.ts`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them.

## Summary

A catalog silo is a focused view over the one dataset, defined in `taxonomy/silos.json`: a list of sections, the table columns that audience scans first, and the decision tools, research views and MCP tools that apply. Nothing is removed or copied. The home table (the Atlas) still shows every record and every column. There are 11 silos. Each has a landing page, a scoped table, a flattened JSON and CSV export, an Atom feed, and a scoped MCP server, hosted endpoint and CLI search.

## Problem

The catalog holds 1,006 systems in 38 sections and more than 100 cells each (data at `origin/main`, 2026-12-08). A builder choosing a memory layer, a security reviewer and a voice-agent team each need a different slice, with different columns first and different tools. The five product families (`taxonomy/families.json`) split the catalog by layer but not by job: "coding agents" or "security" cross several families. An agent connected over MCP also sees 26 tools when it needs the few for one job. No evidence yet from users on which silos are used; see [`PRODUCT.md`](../product/PRODUCT.md#research-plan).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P1 Stack chooser | The rows, columns and tools for one job, without the other 900 systems | Opens `/catalogs/<silo>`, follows the "Decide" tiles to `/build`, `/choose`, `/costs`, `/compatibility` |
| P3 Coding agent | A smaller tool list for one task | Starts the stdio server with `--silo <id>`, or connects to `/mcp/<silo>` |
| P4 Reviewer | Security-relevant columns first (compliance, data handling, encryption, SSO and RBAC) | Opens `/catalogs/security/browse` |
| P2 Stack maintainer | Changes in one area only | Subscribes to `/feeds/catalogs/<silo>.xml` |
| P6 Analyst or writer | One slice of the data as a flat file | Downloads `/api/catalogs/<id>.json` or `.csv` |

## Goals and non-goals

- Goal: one definition file (`taxonomy/silos.json`) that the web app, the exports, the MCP server, the worker and the CLI all read.
- Goal: a silo selects rows by primary section only. Records are never removed or duplicated, and a record may sit in several silos.
- Goal: each silo shows how completely a record is described in that silo (depth), without filtering by it.
- Non-goal: per-silo data or per-silo ranking. Picks and checks use the whole catalog.
- Non-goal: access control. A silo is a convenience view, and a scoped MCP client can still reach the whole catalog through an explicit `section` or `product` filter (stdio) or the unscoped `/mcp` endpoint.

## Requirements (as built)

**Definition** (`taxonomy/silos.json`, version `1.0.0`)
- **R1** The file MUST hold a `silos` array. Each silo MUST carry `id`, `name`, `short`, `tagline`, `audience`, `description`, `sections`, `taxonomy`, `columns`, `decide`, `research`, `bestOf`, `mcpTools` and `cli`. `family` is present only when the silo is exactly one product family.
- **R2** There are 11 silos, in this order. Five are exactly one family and carry `family`: `memory` (13 sections), `agents` (10), `retrieval` (family `data`, 5), `models` (family `models-ops`, 6) and `research` (family `memory-research`, 4). Six cut across families and have no `family`: `coding` (5 sections), `security` (4), `evals` (3), `embodied` (4), `assistants` (3) and `vertical` (2). For the five family silos, the section list is identical to the family's list in `taxonomy/families.json` (checked by hand on 2026-12-08; see the gap in AC11).
- **R3** A record MUST belong to a silo by its **primary** section (the section with `primary: true`, else the first). A record belongs to every silo whose `sections` contain that section, so silos overlap (for example "Agent IDEs & coding harnesses" is in both `agents` and `coding`). Record counts on 2026-12-08: memory 314, agents 236, retrieval 58, models 134, research 264, coding 97, security 44, evals 72, embodied 53, assistants 47, vertical 148.
- **R4** `taxonomy` MUST say whether the seven memory-taxonomy axes apply to the silo's rows: true for `memory`, `research` and `assistants`, false for the rest. In the exports only rows in the memory and research families carry those axes (R13).
- **R5** `columns` MUST be keys of `web/src/lib/columns.ts`. `decide` and `research` are lists of `{label, path, blurb?}` links. `bestOf` is a list of best-of page slugs. `mcpTools` and `cli` are the tool names and commands the landing page lists.

**Web** (`web/src/lib/silos.ts`, `web/src/routes/catalogs/`)
- **R6** The site build MUST fail when a silo names a column key that is not in `COLUMN_BY_KEY` (the throw at module load in `silos.ts`). The postbuild export script MUST fail when a silo names a section that no family contains (`generate-exports.mjs`).
- **R7** `/catalogs` MUST list every silo as a card with its record count, section count, the number needing attention and its tagline. Silos with a `family` appear under "By layer of the stack", the others under "By what you are building" (with the note that a system can appear in more than one). A link to the Atlas MUST close the page. "Needs attention" counts records whose lifecycle tone is `warn` or `bad` (`LIFECYCLE_TONE`).
- **R8** `/catalogs/<silo>` MUST be prerendered for every silo (`entries()` reads `getSilos()`); an unknown id MUST return 404. The page shows: counts, sections and the attention count; the `decide` tiles; the 12 "most referenced" systems; sections with record counts (descending, empty sections left out), each linking to `/category/<slug>`; the lifecycle mix and the tier counts T1 to T5; up to 8 recent changes; the `research` links and the `bestOf` pages that exist, each with its match count; JSON and CSV links; the silo's `mcpTools` and `cli` entries; and an Atom link.
- **R9** "Most referenced" MUST sort by tier ascending, then inbound edges from anywhere in the catalog descending, then name; the page says so.
- **R10** `/catalogs/<silo>/browse` MUST be prerendered for every silo, MUST ship only that silo's records (sorted by tier, then name) in the shared `CatalogView` table, and MUST use the silo's columns plus a `depth` column placed after `lifecycle` (`siloColumns`). Column widths are the silo-compact widths for `name` (220), `lifecycle` (110), `tier` (60), `section` (210), `type` (260) and `verified` (100); any other column is capped at 200. A strip of links to the other silos' tables and to the Atlas MUST appear above the table.
- **R11** Depth MUST be computed per record and silo by `depthOf`: the share of the silo's columns that are cells (`isCell`) whose cell status is `real-data` or `estimate` with a non-blank value. Taxonomy axes and derived columns are not counted. The label is **Full** at 80% or more, **Standard** at 50% or more, **Listed** below 50%, and **Listed** when the silo has no cell columns. Depth MUST describe a record and MUST NOT filter any.

**Exports** (`web/scripts/generate-exports.mjs`)
- **R12** The postbuild MUST write a flattened `api/catalogs/<id>.json` and `.csv` for each of the 5 families, each of the 6 cross-cutting silos and `all`. A family silo links to its family's file (`siloExportId` is `family ?? id`), so `retrieval` links to `data.json` and `models` to `models-ops.json`.
- **R13** In each catalog file a column MUST be dropped when empty for every row. The file records `family` (the id), `name`, `count`, `license: CC-BY-4.0` and `systems`.
- **R14** The postbuild MUST write one Atom feed per silo at `feeds/catalogs/<silo>.xml`: the latest 100 history events of systems whose primary section is in the silo, newest first. Merged-away ids are mapped through `taxonomy/system-aliases.json` `redirects` to the kept record, so a redirected record's history still shows. The landing page links its feed with `<link rel="alternate">`.
- **R15** `llms.txt` MUST list every silo with its tagline, table URL and feed URL.

**MCP stdio server** (`mcp/src/data.ts`, `mcp/src/server.ts`)
- **R16** The server MUST scope itself to a silo given by `--silo <id>`, `--silo=<id>` or `LANDSCAPE_SILO`, in that order of precedence. An unknown id MUST stop startup with `unknown silo "<id>"; valid: …` and the list of ids. `loadSilos` reads `silos.json` from the data directory, else `../taxonomy/silos.json`, and returns an empty list when neither exists. `npm pack` copies `taxonomy/silos.json` into `data/` (`prepack`).
- **R17** A scoped server MUST register only the 8 core tools (`search_records`, `ask_catalog`, `get_record`, `find_related`, `list_sections`, `list_products`, `recent_changes`, `system_history`) plus the silo's `mcpTools`. Unscoped, it registers all of its tools. The server description names the silo and its section count.
- **R18** In a scoped server, `search_records` MUST default to the silo's sections. An explicit `section` or `product` argument MUST still reach the whole catalog. `ask_catalog` MUST build its index from the silo's records only. The other core tools are not scoped.

**Hosted endpoint** (`worker/src/handler.ts`, `worker/src/index.ts`)
- **R19** `POST /mcp/<silo>` (`<silo>` matching `[a-z0-9-]+`) MUST serve only `ask_catalog` and `get_system` plus those of the silo's `mcpTools` the worker implements. The worker implements 11 tools, so a silo whose tools are all stdio-only (for example `research`, `assistants`) exposes just those two. A call to any other tool MUST return error `-32602`. An unknown silo MUST return 404 with the list of silo ids.
- **R20** `ask_catalog` on `/mcp/<silo>` MUST search only records whose primary section is in the silo, with one index cached per silo. `initialize` returns instructions naming the silo and its section count.
- **R21** `GET /` and `GET /health` MUST list every silo with its endpoint (`<origin>/mcp/<id>`) and tool names. The worker MUST read `silos.json` from `taxonomy/silos.json` on `main` (cached for an hour) and fall back to no silos if it can't be loaded, which leaves `/mcp` working and makes every `/mcp/<silo>` return 404.

**CLI** (`cli/src/landscape.ts`)
- **R22** `landscape silos` MUST list every silo with its record count, section count, MCP tools and CLI commands (`--json` for JSON), then say how to scope search, the server and the endpoint.
- **R23** The root option `--silo <id>` (or `LANDSCAPE_SILO`) MUST scope `landscape search` to the silo's sections; `-s <section>` still reaches the whole catalog. An unknown id MUST exit 1 with the valid ids. No other command reads `--silo`.

## Acceptance criteria (as tested)

- [x] **AC1 (R17)** `mcp/src/test-silos.ts`: every tool named in any silo's `mcpTools` exists on the unscoped server (more than 20 tools), and a `memory`-scoped server lists `choose_memory_layer` and `search_records` but not `estimate_vector_store_cost` or `predict_citations`.
- [x] **AC2 (R16)** The same test: at least 5 silos load; `--silo nope` fails with `unknown silo "nope"`.
- [x] **AC3 (R18)** The same test: in the `memory`-scoped server `search_records` returns only `memory` records, and an explicit `product: agents` filter still returns results.
- [x] **AC4 (R19, R20)** `worker/test/handler.test.ts`: `/mcp/retrieval` lists `estimate_vector_store_cost` and `ask_catalog` and not `estimate_memory_cost`; `/mcp/memory` `ask_catalog` returns only memory-silo ids; `plan_stack` on `/mcp/memory` is refused with `-32602`.
- [x] **AC5 (R19, R21)** The same test: `/mcp/nope` returns 404; `GET /` lists a `coding` endpoint ending in `/mcp/coding`.
- [x] **AC6 (R7)** `web/scripts/smoke.mjs`: `/catalogs` has at least 10 cards.
- [x] **AC7 (R8)** The smoke test: `/catalogs/memory` has at least 3 decide tiles and at least 10 "most referenced" entries.
- [x] **AC8 (R10)** The smoke test: `/catalogs/coding/browse` shows more than 50 and fewer than 200 systems, has an MCP column and no Storage column.
- [x] **AC9 (R11)** The smoke test: every depth cell on `/catalogs/coding/browse` reads Full, Standard or Listed.
- [x] **AC10 (R14)** The smoke test: `build/feeds/catalogs/coding.xml` exists, is a feed and points at `/catalogs/coding`.
- [x] **AC11 (R6)** `npm run build` (CI jobs `PR checks (web + MCP)` and the Pages deploy) fails on an unknown column or section name.
- [x] **AC12 (R16 to R21)** CI runs these tests in `web-check.yml` (`mcp` job: `npm test` includes `test-silos.js`, then `worker/test/handler.test.ts`; `build` job: the smoke test). `deploy-worker.yml` also runs the handler test before deploying.
- [ ] **Gap (R11)** No test pins the 80% and 50% depth thresholds, or the "no cell columns" case. The smoke test checks only that a label is one of the three.
- [ ] **Gap (R12, R13)** No test checks the per-catalog JSON and CSV files, the dropped empty columns, or that a family silo's section list equals its family's. The family match holds today; if it drifted, the landing page count and the linked export would disagree.
- [ ] **Gap (R22, R23)** No test covers `landscape silos`, `--silo` on `landscape search`, or `LANDSCAPE_SILO`. There is no CLI test file.
- [ ] **Gap (R16)** No test covers `--silo=<id>` or `LANDSCAPE_SILO` on the stdio server, or `ask_catalog` scoping there. The tests use `--silo memory` and `search_records` only.
- [ ] **Gap (R19)** Nothing checks that a silo's `mcpTools` exist on the worker. A name the worker lacks is silently left out (`TOOLS.filter`), so for `research`, `assistants` and `vertical` the hosted endpoint offers less than the page lists.
- [ ] **Gap (R6)** The section-name check runs only in the export script; `silos.ts` checks column keys only. An unknown section name still fails the build, but later, after the SvelteKit build.

## Design

```mermaid
flowchart LR
  silos[("taxonomy/silos.json<br>11 silos")] --> web["web/src/lib/silos.ts<br>inSilo, depthOf, siloColumns"]
  silos --> exp["generate-exports.mjs<br>catalog files, feeds, llms.txt"]
  silos --> data["mcp/src/data.ts<br>loadSilos, siloById, inSilo"]
  silos --> wk["worker/src/handler.ts<br>/mcp/silo"]
  web --> pages["/catalogs<br>/catalogs/silo<br>/catalogs/silo/browse"]
  exp --> files["/api/catalogs/id.json and .csv<br>/feeds/catalogs/silo.xml"]
  data --> stdio["stdio server: --silo, LANDSCAPE_SILO"]
  data --> cli["CLI: --silo, silos"]
  wk --> hosted["hosted: scoped ask_catalog and tool list"]
```

A silo is a filter on the primary section, applied in four places that each re-implement it (web `inSilo`, MCP `inSilo`, the export script's `primary()` and the worker's `silo.sections.includes(item.section)`). The two TypeScript `inSilo` functions are the same rule (`mcp/src/data.ts` and `web/src/lib/silos.ts`). Silo ids and sections are the only coupling between them.

The 11 silos, with sections counted from `taxonomy/silos.json`:

| Silo id | Family | Sections | Memory axes |
|---|---|---|---|
| `memory` | memory | 13 | yes |
| `agents` | agents | 10 | no |
| `retrieval` | data | 5 | no |
| `models` | models-ops | 6 | no |
| `research` | memory-research | 4 | yes |
| `coding` | none | 5 | no |
| `security` | none | 4 | no |
| `evals` | none | 3 | no |
| `embodied` | none | 4 | no |
| `assistants` | none | 3 | yes |
| `vertical` | none | 2 | no |

Silos with `bestOf` pages: `memory` (6 slugs) and `security` (4) and `evals` (4). The landing page shows a best-of link only when the page exists and counts the silo's rows that match it.

To add a silo, edit `taxonomy/silos.json` only. No code change is needed; the next web build, export run, `npm pack` and worker fetch pick it up.

## Test plan

- `cd mcp && npm run build && npm test` (includes `test-silos.js`).
- `npx tsx worker/test/handler.test.ts`.
- `cd web && npm run build` (column and section checks), then `node scripts/smoke.mjs` (silo checks near the end of the data pages).
- Manual: `landscape silos`, `landscape --silo coding search sandbox`, and `curl -s https://<worker>/ | jq .silos`.

## Rollout and operations

No flags. A silo change is a data change to `taxonomy/silos.json`; `web-check.yml` runs on any PR touching `taxonomy/**`. The worker reads the file from `main`, so a merged change is live within the one-hour edge cache without a redeploy. The stdio package carries a copy made at `npm pack`, so a silo change reaches `landscape-mcp` users on the next release. No runbook entry exists for silos.

## Success metrics

Hosted MCP requests per silo endpoint and `/catalogs` page views are not measured today. See [`PRODUCT.md`](../product/PRODUCT.md#success-metrics).

## Known gaps

- The six gaps under acceptance criteria.
- `--silo` on the CLI scopes `search` only, although the silo `cli` lists name `choose`, `stack`, `compat`, `alternatives`, `check`, `related`, `compare`, `show`, `recent` and `choose-stack`. The commands on those lists exist (checked against `cli/src/landscape.ts`), but only `search` is scoped.
- The web landing page lists `mcpTools` names that the hosted endpoint may not serve (R19).
- Silo counts overlap, so they don't sum to the catalog total (the 11 counts add to more than 1,006).

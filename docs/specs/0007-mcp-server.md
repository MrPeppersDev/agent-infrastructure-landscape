---
spec: 0007
title: MCP server (local stdio server, silo scoping and hosted endpoint)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# MCP server

> **Retrospective spec.** It describes what the MCP surfaces do as of 2026-12-03, written from the code (`mcp/src/server.ts`, `mcp/src/data.ts`, `mcp/package.json`, `mcp/server.json`, `mcp/README.md`, `.github/workflows/publish-mcp.yml`, `worker/src/handler.ts`, `worker/src/index.ts`, `worker/wrangler.toml`, `worker/README.md`, `.github/workflows/deploy-worker.yml`, `taxonomy/silos.json`) and its tests (`mcp/src/test-tools.ts`, `mcp/src/test-silos.ts`, `worker/test/handler.test.ts`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them.

## Summary

The catalog is available to agents as MCP tools in two forms. The **stdio server** (`landscape-mcp`, npm and the MCP Registry) runs on the user's machine against a bundled or cloned copy of the data and offers 26 read-only tools. The **hosted endpoint** (a Cloudflare Worker) is a stateless Streamable HTTP server that offers 11 of the most useful tools, with nothing to install, and reads the live data from the `main` branch. Both can be scoped to one catalog silo (for example `memory` or `coding`) so an agent configured for one job sees only the tools for that job.

## Problem

An agent's training data is out of date for AI agent systems: products are acquired, renamed, archived or repriced every month. The agent needs current, cited facts as tool calls. A server that needs a clone and a build is a barrier for most users, and a server that lists 26 tools to an agent that only wants memory advice adds noise. See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P3 Coding agent | Current facts past its training cutoff, as tool calls | Calls `check_stack` before suggesting a dependency, `plan_stack` and `context_pack` for a new project, `get_record` or `get_system` for one system |
| P1 Stack chooser | A defensible pick, asked from their own editor | Adds the hosted URL or `npx -y landscape-mcp` to Claude Code, Claude Desktop or Cursor, then asks in chat |
| P2 Stack maintainer | The stack check inside an agent session | Calls `check_stack` with a manifest and `system_history` for what changed |
| P4 Reviewer | One sheet per vendor | Calls `plan_stack` or `check_stack` with `sheet: true` |
| P6 Analyst or writer | Structured queries over the whole dataset | Calls `coverage_summary`, `find_substrate_risk`, `find_by_decay_cause`, `list_breakouts` |

## Goals and non-goals

- Goal: one logic module per question, shared by the stdio server, the hosted endpoint, the CLI and the website. The tool wrappers hold no catalog logic of their own.
- Goal: read-only. Every fact in a result carries its source where the catalog has one.
- Goal: a one-line install, either `npx -y landscape-mcp` (data bundled) or an HTTP URL (nothing to install).
- Non-goal: write tools. Submissions and corrections go through the site's forms and GitHub issues so a person reviews them.
- Non-goal: authentication, sessions or streaming. The catalog is public data.
- Non-goal: the hosted endpoint matching all 26 stdio tools.

## Requirements (as built)

**Stdio server (`mcp/src/server.ts`)**
- **R1** The server MUST speak MCP over stdio (`StdioServerTransport`) under the name `landscape-mcp`, and MUST be read-only: no registered tool writes anything.
- **R2** Without a silo, the server MUST register exactly 26 tools: `search_records`, `list_products`, `check_stack`, `choose_memory_layer`, `choose_framework_or_store`, `plan_stack`, `context_pack`, `ask_catalog`, `estimate_memory_cost`, `estimate_vector_store_cost`, `check_compatibility`, `system_history`, `find_alternatives`, `get_record`, `find_related`, `coverage_summary`, `compare`, `list_sections`, `recent_changes`, `find_eval_orphans`, `find_substrate_risk`, `find_by_decay_cause`, `predict_citations`, `list_breakouts`, `between_models`, `recommend_for_project`. Inputs and outputs are in the [tool reference](#tool-reference-stdio).
- **R3** Each tool's input MUST be a Zod schema with a description per field, so the client can show it. Enumerated inputs MUST be `z.enum`, so an unknown value is rejected by the SDK before the handler runs.
- **R4** A successful call MUST return one text content part holding the result as JSON indented by 2 spaces. `context_pack` MUST instead return the Markdown text as is. The server MUST NOT set `isError` or `structuredContent`.
- **R5** A not-found or invalid-input case MUST return a JSON object with an `error` string, not a protocol error. This applies to `get_record`, `system_history`, `find_alternatives`, `compare`, `predict_citations` and `choose_framework_or_store` (an invalid `need`).
- **R6** On start the server MUST load the catalog (`loadRecords`) eagerly and exit with status 1, writing `[landscape-mcp] failed to load catalog` to stderr, when it can't. When ready it MUST write `[landscape-mcp] ready. schema=<version> generated=<timestamp>` to stderr. stdout MUST carry MCP traffic only.
- **R7** Everything else MUST load on first use and be cached for the life of the process. The server never reloads, so a data update needs a restart. Derived values are cached the same way: the stack-check replacements and links, the chooser items, the `ask_catalog` search index and the citation fits.
- **R8** For every tool that has an input schema, an `id`, `record_id` or `ids` value that is a merged-away record id MUST be replaced by the kept id (`loadRedirects`, from `system-aliases.json`). Other id inputs (`id_a`, `id_b`, `anchor_low_id`, `anchor_high_id`, `substrate`) are not rewritten.
- **R9** `get_record` MUST return the memory taxonomy only for records whose primary section is in the `memory` or `memory-research` family. For every other record it MUST return `taxonomy: null` and a `taxonomy_note`.
- **R10** `check_stack`, `plan_stack`, `choose_memory_layer`, `choose_framework_or_store`, `context_pack`, `check_compatibility`, `find_alternatives`, `estimate_memory_cost` and `estimate_vector_store_cost` MUST call the same shared modules as the website and the CLI (`stack-check.ts`, `composer.ts`, `chooser.ts`, `chooser-infra.ts`, `context-pack.ts`, `compat.ts`, `costs.ts`, `vector-costs.ts`). With `sheet: true`, `check_stack` and `plan_stack` MUST add a `sheet` object with its rows plus `csv` and `markdown`.
- **R11** Record-level tools (`search_records`, `get_record`, `find_related`, `coverage_summary`, `compare`, `list_sections`, `recent_changes`, `find_eval_orphans`, `find_substrate_risk`, `find_by_decay_cause`) MUST call the pure functions in `mcp/src/tools.ts`. `predict_citations` and `list_breakouts` MUST call `citation-prediction.ts` and fit all papers once, on first use. `between_models` and `recommend_for_project` MUST call `recommender.ts`.

**Silo scoping**
- **R12** `--silo <id>`, `--silo=<id>` or the `LANDSCAPE_SILO` environment variable MUST scope the server to one silo from `taxonomy/silos.json` (11 silos). The flag wins over the variable. An unknown id MUST stop the server with `unknown silo "<id>"; valid: <ids>` and exit status 1.
- **R13** A scoped server MUST register only the discovery tools in `SILO_CORE_TOOLS` (`search_records`, `ask_catalog`, `get_record`, `find_related`, `list_sections`, `list_products`, `recent_changes`, `system_history`) plus the silo's `mcpTools`. Each silo lists 3 to 5 own tools, some of which are also core, and the other tools MUST NOT be registered.
- **R14** In a scoped server, `search_records` called with neither `section` nor `product`, and `ask_catalog`, MUST search only records whose primary section (or first section, when none is marked primary) is in the silo. An explicit `section` or `product` filter MUST still reach the whole catalog. Every other tool is unscoped.
- **R15** A scoped server's description MUST name the silo and its section count.

**Data loading (`mcp/src/data.ts`)**
- **R16** The data directory MUST be the nearest ancestor of the module, up to 10 levels, that contains `data/landscape.json`. If none is found it MUST fall back to `../../data` from the module. This works from the repo, from `mcp/dist/`, and from the npm tarball (`<package>/data/`).
- **R17** `landscape.json` (`records`, `generatedAt`, `schemaVersion`) MUST be required. `landscape.edges.json` MUST load as an empty list when missing. `stack-index.json` MUST be required by the tools that use it and MUST NOT have a fallback.
- **R18** Each optional file MUST be looked for in the bundled form first, then the repo form, and MUST load as empty when neither exists: `families.json` (`data/families.json`, then `taxonomy/families.json`), `silos.json` (same), `system-aliases.json` (aliases and `redirects`), `migrations.json`, `history.json`, `pricing-memory.json` (or `pricing/memory.json`), `pricing-vector.json`, `pricing-stack.json`, and `images.json` (or `blueprints/images.json`). Older data bundles therefore keep working.
- **R19** The loader MUST NOT write to any data file.

**Packaging**
- **R20** The npm package MUST be `landscape-mcp` (version 1.0.1, licence `(Apache-2.0 AND CC-BY-4.0)`, Node 18 or later), with `bin.landscape-mcp` pointing at `dist/server.js` and `files` set to `LICENSE`, `NOTICE`, `dist`, `data` and `README.md`. Its one runtime dependency is `@modelcontextprotocol/sdk` (^1.29.0).
- **R21** `prepack` MUST build with `tsc` and copy into `mcp/data/`: `landscape.json`, `landscape.edges.json`, `stack-index.json`, `migrations.json`, `history.json`, the three pricing files (renamed to `pricing-memory.json`, `pricing-vector.json`, `pricing-stack.json`), `images.json`, `LICENSE`, and the taxonomy files `families.json`, `silos.json` and `system-aliases.json`.
- **R22** `mcp/server.json` MUST describe one npm package, `landscape-mcp`, over stdio, named `io.github.MrPeppersDev/landscape`. The name MUST equal `mcpName` in `package.json`, and the package version, the `server.json` version and its package version MUST be equal.
- **R23** The **Publish MCP server** workflow MUST run on manual dispatch (with a `registry_only` option) or on a `data-v*` tag. It MUST fail when the three versions or the two names disagree, then run `npm ci`, `npm run build` and `npm test`. Unless `registry_only` is set, it MUST fail with an `::error` annotation when `NPM_TOKEN` is empty, and otherwise run `npm publish --access public --provenance`. It MUST then install `mcp-publisher`, log in with `github-oidc` and publish `server.json`. Runs MUST NOT cancel each other (`concurrency: publish-mcp`).
- **R24** `npm test` in `mcp/` MUST run 12 scripts in order: `test-tools`, `test-recommender`, `test-composite`, `test-stack-check`, `test-chooser`, `test-infra`, `test-composer`, `test-stack-costs`, `test-vector-costs`, `test-silos`, `test-wild` and `golden-stacks`.

**Hosted endpoint (`worker/`)**
- **R25** The endpoint MUST implement the stateless form of MCP Streamable HTTP. A POST carries one JSON-RPC message or a batch, and the reply is JSON (`application/json`), never an event stream. A batch MUST return an array of replies, and a body made only of notifications MUST return 202 with no body.
- **R26** It MUST answer `initialize`, `ping`, `tools/list` and `tools/call`. `initialize` MUST echo the client's `protocolVersion` when it is `2025-06-18`, `2025-03-26` or `2024-11-05` and otherwise answer `2025-06-18`. It MUST declare the `tools` capability with `listChanged: false`, `serverInfo.name` `agent-infrastructure-landscape` version `1.0.0`, and `instructions`. Any other method MUST return error `-32601`, and a message that isn't JSON-RPC 2.0 MUST return `-32600`.
- **R27** `tools/call` for a tool that isn't listed MUST return error `-32602`. A tool that throws MUST return a normal result with `isError: true` and the message as text. A success MUST return the result as text (JSON indented by 1 space) and as `structuredContent`.
- **R28** A body that isn't JSON MUST return 400 with error `-32700`. `OPTIONS` MUST return 204. A GET on `/` or `/health` MUST return a JSON descriptor (name, transport, endpoint, tool names, site and silo endpoints). Any other GET MUST return 405 with `Allow: POST, OPTIONS`, and any other method 405. Every response MUST carry open CORS headers (`access-control-allow-origin: *`).
- **R29** The endpoint MUST offer exactly 11 tools: `ask_catalog`, `choose_memory_layer`, `choose_framework_or_store`, `check_stack`, `find_alternatives`, `check_compatibility`, `get_system`, `estimate_memory_cost`, `estimate_vector_store_cost`, `context_pack`, `plan_stack`. Ten share their names and logic with stdio tools; `get_system` exists only here and has no stdio counterpart (the stdio server's `get_record` is the nearest).
- **R30** Where a tool shares a name with a stdio tool, the hosted one MAY return a smaller result. `choose_memory_layer` and `choose_framework_or_store` return picks as `id`, `name`, `reasons`, `unconfirmed`, `warning` and `page`, `alsoConsider` as names, and no `poolSize` or `excludedCount`. `check_stack` takes `manifest`, `filename` and `sheet`, but not `format`. `context_pack` returns `{ markdown }`. `check_compatibility` takes at most 8 ids and, with one id, lists 30 systems.
- **R31** `get_system` MUST return the record's id, name, URL, primary section, tier, `last_verified_at`, lifecycle status, migration note, change history, memory taxonomy (only for the `memory` and `memory-research` families, otherwise `null`), a `page` link, and every cell that has a value and whose status isn't `no-data`, `not-applicable` or `depth-floor-reached`, each as value plus citation.
- **R32** `id` and `ids` inputs MUST be mapped through the redirect table. Other id inputs are not.
- **R33** `POST /mcp/<silo>` (path matching `^/mcp/[a-z0-9-]+/?$`) MUST scope the request to that silo. An unknown silo MUST return 404 with the valid silo ids. A silo's `tools/list` MUST hold `ask_catalog`, `get_system` and those of the silo's `mcpTools` that the endpoint offers, and a call to any other tool MUST return `-32602`. `ask_catalog` MUST search only records whose primary section is in the silo. The `initialize` instructions MUST name the silo. A POST to any other path serves the whole catalog.
- **R34** Data MUST be fetched on the first request from the `main` branch of the repo on `raw.githubusercontent.com` (`DATA_BASE` overrides the base URL), 11 files mapped by `worker/src/index.ts`, and kept in memory for the life of the isolate. The fetch MUST ask the edge to cache each file for 3,600 seconds (`cacheTtl`, `cacheEverything`). `landscape.json`, `landscape.edges.json`, `stack-index.json` and `families.json` are required, and a failed fetch MUST fail the request and MUST NOT be cached. The other seven (`migrations`, `history`, `system-aliases`, the three pricing files, `silos`) MUST fall back to empty.
- **R35** The Worker is named `agent-infrastructure-landscape` (`workers_dev = true`, compatibility date 2025-09-01) and MUST have a CPU limit of 30,000 ms (`[limits] cpu_ms`). There is no authentication, no rate limit and no request-size limit in the code.
- **R36** The **Deploy MCP worker** workflow MUST run the handler test before it deploys, and MUST skip the deploy with a notice when the Cloudflare secrets are missing. Cloudflare Workers Builds is the primary deploy path (worker README).

## Tool reference (stdio)

Inputs are optional unless marked required. Every result is JSON text unless noted.

| Tool | Inputs | Returns |
|---|---|---|
| `search_records` | `query` (required), `product`, `section`, `tier` 1–5, `freshWithinMonths` 1–120, `layer` (`agent-infra`, `model-infra`, `large-models`), `licensing` (`open-source`, `open-core`, `commercial`), `limit` 1–200 (default 25) | `totalMatches` and compact `results` |
| `list_products` | none | The five product families with id, name, tagline, sections and `recordCount` |
| `check_stack` | `manifest` (required), `filename`, `format` (`package.json`, `requirements.txt`, `pyproject.toml`, `mcp-config`, `stack.yml`, `list`), `sheet` | The stack-check report (spec 0002); with `sheet`, also `sheet` rows, `csv`, `markdown` |
| `choose_memory_layer` | `building` (`app`, `coding`), `hosting`, `oss`, `mcp`, `conflict`, `shape` | `answers`, `picks` (id, name, section, reasons, unconfirmed, warning, url), `alsoConsider`, `unconfirmed`, `poolSize`, `excludedCount` (spec 0005) |
| `choose_framework_or_store` | `kind` (required: `framework`, `data`), `need`, `language`, `hosting`, `oss`, `mcp`, `existing` | Same shape as above |
| `plan_stack` | `product`, `language`, `hosting`, `oss`, `mcp`, `layers`, `add`, `pin`, `avoid`, `workload`, `compliance`, `sheet` | `slimPlan` (spec 0004), plus `sheet` when asked |
| `context_pack` | `stack` (a `stack.yml`), or `product`, `language`, `hosting`, `oss`, `mcp` | Markdown text for AGENTS.md or CLAUDE.md |
| `ask_catalog` | `query` (required, 2 characters or more), `limit` 1–50 (default 10) | `requirements`, `rankedBy`, `considered`, `results` each with a `page` link |
| `estimate_memory_cost` | `users`, `messagesPerUser`, `bytesPerMessage`, `retrievalsPerMessage`, `agentsPerUser` | `workload`, `pricesChecked`, `estimates` |
| `estimate_vector_store_cost` | `vectors`, `dimensions`, `metadataBytes`, `writesPerMonth`, `queriesPerMonth`, `batchSize` | Same shape |
| `check_compatibility` | `ids` (required, 1–8), `limit` 1–100 (one id only, default 30) | One id: `{ id, worksWith }`. Two or more: every pair with its evidence and status |
| `system_history` | `id` (required) | `id`, `name`, `last_verified_at`, `status`, `migration`, `history` (newest first) |
| `find_alternatives` | `id` (required), `limit` 1–20 (default 5) | `target`, `migration`, `alternatives` |
| `get_record` | `id` (required) | The whole record (taxonomy gated, R9) |
| `find_related` | `id` (required), `edge_type` (one of the 10 edge types) | Edges touching the record, both directions, with the other record's summary |
| `coverage_summary` | `dimension` (required: `observability`, `cost`, `eval`, `benchmark`) | Per-feature counts |
| `compare` | `id_a`, `id_b` (both required) | Cell-by-cell comparison and direct edges |
| `list_sections` | none | `{ sections }`, alphabetical |
| `recent_changes` | `since` (a date or a year; omit for the 20 newest) | Records by latest release date |
| `find_eval_orphans` | none | `{ orphans }` |
| `find_substrate_risk` | `substrate` (required: a name or an id) | The resolved substrate and the records that depend on it |
| `find_by_decay_cause` | `cause` (required) | Records with that decay cause |
| `predict_citations` | `record_id` (required) | The fitted citation model for one paper |
| `list_breakouts` | `limit` 1–50 (default 15) | `limit`, `totalMatches`, `breakouts` |
| `between_models` | `anchor_low_id`, `anchor_high_id` (both required), `use_case` (one of 8 tags), `k` 1–50 (default 5) | Candidates between the anchors, each with score, rationale and caveats |
| `recommend_for_project` | `description`, `structured`, `max_results` 1–50 (default 5), `categories` | Parsed constraints and candidates by category |

## Acceptance criteria (as tested)

`mcp/src/test-tools.ts` and `mcp/src/test-silos.ts` run in `cd mcp && npm test` (CI: `web-check.yml` on changes to `mcp/`, `data/`, `web/` and `worker/`; and the publish workflow). `worker/test/handler.test.ts` runs in `web-check.yml` and before each deploy (`deploy-worker.yml`). All three run against the real catalog.

- [x] **AC1 (R12, R13)** `test-silos.ts` starts the real stdio server and lists its tools: unscoped it lists more than 20, every `mcpTools` name in every silo exists, and with `--silo memory` the list holds `choose_memory_layer` and `search_records` and omits `estimate_vector_store_cost` and `predict_citations`.
- [x] **AC2 (R14)** `test-silos.ts`: `search_records` in the `memory` silo returns only records in the silo's sections, and an explicit `product` filter still returns results.
- [x] **AC3 (R12)** `test-silos.ts`: an unknown silo id makes the server fail with a message matching `unknown silo "nope"`.
- [x] **AC4 (R11)** `test-tools.ts` calls the `tools.ts` and `citation-prediction.ts` functions behind `search_records` (including `layer`, `licensing` and `freshWithinMonths`), `get_record`, `find_related`, `coverage_summary` (all four dimensions), `compare`, `list_sections`, `recent_changes`, `find_eval_orphans`, `find_substrate_risk`, `predict_citations` and `list_breakouts`. It fails on empty results for search, the filters, the record, sections and the citation lookup; for the rest it prints and doesn't assert. It does not go through the MCP protocol.
- [x] **AC5 (R25, R26)** `handler.test.ts`: `initialize` echoes `2025-06-18` and declares `tools`; `notifications/initialized` returns 202; an unknown method returns `-32601`; a batch of two returns two replies.
- [x] **AC6 (R29)** `handler.test.ts`: `tools/list` returns 11 tools.
- [x] **AC7 (R29, R30)** `handler.test.ts` calls `ask_catalog`, `check_stack` (flags Flowise), `find_alternatives` (migration to the OpenAI Agents SDK), `check_compatibility` (Mem0 and Qdrant are `documented`), `get_system`, `estimate_memory_cost`, `estimate_vector_store_cost`, `plan_stack` (with `add: ['voice']`, which returns a voice pick and a `stack.yml`) and `context_pack` (keeps every component of the support-agent blueprint and has its working rules).
- [x] **AC8 (R10, R30)** `handler.test.ts`: `check_stack` and `plan_stack` with `sheet: true` return rows (one per pick for `plan_stack`) and, for `check_stack`, a CSV with the compliance column.
- [x] **AC9 (R31, R32)** `handler.test.ts`: the merged-away id `qdrant-cloud--cloud-qdrant-io` resolves to `qdrant--qdrant-tech`; a memory system has taxonomy axes and a vector database has `taxonomy: null`.
- [x] **AC10 (R27)** `handler.test.ts`: `get_system` with an unknown id returns `isError: true`.
- [x] **AC11 (R28)** `handler.test.ts`: `GET /mcp` returns 405, and `GET /` lists silo endpoints including `/mcp/coding`.
- [x] **AC12 (R33)** `handler.test.ts`: `/mcp/retrieval` lists `estimate_vector_store_cost` and `ask_catalog` and not `estimate_memory_cost`; `/mcp/memory` `ask_catalog` returns only records in the silo; `plan_stack` on `/mcp/memory` returns `-32602`; `/mcp/nope` returns 404.
- [x] **AC13 (R22, R23)** `publish-mcp.yml` itself fails when the versions or names disagree, before anything is published.
- [ ] **AC14 (R2)** **Gap:** no test asserts the 26-tool list or its count. `test-silos.ts` only checks that more than 20 tools exist.
- [ ] **AC15 (R4, R5, R10)** **Gap:** no test calls any stdio tool other than `search_records` through the protocol. `check_stack`, `plan_stack`, `context_pack`, `ask_catalog`, the two choosers, the estimators, `check_compatibility`, `system_history` and `find_alternatives` are only covered through their shared modules (`test-stack-check.ts`, `test-composer.ts`, `test-chooser.ts`, `test-infra.ts` and the cost tests) and the worker test. The Zod schemas and the `sheet` branch in `server.ts` are untested.
- [ ] **AC16 (R8)** **Gap:** no test for redirect resolution on stdio.
- [ ] **AC17 (R12, R13)** **Gap:** no test for `LANDSCAPE_SILO`, the `--silo=<id>` form, the exact `SILO_CORE_TOOLS` list, `ask_catalog` scoping, or the 11 silos other than `memory`.
- [ ] **AC18 (R9)** **Gap:** no test for taxonomy gating on stdio `get_record`.
- [ ] **AC19 (R16 to R18)** **Gap:** no test for the bundled-data layout. Nothing builds the tarball (`npm pack`) and starts the server from it, so a file missing from `prepack` would only be found after a publish.
- [ ] **AC20 (R28)** **Gap:** `handler.test.ts` has no case for `OPTIONS` and CORS, a body that isn't JSON (400), `ping`, the fallback protocol version, `/health`, a method other than GET, POST or OPTIONS, or a tool name not in the list on the unscoped endpoint.
- [ ] **AC21 (R29, R30)** **Gap:** `choose_memory_layer` and `choose_framework_or_store` are not called in `handler.test.ts`.
- [ ] **AC22 (R34)** **Gap:** `worker/src/index.ts` (the `FILES` map, `DATA_BASE`, the edge cache options and the failed-load retry) isn't tested. The handler test supplies its own loader and its own copy of the file map, so a path that changes in the repo breaks the live endpoint without failing a test.
- [ ] **AC23 (R33)** **Gap:** no test that a silo tool the Worker doesn't offer is dropped (see Known gaps).

## Design

```mermaid
flowchart LR
  pure["Shared logic modules<br>mcp/src/*.ts"] --> stdio["Stdio server<br>mcp/src/server.ts<br>26 tools"]
  pure --> hosted["Request handler<br>worker/src/handler.ts<br>11 tools"]
  disk[("data/ in the repo<br>or bundled in the npm package")] --> stdio
  raw[("main branch on<br>raw.githubusercontent.com")] -->|"edge cache 1 hour"| hosted
  silos[("taxonomy/silos.json")] -->|"--silo or LANDSCAPE_SILO"| stdio
  silos -->|"/mcp/silo"| hosted
  stdio --> npm["npm: landscape-mcp<br>and MCP Registry"]
  stdio --> client["MCP client<br>Claude Code, Desktop, Cursor"]
  hosted --> cf["Cloudflare Worker<br>/mcp"]
  cf --> client
```

**Two servers, one logic layer.** The stdio server wraps `mcp/src/tools.ts` and the shared modules in the MCP SDK. The Worker implements the protocol by hand (the `rpc()` function in `handler.ts`) so it has no dependency on the SDK and runs in a Worker isolate. It imports the same shared modules from `../../mcp/src/`, which is why a change to those files can change the hosted endpoint. The handler takes a `load(file)` function, so the Worker passes a fetch and the test passes `readFileSync`.

**Why the hosted set is smaller.** The 11 hosted tools are the ones an agent uses to choose, check and plan: they need no heavy fitting (the citation model takes about 5 seconds) and no whole-catalog scans. The research tools (`coverage_summary`, `find_substrate_risk`, `list_breakouts` and the rest) are stdio only.

**Silos.** A silo is a set of sections plus a list of `mcpTools`, read from `taxonomy/silos.json`. Both servers filter the tool list and scope text search. Neither filters tools such as `get_record`, so a silo narrows what is advertised, not what the catalog holds.

## Test plan

`npm test` in `mcp/` for the stdio server and its shared modules; `npx tsx worker/test/handler.test.ts` for the endpoint. The silo test spawns the built `dist/server.js`, so it needs `npm run build` first. There is no test against a deployed Worker.

## Rollout and operations

- **Release the stdio server.** Bump `mcp/package.json` and `mcp/server.json` together (version and package version) on a dataset release, then push a `data-v*` tag or run **Publish MCP server**. The `NPM_TOKEN` secret is needed. If the npm version is already out, use `registry_only`.
- **Deploy the Worker.** Cloudflare Workers Builds deploys `worker/` on every push to `main`. Data changes need no redeploy: the edge cache expires within an hour. The **Deploy MCP worker** workflow is the alternative.
- **Add a hosted tool.** Add it to `TOOLS` and to the `switch` in `call()`, and add a case to `handler.test.ts`. A silo only lists it if the silo's `mcpTools` names it.
- **Add a silo.** Edit `taxonomy/silos.json`. Both servers read it. The stdio package needs a new release to ship it; the Worker picks it up within the cache hour.
- Rolling back the Worker is redeploying an earlier commit. Rolling back the package is publishing a new version, since npm versions can't be reused.

## Known gaps

- Test gaps AC14 to AC23.
- **README disagrees with the code.** `mcp/README.md` says "13 tools" in two places and documents 13; the server registers 26. Its tool section has no entry for `list_products`, `check_stack`, `choose_memory_layer`, `choose_framework_or_store`, `plan_stack`, `context_pack`, `ask_catalog`, `estimate_memory_cost`, `estimate_vector_store_cost`, `check_compatibility`, `system_history` or `find_alternatives`; `context_pack` and the silo flag have their own sections. It lists `search_records(query, section?, tier?, limit?)` without `product`, `freshWithinMonths`, `layer` or `licensing`. It says `get_record` "returns `null`" for an unknown id; the server returns `{ "error": "Record not found: <id>" }`. It says "Local stdio only. No remote / hosted MCP", which the hosted endpoint contradicts. It quotes "912 records" and "68 cells" and "528 typed edges"; the catalog now holds 1,006 records and 2,542 edges. Its examples pin `landscape-mcp@1.0.0` while the package is 1.0.1.
- Other count and version mismatches: `worker/README.md` says the stdio server has 25 tools (26 in the code). `mcp/package.json` says "912 records × 85 columns + 528 typed edges". `mcp/server.json` says "~950 AI agent memory, framework and vector-store systems". The header comments in `server.ts` and `test-tools.ts` say "9" and the end of `test-tools.ts` says "All 11 tools exercised". The server reports its own version as `1.0.0` (`server.ts`, `new McpServer`) while the package is 1.0.1, and the Worker's `ask_catalog` description and `initialize` instructions say "950+".
- The id redirect (R8) covers `id`, `record_id` and `ids` only. `compare` (`id_a`, `id_b`), `between_models` (the two anchors) and `find_substrate_risk` (`substrate`) do not follow redirects.
- Silo tools the Worker doesn't offer are dropped without notice. Of the 11 silos, `research` lists 4 own tools and the Worker offers none of them, so `/mcp/research` serves `ask_catalog` and `get_system` only. `assistants` offers none of its 3 either, and `memory`, `models`, `security`, `evals` and `vertical` lose one or more (for example `compare`, `recent_changes`, `search_records`).
- The silo core differs: stdio keeps 8 discovery tools, the Worker keeps 2 (`ask_catalog`, `get_system`).
- Error reporting differs: stdio returns `{ "error": … }` without `isError`; the Worker sets `isError: true`. The Worker doesn't validate arguments against its published schema: a missing `id` becomes `no record undefined`, and more than 8 ids to `check_compatibility` are cut to 8 without a message. The Worker's published `plan_stack` schema has no `layers` property, though the handler passes it through, and `workload` is described in text rather than as typed fields.
- `.github/workflows/deploy-worker.yml` watches only six files in `mcp/src/` (`chooser.ts`, `chooser-infra.ts`, `compat.ts`, `stack-check.ts`, `search.ts`, `costs.ts`), but the handler also imports `composer.ts`, `context-pack.ts`, `procurement.ts`, `stack-costs.ts` and `vector-costs.ts`. The Workers Builds path in the worker README watches all of `mcp/src/*`, so this matters only for the Actions route.
- `/mcp/<silo>` accepts only lowercase ids with digits and hyphens. A path such as `/mcp/Memory` isn't recognised as a silo and serves the whole catalog.
- No rate limit or request-size limit in the code. Cloudflare's own platform limits apply.

## Success metrics

Agents calling the tools and installs of `landscape-mcp` and the hosted URL: see [`PRODUCT.md`](../product/PRODUCT.md#success-metrics). The numbers come from npm downloads and Cloudflare request analytics, which aren't recorded in the repo yet.

## Open questions

- Should the Worker drop silo tools it doesn't offer visibly (a note in the `initialize` instructions), or should the missing tools be added?
- Should the stdio server return `isError: true` on not-found, as the Worker does?

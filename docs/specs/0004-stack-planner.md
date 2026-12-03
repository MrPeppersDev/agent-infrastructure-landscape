---
spec: 0004
title: Stack planner (web /build, MCP plan_stack, CLI landscape stack, blueprints)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Stack planner

> **Retrospective spec.** It describes what the stack planner does as of 2026-12-03, written from the code (`mcp/src/composer.ts`, `mcp/src/stack-costs.ts`, `mcp/src/context-pack.ts`, `mcp/src/scaffold.ts`, `mcp/src/procurement.ts`, `mcp/src/gen-blueprints.ts`, `mcp/src/server.ts`, `worker/src/handler.ts`, `cli/src/landscape.ts`, `web/src/routes/build/`, `blueprints/`) and its tests (`mcp/src/test-composer.ts`, `mcp/src/golden-stacks.ts`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them.

## Summary

Given a product type and a few requirements, the planner picks one catalogued system for each layer of an AI agent stack: framework, model, memory, vector store and so on. It gives the cited reasons for each pick, why the runners-up lost, how to leave each pick, which picks are documented to work together, a risk score, an OWASP LLM Top 10 coverage map, an eval plan and a monthly cost estimate from published prices. It writes a `stack.yml` that the stack check can watch. It runs in the browser (`/build`), from an agent (MCP `plan_stack`), in a terminal (`landscape stack`) and, for six fixed product types, as committed reference blueprints.

## Problem

A stack is about ten systems that have to work together. The single-layer choosers (spec 0005) can't say whether their picks have a recorded integration with each other, what the whole stack costs or where it is risky. See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P1 Stack chooser | A defensible pick per layer that fits together | Answers the `/build` form, reads the reasons, runs `landscape stack` |
| P3 Coding agent | Current facts as tool calls | Calls `plan_stack`, or `context_pack` with a `stack.yml` |
| P2 Stack maintainer | A file the stack check can watch | Saves the `stack.yml`, adds the OPML feeds |
| P4 Reviewer | One sheet per vendor | Downloads the security-review sheet for the picks |

## Goals and non-goals

- Goal: one cited pick per layer, with every reason a catalogued cell value or edge.
- Goal: say "not recorded" or "unconfirmed" when the catalog doesn't know, never "incompatible" or "yes".
- Goal: same logic on every surface (one module, `mcp/src/composer.ts`).
- Non-goal: picking by adoption. GitHub stars are a labelled tiebreaker and are not scored.
- Non-goal: a judgement-based risk score. The score only adds up cited facts.
- Non-goal: deploying anything. The compose file is a local starter.

## Requirements (as built)

**Layers and presets**
- **R1** The planner MUST know 15 layers: `framework`, `model`, `serving`, `gateway`, `orchestration`, `memory`, `vectors`, `graph`, `embeddings`, `tools`, `sandbox`, `browser`, `voice`, `observability`, `guardrails` (`LAYERS`). Each layer draws from named catalog sections, optionally narrowed by a name or type pattern (`inLayer`).
- **R2** MUST offer six product presets (`PRODUCTS`): `support-agent`, `coding-agent`, `research-agent`, `voice-agent`, `multi-agent-workflow`, `rag-copilot`. Each lists its layers. An unknown product falls back to the `support-agent` layers.
- **R3** The default stack MUST be `support-agent`, language `any`, hosting `any`, `oss` false, `mcp` false (`DEFAULT_STACK`).
- **R4** `layers` MUST replace the preset's layers and `add` MUST add to them. With `hosting: self` and no `layers`, the planner MUST add the `serving` layer.
- **R5** Layers MUST be picked in a fixed order (framework, voice, model, serving, gateway, orchestration, memory, vectors, graph, embeddings, tools, sandbox, browser, observability, guardrails), so later layers can prefer systems that work with earlier picks. The output MUST be ordered the way the preset lists the layers.
- **R6** The memory layer MUST draw from the app pool (Dedicated memory layers, Framework-embedded memory, Platform-provider memory, Retrieval-as-memory hybrids) or, for `coding-agent`, the coding pool (Coding-agent memory, File-backed / editor paradigms, Claude Code memory mechanisms). In the coding pool it MUST drop finished coding agents and instruction-file conventions (`CODING_PRODUCT`).

**Requirements and exclusion**
- **R7** The language requirement MUST apply only to layers used through an SDK (framework, orchestration, memory, vectors, graph, tools, sandbox, browser, voice, observability). The MCP requirement MUST apply only to framework, memory and tools. `hosting: managed` MUST NOT apply to library layers (framework, orchestration).
- **R8** A must-have (language, self-host, managed, open source, MCP) MUST count as met only when a catalog cell confirms it. A system whose cell says no MUST be ruled out. A system whose cell is empty MUST go to a "maybe" list with the must-have named as unconfirmed.
- **R9** A layer's pick MUST come from the confirmed list. Only when it is empty MAY the pick come from the maybe list, and then `pickUnconfirmed` MUST be true.
- **R10** Systems with lifecycle severity 3 or more (archived, deprecated, shut down) MUST be ruled out.
- **R11** With `hosting: self`, the `model` layer MUST rule out any model whose licence cell doesn't name published weights (Apache, MIT, BSD, open weights, community or research licence, Gemma). Reason: "no open weights to run on your own servers".
- **R12** With `compliance` codes, every non-library layer MUST rule out a system whose `compliance-certifications` cell lacks any code. An empty cell MUST count as unconfirmed ("Compliance"), and a full match MUST add a cited "Compliance:" reason. Library layers are exempt.
- **R13** Only one system per brand MUST be ranked in a layer (`brand()` of the name, so "Qdrant" and "Qdrant Cloud" are one).

**Scoring and ranking**
- **R14** The base score MUST come from the same function as the framework and data chooser (`scoreInfraDetailed`, see spec 0005): tier, confirmed must-haves, documentation, recent release and lifecycle penalty. GitHub stars MUST NOT be scored.
- **R15** The planner MUST subtract 0.5 for maturity `alpha` or `preview`.
- **R16** The planner MUST add an ecosystem bonus from curated `integrates-with` edges: with n distinct counterparts, `min(2.5, log2(1 + n) × 0.5)`, and for the `model` layer `min(5, n / 10)`. The reason cites `/compatibility?ids=<id>` on the site.
- **R17** For each earlier pick, a candidate with a documented integration MUST gain 1.5 and a "Works with <pick>" reason carrying the edge's text, verification stamp and citation. A candidate with only a mention MUST gain 0.5. A candidate that is already picked for another layer MUST lose 5.
- **R18** Ranking MUST be score, then documentation depth, then GitHub stars, then name. For the `model` layer the stars step MUST be skipped and the "Adoption" reason removed, because stars measure open-weight repositories, not use.
- **R19** `pin` (layer to record id) MUST fix a layer's pick, mark it `pinned` and still score it. If the pinned system fails a hard requirement, the pick MUST carry a warning "pinned, but <reason>". An unknown id MUST be ignored. `avoid` MUST remove ids from every layer's pool.

**Explanations**
- **R20** Each layer MUST list why-not entries for the next two ranked systems, and for up to two of the best-known systems ruled out by a hard requirement (tier 2 or better, most GitHub stars first). Each entry MUST give at least one reason: no recorded integration with a pick, a missing fact, an unconfirmed must-have, a lifecycle warning, or the score gap. A tie MUST be explained as a tie.
- **R21** Each layer MUST carry an exit path (`ExitPath`): self-host and open-source status with the cell that shows it, a fallback, official migration notes when the catalog has them, and the cost of switching.
- **R22** The fallback MUST be the best-ranked other system, of a different brand, that is open source or self-hostable, preferring one with severity 0.
- **R23** Switching MUST report the fallback, how many of the other picks it is documented to work with, whether migration notes exist, and a monthly delta only when both sides have a published price. Otherwise it MUST say why there is no number.

**Whole-stack results**
- **R24** The planner MUST report the integration status of every pair of picks as `documented`, `mentioned` or `not-recorded`. It MUST NOT say "incompatible".
- **R25** The risk score MUST be the sum of cited factors, rounded to 0.1, with level `low` below 3, `medium` below 6 and `high` otherwise. Factors: lifecycle (points = severity, for any status other than active), maturity (0.5 beta, 1 other non-GA), vendor concentration (1 for two layers from one brand, 2 for three or more), bus factor (1 when OpenDigger reports fewer than 5 participants), licence (1 for source-available or a past relicence), unconfirmed must-haves (0.5 per pick), unrecorded integration (0.5 per pair among 11 layer pairs that matter, such as framework with memory, gateway with model, vectors with embeddings) and gap (1 per wanted layer with no pick).
- **R26** The planner MUST map the OWASP Top 10 for LLM Applications (LLM01 to LLM10) to the layers that address each risk. A risk MUST be `addressed` when a picked layer covers it, `gap` when none does, and `practice` (LLM03, LLM08) when no component covers it alone.
- **R27** The eval plan MUST name the observability pick and up to six benchmarks from the catalog that match the product (for example SWE-bench for coding agents), skipping archived ones and sorted by tier then name. With a memory pick it MUST add LongMemEval and LoCoMo.
- **R28** When the context carries pricing, the plan MUST include a monthly cost from published list prices (`stackCost`) at the given workload. Defaults: 1,000 runs a day, 6 model calls of 3,000 input and 400 output tokens, 4 tool calls, 1,000 users, 1,000,000 vectors, 1,000 embedding tokens a run. A component with no published price MUST be listed as unpriced and the total MUST say it is a lower bound. Self-hosting estimates MUST be kept out of the published total (`range`).

**Files the plan produces**
- **R29** `stack.yml` MUST hold `version: 1`, `product`, `requirements` (language, hosting, oss, mcp) and `components` as one `layer: record-id` line per pick, with the name as a comment. The stack check reads it back.
- **R30** The OPML bundle MUST hold one feed outline per pick, pointing at `<site>/feeds/<id>.xml`.
- **R31** `answersFromStackYaml` MUST turn a `stack.yml` into answers that keep the product and requirements and pin every component to its layer.
- **R32** The context pack MUST be a Markdown section for AGENTS.md or CLAUDE.md with the components (id, packages, docs), lifecycle warnings, migration notes or fallback, documented integrations, unrecorded pairs, and working rules that point at `check_stack` and `get_record`.
- **R33** The security-review sheet MUST have one row per pick and 14 columns (attestations, compliance as stated, data handling, encryption, SSO/RBAC, deployment, deployment locus, licence, licensing model, SDK languages, protocols, maturity, HQ, pricing). Every value MUST carry its citation. An empty value MUST read "not published", linking the vendor's trust page when the catalog has one. CSV and Markdown MUST both be available.
- **R34** `landscape init` MUST write six files from a plan: `stack.yml`, `docker-compose.yml` (picks with an official single image), `.env.example`, `security-review.csv`, `AGENTS-stack.md` and `README.md`.
- **R35** `slimPlan` MUST return the plan without internal objects: each pick's id, name, page and feed links, reasons, unconfirmed list, warning, why-not, exit path, candidate and ruled-out counts, documented integrations, risk, security, evals, cost, `stackYaml` and `opml`.

**Surfaces**
- **R36 (Web)** `/build` MUST be prerendered and re-plan in the browser as answers change. It MUST sync product, language, hosting, `oss`, `mcp`, `add` and `compliance` to the URL, accept a workload, and offer downloads of `stack.yml`, the context pack, the OPML feeds and the sheet (CSV and Markdown). Each pick MUST link to a pick-feedback issue template.
- **R37 (MCP)** `plan_stack` MUST accept `product`, `language`, `hosting`, `oss`, `mcp`, `layers`, `add`, `pin`, `avoid`, `workload`, `compliance` and `sheet`, and return `slimPlan`. With `sheet: true` it MUST add the sheet rows, CSV and Markdown.
- **R38 (Worker)** The hosted endpoint MUST serve `plan_stack` with the same logic and the same `sheet` option.
- **R39 (CLI)** `landscape stack [product]` MUST accept `--language`, `--hosting`, `--oss`, `--mcp`, `--add`, `--avoid`, `--pin layer=id`, `--compliance`, `-o/--out` (stack.yml), `--opml`, `--sheet` (`.csv` or `.md`) and `--json`. It MUST reject an unknown product and map moved ids through the redirect table for `--avoid` and `--pin`.
- **R40 (Blueprints)** `make blueprints` MUST write, for each of the six products, a README, `stack.yml`, `stack.self-hosted.yml` (hosting self, open source) and `docker-compose.yml` under `blueprints/<product>/`, with production write-ups from `data/blueprints/evidence.json`, and a `blueprints/README.md` index. Every component of a committed blueprint MUST be a catalog record and MUST NOT be archived or shut down.

## Acceptance criteria (as tested)

All of these run in `cd mcp && npm test` (CI: `web-check.yml` on changes to `mcp/`, `data/`, `web/` and `worker/`; `publish-mcp.yml`), against the real catalog. The assertions are invariants, not specific picks.

- [x] **AC1 (R2, R10)** `mcp/src/test-composer.ts`: every product composes with one result per preset layer, and no pick has severity 3 or more.
- [x] **AC2 (R20)** The same test: every why-not entry gives a reason, and a pick is never its own runner-up.
- [x] **AC3 (R25, R26)** The same test: the level follows the score, every risk factor has points and a detail, and the OWASP map has 10 items starting at LLM01.
- [x] **AC4 (R27)** The same test: benchmarks are catalog records.
- [x] **AC5 (R21, R23)** The same test: every exit path with a fallback has a switching note naming that fallback, and shared integrations count only the other picks.
- [x] **AC6 (R28)** The same test: where there is a cost range, it brackets the published total.
- [x] **AC7 (R33)** The same test: one sheet row per pick, every value has a citation, the CSV has the expected header and one line per row, and the Markdown lists attestations.
- [x] **AC8 (R29)** The same test: `stack.yml` is detected by file name and by content, holds every pick, and every component is in the stack index.
- [x] **AC9 (R8, R9)** The same test: with `oss: true`, confirmed picks are open source. With `hosting: self`, confirmed picks are self-hostable.
- [x] **AC10 (R4)** The same test: self-hosting adds the `serving` layer.
- [x] **AC11 (R19, R4)** The same test: an avoided id is never picked, a pinned id is used and marked `pinned`, and `add: ['voice']` adds the layer.
- [x] **AC12 (R12)** The same test: with `soc2-type2`, any pick that has a compliance cell lists it. **Gap:** the check is skipped for picks with an empty cell, so it doesn't show that unknown goes to unconfirmed.
- [x] **AC13 (R11)** The same test: for four products with `hosting: self`, the model's licence is not proprietary or "not applicable", and no pick is managed-only.
- [x] **AC14 (R30, R35)** The same test: one OPML feed per pick pointing at `/feeds/<id>.xml`, and the slim plan links each pick and its feed.
- [x] **AC15 (R40)** The same test: every `stack.yml` and `stack.self-hosted.yml` in `blueprints/` has only catalog components, none archived.
- [x] **AC16 (R17, R24)** The same test: "Works with" reasons cite a URL, and pair statuses are only `documented`, `mentioned` or `not-recorded`.
- [x] **AC17 (R31, R32)** The same test: the coding-agent blueprint's `stack.yml` becomes answers that pin every component, the plan keeps them all, and the pack names each by id and has its sections.
- [x] **AC18 (R34)** The same test: `initFiles` writes the six files, `stack.yml` lists every pick, compose starts every pick with an official single image, `.env.example` covers every pick, and the CSV has one row per pick.
- [x] **AC19 (R2, R5, R14 to R19)** `mcp/src/golden-stacks.ts`: 20 recorded questions (176 layer picks, in `golden-stacks.json`). Each layer keeps its pick and the two runners-up from the review of 2026-10-30. The test fails when a pick leaves that set. Re-record after review with `node dist/golden-stacks.js --update`, which also writes a table, `golden-stacks.md`, to review.
- [x] **AC20 (R37, R38)** `worker/test/handler.test.ts`: `plan_stack` with `add: ['voice']` returns a voice pick and a `stack.yml`, and `sheet: true` returns one row per pick.
- [x] **AC21 (R36)** `web/scripts/smoke.mjs` (PR checks): `/build?product=coding-agent&language=typescript` shows the layers (including a sandbox), at least 6 picks, a `stack.yml`, a context pack with working rules, a feedback link per pick and 10 OWASP rows.
- [ ] **AC22 (R15, R16, R17)** **Gap:** no test asserts the score bonuses and penalties (alpha and preview, ecosystem, 1.5 documented, 0.5 mentioned, minus 5 for a repeated pick).
- [ ] **AC23 (R25)** **Gap:** no test checks the points of each risk factor or the 11 layer pairs, only that points are above 0 and the level matches the score.
- [ ] **AC24 (R22)** **Gap:** no test that the fallback is open source or self-hostable, of another brand, and prefers severity 0. Migration notes are not asserted.
- [ ] **AC25 (R18)** **Gap:** no test that the model layer drops the "Adoption" reason.
- [ ] **AC26 (R19)** **Gap:** no test for a pinned system that fails a requirement, or for an unknown pinned id.
- [ ] **AC27 (R4, R28)** **Gap:** no test for `layers` replacing the preset or for a custom `workload`.
- [ ] **AC28 (R39)** **Gap:** no test for the CLI `stack` command. The MCP stdio `plan_stack` tool has no direct test either (the shared module and the worker do).
- [ ] **AC29 (R40)** **Gap:** `make blueprints` output is checked for valid components only. Nothing fails when a committed blueprint is older than the catalog.

## Design

```mermaid
flowchart LR
  ans["Answers<br>product, language, hosting<br>oss, mcp, compliance"] --> plan["planStack"]
  cat[("Catalog items<br>and integration edges")] --> plan
  price[("Published prices")] --> plan
  plan --> pick["One pick per layer<br>reasons, why-not, exit path"]
  plan --> whole["Pairs, risk, OWASP<br>evals, cost"]
  pick --> yml["stack.yml"]
  yml --> chk["Stack check<br>and the Action"]
  yml --> pack["Context pack<br>init files"]
  pick --> sheet["Security-review sheet"]
  pick --> bp["Blueprints"]
  pick --> out{{"Surface"}}
  whole --> out
  out --> web["/build"] & mcp["plan_stack"] & cli["landscape stack"]
```

**How a layer is picked.** For each layer, in the fixed order, the planner takes the catalog systems in that layer's sections and scores each with the framework and data chooser's scoring (spec 0005), then applies the layer rules above (open weights, compliance, maturity, ecosystem, integration with earlier picks). Confirmed candidates are ranked by score, documentation depth, GitHub stars and name. The first one wins unless a pin says otherwise. The same module is used by the web page, the MCP servers, the worker and the CLI.

**Modules.** `composer.ts` holds layers, presets, scoring, why-not, exit paths, risk, OWASP, evals, `stack.yml`, OPML and `slimPlan`. `stack-costs.ts` prices a plan from `data/pricing/`. `procurement.ts` builds the sheet. `context-pack.ts` writes the pack and reads `stack.yml` back. `scaffold.ts` writes the `init` files. `gen-blueprints.ts` writes `blueprints/`.

**Data.** `data/pricing/stack.json`, `memory.json` and `vector.json` for cost, `data/migrations.json` for exit paths, `data/blueprints/images.json` for compose images and `data/blueprints/evidence.json` for the production write-ups.

## Test plan

`npm test` in `mcp/` runs `test-composer.js` and `golden-stacks.js`; the worker test and the Playwright smoke test run in the web check. The golden file is the guard on ranking: a ranking or data change that moves a pick fails CI until someone reviews the new picks and re-records them.

## Rollout and operations

- Blueprints: `make blueprints` after catalog changes, then commit `blueprints/`.
- Golden picks: after an intended ranking or data change, review `golden-stacks.md` and re-record.
- A new layer needs an entry in `LAYERS`, a place in the picking order and, if it should count in the risk score, the layer pairs.
- Rolling back is reverting the code change. Plans are computed on request and nothing is stored.

## Known gaps

- Test gaps AC12 and AC22 to AC29.
- `stack.yml` records language, hosting, `oss` and `mcp`, but not `compliance`, `avoid` or the workload. A plan rebuilt from the file pins every component, so picks hold, but the requirements behind them are lost.
- The web page doesn't put `pin`, `avoid` or the workload in the URL, so those can't be shared as a link. The CLI has no `--layers` or `--workload`, and the hosted endpoint's published schema doesn't list `layers`.
- The cost estimate covers published prices only. Self-hosting is a labelled range from assumptions, not a quote.
- The "tied on fit" why-not text always names adoption (GitHub stars) as the tiebreaker, even when documentation depth or name decided it, and for the model layer, where stars are not used.

## Success metrics

Plans produced and saved `stack.yml` files that reach the stack check: see [`PRODUCT.md`](../product/PRODUCT.md#success-metrics). Pick-feedback issues per plan ("Was this pick right?") are the quality signal.

## Open questions

- Should `stack.yml` keep `compliance` so a re-plan reproduces the same requirements?

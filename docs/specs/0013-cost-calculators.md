---
spec: 0013
title: Cost calculators (memory layers, vector stores and the whole-stack bill)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Cost calculators

> **Retrospective spec.** It describes what the cost calculators do as of 2026-12-08, written from the code and data (`mcp/src/costs.ts`, `mcp/src/vector-costs.ts`, `mcp/src/stack-costs.ts`, `mcp/src/composer.ts`, `mcp/src/server.ts`, `mcp/src/data.ts`, `worker/src/handler.ts`, `cli/src/landscape.ts`, `web/src/routes/costs/`, `web/src/routes/build/`, `data/pricing/memory.json`, `data/pricing/vector.json`, `data/pricing/stack.json`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them. The planner that consumes the whole-stack bill is [spec 0004](0004-stack-planner.md).

## Summary

Three calculators turn a workload into a monthly cost from the vendors' published list prices: managed memory layers (6 vendors), managed vector stores (6 vendors) and a whole agent stack (the components a stack plan picked). Each result shows its arithmetic, the pricing page it came from and the date the prices were checked. A price the vendor doesn't publish is never guessed: it shows as "contact sales" or "not published", and a total that leaves something out says it is a lower bound. They run in the browser (`/costs`, `/build`), from an agent (`estimate_memory_cost`, `estimate_vector_store_cost`, `plan_stack`; stdio server and hosted endpoint) and in a terminal (`landscape stack`).

## Problem

Agent-stack prices are per token, per request, per credit, per agent or per metered unit, and the plans differ in what they include. An engineer comparing Mem0, Zep and Supermemory, or Pinecone and Turbopuffer, can't compare the pages without doing the arithmetic for their own workload. Vendor-written comparisons rank their own product. The catalog's rule is a source and a date on every fact ([`CLAUDE.md`](../../CLAUDE.md)), so a number with no source can't ship. No evidence yet on how often the calculators are used; see [`PRODUCT.md`](../product/PRODUCT.md#research-plan).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P1 Stack chooser | What will this memory layer, vector store or whole stack cost at my volume | `/costs`, the monthly cost on `/build`, `landscape stack` |
| P3 Coding agent | A cost figure with its source, as a tool call | `estimate_memory_cost`, `estimate_vector_store_cost`, `plan_stack` |
| P4 Reviewer | Whether a number is a published price or an assumption, and how old it is | Reads the working, the "checked" date and the self-hosting assumptions |
| P5 Vendor | Their pricing represented correctly | Corrects a price by editing the pricing file (the page footer links it) |

## Goals and non-goals

- Goal: every number traces to a vendor pricing page or a labelled assumption, with the date checked.
- Goal: the same logic on every surface (`costs.ts`, `vector-costs.ts`, `stack-costs.ts` are pure and dependency-free).
- Non-goal: a quote. Enterprise and custom tiers are not priced; usage beyond the largest published plan is "contact sales", never extrapolated.
- Non-goal: LLM and tool usage the memory layer bills separately, egress, backups, support and engineering time.
- Non-goal: refreshing prices automatically. The `data/pricing/` files are edited by hand from the vendor pages.

## Requirements (as built)

**Memory-layer calculator** (`mcp/src/costs.ts`)
- **R1** The workload MUST be `users`, `messagesPerUser`, `bytesPerMessage`, `retrievalsPerMessage` and `agentsPerUser`, defaulting to 1,000 users, 60 messages, 600 bytes, 1 retrieval and 1 agent (`DEFAULT_WORKLOAD`). Writes a month are users × messages; searches are writes × retrievals; tokens are writes × bytes × 0.25 (`TOKENS_PER_BYTE`).
- **R2** A vendor's `model` MUST select the arithmetic, and each result MUST carry `monthlyUsd`, `plan`, `working` (plain-words arithmetic), `caveat` and `source`:
  - `requests` (Mem0): the first listed plan whose `adds` covers the writes and whose `retrievals` covers the searches.
  - `credits` (Zep): credits per message = `ceil(bytesPerMessage / credit_bytes)` (350 bytes per credit), at least 1; the cheapest plan, adding whole top-ups (`topup_credits`, `topup_usd`) when the credits exceed the plan's.
  - `metered-credits` (Supermemory, Honcho): usage = tokens ÷ 1M × `memory_text_per_m_tokens` + searches ÷ 1M × `search_per_m_queries`; the cheapest plan whose included `credit_usd` covers it, or one with `topup: true` charged for the excess.
  - `tokens` (Cognee): $0 on the free plan while tokens fit its allowance, else the published per-million-token rate, with the caveat that one workspace is assumed.
  - `agents` (Letta): users × `agentsPerUser` agents; the first plan whose `agents` allowance fits, else the published per-active-agent rate with a caveat that LLM and tool usage are billed separately and not estimated.
- **R3** When no plan covers the usage, the estimate MUST be `monthlyUsd: null`, `plan` the vendor's `beyond` text and a caveat that the vendor quotes this privately. It MUST NOT extrapolate.
- **R4** `estimateAll` MUST sort by `monthlyUsd` ascending, with "contact sales" (null) last and ties by system name.

**Vector-store calculator** (`mcp/src/vector-costs.ts`)
- **R5** The workload MUST be `vectors`, `dimensions`, `metadataBytes`, `writesPerMonth`, `queriesPerMonth` and `batchSize`, defaulting to 1,000,000 vectors, 1,536 dimensions, 500 metadata bytes, 100,000 writes, 1,000,000 queries and a batch of 100 (`DEFAULT_VECTOR_WORKLOAD`). Bytes per vector are 4 × dimensions + metadata; storage is vectors × bytes ÷ 10^9 GB.
- **R6** Each vendor's `model` MUST select its published rules:
  - `pinecone`: write units per request = max(5, ceil(request KB × 1)), read units per query = max(0.25, namespace GB × 1); the Starter or Builder plan when storage, write units and read units all fit its quotas, else Standard: storage × $0.33 + $4 per 1M write units + $16 per 1M read units, with a $50 monthly minimum. The low end of the published regional ranges is used.
  - `turbopuffer`: storage × $0.33 per GB-month, writes at $2 per GB with a batch discount of min(0.5, 0.2 × (log10 KB − 1)), queries on the namespace size (at least 1.28 GB, with volume discounts above 32 and 128 GB) at $1 per PB; Launch plan, $16 monthly minimum.
  - `weaviate`: vector dimensions in millions × $0.00465 + storage GiB × $0.12 + backup GiB × $0.03036; Flex plan, $45 monthly minimum.
  - `zilliz`: insert vCUs (0.25 per KB written) + read vCUs (at least 6 per query); the Free tier when storage and vCUs fit, else Serverless at $4 per 1M vCUs.
  - `unpublished` (Qdrant Cloud, LanceDB Cloud): `monthlyUsd: null`, plan "Rates not published", the caveat from the vendor's `notes`.
- **R7** A component whose rate the vendor doesn't publish MUST be left out and the result marked `atLeast: true` (Zilliz, whose serverless storage rate isn't published). The page shows "from $X" for such a result when X is above 0.
- **R8** `vectorEstimateAll` MUST sort like R4.

**Price data** (`data/pricing/`)
- **R9** `memory.json` MUST hold `note`, `checked` (2026-10-27) and `vendors` (6: Mem0, Zep & Graphiti, Supermemory, Cognee, Letta / MemGPT, Honcho). Each vendor MUST record `system`, `model`, `source` (the pricing page), `plans`, `beyond` (what lies past the published plans) and optional `notes`, plus `credit_bytes` or `rates` where its model needs them. Enterprise and custom tiers are not priced.
- **R10** `vector.json` MUST hold `note`, `checked` (2026-10-27) and `vendors` (6: Pinecone, Turbopuffer, Weaviate Cloud, Zilliz Cloud, Qdrant Cloud, LanceDB Cloud). Each vendor MUST record `system`, `record` (the catalog record id, used for links), `model`, `source`, `notes`, `not_published` (what the vendor does not publish), and `plans`, `rates`, `unit_rules` or `units` as its model needs.
- **R11** `stack.json` MUST hold `checked` (2026-10-29) and four lists, each entry with the catalog record `id` and a `source` URL: `models` (24 entries, a flagship and a cheapest model for each of 12 families, with `inputPerMtok` and `outputPerMtok`), `metered` (26 services with a `unit`, monthly `plans` with `included` units, an `overage` or graduated `tiers`, a `beyond` text and `notes`), `gatewayFees` (1: OpenRouter, 5.5%) and `embeddings` (5, with `perMtok`).
- **R12** `stack.json` MUST also hold `selfHost` for components with no published price: `checked` (2026-10-31), a `note`, 5 reference `instances` (`small` AWS t3.medium, `medium` m6i.large, `memory` r6i.xlarge, `gpu-a10` g5.xlarge, `gpu-h100` Lambda H100), each with `label`, `usdPerHour`, `source` and `confidence` (`medium` for the four AWS prices read from a third-party index, `high` for Lambda's own page), and `layers`: for each of 15 layers, a `low` and `high` instance or `null` for none, and a `note`.
- **R13** The files MUST record a date for the file, not for each entry. The surfaces show it as "checked <date>", and `plan_stack` reports the oldest of the three price-file dates.

**Whole-stack calculator** (`mcp/src/stack-costs.ts`)
- **R14** The workload MUST be `runsPerDay`, `llmCallsPerRun`, `inputTokensPerCall`, `outputTokensPerCall`, `toolCallsPerRun`, `users`, `sandboxMinutesPerRun`, `browserMinutesPerRun`, `voiceMinutesPerRun`, `vectors` and `embeddingTokensPerRun`, defaulting to 1,000, 6, 3,000, 400, 4, 1,000, 0, 0, 0, 1,000,000 and 1,000 (`DEFAULT_STACK_WORKLOAD`). A month is 30 days.
- **R15** `stackCost(components, pricing, workload)` MUST return one `CostLine` per component with a `status` of `priced`, `contact-sales` or `unpriced`, and `knownMonthlyUsd`, the sum of the lines with a number. A component is looked up by record id in this order: gateway fee, embedding, model, metered service; then, for layer `memory` or `vectors`, by matching the first word of its name to a vendor in `memory.json` or `vector.json`; otherwise it is `unpriced`.
- **R16** A model line MUST price calls = runs × calls per run at input and output tokens per call, at the flagship's list price, and list the other models of the family as "With <model> instead: $X a month". Prices are before caching and batch discounts. An embedding line MUST price runs × `embeddingTokensPerRun` at the vendor's default model.
- **R17** A metered line MUST convert the workload to the service's unit (`traces`, `spans`, `llm-requests`, `tool-calls`, `sandbox-minutes`, `browser-minutes`, `voice-minutes`, `users`; spans are model plus tool calls) and take the cheapest option: a plan that includes the units, or a plan plus its published overage (a plan's own `overage` overrides the service's; `overage: null` hard-caps a plan), or graduated `tiers` where published. With no option it MUST be `contact-sales`, never extrapolated.
- **R18** A gateway-fee line MUST be the fee percentage of the stack's priced model spend (lines whose id is a model family), wherever the gateway sits in the list. With no priced model it MUST stay `unpriced`.
- **R19** The memory line reuses `estimate` with messages per user = round(runs × 30 ÷ users) × 2, 600 bytes, 1 retrieval; the vector line reuses `vectorEstimate` with the default vector workload except `vectors` and queries = runs × 30 × max(1, calls ÷ 2).
- **R20** `lowerBound` MUST be true when any line isn't `priced`. `checked` MUST be the oldest of the non-empty `checked` dates of the three price files.
- **R21** When `selfHost` exists, `range` MUST give `lowUsd` and `highUsd` = published total plus, for each `unpriced` line whose layer is in `selfHost.layers`, the instance's hourly price × 730 hours at the low and high instance (0 for `null`). It MUST count priced, estimated and contact-sales lines, leave contact-sales lines outside the range, list each assumption with its basis and sources, and never add an estimate to `knownMonthlyUsd`. Without `selfHost`, `range` MUST be null.
- **R22** Each layer's exit path in a plan MUST carry `switching` when a fallback exists (`composer.ts`): the fallback, the monthly price difference (`monthlyDeltaUsd`) when both pick and fallback are `priced` at the plan's workload, else a note saying which side has no published price or needs a quote, the number of the plan's other picks the fallback is documented to work with, and whether migration notes exist. It is a monthly difference, not a one-off migration cost.

**Surfaces**
- **R23** `/costs` MUST have two tabs (`?tab=vector` for vector stores), a form per calculator (inputs with `min` 0), and results sorted as above. Each result shows the monthly cost ("Contact sales" or "Not published" when null; "from $X" for an `atLeast` result), the plan, the working, the caveat and a link to the pricing page with the date checked. The workload is kept in the query string for values that differ from the defaults, and `fromUrl` ignores values that are not finite non-negative numbers. A footer links the pricing files for corrections.
- **R24** The stdio server MUST register `estimate_memory_cost` and `estimate_vector_store_cost`, taking the workload fields as optional non-negative numbers (`bytesPerMessage` and `dimensions` at least 1, `batchSize` at least 1) and returning `workload`, `pricesChecked` and `estimates`. The hosted endpoint (`/mcp`) MUST offer both tools with the same defaults and output, accepting any numeric argument without bounds.
- **R25** `plan_stack` (stdio and hosted), `landscape stack` and `/build` MUST include `plan.cost` when the context carries all three price files: the web, the stdio server and the CLI pass them; the hosted endpoint passes them from the files it fetches from `main`. `/build` MUST show "$low to $high" with the contact-sales line count when there is a range with estimated lines, else "at least" the known total when `lowerBound`, with the workload inputs editable. The CLI prints the published total, "at least" when `lowerBound`, and each line; it prints no range and has no workload option.
- **R26** The silos `memory` and `retrieval` list `estimate_memory_cost` and `estimate_vector_store_cost` among their `mcpTools` ([spec 0011](0011-catalog-silos.md)).

## Acceptance criteria (as tested)

- [x] **AC1 (R14 to R21)** `mcp/src/test-stack-costs.ts` (27 checks, fixture prices): monthly units per meter; model cost = 30M input × $3 + 7.5M output × $15; overage on a free plan when cheaper than moving up; the smallest covering plan without overage; "contact sales" beyond the largest plan; a hard-capped plan is skipped; a plan's own overage rate wins; graduated tiers; embedding cost; the total sums priced lines; an unpriced component makes a lower bound; `checked` is the oldest file date; a gateway fee is 5% of the priced model spend and stays unpriced with none.
- [x] **AC2 (R12, R21)** The same test: the memory layer's estimate is 0.1 × 730 to 1 × 730; a library layer estimates to 0; the range is priced plus estimates (202.5 + 73 to 202.5 + 730); counts of priced, estimated and contact-sales lines; estimates never enter `knownMonthlyUsd`; no assumptions table gives no range.
- [x] **AC3 (R5 to R8)** `mcp/src/test-vector-costs.ts` (8 checks, live `data/pricing/vector.json`): at the default workload Pinecone is about $111.09 on Standard, Turbopuffer is at its $16 minimum, Weaviate at $45, Zilliz about $24.65 and `atLeast`, Qdrant and LanceDB are not priced, and every estimate has working and an `https` source; a small workload fits Pinecone Starter at $0.
- [x] **AC4 (R24)** `worker/test/handler.test.ts`: `estimate_memory_cost` with 50 users returns at least 5 estimates; `estimate_vector_store_cost` with 10,000 vectors prices Pinecone at $0; `/mcp/retrieval` lists `estimate_vector_store_cost` and not `estimate_memory_cost`.
- [x] **AC5 (R23)** `web/scripts/smoke.mjs`: `/costs?users=50` shows at least 5 results; `/costs?tab=vector` prices at least 4 vendors; the inputs stay inside their fields at 1,440 px.
- [x] **AC6 (R24)** `mcp/src/test-silos.ts`: every silo's `mcpTools` exist on the stdio server, which includes both estimate tools.
- [ ] **Gap (R1 to R4)** No test covers `costs.ts` (the five memory pricing models, the contact-sales path, the sort). The worker test only counts estimates.
- [ ] **Gap (R15, R19)** `test-stack-costs.ts` has no memory or vector vendors (`vendors: []`), so the name matching and the workload mapping to the two calculators are untested.
- [ ] **Gap (R22, R25)** `mcp/src/test-composer.ts` builds its context without prices (`const ctx = { items, records, edges }`), so `p.cost` is null and its check that "the cost range brackets the published total" never runs; the `switching` checks see only the "no published price" note. [Spec 0004](0004-stack-planner.md) AC6 cites that check. No test runs `plan_stack` with prices.
- [ ] **Gap (R24)** No test calls the stdio `estimate_memory_cost` or `estimate_vector_store_cost` or checks their input bounds.
- [ ] **Gap (R9 to R13)** No test or check validates the price files (required keys, `source` URLs, that each `id` is a catalog record) or their age. Today every `id` in `stack.json` is a catalog record and each vendor has a `source`; nothing enforces it.
- [ ] **Gap (R13)** Nothing refreshes the pricing files or warns when they age. They were checked on 2026-10-27 to 2026-10-31, 38 to 42 days before this spec. The vendor price sweep ([spec 0012](0012-bots.md)) covers catalog cells, not these files.

## Design

```mermaid
flowchart LR
  mem[("memory.json<br>6 vendors")] --> c["costs.ts<br>estimate, estimateAll"]
  vec[("vector.json<br>6 vendors")] --> v["vector-costs.ts<br>vectorEstimate"]
  stk[("stack.json<br>models, metered, fees,<br>embeddings, selfHost")] --> s["stack-costs.ts<br>stackCost"]
  c --> s
  v --> s
  c --> costs["/costs memory tab<br>estimate_memory_cost"]
  v --> costs2["/costs vector tab<br>estimate_vector_store_cost"]
  s --> plan["composer.ts planStack<br>plan.cost, exit.switching"]
  plan --> out["/build, plan_stack,<br>landscape stack"]
```

**Honesty rules**, shared by the three modules (stated in each file's header): only published plans and rates are used; usage beyond the largest published plan with no published overage is "contact sales"; a vendor that publishes no rates is "not published"; a component whose rate is missing is left out and the result is a lower bound; every result shows its arithmetic and links its pricing page. Self-hosting is the one place the stack calculator uses an assumption, and it is kept out of the published total and labelled as an estimate with its instance prices and sources.

**Where the data loads.** The web imports the three files at build time (`/costs` imports memory and vector, `/build` all three). The stdio server reads them through `loadPricing`, `loadVectorPricing` and `loadStackPricing`, from `data/` in the npm package (copied at `npm pack`) or `data/pricing/` in a checkout. The hosted endpoint fetches `pricing-memory.json`, `pricing-vector.json` and `pricing-stack.json` from `main` at request time, cached for an hour, and falls back to empty price lists (and so an empty estimate list) if a file can't be fetched.

**Matching.** The stack calculator matches models, metered services, gateway fees and embeddings by catalog record id, and memory and vector vendors by the first word of the component's name (`Zep & Graphiti` matches a pick named "Zep"). The `record` field in `vector.json` is used only for links on `/costs`.

## Test plan

- `cd mcp && npm run build && npm test` (runs `test-stack-costs.js`, `test-vector-costs.js`, `test-composer.js`, `test-silos.js`).
- `npx tsx worker/test/handler.test.ts`.
- `cd web && node scripts/smoke.mjs` after a build.
- Manual, when a price changes: edit the vendor entry from its pricing page, set the file's `checked` date, run the tests, and compare one result against the vendor's own calculator.

## Rollout and operations

No flags. A price change is a data change to one of the three files; `web-check.yml` runs on PRs touching `data/**`. The web picks it up at the next Pages build, the hosted endpoint within the hour, and the stdio package at the next release (the data is copied at `npm pack`). `deploy-worker.yml` redeploys the worker on changes to `mcp/src/costs.ts` but not to `vector-costs.ts`, `stack-costs.ts` or `composer.ts`, which the handler also imports; the Cloudflare build on `main` (see the runbook) may deploy those. No runbook entry exists for stale prices.

## Success metrics

Visits to `/costs` and `/build`, hosted `estimate_*` and `plan_stack` calls, and the age of the oldest price file. None is measured today. See [`PRODUCT.md`](../product/PRODUCT.md#success-metrics).

## Known gaps

- The six Gap items under acceptance criteria.
- **A Milvus pick gets no Zilliz price.** The stack calculator matches vendors by the first word of the name (R15). `vector.json` names the vendor "Zilliz Cloud", whose catalog record is `milvus--milvus-io` ("Milvus"), so a plan that picks Milvus finds no vendor and the line is `unpriced`, although `/costs` links the two. The `record` field already holds the id (`mcp/src/stack-costs.ts`, the `key` helper and the `vectors` branch). The same first-word rule would price any record whose name starts with "Mem0", "Zep", "Cognee" or "Letta" (for example "Mem0 MCP (official)") as that vendor if it were picked for the memory layer.
- **The CLI hides the range.** `landscape stack` prints the published total and "at least", and no self-hosting range or workload option, while `/build` and the blueprints show the range (`cli/src/landscape.ts`, the `plan.cost` block).
- **The worker accepts unbounded inputs.** The hosted `estimate_*` tools take any number, including negatives, where the stdio tools bound them (`worker/src/handler.ts`, the two `estimate_*` cases). A negative workload prices at the cheapest plan.
- The price files carry one date each, not one per vendor, so a single stale vendor can't be seen. The `checked` text on a result is the file's date.
- `extraction/pricing-2026-10-29/REPORT.md` says 20 model prices in 10 families and 25 metered services; the file has 24 prices in 12 families and 26 services.
- `costs.ts` matches `requests` plans in file order (the first plan that fits), so a vendor's plans MUST be listed smallest first; nothing checks that.

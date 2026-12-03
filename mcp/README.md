# landscape-mcp

An MCP server that exposes the [AI Agent Infrastructure Landscape](../README.md) catalog as a structured query interface for MCP clients (Claude Desktop, Claude Code, Cursor, Cline, etc). It runs locally over stdio. A hosted, stateless HTTP endpoint with a smaller tool set is described in [`worker/README.md`](../worker/README.md).

**Read-only.** Wraps `data/landscape.json` (about 1,000 AI agent systems) plus `data/landscape.edges.json` (typed edges between them). The [live site](https://mrpeppersdev.github.io/agent-infrastructure-landscape/) shows current counts. Submissions still go through the [/submit route](../web) and GitHub Issues.

## Why this exists

The catalog's edge over LLM synthesis is structured, maintained data. This MCP server makes that data directly addressable from any MCP-capable client — search, compare, drill into edges, surface coverage gaps. Instead of competing with LLMs, it becomes a tool LLMs use.

See [issue #48](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/48) for context.

## Quickstart — local clone (recommended today)

```bash
git clone https://github.com/MrPeppersDev/agent-infrastructure-landscape.git
cd agent-infrastructure-landscape/mcp
npm install
npm run build
node dist/test-tools.js   # smoke test — calls every tool, prints results
npm start                 # runs the server on stdio (Ctrl-C to exit)
```

To wire your local clone into Claude Code:

```bash
claude mcp add landscape -- node /absolute/path/to/repo/mcp/dist/server.js
```

Restart Claude Code; the tools below are now available.

To wire your local clone into Claude Desktop, edit your config:

- macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`
- Windows: `%APPDATA%\Claude\claude_desktop_config.json`
- Linux: `~/.config/Claude/claude_desktop_config.json`

Add:

```json
{
  "mcpServers": {
    "landscape": {
      "command": "node",
      "args": ["/absolute/path/to/repo/mcp/dist/server.js"]
    }
  }
}
```

Restart Claude Desktop. The `landscape` server should appear in the MCP menu.

## Quickstart — npx

The package is published to npm with a bundled dataset snapshot, so the install collapses to one line:

```bash
# Claude Code
claude mcp add landscape -- npx -y landscape-mcp@1.0.1
```

```json
// Claude Desktop config
{
  "mcpServers": {
    "landscape": {
      "command": "npx",
      "args": ["-y", "landscape-mcp@1.0.1"]
    }
  }
}
```

### MCP Registry

`server.json` describes this server for the [official MCP Registry](https://registry.modelcontextprotocol.io) as `io.github.MrPeppersDev/landscape`. The registry checks that the npm package's `mcpName` matches, so publish in this order, keeping the versions in `package.json` and `server.json` equal:

```bash
cd mcp && npm publish                 # landscape-mcp at the version in package.json
mcp-publisher login github            # signs in as the repo owner
mcp-publisher publish                 # reads server.json
```

### Versions

npm version tracks the bundled `data-vX.Y.Z` tag; bump on dataset releases only. Pin to a specific version (e.g. `landscape-mcp@1.0.1`) when you care about reproducibility — otherwise `npx -y landscape-mcp` picks up whichever dataset shipped most recently.

## One silo only

`--silo <id>` (or `LANDSCAPE_SILO=<id>`) scopes the server to one [catalog silo](../taxonomy/silos.json), such as `memory`, `coding`, `retrieval` or `security`. `landscape silos` lists them all. The CLI has the same flag, but only `landscape search` uses it (see [`cli/README.md`](../cli/README.md)). A scoped server lists only the discovery tools (`search_records`, `ask_catalog`, `get_record`, `find_related`, `list_sections`, `list_products`, `recent_changes`, `system_history`) plus the silo's own tools. `search_records` and `ask_catalog` then search the silo's sections; an explicit `section` or `product` filter still reaches the whole catalog.

```sh
claude mcp add landscape-memory -- node /absolute/path/to/repo/mcp/dist/server.js --silo memory
```

The CLI example is `landscape --silo coding search "memory"`.

## Context pack for coding agents

`context_pack` returns a short Markdown section for `AGENTS.md` or `CLAUDE.md`. It lists the system chosen for each layer of a stack (catalog id, packages, docs), the documented integrations between them, lifecycle warnings and exit paths, and working rules that point the agent at `check_stack` and `get_record`. Pass a `stack.yml` from `plan_stack`, /build or a blueprint to describe that exact stack. The CLI does the same with `landscape context stack.yml --out AGENTS.md`, and /build has a download.

## Tools

The server registers 26 tools. All are read-only. Inputs are JSON; outputs are JSON text, except `context_pack`, which returns Markdown. Each tool is listed once below. `?` marks an optional input; every other input is required. Ids of records that were merged into another record resolve to the record they were folded into.

With `--silo`, the server lists only the discovery tools plus that silo's own tools (see [One silo only](#one-silo-only)).

### Search and records

- `search_records(query: string, product?: string, section?: string, tier?: 1-5, freshWithinMonths?: 1-120, layer?: "agent-infra" | "model-infra" | "large-models", licensing?: "open-source" | "open-core" | "commercial", limit?: 1-200)`: free-text substring search over id, name, description and claims. Returns compact summaries. `limit` defaults to 25. `product` is a family id from `list_products`; `section` is an exact primary-section name from `list_sections`; `tier` runs from 1 (battle-tested) to 5 (theoretical); `freshWithinMonths` keeps records whose latest upstream commit or catalog audit is that recent.
- `ask_catalog(query: string, limit?: 1-50)`: plain-language search such as "self-hosted vector db with MCP, python". Requirement phrases are checked against catalogued facts and the rest ranks the results. Each hit lists the requirements it confirms and the ones the catalog cannot confirm. `limit` defaults to 10.
- `get_record(id: string)`: the full record for a stable id: all cells, section memberships and, for memory systems, the taxonomy. If the id is not in the catalog it returns an `{error}` object, not `null`.
- `find_related(id: string, edge_type?: EdgeType)`: every edge touching the record, in both directions, with summaries of the records on the other end. Edge types are listed [below](#edge-types).
- `compare(id_a: string, id_b: string)`: cell-by-cell comparison of two records across every column, plus any direct edges between them. Returns an `{error}` object if an id is unknown.
- `list_sections()`: the alphabetised primary section names. Use them as the `section` filter on `search_records`.
- `list_products()`: the five product families with id, name, tagline, sections and record count. Use the id as the `product` filter on `search_records`.
- `recent_changes(since?: string)`: records whose latest release (or creation date, if there is no release) is on or after `since`. `since` is `YYYY`, `YYYY-MM-DD` or a full ISO timestamp. Omit it for the 20 most recent. The date is when the upstream product shipped, not when the catalog changed.
- `system_history(id: string)`: recorded changes to one system (lifecycle, licence, latest release, pricing, deployment, MCP and A2A support, ownership), newest first, each with date and citation, plus any migration note. Returns an `{error}` object for an unknown id.

### Choose and plan

- `choose_memory_layer(building?: "app" | "coding", hosting?: "self" | "managed" | "any", oss?: boolean, mcp?: boolean, conflict?: "history" | "latest" | "llm" | "any", shape?: "facts" | "conversations" | "documents" | "relationships" | "any")`: three memory-layer picks with cited reasons, an also-consider list, and systems the catalog cannot confirm a must-have for. Archived systems are never recommended.
- `choose_framework_or_store(kind: "framework" | "data", need?: string, language?: "python" | "typescript" | "any", hosting?: "self" | "managed" | "any", oss?: boolean, mcp?: boolean, existing?: boolean)`: the same for agent frameworks, durable-execution engines, tool and auth platforms, code sandboxes, vector databases, knowledge-graph stores and embedding services. `need` is `library | durable | tools | nocode | sandbox` for `framework` (default `library`) and `vectors | graph | embeddings` for `data` (default `vectors`). `existing` applies to `data` only.
- `find_alternatives(id: string, limit?: 1-20)`: live alternatives to a system, ranked by shared memory design, section and must-haves. Archived systems are excluded. `limit` defaults to 5.
- `check_compatibility(ids: string[1-8], limit?: 1-100)`: for two or more ids, every pair with the catalog's evidence that they integrate. "not-recorded" means no source either way, not incompatible. With one id, it lists what that system is documented to work with (`limit` defaults to 30).
- `plan_stack(product?: string, language?: string, hosting?: string, oss?: boolean, mcp?: boolean, layers?: string[], add?: string[], pin?: Record<string,string>, avoid?: string[], workload?: object, compliance?: string[], sheet?: boolean)`: a full stack in one call: one cited pick per layer, a "why not" for runners-up, exit paths, a risk score from cited facts, an OWASP LLM Top 10 coverage map, an eval plan, a monthly cost estimate and a `stack.yml`. `product` is `support-agent` (default), `coding-agent`, `research-agent`, `voice-agent`, `multi-agent-workflow` or `rag-copilot`. `sheet: true` adds a procurement sheet.
- `context_pack(stack?: string, product?: string, language?: string, hosting?: string, oss?: boolean, mcp?: boolean)`: a Markdown section for `AGENTS.md` or `CLAUDE.md` describing the stack. Pass `stack` (a `stack.yml`) for an exact stack, or the same answers as `plan_stack`.
- `between_models(anchor_low_id: string, anchor_high_id: string, use_case?: string, k?: 1-50)`: records whose cost and capability composite falls between two anchor records, each with a score in [0, 1], a rationale and caveats. `use_case` is one tag from `scoped-agentic`, `long-running-session`, `multi-agent-coordination`, `memory-augmented-chat`, `code-generation-focused`, `analytical-summarization`, `latency-sensitive`, `offline-capable`. `k` defaults to 5. The CLI offers the same as `landscape recommend between`.
- `recommend_for_project(description?: string, structured?: object, max_results?: 1-50, categories?: ("memory" | "harness" | "model")[])`: ranked candidates split by category, from a free-text description or a structured form. Matching is deterministic keyword and synonym matching against the 8-tag vocabulary above, not an LLM. If both inputs are given, `structured` wins. `structured` takes optional `project_shape` (`single-agent` | `multi-agent` | `chat` | `pipeline`), `scale` (`prototype` | `production` | `large-scale`), `latency_budget_ms`, `persistence` (`none` | `session` | `long-term`), `deployment` (`cloud` | `self-hosted` | `offline`) and `cost_ceiling_usd_per_mtok`. `max_results` defaults to 5 per category. The CLI offers the same as `landscape recommend for`.

### Check

- `check_stack(manifest: string, filename?: string, format?: "package.json" | "requirements.txt" | "pyproject.toml" | "mcp-config" | "stack.yml" | "list", sheet?: boolean)`: paste a dependency manifest or MCP client config. It reports which dependencies are catalogued systems that are archived, deprecated, in maintenance, acquired, renamed, stale (no commits in 12+ months) or locked to one model vendor, with evidence URLs and up to three replacements. It also returns a stack audit (layers covered and missing, vendor concentration, licence mix) and version drift. `sheet: true` adds a security-review sheet.
- `find_eval_orphans()`: products with at least one observability tool but no eval tools, where the absence of evals was checked. It surfaces the gap described in [LangChain's State of Agent Engineering 2025](https://www.langchain.com/state-of-agent-engineering-2025) survey (89% have observability, 52% have evals).
- `find_substrate_risk(substrate: string)`: records that depend at run time on a substrate such as "OpenAI", "Anthropic" or "MCP". Use it for blast-radius and lock-in questions. The substrate resolves by exact id, then by case-insensitive name or id substring, picking the match with the most incoming runtime-dependency edges.
- `find_by_decay_cause(cause: string)`: records whose `decay_cause` matches. Values: `acquired`, `pivoted`, `unfunded`, `lost-benchmark-race`, `superseded`, `archived`, `research-complete`, `unknown`.

### Costs

- `estimate_memory_cost(users?: number, messagesPerUser?: number, bytesPerMessage?: number, retrievalsPerMessage?: number, agentsPerUser?: number)`: monthly cost of managed memory layers for a workload, from each vendor's published plans and rates, with the arithmetic and the pricing page. Usage beyond the largest published plan is reported as contact-sales. Defaults: 1,000 users, 60 messages per user, 600 bytes, 1 retrieval per message, 1 agent per user.
- `estimate_vector_store_cost(vectors?: number, dimensions?: number, metadataBytes?: number, writesPerMonth?: number, queriesPerMonth?: number, batchSize?: number)`: monthly cost of managed vector stores from published rates. A component whose rate is not published is left out and the result is marked `atLeast`. Defaults: 1,000,000 vectors, 1536 dimensions, 500 metadata bytes, 100,000 writes, 1,000,000 queries, batches of 100.

### Research and analysis

- `coverage_summary(dimension: "observability" | "cost" | "eval" | "benchmark")`: per-feature counts for one dimension. Percentages use the analysed set (records with at least one yes or no signal) as the denominator, not the whole catalog.
- `predict_citations(record_id: string)`: the fitted Wang-Song-Barabási log-normal citation model for one academic-paper row: immediacy, peak time, longevity, predicted asymptote with a 90% interval, 10-year prediction, R², phase and breakout probability. Method: Wang, Song and Barabási, *Science* 342:127 (2013). Returns an `{error}` object if the record is not a paper or has no citation trajectory.
- `list_breakouts(limit?: 1-50)`: the papers predicted to break out: growth-phase papers with the largest asymptote-to-observed ratio. `limit` defaults to 15.

### Edge types

`find_related` accepts these values for `edge_type`:

- `built-on`: built on top of another product
- `runtime-dependency`: declared dependency at run time (for example on a foundation model)
- `extends`: extends another product's capability
- `forks`: code fork
- `integrates-with`: supports integration with the target
- `competes-with`: competes for the same customer
- `inspired-by`: design or research influence
- `cites`: academic citation (from Semantic Scholar; surfaces an `isInfluential` flag)
- `same-team-as`: same originating team or org
- `succeeds`: successor product or paper

## Data freshness

The server loads `data/landscape.json` and `data/landscape.edges.json` from the repo at process start and caches in memory. Restart the server (or your MCP client) to pick up dataset updates. The data files are semver-tagged via GitHub Releases (`data-v1.0.0` onwards) — see [`data/README.md`](../data/README.md).

## Implementation notes

- **Pure query layer.** [`src/tools.ts`](./src/tools.ts) contains every query as a pure function: `(records, edges, args) → result`. The MCP server (`src/server.ts`) is a thin wrapper that registers each function with the SDK. The CLI in issue #49 imports the same `tools.ts` directly.
- **No mutations.** Submissions go through the [/submit web form](../web) → GitHub Issues. This is intentional: an editorial review step is what makes the catalog trustworthy, and a write tool would bypass that.
- **No network.** All queries run against the local JSON snapshot. No external API calls.

## Constraints

- **Local stdio.** This package runs over stdio only. For a hosted endpoint (stateless Streamable HTTP, a smaller tool set), see [`worker/README.md`](../worker/README.md).
- **Read-only.** No write tools.
- **No auth.** Not needed for local stdio.

## Licence

Code is Apache-2.0. The bundled data is CC-BY-4.0. See [`NOTICE`](./NOTICE).

## Related work

- [#35](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/35) — standalone versioned dataset (T0-1)
- [#37](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/37) — claim-tier provenance (T0-3)
- [#46](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/46) — runtime-dependency edges (T2-1) — powers `find_substrate_risk`
- [#49](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/49) — local CLI tool (consumes `tools.ts` directly)

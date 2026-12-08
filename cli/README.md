# landscape-cli

A command-line interface to the [AI Agent Infrastructure Landscape](../README.md) catalog, a catalog of about 1,000 AI agent systems. Pairs with the [local-stdio MCP server](../mcp/README.md) — same data, same query layer, different consumption mode.

**Use the CLI when** you want terminal exploration, scripting / agentic pipelines, CI integrations, or one-off queries without spinning up a chat interface.
**Use the MCP server when** you want LLM-driven interactive use through Claude Code, Claude Desktop, Cursor, or any other MCP client.

The pure query layer lives in [`../mcp/src/tools.ts`](../mcp/src/tools.ts) and is imported directly — there is exactly one source of truth for catalog logic, no drift between the CLI and the MCP server.

## Quickstart

The CLI currently runs from a checkout of this repository. Its build imports the compiled query layer from `../mcp/dist`, so it is not installable from npm on its own.

From a fresh checkout:

```bash
git clone https://github.com/MrPeppersDev/agent-infrastructure-landscape.git
cd agent-infrastructure-landscape/mcp && npm install && npm run build
cd ../cli && npm install && npm run build
./dist/landscape.js sections        # smoke test
```

The CLI imports compiled JS from `../mcp/dist/`, so `mcp/` must be built first. (The `npm install` step in `cli/` runs `tsc` via the `prepare` script, which builds the CLI itself.)

To put `landscape` on your PATH from the checkout:

```bash
cd cli && npm link        # symlinks `landscape` into your npm global bin
landscape sections
```

## Commands

Run `landscape --help` for the generated reference and `landscape <command> --help` for one command. Commands marked **writes** create or change local files; every other command only reads.

### Search and records

| Command | What it does |
|---|---|
| `search <query>` | Free-text search over id, name, description and claims. Options: `-s, --section <name>`, `-t, --tier <n>`, `-l, --limit <n>` (default 25, max 200). Respects `--silo`. |
| `show <id>` | Print the full record: all cells, taxonomy and section memberships. |
| `related <id>` | Edges touching a record, in both directions. Option: `-e, --edge-type <type>`. |
| `compare <id_a> <id_b>` | Cell-by-cell comparison of two records, plus direct edges between them. |
| `sections` | List the primary section names. |
| `silos` | List the catalog silos with their system counts, sections and tools. |
| `recent` | Records updated since a date. Option: `-s, --since <date>` (`YYYY`, `YYYY-MM-DD` or ISO); omit for the 20 most recent. |
| `info` | CLI version, catalog schema version, generation date and record and edge counts. |

### Choose and plan

| Command | What it does |
|---|---|
| `choose` | Recommend a memory layer. Options: `--coding`, `--hosting <self\|managed\|any>`, `--oss`, `--mcp`, `--conflict <history\|latest\|llm\|any>`, `--shape <facts\|conversations\|documents\|relationships\|any>`. |
| `choose-stack <kind>` | Recommend an agent framework or data store. `kind` is `framework` or `data`. Options: `--need <n>`, `--language <python\|typescript\|any>`, `--hosting`, `--oss`, `--mcp`, `--existing` (data only). |
| `stack [product]` | Plan a whole stack: one cited pick per layer, exit paths, risk score, OWASP LLM Top 10 coverage, eval plan and a `stack.yml`. Options: `--language`, `--hosting`, `--oss`, `--mcp`, `--add <layers>`, `--avoid <ids>`, `--pin <layer=id,...>`, `--compliance <codes>`, `-o, --out <file>`, `--opml <file>`, `--sheet <file>`. **Writes** a file for each of `--out`, `--opml` and `--sheet`. |
| `init [stackfile]` | Write a starter into a folder: `stack.yml`, `docker-compose.yml` for the self-hostable picks, `.env.example`, a security-review sheet, a context pack and a README. Options: `--product <p>`, `--language`, `--hosting`, `--oss`, `--dir <path>` (default `.`), `--force`. **Writes** files, and refuses to overwrite existing ones without `--force`. |
| `context [stackfile]` | A Markdown section for `AGENTS.md` or `CLAUDE.md` describing your stack. Options: `--product <p>`, `--out <file>`. With `--out` it **writes**: it appends to the file if it exists. |
| `rules` | A Markdown section for `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md` that tells a coding agent to check each AI dependency against the catalog before adding it. Needs no stack. Option: `--out <file>` (**writes**: appends if the file exists). |
| `alternatives <id>` | Live alternatives to a system. Option: `-l, --limit <n>` (default 5). |
| `compat <ids...>` | Do these systems work together? Integration evidence for each pair; with one id, what it works with. |
| `recommend between <low-id> <high-id>` | Rank candidates between two cost and capability anchors. Options: `-u, --use-case <tag>`, `-k, --k <n>` (default 5, max 50). |
| `recommend for [description]` | Rank candidates from a free-text description or structured flags. Options: `--shape`, `--scale`, `--latency-ms <n>`, `--persistence`, `--deployment`, `--cost-ceiling <usd>`, `-k, --k <n>`, `--category <list>`. |

### Check

| Command | What it does |
|---|---|
| `check [file]` | Check a manifest (`package.json`, `requirements.txt`, `pyproject.toml`, MCP config) for catalogued dependencies that are archived, deprecated, acquired, renamed or stale. Reads stdin when the file is omitted or `-`. Options: `-f, --format <fmt>`, `--all`, `--fail-on-attention`. |
| `eval-orphans` | Products with observability but no evals (absence verified). |
| `substrate-risk <substrate>` | Records that depend at run time on a substrate such as "OpenAI" or "MCP". |
| `decay-cause <cause>` | Records whose decay cause matches (`archived`, `acquired`, `superseded`, `research-complete`, ...). |

### Research and analysis

| Command | What it does |
|---|---|
| `coverage <dimension>` | Per-feature coverage stats. `dimension` is `observability`, `cost`, `eval` or `benchmark`. |
| `predict <id>` | Citation breakout prediction for an academic-paper record. |
| `breakouts` | Top predicted citation breakouts. Option: `-l, --limit <n>` (default 15, max 50). |

### Global flags

- `--json`: emit machine-readable JSON to stdout. Every command takes it except `init` and `context`, which print text.
- `--csv`: emit CSV. Only the tabular commands honour it: `search`, `show`, `related`, `compare`, `sections`, `recent`, `coverage`, `eval-orphans`, `substrate-risk`, `decay-cause`, `predict`, `breakouts`, `recommend between` and `recommend for`.
- `--silo <id>`: scope to one [catalog silo](../taxonomy/silos.json). You can also set `LANDSCAPE_SILO=<id>`. Write it before the command: `landscape --silo coding search "memory"`. **Today it affects only `search`**, which then searches the silo's sections (an explicit `-s` section still reaches the whole catalog). Every other command ignores it. An unknown silo id is an error. `landscape silos` lists the ids.
- `--help`, `-h`: generated help.
- `--version`, `-V`: print the CLI version, read from `package.json`.

`NO_COLOR=1` disables ANSI colour; `FORCE_COLOR=1` enables it even when stdout isn't a TTY. By default colour is on when stdout is interactive.

### Exit codes

- `0`: success.
- `1`: an error. Examples: record not found, unknown dimension or option value, unreadable file, `init` refusing to overwrite. `show` and `predict` also exit 1 when the record is missing or has no fit, even with `--json`. Error messages go to stderr.
- `2`: `check --fail-on-attention` found at least one dependency that needs attention. Use it to fail a CI job.

## Worked examples

### Find production-ready memory products

```bash
landscape search "memory" --tier 1 --section "Dedicated memory layers"
```

Returns the T1 (battle-tested) records in the Dedicated memory layers section, sorted as the catalog stores them. Pair with `--limit 5` to cap output.

### Blast-radius analysis: what depends on Anthropic?

```bash
landscape substrate-risk Anthropic
```

Resolves "Anthropic" to the foundation-models record (picking the substrate with the most incoming runtime-dependency edges, by default) and lists every product that declares a runtime dependency. Useful for answering "how many products break if Claude pricing changes?".

### Compare two memory products

```bash
landscape compare mem0--mem0-ai zep-graphiti--getzep-com
```

Cell-by-cell side-by-side. Shows direct edges between the two records first, then prints each column with `=` for matching cells and `≠` for diverging cells. Use `--json` to feed into a diff tool.

### Pipe into a script

```bash
landscape eval-orphans --json | jq -r '.orphans[] | .id'
```

The `--json` flag emits the raw `tools.ts` result; pair it with `jq`, `yq`, or any JSON-aware downstream to extract whatever shape you need. CSV output works the same way for the commands listed under `--csv` above.

### Rank candidates between two anchors

```bash
landscape recommend between amazon-nova-family--aboutamazon-com openai-realtime-api--platform-openai-com \
  --use-case scoped-agentic -k 5
```

Picks records whose cost × capability composite sits between the two anchors. The `--use-case` flag accepts a single tag from the controlled vocabulary (`scoped-agentic`, `long-running-session`, `multi-agent-coordination`, `memory-augmented-chat`, `code-generation-focused`, `analytical-summarization`, `latency-sensitive`, `offline-capable`). Cells with LLM-unverified provenance are excluded from the score and surfaced as `[LLM-unverified]` caveats. `--json` is byte-identical (modulo a trailing newline) to the `between_models` MCP tool response.

### Recommend by free-text or structured constraints

```bash
landscape recommend for "long-running multi-agent system that needs offline capability" -k 3
```

Or via the structured form (wins over a free-text description when both are supplied):

```bash
landscape recommend for --shape multi-agent --persistence long-term --deployment offline -k 3
```

Parses the description deterministically against the 8-tag controlled vocabulary (keyword and synonym matching, **not** an LLM) and ranks candidates split by category: `memory`, `harness`, `model`. Structured-form flags: `--shape` (`single-agent`/`multi-agent`/`chat`/`pipeline`), `--scale` (`prototype`/`production`/`large-scale`), `--latency-ms`, `--persistence` (`none`/`session`/`long-term`), `--deployment` (`cloud`/`self-hosted`/`offline`), `--cost-ceiling`. Use `--category memory,harness` to restrict output to a subset. Matched / unmatched terms are surfaced in the text-mode "Parsed as:" header so it's visible what the parser ignored.

### Build a Makefile target around the catalog

```make
.PHONY: list-eval-orphans
list-eval-orphans:
	@cd cli && ./dist/landscape.js eval-orphans --csv > ../extraction/eval-orphans.csv
```

The CLI is designed to be composable into scripts and CI: deterministic output, non-zero exit on errors (record not found, unknown dimension, etc.) and on `check --fail-on-attention`, and machine-readable formats on demand.

## How the CLI relates to the MCP server

| | MCP server | CLI |
|---|---|---|
| Surface | stdio JSON-RPC | shell commands |
| Consumer | MCP clients (Claude Code, Claude Desktop, Cursor, …) | shell, scripts, Makefiles, CI |
| Auth | none (local stdio) | none (local exec) |
| Writes | none (read-only) | local files only: `init`, `context --out`, `stack -o/--opml/--sheet` |
| Query layer | [`mcp/src/tools.ts`](../mcp/src/tools.ts) | imports from `mcp/dist/tools.js` |

Both layers share the same pure query functions. If one finds a bug or wants a new query, fix `tools.ts` in `mcp/src/` and both consumers pick it up after a rebuild.

## Data freshness

The CLI loads `data/landscape.json` and `data/landscape.edges.json` from the repo at process start. Each subcommand is a one-shot — no caching between invocations. To pick up dataset updates, re-run `make build` from the repo root and run the CLI again.

## Implementation notes

- **One runtime dep**: `commander` (12.x). Colour output is zero-dep ANSI escapes.
- **TypeScript**, compiled to ES2022 ESM, output to `dist/`.
- **Never writes to the catalog.** The only files it writes are local outputs you ask for (see the **writes** commands above). No interactive REPL, no plugin system. See issue [#49](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/49) for the scope decision.
- **Exit codes**: 0 success, 1 error, 2 `check --fail-on-attention` found problems. Errors go to stderr; output goes to stdout.

## Related work

- [#48](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/48) — MCP server (shares query layer)
- [#35](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/35) — standalone versioned dataset (T0-1)
- [#46](https://github.com/MrPeppersDev/agent-infrastructure-landscape/issues/46) — runtime-dependency edges (powers `substrate-risk`)

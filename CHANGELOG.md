# Changelog

User-visible changes to the website, MCP server, CLI, hosted MCP endpoint and AI stack check Action. Data updates are listed in the monthly dataset releases (`dataset-YYYY-MM` tags) and on [/changes](https://mrpeppersdev.github.io/agent-infrastructure-landscape/changes).

The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/). Releasable components use [Semantic Versioning](https://semver.org/): the Action (`vX.Y.Z` tags), `landscape-mcp` on npm, and the dataset (`data-vX.Y.Z`).

## [Unreleased]

### Added (product)
- **A rule for coding agents** (`/agents`): one section to add to `AGENTS.md`, `CLAUDE.md` or `.github/copilot-instructions.md`. With it, an agent looks up each AI package in the catalog before adding or upgrading it, and stops on archived, acquired, deprecated, renamed or stale systems. Nothing to install: `curl` the plain file at `/rules/ai-dependencies.md`, or run `landscape rules`.
- **Per-package lookup** (`/api/packages/<npm|pypi|docker>/<name>.json`): one small static file per tracked package with its system, lifecycle status and, when it needs attention, up to 3 live alternatives. `/api/packages/index.json` lists the tracked packages. A 404 means the package is not tracked.
- **A beginner's guide** (`/guide`, "What goes into an AI agent"): the 15 parts of an agent stack in plain words, with what each does, when you need it, how many systems the catalog lists for it, example systems and a link to the right chooser or catalog. It also has the five steps of a request, three starting paths and a short glossary. Linked from the home page and the Decide menu.
- **A landing page at the site root.** It says what the catalog is, links the six main tasks, lists the focused catalogs with counts, and shows what sampled projects use, recent acquisitions and shutdowns, how facts are sourced, and how to use the catalog from tools. The full table moved to `/catalog`; old links to `/?…` are sent there. On phones, the catalog's filter panel no longer flashes open while the page loads.
- **Seen in use** on every system page: how many of the sampled public open-source projects list the system in a dependency file (with sample size and date), example projects, what it is most often combined with, and the cited production write-ups that name it. Shown only where there is evidence; a system that wasn't in the sample says so.
- **For vendors** (`/vendors`): how listing works (free, never paid), which sources count, how to correct a listing, and a "listed" badge snippet that links to your system page. Spec 0006.
- **Stacks in use** (`/stacks`, `/api/stacks-in-use.json`): which catalogued systems real projects use together, from a weekly sample of public open-source agent projects' dependency files and from the catalog's cited production write-ups, with method, sample size, date and limits on the page. Spec 0003.

### Changed (product)
- **`landscape stack` prints the self-hosting cost range.** Where a plan has components with no published price, the CLI now shows the same low-to-high monthly range as `/build`, with each estimate's basis and source.
- **Cost estimates show a check date per price.** `/costs`, the memory and vector-store cost MCP tools and the hosted endpoint now give each estimate the date that price was last compared with the vendor's page. Before, every row showed one date for the whole file, which hid that a re-check had confirmed some entries and not others.

### Changed (data)
- Lifecycle labels corrected for 8 systems after a check against primary sources on 2026-12-08. Bolt.new (both records), StackBlitz WebContainers and Nomic Embed are live products whose public repository is quiet or unrelated; they were shown as stale or inactive and are now active. LoRA, QLoRA, DPO and Gaussian World Models are paper code and are now labelled research code. A quiet repository no longer makes a system stale when its record says the repository does not track the product. Report: `extraction/reverify-2026-12-08/REPORT.md`.
- Published prices re-checked on 2026-12-08: 47 of 67 entries confirmed, 4 changed (Gemini 4 Argon is now $4 / $20 per 1M tokens, E2B Enterprise starts at $2,000 a month, Browser Use Cloud browsers are $0.06 an hour, Cartesia's note), and 16 could not be confirmed from the vendor's page and keep their October figures. Each confirmed entry now carries its own check date. Report: `extraction/pricing-2026-12-08/REPORT.md`.

### Fixed
- Package lookup for Mnemoverse now uses npm:@mnemoverse/mcp-memory-server. The generic repository name no longer assigns unrelated npm and PyPI packages to Mnemoverse.
- The survivorship, trajectory and S-curve analyses measured ages against a fixed 2026-05-12; they now use the catalog's snapshot date, so "active", "stale" and "abandoned" are current. The matching data gate (gate 5) had the same fixed date and now reports 28 stale or abandoned rows, up from 11.
- The site deploy now runs the route-weight and smoke checks before publishing; it used to deploy untested.
- A Milvus pick is priced from Zilliz Cloud's published prices, and the line says so. Prices match by catalog record, not by the first word of a name, so "Mem0 MCP (official)" is no longer priced as Mem0.
- The hosted MCP endpoint rejects negative or non-finite numbers in the two cost estimators, as the local server does.
- Generated `stack.yml` files, blueprints, the coding-agent context pack and `/build` no longer say `npx landscape check`. The CLI isn't on npm, and the npm package named `landscape` is an unrelated project. They now point to the web stack check, the `check_stack` MCP tool and the GitHub Action.
- The MCP and CLI READMEs list every tool and command (they described 13 of 26 tools and 12 of 25 commands), no longer quote stale catalog counts, and a test keeps them in step with the code. The server and CLI report the version from their package.json.
- General-purpose packages no longer map to one specific product: `torch`/`pytorch` (was FSDP), `huggingface-hub` (was the Hugging Face Embeddings API), `ray` (was Ray Train), `google-cloud-aiplatform` (was Vertex AI Training). They're listed under `exclude` in `taxonomy/package-aliases.json`. Found in the first live Stacks in use sample.
- The official model SDKs now map to their model families in the stack check (`openai` → OpenAI GPT family, `anthropic` → Claude, `google-genai` → Gemini, `mistralai` → Mistral); `openai` used to map to OpenAI Embeddings.

### Changed
- Code is licensed under Apache 2.0 (was stated as MIT with no licence file); data stays CC-BY-4.0. See [ADR-0002](docs/adr/0002-apache-2-for-code.md).

### Added
- `CONTRIBUTING.md` with a Definition of Done, `SECURITY.md`, `CODE_OF_CONDUCT.md`, `CODEOWNERS` and a pull-request template.
- Architecture decision records in `docs/adr/` and a spec template in `docs/specs/`.
- Product definition (`docs/product/PRODUCT.md`: personas, non-goals, success metrics), roadmap with a dependency graph and plan history (`docs/product/ROADMAP.md`), and the first competitor scan.
- Architecture overview with diagrams (`docs/architecture/ARCHITECTURE.md`) and a workflow inventory generated from the workflow files (`docs/architecture/workflows.md`, checked in CI).

### Added (operations)
- SPDX licence headers (`Apache-2.0`) on hand-written source files, checked in CI by `scripts/check_spdx.py`.
- `docs/operations/RUNBOOK.md`: how to see what the bots are doing, the incidents seen so far with fixes, and one entry per scheduled bot.
- `scripts/carry_intake_branch.py` copies a bot-researched record onto current `main` when the bot couldn't open its PR.

### Changed (bots)
- The section audit bot records its rotation date when the audit finds nothing to propose; it used to fail that step and pick the same section again.
- The capability-incremental bot looks back 7 days and skips rows that already have a review PR, so rows over its per-run cap are opened on a later run instead of being lost.
- The capability rebaseline compares against the newest baseline dated before the run, so a same-day re-run no longer diffs against itself.
- The release-watch bot no longer drops the release that hits its per-run cap: that entry stays unseen and is opened on the next run.
- The vendor price sweep checks the vendors with a known pricing page instead of the first 20 hosted rows, and no longer strips letters from host names such as `wandb.ai`.
- The external-landscapes bot commits new snapshot folders; it used to skip them because they were untracked.
- The capability-incremental bot opens a review PR only when a row's benchmark-sources cell holds cited benchmark data and itself changed; re-verifying or adding a row no longer pins it (#500–#505 were no-ops).
- The release-watch bot opens an intake issue only for agent-infrastructure releases: release wording in the title, a model, API, agent or tool in the post, no customer stories or partnerships, and nothing older than 30 days. 37 off-topic issues it had opened were closed.

- The staleness bot reports a GitHub repository that returns 404 as "repository not found" instead of inventing a 1,460-day gap, and asks first whether the repo moved.

### Security
- The `validate` and `Notify IndexNow` workflows declare read-only token permissions instead of inheriting the repository default.

## Earlier changes

Changes before 2026-11-30 are recorded in [`docs/DECISIONS.md`](docs/DECISIONS.md) and in the merged pull requests.

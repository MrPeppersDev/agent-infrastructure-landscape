# Specs

A spec says what a feature must do before it's built, and stays as the description of what it does after. Feature PRs link an approved spec ([ADR-0003](../adr/0003-spec-first-and-definition-of-done.md)).

Copy [`TEMPLATE.md`](TEMPLATE.md), take the next number, open a PR with status `draft`, and change it to `approved` when the maintainer accepts it. Update the status as the feature ships.

| Spec | Feature | Status |
|---|---|---|
| [0001](0001-bot-writes-via-prs.md) | Bots stop committing to `main`; bot PRs can pass required checks | draft |
| [0006](0006-vendor-page.md) | Vendor page: how listing works, corrections, badge | approved, shipping |
| [0003](0003-stacks-in-use.md) | Stacks in use: what real projects combine, from public evidence | approved, shipping |
| [0002](0002-stack-check.md) | Stack check (web, MCP, CLI, AI stack check Action), retrospective | shipped |
| [0004](0004-stack-planner.md) | Stack planner (web `/build`, MCP `plan_stack`, CLI `landscape stack`, blueprints), retrospective | shipped |
| [0005](0005-choosers.md) | Single-layer choosers and alternatives (web, MCP, CLI), retrospective | shipped |
| [0007](0007-mcp-server.md) | MCP server (local stdio server, silo scoping, hosted endpoint), retrospective | shipped |
| [0008](0008-cli.md) | Command-line interface (`landscape` CLI), retrospective | shipped |
| [0009](0009-data-pipeline.md) | Catalog data pipeline: `make build`, 8 validation gates, contradiction lint, apply scripts, stack index, validate workflow, retrospective | shipped |
| [0010](0010-website-and-exports.md) | Website and exports: SvelteKit site, build chain, static API and feeds, Pages deploy, PR checks, retrospective | shipped |
| [0011](0011-catalog-silos.md) | Catalog silos: `taxonomy/silos.json`, `/catalogs`, per-silo exports and feeds, `--silo` scoping in MCP, the hosted endpoint and the CLI, retrospective | shipped |
| [0012](0012-bots.md) | Bots: scheduled and event-driven workflows (release watch, repo health, staleness, drift, capability, audit, pulse, price sweep, external landscapes, dataset release, intake, correction, diff preview), retrospective | shipped |
| [0013](0013-cost-calculators.md) | Cost calculators: memory layers, vector stores and the whole-stack bill, price files, `/costs`, MCP tools, retrospective | shipped |
| [0014](0014-usage-on-system-pages.md) | Usage evidence on system pages: sampled-project counts, "used with" and cited write-ups per system | approved |
| [0015](0015-landing-page.md) | Landing page at the site root; the full table moves to `/catalog` | approved |
| [0016](0016-stack-guide.md) | Beginner's guide at `/guide`: the parts of an agent stack in plain words, with counts, examples and the right tool for each | approved |
| [0017](0017-coding-agent-rules.md) | Rule for coding agents at `/agents` and a per-package lookup at `/api/packages/` | approved |

# Architecture

This page describes how the AI Agent Stack catalog is built and served: the components, how data flows from a source to every surface, where each piece runs, and the quality gates in between. It describes the system as of 2026-11-30. Update it in the same PR as any change to a component, a pipeline step or a deployment target.

Related: [workflow inventory](workflows.md) (generated), [record schema](../SCHEMA.md), [decision records](../adr/), [contributing](../../CONTRIBUTING.md).

## 1. System context

Who and what the system talks to.

```mermaid
flowchart LR
  eng["Engineer choosing or auditing an agent stack"]
  agent["Coding agent<br>(Claude Code, Cursor, …)"]
  ci["A team's CI pipeline"]
  vendor["Vendor or contributor"]
  maint["Maintainer"]

  subgraph sys["AI Agent Stack catalog"]
    site["Website + JSON API<br>(GitHub Pages)"]
    mcp["MCP server<br>(npm, stdio)"]
    worker["Hosted MCP endpoint<br>(Cloudflare Worker)"]
    cli["landscape CLI"]
    action["AI stack check Action"]
    repo[("GitHub repository<br>data + code + bots")]
  end

  src["Primary sources<br>vendor pages, repos, registries, papers"]
  apis["Public APIs<br>GitHub, npm, PyPI, OpenDigger, Semantic Scholar"]

  eng --> site
  eng --> cli
  agent --> mcp
  agent --> worker
  ci --> action
  vendor -->|"intake and correction forms"| repo
  maint -->|"reviews and merges PRs"| repo
  repo --> site
  repo --> worker
  repo --> mcp
  repo --> cli
  repo --> action
  repo -->|"bots read"| src
  repo -->|"bots read"| apis
```

## 2. Components

```mermaid
flowchart TB
  subgraph data["Data (CC-BY-4.0)"]
    lj[("data/landscape.json<br>source of truth")]
    tax[("taxonomy/*.json<br>families, silos, aliases")]
    side[("data/pricing, migrations,<br>blueprints, repo-health")]
  end

  subgraph pipe["Python pipeline (scripts/)"]
    build["make build"]
    val["make validate (8 gates)"]
    lint["make lint"]
  end

  subgraph gen["Generated artefacts"]
    edges[("data/landscape.edges.json")]
    html[("landscape.html")]
    idx[("data/stack-index.json")]
    hist[("data/history.json")]
  end

  subgraph shared["Shared logic (mcp/src/*.ts, pure, no I/O)"]
    choose["chooser, chooser-infra"]
    comp["composer (plan_stack)"]
    chk["stack-check, compat"]
    misc["search, costs, procurement,<br>context-pack, scaffold"]
  end

  subgraph surf["Surfaces"]
    web["web/ SvelteKit"]
    srv["mcp/src/server.ts<br>stdio MCP, 26 tools"]
    wrk["worker/<br>Streamable HTTP MCP"]
    clib["cli/ landscape"]
    act["action/dist/stack-check.mjs"]
  end

  lj --> build --> edges & html & idx
  tax --> build
  lj --> val
  side --> shared
  lj & edges & idx & tax --> shared
  shared --> web & srv & wrk & clib
  chk -->|"make action bundles"| act
```

`mcp/src` holds the decision logic once. Every surface imports it, so the website, the MCP server, the hosted endpoint, the CLI and the Action give the same answer to the same question. Which surface imports which module directly (checked 2026-11-30; the composer also pulls in the choosers and the cost modules, so every surface with the planner uses those too):

| Module | Web | stdio MCP | Worker | CLI | Action |
|---|:-:|:-:|:-:|:-:|:-:|
| `chooser.ts`, `chooser-infra.ts` (memory, framework and store choosers) | ✓ | ✓ | ✓ | ✓ | |
| `composer.ts` (whole-stack planner) | ✓ | ✓ | ✓ | ✓ | |
| `stack-check.ts`, `compat.ts` (stack audit, integrations) | ✓ | ✓ | ✓ | ✓ | ✓ |
| `search.ts` | ✓ | ✓ | ✓ | | |
| `costs.ts`, `vector-costs.ts` | ✓ | ✓ | ✓ | via composer | |
| `stack-costs.ts` | ✓ | via composer | ✓ | via composer | |
| `procurement.ts` (security-review sheet) | ✓ | ✓ | ✓ | ✓ | |
| `context-pack.ts` (AGENTS.md section) | ✓ | ✓ | ✓ | ✓ | |
| `scaffold.ts` (`landscape init`, blueprints) | | | | ✓ | |

## 3. Data pipeline

`data/landscape.json` is the only hand-edited data. Everything else is derived. A change to it is canonicalised, rebuilt and validated before it's committed (see `CLAUDE.md`).

```mermaid
flowchart LR
  edit["Edit landscape.json<br>(apply_reverify, apply_intake_pr,<br>apply_correction, merge_records)"]
  canon["canonicalize<br>render → extract → reconcile"]
  subgraph mb["make build"]
    r1["reconcile.py"] --> r2["derive_v1_1_cells.py"] --> r3["build_edges.py"] --> r4["fetch_citations.py --offline"] --> r5["bucket_s2_citations.py"] --> r6["render.py → landscape.html"] --> r7["build_stack_index.py → stack-index.json"] --> r8["sync_readme_count.py"]
  end
  subgraph gates["Quality gates"]
    g1["make validate: 8 gates"]
    g2["make build-path-a:<br>render is byte-identical"]
    g3["make lint: contradictions = 0"]
  end
  pr["Pull request"]
  edit --> canon --> mb --> gates --> pr
```

The 8 validation gates (`scripts/validate.py`):

| Gate | Checks |
|---|---|
| 1 | JSON schema (`docs/SCHEMA.md` §7) |
| 2 | Determinism: the fast pipeline steps produce identical output twice, and JSON equals the render → extract → reconcile round trip, byte for byte |
| 3 | Cycle stability: render → extract → render stays within the line-diff ceiling |
| 4 | Semantic Scholar citation cache integrity |
| 5 | Claim-tier provenance and freshness; lifecycle consistency |
| 6 | Cell staleness visibility (warning only) |
| 7 | Cell provenance integrity |
| 8 | Enum domains for the v1.1.0 and v1.2.0 cells (`docs/schema/*.json`) |

## 4. Website build and deploy

```mermaid
flowchart LR
  push["push to main"] --> pw["pages.yml"]
  pw --> h["build_history.py<br>→ data/history.json"]
  pw --> bs["bot_status.py<br>→ data/bot-status.json"]
  h & bs --> vb["vite build (SvelteKit, prerendered)"]
  vb --> s1["generate-sitemap"] --> s2["generate-feed"] --> s3["generate-exports<br>/api/*, feeds, llms.txt"] --> s4["generate-og"] --> s5["validate-links"] --> s6["validate-jsonld"]
  s6 --> dep["deploy to GitHub Pages"]
  dep --> idxn["indexnow.yml pings search engines"]
```

Pull requests run the same build without deploying (`web-check.yml`), plus `svelte-check`, the route-weight limit (3 MB of JS per page) and the Playwright smoke test.

## 5. How a change reaches users

An outside submission, end to end:

```mermaid
sequenceDiagram
  actor V as Vendor
  participant I as GitHub issue (Intake form)
  participant B as intake-research.yml
  participant R as Branch intake/<n>-<name>
  participant P as Pull request
  participant C as CI (validate, build-path-a, build, mcp)
  actor M as Maintainer
  participant S as Surfaces

  V->>I: submits name, URL, sources
  I->>B: issues: opened
  B->>B: research on primary sources, write record
  B->>R: push branch
  B->>P: open PR (needs the bot-PR repository setting)
  P->>C: run checks
  C-->>P: green
  M->>P: review and merge
  P->>S: main updated. Pages redeploys, the Worker picks it up within an hour, npm and the dataset follow their release schedules
```

The same path, minus research, applies to corrections (`correction.yml`) and to the scheduled audit and price-sweep bots, which open PRs.

## 6. Deployment and runtime

| Surface | Runs on | Deployed by | Reads data from | Freshness |
|---|---|---|---|---|
| Website + `/api` | GitHub Pages (static) | `pages.yml` on push to `main`, and weekly | Built into the pages | Each deploy |
| Hosted MCP endpoint | Cloudflare Workers (free plan) | Cloudflare Workers Builds on push to `main` (root `worker/`) | `raw.githubusercontent.com/…/main/` at request time | Edge cache, 1 hour |
| MCP server | The user's machine (stdio) | `publish-mcp.yml` to npm and the MCP Registry | Data bundled in the package | Per release |
| CLI | The user's machine | npm | Bundled via `mcp/` | Per release |
| AI stack check Action | The user's GitHub runner | Release tags `vX.Y.Z`; `action-major-tag.yml` moves `vX` | `/api/*` on the website | Each website deploy |
| Dataset | GitHub releases | `dataset-release.yml`, monthly | — | Monthly |

## 7. Automation

24 workflows: 12 run on schedules, 5 on pull requests, 6 on pushes to `main`, tags or branches, 2 on issues, 1 on releases and 1 after another workflow; 18 can also be started by hand. Some have several triggers. The full inventory, with triggers, token permissions and effects, is generated from the workflow files: [workflows.md](workflows.md).

## 8. Cross-cutting concerns

- **Licensing.** Code Apache-2.0, data CC-BY-4.0 ([ADR-0002](../adr/0002-apache-2-for-code.md)). Third-party sources: `extraction/external/LICENCES.md`.
- **Provenance.** Every cell carries a status, a citation and a tier (`docs/SCHEMA.md`). Gates 5 and 7 enforce it.
- **Security.** Workflow tokens are scoped per workflow; secrets are GitHub-managed; the hosted endpoint is read-only. Reporting: [`SECURITY.md`](../../SECURITY.md).
- **Privacy.** Cookieless page counts (Cloudflare Web Analytics) once enabled; the hosted endpoint keeps no request log of its own.

## 9. Known risks and constraints

| Risk | Effect | Mitigation |
|---|---|---|
| All automation runs on one personal GitHub account | A billing lock (2026-11-29) stopped every bot, deploy and CI check | Runbook entry; resolve billing; consider an organisation account |
| `main` is unprotected and 6 bots push to it directly | A broken commit can reach users without CI | [ADR-0004](../adr/0004-protect-main-bots-via-prs.md) |
| The Worker reads data from `raw.githubusercontent.com` | GitHub raw outages or rate limits affect the hosted endpoint | Edge cache (1 hour); could read from the Pages `/api` instead |
| `landscape.json` is about 32 MB | `svelte-check` needs a 6 GB heap; slower builds | `NODE_OPTIONS=--max-old-space-size=6144` in CI |
| One maintainer | Review and bot triage queue up | `MAINTAINER.md` §4 succession plan; `CODEOWNERS` ready for co-owners |

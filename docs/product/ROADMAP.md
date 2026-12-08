# Roadmap

What we're doing now, next and later, what each item depends on, and how the plan has changed over time. It replaces `PLAN.md` (last updated 2026-05-18). Update it in the same PR that starts, finishes or drops an item, and add a line to the [plan history](#plan-history) when the plan itself changes.

Owner key: **M** = maintainer (needs an account, a setting or a decision only they can make); **C** = contributor or agent (can be done in a PR). Status as of 2026-11-30.

## Now

| ID | Item | Owner | Status | Depends on | Link |
|---|---|---|---|---|---|
| R1 | Restore GitHub Actions: resolve the account's billing lock | M | **Done** 2026-12-01 | — | [Runbook](../operations/RUNBOOK.md) |
| R2 | Merge the documentation foundation (governance, ADRs, specs, architecture, bot fixes) | C | **Done** 2026-12-02 | R1 | [#481](https://github.com/MrPeppersDev/agent-infrastructure-landscape/pull/481) |
| R3 | Publish the AI stack check Action `v1.0.0` to the Marketplace | M | Ready: description fixed in #419 | — | Release form |
| R4 | Hosted MCP: share the `workers.dev` URL; fix Cloudflare's Previews build settings and the failing production build (2026-11-30 04:23) | M | Open | — | `worker/README.md` |
| R5 | Clear the vendor submissions (Agentik, Mnemoverse, Sandscale, Agent Barn, Alter Ego, Enterprise Ego) | C | **Done** 2026-12-02 | R1 | #490–#494 |
| R6 | Turn on "Allow GitHub Actions to create and approve pull requests" | M | **Done** 2026-12-02 (confirm on the next bot PR) | — | Settings → Actions |

## Next

| ID | Item | Owner | Status | Depends on | Link |
|---|---|---|---|---|---|
| R24 | **Vendor page** (`/vendors`): listing rules, corrections, "listed" badge | C | Shipping 2026-12-03 | — | [Spec 0006](../specs/0006-vendor-page.md) |
| R28 | **Rule for coding agents** at `/agents`: a section for `AGENTS.md` / `CLAUDE.md` that checks each AI package before it is added, and a per-package lookup at `/api/packages/` | C | **Done** 2026-12-08 | — | [Spec 0017](../specs/0017-coding-agent-rules.md) |
| R27 | **Beginner's guide** at `/guide`: the parts of an agent stack in plain words, with counts, examples and the right tool for each | C | **Done** 2026-12-08 | R26 | [Spec 0016](../specs/0016-stack-guide.md) |
| R26 | **Landing page** at the root; full table at `/catalog` | C | **Done** 2026-12-08 | — | [Spec 0015](../specs/0015-landing-page.md), [ADR-0006](../adr/0006-landing-page-at-root.md) |
| R25 | **Usage on system pages**: sampled-project counts, "used with" and cited write-ups per system | C | **Done** 2026-12-08 | R23 | [Spec 0014](../specs/0014-usage-on-system-pages.md) |
| R23 | **Stacks in use**: what real projects combine, from open-source dependency files and cited write-ups | C | **Done** 2026-12-02; live sample: 120 stack repositories | — | [Spec 0003](../specs/0003-stacks-in-use.md) |
| R7 | Spec and migrate the 6 bots that commit to `main`; give bot PRs an identity that runs CI | C, then M (GitHub App) | Spec drafted 2026-12-02, awaiting approval | R2 | [Spec 0001](../specs/0001-bot-writes-via-prs.md), [ADR-0005](../adr/0005-bot-identity-github-app.md) |
| R8 | Ruleset on `main`: required checks, PRs only, no force-push | M | Not started | R7 | ADR-0004 |
| R9 | README and home: "check your AI stack in CI" section with copy-paste snippets (spec first) | C | Not started | R3, R4 | — |
| R10 | Publish the 2026 data story as a page on the site, then post it | C + M | Draft ready (not committed: unreviewed public copy); two claims need primary sources | R9 | Held by the maintainer for review |
| R11 | Analytics: set `CF_BEACON_TOKEN`; record baselines in `PRODUCT.md` | M, then C | Code merged (#416) | — | [PRODUCT.md](PRODUCT.md#success-metrics) |
| R12 | User research: 5 interviews and an on-site prompt | C + M | Interview guide and survey proposal drafted 2026-12-02; interviews need the maintainer's go-ahead | — | [PRODUCT.md](PRODUCT.md#research-plan) |
| R13 | Runbooks for the 12 scheduled bots | C | **Done** 2026-12-02 | R2 | [`RUNBOOK.md`](../operations/RUNBOOK.md) |
| R14 | Retrospective specs for the 10 product areas | C | **Done** 2026-12-08; the gaps each spec found are tracked as issues | R2 | [`docs/specs/`](../specs/README.md) |
| R15 | SPDX licence headers and a CI check | C | **Done** 2026-12-03 (`scripts/check_spdx.py`); full REUSE compliance (licence files per folder) not done | R2 | [ADR-0002](../adr/0002-apache-2-for-code.md) |
| R16 | Publish `landscape-mcp` 1.0.1 (Apache-2.0, current tools) | M | Waiting on npm account recovery | R2 | `publish-mcp.yml` |

## Later

| ID | Item | Owner | Depends on | Note |
|---|---|---|---|---|
| R17 | Version stamps on integration edges (re-verify hub pages) | C | R1 | Lets the stack check flag "verified on a different major" |
| R18 | Choose the 2026 benchmark set, then run the capability sweep | M decides, C builds | R1, `ANTHROPIC_API_KEY` | `docs/benchmark-families.yml` |
| R19 | Run the memory benchmark once and publish `/benchmarks` | M (key), C | R1, `OPENAI_API_KEY` | Issue #361 |
| R20 | Export lifecycle data for AI-BOM tools (CycloneDX) | C | R12 shows demand | [Competitor scan](research/2026-11-30-competitor-scan.md) |
| R21 | Move automation to an organisation account | M | — | Removes the single-account risk behind R1 |
| R22 | Real name and domain | M | — | Deferred by the maintainer (2026-11-03): not needed yet |

## Dependency graph

```mermaid
flowchart LR
  classDef m fill:#fff3cd,stroke:#9a6700,color:#3d2b00
  classDef c fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef blocked fill:#ffebe9,stroke:#cf222e,color:#5c0011

  R1["R1 Restore Actions<br>(billing)"]:::blocked
  R2["R2 Merge #481"]:::c
  R3["R3 Action v1.0.0"]:::m
  R4["R4 Hosted MCP URL"]:::m
  R5["R5 Vendor submissions"]:::c
  R6["R6 Bot-PR setting"]:::m
  R7["R7 Migrate 6 bots"]:::c
  R8["R8 Ruleset on main"]:::m
  R9["R9 CI-check pitch"]:::c
  R10["R10 Data story"]:::c
  R11["R11 Analytics"]:::m
  R12["R12 User research"]:::c
  R13["R13 Runbooks"]:::c
  R14["R14 Retro specs"]:::c
  R15["R15 SPDX + REUSE"]:::c
  R16["R16 npm 1.0.1"]:::m
  R17["R17 Edge versions"]:::c
  R18["R18 Benchmarks"]:::m
  R20["R20 AI-BOM export"]:::c

  R1 --> R2
  R1 --> R5
  R6 --> R5
  R2 --> R7 --> R8
  R2 --> R13
  R2 --> R14
  R2 --> R15
  R2 --> R16
  R3 --> R9
  R4 --> R9
  R9 --> R10
  R11 --> R12
  R12 --> R20
  R1 --> R17
  R1 --> R18
```

Yellow: needs the maintainer. Blue: can be done in a PR. Red: blocking.

## Plan history

| Date | Change | Record |
|---|---|---|
| 2026-05-14 | Dataset v1.0.0: the catalog as a standalone, CC-BY-4.0 dataset | `data-v1.0.0` release |
| 2026-05-18 | Build ladder (tiers T0–T3) complete; posture "operate and distribute" | `PLAN.md`, DECISIONS 2026-05-18 |
| 2026-10-28 | Schema v1.1.0: lifecycle, locus and positioning cells | DECISIONS 2026-10-28 |
| 2026-10-29 | Stack builder program: whole-stack composer, integration edges, buyer cells, pricing, blueprints | DECISIONS 2026-10-29 |
| 2026-10-30 | Identity: "AI agent stack analysis tool"; decision tools are the front door, the catalog is the evidence | DECISIONS 2026-10-30 (#330) |
| 2026-10-30 | Stack-auditor roadmap phases 1–3: fit-first ranking, audit, version drift, health, security sheet, context pack, `landscape init` | HANDOFF §7 |
| 2026-10-31 | Catalog silos: the same records served per audience | DECISIONS 2026-10-31 |
| 2026-11-03 | Growth plan: make it installable, lead with the CI check, publish the data story, add a feedback loop | 2026-11-03 session; #416, #418, #419 |
| 2026-11-30 | Enterprise lifecycle: Apache-2.0, ADRs, spec-first with a Definition of Done, protected `main`, architecture docs, this roadmap | [ADR-0001](../adr/0001-record-decisions-as-adrs.md) to [ADR-0004](../adr/0004-protect-main-bots-via-prs.md) |
| 2026-11-30 | First competitor scan and personas written down (as hypotheses) | [PRODUCT.md](PRODUCT.md), [competitor scan](research/2026-11-30-competitor-scan.md) |
| 2026-12-02 | Billing restored; documentation foundation merged; six vendor submissions added; runbook written | #481, #490–#494 |

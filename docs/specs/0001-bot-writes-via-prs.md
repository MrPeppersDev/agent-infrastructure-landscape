---
spec: 0001
title: Bots stop committing to main; bot PRs can pass required checks
status: draft
owner: MrPeppersDev (maintainer); implementation by contributors or agents
created: 2026-12-02
updated: 2026-12-02
issue: none yet
adrs: [ADR-0004, ADR-0005]
---

# Bots stop committing to `main`; bot PRs can pass required checks

## Summary

Six scheduled workflows commit to `main` directly, and every bot that opens a pull request does so with the built-in `GITHUB_TOKEN`, whose PRs never trigger CI. Both block protecting `main` with required checks ([ADR-0004](../adr/0004-protect-main-bots-via-prs.md)). This spec moves bot-only snapshots to a separate branch, sends everything users see through pull requests, and gives the bots an identity whose PRs run CI.

## Problem

1. **Direct commits.** These six workflows `git push` to `main` (generated list: [`workflows.md`](../architecture/workflows.md#workflows-that-commit-to-main-directly)). With a ruleset requiring PRs and checks, every one of them would fail.

   | Workflow | Writes | Who reads it |
   |---|---|---|
   | `catalog-pulse.yml` (daily) | `docs/pulse-*.md` | Nobody but humans browsing `docs/` |
   | `recommendation-drift.yml` (daily) | `docs/drift-*.md` | `cron_recommendation_drift.py` (yesterday's snapshot) and `cron_catalog_pulse.py` |
   | `model-release-watch.yml` (daily commit) | `data/_feeds-seen.json` | `model_release_watch.py` (dedupe; also in the Actions cache) |
   | `repo-health.yml` (daily) | `data/repo-health.json` | `build_stack_index.py` → `stack-index.json` → system pages, the stack check, MCP |
   | `capability-rebaseline.yml` (weekly) | `data/_baselines/`, `docs/FINDINGS-*.md` | `capability_rebaseline.py`, `composite_sensitivity.py`, `capability_sweep.py` |
   | `external-landscape-diff.yml` (monthly) | `extraction/external/` | `import_external_landscapes.py` |

2. **Bot PRs don't run CI.** GitHub doesn't start workflows for events caused by `GITHUB_TOKEN`, apart from `workflow_dispatch` and `repository_dispatch` ([GitHub docs: "Triggering a workflow from a workflow"](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow)). A PR opened by the intake, correction, audit, capability or price-sweep bot gets no `validate`, `build-path-a`, `build` or `mcp` run. Under a ruleset requiring those checks, it can never merge without a human pushing to it.

## Users and use cases

| Persona | Need |
|---|---|
| Maintainer | `main` only changes through reviewed, checked PRs; bot output still flows without daily manual merges |
| P5 Vendor | A submission becomes a PR that can merge as soon as checks pass |
| Everyone using the data | What the site, API and MCP show was checked by CI |

## Goals and non-goals

- Goal: no workflow pushes to `main`.
- Goal: every bot PR runs the same required checks as a human PR.
- Goal: no change to what the bots compute or how often.
- Non-goal: changing bot schedules, filters or outputs.
- Non-goal: auto-merging intake or correction PRs. Those keep human review.

## Requirements

- **R1** No workflow MUST run `git push` to `main`; `gen_workflow_dag.py` MUST list zero "commits to `main`" workflows.
- **R2** Snapshots read only by bots (pulse, drift, feeds seen-set) MUST move to a branch `bot-data` that no human merges. The workflows MUST read their previous snapshot from that branch and write the new one there.
- **R3** `prune_snapshots.py` MUST run against `bot-data`, keeping 30 days as today.
- **R4** Outputs that change what users see (`repo-health.json`, capability baselines and findings, external-landscape snapshots) MUST arrive as pull requests.
- **R5** Bot PRs MUST be opened with a token whose events trigger workflows, so required checks run on them.
- **R6** The routine PRs from R4 SHOULD enable auto-merge, so they merge when checks pass. Intake, correction, audit and price-sweep PRs MUST NOT auto-merge.
- **R7** A bot that can't open its PR MUST say so in an `::error` annotation and on its issue, as today.
- **R8** `docs/architecture/workflows.md`, `RUNBOOK.md` and `MAINTAINER.md` §6 MUST describe the new flow.

## Acceptance criteria

- [ ] **AC1 (R1)** `python3 scripts/gen_workflow_dag.py` lists no workflow under "Workflows that commit to `main` directly".
- [ ] **AC2 (R2, R3)** After one daily cycle, `bot-data` holds today's `pulse-*.md`, `drift-*.md` and `_feeds-seen.json`. The next day's drift run reads the previous snapshot from it, and files older than 30 days are pruned there.
- [ ] **AC3 (R4, R5)** The next `repo-health` run opens a PR on which `validate`, `build-path-a`, `build` and `mcp` run.
- [ ] **AC4 (R6)** That PR merges by itself when its checks pass. An intake PR does not.
- [ ] **AC5 (R5)** The next intake submission produces a PR with CI checks.
- [ ] **AC6 (R8)** With the ruleset from ADR-0004 enabled, a full week of scheduled runs completes with no failed push.

## Design

```mermaid
flowchart LR
  subgraph snap["Bot-only snapshots"]
    pulse["catalog-pulse"] & drift["recommendation-drift"] & feeds["model-release-watch"]
  end
  subgraph prod["Changes users see"]
    health["repo-health"] & base["capability-rebaseline"] & ext["external-landscape-diff"]
  end
  subgraph review["Reviewed submissions"]
    intake["intake / correction / audit / price sweep"]
  end
  snap -->|"push with GITHUB_TOKEN"| bd[("bot-data branch")]
  prod -->|"PR with the bot App token, auto-merge"| pr1["PR → required checks → main"]
  review -->|"PR with the bot App token"| pr2["PR → required checks → maintainer merges"]
```

- **Bot identity (ADR-0005):** a GitHub App installed on this repository, with contents and pull-requests write. Workflows mint a short-lived token with `actions/create-github-app-token` from two secrets, `BOT_APP_ID` and `BOT_APP_PRIVATE_KEY`. PRs opened with that token trigger workflows. A fine-grained personal access token is the fallback; it's simpler, but expires and acts as the maintainer.
- **`bot-data`:** an orphan branch holding only snapshot files. Each snapshot workflow checks it out into a subdirectory, reads the previous file, writes the new one, prunes, and pushes to `bot-data`. The ruleset protects `main` only.
- **PR bots:** each writes to a branch `bot/<workflow>/<date>`, opens or updates one PR with the App token, and enables auto-merge (R6 workflows only). The repository needs **Settings → General → Allow auto-merge** on.

## Test plan

- Dry-run each changed workflow with `workflow_dispatch` on a branch before merging (AC2, AC3).
- `gen_workflow_dag.py --check` in CI catches drift in the inventory (AC1).
- Watch one week of scheduled runs on `/status` after the ruleset is on (AC6).

## Rollout and operations

1. **(M)** Create the GitHub App, install it on this repository, and add `BOT_APP_ID` and `BOT_APP_PRIVATE_KEY` as secrets. Turn on **Allow auto-merge**.
2. **(C)** PR 1: the snapshot workflows write to `bot-data` (R2, R3).
3. **(C)** PR 2: the PR bots use the App token; the routine ones auto-merge (R4–R7).
4. **(C)** PR 3: docs (R8).
5. **(M)** Create the ruleset on `main` (ADR-0004 step 3).
6. **(C)** Run AC6 for a week, then mark this spec shipped.

**Rollback:** disable the ruleset (one setting). The workflow changes are compatible with an unprotected `main`.

## Success metrics

- Zero direct commits to `main` by any workflow, from the ruleset date on (git log).
- Median time from a bot PR opening to merge for auto-merge PRs: under 1 hour.

## Open questions

- Should `repo-health` batch a week of refreshes into one PR, to cut CI minutes? Daily is today's freshness promise on system pages.
- Does anything outside the bots read `docs/pulse-*.md`? Nothing in the code does (checked 2026-12-02), but people may browse it on GitHub; a link from `/status` to the `bot-data` branch would keep it visible.

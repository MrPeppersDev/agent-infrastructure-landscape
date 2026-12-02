---
status: accepted
date: 2026-11-30
deciders: MrPeppersDev (maintainer)
---

# 0004. Protect `main`; bots change it only through pull requests

## Context and problem

`MAINTAINER.md` §6 says "every change lands as a pull request" and "nobody, human or agent, pushes to `main` directly". In practice six scheduled workflows commit to `main` directly with `git push` (checked 2026-11-30):

| Workflow | Schedule (UTC) | Writes |
|---|---|---|
| `catalog-pulse.yml` | daily 15:00 | `docs/pulse-*.md` snapshot |
| `recommendation-drift.yml` | daily 13:00 | `docs/drift-*.md` snapshot |
| `repo-health.yml` | daily 11:00 | `data/repo-health.json` |
| `model-release-watch.yml` | every 2 hours | the feeds seen-set |
| `capability-rebaseline.yml` | weekly | `data/_baselines/` snapshot |
| `external-landscape-diff.yml` | monthly | `extraction/external/` diff |

`main` has no branch protection, so nothing enforces the policy, and a red check can't block a merge. The maintainer agreed on 2026-11-30 to require passing checks on `main`.

## Decision drivers

- Required status checks are standard practice and make "CI green" enforceable.
- Required checks block direct pushes, so the six bots above would start failing the moment protection is on.
- Opening one PR per snapshot would add about 20 PRs a day, each running full CI.

## Considered options

1. Protect `main` and give the bots a ruleset bypass.
2. Protect `main`; each bot opens a PR and enables auto-merge.
3. Protect `main`; move bot snapshots off `main` to a separate `bot-data` branch (or release assets), and keep `main` for reviewed changes only.

## Decision

Chosen direction: **protect `main` with required checks, and move each direct-writing bot to option 3 where its output is a snapshot nobody reviews, or option 2 where its output changes what the product shows.** The split per bot is decided in a spec before any workflow changes. Option 1 is rejected: a bypass recreates the gap this ADR closes.

Order of work:
1. Restore GitHub Actions (the account's billing lock, 2026-11-29, stops every job).
2. Spec and migrate the six workflows.
3. The maintainer creates a ruleset on `main`: require a pull request, require the checks `validate`, `build-path-a`, `mcp` and `build`, block force-pushes and deletion.

## Consequences

- Good: the merge policy in `MAINTAINER.md` becomes enforced, not aspirational.
- Bad: bot output reaches the site later (after a PR or a separate branch read).
- Until step 3, the policy is enforced by convention only.

## Reversal cost

Low for the ruleset (a setting); medium for the workflow changes.

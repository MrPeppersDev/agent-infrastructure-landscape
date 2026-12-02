---
status: accepted
date: 2026-11-30
deciders: MrPeppersDev (maintainer)
---

# 0003. Features need a spec; every PR meets a Definition of Done

## Context and problem

Features so far were planned in chat and recorded afterwards in `docs/DECISIONS.md` and `docs/HANDOFF.md`. There were no written requirements, no acceptance criteria, and `PLAN.md` had not been updated since 2026-05-18. The maintainer asked on 2026-11-30 for an enterprise product lifecycle: specs, adherence to standards and best practices.

## Decision drivers

- Requirements and acceptance criteria should exist before code, so a reviewer can judge "done".
- Data corrections already have a rigorous process (primary sources, reports, eight validation gates) and shouldn't gain bureaucracy.
- One maintainer, so the process must stay light enough to follow.

## Considered options

1. No change: plan in chat, record afterwards.
2. A spec for every PR.
3. A spec for features only; a Definition of Done for every PR; data and bot output keep their existing processes.

## Decision

Chosen option: **3**, agreed with the maintainer on 2026-11-30.

- A **feature** PR links an approved spec in `docs/specs/` (template: [`docs/specs/TEMPLATE.md`](../specs/TEMPLATE.md)).
- **Every** PR meets the Definition of Done in [CONTRIBUTING.md](../../CONTRIBUTING.md#definition-of-done) and uses the PR template.
- **Data** changes follow the re-verify process (CLAUDE.md, MAINTAINER.md); **bot** output follows its runbook.
- Features that shipped before this date get retrospective specs describing what is true now, with known gaps.

## Consequences

- Good: reviewable requirements; "done" has one meaning; specs double as user documentation.
- Bad: a feature takes one more document before code.
- Follow-up: write the retrospective specs, one per product area.

## Reversal cost

Low: process only.

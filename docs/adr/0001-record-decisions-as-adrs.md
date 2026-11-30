---
status: accepted
date: 2026-11-30
deciders: MrPeppersDev (maintainer)
---

# 0001. Record design decisions as one ADR per file

## Context and problem

From 2026-05 to 2026-11 every decision was appended to `docs/DECISIONS.md`: 123 entries in 7,226 lines, each with what, why and reversal cost. The content is good, but one file is hard to link to, review, supersede or keep a status on. On 2026-11-30 the maintainer asked for the project to be run like an enterprise product, with documentation and standards.

## Decision drivers

- Each decision should be linkable from a PR, spec or issue.
- Decisions need a status that can change (accepted, superseded).
- The format should be one that other engineers already know.

## Considered options

1. Keep appending to `docs/DECISIONS.md`.
2. One file per decision in `docs/adr/`, in the MADR format (Markdown Architectural Decision Records).
3. Decisions only in GitHub issues.

## Decision

Chosen option: **2**. New decisions go in `docs/adr/NNNN-title.md` using [`TEMPLATE.md`](TEMPLATE.md), numbered in order and indexed in [`README.md`](README.md). `docs/DECISIONS.md` is frozen as the log of decisions made before this date; it is not rewritten.

## Consequences

- Good: each decision has a stable link and a status; PRs can say "implements ADR-0004".
- Bad: two places to look for history. The ADR index links the old log to keep that manageable.
- Follow-up: [CONTRIBUTING.md](../../CONTRIBUTING.md) says when an ADR is required.

## Reversal cost

Low: documentation only.

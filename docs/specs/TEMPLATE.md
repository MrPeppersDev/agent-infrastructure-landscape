---
spec: NNNN
title: <Feature name>
status: draft  # draft | approved | in progress | shipped | retired
owner: <name>
created: YYYY-MM-DD
updated: YYYY-MM-DD
issue: <link>
adrs: []  # ADRs this spec depends on or produces
---

# <Feature name>

## Summary

<Two or three sentences: what this is and who it's for.>

## Problem

<What the user can't do today, with evidence: issues, feedback, usage data, research. Say "no evidence yet" when there is none.>

## Users and use cases

| Persona | Need | How they'd use it |
|---|---|---|
| <from docs/product/PRODUCT.md> | | |

## Goals and non-goals

- Goal: <...>
- Non-goal: <...>

## Requirements

Use MUST / SHOULD / MAY ([RFC 2119](https://www.rfc-editor.org/rfc/rfc2119)). Number them so tests and PRs can cite them.

- **R1** The system MUST <...>
- **R2** The system SHOULD <...>

## Acceptance criteria

Each one testable, each tied to a requirement.

- [ ] **AC1 (R1)** Given <...>, when <...>, then <...>.

## Design

<Approach, affected components, data and API contracts, a Mermaid diagram where it helps. Link ADRs for decisions.>

## Test plan

<Unit, golden, smoke and manual checks that prove each acceptance criterion.>

## Rollout and operations

<Feature flags, migration, docs to update, runbook entries, how to roll back.>

## Success metrics

<How we'll know it worked, and where the number comes from (analytics, npm downloads, issues).>

## Open questions

- <...>

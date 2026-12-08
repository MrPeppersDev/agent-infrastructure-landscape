---
spec: 0016
title: Beginner's guide to the parts of an agent stack
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: maintainer request, 2026-12-08 ("make this actually useful to a broad audience"). Approved by the agent under that instruction.
adrs: []
---

# Beginner's guide to the parts of an agent stack

## Summary

A page at `/guide`, "What goes into an AI agent", explains the parts of an agent stack in plain words and sends the reader to the right tool for each part. It is for someone who has heard of agents but has never built one, and it has to be useful without reading anything else on the site.

## Problem

The landing page offers tasks ("plan a stack", "pick one component") but assumes the visitor knows what the layers are. A newcomer sees words such as "durable execution", "gateway" and "vector store" with no explanation of what each does or whether they need it. No evidence yet beyond the maintainer's request.

## Users and use cases

| Persona | Need | How they'd use it |
|---|---|---|
| Developer new to agents | Learn what the parts are and which to skip at first | Read the page top to bottom, then follow a "where to start" link |
| Engineer who knows one layer | Find the other layers and the right tool for each | Jump to a layer card and follow its tool link |
| Non-engineer (lead, analyst) | Understand the vocabulary | Read the glossary |

## Goals and non-goals

- Goal: each of the 15 audit layers is explained in two short sentences, with how many systems the catalog lists for it.
- Goal: each layer links to the best tool the site has for it.
- Goal: every number comes from the build; nothing about a specific vendor is stated.
- Non-goal: recommending a product. Examples are labelled and are not picks.
- Non-goal: a tutorial for building an agent. `/build` does the planning.

## Requirements

- **R1** `/guide` MUST show, in order: an h1 and a two-sentence intro; "The short version" as a 5-step numbered list; "The parts"; "Where to start"; "Words you'll see"; and a closing line linking to `/about`.
- **R2** "The parts" MUST have one card for each of the 15 layers in `AUDIT_LAYERS` (`mcp/src/stack-check.ts`), grouped under plain headings.
- **R3** Each card MUST show the layer label, one sentence on what it does, one sentence on when you need it (or "Skip this at first" where true), the count of catalogued systems in the layer, up to 3 example systems linked to `/systems/<id>`, and one link to a tool.
- **R4** Counts and examples MUST be computed at build time by the page's server loader using `auditLayerOf` on each record's primary section. Examples MUST be active systems only, ordered by how many other catalog entries reference them (inbound edges), then evidence tier, then name. The page MUST say that examples are not picks.
- **R5** The tool link MUST be a chooser where one exists (`/choose` for memory; `/choose/framework` and `/choose/framework?need=durable|sandbox`; `/choose/data?need=vectors|graph|embeddings`), otherwise the focused catalog for the layer's area, otherwise `/catalog`.
- **R6** "Where to start" MUST link to `/build` (first agent), `/check` (already running something) and `/choose` (pick one part).
- **R7** The glossary MUST define 8 to 12 terms in one general sentence each, with no claim about any vendor or product.
- **R8** The page MUST NOT ship the full record set to the browser, MUST work at phone width with no horizontal scroll, and MUST follow the writing rules in `CLAUDE.md`.
- **R9** `/guide` MUST be the first item of the "Decide" menu group, and the landing page MUST link to it in one sentence under its lede.

## Acceptance criteria

- [ ] **AC1 (R1)** The built `/guide` has one h1 and the sections in the order of R1. Smoke test and screenshot.
- [ ] **AC2 (R2, R3)** The page has 15 layer cards, each with a count above 0. Smoke test.
- [ ] **AC3 (R3, R4)** Every example link points at `/systems/<id>`. Smoke test.
- [ ] **AC4 (R6)** The three "where to start" links exist. Smoke test.
- [ ] **AC5 (R8)** No horizontal scroll at 1280 px and 390 px; the route-weight budget passes. Smoke test, `check-route-weight.mjs` and screenshots.
- [ ] **AC6 (R9)** The landing page's hero links to `/guide`, and the nav lists it first under "Decide". Smoke test and manual check.
- [ ] **AC7 (R4, R5)** Chooser links resolve to built pages (`/choose/framework`, `/choose/data`). Manual check.

## Design

```mermaid
flowchart TD
  req["Request"] --> model["Model decides"]
  model -->|needs a tool or data| tools["Tools, retrieval, memory"]
  tools -->|result| model
  model --> guard["Guardrails and sandbox"]
  guard --> out["Answer or action"]
  model -.->|every step| trace["Traces and evals"]
  tools -.-> trace
  guard -.-> trace
```

- `web/src/routes/guide/+page.server.ts` prerenders and returns one entry per layer: id, label, count and up to 3 examples. The page's prose is static; only counts and examples come from data.
- Layer assignment reuses `auditLayerOf` (the same mapping `/check` and the stack index use). Records that map to no layer are not shown.
- Example order is inbound references, the signal system pages use for "similar systems". It is a display order and the page says it is not a pick. The MCP specification is excluded from the framework examples: it is a protocol, not a framework.

## Test plan

Smoke-test cases for AC1 to AC4 and AC5 (horizontal scroll) in `web/scripts/smoke.mjs`; `web/scripts/check-route-weight.mjs` for AC5; screenshots at 1280 px and 390 px; manual check of the chooser links (AC7) and the nav.

## Rollout and operations

Ships with the site. Add a line to `CHANGELOG.md` and a row to the roadmap. Reversal: remove the route, the nav item and the landing sentence.

## Success metrics

- Share of landing-page visits that open the guide, and of guide visits that follow a "where to start" link (analytics events, once the beacon token is set).

## Open questions

- Whether the layer prose should live in `taxonomy/` so the MCP server and CLI can reuse it.

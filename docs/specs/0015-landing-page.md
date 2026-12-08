---
spec: 0015
title: Landing page at the site root
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: maintainer request, 2026-12-08 ("make this actually useful to a broad audience"). Approved by the agent under that instruction; see ADR-0006.
adrs: [ADR-0006]
---

# Landing page at the site root

## Summary

The site root becomes a page that says what the catalog is, routes a visitor to the right tool for their task, and shows a little live evidence (what projects use, what changed, how many facts are cited). The full table moves to `/catalog`. Old links to `/?…` keep working.

## Problem

The root was a 1,006-row table. Nothing on the first screen said who the site is for, what it can answer, or why its facts can be trusted. People who would benefit from the planner, the stack check or the cost tools had to find them in a menu.

## Users and use cases

- A developer new to agents: "what are the parts of an agent stack and where do I start?"
- An engineer with a task: plan a stack, pick one layer, check dependencies, compare two systems, estimate cost.
- A lead or reviewer: "can I trust this, and what does it say about what others use?"
- A returning user: get to the table or a focused catalog in one click.
- An agent or tool builder: find the MCP server, the API and the Action.

## Goals and non-goals

- Goal: the first screen states what the site does in one sentence and offers the main tasks.
- Goal: every number on the page comes from the build's data and carries its date or sample.
- Goal: no existing link breaks.
- Non-goal: marketing copy, testimonials, sign-up, or anything that needs a server.
- Non-goal: changing the table itself, other than its URL.

## Requirements

- **R1** `/` MUST show, in order: a headline and one-sentence description with the catalog size and data date; the main tasks; the layers of an agent stack with counts and links; usage evidence; recent lifecycle changes; how facts are sourced; how to use the catalog from tools.
- **R2** Tasks MUST link to: build a stack, choose a component, check a stack, compare, costs, and the full catalog.
- **R3** The layers section MUST list the focused catalogs (`taxonomy/silos.json`) with each one's tagline and system count, linking to the catalog's page.
- **R4** Usage evidence MUST come from the stacks-in-use sample: the most used system in each core layer with its count and the sample size and date. Without a sample in the build it MUST say so and show the number of cited production write-ups instead. It MUST link to `/stacks` and MUST NOT call usage a reason to pick.
- **R5** Recent changes MUST list the newest lifecycle events (acquired, shut down, deprecated, archived, renamed) with date, system link and note, and link to `/changes`.
- **R6** The sourcing section MUST state: facts cite primary sources, the data date, listing is never paid, and how to correct a record. It links to `/about`, `/vendors` and `/data`.
- **R7** The tools section MUST name the MCP server, the GitHub Action, the JSON API and feeds, each with a link. It MUST NOT show an install command for a package that isn't published.
- **R8** The full table MUST be served at `/catalog` with the same behaviour, filters and URL parameters it had at `/`.
- **R9** A visit to `/` with a query string or fragment MUST go to `/catalog` with the same query and fragment. Internal links that meant the table MUST point at `/catalog`.
- **R10** The page MUST work at phone width with no horizontal scroll, and MUST NOT ship the full record set to the browser.
- **R11** On narrow screens the catalog's filter panel MUST NOT be visible before the visitor opens it (it used to slide away during page load).
- **R12** Copy follows the writing rules in `CLAUDE.md`.

## Acceptance criteria

- [ ] AC1 (R1, R2) The built `/` has one `h1`, the six task links and no table of systems. Smoke test.
- [ ] AC2 (R3) Every silo in `taxonomy/silos.json` appears with a count above 0. Smoke test.
- [ ] AC3 (R4) In a build without a sample the usage section says the sample isn't available and still links to `/stacks`. Smoke test.
- [ ] AC4 (R5) At least one recent change is listed with a link to a system page. Smoke test.
- [ ] AC5 (R8) `/catalog` passes every smoke check the table passed at `/`.
- [ ] AC6 (R9) Loading `/?q=mem0` lands on `/catalog?q=mem0` with the search applied. Smoke test. No `{base}/?` link remains in `web/src`.
- [ ] AC7 (R10) Route-weight budget passes; the root page's preloaded JavaScript is under 1 MB.
- [ ] AC8 (R10, R11) Screenshots at 390 px: no horizontal scroll on `/`; no filter panel visible on `/catalog` at load.

## Design

```mermaid
flowchart TD
  root["/ (landing)"] -->|task links| tools["/build, /choose, /check, /compare, /costs"]
  root -->|layers| silos["/catalogs/&lt;silo&gt;"]
  root -->|evidence| stacks["/stacks"]
  root -->|recent changes| changes["/changes"]
  root -->|browse| cat["/catalog (full table)"]
  old["/?q=… /?product=… /#…"] -->|client redirect| cat
```

- The landing page's server loader computes small slices at build time: silo counts, top system per core layer from the sample, the newest lifecycle events (reusing the `/changes` loader), and the write-up count.
- `/catalog` is the old root route moved as is. Its `SeoHead` path and the site search action point at `/catalog`.
- The redirect runs in the landing page's `onMount`, with `replaceState` so the back button skips it.

## Test plan

Smoke-test cases for AC1 to AC6; the route-weight script for AC7; Playwright screenshots at 1280 px and 390 px for AC8.

## Rollout and operations

Ships with the site. `README.md` already links to the root. Reversal is described in ADR-0006.

## Success metrics

- Share of root visits that follow a task link (analytics events, once the beacon token is set).
- Bounce from the root, before and after.

## Open questions

- Whether the hero should embed the stack check's paste box directly.

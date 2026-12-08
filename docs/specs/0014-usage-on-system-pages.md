---
spec: 0014
title: Usage evidence on system pages
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: maintainer request, 2026-12-02 ("track and show popular stacks based on open source reports or other avenues we can see easily that show how things are being used in real life"); listed as v2 in spec 0003
adrs: [ADR-0004]
---

# Usage evidence on system pages

## Summary

Each system page says where the system was seen in use: how many of the sampled public projects depend on it, what they most often combine it with, and which cited production write-ups name it. It reuses the evidence that [`/stacks`](0003-stacks-in-use.md) already collects, so a reader evaluating one system doesn't have to find it in a table on another page.

## Problem

`/stacks` answers "what do projects combine?". A reader on a system page asks a narrower question: "does anyone use this one, and with what?". Today the page shows stars and repository health, which measure attention and maintenance, not use.

## Users and use cases

- An engineer shortlisting a vector store opens its page and wants to see real projects that depend on it, with links to check.
- A reviewer wants to know whether a pick has any production write-up behind it.
- An agent reading the page or its data needs the same numbers with their sample size and date.

## Goals and non-goals

- Goal: per-system usage evidence on the system page, with sample size, date and links.
- Goal: say plainly when a system was not seen, and when no sample exists in this build.
- Non-goal: market share. The sample is public GitHub projects with agent topics.
- Non-goal: changing any ranking. Usage is shown, never used to pick.
- Non-goal (this spec): an MCP tool and a history of shares over time. The sample is built at deploy and not committed, so both need a stored snapshot first; that depends on the bots-via-PRs work in spec 0001.

## Requirements

- **R1** The aggregation MUST record, per system, up to 5 other systems it shares the most sampled stack repositories with, each with its count, counting only systems that share at least 2 repositories. Systems in the same layer are included: "used with" is a description, not a compatibility claim. Ties break by name.
- **R2** A pure function `usageFor(id, sample, writeUps)` MUST return, for one record id: the repositories count and share from the sample, its rank among sampled systems in its layer, up to 3 example repositories, the "used with" list, the sample size and collection date, and the production write-ups that name it. It MUST return `sampled: false` when no sample is available, and a zero count (not an absent one) when the sample exists and the system isn't in it.
- **R3** The system page MUST show a section "Seen in use" when the system has at least one sampled repository or one write-up. The section MUST state the sample size and date beside the count, link each example repository and each write-up, and link to `/stacks` for the method.
- **R4** When the sample exists and the system has write-ups but no sampled repositories, the section MUST say it was not seen in the sample. When no sample exists in the build, the section MUST say the sample isn't available in this build. A system with neither kind of evidence shows no section.
- **R5** Copy MUST follow the writing rules: no "popular", no claim of market share, and no suggestion that use is a reason to pick.
- **R6** The page's data sidecar MUST stay small: only this system's slice is loaded into the page, never the whole sample.

## Acceptance criteria

- [ ] AC1 (R1) In a fixture of stack repositories, a system's `usedWith` lists the systems it shares 2 or more repositories with, highest count first, at most 5, and omits systems that share only 1.
- [ ] AC2 (R2) `usageFor` on a sampled system returns its count, share, layer rank and examples; on an unsampled system with a sample present it returns `repos: 0`; with no sample it returns `sampled: false`.
- [ ] AC3 (R2) `usageFor` returns the catalog's cited write-ups for a system that has them (checked against `data/blueprints/evidence.json`).
- [ ] AC4 (R3, R4) In the built site, a system with write-ups shows "Seen in use" with at least one linked write-up, and the text says the sample isn't available in this build (PR builds have no sample). Checked by the browser smoke test.
- [ ] AC5 (R6) The route-weight budget still passes.

## Design

```mermaid
flowchart LR
  col["collect-wild.ts<br>(deploy, weekly cache)"] --> agg["wild.ts aggregate()<br>adds usedWith per system"]
  agg --> file["data/stacks-in-use.json<br>(not committed)"]
  ev["data/blueprints/evidence.json<br>(cited write-ups)"] --> uf
  file --> uf["wild.ts usageFor(id)"]
  uf --> page["/systems/&lt;id&gt;<br>Seen in use"]
  file --> stacks["/stacks"]
```

- `usedWith` is computed in `aggregate()` from every stack repository, not from the 150 repositories the file lists, so counts are complete.
- The system page's server loader calls `usageFor` at build time and passes one small object to the page.
- The Actions cache key for the sample already hashes `wild.ts`, so the next deploy recollects with the new field. Until then a cached sample without `usedWith` renders without that list.

## Test plan

- Unit tests in `mcp/src/test-wild.ts` for AC1 to AC3.
- One smoke-test case in `web/scripts/smoke.mjs` for AC4.
- After the next deploy, check one live system page (for example Chroma) shows a sampled count and "used with".

## Rollout and operations

Ships with the site. No new workflow, secret or bot. If the collector fails, pages fall back to write-ups only, as `/stacks` does.

## Success metrics

- Share of system-page visits that follow a link in the section (from the analytics events, once the beacon token is set).

## Open questions

- A stored monthly snapshot would allow "share over time" and an MCP tool that works offline. Decide after spec 0001 is approved.

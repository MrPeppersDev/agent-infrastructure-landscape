---
spec: 0006
title: Vendor page (how listing works, corrections, badge)
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: maintainer go-ahead, 2026-12-02 (growth plan item C8)
adrs: []
---

# Vendor page

## Summary

One page, `/vendors`, that tells a vendor how to get listed, how facts are sourced, how to correct them, what a listing never costs, and how to link to their listing with a badge.

## Problem

Vendors are the only observed users so far: six submitted their products in November 2026 ([`PRODUCT.md`](../product/PRODUCT.md#personas), P5). The rules they need are spread across `MAINTAINER.md`, the intake form and issue comments. Several asked nothing and waited weeks. A vendor who understands the process submits better sources, and one who links back brings readers.

## Requirements

- **R1** `/vendors` MUST state, in this order: what the catalog is and that listing is free; how to submit; what happens next and how long it takes; which sources count; how to correct a listing; what a vendor can't do; how to link to a listing.
- **R2** It MUST state the no-payment rule from `PRODUCT.md` (non-goals): no vendor pays to be listed or ranked, and adoption is only a tiebreaker in picks.
- **R3** It MUST state the sourcing rule from `MAINTAINER.md`: facts need a primary source (the vendor's own site, docs, repository or registry, or a paper); secondary sources are marked medium confidence; fields without a source read "not checked" or "not published".
- **R4** It MUST link the submission form (`/submit`), explain the per-page "Suggest a correction" link, and describe the scope rule (in scope when it documents an agent or memory architecture) with a link to the full scope text.
- **R5** It MUST offer a badge snippet (Markdown and HTML) that links to the vendor's system page, with a field to enter the system id and a copy button. The badge image is a static shields.io URL the vendor embeds on their own site; our page MUST NOT load third-party images.
- **R6** The badge wording MUST be factual ("listed"), never an endorsement ("recommended", "verified by").
- **R7** The page MUST be linked from the navigation (Data group) and from `/submit`.

## Acceptance criteria

- [x] **AC1 (R1–R4)** The smoke test opens `/vendors` and finds the headings for listing, sources, corrections and badge, and a link to `/submit`.
- [x] **AC2 (R5)** Typing an id updates both snippets to that id's system-page URL (smoke test).
- [x] **AC3 (R5)** The built page contains no `<img>` pointing at another host.
- [x] **AC4 (R7)** The navigation and `/submit` link to `/vendors`.

## Design

A static, prerendered Svelte page. The badge is `https://img.shields.io/badge/AI_Agent_Stack-listed-1f6feb`, wrapped in a link to `/systems/<id>`. No data changes.

## Success metrics

Submissions per month and the share that arrive with primary-source links ([`PRODUCT.md`](../product/PRODUCT.md#success-metrics)); referrals from vendor sites once analytics is on.

## Open questions

- "Claim your listing" (verified vendor edits) is a larger feature and needs its own spec after the user interviews.

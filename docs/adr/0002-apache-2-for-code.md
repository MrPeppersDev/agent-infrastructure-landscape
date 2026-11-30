---
status: accepted
date: 2026-11-30
deciders: MrPeppersDev (maintainer)
---

# 0002. License the code under Apache 2.0; the data stays CC-BY-4.0

## Context and problem

The README said "MCP server and CLI: MIT", and `mcp/package.json` and `cli/package.json` declared MIT, but the repository had no `LICENSE` file for code (checked 2026-11-30). Only `data/LICENSE` (CC-BY-4.0) existed. Without a licence file, the website, pipeline, worker and GitHub Action code were legally "all rights reserved", which stops a careful company from using the Action or the MCP server.

## Decision drivers

- Companies adopting the Action and MCP server need a clear, permissive licence.
- An explicit patent grant matters to enterprise legal reviews.
- The dataset already ships under CC-BY-4.0 and has users of its releases.

## Considered options

1. MIT for code, as the README said.
2. Apache License 2.0 for code.
3. One licence for code and data.

## Decision

Chosen option: **2**, the maintainer's preference (2026-11-30). Apache 2.0 is permissive like MIT and adds an express patent licence and a patent-retaliation clause, which enterprise legal teams generally prefer. Data keeps CC-BY-4.0, because a software licence fits a dataset poorly.

- `LICENSE` at the root holds the Apache 2.0 text from apache.org, verbatim.
- `NOTICE` states which paths are code and which are data, and points to `extraction/external/LICENCES.md` for third-party attributions.
- `mcp/` and `cli/` carry copies of `LICENSE` and `NOTICE` so the npm packages include them. `landscape-mcp` bundles catalog data, so its `license` field is `(Apache-2.0 AND CC-BY-4.0)` and the package includes `data/LICENSE`.

## Consequences

- Good: every component now has an explicit licence; enterprise reviews can approve it.
- Bad: `landscape-mcp` 1.0.0 on npm was published as MIT, and that release stays MIT. Versions from 1.0.1 on are Apache 2.0.
- Follow-up: add `SPDX-License-Identifier` headers to source files and a licence-compliance check in CI (REUSE). Tracked in the roadmap.

## Reversal cost

Medium: releases already published under Apache 2.0 stay under it.

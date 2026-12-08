---
spec: 0017
title: Rule for coding agents and a per-package lookup
status: approved
owner: MrPeppersDev (maintainer)
created: 2026-12-08
updated: 2026-12-08
issue: maintainer request, 2026-12-08 ("make this actually useful to a broad audience"). Approved by the agent under that instruction.
adrs: []
---

# Rule for coding agents and a per-package lookup

## Summary

A page at `/agents` gives a short rule to add to `AGENTS.md`, `CLAUDE.md` or Copilot's instructions file. With it, a coding agent looks up each AI package in the catalog before adding or upgrading it, and stops on archived, acquired, deprecated, renamed or stale systems. The rule calls a new static endpoint, one small JSON file per tracked package, so it works with no install, key or MCP connection.

## Problem

More AI dependencies are now added by coding agents than by hand, and an agent's training data does not know that a library was archived or acquired last month. The catalog already has that data, but the ways to reach it need set-up: the MCP server and CLI are not on npm in their current version, the hosted endpoint has no public URL yet, and the stack index is one 650 KB file, too large for an agent to fetch for one package. The existing context pack (`landscape context`) needs a planned stack first. No evidence yet beyond the maintainer's request.

## Users and use cases

| Persona | Need | How they'd use it |
|---|---|---|
| Developer using a coding agent | Not be handed a dead dependency | Run one `curl` to add the rule to their repository |
| Coding agent | Check one package cheaply | Fetch `/api/packages/<ecosystem>/<name>.json` |
| Tool or script author | Map a package to a catalogued system | Same endpoint, or the index of tracked packages |

## Goals and non-goals

- Goal: the rule works today with nothing installed and nothing hosted beyond the static site.
- Goal: a lookup answers "is this package's system alive, and what replaces it" in one small file.
- Goal: "not tracked" is clearly "unknown", never a verdict.
- Non-goal: enforcement. A rule is an instruction; the GitHub Action is the gate.
- Non-goal: rule files in tool-specific formats whose documentation was not read. Cursor's `.mdc` format is left out for that reason.
- Non-goal: a new MCP tool. `check_stack` already covers whole manifests.

## Requirements

- **R1** The build MUST publish `/api/packages/<ecosystem>/<name>.json` for every package in `data/stack-index.json` whose ecosystem is npm, PyPI or Docker and whose record exists. The path uses the stack index's normalised name; scoped npm names and Docker registry paths keep their slashes.
- **R2** Each document MUST give: the package key, ecosystem and name; the system's id, name, section, page URL and JSON URL; lifecycle `status`, `needs_attention`, `note`, `evidence`, `last_commit` and `latest_release`; `alternatives`; `as_of` (the stack index's build date); and the data licence.
- **R3** `needs_attention` MUST be true exactly when the stack checker would flag the system (severity 2 or more). `alternatives` MUST be empty unless `needs_attention` is true, and then holds at most 3 entries from the same source as `/api/replacements.json`.
- **R4** Package names that could leave the folder (empty, `.` or `..` segments, whitespace, `?`, `#`, `%`, backslash) MUST NOT produce a file.
- **R5** `/api/packages/index.json` MUST list every tracked package with its lookup path, system id and status.
- **R6** The rule text MUST come from one pure function (`agentRules` in `mcp/src/agent-rules.ts`) used by the site, the plain file `/rules/ai-dependencies.md` and the CLI command `landscape rules`.
- **R7** The rule MUST tell the agent: how to form the lookup URL; that 404 means unknown; to stop and report status, note and evidence when `needs_attention` is true and offer the alternatives; where to get cited facts; and that adoption is not a reason for a pick. It MUST NOT tell anyone to install a package that is not published.
- **R8** `/agents` MUST show, in order: what the rule does; one copyable command per target file, each with a link to the tool's own documentation and the date it was read; the rule text with a copy button; the lookup URL with counts from the build and a real example of an active and a flagged package; limits; and links to the MCP server, `llms.txt` and `/data`.
- **R9** Every statement about where a tool reads instructions MUST link that tool's documentation with the date checked. A tool whose documentation was not read is named as not covered.
- **R10** `/agents` MUST be linked from the landing page's tools section, the Data menu, `/data` and `llms.txt`. The context pack's working rules MUST mention the per-package lookup.

## Acceptance criteria

- [ ] **AC1 (R1, R4)** `lookupPath` unit tests: plain, scoped and Docker names map to paths; traversal and unknown ecosystems return null. `mcp/src/test-agent-rules.ts`.
- [ ] **AC2 (R1, R2, R3)** `packageLookups` over the real stack index: one document per tracked package; `needs_attention` equals severity 2 or more; alternatives only when flagged, at most 3. Same test file.
- [ ] **AC3 (R1, R5)** In the built site, every path in `/api/packages/index.json` exists and `pypi/mem0ai.json` names `mem0--mem0-ai`. Smoke test.
- [ ] **AC4 (R6, R7)** The rule text contains the lookup URL, "404" and `needs_attention`, and no install command. Unit test; the built `/rules/ai-dependencies.md` starts with the rule's heading (smoke test).
- [ ] **AC5 (R8)** `/agents` has the `#add`, `#rule`, `#lookup` and `#limits` sections, one command per target and no horizontal scroll. Smoke test and screenshots at 1280 px and 390 px.
- [ ] **AC6 (R9)** Each target in `RULE_TARGETS` has an https source and a date. Unit test.
- [ ] **AC7 (R10)** The landing page, nav, `/data` and `llms.txt` link `/agents`. Manual check of the build.

## Design

```mermaid
flowchart LR
  idx["data/stack-index.json"] --> mod["mcp/src/agent-rules.ts"]
  repl["replacements (alternativesFor)"] --> mod
  mod --> files["/api/packages/eco/name.json"]
  mod --> rule["/rules/ai-dependencies.md"]
  mod --> page["/agents"]
  mod --> cli["landscape rules"]
  agent["Coding agent"] -->|GET one file| files
  rule -->|appended to AGENTS.md| agent
```

- `mcp/src/agent-rules.ts` is pure: `lookupPath`, `lookupPathFor`, `packageLookups`, `agentRules` and `RULE_TARGETS`.
- The files are SvelteKit prerendered endpoints (`web/src/routes/api/packages/[...path]/+server.ts` with `entries()`), not a post-build script, because the web build does not compile `mcp/` to JavaScript. `web/src/lib/replacements.ts` now holds the replacement computation that `/api/replacements.json` used inline, so both endpoints share it.
- The static host returns its normal 404 page for an untracked package. The rule tells agents to read the status code, not the body.
- Sources read on 2026-12-08 for R9: [agents.md](https://agents.md/) (file at the repository root; lists Cursor, Codex, Copilot's coding agent and others), [Claude Code memory](https://code.claude.com/docs/en/memory) (`./CLAUDE.md`), [GitHub Copilot repository instructions](https://docs.github.com/en/copilot/customizing-copilot/adding-repository-custom-instructions-for-github-copilot) (`.github/copilot-instructions.md`). Cursor's rules documentation redirected to another host and was not read.

## Test plan

`mcp/src/test-agent-rules.ts` (in `npm test`) for AC1, AC2, AC4 and AC6. Smoke-test cases in `web/scripts/smoke.mjs` for AC3, AC4 and AC5. `check-route-weight.mjs` for the page budget. Screenshots at two widths. After deploy, fetch one lookup file and the rule file from the live site.

## Rollout and operations

Ships with the site; about 1,000 small files are added to the build. Changelog line, roadmap row R28, CLI README row. Reversal: remove the three routes, the nav item, the landing card and the CLI command; nothing else depends on them. The lookups follow the stack index, so they refresh on every deploy.

## Success metrics

- Requests to `/rules/ai-dependencies.md` and `/api/packages/` (not measurable on GitHub Pages; visits to `/agents` are, once the analytics token is set).
- Repositories whose `AGENTS.md` or `CLAUDE.md` contain the rule's heading (code search, checked by hand each quarter).

## Open questions

- Add a Cursor rule file once its documentation can be read.
- Whether to add lookups by GitHub repository (`/api/repos/<owner>/<name>.json`); the stack index has 444 of them.
- Whether the hosted MCP endpoint should be named in the rule once it has a public URL.

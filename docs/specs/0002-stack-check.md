---
spec: 0002
title: Stack check (web, MCP, CLI and the AI stack check Action)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-02
updated: 2026-12-02
issue: retrospective; first shipped in #224 (2026-10), extended through 2026-11 (see docs/DECISIONS.md)
adrs: []
---

# Stack check

> **Retrospective spec.** It describes what the stack check does as of 2026-12-02, written from the code (`mcp/src/stack-check.ts`, `action/check.mjs`, `action.yml`, `cli/src/landscape.ts`, `mcp/src/server.ts`, `web/src/routes/check/`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them.

## Summary

Given a project's dependency manifests, the stack check reports which catalogued AI systems the project uses and flags any that are shut down, archived, deprecated, in maintenance mode, acquired, inactive or stale. For each flag it gives the reason and the source, and suggests replacements that work with the rest of the stack. It runs in the browser (`/check`), from an agent (MCP `check_stack`), in a terminal (`landscape check`) and in CI (the **AI stack check** GitHub Action).

## Problem

AI agent dependencies change owner, name or status often (54 acquisitions, 23 renames and 15 shutdowns among 1,000 catalogued systems by 2026-11-03), and package managers don't say so. A dependency can install fine for months after its company shut down. See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Use |
|---|---|
| P2 Stack maintainer | Runs the Action in CI or `landscape check` locally to learn when something in the stack changes |
| P3 Coding agent | Calls `check_stack` with a manifest's text before suggesting a dependency |
| P1 Stack chooser | Pastes a `stack.yml` from the planner into `/check` |
| P4 Reviewer | Requests the security-review sheet alongside the check |

## Requirements (as built)

**Input**
- **R1** MUST read `package.json`, `requirements*.txt`, `pyproject.toml`, MCP client configs (`.mcp.json`, `mcp.json`, `claude_desktop_config.json`), `stack.yml` from the planner, and a plain list. Format is detected from the file name or forced (`parseManifest`).
- **R2** MUST normalise package names per ecosystem (npm, PyPI, Docker image, git URL, catalog record id) and match them to records through `taxonomy/package-aliases.json` and the index (`normalisePackage`, `checkStack`).
- **R3** In CI, with no `manifests` input, MUST find every supported manifest in the repository, skipping `node_modules`, `dist` and virtualenvs.

**Lifecycle verdict**
- **R4** Each matched dependency MUST carry the record's status from `data/stack-index.json`: dead, archived, deprecated, maintenance, acquired, renamed, research-code, inactive, stale or active. Each status has a severity: 3 for dead, archived and deprecated; 2 for maintenance, acquired, stale and inactive; 1 for renamed and research code; 0 for active. Every verdict carries a note and evidence (`build_stack_index.py`).
- **R5** Severity ≥ 2 MUST be reported as "needs attention", most severe first.
- **R6** For each dependency needing attention, MUST suggest replacements. Replacements documented to work with the rest of the stack rank first (`links-url`, integration edges); adoption only breaks ties.
- **R7** MUST report version drift when a manifest pins a version behind the catalog's latest release (behind-major or behind-minor). Where no version data exists, it MUST say so rather than report "fine".
- **R8** MUST report maintainer-health concerns from `data/repo-health.json` when present (`healthConcerns`).
- **R9** MUST produce a stack audit: layers covered and missing (15 layers, `AUDIT_LAYERS`), vendor concentration and licence mix (`auditStack`).

**Outputs per surface**
- **R10 (Action)** Inputs: `manifests`, `fail-on` (`none` by default, or `attention`, `archived`, `drift`), `comment` (`auto` by default, or `always`, `never`), `github-token`, `badge-path`, `index-url`, `replacements-url`, `links-url`. Outputs: `attention-count`, `drift-count`, `matched-count`, `manifests`.
- **R11 (Action)** MUST annotate each finding. It MUST fail the job only as `fail-on` says: `attention` fails on any severity ≥ 2, `archived` on severity 3, and `drift` on attention or drift. With `fail-on: none`, errors are downgraded to warnings.
- **R12 (Action)** MUST post or update one PR comment when `comment` allows, and MAY write a shields.io endpoint badge to `badge-path`.
- **R13 (Action)** MUST fetch the live index from the site and fall back to the index bundled with the action version, saying which one it used.
- **R14 (MCP)** `check_stack` MUST accept manifest text and return the report as JSON. With `sheet: true` it MUST add the security-review sheet as rows, CSV and Markdown. Available on the stdio server and the hosted endpoint.
- **R15 (CLI)** `landscape check [files…]` MUST support `--format`, `--all` (also list fine dependencies), `--fail-on-attention` (exit 2) and `--json`.
- **R16 (Web)** `/check` MUST accept a pasted manifest, show the same findings with sources, link a per-stack change view (`/changes#ids=`), and offer the security-review sheet download.
- **R17** All surfaces MUST use the same logic module (`mcp/src/stack-check.ts`); the Action ships a bundle generated from it (`make action`, checked current in CI).

## Acceptance criteria (as tested)

- [x] **AC1 (R1, R2)** `mcp/src/test-stack-check.ts`: package.json, requirements, pyproject, MCP config, plain list and git URLs detected and matched; `python` isn't treated as a dependency; extras are stripped.
- [x] **AC2 (R4, R5)** The same test: an archived package is flagged and sorted by severity; an unknown package is unmatched, not flagged.
- [x] **AC3 (R6)** The same test: the advisor ranks fitting replacements first.
- [x] **AC4 (R10–R13)** `.github/workflows/action-test.yml` runs the Action from the working tree on PRs that touch it.
- [x] **AC5 (R17)** CI fails when `action/dist/stack-check.mjs` isn't regenerated from the source.
- [x] **AC6 (R7)** The same test: `mem0ai ^1.0.0` is behind-major against a 2.x release; `latest` gets no drift verdict; `pinnedVersion` parses npm and PEP 440 specs. **Gap:** no case for behind-minor.
- [x] **AC7 (R9)** The same test: the audit detects framework, memory and vectors, and lists observability and guardrails as missing.

## Design

```mermaid
flowchart LR
  m["Manifests"] --> p["parseManifest"] --> c["checkStack"]
  idx[("stack-index.json<br>status · severity · evidence")] --> c
  alias[("package-aliases.json")] --> c
  c --> f["Findings<br>attention first"]
  c --> d["Version drift"]
  c --> a["auditStack"]
  links[("integration links")] --> r["Replacements"]
  f --> r
  f & d & a & r --> out{{"Surface"}}
  out --> web["/check"] & mcp["check_stack"] & cli["landscape check"] & act["Action: annotations, comment, badge, outputs"]
```

## Known gaps

- A behind-minor drift test case (AC6).
- The Action is not on the GitHub Marketplace yet; the `v1.0.0` release is the maintainer's (roadmap R3).
- Competitors (see the [competitor scan](../product/research/2026-11-30-competitor-scan.md)) also check model ids and runtimes, which the stack check doesn't. Model-id deprecation is a candidate feature and would need its own spec.

## Success metrics

Repositories using the Action and the share of runs that flag something: see [`PRODUCT.md`](../product/PRODUCT.md#success-metrics).

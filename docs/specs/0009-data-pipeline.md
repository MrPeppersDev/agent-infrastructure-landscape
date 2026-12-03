---
spec: 0009
title: Catalog data pipeline (make build, validation gates, lint, apply scripts, stack index, validate workflow)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Catalog data pipeline

> **Retrospective spec.** It describes what the catalog data pipeline does as of 2026-12-03, written from the code (`Makefile`, `scripts/reconcile.py`, `scripts/derive_v1_1_cells.py`, `scripts/build_edges.py`, `scripts/fetch_citations.py`, `scripts/bucket_s2_citations.py`, `scripts/render.py`, `scripts/build_stack_index.py`, `scripts/sync_readme_count.py`, `scripts/validate.py`, `scripts/lint_contradictions.py`, `scripts/apply_reverify.py`, `scripts/apply_intake_pr.py`, `scripts/apply_correction.py`, `scripts/apply_audit_pr.py`, `scripts/merge_records.py`, `scripts/carry_intake_branch.py`, `taxonomy/package-aliases.json`, `.github/workflows/validate.yml`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them. It does not restate the record format; see [`SCHEMA.md`](../SCHEMA.md).

## Summary

`data/landscape.json` is the only hand-edited data file. The pipeline turns it into everything else the site, the MCP server, the CLI, the worker and the Action read: the typed edges file, the rendered `landscape.html`, the stack index and the README count. It then checks the result with eight validation gates, a byte-identity check and a contradiction lint. Every writer script (re-verification, intake, correction, audit, merge) ends by running the same canonicalisation, build and validation, so a data change is either consistent or it fails before a PR is opened.

## Problem

The catalog has about a thousand records with more than 100 cells each, edited by people, research agents and bots. Without one canonical form and automatic checks, a hand edit, a bot patch or a renderer change could leave the JSON, the HTML and the derived files disagreeing, or publish a cell with no source. Two bot runs failed this way in 2026: the weekly audit failed every run from May to October, and networked intake failed in October (see the comments in `scripts/validate.py` and `scripts/apply_intake_pr.py`). See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P5 Vendor | A correction or a new listing that lands correctly | Their issue form becomes a PR through `apply_correction.py` or `apply_intake_pr.py`, built and validated before review |
| P2 Stack maintainer | Lifecycle verdicts they can trust | Read `data/stack-index.json`, which `build_stack_index.py` derives only from catalogued facts |
| P6 Analyst or writer | A dataset whose parts agree | Read `landscape.json`, `landscape.edges.json` and `history.json`, which the gates keep consistent |
| P3 Coding agent | Current facts as tool calls | Reads the same derived files through MCP |
| Maintainer (not a persona) | Apply research results and merge duplicates safely | Runs `apply_reverify.py` and `merge_records.py`, then `make build validate lint` |

## Goals and non-goals

- Goal: one source of truth (`data/landscape.json`); every other data file is regenerated from it.
- Goal: `make build` is deterministic and network-free, so a rebuild on another day produces the same bytes.
- Goal: every writer script goes through the same canonicalisation, build and validation.
- Goal: a published cell has a tier, a citation of the shape its tier needs and, for the Phase 2 cells, a provenance entry.
- Non-goal: fetching fresh data from the network inside `make build`. The slow refresh targets are separate and not run in CI.
- Non-goal: judging whether a cited value is true. The gates check shape and provenance; review checks truth.
- Non-goal: auto-merging data changes. The bots open draft PRs.

## Requirements (as built)

**Source of truth and canonical form**
- **R1** The pipeline MUST treat `data/landscape.json` as the only hand-edited data. `data/landscape.edges.json`, `landscape.html`, `data/stack-index.json` and the README headline count MUST be derived from it by `make build`.
- **R2** `apply_reverify.canonicalize()` MUST rewrite `data/landscape.json` into its canonical form by running `scripts/render.py` (writing `landscape.html` in the repository root), then `scripts/extract.py` (to a temporary file), then `scripts/reconcile.py` (temporary input, temporary output), and copying the reconciled output over `data/landscape.json`. If a step fails it MUST stop with the failing step and the last 2,000 characters of its error output. Cell tiers are derived from citations in this round trip.
- **R3** `apply_intake_pr.canonicalize_landscape_json()` MUST run the same three steps and return `(ok, output)` instead of exiting. `apply_audit_pr.py` and `apply_correction.py` MUST reuse it.

**`make build`**
- **R4** `make build` MUST run these eight steps in order and nothing else: `scripts/reconcile.py --input data/landscape.json --output data/landscape.json`, `scripts/derive_v1_1_cells.py`, `scripts/build_edges.py`, `scripts/fetch_citations.py --offline`, `scripts/bucket_s2_citations.py --quiet`, `scripts/render.py --input data/landscape.json --output landscape.html`, `scripts/build_stack_index.py`, `scripts/sync_readme_count.py`. It MUST NOT call the network.
- **R5** `reconcile.py` MUST merge true duplicates (same id with a collision suffix, same URL and same normalised name) and fold cross-listings (same URL, different sections) into one record with one `primary` section. It MUST sort records by id, keep `generatedAt` from the input and exit 1 when a record breaks the schema rules. It MUST write `extraction/merges.json`, `extraction/cross-listings.json` and `extraction/ambiguous.csv`, and MUST NOT change records it flags as ambiguous.
- **R6** `derive_v1_1_cells.py` MUST recompute `taxonomy-three-layer-rollup` (from the primary section, through `docs/schema/section-to-three-layer-rollup.json`) and `freshness-date` (the later of the upstream last-commit month and the row's `last_verified_at`) on every run. It MUST write `licensing-bucket` only while that cell is empty or was last written by this script, so a reviewed value is never overwritten. With `--check` it MUST exit 1 when anything would change.
- **R7** `build_edges.py` MUST mine `data/landscape.edges.json` from the cross-reference CSV (`.agent-results/data-5-cross-references.csv`; a missing file is a warning), regex rules over the `claims`, `desc`, `repro`, `code-release` and `adjacent-infrastructure` cells, `extraction/cross-listings.json`, `extraction/edge-disambiguation.json`, `extraction/integrations/*.json` and the `redirects` in `taxonomy/system-aliases.json`. Edges MUST be sorted by (source, target, type) and `generatedAt` MUST be fixed (override: `BUILD_EDGES_GENERATED_AT`).
- **R8** `fetch_citations.py --offline` MUST read only `extraction/s2-cache/*.json` and append `cites` edges to `data/landscape.edges.json`, de-duplicated by (source, target, type) with cell-mined edges winning. Output MUST be byte-identical across runs (override of `generatedAt`: `FETCH_CITATIONS_GENERATED_AT`). Without `--offline` it calls Semantic Scholar at 3.0 s spacing, with at most 5 retries and 1,800 s in total; only `make refresh-citations` runs that mode.
- **R9** `bucket_s2_citations.py` MUST be offline. It MUST invert the cached reference lists into per-record yearly cumulative inbound-citation series and write them to the `citation-trajectory` cell of `data/landscape.json` (its default target; the `landscape.html` target is deprecated).
- **R10** `render.py` MUST write `landscape.html` from `data/landscape.json`, using the existing `landscape.html` head and tail as the template and `extraction/section-explainers.json` for section order and copy. Within a section, records MUST be sorted by tier, then id.
- **R11** `build_stack_index.py` MUST write `data/stack-index.json` (rules R34 to R40). `sync_readme_count.py` MUST set the first `**N systems**` in `README.md` to the record count; with `--check` it MUST exit 1 instead of writing when the count is stale.

**Other make targets**
- **R12** `make validate` MUST run `scripts/validate.py` (R15 to R24). `make all` MUST run build, then validate.
- **R13** `make build-path-a` MUST render `data/landscape.json` into a temporary file, using `landscape.html` as the template, and MUST exit 1 with the number of differing lines unless the render is byte-identical to the committed `landscape.html`.
- **R14** The remaining targets MUST behave as follows. `make lint` runs `scripts/lint_contradictions.py`. `make history` runs `scripts/build_history.py` (writes `data/history.json` from the commit history; with a shallow clone it keeps the committed file). `make action` compiles `mcp/src/stack-check.ts` with `tsc --target es2022 --module esnext --moduleResolution bundler` and writes `action/dist/stack-check.mjs` with a "GENERATED ... do not edit" first line. `make blueprints` runs `cd mcp && npx tsc && node dist/gen-blueprints.js` and regenerates `blueprints/<product>/` (`README.md`, `stack.yml`, `stack.self-hosted.yml`, `docker-compose.yml`). `make workflow-docs` runs `scripts/gen_workflow_dag.py` and writes `docs/architecture/workflows.md`. The network targets `refresh-citations`, `refresh-commit-trajectories`, `refresh-download-trajectories` and `refresh-opendigger` MUST NOT run as part of `make build` or in CI. The offline targets `stale-check` (writes `extraction/staleness-report.json` and `extraction/staleness-summary.json`), `bucket-citations`, `render` and `install-hooks` (copies `scripts/git-hooks/pre-commit`) complete the list.

**Validation gates** (`scripts/validate.py`; `--gate N` runs one; every selected gate runs even after a failure; exit 1 if any failed)
- **R15 Gate 1, schema.** MUST fail when: `landscape.json` top-level keys are not exactly `schemaVersion`, `generatedAt`, `sourceHtml`, `records`; `schemaVersion` does not start with `1`; `records` is empty; an id repeats; or `extract.validate_record` reports an error (missing key, id not matching the id pattern, tier outside 1 to 5, `url` neither null nor http(s), no sections or not exactly one primary or an unknown section, taxonomy axes other than the seven expected or an axis without exactly one primary, cell keys not equal to the column list, invalid `status`, non-string `value`, `citation` neither null nor http(s), invalid `tier`, `last_verified_at` not `YYYY-MM-DD` or on a cell outside `VOLATILE_CELL_SLUGS`, malformed `decay_*` fields). It MUST also fail when the edges file keys are not exactly `schemaVersion`, `generatedAt`, `edges`, when its `schemaVersion` differs from the records file, or when any edge: lacks `source`, `target`, `type`, `evidence` or `citation`; names a source or target that is not a record; is a self-edge; has a type outside the ten-type vocabulary (`built-on`, `runtime-dependency`, `extends`, `forks`, `integrates-with`, `competes-with`, `inspired-by`, `cites`, `same-team-as`, `succeeds`); carries `isInfluential` on a non-`cites` edge or a non-boolean one on a `cites` edge; repeats a (source, target, type) triple; has a citation that is not http(s); has `verified_at` not `YYYY-MM-DD` or `verified_version` not 1 to 60 characters, or either stamp on a `cites` edge; or has empty evidence or evidence over 500 characters.
- **R16 Gate 2, determinism.** MUST fail when any of these differ byte for byte: two runs of `extract.py` (default input `landscape.html`); the `reconcile.py` output of that extract against the committed `data/landscape.json` (the cell key `needs_review`, written by the audit bot, is ignored in this comparison); two runs of `build_edges.py`; two runs of `fetch_citations.py --offline`. It MUST also fail when the `build_edges.py` output is not equal, in order, to the committed edges minus the `cites` edges, or when the `fetch_citations.py --offline` output is not equal to the committed edges file. It MUST restore the committed edges file after the runs. Because the extract reads the committed HTML, this gate is what requires the JSON to equal its render, extract and reconcile round trip.
- **R17 Gate 3, cycle stability.** MUST render the JSON to HTML A, extract A to a cycle JSON, render that with A as template to HTML B, and fail when `diff A B` is longer than `CYCLE_DIFF_CEILING = 16` lines (four cross-listed records, four lines each).
- **R18 Gate 4, cache.** MUST fail when `extraction/s2-cache` is missing, holds no `*.json` file, or any file does not parse as JSON.
- **R19 Gate 5, claim tiers and freshness.** MUST fail when: a cell `tier` is not `T1`, `T2` or `T3`; a `T1` cell has no `github.com` citation; a `T2` cell has no http(s) citation; a row `last_verified_at` is not `YYYY-MM-DD`; a per-cell `last_verified_at` is present and not `YYYY-MM-DD`; `decay_cause` is outside the eight values (`acquired`, `pivoted`, `unfunded`, `lost-benchmark-race`, `superseded`, `archived`, `research-complete`, `unknown`), `decay_date` is not a date or `decay_evidence` is empty; or a row the survivorship classifier calls `active` carries a `decay_cause` other than `archived`. Stale or abandoned rows without a `decay_cause` MUST only be counted and reported. The classifier uses `latest-release`, then the `code-release` last-commit month, then `created`, with 12 and 24 month limits, and treats tiers 3 to 5 as research.
- **R20 Gate 6, cell staleness.** MUST report and not fail on data: the per-cell `last_verified_at` age buckets (under 183 days, under 365, under 730, older) and the 10 most-stale cells. It MUST fail only when `data/landscape.json` is missing.
- **R21 Gate 7, Phase 2 provenance.** MUST fail when any of the 25 cells in `PHASE_2_CELL_SLUGS` (cost, capability, use-case, the v1.1.0 cells and the v1.2.0 buyer cells) is populated and the record has no `_provenance[slug]` object, when `_provenance` is not an object, when `source` is outside `legacy`, `human`, `scrape`, `llm`, or when `source: human` has no `author`. An `llm` entry with `verified: true` and none of `verification_step`, `verified_by`, `verified_at` MUST only be reported as a warning.
- **R22 Gate 8, enum domains.** MUST fail when a record lacks any of the 11 cells in `V1_1_ENUM_SLUGS`; when a filled cell (`real-data` or `estimate`) is outside the `values`, `pattern` or sorted unique `set_values` of `docs/schema/<slug>.json`, or misses a `required_keys` key of a JSON-valued cell; or when `taxonomy-three-layer-rollup` differs from the mapping for the record's primary section.
- **R23** Gate 2 writes `extraction/merges.json`, `extraction/cross-listings.json` and `extraction/ambiguous.csv` as a side effect (reconcile's default paths). These files are committed; a run on a consistent tree MUST leave them unchanged.
- **R24** The gate numbers in `GATES` MUST stay `1 schema`, `2 determinism`, `3 cycle`, `4 cache`, `5 claim-tiers`, `6 cell-rot`, `7 phase-2-provenance`, `8 enum-domains`. A new gate takes a new number.

**Contradiction lint** (`scripts/lint_contradictions.py`)
- **R25** The lint MUST report these nine checks per record, naming the cells: `oss-conflict` (an OSI licence, or a `gh` cell with a repository and stars, while another cell says closed, not OSS, paper only or no repository); `acquired-year` (two cells give different years for one "acquired by X"); `truncated` (a value ending in an ellipsis, trajectory cells excepted); `bare-citation` (a citation that is only the root of a multi-tenant host: GitHub, Hacker News, arXiv, Hugging Face, X, Twitter, LinkedIn, Reddit, Medium, PyPI, npm, YouTube, Crunchbase, TechCrunch, Google); `bad-citation` (first token not a URL with a dotted host); `stars-in-prose` (`claims`, `desc` or `pros` quotes a star count while `gh` carries one); `blank-taxonomy` (a memory or memory-research record with all seven axes `n/a`); `edge-midword` (an edge's evidence excerpt starts mid-word in an endpoint's cell); `edge-verification-old` (an edge `verified_at` over 365 days old).
- **R26** The lint MUST exit 0 unless `--fail-on <checks>` names a check that has findings. `--json <path>` MUST write the findings; `--family <id>` MUST restrict records to one product family.
- **R27** The cell checks MUST skip cells whose status is `not-applicable`.

**Writer scripts**
- **R28 `apply_reverify.py`.** MUST skip rows whose `verified` is not `true`. For a verified row it MUST set the row `last_verified_at` to `--date`, and apply each update only when the cell exists, the new value is non-empty and the citation matches `^https?://\S+$`. An applied cell gets status `real-data`, the citation and, only for a slug in `VOLATILE_CELL_SLUGS`, a per-cell `last_verified_at`. It MUST record provenance (`source: scrape`, `scrape_url`, `scraped_at`, `script`, and `verified: true` only for `confidence: high`) and drop any stale cell `tier` so canonicalisation derives it. Lifecycle `archived` MUST map to `decay_cause: archived` and `deprecated` to `superseded`, with the lifecycle citation as `decay_evidence`, only when the record has no `decay_cause`; `dead` MUST NOT set a `decay_cause`. A taxonomy proposal MUST be applied whole or not at all (every axis present, values inside the vocabulary, exactly one primary per axis). It MUST canonicalise unless `--no-canonicalize`, print its counters as JSON and, with `--report`, write a Markdown summary with the lifecycle notes.
- **R29 `apply_intake_pr.py`.** MUST insert the candidate record into `data/landscape.json`, canonicalise (exit 3 on failure), run `make build` (exit 4; on failure it restores `landscape.html`, `data/landscape.json` and `data/landscape.edges.json`), run `make validate` (exit 5; the diff is left in place), write `intake-pr-bodies/<issue>.md` and, unless `--no-commit`, commit `landscape.html`, `data/landscape.json` and `data/landscape.edges.json` on `intake/<issue>-<slug>`. Unless `--no-push` it MUST push (exit 6 on failure) and open a draft PR with `gh pr create`, adding the `phase-2-cells-pending-review` label when a Phase 2 cell is `llm` and unverified. When PR creation is refused it MUST comment a compare link instead (`pr_create_fallback`).
- **R30 `apply_correction.py`.** MUST parse the correction issue form and refuse (comment on the issue and exit 0 when an issue number is given, else exit 2) when the record id does not exist, the field is neither a cell slug nor `name` or `url`, the proposed value is empty or over 1,200 characters, or the source URL does not resolve (HTTP status below 400, or 401, 403 or 429). It MUST update the cell (status `real-data`, the given citation, a per-cell date only on volatile slugs) and the row `last_verified_at`, canonicalise, run `make build` and `make validate` (exit 3 on a failing step), commit `data/landscape.json`, `data/landscape.edges.json`, `landscape.html` and `data/stack-index.json` on `correction/<issue>-<id>`, push and open a draft PR. Nothing auto-merges.
- **R31 `apply_audit_pr.py`.** MUST read `audit/staged-updates-<slug>-<date>.json` (modes `reverify`, `full`) and `audit/new-rows-<slug>-<date>.json` (modes `expand`, `full`). It MUST apply refresh dates, stage value changes as per-cell `needs_review` annotations (never apply a changed value), add new-row stubs, canonicalise when the JSON changed, run `make build` (exit 4) and `make validate` (exit 5), write `intake-pr-bodies/audit-<slug>-<date>.md`, commit on `audit/<slug>-<date>` and open a draft PR.
- **R32 `merge_records.py`.** Given a rules file it MUST, per rule: keep the kept record's `real-data` cells and fill its missing or non-`real-data` cells and missing taxonomy axes from the dropped records (with their provenance); apply `cells` value overrides, keeping each citation; apply `name` without changing the id; remove the dropped records; write each dropped id to `redirects` in `taxonomy/system-aliases.json` (re-pointing earlier redirects that targeted a dropped id) and add the dropped names and `aliases` as compat aliases; and move `taxonomy/package-aliases.json` entries to the kept name (`packages` replaces them). It MUST drop aliases that equal another record's name, exit with a message when a kept or dropped id is missing, write `log.json` beside the rules file and canonicalise unless `--no-canonicalize`.
- **R33 `carry_intake_branch.py`.** Given git refs it MUST append the records whose ids are missing from the working `data/landscape.json`, canonicalise, and tell the maintainer to run `make build && make validate && make lint` and review every filled cell. It MUST exit 1 when nothing was added.

**Lifecycle and the stack index** (`scripts/build_stack_index.py`)
- **R34** The index date MUST be `--today` or, by default, the latest row `last_verified_at` in the data (not the wall clock), so the index is a pure function of the dataset.
- **R35** Every record MUST get a lifecycle entry (`status`, `severity`, `note`, `context`, `evidence`, `last_commit`) derived only from catalogued facts, in this order. First the record's `decay_cause` or an `archived` word in the `gh` cell: `archived` gives `archived`, `superseded` gives `deprecated`, `pivoted`, `unfunded` and `lost-benchmark-race` give `inactive`, `acquired` gives `acquired`, `research-complete` gives `research-code`, `unknown` gives `inactive`. Then, only while the status is still `active`: a shutdown phrase in `desc` or `funding` gives `dead`; a deprecation phrase in `desc` or `gh` gives `deprecated`; a maintenance-mode phrase in `desc` or `gh` gives `maintenance`; "acquired by X" in `desc` or `funding` (ignoring founder and ex- context) gives `acquired`; a name ending "(now X)" gives `renamed`; a last commit 12 or more months before the index date gives `stale`. A phrase whose preceding clause (80 characters, same sentence) names another product ("older", "unlike", "predecessor", "legacy", "vs" and similar) MUST NOT count.
- **R36** Severity MUST be: `dead` 3, `archived` 3, `deprecated` 3, `maintenance` 2, `acquired` 2, `stale` 2, `inactive` 2, `renamed` 1, `research-code` 1, `active` 0. The script MUST print how many records have severity 2 or more.
- **R37** Package-to-record entries MUST come from these sources, first writer wins: `taxonomy/package-aliases.json` `records`, by exact record name (source `curated`; a name matching no record is warned about on stderr, not fatal); `pypi.org/project/<x>` citations in any cell (`pypi-citation`); `npmjs.com/package/<x>` citations (`npm-citation`); and the repository name taken from the `gh` cell citation or value or the record URL, tried as both `pypi:` and `npm:` (`repo-name`, only for names of 5 or more characters that are not in `SKIP_REPO_NAMES`: `docs`, `core`, `sdk`, `python`, `js`, `api`, `cli`, `server`, `examples`, `awesome`, `paper`, `code`, `main`, `app`). PyPI names MUST be normalised per PEP 503 and every key lower-cased.
- **R38** Keys listed under `exclude` in `taxonomy/package-aliases.json` (`pypi:torch`, `pypi:pytorch`, `npm:pytorch`, `pypi:huggingface-hub`, `pypi:ray`, `pypi:google-cloud-aiplatform`) MUST map to no record from any source.
- **R39** The index MUST also carry `repos` (owner/repo to record id), `packageSource`, and per record: name, family (from `taxonomy/families.json`), section, url, licence (first 80 characters), `llm_lock` (first 120 characters; empty for none or model-agnostic), `latest_release` (first version and date in the `latest-release` cell, or null) and `latest_release_text`.
- **R40** When `data/repo-health.json` exists and has no error for a record's repository, the record MUST carry a `health` object (`as_of`, `issues_90d`, `responded_share`, `open_issue_median_age_days`, `releases_12mo`, `latest_release_at`, `bus_factor`, `top_contributor_share`, `archived`, `repo`); otherwise `health` is null.

**CI** (`.github/workflows/validate.yml`; runs on push to `main` and on pull requests to `main`; permission `contents: read`)
- **R41** Job `validate` (Python 3.12; installs `beautifulsoup4` and `pyyaml`) MUST run, in order: `make validate`; `python3 scripts/gen_workflow_dag.py --check`; `scripts/test_fetch_opendigger.py`; `scripts/test_fetch_repo_health.py`; `scripts/test_capability_sweep.py`; `scripts/test_model_release_watch.py`; `scripts/test_check_staleness.py`; `scripts/test_capability_incremental.py`; and `scripts/lint_contradictions.py --json /tmp/lint.json`, whose output is appended to the step summary.
- **R42** Job `build-path-a` (Python 3.12; installs `beautifulsoup4`) MUST run `make build-path-a`.
- **R43** Both jobs MUST stay network-free: no Semantic Scholar, GitHub API, npm or PyPI calls.

## Acceptance criteria (as checked)

- [x] **AC1 (R15)** Gate 1 fails on a malformed record or edge; CI step "Run validate.py".
- [x] **AC2 (R2, R3, R16)** Gate 2 fails when `data/landscape.json` is not equal to its render, extract and reconcile round trip.
- [x] **AC3 (R4, R7, R8, R16)** Gate 2 runs `build_edges.py` and `fetch_citations.py --offline` twice and compares them with the committed edges file.
- [x] **AC4 (R13, R42)** CI job `build-path-a` fails when `landscape.html` differs from `render.py(landscape.json)`.
- [x] **AC5 (R17)** Gate 3 fails above 16 differing lines.
- [x] **AC6 (R18 to R22)** Gates 4 to 8 fail on the conditions listed; gate 6 is report-only.
- [x] **AC7 (R14)** CI step "Workflow docs are current" fails when `docs/architecture/workflows.md` is stale.
- [x] **AC8 (R25)** CI step "Contradiction lint (report only)" prints the finding count per check on every run. `make lint` reported 0 findings on `main` when this spec was written.
- [x] **AC9 (R14)** `.github/workflows/action-test.yml` runs `make action` and fails on any diff in `action/dist/stack-check.mjs`.
- [ ] **Gap (R4, R11)** No CI step runs `make build` and checks for a diff, or runs `sync_readme_count.py --check`. A stale `data/stack-index.json` or README count passes CI. Only gate 2 and `build-path-a` cover the JSON, the edges and the HTML.
- [ ] **Gap (R25, R26)** The lint is report-only in CI (no `--fail-on`), so "keep at 0" is a convention, not a check.
- [ ] **Gap (R28 to R40)** No `scripts/test_*.py` covers `apply_reverify.py`, `apply_correction.py`, `apply_audit_pr.py`, `merge_records.py`, `carry_intake_branch.py` or `build_stack_index.py`. The stack index is checked only indirectly, through `mcp/src/test-stack-check.ts`.
- [ ] **Gap (R19)** Gate 5 measures freshness against the constant `FRESHNESS_TODAY = 2026-05-14`, not the current date, so its survivorship classification and the "active row with a decay cause" rule do not age with the data. Gate 6 uses `date.today()`.

## Design

```mermaid
flowchart LR
  edit["Edit landscape.json<br>apply_reverify, apply_intake_pr,<br>apply_correction, apply_audit_pr,<br>merge_records, carry_intake_branch"] --> canon["canonicalize<br>render, extract, reconcile"]
  canon --> build["make build<br>reconcile, derive_v1_1_cells,<br>build_edges, fetch_citations --offline,<br>bucket_s2_citations, render,<br>build_stack_index, sync_readme_count"]
  build --> out[("landscape.json<br>landscape.edges.json<br>landscape.html<br>stack-index.json<br>README count")]
  out --> val["make validate<br>8 gates"]
  out --> pa["make build-path-a<br>byte-identical HTML"]
  out --> lint["make lint<br>9 checks, report only"]
  val & pa & lint --> ci["validate.yml<br>on push and PR"]
```

What each `make build` step reads and writes:

| Step | Reads | Writes |
|---|---|---|
| `reconcile.py` | `data/landscape.json` | `data/landscape.json`, `extraction/merges.json`, `extraction/cross-listings.json`, `extraction/ambiguous.csv` |
| `derive_v1_1_cells.py` | `data/landscape.json`, `docs/schema/section-to-three-layer-rollup.json`, `taxonomy/families.json` | `data/landscape.json` (3 cells) |
| `build_edges.py` | `data/landscape.json`, `.agent-results/data-5-cross-references.csv`, `extraction/cross-listings.json`, `extraction/edge-disambiguation.json`, `extraction/integrations/*.json`, `taxonomy/system-aliases.json` | `data/landscape.edges.json` |
| `fetch_citations.py --offline` | `data/landscape.json`, `data/landscape.edges.json`, `extraction/s2-cache/` | `data/landscape.edges.json` (adds `cites`) |
| `bucket_s2_citations.py` | `extraction/s2-cache/`, `data/landscape.json` | `data/landscape.json` (`citation-trajectory`) |
| `render.py` | `data/landscape.json`, `landscape.html` (template), `extraction/section-explainers.json` | `landscape.html` |
| `build_stack_index.py` | `data/landscape.json`, `taxonomy/package-aliases.json`, `taxonomy/families.json`, `data/repo-health.json` (optional) | `data/stack-index.json` |
| `sync_readme_count.py` | `data/landscape.json` | `README.md` |

Per [`CLAUDE.md`](../../CLAUDE.md), the four data files are committed together, and after any JSON edit the sequence is canonicalise, `make build`, `make validate`. `docs/DECISIONS.md` holds the Path A decision (the JSON is the source and the HTML is rendered).

## Test plan

- Gates 1 to 8 and `build-path-a` on every push and PR (`validate` workflow).
- Python fixtures in CI: `test_fetch_opendigger.py`, `test_fetch_repo_health.py`, `test_capability_sweep.py`, `test_model_release_watch.py`, `test_check_staleness.py`, `test_capability_incremental.py`.
- Stack check tests (`mcp/src/test-stack-check.ts`) consume `data/stack-index.json` and so cover the index indirectly (spec 0002).
- Manual: after a data edit run `make build && make validate && make lint` and look at `git diff --stat` for the four data files.

## Rollout and operations

No flags. The pipeline is run by hand and by bots; each bot workflow runs `make build` and `make validate` before it opens a PR. The weekly site deploy (spec 0010) reads the committed outputs. To roll back, revert the data commit and re-run `make build`. The slow refreshes (`make refresh-*`) run on demand or in their own workflows.

## Success metrics

The share of bot PRs that pass validation on the first run, and the open lint count. Neither is measured today. See [`PRODUCT.md`](../product/PRODUCT.md#success-metrics).

## Known gaps

- The four gaps under acceptance criteria.
- Stale text in the code (not fixed in this spec): the `validate.yml` header says "5 gates"; `apply_intake_pr.py` prints "validate: 6/6 gates pass", its docstring says "5 gates" and "Inserts a new `<tr>` into landscape.html"; `apply_audit_pr.py` prints "validate: 5/5 gates pass"; the gate 8 docstring in `validate.py` says "seven v1.1.0 cells" while `V1_1_ENUM_SLUGS` has 11; `CLAUDE.md` lists 5 of the 9 lint checks.
- `apply_intake_pr.py` and `apply_audit_pr.py` do not stage `data/stack-index.json`, although `make build` rewrites it. `apply_correction.py` does.
- `apply_correction.py` force-pushes its `correction/<issue>-<id>` branch.
- `merge_records.py` writes its log beside the rules file, not to `extraction/merges-<date>/` as its docstring says (the same only when the rules live there).

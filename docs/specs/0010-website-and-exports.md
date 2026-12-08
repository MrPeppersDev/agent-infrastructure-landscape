---
spec: 0010
title: Website and exports (SvelteKit site, build chain, static API and feeds, Pages deploy, PR checks)
status: shipped
owner: MrPeppersDev (maintainer)
created: 2026-12-03
updated: 2026-12-03
issue: retrospective; see docs/DECISIONS.md
adrs: []
---

# Website and exports

> **Retrospective spec.** It describes what the website and its machine-readable exports do as of 2026-12-03, written from the code (`web/svelte.config.js`, `web/package.json`, `web/src/routes/` including each page's header comment, `web/src/routes/+layout.svelte`, `web/scripts/*.mjs`, `.github/workflows/pages.yml`, `.github/workflows/web-check.yml`), so later changes have a baseline to cite. Requirements are numbered so PRs and tests can refer to them. Individual features have their own specs: the stack check (0002), the stacks-in-use page (0003), the stack planner (0004), the choosers (0005) and the vendor page (0006).

## Summary

The site is a static SvelteKit build published to GitHub Pages. Every page is prerendered from `data/*.json`; the interactive tools (`/build`, `/check`, `/choose`, `/search`, `/compatibility`, `/costs`, `/compare/many`) run in the browser against data that ships with the page or a static JSON file. After the Vite build, a chain of scripts adds the sitemap, an Atom feed, one JSON file per system, per-catalog JSON and CSV, change feeds, `llms.txt` and social preview images, then checks every link and every structured-data block. A weekly and per-push workflow deploys it; a pull-request workflow type-checks, builds, enforces a JavaScript budget per page and drives the interactive pages in a headless browser.

## Problem

The catalog is only useful if people and agents can read it without cloning a 32 MB JSON file. A static host has no server to slim the data, validate links or serve per-record JSON, so the build has to produce all of that and fail before a broken page is published. See [`PRODUCT.md`](../product/PRODUCT.md#problem).

## Users and use cases

| Persona | Need | How they use it |
|---|---|---|
| P1 Stack chooser | Decide and compare without reading raw data | Uses `/build`, `/choose`, `/compare`, `/compatibility`, `/costs`, `/search` |
| P2 Stack maintainer | Know when something in the stack changes | Reads `/changes`, subscribes to `/changes.xml` or a per-system feed, pastes a manifest into `/check` |
| P3 Coding agent | Machine-readable facts without a clone | Fetches `/llms.txt`, `/api/index.json`, `/api/systems/<id>.json` |
| P4 Reviewer | One page per vendor with every fact sourced | Opens `/systems/<id>` and the catalog CSVs |
| P5 Vendor | See and correct a listing | Opens `/systems/<id>`, `/vendors`, `/submit` |
| P6 Analyst or writer | Trends and downloads | Uses `/analyses`, `/findings`, `/leaderboards`, `/api/catalogs/*.csv` |

## Goals and non-goals

- Goal: every page and export is generated at build time from `data/*.json`; there is no server.
- Goal: a broken internal link, an invalid JSON-LD block, a page over the JavaScript budget or a failing interactive page blocks the PR.
- Goal: one editorial voice and source labelling on every page (see "Writing style for site copy" in [`CLAUDE.md`](../../CLAUDE.md)).
- Non-goal: user accounts, a backend or analytics beyond a cookieless page-count beacon.
- Non-goal: prerendering every pair of systems; `/compare/custom` is client-only.
- Non-goal: committing the built site. `docs/` holds a stale committed copy that the Pages workflow replaces.

## Requirements (as built)

**Framework and routing**
- **R1** The site MUST be a SvelteKit app in `web/` (Svelte 5) built with `@sveltejs/adapter-static`: output and assets in `web/build`, `fallback: '404.html'`, `precompress: false`, `strict: true`.
- **R2** The root layout MUST set `prerender = true`, `ssr = true` and `csr = true`, and `+layout.server.ts` MUST supply `catalogStats()` so every page's copy uses the same counts.
- **R3** The base path MUST come from the `BASE_PATH` environment variable (default empty). The Pages and PR builds set `/agent-infrastructure-landscape`.
- **R4** The prerender crawl MUST start from `*` plus `/api/replacements.json` and `/api/search-docs.json`. A missing `*/feed.xml`, `*/changes.xml`, `*/llms.txt`, or any path under `/feeds/` or `/api/` MUST be ignored (the postbuild scripts write them); any other HTTP error found while prerendering MUST fail the build.
- **R5** `/compare/custom` MUST be the only client-only route (`prerender = false`), served by the `404.html` fallback; an unknown path MUST render `+error.svelte`.
- **R6** The routes listed in "Routes" (Design) MUST exist. Every route except `/compare/custom` MUST be prerendered; `/systems/<id>` MUST have one page per record.
- **R7** `/recommend/between` and `/recommend/by-constraints` MUST redirect with status 308 to `/choose`, and MUST NOT appear in the sitemap.
- **R8** Each page loader MUST ship only the cells and records its page reads (the per-route cell lists in the `+page.server.ts` headers, issue 324), and MUST NOT import the full dataset into the client bundle (enforced by R25).
- **R9** `/check` MUST match pasted manifests in the browser against `data/stack-index.json` (nothing pasted leaves the browser); `/search` MUST rank in the browser over `/api/search-docs.json` (the query is never sent anywhere); `/submit` MUST have no backend and MUST end by opening a pre-filled GitHub issue URL after a review step.

**Navigation and every-page markup** (`+layout.svelte`)
- **R10** The primary navigation MUST have five groups, each a `<details>` dropdown: **Decide** (`/build` Build a stack, `/choose` Choose a component, `/check` Check your stack, `/compatibility` Compatibility, `/costs` Costs); **Catalogs** (`/catalogs` All catalogs, then one entry per silo from `getSilos()`, `/catalogs/<silo>`); **Browse** (`/` Atlas (every system), `/search` Ask the catalog, `/alternatives` Alternatives, `/compare` Compare, `/best` Best-of lists); **Research** (`/changes` What changed, `/stacks` Stacks in use, `/findings`, `/analyses`, `/benchmarks`, `/leaderboards`, `/graph`, `/timeline`, `/lineages`, `/sections`); **Data** (`/data` Data & API, `/status` Bot status, `/submit` Submit a system, `/vendors` For vendors, `/about` About).
- **R11** Opening one group MUST close the others; a click outside, `Escape` or the pointer leaving MUST close an open group. On narrow screens the groups MUST collapse behind a menu button that opens `#nav-panel` with every group's links, and following a link MUST close it.
- **R12** Every page MUST carry `<link rel="alternate">` to `/feed.xml` and `/changes.xml`, and JSON-LD for `WebSite` (with a `SearchAction`) and `Organization`. The Cloudflare Web Analytics beacon MUST load only when `VITE_CF_BEACON_TOKEN` is set; local and PR builds load nothing.

**Build chain** (`web/package.json` `build`; each step is joined with `&&`, so a failing step stops the chain and fails the build)
- **R13** `npm run build` MUST run, in order: `vite build`, `generate-sitemap.mjs`, `generate-feed.mjs`, `generate-exports.mjs`, `generate-og.mjs`, `validate-links.mjs`, `validate-jsonld.mjs`, `sync-to-docs.mjs`.
- **R14 `generate-sitemap.mjs`** MUST walk `web/build` for `.html` files, skipping `_app`, dot-directories and redirect stubs (`http-equiv="refresh"` in the first 400 bytes), turn each into a route (`/index.html` and `.html` removed), sort them and write `sitemap.xml` with `<loc>` (origin `https://mrpeppersdev.github.io` plus `BASE_PATH`), `<lastmod>` set to the build date and `<changefreq>weekly`.
- **R15 `generate-feed.mjs`** MUST write `feed.xml`, an Atom 1.0 feed of the 50 most recently verified records (by `last_verified_at`; records without one are left out), each entry linking `/systems/<id>` with a summary of type, section and description (200 and 500 character caps).
- **R16 `generate-exports.mjs`** MUST write, under `web/build`: `api/index.json` (every system with id, name, family, section, tier, lifecycle status and its JSON URL, plus `generatedAt`, `dataAsOf` and `count`); `api/systems/<id>.json` for every record (cells with value, citation, status, tier and a `source_class` per citation; taxonomy for memory families only; `corroboration`; incoming and outgoing edges; change history; lifecycle; licence `CC-BY-4.0`; source link); a stub `{id, merged_into, json, page}` for every id in `taxonomy/system-aliases.json` `redirects`; `api/catalogs/<id>.json` and `.csv` for every product family, every cross-cutting silo in `taxonomy/silos.json` and `all`, with columns that are empty for every row dropped; `api/stack-index.json` (copy of `data/stack-index.json`); `api/fill-rates.json` (share of records with a value per cell, with `sparse_threshold: 0.15`, and cells at zero left out of the per-system JSON); `feeds/<id>.xml` (one Atom feed per record); `changes.xml` (latest 100 changes); `feeds/catalogs/<silo>.xml` (latest 100 changes per silo); and `llms.txt` with live counts and the endpoints above. It MUST throw when `taxonomy/silos.json` names a section that is in no family.
- **R17 `generate-og.mjs`** MUST write one 1200 by 630 SVG per prerendered page at `og/<route>.svg` (`og/index.svg` for the home page): heading from the page's `<h1>` or its `<title>` with the site suffix removed, subtitle from the page lede (cut to 120 characters), fixed dark template.
- **R18 `validate-links.mjs`** MUST fail (exit 1) when an internal link does not resolve to `<route>.html`, `<route>/index.html` or an exact file in `web/build` (`compare/custom` is exempt), when an absolute path is outside `BASE_PATH`, when a URL is malformed, or when a link points at the bare root of one of 18 multi-tenant hosts (GitHub, GitLab, Bitbucket, npm, PyPI, Hugging Face, arXiv, X, Twitter, LinkedIn, Medium, dev.to, Hacker News, with and without `www`). `mailto:`, `tel:`, `javascript:`, `data:` and `#` links MUST be skipped. Duplicate errors MUST be collapsed in the report.
- **R19 `validate-jsonld.mjs`** MUST fail when any `application/ld+json` block is not valid JSON, lacks `@type`, or has an `@context` other than `https://schema.org`, and MUST run shape checks for eight types: `BreadcrumbList` (ordered `ListItem`s with `position`, `name`, `item`), `FAQPage` (`Question` with an `Answer` text), `ItemList`, `Article` (`headline`, `url`), `SoftwareApplication` (`name`, `url`), `Dataset` (`name`, `url`, `license`), `WebSite` (`url`, `name`, a `SearchAction` target containing `{search_term_string}`) and `Organization` (`name`, `url`).
- **R20 `sync-to-docs.mjs`** MUST delete `docs/_app`, `docs/index.html` and `docs/__data.json`, then copy `web/build` over `docs/`, leaving the Markdown project documents in `docs/`. The result MUST NOT be committed: after a local build run `git checkout docs/`.

**Deploy** (`.github/workflows/pages.yml`, "Deploy to GitHub Pages")
- **R21** It MUST run on push to `main`, on manual dispatch and weekly (`0 12 * * 3`, Wednesday 12:00 UTC, so the sitemap `lastmod` refreshes). Permissions: `contents: read`, `actions: read`, `pages: write`, `id-token: write`. Concurrency group `pages`, `cancel-in-progress: false`.
- **R22** Job `build` MUST run these steps in order: checkout with `fetch-depth: 0`; `python3 scripts/build_history.py` (writes `data/history.json`); `python3 scripts/bot_status.py` with `GH_TOKEN` (writes `data/bot-status.json`, or `{"available": false}` without a token or network; not committed); Node 20 with the npm cache; `npm ci` in `web`; the four "Stacks in use" steps (R23); `npm run build` in `web` with `BASE_PATH=/agent-infrastructure-landscape` and `VITE_CF_BEACON_TOKEN` from the repository variable `CF_BEACON_TOKEN`; and `actions/upload-pages-artifact` of `docs`.
- **R23** "Stacks in use" (spec 0003) MUST work as four steps: compute the cache key `stacks-in-use-<ISO year>-W<ISO week>-<hash of taxonomy/package-aliases.json, mcp/src/wild.ts, mcp/src/collect-wild.ts and mcp/src/stack-check.ts>`; restore `data/stacks-in-use.json` from that key; if there was no cache hit, run `npx -y tsx@4 mcp/src/collect-wild.ts` (a non-zero exit becomes a `::warning` and never fails the deploy) and set `ok` only when the file reports `available`; save the file under the key only when `ok`. The collector reads public GitHub data with the workflow token: 8 topics, at least 50 stars, pushed within 365 days, 100 repositories per topic, at most 400 repositories, 5 manifest file patterns (`package.json`, `requirements*.txt`, `pyproject.toml`, `.mcp.json`, `mcp.json`). A new mapping or collector change changes the key and so re-collects within the same week.
- **R24** Job `deploy` MUST need `build`, use environment `github-pages` and run `actions/deploy-pages@v4`. The separate `indexnow.yml` workflow pings IndexNow after a completed deploy on `main`.

**Pull request checks** (`.github/workflows/web-check.yml`, "PR checks (web + MCP)")
- **R25** The route weight check (`web/scripts/check-route-weight.mjs`) MUST sum, for each distinct set of `<link rel="modulepreload">` files in the built HTML, their uncompressed size, and MUST exit 1 when any page is over `--budget-mb` (default 3 MB) and not in `KNOWN_HEAVY`, or when a page in `KNOWN_HEAVY` is back under budget. `KNOWN_HEAVY` is empty today. Prerendered HTML is not counted. `--report` prints the 25 heaviest pages. It is not part of `npm run build`.
- **R26** The smoke test (`web/scripts/smoke.mjs`) MUST serve `web/build` over local HTTP (honouring `BASE_PATH`), drive the pages in headless Chromium and exit 1 when any of its 63 checks fails, including a final check that no page threw an uncaught error. The checks cover the areas in "Smoke test coverage" (Design).
- **R27** The workflow MUST run on pull requests that touch `web/**`, `data/**`, `taxonomy/**`, `mcp/**`, `worker/**`, `bench/results/**` or `.github/workflows/web-check.yml`, and on manual dispatch. Concurrency group `web-check-<ref>` with `cancel-in-progress: true`; permission `contents: read`.
- **R28** Job `build` MUST run, in order: checkout; Node 20 with the npm cache; `npm ci` in `web`; type-check (`npm run check -- --threshold error --output machine`, with `NODE_OPTIONS=--max-old-space-size=6144`, failing on any error and printing up to 40 as `::error` annotations); build with `BASE_PATH=/agent-infrastructure-landscape` (on failure, an annotation with the last 45 lines of output); route weight budget (R25); and the browser smoke test (`npm install --no-save playwright@1.49.1`, `npx playwright install --with-deps chromium`, `node scripts/smoke.mjs`, annotating up to 20 `FAIL` or `Error` lines).
- **R29** Job `mcp` MUST run: `npm install`, `npm run build` and `npm test` in `mcp`; `npx -y tsx worker/test/handler.test.ts`; `npx -y tsx web/scripts/test-leaderboards.ts`; `npx -y tsx web/scripts/test-best-of.ts`.
- **R30** Pushes to `main` MUST NOT deploy unless the build in R13 passes; since 2026-12-08 the deploy workflow also runs the route weight check and the smoke test and stops when either fails. The type-check stays PR-only.

## Acceptance criteria (as checked)

- [x] **AC1 (R1 to R6, R13)** The `Build` step of `web-check.yml` runs the full `npm run build` on every PR touching the site, so a prerender error, a missing route or a failed postbuild step fails the PR.
- [x] **AC2 (R18)** `validate-links.mjs` fails the build on a broken internal link or a bare multi-tenant host link.
- [x] **AC3 (R19)** `validate-jsonld.mjs` fails the build on an invalid structured-data block.
- [x] **AC4 (R25)** The "Route weight budget" step fails a PR when a page preloads more than 3 MB of JavaScript.
- [x] **AC5 (R26)** The "Browser smoke test" step drives the interactive pages; see "Smoke test coverage".
- [x] **AC6 (R7)** Smoke check "sitemap has no /recommend or redirect-stub URLs".
- [x] **AC7 (R10, R11)** Smoke checks for the nav groups: one group opens at a time, an outside click closes it, the desktop nav fits one row, the phone nav is one row with a menu button that lists the groups and closes after a link.
- [x] **AC8 (R16)** Smoke checks read `api/systems/mem0--mem0-ai.json` (`source_class` per cell, `corroboration`), `api/catalogs/agents.csv` (empty columns dropped) and `feeds/catalogs/coding.xml`.
- [x] **AC9 (R29)** The `mcp` job runs the MCP tests, the worker handler test and the leaderboard and best-of tests.
- [ ] **Gap (R14 to R17)** No test reads the sitemap, `feed.xml`, `changes.xml`, `llms.txt`, per-system feeds or OG images beyond the two smoke checks above; their shape is not asserted.
- [ ] **Gap (R12, R19)** Nothing asserts the `<link rel="alternate">` tags or the `WebSite` and `Organization` JSON-LD on every page beyond R19's shape checks.
- [ ] **Gap (R30)** Partly closed 2026-12-08: `pages.yml` runs the route weight check and the smoke test, and `web-check.yml` lists `pages.yml` in its path filter. Still open: the deploy doesn't run the type-check, `scripts/**` isn't in the filter, and a change to the deploy workflow's own steps is first exercised on `main`.
- [ ] **Gap (R23)** No test covers the stacks-in-use cache steps; the collector's own tests are in spec 0003.
- [ ] **Gap (R26)** The smoke test depends on fixed record ids (for example `mem0--mem0-ai`, `smithery--smithery-ai`, `bytebot--bytebot-ai`) and thresholds (for example at least 10 silos, at least 50 changes); a catalog change can fail it without any site bug.

## Design

```mermaid
flowchart LR
  push["push to main<br>weekly Wed 12:00 UTC"] --> pw["pages.yml"]
  pw --> h["build_history.py<br>data/history.json"]
  pw --> bs["bot_status.py<br>data/bot-status.json"]
  pw --> wild["Stacks in use<br>cache by ISO week"]
  h & bs & wild --> vb["vite build<br>prerender"]
  vb --> s1["generate-sitemap"] --> s2["generate-feed"] --> s3["generate-exports"] --> s4["generate-og"] --> s5["validate-links"] --> s6["validate-jsonld"] --> s7["sync-to-docs"]
  s7 --> art["upload docs/<br>deploy to Pages"]
  pr["pull request"] --> wc["web-check.yml<br>svelte-check, build,<br>route weight, smoke"]
```

### Routes

`web/src/routes/`, one line each from the page's header comment or loader.

| Route | What it does |
|---|---|
| `/` | The Atlas: every system and every column in one table (compact default view, full view, lifecycle filter, card list on phones) |
| `/about` | How to read a record: tier badges, status pills, headline counts |
| `/alternatives`, `/alternatives/[id]` | Index of "<System> alternatives" pages; live systems that do what one system does, ranked by shared design and must-haves (`mcp/src/chooser.ts`) |
| `/analyses` and 15 views | Hub with one card per view; views: `archetypes`, `benchmark-integrity`, `benchmark-trust`, `benchmarks`, `breakout-prediction`, `co-citation`, `cost-economics`, `eval-gap`, `forecast`, `influence`, `observability`, `product-benchmark-matrix`, `survivorship`, `trajectory`, `vocabulary` |
| `/api/integration-links.json`, `/api/replacements.json`, `/api/search-docs.json`, `/api/stacks-in-use.json` | Prerendered JSON endpoints: documented integrations and live replacements for the Action's upgrade advisor, the slim documents `/search` ranks, and the stacks-in-use sample |
| `/benchmarks` | Reproducible benchmark runs (`bench/results/leaderboard.json`) kept apart from vendor- and paper-reported scores |
| `/best`, `/best/[slug]` | Long-tail "best of" landing pages, one per predicate in `$lib/seo/best-of` |
| `/build` | Whole-stack planner (spec 0004): one cited pick per layer, risk, OWASP coverage, `stack.yml`, context pack |
| `/catalogs`, `/catalogs/[silo]`, `/catalogs/[silo]/browse` | Focused views from `taxonomy/silos.json`: index, a landing page per silo, and the silo's rows in the shared table |
| `/category`, `/category/[slug]` | Index of section landing pages; one page per section listing its systems by tier |
| `/changes` | What changed, by week, with type filters; `#ids=a,b` shows one stack's changes; Atom twin at `/changes.xml` |
| `/check` | Stack check (spec 0002), in the browser |
| `/choose`, `/choose/[kind]` | Memory-layer chooser; `/choose/framework` and `/choose/data` choosers (spec 0005) |
| `/compare`, `/compare/[pair]`, `/compare/many`, `/compare/custom` | Index of mined pairs; side-by-side pair pages; 2 to 5 systems from the API JSON; any two systems, client-only |
| `/compatibility` | Do 2 to 6 systems work together: integration evidence for every pair |
| `/costs` | Monthly cost of managed memory layers and vector stores from published list prices |
| `/data` | How to consume the catalog from code: endpoints, feeds, MCP, CLI, fill rate per column |
| `/findings`, `/findings/[slug]` | Headline findings and one citable page per finding |
| `/graph` | Force-directed graph of systems and edges (Cytoscape, client-only mount) |
| `/leaderboards` | Curated boards plus a build-your-own panel |
| `/lineages` | Timeline of structural descent between systems |
| `/recommend/between`, `/recommend/by-constraints` | Retired; redirect (308) to `/choose` |
| `/search` | Plain-language search with must-have checking, BM25 ranking in the browser |
| `/sections` | Per-section aggregates and a two-section compare |
| `/stacks` | Which catalogued systems real projects use together (spec 0003) |
| `/status` | When each bot last ran and last succeeded (`data/bot-status.json`) |
| `/submit` | Intake form that opens a pre-filled GitHub issue |
| `/systems`, `/systems/[slug]` | Directory of every record; one page per record with cells, sources, lifecycle banner, change log, maintainer health and correction link |
| `/timeline` | When systems were created, by quarter and tier |
| `/vendors` | How listing works for vendors, corrections, badge snippet (spec 0006) |

### Smoke test coverage

The 63 checks in `web/scripts/smoke.mjs` cover these areas: search (ranked hits, show more, past 25 matches); compatibility (3 pairs, a documented pair); compare (many, source badges on a pair page); check (permalink restore, migration links, security-review sheet download); build (layers, picks and `stack.yml`, context pack, per-pick feedback link, 10 OWASP rows); choosers (framework, data with `?existing`, tab switching, compare bar); costs (memory and vector tabs, field overflow at 1440 px); system pages (change log, correction link, source badges, third-party source count, archived banner, API JSON `source_class`); catalogs (index, landing tiles and top systems, scoped browse rows and columns, depth badges, per-silo feed); slimmed-record pages (leaderboards, timeline, lineages, graph canvas); navigation (group menus, outside click, one-row desktop and phone nav, phone menu); the Atlas (phone cards without sideways scroll, sticky name column, taxonomy pills on memory rows only, compact rows, lifecycle column and filter, sparse columns, catalog CSV without empty columns); sitemap content; stacks, vendors (sections, badge snippets, no third-party image) and status; changes (weekly list, type filter, `#ids=` view); and a final check for uncaught page errors.

## Test plan

- `web-check.yml` on every PR touching the listed paths: type-check, full build (with the link and JSON-LD validators), route weight, smoke test, MCP tests, worker handler test, leaderboard and best-of parser tests.
- `pages.yml` on `main`: the same `npm run build`, then deploy.
- Manual after a local build: `git checkout docs/` before committing.

## Rollout and operations

Merge to `main` deploys within one workflow run; there are no flags. To roll back, revert the commit; the next run redeploys. The weekly run refreshes the sitemap date and, through `indexnow.yml`, asks participating search engines to recrawl. The beacon is switched on by setting the repository variable `CF_BEACON_TOKEN`. Bot health shows on `/status` only in builds that have a token.

## Success metrics

Page counts and the share of visits that reach `/build`, `/check` or `/choose`: see [`PRODUCT.md`](../product/PRODUCT.md#success-metrics). The beacon collects counts only and is off in local and PR builds.

## Known gaps

- The five gaps under acceptance criteria.
- Comments that disagree with the code (not fixed here): `+layout.svelte` says "Navigation in four groups" and has five; `analyses/+page.svelte` says "six analytical views" and lists 15; `generate-exports.mjs` says `landscape.json` is 11 MB, other loaders say 6.4 MB or 27 MB and `CLAUDE.md` says about 32 MB; `web/src/lib/site.ts` says the sitemap script mirrors its hard-coded base path, but `generate-sitemap.mjs` reads `BASE_PATH`; the `pages.yml` header says the cron "re-fires the IndexNow notifier", which is done by `indexnow.yml`; `docs/architecture/ARCHITECTURE.md` section 4 leaves `sync-to-docs` out of the build chain diagram.
- `generate-og.mjs` writes previews for redirect stubs too, which the sitemap skips.

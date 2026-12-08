# Runbook

What to do when the catalog's automation misbehaves: how to see what the bots are doing, the incidents seen so far with their fixes, and one entry per scheduled bot. Triggers and permissions for every workflow are generated in [`../architecture/workflows.md`](../architecture/workflows.md); this page covers the operational side.

Owner: the maintainer. Agents may run every step marked **(C)**; steps marked **(M)** need the maintainer's GitHub, Cloudflare or npm account.

## 1. Seeing what the bots are doing

| Where | Shows | Notes |
|---|---|---|
| [`/status`](https://mrpeppersdev.github.io/agent-infrastructure-landscape/status) | Last run, last success and recent failures per workflow, plus npm downloads and stars | Generated at each Pages deploy; check the "As of" time |
| GitHub → **Actions** tab | Every run and its logs | (M) or anyone in a browser |
| `gh api repos/MrPeppersDev/agent-infrastructure-landscape/commits/<sha>/check-runs` | Check results on a commit | Works from agent sessions, where the Actions logs API is blocked |
| `gh api repos/…/check-runs/<id>/annotations` | The `::error` message of a failed job | Workflows report failures as annotations for this reason |
| Issues with labels `intake`, `intake-release-watch`, `stale-row`, `drift-detected`, `phase-2-rebaseline` | Bot output waiting for triage | |

## 2. Incidents and fixes

### Every job fails: "account locked due to a billing issue"

- **Seen:** 2026-11-29 to 2026-12-01. No bot, deploy or CI check ran, and PRs couldn't merge.
- **Symptom:** every check-run annotation reads *"The job was not started because your account is locked due to a billing issue."* `/status` stops updating.
- **Fix (M):** github.com/settings/billing → resolve the payment. Jobs start again immediately; missed scheduled runs are not replayed.
- **After (C):** update open PR branches with `main` (a merge commit, never an empty commit) so CI runs, and merge them once green. Scheduled bots catch up on their next run.
- **Prevention:** roadmap R21 (move automation to an organisation account).

### A bot researched a submission but couldn't open the PR

- **Symptom:** a bot comment on the intake or correction issue: *"The bot pushed branch `intake/<n>-<name>` but could not open the PR itself."*
- **Cause:** the repository setting **Settings → Actions → General → Workflow permissions → "Allow GitHub Actions to create and approve pull requests"** was off. The maintainer turned it on on 2026-12-02.
- **Fix (C), for branches already pushed:**
  1. `git fetch origin intake/<n>-<name>`, then branch from current `main`.
  2. `python3 scripts/carry_intake_branch.py origin/intake/<n>-<name>`.
  3. `make build && make validate && make lint`.
  4. Review every filled cell and its citation. Memory-section records need the seven-axis taxonomy, or lint reports `blank-taxonomy`. Fill it only from the product's own pages, and record "not stated" where they're silent.
  5. Open the PR with `Closes #<n>`, merge when green, and thank the submitter on the issue with a link to the system page.
- **If the bot never ran** (for example, during the billing lock): add the `intake` label to the issue to re-trigger `intake-research.yml`.

### `Workers Builds: agent-infrastructure-landscape` fails on pull requests

- **Cause:** Cloudflare builds a preview for every non-`main` branch using the **Previews Base** build settings, which don't yet have root directory `worker` or a build token.
- **Effect:** none on the repository. The PR's own checks are separate, and the production build on `main` decides the live endpoint.
- **Fix (M):** Cloudflare dashboard → Workers → `agent-infrastructure-landscape` → Settings → Build → **Previews Base**: set root directory `worker`, deploy command `npx wrangler deploy`, and the same API token as Production. Until then, merge PRs whose own checks are green, and say so once on the PR.
- **If it fails on `main`:** open the build log from the check's details link (M). The most likely cause is a Worker name in `worker/wrangler.toml` that differs from the dashboard (it must be `agent-infrastructure-landscape`).

### The release-watch bot files off-topic issues

- **Seen:** November 2026; 37 of 49 issues were customer stories, consumer apps, hardware or partnerships.
- **Fix (C):** the filter in `scripts/model_release_watch.py` (tightened 2026-11-30) needs release wording in the title, an agent-infrastructure term, no customer-story wording, and a post less than 30 days old. Add a title that slipped through to the `REJECT` list in `scripts/test_model_release_watch.py`, adjust the patterns until the test passes, and close the issue as not planned with a one-line reason.

### A `stale-row` issue says "repository not found"

- **Cause:** the GitHub API returned 404 for the row's repository URL. Before 2026-11-30 this was misreported as "1460 days since last commit".
- **Fix (C):** find where the repository lives now (moved, renamed or made private), update the row's `gh` and `links` cells with `apply_reverify.py`, and close the issue. Only a repository that's really gone gets a `decay_cause`.

### `/stacks` says the open-source sample isn't available

- **Cause:** the weekly collector in `pages.yml` (steps "Stacks in use, …") failed or hit API limits. A failed run isn't cached, so the next deploy retries.
- **Check (C):** the deploy's annotations titled "Stacks in use", and `/api/stacks-in-use.json` (`wild.available`, `wild.counts.errors`).
- **Fix:** usually wait for the next deploy. For a persistent failure, run `GH_TOKEN=<token> npx tsx mcp/src/collect-wild.ts` locally to see the error. The topic list and limits are `CONFIG` in `mcp/src/collect-wild.ts`. Spec: [0003](../specs/0003-stacks-in-use.md).

### CI fails with "Workflow docs stale"

- **Cause:** a change under `.github/workflows/` without regenerating the inventory.
- **Fix (C):** `make workflow-docs` and commit `docs/architecture/workflows.md`.

### The deploy fails on "Route weight budget" or "Browser smoke test"

- **Since 2026-12-08** the Pages deploy runs the same route-weight and smoke checks as pull requests. Bots commit data to `main` without a pull request, so this is where their changes get tested. When a check fails, nothing is deployed and the site keeps serving the last good build.
- **Check (C):** the failed run's annotations titled "smoke" or "route weight".
- **Fix (C):** if a data change broke a page, fix the data or the page in a PR. If the smoke test relied on a record that changed (it uses a few fixed ids and thresholds), update the test in the same PR and say why.

### The site or `/status` looks out of date

- **Check:** the "As of" time on `/status` and the latest **Deploy to GitHub Pages** run.
- **Fix:** if the deploy failed, read its annotations. If it didn't run, push to `main` or run **Deploy to GitHub Pages** by hand (M). Pages also redeploys weekly (Wednesdays 12:00 UTC).

## 3. Scheduled bots

Times are UTC. "Writes `main`" bots commit to the default branch directly; [ADR-0004](../adr/0004-protect-main-bots-via-prs.md) moves them to pull requests before `main` is protected.

| Bot (workflow) | When | What it does | Needs | Writes | If it fails |
|---|---|---|---|---|---|
| Model release watch (`model-release-watch.yml`) | Every 2 hours at :17 | Polls vendor feeds in `data/_feeds.yml`; opens an `intake` issue for each new agent-infrastructure release | — | Issues; the feeds seen-set to `main` once a day (06:17) | Dropped feeds print a parse error; remove a feed after two failed runs |
| Repo health (`repo-health.yml`) | Daily 11:00 | Reads issue responsiveness, release cadence and commit concentration for about 120 catalogued repos a run | — | `data/repo-health.json` to `main` | Rate limit: the next run resumes oldest-first |
| Staleness check (`staleness.yml`) | Daily 12:00 | Flags rows whose repo is quiet 12–24 months (stale), longer (abandoned), or not found | — | `stale-row` issues | See "repository not found" above |
| Recommendation drift (`recommendation-drift.yml`) | Daily 13:00 | Replays `docs/canonical-questions.yml` and diffs each question's top 5 against yesterday | — | `docs/drift-*.md` to `main`; `drift-detected` issues | Snapshots keep 30 days (`scripts/prune_snapshots.py`) |
| Capability incremental (`capability-incremental.yml`) | Daily 14:00 | Opens a review PR for rows whose benchmark sources changed in 24 hours | — | Draft PRs | — |
| Section audit (`audit-section.yml`) | Tue and Fri 14:00 | Re-verifies one section and searches for missing systems | — | PRs and issues | — |
| Catalog pulse (`catalog-pulse.yml`) | Daily 15:00 | Writes a daily card: new rows, retirements, stale cells, drift hot spots | — | `docs/pulse-*.md` to `main` | Snapshots keep 30 days |
| Vendor price sweep (`vendor-price-sweep.yml`) | Daily 16:00 | Checks vendor pricing pages against stored prices | — | One PR per change; `cost-tier-crossed` issues | — |
| Capability rebaseline (`capability-rebaseline.yml`) | Sundays 06:00 | Snapshots every row's capability cells and writes `docs/FINDINGS-*.md` | `ANTHROPIC_API_KEY` for the sweep (skips with a notice without it) | `data/_baselines/` and findings to `main`; a tracking issue | Roadmap R18 |
| External landscapes diff (`external-landscape-diff.yml`) | 1st of the month 00:00 | Refreshes vendored external landscapes and diffs candidates | — | `extraction/external/` to `main`; issues | — |
| Dataset release (`dataset-release.yml`) | 1st of the month 06:17 | Tags `dataset-YYYY-MM` and publishes a release with the data files | — | A tag and a GitHub release | Re-run by hand (M) |
| Deploy to GitHub Pages (`pages.yml`) | Every push to `main`; Wednesdays 12:00 | Builds and deploys the site, `/api`, feeds and `/status` | — | GitHub Pages | See "out of date" above |

Event-driven workflows (intake research, corrections, diff preview, PR checks, the Action's self-test and major-tag mover, publishing, IndexNow) are listed in [`workflows.md`](../architecture/workflows.md).

## 4. Secrets and settings

| Item | Where | Used by | State (2026-12-02) |
|---|---|---|---|
| `GITHUB_TOKEN` | Automatic | Every bot | — |
| "Allow GitHub Actions to create and approve pull requests" | Settings → Actions → General | Intake, correction, audit, price-sweep bots | On (2026-12-02) |
| `NPM_TOKEN` | Repository secret | Publish MCP server | Not set: npm account being recovered |
| `ANTHROPIC_API_KEY` | Repository secret | Capability rebaseline sweep | Not set |
| `OPENAI_API_KEY` | Repository secret | Memory benchmark | Not set |
| `CF_BEACON_TOKEN` | Repository **variable** | Page counts in the Pages build | Not set |
| Cloudflare build token and Previews Base settings | Cloudflare dashboard | Hosted MCP preview builds | Production set; Previews not set |

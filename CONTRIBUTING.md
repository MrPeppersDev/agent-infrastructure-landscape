# Contributing

This page explains how changes get into this repository: what kind of change needs which paperwork, how to branch and commit, what checks must pass, and what "done" means. It applies to everyone, including the maintainer and AI agents working on the maintainer's behalf.

The catalog itself has its own rules for facts and sources. Read [`MAINTAINER.md`](MAINTAINER.md) (scope, freshness, validation policy) and [`docs/SCHEMA.md`](docs/SCHEMA.md) (the record format) before changing data.

## Ways to contribute

| You want to | Do this |
|---|---|
| Add a system to the catalog | Open an issue with the **Intake** form, or use [/submit](https://mrpeppersdev.github.io/agent-infrastructure-landscape/submit) on the site |
| Fix a wrong value | Use **Suggest a correction** on the system's page, or the **Correction** issue form |
| Report a bug in the site, MCP server, CLI or Action | Open a blank issue with steps to reproduce |
| Report a security problem | Follow [`SECURITY.md`](SECURITY.md). Don't open a public issue |
| Propose a feature | Open an issue describing the problem first; a spec follows if it's accepted |

## Change types and the paperwork each needs

Every change lands as a pull request against `main`. What the PR needs depends on its type:

| Type | Examples | Needs before merge |
|---|---|---|
| **Feature** | A new page, MCP tool, CLI command or Action input; a change to how picks are ranked | An approved spec in [`docs/specs/`](docs/specs/) linked from the PR, plus an ADR when it makes a design decision |
| **Fix** | A bug, a wrong label, a broken link | A linked issue or a clear reproduction in the PR body, and a test that fails without the fix where one is practical |
| **Data** | Re-verification results, intake, corrections, merges | The re-verify process in [`CLAUDE.md`](CLAUDE.md) and `MAINTAINER.md`: primary-source citations, a `REPORT.md` under `extraction/`, canonicalised JSON |
| **Docs** | READMEs, specs, ADRs, runbooks | Nothing extra |
| **Chore** | Dependency bumps, CI changes, refactors with no behaviour change | A one-line reason in the PR body |

Bot output (snapshots, release-watch, health refreshes) follows the bot's runbook in `docs/operations/`.

### When a decision needs an ADR

Write an Architecture Decision Record in [`docs/adr/`](docs/adr/) when a change:

- picks between real alternatives that someone could reasonably revisit (a ranking rule, a data source, a hosting choice);
- changes a public contract: the record schema, an API or export shape, an MCP tool's inputs or outputs, the Action's inputs or exit codes;
- changes licensing, security posture or how the bots are allowed to write.

Decisions made before 2026-11-30 are in [`docs/DECISIONS.md`](docs/DECISIONS.md) and stay there.

## Branches and commits

- Branch from `main`. Name the branch after the change: `feat/stack-check-sarif`, `fix/windsurf-acquirer`, `data/reverify-2026-12`, `docs/architecture`. Bots use their own prefixes (`intake/`, `correction/`, `intake-batch/`).
- Never push to `main` directly, and never force-push a branch someone else is using.
- Write commit messages in the [Conventional Commits](https://www.conventionalcommits.org/en/v1.0.0/) form: `type(scope): summary`, where type is one of `feat`, `fix`, `data`, `docs`, `chore`, `refactor`, `test`, `ci`. Example: `fix(composer): self-hosted plans need open-weight models`.
- Keep one logical change per PR. Split unrelated work.

## Local checks

Run what applies to the files you changed. CI runs the same checks.

| Changed | Run |
|---|---|
| `data/`, `taxonomy/`, `scripts/` | Canonicalise (see `CLAUDE.md`), then `make build && make validate && make lint` |
| `mcp/src/` | `cd mcp && npx tsc && npm test` (includes the 20 golden stacks) |
| `worker/` | `npx tsx worker/test/handler.test.ts` |
| `web/` | `cd web && NODE_OPTIONS=--max-old-space-size=6144 npx svelte-check --threshold error`, then `npm run build` and `node scripts/smoke.mjs` |
| `mcp/src/stack-check.ts` | Also `make action` and commit the regenerated `action/dist/` |
| Any new source file | Start it with the SPDX header; `python3 scripts/check_spdx.py --fix` adds it (CI checks it) |
| `.github/workflows/` | `make workflow-docs` and commit the regenerated `docs/architecture/workflows.md` (CI checks it) |
| Ranking or composer logic | If a golden pick moves on purpose, review it and re-record: `cd mcp && node dist/golden-stacks.js --update` |

After a local web build, run `git checkout docs/ && git clean -fdq docs/` so the built site isn't committed.

## Definition of Done

A pull request is done, and can be merged, when all of these hold:

1. **Scoped.** It does one thing, and its type's paperwork from the table above is in place and linked.
2. **Tested.** New behaviour has a test or a golden case. A fix has a test that failed before it, where practical. The local checks above pass.
3. **CI green.** Every required check passes on the PR's latest commit. A check that fails for a reason outside the PR is explained in a PR comment, never skipped or disabled.
4. **Documented.** User-facing changes update the relevant README, page copy or spec. Contract changes update `docs/SCHEMA.md` or the component README. Architecture changes update `docs/architecture/`.
5. **Sourced.** Every published fact cites a primary source, per `MAINTAINER.md`. Secondary sources are marked `medium` confidence at most.
6. **Changelog.** User-visible changes add a line under `Unreleased` in [`CHANGELOG.md`](CHANGELOG.md).
7. **Written plainly.** Copy follows the writing style in `CLAUDE.md`: plain words, sources and dates for facts, no internal jargon on user pages.
8. **Reviewed.** The PR body says what changed, why, and how it was verified, and ends with any known limits.

## Licensing of contributions

By submitting a contribution you agree that it is licensed under the same terms as the part of the repository it changes, as described in [`NOTICE`](NOTICE): code under the [Apache License 2.0](LICENSE) (section 5 of that licence applies), data under [CC-BY-4.0](data/LICENSE). Don't submit material you don't have the right to license this way. Facts copied from vendor pages are cited, not copied wholesale.

## Conduct

Everyone taking part is expected to follow the [Code of Conduct](CODE_OF_CONDUCT.md).

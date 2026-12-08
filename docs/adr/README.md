# Architecture decision records

One file per design decision, in the [MADR](https://adr.github.io/madr/) format. Copy [`TEMPLATE.md`](TEMPLATE.md), take the next number, and add a row below in the same PR. [CONTRIBUTING.md](../../CONTRIBUTING.md#when-a-decision-needs-an-adr) says when an ADR is required.

A decision is never edited after it's accepted except to change its status. To reverse one, write a new ADR and mark the old one `superseded by ADR-NNNN`.

| ADR | Decision | Status | Date |
|---|---|---|---|
| [0001](0001-record-decisions-as-adrs.md) | Record design decisions as one ADR per file | accepted | 2026-11-30 |
| [0002](0002-apache-2-for-code.md) | License the code under Apache 2.0; the data stays CC-BY-4.0 | accepted | 2026-11-30 |
| [0003](0003-spec-first-and-definition-of-done.md) | Features need a spec; every PR meets a Definition of Done | accepted | 2026-11-30 |
| [0004](0004-protect-main-bots-via-prs.md) | Protect `main`; bots change it only through pull requests | accepted | 2026-11-30 |
| [0005](0005-bot-identity-github-app.md) | Bots open pull requests as a GitHub App, not with `GITHUB_TOKEN` | proposed | 2026-12-02 |
| [0006](0006-landing-page-at-root.md) | The site root is a landing page; the full table moves to `/catalog` | accepted | 2026-12-08 |

## Earlier decisions

The 123 decisions made between 2026-05 and 2026-11-29 are in [`docs/DECISIONS.md`](../DECISIONS.md), newest first, each with what, why and reversal cost. That file is frozen: new decisions go here.

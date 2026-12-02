---
status: proposed
date: 2026-12-02
deciders: MrPeppersDev (maintainer), pending
---

# 0005. Bots open pull requests as a GitHub App, not with `GITHUB_TOKEN`

## Context and problem

Every bot that opens a pull request (intake, correction, section audit, capability incremental, vendor price sweep) uses the workflow's built-in `GITHUB_TOKEN`. GitHub doesn't start workflows for events caused by that token, apart from `workflow_dispatch` and `repository_dispatch` ([GitHub docs](https://docs.github.com/en/actions/how-tos/write-workflows/choose-when-workflows-run/trigger-a-workflow#triggering-a-workflow-from-a-workflow)). So bot PRs get no CI checks. Once `main` requires checks ([ADR-0004](0004-protect-main-bots-via-prs.md)), no bot PR can merge. [Spec 0001](../specs/0001-bot-writes-via-prs.md) also moves three more bots to pull requests.

## Decision drivers

- Bot PRs must run the same required checks as human PRs.
- Credentials should be short-lived and not tied to a person.
- Setup should be a one-time maintainer task.

## Considered options

1. A **GitHub App** installed on the repository; workflows mint a short-lived installation token with `actions/create-github-app-token`.
2. A **fine-grained personal access token** stored as a secret.
3. Keep `GITHUB_TOKEN` and have a person push an empty commit or re-run checks on each bot PR.

## Decision

Proposed: **option 1**. App tokens expire after an hour, are scoped to this repository and its listed permissions, and act as the App, not as the maintainer. Option 2 is the fallback: simpler to set up, but the token expires on a calendar, has to be rotated by hand, and every bot action appears as the maintainer. Option 3 is rejected: it's manual, and empty commits are against this project's CI rules.

## Consequences

- Good: bot PRs run CI and can merge under the ruleset; actions are attributed to the App.
- Bad: one more credential to manage (the App's private key, stored as a repository secret).
- Follow-up: the maintainer creates the App (permissions: contents read and write, pull requests read and write, issues read and write) and adds `BOT_APP_ID` and `BOT_APP_PRIVATE_KEY`; spec 0001 updates the workflows.

## Reversal cost

Low: switching back is a token change in the workflows.

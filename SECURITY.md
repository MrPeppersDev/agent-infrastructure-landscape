# Security policy

This page explains how to report a security problem in this project and what happens after you do.

## What's in scope

- The website at https://mrpeppersdev.github.io/agent-infrastructure-landscape/ and its JSON API and feeds.
- The MCP server (`landscape-mcp` on npm, `mcp/` here) and the hosted MCP endpoint (`worker/`).
- The `landscape` CLI (`cli/`).
- The **AI stack check** GitHub Action (`action.yml`, `action/`).
- The GitHub Actions workflows in `.github/workflows/`, including anything that lets an issue or PR from an outsider run code or write to the repository.

Out of scope: vulnerabilities in the third-party systems the catalog describes. Report those to their vendors. If the catalog misstates a vendor's security posture or compliance status, use the **Correction** form instead.

## Supported versions

| Component | Supported |
|---|---|
| Website and hosted MCP endpoint | The current deployment only |
| AI stack check Action | The latest `v1.x.y` release (the `v1` tag) |
| `landscape-mcp` and the CLI | The latest published version |

Fixes ship in a new release; older versions aren't patched.

## How to report

Report privately through GitHub: open the repository's **Security** tab → **Report a vulnerability**. This creates a private advisory that only the maintainer can see.

Please include what's affected, steps to reproduce or a proof of concept, and the impact you expect. Don't include real secrets or personal data.

Please don't open a public issue, pull request or discussion for a vulnerability until a fix is released.

## What to expect

| Step | Target |
|---|---|
| Acknowledge the report | Within 5 working days |
| Confirm or decline, with reasoning | Within 14 days |
| Fix and release, for confirmed issues | Depends on severity; critical issues first. You'll get progress updates at least every 14 days |
| Public advisory | After the fix ships, crediting you unless you ask not to be named |

This is a project with one maintainer, so these are targets, not guarantees.

## Handling of secrets

The repository's workflows use GitHub-managed secrets. None are committed. If you find a secret in the repository or its history, report it as above so it can be revoked.

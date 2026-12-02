# On-site survey: proposal

A three-question prompt on the website, from the research plan in [`PRODUCT.md`](../PRODUCT.md#research-plan). This page proposes the questions and how answers are collected. Building it is a feature, so it needs an approved spec first ([ADR-0003](../../adr/0003-spec-first-and-definition-of-done.md)). Drafted 2026-12-02.

## Questions

1. **What are you deciding today?** (choice, one) Picking a tool for one layer · Planning a whole stack · Checking a stack we already run · Researching the market · Something else
2. **Did this page help?** (choice) Yes · Partly · No
3. **What was missing or wrong?** (free text, optional, 500 characters)

Three questions, the last optional, so it takes under 30 seconds.

## Where and when

- After a result is shown on `/build`, `/choose`, `/check` and `/alternatives`, as a small box below the result. These pages answer a question, so "did it help" has a referent.
- Not on system pages or the catalog table, where there's no single question to judge.
- Once per visitor per 30 days (stored in the browser with `localStorage`, wrapped in try/catch). Dismissable, and never blocks the page.

## How answers are collected

The site is static (GitHub Pages) and has no server of its own. Options:

| Option | How | Privacy | Effort |
|---|---|---|---|
| A. Pre-filled GitHub issue | The box opens the existing **pick-feedback** issue form with the answers filled in | Public, needs a GitHub account | Small: extends what `/build` already does |
| B. Cloudflare Worker endpoint | The box posts to a small endpoint on the existing Worker, which stores answers in Cloudflare KV or D1 | Anonymous, no account needed; stores no IP address | Medium: a new endpoint, storage, rate limits, an export |
| C. Third-party form | Embed a hosted form | Depends on the vendor; adds a third party and probably cookies | Small, but conflicts with the cookieless promise on `/data#privacy` |

**Recommendation: B**, because the people we most want to hear from won't open a GitHub issue. Fall back to **A** until the Worker's URL and Preview builds are sorted. Either way, the spec has to cover abuse (rate limits, spam), retention (delete raw answers after 12 months) and how answers get read (a weekly summary on `/status` or in an issue).

## What we'll do with the answers

- Question 1 tests the personas in `PRODUCT.md`: the mix of "deciding" answers shows who actually visits.
- Question 2, per page, is a quality signal for the choosers; a page under 50% "Yes" over 30 answers gets a review issue.
- Question 3 feeds the interview themes and the correction queue.

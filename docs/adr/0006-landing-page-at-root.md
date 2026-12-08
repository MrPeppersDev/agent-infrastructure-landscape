---
status: accepted
date: 2026-12-08
deciders: Claude (agent), under the maintainer's instruction of 2026-12-08 to make the site useful to a broad audience. The maintainer can reverse it.
---

# 0006. The site root is a landing page; the full table moves to `/catalog`

## Context and problem

Until 2026-12-08 the site root was the full catalog table: 1,006 rows, a filter rail and three shortcut tiles (checked on the live site that day). A first-time visitor has to work out what the site is from a table header. The decision tools, usage evidence and cost tools are one menu away and not described. The personas in [`PRODUCT.md`](../product/PRODUCT.md) arrive with a task ("which vector store", "is my stack healthy"), not with a wish to read a table.

## Decision drivers

- A visitor should learn what the site does, and reach the right tool, on the first screen.
- Existing links must keep working. Many pages and outside links use `/?q=…`, `/?product=…` and `/?id=…`.
- The table stays one click away for people who want it.
- Cheap to reverse.

## Considered options

1. Keep the table at the root and enlarge the shortcut tiles.
2. A landing page at the root; the table moves to `/catalog`; old query links redirect.
3. A landing page at a new path (for example `/start`) with the root unchanged.

## Decision

Chosen option: **2**, because it is the only one that changes what a new visitor sees first. Option 1 leaves a table as the first impression. Option 3 helps nobody who arrives at the root, which is where the README, the Action and search results point.

Compatibility: a request to `/` with a query string or a `#` fragment is sent to `/catalog` with the same query and fragment, on the client (the site is static). Internal links that meant "the table" now point at `/catalog`.

## Consequences

- Good: the root page weighs far less, because it no longer ships the full record set.
- Good: one place to say what the catalog is, how it is sourced and how to use it from tools.
- Bad: one more click to the table for returning users. The brand link goes to the landing page; "Catalog" is in the menu and on the landing page.
- Bad: search engines must re-learn the table's URL. `/catalog` declares itself canonical; the redirect is client-side only.
- Reversal cost: low. Move two route files back and revert the link rewrite.

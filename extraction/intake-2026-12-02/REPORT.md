# Intake: Mnemoverse (#444), 2026-12-02

The record was researched by the intake bot on 2026-11-14 (branch `intake/444-mnemoverse`) and carried onto current `main`. The bot left MCP support, deployment and pricing as "searched not found". The submitter (OlyaTi) then posted sources for them. Each was checked on Mnemoverse's own pages on 2026-12-02 before it was applied.

Applied with `scripts/apply_reverify.py --date 2026-12-02` (`mnemoverse-submitter-sources.json`, `mnemoverse-taxonomy.json`).

| Cell | Value | Source |
|---|---|---|
| mcp-support | Hosted remote MCP server at mcp.mnemoverse.com/mcp (OAuth or API key) and a local stdio server (npm `@mnemoverse/mcp-memory-server`) | mnemoverse.com/docs/api/remote-mcp-server, /docs/api/mcp-server |
| protocol-support | mcp-server | same |
| deployment | Both: hosted by default; self-hosting by agreement on Enterprise | mnemoverse.com/docs/api/pricing |
| pricing | Free $0 (1,000 queries a day); Pro $29/mo; Team $149/mo; Enterprise custom | same (undated page) |
| license | MIT for the MCP server and the Python SDK; the memory engine is proprietary | github.com/mnemoverse/mcp-memory-server, /mnemoverse-sdk-python |
| sdk-languages | python, rest | github.com/mnemoverse/mnemoverse-sdk-python |

Memory taxonomy, from the API reference (mnemoverse.com/docs/api/reference), security page and export page:

| Axis | Value | Basis |
|---|---|---|
| storage | relational (primary), graph | "PostgreSQL 18 with pgvector"; a "concept-association graph" |
| retrieval | hybrid-rerank (primary), similarity, graph-traversal | "semantic search plus expansion through learned concept associations"; feedback valence re-ranks results |
| persistence | long-term | "Hosted long-term memory for AI agents" |
| update | append-only (primary), agent-controlled | Writes go through a novelty gate; superseded atoms are kept, not deleted; agents write through `memory_write` |
| unit | fact (primary), profile, episode | "decisions, preferences, lessons"; atom types include `episode` |
| governance | inspectable (primary), user-controllable | Read and export everything; delete through the REST API; no in-place edit; EU data region; "We do not train on your data" |
| conflict | append | Both versions are kept; a write can supersede atoms, which stay fetchable; replaced revisions show in search unless the organisation hides them |

**Disagreement kept visible:** the docs index says "Not vector search", but the API reference says "semantic search", and the database is PostgreSQL with pgvector. Storage is recorded as relational, not vector, and retrieval as hybrid.

# Intake: Alter Ego (#479) and Enterprise Ego (#480), 2026-12-02

Both are by Cafe Boon (the Alter Ego trust page says it is "run by one person at Cafe Boon (KvK 92541003)"). The intake bot researched them on 2026-12-02 after the `intake` label re-triggered it. Their memory taxonomy and the cells below were then checked on each product's own pages (4 pages each, 2026-12-02) and applied with `apply_reverify.py` (`cafeboon-results.json`).

| | Alter Ego | Enterprise Ego |
|---|---|---|
| URL | alterego.cafeboon.com (the submitted cloudalterego.cafeboon.com redirects there; id kept) | enterpriseego.cafeboon.com |
| MCP | alterego.cafeboon.com/mcp, OAuth 2.1 + PKCE; in the official MCP Registry | enterpriseego.cafeboon.com/mcp; users need an assigned role |
| Pricing | Free during the beta | Starter €49/mo (≤50 AI accounts), Business €199/mo (≤250), Enterprise on request, €250 setup, 2 months free, excl. VAT |
| Storage | file: Markdown in the user's own cloud | file: folder structure in the company's own storage |
| Retrieval | injection at chat start | agentic: index file first, then folders and tools |
| Persistence | cross-session | cross-session |
| Update | agent-controlled | hybrid: admin-API collection plus AI-written journal and summaries |
| Unit | file, profile, episode, procedure | episode, profile, summary, skill |
| Governance | editable, user-controllable, auditable (commits on GitHub / Azure DevOps) | user-controllable (per-folder admin access), editable |
| Conflict | **not stated** (recorded as n/a with that reason) | **not stated** |

Neither site says how contradictory memories are handled, so the conflict axis says so instead of guessing.

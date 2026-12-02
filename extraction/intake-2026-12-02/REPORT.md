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

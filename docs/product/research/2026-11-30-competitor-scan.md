# Competitor scan, 2026-11-30

Method: four web searches (standard and extended) plus reading each project's README or page with a fetch agent. Star counts and commit counts are as displayed on 2026-11-30. No repository showed a creation date in what was fetched. This is a scan, not an exhaustive survey.

## CI checks for AI dependencies

| Project | What it checks | Surfaces | Data and freshness | Traction |
|---|---|---|---|---|
| [AI Sec Watch tools](https://github.com/jackluucoding/aisecwatch-tools) | Known vulnerabilities in pinned AI packages (via OSV), "LLM exposure", host authority (shell, files, browser, MCP) | Action (`@v0`), CLI (`npx aisecwatch-stack-check`), hosted MCP; CycloneDX 1.6 AI-BOM output | OSV plus its own exposure registry; no refresh cadence stated | 0 stars, 1 commit; FSL-1.1-MIT |
| [AgenticPress check](https://github.com/agenticpress-org/agenticpress-check) | Deprecated AI model ids, end-of-life runtimes, sunset dependencies (Docker images, Node, Python, Go, workflow pins) | Action (on the Marketplace as "agenticpress-breakage-check"), CLI, hosted MCP (9 tools), RSS | "Backed by primary-sourced vendor changelogs and official timelines" | 0 stars, 2 commits; MIT |
| [AI model deprecation check](https://github.com/The-Flash-Report/ai-model-deprecation-check) | Model ids in code that are shut down or retire within 90 days (OpenAI, Anthropic, Google) | Action (`@v1`), CLI (SARIF), stdio MCP | Two public JSON files from aiflashreport.com, "continuously updated" | 0 stars, 5 commits; MIT |
| [LLMIntel MCP](https://github.com/hivemindunit/llmintel-mcp) | Model retirements and suggested replacements (OpenAI, Anthropic, Azure, Bedrock, Google, Cohere) | npm MCP, hosted MCP, REST API; in the official MCP Registry | Parsed from providers' deprecation pages, verbatim source terms, human verification queue | 1 star, 3 commits; MIT |
| [mcphantom-detector](https://github.com/hahahahahahahahah6/mcphantom-detector) | Deprecated or archived MCP servers named in client configs | CLI, offline | Bundled list | Not checked |
| [MCP Deprecate](https://github.com/marketplace/actions/mcp-deprecate) | MCP protocol features deprecated by the next spec | Action, CLI, MCP | Spec | Not checked |

## AI bills of materials (security)

- [Cisco AI BOM](https://blogs.cisco.com/ai/know-your-ai-stack-introducing-ai-bom-in-cisco-ai-defense): part of Cisco AI Defense plus an open-source tool; inventories models, agents, MCP tools and frameworks.
- [Mend AI-BOM](https://www.mend.io/ai-bom/): commercial; discovers models, prompts, frameworks, agents and MCPs in a codebase.
- [agent-bom](https://pypi.org/project/agent-bom/0.25.0/): Apache-2.0; inventories agents, MCP servers and AI packages, audits MCP tool descriptions, exports CycloneDX 1.6 and SPDX 3.0.

## Landscape maps and guides

- [StackOne, "120+ Agentic AI Tools Mapped in 11 Categories"](https://www.stackone.com/blog/ai-agent-tools-landscape-2026/): 135 tools, by StackOne's CEO (discloses StackOne's own entry), "updated quarterly", last stated update Q1 2026.
- [DevTools Stack Review, "The AI Agent Infrastructure Landscape in 2026"](https://www.devtoolsstackreview.com/guides/the-ai-agent-infrastructure-landscape-in-2026): editorial guide published 2026-09-02, a layer map "not a ranking of winners", unlinked third-party statistics.
- [Atlan, "Agent Context Layer Tools"](https://atlan.com/know/ai-agent/agent-context-layer-tools/) and many "AI agent stack 2026" posts, most by vendors.
- [aiagentrank.io's stack article](https://aiagentrank.io/blog/ai-agent-stack-2026) could not be read (HTTP 526).

## User needs

No independent developer survey on how teams choose an agent stack was found. Vendor reports name memory staleness, framework fragmentation and evaluation as open problems ([Mem0, "State of AI Agent Memory 2026"](https://mem0.ai/blog/state-of-ai-agent-memory-2026)); these are commercially motivated.

## Takeaways

1. The "check your AI stack in CI" space is filling with small tools (0–1 stars each). None leads, and AgenticPress is already on the Marketplace.
2. All of them cover model ids, runtimes or vulnerabilities. None covers acquisitions and renames across every layer with citations.
3. Security AI-BOM vendors own the inventory and vulnerability job; our lifecycle data could feed them rather than compete.

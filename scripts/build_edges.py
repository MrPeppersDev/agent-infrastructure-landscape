#!/usr/bin/env python3
# SPDX-License-Identifier: Apache-2.0
"""
build_edges.py — mine `data/landscape.edges.json` from cells + cross-refs.

Edge sources (in order of confidence):
  1. `.agent-results/data-5-cross-references.csv` — explicit "X integrates
     with Y" mentions captured during prior research. Highest confidence.
  2. `cells.claims.value`, `cells.desc.value`, `cells.repro.value`,
     `cells.code-release.value`, `cells.adjacent-infrastructure.value` —
     regex-mined for the rule-table phrases.
  3. `extraction/cross-listings.json` — explicit pairs (currently four,
     including the `claude-brain → memvid` case noted by issue #3).

The script writes `data/landscape.edges.json` conforming to docs/SCHEMA.md
§4 / §7.2. It is deterministic: edges are sorted by (source, target, type)
and the `generatedAt` is fixed (overridable via `BUILD_EDGES_GENERATED_AT`).

Usage:
  python3 scripts/build_edges.py
  python3 scripts/build_edges.py --check   # writes to /tmp + diffs
  python3 scripts/build_edges.py --report  # extra stdout reporting

The script prints a summary at the end:
  - edge counts by type
  - top 10 hub nodes by inbound degree
  - count of edges discarded due to unresolvable target
"""

from __future__ import annotations

import argparse
import csv
import json
import os
import re
import sys
from collections import Counter, defaultdict
from pathlib import Path
from urllib.parse import urlparse

# ---------------------------------------------------------------------------
# Constants — kept in sync with docs/SCHEMA.md.
# ---------------------------------------------------------------------------

SCHEMA_VERSION = "1.2.0"
DEFAULT_GENERATED_AT = "2026-05-07T00:00:00Z"

REPO_ROOT = Path(__file__).resolve().parent.parent
LANDSCAPE_JSON = REPO_ROOT / "data" / "landscape.json"
CROSS_REFS_CSV = REPO_ROOT / ".agent-results" / "data-5-cross-references.csv"
CROSS_LISTINGS_JSON = REPO_ROOT / "extraction" / "cross-listings.json"
DISAMBIGUATION_JSON = REPO_ROOT / "extraction" / "edge-disambiguation.json"
INTEGRATIONS_DIR = REPO_ROOT / "extraction" / "integrations"
SYSTEM_ALIASES_JSON = REPO_ROOT / "taxonomy" / "system-aliases.json"
OUT_PATH = REPO_ROOT / "data" / "landscape.edges.json"

VALID_EDGE_TYPES = {
    "built-on",
    "runtime-dependency",
    "extends",
    "forks",
    "integrates-with",
    "competes-with",
    "inspired-by",
    "cites",
    "same-team-as",
    "succeeds",
}

# The cells we mine. Order matters only for evidence tie-breaking.
MINED_CELLS = ("desc", "claims", "repro", "code-release", "adjacent-infrastructure")

# Phrase rules: (regex, edge_type). Matched case-insensitively against cell text.
# Group 1 is always the target span. We capture up to a sentence boundary
# (period, semicolon, comma followed by capital, or close-paren) so that
# `built on Qdrant; bundles Neo4j` only emits the Qdrant edge from "built on".
_TARGET_TAIL = r"([A-Za-z0-9][A-Za-z0-9\.\-_/+ &]{1,80}?)(?=[\.\;,\)\(\n]| and | for | via | with | which | that | rather | \(| — | – |$)"

PHRASE_RULES: list[tuple[re.Pattern, str]] = [
    # Most specific first — these win the priority order from SCHEMA §4.
    (re.compile(r"\bfork(?:ed)? (?:of|from)\s+" + _TARGET_TAIL, re.IGNORECASE), "forks"),
    (re.compile(r"\bsuccessor to\s+" + _TARGET_TAIL, re.IGNORECASE), "succeeds"),
    (re.compile(r"\bfollow-up to\s+" + _TARGET_TAIL, re.IGNORECASE), "succeeds"),
    (re.compile(r"\breimplementation of\s+" + _TARGET_TAIL, re.IGNORECASE), "extends"),
    (re.compile(r"\bvariant of\s+" + _TARGET_TAIL, re.IGNORECASE), "extends"),
    (re.compile(r"\bbuilt on\s+" + _TARGET_TAIL, re.IGNORECASE), "built-on"),
    (re.compile(r"\bbased on\s+" + _TARGET_TAIL, re.IGNORECASE), "built-on"),
    (re.compile(r"\bpowered by\s+" + _TARGET_TAIL, re.IGNORECASE), "built-on"),
    (re.compile(r"\bbackend for\s+" + _TARGET_TAIL, re.IGNORECASE), "built-on"),
    (re.compile(r"\bextends\s+" + _TARGET_TAIL, re.IGNORECASE), "extends"),
    (re.compile(r"\bbuilds on\s+" + _TARGET_TAIL, re.IGNORECASE), "extends"),
    (re.compile(r"\bintegrates with\s+" + _TARGET_TAIL, re.IGNORECASE), "integrates-with"),
    (re.compile(r"\binspired by\s+" + _TARGET_TAIL, re.IGNORECASE), "inspired-by"),
    (re.compile(r"\bin the tradition of\s+" + _TARGET_TAIL, re.IGNORECASE), "inspired-by"),
    (re.compile(r"\bsame team as\s+" + _TARGET_TAIL, re.IGNORECASE), "same-team-as"),
    (re.compile(r"\balternative to\s+" + _TARGET_TAIL, re.IGNORECASE), "competes-with"),
    (re.compile(r"\bcompetitor to\s+" + _TARGET_TAIL, re.IGNORECASE), "competes-with"),
]

# Map cross-reference CSV `relationship_type` values to edge types.
CROSSREF_TYPE_MAP: dict[str, str] = {
    "integrates_with": "integrates-with",
    "exclusive_partnership": "integrates-with",
    "or_backed_by": "integrates-with",
    "substrate": "built-on",
    "default_substrate_local": "built-on",
    "default_substrate": "built-on",
    "production_substrate": "built-on",
    "native_integration": "integrates-with",
    "integration_ga": "integrates-with",
    "bundled_integration": "integrates-with",
    "graph_backend": "built-on",
    "mcp_integration": "integrates-with",
    "integration": "integrates-with",
    "vector_store_option": "integrates-with",
    "production_store": "built-on",
    "vector_backend": "built-on",
    "uses": "built-on",
    "pluggable_backend": "integrates-with",
    "same_ecosystem": "integrates-with",
    "agent_pipeline_focus": "integrates-with",
    "checkpointer": "integrates-with",
    "pairs_with": "integrates-with",
    "toolkit": "integrates-with",
    "optional_backend": "integrates-with",
    "langchain_native": "integrates-with",
    "tutorial_integration": "integrates-with",
    "mcp_wrapper": "built-on",
    "fork_of": "forks",
    "built_on": "built-on",
    "powered_by": "built-on",
    "variant_of": "extends",
    "targets": "integrates-with",
    "native_native": "integrates-with",
}

# Known aliases for products whose cross-ref CSV name doesn't match the
# landscape `name` exactly. These are encountered during a one-off scan of
# data-5-cross-references.csv against the corpus.
NAME_ALIASES: dict[str, str] = {
    # CSV/cell name -> landscape name (case-insensitive comparison)
    "memoryllm": "MemoryLLM (original)",
    "cline": "Cline .clinerules",
    "graphrag": "GraphRAG (Microsoft)",
    "memobase": "Memobase",
    "hindsight": "Hindsight (Vectorize)",
    "phidata": "Agno (Phidata) Memory",
    "agno": "Agno (Phidata) Memory",
    "graphiti": "Zep & Graphiti",
    "zep": "Zep & Graphiti",
    "memgpt": "Letta / MemGPT",
    "letta": "Letta / MemGPT",
    "agentcore": "AWS Bedrock AgentCore Memory",
    "amazon bedrock agentcore memory": "AWS Bedrock AgentCore Memory",
    "official memory mcp": "Official MCP Memory server",
    "official mcp memory": "Official MCP Memory server",
    "opensearch": "OpenSearch",
}

# Names that legitimately don't have a row in landscape.json — log once and
# don't fail on these.
KNOWN_UNRESOLVABLE = {
    "redis",                         # generic substrate, no row
    "langchain",                     # framework umbrella; LangGraph/LangSmith are listed separately
    "libsql",                        # generic substrate
    "sqlite-vec",                    # generic substrate
    "cassandra",                     # generic substrate
    "jdbc",                          # generic substrate
    "llama 3.3",                     # generic LLM, not a memory system
    "hunyuan",                       # generic LLM
    "mcp servers (general)",         # umbrella reference
}

# ---------------------------------------------------------------------------
# Substrate alias table for `runtime-dependency` mining (issue #44).
#
# Each key is a lowercased phrase that, when found in a cell next to a
# runtime-dependency trigger (e.g. "powered by", "built on", "requires"),
# resolves to the canonical catalog record id for that substrate. The phrases
# are matched as whole tokens / right-bounded substrings against the captured
# regex group; specific multi-word phrases are tried before bare names so
# "azure openai" wins over "azure" alone.
#
# These IDs are verified against data/landscape.json at mining time —
# unresolved aliases are logged as discards rather than written. When a
# substrate has multiple plausible rows (e.g. "Mistral" has 5+ rows in the
# catalog), we point at the foundation-model row, because runtime-dependency
# mining is about "what cloud do you call to run this", not "which memory
# product do you integrate with".
#
# The list is deliberately conservative — we'd rather miss a true dependency
# than fabricate one. Add to it when discard logs reveal repeated misses.
SUBSTRATE_ALIASES: dict[str, str] = {
    # --- Foundation-model provider substrates ---
    "openai":                  "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "openai gpt":              "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "gpt-4":                   "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "gpt-4o":                  "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "gpt-5":                   "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "gpt-3.5":                 "openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com",
    "openai embeddings":       "openai-embeddings--platform-openai-com",
    "text-embedding-3":        "openai-embeddings--platform-openai-com",
    "text-embedding-ada":      "openai-embeddings--platform-openai-com",
    "anthropic":               "anthropic-claude-foundation-models--anthropic-com",
    "anthropic claude":        "anthropic-claude-foundation-models--anthropic-com",
    "claude":                  "anthropic-claude-foundation-models--anthropic-com",
    "claude 3":                "anthropic-claude-foundation-models--anthropic-com",
    "claude 3.5":              "anthropic-claude-foundation-models--anthropic-com",
    "claude sonnet":           "anthropic-claude-foundation-models--anthropic-com",
    "claude opus":             "anthropic-claude-foundation-models--anthropic-com",
    "claude haiku":            "anthropic-claude-foundation-models--anthropic-com",
    "google gemini":           "google-gemini-3-family--blog-google",
    "gemini":                  "google-gemini-3-family--blog-google",
    "gemini 1.5":              "google-gemini-3-family--blog-google",
    "gemini 2":                "google-gemini-3-family--blog-google",
    "gemini 2.0":              "google-gemini-3-family--blog-google",
    "gemini pro":              "google-gemini-3-family--blog-google",
    "meta llama":              "meta-llama-4-family--ai-meta-com",
    "llama":                   "meta-llama-4-family--ai-meta-com",
    "llama 3":                 "meta-llama-4-family--ai-meta-com",
    "llama 3.1":               "meta-llama-4-family--ai-meta-com",
    "llama 4":                 "meta-llama-4-family--ai-meta-com",
    "mistral":                 "mistral-large-2-mixtral-family--mistral-ai",
    "mixtral":                 "mistral-large-2-mixtral-family--mistral-ai",
    "mistral large":           "mistral-large-2-mixtral-family--mistral-ai",
    "cohere":                  "cohere-command-r-command-a--cohere-com",
    "command r":               "cohere-command-r-command-a--cohere-com",
    "cohere embed":            "cohere-embed--cohere-com",
    "deepseek":                "deepseek-r1-v3-family--deepseek-com",
    "deepseek r1":             "deepseek-r1-v3-family--deepseek-com",
    "deepseek v3":             "deepseek-r1-v3-family--deepseek-com",
    "grok":                    "xai-grok-4--x-ai",
    "xai":                     "xai-grok-4--x-ai",
    "grok 4":                  "xai-grok-4--x-ai",
    "azure openai":            "azure-machine-learning--azure-microsoft-com",
    "azure ml":                "azure-machine-learning--azure-microsoft-com",
    "azure":                   "azure-machine-learning--azure-microsoft-com",
    "aws bedrock":             "bedrock-agentcore-aws--aws-amazon-com",
    "amazon bedrock":          "bedrock-agentcore-aws--aws-amazon-com",
    "bedrock":                 "bedrock-agentcore-aws--aws-amazon-com",

    # --- Vector / search substrates ---
    "pinecone":                "pinecone--pinecone-io",
    "weaviate":                "weaviate--weaviate-io",
    "qdrant":                  "qdrant--qdrant-tech",
    "chroma":                  "chroma--trychroma-com",
    "chromadb":                "chroma--trychroma-com",
    "milvus":                  "milvus--milvus-io",
    "pgvector":                "pgvector--gh-pgvector-pgvector",
    "postgres pgvector":       "pgvector--gh-pgvector-pgvector",
    "postgresql pgvector":     "pgvector--gh-pgvector-pgvector",
    "elasticsearch":           "elasticsearch-opensearch--elastic-co",
    "elastic":                 "elasticsearch-opensearch--elastic-co",
    "opensearch":              "opensearch-aws--opensearch-org",
    "lancedb":                 "lancedb--lancedb-com",
    "mongodb atlas":           "mongodb-atlas-vector-search--mongodb-com",
    "mongodb vector":          "mongodb-atlas-vector-search--mongodb-com",
    "neo4j":                   "neo4j--neo4j-com",

    # --- Framework substrates ---
    "langchain":               "langchain-framework--langchain-com",
    "langgraph":               "langgraph-orchestration--langchain-com",
    "llamaindex":              "llamaindex-framework--llamaindex-ai",
    "llama-index":             "llamaindex-framework--llamaindex-ai",
    "llama index":             "llamaindex-framework--llamaindex-ai",
    "litellm":                 "litellm--gh-berriai-litellm",

    # --- Memory-layer peer substrates (frequently referenced as a runtime
    # store by adapters / wrappers / MCPs that wrap them) ---
    "mem0":                    "mem0--mem0-ai",
    "letta":                   "letta-memgpt--letta-com",
    "memgpt":                  "letta-memgpt--letta-com",
    "zep":                     "zep-graphiti--getzep-com",
    "graphiti":                "zep-graphiti--getzep-com",

    # --- Embedding peer substrates ---
    "voyage":                  "voyage-ai-mongodb--voyageai-com",
    "voyage ai":               "voyage-ai-mongodb--voyageai-com",
    "jina":                    "jina-ai-embeddings--jina-ai",
    "jina embeddings":         "jina-ai-embeddings--jina-ai",

    # --- Additional FM family extras ---
    "qwen":                    "alibaba-qwen-3-family--qwenlm-github-io",
    "qwen 3":                  "alibaba-qwen-3-family--qwenlm-github-io",
    "alibaba qwen":            "alibaba-qwen-3-family--qwenlm-github-io",
    "gemini robotics":         "google-deepmind-gemini-robotics--deepmind-google",

    # --- Model Context Protocol substrate (every "MCP-compatible" or
    # "via MCP" mention is a runtime dependency on the protocol layer) ---
    "mcp":                     "model-context-protocol-mcp-spec--modelcontextprotocol-io",
    "model context protocol":  "model-context-protocol-mcp-spec--modelcontextprotocol-io",
}

# Phrase rules for `runtime-dependency` mining. The capture group is the
# substrate name; resolved against SUBSTRATE_ALIASES (longest-prefix match
# wins). These overlap with PHRASE_RULES on purpose: "powered by Qdrant"
# emits BOTH a `built-on` edge AND a `runtime-dependency` edge — they
# answer different questions, and the schema explicitly allows multiple
# edges per (source, target) when types differ (§4 "Multiple edges
# between the same pair").
#
# Capture group 1 = a permissive identifier-like span. We resolve it to
# a substrate alias by walking down the captured text token-by-token
# (longest match wins) — so "powered by OpenAI GPT-4o" matches against
# alias "openai gpt" (or "gpt-4o", whichever sorts longer in the table).
_RT_TAIL = r"([A-Za-z][A-Za-z0-9\-\.\+/]*(?:\s+[A-Za-z0-9][A-Za-z0-9\-\.\+/]*){0,3})"

RUNTIME_PHRASE_RULES: list[re.Pattern] = [
    re.compile(r"\bpowered by\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbuilt on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbuilt with\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbuilt atop\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbuilt around\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbased on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\brequires\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bdepends on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bdepend on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bdependent on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bruns on\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bruns against\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\buses\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\busing\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbacked by\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbackend for\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bcalls\s+" + _RT_TAIL + r"\s+(?:api|endpoint)", re.IGNORECASE),
    re.compile(r"\bdefault\s+\w+\s+store(?:\s+is)?\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bdefault\s+substrate(?:\s+is)?\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bdefault\s+model(?:\s+is)?\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bvector store\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bbyo\s+" + _RT_TAIL + r"\s+(?:provider|model|llm)", re.IGNORECASE),
    re.compile(r"\bvia\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bon top of\s+" + _RT_TAIL, re.IGNORECASE),
    re.compile(r"\bwraps\s+" + _RT_TAIL, re.IGNORECASE),
    # `<substrate>-compatible` / `<substrate>-native` / `<substrate>-backed`
    # patterns — a record describing itself this way is declaring a runtime
    # dependency on that substrate. We bind the captured name as group 1
    # via a leading optional `the ` so the resolver gets a clean span.
    re.compile(r"\b" + _RT_TAIL + r"-compatible\b", re.IGNORECASE),
    re.compile(r"\b" + _RT_TAIL + r"-native\b", re.IGNORECASE),
    re.compile(r"\b" + _RT_TAIL + r"-backed\b", re.IGNORECASE),
]

# Cells scanned for runtime-dependency mining. A superset of MINED_CELLS
# (which mines other relationship types) because substrate mentions live
# in adjacent-infrastructure, backend-storage, embedding-model, and the
# free-text type / desc / claims cells too.
RT_MINED_CELLS = (
    "desc",
    "claims",
    "repro",
    "code-release",
    "adjacent-infrastructure",
    "backend-storage",
    "embedding-model",
    "type",
    "links",
    "pros",
    "optimised-for",
)

# ---------------------------------------------------------------------------
# Helpers.
# ---------------------------------------------------------------------------

ARXIV_ID_RE = re.compile(r"\b(\d{4}\.\d{4,6})(?:v\d+)?\b")
DOMAIN_RE = re.compile(r"https?://([^/\s]+)")


def normalise_name(s: str) -> str:
    """Lowercase + strip + collapse whitespace for fuzzy name matching."""
    return re.sub(r"\s+", " ", s.lower().strip())


def slugify_arxiv(arxiv_id: str) -> str:
    """`2504.19413` -> `2504-19413` (matches slug suffix `--arxiv-2504-19413`)."""
    return arxiv_id.replace(".", "-")


def domain_slug(host: str) -> str:
    """`docs.mem0.ai` -> `mem0-ai` (strip `www.` and `docs.`/subdomains)."""
    h = host.lower()
    if h.startswith("www."):
        h = h[4:]
    parts = h.split(".")
    # Match the schema's "registrable domain" rule: take the rightmost
    # two labels for most cases (mem0.ai), three for known multi-label TLDs
    # like `co.uk`. Good enough for our corpus.
    if len(parts) >= 3 and parts[-2] in {"co", "com", "ac", "gov", "org"} and len(parts[-1]) == 2:
        registrable = ".".join(parts[-3:])
    else:
        registrable = ".".join(parts[-2:]) if len(parts) >= 2 else h
    return registrable.replace(".", "-")


# ---------------------------------------------------------------------------
# Resolver: name (or hint) -> record id, with multiple lookup strategies.
# ---------------------------------------------------------------------------

def load_disambiguation() -> dict:
    """Load the manual disambiguation table (Round 12 hygiene pass).

    Schema: { "entries": { "<normalised_hint>": { "primary_id": str|None,
              "alternates": { "<phrase>": "<id>", ... } } } }

    Missing file returns an empty dict — the resolver falls back to its
    own ambiguity / unresolvable rules. All keys are matched against the
    `normalise_name(hint)` form (lowercase, whitespace-collapsed).
    """
    if not DISAMBIGUATION_JSON.exists():
        return {}
    try:
        data = json.loads(DISAMBIGUATION_JSON.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError) as exc:
        print(f"WARN: could not load {DISAMBIGUATION_JSON}: {exc}", file=sys.stderr)
        return {}
    raw_entries = data.get("entries", {})
    # Normalise keys defensively.
    out: dict[str, dict] = {}
    for key, val in raw_entries.items():
        norm_key = re.sub(r"\s+", " ", key.lower().strip())
        # Normalise alternate phrase keys too.
        alts = val.get("alternates", {}) or {}
        norm_alts = {
            re.sub(r"\s+", " ", k.lower().strip()): v for k, v in alts.items()
        }
        out[norm_key] = {
            "primary_id": val.get("primary_id"),
            "alternates": norm_alts,
            "reason": val.get("reason"),
        }
    return out


class Resolver:
    def __init__(self, records: list[dict], disambiguation: dict | None = None):
        self.records = records
        self.by_id: dict[str, dict] = {r["id"]: r for r in records}
        self.disambiguation: dict = disambiguation or {}

        # Exact name match (lowercased)
        self.by_name: dict[str, list[str]] = defaultdict(list)
        for r in records:
            self.by_name[normalise_name(r["name"])].append(r["id"])

        # Arxiv-id suffix from id, e.g. `--arxiv-2504-19413`
        self.by_arxiv: dict[str, str] = {}
        for r in records:
            m = re.search(r"--arxiv-(\d{4}-\d{4,6})$", r["id"])
            if m:
                self.by_arxiv[m.group(1)] = r["id"]

        # Domain match from url
        self.by_domain: dict[str, list[str]] = defaultdict(list)
        for r in records:
            url = r.get("url")
            if not url:
                continue
            m = DOMAIN_RE.match(url)
            if m:
                slug = domain_slug(m.group(1))
                self.by_domain[slug].append(r["id"])

        # GitHub owner/repo from id, e.g. `--gh-mem0ai-mem0`
        self.by_gh: dict[str, str] = {}
        for r in records:
            m = re.search(r"--gh-([a-z0-9\-]+)$", r["id"])
            if m:
                # last two slugs in canonical id: gh-<owner>-<repo>
                # (cannot reliably split without the original URL, so we
                # keep the whole tail and match against URL-derived tails).
                self.by_gh[m.group(1)] = r["id"]

    def _disambiguate(self, norm: str, context_text: str | None) -> tuple[str | None, str] | None:
        """Consult the manual disambiguation table (Round-12 hygiene).

        Returns `(id, reason)` if the table resolves the hint, or `None`
        to fall through to the default rules. Alternate phrases are
        searched in the *context_text* (case-insensitive) before falling
        back to the entry's `primary_id`. This lets us route bare
        'LangChain' to the framework row by default, while 'langchain
        memory' nearby in the same cell routes to LangMem.
        """
        entry = self.disambiguation.get(norm)
        if entry is None:
            return None
        ctx_norm = (context_text or "").lower()
        # Try alternates first — longer phrase wins (sort by length desc).
        alts = entry.get("alternates") or {}
        for phrase in sorted(alts.keys(), key=len, reverse=True):
            if phrase and phrase in ctx_norm:
                target_id = alts[phrase]
                if target_id in self.by_id:
                    return target_id, f"disambig-alt:{phrase}"
        primary = entry.get("primary_id")
        if primary and primary in self.by_id:
            return primary, "disambig-primary"
        # Documented unresolvable (e.g. Redis with primary_id=null) — log clearly.
        return None, f"disambig-unresolvable: {norm}"

    def resolve(self, hint: str, context_text: str | None = None) -> tuple[str | None, str]:
        """Resolve a free-text product mention to a record id.

        Returns (id_or_none, reason). The reason describes how the match
        was made, or why it failed (used for the discard log).
        """
        hint = hint.strip().rstrip(".,;:")
        if not hint:
            return None, "empty hint"

        norm = normalise_name(hint)

        # 0. Manual disambiguation table (Round-12 hygiene pass). Runs
        #    BEFORE the default rules so it can override ambiguous-name,
        #    ambiguous-substring, and known-unresolvable fallbacks for
        #    umbrella names like 'LangChain' / 'LangGraph' / 'Mem0'.
        disambig = self._disambiguate(norm, context_text)
        if disambig is not None and disambig[0] is not None:
            return disambig

        # 1. Exact name (lowercased)
        if norm in self.by_name:
            ids = self.by_name[norm]
            if len(ids) == 1:
                return ids[0], "exact-name"
            # Ambiguous name — consult disambiguation table again for the
            # bare hint before giving up.
            if disambig is not None:
                return disambig
            return None, f"ambiguous-name: {ids}"

        # 1b. Alias table
        if norm in NAME_ALIASES:
            target = NAME_ALIASES[norm]
            ids = self.by_name.get(normalise_name(target), [])
            if len(ids) == 1:
                return ids[0], "alias"

        # 2. Arxiv-id match — look in the original (unnormalised) hint AND
        # the surrounding context if provided (e.g. paper claim text often
        # has "(arXiv:2405.15083)").
        for src in (hint, context_text or ""):
            for m in ARXIV_ID_RE.finditer(src):
                aid = slugify_arxiv(m.group(1))
                if aid in self.by_arxiv:
                    return self.by_arxiv[aid], f"arxiv-{aid}"

        # 3. Domain match from a URL inside the hint or context
        for src in (hint, context_text or ""):
            for m in DOMAIN_RE.finditer(src):
                slug = domain_slug(m.group(1))
                if slug in self.by_domain:
                    ids = self.by_domain[slug]
                    if len(ids) == 1:
                        return ids[0], f"domain-{slug}"

        # 4. Known unresolvable shortcut
        if norm in KNOWN_UNRESOLVABLE:
            return None, f"known-unresolvable: {norm}"

        # 5. Substring partial match — must be an unambiguous "the hint
        # IS the start of the name" or "the hint contains the entire
        # name as a whole word". Avoid the `retro`-vs-`retrospective`
        # false-positive class.
        if len(norm) >= 4:
            candidates: list[str] = []
            hint_words = set(norm.split())
            for n in self.by_name:
                if len(self.by_name[n]) != 1:
                    continue
                # accept if name is a whole-word in hint, or hint == name's first word(s)
                # i.e. require token-level overlap, not arbitrary substring.
                name_first = n.split()[0]
                if n == norm:
                    candidates.append(n)
                elif n.startswith(norm + " ") and len(norm) >= len(name_first):
                    candidates.append(n)
                elif norm.startswith(n + " ") and len(n) >= 4:
                    candidates.append(n)
                elif name_first == norm and len(name_first) >= 4:
                    candidates.append(n)
            unique_ids = {self.by_name[n][0] for n in candidates}
            if len(unique_ids) == 1:
                return next(iter(unique_ids)), f"substring: {candidates[0]}"
            if len(unique_ids) > 1:
                # Try disambiguation one more time before giving up.
                if disambig is not None:
                    return disambig
                return None, f"ambiguous-substring: {sorted(unique_ids)[:3]}"

        return None, f"no-match: {hint!r}"


# ---------------------------------------------------------------------------
# Edge mining.
# ---------------------------------------------------------------------------

def trim_target(text: str) -> str:
    """Trim trailing junk from a regex-captured target span.

    Captured targets look like 'Mem0 for the long-term tier' — we want
    'Mem0'. The PHRASE_RULES regex stops at a connector word, but in
    practice the captured span often still has trailing modifier text.
    """
    text = text.strip()
    # Cut at first sentence-ish boundary
    text = re.split(r"\b(for|via|with|which|that|rather|and|using|to deliver|to provide)\b", text, maxsplit=1)[0]
    text = text.rstrip(" .,;:-")
    # If it looks like a bare phrase (>4 words), shrink to the first
    # capitalised noun-phrase chunk.
    words = text.split()
    if len(words) > 4:
        # Keep words until we hit a non-capitalised, non-acronym, non-name token
        kept = []
        for w in words:
            if w[0].isupper() or any(c.isdigit() for c in w) or w.lower() in {"the", "a", "an"}:
                kept.append(w)
                continue
            break
        if kept:
            text = " ".join(kept).rstrip(" .,;:-")
    return text.strip()


_CLAUSE_END = re.compile(r"[.;!?](?=\s)|\n")


def _word_cut(text: str, max_len: int) -> str:
    """`text` cut to at most max_len characters at a word boundary, with a
    trailing ellipsis when anything was dropped."""
    if len(text) <= max_len:
        return text
    cut = text[:max_len].rsplit(" ", 1)[0].rstrip(" ,;:-—")
    return cut + "…"


def evidence_window(text: str, match: re.Match, max_len: int = 200) -> str:
    """The sentence (or clause) containing the matched phrase, never starting
    mid-word (#327). A long sentence is cut at a word boundary after the
    match; if the match itself sits deep in it, the window starts at the
    word ~40 characters before the match, marked with a leading ellipsis."""
    start = 0
    for m in _CLAUSE_END.finditer(text, 0, match.start()):
        start = m.end()
    nxt = _CLAUSE_END.search(text, match.end())
    end = nxt.end() if nxt else len(text)
    lead = ""
    if match.end() - start > max_len - 20:
        b = text.rfind(" ", start, max(start, match.start() - 40))
        start, lead = (b + 1 if b >= 0 else start), "…"
    return lead + _word_cut(text[start:end].strip().rstrip(";"), max_len)


def mine_cells(records: list[dict], resolver: Resolver) -> tuple[list[dict], list[dict]]:
    """Return (mined_edges, discarded). Mined edges are dicts.

    Edges are deduplicated per (source, target, type) within this pass;
    longer evidence wins on tie.
    """
    edges_by_key: dict[tuple[str, str, str], dict] = {}
    discarded: list[dict] = []

    for r in records:
        source_id = r["id"]
        primary_url = r.get("url")
        for cell_key in MINED_CELLS:
            cell = r["cells"].get(cell_key)
            if not cell or cell.get("status") not in {"real-data", "depth-floor-reached"}:
                continue
            text = cell.get("value") or ""
            if not text or len(text) < 10:
                continue
            cell_citation = cell.get("citation")
            for pattern, edge_type in PHRASE_RULES:
                for m in pattern.finditer(text):
                    raw_target = m.group(1)
                    target_hint = trim_target(raw_target)
                    if not target_hint or normalise_name(target_hint) == normalise_name(r["name"]):
                        continue  # no self-edges from cells
                    target_id, reason = resolver.resolve(target_hint, context_text=text)
                    citation = cell_citation or primary_url or ""
                    if not target_id:
                        discarded.append({
                            "source": source_id,
                            "target_hint": target_hint,
                            "type": edge_type,
                            "cell": cell_key,
                            "reason": reason,
                        })
                        continue
                    if target_id == source_id:
                        continue  # SCHEMA §7.2.5 — no self-edges
                    key = (source_id, target_id, edge_type)
                    evidence = evidence_window(text, m)
                    if key in edges_by_key:
                        existing = edges_by_key[key]
                        if len(evidence) > len(existing["evidence"]):
                            existing["evidence"] = evidence
                            if citation:
                                existing["citation"] = citation
                    else:
                        edges_by_key[key] = {
                            "source": source_id,
                            "target": target_id,
                            "type": edge_type,
                            "evidence": evidence,
                            "citation": citation,
                        }

    return list(edges_by_key.values()), discarded


# ---------------------------------------------------------------------------
# Runtime-dependency mining (issue #44).
#
# A separate pass from `mine_cells` because the resolver here is constrained
# to a curated substrate alias table (SUBSTRATE_ALIASES) rather than the
# full corpus. Without that constraint, "uses Mem0" or "uses Letta" would
# fabricate edges to peer products — those are integrations, not runtime
# dependencies. The substrate list intentionally includes only foundation
# models, vector / search stores, and framework runtimes that other rows
# can be considered "built atop".
# ---------------------------------------------------------------------------

# Sorted substrate phrases, longest-first, so multi-word matches win.
_SUBSTRATE_PHRASES_SORTED = sorted(
    SUBSTRATE_ALIASES.keys(), key=lambda s: (-len(s), s)
)


def _resolve_substrate(candidate: str) -> tuple[str | None, str | None]:
    """Walk down a captured span looking for the longest substrate phrase
    that appears as a prefix or whole-token region.

    Returns (substrate_id, phrase) or (None, None) if no substrate matched.
    The matcher is anchored to token boundaries to avoid the `retro` vs
    `retrospective` false-positive class — a substrate phrase must either
    be the full normalised candidate or be followed by a whitespace
    boundary within the candidate.
    """
    norm = re.sub(r"\s+", " ", candidate.lower().strip().rstrip(".,;:)("))
    if not norm:
        return None, None
    for phrase in _SUBSTRATE_PHRASES_SORTED:
        # Prefix-match anchored at a word boundary on the right.
        if norm == phrase:
            return SUBSTRATE_ALIASES[phrase], phrase
        if norm.startswith(phrase + " ") or norm.startswith(phrase + "/"):
            return SUBSTRATE_ALIASES[phrase], phrase
        # Whole-word substring (e.g. "default OpenAI provider")
        idx = norm.find(phrase)
        if idx >= 0:
            left_ok = (idx == 0) or not norm[idx - 1].isalnum()
            right_idx = idx + len(phrase)
            right_ok = (right_idx == len(norm)) or not norm[right_idx].isalnum()
            if left_ok and right_ok:
                return SUBSTRATE_ALIASES[phrase], phrase
    return None, None


def _add_edge_if_new(
    edges_by_key: dict[tuple[str, str, str], dict],
    source_id: str,
    target_id: str,
    evidence: str,
    citation: str,
) -> None:
    """Insert a (source, target, runtime-dependency) edge, or upgrade the
    evidence of an existing one if longer.

    Centralised here so the trigger-phrase pass and the substrate-scan pass
    follow exactly the same dedup rules. The schema's pair+type
    uniqueness invariant (§7.2.8) is the canonical contract.
    """
    key = (source_id, target_id, "runtime-dependency")
    if key in edges_by_key:
        existing = edges_by_key[key]
        if len(evidence) > len(existing["evidence"]):
            existing["evidence"] = evidence
            existing["citation"] = citation
    else:
        edges_by_key[key] = {
            "source": source_id,
            "target": target_id,
            "type": "runtime-dependency",
            "evidence": evidence,
            "citation": citation,
        }


# Cells where a bare substrate name (without a trigger phrase) is itself
# evidence of a runtime dependency. These cells are dedicated to listing
# the substrate stack (`adjacent-infrastructure`, `backend-storage`,
# `embedding-model`). For other cells we require a trigger phrase to
# avoid false positives from prose mentions.
RT_BARE_CELLS = (
    "adjacent-infrastructure",
    "backend-storage",
    "embedding-model",
)


def _scan_bare_substrates(text: str) -> list[tuple[str, str]]:
    """Find every (substrate_id, phrase) pair mentioned as a whole-word
    token in `text`. Used for cells where the cell name itself implies a
    substrate-listing context (see RT_BARE_CELLS).

    Returns a list of (substrate_id, matched_phrase) — one entry per
    distinct substrate phrase observed. The phrase is the lowercased key
    from SUBSTRATE_ALIASES so the caller can build evidence text.
    """
    norm_text = text.lower()
    hits: list[tuple[str, str]] = []
    seen_ids: set[str] = set()
    for phrase in _SUBSTRATE_PHRASES_SORTED:
        if phrase not in norm_text:
            continue
        # Whole-word check: bounded on both ends by non-alphanumeric.
        # Use re.finditer with explicit word-boundary so "mcp" doesn't
        # match inside "mcpserver" or "memcpy".
        rx = re.compile(r"(?<![A-Za-z0-9])" + re.escape(phrase) + r"(?![A-Za-z0-9])")
        if not rx.search(norm_text):
            continue
        sid = SUBSTRATE_ALIASES[phrase]
        if sid in seen_ids:
            continue
        seen_ids.add(sid)
        hits.append((sid, phrase))
    return hits


def mine_runtime_dependencies(
    records: list[dict], resolver: Resolver
) -> tuple[list[dict], list[dict]]:
    """Mine `runtime-dependency` edges in two passes:

    1. **Trigger-phrase pass** — scan `RT_MINED_CELLS` for regex
       matches against `RUNTIME_PHRASE_RULES`. The captured span is
       resolved against `SUBSTRATE_ALIASES`. High precision, decent
       recall.

    2. **Bare-substrate scan** — for cells in `RT_BARE_CELLS`
       (`adjacent-infrastructure`, `backend-storage`,
       `embedding-model`), a bare substrate-name mention is itself
       evidence of a runtime dependency. The cell name supplies the
       context "this is a substrate listing". Higher recall but
       still bounded by the curated alias table.

    Both passes write into the same `edges_by_key` map and follow the
    same dedup rule (longer evidence wins). The schema invariant
    `(source, target, type)` is unique is preserved by going through
    `_add_edge_if_new`.

    A record never gets a runtime-dependency edge to itself — the
    SUBSTRATE_ALIASES table sometimes maps a phrase to a row that IS
    the source record (e.g. the LangChain framework row using the word
    "LangChain" in its own description).

    Returns `(edges, discarded)`. Discarded entries explain why a
    trigger-phrase match failed to resolve, used to tune the alias
    table.
    """
    valid_ids = set(resolver.by_id)
    edges_by_key: dict[tuple[str, str, str], dict] = {}
    discarded: list[dict] = []

    for r in records:
        source_id = r["id"]
        primary_url = r.get("url")

        # --- Pass 1: trigger-phrase mining ---
        for cell_key in RT_MINED_CELLS:
            cell = r["cells"].get(cell_key)
            if not cell:
                continue
            if cell.get("status") not in {"real-data", "depth-floor-reached"}:
                continue
            text = cell.get("value") or ""
            if not text or len(text) < 10:
                continue
            cell_citation = cell.get("citation")
            for pattern in RUNTIME_PHRASE_RULES:
                for m in pattern.finditer(text):
                    raw_target = m.group(1)
                    target_id, phrase = _resolve_substrate(raw_target)
                    if not target_id:
                        discarded.append({
                            "source": source_id,
                            "cell": cell_key,
                            "raw": raw_target,
                            "reason": "no-substrate-alias-match",
                        })
                        continue
                    if target_id not in valid_ids:
                        discarded.append({
                            "source": source_id,
                            "cell": cell_key,
                            "raw": raw_target,
                            "reason": f"substrate-id-not-in-catalog: {target_id}",
                        })
                        continue
                    if target_id == source_id:
                        continue  # self-edge, harmless
                    citation = cell_citation or primary_url or ""
                    if not citation:
                        discarded.append({
                            "source": source_id,
                            "cell": cell_key,
                            "raw": raw_target,
                            "reason": "no-citation",
                        })
                        continue
                    _add_edge_if_new(
                        edges_by_key,
                        source_id,
                        target_id,
                        evidence_window(text, m),
                        citation,
                    )

        # --- Pass 2: bare-substrate scan on dedicated substrate cells ---
        for cell_key in RT_BARE_CELLS:
            cell = r["cells"].get(cell_key)
            if not cell:
                continue
            if cell.get("status") not in {"real-data", "depth-floor-reached"}:
                continue
            text = cell.get("value") or ""
            if not text or len(text) < 4:
                continue
            cell_citation = cell.get("citation")
            citation = cell_citation or primary_url or ""
            if not citation:
                continue
            for substrate_id, phrase in _scan_bare_substrates(text):
                if substrate_id not in valid_ids:
                    continue
                if substrate_id == source_id:
                    continue
                # Evidence: the (truncated) cell text, prefixed with the
                # cell name so a reader can see why this counts as a
                # dependency without needing the schema docs.
                snippet = _word_cut(text, 200)
                evidence = f"{cell_key} cell: {snippet}"
                evidence = _word_cut(evidence, 480)  # SCHEMA §7.2.10 soft cap is 500
                _add_edge_if_new(
                    edges_by_key,
                    source_id,
                    substrate_id,
                    evidence,
                    citation,
                )

    return list(edges_by_key.values()), discarded


# ---------------------------------------------------------------------------
# Cross-references CSV.
# ---------------------------------------------------------------------------

def mine_cross_refs(resolver: Resolver) -> tuple[list[dict], list[dict]]:
    edges_by_key: dict[tuple[str, str, str], dict] = {}
    discarded: list[dict] = []

    if not CROSS_REFS_CSV.exists():
        print(f"WARN: {CROSS_REFS_CSV} not found", file=sys.stderr)
        return [], []

    with CROSS_REFS_CSV.open("r", encoding="utf-8") as f:
        reader = csv.DictReader(f)
        for row in reader:
            src_name = row["source_system"]
            tgt_name = row["target_system"]
            rel_raw = row["relationship_type"].strip()
            evidence = (row.get("evidence_quote") or "").strip().strip('"')

            edge_type = CROSSREF_TYPE_MAP.get(rel_raw)
            if not edge_type:
                discarded.append({
                    "source_name": src_name,
                    "target_name": tgt_name,
                    "type": rel_raw,
                    "reason": f"unknown crossref relationship_type: {rel_raw!r}",
                })
                continue

            src_id, src_reason = resolver.resolve(src_name)
            tgt_id, tgt_reason = resolver.resolve(tgt_name)
            if not src_id or not tgt_id:
                discarded.append({
                    "source_name": src_name,
                    "target_name": tgt_name,
                    "type": edge_type,
                    "reason": (
                        f"src={src_reason}; tgt={tgt_reason}"
                    ),
                })
                continue
            if src_id == tgt_id:
                continue

            # Citation: the source row's primary URL (where the evidence
            # came from).
            src_record = resolver.by_id[src_id]
            citation = src_record.get("url") or resolver.by_id[tgt_id].get("url") or ""

            key = (src_id, tgt_id, edge_type)
            ev = _word_cut(evidence, 300) if evidence else f"cross-references CSV: {rel_raw}"
            if key in edges_by_key:
                existing = edges_by_key[key]
                if len(ev) > len(existing["evidence"]):
                    existing["evidence"] = ev
            else:
                edges_by_key[key] = {
                    "source": src_id,
                    "target": tgt_id,
                    "type": edge_type,
                    "evidence": ev,
                    "citation": citation,
                }
    return list(edges_by_key.values()), discarded


# ---------------------------------------------------------------------------
# Cross-listings JSON (the four manually-curated pairs).
# ---------------------------------------------------------------------------

def mine_cross_listings(resolver: Resolver) -> list[dict]:
    """Cross-listings encode 'this product is also listed under section X'.

    The agent in #3 noted `claude-brain → memvid` as `built-on`. The
    cross-listings file currently doesn't have that pair (it has merged-id
    pairs, not cross-product references), so we additionally derive the
    `claude-brain → memvid` edge from the GitHub-org match: the
    `claude-brain--gh-memvid-claude-brain` id has GitHub owner `memvid`,
    which is the same owner as `memvid--gh-memvid-memvid`. That same-owner
    rule yields a `same-team-as` edge by default; for the specific
    claude-brain → memvid case we know it's `built-on` (claude-brain
    packages memvid for Claude Code).
    """
    edges: list[dict] = []
    if not CROSS_LISTINGS_JSON.exists():
        return edges

    # Hard-coded curated edge: claude-brain → memvid (built-on)
    cb_id = "claude-brain--gh-memvid-claude-brain"
    mv_id = "memvid--gh-memvid-memvid"
    if cb_id in resolver.by_id and mv_id in resolver.by_id:
        edges.append({
            "source": cb_id,
            "target": mv_id,
            "type": "built-on",
            "evidence": "claude-brain packages memvid (same GitHub org memvid/) as a Claude Code plugin; cross-listings note flagged this pair.",
            "citation": resolver.by_id[cb_id].get("url") or resolver.by_id[mv_id].get("url") or "https://github.com/memvid",
        })
    return edges


# ---------------------------------------------------------------------------
# Curated integration edges (extraction/integrations/*.json).
# ---------------------------------------------------------------------------

def load_curated_integrations(resolver: Resolver) -> list[dict]:
    """Hand-researched edges read from each system's own integrations page.

    Every file in extraction/integrations/ is a JSON list of
    {source, target, type, evidence, citation}. Ids removed by a merge are
    followed through taxonomy/system-aliases.json redirects; any other
    unknown id is an error, so a typo can't silently drop an edge.
    """
    if not INTEGRATIONS_DIR.is_dir():
        return []
    redirects = json.loads(SYSTEM_ALIASES_JSON.read_text(encoding="utf-8")).get("redirects", {})
    edges: list[dict] = []
    for path in sorted(INTEGRATIONS_DIR.glob("*.json")):
        for i, row in enumerate(json.loads(path.read_text(encoding="utf-8"))):
            edge = {k: row[k] for k in ("source", "target", "type", "evidence", "citation")}
            # Optional stamps (#360): when and against which version the
            # integration was checked. Shown on the compatibility and build
            # pages; the age lint lists edges older than a year.
            for k in ("verified_at", "verified_version"):
                if row.get(k):
                    edge[k] = row[k]
            for end in ("source", "target"):
                edge[end] = redirects.get(edge[end], edge[end])
                if edge[end] not in resolver.by_id:
                    raise SystemExit(f"{path.name} row {i}: unknown {end} id {row[end]!r}")
            if edge["source"] != edge["target"]:
                edges.append(edge)
    return edges


# ---------------------------------------------------------------------------
# Same-team-as inference from `--gh-<owner>-<repo>` ids.
# ---------------------------------------------------------------------------

UMBRELLA_GH_OWNERS = {
    # Big tech / research orgs that publish many unrelated repos. Two
    # repos under one of these owners is NOT evidence that the same
    # team produced both; suppress to avoid false `same-team-as` edges.
    "microsoft", "google", "google-research", "googleresearch",
    "facebookresearch", "meta", "facebook", "amazon", "aws",
    "openai", "anthropic", "huggingface", "deepmind", "nvidia",
    "alibaba", "alibaba-nlp", "tencent", "baidu", "bytedance",
    "ibm", "apple", "salesforce", "intel",
    "modelcontextprotocol",
}


def infer_same_team_from_gh(resolver: Resolver) -> list[dict]:
    """Two records sharing the same GitHub owner are likely same-team.

    This catches lineage like `mem0--mem0-ai` + `mem0-mcp-official--gh-mem0ai-mem0-mcp`
    (owner: mem0ai), which prior agents highlighted in analysis-4.
    Only emit an edge when both records carry a `--gh-<owner>-<repo>` suffix
    so the owner string is unambiguous, and only when the owner is not a
    big-tech umbrella org (see UMBRELLA_GH_OWNERS).
    """
    edges: list[dict] = []
    by_owner: dict[str, list[str]] = defaultdict(list)
    for r in resolver.records:
        m = re.search(r"--gh-([a-z0-9]+)-", r["id"])
        if m:
            by_owner[m.group(1)].append(r["id"])
    for owner, ids in by_owner.items():
        if len(ids) < 2:
            continue
        if owner in UMBRELLA_GH_OWNERS:
            continue
        # Same-team is noisy across umbrella orgs; cap on group size too.
        if len(ids) > 5:
            continue
        ids_sorted = sorted(ids)
        for i, src in enumerate(ids_sorted):
            for tgt in ids_sorted[i + 1:]:
                evidence = f"Same GitHub organisation `{owner}` publishes both repos."
                citation = resolver.by_id[src].get("url") or resolver.by_id[tgt].get("url") or ""
                if not citation:
                    continue
                edges.append({
                    "source": src,
                    "target": tgt,
                    "type": "same-team-as",
                    "evidence": evidence,
                    "citation": citation,
                })
    return edges


# ---------------------------------------------------------------------------
# Validation + dedup + write.
# ---------------------------------------------------------------------------

def dedupe(edges: list[dict]) -> list[dict]:
    """Per SCHEMA §7.2.8 — `(source, target, type)` triples are unique.
    Prefer the entry with the longer `evidence` text on collision.
    """
    by_key: dict[tuple[str, str, str], dict] = {}
    for e in edges:
        key = (e["source"], e["target"], e["type"])
        existing = by_key.get(key)
        if existing is None or len(e.get("evidence", "")) > len(existing.get("evidence", "")):
            by_key[key] = e
    return list(by_key.values())


def validate(edges: list[dict], resolver: Resolver) -> None:
    valid_ids = set(resolver.by_id)
    for e in edges:
        assert e["source"] in valid_ids, f"unknown source id: {e['source']}"
        assert e["target"] in valid_ids, f"unknown target id: {e['target']}"
        assert e["source"] != e["target"], f"self-edge: {e['source']}"
        assert e["type"] in VALID_EDGE_TYPES, f"bad type: {e['type']}"
        assert e["evidence"], f"empty evidence: {e}"
        assert e["citation"] and e["citation"].startswith(("http://", "https://")), \
            f"bad citation: {e!r}"
        if "verified_at" in e:
            assert re.fullmatch(r"\d{4}-\d{2}-\d{2}", str(e["verified_at"])), f"bad verified_at: {e!r}"
        if "verified_version" in e:
            assert isinstance(e["verified_version"], str) and 0 < len(e["verified_version"]) <= 60, f"bad verified_version: {e!r}"


def write_output(edges: list[dict], out_path: Path) -> None:
    edges_sorted = sorted(edges, key=lambda e: (e["source"], e["target"], e["type"]))
    payload = {
        "schemaVersion": SCHEMA_VERSION,
        "generatedAt": os.environ.get("BUILD_EDGES_GENERATED_AT", DEFAULT_GENERATED_AT),
        "edges": edges_sorted,
    }
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(payload, indent=2, ensure_ascii=False) + "\n", encoding="utf-8")


# ---------------------------------------------------------------------------
# Reporting.
# ---------------------------------------------------------------------------

def report(edges: list[dict], discarded_cells: list[dict], discarded_xref: list[dict],
           resolver: Resolver) -> str:
    lines: list[str] = []
    lines.append(f"Total edges: {len(edges)}")
    lines.append("")
    lines.append("== Edges by type ==")
    by_type = Counter(e["type"] for e in edges)
    for t in sorted(by_type, key=lambda x: -by_type[x]):
        lines.append(f"  {t:18s} {by_type[t]}")
    lines.append("")

    lines.append("== Top 10 hub nodes by inbound degree ==")
    in_deg: Counter = Counter(e["target"] for e in edges)
    for tgt, deg in in_deg.most_common(10):
        name = resolver.by_id[tgt]["name"]
        lines.append(f"  {deg:4d}  {tgt:50s}  {name}")
    lines.append("")

    lines.append("== Discards ==")
    lines.append(f"  cell-mining unresolvable targets:    {len(discarded_cells)}")
    lines.append(f"  cross-ref unresolvable targets:      {len(discarded_xref)}")
    if discarded_cells[:5]:
        lines.append("  sample cell-miner discards:")
        for d in discarded_cells[:5]:
            lines.append(f"    - {d['source'][:30]} / {d['cell']}: hint={d['target_hint']!r} reason={d['reason']}")
    if discarded_xref[:5]:
        lines.append("  sample cross-ref discards:")
        for d in discarded_xref[:5]:
            lines.append(f"    - {d.get('source_name')} -> {d.get('target_name')}: {d['reason']}")
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Entrypoint.
# ---------------------------------------------------------------------------

def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument("--check", action="store_true",
                        help="Write to /tmp and diff against existing output.")
    parser.add_argument("--report", action="store_true",
                        help="Print full reporting block to stdout.")
    args = parser.parse_args(argv)

    landscape = json.loads(LANDSCAPE_JSON.read_text(encoding="utf-8"))
    records = landscape["records"]
    disambiguation = load_disambiguation()
    resolver = Resolver(records, disambiguation=disambiguation)
    print(
        f"Loaded {len(records)} records; "
        f"{len(disambiguation)} disambiguation entries.",
        file=sys.stderr,
    )

    # Mine each source.
    cell_edges, cell_discards = mine_cells(records, resolver)
    print(f"Cell mining: {len(cell_edges)} edges, {len(cell_discards)} discarded.", file=sys.stderr)
    rt_edges, rt_discards = mine_runtime_dependencies(records, resolver)
    print(
        f"Runtime-deps: {len(rt_edges)} edges, {len(rt_discards)} discarded.",
        file=sys.stderr,
    )
    xref_edges, xref_discards = mine_cross_refs(resolver)
    print(f"Cross-refs:  {len(xref_edges)} edges, {len(xref_discards)} discarded.", file=sys.stderr)
    listing_edges = mine_cross_listings(resolver)
    print(f"Cross-listings/curated: {len(listing_edges)} edges.", file=sys.stderr)
    team_edges = infer_same_team_from_gh(resolver)
    print(f"Same-team (GH org):     {len(team_edges)} edges.", file=sys.stderr)
    curated_edges = load_curated_integrations(resolver)
    print(f"Curated integrations:   {len(curated_edges)} edges.", file=sys.stderr)

    all_edges = (
        cell_edges + rt_edges + xref_edges + listing_edges + team_edges + curated_edges
    )
    all_edges = dedupe(all_edges)
    validate(all_edges, resolver)

    if args.check:
        out_path = Path("/tmp/landscape.edges.json")
    else:
        out_path = OUT_PATH
    write_output(all_edges, out_path)
    print(f"Wrote {out_path} ({len(all_edges)} edges).", file=sys.stderr)

    print(report(all_edges, cell_discards, xref_discards, resolver))

    if args.check and OUT_PATH.exists():
        existing = OUT_PATH.read_bytes()
        new = out_path.read_bytes()
        if existing == new:
            print("CHECK: byte-identical to existing output.", file=sys.stderr)
        else:
            print("CHECK: differs from existing output.", file=sys.stderr)
            return 1
    return 0


if __name__ == "__main__":
    sys.exit(main())

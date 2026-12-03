// SPDX-License-Identifier: Apache-2.0
// Types mirror docs/SCHEMA.md. Keep in sync with that spec.

export type Status =
  | 'real-data'
  | 'not-applicable'
  | 'depth-floor-reached'
  | 'no-data'
  | 'estimate';

/**
 * Claim-tier provenance — see docs/SCHEMA.md §3a.
 *
 *   T1 — auto-verifiable (GitHub-URL citations today)
 *   T2 — source-URL required (resolvable http(s) URL)
 *   T3 — estimate / inferred (no citation requirement)
 *
 * Populated automatically by scripts/extract.py from the (citation,
 * status) pair using the conservative heuristic in §3a. Validated by
 * gate 5 of scripts/validate.py.
 */
export type ClaimTier = 'T1' | 'T2' | 'T3';

export interface Cell {
  /** Visible text with HTML stripped, whitespace normalised. */
  value: string;
  /** http(s):// URL the data was sourced from, or null. */
  citation: string | null;
  status: Status;
  /** Provenance tier — see docs/SCHEMA.md §3a. */
  tier: ClaimTier;
  /**
   * Per-cell ISO date ("YYYY-MM-DD") of the most recent verification of
   * this cell's claim. Present only on high-volatility cells (see
   * docs/SCHEMA.md §3b); other cells inherit the row-level
   * `LandscapeRecord.last_verified_at`. When present, this value
   * overrides the row-level date for this cell.
   */
  last_verified_at?: string;
}

export interface TaxonomyValue {
  /** Lowercase canonical taxonomy term. */
  value: string;
  /** True for the dominant value on this axis. Exactly one per axis. */
  primary: boolean;
  /** Short justification, null if obvious or single-value. */
  reason: string | null;
}

export interface Taxonomy {
  storage: TaxonomyValue[];
  retrieval: TaxonomyValue[];
  persistence: TaxonomyValue[];
  update: TaxonomyValue[];
  unit: TaxonomyValue[];
  governance: TaxonomyValue[];
  conflict: TaxonomyValue[];
}

export interface SectionMembership {
  /** Top-level section name (e.g. "Dedicated memory layers"). */
  section: string;
  /** Sub-group within the section, or null. Subsections start with "— ". */
  subsection: string | null;
  /** True for the canonical primary placement. Exactly one per record. */
  primary: boolean;
  /** Short justification for the placement, or null. */
  reason: string | null;
}

/** Tier 1 (battle-tested) → Tier 5 (theoretical / informal). */
export type Tier = 1 | 2 | 3 | 4 | 5;

/**
 * Decay-cause forensics (SCHEMA.md §3c, issue #56). One of eight enum
 * values explaining why a stale or abandoned row stopped shipping.
 * Empty / absent on active rows. See SCHEMA.md §3c for the full
 * enum-value semantics and evidence conventions.
 */
export type DecayCause =
  | 'acquired'
  | 'pivoted'
  | 'unfunded'
  | 'lost-benchmark-race'
  | 'superseded'
  | 'archived'
  | 'research-complete'
  | 'unknown';

/**
 * The 83 column slugs from docs/SCHEMA.md §2.5. Every record's `cells`
 * object MUST contain all of these keys (with status: "not-applicable"
 * when the column is meaningless for that record).
 *
 * Columns 61-68 (the `obs-*` family) were appended in T1-1 (issue #39)
 * to capture observability-stack integration support. See SCHEMA.md
 * §2.5.1 for semantics.
 *
 * Columns 69-75 (the `cost-*` family) were appended in T1-3 (issue #41)
 * to capture cost-control / token-economics governance features. See
 * SCHEMA.md §2.5.2 for semantics.
 *
 * Columns 76-82 (the `eval-*` family) were appended in T1-2 (issue #40)
 * to capture eval-tooling integrations — the next frontier after
 * observability (LangChain survey: 89% have obs, only 52% have evals).
 * See SCHEMA.md §2.5.3 for semantics.
 *
 * Column 83 (`commit-trajectory`) was appended in T3-prep-1 (issue #50)
 * to backfill real per-row monthly cumulative commit history from the
 * GitHub Commits API — feeds the S-curve maturity fit. See SCHEMA.md
 * §2.5.4 for semantics and the JSON-array value shape.
 *
 * Column 84 (`citation-trajectory`) was appended in T3-prep-2 (issue #51)
 * to backfill real per-row yearly cumulative inbound-citation counts for
 * academic-paper rows, bucketed offline from the S2 cache. Feeds the
 * S-curve maturity fit as the research-paper counterpart to
 * `commit-trajectory`. See SCHEMA.md §2.5.5 for semantics.
 *
 * Column 85 (`download-trajectory`) was appended in T3-prep-3 (issue #52)
 * to backfill real per-row monthly cumulative download counts for
 * library / SDK rows that publish to NPM or PyPI. Feeds the S-curve
 * maturity fit as the cleanest adoption signal we have for OSS
 * libraries — typically smooth monotonic curves with much less burst
 * noise than commit / star series. See SCHEMA.md §2.5.6 for semantics.
 */
export type ColumnSlug =
  | 'type'
  | 'desc'
  | 'claims'
  | 'modalities'
  | 'created'
  | 'latest-release'
  | 'license'
  | 'gh'
  | 'mindshare'
  | 'citations'
  | 'funding'
  | 'customers'
  | 'pricing'
  | 'compliance'
  | 'data-handling'
  | 'deployment'
  | 'hq'
  | 'founders'
  | 'volume'
  | 'perf'
  | 'repro'
  | 'code-release'
  | 'api-surface'
  | 'latency'
  | 'throughput'
  | 'backend-storage'
  | 'multi-tenancy'
  | 'encryption'
  | 'sso-rbac'
  | 'embedding-model'
  | 'consistency'
  | 'versioning'
  | 'tombstoning'
  | 'schema-evolution'
  | 'namespace'
  | 'contradiction'
  | 'forgetting'
  | 'mcp-support'
  | 'a2a-support'
  | 'otel'
  | 'webhooks'
  | 'import-export'
  | 'integration-count'
  | 'orchestration'
  | 'programmatic-control'
  | 'vendor-benchmarks'
  | 'pricing-specifics'
  | 'agent-abstraction'
  | 'memory-primitives'
  | 'llm-lock'
  | 'runtimes'
  | 'session-handling'
  | 'validated-verticals'
  | 'time-to-running'
  | 'anti-fit'
  | 'optimised-for'
  | 'adjacent-infrastructure'
  | 'pros'
  | 'cons'
  | 'links'
  | 'obs-langsmith'
  | 'obs-opentelemetry'
  | 'obs-datadog'
  | 'obs-helicone'
  | 'obs-weave'
  | 'obs-langfuse'
  | 'obs-arize'
  | 'obs-custom'
  | 'cost-token-budget'
  | 'cost-prompt-caching'
  | 'cost-semantic-caching'
  | 'cost-batching'
  | 'cost-model-routing'
  | 'cost-streaming-only'
  | 'cost-observability-cost-attribution'
  | 'eval-langsmith-evals'
  | 'eval-braintrust'
  | 'eval-weights-and-biases-agent'
  | 'eval-helicone-evals'
  | 'eval-custom-test-harness'
  | 'eval-human-loop'
  | 'eval-production-traffic-replay'
  | 'commit-trajectory'
  | 'citation-trajectory'
  | 'download-trajectory'
  // Phase 2 / Gate 1 (issue #95). See SCHEMA.md §2.5.7–9.
  | 'cost-input-usd-per-mtok'
  | 'cost-output-usd-per-mtok'
  | 'cost-tier'
  | 'cost-pricing-model'
  | 'cost-last-verified'
  | 'capability-composite-score'
  | 'capability-band'
  | 'capability-benchmark-sources'
  | 'capability-last-verified'
  | 'use-case-tags'
  | 'use-case-anti-tags'
  // v1.1.0 (issues #150 / #166). See SCHEMA.md §2.5.10.
  | 'adoption-accelerator'
  | 'architecture-deployment-locus'
  | 'licensing-bucket'
  | 'positioning-platform-vs-product'
  | 'taxonomy-three-layer-rollup'
  | 'developer-activity-opendigger'
  | 'freshness-date'
  // v1.2.0 buyer cells. See SCHEMA.md §2.5.11.
  | 'compliance-certifications'
  | 'sdk-languages'
  | 'protocol-support'
  | 'maturity';

export type Cells = Record<ColumnSlug, Cell>;

export interface LandscapeRecord {
  /** Stable slug. See SCHEMA.md §2.1. */
  id: string;
  /** Display name. */
  name: string;
  tier: Tier;
  /** http(s):// URL or null. */
  url: string | null;
  /**
   * Row-level ISO date ("YYYY-MM-DD") of the most recent verification
   * of any field on this record. Inherited by every cell that does not
   * carry its own `Cell.last_verified_at`. See docs/SCHEMA.md §3b.
   */
  last_verified_at: string;
  /**
   * Decay-cause forensics (SCHEMA.md §3c, issue #56). Absent / empty
   * for active rows. Populated for stale or abandoned rows by
   * scripts/research_decay_causes.py.
   */
  decay_cause?: DecayCause;
  /** ISO date ("YYYY-MM-DD") when the decay event occurred. Optional. */
  decay_date?: string;
  /** Evidence URL, or `"[unverifiable] <prose>"`. Optional. */
  decay_evidence?: string;
  /** Non-empty array. Exactly one element has primary: true. */
  sections: SectionMembership[];
  taxonomy: Taxonomy;
  cells: Cells;
  /**
   * Per-cell provenance dict, keyed by cell slug. Added in Phase 2 /
   * Gate 1 (issue #95). Empty until backfill (Phase 2 of #95) populates
   * legacy entries; see PHASE_2_SPEC.html §3.4.
   */
  _provenance?: Record<string, CellProvenance>;
  /**
   * Lifecycle status from data/stack-index.json. Not stored in
   * landscape.json: server loaders attach it ($lib/lifecycle) for the
   * table (#331). Absent reads as active.
   */
  lifecycle?: import('../../../mcp/src/stack-check').StackStatus;
  /** Depth within the silo being browsed (/catalogs/<silo>/browse), attached by its loader. */
  depth?: { depth: 'full' | 'standard' | 'listed'; filled: number; total: number };
}

/** See PHASE_2_SPEC.html §3.4 for the model. */
export type CellProvenance =
  | { source: 'human'; verified: boolean; author: string; edited_at: string }
  | { source: 'scrape'; verified: boolean; scraped_at: string; scrape_url: string; script?: string }
  | { source: 'llm'; verified: boolean; generated_at: string; model_id?: string }
  | { source: 'legacy'; verified: true };

export interface LandscapeFile {
  schemaVersion: string;
  generatedAt: string;
  sourceHtml: string;
  records: LandscapeRecord[];
}

export type EdgeType =
  | 'built-on'
  | 'runtime-dependency'
  | 'extends'
  | 'forks'
  | 'integrates-with'
  | 'competes-with'
  | 'inspired-by'
  | 'cites'
  | 'same-team-as'
  | 'succeeds';

export interface Edge {
  /** Record id; must exist in landscape records. */
  source: string;
  /** Record id; must exist in landscape records. */
  target: string;
  type: EdgeType;
  /** 1-2 sentence summary of the source claim that justified the edge. */
  evidence: string;
  /** http(s):// URL where evidence can be verified. */
  citation: string;
  /** When the integration was last checked on the cited page (YYYY-MM-DD, #360). */
  verified_at?: string;
  /** The version(s) the cited page names. */
  verified_version?: string;
  /** Present iff type === 'cites'. From Semantic Scholar. */
  isInfluential?: boolean;
}

export interface EdgesFile {
  schemaVersion: string;
  generatedAt: string;
  edges: Edge[];
}

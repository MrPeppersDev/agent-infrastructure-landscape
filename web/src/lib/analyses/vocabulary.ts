// SPDX-License-Identifier: Apache-2.0
// Pure helpers for the vocabulary-drift analysis (issue #26).
//
// We track when memory-vocabulary terms first appear and how their
// quarter-by-quarter "mention" frequency evolves across the catalog.
// A "mention" is *one record* containing the term anywhere in its
// desc + claims cells — see DECISIONS.md (2026-05-07 "Vocabulary
// drift counting rule") for why we count records-with-term rather
// than total occurrences.
//
// Everything in this module is pure: feed it records, get back
// buckets. Keeps the Svelte component thin and the term list
// independently auditable. The TRACKED_TERMS array is the only
// curation surface — extend it via PR + DECISIONS.md note.
//
// Bucketing piggy-backs on `parseCreatedDate` from $lib/timeline so
// the X-axis is identical to /timeline (and so the same heuristics
// apply for "Pre-existing", year-only cells, etc.).
//
// v2 upgrade (2026-05-07, see DECISIONS.md "Vocabulary view v2"):
// - small-N flagging on growth %
// - first-appearance per term (separately reported)
// - cumulative arrival curve per term
// - term × term co-occurrence within record (desc + claims)
// - stable vs. novel vocab ratio per year
// - tier / section filters

import { parseCreatedDate, primarySection, type Quarter } from '$lib/timeline';
import type { LandscapeRecord } from '$lib/types';

/**
 * Hand-curated initial vocabulary list. The five groupings below are kept
 * as a flat array (not nested) because the chart treats each term
 * symmetrically — grouping is purely visual in the term selector. Add a
 * term by appending to this list and recording the rationale in
 * DECISIONS.md.
 *
 * Order is significant: it determines the legend order and the default
 * "first 6" rendered when the page mounts.
 */
export const TRACKED_TERMS: readonly string[] = [
  // Cognitive-science memory taxonomy
  'episodic',
  'semantic',
  'working',
  'procedural',
  'declarative',
  // Mechanism vocabulary
  'parametric',
  'latent',
  'retrieval',
  'vector',
  'graph',
  'knowledge-graph',
  // Agent-era vocabulary
  'agentic',
  'lifelong',
  'world-model',
  'persistent',
  'ephemeral',
  // Architectural / infrastructure
  'bi-temporal',
  'key-value',
  'KV',
  'attention',
  'RAG',
  'MCP',
  // Emerging compounds
  'continual',
  'in-context',
  'hierarchical',
  'episodic-memory',
  'working-memory'
] as const;

/** Five thematic groupings, exposed for the term-selector UI. */
export const TERM_GROUPS: { label: string; terms: readonly string[] }[] = [
  {
    label: 'Cognitive-science',
    terms: ['episodic', 'semantic', 'working', 'procedural', 'declarative']
  },
  {
    label: 'Mechanism',
    terms: [
      'parametric',
      'latent',
      'retrieval',
      'vector',
      'graph',
      'knowledge-graph'
    ]
  },
  {
    label: 'Agent-era',
    terms: ['agentic', 'lifelong', 'world-model', 'persistent', 'ephemeral']
  },
  {
    label: 'Architectural',
    terms: ['bi-temporal', 'key-value', 'KV', 'attention', 'RAG', 'MCP']
  },
  {
    label: 'Emerging',
    terms: [
      'continual',
      'in-context',
      'hierarchical',
      'episodic-memory',
      'working-memory'
    ]
  }
];

/** Below this total mention count we treat a percentage growth as small-N
 *  (statistically untrustworthy). See DECISIONS.md
 *  "Vocabulary view v2 (small-N flagging rule)". */
export const SMALL_N_THRESHOLD = 5;

/** Minimum co-occurrence count (records mentioning BOTH terms in their
 *  desc + claims) before we treat the pair as a cluster edge. See
 *  DECISIONS.md "Vocabulary view v2 (co-occurrence threshold)". */
export const COOCCUR_THRESHOLD = 4;

export interface VocabBucket {
  /** "2024-Q3" — same key format as $lib/timeline so axes line up. */
  quarter: string;
  term: string;
  count: number;
  /** Record ids that contributed to this count, in iteration order. */
  records: string[];
}

/**
 * Strip HTML tags from a cell value. The desc/claims cells are typed as
 * plain text but the upstream extractor occasionally leaves inline `<a>`
 * tags around citation anchors. We replace tags with a single space (not
 * empty string) so adjacent words don't accidentally fuse — e.g.
 * "<b>RAG</b>system" must not match the word "RAG" because that would
 * over-count when the upstream renders no space between elements.
 */
export function stripHtml(s: string): string {
  return s.replace(/<[^>]+>/g, ' ');
}

/**
 * Escape a string for use inside a RegExp source. Two of our tracked
 * terms contain regex metacharacters (hyphenated compounds like
 * "knowledge-graph") so naive `new RegExp(term)` would compile, but the
 * `-` inside a character class semantics doesn't bite here — we just
 * escape defensively to future-proof for terms with `.`, `+`, etc.
 */
function escapeRe(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Build a case-insensitive word-boundary regex for a term. We use \b on
 * both sides so "graphical" doesn't match "graph" and "RAG-fusion"
 * still matches "RAG". For hyphenated compounds ("knowledge-graph",
 * "world-model", "bi-temporal", "key-value", "episodic-memory",
 * "working-memory") the trailing `\b` after a non-word char is still
 * matched by regex because `\b` is a position between word and
 * non-word — the hyphen IS the non-word char, so we don't need special
 * handling.
 */
function termRegex(term: string): RegExp {
  return new RegExp(`\\b${escapeRe(term)}\\b`, 'i');
}

/** Pre-compile term regexes once for repeated bucketing calls. */
const TERM_REGEX_CACHE = new Map<string, RegExp>();
function getTermRegex(term: string): RegExp {
  let re = TERM_REGEX_CACHE.get(term);
  if (!re) {
    re = termRegex(term);
    TERM_REGEX_CACHE.set(term, re);
  }
  return re;
}

/** Concatenated desc + claims with HTML stripped. */
export function recordText(r: LandscapeRecord): string {
  const desc = stripHtml(r.cells.desc?.value ?? '');
  const claims = stripHtml(r.cells.claims?.value ?? '');
  return `${desc}\n${claims}`;
}

/**
 * For each record, scan desc + claims and emit one (term, quarter,
 * record) tuple for every term it mentions (deduplicated within a
 * record — see DECISIONS.md "Vocabulary drift counting rule" for why).
 * Records whose `created` cell is unparseable are bucketed under
 * "unparseable" so they aren't silently dropped (the route filters them
 * back out before plotting, but the helper preserves the signal for
 * callers who want a sanity count).
 *
 * Returns an array of buckets, one per (quarter, term) pair that had
 * any hits. Empty pairs are NOT emitted — callers fill the matrix.
 */
export function countByQuarter(
  records: LandscapeRecord[],
  terms: readonly string[] = TRACKED_TERMS
): VocabBucket[] {
  // (quarter|term) -> { count, records[] }
  const map = new Map<string, { count: number; records: string[] }>();

  for (const r of records) {
    const parsed = parseCreatedDate(r.cells.created?.value);
    const quarter = parsed
      ? `${parsed.year}-Q${parsed.quarter}`
      : 'unparseable';
    const text = recordText(r);
    for (const term of terms) {
      if (getTermRegex(term).test(text)) {
        const key = `${quarter} ${term}`;
        let slot = map.get(key);
        if (!slot) {
          slot = { count: 0, records: [] };
          map.set(key, slot);
        }
        slot.count += 1;
        slot.records.push(r.id);
      }
    }
  }

  const out: VocabBucket[] = [];
  for (const [key, val] of map) {
    const [quarter, term] = key.split(' ');
    out.push({ quarter, term, count: val.count, records: val.records });
  }
  return out;
}

/**
 * Sorted union of all quarter keys present in `buckets`, ascending. We
 * sort lexicographically on the "YYYY-QN" key which happens to coincide
 * with chronological order (zero-padded year + literal Q + single digit).
 * The "unparseable" sentinel is filtered out.
 *
 * We DO NOT pad gap quarters here — the route fills the matrix with
 * zeros and decides whether to draw the empty quarter as a tick or
 * collapse it. Pure helpers stay minimal.
 */
export function allQuarters(buckets: VocabBucket[]): string[] {
  const set = new Set<string>();
  for (const b of buckets) if (b.quarter !== 'unparseable') set.add(b.quarter);
  return [...set].sort();
}

/**
 * Pad the bucket list with zero-count entries so every (quarter, term)
 * pair in the visible range is represented. Necessary for line-chart
 * rendering where a missing point would otherwise draw a connecting
 * segment that skips the empty quarter (visually misleading).
 */
export function fillMissing(
  buckets: VocabBucket[],
  terms: readonly string[],
  quarters: readonly string[]
): VocabBucket[] {
  const present = new Set(buckets.map((b) => `${b.quarter} ${b.term}`));
  const out: VocabBucket[] = [...buckets];
  for (const q of quarters) {
    for (const t of terms) {
      const k = `${q} ${t}`;
      if (!present.has(k)) {
        out.push({ quarter: q, term: t, count: 0, records: [] });
      }
    }
  }
  return out;
}

export interface TermGrowth {
  /** Earliest year the term appears in any parseable record. -1 if never. */
  firstYear: number;
  /** Most recent non-empty quarter, "" if the term has zero hits. */
  latestQuarter: string;
  /** (count_latest_year - count_prior_year) / max(prior_year, 1). */
  growth_yoy: number;
  /** Total records mentioning the term across all quarters. */
  total: number;
  /** Absolute count contributing to the latest year (numerator of the %). */
  latestYearCount: number;
  /** Absolute count from the prior year (denominator of the %). */
  priorYearCount: number;
  /** Latest year (number) with non-zero mentions, -1 if never. */
  latestYear: number;
  /** Prior year (number) used in the YoY calc, -1 if never. */
  priorYear: number;
  /** True if either (latestYearCount+priorYearCount) or total < threshold —
   *  use this to badge the growth% in UI. */
  smallN: boolean;
}

/**
 * Compute the term's first-appearance year, latest active quarter, and
 * year-over-year growth between the latest year that has *any* data and
 * the year before it. We pick "latest year with data" rather than a
 * hard-coded year so the analysis stays correct as new quarters land.
 *
 * Edge cases:
 * - Term never appears: returns zeros + firstYear: -1.
 * - Prior year has 0 mentions but latest has > 0: growth is Infinity. We
 *   cap it at a sentinel (Number.POSITIVE_INFINITY); the route shows
 *   "new" rather than a number.
 */
export function termGrowth(
  buckets: VocabBucket[],
  term: string
): TermGrowth {
  const hits = buckets.filter((b) => b.term === term && b.quarter !== 'unparseable');
  if (hits.length === 0) {
    return {
      firstYear: -1,
      latestQuarter: '',
      growth_yoy: 0,
      total: 0,
      latestYearCount: 0,
      priorYearCount: 0,
      latestYear: -1,
      priorYear: -1,
      smallN: true
    };
  }
  let firstYear = Infinity;
  let latestQuarter = '';
  const byYear = new Map<number, number>();
  let total = 0;
  for (const b of hits) {
    if (b.count === 0) continue;
    const year = Number(b.quarter.slice(0, 4));
    if (year < firstYear) firstYear = year;
    if (b.quarter > latestQuarter) latestQuarter = b.quarter;
    byYear.set(year, (byYear.get(year) ?? 0) + b.count);
    total += b.count;
  }
  if (!isFinite(firstYear)) {
    return {
      firstYear: -1,
      latestQuarter: '',
      growth_yoy: 0,
      total: 0,
      latestYearCount: 0,
      priorYearCount: 0,
      latestYear: -1,
      priorYear: -1,
      smallN: true
    };
  }
  const years = [...byYear.keys()].sort((a, b) => b - a);
  const latestYear = years[0];
  const priorYear = years[1] ?? latestYear - 1;
  const latestCount = byYear.get(latestYear) ?? 0;
  const priorCount = byYear.get(priorYear) ?? 0;
  const growth_yoy =
    priorCount === 0
      ? latestCount > 0
        ? Number.POSITIVE_INFINITY
        : 0
      : (latestCount - priorCount) / priorCount;
  const smallN =
    latestCount + priorCount < SMALL_N_THRESHOLD || total < SMALL_N_THRESHOLD;
  return {
    firstYear,
    latestQuarter,
    growth_yoy,
    total,
    latestYearCount: latestCount,
    priorYearCount: priorCount,
    latestYear,
    priorYear,
    smallN
  };
}

/**
 * Top-K systems mentioning a term, ranked by section primacy then by
 * tier (lower tier number = more battle-tested = more authoritative).
 * Returns up to `k` records. The route uses this to populate the
 * "top 3 systems" line on each per-term card.
 */
export function topSystemsForTerm(
  records: LandscapeRecord[],
  term: string,
  k = 3
): LandscapeRecord[] {
  const re = getTermRegex(term);
  const hits = records.filter((r) => re.test(recordText(r)));
  hits.sort((a, b) => {
    if (a.tier !== b.tier) return a.tier - b.tier;
    const sa = primarySection(a);
    const sb = primarySection(b);
    if (sa !== sb) return sa.localeCompare(sb);
    return a.name.localeCompare(b.name);
  });
  return hits.slice(0, k);
}

/** All records that mention the term, sorted by recency (newest first).
 *  `created` cell parsed via the same timeline helper; records with an
 *  unparseable date sink to the bottom. Returned records expose enough
 *  for the drill panel to render id + name + tier + section + year. */
export interface RecordMention {
  id: string;
  name: string;
  tier: number;
  section: string;
  year: number | null; // null if unparseable
  quarter: number | null;
}

export function mentionsForTerm(
  records: LandscapeRecord[],
  term: string
): RecordMention[] {
  const re = getTermRegex(term);
  const out: RecordMention[] = [];
  for (const r of records) {
    if (!re.test(recordText(r))) continue;
    const parsed = parseCreatedDate(r.cells.created?.value);
    out.push({
      id: r.id,
      name: r.name,
      tier: r.tier,
      section: primarySection(r),
      year: parsed?.year ?? null,
      quarter: parsed?.quarter ?? null
    });
  }
  // Sort: newer first; unparseable last.
  out.sort((a, b) => {
    const ay = a.year ?? -Infinity;
    const by = b.year ?? -Infinity;
    if (ay !== by) return by - ay;
    const aq = a.quarter ?? 0;
    const bq = b.quarter ?? 0;
    if (aq !== bq) return bq - aq;
    if (a.tier !== b.tier) return a.tier - b.tier;
    return a.name.localeCompare(b.name);
  });
  return out;
}

/**
 * Cumulative-arrival curve for one term: returns, per quarter, the
 * running total of records mentioning the term across all quarters at
 * or before that quarter. This is more honest than per-quarter counts —
 * a term whose flat-line crosses zero in the latest quarter has NOT
 * declined if the cumulative line keeps rising.
 */
export function cumulativeByQuarter(
  buckets: VocabBucket[],
  term: string,
  quarters: readonly string[]
): number[] {
  const byQ = new Map<string, number>();
  for (const b of buckets) {
    if (b.term !== term) continue;
    if (b.quarter === 'unparseable') continue;
    byQ.set(b.quarter, (byQ.get(b.quarter) ?? 0) + b.count);
  }
  const out: number[] = [];
  let running = 0;
  for (const q of quarters) {
    running += byQ.get(q) ?? 0;
    out.push(running);
  }
  return out;
}

/**
 * Co-occurrence matrix: for each unordered pair of terms (i, j), count
 * the records whose desc + claims mentions BOTH terms. Returns a flat
 * map from "termA||termB" (alphabetically ordered) to count, plus the
 * per-term diagonal (records mentioning just the term). Diagonal lets
 * the UI normalise to Jaccard if it wants; raw count is enough for
 * heat-mapping the top-N grid the cross-cut spec asks for.
 */
export interface CooccurMatrix {
  /** "termA||termB" -> count of records mentioning both (alphabetical). */
  pairs: Map<string, number>;
  /** term -> count of records mentioning it (diagonal). */
  diagonal: Map<string, number>;
}

export function cooccurrence(
  records: LandscapeRecord[],
  terms: readonly string[] = TRACKED_TERMS
): CooccurMatrix {
  const pairs = new Map<string, number>();
  const diagonal = new Map<string, number>();
  for (const r of records) {
    const text = recordText(r);
    const present: string[] = [];
    for (const t of terms) {
      if (getTermRegex(t).test(text)) present.push(t);
    }
    for (const t of present) {
      diagonal.set(t, (diagonal.get(t) ?? 0) + 1);
    }
    for (let i = 0; i < present.length; i++) {
      for (let j = i + 1; j < present.length; j++) {
        const a = present[i];
        const b = present[j];
        const key = a < b ? `${a}||${b}` : `${b}||${a}`;
        pairs.set(key, (pairs.get(key) ?? 0) + 1);
      }
    }
  }
  return { pairs, diagonal };
}

export function pairCount(m: CooccurMatrix, a: string, b: string): number {
  if (a === b) return m.diagonal.get(a) ?? 0;
  const key = a < b ? `${a}||${b}` : `${b}||${a}`;
  return m.pairs.get(key) ?? 0;
}

/** Top-K terms by diagonal (records mentioning them). Used to pick
 *  which subset to render in the heatmap when 27 terms × 27 cells is
 *  too dense. */
export function topTermsByCount(
  m: CooccurMatrix,
  terms: readonly string[],
  k: number
): string[] {
  return [...terms]
    .sort((a, b) => (m.diagonal.get(b) ?? 0) - (m.diagonal.get(a) ?? 0))
    .slice(0, k);
}

/**
 * First-appearance year for every tracked term. Returns a Map keyed by
 * term, value is the year (number) of the earliest record mentioning it.
 * Used to surface "newcomer" cards and to draw the chronology summary.
 */
export function firstAppearanceByTerm(
  records: LandscapeRecord[],
  terms: readonly string[] = TRACKED_TERMS
): Map<string, number> {
  const out = new Map<string, number>();
  for (const r of records) {
    const parsed = parseCreatedDate(r.cells.created?.value);
    if (!parsed) continue;
    const text = recordText(r);
    for (const t of terms) {
      if (!getTermRegex(t).test(text)) continue;
      const prior = out.get(t);
      if (prior === undefined || parsed.year < prior) {
        out.set(t, parsed.year);
      }
    }
  }
  return out;
}

/**
 * Stable vs. novel vocabulary per year. For every record bucketed by its
 * created-year:
 *  - count how many records mention AT LEAST ONE tracked (stable) term
 *  - count records mentioning none of our tracked terms (novel /
 *    drifting outside the curated set)
 *
 * This is a rough proxy for vocabulary churn: a rising "novel" fraction
 * means the field's vocabulary is drifting away from our curated list
 * faster than we can update it. The numerator is a record count, not a
 * term count — so it's the share of new entries whose vocabulary lives
 * outside our list, NOT the share of new vocabulary words.
 */
export interface YearVocabRatio {
  year: number;
  stable: number; // records mentioning >=1 tracked term
  novel: number;  // records mentioning 0 tracked terms
  total: number;
  stableShare: number; // stable / total, 0..1
}

export function stableVsNovelByYear(
  records: LandscapeRecord[],
  terms: readonly string[] = TRACKED_TERMS
): YearVocabRatio[] {
  const byYear = new Map<number, { stable: number; novel: number }>();
  for (const r of records) {
    const parsed = parseCreatedDate(r.cells.created?.value);
    if (!parsed) continue;
    const text = recordText(r);
    let hit = false;
    for (const t of terms) {
      if (getTermRegex(t).test(text)) {
        hit = true;
        break;
      }
    }
    let slot = byYear.get(parsed.year);
    if (!slot) {
      slot = { stable: 0, novel: 0 };
      byYear.set(parsed.year, slot);
    }
    if (hit) slot.stable += 1;
    else slot.novel += 1;
  }
  const out: YearVocabRatio[] = [];
  for (const [year, v] of byYear) {
    const total = v.stable + v.novel;
    out.push({
      year,
      stable: v.stable,
      novel: v.novel,
      total,
      stableShare: total === 0 ? 0 : v.stable / total
    });
  }
  out.sort((a, b) => a.year - b.year);
  return out;
}

/** All distinct primary sections present in a record set — used to
 *  populate the section filter dropdown. */
export function allSections(records: LandscapeRecord[]): string[] {
  const set = new Set<string>();
  for (const r of records) set.add(primarySection(r));
  return [...set].sort();
}

/** Filter records by tier (set of allowed tiers, 1..5) and section
 *  (specific section name, or null for "all"). Used by the tier/section
 *  filter callout above the chart. */
export function filterRecords(
  records: LandscapeRecord[],
  tiers: Set<number>,
  section: string | null
): LandscapeRecord[] {
  return records.filter((r) => {
    if (tiers.size > 0 && !tiers.has(r.tier)) return false;
    if (section && primarySection(r) !== section) return false;
    return true;
  });
}

/**
 * Stable colour assignment per term. We use a curated 12-hue palette
 * that contrasts well against the dark site background and recycles
 * by hashing the term name. Recycling is fine: most users toggle
 * 6-10 lines at a time, well under 12 distinct hues.
 */
const TERM_PALETTE: readonly string[] = [
  '#d4845f', // warm orange (site accent)
  '#5fa8d4', // sky
  '#9b6fd4', // violet
  '#d4c25f', // mustard
  '#5fd49b', // mint
  '#d45f9b', // pink
  '#5fd4c2', // teal
  '#d4655f', // coral
  '#7fd45f', // lime
  '#5f7fd4', // royal blue
  '#d49b5f', // amber
  '#bd5fd4'  // magenta
];

export function termColor(term: string): string {
  let h = 0;
  for (let i = 0; i < term.length; i++) {
    h = (h * 31 + term.charCodeAt(i)) >>> 0;
  }
  return TERM_PALETTE[h % TERM_PALETTE.length];
}

/** Quarter type re-export for component consumers. */
export type { Quarter };

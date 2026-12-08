// SPDX-License-Identifier: Apache-2.0
// Stacks in use (spec 0003): which catalogued systems public open-source
// agent projects actually combine. Pure functions: matching a repository's
// manifests to catalog records (the stack check's own parser and package
// map, so the two features agree) and aggregating a sample into per-system
// counts, cross-layer pairs with lift, and common stack shapes. The network
// collector is collect-wild.ts.
import { parseManifest, checkStack, auditLayerOf, AUDIT_LAYER_BY_ID, type StackIndex, type AuditLayer } from './stack-check.js';

/** One sampled repository, as the collector records it (spec R4). */
export interface WildRepo {
  fullName: string;
  url: string;
  stars: number;
  pushedAt: string;
  topics: string[];
  manifests: string[];
  /** Matched catalog record ids, sorted. */
  systems: string[];
}

export interface WildSystem {
  id: string;
  name: string;
  layer: AuditLayer | 'other';
  repos: number;
  /** Share of stack repos (2+ systems) that use it, 0–1. */
  share: number;
  examples: { fullName: string; url: string; stars: number }[];
  /** Up to 5 systems it shares the most stack repos with (2 or more), any layer (spec 0014 R1). */
  usedWith?: { id: string; repos: number }[];
}

export interface WildPair {
  a: string;
  b: string;
  repos: number;
  /** P(a and b) / (P(a) * P(b)) within the stack repos. >1: together more often than chance. */
  lift: number;
}

export interface WildShape {
  /** layer → record id, core layers only. */
  systems: Record<string, string>;
  repos: number;
  examples: string[];
}

export interface WildData {
  available: true;
  collectedAt: string;
  method: {
    topics: string[];
    minStars: number;
    pushedWithinDays: number;
    maxRepos: number;
    manifestNames: string[];
  };
  counts: {
    searched: number;
    excludedCatalogued: number;
    fetched: number;
    withManifest: number;
    withMatch: number;
    stacks: number;
    errors: number;
  };
  systems: WildSystem[];
  pairs: WildPair[];
  shapes: WildShape[];
  repos: WildRepo[];
  /** Name and layer of every record id used above. */
  names: Record<string, { name: string; layer: string }>;
}

export type WildFile = WildData | { available: false; reason?: string };

/** Layers that define a stack's shape (spec R9). */
export const SHAPE_LAYERS: AuditLayer[] = ['framework', 'orchestration', 'model', 'memory', 'vectors', 'observability'];

const MANIFEST = /(^|\/)(package\.json|requirements[^/]*\.txt|pyproject\.toml|\.mcp\.json|mcp\.json)$/i;
const SKIP_DIR = /(^|\/)(node_modules|vendor|dist|build|\.venv|venv|site-packages|tests?|__tests__|fixtures|\.github)(\/|$)/i;

/** Manifest paths worth reading in a repository tree: supported names, at
 * most two directories deep, not in vendored, build or test folders. */
export function pickManifests(paths: string[], max = 6): string[] {
  return paths
    .filter((p) => MANIFEST.test(p) && !SKIP_DIR.test(p) && p.split('/').length <= 3)
    .sort((x, y) => x.split('/').length - y.split('/').length || x.localeCompare(y))
    .slice(0, max);
}

/** Catalog record ids a set of manifests uses (spec R3). */
export function matchManifests(files: { path: string; text: string }[], index: StackIndex): string[] {
  const ids = new Set<string>();
  for (const f of files) {
    let parsed;
    try {
      parsed = parseManifest(f.text, { filename: f.path.split('/').pop() });
    } catch {
      continue;
    }
    for (const m of checkStack(parsed.dependencies, index, parsed.format).matched) ids.add(m.recordId);
  }
  return [...ids].sort();
}

/** Is this repository itself a catalogued system? (spec R2) */
export function isCatalogued(fullName: string, index: StackIndex): boolean {
  return !!index.repos[fullName.toLowerCase()];
}

const round = (n: number, d = 2) => Math.round(n * 10 ** d) / 10 ** d;

/** Aggregate a sample into systems, pairs and shapes (spec R7–R9). */
export function aggregate(
  repos: WildRepo[],
  index: StackIndex,
  opts: { minPairRepos?: number; minShapeRepos?: number; maxPairs?: number; maxShapes?: number } = {}
): Pick<WildData, 'systems' | 'pairs' | 'shapes'> {
  const minPair = opts.minPairRepos ?? 3;
  const minShape = opts.minShapeRepos ?? 2;
  const stacks = repos.filter((r) => r.systems.length >= 2);
  const n = stacks.length;
  const layerOf = (id: string): AuditLayer | 'other' => {
    const rec = index.records[id];
    return rec ? auditLayerOf(rec) : 'other';
  };

  const byId = new Map<string, WildRepo[]>();
  for (const r of stacks) for (const id of r.systems) byId.set(id, [...(byId.get(id) ?? []), r]);
  const systems: WildSystem[] = [...byId.entries()]
    .map(([id, rs]) => ({
      id,
      name: index.records[id]?.name ?? id,
      layer: layerOf(id),
      repos: rs.length,
      share: n ? round(rs.length / n, 3) : 0,
      examples: [...rs].sort((a, b) => b.stars - a.stars).slice(0, 3).map((r) => ({ fullName: r.fullName, url: r.url, stars: r.stars }))
    }))
    .sort((a, b) => b.repos - a.repos || a.name.localeCompare(b.name));
  const nameOf = (id: string) => index.records[id]?.name ?? id;
  for (const s of systems) {
    const together = new Map<string, number>();
    for (const r of byId.get(s.id) ?? []) for (const id of r.systems) if (id !== s.id) together.set(id, (together.get(id) ?? 0) + 1);
    s.usedWith = [...together.entries()]
      .filter(([, c]) => c >= 2)
      .sort((x, y) => y[1] - x[1] || nameOf(x[0]).localeCompare(nameOf(y[0])))
      .slice(0, 5)
      .map(([id, repos]) => ({ id, repos }));
  }

  const pairCount = new Map<string, number>();
  for (const r of stacks) {
    const ids = r.systems;
    for (let i = 0; i < ids.length; i++)
      for (let j = i + 1; j < ids.length; j++) {
        if (layerOf(ids[i]) === layerOf(ids[j])) continue;
        const k = `${ids[i]}\u0000${ids[j]}`;
        pairCount.set(k, (pairCount.get(k) ?? 0) + 1);
      }
  }
  const pairs: WildPair[] = [...pairCount.entries()]
    .filter(([, c]) => c >= minPair)
    .map(([k, c]) => {
      const [a, b] = k.split('\u0000');
      const pa = (byId.get(a)?.length ?? 0) / n;
      const pb = (byId.get(b)?.length ?? 0) / n;
      return { a, b, repos: c, lift: pa && pb ? round(c / n / (pa * pb)) : 0 };
    })
    .sort((x, y) => y.repos - x.repos || y.lift - x.lift)
    .slice(0, opts.maxPairs ?? 30);

  const shapeCount = new Map<string, { systems: Record<string, string>; repos: WildRepo[] }>();
  for (const r of stacks) {
    const sys: Record<string, string> = {};
    for (const id of r.systems) {
      const l = layerOf(id);
      if (l !== 'other' && SHAPE_LAYERS.includes(l) && !sys[l]) sys[l] = id;
    }
    if (Object.keys(sys).length < 2) continue;
    const key = SHAPE_LAYERS.map((l) => sys[l] ?? '').join('|');
    const cur = shapeCount.get(key) ?? { systems: sys, repos: [] };
    cur.repos.push(r);
    shapeCount.set(key, cur);
  }
  const shapes: WildShape[] = [...shapeCount.values()]
    .filter((s) => s.repos.length >= minShape)
    .map((s) => ({ systems: s.systems, repos: s.repos.length, examples: [...s.repos].sort((a, b) => b.stars - a.stars).slice(0, 3).map((r) => r.fullName) }))
    .sort((a, b) => b.repos - a.repos)
    .slice(0, opts.maxShapes ?? 15);

  return { systems, pairs, shapes };
}

/** Production write-ups per system (spec R10), from data/blueprints/evidence.json. */
export interface WriteUp {
  company: string;
  title: string;
  url: string;
  publisher: string;
  date: string | null;
  components: { layer: string; id: string | null; name: string }[];
}

/** Write-ups per catalogued system (spec R10). Components without a
 * catalog id (tools the catalog doesn't track) are left out and counted in
 * `uncatalogued`. `nameOf` gives the catalog's name for an id. */
export function writeUpsBySystem(
  evidence: Record<string, WriteUp[]>,
  nameOf: (id: string) => string | undefined = () => undefined
): { systems: { id: string; name: string; writeUps: { company: string; title: string; url: string; date: string | null; publisher: string }[] }[]; uncatalogued: number } {
  const seen = new Map<string, { name: string; ups: Map<string, { company: string; title: string; url: string; date: string | null; publisher: string }> }>();
  let uncatalogued = 0;
  for (const list of Object.values(evidence))
    for (const w of list)
      for (const c of w.components) {
        if (!c.id) {
          uncatalogued++;
          continue;
        }
        const cur = seen.get(c.id) ?? { name: nameOf(c.id) ?? c.name, ups: new Map() };
        cur.ups.set(w.url, { company: w.company, title: w.title, url: w.url, date: w.date, publisher: w.publisher });
        seen.set(c.id, cur);
      }
  const systems = [...seen.entries()]
    .map(([id, v]) => ({ id, name: v.name, writeUps: [...v.ups.values()].sort((a, b) => (b.date ?? '').localeCompare(a.date ?? '')) }))
    .sort((a, b) => b.writeUps.length - a.writeUps.length || a.name.localeCompare(b.name));
  return { systems, uncatalogued };
}

/** Usage evidence for one system (spec 0014 R2). */
export interface SystemUsage {
  /** False when this build has no open-source sample. */
  sampled: boolean;
  collectedAt: string | null;
  /** Stack repositories in the sample (2 or more matched systems). */
  sampleSize: number;
  repos: number;
  share: number;
  layer: string | null;
  /** 1-based rank by repos among sampled systems in the same layer, with the layer's count. */
  rankInLayer: { rank: number; of: number } | null;
  examples: { fullName: string; url: string; stars: number }[];
  usedWith: { id: string; name: string; repos: number }[];
  writeUps: { company: string; title: string; url: string; date: string | null; publisher: string }[];
}

export function usageFor(
  id: string,
  sample: WildFile,
  writeUps: ReturnType<typeof writeUpsBySystem>['systems'],
  nameOf: (id: string) => string | undefined = () => undefined
): SystemUsage {
  const ups = writeUps.find((s) => s.id === id)?.writeUps ?? [];
  if (!sample.available) return { sampled: false, collectedAt: null, sampleSize: 0, repos: 0, share: 0, layer: null, rankInLayer: null, examples: [], usedWith: [], writeUps: ups };
  const base = { sampled: true, collectedAt: sample.collectedAt, sampleSize: sample.counts.stacks, writeUps: ups };
  const s = sample.systems.find((x) => x.id === id);
  if (!s) return { ...base, repos: 0, share: 0, layer: null, rankInLayer: null, examples: [], usedWith: [] };
  const peers = sample.systems.filter((x) => x.layer === s.layer);
  return {
    ...base,
    repos: s.repos,
    share: s.share,
    layer: s.layer,
    rankInLayer: { rank: 1 + peers.filter((x) => x.repos > s.repos).length, of: peers.length },
    examples: s.examples,
    usedWith: (s.usedWith ?? []).map((u) => ({ id: u.id, name: sample.names[u.id]?.name ?? nameOf(u.id) ?? u.id, repos: u.repos }))
  };
}

export const LAYER_LABEL = (l: string): string => AUDIT_LAYER_BY_ID[l]?.label ?? 'Other';

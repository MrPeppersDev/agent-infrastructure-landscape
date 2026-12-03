// SPDX-License-Identifier: Apache-2.0
// Collector for "Stacks in use" (spec 0003). Runs in the Pages workflow
// with the workflow's GITHUB_TOKEN (public data only), at most once a week
// (the workflow caches the output by ISO week). Never fails the deploy: on
// any error it still writes a file, with what it has and an error count.
//
//   GH_TOKEN=... npx tsx mcp/src/collect-wild.ts [--out data/stacks-in-use.json]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StackIndex } from './stack-check.js';
import { pickManifests, matchManifests, isCatalogued, aggregate, type WildRepo, type WildData, type WildFile } from './wild.js';

export const CONFIG = {
  topics: ['ai-agents', 'ai-agent', 'llm-agent', 'llm-agents', 'agentic-ai', 'multi-agent', 'rag', 'mcp'],
  minStars: 50,
  pushedWithinDays: 365,
  perTopic: 100,
  maxRepos: 400,
  manifestNames: ['package.json', 'requirements*.txt', 'pyproject.toml', '.mcp.json', 'mcp.json']
};

type Fetch = (url: string, init?: { headers?: Record<string, string> }) => Promise<{ ok: boolean; status: number; json(): Promise<any>; text(): Promise<string> }>;

interface SearchItem {
  full_name: string;
  html_url: string;
  stargazers_count: number;
  pushed_at: string;
  fork: boolean;
  archived: boolean;
  default_branch: string;
  topics?: string[];
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

/** Collect and aggregate. `fetch` is injected so tests can run offline. */
export async function collect(index: StackIndex, opts: { fetch: Fetch; token?: string; now?: Date; pause?: number; config?: typeof CONFIG }): Promise<WildData> {
  const cfg = opts.config ?? CONFIG;
  const now = opts.now ?? new Date();
  const pause = opts.pause ?? 2100; // search API: 30 requests a minute
  const api = (path: string) =>
    opts.fetch(`https://api.github.com${path}`, {
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'agent-infrastructure-landscape-stacks-in-use', ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}) }
    });
  const since = new Date(now.getTime() - cfg.pushedWithinDays * 86400_000).toISOString().slice(0, 10);
  let errors = 0;

  const found = new Map<string, SearchItem & { matchedTopics: Set<string> }>();
  for (const topic of cfg.topics) {
    const q = encodeURIComponent(`topic:${topic} stars:>=${cfg.minStars} pushed:>=${since} fork:false archived:false`);
    try {
      const r = await api(`/search/repositories?q=${q}&sort=stars&order=desc&per_page=${cfg.perTopic}`);
      if (!r.ok) throw new Error(`search ${topic}: HTTP ${r.status}`);
      for (const it of ((await r.json()).items ?? []) as SearchItem[]) {
        if (it.fork || it.archived) continue;
        const cur = found.get(it.full_name) ?? { ...it, matchedTopics: new Set<string>() };
        cur.matchedTopics.add(topic);
        found.set(it.full_name, cur);
      }
    } catch (e) {
      errors++;
      console.log(`::warning title=Stacks in use::${(e as Error).message}`);
    }
    if (pause) await sleep(pause);
  }

  const searched = found.size;
  const candidates = [...found.values()].sort((a, b) => b.stargazers_count - a.stargazers_count);
  const notCatalogued = candidates.filter((c) => !isCatalogued(c.full_name, index));
  const sample = notCatalogued.slice(0, cfg.maxRepos);

  const repos: WildRepo[] = [];
  let withManifest = 0;
  for (const c of sample) {
    try {
      const t = await api(`/repos/${c.full_name}/git/trees/${encodeURIComponent(c.default_branch)}?recursive=1`);
      if (!t.ok) throw new Error(`tree ${c.full_name}: HTTP ${t.status}`);
      const paths = (((await t.json()).tree ?? []) as { path: string; type: string }[]).filter((x) => x.type === 'blob').map((x) => x.path);
      const manifests = pickManifests(paths);
      if (!manifests.length) continue;
      withManifest++;
      const files: { path: string; text: string }[] = [];
      for (const p of manifests) {
        const raw = await opts.fetch(`https://raw.githubusercontent.com/${c.full_name}/${encodeURIComponent(c.default_branch)}/${p.split('/').map(encodeURIComponent).join('/')}`);
        if (raw.ok) files.push({ path: p, text: (await raw.text()).slice(0, 500_000) });
      }
      const systems = matchManifests(files, index);
      if (!systems.length) continue;
      repos.push({
        fullName: c.full_name,
        url: c.html_url,
        stars: c.stargazers_count,
        pushedAt: c.pushed_at.slice(0, 10),
        topics: [...c.matchedTopics].sort(),
        manifests,
        systems
      });
    } catch (e) {
      errors++;
      console.log(`::warning title=Stacks in use::${(e as Error).message}`);
    }
  }

  const agg = aggregate(repos, index);
  const stacks = repos.filter((r) => r.systems.length >= 2);
  const names: Record<string, { name: string; layer: string }> = {};
  for (const s of agg.systems) names[s.id] = { name: s.name, layer: s.layer };
  return {
    available: true,
    collectedAt: now.toISOString(),
    method: { topics: cfg.topics, minStars: cfg.minStars, pushedWithinDays: cfg.pushedWithinDays, maxRepos: cfg.maxRepos, manifestNames: cfg.manifestNames },
    counts: { searched, excludedCatalogued: candidates.length - notCatalogued.length, fetched: sample.length, withManifest, withMatch: repos.length, stacks: stacks.length, errors },
    ...agg,
    repos: stacks.sort((a, b) => b.stars - a.stars).slice(0, 150),
    names
  };
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const here = dirname(fileURLToPath(import.meta.url));
  const outIdx = process.argv.indexOf('--out');
  const out = outIdx > 0 ? process.argv[outIdx + 1] : join(here, '..', '..', 'data', 'stacks-in-use.json');
  const token = process.env.GH_TOKEN || process.env.GITHUB_TOKEN || '';
  let result: WildFile;
  try {
    if (!token) throw new Error('no GH_TOKEN');
    const index = JSON.parse(readFileSync(join(here, '..', '..', 'data', 'stack-index.json'), 'utf8')) as StackIndex;
    result = await collect(index, { fetch: fetch as unknown as Fetch, token });
  } catch (e) {
    result = { available: false, reason: (e as Error).message.slice(0, 200) };
  }
  writeFileSync(out, JSON.stringify(result, null, 1) + '\n');
  console.log(result.available ? `stacks in use: ${result.counts.stacks} stack repos of ${result.counts.fetched} fetched (${result.counts.errors} errors) → ${out}` : `stacks in use: not available (${result.reason}) → ${out}`);
}

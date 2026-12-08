// SPDX-License-Identifier: Apache-2.0
// Tests for "Stacks in use" (spec 0003): matching, aggregation, the
// collector with a fake fetch, and production write-ups.
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import type { StackIndex } from './stack-check.js';
import { pickManifests, matchManifests, isCatalogued, aggregate, writeUpsBySystem, usageFor, type WildData, type WildRepo, type WriteUp } from './wild.js';
import { collect, CONFIG } from './collect-wild.js';

const here = dirname(fileURLToPath(import.meta.url));
const root = join(here, '..', '..');
const index = JSON.parse(readFileSync(join(root, 'data', 'stack-index.json'), 'utf8')) as StackIndex;
const evidence = JSON.parse(readFileSync(join(root, 'data', 'blueprints', 'evidence.json'), 'utf8')) as Record<string, WriteUp[]>;

let failures = 0;
function check(name: string, ok: boolean, detail = '') {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok || !detail ? '' : ` (${detail})`}`);
  if (!ok) failures++;
}

const LG = 'langgraph-orchestration--langchain-com';
const CHROMA = 'chroma--trychroma-com';
const LANGFUSE = 'langfuse--langfuse-com';
const OPENAI = 'openai-gpt-family-gpt-5-gpt-4o-o3-o4--openai-com';
const QDRANT = 'qdrant--qdrant-tech';

// pickManifests
{
  const got = pickManifests(['package.json', 'node_modules/x/package.json', 'apps/web/package.json', 'a/b/c/requirements.txt', 'backend/requirements-dev.txt', 'tests/requirements.txt', 'pyproject.toml', 'README.md']);
  check('pickManifests keeps root and two-deep manifests, skips vendored, tests and deep paths', JSON.stringify(got) === JSON.stringify(['package.json', 'pyproject.toml', 'backend/requirements-dev.txt', 'apps/web/package.json']), JSON.stringify(got));
}

// matchManifests (spec R3): the stack check's parser and package map
{
  const ids = matchManifests(
    [
      { path: 'requirements.txt', text: 'langgraph>=0.2\nchromadb\nopenai==1.40\nrequests\n' },
      { path: 'package.json', text: JSON.stringify({ dependencies: { langfuse: '^3.0.0' } }) },
      { path: 'broken/package.json', text: '{ not json' }
    ],
    index
  );
  check('matchManifests finds LangGraph, Chroma, the OpenAI GPT family and Langfuse', [LG, CHROMA, OPENAI, LANGFUSE].every((x) => ids.includes(x)), ids.join(','));
  check('matchManifests ignores unknown packages and unparseable files', !ids.some((x) => /requests/.test(x)));
}

// isCatalogued (spec R2)
check('a catalogued system\'s own repo is excluded', isCatalogued('Aai-Labs/Agent-Barn', index) && !isCatalogued('someone/agent-app', index));

// aggregate (spec R7–R9)
const repo = (name: string, stars: number, systems: string[]): WildRepo => ({ fullName: name, url: `https://github.com/${name}`, stars, pushedAt: '2026-11-01', topics: ['ai-agents'], manifests: ['requirements.txt'], systems: [...systems].sort() });
const sample: WildRepo[] = [
  repo('a/one', 900, [LG, CHROMA, LANGFUSE]),
  repo('a/two', 800, [LG, CHROMA]),
  repo('a/three', 700, [LG, CHROMA, OPENAI]),
  repo('a/four', 600, [LG, QDRANT]),
  repo('a/five', 500, [OPENAI, QDRANT]),
  repo('a/six', 400, [CHROMA]) // one system: not a stack
];
{
  const agg = aggregate(sample, index, { minPairRepos: 2, minShapeRepos: 2 });
  const lg = agg.systems.find((s) => s.id === LG);
  check('LangGraph is used by 4 of 5 stack repos (share 0.8)', lg?.repos === 4 && lg.share === 0.8, JSON.stringify(lg));
  check('examples are the most-starred repos, at most 3', lg?.examples.length === 3 && lg.examples[0].fullName === 'a/one');
  check('single-system repos are not counted', agg.systems.find((s) => s.id === CHROMA)?.repos === 3);
  const pair = agg.pairs.find((p) => [p.a, p.b].sort().join() === [LG, CHROMA].sort().join());
  // P(LG)=0.8, P(CHROMA)=0.6, P(both)=0.6 → lift 0.6/(0.48)=1.25
  check('LangGraph + Chroma: 3 repos, lift 1.25', pair?.repos === 3 && pair.lift === 1.25, JSON.stringify(pair));
  check('pairs only cross layers', agg.pairs.every((p) => p.a !== p.b));
  const shapes1 = aggregate(sample, index, { minShapeRepos: 1 }).shapes;
  const exact = shapes1.find((x) => x.systems.framework === LG && x.systems.vectors === CHROMA && Object.keys(x.systems).length === 2);
  check('shapes are exact sets: LangGraph + Chroma alone is one repo (a/two)', exact?.repos === 1 && exact.examples[0] === 'a/two', JSON.stringify(shapes1));
  check('shapes need at least two core layers', shapes1.every((x) => Object.keys(x.systems).length >= 2));
  check('with the default minimum of 2 repos, no shape in this sample qualifies', agg.shapes.length === 0);
}

// collect with a fake fetch (spec R2, R5)
{
  const res = (ok: boolean, body: unknown, status = ok ? 200 : 500) => ({ ok, status, json: async () => body, text: async () => (typeof body === 'string' ? body : JSON.stringify(body)) });
  const item = (full_name: string, stars: number) => ({ full_name, html_url: `https://github.com/${full_name}`, stargazers_count: stars, pushed_at: '2026-11-20T00:00:00Z', fork: false, archived: false, default_branch: 'main' });
  const fetchFake = async (url: string) => {
    if (url.includes('/search/repositories')) return res(true, { items: [item('x/agent-app', 300), item('aai-labs/agent-barn', 200), item('x/broken', 100), item('x/no-manifest', 50)] });
    if (url.includes('/x/agent-app/git/trees/')) return res(true, { tree: [{ path: 'requirements.txt', type: 'blob' }] });
    if (url.includes('/x/broken/git/trees/')) return res(false, {});
    if (url.includes('/x/no-manifest/git/trees/')) return res(true, { tree: [{ path: 'README.md', type: 'blob' }] });
    if (url.includes('raw.githubusercontent.com/x/agent-app/')) return res(true, 'langgraph\nchromadb\n');
    return res(false, {}, 404);
  };
  const data = await collect(index, { fetch: fetchFake, token: 't', now: new Date('2026-12-02T00:00:00Z'), pause: 0, config: { ...CONFIG, topics: ['ai-agents'] } });
  check('collector excludes catalogued repos', data.counts.excludedCatalogued === 1 && !data.repos.some((r) => r.fullName === 'aai-labs/agent-barn'), JSON.stringify(data.counts));
  check('collector counts a failed repo as an error and continues', data.counts.errors === 1 && data.counts.stacks === 1, JSON.stringify(data.counts));
  check('collector records the manifest paths and systems', data.repos[0]?.fullName === 'x/agent-app' && data.repos[0].manifests[0] === 'requirements.txt' && data.repos[0].systems.includes(LG));
}

// production write-ups (spec R10)
{
  const { systems: ups, uncatalogued } = writeUpsBySystem(evidence, (id) => index.records[id]?.name);
  const lgUps = ups.find((u) => u.id === LG);
  const expected = new Set(Object.values(evidence).flat().filter((w) => w.components.some((c) => c.id === LG)).map((w) => w.url)).size;
  check('write-ups per system counts distinct write-ups (LangGraph)', !!lgUps && lgUps.writeUps.length === expected && expected > 0, `${lgUps?.writeUps.length} vs ${expected}`);
  check('write-ups use the catalog name, not the write-up\'s wording', lgUps?.name === index.records[LG].name);
  const nulls = Object.values(evidence).flat().flatMap((w) => w.components).filter((c) => !c.id).length;
  check('components without a catalog id are counted apart, never grouped as one system', uncatalogued === nulls && ups.every((u) => !!u.id), `${uncatalogued} vs ${nulls}`);
}

// usage per system (spec 0014)
{
  const agg = aggregate(sample, index);
  const lg = agg.systems.find((s) => s.id === LG)!;
  check('usedWith lists systems sharing 2+ repos, highest first, at most 5', !!lg.usedWith && lg.usedWith.length <= 5 && lg.usedWith[0].id === CHROMA && lg.usedWith[0].repos === 3 && lg.usedWith.every((u, i, a) => u.repos >= 2 && (i === 0 || a[i - 1].repos >= u.repos)), JSON.stringify(lg.usedWith));
  const once = new Map<string, number>();
  for (const r of sample.filter((r) => r.systems.length >= 2 && r.systems.includes(LG))) for (const id of r.systems) if (id !== LG) once.set(id, (once.get(id) ?? 0) + 1);
  const singles = [...once.entries()].filter(([, c]) => c === 1).map(([id]) => id);
  check('usedWith omits systems that share only 1 repo', singles.length > 0 && singles.every((id) => !lg.usedWith!.some((u) => u.id === id)), singles.join(','));
  const names: WildData['names'] = {};
  for (const s of agg.systems) names[s.id] = { name: s.name, layer: s.layer };
  const data = { available: true, collectedAt: '2026-12-02', counts: { stacks: 5 }, ...agg, repos: [], names } as unknown as WildData;
  const ups = writeUpsBySystem(evidence, (id) => index.records[id]?.name).systems;
  const u = usageFor(LG, data, ups);
  check('usageFor: count, share, sample size, date and examples', u.sampled && u.repos === 4 && u.share === 0.8 && u.sampleSize === 5 && u.collectedAt === '2026-12-02' && u.examples.length === 3, JSON.stringify(u).slice(0, 200));
  check('usageFor: rank within the layer', u.rankInLayer?.rank === 1 && u.rankInLayer.of >= 1, JSON.stringify(u.rankInLayer));
  check('usageFor: usedWith carries catalog names', u.usedWith[0]?.name === index.records[CHROMA].name);
  check('usageFor: cited write-ups come along', u.writeUps.length > 0 && u.writeUps.every((w) => w.url.startsWith('http')));
  const absent = usageFor('no-such--id', data, ups);
  check('usageFor: a system not in the sample is a zero, not unknown', absent.sampled && absent.repos === 0 && absent.rankInLayer === null && absent.writeUps.length === 0);
  const none = usageFor(LG, { available: false }, ups);
  check('usageFor: no sample in this build → sampled false, write-ups kept', !none.sampled && none.repos === 0 && none.writeUps.length === u.writeUps.length);
}

if (failures) {
  console.error(`${failures} stacks-in-use test(s) failed`);
  process.exit(1);
}
console.log('all stacks-in-use tests passed');

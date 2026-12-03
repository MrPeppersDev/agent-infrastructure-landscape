<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // /stacks: which catalogued systems real projects use together (spec 0003).
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { base } from '$app/paths';
  import { LAYER_LABEL, type WildFile, type WildData } from '../../../../mcp/src/wild';

  type WriteUpRow = { id: string; name: string; writeUps: { company: string; title: string; url: string; date: string | null; publisher: string }[] };
  let { data }: { data: { wild: WildFile; writeUps: { total: number; bySystem: WriteUpRow[]; uncatalogued: number } } } = $props();

  const wild = $derived(data.wild.available ? (data.wild as WildData) : null);
  const name = (id: string) => wild?.names[id]?.name ?? id;
  const pct = (x: number) => `${Math.round(x * 100)}%`;
  const day = (iso: string) => iso.slice(0, 10);

  const LAYER_ORDER = ['framework', 'orchestration', 'model', 'gateway', 'serving', 'memory', 'vectors', 'graph', 'embeddings', 'tools', 'sandbox', 'browser', 'voice', 'observability', 'guardrails', 'other'];
  const byLayer = $derived.by(() => {
    if (!wild) return [];
    const groups = new Map<string, WildData['systems']>();
    for (const s of wild.systems) groups.set(s.layer, [...(groups.get(s.layer) ?? []), s]);
    return LAYER_ORDER.filter((l) => groups.has(l)).map((l) => ({ layer: l, systems: groups.get(l)!.slice(0, 5) }));
  });
  const maxRepos = $derived(wild?.systems[0]?.repos ?? 1);
</script>

<SeoHead
  title="Stacks in use — what real AI agent projects combine"
  description="Which agent frameworks, models, memory layers, vector stores and observability tools public open-source agent projects actually use together, and which appear in published production write-ups. Sample, method and date on the page."
  path="/stacks"
/>

<main class="page">
  <h1>Stacks in use</h1>
  <p class="lede">
    Which catalogued systems real projects use together, from two kinds of public evidence: the dependency files of a
    sample of open-source AI agent projects on GitHub, and published production write-ups. It shows what's common, not
    what's best. Picks elsewhere on this site rank on fit; adoption only breaks ties.
  </p>

  {#if wild}
    <p class="meta">
      Sample: <strong>{wild.counts.stacks}</strong> public GitHub repositories that use 2 or more catalogued systems, out of
      {wild.counts.fetched} fetched ({wild.counts.withMatch} used at least one). Repositories tagged
      {wild.method.topics.map((t) => `“${t}”`).join(', ')}, with at least {wild.method.minStars} stars and a push in the last
      {Math.round(wild.method.pushedWithinDays / 30)} months. Collected {day(wild.collectedAt)}.
      {#if wild.counts.errors}{wild.counts.errors} repositories couldn't be read.{/if}
      <a href="#method">Method and limits</a>.
    </p>

    <h2 id="by-layer">Most used, by layer</h2>
    <p class="note">Share of the sampled stack repositories that use each system.</p>
    <div class="layers">
      {#each byLayer as g (g.layer)}
        <section class="layer">
          <h3>{LAYER_LABEL(g.layer)}</h3>
          <ol>
            {#each g.systems as s (s.id)}
              <li>
                <a href="{base}/systems/{s.id}">{s.name}</a>
                <span class="bar" style="width: {Math.max(4, (s.repos / maxRepos) * 100)}%"></span>
                <span class="num">{s.repos} · {pct(s.share)}</span>
              </li>
            {/each}
          </ol>
        </section>
      {/each}
    </div>

    <h2 id="together">Used together</h2>
    {#if wild.pairs.length}
      <p class="note">
        Systems from different layers that appear in the same repository at least 3 times. Lift compares that with chance:
        2.0 means twice as often as their separate shares predict. It describes this sample, not a recommendation.
      </p>
      <table>
        <thead><tr><th>Systems</th><th class="num">Repositories</th><th class="num">Lift</th></tr></thead>
        <tbody>
          {#each wild.pairs as p (p.a + p.b)}
            <tr>
              <td><a href="{base}/systems/{p.a}">{name(p.a)}</a> + <a href="{base}/systems/{p.b}">{name(p.b)}</a></td>
              <td class="num">{p.repos}</td>
              <td class="num">{p.lift.toFixed(2)}</td>
            </tr>
          {/each}
        </tbody>
      </table>
    {:else}
      <p class="none">No pair of systems appears together in 3 or more sampled repositories yet.</p>
    {/if}

    <h2 id="shapes">Common stack shapes</h2>
    {#if wild.shapes.length}
      <p class="note">The exact set of framework, durable execution, model, memory, vector store and observability systems a repository uses, when 2 or more repositories share it.</p>
      <ul class="shapes">
        {#each wild.shapes as sh (JSON.stringify(sh.systems))}
          <li>
            <span class="count">{sh.repos} repos</span>
            {#each Object.entries(sh.systems) as [layer, id] (layer)}
              <span class="chip"><small>{LAYER_LABEL(layer)}</small> <a href="{base}/systems/{id}">{name(id)}</a></span>
            {/each}
            <span class="ex">e.g. {sh.examples.join(', ')}</span>
          </li>
        {/each}
      </ul>
    {:else}
      <p class="none">No stack shape is shared by 2 or more sampled repositories yet.</p>
    {/if}
  {:else}
    <p class="none">
      The open-source sample isn't available in this build ({data.wild.available ? '' : data.wild.reason}). The live site
      collects it weekly. The production write-ups below are always included.
    </p>
  {/if}

  <h2 id="production">In production write-ups</h2>
  <p class="note">
    Systems named in the {data.writeUps.total} production write-ups the catalog cites: company engineering blogs, vendor case
    studies and conference talks, each linked. Vendor case studies are written by the vendor and say so.
    {data.writeUps.uncatalogued} components in them are tools the catalog doesn't track (helpdesks, chat apps, in-house
    models) and aren't counted here.
  </p>
  <table>
    <thead><tr><th>System</th><th class="num">Write-ups</th><th>Examples</th></tr></thead>
    <tbody>
      {#each data.writeUps.bySystem.slice(0, 25) as s (s.id)}
        <tr>
          <td><a href="{base}/systems/{s.id}">{s.name}</a></td>
          <td class="num">{s.writeUps.length}</td>
          <td class="ups">
            {#each s.writeUps.slice(0, 3) as w (w.url)}
              <a href={w.url} rel="noopener" title={w.title}>{w.company}{w.date ? ` (${w.date})` : ''}</a>
            {/each}
          </td>
        </tr>
      {/each}
    </tbody>
  </table>

  {#if wild}
    <h2 id="projects">Sampled projects</h2>
    <p class="note">The most-starred sampled repositories using 2 or more catalogued systems, with what they use.</p>
    <table>
      <thead><tr><th>Repository</th><th class="num">Stars</th><th>Systems</th></tr></thead>
      <tbody>
        {#each wild.repos.slice(0, 60) as r (r.fullName)}
          <tr>
            <td><a href={r.url} rel="noopener">{r.fullName}</a></td>
            <td class="num">{r.stars.toLocaleString('en-US')}</td>
            <td>{r.systems.map(name).join(', ')}</td>
          </tr>
        {/each}
      </tbody>
    </table>
  {/if}

  <h2 id="method">Method and limits</h2>
  <ul class="method">
    <li>
      <strong>Open-source sample.</strong> GitHub's repository search, by topic, sorted by stars. Forks, archived
      repositories and the repositories of catalogued systems themselves are left out. For each repository, the
      dependency files up to two folders deep (<code>package.json</code>, <code>requirements*.txt</code>,
      <code>pyproject.toml</code>, MCP configs) are matched to catalog records with the same parser and package list as
      the <a href="{base}/check">stack check</a>. Collected weekly.
    </li>
    <li>
      <strong>What it can't see.</strong> Private and production code, services used without a package (hosted APIs called
      over plain HTTP), and anything outside the catalog. Popular public projects aren't typical projects, and the topic
      list shapes the sample (for example, “rag” pulls in retrieval-heavy projects).
    </li>
    <li>
      <strong>One package, one record.</strong> A provider's SDK counts as that provider's model family (the
      <code>openai</code> package counts as the OpenAI GPT family), even when a project only uses its embeddings.
    </li>
    <li>
      <strong>Production write-ups</strong> are curated by hand from public sources and listed with their publisher.
      Each component is named in the write-up itself.
    </li>
    <li>The data is at <a href="{base}/api/stacks-in-use.json">/api/stacks-in-use.json</a>.</li>
  </ul>
</main>

<style>
  .page { max-width: 1100px; margin: 0 auto; padding: 24px 16px 64px; color: #c9d1d9; line-height: 1.55; }
  h1 { margin: 0 0 8px; font-size: 28px; color: #f0f6fc; }
  h2 { margin: 36px 0 6px; font-size: 20px; color: #f0f6fc; }
  h3 { margin: 0 0 6px; font-size: 14px; color: #f0f6fc; }
  a { color: #58a6ff; }
  .lede, .meta, .note, .none { color: #8b949e; }
  .note { font-size: 14px; margin: 0 0 10px; }
  .layers { display: grid; grid-template-columns: repeat(auto-fill, minmax(260px, 1fr)); gap: 12px; }
  .layer { border: 1px solid #21262d; border-radius: 8px; padding: 10px 12px; }
  .layer ol { margin: 0; padding: 0; list-style: none; }
  .layer li { display: grid; grid-template-columns: 1fr auto; gap: 2px 8px; font-size: 14px; margin-bottom: 6px; }
  .layer .bar { grid-column: 1 / -1; height: 4px; background: #1f6feb; border-radius: 2px; }
  .num { text-align: right; font-variant-numeric: tabular-nums; color: #8b949e; white-space: nowrap; }
  table { border-collapse: collapse; width: 100%; font-size: 14px; }
  th, td { text-align: left; padding: 6px 10px; border-bottom: 1px solid #21262d; vertical-align: top; }
  th { color: #8b949e; font-weight: 500; }
  td.ups a { margin-right: 10px; white-space: nowrap; }
  .shapes { list-style: none; padding: 0; margin: 0; }
  .shapes li { padding: 8px 0; border-bottom: 1px solid #21262d; display: flex; flex-wrap: wrap; gap: 6px; align-items: center; }
  .count { font-weight: 600; color: #f0f6fc; min-width: 70px; }
  .chip { border: 1px solid #30363d; border-radius: 12px; padding: 2px 8px; font-size: 13px; }
  .chip small { color: #8b949e; }
  .ex { color: #6e7681; font-size: 12px; }
  .method li { margin-bottom: 8px; }
  @media (max-width: 640px) { table { font-size: 13px; } th, td { padding: 6px; } }
</style>

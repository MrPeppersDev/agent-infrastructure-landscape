<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // Landing page (spec 0015, ADR-0006): what the catalog is, the tasks it
  // answers, a little live evidence, and how to use it from tools. The
  // full table lives at /catalog; old /?… links are sent there.
  import { onMount } from 'svelte';
  import { goto } from '$app/navigation';
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { REPO } from '$lib/history';

  type Usage =
    | { sampled: true; collectedAt: string; sampleSize: number; top: { layer: string; id: string; name: string; repos: number }[] }
    | { sampled: false };
  let {
    data
  }: {
    data: {
      silos: { id: string; name: string; tagline: string; count: number }[];
      cited: number;
      notActive: number;
      usage: Usage;
      writeUpCount: number;
      changes: { date: string; id: string; name: string; type: string; note: string; source: string | null }[];
    };
  } = $props();

  const stats = $derived(page.data.stats as { records: number; dataAsOf: string });
  const n = (x: number) => x.toLocaleString('en-US');

  // Links made before the table moved: /?q=…, /?product=…, /#… (spec R9).
  onMount(() => {
    const { search, hash } = window.location;
    if (search || hash) goto(`${base}/catalog${search}${hash}`, { replaceState: true });
  });

  const tasks = [
    { href: '/build', title: 'Plan a whole stack', text: 'Say what you are building. Get one cited pick per layer, the runners-up, the risks, a monthly cost and a stack.yml.' },
    { href: '/choose', title: 'Pick one component', text: 'Answer a few questions about a framework, memory layer, vector store, model or gateway. Get three cited picks side by side.' },
    { href: '/check', title: 'Check the stack you run', text: 'Paste a package.json, requirements.txt or MCP config. See which dependencies are archived, acquired, renamed or stale.' },
    { href: '/compare', title: 'Compare two systems', text: 'Put two systems next to each other, fact by fact, with the source for each.' },
    { href: '/costs', title: 'Estimate the monthly bill', text: 'Price memory layers and vector stores for your workload from the vendors’ published list prices.' },
    { href: '/catalog', title: 'Browse everything', text: 'Every system in one table, with filters for layer, lifecycle, licence and more.' }
  ];
  const TYPE_LABEL: Record<string, string> = { acquired: 'Acquired', dead: 'Shut down', deprecated: 'Deprecated', archived: 'Archived' };
</script>

<SeoHead
  title="AI Agent Stack — choose and check the parts of an AI agent ({n(stats.records)} systems, cited)"
  description="A cited catalog of {n(stats.records)} AI agent systems: frameworks, models, memory layers, vector stores, gateways, evals and more. Plan a stack, pick a component, check your dependencies and estimate cost."
  path="/"
  ogType="website"
/>

<div class="page">
  <header class="hero">
    <h1>Choose and check the parts of an AI agent stack</h1>
    <p class="lede">
      A catalog of {n(stats.records)} agent frameworks, models, memory layers, vector stores, gateways and tools. Facts link to their
      sources, and every system shows whether it is still maintained. Free, and no vendor pays to be listed.
    </p>
    <p class="sub">New to agents? Read <a href="{base}/guide">what goes into an AI agent</a>.</p>
    <p class="cta">
      <a class="btn primary" href="{base}/build">Plan a stack</a>
      <a class="btn" href="{base}/check">Check my stack</a>
      <a class="btn" href="{base}/catalog">Browse the catalog</a>
    </p>
    <ul class="facts" aria-label="Catalog at a glance">
      <li><strong>{n(stats.records)}</strong> systems</li>
      <li><strong>{n(data.cited)}</strong> facts with a cited source</li>
      <li><strong>{n(data.notActive)}</strong> flagged as acquired, archived, stale or shut down</li>
      <li>data as of <strong>{stats.dataAsOf}</strong></li>
    </ul>
  </header>

  <section aria-labelledby="h-tasks">
    <h2 id="h-tasks">What do you want to do?</h2>
    <div class="grid">
      {#each tasks as t}
        <a class="card" href="{base}{t.href}">
          <strong>{t.title}</strong>
          <span>{t.text}</span>
        </a>
      {/each}
    </div>
  </section>

  <section aria-labelledby="h-layers">
    <h2 id="h-layers">Browse by area</h2>
    <p class="sub">An agent is built from several kinds of system. Each area has its own catalog, with the columns and tools that matter for it.</p>
    <div class="grid" id="silos">
      {#each data.silos as s}
        <a class="card" href="{base}/catalogs/{s.id}">
          <strong>{s.name} <span class="count">{n(s.count)}</span></strong>
          <span>{s.tagline}</span>
        </a>
      {/each}
    </div>
  </section>

  <section aria-labelledby="h-usage" id="usage">
    <h2 id="h-usage">What real projects use</h2>
    {#if data.usage.sampled}
      <p class="sub">
        The most common system in each layer among {n(data.usage.sampleSize)} public open-source agent projects, read from their dependency
        files on {data.usage.collectedAt}. This is a sample of public GitHub projects, not market share, and it isn't a reason to pick.
      </p>
      <ul class="rows">
        {#each data.usage.top as t}
          <li><span class="k">{t.layer}</span> <a href="{base}/systems/{t.id}">{t.name}</a> <span class="muted">{t.repos} of {n(data.usage.sampleSize)} projects</span></li>
        {/each}
      </ul>
    {:else}
      <p class="sub">The sample of public open-source projects isn't available in this build.</p>
    {/if}
    <p>
      <a href="{base}/stacks">See the combinations, the sampled projects and the method</a>, plus {n(data.writeUpCount)} cited production
      write-ups.
    </p>
  </section>

  {#if data.changes.length}
    <section aria-labelledby="h-changes" id="recent">
      <h2 id="h-changes">Recently acquired, archived or shut down</h2>
      <p class="sub">Dates are when the catalog recorded the change; the note gives the date of the event where the source states one.</p>
      <ul class="rows">
        {#each data.changes as c}
          <li>
            <span class="k">{c.date}</span>
            <a href="{base}/systems/{c.id}">{c.name}</a>
            <span class="tag">{TYPE_LABEL[c.type] ?? c.type}</span>
            <span class="muted">{c.note}</span>
            {#if c.source}<a class="src" href={c.source} rel="nofollow noopener">source</a>{/if}
          </li>
        {/each}
      </ul>
      <p><a href="{base}/changes">Everything that changed</a></p>
    </section>
  {/if}

  <section aria-labelledby="h-trust">
    <h2 id="h-trust">Where the facts come from</h2>
    <ul class="plain">
      <li>Facts cite their source, and the catalog prefers primary ones: the vendor's own page, the official repository or registry, or a paper. Where nothing was checked, the cell says so.</li>
      <li>Lifecycle is checked against repositories and announcements. The newest verification in this build is dated {stats.dataAsOf}.</li>
      <li>Listing is free and can't be bought. Adoption is shown, and is never the reason for a pick.</li>
      <li>Found a mistake? Every system page has a "correct this" link, and <a href="{base}/vendors">vendors can fix their own listing</a>.</li>
    </ul>
    <p><a href="{base}/about">How the catalog is built</a> · <a href="{base}/data">Data, API and licence</a></p>
  </section>

  <section aria-labelledby="h-tools">
    <h2 id="h-tools">Use it from your tools</h2>
    <div class="grid">
      <a class="card" href="{base}/agents">
        <strong>A rule for your coding agent</strong>
        <span>One section in AGENTS.md or CLAUDE.md. The agent then checks each AI package against the catalog before adding it. Nothing to install.</span>
      </a>
      <a class="card" href="{REPO}/tree/main/mcp">
        <strong>MCP server</strong>
        <span>Let a coding agent look up systems, check a stack and plan one, with citations, from inside your editor.</span>
      </a>
      <a class="card" href="{REPO}#use-it-in-ci-github-action">
        <strong>GitHub Action</strong>
        <span>Fail a pull request, or just comment, when a dependency in your agent stack is archived, acquired or stale.</span>
      </a>
      <a class="card" href="{base}/data">
        <strong>JSON API and feeds</strong>
        <span>Static JSON for every system, list and change, plus RSS feeds. CC-BY-4.0.</span>
      </a>
    </div>
  </section>
</div>

<style>
  .page { max-width: 1040px; margin: 0 auto; padding: 28px 16px 72px; color: #c9d1d9; line-height: 1.55; }
  .hero { padding: 20px 0 8px; }
  h1 { margin: 0 0 12px; font-size: clamp(28px, 5vw, 42px); line-height: 1.15; color: #f0f6fc; text-wrap: balance; }
  h2 { margin: 44px 0 6px; font-size: 22px; color: #f0f6fc; }
  a { color: #58a6ff; }
  .lede { max-width: 720px; font-size: 18px; color: #c9d1d9; margin: 0 0 18px; }
  .sub { max-width: 760px; color: #8b949e; margin: 0 0 14px; }
  .cta { display: flex; flex-wrap: wrap; gap: 10px; margin: 0 0 18px; }
  .btn { display: inline-block; padding: 10px 18px; border: 1px solid #30363d; border-radius: 8px; background: #161b22; color: #f0f6fc; text-decoration: none; font-weight: 600; }
  .btn:hover { border-color: #58a6ff; }
  .btn.primary { background: #1f6feb; border-color: #1f6feb; }
  .btn.primary:hover { background: #388bfd; }
  .facts { display: flex; flex-wrap: wrap; gap: 6px 22px; list-style: none; padding: 0; margin: 0; color: #8b949e; font-size: 14px; }
  .facts strong { color: #f0f6fc; font-variant-numeric: tabular-nums; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(280px, 1fr)); gap: 12px; }
  .card { display: grid; gap: 4px; align-content: start; padding: 14px 16px; border: 1px solid #30363d; border-radius: 10px; background: #161b22; text-decoration: none; }
  .card:hover { border-color: #58a6ff; }
  .card strong { color: #58a6ff; font-size: 16px; }
  .card span { color: #c9d1d9; font-size: 14px; }
  .card .count { color: #8b949e; font-size: 13px; font-weight: 400; margin-left: 4px; font-variant-numeric: tabular-nums; }
  .rows { list-style: none; padding: 0; margin: 0 0 12px; border-top: 1px solid #21262d; }
  .rows li { display: flex; flex-wrap: wrap; gap: 4px 10px; align-items: baseline; padding: 9px 0; border-bottom: 1px solid #21262d; }
  .rows .k { flex: 0 0 150px; color: #8b949e; font-size: 14px; font-variant-numeric: tabular-nums; }
  .rows a { font-weight: 600; }
  .rows .src { font-weight: 400; font-size: 13px; }
  .muted { color: #8b949e; font-size: 14px; }
  .tag { font-size: 12px; padding: 1px 7px; border: 1px solid #30363d; border-radius: 999px; color: #d29922; }
  .plain { padding-left: 20px; max-width: 800px; }
  .plain li { margin-bottom: 8px; }
  @media (max-width: 560px) {
    .rows .k { flex-basis: 100%; }
    .btn { flex: 1 1 auto; text-align: center; }
  }
</style>

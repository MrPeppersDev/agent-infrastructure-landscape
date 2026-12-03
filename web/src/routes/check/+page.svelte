<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // /check — "Is anything in my stack archived, acquired or stale?"
  //
  // Paste a package.json, requirements.txt, pyproject.toml or MCP client
  // config. The same parser + matcher as the MCP `check_stack` tool and
  // the `landscape check` CLI (mcp/src/stack-check.ts) runs in the
  // browser against data/stack-index.json, so pasted manifests never
  // leave the page.

  import { base } from '$app/paths';
  import { onMount } from 'svelte';
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { auditSheet, sheetToCsv, sheetToMarkdown } from '../../../../mcp/src/procurement';
  import { SITE_URL } from '$lib/site';
  import {
    checkManifest,
    STATUS_LABEL,
    LICENCE_LABEL,
    type StackIndex,
    type StackReport,
    type ManifestFormat
  } from '../../../../mcp/src/stack-check';
  import indexRaw from '../../../../data/stack-index.json';

  const index = indexRaw as unknown as StackIndex;

  let { data }: { data: { replacements: Record<string, { id: string; name: string; why: string[] }[]>; links: Record<string, string[]>; migrations: string[] } } = $props();
  const hasMigration = $derived(new Set(data.migrations));

  const SAMPLES: Record<string, { label: string; filename: string; text: string }> = {
    pkg: {
      label: 'package.json',
      filename: 'package.json',
      text: JSON.stringify(
        {
          name: 'my-agent',
          dependencies: {
            flowise: '^3.1.0',
            '@mastra/core': '^1.0.0',
            mem0ai: '^2.2.0',
            ai: '^5.0.0',
            chromadb: '^3.0.0'
          },
          devDependencies: { '@modelcontextprotocol/server-memory': 'latest' }
        },
        null,
        2
      )
    },
    req: {
      label: 'requirements.txt',
      filename: 'requirements.txt',
      text: 'autogen-agentchat==0.7.5\nlangchain>=0.3\nlangmem\ngraphiti-core\nsemantic-kernel\nqdrant-client\n'
    },
    mcp: {
      label: 'MCP config',
      filename: '.mcp.json',
      text: JSON.stringify(
        {
          mcpServers: {
            memory: { command: 'npx', args: ['-y', '@modelcontextprotocol/server-memory'] },
            mem0: { command: 'uvx', args: ['mem0-mcp'] },
            graphiti: { command: 'docker', args: ['run', '-i', '--rm', 'zepai/knowledge-graph-mcp'] }
          }
        },
        null,
        2
      )
    }
  };

  let text = $state('');
  let filename = $state('');
  let format = $state<'' | ManifestFormat>('');
  let showAll = $state(false);
  let report = $state<StackReport | null>(null);

  function run() {
    report = text.trim()
      ? checkManifest(text, index, { filename: filename || undefined, format: format || undefined, replacements: data.replacements, links: data.links })
      : null;
  }

  function loadSample(key: string) {
    const s = SAMPLES[key];
    text = s.text;
    filename = s.filename;
    format = '';
    run();
  }

  async function onFile(e: Event) {
    const input = e.currentTarget as HTMLInputElement;
    const f = input.files?.[0];
    if (!f) return;
    filename = f.name;
    text = await f.text();
    run();
  }

  async function onDrop(e: DragEvent) {
    e.preventDefault();
    const f = e.dataTransfer?.files?.[0];
    if (!f) return;
    filename = f.name;
    text = await f.text();
    run();
  }

  const TONE: Record<string, string> = {
    dead: 'bad',
    archived: 'bad',
    deprecated: 'bad',
    maintenance: 'warn',
    inactive: 'warn',
    stale: 'warn',
    acquired: 'warn',
    renamed: 'info',
    'research-code': 'info',
    active: 'ok'
  };

  const shown = $derived(report ? (showAll ? report.matched : report.attention) : []);

  // ---- permalinks -----------------------------------------------------------
  // A result link carries only the dependency names (npm:x, pypi:y…), in the
  // URL fragment, which browsers never send to a server.
  const depKey = (d: { ecosystem: string; name: string }) => (d.ecosystem === 'unknown' ? d.name : `${d.ecosystem}:${d.name}`);
  const permalink = $derived.by(() => {
    if (!report) return '';
    const deps = [...report.matched.map((f) => f.dependency), ...report.unmatched];
    const origin = typeof location === 'undefined' ? '' : location.origin;
    return `${origin}${base}/check#deps=${encodeURIComponent(deps.map(depKey).join(','))}`;
  });
  let copied = $state('');
  async function copy(what: 'link' | 'md') {
    const textOut = what === 'link' ? permalink : markdown();
    try {
      await navigator.clipboard.writeText(textOut);
      copied = what;
      setTimeout(() => (copied = ''), 1800);
    } catch {
      prompt('Copy this:', textOut);
    }
  }
  function markdown(): string {
    if (!report) return '';
    const site = `https://mrpeppersdev.github.io/agent-infrastructure-landscape`;
    const lines = [`**Stack check:** ${report.attention.length} of ${report.matched.length} catalogued dependencies need attention ([details](${permalink}))`, ''];
    for (const f of report.attention) {
      const alts = (f.replacements ?? []).map((a) => `[${a.name}](${site}/systems/${a.id})`).join(', ');
      lines.push(`- \`${f.dependency.name}\` → [${f.record.name}](${site}/systems/${f.recordId}): **${STATUS_LABEL[f.record.status]}**${f.record.note ? ` (${f.record.note})` : ''}${alts ? `. Consider: ${alts}` : ''}`);
    }
    return lines.join('\n');
  }
  // ---- watch my stack: an OPML bundle of the per-system change feeds ---------
  function downloadYaml() {
    if (!report) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([report.audit.stackYaml], { type: 'text/yaml' }));
    a.download = 'stack.yml';
    a.click();
  }
  // Security-review sheet for the checked stack (#366 follow-up). The page
  // ships only the stack index, so the buyer cells are fetched per system
  // from /api/systems/<id>.json when asked for.
  let sheetState = $state<'idle' | 'busy' | 'error'>('idle');
  async function downloadSheet(fmt: 'csv' | 'md') {
    if (!report) return;
    sheetState = 'busy';
    try {
      const ids = [...new Set(report.matched.map((f) => f.recordId))];
      const records = await Promise.all(
        ids.map((id) => fetch(`${base}/api/systems/${id}.json`).then((r) => (r.ok ? r.json() : Promise.reject(new Error(`${id}: HTTP ${r.status}`)))))
      );
      const sheet = auditSheet(report, records as never, SITE_URL);
      const a = document.createElement('a');
      a.href = URL.createObjectURL(new Blob([fmt === 'csv' ? sheetToCsv(sheet) : sheetToMarkdown(sheet)], { type: fmt === 'csv' ? 'text/csv' : 'text/markdown' }));
      a.download = `security-review-sheet.${fmt}`;
      a.click();
      URL.revokeObjectURL(a.href);
      sheetState = 'idle';
    } catch {
      sheetState = 'error';
    }
  }
  function downloadOpml() {
    if (!report) return;
    const site = `https://mrpeppersdev.github.io/agent-infrastructure-landscape`;
    const esc = (x: string) => x.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!);
    const seen = new Set<string>();
    const outlines = report.matched
      .filter((f) => !seen.has(f.recordId) && seen.add(f.recordId))
      .map((f) => `    <outline type="rss" text="${esc(f.record.name)}" title="${esc(f.record.name)}" xmlUrl="${site}/feeds/${f.recordId}.xml" htmlUrl="${site}/systems/${f.recordId}"/>`);
    const opml = `<?xml version="1.0" encoding="UTF-8"?>\n<opml version="2.0">\n  <head><title>My AI stack — catalog changes</title></head>\n  <body>\n  <outline text="My AI stack">\n${outlines.join('\n')}\n  </outline>\n  </body>\n</opml>\n`;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([opml], { type: 'text/x-opml' }));
    a.download = 'my-ai-stack.opml';
    a.click();
    URL.revokeObjectURL(a.href);
  }

  onMount(() => {
    const m = location.hash.match(/deps=([^&]*)/);
    if (m) {
      text = decodeURIComponent(m[1]).split(',').join('\n');
      format = 'list';
      run();
    }
  });
</script>

<SeoHead
  title="Check your AI stack — archived, acquired or stale dependencies"
  description="Paste a package.json, requirements.txt, pyproject.toml or MCP config to see which AI agent dependencies are archived, deprecated, acquired, renamed or stale."
  path="/check"
/>

<main class="page">
  <header>
    <h1>Check your stack</h1>
    <p class="lede">
      Paste a <code>package.json</code>, <code>requirements.txt</code>, <code>pyproject.toml</code> or an MCP
      client config. You'll see which agent frameworks, memory layers, vector stores and MCP servers in it are
      <strong>archived, deprecated, in maintenance mode, acquired, renamed or stale</strong>, with the evidence
      for each. It runs entirely in your browser; nothing you paste is sent anywhere.
    </p>
  </header>

  <section class="input">
    <div class="samples">
      Try a sample:
      {#each Object.entries(SAMPLES) as [key, s] (key)}
        <button type="button" onclick={() => loadSample(key)}>{s.label}</button>
      {/each}
      <label class="file">
        or open a file <input type="file" onchange={onFile} />
      </label>
    </div>
    <textarea
      bind:value={text}
      ondragover={(e) => e.preventDefault()}
      ondrop={onDrop}
      oninput={() => (report = null)}
      rows="12"
      spellcheck="false"
      placeholder={'{\n  "dependencies": { "flowise": "^3.1.0", "mem0ai": "^2.2.0" }\n}\n\n…or requirements.txt lines, pyproject.toml, an MCP config, or one package per line (npm:/pypi: optional)'}
      aria-label="Manifest contents"
    ></textarea>
    <div class="controls">
      <label>
        Format
        <select bind:value={format}>
          <option value="">Auto-detect</option>
          <option value="package.json">package.json</option>
          <option value="requirements.txt">requirements.txt</option>
          <option value="pyproject.toml">pyproject.toml</option>
          <option value="mcp-config">MCP config</option>
          <option value="stack.yml">stack.yml</option>
          <option value="list">One package per line</option>
        </select>
      </label>
      <button type="button" class="primary" onclick={run} disabled={!text.trim()}>Check stack</button>
    </div>
  </section>

  {#if report}
    <section class="results" aria-live="polite">
      <p class="summary">
        <strong>{report.dependencyCount}</strong> dependencies ({report.format}) ·
        <strong>{report.matched.length}</strong> in the catalog ·
        <strong class:alert={report.attention.length > 0}>{report.attention.length}</strong> need attention
      </p>

      <div class="share">
        <button type="button" onclick={() => copy('link')}>{copied === 'link' ? 'Copied ✓' : 'Copy link to this result'}</button>
        <button type="button" onclick={() => copy('md')}>{copied === 'md' ? 'Copied ✓' : 'Copy as Markdown (for a PR)'}</button>
        {#if report.matched.length}
          <button type="button" onclick={downloadOpml} title="An OPML file of change feeds for every catalogued dependency; import it into any feed reader">Watch these {new Set(report.matched.map((f) => f.recordId)).size} systems (feeds)</button>
          <a class="stack-changes" rel="external" href="{base}/changes#ids={[...new Set(report.matched.map((f) => f.recordId))].join(',')}" title="The recorded changes to the systems in this stack, on one page you can bookmark">What changed in this stack →</a>
        {/if}
      </div>

      {#if report.attention.length === 0}
        <p class="clean">
          Nothing archived, deprecated, acquired or stale among the dependencies the catalog knows about.
        </p>
      {/if}

      <label class="toggle">
        <input type="checkbox" bind:checked={showAll} /> Also show catalogued dependencies that are fine ({report.matched.length - report.attention.length})
      </label>

      {#if shown.length}
        <ul class="findings">
          {#each shown as f (f.dependency.ecosystem + f.dependency.name)}
            {@const r = f.record}
            <li class="finding tone-{TONE[r.status]}">
              <div class="head">
                <span class="badge">{STATUS_LABEL[r.status]}</span>
                <code class="dep">{f.dependency.name}</code>
                <span class="arrow">→</span>
                <a href="{base}/systems/{f.recordId}">{r.name}</a>
              </div>
              {#if r.note}<p class="note">{r.note}</p>{/if}
              {#if r.context}<p class="ctx">{r.context}</p>{/if}
              {#if hasMigration.has(f.recordId)}
                <p class="alts"><a href="{base}/alternatives/{f.recordId}#migrate">Migration notes from the maintainers →</a></p>
              {/if}
              {#if f.replacements?.length}
                <p class="alts">
                  Consider instead:
                  {#each f.replacements as alt, j (alt.id)}<a href="{base}/systems/{alt.id}" title={alt.why.join('; ')}>{alt.name}</a>{j < f.replacements.length - 1 ? ', ' : ''}{/each}
                  · <a href="{base}/alternatives/{f.recordId}">more alternatives</a>
                </p>
              {/if}
              <p class="meta">
                {#if r.last_commit}<span>last commit {r.last_commit}</span>{/if}
                {#if r.license}<span>licence: {r.license}</span>{/if}
                {#if r.llm_lock}<span>model lock-in: {r.llm_lock}</span>{/if}
                {#if r.evidence}<a href={r.evidence} target="_blank" rel="noopener noreferrer">evidence ↗</a>{/if}
              </p>
            </li>
          {/each}
        </ul>
      {/if}

      {#if report.drift.length || report.noVersionData}
        <section class="audit drift">
          <h2>Version drift</h2>
          {#if report.drift.length}
            <ul class="plain">
              {#each report.drift as d (d.dependency.ecosystem + d.dependency.name)}
                <li><code>{d.dependency.name}</code> <code>{d.dependency.spec ?? ''}</code> → <a href="{base}/systems/{d.recordId}">{d.name}</a>: {d.note}</li>
              {/each}
            </ul>
          {/if}
          <p class="hint">
            Compared against the latest release the catalog records, not the registry; an open lower bound or "latest" gets no verdict.
            {#if report.noVersionData}{report.noVersionData} catalogued {report.noVersionData === 1 ? 'dependency has' : 'dependencies have'} no release version in the catalog, so no verdict was possible.{/if}
          </p>
        </section>
      {/if}

      {#if report.audit.layers.length}
        <section class="audit">
          <h2>Stack audit</h2>
          <p class="hint">
            Which layers of an agent stack these dependencies cover, by catalog section. Only catalogued dependencies count:
            a layer you run through a cloud console, or a package the catalog doesn't know, shows as not detected.
          </p>
          <table class="layers">
            <tbody>
              {#each report.audit.layers as l (l.layer)}
                <tr>
                  <th>{l.label}</th>
                  <td>{#each l.systems as s, i (s.id)}<a href="{base}/systems/{s.id}">{s.name}</a>{#if s.status !== 'active'} <span class="st">({STATUS_LABEL[s.status].toLowerCase()})</span>{/if}{i < l.systems.length - 1 ? ', ' : ''}{/each}</td>
                </tr>
              {/each}
            </tbody>
          </table>
          {#if report.audit.missing.length}
            <h3>Not detected</h3>
            <ul class="missing">
              {#each report.audit.missing as m (m.layer)}
                <li><strong>{m.label}</strong> — {m.role} <a href="{base}{m.choose}">choose one →</a></li>
              {/each}
            </ul>
          {/if}
          {#if report.audit.concentration.length}
            <h3>Vendor concentration</h3>
            <ul class="plain">
              {#each report.audit.concentration as c (c.vendor)}
                <li><strong>{c.vendor}</strong> covers {c.layers.length} layers ({c.layers.join(', ')}): {c.systems.join(', ')}</li>
              {/each}
            </ul>
          {/if}
          {#if report.audit.health.length || report.audit.healthUnknown}
            <h3>Maintainer health</h3>
            {#if report.audit.health.length}
              <ul class="plain">
                {#each report.audit.health as h (h.id)}
                  <li><a href="{base}/systems/{h.id}">{h.name}</a>: {h.why.join('; ')} <span class="n">(GitHub, as of {h.asOf})</span></li>
                {/each}
              </ul>
            {/if}
            {#if report.audit.healthUnknown}<p class="hint">{report.audit.healthUnknown} catalogued {report.audit.healthUnknown === 1 ? 'dependency has' : 'dependencies have'} no health data yet (the repo-health bot refreshes about 120 repos a day).</p>{/if}
          {/if}
          <h3>Licences</h3>
          <ul class="plain">
            {#each report.audit.licences as b (b.bucket)}
              <li>
                <strong>{LICENCE_LABEL[b.bucket]}</strong> ({b.systems.length}):
                {#each b.systems as s, i (s.id)}<span title={s.licence}>{s.name}{#if s.copyleft} <em>copyleft</em>{/if}{#if s.mixed} <em>mixed</em>{/if}</span>{i < b.systems.length - 1 ? ', ' : ''}{/each}
              </li>
            {/each}
          </ul>
          <div class="share">
            <button type="button" onclick={downloadYaml} title="The detected stack as stack.yml, one system per layer; check it again later or open it in the builder">Download stack.yml</button>
            <button type="button" class="sheet-csv" onclick={() => downloadSheet('csv')} disabled={sheetState === 'busy'} title="Attestations, data handling, encryption, SSO/RBAC, deployment, licence, SDKs, protocols, maturity, HQ and pricing for every catalogued system you use, each with its source">Security review sheet (CSV)</button>
            <button type="button" onclick={() => downloadSheet('md')} disabled={sheetState === 'busy'}>(Markdown)</button>
            {#if sheetState === 'error'}<span class="hint">Couldn't load the system data; try again.</span>{/if}
            <a class="go" href="{base}/build">Plan the missing layers in the builder →</a>
          </div>
        </section>
      {/if}

      {#if report.unmatched.length}
        <details class="unmatched">
          <summary>{report.unmatched.length} dependencies not in the catalog</summary>
          <p>
            {#each report.unmatched as d, i (d.ecosystem + d.name)}<code>{d.name}</code>{i < report.unmatched.length - 1 ? ', ' : ''}{/each}
          </p>
          <p class="hint">
            Missing an AI agent system that should be here? <a href="{base}/submit">Submit it</a>.
          </p>
        </details>
      {/if}

      <p class="footnote">
        Status comes from the catalog's verified lifecycle data (index built {report.indexGeneratedAt}). "Stale"
        means no commits in 12+ months on the repo the catalog tracks. Also available as the MCP tool
        <code>check_stack</code> and <code>landscape check &lt;file&gt;</code> on the CLI, for CI. The result link
        holds only package names, in the part of the URL that is never sent to a server. "Watch" downloads an OPML file of
        per-system <a href="{base}/data#feeds">change feeds</a> for your feed reader.
      </p>
    </section>
  {/if}
</main>

<style>
  .share { display: flex; flex-wrap: wrap; gap: 8px; margin: 4px 0 12px; }
  .share button { border: 1px solid #30363d; background: #161b22; color: #c9d1d9; border-radius: 6px; padding: 5px 10px; font: inherit; font-size: 13px; cursor: pointer; }
  .share button:hover { border-color: #58a6ff; }
  .page {
    max-width: 920px;
    margin: 0 auto;
    padding: 24px 16px 64px;
    color: #c9d1d9;
  }
  h1 {
    margin: 0 0 8px;
    font-size: 28px;
    color: #f0f6fc;
  }
  .lede {
    color: #8b949e;
    line-height: 1.55;
    margin: 0 0 20px;
  }
  code {
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 0.92em;
  }
  .samples {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    align-items: center;
    font-size: 13px;
    color: #8b949e;
    margin-bottom: 8px;
  }
  .samples button,
  .file {
    border: 1px solid #30363d;
    background: #161b22;
    color: #c9d1d9;
    border-radius: 999px;
    padding: 4px 12px;
    font: inherit;
    font-size: 13px;
    cursor: pointer;
  }
  .file input {
    display: none;
  }
  textarea {
    width: 100%;
    box-sizing: border-box;
    background: #0d1117;
    color: #c9d1d9;
    border: 1px solid #30363d;
    border-radius: 8px;
    padding: 12px;
    font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    font-size: 13px;
    line-height: 1.5;
    resize: vertical;
  }
  .controls {
    display: flex;
    justify-content: space-between;
    align-items: center;
    gap: 12px;
    margin-top: 10px;
    flex-wrap: wrap;
  }
  .controls label {
    font-size: 13px;
    color: #8b949e;
  }
  select {
    margin-left: 6px;
    background: #161b22;
    color: #c9d1d9;
    border: 1px solid #30363d;
    border-radius: 6px;
    padding: 4px 6px;
  }
  .primary {
    background: #1f6feb;
    border: 1px solid #1f6feb;
    color: #fff;
    border-radius: 6px;
    padding: 8px 16px;
    font: inherit;
    font-weight: 600;
    cursor: pointer;
  }
  .primary:disabled {
    opacity: 0.5;
    cursor: default;
  }
  .results {
    margin-top: 28px;
  }
  .summary {
    font-size: 15px;
  }
  .alert {
    color: #f85149;
  }
  .clean {
    color: #3fb950;
  }
  .audit { margin: 20px 0 8px; padding: 14px 16px; border: 1px solid #30363d; border-radius: 10px; background: #0f1419; }
  .audit h2 { font-size: 1.1rem; margin: 0 0 4px; }
  .audit h3 { font-size: 0.95rem; margin: 14px 0 4px; color: #e6edf3; }
  .audit .hint { color: #8b949e; font-size: 0.85rem; margin: 0 0 10px; }
  .audit .layers { border-collapse: collapse; font-size: 0.92rem; }
  .audit .layers th { text-align: left; color: #8b949e; font-weight: 500; padding: 3px 14px 3px 0; white-space: nowrap; vertical-align: top; }
  .audit .layers td { padding: 3px 0; }
  .audit .layers a, .audit .missing a, .audit .go { color: #58a6ff; text-decoration: none; }
  .audit .st { color: #d29922; font-size: 0.85em; }
  .audit .n { color: #6e7681; font-size: 0.82em; }
  .audit .missing, .audit .plain { margin: 0; padding-left: 1.2rem; font-size: 0.92rem; }
  .audit .missing li, .audit .plain li { margin: 2px 0; }
  .audit em { color: #d29922; font-style: normal; font-size: 0.85em; }
  .audit .share { margin: 12px 0 0; align-items: center; }
  .audit.drift code { font-size: 0.85em; background: #1f242b; padding: 1px 4px; border-radius: 4px; }
  .audit.drift a { color: #58a6ff; text-decoration: none; }
  .toggle {
    display: block;
    font-size: 13px;
    color: #8b949e;
    margin: 8px 0 16px;
  }
  .findings {
    list-style: none;
    padding: 0;
    margin: 0;
    display: grid;
    gap: 10px;
  }
  .finding {
    border: 1px solid #30363d;
    border-left-width: 4px;
    border-radius: 8px;
    padding: 10px 14px;
    background: #0d1117;
  }
  .tone-bad {
    border-left-color: #f85149;
  }
  .tone-warn {
    border-left-color: #d29922;
  }
  .tone-info {
    border-left-color: #58a6ff;
  }
  .tone-ok {
    border-left-color: #3fb950;
  }
  .head {
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    gap: 8px;
  }
  .badge {
    font-size: 11px;
    font-weight: 700;
    text-transform: uppercase;
    letter-spacing: 0.04em;
    padding: 2px 8px;
    border-radius: 999px;
    background: #21262d;
  }
  .tone-bad .badge {
    color: #f85149;
  }
  .tone-warn .badge {
    color: #d29922;
  }
  .tone-info .badge {
    color: #58a6ff;
  }
  .tone-ok .badge {
    color: #3fb950;
  }
  .dep {
    color: #f0f6fc;
  }
  .arrow {
    color: #6e7681;
  }
  .head a {
    color: #58a6ff;
  }
  .note,
  .ctx {
    margin: 6px 0 0;
    font-size: 14px;
  }
  .ctx {
    color: #8b949e;
  }
  .meta {
    margin: 6px 0 0;
    display: flex;
    flex-wrap: wrap;
    gap: 12px;
    font-size: 12px;
    color: #6e7681;
  }
  .meta a,
  .alts a {
    color: #58a6ff;
  }
  .alts {
    margin: 6px 0 0;
    font-size: 13px;
    color: #c9d1d9;
  }
  .unmatched {
    margin-top: 20px;
    font-size: 13px;
    color: #8b949e;
  }
  .unmatched code {
    color: #c9d1d9;
  }
  .hint a {
    color: #58a6ff;
  }
  .footnote {
    margin-top: 24px;
    font-size: 12px;
    color: #6e7681;
    line-height: 1.5;
  }
</style>

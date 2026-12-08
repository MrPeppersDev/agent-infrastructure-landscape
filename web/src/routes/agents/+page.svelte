<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // /agents: a rule that makes a coding agent check AI dependencies against
  // the catalog, and the per-package lookup the rule calls (spec 0017).
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { base } from '$app/paths';

  let { data } = $props();
  const SITE = 'https://mrpeppersdev.github.io/agent-infrastructure-landscape';
  const REPO = 'https://github.com/MrPeppersDev/agent-infrastructure-landscape';
  const RULE_URL = `${SITE}/rules/ai-dependencies.md`;
  const ECO: Record<string, string> = { npm: 'npm', pypi: 'PyPI', docker: 'Docker' };
  const cmd = (file: string) => (file.includes('/') ? `mkdir -p ${file.slice(0, file.lastIndexOf('/'))} && ` : '') + `curl -fsS ${RULE_URL} >> ${file}`;
  const pretty = (o: unknown) => JSON.stringify(o, null, 2);

  let copied = $state('');
  async function copy(kind: string, text: string) {
    try {
      await navigator.clipboard.writeText(text);
      copied = kind;
      setTimeout(() => (copied = ''), 1500);
    } catch {
      copied = '';
    }
  }
</script>

<SeoHead
  title="Make your coding agent check AI dependencies — AI Agent Stack"
  description="A short rule for AGENTS.md, CLAUDE.md or Copilot instructions. With it, a coding agent looks up each AI package in the catalog before adding it and stops on archived, acquired, deprecated or stale ones."
  path="/agents"
/>

<main class="page">
  <h1>Make your coding agent check AI dependencies</h1>
  <p class="lede">
    This page gives you a short rule to add to your repository. With it, a coding agent such as Claude Code or GitHub Copilot looks
    up each AI package in the catalog before adding or upgrading it. It stops and tells you when the package is archived,
    acquired, deprecated, renamed or stale, and offers live alternatives.
  </p>

  <h2 id="add">1. Add the rule</h2>
  <p>Run one command at the root of your repository, or copy the text from the next section. Nothing is installed.</p>
  {#each data.targets as t (t.file)}
    <div class="snippet">
      <div class="snippet-head">
        <span><strong>{t.tool}</strong> · <code>{t.file}</code></span>
        <button type="button" onclick={() => copy(t.file, cmd(t.file))}>{copied === t.file ? 'Copied' : 'Copy'}</button>
      </div>
      <pre><code>{cmd(t.file)}</code></pre>
      <p class="hint">{t.how} Where this file is read: <a href={t.source} rel="nofollow noopener">{new URL(t.source).hostname}</a>, checked {t.checked}.</p>
    </div>
  {/each}
  <p class="hint">
    Cursor: <a href="https://agents.md/" rel="nofollow noopener">agents.md</a> lists Cursor among the tools that read <code>AGENTS.md</code> (checked 2026-12-08).
    Cursor's own rule-file format is not covered here, because its documentation could not be read on that date.
  </p>

  <h2 id="rule">2. The rule</h2>
  <div class="snippet">
    <div class="snippet-head">
      <span><a href="{base}/rules/ai-dependencies.md">ai-dependencies.md</a></span>
      <button type="button" onclick={() => copy('rule', data.rules)}>{copied === 'rule' ? 'Copied' : 'Copy'}</button>
    </div>
    <pre class="rule"><code>{data.rules}</code></pre>
  </div>

  <h2 id="lookup">3. What the agent calls</h2>
  <p>One static JSON file per package. No key, no sign-up, no rate limit of ours.</p>
  <pre class="block"><code>GET {SITE}/api/packages/&lt;npm|pypi|docker&gt;/&lt;name&gt;.json</code></pre>
  <p>
    The catalog tracks {data.total} packages as of {data.asOf}:
    {#each Object.entries(data.byEco) as [eco, n], i (eco)}{i ? ', ' : ''}{n} on {ECO[eco] ?? eco}{/each}.
    {data.flaggedCount} of them belong to a system that needs attention.
    The full list is in <a href="{base}/api/packages/index.json">/api/packages/index.json</a>.
  </p>
  <h3>A package that is fine</h3>
  <pre class="block"><code>curl -s {SITE}/api/packages/{data.active.path}</code></pre>
  <pre class="block json"><code>{pretty(data.active.doc)}</code></pre>
  {#if data.flagged}
    <h3>A package that needs attention</h3>
    <pre class="block"><code>curl -s {SITE}/api/packages/{data.flagged.path}</code></pre>
    <pre class="block json"><code>{pretty(data.flagged.doc)}</code></pre>
  {/if}
  <h3>A package the catalog does not track</h3>
  <p>The request returns 404. That means "unknown", not "bad": the catalog covers AI agent infrastructure, not every package.</p>

  <h2 id="limits">Limits</h2>
  <ul>
    <li>A rule is an instruction, not a gate. An agent can skip it. To enforce the check on pull requests, use the <a href="{REPO}/tree/main/action">GitHub Action</a>.</li>
    <li>Lifecycle status comes from the catalog's stack index, built {data.asOf}. Each system page shows the source and date behind its status.</li>
    <li>Only packages mapped to a catalogued system are covered. To check a whole manifest by hand, paste it into <a href="{base}/check">the stack check</a>.</li>
    <li>Alternatives are the catalog's closest live systems by features. They are not ranked by how many projects use them.</li>
  </ul>

  <h2 id="more">More for agents</h2>
  <ul>
    <li><a href="{REPO}/tree/main/mcp">MCP server</a>: 26 tools, including a whole-manifest check and the choosers.</li>
    <li><a href="{base}/llms.txt">llms.txt</a>: an index of the site and its JSON for language models.</li>
    <li><a href="{base}/data">Data and API</a>: every static endpoint.</li>
  </ul>
</main>

<style>
  .page { max-width: 820px; margin: 0 auto; padding: 24px 16px 64px; color: #c9d1d9; line-height: 1.6; }
  h1 { margin: 0 0 8px; font-size: 28px; color: #f0f6fc; }
  h2 { margin: 36px 0 8px; font-size: 20px; color: #f0f6fc; }
  h3 { margin: 20px 0 6px; font-size: 16px; color: #f0f6fc; }
  a { color: #58a6ff; }
  .lede { color: #8b949e; font-size: 17px; }
  li { margin-bottom: 8px; }
  .hint { color: #8b949e; font-size: 13px; margin: 6px 10px 10px; overflow-wrap: anywhere; }
  .snippet { border: 1px solid #21262d; border-radius: 8px; margin-bottom: 10px; }
  .snippet-head { display: flex; justify-content: space-between; align-items: center; gap: 8px; padding: 6px 10px; border-bottom: 1px solid #21262d; font-size: 13px; color: #8b949e; }
  .snippet-head button { background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 6px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  pre { margin: 0; padding: 10px; overflow-x: auto; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }
  pre.block { border: 1px solid #21262d; border-radius: 8px; margin-bottom: 10px; }
  pre.json, pre.rule { max-height: 420px; overflow-y: auto; }
  code { font-size: 0.9em; }
</style>

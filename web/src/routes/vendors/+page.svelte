<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // /vendors: how listing works, for the people who make the catalogued systems (spec 0006).
  import SeoHead from '$lib/components/SeoHead.svelte';
  import { base } from '$app/paths';

  const SITE = 'https://mrpeppersdev.github.io/agent-infrastructure-landscape';
  const REPO = 'https://github.com/MrPeppersDev/agent-infrastructure-landscape';
  const BADGE = 'https://img.shields.io/badge/AI_Agent_Stack-listed-1f6feb';

  let id = $state('');
  const clean = $derived(id.trim().replace(/^.*\/systems\//, '').replace(/[^a-z0-9-]/gi, '').toLowerCase());
  const url = $derived(`${SITE}/systems/${clean || '<your-system-id>'}`);
  const md = $derived(`[![Listed in the AI Agent Stack catalog](${BADGE})](${url})`);
  const html = $derived(`<a href="${url}"><img src="${BADGE}" alt="Listed in the AI Agent Stack catalog"></a>`);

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
  title="For vendors — how listing in the AI Agent Stack catalog works"
  description="How to get an AI agent product listed, which sources count, how to correct a listing, and how to link to it. Listing is free and can't be bought."
  path="/vendors"
/>

<main class="page">
  <h1>For vendors</h1>
  <p class="lede">
    How to get your product listed in the catalog, how its facts are sourced, how to correct them, and how to link to
    your listing. Listing is free. Nobody can pay to be listed, ranked or recommended.
  </p>

  <h2 id="listing">Get listed</h2>
  <ol>
    <li>
      Fill in <a href="{base}/submit">Submit a system</a>. It opens a pre-filled GitHub issue; you need a GitHub account.
      Give your product's URL and links to your own pages for anything you want recorded: docs, pricing, licence,
      repository.
    </li>
    <li>A bot researches the submission from your public pages and drafts a record.</li>
    <li>A maintainer reviews every fact against its source, then merges it. You get a reply on your issue with the link.</li>
  </ol>
  <p>
    Review is done by a maintainer, so it can take a few days. A product is in scope when it documents an agent or memory
    architecture: a framework, memory layer, model, gateway, vector or graph store, sandbox, eval or guardrail tool, MCP
    server, or an agent product built on them. The full scope rules are in
    <a href="{REPO}/blob/main/MAINTAINER.md#1-scope" rel="noopener">the maintainer guide</a>.
  </p>

  <h2 id="sources">Which sources count</h2>
  <ul>
    <li>
      <strong>Your own pages come first.</strong> Every fact needs a primary source: your site, docs, pricing page, official
      repository or package registry, or a paper. Each fact on your page links to the source it came from.
    </li>
    <li><strong>News and third-party posts</strong> are accepted at medium confidence and labelled that way.</li>
    <li>
      <strong>Nothing is guessed.</strong> A field nobody has researched reads “not checked”. A field we looked for and
      couldn't find reads “not published”. Publishing the answer on your site is the way to fill it.
    </li>
    <li>
      <strong>Lifecycle is recorded as announced.</strong> Acquisitions, renames, deprecations and shutdowns are taken from
      your announcement or the acquirer's, with the date.
    </li>
  </ul>

  <h2 id="corrections">Correct your listing</h2>
  <p>
    Every system page has a <strong>Suggest a correction</strong> link. It opens a short form: the field, the right value
    and a link to the page that says so. Say that you're the vendor; it's one of the form's options. A bot checks the
    source and prepares the change, and a maintainer reviews and merges it.
  </p>

  <h2 id="rules">What you can't do</h2>
  <ul>
    <li>Pay for a listing, a ranking or a recommendation. There is no paid tier.</li>
    <li>Change how picks are ranked. They rank on fit with the user's requirements and documented integrations; adoption only breaks ties.</li>
    <li>Remove an accurate, sourced fact. You can ask for a wrong or outdated one to be fixed, with a source.</li>
    <li>Have a discontinued product deleted. It stays as a record, marked with what happened and when.</li>
  </ul>

  <h2 id="badge">Link to your listing</h2>
  <p>
    If you'd like to show that your product is in the catalog, use this badge on your site or README. It says “listed”,
    which is a fact; it isn't an endorsement, and it shouldn't be described as one.
  </p>
  <label class="field">
    Your system id or system-page URL
    <input bind:value={id} placeholder="mem0--mem0-ai" spellcheck="false" autocomplete="off" />
  </label>
  <p class="hint">The id is the last part of your page's address: <code>{SITE}/systems/<strong>your-id</strong></code>.</p>
  <p class="preview" aria-label="Badge preview"><span class="b-left">AI Agent Stack</span><span class="b-right">listed</span></p>

  <div class="snippet">
    <div class="snippet-head"><span>Markdown</span><button type="button" onclick={() => copy('md', md)}>{copied === 'md' ? 'Copied' : 'Copy'}</button></div>
    <pre id="badge-md">{md}</pre>
  </div>
  <div class="snippet">
    <div class="snippet-head"><span>HTML</span><button type="button" onclick={() => copy('html', html)}>{copied === 'html' ? 'Copied' : 'Copy'}</button></div>
    <pre id="badge-html">{html}</pre>
  </div>
  <p class="hint">The badge image is served by shields.io from your page, not from this site.</p>

  <h2 id="questions">Questions</h2>
  <p>
    Open an <a href="{REPO}/issues/new/choose" rel="noopener">issue</a>. For anything sensitive, such as a takedown request
    or material under NDA, say so in the issue without including the material, and a maintainer will follow up privately.
  </p>
</main>

<style>
  .page { max-width: 820px; margin: 0 auto; padding: 24px 16px 64px; color: #c9d1d9; line-height: 1.6; }
  h1 { margin: 0 0 8px; font-size: 28px; color: #f0f6fc; }
  h2 { margin: 36px 0 8px; font-size: 20px; color: #f0f6fc; }
  a { color: #58a6ff; }
  .lede { color: #8b949e; font-size: 17px; }
  li { margin-bottom: 8px; }
  .field { display: block; margin: 12px 0 4px; font-size: 14px; color: #8b949e; }
  .field input { display: block; width: 100%; max-width: 480px; margin-top: 4px; padding: 8px 10px; background: #0d1117; color: #f0f6fc; border: 1px solid #30363d; border-radius: 6px; font: inherit; }
  .hint { color: #8b949e; font-size: 13px; margin: 4px 0 12px; overflow-wrap: anywhere; }
  .preview { display: inline-flex; font-size: 12px; border-radius: 3px; overflow: hidden; margin: 4px 0 12px; }
  .b-left { background: #555; color: #fff; padding: 3px 7px; }
  .b-right { background: #1f6feb; color: #fff; padding: 3px 7px; }
  .snippet { border: 1px solid #21262d; border-radius: 8px; margin-bottom: 10px; }
  .snippet-head { display: flex; justify-content: space-between; align-items: center; padding: 6px 10px; border-bottom: 1px solid #21262d; font-size: 13px; color: #8b949e; }
  .snippet-head button { background: #21262d; color: #c9d1d9; border: 1px solid #30363d; border-radius: 6px; padding: 3px 10px; font: inherit; font-size: 12px; cursor: pointer; }
  pre { margin: 0; padding: 10px; overflow-x: auto; font-size: 13px; white-space: pre-wrap; overflow-wrap: anywhere; }
  code { font-size: 0.9em; }
</style>

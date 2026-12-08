<!-- SPDX-License-Identifier: Apache-2.0 -->
<script lang="ts">
  // /guide: the parts of an agent stack in plain words, for someone who has
  // heard of agents but never built one. Counts and examples come from the
  // build (+page.server.ts); everything else on the page is general.
  import { base } from '$app/paths';
  import { page } from '$app/state';
  import SeoHead from '$lib/components/SeoHead.svelte';

  type Layer = { id: string; label: string; count: number; examples: { id: string; name: string }[] };
  let { data }: { data: { layers: Layer[] } } = $props();

  const stats = $derived(page.data.stats as { records: number; dataAsOf: string });
  const n = (x: number) => x.toLocaleString('en-US');
  const byId = $derived(new Map(data.layers.map((l) => [l.id, l])));

  // What each layer does, when you need it, and where to go to pick one.
  // `tool` is the chooser where one exists, otherwise a focused catalog.
  const COPY: Record<string, { does: string; when: string; tool: { href: string; label: string } }> = {
    model: {
      does: 'The language model that reads the request and decides what to do next.',
      when: 'Always. Every agent needs one.',
      tool: { href: '/catalogs/models', label: 'Browse the models catalog' }
    },
    framework: {
      does: 'Code that joins the model, tools and memory into one loop and handles each step.',
      when: 'Most first agents use one. A very small agent can run without it.',
      tool: { href: '/choose/framework', label: 'Choose a framework' }
    },
    orchestration: {
      does: 'Saves the progress of a long job so it can carry on after a crash or restart.',
      when: 'Skip this at first. Add it when a task runs for minutes or hours, or must not repeat a step.',
      tool: { href: '/choose/framework?need=durable', label: 'Choose durable execution' }
    },
    memory: {
      does: 'Keeps what the agent learns about people and past sessions, and brings it back later.',
      when: 'When the agent must remember across conversations. A single chat does not need it.',
      tool: { href: '/choose', label: 'Choose a memory layer' }
    },
    embeddings: {
      does: 'Turns text into lists of numbers so that similar meanings can be found, and re-orders search results by relevance.',
      when: 'When the agent searches your own documents by meaning rather than by exact words.',
      tool: { href: '/choose/data?need=embeddings', label: 'Choose an embedding model' }
    },
    vectors: {
      does: 'Stores those lists of numbers and finds the closest matches quickly.',
      when: 'When the agent searches your own documents. Skip this if everything fits in one prompt.',
      tool: { href: '/choose/data?need=vectors', label: 'Choose a vector store' }
    },
    graph: {
      does: 'Stores things and the links between them, such as people, companies and projects.',
      when: 'Skip this at first. Add it when the links between facts matter as much as the facts.',
      tool: { href: '/choose/data?need=graph', label: 'Choose a knowledge graph' }
    },
    tools: {
      does: 'Lets the agent call outside apps and APIs, with sign-in limited to each user.',
      when: 'When the agent must act, not only answer: send an email, read a calendar, update a ticket.',
      tool: { href: '/catalogs/agents', label: 'Browse the agents catalog' }
    },
    browser: {
      does: 'Lets the agent open web pages or use a desktop screen the way a person would.',
      when: 'Skip this at first. Use it for tasks that have no API.',
      tool: { href: '/catalogs/agents', label: 'Browse the agents catalog' }
    },
    voice: {
      does: 'Handles live speech: listening, taking turns and speaking back.',
      when: 'Only for agents that people talk to by voice. Skip it otherwise.',
      tool: { href: '/catalogs/agents', label: 'Browse the agents catalog' }
    },
    sandbox: {
      does: 'Runs code that the agent writes in an isolated box, away from your machine and data.',
      when: 'When the agent writes or runs code. Skip this if it only calls fixed tools.',
      tool: { href: '/choose/framework?need=sandbox', label: 'Choose a sandbox' }
    },
    guardrails: {
      does: 'Checks what goes into and out of the model for prompt injection, data leaks and unsafe actions.',
      when: 'Before real people or real data reach the agent. A light check is enough for a prototype.',
      tool: { href: '/catalogs/security', label: 'Browse the security catalog' }
    },
    gateway: {
      does: 'One address in front of many models, with routing, fallbacks and spending limits.',
      when: 'Skip this at first. Useful once you use more than one model or need to cap spending.',
      tool: { href: '/catalogs/models', label: 'Browse the models catalog' }
    },
    serving: {
      does: 'Runs open-weight models on hardware you rent or own, instead of calling a hosted model.',
      when: 'Skip this at first. You need it only if you host a model yourself.',
      tool: { href: '/catalogs/models', label: 'Browse the models catalog' }
    },
    observability: {
      does: 'Records every step the agent took and runs tests that score its answers.',
      when: 'From the start, in a light form. Without a record you cannot tell why an agent failed.',
      tool: { href: '/catalogs/evals', label: 'Browse the evals catalog' }
    }
  };

  const groups: { id: string; title: string; blurb: string; layers: string[] }[] = [
    { id: 'core', title: 'The core', blurb: 'The model, and the code that runs it in a loop.', layers: ['model', 'framework', 'orchestration'] },
    { id: 'knows', title: 'What it knows', blurb: 'Where an agent keeps facts and finds them again.', layers: ['memory', 'embeddings', 'vectors', 'graph'] },
    { id: 'does', title: 'What it can do', blurb: 'How an agent reaches the world outside the model.', layers: ['tools', 'browser', 'voice'] },
    { id: 'safe', title: 'Keeping it safe', blurb: 'Limits on what goes in, what comes out and where code runs.', layers: ['sandbox', 'guardrails'] },
    { id: 'running', title: 'Running it', blurb: 'Where the model runs, and how you watch it work.', layers: ['gateway', 'serving', 'observability'] }
  ];

  const steps = [
    'The model reads the request and decides what to do: answer, or use a tool.',
    'If it uses a tool or looks up your data, the result goes back to the model, which decides again. This repeats until the task is done.',
    'Memory keeps what matters from the task and brings back facts from earlier sessions.',
    'Guardrails check what goes in and out, and any code the agent writes runs in a sandbox.',
    'Traces record each step, and evals score the result, so you can see what went wrong.'
  ];

  const glossary: { term: string; def: string }[] = [
    { term: 'Agent', def: 'A language model that uses tools in a loop to finish a task.' },
    { term: 'Tool call', def: 'A request from the model to run a function or API, such as searching the web or sending an email.' },
    { term: 'MCP', def: 'Model Context Protocol: an open standard for how agents connect to tools and data sources.' },
    { term: 'RAG', def: 'Retrieval-augmented generation: looking up relevant documents and giving them to the model along with the question.' },
    { term: 'Embedding', def: 'A list of numbers that represents the meaning of a piece of text, so similar texts get similar numbers.' },
    { term: 'Vector store', def: 'A database built to find the embeddings closest to a given one.' },
    { term: 'Context window', def: 'The amount of text a model can read at one time, counting both the input and its own output.' },
    { term: 'Harness', def: 'The code around a model that runs its loop, calls its tools and keeps its state.' },
    { term: 'Eval', def: 'A test that scores an agent’s answers or actions against a known good result.' },
    { term: 'Guardrail', def: 'A check that blocks or changes unsafe or unwanted input, output or actions.' },
    { term: 'Gateway', def: 'A service that sits in front of one or more models and handles routing, limits and logging.' },
    { term: 'Orchestration', def: 'Coordinating the steps of a task, or several agents, including retries and ordering.' }
  ];
</script>

<SeoHead
  title="What goes into an AI agent: the parts of an agent stack, explained"
  description="The parts of an AI agent stack in plain words: what each one does, when you need it, how many systems the catalog lists for it, and where to pick one."
  path="/guide"
/>

<main class="page">
  <header>
    <h1>What goes into an AI agent</h1>
    <p class="lede">
      An agent is a language model that can use tools in a loop to finish a task. An agent stack is the set of parts around the model:
      what it knows, what it can do, how it stays safe and how you run it.
    </p>
  </header>

  <section aria-labelledby="h-short">
    <h2 id="h-short">The short version</h2>
    <p class="sub">Here is what happens when an agent handles one request.</p>
    <ol class="steps">
      {#each steps as s}
        <li>{s}</li>
      {/each}
    </ol>
  </section>

  <section aria-labelledby="h-parts">
    <h2 id="h-parts">The parts</h2>
    <p class="sub">
      There are {data.layers.length} kinds of part. You do not need all of them. “Examples in the catalog” are active systems listed in
      the order the catalog already uses, evidence tier first and then name. They are not picks. Counts are from the catalog as of
      {stats.dataAsOf}.
    </p>
    {#each groups as g}
      <section class="group" aria-labelledby="h-{g.id}">
        <h3 id="h-{g.id}">{g.title}</h3>
        <p class="sub">{g.blurb}</p>
        <div class="grid">
          {#each g.layers as id}
            {@const l = byId.get(id)}
            {@const c = COPY[id]}
            {#if l && c}
              <article class="card layer" id="layer-{id}">
                <h4>{l.label}</h4>
                <p class="does">{c.does}</p>
                <p class="when"><strong>When you need it.</strong> {c.when}</p>
                <p class="catalogued"><span class="count">{n(l.count)}</span> {l.count === 1 ? 'system' : 'systems'} catalogued</p>
                {#if l.examples.length}
                  <p class="eg-label">Examples in the catalog</p>
                  <ul class="eg">
                    {#each l.examples as e}
                      <li><a href="{base}/systems/{e.id}">{e.name}</a></li>
                    {/each}
                  </ul>
                {/if}
                <p class="go"><a href="{base}{c.tool.href}">{c.tool.label}</a></p>
              </article>
            {/if}
          {/each}
        </div>
      </section>
    {/each}
  </section>

  <section aria-labelledby="h-start">
    <h2 id="h-start">Where to start</h2>
    <div class="grid" id="start">
      <a class="card path" href="{base}/build">
        <strong>I’m building my first agent</strong>
        <span>Say what you are building. Get one cited pick for each layer you need.</span>
      </a>
      <a class="card path" href="{base}/check">
        <strong>I already run something</strong>
        <span>Paste your dependency file. See which parts are archived, acquired or out of date.</span>
      </a>
      <a class="card path" href="{base}/choose">
        <strong>I need to pick one part</strong>
        <span>Answer a few questions about one layer and compare three cited picks.</span>
      </a>
    </div>
  </section>

  <section aria-labelledby="h-words">
    <h2 id="h-words">Words you’ll see</h2>
    <dl class="words">
      {#each glossary as g}
        <div>
          <dt>{g.term}</dt>
          <dd>{g.def}</dd>
        </div>
      {/each}
    </dl>
  </section>

  <p class="closing">Every fact in the catalog cites its source. <a href="{base}/about">How facts are sourced</a>.</p>
</main>

<style>
  .page { max-width: 1040px; margin: 0 auto; padding: 28px 16px 72px; color: #c9d1d9; line-height: 1.55; }
  h1 { margin: 0 0 12px; font-size: clamp(28px, 5vw, 42px); line-height: 1.15; color: #f0f6fc; text-wrap: balance; }
  h2 { margin: 44px 0 6px; font-size: 22px; color: #f0f6fc; }
  h3 { margin: 28px 0 4px; font-size: 18px; color: #f0f6fc; }
  h4 { margin: 0; font-size: 16px; color: #58a6ff; }
  a { color: #58a6ff; }
  .lede { max-width: 720px; font-size: 18px; margin: 0 0 8px; }
  .sub { max-width: 760px; color: #8b949e; margin: 0 0 14px; }
  .steps { max-width: 760px; padding-left: 22px; margin: 0; }
  .steps li { margin-bottom: 8px; padding-left: 4px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 12px; }
  .card { display: grid; gap: 8px; align-content: start; padding: 14px 16px; border: 1px solid #30363d; border-radius: 10px; background: #161b22; min-width: 0; }
  .card p { margin: 0; font-size: 14px; }
  .card .does { color: #f0f6fc; }
  .card .when { color: #c9d1d9; }
  .card .when strong { color: #8b949e; font-weight: 600; }
  .catalogued { color: #8b949e; }
  .count { color: #f0f6fc; font-weight: 600; font-variant-numeric: tabular-nums; }
  .eg-label { color: #8b949e; font-size: 13px; margin-top: 2px; }
  .eg { list-style: none; margin: -4px 0 0; padding: 0; display: flex; flex-wrap: wrap; gap: 2px 14px; font-size: 14px; }
  .eg a { overflow-wrap: anywhere; }
  .go { padding-top: 8px; border-top: 1px solid #21262d; font-weight: 600; }
  .path { text-decoration: none; }
  .path:hover { border-color: #58a6ff; }
  .path strong { color: #58a6ff; font-size: 16px; }
  .path span { color: #c9d1d9; font-size: 14px; }
  .words { display: grid; grid-template-columns: repeat(auto-fill, minmax(300px, 1fr)); gap: 4px 28px; margin: 0; }
  .words div { padding: 8px 0; border-bottom: 1px solid #21262d; }
  .words dt { color: #f0f6fc; font-weight: 600; }
  .words dd { margin: 0; color: #c9d1d9; font-size: 14px; }
  .closing { margin-top: 40px; color: #8b949e; }
  @media (max-width: 560px) {
    .grid, .words { grid-template-columns: minmax(0, 1fr); }
  }
</style>

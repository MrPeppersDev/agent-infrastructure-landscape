// SPDX-License-Identifier: Apache-2.0
// Hosted, read-only MCP endpoint for the AI Agent Infrastructure Landscape.
//
// Implements the MCP Streamable HTTP transport in its stateless form: every
// POST carries one JSON-RPC message (or a batch) and gets a JSON response.
// No sessions, no server-sent events, no auth — the catalog is public data.
// Tool logic is the same pure modules the stdio server, the CLI and the
// website use (mcp/src/*.ts).
//
// `createHandler(load)` takes a loader for the data files so the same code
// runs on Cloudflare Workers (fetch from GitHub) and in local tests (fs).

import { toItem, choose, alternatives, DEFAULT_ANSWERS, type Answers, type ChooserItem } from '../../mcp/src/chooser.js';
import { chooseInfra, DEFAULT_INFRA, NEEDS, type InfraAnswers } from '../../mcp/src/chooser-infra.js';
import { compatibility, worksWith, setAliases } from '../../mcp/src/compat.js';
import { checkManifest, type StackIndex } from '../../mcp/src/stack-check.js';
import { buildIndex, search, docText, type SearchIndex } from '../../mcp/src/search.js';
import { estimateAll, DEFAULT_WORKLOAD, type VendorPricing } from '../../mcp/src/costs.js';
import { vectorEstimateAll, DEFAULT_VECTOR_WORKLOAD, type VectorPricing } from '../../mcp/src/vector-costs.js';
import { alternativesFor } from '../../mcp/src/chooser.js';
import { attentionIds, linksFromEdges, type Links } from '../../mcp/src/stack-check.js';
import { planStack, slimPlan, PRODUCTS, LAYERS, type StackAnswers } from '../../mcp/src/composer.js';
import { contextPack, answersFromStackYaml } from '../../mcp/src/context-pack.js';
import { procurementSheet, auditSheet, sheetToCsv, sheetToMarkdown, type ProcurementSheet } from '../../mcp/src/procurement.js';
import type { StackPricing } from '../../mcp/src/stack-costs.js';

export type Loader = (file: string) => Promise<unknown>;
const SITE = 'https://mrpeppersdev.github.io/agent-infrastructure-landscape';
const PROTOCOL_VERSIONS = ['2025-06-18', '2025-03-26', '2024-11-05'];

// The memory taxonomy applies to the memory families only (#330).
const MEMORY_FAMILIES = new Set(['memory', 'memory-research']);
type Rec = { id: string; name: string; url: string | null; tier: number; sections: { section: string; primary: boolean }[]; cells: Record<string, { value?: string; citation?: string | null; status?: string }>; taxonomy: unknown; last_verified_at?: string };

/** A catalog silo (taxonomy/silos.json): `/mcp/<id>` serves only its tools and searches its sections. */
type Silo = { id: string; name: string; sections: string[]; mcpTools?: string[] };
/** Tools every silo endpoint keeps, next to the silo's own. */
const SILO_CORE = ['ask_catalog', 'get_system'];

interface Data {
  records: Rec[];
  edges: unknown[];
  index: StackIndex;
  famOf: (section: string) => string;
  items: ChooserItem[];
  migrations: Map<string, unknown>;
  history: Record<string, unknown[]>;
  pricing: { checked: string; vendors: VendorPricing[] };
  vectorPricing: { checked: string; vendors: VectorPricing[] };
  stackPricing: StackPricing;
  redirects: Record<string, string>;
  /** Plain-language search index per silo ('' = whole catalog). */
  search: Map<string, SearchIndex>;
  silos: Silo[];
  replacements?: Record<string, { id: string; name: string; why: string[] }[]>;
  links?: Links;
}

const S = {
  str: (description: string) => ({ type: 'string', description }),
  bool: (description: string) => ({ type: 'boolean', description }),
  num: (description: string) => ({ type: 'number', description }),
  enum: (values: string[], description: string) => ({ type: 'string', enum: values, description })
};

export const TOOLS = [
  {
    name: 'ask_catalog',
    description: 'Plain-language search over 950+ AI agent systems, e.g. "self-hosted vector db with MCP, python". Requirement phrases (self-hosted, managed, open source, MCP, Python, TypeScript, memory layer / framework / vector db) are checked against catalogued facts; the rest ranks results.',
    inputSchema: { type: 'object', properties: { query: S.str('What you need, in plain words.'), limit: S.num('Results (default 10, max 50).') }, required: ['query'] }
  },
  {
    name: 'choose_memory_layer',
    description: 'Three cited memory-layer picks (Mem0, Zep/Graphiti, Letta, Cognee, Supermemory…) for your requirements, plus also-consider and might-fit lists. Archived systems are never recommended.',
    inputSchema: { type: 'object', properties: {
      building: S.enum(['app', 'coding'], 'app (default) or coding agent / dev tool'),
      hosting: S.enum(['self', 'managed', 'any'], 'where it must run'),
      oss: S.bool('require open source'), mcp: S.bool('require MCP support'),
      conflict: S.enum(['history', 'latest', 'llm', 'any'], 'when a fact changes'),
      shape: S.enum(['facts', 'conversations', 'documents', 'relationships', 'any'], 'what it mostly remembers')
    } }
  },
  {
    name: 'choose_framework_or_store',
    description: 'Three cited picks among agent frameworks (kind=framework; need: library | durable | tools | nocode | sandbox) or vector / graph / embedding stores (kind=data; need: vectors | graph | embeddings).',
    inputSchema: { type: 'object', properties: {
      kind: S.enum(['framework', 'data'], 'what you are choosing'), need: S.str('see description'),
      language: S.enum(['python', 'typescript', 'any'], 'required SDK language'), hosting: S.enum(['self', 'managed', 'any'], 'where it must run'),
      oss: S.bool('require open source'), mcp: S.bool('require MCP support'), existing: S.bool('data: prefer a database you may already run')
    }, required: ['kind'] }
  },
  {
    name: 'check_stack',
    description: 'Paste a package.json, requirements.txt, pyproject.toml or MCP config; returns AI dependencies that are archived, deprecated, acquired, in maintenance mode, renamed or stale, with evidence and live replacements, plus an audit (agent-stack layers covered and missing, vendor concentration, licence mix) and version drift. sheet: true adds a security-review sheet.',
    inputSchema: { type: 'object', properties: { manifest: S.str('File contents.'), filename: S.str('Optional file name, helps format detection.'), sheet: { type: 'boolean', description: 'Also return a procurement / security-review sheet for the catalogued systems used (CSV and Markdown included).' } }, required: ['manifest'] }
  },
  {
    name: 'find_alternatives',
    description: 'Live alternatives to a catalogued system (id from ask_catalog), plus the official migration path when the system is archived or acquired.',
    inputSchema: { type: 'object', properties: { id: S.str('Record id.'), limit: S.num('How many (default 5).') }, required: ['id'] }
  },
  {
    name: 'check_compatibility',
    description: 'Do these systems work together? Integration evidence for every pair, with sources. One id: what it is documented to work with.',
    inputSchema: { type: 'object', properties: { ids: { type: 'array', items: { type: 'string' }, description: 'Record ids (1–8).' } }, required: ['ids'] }
  },
  {
    name: 'get_system',
    description: 'One system\'s cited facts (licence, deployment, pricing, latest release, MCP, storage design…), lifecycle status, change history and migration note.',
    inputSchema: { type: 'object', properties: { id: S.str('Record id.') }, required: ['id'] }
  },
  {
    name: 'estimate_memory_cost',
    description: 'Monthly cost of managed memory layers for a workload from published list prices only, with the arithmetic and pricing page.',
    inputSchema: { type: 'object', properties: {
      users: S.num('monthly active users'), messagesPerUser: S.num('messages written per user per month'),
      bytesPerMessage: S.num('average bytes per message'), retrievalsPerMessage: S.num('searches per message'), agentsPerUser: S.num('agents per user')
    } }
  },
  {
    name: 'estimate_vector_store_cost',
    description: 'Monthly cost of managed vector stores (Pinecone, Turbopuffer, Weaviate Cloud, Zilliz Cloud) for a workload from published rates only, with the arithmetic and pricing page; unpublished components are left out and marked atLeast.',
    inputSchema: { type: 'object', properties: {
      vectors: S.num('vectors stored'), dimensions: S.num('embedding dimensions'), metadataBytes: S.num('metadata bytes per vector'),
      writesPerMonth: S.num('vectors written per month'), queriesPerMonth: S.num('queries per month'), batchSize: S.num('vectors per write request')
    } }
  },
  {
    name: 'context_pack',
    description: 'A Markdown section for AGENTS.md or CLAUDE.md: the system chosen per layer (catalog id, packages, docs), documented integrations between them, lifecycle warnings, exit paths and working rules for a coding agent. Pass a stack.yml (from plan_stack, /build or a blueprint), or a product preset.',
    inputSchema: { type: 'object', properties: {
      stack: S.str('stack.yml contents; every component is kept as-is.'),
      product: S.enum(Object.keys(PRODUCTS), 'used when no stack is given (default support-agent)'),
      language: S.enum(['python', 'typescript', 'any'], 'required SDK language'),
      hosting: S.enum(['self', 'managed', 'any'], 'self-hosted or managed')
    } }
  },
  {
    name: 'plan_stack',
    description: 'Compose a whole agent stack in one call: one cited pick per layer (framework, model, gateway, memory, vector store, embeddings, tools/auth, sandbox, browser, voice, evals, guardrails) with why-not for runners-up, exit paths, documented integrations between picks, a risk score from cited facts, an OWASP LLM Top 10 coverage map, an eval plan and a stack.yml for check_stack.',
    inputSchema: { type: 'object', properties: {
      product: S.enum(Object.keys(PRODUCTS), 'support-agent (default), coding-agent, research-agent, voice-agent, multi-agent-workflow, rag-copilot'),
      language: S.enum(['python', 'typescript', 'any'], 'required SDK language'),
      hosting: S.enum(['self', 'managed', 'any'], 'self = run everything yourself (adds model serving)'),
      oss: S.bool('require open-source licences'),
      mcp: S.bool('require MCP support where it applies'),
      add: { type: 'array', items: S.enum(LAYERS.map((l) => l.id), 'layer'), description: 'extra layers, e.g. ["voice"]' },
      avoid: { type: 'array', items: S.str('record id'), description: 'record ids never to pick' },
      pin: { type: 'object', additionalProperties: S.str('record id'), description: 'layer → record id' },
      compliance: { type: 'array', items: S.str('attestation code, e.g. soc2-type2, hipaa, iso27001'), description: 'attestations every hosted service must publish' },
      sheet: { type: 'boolean', description: 'Also return a procurement / security-review sheet for the picks: attestations, data handling, encryption, SSO/RBAC, deployment, licence, SDKs, protocols, maturity, HQ and pricing, each with its source (CSV and Markdown included).' },
      workload: { type: 'object', description: 'cost-estimate workload: runsPerDay, llmCallsPerRun, inputTokensPerCall, outputTokensPerCall, toolCallsPerRun, users, sandboxMinutesPerRun, browserMinutesPerRun, voiceMinutesPerRun, vectors, embeddingTokensPerRun (all numbers, all optional)' }
    } }
  }
];

const EMPTY = new Set(['no-data', 'not-applicable', 'depth-floor-reached']);
/** Numeric tool inputs, bounded the way the stdio server bounds them:
 * finite, at least 0 (or the per-field minimum). Anything else is rejected. */
function boundedNumbers(a: Record<string, unknown>, mins: Record<string, number> = {}): Record<string, number> {
  const out: Record<string, number> = {};
  for (const [k, v] of Object.entries(a)) {
    if (typeof v !== 'number') continue;
    const min = mins[k] ?? 0;
    if (!Number.isFinite(v) || v < min) throw Object.assign(new Error(`${k} must be a number of at least ${min}`), { code: -32602 });
    out[k] = v;
  }
  return out;
}

const withText = (s: ProcurementSheet) => ({ ...s, csv: sheetToCsv(s), markdown: sheetToMarkdown(s) });

export function createHandler(load: Loader) {
  let dataP: Promise<Data> | null = null;
  const getData = () =>
    (dataP ??= (async () => {
      const [L, E, I, F, M, H, A, P, V, SP, SI] = await Promise.all([
        load('landscape.json'), load('landscape.edges.json'), load('stack-index.json'), load('families.json'),
        load('migrations.json').catch(() => ({ notes: [] })), load('history.json').catch(() => ({ records: {} })),
        load('system-aliases.json').catch(() => ({ aliases: {} })), load('pricing-memory.json').catch(() => ({ checked: '', vendors: [] })),
        load('pricing-vector.json').catch(() => ({ checked: '', vendors: [] })),
        load('pricing-stack.json').catch(() => ({ checked: '', models: [], metered: [] })),
        load('silos.json').catch(() => ({ silos: [] }))
      ]) as [{ records: Rec[] }, { edges: unknown[] }, StackIndex, { families: { id: string; sections: string[] }[] }, { notes: { id: string }[] }, { records: Record<string, unknown[]> }, { aliases: Record<string, string[]>; redirects?: Record<string, string> }, { checked: string; vendors: VendorPricing[] }, { checked: string; vendors: VectorPricing[] }, StackPricing, { silos: Silo[] }];
      const fam = new Map<string, string>();
      for (const f of F.families) for (const s of f.sections) fam.set(s, f.id);
      setAliases(A.aliases);
      const items = L.records.map((r) => toItem(r as never, I.records[r.id] as never));
      return {
        records: L.records, edges: E.edges, index: I, famOf: (s: string) => fam.get(s) ?? 'other', items,
        migrations: new Map(M.notes.map((n) => [n.id, n])), history: H.records, pricing: P, vectorPricing: V, stackPricing: SP, redirects: A.redirects ?? {},
        search: new Map(), silos: SI.silos
      };
    })().catch((e) => {
      dataP = null;
      throw e;
    }));

  async function call(name: string, args: Record<string, unknown>, silo: Silo | null = null): Promise<unknown> {
    const d = await getData();
    // Ids of merged-away records resolve to the record they were folded into.
    const resolve = (v: unknown) => (typeof v === 'string' ? (d.redirects[v] ?? v) : v);
    const a = { ...args, ...('id' in args ? { id: resolve(args.id) } : {}), ...(Array.isArray(args.ids) ? { ids: args.ids.map(resolve) } : {}) };
    switch (name) {
      case 'ask_catalog': {
        const key = silo?.id ?? '';
        if (!d.search.has(key)) {
          const docs = d.records
            .map((r, n) => ({ item: d.items[n], text: docText(r.cells), family: d.famOf(d.items[n].section) }))
            .filter((x) => !silo || silo.sections.includes(x.item.section));
          d.search.set(key, buildIndex(docs));
        }
        const r = search(d.search.get(key)!, String(a.query ?? ''), Math.min(50, Number(a.limit ?? 10)));
        return { requirements: r.constraints.map((c) => c.label), rankedBy: r.terms, considered: r.considered, results: r.hits.map((h) => ({ ...h, page: `${SITE}/systems/${h.id}` })) };
      }
      case 'choose_memory_layer': {
        const ans = { ...DEFAULT_ANSWERS, ...a } as Answers;
        const r = choose(d.items, ans);
        const slim = (x: (typeof r.picks)[number]) => ({ id: x.item.id, name: x.item.name, reasons: x.reasons, unconfirmed: x.unconfirmed, warning: x.warning, page: `${SITE}/systems/${x.item.id}` });
        return { answers: ans, picks: r.picks.map(slim), alsoConsider: r.alsoConsider.map((x) => x.item.name), unconfirmed: r.unconfirmed.map(slim) };
      }
      case 'choose_framework_or_store': {
        const kind = a.kind === 'data' ? 'data' : 'framework';
        const ans = { ...DEFAULT_INFRA[kind], ...a, kind } as InfraAnswers;
        if (!NEEDS[kind].some((n) => n.value === ans.need)) throw new Error(`need must be one of ${NEEDS[kind].map((n) => n.value).join(', ')}`);
        const r = chooseInfra(d.items, ans);
        const slim = (x: (typeof r.picks)[number]) => ({ id: x.item.id, name: x.item.name, reasons: x.reasons, unconfirmed: x.unconfirmed, warning: x.warning, page: `${SITE}/systems/${x.item.id}` });
        return { answers: ans, picks: r.picks.map(slim), alsoConsider: r.alsoConsider.map((x) => x.item.name), unconfirmed: r.unconfirmed.map(slim) };
      }
      case 'check_stack': {
        d.replacements ??= Object.fromEntries(
          Object.entries(alternativesFor(d.records as never, attentionIds(d.index), d.famOf, d.index.records as never, 6)).map(([id, l]) => [id, l.map(({ id, name, why }) => ({ id, name, why }))])
        );
        d.links ??= linksFromEdges(d.edges as never);
        const report = checkManifest(String(a.manifest ?? ''), d.index, { filename: a.filename ? String(a.filename) : undefined, replacements: d.replacements, links: d.links });
        return a.sheet ? { ...report, sheet: withText(auditSheet(report, d.records as never, SITE)) } : report;
      }
      case 'find_alternatives': {
        const t = d.items.find((i) => i.id === a.id);
        if (!t) throw new Error(`no record ${a.id}; use ask_catalog to find ids`);
        const fam = d.famOf(t.section);
        return { target: { id: t.id, name: t.name, status: t.status }, migration: d.migrations.get(t.id) ?? null, alternatives: alternatives(t, d.items.filter((i) => d.famOf(i.section) === fam), Number(a.limit ?? 5)) };
      }
      case 'check_compatibility': {
        const ids = (Array.isArray(a.ids) ? a.ids : []).map(String).slice(0, 8);
        if (!ids.length) throw new Error('ids is required');
        return ids.length === 1 ? { id: ids[0], worksWith: worksWith(d.records as never, d.edges as never, ids[0], 30) } : compatibility(d.records as never, d.edges as never, ids);
      }
      case 'get_system': {
        const r = d.records.find((x) => x.id === a.id);
        if (!r) throw new Error(`no record ${a.id}; use ask_catalog to find ids`);
        const cells = Object.fromEntries(Object.entries(r.cells).filter(([, c]) => c?.value && !EMPTY.has(c.status ?? '')).map(([k, c]) => [k, { value: c.value, citation: c.citation ?? null }]));
        return { id: r.id, name: r.name, url: r.url, section: r.sections.find((s) => s.primary)?.section, tier: r.tier, last_verified_at: r.last_verified_at ?? null, lifecycle: d.index.records[r.id] ?? { status: 'active' }, migration: d.migrations.get(r.id) ?? null, history: d.history[r.id] ?? [], taxonomy: MEMORY_FAMILIES.has(d.famOf(r.sections.find((s) => s.primary)?.section ?? '')) ? r.taxonomy : null, cells, page: `${SITE}/systems/${r.id}` };
      }
      case 'context_pack': {
        const ans = a.stack ? answersFromStackYaml(String(a.stack)) : (a as unknown as StackAnswers);
        const plan = planStack({ items: d.items, records: d.records as never, edges: d.edges as never, migrations: d.migrations as never }, ans);
        return { markdown: contextPack(plan, d.index.packages, SITE) };
      }
      case 'plan_stack': {
        const plan = planStack(
          { items: d.items, records: d.records as never, edges: d.edges as never, migrations: d.migrations as never, pricing: { stack: d.stackPricing, memory: d.pricing, vector: d.vectorPricing } },
          a as unknown as StackAnswers
        );
        const slim = slimPlan(plan, SITE);
        return a.sheet ? { ...slim, sheet: withText(procurementSheet(plan, d.records as never, SITE)) } : slim;
      }
      case 'estimate_memory_cost': {
        const w = { ...DEFAULT_WORKLOAD, ...boundedNumbers(a, { bytesPerMessage: 1 }) };
        return { workload: w, pricesChecked: d.pricing.checked, estimates: estimateAll(d.pricing.vendors, w, d.pricing.checked) };
      }
      case 'estimate_vector_store_cost': {
        const w = { ...DEFAULT_VECTOR_WORKLOAD, ...boundedNumbers(a, { dimensions: 1, batchSize: 1 }) };
        return { workload: w, pricesChecked: d.vectorPricing.checked, estimates: vectorEstimateAll(d.vectorPricing.vendors, w, d.vectorPricing.checked) };
      }
    }
    throw Object.assign(new Error(`unknown tool ${name}`), { code: -32602 });
  }

  type Msg = { jsonrpc: '2.0'; id?: string | number | null; method?: string; params?: Record<string, unknown> };
  const toolsFor = (silo: Silo | null) =>
    silo ? TOOLS.filter((t) => SILO_CORE.includes(t.name) || (silo.mcpTools ?? []).includes(t.name)) : TOOLS;

  async function rpc(m: Msg, silo: Silo | null = null): Promise<object | null> {
    const isNote = m.id === undefined || m.id === null;
    const ok = (result: unknown) => ({ jsonrpc: '2.0', id: m.id, result });
    const err = (code: number, message: string) => ({ jsonrpc: '2.0', id: m.id ?? null, error: { code, message } });
    if (m.jsonrpc !== '2.0' || typeof m.method !== 'string') return err(-32600, 'invalid request');
    if (isNote) return null; // notifications/initialized etc.
    switch (m.method) {
      case 'initialize': {
        const want = String(m.params?.protocolVersion ?? '');
        return ok({
          protocolVersion: PROTOCOL_VERSIONS.includes(want) ? want : PROTOCOL_VERSIONS[0],
          capabilities: { tools: { listChanged: false } },
          serverInfo: { name: 'agent-infrastructure-landscape', title: 'AI Agent Infrastructure Landscape', version: '1.0.0' },
          instructions: silo
            ? `Read-only, citation-backed ${silo.name} catalog (${silo.sections.length} sections of the AI agent infrastructure landscape). Start with ask_catalog to find ids, then get_system. Every fact carries a source URL. The whole catalog is at /mcp.`
            : 'Read-only, citation-backed catalog of 950+ AI agent systems. Start with ask_catalog to find ids, then get_system, find_alternatives or check_compatibility. Every fact carries a source URL. Per-silo endpoints: /mcp/<silo> (see GET /).'
        });
      }
      case 'ping':
        return ok({});
      case 'tools/list':
        return ok({ tools: toolsFor(silo) });
      case 'tools/call': {
        const name = String(m.params?.name ?? '');
        if (!toolsFor(silo).some((t) => t.name === name)) return err(-32602, `unknown tool ${name}`);
        try {
          const out = await call(name, (m.params?.arguments as Record<string, unknown>) ?? {}, silo);
          return ok({ content: [{ type: 'text', text: JSON.stringify(out, null, 1) }], structuredContent: out });
        } catch (e) {
          return ok({ content: [{ type: 'text', text: (e as Error).message }], isError: true });
        }
      }
      default:
        return err(-32601, `method not found: ${m.method}`);
    }
  }

  const CORS = {
    'access-control-allow-origin': '*',
    'access-control-allow-methods': 'POST, GET, OPTIONS',
    'access-control-allow-headers': 'content-type, accept, mcp-protocol-version, mcp-session-id',
    'access-control-expose-headers': 'mcp-protocol-version'
  };

  return async function handle(req: Request): Promise<Response> {
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });
    const url = new URL(req.url);
    // /mcp/<silo> scopes the endpoint to one catalog silo (HANDOFF §8.1).
    const siloId = url.pathname.match(/^\/mcp\/([a-z0-9-]+)\/?$/)?.[1] ?? null;
    let silo: Silo | null = null;
    if (siloId) {
      const silos = (await getData()).silos;
      silo = silos.find((s) => s.id === siloId) ?? null;
      if (!silo) return Response.json({ error: `unknown silo "${siloId}"`, silos: silos.map((s) => s.id) }, { status: 404, headers: CORS });
    }
    if (req.method === 'GET') {
      if (url.pathname === '/' || url.pathname === '/health') {
        const silos = await getData().then((d) => d.silos, () => [] as Silo[]);
        return new Response(
          JSON.stringify({
            name: 'AI Agent Infrastructure Landscape MCP', transport: 'streamable-http (stateless)', endpoint: `${url.origin}/mcp`, tools: TOOLS.map((t) => t.name), site: SITE,
            silos: silos.map((s) => ({ id: s.id, name: s.name, endpoint: `${url.origin}/mcp/${s.id}`, tools: toolsFor(s).map((t) => t.name) }))
          }),
          { headers: { 'content-type': 'application/json', ...CORS } }
        );
      }
      return new Response('Method Not Allowed: this server does not offer an SSE stream', { status: 405, headers: { allow: 'POST, OPTIONS', ...CORS } });
    }
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: CORS });
    let body: unknown;
    try {
      body = await req.json();
    } catch {
      return Response.json({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'parse error' } }, { status: 400, headers: CORS });
    }
    const msgs = Array.isArray(body) ? (body as Msg[]) : [body as Msg];
    const out = (await Promise.all(msgs.map((m) => rpc(m, silo)))).filter((x): x is object => x !== null);
    if (!out.length) return new Response(null, { status: 202, headers: CORS });
    return Response.json(Array.isArray(body) ? out : out[0], { headers: CORS });
  };
}

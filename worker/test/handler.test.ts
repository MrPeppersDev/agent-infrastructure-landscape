// SPDX-License-Identifier: Apache-2.0
// Local test of the hosted MCP handler with data read from the repo.
import { readFileSync } from 'node:fs';
import { createHandler } from '../src/handler.js';

const ROOT = new URL('../../', import.meta.url).pathname;
const FILES: Record<string, string> = {
  'landscape.json': 'data/landscape.json', 'landscape.edges.json': 'data/landscape.edges.json', 'stack-index.json': 'data/stack-index.json',
  'families.json': 'taxonomy/families.json', 'migrations.json': 'data/migrations.json', 'history.json': 'data/history.json',
  'system-aliases.json': 'taxonomy/system-aliases.json', 'pricing-memory.json': 'data/pricing/memory.json', 'pricing-vector.json': 'data/pricing/vector.json', 'pricing-stack.json': 'data/pricing/stack.json',
  'silos.json': 'taxonomy/silos.json'
};
const handle = createHandler(async (f) => JSON.parse(readFileSync(ROOT + FILES[f], 'utf8')));
let failures = 0;
const check = (name: string, ok: boolean, detail = '') => { console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' ' + detail}`); if (!ok) failures++; };
const post = async (body: unknown) => {
  const r = await handle(new Request('https://x/mcp', { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) }));
  return { status: r.status, json: r.status === 202 ? null : await r.json() };
};
const callTool = async (name: string, args: unknown) => (await post({ jsonrpc: '2.0', id: 9, method: 'tools/call', params: { name, arguments: args } })).json.result;

const init = await post({ jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 't', version: '0' } } });
check('initialize', init.json.result.protocolVersion === '2025-06-18' && !!init.json.result.capabilities.tools);
check('initialized notification → 202', (await post({ jsonrpc: '2.0', method: 'notifications/initialized' })).status === 202);
const list = await post({ jsonrpc: '2.0', id: 2, method: 'tools/list' });
check('tools/list', list.json.result.tools.length === 11);
const ask = await callTool('ask_catalog', { query: 'self-hosted vector db with MCP, python', limit: 5 });
check('ask_catalog', !ask.isError && ask.structuredContent.results.length > 0, JSON.stringify(ask).slice(0, 200));
const ch = await callTool('check_stack', { manifest: '{"dependencies":{"flowise":"^3","mem0ai":"^2"}}', filename: 'package.json' });
check('check_stack flags flowise', ch.structuredContent.attention.some((f: { recordId: string }) => f.recordId.startsWith('flowise')));
const alt = await callTool('find_alternatives', { id: 'openai-swarm-deprecated--gh-openai-swarm' });
check('find_alternatives carries migration', alt.structuredContent.migration?.to?.[0]?.name === 'OpenAI Agents SDK');
const comp = await callTool('check_compatibility', { ids: ['mem0--mem0-ai', 'qdrant--qdrant-tech'] });
check('check_compatibility', comp.structuredContent.pairs[0].status === 'documented');
const sys = await callTool('get_system', { id: 'mem0--mem0-ai' });
check('get_system', sys.structuredContent.cells.license?.value?.length > 0);
const moved = await callTool('get_system', { id: 'qdrant-cloud--cloud-qdrant-io' });
check('merged-away id resolves to the kept record', moved.structuredContent?.id === 'qdrant--qdrant-tech');
check('memory taxonomy on memory systems', sys.structuredContent.taxonomy?.storage?.length > 0);
check('no memory taxonomy on a vector database', moved.structuredContent.taxonomy === null);
const cost = await callTool('estimate_memory_cost', { users: 50 });
check('estimate_memory_cost', cost.structuredContent.estimates.length >= 5);
const vcost = await callTool('estimate_vector_store_cost', { vectors: 10000 });
check('estimate_vector_store_cost', vcost.structuredContent.estimates.some((e: { system: string; monthlyUsd: number | null }) => e.system === 'Pinecone' && e.monthlyUsd === 0));
const plan = await callTool('plan_stack', { product: 'rag-copilot', language: 'python', add: ['voice'] });
check('plan_stack', !plan.isError && plan.structuredContent.layers.some((l: { layer: string; pick: unknown }) => l.layer === 'voice' && l.pick) && /components:/.test(plan.structuredContent.stackYaml), JSON.stringify(plan).slice(0, 200));
const bad = await callTool('get_system', { id: 'nope' });
check('tool error is isError, not a crash', bad.isError === true);
const unk = await post({ jsonrpc: '2.0', id: 3, method: 'resources/list' });
check('unknown method → -32601', unk.json.error.code === -32601);
const batch = await post([{ jsonrpc: '2.0', id: 4, method: 'ping' }, { jsonrpc: '2.0', id: 5, method: 'tools/list' }]);
check('batch', Array.isArray(batch.json) && batch.json.length === 2);
const get = await handle(new Request('https://x/mcp'));
check('GET /mcp → 405 (no SSE)', get.status === 405);
const chSheet = await callTool('check_stack', { manifest: '{"dependencies":{"mem0ai":"^2","@langchain/core":"^1"}}', filename: 'package.json', sheet: true });
check('check_stack sheet: one row per catalogued system, with CSV', chSheet.structuredContent.sheet?.rows?.length >= 1 && chSheet.structuredContent.sheet.csv.includes('compliance-certifications'), JSON.stringify(chSheet).slice(0, 200));
const planSheet = await callTool('plan_stack', { product: 'support-agent', sheet: true });
check('plan_stack sheet: one row per pick', planSheet.structuredContent.sheet?.rows?.length === planSheet.structuredContent.layers.filter((l: { pick: unknown }) => l.pick).length);
const stackYml = readFileSync(ROOT + 'blueprints/support-agent/stack.yml', 'utf8');
const pack = await callTool('context_pack', { stack: stackYml });
const md = pack.structuredContent?.markdown ?? '';
check('context_pack keeps every stack.yml component', [...stackYml.split('components:')[1].matchAll(/^\s+\w+: ([\w.-]+)/gm)].every((m) => md.includes('`' + m[1] + '`')) && md.includes('### Working rules'), md.slice(0, 200));
// Silo endpoints (HANDOFF §8.1): /mcp/<silo> lists the core tools plus the silo's own and searches its sections.
const postTo = async (path: string, body: unknown) => {
  const r = await handle(new Request(`https://x${path}`, { method: 'POST', headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' }, body: JSON.stringify(body) }));
  return { status: r.status, json: await r.json() };
};
const negative = await post({ jsonrpc: '2.0', id: 10, method: 'tools/call', params: { name: 'estimate_vector_store_cost', arguments: { vectors: -5 } } });
check('estimate_vector_store_cost rejects a negative workload', !!negative.json.error || negative.json.result?.isError === true, JSON.stringify(negative.json).slice(0, 200));
const zeroBytes = await post({ jsonrpc: '2.0', id: 11, method: 'tools/call', params: { name: 'estimate_memory_cost', arguments: { bytesPerMessage: 0 } } });
check('estimate_memory_cost rejects 0 bytes per message', !!zeroBytes.json.error || zeroBytes.json.result?.isError === true, JSON.stringify(zeroBytes.json).slice(0, 200));
const silo = await postTo('/mcp/retrieval', { jsonrpc: '2.0', id: 1, method: 'tools/list' });
const siloTools = silo.json.result.tools.map((t: { name: string }) => t.name);
check('/mcp/retrieval lists its tools', siloTools.includes('estimate_vector_store_cost') && siloTools.includes('ask_catalog') && !siloTools.includes('estimate_memory_cost'), siloTools.join(','));
const memAsk = await postTo('/mcp/memory', { jsonrpc: '2.0', id: 2, method: 'tools/call', params: { name: 'ask_catalog', arguments: { query: 'graph', limit: 20 } } });
const memIds = memAsk.json.result.structuredContent.results.map((h: { id: string }) => h.id);
const MEM = JSON.parse(readFileSync(ROOT + 'taxonomy/silos.json', 'utf8')).silos.find((s: { id: string }) => s.id === 'memory');
const LAND = JSON.parse(readFileSync(ROOT + 'data/landscape.json', 'utf8')).records as { id: string; sections: { section: string; primary: boolean }[] }[];
const primaryOf = (id: string) => LAND.find((r) => r.id === id)!.sections.find((s) => s.primary)!.section;
check('/mcp/memory ask_catalog stays in the silo', memIds.length > 0 && memIds.every((id: string) => MEM.sections.includes(primaryOf(id))));
const hidden = await postTo('/mcp/memory', { jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'plan_stack', arguments: {} } });
check('a tool outside the silo is refused', hidden.json.error?.code === -32602);
check('unknown silo → 404', (await handle(new Request('https://x/mcp/nope', { method: 'POST', body: '{}' }))).status === 404);
const root = await (await handle(new Request('https://x/'))).json();
check('GET / lists silo endpoints', root.silos.some((s: { id: string; endpoint: string }) => s.id === 'coding' && s.endpoint.endsWith('/mcp/coding')));
if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log('all worker tests passed');

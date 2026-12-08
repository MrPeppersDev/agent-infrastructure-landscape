// SPDX-License-Identifier: Apache-2.0
// Tests for agent-rules.ts (spec 0017) against data/stack-index.json.
// Run: npm run build && node dist/test-agent-rules.js
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { agentRules, lookupPath, lookupPathFor, packageLookups, RULE_TARGETS } from './agent-rules.js';
import type { StackIndex } from './stack-check.js';

const here = dirname(fileURLToPath(import.meta.url));
function find(name: string): string {
  let dir = here;
  for (let i = 0; i < 6; i++) {
    const p = join(dir, 'data', name);
    try { readFileSync(p); return p; } catch { /* next */ }
    dir = dirname(dir);
  }
  throw new Error(`${name} not found`);
}
const index = JSON.parse(readFileSync(find('stack-index.json'), 'utf-8')) as StackIndex;
const SITE = 'https://example.test/site';

let failures = 0;
function check(name: string, ok: boolean, detail?: unknown) {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : `  (${String(detail)})`}`);
  if (!ok) failures++;
}

console.log('package lookup paths');
check('npm name', lookupPath('npm:mem0ai') === 'npm/mem0ai.json');
check('scoped npm name keeps its slash', lookupPath('npm:@langchain/core') === 'npm/@langchain/core.json');
check('docker image with a registry host', lookupPath('docker:ghcr.io/berriai/litellm') === 'docker/ghcr.io/berriai/litellm.json');
check('path traversal is refused', lookupPath('npm:../x') === null && lookupPath('npm:a/../../x') === null && lookupPath('npm:a b') === null);
check('unknown ecosystem is refused', lookupPath('cargo:serde') === null && lookupPath('nocolon') === null);
check('PyPI names follow PEP 503', lookupPathFor('pypi', 'Llama_Index.Core') === 'pypi/llama-index-core.json');
check('docker tags are dropped', lookupPathFor('docker', 'chromadb/chroma:1.2') === 'docker/chromadb/chroma.json');

console.log('package lookups');
{
  const attentionId = Object.entries(index.records).find(([id, r]) => r.severity >= 2 && Object.values(index.packages).includes(id))?.[0];
  const repl = attentionId ? { [attentionId]: [1, 2, 3, 4].map((n) => ({ id: `alt-${n}`, name: `Alt ${n}`, why: ['w'] })) } : {};
  const docs = packageLookups(index, repl, SITE);
  const all = Object.values(docs);
  const tracked = Object.keys(index.packages).filter((k) => lookupPath(k) && index.records[index.packages[k]]).length;
  check('one document per tracked package', all.length === tracked && all.length > 900, `${all.length} of ${tracked}`);
  check('every document names its system, page and JSON', all.every((d) => d.system.page === `${SITE}/systems/${d.system.id}` && d.system.json === `${SITE}/api/systems/${d.system.id}.json` && d.package === `${d.ecosystem}:${d.name}`));
  check('needs_attention matches the checker (severity 2 or more)', all.every((d) => d.lifecycle.needs_attention === index.records[d.system.id].severity >= 2));
  check('alternatives only where attention is needed', all.every((d) => d.lifecycle.needs_attention || d.alternatives.length === 0));
  const flagged = all.find((d) => d.system.id === attentionId);
  check('a flagged package lists at most 3 alternatives with pages', !!flagged && flagged.alternatives.length === 3 && flagged.alternatives[0].page === `${SITE}/systems/alt-1`, flagged?.alternatives.length);
  check('as_of is the index date', all.every((d) => d.as_of === index.generatedAt));
}

console.log('rules text');
{
  const md = agentRules(SITE);
  check('markdown starts with a heading', md.startsWith('## AI dependency checks'));
  check('it names the lookup URL, 404 and needs_attention', [`${SITE}/api/packages/<npm|pypi|docker>/<name>.json`, '404', 'needs_attention', `${SITE}/check`].every((s) => md.includes(s)));
  check('no install command for unpublished tools', !/npx |npm i|pip install/.test(md));
  check('targets cover AGENTS.md, CLAUDE.md and Copilot, each with a dated source', ['AGENTS.md', 'CLAUDE.md', '.github/copilot-instructions.md'].every((f) => RULE_TARGETS.some((t) => t.file === f)) && RULE_TARGETS.every((t) => /^https:\/\//.test(t.source) && /^\d{4}-\d\d-\d\d$/.test(t.checked)));
}

if (failures) { console.error(`${failures} failure(s)`); process.exit(1); }
console.log('agent rules: all checks passed');

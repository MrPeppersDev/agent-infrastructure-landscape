// SPDX-License-Identifier: Apache-2.0
// Rules for coding agents and the per-package lookup they call (spec 0017).
//
// - packageLookups(): one small JSON document per tracked package, published
//   as /api/packages/<ecosystem>/<name>.json, so an agent can check a single
//   dependency without downloading the whole stack index.
// - agentRules(): a stack-independent instruction ("check an AI dependency
//   before adding it") as Markdown for AGENTS.md, CLAUDE.md and Copilot.
//
// Pure and dependency-free so the site build, the CLI and tests share it.

import { normalisePackage, type Ecosystem, type StackIndex } from './stack-check.js';

export const LOOKUP_ECOSYSTEMS: Ecosystem[] = ['npm', 'pypi', 'docker'];

export interface PackageLookup {
  package: string;
  ecosystem: string;
  name: string;
  system: { id: string; name: string; section: string; page: string; json: string };
  lifecycle: {
    status: string;
    /** True when the stack checker would flag it (archived, acquired, deprecated, dead, renamed or stale). */
    needs_attention: boolean;
    note: string | null;
    evidence: string | null;
    last_commit: string | null;
    latest_release: { version: string; date: string | null } | null;
  };
  /** Live alternatives from the catalog; only listed when the system needs attention. */
  alternatives: { id: string; name: string; why: string[]; page: string }[];
  /** Date the stack index was built. */
  as_of: string;
  license: 'CC-BY-4.0';
}

type Replacements = Record<string, { id: string; name: string; why: string[] }[]>;

/** Path under /api/packages/ for a stack-index package key ("npm:@scope/name" → "npm/@scope/name.json"). */
export function lookupPath(key: string): string | null {
  const i = key.indexOf(':');
  if (i < 0) return null;
  const eco = key.slice(0, i), name = key.slice(i + 1);
  if (!LOOKUP_ECOSYSTEMS.includes(eco as Ecosystem) || !name) return null;
  // Names are npm / PyPI / Docker names; refuse anything that could leave the folder.
  if (name.split('/').some((seg) => !seg || seg === '.' || seg === '..') || /[\\?#%\s]/.test(name)) return null;
  return `${eco}/${name}.json`;
}

/** The same path for a name as a person or agent would type it (case, PEP 503 and Docker tags handled). */
export function lookupPathFor(ecosystem: Ecosystem, name: string): string | null {
  return lookupPath(normalisePackage(ecosystem, name));
}

/** Every per-package document, keyed by its path under /api/packages/. */
export function packageLookups(index: StackIndex, replacements: Replacements, site: string): Record<string, PackageLookup> {
  const out: Record<string, PackageLookup> = {};
  for (const [key, id] of Object.entries(index.packages)) {
    const path = lookupPath(key);
    const rec = index.records[id];
    if (!path || !rec) continue;
    const i = key.indexOf(':');
    const attention = rec.severity >= 2;
    out[path] = {
      package: key,
      ecosystem: key.slice(0, i),
      name: key.slice(i + 1),
      system: { id, name: rec.name, section: rec.section, page: `${site}/systems/${id}`, json: `${site}/api/systems/${id}.json` },
      lifecycle: {
        status: rec.status,
        needs_attention: attention,
        note: rec.note || null,
        evidence: rec.evidence || null,
        last_commit: rec.last_commit ?? null,
        latest_release: rec.latest_release ?? null
      },
      alternatives: attention ? (replacements[id] ?? []).slice(0, 3).map((a) => ({ ...a, page: `${site}/systems/${a.id}` })) : [],
      as_of: index.generatedAt,
      license: 'CC-BY-4.0'
    };
  }
  return out;
}

/**
 * Where each coding agent reads the rule from. Each `source` is the tool's own
 * documentation, read on `checked`. Cursor's rule-file format is left out: its
 * documentation could not be read on that date; agents.md lists Cursor among
 * the tools that read AGENTS.md.
 */
export const RULE_TARGETS: { tool: string; file: string; how: string; source: string; checked: string }[] = [
  { tool: 'Agents that read AGENTS.md', file: 'AGENTS.md', how: 'Append the section to AGENTS.md at the root of your repository.', source: 'https://agents.md/', checked: '2026-12-08' },
  { tool: 'Claude Code', file: 'CLAUDE.md', how: 'Append the section to CLAUDE.md at the root of your repository.', source: 'https://code.claude.com/docs/en/memory', checked: '2026-12-08' },
  { tool: 'GitHub Copilot', file: '.github/copilot-instructions.md', how: 'Append the section to .github/copilot-instructions.md.', source: 'https://docs.github.com/en/copilot/customizing-copilot/adding-repository-custom-instructions-for-github-copilot', checked: '2026-12-08' }
];

/** The instruction itself. `site` is the public site root with no trailing slash. */
export function agentRules(site: string): string {
  return [
    '## AI dependency checks',
    '',
    `Before you add, upgrade or recommend an AI agent dependency, check it against the [AI Agent Infrastructure Landscape](${site}), a catalog that cites a source for every fact. This covers agent frameworks, model SDKs and gateways, memory layers, vector stores, tool and MCP servers, sandboxes, evals and guardrails.`,
    '',
    '1. **Look the package up.** Fetch one small JSON file:',
    '',
    '   ```',
    `   ${site}/api/packages/<npm|pypi|docker>/<name>.json`,
    '   ```',
    '',
    `   Use the lower-case package name. For PyPI, write runs of \`-\`, \`_\` and \`.\` as one \`-\`. Scoped npm names keep their slash: \`${site}/api/packages/npm/@scope/name.json\`.`,
    '   - **404** means the catalog does not track that package. That is "unknown", not a verdict. Say so and carry on.',
    '   - **`lifecycle.needs_attention` is true** (archived, acquired, deprecated, dead, renamed or stale): stop before adding it. Tell the user the status, the note and the evidence link, and offer the listed `alternatives`. Add it only if the user still wants it.',
    '   - Otherwise carry on. Quote `as_of` if you mention the result.',
    `2. **Check a whole manifest** when you touch \`package.json\`, \`requirements.txt\` or \`pyproject.toml\`: call \`check_stack\` if the landscape MCP server is connected, or ask the user to paste the file into ${site}/check.`,
    `3. **Facts about a system** (licence, pricing, deployment, MCP support, attestations): fetch \`system.json\` from the lookup, or \`${site}/api/systems/<id>.json\`, and quote the cell's value with its citation and date. Do not answer from memory.`,
    `4. **Choosing between systems:** send the user to ${site}/build (a whole stack), ${site}/choose (one component) or ${site}/alternatives. How many projects use something is not a reason to pick it.`,
    '',
    `The data is CC-BY-4.0. Machine-readable index: ${site}/llms.txt.`,
    ''
  ].join('\n');
}

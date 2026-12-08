// SPDX-License-Identifier: Apache-2.0
// /agents: the rule for coding agents and the per-package lookup it calls (spec 0017).
import { agentRules, RULE_TARGETS } from '../../../../mcp/src/agent-rules';
import { lookupDocs, PUBLIC_SITE, index } from '$lib/replacements';

export const prerender = true;

export const load = () => {
  const docs = Object.entries(lookupDocs());
  const byEco: Record<string, number> = {};
  for (const [, d] of docs) byEco[d.ecosystem] = (byEco[d.ecosystem] ?? 0) + 1;
  // Examples come from the data: the first active and the first flagged package by name.
  const sorted = [...docs].sort((a, b) => a[0].localeCompare(b[0]));
  const active = sorted.find(([p, d]) => p === 'pypi/mem0ai.json' && !d.lifecycle.needs_attention) ?? sorted.find(([, d]) => !d.lifecycle.needs_attention)!;
  const flagged = sorted.find(([, d]) => d.lifecycle.needs_attention && d.alternatives.length > 0 && d.lifecycle.note) ?? sorted.find(([, d]) => d.lifecycle.needs_attention);
  return {
    rules: agentRules(PUBLIC_SITE),
    targets: RULE_TARGETS,
    total: docs.length,
    flaggedCount: docs.filter(([, d]) => d.lifecycle.needs_attention).length,
    byEco,
    asOf: index.generatedAt,
    active: { path: active[0], doc: active[1] },
    flagged: flagged ? { path: flagged[0], doc: flagged[1] } : null
  };
};

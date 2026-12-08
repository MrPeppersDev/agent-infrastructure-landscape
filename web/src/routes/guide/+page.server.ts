// SPDX-License-Identifier: Apache-2.0
// /guide: a beginner's guide to the parts of an agent stack (spec 0016).
// Build-time slices only: for each of the 15 audit layers, its label, how
// many catalogued systems sit in it, and up to 3 example systems. The full
// record set stays on /catalog.
import { getRecords, getEdges } from '$lib/data';
import { lifecycleOf } from '$lib/lifecycle';
import { AUDIT_LAYERS, auditLayerOf } from '../../../../mcp/src/stack-check';

export const prerender = true;

const EXAMPLES = 3;
// Filed under a layer by its section, but not an example of one: MCP is a
// protocol specification, and a beginner would read it as a framework.
const NOT_EXAMPLES = new Set(['model-context-protocol-mcp-spec--modelcontextprotocol-io']);

export function load() {
  const byLayer = new Map<string, { id: string; name: string; tier: number }[]>();
  for (const l of AUDIT_LAYERS) byLayer.set(l.id, []);

  // Same mapping as /check and the stack index: the primary section (plus the
  // name, for gateways vs serving) decides the layer.
  const counts = new Map<string, number>();
  for (const r of getRecords()) {
    const section = r.sections.find((s) => s.primary)?.section ?? r.sections[0]?.section ?? '';
    const layer = auditLayerOf({ section, name: r.name });
    counts.set(layer, (counts.get(layer) ?? 0) + 1);
    // Examples are active systems only (lifecycle from data/stack-index.json).
    if (lifecycleOf(r.id).status === 'active' && !NOT_EXAMPLES.has(r.id)) byLayer.get(layer)?.push({ id: r.id, name: r.name, tier: r.tier });
  }

  // Examples are the systems other catalog entries reference most (inbound
  // typed edges: "integrates with", "built on", "compared to"...), the same
  // signal the system pages use for "similar systems". Ties break by evidence
  // tier, then name. It is an ordering for display, not a recommendation.
  const inbound = new Map<string, number>();
  for (const e of getEdges()) inbound.set(e.target, (inbound.get(e.target) ?? 0) + 1);
  const layers = AUDIT_LAYERS.map((l) => ({
    id: l.id,
    label: l.label,
    count: counts.get(l.id) ?? 0,
    examples: (byLayer.get(l.id) ?? [])
      .sort((a, b) => (inbound.get(b.id) ?? 0) - (inbound.get(a.id) ?? 0) || a.tier - b.tier || a.name.localeCompare(b.name))
      .slice(0, EXAMPLES)
      .map(({ id, name }) => ({ id, name }))
  }));

  return { layers };
}

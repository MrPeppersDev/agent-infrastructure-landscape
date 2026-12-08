// SPDX-License-Identifier: Apache-2.0
// Live replacements (top 6) for every system the stack checker flags. Shared
// by /api/replacements.json and the per-package lookups (/api/packages/…).
import { getRecords } from '$lib/data';
import { familyForSection } from '$lib/families';
import { alternativesFor } from '$lib/chooser';
import { attentionIds, type StackIndex } from '../../../mcp/src/stack-check';
import stackIndex from '../../../data/stack-index.json';

export type Replacements = Record<string, { id: string; name: string; why: string[] }[]>;
export const index = stackIndex as unknown as StackIndex;

let cache: Replacements | null = null;
export function replacements(): Replacements {
  if (cache) return cache;
  const alts = alternativesFor(
    getRecords() as unknown as Parameters<typeof alternativesFor>[0],
    attentionIds(index),
    (s) => familyForSection(s)?.id ?? 'other',
    index.records,
    6
  );
  const out: Replacements = {};
  for (const [id, list] of Object.entries(alts)) out[id] = list.map(({ id, name, why }) => ({ id, name, why }));
  return (cache = out);
}

const SITE = 'https://mrpeppersdev.github.io/agent-infrastructure-landscape';
import { packageLookups, type PackageLookup } from '../../../mcp/src/agent-rules';
let lookups: Record<string, PackageLookup> | null = null;
/** Per-package documents keyed by their path under /api/packages/. */
export function lookupDocs(): Record<string, PackageLookup> {
  return (lookups ??= packageLookups(index, replacements(), SITE));
}
export { SITE as PUBLIC_SITE };

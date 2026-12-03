// SPDX-License-Identifier: Apache-2.0
// Stacks in use (spec 0003). data/stacks-in-use.json is written at deploy
// by mcp/src/collect-wild.ts (cached weekly); local and PR builds don't
// have it, and the page says so. Production write-ups come from the
// curated, cited data/blueprints/evidence.json and are always available.
import { writeUpsBySystem, type WildFile, type WriteUp } from '../../../../mcp/src/wild';
import evidence from '../../../../data/blueprints/evidence.json';
import stackIndex from '../../../../data/stack-index.json';

// The collected file is optional, so it's read with a glob: an empty match when it isn't there.
const files = import.meta.glob('../../../../data/stacks-in-use.json', { eager: true, import: 'default' });

export function wildData(): WildFile {
  const data = Object.values(files)[0] as WildFile | undefined;
  return data ?? { available: false, reason: 'not collected in this build' };
}

export function writeUps() {
  const all = Object.values(evidence as unknown as Record<string, WriteUp[]>).flat();
  const records = (stackIndex as unknown as { records: Record<string, { name: string }> }).records;
  const { systems, uncatalogued } = writeUpsBySystem(evidence as unknown as Record<string, WriteUp[]>, (id) => records[id]?.name);
  return { total: new Set(all.map((w) => w.url)).size, bySystem: systems, uncatalogued };
}

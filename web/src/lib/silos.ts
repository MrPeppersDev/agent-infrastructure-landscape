// SPDX-License-Identifier: Apache-2.0
// Catalog silos (taxonomy/silos.json): focused views over the one dataset,
// each for an audience and a job. A silo is a set of sections (which may
// cross product families), the columns that audience scans first, and the
// decision tools, research views and exports that apply to it. Nothing is
// removed: the Atlas (the home table) shows every row and every column; a
// silo shows its rows and its columns. Client-safe: no data imports.

import silosRaw from '../../../taxonomy/silos.json';
import { COLUMN_BY_KEY, type ColumnDef } from './columns';
import { primarySectionOf } from './families';
import type { LandscapeRecord } from './types';

export interface SiloLink {
  label: string;
  path: string;
  blurb?: string;
}

export interface Silo {
  id: string;
  /** Product family (taxonomy/families.json) when the silo is exactly one family. */
  family?: string;
  name: string;
  short: string;
  tagline: string;
  audience: string;
  description: string;
  sections: string[];
  /** Whether the seven memory-taxonomy axes apply to this silo's rows. */
  taxonomy: boolean;
  /** Column keys ($lib/columns) for the silo's default table. */
  columns: string[];
  decide: SiloLink[];
  research: SiloLink[];
  bestOf: string[];
  mcpTools: string[];
  cli: string[];
}

const SILOS: Silo[] = (silosRaw as { silos: Silo[] }).silos;

// Fail the build, not the reader, on a column key that no longer exists.
for (const s of SILOS) {
  for (const k of s.columns) {
    if (!COLUMN_BY_KEY[k]) throw new Error(`taxonomy/silos.json: silo "${s.id}" names unknown column "${k}"`);
  }
}

export function getSilos(): Silo[] {
  return SILOS;
}

export function getSilo(id: string): Silo | undefined {
  return SILOS.find((s) => s.id === id);
}

/** The silo that is exactly this product family, if any. */
export function siloForFamily(familyId: string): Silo | undefined {
  return SILOS.find((s) => s.family === familyId);
}

export function inSilo(r: Pick<LandscapeRecord, 'sections'>, silo: Silo): boolean {
  return silo.sections.includes(primarySectionOf(r));
}

export function recordsInSilo<T extends Pick<LandscapeRecord, 'sections'>>(records: T[], silo: Silo): T[] {
  const set = new Set(silo.sections);
  return records.filter((r) => set.has(primarySectionOf(r)));
}

/** Every silo a record belongs to, in file order. */
export function silosOf(r: Pick<LandscapeRecord, 'sections'>): Silo[] {
  const section = primarySectionOf(r);
  return SILOS.filter((s) => s.sections.includes(section));
}

const COMPACT_WIDTH: Record<string, number> = {
  name: 220, lifecycle: 110, tier: 60, section: 210, type: 260, verified: 100
};

/** How completely a record is described in one silo (HANDOFF §8.4). */
export type Depth = 'full' | 'standard' | 'listed';

export const DEPTH_LABEL: Record<Depth, string> = { full: 'Full', standard: 'Standard', listed: 'Listed' };

/**
 * Depth = the share of the silo's own cell columns that carry a real or
 * estimated value: full at 80% or more, standard at 50% or more, listed
 * below that. It describes the record, never filters it.
 */
export function depthOf(r: Pick<LandscapeRecord, 'cells'>, silo: Silo): { depth: Depth; filled: number; total: number } {
  const slugs = silo.columns.filter((k) => COLUMN_BY_KEY[k]?.isCell);
  const filled = slugs.filter((k) => {
    const c = (r.cells as Record<string, { status?: string; value?: string } | undefined>)[k];
    return !!c && (c.status === 'real-data' || c.status === 'estimate') && !!String(c.value ?? '').trim();
  }).length;
  const share = slugs.length ? filled / slugs.length : 0;
  return { depth: share >= 0.8 ? 'full' : share >= 0.5 ? 'standard' : 'listed', filled, total: slugs.length };
}

const DEPTH_COLUMN: ColumnDef = { key: 'depth', label: 'Depth', group: 'identity', width: 90, derived: true };

/** The silo's default table columns, with compact widths, plus the depth badge after the status. */
export function siloColumns(silo: Silo): ColumnDef[] {
  const cols: ColumnDef[] = silo.columns.map((k) => {
    const c = COLUMN_BY_KEY[k];
    return { ...c, width: COMPACT_WIDTH[k] ?? Math.min(c.width ?? 160, 200) };
  });
  const at = cols.findIndex((c) => c.key === 'lifecycle');
  cols.splice(at >= 0 ? at + 1 : 1, 0, DEPTH_COLUMN);
  return cols;
}

/** Id of the flattened JSON / CSV export for a silo (web/scripts/generate-exports.mjs). */
export function siloExportId(silo: Silo): string {
  return silo.family ?? silo.id;
}

export function siloCounts(records: Pick<LandscapeRecord, 'sections'>[]): Map<string, number> {
  const counts = new Map<string, number>(SILOS.map((s) => [s.id, 0]));
  for (const r of records) for (const s of silosOf(r)) counts.set(s.id, (counts.get(s.id) ?? 0) + 1);
  return counts;
}

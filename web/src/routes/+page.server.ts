// SPDX-License-Identifier: Apache-2.0
// Landing page (spec 0015). Small build-time slices only: the full record
// set stays on /catalog.
import { getRecords } from '$lib/data';
import { getSilos, recordsInSilo } from '$lib/silos';
import { lifecycleOf } from '$lib/lifecycle';
import { SHAPE_LAYERS, LAYER_LABEL } from '../../../mcp/src/wild';
import { wildData, writeUps } from './stacks/data';
import { load as loadChanges } from './changes/+page.server';

export const prerender = true;

const LIFECYCLE_TYPES = new Set(['acquired', 'dead', 'deprecated', 'archived', 'renamed']);

export function load() {
  const records = getRecords();
  const silos = getSilos().map((s) => ({ id: s.id, name: s.name, tagline: s.tagline, count: recordsInSilo(records, s).length }));

  const cited = records.reduce((n, r) => n + Object.values(r.cells).filter((c) => c && c.citation && c.status === 'real-data').length, 0);
  const notActive = records.filter((r) => !['active', 'maintenance', 'research-code'].includes(lifecycleOf(r.id).status)).length;

  const wild = wildData();
  const ups = writeUps();
  const usage = wild.available
    ? {
        sampled: true as const,
        collectedAt: wild.collectedAt.slice(0, 10),
        sampleSize: wild.counts.stacks,
        top: SHAPE_LAYERS.map((layer) => {
          const s = wild.systems.find((x) => x.layer === layer);
          return s ? { layer: LAYER_LABEL(layer), id: s.id, name: s.name, repos: s.repos } : null;
        }).filter((x): x is { layer: string; id: string; name: string; repos: number } => !!x)
      }
    : { sampled: false as const };

  const changes = loadChanges()
    .entries.filter((e) => LIFECYCLE_TYPES.has(e.type))
    .slice(0, 6)
    .map((e) => ({ date: e.date, id: e.id, name: e.name, type: e.type, note: e.note, source: e.source }));

  return { silos, cited, notActive, usage, writeUpCount: ups.total, changes };
}

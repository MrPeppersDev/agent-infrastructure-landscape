// SPDX-License-Identifier: Apache-2.0
// /api/packages/index.json — every tracked package and the path of its lookup file (spec 0017).
import { json } from '@sveltejs/kit';
import { lookupDocs, PUBLIC_SITE, index } from '$lib/replacements';

export const prerender = true;

export const GET = () => {
  const docs = lookupDocs();
  return json({
    as_of: index.generatedAt,
    license: 'CC-BY-4.0',
    count: Object.keys(docs).length,
    lookup: `${PUBLIC_SITE}/api/packages/<ecosystem>/<name>.json`,
    packages: Object.fromEntries(Object.entries(docs).map(([path, d]) => [d.package, { path, system: d.system.id, status: d.lifecycle.status }]))
  });
};

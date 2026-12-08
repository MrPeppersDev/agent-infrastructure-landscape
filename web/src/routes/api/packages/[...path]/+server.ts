// SPDX-License-Identifier: Apache-2.0
// /api/packages/<npm|pypi|docker>/<name>.json — one tracked package: its
// system, lifecycle status and, when it needs attention, live alternatives
// (spec 0017). Prerendered, one small file per package, so a coding agent can
// check a dependency without downloading the whole stack index.
import { json, error } from '@sveltejs/kit';
import { lookupDocs } from '$lib/replacements';

export const prerender = true;

export const entries = () => Object.keys(lookupDocs()).map((path) => ({ path }));

export const GET = ({ params }) => {
  const doc = lookupDocs()[params.path];
  if (!doc) error(404, 'Not a tracked package');
  return json(doc);
};

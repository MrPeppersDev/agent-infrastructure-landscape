// SPDX-License-Identifier: Apache-2.0
// /api/replacements.json — live replacements (top 6; the checker keeps 3 after ranking by fit) for every system the
// stack checker flags. Prerendered; used by the GitHub Action
// (action/check.mjs) and anyone running the checker elsewhere.
import { json } from '@sveltejs/kit';
import { replacements } from '$lib/replacements';

export const prerender = true;

export const GET = () => json(replacements());

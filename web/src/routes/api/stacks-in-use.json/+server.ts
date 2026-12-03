// SPDX-License-Identifier: Apache-2.0
// /api/stacks-in-use.json — the "Stacks in use" sample and production
// write-ups (spec 0003, R12). Prerendered at deploy.
import { json } from '@sveltejs/kit';
import { wildData, writeUps } from '../../stacks/data';

export const prerender = true;

export const GET = () => json({ wild: wildData(), productionWriteUps: writeUps() });

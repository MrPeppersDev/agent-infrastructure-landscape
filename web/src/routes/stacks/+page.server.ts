// SPDX-License-Identifier: Apache-2.0
import { wildData, writeUps } from './data';

export const prerender = true;

export function load() {
  return { wild: wildData(), writeUps: writeUps() };
}

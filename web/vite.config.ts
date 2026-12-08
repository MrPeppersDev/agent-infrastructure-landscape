import { sveltekit } from '@sveltejs/kit/vite';
import { defineConfig } from 'vite';
import { readFileSync } from 'node:fs';

// The catalog's snapshot date (the stack index's generatedAt, which is the
// latest last_verified_at in the data). Analyses measure ages against it, so
// "active / stale / abandoned" move with the data, not with a hard-coded day.
const SNAPSHOT_DATE: string = JSON.parse(readFileSync(new URL('../data/stack-index.json', import.meta.url), 'utf8')).generatedAt;

export default defineConfig({
  plugins: [sveltekit()],
  define: { __SNAPSHOT_DATE__: JSON.stringify(SNAPSHOT_DATE) },
  // landscape.json is 6.4 MB. Bumping the asset inline limit to 0 ensures it's
  // never inlined into JS, and silencing the chunk-size warning keeps `npm run
  // build` clean (the data, not code, is what's large).
  build: {
    assetsInlineLimit: 0,
    chunkSizeWarningLimit: 8000
  }
});

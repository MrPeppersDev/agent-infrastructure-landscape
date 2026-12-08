// See https://svelte.dev/docs/kit/types#app
declare global {
  /** The catalog's snapshot date, YYYY-MM-DD, injected by vite.config.ts. */
  const __SNAPSHOT_DATE__: string;
  namespace App {
    // interface Error {}
    // interface Locals {}
    interface PageData {
      /** From the root +layout.server.ts. */
      stats: import('$lib/stats').CatalogStats;
    }
    // interface PageState {}
    // interface Platform {}
  }
}

declare module 'cytoscape-fcose' {
  // Ambient declaration for cytoscape-fcose — the npm package ships JS
  // only (no .d.ts). We use it as `cytoscape.use(fcose)` so the runtime
  // type doesn't matter beyond "this exports something callable".
  const fcose: (cytoscape: unknown) => void;
  export default fcose;
}

export {};

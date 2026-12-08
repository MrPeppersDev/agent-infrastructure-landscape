// SPDX-License-Identifier: Apache-2.0
// Browser smoke test for the interactive pages: serves web/build over HTTP
// (honouring BASE_PATH) and drives each page in headless Chromium, failing
// on uncaught page errors or on missing results. Run after `npm run build`:
//   BASE_PATH=/agent-infrastructure-landscape node scripts/smoke.mjs
import { createServer } from 'node:http';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright';

const BUILD = resolve(dirname(fileURLToPath(import.meta.url)), '..', 'build');
const BASE = process.env.BASE_PATH ?? '';
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.csv': 'text/csv', '.txt': 'text/plain' };

const server = createServer(async (req, res) => {
  let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (BASE && p.startsWith(BASE)) p = p.slice(BASE.length) || '/';
  const tries = [join(BUILD, p), join(BUILD, p + '.html'), join(BUILD, p, 'index.html')];
  for (const f of tries) {
    try {
      if ((await stat(f)).isFile()) {
        res.writeHead(200, { 'content-type': TYPES[extname(f)] ?? 'application/octet-stream' });
        return res.end(await readFile(f));
      }
    } catch { /* next */ }
  }
  res.writeHead(404, { 'content-type': 'text/html' });
  res.end(await readFile(join(BUILD, '404.html')).catch(() => 'not found'));
});
await new Promise((r) => server.listen(0, r));
const ORIGIN = `http://127.0.0.1:${server.address().port}${BASE}`;

let failures = 0;
const check = (name, ok, detail = '') => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'} ${name}${ok ? '' : ' — ' + detail}`);
  if (!ok) failures++;
};

const browser = await chromium.launch();
const page = await browser.newPage();
const errors = [];
page.on('pageerror', (e) => errors.push(`${page.url()}: ${e.message}`));
const go = async (path) => {
  await page.goto(ORIGIN + path, { waitUntil: 'networkidle' });
  await page.waitForTimeout(400);
};
const texts = async (sel) => (await page.locator(sel).allTextContents()).map((s) => s.replace(/\s+/g, ' ').trim());

try {
  await go('/search?q=' + encodeURIComponent('self-hosted vector db with MCP, python'));
  await page.waitForSelector('.hits li', { timeout: 15000 }).catch(() => {});
  const hits = await texts('.hits li .name');
  check('/search returns ranked hits', hits.length > 0, JSON.stringify(hits));

  await go('/compatibility?ids=mem0--mem0-ai,qdrant--qdrant-tech,neo4j--neo4j-com');
  const pairs = await texts('.pairs > li .head');
  check('/compatibility shows 3 pairs', pairs.length === 3, JSON.stringify(pairs));
  check('/compatibility: Mem0 + Qdrant documented', pairs.some((p) => /Documented/.test(p) && /Mem0/.test(p) && /Qdrant/.test(p)), JSON.stringify(pairs));

  await go('/compare/many?ids=mem0--mem0-ai,qdrant--qdrant-tech');
  await page.waitForSelector('thead th a', { timeout: 15000 }).catch(() => {});
  check('/compare/many loads both systems', (await texts('thead th a')).length === 2);

  await go('/check#deps=npm:flowise,pypi:mem0ai,pypi:kuzu');
  const findings = await texts('.finding .head');
  check('/check permalink restores the result', findings.length >= 2, JSON.stringify(findings));
  check('/check links migration notes', (await page.locator('a[href*="#migrate"]').count()) > 0);
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 20000 }), page.locator('button.sheet-csv').click()]);
  const sheetCsv = await readFile(await dl.path(), 'utf8');
  check('/check security-review sheet downloads with one row per catalogued system', sheetCsv.split('\n').filter(Boolean).length >= 3 && sheetCsv.startsWith('layer,system'), sheetCsv.slice(0, 120));

  await go('/build?product=coding-agent&language=typescript');
  const layers = await texts('.layer h2');
  check('/build shows the coding-agent layers', layers.length >= 7 && layers.some((l) => /sandbox/i.test(l)), JSON.stringify(layers));
  check('/build has picks and a stack.yml', (await texts('.layer .name')).length >= 6 && /components:/.test((await texts('pre.yaml'))[0] ?? ''));
  await go('/compare/mem0--mem0-ai--vs--zep-graphiti--getzep-com');
  check('compare page shows source badges (#333 follow-up)', (await page.locator('td .src').count()) > 3);
  await go('/build?product=coding-agent&language=typescript');
  const ctxHref = (await page.locator('a.dl.ctx').getAttribute('href')) ?? '';
  check('/build offers a context pack for coding agents (#398)', decodeURIComponent(ctxHref).includes('### Working rules'));
  const fb = await page.locator('.layer a.feedback').first().getAttribute('href');
  check('/build has a "Was this pick right?" link per pick', !!fb && fb.includes('template=pick-feedback.yml') && fb.includes('product%3Dcoding-agent'), fb ?? '');
  check('/build maps OWASP risks', (await texts('td.st')).length === 10);

  await go('/choose/framework');
  check('/choose/framework has picks', (await texts('.picks .name')).length > 0);
  await go('/choose/data?existing=true');
  const dataPicks = await texts('.picks .name');
  check('/choose/data honours ?existing', dataPicks.length > 0 && /pgvector|postgres|mongo|elastic|redis|supabase/i.test(dataPicks[0]), JSON.stringify(dataPicks));
  await page.locator('nav.tabs a', { hasText: 'Agent framework' }).click();
  await page.waitForTimeout(500);
  check('chooser tabs switch kind', /framework/.test(page.url()) && (await texts('h1'))[0]?.includes('framework'));

  await go('/choose');
  const boxes = page.locator('td.cmp input');
  await boxes.nth(0).check();
  await boxes.nth(1).check();
  check('/choose compare bar appears', (await page.locator('.bar a.go').count()) === 1);

  await go('/costs?users=50');
  const usd = await texts('.res .usd');
  check('/costs estimates every vendor', usd.length >= 5, JSON.stringify(usd));

  await go('/costs?tab=vector');
  const vusd = await texts('.res .usd');
  check('/costs vector tab prices published vendors', vusd.filter((t) => t.startsWith('$') || t.startsWith('from')).length >= 4, JSON.stringify(vusd));

  await go('/systems/mem0--mem0-ai');
  check('system page has change log', (await page.locator('#changes li').count()) > 0);
  check('system page has correction link', (await page.locator('a[href*="template=correction.yml"]').count()) > 0);

  // Usage evidence on system pages (spec 0014): PR builds have no sample, write-ups still show.
  await go('/systems/qdrant--qdrant-tech');
  const usageText = (await texts('#usage')).join(' ');
  check('system page shows "Seen in use" with linked write-ups', (await page.locator('#usage ul a[href^="http"]').count()) > 0 && /Seen in use/.test(usageText), usageText.slice(0, 120));
  check('system page says so when the sample is missing, or shows its size', /isn't available in this build|sampled/.test(usageText), usageText.slice(0, 160));

  // Catalog silos (taxonomy/silos.json): index, landing page and scoped table.
  await go('/catalogs');
  check('/catalogs lists every silo', (await page.locator('.grid a').count()) >= 10);
  await go('/catalogs/memory');
  check('/catalogs/memory has decide tiles and top systems', (await page.locator('.tiles a').count()) >= 3 && (await page.locator('ol.top li').count()) >= 10);
  await go('/catalogs/coding/browse');
  const codingCount = Number(((await texts('.subtitle'))[0] ?? '').match(/^([\d,]+) systems/)?.[1]?.replace(/,/g, '') ?? 0);
  const codingHeads = await texts('thead th');
  check('/catalogs/coding/browse shows only coding rows', codingCount > 50 && codingCount < 200, `${codingCount} systems`);
  check('/catalogs/coding/browse uses the silo columns', codingHeads.some((h) => /MCP/.test(h)) && !codingHeads.some((h) => /Storage/.test(h)), JSON.stringify(codingHeads));
  const depths = await texts('.row td[data-col="depth"]');
  check('/catalogs/coding/browse shows a depth badge per row (§8.4)', depths.length > 0 && depths.every((d) => ['Full', 'Standard', 'Listed'].includes(d)), depths.slice(0, 3).join(','));
  const feedXml = await readFile(join(BUILD, 'feeds/catalogs/coding.xml'), 'utf8').catch(() => '');
  check('per-silo change feed exists (§8.2)', feedXml.includes('<feed') && feedXml.includes('/catalogs/coding'));

  // Pages fed by slimmed records (#324): they must still render their data.
  await go('/leaderboards');
  check('/leaderboards renders boards', (await page.locator('tbody tr').count()) >= 30);
  await go('/timeline');
  check('/timeline draws bars', (await page.locator('svg rect').count()) >= 50);
  await go('/lineages');
  check('/lineages lists lineages', (await page.locator('li').count()) >= 10);
  await go('/graph');
  await page.waitForTimeout(1500);
  check('/graph mounts the canvas', (await page.locator('canvas').count()) >= 1);

  // Landing page (spec 0015): tasks, areas, evidence, recent changes; no table.
  await go('/');
  const hrefs = await page.locator('main a, .page a').evaluateAll((as) => as.map((a) => a.getAttribute('href')));
  check('landing has one h1 and the six task links', (await page.locator('h1').count()) === 1 && ['/build', '/choose', '/check', '/compare', '/costs', '/catalog'].every((t) => hrefs.some((h) => h?.endsWith(t))), hrefs.slice(0, 12).join(' '));
  check('landing ships no table of systems', (await page.locator('table').count()) === 0);
  const siloCounts = (await texts('#silos .count')).map((t) => Number(t.replace(/,/g, '')));
  check('landing lists every focused catalog with a count', siloCounts.length >= 11 && siloCounts.every((c) => c > 0), siloCounts.join(','));
  const usageLanding = (await texts('#usage')).join(' ');
  check('landing usage section names its sample or says it is missing', /isn't available in this build|public open-source agent projects/.test(usageLanding) && (await page.locator('#usage a[href$="/stacks"]').count()) === 1, usageLanding.slice(0, 120));
  check('landing lists recent lifecycle changes with system links', (await page.locator('#recent li a[href*="/systems/"]').count()) >= 1);
  check('landing has no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  // Beginner's guide (spec 0016): 15 layer cards with counts, examples, three starting paths.
  await go('/guide');
  check('/guide has one h1', (await page.locator('h1').count()) === 1);
  const guideCounts = (await texts('.layer .count')).map((t) => Number(t.replace(/,/g, '')));
  check('/guide shows 15 layer cards, each with a count above 0', (await page.locator('.layer').count()) === 15 && guideCounts.length === 15 && guideCounts.every((c) => c > 0), guideCounts.join(','));
  const egHrefs = await page.locator('.layer .eg a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  check('/guide example links point at /systems/', egHrefs.length > 0 && egHrefs.every((h) => /\/systems\/[^/]+$/.test(h)), egHrefs.slice(0, 4).join(' '));
  const startHrefs = await page.locator('#start a').evaluateAll((as) => as.map((a) => a.getAttribute('href') ?? ''));
  check('/guide has the three where-to-start links', ['/build', '/check', '/choose'].every((t) => startHrefs.some((h) => h.endsWith(t))), startHrefs.join(' '));
  check('/guide has no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth));
  await go('/');
  check('landing links to the guide', (await page.locator('.hero a[href$="/guide"]').count()) === 1);

  await go('/?q=mem0');
  await page.waitForURL(/\/catalog\?q=mem0/, { timeout: 10000 }).catch(() => {});
  check('old /?q= links land on /catalog with the search applied', /\/catalog\?q=mem0/.test(page.url()), page.url());

  await go('/catalog');
  // Match the group's own summary, not an item that happens to contain the word.
  const group = (name) => page.locator('nav.topnav .groups details').filter({ has: page.locator('summary', { hasText: new RegExp('^' + name + '\\b') }) });
  await group('Decide').locator('summary').click();
  await group('Research').locator('summary').click();
  check('Research menu opens', await group('Research').locator('.menu').isVisible());
  check('opening one nav group closes the others (#332)', !(await group('Decide').locator('.menu').isVisible()));
  await page.evaluate(() => document.body.dispatchEvent(new MouseEvent('click', { bubbles: true })));
  check('Research menu closes on an outside click (#328)', !(await group('Research').locator('.menu').isVisible()));
  const navH = await page.evaluate(() => document.querySelector('nav.topnav').getBoundingClientRect().height);
  check('desktop nav fits one row (#332)', navH < 70, `${navH}px`);
  await page.setViewportSize({ width: 390, height: 844 });
  const phoneH = await page.evaluate(() => document.querySelector('nav.topnav').getBoundingClientRect().height);
  check('phone nav is one row with a menu button (#332)', phoneH < 70 && (await page.locator('nav.topnav .burger').isVisible()), `${phoneH}px`);
  await page.locator('nav.topnav .burger').click();
  check('phone menu lists every group', (await page.locator('#nav-panel a').count()) >= 20);
  await page.locator('#nav-panel a', { hasText: 'Check your stack' }).click();
  await page.waitForTimeout(400);
  check('phone menu link navigates and closes the menu', page.url().endsWith('/check') && !(await page.locator('#nav-panel').count()));
  // #335: on a phone the catalog is a card list with no sideways scroll.
  await go('/catalog');
  await page.locator('main.table-shell[data-hydrated]').waitFor();
  const phone = await page.evaluate(() => ({ cards: document.querySelectorAll('ul.cards li').length, table: document.querySelectorAll('.row').length, overflow: document.documentElement.scrollWidth - window.innerWidth }));
  check('phone home shows cards, no table and no sideways scroll', phone.cards > 0 && phone.table === 0 && phone.overflow <= 0, JSON.stringify(phone));
  await page.setViewportSize({ width: 1280, height: 900 });
  const sitemap = await readFile(join(BUILD, 'sitemap.xml'), 'utf8').catch(() => '');
  check('sitemap has no /recommend or redirect-stub URLs (#332)', sitemap.length > 0 && !sitemap.includes('/recommend') && !sitemap.includes('/systems/algolia-neuralsearch--algolia-com<'));
  await go('/search?q=memory');
  await page.waitForSelector('ol.hits li');
  const before = await page.locator('ol.hits li').count();
  await page.locator('button.more').click();
  check('/search shows more than 25 matches on request (#335)', before === 25 && (await page.locator('ol.hits li').count()) > 25);

  // #328: layout at desktop width.
  await page.setViewportSize({ width: 1440, height: 900 });
  await go('/costs');
  const overflow = await page.evaluate(() => [...document.querySelectorAll('form.w label')].filter((l) => {
    const i = l.querySelector('input'); return i && i.getBoundingClientRect().right > l.getBoundingClientRect().right + 1;
  }).length);
  check('/costs inputs stay inside their fields at 1440px', overflow === 0, `${overflow} overflowing`);
  await go('/catalog?view=full');
  const sticky = await page.evaluate(() => {
    const sc = [...document.querySelectorAll('*')].find((e) => e.scrollWidth > e.clientWidth + 50 && ['auto', 'scroll'].includes(getComputedStyle(e).overflowX));
    if (sc) sc.scrollLeft = 700;
    const td = document.querySelector('.row td.sticky-col');
    return td ? getComputedStyle(td).backgroundColor : 'none';
  });
  await page.locator('.row td.sticky-col').first().hover();
  const hoverBg = await page.evaluate(() => getComputedStyle(document.querySelector('.row td.sticky-col')).backgroundColor);
  const opaque = (c) => !/rgba\([^)]*,\s*0?\.\d+\)|transparent/.test(c);
  check('sticky name column stays opaque when scrolled and hovered', opaque(sticky) && opaque(hoverBg), `${sticky} / ${hoverBg}`);
  // #330: the memory taxonomy shows on memory rows only.
  const taxCells = () => page.evaluate(() => {
    const cells = [...document.querySelectorAll('.row td[data-col="tax:storage"]')];
    return { pills: cells.filter((td) => td.querySelector('.tax-pill')).length, na: cells.filter((td) => td.querySelector('.na')).length };
  });
  const memTax = await taxCells();
  await go('/catalog?product=agents&view=full');
  await page.locator('main.table-shell[data-hydrated]').waitFor();
  const agentTax = await taxCells();
  check('taxonomy columns: pills on memory rows, n/a on framework rows', memTax.pills > 0 && agentTax.pills === 0 && agentTax.na > 0, JSON.stringify({ memTax, agentTax }));

  // #331: compact default view, lifecycle column and filter, system-page banner.
  await page.setViewportSize({ width: 1440, height: 900 });
  await go('/catalog');
  const rowH = await page.evaluate(() => document.querySelector('.row')?.getBoundingClientRect().height ?? 0);
  check('compact rows fit about 20 to a 900px screen', rowH > 0 && rowH <= 40, `${rowH}px`);
  check('compact view has a Status column', (await page.locator('.row td[data-col="lifecycle"] .life').count()) > 0);
  await go('/catalog?lifecycle=archived');
  await page.locator('main.table-shell[data-hydrated]').waitFor();
  const lives = await texts('.row td[data-col="lifecycle"]');
  check('?lifecycle=archived shows only archived rows', lives.length > 0 && lives.every((t) => t === 'Archived'), lives.slice(0, 3).join(', '));
  // #334: sparse columns are opt-in in the full view; exports drop empty columns.
  await go('/catalog?view=full');
  await page.locator('main.table-shell[data-hydrated]').waitFor();
  const heads = await texts('.head-row th');
  check('full view hides sparse columns', heads.length > 30 && !heads.includes('Throughput'), `${heads.length} headers`);
  await go('/catalog?view=full&sparse=1');
  await page.locator('main.table-shell[data-hydrated]').waitFor();
  check('sparse toggle adds them', (await texts('.head-row th')).includes('Throughput'));
  const agentsCsv = (await readFile(join(BUILD, 'api/catalogs/agents.csv'), 'utf8')).split('\n')[0].split(',');
  check('catalog CSV drops all-empty columns', !agentsCsv.includes('storage') && agentsCsv.includes('license'), agentsCsv.join(','));

  // Stacks in use (spec 0003, AC5): without collected data the page says so and still lists production write-ups.
  await go('/stacks');
  check('/stacks renders the production write-ups', (await page.locator('#production').count()) === 1 && (await page.locator('main table tbody tr').count()) > 3);
  check('/stacks shows the sample or the not-available note', (await page.locator('#by-layer').count()) === 1 || (await page.locator('p.none').count()) >= 1);
  // Coding-agent rule and per-package lookup (spec 0017).
  {
    const lookup = JSON.parse(await readFile(join(BUILD, 'api/packages/pypi/mem0ai.json'), 'utf8').catch(() => '{}'));
    check('/api/packages/pypi/mem0ai.json names its system and lifecycle', lookup.system?.id === 'mem0--mem0-ai' && typeof lookup.lifecycle?.needs_attention === 'boolean' && Array.isArray(lookup.alternatives), JSON.stringify(lookup).slice(0, 80));
    const pkgIndex = JSON.parse(await readFile(join(BUILD, 'api/packages/index.json'), 'utf8').catch(() => '{}'));
    const paths = Object.values(pkgIndex.packages ?? {}).map((p) => p.path);
    let missing = 0;
    for (const p of paths) if (!(await readFile(join(BUILD, 'api/packages', p)).catch(() => null))) missing++;
    check('every package in /api/packages/index.json has its lookup file', paths.length > 900 && pkgIndex.count === paths.length && missing === 0, `${paths.length} listed, ${missing} missing`);
    const rule = await readFile(join(BUILD, 'rules/ai-dependencies.md'), 'utf8').catch(() => '');
    check('/rules/ai-dependencies.md is the rule', rule.startsWith('## AI dependency checks') && rule.includes('/api/packages/<npm|pypi|docker>/<name>.json'));
    await go('/agents');
    check('/agents has the add, rule, lookup and limits sections', (await page.locator('#add, #rule, #lookup, #limits').count()) === 4 && (await page.locator('main h1').count()) === 1);
    check('/agents shows one command per target and the rule text', (await page.locator('#add ~ .snippet pre').count()) >= 4 && (await page.locator('pre.rule').innerText()).includes('AI dependency checks'));
    check('/agents has no horizontal scroll', await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1));
  }
  // Vendor page (spec 0006): rules, corrections and a badge snippet that follows the typed id.
  await go('/vendors');
  check('/vendors has listing, sources, corrections and badge sections and links /submit', (await page.locator('#listing, #sources, #corrections, #badge').count()) === 4 && (await page.locator('main a[href$="/submit"]').count()) >= 1);
  await page.fill('main input', 'https://example.test/systems/Mem0--mem0-ai');
  const badgeMd = await page.locator('#badge-md').innerText();
  const badgeHtml = await page.locator('#badge-html').innerText();
  check('/vendors badge snippets follow the typed id', /\/systems\/mem0--mem0-ai\)$/.test(badgeMd.trim()) && badgeHtml.includes('/systems/mem0--mem0-ai"'), badgeMd.slice(-60));
  check('/vendors loads no third-party image', (await page.locator('main img').count()) === 0);
  await go('/status');
  check('/status renders (bot table, or the not-available note in local builds)', (await page.locator('table tbody tr').count()) > 5 || (await page.locator('p.none').count()) === 1);
  // #399: /changes#ids= shows one stack's changes.
  await go('/changes#ids=mem0--mem0-ai,smithery--smithery-ai');
  const stackNames = await texts('section.week li .name');
  check('/changes#ids= lists only the stack\'s systems', stackNames.length > 0 && stackNames.every((n) => /Mem0|Smithery/.test(n)) && /your stack/.test((await texts('h1'))[0] ?? ''), stackNames.slice(0, 4).join(', '));
  // #336: /changes lists events by week, with type filters.
  await go('/changes');
  const weeksN = await page.locator('section.week').count();
  const allN = await page.locator('section.week li').count();
  await page.locator('.chips button', { hasText: 'Price change' }).click();
  const types = await texts('section.week li .type');
  check('/changes lists weekly changes and filters by type', weeksN >= 1 && allN > 50 && types.length > 0 && types.length < allN && types.every((t) => t === 'Price change'), `${weeksN} weeks, ${allN} entries, ${types.length} price`);

  // #333: source classes on the Mem0 page and in its API JSON.
  await go('/systems/mem0--mem0-ai');
  check('Mem0 page shows source badges', (await page.locator('.facts .src').count()) > 0 && (await page.locator('#sources .src').count()) > 20);
  check('Mem0 header counts third-party sources', /\d+ with a third-party source/.test(await page.locator('.fresh').innerText()));
  const mem0 = JSON.parse(await readFile(join(BUILD, 'api/systems/mem0--mem0-ai.json'), 'utf8'));
  check('/api/systems/<id>.json carries source_class per cell', mem0.cells.license?.source_class === 'repo' && mem0.corroboration?.third_party_cells > 0);
  await go('/systems/bytebot--bytebot-ai');
  check('archived system page shows the lifecycle banner', (await page.locator('.life-banner').count()) === 1);
} finally {
  await browser.close();
  server.close();
}
check('no uncaught page errors', errors.length === 0, errors.slice(0, 5).join(' | '));
if (failures) {
  console.error(`smoke: ${failures} failure(s)`);
  process.exit(1);
}
console.log('smoke: all passed');

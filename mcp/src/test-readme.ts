// SPDX-License-Identifier: Apache-2.0
// Keeps the package READMEs in step with the code: every MCP tool and every
// CLI command is documented, and no README quotes a stale catalog count.
// Run: npm run build && node dist/test-readme.js
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Works from src/ (tsx) and dist/ (node): both sit one level under mcp/.
const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const read = (p: string) => readFileSync(join(root, p), 'utf-8');

let failures = 0;
function ok(cond: unknown, msg: string): void {
  if (cond) {
    console.log(`  ok   ${msg}`);
  } else {
    failures++;
    console.error(`  FAIL ${msg}`);
  }
}

const unique = (xs: string[]) => [...new Set(xs)];
const serverSrc = read('mcp/src/server.ts');
const cliSrc = read('cli/src/landscape.ts');
const mcpReadme = read('mcp/README.md');
const cliReadme = read('cli/README.md');

const tools = unique([...serverSrc.matchAll(/registerTool\(\s*'([a-z_]+)'/g)].map((m) => m[1]));
const commands = unique([...cliSrc.matchAll(/\bprogram\s*\.command\('([a-z-]+)/g)].map((m) => m[1]));
// Subcommands of `recommend` are documented as `recommend <name>`.
const subcommands = unique([...cliSrc.matchAll(/\brecommend\s*\.command\('([a-z-]+)/g)].map((m) => m[1]));

console.log(`mcp/README.md lists every tool in server.ts (${tools.length})`);
ok(tools.length >= 26, `found ${tools.length} registered tools (expected at least 26)`);
for (const t of tools) ok(mcpReadme.includes('`' + t + '('), `tool ${t} is documented with its inputs`);

console.log(`cli/README.md lists every command in landscape.ts (${commands.length})`);
ok(commands.length >= 23, `found ${commands.length} commands (expected at least 23)`);
for (const c of commands) ok(new RegExp('`' + c + '[` ]').test(cliReadme), `command ${c} is documented`);
for (const c of subcommands) ok(cliReadme.includes('`recommend ' + c), `command recommend ${c} is documented`);

console.log('READMEs and package descriptions carry no stale counts');
const stale = [/\b912\b/, /528 typed/, /\b13 tools\b/, /\b12 (sub)?commands\b/];
for (const [name, text] of [['mcp/README.md', mcpReadme], ['cli/README.md', cliReadme]] as const) {
  for (const re of stale) ok(!re.test(text), `${name} does not match ${re}`);
}

if (failures) {
  console.error(`\n${failures} check(s) failed`);
  process.exit(1);
}
console.log('\nall README checks passed');

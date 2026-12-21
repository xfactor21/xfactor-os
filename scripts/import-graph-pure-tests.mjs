#!/usr/bin/env node
// M17 (Phase 5): import-graph proof that the legacy xOS tree stays dead.
//
// Walks static + dynamic imports from BOTH entry points (src/main.tsx,
// src/widget-main.tsx) and asserts:
//   1. the deleted legacy paths do not exist on disk;
//   2. no reachable module imports a legacy path;
//   3. the live legacy-adjacent modules (studio, terminal) ARE reachable,
//      so this check cannot pass by the graph silently collapsing.
import fs from 'node:fs';
import path from 'node:path';
// Surface failures as GitHub annotations so CI failures are diagnosable without log access.
process.on('uncaughtException', e => { if (process.env.GITHUB_ACTIONS) console.log(`::error::${e.message}`); console.error(e); process.exit(1); });


const root = process.cwd();
const exts = ['.ts', '.tsx', '.js', '.jsx', '.mjs', '.css', '.json'];
let failures = 0;
const assert = (label, ok) => {
  console.log(`${ok ? 'PASS' : 'FAIL'} import-graph: ${label}`);
  if (!ok) failures += 1;
};

function resolveImport(fromFile, spec) {
  if (!spec.startsWith('.')) return null;
  const base = path.resolve(path.dirname(fromFile), spec);
  const candidates = [base, ...exts.map((e) => base + e), ...exts.map((e) => path.join(base, `index${e}`))];
  for (const candidate of candidates) {
    // Normalize to forward slashes: path.relative returns backslashes on
    // Windows, and every comparison below uses forward-slash paths.
    if (fs.existsSync(candidate) && fs.statSync(candidate).isFile()) return path.relative(root, candidate).split(path.sep).join('/');
  }
  return null;
}

function importsOf(file) {
  const text = fs.readFileSync(file, 'utf8');
  const out = [];
  const re = /(?:import|export)[^'"]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g;
  let match;
  while ((match = re.exec(text)) !== null) {
    const resolved = resolveImport(file, match[1] || match[2] || match[3]);
    if (resolved) out.push(resolved);
  }
  return out;
}

const reachable = new Set();
const queue = ['src/main.tsx', 'src/widget-main.tsx'];
while (queue.length > 0) {
  const file = queue.pop();
  if (reachable.has(file)) continue;
  reachable.add(file);
  if (!/\.(ts|tsx|js|jsx)$/.test(file)) continue;
  for (const dep of importsOf(file)) queue.push(dep);
}

const DELETED = [
  'src/components/Shell.tsx',
  'src/components/RoomOutlet.tsx',
  'src/stores/coreGraph.ts',
  'src/core',
  'src/design-system/cockpit',
  'src/design-system/icons/DataIcon.tsx',
  'src/lib/copilotClient.ts',
  'src/lib/offlineSync.ts',
  'src/modules/auth', 'src/modules/browser', 'src/modules/bugs', 'src/modules/capture',
  'src/modules/comms', 'src/modules/copilot', 'src/modules/focus', 'src/modules/knowledge',
  'src/modules/observatory', 'src/modules/onboarding', 'src/modules/projects',
  'src/modules/releases', 'src/modules/roadmaps', 'src/modules/settings', 'src/modules/vault',
];

for (const deleted of DELETED) {
  assert(`deleted path stays deleted: ${deleted}`, !fs.existsSync(path.join(root, deleted)));
  const leaked = [...reachable].some((file) => file === deleted || file.startsWith(`${deleted}/`));
  assert(`no reachable import of: ${deleted}`, !leaked);
}

const syncAdapter = fs.readFileSync(path.join(root, 'src/xfactor/syncAdapter.ts'), 'utf8');
assert('LocalOnlySyncAdapter stays deleted', !syncAdapter.includes('LocalOnlySyncAdapter'));

// Live-edge guard: studio + terminal are real, reachable product code.
// uiStore/toastStore/sound stay because terminal imports them (recorded
// re-scope in the Phase 5 report); assert those edges still exist so a
// future severance updates this test deliberately.
assert('modules/studio is reachable from an entry point', [...reachable].some((f) => f.startsWith('src/modules/studio/')));
assert('modules/terminal is reachable from an entry point', reachable.has('src/modules/terminal/index.tsx'));
assert('terminal live edge to toastStore intact (kept, re-scoped)', reachable.has('src/stores/toastStore.ts'));
assert('terminal live edge to uiStore via sound intact (kept, re-scoped)', reachable.has('src/stores/uiStore.ts'));

if (failures > 0) {
  console.error(`import-graph: ${failures} failure(s)`);
  process.exit(1);
}
console.log(`import-graph: ${reachable.size} modules reachable from main + widget entries; legacy tree absent.`);

#!/usr/bin/env node
// Performance budget (Phase 5): fails loudly when the initial bundle or
// a named lazy chunk grows past its ceiling. Run after `npm run build`:
//
//   node scripts/perf-budget.mjs
//
// Ceilings are set from the measured 0.9.0 build with ~10% headroom.
// Raising a ceiling is a deliberate, reviewed act — update the number
// here and state the reason in the commit.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync } from 'node:zlib';

const dist = path.join(process.cwd(), 'dist');
if (!fs.existsSync(path.join(dist, 'index.html'))) {
  console.error('perf-budget: dist/index.html missing — run npm run build first');
  process.exit(1);
}

const html = fs.readFileSync(path.join(dist, 'index.html'), 'utf8');
const eager = [...new Set([...html.matchAll(/assets\/[^"]+\.js/g)].map((m) => m[0]))];
const sizeOf = (rel) => fs.statSync(path.join(dist, rel)).size;
const gzipOf = (rel) => gzipSync(fs.readFileSync(path.join(dist, rel))).length;

const eagerBytes = eager.reduce((sum, rel) => sum + sizeOf(rel), 0);
const eagerGzip = eager.reduce((sum, rel) => sum + gzipOf(rel), 0);

const assets = fs.readdirSync(path.join(dist, 'assets')).filter((n) => n.endsWith('.js'));
const chunkBytes = (prefix) => {
  const name = assets.find((n) => n.startsWith(prefix));
  return name ? sizeOf(`assets/${name}`) : 0;
};
const totalJs = assets.reduce((sum, n) => sum + sizeOf(`assets/${n}`), 0);

// Measured on the 0.9.0 Phase 5 build (see ship report for the audit):
// eager ≈ 709 kB raw / 214 kB gzip; studio shell 25.5 kB after the
// per-tool lazy sub-split (was a single 2,204.7 kB studio chunk);
// ModelViewer (three.js) is now the largest lazy chunk at ~1,043 kB.
const BUDGETS = [
  { label: 'initial (eager) JS, raw', actual: eagerBytes, ceiling: 820_000 },
  { label: 'initial (eager) JS, gzip', actual: eagerGzip, ceiling: 245_000 },
  { label: 'studio shell chunk (lazy, tools sub-split)', actual: chunkBytes('studio-'), ceiling: 120_000 },
  { label: 'ModelViewer chunk (lazy, three.js)', actual: chunkBytes('ModelViewer-'), ceiling: 1_150_000 },
  { label: 'workbench chunk (lazy)', actual: chunkBytes('DeveloperWorkbench-'), ceiling: 460_000 },
  { label: 'total JS (all chunks)', actual: totalJs, ceiling: 5_200_000 },
];

let failures = 0;
console.log(`perf-budget: eager set = ${eager.join(', ')}`);
for (const budget of BUDGETS) {
  const ok = budget.actual <= budget.ceiling;
  if (!ok) failures += 1;
  console.log(`${ok ? 'PASS' : 'FAIL'} perf-budget: ${budget.label} ${(budget.actual / 1024).toFixed(1)} kB (ceiling ${(budget.ceiling / 1024).toFixed(0)} kB)`);
}
if (failures > 0) {
  console.error(`perf-budget: ${failures} budget(s) exceeded`);
  process.exit(1);
}

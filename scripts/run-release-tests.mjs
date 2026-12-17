// Runs the release-test scripts one by one. On failure, re-emits the failing
// script's output as a GitHub ::error:: annotation so Windows CI failures are
// diagnosable through the annotations API without job-log access.
import { spawnSync } from 'node:child_process';

const scripts = [
  'scripts/release-smoke.mjs',
  'scripts/tauri-permissions-smoke.mjs',
  'scripts/m2-pure-tests.mjs',
  'scripts/plasma-pure-tests.mjs',
  'scripts/m3-spatial-pure-tests.mjs',
  'scripts/m4-workbench-pure-tests.mjs',
  'scripts/m5-true-spatial-pure-tests.mjs',
  'scripts/m6-liquid-body-pure-tests.mjs',
  'scripts/pwa-pure-tests.mjs',
  'scripts/fabrix-pure-tests.mjs',
  'scripts/startup-spatial-pure-tests.mjs',
  'scripts/import-graph-pure-tests.mjs',
];

for (const script of scripts) {
  const result = spawnSync(process.execPath, [script], { encoding: 'utf8' });
  if (result.stdout) process.stdout.write(result.stdout);
  if (result.status !== 0) {
    const detail = `${result.stdout ?? ''}\n${result.stderr ?? ''}`.trim().split('\n').slice(-12).join('%0A');
    if (process.env.GITHUB_ACTIONS) {
      console.log(`::error::${script} exited ${result.status}: ${detail}`);
    }
    if (result.stderr) process.stderr.write(result.stderr);
    console.error(`FAIL: ${script} exited ${result.status}`);
    process.exit(1);
  }
}
console.log(`release tests: ${scripts.length}/${scripts.length} scripts passed`);

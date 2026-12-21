#!/usr/bin/env node
// Keeps package.json's "version" as the single source of truth and mirrors it
// into every release-bearing manifest/lockfile that does not auto-sync with npm.
//
// Usage:
//   node scripts/sync-version.mjs          # sync all release metadata
//   npm run sync-version
//   npm version minor                       # bumps package.json, then runs this
//                                            # automatically via the "version" hook below
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import path from 'node:path';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const pkgPath = path.join(root, 'package.json');
const packageLockPath = path.join(root, 'package-lock.json');
const tauriConfPath = path.join(root, 'src-tauri', 'tauri.conf.json');
const cargoTomlPath = path.join(root, 'src-tauri', 'Cargo.toml');
const cargoLockPath = path.join(root, 'src-tauri', 'Cargo.lock');

const version = JSON.parse(readFileSync(pkgPath, 'utf8')).version;
if (!version) {
  console.error('sync-version: no "version" field in package.json');
  process.exit(1);
}

// package-lock.json: npm stores the root package version in two places.
const packageLock = JSON.parse(readFileSync(packageLockPath, 'utf8'));
packageLock.version = version;
if (!packageLock.packages?.['']) {
  console.error('sync-version: package-lock.json has no root package entry');
  process.exit(1);
}
packageLock.packages[''].version = version;
writeFileSync(packageLockPath, `${JSON.stringify(packageLock, null, 2)}\n`);

// tauri.conf.json: replace the top-level "version" field only.
const tauriVersionRe = /^(\s*"version":\s*)"[^"]*"/m;
const tauriConf = readFileSync(tauriConfPath, 'utf8');
if (!tauriVersionRe.test(tauriConf)) {
  console.error('sync-version: could not find "version" field in tauri.conf.json');
  process.exit(1);
}
writeFileSync(tauriConfPath, tauriConf.replace(tauriVersionRe, `$1"${version}"`));

// Cargo.toml: replace only the [package] version.
const cargoVersionRe = /^(version\s*=\s*)"[^"]*"/m;
const cargoToml = readFileSync(cargoTomlPath, 'utf8');
if (!cargoVersionRe.test(cargoToml)) {
  console.error('sync-version: could not find "version = ..." in Cargo.toml [package]');
  process.exit(1);
}
writeFileSync(cargoTomlPath, cargoToml.replace(cargoVersionRe, `$1"${version}"`));

// Cargo.lock: keep the root xfactor-os package entry aligned as well. Accept
// both LF and CRLF because GitHub's Windows checkout can normalize line endings.
const cargoLock = readFileSync(cargoLockPath, 'utf8');
const cargoLockVersionRe = /(\[\[package\]\]\r?\nname = "xfactor-os"\r?\nversion = )"[^"]*"/;
if (!cargoLockVersionRe.test(cargoLock)) {
  console.error('sync-version: could not find xfactor-os package in Cargo.lock');
  process.exit(1);
}
writeFileSync(cargoLockPath, cargoLock.replace(cargoLockVersionRe, `$1"${version}"`));

// fabriX manifest: the suite registry reads the same release version.
const fabrixManifestPath = path.join(root, 'fabrix.manifest.json');
const fabrixManifest = JSON.parse(readFileSync(fabrixManifestPath, 'utf8'));
fabrixManifest.version = version;
writeFileSync(fabrixManifestPath, `${JSON.stringify(fabrixManifest, null, 2)}\n`);

// Build stamp (Phase 5, P1): {version, build, commit, date} — the single
// identity Vite injects into the header, About block, boot shell, and
// title. Build = GitHub Actions run number in CI; local runs stamp
// `dev-<shortSHA>`. The stamp file is a build artifact (gitignored);
// vite.config.ts recomputes the same identity when it is absent.
function gitShortSha() {
  try { return execSync('git rev-parse --short HEAD', { cwd: root, encoding: 'utf8' }).trim() || 'unknown'; }
  catch { return 'unknown'; }
}
const commit = process.env.GITHUB_SHA?.slice(0, 7) || gitShortSha();
const runNumber = process.env.XFACTOR_BUILD || process.env.GITHUB_RUN_NUMBER;
const buildStamp = {
  version,
  build: runNumber ? String(runNumber) : `dev-${commit}`,
  commit,
  date: new Date().toISOString().slice(0, 10),
};
writeFileSync(path.join(root, 'src', 'xfactor', 'buildStamp.json'), `${JSON.stringify(buildStamp, null, 2)}\n`);

console.log(`sync-version: all release metadata now at ${version} (Build ${buildStamp.build}, commit ${buildStamp.commit})`);

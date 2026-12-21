/**
 * Build identity (Phase 5, P1).
 *
 * One source of truth for what build this is: the semver comes from
 * package.json, the Build number from the release workflow's run number
 * (local builds show `dev-<shortSHA>`), plus the commit and build date.
 * Vite injects all four via `define` (see vite.config.ts); every surface
 * that names the build — header, Settings About, boot shell, document
 * title — reads from here so they can never disagree.
 */

declare const __XFACTOR_VERSION__: string;
declare const __XFACTOR_BUILD__: string;
declare const __XFACTOR_COMMIT__: string;
declare const __XFACTOR_BUILD_DATE__: string;

export const APP_VERSION: string = __XFACTOR_VERSION__;
export const BUILD_ID: string = __XFACTOR_BUILD__;
export const BUILD_COMMIT: string = __XFACTOR_COMMIT__;
export const BUILD_DATE: string = __XFACTOR_BUILD_DATE__;

/** Canonical display form, e.g. `v0.9.0 · Build 171` or `v0.9.0 · Build dev-3dc666b`. */
export const BUILD_LABEL = `v${APP_VERSION} · Build ${BUILD_ID}`;

export type AppRuntime = 'desktop' | 'web';

/** Tauri injects `__TAURI_INTERNALS__` into its webview; plain browsers don't have it. */
export function detectRuntime(win: unknown = typeof window !== 'undefined' ? window : undefined): AppRuntime {
  if (win && typeof win === 'object' && '__TAURI_INTERNALS__' in win) return 'desktop';
  return 'web';
}

export interface BuildInfo {
  version: string;
  build: string;
  commit: string;
  date: string;
  label: string;
  runtime: AppRuntime;
}

export function buildInfo(): BuildInfo {
  return {
    version: APP_VERSION,
    build: BUILD_ID,
    commit: BUILD_COMMIT,
    date: BUILD_DATE,
    label: BUILD_LABEL,
    runtime: detectRuntime(),
  };
}

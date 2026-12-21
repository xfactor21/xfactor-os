import { describe, expect, it } from 'vitest';
import { APP_VERSION, BUILD_COMMIT, BUILD_DATE, BUILD_ID, BUILD_LABEL, buildInfo, detectRuntime } from './buildInfo';

describe('build identity (P1)', () => {
  it('exposes a semver APP_VERSION', () => {
    expect(APP_VERSION).toMatch(/^\d+\.\d+\.\d+$/);
  });

  it('formats the canonical label as v<semver> · Build <id>', () => {
    expect(BUILD_LABEL).toBe(`v${APP_VERSION} · Build ${BUILD_ID}`);
    expect(BUILD_ID.length).toBeGreaterThan(0);
    expect(BUILD_COMMIT.length).toBeGreaterThan(0);
    expect(BUILD_DATE).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });

  it('buildInfo() returns every About field consistently', () => {
    const info = buildInfo();
    expect(info.version).toBe(APP_VERSION);
    expect(info.build).toBe(BUILD_ID);
    expect(info.commit).toBe(BUILD_COMMIT);
    expect(info.date).toBe(BUILD_DATE);
    expect(info.label).toBe(BUILD_LABEL);
    expect(['web', 'desktop']).toContain(info.runtime);
  });

  it('detects the Tauri desktop runtime only when internals are present', () => {
    expect(detectRuntime({ __TAURI_INTERNALS__: {} })).toBe('desktop');
    expect(detectRuntime({})).toBe('web');
    expect(detectRuntime(undefined)).toBe('web');
    expect(detectRuntime(null)).toBe('web');
  });
});

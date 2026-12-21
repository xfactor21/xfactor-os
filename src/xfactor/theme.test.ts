// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACCENT_PRESETS, DEFAULT_WALLPAPER_DIM, MIN_AA_CONTRAST, accentPair, contrastRatio,
  lightenHex, minDimForContrast, normalizeHexColor, worstCaseContrast,
} from './theme';
import { DEFAULT_M6_SETTINGS, applyM6Settings, loadM6Settings, saveM6Settings } from './m6Settings';
import { resetTestStorage } from '../test/setup';

beforeEach(() => {
  resetTestStorage();
  document.documentElement.removeAttribute('style');
  delete document.documentElement.dataset.xfDensity;
  delete document.documentElement.dataset.xfAccent;
});

describe('accent resolution', () => {
  it('presets resolve to their pairs; pink is the default brand accent', () => {
    expect(accentPair('pink', '#000000')).toEqual(ACCENT_PRESETS.pink);
    expect(accentPair('cyan', '#000000').hot).toBe('#00f0ff');
    expect(accentPair('violet', '#000000').accent).toBe('#7c3aed');
  });

  it('custom accent derives a lighter hot companion', () => {
    const pair = accentPair('custom', '#3366cc');
    expect(pair.accent).toBe('#3366cc');
    expect(pair.hot).toBe(lightenHex('#3366cc', 0.22));
    expect(contrastRatio(pair.hot, '#000000')).toBeGreaterThan(contrastRatio(pair.accent, '#000000'));
  });

  it('invalid custom colors fall back to pink', () => {
    expect(normalizeHexColor('not-a-color')).toBe('#ff007f');
    expect(normalizeHexColor('#ABCDEF')).toBe('#abcdef');
    expect(accentPair('custom', 'red').accent).toBe('#ff007f');
  });
});

describe('wallpaper contrast guarantee', () => {
  it('the default dim keeps worst-case contrast at or above AA 4.5:1', () => {
    expect(worstCaseContrast(DEFAULT_WALLPAPER_DIM)).toBeGreaterThanOrEqual(MIN_AA_CONTRAST);
  });

  it('minDimForContrast is the true threshold', () => {
    const min = minDimForContrast(4.5);
    expect(worstCaseContrast(min)).toBeGreaterThanOrEqual(4.5);
    expect(worstCaseContrast(min - 0.02)).toBeLessThan(4.5);
    expect(worstCaseContrast(0)).toBeLessThan(2); // white wallpaper, no dim: unreadable
    expect(worstCaseContrast(0.95)).toBeGreaterThan(9);
  });

  it('contrastRatio matches WCAG reference values', () => {
    expect(contrastRatio('#000000', '#ffffff')).toBeCloseTo(21, 0);
    expect(contrastRatio('#ffffff', '#ffffff')).toBeCloseTo(1, 5);
  });
});

describe('theme persistence (per device)', () => {
  it('accent + density + wallpaper settings round-trip through storage', () => {
    saveM6Settings({
      ...DEFAULT_M6_SETTINGS,
      accent: 'violet',
      customAccent: '#123456',
      density: 'compact',
      wallpaperAssetId: 'asset-1',
      wallpaperDim: 0.9,
      wallpaperBlur: 12,
    });
    const loaded = loadM6Settings();
    expect(loaded.accent).toBe('violet');
    expect(loaded.customAccent).toBe('#123456');
    expect(loaded.density).toBe('compact');
    expect(loaded.wallpaperAssetId).toBe('asset-1');
    expect(loaded.wallpaperDim).toBe(0.9);
    expect(loaded.wallpaperBlur).toBe(12);
  });

  it('applyM6Settings drives CSS variables and data attributes', () => {
    applyM6Settings({ ...DEFAULT_M6_SETTINGS, accent: 'cyan', density: 'compact', wallpaperDim: 0.85, wallpaperBlur: 9 });
    const root = document.documentElement;
    expect(root.style.getPropertyValue('--xf-accent')).toBe('#00c2d8');
    expect(root.style.getPropertyValue('--xf-pink')).toBe('#00c2d8');
    expect(root.style.getPropertyValue('--xf-wallpaper-dim')).toBe('0.85');
    expect(root.style.getPropertyValue('--xf-wallpaper-blur')).toBe('9px');
    expect(root.dataset.xfAccent).toBe('cyan');
    expect(root.dataset.xfDensity).toBe('compact');
  });

  it('corrupt theme values normalize to safe defaults', () => {
    localStorage.setItem('xfactor-m6-settings-v1', JSON.stringify({
      accent: 'neon', customAccent: 'bogus', density: 'tiny', wallpaperDim: 7, wallpaperBlur: -3,
    }));
    const loaded = loadM6Settings();
    expect(loaded.accent).toBe('pink');
    expect(loaded.customAccent).toBe('#ff007f');
    expect(loaded.density).toBe('comfortable');
    expect(loaded.wallpaperDim).toBe(0.95);
    expect(loaded.wallpaperBlur).toBe(0);
  });

  it('brand artwork is never recolored by theming CSS', async () => {
    const { readFileSync } = await import('node:fs');
    const { join } = await import('node:path');
    const css = readFileSync(join(process.cwd(), 'src/xfactor/xfactor.css'), 'utf8');
    // No rule may filter/tint brand art; accent variables drive chrome only.
    const brandRules = css.split('}').filter(rule => rule.includes('xf-brand-art') || rule.includes('xf-brand img'));
    for (const rule of brandRules) {
      expect(rule).not.toMatch(/hue-rotate|sepia|saturate\(/);
    }
    expect(css).toContain('.xf-wallpaper img');
  });

  it('pre-Phase-4 settings payloads load with theme defaults', () => {
    localStorage.setItem('xfactor-m6-settings-v1', JSON.stringify({ uiScale: 1.2, confirmDeletes: true }));
    const loaded = loadM6Settings();
    expect(loaded.accent).toBe('pink');
    expect(loaded.density).toBe('comfortable');
    expect(loaded.wallpaperDim).toBe(DEFAULT_WALLPAPER_DIM);
    expect(loaded.wallpaperAssetId).toBeUndefined();
  });
});

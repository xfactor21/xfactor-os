/**
 * Theming (Phase 4).
 *
 * Accent presets + custom accent, Vault-image Floor wallpaper with
 * dim/blur, and card density. Theming recolors UI chrome only —
 * brand artwork (the xFactor mask, app icon) is never filtered,
 * tinted, or redrawn; the accent variables drive borders, glows,
 * and highlights around it.
 *
 * Contrast rule: Floor text is near-white (#f6f1f4). The wallpaper
 * sits under a black dim overlay. `worstCaseContrast(dim)` assumes
 * the brightest possible wallpaper pixel (pure white) so the
 * default dim guarantees WCAG AA 4.5:1 against ANY image; users
 * may lower the dim, and the Settings readout shows the resulting
 * worst-case ratio honestly.
 */

export type AccentPreset = 'pink' | 'cyan' | 'violet' | 'custom';
export type CardDensity = 'comfortable' | 'compact';

export interface AccentPair {
  /** Primary accent (drives --xf-pink chrome). */
  accent: string;
  /** Hot companion (drives --xf-hot highlights). */
  hot: string;
}

export const ACCENT_PRESETS: Record<Exclude<AccentPreset, 'custom'>, AccentPair> = {
  pink: { accent: '#ff007f', hot: '#ff2aa1' },
  cyan: { accent: '#00c2d8', hot: '#00f0ff' },
  violet: { accent: '#7c3aed', hot: '#8b5cf6' },
};

export const DEFAULT_WALLPAPER_DIM = 0.85;
export const DEFAULT_WALLPAPER_BLUR = 6;
export const MIN_AA_CONTRAST = 4.5;

const HEX_RE = /^#([0-9a-f]{6})$/i;

export function isHexColor(value: unknown): value is string {
  return typeof value === 'string' && HEX_RE.test(value.trim());
}

export function normalizeHexColor(value: unknown, fallback = ACCENT_PRESETS.pink.accent): string {
  return isHexColor(value) ? `#${(value as string).trim().slice(1).toLowerCase()}` : fallback;
}

/** Lighten a hex color toward white by `amount` (0–1); used for the custom hot companion. */
export function lightenHex(hex: string, amount: number): string {
  const clean = normalizeHexColor(hex);
  const n = parseInt(clean.slice(1), 16);
  const mix = (channel: number) => Math.round(channel + (255 - channel) * Math.max(0, Math.min(1, amount)));
  const r = mix((n >> 16) & 0xff);
  const g = mix((n >> 8) & 0xff);
  const b = mix(n & 0xff);
  return `#${[r, g, b].map(c => c.toString(16).padStart(2, '0')).join('')}`;
}

/** Resolve the accent pair for a preset/custom choice. */
export function accentPair(preset: AccentPreset, customAccent: string): AccentPair {
  if (preset === 'custom') {
    const accent = normalizeHexColor(customAccent);
    return { accent, hot: lightenHex(accent, 0.22) };
  }
  return ACCENT_PRESETS[preset] ?? ACCENT_PRESETS.pink;
}

/** sRGB relative luminance of a hex color (WCAG 2.x). */
export function relativeLuminance(hex: string): number {
  const clean = normalizeHexColor(hex, '#ffffff');
  const n = parseInt(clean.slice(1), 16);
  const channel = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * channel((n >> 16) & 0xff) + 0.7152 * channel((n >> 8) & 0xff) + 0.0722 * channel(n & 0xff);
}

/** WCAG contrast ratio between two hex colors (1–21). */
export function contrastRatio(foreground: string, background: string): number {
  const l1 = relativeLuminance(foreground);
  const l2 = relativeLuminance(background);
  const [hi, lo] = l1 >= l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

/** Floor text color used for the contrast guarantee. */
export const FLOOR_TEXT_HEX = '#f6f1f4';

/**
 * Worst-case contrast of Floor text over a wallpaper dimmed by a
 * black overlay at `dim` alpha. The wallpaper is assumed pure
 * white (brightest possible), so the result is a floor guarantee:
 * real wallpapers are darker and score higher.
 */
export function worstCaseContrast(dim: number): number {
  const alpha = Math.max(0, Math.min(1, dim));
  const bgLuminance = (1 - alpha) * relativeLuminance('#ffffff');
  const fgLuminance = relativeLuminance(FLOOR_TEXT_HEX);
  return (fgLuminance + 0.05) / (bgLuminance + 0.05);
}

/** Smallest dim whose worst-case contrast meets `target` (default AA 4.5:1). */
export function minDimForContrast(target = MIN_AA_CONTRAST): number {
  const fgLuminance = relativeLuminance(FLOOR_TEXT_HEX);
  const maxBg = (fgLuminance + 0.05) / target - 0.05;
  if (maxBg >= 1) return 0;
  if (maxBg <= 0) return 1;
  return Math.min(1, Math.max(0, 1 - maxBg));
}

export function clampWallpaperDim(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_WALLPAPER_DIM;
  return Math.max(0, Math.min(0.95, n));
}

export function clampWallpaperBlur(value: unknown): number {
  const n = typeof value === 'number' && Number.isFinite(value) ? value : DEFAULT_WALLPAPER_BLUR;
  return Math.max(0, Math.min(24, Math.round(n)));
}

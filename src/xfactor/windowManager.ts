import type { WindowRect } from './domain';

/**
 * Windowed multi-room mode (Phase 4).
 *
 * Pure focus-stack logic for floating windows. The shell renders
 * windows above the spatial surfaces (Plasma/Matter recast never
 * unmounts them; drag pauses during a recast). At most
 * MAX_FLOATING_WINDOWS float over the current room — the
 * "2-window mode" MVP: the room you are in plus floating windows.
 * Opening beyond the cap replaces the bottom-of-stack window and
 * says so, rather than silently stacking forever.
 *
 * Windowed mode is opt-in per session: the session record lives in
 * sessionStorage, so a reload restores the window layout but a
 * fresh browser session starts single-window. Saved layouts also
 * capture per-incident window rects durably (SavedLayout.windows).
 */

export type WindowKind = 'blackbox' | 'signal' | 'tape' | 'vault';

export interface FloatingWindow {
  id: string;
  kind: WindowKind;
  /** Incident the window is bound to (Blackbox windows). */
  incidentId?: string;
  title: string;
  rect: WindowRect;
  minimized: boolean;
  /** Stack position; higher renders on top. Maintained by bringToFront. */
  z: number;
}

export const MAX_FLOATING_WINDOWS = 2;
export const WINDOW_SESSION_KEY = 'xfactor-windows-session-v1';

export const DEFAULT_WINDOW_RECT: WindowRect = { x: 120, y: 80, w: 560, h: 520 };
export const MIN_WINDOW_W = 300;
export const MIN_WINDOW_H = 220;

export interface WindowSession {
  enabled: boolean;
  windows: FloatingWindow[];
}

export const EMPTY_WINDOW_SESSION: WindowSession = { enabled: false, windows: [] };

function nextZ(windows: FloatingWindow[]): number {
  return windows.reduce((max, w) => Math.max(max, w.z), 0) + 1;
}

/** Clamp a rect inside the main-area bounds, honoring minimum size. */
export function clampWindowRect(rect: WindowRect, bounds: { width: number; height: number }): WindowRect {
  const w = Math.max(MIN_WINDOW_W, Math.min(rect.w, Math.max(MIN_WINDOW_W, bounds.width)));
  const h = Math.max(MIN_WINDOW_H, Math.min(rect.h, Math.max(MIN_WINDOW_H, bounds.height)));
  return {
    w,
    h,
    x: Math.max(0, Math.min(rect.x, Math.max(0, bounds.width - w))),
    y: Math.max(0, Math.min(rect.y, Math.max(0, bounds.height - h))),
  };
}

/** Resize from the bottom-right corner: size changes, origin stays. */
export function resizeWindowRect(rect: WindowRect, dx: number, dy: number, bounds: { width: number; height: number }): WindowRect {
  return clampWindowRect({ ...rect, w: rect.w + dx, h: rect.h + dy }, bounds);
}

/** Move by a pixel delta (transient drag commits through here). */
export function moveWindowRect(rect: WindowRect, dx: number, dy: number, bounds: { width: number; height: number }): WindowRect {
  return clampWindowRect({ ...rect, x: rect.x + dx, y: rect.y + dy }, bounds);
}

export interface OpenWindowResult {
  windows: FloatingWindow[];
  /** The window now focused (new or existing). */
  focusedId: string;
  /** Window replaced to honor the cap, if any. */
  replacedId?: string;
}

/**
 * Open (or focus) a window. A Blackbox window for an incident that
 * already has one focuses it instead of duplicating. At the cap,
 * the bottom-of-stack non-focused window is replaced.
 */
export function openWindow(
  windows: FloatingWindow[],
  request: { id: string; kind: WindowKind; incidentId?: string; title: string; rect?: WindowRect },
  bounds: { width: number; height: number } = { width: 1600, height: 1000 },
): OpenWindowResult {
  const existing = windows.find(w =>
    request.kind === 'blackbox' && request.incidentId
      ? w.kind === 'blackbox' && w.incidentId === request.incidentId
      : w.id === request.id);
  if (existing) {
    return { windows: bringToFront(windows, existing.id), focusedId: existing.id };
  }
  const created: FloatingWindow = {
    id: request.id,
    kind: request.kind,
    incidentId: request.incidentId,
    title: request.title,
    rect: clampWindowRect(request.rect ?? { ...DEFAULT_WINDOW_RECT, x: DEFAULT_WINDOW_RECT.x + windows.length * 36, y: DEFAULT_WINDOW_RECT.y + windows.length * 28 }, bounds),
    minimized: false,
    z: nextZ(windows),
  };
  let next = [...windows, created];
  let replacedId: string | undefined;
  if (next.length > MAX_FLOATING_WINDOWS) {
    const bottom = [...next].filter(w => w.id !== created.id).sort((a, b) => a.z - b.z)[0];
    replacedId = bottom.id;
    next = next.filter(w => w.id !== bottom.id);
  }
  return { windows: next, focusedId: created.id, replacedId };
}

/** Click-to-front: raise one window above all others; un-minimizes it. */
export function bringToFront(windows: FloatingWindow[], id: string): FloatingWindow[] {
  if (!windows.some(w => w.id === id)) return windows;
  const z = nextZ(windows);
  return windows.map(w => (w.id === id ? { ...w, z, minimized: false } : w));
}

export function minimizeWindow(windows: FloatingWindow[], id: string): FloatingWindow[] {
  return windows.map(w => (w.id === id ? { ...w, minimized: true } : w));
}

export function restoreWindow(windows: FloatingWindow[], id: string): FloatingWindow[] {
  return bringToFront(windows, id);
}

export function closeWindow(windows: FloatingWindow[], id: string): FloatingWindow[] {
  return windows.filter(w => w.id !== id);
}

export function setWindowRect(windows: FloatingWindow[], id: string, rect: WindowRect): FloatingWindow[] {
  return windows.map(w => (w.id === id ? { ...w, rect } : w));
}

/** The focused window: highest z among non-minimized, or null. */
export function focusedWindow(windows: FloatingWindow[]): FloatingWindow | null {
  const visible = windows.filter(w => !w.minimized);
  if (!visible.length) return null;
  return [...visible].sort((a, b) => b.z - a.z)[0];
}

/** Windows in render order (bottom → top). */
export function windowsByZ(windows: FloatingWindow[]): FloatingWindow[] {
  return [...windows].sort((a, b) => a.z - b.z);
}

/** Per-incident rects for a saved layout (Blackbox windows only). */
export function windowRectsByIncident(windows: FloatingWindow[]): Record<string, WindowRect> {
  const rects: Record<string, WindowRect> = {};
  for (const w of windows) {
    if (w.kind === 'blackbox' && w.incidentId) rects[w.incidentId] = { ...w.rect };
  }
  return rects;
}

/** Apply saved-layout rects to open Blackbox windows; unknown incidents untouched. */
export function applyLayoutWindowRects(windows: FloatingWindow[], rects: Record<string, WindowRect> | undefined): FloatingWindow[] {
  if (!rects) return windows;
  return windows.map(w => (w.kind === 'blackbox' && w.incidentId && rects[w.incidentId] ? { ...w, rect: { ...rects[w.incidentId] } } : w));
}

/* ---------------- Session persistence (opt-in per session) ---------------- */

export function loadWindowSession(storage: Pick<Storage, 'getItem'> | undefined = safeSessionStorage()): WindowSession {
  if (!storage) return { ...EMPTY_WINDOW_SESSION };
  try {
    const raw = storage.getItem(WINDOW_SESSION_KEY);
    if (!raw) return { ...EMPTY_WINDOW_SESSION };
    const parsed = JSON.parse(raw) as Partial<WindowSession>;
    const windows = Array.isArray(parsed.windows)
      ? parsed.windows.flatMap((w): FloatingWindow[] => {
          if (!w || typeof w !== 'object') return [];
          const candidate = w as Partial<FloatingWindow>;
          if (typeof candidate.id !== 'string' || !candidate.rect) return [];
          const kind: WindowKind = candidate.kind === 'signal' || candidate.kind === 'tape' || candidate.kind === 'vault' ? candidate.kind : 'blackbox';
          return [{
            id: candidate.id,
            kind,
            incidentId: typeof candidate.incidentId === 'string' ? candidate.incidentId : undefined,
            title: typeof candidate.title === 'string' ? candidate.title.slice(0, 160) : 'WINDOW',
            rect: clampWindowRect(candidate.rect as WindowRect, { width: 4000, height: 3000 }),
            minimized: Boolean(candidate.minimized),
            z: typeof candidate.z === 'number' ? candidate.z : 1,
          }];
        }).slice(0, MAX_FLOATING_WINDOWS)
      : [];
    return { enabled: Boolean(parsed.enabled) && windows.length > 0 ? true : Boolean(parsed.enabled), windows };
  } catch {
    return { ...EMPTY_WINDOW_SESSION };
  }
}

export function saveWindowSession(session: WindowSession, storage: Pick<Storage, 'setItem'> | undefined = safeSessionStorage()): void {
  if (!storage) return;
  try {
    storage.setItem(WINDOW_SESSION_KEY, JSON.stringify(session));
  } catch { /* session layout is an enhancement; windows still work in memory */ }
}

function safeSessionStorage(): Storage | undefined {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : undefined;
  } catch {
    return undefined;
  }
}

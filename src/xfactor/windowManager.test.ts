import { describe, expect, it } from 'vitest';
import {
  MAX_FLOATING_WINDOWS, applyLayoutWindowRects, bringToFront, clampWindowRect, closeWindow,
  focusedWindow, loadWindowSession, minimizeWindow, moveWindowRect, openWindow, resizeWindowRect,
  restoreWindow, saveWindowSession, setWindowRect, windowRectsByIncident, windowsByZ,
} from './windowManager';

const bounds = { width: 1200, height: 800 };

describe('window focus stack (Phase 4)', () => {
  it('opens a Blackbox window focused, above the base room', () => {
    const result = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'BLACKBOX // A' }, bounds);
    expect(result.windows).toHaveLength(1);
    expect(focusedWindow(result.windows)?.id).toBe('w1');
    expect(result.windows[0].rect.x).toBeGreaterThanOrEqual(0);
  });

  it('click-to-front raises z-order deterministically', () => {
    let windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds).windows;
    windows = openWindow(windows, { id: 'w2', kind: 'signal', title: 'SIGNAL' }, bounds).windows;
    expect(focusedWindow(windows)?.id).toBe('w2');
    windows = bringToFront(windows, 'w1');
    expect(focusedWindow(windows)?.id).toBe('w1');
    expect(windowsByZ(windows).map(w => w.id)).toEqual(['w2', 'w1']);
    windows = bringToFront(windows, 'w2');
    expect(windowsByZ(windows).map(w => w.id)).toEqual(['w1', 'w2']);
  });

  it('reopening the same incident focuses instead of duplicating', () => {
    let windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds).windows;
    windows = openWindow(windows, { id: 'w2', kind: 'signal', title: 'SIGNAL' }, bounds).windows;
    const again = openWindow(windows, { id: 'w-other', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds);
    expect(again.windows).toHaveLength(2);
    expect(again.focusedId).toBe('w1');
    expect(focusedWindow(again.windows)?.id).toBe('w1');
  });

  it(`caps floating windows at ${MAX_FLOATING_WINDOWS}, replacing the bottom of the stack`, () => {
    let windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds).windows;
    windows = openWindow(windows, { id: 'w2', kind: 'signal', title: 'SIGNAL' }, bounds).windows;
    const third = openWindow(windows, { id: 'w3', kind: 'tape', title: 'TAPE' }, bounds);
    expect(third.windows).toHaveLength(MAX_FLOATING_WINDOWS);
    expect(third.replacedId).toBe('w1');
    expect(third.windows.map(w => w.id).sort()).toEqual(['w2', 'w3']);
    expect(focusedWindow(third.windows)?.id).toBe('w3');
  });

  it('minimize removes focus; restore brings it back to front', () => {
    let windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds).windows;
    windows = openWindow(windows, { id: 'w2', kind: 'signal', title: 'SIGNAL' }, bounds).windows;
    windows = minimizeWindow(windows, 'w2');
    expect(focusedWindow(windows)?.id).toBe('w1');
    windows = restoreWindow(windows, 'w2');
    expect(focusedWindow(windows)?.id).toBe('w2');
    expect(windows.find(w => w.id === 'w2')?.minimized).toBe(false);
  });

  it('close removes the window; unknown ids are no-ops', () => {
    const windows = openWindow([], { id: 'w1', kind: 'tape', title: 'TAPE' }, bounds).windows;
    expect(closeWindow(windows, 'nope')).toHaveLength(1);
    expect(closeWindow(windows, 'w1')).toHaveLength(0);
    expect(bringToFront(windows, 'nope')).toBe(windows);
  });
});

describe('window rects', () => {
  it('clamps position and size inside bounds with minimums', () => {
    expect(clampWindowRect({ x: -50, y: 9000, w: 100, h: 50 }, bounds)).toEqual({ x: 0, y: 800 - 220, w: 300, h: 220 });
    expect(clampWindowRect({ x: 1100, y: 700, w: 560, h: 520 }, bounds)).toEqual({ x: 640, y: 280, w: 560, h: 520 });
  });

  it('move and resize commit through clamping (M3 transient pattern)', () => {
    const start = { x: 100, y: 80, w: 560, h: 520 };
    expect(moveWindowRect(start, 40, -20, bounds)).toEqual({ x: 140, y: 60, w: 560, h: 520 });
    expect(resizeWindowRect(start, 100, 60, bounds)).toEqual({ x: 100, y: 80, w: 660, h: 580 });
    expect(resizeWindowRect(start, -1000, -1000, bounds)).toEqual({ x: 100, y: 80, w: 300, h: 220 });
  });

  it('layout rects round-trip per incident', () => {
    let windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A', rect: { x: 10, y: 20, w: 400, h: 300 } }, bounds).windows;
    windows = openWindow(windows, { id: 'w2', kind: 'signal', title: 'SIGNAL' }, bounds).windows;
    const rects = windowRectsByIncident(windows);
    expect(rects).toEqual({ a: { x: 10, y: 20, w: 400, h: 300 } });
    const moved = setWindowRect(windows, 'w1', { x: 500, y: 400, w: 400, h: 300 });
    const restored = applyLayoutWindowRects(moved, rects);
    expect(restored.find(w => w.id === 'w1')?.rect).toEqual({ x: 10, y: 20, w: 400, h: 300 });
    expect(restored.find(w => w.id === 'w2')?.rect).toEqual(moved.find(w => w.id === 'w2')?.rect);
  });
});

describe('window session persistence (opt-in per session)', () => {
  it('round-trips through session storage; absent storage = single-window default', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v); },
    };
    expect(loadWindowSession(storage)).toEqual({ enabled: false, windows: [] });
    const windows = openWindow([], { id: 'w1', kind: 'blackbox', incidentId: 'a', title: 'A' }, bounds).windows;
    saveWindowSession({ enabled: true, windows }, storage);
    const loaded = loadWindowSession(storage);
    expect(loaded.enabled).toBe(true);
    expect(loaded.windows).toHaveLength(1);
    expect(loaded.windows[0].incidentId).toBe('a');
    expect(loadWindowSession(undefined).enabled).toBe(false);
  });

  it('corrupt session data falls back to single-window', () => {
    const storage = { getItem: () => '{broken', setItem: () => undefined };
    expect(loadWindowSession(storage)).toEqual({ enabled: false, windows: [] });
  });
});

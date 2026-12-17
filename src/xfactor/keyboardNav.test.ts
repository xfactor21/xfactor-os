import { describe, expect, it } from 'vitest';
import type { Position } from './domain';
import { shortcutAllowed } from './a11y';
import {
  NUDGE_COARSE_PCT, NUDGE_STEP_PCT, arrowDirection, initialFocusId, nextFocusId,
  nudgePosition, roomForNumberKey,
} from './keyboardNav';

const positions: Record<string, Position> = {
  a: { x: 5, y: 10, rotation: 0 },
  b: { x: 55, y: 12, rotation: 0 },
  c: { x: 8, y: 60, rotation: 0 },
  d: { x: 58, y: 62, rotation: 0 },
  e: { x: 30, y: 35, rotation: 0 },
};
const ids = Object.keys(positions);

describe('spatial focus movement', () => {
  it('moves right/down/left/up to the nearest aligned card', () => {
    expect(nextFocusId('a', 'right', positions, ids)).toBe('b');
    expect(nextFocusId('a', 'down', positions, ids)).toBe('c');
    expect(nextFocusId('d', 'left', positions, ids)).toBe('c');
    expect(nextFocusId('d', 'up', positions, ids)).toBe('b');
    expect(nextFocusId('e', 'right', positions, ids)).toBe('b');
  });

  it('stays put at the edge (null)', () => {
    expect(nextFocusId('d', 'right', positions, ids)).toBeNull();
    expect(nextFocusId('d', 'down', positions, ids)).toBeNull();
    expect(nextFocusId('a', 'up', positions, ids)).toBeNull();
    expect(nextFocusId('a', 'left', positions, ids)).toBeNull();
    // BETA (55,12) → right lands on DELTA (58,62): slightly right wins over staying.
    expect(nextFocusId('b', 'right', positions, ids)).toBe('d');
  });

  it('initial focus is the topmost-leftmost card', () => {
    expect(initialFocusId(positions, ids)).toBe('a');
    expect(initialFocusId({}, [])).toBeNull();
  });

  it('is deterministic regardless of candidate order', () => {
    const reversed = [...ids].reverse();
    expect(nextFocusId('a', 'right', positions, reversed)).toBe(nextFocusId('a', 'right', positions, ids));
  });
});

describe('nudge', () => {
  const bounds = { cardWidthPct: 20, cardHeightPct: 20 };

  it('nudges 1% fine, 5% coarse, clamped to the floor', () => {
    expect(nudgePosition({ x: 10, y: 10, rotation: 3 }, 'right', false, bounds).x).toBe(10 + NUDGE_STEP_PCT);
    expect(nudgePosition({ x: 10, y: 10, rotation: 3 }, 'down', true, bounds).y).toBe(10 + NUDGE_COARSE_PCT);
    expect(nudgePosition({ x: 79, y: 10, rotation: 0 }, 'right', true, bounds).x).toBe(80);
    expect(nudgePosition({ x: 0, y: 0, rotation: 0 }, 'left', false, bounds).x).toBe(0);
    expect(nudgePosition({ x: 10, y: 10, rotation: 7 }, 'up', false, bounds).rotation).toBe(7);
  });
});

describe('room number keys', () => {
  it('maps 1–0 to the ten rooms in rail order', () => {
    expect(roomForNumberKey('1')).toBe('deck');
    expect(roomForNumberKey('2')).toBe('piles');
    expect(roomForNumberKey('3')).toBe('signal');
    expect(roomForNumberKey('4')).toBe('vault');
    expect(roomForNumberKey('5')).toBe('tape');
    expect(roomForNumberKey('6')).toBe('trash');
    expect(roomForNumberKey('7')).toBe('fabrix');
    expect(roomForNumberKey('8')).toBe('files');
    expect(roomForNumberKey('9')).toBe('browser');
    expect(roomForNumberKey('0')).toBe('terminal');
    expect(roomForNumberKey('a')).toBeNull();
    expect(roomForNumberKey('')).toBeNull();
  });

  it('arrowDirection covers only arrows', () => {
    expect(arrowDirection('ArrowRight')).toBe('right');
    expect(arrowDirection('ArrowUp')).toBe('up');
    expect(arrowDirection('Enter')).toBeNull();
  });
});

describe('editable guards for Phase 4 shortcuts', () => {
  const input = { tagName: 'INPUT', closest: () => null };
  const body = { tagName: 'BODY', closest: () => null };
  const codeMirror = { tagName: 'DIV', closest: (sel: string) => (sel.includes('.cm-editor') ? {} : null) };

  it('Ctrl+Z (undo) never fires in inputs or CodeMirror', () => {
    expect(shortcutAllowed('undo', input)).toBe(false);
    expect(shortcutAllowed('undo', codeMirror)).toBe(false);
    expect(shortcutAllowed('undo', body)).toBe(true);
  });

  it('number keys / pile / arrows share the same guard family', () => {
    expect(shortcutAllowed('other', input)).toBe(false);
    expect(shortcutAllowed('other', codeMirror)).toBe(false);
    expect(shortcutAllowed('other', body)).toBe(true);
    expect(shortcutAllowed('palette-toggle', input)).toBe(true);
  });
});

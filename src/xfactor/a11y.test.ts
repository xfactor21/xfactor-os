import { describe, expect, it } from 'vitest';
import { isEditableTarget, moveActiveIndex, nextTrapIndex, shortcutAllowed, type ClosestCapable } from './a11y';
import { topmostLayer, NO_LAYERS } from './layers';

function fakeTarget(matches: string[], tagName = 'DIV', contentEditable = false): ClosestCapable {
  return {
    tagName,
    isContentEditable: contentEditable,
    closest: (selector: string) => (matches.some(m => selector.includes(m)) ? {} : null),
  };
}

describe('isEditableTarget (M9 shortcut guards)', () => {
  it('recognizes inputs, textareas, selects by tag', () => {
    expect(isEditableTarget(fakeTarget([], 'INPUT'))).toBe(true);
    expect(isEditableTarget(fakeTarget([], 'TEXTAREA'))).toBe(true);
    expect(isEditableTarget(fakeTarget([], 'SELECT'))).toBe(true);
    expect(isEditableTarget(fakeTarget([], 'BUTTON'))).toBe(false);
  });

  it('recognizes contenteditable and CodeMirror surfaces', () => {
    expect(isEditableTarget(fakeTarget([], 'DIV', true))).toBe(true);
    expect(isEditableTarget(fakeTarget(['.cm-editor']))).toBe(true);
    expect(isEditableTarget(fakeTarget(['[contenteditable="true"]']))).toBe(true);
    expect(isEditableTarget(fakeTarget(['[role="textbox"]']))).toBe(true);
  });

  it('plain chrome is not editable; null targets are safe', () => {
    expect(isEditableTarget(fakeTarget([]))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
    expect(isEditableTarget(undefined)).toBe(false);
  });
});

describe('shortcutAllowed matrix', () => {
  const input = fakeTarget([], 'INPUT');
  const editor = fakeTarget(['.cm-editor']);
  const body = fakeTarget([], 'BODY');

  it('palette toggle works from inputs and CodeMirror', () => {
    expect(shortcutAllowed('palette-toggle', input)).toBe(true);
    expect(shortcutAllowed('palette-toggle', editor)).toBe(true);
  });

  it('Ctrl+J and help never fire while typing', () => {
    expect(shortcutAllowed('signal-jump', input)).toBe(false);
    expect(shortcutAllowed('signal-jump', editor)).toBe(false);
    expect(shortcutAllowed('help', input)).toBe(false);
    expect(shortcutAllowed('help', editor)).toBe(false);
  });

  it('shortcuts fire from non-editable chrome', () => {
    expect(shortcutAllowed('signal-jump', body)).toBe(true);
    expect(shortcutAllowed('help', body)).toBe(true);
  });
});

describe('focus trap math', () => {
  it('wraps at both ends', () => {
    expect(nextTrapIndex(3, 2, false)).toBe(0);
    expect(nextTrapIndex(3, 0, true)).toBe(2);
    expect(nextTrapIndex(3, 1, false)).toBe(2);
    expect(nextTrapIndex(3, 1, true)).toBe(0);
  });

  it('enters from outside the trap', () => {
    expect(nextTrapIndex(3, -1, false)).toBe(0);
    expect(nextTrapIndex(3, -1, true)).toBe(2);
    expect(nextTrapIndex(0, -1, false)).toBe(-1);
  });
});

describe('palette listbox navigation', () => {
  it('arrows move and wrap; Home/End jump', () => {
    expect(moveActiveIndex(0, 5, 'ArrowDown')).toBe(1);
    expect(moveActiveIndex(4, 5, 'ArrowDown')).toBe(0);
    expect(moveActiveIndex(0, 5, 'ArrowUp')).toBe(4);
    expect(moveActiveIndex(2, 5, 'Home')).toBe(0);
    expect(moveActiveIndex(2, 5, 'End')).toBe(4);
    expect(moveActiveIndex(-1, 5, 'ArrowDown')).toBe(0);
    expect(moveActiveIndex(0, 0, 'ArrowDown')).toBe(-1);
  });
});

describe('topmostLayer (Escape closes one layer only)', () => {
  it('nothing open → null', () => {
    expect(topmostLayer(NO_LAYERS)).toBeNull();
  });

  it('palette closes before Studio', () => {
    expect(topmostLayer({ ...NO_LAYERS, palette: true, studio: true })).toBe('palette');
  });

  it('Studio alone → studio (exit prompt path)', () => {
    expect(topmostLayer({ ...NO_LAYERS, studio: true })).toBe('studio');
  });

  it('confirm outranks palette; exit prompt outranks Studio', () => {
    expect(topmostLayer({ ...NO_LAYERS, confirm: true, palette: true })).toBe('confirm');
    expect(topmostLayer({ ...NO_LAYERS, studioExitPrompt: true, studio: true })).toBe('studio-exit-prompt');
  });

  it('context menu and tutorial sit above dialogs', () => {
    expect(topmostLayer({ ...NO_LAYERS, cardContextMenu: true, help: true })).toBe('card-context-menu');
    expect(topmostLayer({ ...NO_LAYERS, tutorial: true, palette: true })).toBe('tutorial');
  });
});

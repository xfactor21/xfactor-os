import { beforeEach, describe, expect, it } from 'vitest';
import { freshWorkspace, newIncident, newPile, normalizeWorkspace } from './store';
import { isEntityTrashed, liveIncidents, softDeleteEntity } from './trash';
import {
  UNDO_STACK_CAP, applyUndoToWorkspace, consumeUndo, createUndoEntry, peekUndo, popUndo, pushUndo,
} from './undoStack';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

describe('undo stack (Phase 4 Ctrl+Z)', () => {
  it('pops newest-first and consumes each entry exactly once', () => {
    let stack = pushUndo([], createUndoEntry('DELETED A', { type: 'restore-entity', kind: 'incident', entityId: 'a' }, 1000, 'e1'));
    stack = pushUndo(stack, createUndoEntry('DELETED B', { type: 'restore-entity', kind: 'incident', entityId: 'b' }, 2000, 'e2'));
    expect(peekUndo(stack)?.id).toBe('e2');
    const first = popUndo(stack);
    expect(first.entry?.id).toBe('e2');
    const second = popUndo(first.stack);
    expect(second.entry?.id).toBe('e1');
    const third = popUndo(second.stack);
    expect(third.entry).toBeNull();
  });

  it('toast consumption makes Ctrl+Z skip to the next entry (no double-apply)', () => {
    let stack = pushUndo([], createUndoEntry('DELETED A', { type: 'restore-entity', kind: 'incident', entityId: 'a' }, 1000, 'e1'));
    stack = pushUndo(stack, createUndoEntry('DELETED B', { type: 'restore-entity', kind: 'incident', entityId: 'b' }, 2000, 'e2'));
    stack = consumeUndo(stack, 'e2'); // toast Undo clicked
    expect(popUndo(stack).entry?.id).toBe('e1');
  });

  it('caps the stack', () => {
    let stack: ReturnType<typeof pushUndo> = [];
    for (let i = 0; i < UNDO_STACK_CAP + 5; i += 1) {
      stack = pushUndo(stack, createUndoEntry(`E${i}`, { type: 'restore-workspace' }, i, `e${i}`));
    }
    expect(stack).toHaveLength(UNDO_STACK_CAP);
    expect(stack[0].id).toBe(`e${UNDO_STACK_CAP + 4}`);
  });

  it('entity undo restores a soft-deleted incident with relations intact', () => {
    const ws = freshWorkspace();
    const a = newIncident('ALPHA');
    const b = newIncident('BETA');
    const pile = newPile('PILE');
    a.pileIds = [pile.id];
    a.relatedIncidentIds = [b.id];
    ws.incidents = [a, b];
    ws.piles = [pile];
    ws.positions = { [a.id]: { x: 10, y: 12, rotation: 2 } };
    const deletedAt = Date.now();
    const trashed = normalizeWorkspace(softDeleteEntity(ws, 'incident', a.id, deletedAt))!;
    expect(isEntityTrashed(trashed, 'incident', a.id)).toBe(true);

    const entry = createUndoEntry(`DELETED ${a.name}`, { type: 'restore-entity', kind: 'incident', entityId: a.id }, deletedAt + 500);
    const { state, applied } = applyUndoToWorkspace(trashed, entry, deletedAt + 1000);
    expect(applied).toBe(true);
    const restored = normalizeWorkspace(state)!;
    expect(liveIncidents(restored).map(i => i.id).sort()).toEqual([a.id, b.id].sort());
    const restoredA = restored.incidents.find(i => i.id === a.id)!;
    expect(restoredA.pileIds).toEqual([pile.id]);
    expect(restoredA.relatedIncidentIds).toEqual([b.id]);
    expect(restored.positions[a.id]).toEqual({ x: 10, y: 12, rotation: 2 });
  });

  it('workspace-restore entries are shell-applied, not workspace-applied', () => {
    const ws = freshWorkspace();
    const entry = createUndoEntry('WORKSPACE REPLACED', { type: 'restore-workspace' }, 1000);
    const { state, applied } = applyUndoToWorkspace(ws, entry, 2000);
    expect(applied).toBe(false);
    expect(state).toBe(ws);
  });

  it('undo of an already-restored entity is a no-op', () => {
    const ws = freshWorkspace();
    const a = newIncident('ALPHA');
    ws.incidents = [a];
    const entry = createUndoEntry('DELETED ALPHA', { type: 'restore-entity', kind: 'incident', entityId: a.id }, 1000);
    const { applied } = applyUndoToWorkspace(ws, entry, 2000);
    expect(applied).toBe(false);
  });
});

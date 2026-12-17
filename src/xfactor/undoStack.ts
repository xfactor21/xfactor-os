import type { TrashEntityKind, WorkspaceState } from './domain';
import { restoreEntity } from './trash';

/**
 * Global undo (Phase 4): Ctrl+Z for the last destructive action,
 * beyond the 8-second toast window.
 *
 * Every destructive action pushes an entry. The undo toast and
 * Ctrl+Z consume the same entry — whichever fires first wins, the
 * other becomes a no-op (entries are marked consumed, never
 * double-applied). App-level undo only fires when focus is
 * outside editable fields (the M9 guard family): inside inputs
 * and CodeMirror, Ctrl+Z keeps its native meaning.
 *
 * Entry kinds:
 * - restore-entity: a soft-delete; undo restores from Trash.
 * - restore-workspace: a backup import-replace; undo re-applies
 *   the captured pre-import backup (the shell holds the payload;
 *   the stack stores only its restore-point key / label).
 */

export type UndoAction =
  | { type: 'restore-entity'; kind: TrashEntityKind; entityId: string }
  | { type: 'restore-workspace'; restorePointKey?: string };

export interface UndoEntry {
  id: string;
  label: string;
  at: number;
  action: UndoAction;
  consumed: boolean;
}

export const UNDO_STACK_CAP = 20;

export function createUndoEntry(label: string, action: UndoAction, at: number = Date.now(), id: string = crypto.randomUUID()): UndoEntry {
  return { id, label, at, action, consumed: false };
}

/** Push newest-first, capped; consumed entries drop off first. */
export function pushUndo(stack: UndoEntry[], entry: UndoEntry): UndoEntry[] {
  return [entry, ...stack].slice(0, UNDO_STACK_CAP);
}

/** The entry Ctrl+Z would apply: newest unconsumed, or null. */
export function peekUndo(stack: UndoEntry[]): UndoEntry | null {
  return stack.find(entry => !entry.consumed) ?? null;
}

/** Mark an entry consumed (toast undo and Ctrl+Z share this). */
export function consumeUndo(stack: UndoEntry[], id: string): UndoEntry[] {
  return stack.map(entry => (entry.id === id ? { ...entry, consumed: true } : entry));
}

export interface PopUndoResult {
  stack: UndoEntry[];
  entry: UndoEntry | null;
}

/** Pop = peek + consume in one step, for the Ctrl+Z path. */
export function popUndo(stack: UndoEntry[]): PopUndoResult {
  const entry = peekUndo(stack);
  if (!entry) return { stack, entry: null };
  return { stack: consumeUndo(stack, entry.id), entry };
}

/**
 * Apply an entity-restore undo to a workspace. Workspace-restore
 * entries are applied by the shell (they need IndexedDB), so this
 * returns the state unchanged for them and reports `applied:false`.
 */
export function applyUndoToWorkspace(state: WorkspaceState, entry: UndoEntry, at: number = Date.now()): { state: WorkspaceState; applied: boolean } {
  if (entry.action.type === 'restore-entity') {
    const next = restoreEntity(state, entry.action.kind, entry.action.entityId, at);
    return { state: next, applied: next !== state };
  }
  return { state, applied: false };
}

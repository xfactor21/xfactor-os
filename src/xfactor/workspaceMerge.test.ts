import { describe, expect, it } from 'vitest';
import type { WorkspaceState } from './domain';
import { freshWorkspace, newIncident } from './store';
import { mergeWorkspaces, resolveSyncConflict, withTombstone } from './workspaceMerge';

function wsWith(incidents: WorkspaceState['incidents'], updatedAt = 1000): WorkspaceState {
  return { ...freshWorkspace(), incidents, updatedAt };
}

function incident(id: string, name: string, updatedAt: number) {
  return { ...newIncident(name), id, createdAt: updatedAt - 10, updatedAt };
}

describe('mergeWorkspaces (per-entity LWW)', () => {
  it('keeps the newer copy of each entity independently', () => {
    const local = wsWith([incident('a', 'A local new', 300), incident('b', 'B local old', 100)]);
    const remote = wsWith([incident('a', 'A remote old', 200), incident('b', 'B remote new', 400)]);
    const merged = mergeWorkspaces(local, remote);
    expect(merged.incidents.find(i => i.id === 'a')?.name).toBe('A local new');
    expect(merged.incidents.find(i => i.id === 'b')?.name).toBe('B remote new');
  });

  it('unions entities that exist on only one side', () => {
    const merged = mergeWorkspaces(wsWith([incident('a', 'A', 100)]), wsWith([incident('b', 'B', 100)]));
    expect(merged.incidents.map(i => i.id).sort()).toEqual(['a', 'b']);
  });

  it('remote wins exact timestamp ties (server tiebreak)', () => {
    const merged = mergeWorkspaces(wsWith([incident('a', 'local', 100)]), wsWith([incident('a', 'remote', 100)]));
    expect(merged.incidents[0].name).toBe('remote');
  });

  it('a tombstone deletes a stale copy on the other side', () => {
    const now = Date.now();
    const local = withTombstone(wsWith([]), 'incident', 'a', now - 500);
    const remote = wsWith([incident('a', 'stale', now - 1000)]);
    const merged = mergeWorkspaces(local, remote);
    expect(merged.incidents).toEqual([]);
    expect(merged.tombstones).toHaveLength(1);
  });

  it('an edit after the deletion resurrects the entity', () => {
    const now = Date.now();
    const local = withTombstone(wsWith([]), 'incident', 'a', now - 500);
    const remote = wsWith([incident('a', 'edited after delete', now - 100)]);
    const merged = mergeWorkspaces(local, remote);
    expect(merged.incidents.map(i => i.id)).toEqual(['a']);
  });

  it('merge clock is max(local, remote), never now (tabs converge)', () => {
    const merged = mergeWorkspaces(wsWith([], 100), wsWith([], 200));
    expect(merged.updatedAt).toBe(200);
  });

  it('dirty-field guard: in-progress local edits survive a cross-tab save', () => {
    // Tab A is typing in incident 'a'; Tab B saved a newer copy of 'a' plus
    // a new incident 'b'. A's text must not be replaced; B's work arrives.
    const tabA = wsWith([incident('a', 'A typing in progress', 100)]);
    const tabB = wsWith([incident('a', 'B stale overwrite', 999), incident('b', 'B new work', 999)]);
    const merged = mergeWorkspaces(tabA, tabB, { protectLocalIds: new Set(['a']) });
    expect(merged.incidents.find(i => i.id === 'a')?.name).toBe('A typing in progress');
    expect(merged.incidents.find(i => i.id === 'b')?.name).toBe('B new work');
  });

  it('unions activity by id, newest first', () => {
    const local = { ...wsWith([]), activity: [{ id: 'e1', type: 'x', label: 'one', createdAt: 10 }] };
    const remote = { ...wsWith([]), activity: [{ id: 'e2', type: 'x', label: 'two', createdAt: 20 }, { id: 'e1', type: 'x', label: 'one', createdAt: 10 }] };
    const merged = mergeWorkspaces(local, remote);
    expect(merged.activity.map(a => a.id)).toEqual(['e2', 'e1']);
  });
});

describe('resolveSyncConflict', () => {
  const local = wsWith([incident('a', 'mine', 100)]);
  const remote = wsWith([incident('b', 'theirs', 100)]);

  it('keep-mine returns the local workspace', () => {
    expect(resolveSyncConflict(local, remote, 'keep-mine').incidents.map(i => i.id)).toEqual(['a']);
  });

  it('take-remote returns the remote workspace', () => {
    expect(resolveSyncConflict(local, remote, 'take-remote').incidents.map(i => i.id)).toEqual(['b']);
  });

  it('merge keeps both sides', () => {
    expect(resolveSyncConflict(local, remote, 'merge').incidents.map(i => i.id).sort()).toEqual(['a', 'b']);
  });
});

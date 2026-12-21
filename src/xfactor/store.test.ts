import { beforeEach, describe, expect, it } from 'vitest';
import {
  QUARANTINE_PREFIX, WORKSPACE_STORAGE_KEY, dismissQuarantine, exportWorkspace,
  freshWorkspace, importWorkspace, loadWorkspaceWithRecovery, migrateWorkspacePayload,
  newIncident, normalizeWorkspace, normalizeWorkspaceLenient, pruneTombstones,
  saveWorkspace, workspaceClock,
} from './store';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

describe('normalizeWorkspace', () => {
  it('normalizes a valid v2 workspace and clamps unsafe values', () => {
    const clean = normalizeWorkspace({
      schemaVersion: 2,
      incidents: [{ id: 'i1', name: 'A', heat: 999, status: 'BAD', tags: 'bad' }],
      piles: [], signals: [], assets: [], activity: [],
      positions: { i1: { x: -4, y: 999, rotation: 999 } }, savedLayouts: [],
    });
    expect(clean).not.toBeNull();
    expect(clean!.incidents[0].heat).toBe(100);
    expect(clean!.positions.i1.y).toBe(100);
    expect(clean!.tombstones).toEqual([]);
  });

  it('rejects non-v2 payloads on the strict path', () => {
    expect(normalizeWorkspace({ schemaVersion: 1 })).toBeNull();
    expect(normalizeWorkspace(null)).toBeNull();
    expect(normalizeWorkspace('nope')).toBeNull();
  });

  it('drops broken entities but keeps valid siblings', () => {
    const clean = normalizeWorkspace({
      schemaVersion: 2,
      incidents: [{ id: 'good', name: 'G' }, { name: 'no id' }, null, 42],
      piles: [], signals: [{ id: 's1', text: 'hi', incidentId: 'missing' }],
      assets: [], activity: [], positions: {}, savedLayouts: [],
    });
    expect(clean!.incidents.map(i => i.id)).toEqual(['good']);
    expect(clean!.signals[0].incidentId).toBeUndefined();
  });

  it('applies tombstones and prunes ones older than 90 days', () => {
    const now = Date.now();
    const clean = normalizeWorkspace({
      schemaVersion: 2,
      incidents: [
        { id: 'dead', name: 'D', createdAt: now - 1000, updatedAt: now - 1000 },
        { id: 'back', name: 'B', createdAt: now - 5000, updatedAt: now },
      ],
      piles: [], signals: [], assets: [], activity: [], positions: {}, savedLayouts: [],
      tombstones: [
        { kind: 'incident', id: 'dead', deletedAt: now - 500 },
        { kind: 'incident', id: 'back', deletedAt: now - 4000 },
        { kind: 'incident', id: 'ancient', deletedAt: now - 91 * 24 * 60 * 60 * 1000 },
      ],
    });
    // 'dead' was deleted after its last edit; 'back' was edited after deletion.
    expect(clean!.incidents.map(i => i.id)).toEqual(['back']);
    expect(clean!.tombstones.map(t => t.id).sort()).toEqual(['back', 'dead']);
  });

  it('pruneTombstones keeps the newest per entity', () => {
    const now = Date.now();
    const pruned = pruneTombstones([
      { kind: 'asset', id: 'a', deletedAt: now - 100 },
      { kind: 'asset', id: 'a', deletedAt: now - 50 },
      { kind: 'asset', id: 'b', deletedAt: now - 91 * 24 * 60 * 60 * 1000 },
    ], now);
    expect(pruned).toEqual([{ kind: 'asset', id: 'a', deletedAt: now - 50 }]);
  });
});

describe('workspaceClock', () => {
  it('is the max of workspace and entity timestamps, including tombstones', () => {
    const ws = freshWorkspace();
    ws.updatedAt = 100;
    ws.incidents = [{ ...newIncident('X'), createdAt: 200, updatedAt: 300 }];
    ws.tombstones = [{ kind: 'incident', id: 'gone', deletedAt: 400 }];
    expect(workspaceClock(ws)).toBe(400);
  });
});

describe('migrations', () => {
  it('migrates a v1 payload to v2 instead of treating it as corrupt', () => {
    const migrated = migrateWorkspacePayload({ schemaVersion: 1, incidents: [] });
    expect(migrated?.schemaVersion).toBe(2);
  });

  it('loads a v1-shaped stored payload without quarantine', () => {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({
      schemaVersion: 1,
      incidents: [{ id: 'old', name: 'OLD', createdAt: 5, updatedAt: 5 }],
      piles: [], signals: [], assets: [], activity: [], positions: {}, savedLayouts: [],
    }));
    const { workspace, recovery } = loadWorkspaceWithRecovery();
    expect(workspace.incidents.map(i => i.id)).toEqual(['old']);
    expect(recovery).toBeUndefined();
  });
});

describe('corrupt-workspace quarantine (B5)', () => {
  it('quarantines truncated JSON byte-identically and starts fresh', () => {
    const raw = '{"schemaVersion":2,"incidents":[{"id":"i1"';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, raw);
    const { workspace, recovery } = loadWorkspaceWithRecovery();
    expect(workspace.incidents).toEqual([]);
    expect(recovery?.reason).toBe('parse');
    expect(recovery?.quarantineKey).toBeTruthy();
    expect(localStorage.getItem(recovery!.quarantineKey!)).toBe(raw);
    expect(recovery!.raw).toBe(raw);
  });

  it('quarantines valid JSON with a broken schema', () => {
    const raw = JSON.stringify({ schemaVersion: 99, incidents: 'everything is broken' });
    localStorage.setItem(WORKSPACE_STORAGE_KEY, raw);
    const { workspace, recovery } = loadWorkspaceWithRecovery();
    expect(workspace.incidents).toEqual([]);
    expect(recovery?.reason).toBe('schema');
    expect(localStorage.getItem(recovery!.quarantineKey!)).toBe(raw);
  });

  it('fresh saves after quarantine never overwrite the quarantine, and the banner persists until dismissed', () => {
    const raw = '{"schemaVersion":2,"incidents":';
    localStorage.setItem(WORKSPACE_STORAGE_KEY, raw);
    const first = loadWorkspaceWithRecovery();
    const key = first.recovery!.quarantineKey!;
    // Simulate the mount save effect writing the fresh workspace.
    expect(saveWorkspace(first.workspace)).toBe(true);
    const second = loadWorkspaceWithRecovery();
    expect(localStorage.getItem(key)).toBe(raw);
    expect(second.recovery?.reason).toBe('previous');
    expect(second.recovery?.quarantineKey).toBe(key);
    dismissQuarantine(key);
    const third = loadWorkspaceWithRecovery();
    expect(third.recovery).toBeUndefined();
    // Dismissal hides the banner; the quarantined data itself survives.
    expect(localStorage.getItem(key)).toBe(raw);
    expect(key.startsWith(QUARANTINE_PREFIX)).toBe(true);
  });

  it('attempt-restore path: lenient normalize recovers a damaged-but-parseable payload', () => {
    const damaged = { incidents: [{ id: 'i9', name: 'SURVIVOR' }], signals: 'broken' };
    const restored = normalizeWorkspaceLenient(damaged);
    expect(restored?.incidents.map(i => i.id)).toEqual(['i9']);
    expect(normalizeWorkspaceLenient(null)).toBeNull();
    expect(normalizeWorkspaceLenient('junk')).toBeNull();
  });
});

describe('legacy export/import round-trip', () => {
  it('exportWorkspace output imports back', () => {
    const ws = freshWorkspace();
    ws.incidents = [newIncident('ROUND TRIP')];
    const restored = importWorkspace(exportWorkspace(ws));
    expect(restored?.incidents[0].name).toBe('ROUND TRIP');
  });

  it('importWorkspace rejects garbage', () => {
    expect(importWorkspace('not json')).toBeNull();
    expect(importWorkspace('{"hello":true}')).toBeNull();
  });
});

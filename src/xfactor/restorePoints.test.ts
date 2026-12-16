import { beforeEach, describe, expect, it } from 'vitest';
import { freshWorkspace, newAsset, newIncident, newSignal, normalizeWorkspace } from './store';
import { getAssetBlob, putAssetBlob } from './assetStore';
import {
  MAX_RESTORE_POINTS, createRestorePoint, dailyRestoreDateKey, deleteRestorePoint,
  listRestorePoints, markDailyRestorePointTaken, pruneRestorePoints,
  rollbackToRestorePoint, shouldCreateDailyRestorePoint,
} from './restorePoints';
import { resetTestStorage } from '../test/setup';

beforeEach(async () => {
  resetTestStorage();
  // fake-indexeddb persists across tests in this file; start clean.
  for (const point of await listRestorePoints().catch(() => [])) {
    await deleteRestorePoint(point.key);
  }
});

async function fixture() {
  const ws = freshWorkspace();
  const a = newIncident('ALPHA');
  a.nextMove = 'Ship it';
  const b = newIncident('BETA');
  const signal = newSignal('call supplier', 'task', a.id);
  const asset = newAsset('photo.png', 'image', undefined, a.id, 'file');
  asset.blobKey = 'file-rp-1';
  asset.size = 5;
  await putAssetBlob('file-rp-1', new Blob(['hello'], { type: 'image/png' }));
  ws.incidents = [a, b];
  ws.signals = [signal];
  ws.assets = [asset];
  return { ws: normalizeWorkspace(ws)!, a, b, signal, asset };
}

describe('restore points (Phase 4)', () => {
  it('create → destructive edits → rollback restores the snapshot exactly', async () => {
    const { ws, a } = await fixture();
    const meta = await createRestorePoint(ws, 'manual', '0.8.2');
    expect(meta.full).toBe(true);
    expect(meta.counts).toEqual({ incidents: 2, assets: 1, piles: 0, signals: 1 });
    expect(meta.blobCount).toBe(1);

    // Destructive edits: rename, delete an incident + the asset.
    const damaged = normalizeWorkspace({
      ...ws,
      incidents: ws.incidents.filter(i => i.id !== a.id).map(i => ({ ...i, name: 'RENAMED' })),
      assets: [],
      signals: [],
    })!;
    const result = await rollbackToRestorePoint(meta.key, damaged, '0.8.2');
    expect(result.workspace.incidents.map(i => i.name).sort()).toEqual(['ALPHA', 'BETA']);
    expect(result.workspace.incidents.find(i => i.id === a.id)?.nextMove).toBe('Ship it');
    expect(result.workspace.signals).toHaveLength(1);
    expect(result.workspace.assets).toHaveLength(1);
    const blob = await getAssetBlob('file-rp-1');
    expect(blob).not.toBeNull();
    expect(await blob!.text()).toBe('hello');
  });

  it('rollback snapshots the current state first (reversible rollback)', async () => {
    const { ws } = await fixture();
    const meta = await createRestorePoint(ws, 'manual', '0.8.2');
    const damaged = normalizeWorkspace({ ...ws, incidents: [] })!;
    const result = await rollbackToRestorePoint(meta.key, damaged, '0.8.2');
    const points = await listRestorePoints();
    const pre = points.find(p => p.key === result.preRollbackKey);
    expect(pre).toBeTruthy();
    expect(pre!.reason).toBe('pre-rollback');
    expect(pre!.counts.incidents).toBe(0); // captured the damaged state
    // And rolling back to the pre-rollback point returns the damage.
    const backAgain = await rollbackToRestorePoint(result.preRollbackKey, result.workspace, '0.8.2');
    expect(backAgain.workspace.incidents).toHaveLength(0);
  });

  it('retention caps by count and by total bytes, newest always survives', async () => {
    const { ws } = await fixture();
    for (let i = 0; i < MAX_RESTORE_POINTS + 3; i += 1) {
      await createRestorePoint(ws, 'manual', '0.8.2');
    }
    const points = await listRestorePoints();
    expect(points.length).toBeLessThanOrEqual(MAX_RESTORE_POINTS);

    // Byte cap: prune to a 1-byte budget — only the newest survives.
    const pruned = await pruneRestorePoints(MAX_RESTORE_POINTS, 1);
    expect(pruned.length).toBe(points.length - 1);
    const remaining = await listRestorePoints();
    expect(remaining).toHaveLength(1);
    expect(remaining[0].key).toBe(points[0].key);
  });

  it('delete removes a point; rollback to a missing point throws without touching state', async () => {
    const { ws } = await fixture();
    const meta = await createRestorePoint(ws, 'manual', '0.8.2');
    await deleteRestorePoint(meta.key);
    expect(await listRestorePoints()).toHaveLength(0);
    await expect(rollbackToRestorePoint(meta.key, ws, '0.8.2')).rejects.toThrow(/not found/i);
  });

  it('list reports timestamps, reasons, and byte sizes for the Settings UI', async () => {
    const { ws } = await fixture();
    await createRestorePoint(ws, 'pre-import', '0.8.2');
    const [point] = await listRestorePoints();
    expect(point.reason).toBe('pre-import');
    expect(point.createdAt).toBeGreaterThan(0);
    expect(point.bytes).toBeGreaterThan(100);
  });
});

describe('daily restore point', () => {
  it('is due once per day and not again after marking', () => {
    const map = new Map<string, string>();
    const storage = {
      getItem: (k: string) => map.get(k) ?? null,
      setItem: (k: string, v: string) => { map.set(k, v); },
    };
    const today = new Date(2026, 11, 15, 9).getTime();
    expect(shouldCreateDailyRestorePoint(today, storage)).toBe(true);
    map.set('xfactor-os-last-daily-restore-point', dailyRestoreDateKey(today));
    expect(shouldCreateDailyRestorePoint(today, storage)).toBe(false);
    const tomorrow = today + 24 * 60 * 60 * 1000;
    expect(shouldCreateDailyRestorePoint(tomorrow, storage)).toBe(true);
    const broken = { getItem: () => { throw new Error('disabled'); } };
    expect(shouldCreateDailyRestorePoint(today, broken)).toBe(false);
  });

  it('markDailyRestorePointTaken records today', () => {
    const today = new Date(2026, 11, 15, 9).getTime();
    markDailyRestorePointTaken(today);
    expect(shouldCreateDailyRestorePoint(today)).toBe(false);
  });
});

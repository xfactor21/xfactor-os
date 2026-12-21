import { beforeEach, describe, expect, it } from 'vitest';
import {
  ACTIVITY_CAP, TRASH_RETENTION_MS, appendCoalescedIncidentEdit, freshWorkspace,
  newAsset, newIncident, newLayout, newPile, newSignal, normalizeWorkspace,
} from './store';
import {
  daysRemainingInTrash, isEntityTrashed, liveAssets, liveIncidents, liveLayouts,
  livePiles, liveSignals, permanentlyDeleteEntity, restoreEntity, softDeleteEntity,
  trashedEntities,
} from './trash';
import { mergeWorkspaces } from './workspaceMerge';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

const DAY = 24 * 60 * 60 * 1000;

function fixture() {
  const ws = freshWorkspace();
  const a = newIncident('ALPHA');
  const b = newIncident('BETA');
  const pile = newPile('DAMAGE PILE');
  a.pileIds = [pile.id];
  a.relatedIncidentIds = [b.id];
  b.relatedIncidentIds = [a.id];
  const signal = newSignal('call supplier', 'task', a.id);
  const asset = newAsset('photo.png', 'image', undefined, a.id, 'file');
  asset.blobKey = 'file-1';
  const layout = newLayout('DAMAGE 1', { [a.id]: { x: 10, y: 12, rotation: 2 } });
  ws.incidents = [a, b];
  ws.piles = [pile];
  ws.signals = [signal];
  ws.assets = [asset];
  ws.savedLayouts = [layout];
  ws.positions = { [a.id]: { x: 10, y: 12, rotation: 2 }, [b.id]: { x: 60, y: 40, rotation: 0 } };
  ws.selectedIncidentId = a.id;
  return { ws, a, b, pile, signal, asset, layout };
}

describe('soft-delete / restore round-trips (M1)', () => {
  it('incident: trash hides it from live lists, restore returns it byte-identical', () => {
    const { ws, a, b, pile } = fixture();
    const at = Date.now();
    const trashed = normalizeWorkspace(softDeleteEntity(ws, 'incident', a.id, at))!;
    expect(liveIncidents(trashed).map(i => i.id)).toEqual([b.id]);
    expect(trashed.incidents.find(i => i.id === a.id)?.deletedAt).toBe(at);
    // Relations, membership, position, and links survive in Trash.
    expect(trashed.incidents.find(i => i.id === b.id)?.relatedIncidentIds).toEqual([a.id]);
    expect(trashed.positions[a.id]).toEqual({ x: 10, y: 12, rotation: 2 });
    expect(trashed.selectedIncidentId).toBeUndefined();
    expect(trashed.activity[0]).toMatchObject({ entityKind: 'incident', entityId: a.id });

    const restored = normalizeWorkspace(restoreEntity(trashed, 'incident', a.id, at + 1000))!;
    const back = restored.incidents.find(i => i.id === a.id)!;
    expect(back.deletedAt).toBeUndefined();
    expect(back.name).toBe('ALPHA');
    expect(back.pileIds).toEqual([pile.id]);
    expect(back.relatedIncidentIds).toEqual([b.id]);
    expect(restored.positions[a.id]).toEqual({ x: 10, y: 12, rotation: 2 });
    expect(liveIncidents(restored)).toHaveLength(2);
  });

  it('pile: membership survives trash and restore', () => {
    const { ws, a, pile } = fixture();
    const trashed = normalizeWorkspace(softDeleteEntity(ws, 'pile', pile.id))!;
    expect(livePiles(trashed)).toEqual([]);
    expect(trashed.incidents.find(i => i.id === a.id)?.pileIds).toEqual([pile.id]);
    const restored = normalizeWorkspace(restoreEntity(trashed, 'pile', pile.id))!;
    expect(livePiles(restored).map(p => p.id)).toEqual([pile.id]);
    expect(restored.incidents.find(i => i.id === a.id)?.pileIds).toEqual([pile.id]);
  });

  it('signal and asset: trash filters lists, restore re-links the incident', () => {
    const { ws, a, signal, asset } = fixture();
    let next = softDeleteEntity(ws, 'signal', signal.id);
    next = softDeleteEntity(next, 'asset', asset.id);
    const trashed = normalizeWorkspace(next)!;
    expect(liveSignals(trashed)).toEqual([]);
    expect(liveAssets(trashed)).toEqual([]);
    expect(trashed.signals[0].incidentId).toBe(a.id);
    expect(trashed.assets[0].blobKey).toBe('file-1');

    let back = restoreEntity(trashed, 'signal', signal.id);
    back = restoreEntity(back, 'asset', asset.id);
    const restored = normalizeWorkspace(back)!;
    expect(liveSignals(restored)).toHaveLength(1);
    expect(liveAssets(restored)).toHaveLength(1);
    expect(restored.assets[0].incidentId).toBe(a.id);
  });

  it('layout: trash hides it from the strip, restore brings it back', () => {
    const { ws, layout } = fixture();
    const trashed = normalizeWorkspace(softDeleteEntity(ws, 'layout', layout.id))!;
    expect(liveLayouts(trashed)).toEqual([]);
    expect(trashed.savedLayouts).toHaveLength(1);
    const restored = normalizeWorkspace(restoreEntity(trashed, 'layout', layout.id))!;
    expect(liveLayouts(restored).map(l => l.id)).toEqual([layout.id]);
  });

  it('soft-deleting twice or restoring a live entity is a no-op', () => {
    const { ws, a } = fixture();
    const once = softDeleteEntity(ws, 'incident', a.id);
    expect(softDeleteEntity(once, 'incident', a.id)).toBe(once);
    expect(restoreEntity(ws, 'incident', a.id)).toBe(ws);
    expect(softDeleteEntity(ws, 'incident', 'missing')).toBe(ws);
  });

  it('trashedEntities reports kind, name, and days remaining', () => {
    const { ws, a, asset } = fixture();
    const at = Date.now();
    let next = softDeleteEntity(ws, 'incident', a.id, at);
    next = softDeleteEntity(next, 'asset', asset.id, at - 10 * DAY);
    const trash = trashedEntities(next, at);
    expect(trash).toHaveLength(2);
    expect(trash[0]).toMatchObject({ kind: 'incident', name: 'ALPHA', daysRemaining: 30 });
    expect(trash[1]).toMatchObject({ kind: 'asset', daysRemaining: 20 });
    expect(daysRemainingInTrash(at - TRASH_RETENTION_MS - DAY, at)).toBe(0);
  });
});

describe('trash purge after 30 days (M1)', () => {
  it('normalize purges expired trash and records a tombstone', () => {
    const { ws, a } = fixture();
    const deletedAt = Date.now() - 31 * DAY;
    const trashed = softDeleteEntity(ws, 'incident', a.id, deletedAt);
    const clean = normalizeWorkspace(trashed)!;
    expect(clean.incidents.map(i => i.id)).not.toContain(a.id);
    expect(clean.tombstones).toContainEqual(expect.objectContaining({ kind: 'incident', id: a.id }));
    // The surviving incident loses the now-permanent relation.
    expect(clean.incidents[0].relatedIncidentIds).toEqual([]);
    expect(clean.positions[a.id]).toBeUndefined();
  });

  it('trash younger than 30 days survives normalize', () => {
    const { ws, a } = fixture();
    const trashed = softDeleteEntity(ws, 'incident', a.id, Date.now() - 29 * DAY);
    const clean = normalizeWorkspace(trashed)!;
    expect(isEntityTrashed(clean, 'incident', a.id)).toBe(true);
  });

  it('a purge tombstone beats a stale trashed copy in merge', () => {
    const { ws, a } = fixture();
    const deletedAt = Date.now() - 31 * DAY;
    const staleTrashed = softDeleteEntity(ws, 'incident', a.id, deletedAt);
    const purged = normalizeWorkspace(staleTrashed)!;
    const merged = mergeWorkspaces(staleTrashed, purged);
    expect(merged.incidents.map(i => i.id)).not.toContain(a.id);
  });

  it('a restore beats a trashed copy in merge (newer clock wins)', () => {
    const { ws, a } = fixture();
    const at = Date.now();
    const trashed = softDeleteEntity(ws, 'incident', a.id, at);
    const restored = restoreEntity(trashed, 'incident', a.id, at + 5000);
    const merged = mergeWorkspaces(trashed, restored);
    expect(merged.incidents.find(i => i.id === a.id)?.deletedAt).toBeUndefined();
  });

  it('permanent delete removes the entity and tombstones it', () => {
    const { ws, a, signal, asset } = fixture();
    const next = normalizeWorkspace(permanentlyDeleteEntity(ws, 'incident', a.id))!;
    expect(next.incidents.map(i => i.id)).not.toContain(a.id);
    expect(next.tombstones).toContainEqual(expect.objectContaining({ kind: 'incident', id: a.id }));
    expect(next.signals.find(s => s.id === signal.id)?.incidentId).toBeUndefined();
    expect(next.assets.find(x => x.id === asset.id)?.incidentId).toBeUndefined();
  });
});

describe('activity coalescing (M2)', () => {
  it('repeated edits in one session become one event with an edit count', () => {
    const t0 = 1_000_000;
    let activity = appendCoalescedIncidentEdit([], 'i1', t0);
    activity = appendCoalescedIncidentEdit(activity, 'i1', t0 + 30_000);
    activity = appendCoalescedIncidentEdit(activity, 'i1', t0 + 90_000);
    expect(activity).toHaveLength(1);
    expect(activity[0]).toMatchObject({ label: 'Updated incident', incidentId: 'i1', editCount: 3, createdAt: t0 + 90_000 });
  });

  it('a different incident or an expired session starts a new event', () => {
    const t0 = 1_000_000;
    let activity = appendCoalescedIncidentEdit([], 'i1', t0);
    activity = appendCoalescedIncidentEdit(activity, 'i2', t0 + 1000);
    expect(activity).toHaveLength(2);
    activity = appendCoalescedIncidentEdit(activity, 'i2', t0 + 1000 + 6 * 60 * 1000);
    expect(activity).toHaveLength(3);
    expect(activity[0].editCount).toBeUndefined();
  });

  it('another event in between breaks the session', () => {
    const t0 = 1_000_000;
    let activity = appendCoalescedIncidentEdit([], 'i1', t0);
    activity = [{ id: 'x', type: 'signal', label: 'Captured spark', createdAt: t0 + 1000 }, ...activity];
    activity = appendCoalescedIncidentEdit(activity, 'i1', t0 + 2000);
    expect(activity).toHaveLength(3);
    expect(activity[0].label).toBe('Updated incident');
  });

  it('normalize caps activity at the lowered cap', () => {
    const ws = freshWorkspace();
    ws.activity = Array.from({ length: ACTIVITY_CAP + 500 }, (_, i) => ({ id: `e${i}`, type: 'x', label: `e${i}`, createdAt: i }));
    const clean = normalizeWorkspace(ws)!;
    expect(clean.activity).toHaveLength(ACTIVITY_CAP);
    expect(ACTIVITY_CAP).toBeLessThan(5000);
  });
});

describe('Trash restore integrity with Vault blobs (Phase 4)', () => {
  it('soft-deleted asset keeps its blob; restore re-links it byte-identically', async () => {
    const { getAssetBlob, putAssetBlob } = await import('./assetStore');
    const { ws, asset, a } = fixture();
    await putAssetBlob('file-1', new Blob(['vault-bytes'], { type: 'image/png' }));

    const deletedAt = Date.now();
    const trashed = normalizeWorkspace(softDeleteEntity(ws, 'asset', asset.id, deletedAt))!;
    expect(liveAssets(trashed)).toHaveLength(0);
    // The blob is NOT released while the asset sits in Trash.
    const kept = await getAssetBlob('file-1');
    expect(kept).not.toBeNull();
    expect(await kept!.text()).toBe('vault-bytes');

    const restored = normalizeWorkspace(restoreEntity(trashed, 'asset', asset.id, deletedAt + 1000))!;
    const restoredAsset = restored.assets.find(x => x.id === asset.id)!;
    expect(restoredAsset.blobKey).toBe('file-1');
    expect(restoredAsset.incidentId).toBe(a.id);
    const relinked = await getAssetBlob(restoredAsset.blobKey!);
    expect(await relinked!.text()).toBe('vault-bytes');
  });

  it('trashedEntities reports days remaining against the 30-day retention', () => {
    const { ws, a } = fixture();
    const deletedAt = Date.now();
    const trashed = softDeleteEntity(ws, 'incident', a.id, deletedAt);
    const items = trashedEntities(trashed, deletedAt + 10 * DAY);
    expect(items).toHaveLength(1);
    expect(items[0].daysRemaining).toBe(20);
    expect(daysRemainingInTrash(deletedAt, deletedAt + 31 * DAY)).toBe(0);
  });
});

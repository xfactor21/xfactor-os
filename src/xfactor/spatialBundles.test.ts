import { describe, expect, it } from 'vitest';
import { bundleBadge, bundleForEntity, linkSpatialEntities } from './spatialBundles';
import { freshWorkspace, newIncident } from './store';

function workspaceWithIncidents(count: number) {
  const ws = freshWorkspace();
  ws.incidents = Array.from({ length: count }, (_, i) => ({ ...newIncident(`Incident ${i + 1}`), id: `inc-${i + 1}` }));
  return ws;
}

describe('spatial bundles', () => {
  it('creates a bundle and a backing pile when linking two incidents', () => {
    const ws = workspaceWithIncidents(3);
    const next = linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-2');
    expect(next.spatialBundles).toHaveLength(1);
    expect(next.spatialBundles[0].members.map((m) => m.id).sort()).toEqual(['inc-1', 'inc-2']);
    expect(next.piles).toHaveLength(1);
    const pileId = next.piles[0].id;
    expect(next.incidents.find((i) => i.id === 'inc-1')!.pileIds).toContain(pileId);
    expect(next.incidents.find((i) => i.id === 'inc-2')!.pileIds).toContain(pileId);
    expect(next.incidents.find((i) => i.id === 'inc-3')!.pileIds).not.toContain(pileId);
    expect(next.activity[0].type).toBe('spatial-bundle');
  });

  it('extends an existing bundle instead of creating a second one', () => {
    const ws = workspaceWithIncidents(3);
    const linked = linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-2');
    const extended = linkSpatialEntities(linked, 'incident', 'inc-2', 'inc-3');
    expect(extended.spatialBundles).toHaveLength(1);
    expect(extended.spatialBundles[0].members.map((m) => m.id).sort()).toEqual(['inc-1', 'inc-2', 'inc-3']);
    expect(extended.piles).toHaveLength(1);
  });

  it('merges two bundles without duplicating members', () => {
    const ws = workspaceWithIncidents(4);
    const a = linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-2');
    const b = linkSpatialEntities(a, 'incident', 'inc-3', 'inc-4');
    expect(b.spatialBundles).toHaveLength(2);
    const merged = linkSpatialEntities(b, 'incident', 'inc-1', 'inc-4');
    expect(merged.spatialBundles).toHaveLength(1);
    const ids = merged.spatialBundles[0].members.map((m) => m.id);
    expect(new Set(ids).size).toBe(ids.length);
    expect(ids.sort()).toEqual(['inc-1', 'inc-2', 'inc-3', 'inc-4']);
  });

  it('is a no-op for self-links, empty ids, and already-linked pairs', () => {
    const ws = workspaceWithIncidents(2);
    expect(linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-1')).toBe(ws);
    expect(linkSpatialEntities(ws, 'incident', '', 'inc-2')).toBe(ws);
    const linked = linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-2');
    expect(linkSpatialEntities(linked, 'incident', 'inc-2', 'inc-1')).toBe(linked);
  });

  it('does not create piles for non-incident kinds', () => {
    const ws = workspaceWithIncidents(2);
    const next = linkSpatialEntities(ws, 'asset', 'asset-1', 'asset-2');
    expect(next.spatialBundles).toHaveLength(1);
    expect(next.piles).toHaveLength(0);
  });

  it('bundleForEntity and bundleBadge resolve membership', () => {
    const ws = workspaceWithIncidents(2);
    const linked = linkSpatialEntities(ws, 'incident', 'inc-1', 'inc-2');
    expect(bundleForEntity(linked, 'incident', 'inc-1')?.id).toBe(linked.spatialBundles[0].id);
    expect(bundleForEntity(linked, 'incident', 'inc-99')).toBeUndefined();
    const badge = bundleBadge(linked, 'incident', 'inc-2');
    expect(badge?.name).toBe(linked.spatialBundles[0].name);
    expect(bundleBadge(linked, 'asset', 'inc-1')).toBeUndefined();
  });
});

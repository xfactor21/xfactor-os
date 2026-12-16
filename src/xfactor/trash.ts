import type { Asset, Incident, Pile, SavedLayout, Signal, TrashEntityKind, WorkspaceState } from './domain';
import { ACTIVITY_CAP, TRASH_RETENTION_MS, event } from './store';
import { withTombstone } from './workspaceMerge';

/**
 * Trash — soft-delete operations (Phase 2, M1).
 *
 * Every destructive action in the shell routes through here. A delete
 * marks the entity with `deletedAt` and bumps its clock; the entity
 * stays in its collection (relations, pile membership, positions, and
 * Vault blobs intact) so Restore returns it byte-identical. Lists
 * filter `deletedAt` through the selectors below, so trashed entities
 * never render. After TRASH_RETENTION_MS the normalizer purges the
 * entity and records a tombstone, which is what makes the deletion
 * permanent and sync-safe.
 */

export type { TrashEntityKind };

export const isTrashed = (entity: { deletedAt?: number }): boolean => entity.deletedAt !== undefined;

export const liveIncidents = (state: WorkspaceState): Incident[] => state.incidents.filter(i => !isTrashed(i));
export const livePiles = (state: WorkspaceState): Pile[] => state.piles.filter(p => !isTrashed(p));
export const liveSignals = (state: WorkspaceState): Signal[] => state.signals.filter(s => !isTrashed(s));
export const liveAssets = (state: WorkspaceState): Asset[] => state.assets.filter(a => !isTrashed(a));
export const liveLayouts = (state: WorkspaceState): SavedLayout[] => state.savedLayouts.filter(l => !isTrashed(l));

export interface TrashedEntity {
  kind: TrashEntityKind;
  id: string;
  name: string;
  deletedAt: number;
  daysRemaining: number;
}

/** Whole days left before auto-purge; 0 on the final day, never negative. */
export function daysRemainingInTrash(deletedAt: number, at: number = Date.now()): number {
  return Math.max(0, Math.ceil((deletedAt + TRASH_RETENTION_MS - at) / (24 * 60 * 60 * 1000)));
}

/** Every entity currently in Trash, newest deletion first. */
export function trashedEntities(state: WorkspaceState, at: number = Date.now()): TrashedEntity[] {
  const collect = <T extends { id: string; deletedAt?: number }>(kind: TrashEntityKind, items: T[], name: (item: T) => string): TrashedEntity[] =>
    items.flatMap(item => item.deletedAt === undefined ? [] : [{ kind, id: item.id, name: name(item), deletedAt: item.deletedAt, daysRemaining: daysRemainingInTrash(item.deletedAt, at) }]);
  return [
    ...collect('incident', state.incidents, i => i.name),
    ...collect('pile', state.piles, p => p.name),
    ...collect('signal', state.signals, s => s.text.slice(0, 80) || 'SIGNAL'),
    ...collect('asset', state.assets, a => a.name),
    ...collect('layout', state.savedLayouts, l => l.name),
  ].sort((a, b) => b.deletedAt - a.deletedAt);
}

export function isEntityTrashed(state: WorkspaceState, kind: TrashEntityKind, id: string): boolean {
  const pool = kind === 'incident' ? state.incidents
    : kind === 'pile' ? state.piles
    : kind === 'signal' ? state.signals
    : kind === 'asset' ? state.assets
    : state.savedLayouts;
  return pool.some(entity => entity.id === id && entity.deletedAt !== undefined);
}

function entityName(state: WorkspaceState, kind: TrashEntityKind, id: string): string {
  if (kind === 'incident') return state.incidents.find(i => i.id === id)?.name ?? 'INCIDENT';
  if (kind === 'pile') return state.piles.find(p => p.id === id)?.name ?? 'PILE';
  if (kind === 'signal') return 'SIGNAL';
  if (kind === 'asset') return state.assets.find(a => a.id === id)?.name ?? 'ASSET';
  return state.savedLayouts.find(l => l.id === id)?.name ?? 'LAYOUT';
}

function incidentIdFor(state: WorkspaceState, kind: TrashEntityKind, id: string): string | undefined {
  if (kind === 'incident') return id;
  if (kind === 'signal') return state.signals.find(s => s.id === id)?.incidentId;
  if (kind === 'asset') return state.assets.find(a => a.id === id)?.incidentId;
  return undefined;
}

/**
 * Soft-delete an entity into Trash. Positions, relations, pile
 * membership, signal/asset links, and Vault blobs are all preserved;
 * only the entity clock and `deletedAt` change (plus selection cleanup
 * for incidents). Returns the state unchanged when the entity is
 * missing or already trashed.
 */
export function softDeleteEntity(state: WorkspaceState, kind: TrashEntityKind, id: string, at: number = Date.now()): WorkspaceState {
  if (isEntityTrashed(state, kind, id)) return state;
  const name = entityName(state, kind, id);
  const incidentId = incidentIdFor(state, kind, id);
  let next: WorkspaceState;
  if (kind === 'incident') {
    if (!state.incidents.some(i => i.id === id)) return state;
    next = {
      ...state,
      incidents: state.incidents.map(i => i.id === id ? { ...i, deletedAt: at, updatedAt: at } : i),
      selectedIncidentId: state.selectedIncidentId === id ? undefined : state.selectedIncidentId,
    };
  } else if (kind === 'pile') {
    if (!state.piles.some(p => p.id === id)) return state;
    next = { ...state, piles: state.piles.map(p => p.id === id ? { ...p, deletedAt: at, updatedAt: at } : p) };
  } else if (kind === 'signal') {
    if (!state.signals.some(s => s.id === id)) return state;
    next = { ...state, signals: state.signals.map(s => s.id === id ? { ...s, deletedAt: at, updatedAt: at } : s) };
  } else if (kind === 'asset') {
    if (!state.assets.some(a => a.id === id)) return state;
    next = { ...state, assets: state.assets.map(a => a.id === id ? { ...a, deletedAt: at, updatedAt: at } : a) };
  } else {
    if (!state.savedLayouts.some(l => l.id === id)) return state;
    next = { ...state, savedLayouts: state.savedLayouts.map(l => l.id === id ? { ...l, deletedAt: at, updatedAt: at } : l) };
  }
  return {
    ...next,
    activity: [event(kind, `Deleted ${name} — in Trash`, incidentId, { entityKind: kind, entityId: id }), ...next.activity].slice(0, ACTIVITY_CAP),
  };
}

/**
 * Restore a trashed entity in place: `deletedAt` clears and the clock
 * advances so the restore wins per-entity merge against trashed copies.
 * Everything else — position, relations, membership, blob links — is
 * exactly as it was before the delete.
 */
export function restoreEntity(state: WorkspaceState, kind: TrashEntityKind, id: string, at: number = Date.now()): WorkspaceState {
  if (!isEntityTrashed(state, kind, id)) return state;
  const name = entityName(state, kind, id);
  const incidentId = incidentIdFor(state, kind, id);
  let next: WorkspaceState;
  if (kind === 'incident') {
    next = { ...state, incidents: state.incidents.map(i => i.id === id ? { ...i, deletedAt: undefined, updatedAt: at } : i) };
  } else if (kind === 'pile') {
    next = { ...state, piles: state.piles.map(p => p.id === id ? { ...p, deletedAt: undefined, updatedAt: at } : p) };
  } else if (kind === 'signal') {
    next = { ...state, signals: state.signals.map(s => s.id === id ? { ...s, deletedAt: undefined, updatedAt: at } : s) };
  } else if (kind === 'asset') {
    next = { ...state, assets: state.assets.map(a => a.id === id ? { ...a, deletedAt: undefined, updatedAt: at } : a) };
  } else {
    next = { ...state, savedLayouts: state.savedLayouts.map(l => l.id === id ? { ...l, deletedAt: undefined, updatedAt: at } : l) };
  }
  return {
    ...next,
    activity: [event(kind, `Restored ${name} from Trash`, incidentId, { entityKind: kind, entityId: id }), ...next.activity].slice(0, ACTIVITY_CAP),
  };
}

/**
 * Permanently delete an entity (Trash purge path, Phase 4 "Delete
 * forever"): the entity leaves its collection and a tombstone records
 * the deletion so sync and cross-tab merge cannot resurrect it. Vault
 * blob cleanup is the caller's job (the shell diffs assets in patch()).
 */
export function permanentlyDeleteEntity(state: WorkspaceState, kind: TrashEntityKind, id: string, at: number = Date.now()): WorkspaceState {
  const name = entityName(state, kind, id);
  const incidentId = incidentIdFor(state, kind, id);
  let next: WorkspaceState;
  if (kind === 'incident') {
    next = {
      ...state,
      incidents: state.incidents.filter(i => i.id !== id).map(i => ({ ...i, relatedIncidentIds: i.relatedIncidentIds.filter(r => r !== id) })),
      positions: Object.fromEntries(Object.entries(state.positions).filter(([key]) => key !== id)),
      signals: state.signals.map(s => s.incidentId === id ? { ...s, incidentId: undefined, updatedAt: at } : s),
      assets: state.assets.map(a => a.incidentId === id ? { ...a, incidentId: undefined, updatedAt: at } : a),
      selectedIncidentId: state.selectedIncidentId === id ? undefined : state.selectedIncidentId,
    };
  } else if (kind === 'pile') {
    next = {
      ...state,
      piles: state.piles.filter(p => p.id !== id),
      incidents: state.incidents.map(i => ({ ...i, pileIds: i.pileIds.filter(pileId => pileId !== id) })),
    };
  } else if (kind === 'signal') {
    next = { ...state, signals: state.signals.filter(s => s.id !== id) };
  } else if (kind === 'asset') {
    next = { ...state, assets: state.assets.filter(a => a.id !== id) };
  } else {
    next = { ...state, savedLayouts: state.savedLayouts.filter(l => l.id !== id) };
  }
  const tombstoned = withTombstone(next, kind, id, at);
  return {
    ...tombstoned,
    activity: [event(kind, `Permanently deleted ${name}`, incidentId, { entityKind: kind, entityId: id }), ...tombstoned.activity].slice(0, ACTIVITY_CAP),
  };
}

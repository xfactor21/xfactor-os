import type { ActivityEvent, Asset, Incident, Pile, Position, SavedLayout, Signal, SpatialBundle, Tombstone, TombstoneKind, WorkspaceState } from './domain';
import { normalizeWorkspace, pruneTombstones } from './store';

/**
 * workspaceMerge — per-entity last-writer-wins merge with tombstones.
 *
 * This replaces whole-workspace last-writer-wins everywhere two copies of
 * the workspace meet: cloud sync (B4) and cross-tab storage events (B6).
 * Each entity is resolved independently by its own `updatedAt`; deletions
 * travel as tombstones so a stale copy cannot resurrect deleted work.
 * When entity timestamps tie exactly, the remote (server-seen) copy wins —
 * the server's `updated_at` is the tiebreak clock, which limits the damage
 * device clock skew can do. Wall-clock timestamps remain the fallback.
 */

export interface MergeOptions {
  /**
   * Entity ids being edited in this tab right now. Local copies of these
   * win unconditionally so a cross-tab save can never replace in-progress
   * typing mid-keystroke.
   */
  protectLocalIds?: ReadonlySet<string>;
}

type Timestamped = { id: string; updatedAt: number };

function mergeEntities<T extends Timestamped>(
  local: T[],
  remote: T[],
  protectLocalIds: ReadonlySet<string>,
): T[] {
  const merged = new Map<string, T>();
  for (const entity of local) merged.set(entity.id, entity);
  for (const entity of remote) {
    const mine = merged.get(entity.id);
    if (!mine) {
      merged.set(entity.id, entity);
    } else if (protectLocalIds.has(entity.id)) {
      // Dirty-field guard: this tab is editing it; local wins this round.
      merged.set(entity.id, mine);
    } else if (entity.updatedAt >= mine.updatedAt) {
      // Remote wins ties: server-seen copy is the tiebreak authority.
      merged.set(entity.id, entity);
    }
  }
  return [...merged.values()];
}

function mergeTombstones(local: Tombstone[], remote: Tombstone[]): Tombstone[] {
  return pruneTombstones([...local, ...remote]);
}

function mergeActivity(local: ActivityEvent[], remote: ActivityEvent[]): ActivityEvent[] {
  const byId = new Map<string, ActivityEvent>();
  for (const entry of [...remote, ...local]) {
    const existing = byId.get(entry.id);
    // Coalesced edit events keep one id while their timestamp and edit
    // count grow (M2); the freshest copy of the event wins.
    if (!existing || entry.createdAt > existing.createdAt || (entry.editCount ?? 1) > (existing.editCount ?? 1)) {
      byId.set(entry.id, entry);
    }
  }
  return [...byId.values()].sort((a, b) => b.createdAt - a.createdAt);
}

function mergeLayouts(local: SavedLayout[], remote: SavedLayout[], tombstones: Tombstone[]): SavedLayout[] {
  const byId = new Map<string, SavedLayout>();
  for (const layout of local) byId.set(layout.id, layout);
  for (const layout of remote) {
    const mine = byId.get(layout.id);
    const clock = (layout: SavedLayout) => layout.updatedAt ?? layout.createdAt;
    if (!mine || clock(layout) >= clock(mine)) byId.set(layout.id, layout);
  }
  // Layout tombstones (Trash purge / permanent delete) drop stale copies.
  return [...byId.values()]
    .filter(layout => {
      const tombstone = tombstones.find(t => t.kind === 'layout' && t.id === layout.id);
      return !tombstone || (layout.updatedAt ?? layout.createdAt) > tombstone.deletedAt;
    })
    .sort((a, b) => b.createdAt - a.createdAt);
}

function mergeBundles(local: SpatialBundle[], remote: SpatialBundle[], protectLocalIds: ReadonlySet<string>): SpatialBundle[] {
  return mergeEntities(local, remote, protectLocalIds);
}

function mergePositions(
  local: WorkspaceState,
  remote: WorkspaceState,
  incidents: Incident[],
  protectLocalIds: ReadonlySet<string>,
): Record<string, Position> {
  const localById = new Map(local.incidents.map(i => [i.id, i]));
  const remoteById = new Map(remote.incidents.map(i => [i.id, i]));
  const positions: Record<string, Position> = {};
  for (const incident of incidents) {
    const localPos = local.positions[incident.id];
    const remotePos = remote.positions[incident.id];
    if (protectLocalIds.has(incident.id) && localPos) {
      positions[incident.id] = localPos;
      continue;
    }
    const localTs = localById.get(incident.id)?.updatedAt ?? 0;
    const remoteTs = remoteById.get(incident.id)?.updatedAt ?? 0;
    const winner = remoteTs >= localTs ? (remotePos ?? localPos) : (localPos ?? remotePos);
    if (winner) positions[incident.id] = winner;
  }
  return positions;
}

/**
 * Merge two workspace copies entity-by-entity. The result is normalized
 * (tombstones applied, dangling references cleaned, tombstones pruned).
 * `updatedAt` of the result is the max of both clocks — never "now" — so
 * cross-tab merges converge instead of ping-ponging.
 */
export function mergeWorkspaces(local: WorkspaceState, remote: WorkspaceState, options: MergeOptions = {}): WorkspaceState {
  const protect = options.protectLocalIds ?? new Set<string>();
  const incidents = mergeEntities<Incident>(local.incidents, remote.incidents, protect);
  const piles = mergeEntities<Pile>(local.piles, remote.piles, protect);
  const signals = mergeEntities<Signal>(local.signals, remote.signals, protect);
  const assets = mergeEntities<Asset>(local.assets, remote.assets, protect);
  const tombstones = mergeTombstones(local.tombstones ?? [], remote.tombstones ?? []);
  const merged: WorkspaceState = {
    schemaVersion: 2,
    updatedAt: Math.max(local.updatedAt || 0, remote.updatedAt || 0),
    incidents,
    piles,
    signals,
    assets,
    activity: mergeActivity(local.activity, remote.activity),
    positions: mergePositions(local, remote, incidents, protect),
    savedLayouts: mergeLayouts(local.savedLayouts, remote.savedLayouts, tombstones),
    spatialBundles: mergeBundles(local.spatialBundles, remote.spatialBundles, protect),
    tombstones,
    selectedIncidentId: local.selectedIncidentId && incidents.some(i => i.id === local.selectedIncidentId)
      ? local.selectedIncidentId
      : remote.selectedIncidentId,
  };
  return normalizeWorkspace(merged) ?? merged;
}

export type SyncConflictStrategy = 'keep-mine' | 'take-remote' | 'merge';

/** Resolve a sync conflict by the user's chosen strategy. */
export function resolveSyncConflict(
  local: WorkspaceState,
  remote: WorkspaceState,
  strategy: SyncConflictStrategy,
): WorkspaceState {
  if (strategy === 'keep-mine') return normalizeWorkspace(local) ?? local;
  if (strategy === 'take-remote') return normalizeWorkspace(remote) ?? remote;
  return mergeWorkspaces(local, remote);
}

/** Record a deletion tombstone on a workspace draft (used by delete actions). */
export function withTombstone(state: WorkspaceState, kind: TombstoneKind, id: string, deletedAt: number = Date.now()): WorkspaceState {
  return {
    ...state,
    tombstones: pruneTombstones([...(state.tombstones ?? []), { kind, id, deletedAt }], deletedAt),
  };
}

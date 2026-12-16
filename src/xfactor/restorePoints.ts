import type { WorkspaceState } from './domain';
import { normalizeWorkspace } from './store';
import {
  BACKUP_FORMAT, BACKUP_VERSION, applyBackup, buildBackup, parseBackup, type FullBackup,
} from './backup';
import { deleteSnapshot, getSnapshot, listSnapshots, putSnapshot, snapshotSizes } from './assetStore';
import { safeSetItem } from './safeStorage';

/**
 * Restore points (Phase 4).
 *
 * Automatic snapshots before import (B6), before cloud-merge
 * conflict resolution, and daily on first load — plus a manual
 * "Create restore point" in Settings. Each restore point is a
 * full backup (workspace + Vault blobs + offsets + Studio docs +
 * Workbench files) when it fits the backup cap; over the cap it
 * falls back to a clearly-labeled metadata-only point rather than
 * failing silently.
 *
 * Retention: at most MAX_RESTORE_POINTS points AND at most
 * MAX_RESTORE_POINT_BYTES total; oldest prune first. The newest
 * point is always kept, even if it alone exceeds the byte cap —
 * deleting the only safety copy to satisfy a budget would be the
 * opposite of safety. Usage surfaces through the M7 storage
 * readout in Settings.
 *
 * Rollback snapshots the current state first (reason
 * `pre-rollback`), so a rollback is itself reversible.
 */

export const MAX_RESTORE_POINTS = 5;
export const MAX_RESTORE_POINT_BYTES = 48 * 1024 * 1024;
export const RESTORE_POINT_FORMAT = 'xfactor-os-restore-point';
export const DAILY_RESTORE_KEY = 'xfactor-os-last-daily-restore-point';

export type RestorePointReason = 'pre-import' | 'pre-conflict' | 'daily' | 'manual' | 'pre-rollback' | 'pre-restore';

export interface RestorePointMeta {
  key: string;
  createdAt: number;
  reason: string;
  /** True when Vault blobs are inside; false = metadata-only point. */
  full: boolean;
  bytes: number;
  counts: { incidents: number; assets: number; piles: number; signals: number };
  blobCount: number;
}

interface RestorePointEnvelope {
  format: typeof RESTORE_POINT_FORMAT;
  version: 1;
  createdAt: string;
  reason: RestorePointReason;
  full: boolean;
  /** Full backup JSON when `full`; absent for metadata-only points. */
  backupJson?: string;
  /** Normalized workspace for metadata-only points. */
  workspace?: WorkspaceState;
}

function countsOf(workspace: WorkspaceState): RestorePointMeta['counts'] {
  return {
    incidents: workspace.incidents.length,
    assets: workspace.assets.length,
    piles: workspace.piles.length,
    signals: workspace.signals.length,
  };
}

function parseEnvelope(raw: string): { envelope: RestorePointEnvelope; backup: FullBackup } | null {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return null;
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) return null;
  const record = parsed as Record<string, unknown>;

  if (record.format === RESTORE_POINT_FORMAT) {
    const envelope = record as unknown as RestorePointEnvelope;
    if (envelope.full && typeof envelope.backupJson === 'string') {
      const backup = parseBackup(envelope.backupJson);
      return backup.ok ? { envelope, backup: backup.backup } : null;
    }
    const workspace = normalizeWorkspace(envelope.workspace);
    if (!workspace) return null;
    return {
      envelope,
      backup: {
        format: BACKUP_FORMAT, version: BACKUP_VERSION, exportedAt: envelope.createdAt,
        appVersion: 'restore-point', workspace, blobs: [], spatialOffsets: {}, studioDocs: {}, workbenchFiles: {},
      },
    };
  }

  // Legacy Phase 1 pre-import snapshots: { exportedAt, product, reason, workspace }.
  const workspace = normalizeWorkspace(record.workspace);
  if (!workspace) return null;
  return {
    envelope: {
      format: RESTORE_POINT_FORMAT, version: 1,
      createdAt: typeof record.exportedAt === 'string' ? record.exportedAt : new Date(0).toISOString(),
      reason: 'pre-import', full: false, workspace,
    },
    backup: {
      format: BACKUP_FORMAT, version: BACKUP_VERSION,
      exportedAt: typeof record.exportedAt === 'string' ? record.exportedAt : 'unknown',
      appVersion: 'legacy-snapshot', workspace, blobs: [], spatialOffsets: {}, studioDocs: {}, workbenchFiles: {},
    },
  };
}

/** Create a restore point for `state`. Throws only on IndexedDB failure. */
export async function createRestorePoint(state: WorkspaceState, reason: RestorePointReason, appVersion: string): Promise<RestorePointMeta> {
  const built = await buildBackup(state, appVersion).catch(() => null);
  const envelope: RestorePointEnvelope = built?.ok
    ? { format: RESTORE_POINT_FORMAT, version: 1, createdAt: new Date().toISOString(), reason, full: true, backupJson: built.json }
    : { format: RESTORE_POINT_FORMAT, version: 1, createdAt: new Date().toISOString(), reason, full: false, workspace: normalizeWorkspace(state) ?? state };
  const payload = JSON.stringify(envelope);
  const key = await putSnapshot(reason, payload);
  await pruneRestorePoints();
  const workspace = built?.ok ? built.backup.workspace : envelope.workspace!;
  return {
    key,
    createdAt: Date.parse(envelope.createdAt) || Date.now(),
    reason,
    full: envelope.full,
    bytes: new TextEncoder().encode(payload).length,
    counts: countsOf(workspace),
    blobCount: built?.ok ? built.backup.blobs.length : 0,
  };
}

/** Every restore point, newest first, with counts and byte sizes. */
export async function listRestorePoints(): Promise<RestorePointMeta[]> {
  const [snapshots, sizes] = await Promise.all([listSnapshots(), snapshotSizes()]);
  const bytesByKey = new Map(sizes.map(s => [s.key, s.bytes]));
  const metas: RestorePointMeta[] = [];
  for (const snapshot of snapshots) {
    const raw = await getSnapshot(snapshot.key);
    if (!raw) continue;
    const parsed = parseEnvelope(raw);
    if (!parsed) continue;
    metas.push({
      key: snapshot.key,
      createdAt: snapshot.createdAt || (Date.parse(parsed.envelope.createdAt) || 0),
      reason: parsed.envelope.reason,
      full: parsed.envelope.full,
      bytes: bytesByKey.get(snapshot.key) ?? 0,
      counts: countsOf(parsed.backup.workspace),
      blobCount: parsed.backup.blobs.length,
    });
  }
  return metas.sort((a, b) => b.createdAt - a.createdAt);
}

/**
 * Retention: keep the newest MAX_RESTORE_POINTS points within
 * MAX_RESTORE_POINT_BYTES total. The newest point always survives.
 * Returns the keys pruned.
 */
export async function pruneRestorePoints(
  maxCount = MAX_RESTORE_POINTS,
  maxBytes = MAX_RESTORE_POINT_BYTES,
): Promise<string[]> {
  const metas = await listRestorePoints();
  const pruned: string[] = [];
  let keptBytes = 0;
  for (const [index, meta] of metas.entries()) {
    const keep = index === 0 || (index < maxCount && keptBytes + meta.bytes <= maxBytes);
    if (keep) {
      keptBytes += meta.bytes;
    } else {
      pruned.push(meta.key);
    }
  }
  for (const key of pruned) await deleteSnapshot(key);
  return pruned;
}

export async function deleteRestorePoint(key: string): Promise<void> {
  await deleteSnapshot(key);
}

export interface RollbackResult {
  workspace: WorkspaceState;
  /** Key of the pre-rollback snapshot of the replaced state. */
  preRollbackKey: string;
  meta: RestorePointMeta;
}

/**
 * Roll back to a restore point. The current state is snapshotted
 * first (reason `pre-rollback`); if that snapshot cannot be
 * written, the rollback aborts with the workspace untouched.
 */
export async function rollbackToRestorePoint(key: string, current: WorkspaceState, appVersion: string): Promise<RollbackResult> {
  const raw = await getSnapshot(key);
  if (!raw) throw new Error('Restore point not found.');
  const parsed = parseEnvelope(raw);
  if (!parsed) throw new Error('Restore point is unreadable.');
  const pre = await createRestorePoint(current, 'pre-rollback', appVersion);
  const workspace = await applyBackup(parsed.backup, current, { skipSnapshot: true });
  const metas = await listRestorePoints();
  const meta = metas.find(m => m.key === key) ?? {
    key, createdAt: Date.parse(parsed.envelope.createdAt) || 0, reason: parsed.envelope.reason,
    full: parsed.envelope.full, bytes: 0, counts: countsOf(parsed.backup.workspace), blobCount: parsed.backup.blobs.length,
  };
  return { workspace, preRollbackKey: pre.key, meta };
}

/* ---------------- Daily snapshot ---------------- */

export function dailyRestoreDateKey(at: number): string {
  const d = new Date(at);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

/** True when no daily restore point has been taken yet today. */
export function shouldCreateDailyRestorePoint(at: number = Date.now(), storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage()): boolean {
  if (!storage) return false;
  try {
    return storage.getItem(DAILY_RESTORE_KEY) !== dailyRestoreDateKey(at);
  } catch {
    return false;
  }
}

export function markDailyRestorePointTaken(at: number = Date.now()): void {
  safeSetItem(DAILY_RESTORE_KEY, dailyRestoreDateKey(at));
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

import type { WorkspaceState } from './domain';
import { migrateWorkspacePayload, normalizeWorkspace } from './store';
import {
  deleteAssetBlobs, getAllAssetBlobs, listAssetBlobKeys, listWorkbenchKeys,
  getWorkbenchFiles, putAssetBlob, putWorkbenchFiles,
} from './assetStore';
import { collectSpatialOffsets, restoreSpatialOffsets } from './spatialOffsets';
import { safeSetItem } from './safeStorage';

/**
 * Full-fidelity backup (Phase 1, B6).
 *
 * The old backup serialized workspace metadata only: Vault file blobs,
 * spatial drag offsets, and Studio documents were silently left behind, so
 * a restore on a new device produced asset cards pointing at files that do
 * not exist. A full backup is one `.xfactor-backup.json` containing:
 * - the normalized workspace,
 * - every IndexedDB Vault blob, base64-encoded,
 * - spatial offsets (Plasma/Matter drag positions),
 * - Studio documents (boards + per-board tool docs from localStorage),
 * - Workbench sandbox files.
 *
 * Blob payload is capped at MAX_BACKUP_BLOB_BYTES of raw file bytes
 * (base64 inflates that by ~33% in the file). Over the cap, export fails
 * honestly with the largest files named — it never truncates silently.
 * The user can then remove files or explicitly choose a metadata-only
 * export, which is labeled as such.
 */

export const BACKUP_FORMAT = 'xfactor-os-backup';
export const BACKUP_VERSION = 1;
export const MAX_BACKUP_BLOB_BYTES = 32 * 1024 * 1024;

export interface BackupBlob {
  key: string;
  mime: string;
  size: number;
  dataBase64: string;
}

export interface FullBackup {
  format: typeof BACKUP_FORMAT;
  version: number;
  exportedAt: string;
  appVersion: string;
  workspace: WorkspaceState;
  blobs: BackupBlob[];
  spatialOffsets: Record<string, string>;
  studioDocs: Record<string, string>;
  workbenchFiles: Record<string, string>;
}

export interface BackupPreview {
  exportedAt: string;
  appVersion: string;
  counts: { incidents: number; assets: number; piles: number; signals: number };
  blobCount: number;
  blobBytes: number;
  spatialOffsetCount: number;
  studioDocCount: number;
  legacy: boolean;
}

export type BuildBackupResult =
  | { ok: true; backup: FullBackup; json: string }
  | { ok: false; reason: 'over-cap'; totalBytes: number; capBytes: number; largest: Array<{ name: string; size: number }> };

export type ParseBackupResult =
  | { ok: true; backup: FullBackup; preview: BackupPreview }
  | { ok: false; error: string };

async function blobToBase64(blob: Blob): Promise<string> {
  const buffer = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  const chunk = 0x8000;
  for (let i = 0; i < buffer.length; i += chunk) {
    binary += String.fromCharCode(...buffer.subarray(i, i + chunk));
  }
  return btoa(binary);
}

function base64ToBlob(dataBase64: string, mime: string): Blob {
  const binary = atob(dataBase64);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
  return new Blob([bytes], { type: mime || 'application/octet-stream' });
}

const STUDIO_KEY_PREFIXES = ['xos-studio', 'xfactor-studio'];

function studioBoardIds(): string[] {
  try {
    const raw = localStorage.getItem('xfactor-studio-boards-v1') ?? localStorage.getItem('xos-studio-boards-v1');
    if (!raw) return [];
    const boards = JSON.parse(raw) as Array<{ id?: unknown }>;
    return Array.isArray(boards) ? boards.flatMap(b => (typeof b?.id === 'string' ? [b.id] : [])) : [];
  } catch {
    return [];
  }
}

/** Studio boards + every per-board tool document stored in localStorage. */
export function collectStudioDocs(): Record<string, string> {
  const docs: Record<string, string> = {};
  const boardIds = studioBoardIds();
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      const isStudioKey = STUDIO_KEY_PREFIXES.some(prefix => key.startsWith(prefix))
        || boardIds.some(id => key.includes(id));
      if (!isStudioKey) continue;
      const value = localStorage.getItem(key);
      if (value !== null) docs[key] = value;
    }
  } catch { /* backup proceeds with what could be read */ }
  return docs;
}

export function restoreStudioDocs(docs: Record<string, string>): void {
  for (const [key, value] of Object.entries(docs)) {
    if (STUDIO_KEY_PREFIXES.some(prefix => key.startsWith(prefix)) || key.includes('studio')) {
      safeSetItem(key, value);
    }
  }
}

export async function buildBackup(state: WorkspaceState, appVersion: string): Promise<BuildBackupResult> {
  const workspace = normalizeWorkspace(state) ?? state;
  const stored = await getAllAssetBlobs();
  const totalBytes = stored.reduce((sum, entry) => sum + entry.blob.size, 0);
  if (totalBytes > MAX_BACKUP_BLOB_BYTES) {
    const largest = [...workspace.assets]
      .filter(asset => asset.blobKey)
      .sort((a, b) => (b.size ?? 0) - (a.size ?? 0))
      .slice(0, 5)
      .map(asset => ({ name: asset.name, size: asset.size ?? 0 }));
    return { ok: false, reason: 'over-cap', totalBytes, capBytes: MAX_BACKUP_BLOB_BYTES, largest };
  }
  const blobs: BackupBlob[] = [];
  for (const entry of stored) {
    blobs.push({
      key: entry.key,
      mime: entry.blob.type || 'application/octet-stream',
      size: entry.blob.size,
      dataBase64: await blobToBase64(entry.blob),
    });
  }
  const workbenchFiles: Record<string, string> = {};
  for (const key of await listWorkbenchKeys()) {
    const files = await getWorkbenchFiles(key);
    if (files !== null) workbenchFiles[key] = files;
  }
  const backup: FullBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: new Date().toISOString(),
    appVersion,
    workspace,
    blobs,
    spatialOffsets: collectSpatialOffsets(),
    studioDocs: collectStudioDocs(),
    workbenchFiles,
  };
  return { ok: true, backup, json: JSON.stringify(backup, null, 2) };
}

function previewOf(backup: FullBackup, legacy: boolean): BackupPreview {
  return {
    exportedAt: backup.exportedAt,
    appVersion: backup.appVersion,
    counts: {
      incidents: backup.workspace.incidents.length,
      assets: backup.workspace.assets.length,
      piles: backup.workspace.piles.length,
      signals: backup.workspace.signals.length,
    },
    blobCount: backup.blobs.length,
    blobBytes: backup.blobs.reduce((sum, blob) => sum + blob.size, 0),
    spatialOffsetCount: Object.keys(backup.spatialOffsets).length,
    studioDocCount: Object.keys(backup.studioDocs).length,
    legacy,
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function normalizeBackupWorkspace(value: unknown): WorkspaceState | null {
  return normalizeWorkspace(migrateWorkspacePayload(value) ?? value);
}

/** Parse a backup file (full format or a legacy metadata-only export). */
export function parseBackup(raw: string): ParseBackupResult {
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return { ok: false, error: 'That file is not valid JSON.' };
  }
  if (!isRecord(parsed)) return { ok: false, error: 'That file does not contain a workspace backup.' };

  if (parsed.format === BACKUP_FORMAT) {
    const workspace = normalizeBackupWorkspace(parsed.workspace);
    if (!workspace) return { ok: false, error: 'The backup workspace failed validation.' };
    const blobs: BackupBlob[] = Array.isArray(parsed.blobs)
      ? parsed.blobs.flatMap(entry => {
          if (!isRecord(entry) || typeof entry.key !== 'string' || typeof entry.dataBase64 !== 'string') return [];
          return [{
            key: entry.key,
            mime: typeof entry.mime === 'string' ? entry.mime : 'application/octet-stream',
            size: typeof entry.size === 'number' ? entry.size : 0,
            dataBase64: entry.dataBase64,
          }];
        })
      : [];
    const stringRecord = (value: unknown): Record<string, string> => {
      if (!isRecord(value)) return {};
      return Object.fromEntries(Object.entries(value).filter(([, v]) => typeof v === 'string') as Array<[string, string]>);
    };
    const backup: FullBackup = {
      format: BACKUP_FORMAT,
      version: typeof parsed.version === 'number' ? parsed.version : BACKUP_VERSION,
      exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : 'unknown',
      appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'unknown',
      workspace,
      blobs,
      spatialOffsets: stringRecord(parsed.spatialOffsets),
      studioDocs: stringRecord(parsed.studioDocs),
      workbenchFiles: stringRecord(parsed.workbenchFiles),
    };
    return { ok: true, backup, preview: previewOf(backup, false) };
  }

  // Legacy metadata-only export (pre-Phase-1 format): still importable,
  // but the preview must say plainly that Vault files are not inside.
  const payload = 'workspace' in parsed ? parsed.workspace : parsed;
  const workspace = normalizeBackupWorkspace(payload);
  if (!workspace) return { ok: false, error: 'That file is not a recognizable xFactor.OS backup.' };
  const backup: FullBackup = {
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : 'unknown',
    appVersion: 'legacy',
    workspace,
    blobs: [],
    spatialOffsets: {},
    studioDocs: {},
    workbenchFiles: {},
  };
  return { ok: true, backup, preview: previewOf(backup, true) };
}

/**
 * Apply a parsed backup: snapshot the current workspace first (aborting if
 * the snapshot cannot be written), restore blobs/offsets/Studio docs/
 * Workbench files, then garbage-collect blobs orphaned by the replaced
 * workspace. Returns the workspace to install.
 */
export async function applyBackup(backup: FullBackup, current: WorkspaceState, options: { skipSnapshot?: boolean } = {}): Promise<WorkspaceState> {
  if (!options.skipSnapshot) {
    // Pre-import safety copy as a Phase 4 restore point: full backup
    // (Vault blobs included) when it fits the backup cap, workspace
    // metadata envelope otherwise — never a silent skip.
    const { createRestorePoint } = await import('./restorePoints');
    await createRestorePoint(current, 'pre-import', backup.appVersion);
  }

  for (const blob of backup.blobs) {
    await putAssetBlob(blob.key, base64ToBlob(blob.dataBase64, blob.mime));
  }
  restoreSpatialOffsets(backup.spatialOffsets);
  restoreStudioDocs(backup.studioDocs);
  for (const [key, files] of Object.entries(backup.workbenchFiles)) {
    await putWorkbenchFiles(key, files);
  }

  const workspace = normalizeBackupWorkspace(backup.workspace) ?? backup.workspace;
  const referenced = new Set(workspace.assets.flatMap(asset => (asset.blobKey ? [asset.blobKey] : [])));
  const existing = await listAssetBlobKeys();
  const orphans = existing.filter(key => !referenced.has(key));
  await deleteAssetBlobs(orphans);
  return workspace;
}

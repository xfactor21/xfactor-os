/**
 * assetStore — IndexedDB persistence for Vault blobs, Workbench sandbox
 * files, and pre-import snapshots.
 *
 * Robustness rules (Phase 1, M7):
 * - every connection is closed in `finally`, success or failure, so a failed
 *   transaction can never leak a connection and block future upgrades;
 * - `onabort` / `onblocked` are handled explicitly;
 * - failures surface as typed `AssetStoreError`s (quota / blocked / aborted /
 *   unavailable / unknown) so callers can show a reason and a next step
 *   instead of a generic "could not vault".
 */

const DB_NAME = 'xfactor-os-assets';
const BLOBS_STORE = 'blobs';
const WORKBENCH_STORE = 'workbench';
const SNAPSHOTS_STORE = 'snapshots';
const VERSION = 2;

export type AssetStoreErrorKind = 'quota' | 'blocked' | 'aborted' | 'unavailable' | 'unknown';

export class AssetStoreError extends Error {
  readonly kind: AssetStoreErrorKind;
  readonly cause?: unknown;

  constructor(kind: AssetStoreErrorKind, message: string, cause?: unknown) {
    super(message);
    this.name = 'AssetStoreError';
    this.kind = kind;
    this.cause = cause;
  }
}

export function classifyIdbError(error: unknown): AssetStoreErrorKind {
  if (error instanceof AssetStoreError) return error.kind;
  if (!error || typeof error !== 'object') return 'unknown';
  const candidate = error as { name?: unknown; message?: unknown };
  const name = typeof candidate.name === 'string' ? candidate.name : '';
  if (name === 'QuotaExceededError') return 'quota';
  if (name === 'AbortError') return 'aborted';
  if (name === 'InvalidStateError' || name === 'NotFoundError') return 'unavailable';
  if (typeof candidate.message === 'string' && /quota/i.test(candidate.message)) return 'quota';
  return 'unknown';
}

function toAssetStoreError(error: unknown, fallback: string): AssetStoreError {
  if (error instanceof AssetStoreError) return error;
  const kind = classifyIdbError(error);
  const detail = error instanceof Error && error.message ? ` ${error.message}` : '';
  return new AssetStoreError(kind, `${fallback}${detail}`, error);
}

/** Human copy for a typed storage failure, shared by Vault/Workbench/Settings. */
export function assetStoreErrorMessage(error: unknown): string {
  const kind = classifyIdbError(error);
  switch (kind) {
    case 'quota': return 'STORAGE FULL — EXPORT A BACKUP OR REMOVE VAULT FILES, THEN TRY AGAIN.';
    case 'blocked': return 'STORAGE IS BLOCKED BY ANOTHER TAB — CLOSE OTHER xFactor.OS TABS AND TRY AGAIN.';
    case 'aborted': return 'STORAGE WRITE WAS INTERRUPTED — TRY AGAIN.';
    case 'unavailable': return 'LOCAL FILE STORAGE IS UNAVAILABLE IN THIS BROWSER CONTEXT.';
    default: return 'LOCAL FILE STORAGE FAILED — TRY AGAIN, OR EXPORT A BACKUP FIRST.';
  }
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    let request: IDBOpenDBRequest;
    try {
      request = indexedDB.open(DB_NAME, VERSION);
    } catch (error) {
      reject(toAssetStoreError(error, 'Asset database failed to open.'));
      return;
    }
    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(BLOBS_STORE)) db.createObjectStore(BLOBS_STORE);
      if (!db.objectStoreNames.contains(WORKBENCH_STORE)) db.createObjectStore(WORKBENCH_STORE);
      if (!db.objectStoreNames.contains(SNAPSHOTS_STORE)) db.createObjectStore(SNAPSHOTS_STORE);
    };
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(toAssetStoreError(request.error, 'Asset database failed to open.'));
    request.onblocked = () => reject(new AssetStoreError(
      'blocked',
      'Asset database upgrade is blocked by another open tab. Close other xFactor.OS tabs and retry.',
    ));
  });
}

async function withDb<T>(work: (db: IDBDatabase) => Promise<T>): Promise<T> {
  const db = await openDb();
  try {
    return await work(db);
  } finally {
    db.close();
  }
}

function runTransaction(
  db: IDBDatabase,
  store: string,
  mode: IDBTransactionMode,
  start: (tx: IDBTransaction) => void,
  fallback: string,
): Promise<void> {
  return new Promise((resolve, reject) => {
    let tx: IDBTransaction;
    try {
      tx = db.transaction(store, mode);
    } catch (error) {
      reject(toAssetStoreError(error, fallback));
      return;
    }
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(toAssetStoreError(tx.error, fallback));
    tx.onabort = () => reject(toAssetStoreError(tx.error ?? new DOMException('Transaction aborted', 'AbortError'), fallback));
    try {
      start(tx);
    } catch (error) {
      reject(toAssetStoreError(error, fallback));
    }
  });
}

function readRequest<T>(db: IDBDatabase, store: string, start: (objectStore: IDBObjectStore) => IDBRequest<T>, fallback: string): Promise<T> {
  return new Promise((resolve, reject) => {
    let request: IDBRequest<T>;
    try {
      request = start(db.transaction(store, 'readonly').objectStore(store));
    } catch (error) {
      reject(toAssetStoreError(error, fallback));
      return;
    }
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(toAssetStoreError(request.error, fallback));
  });
}

/* ------------------------------------------------------------------ */
/* Vault blobs                                                         */
/* ------------------------------------------------------------------ */

export async function putAssetBlob(key: string, blob: Blob): Promise<void> {
  await withDb(db => runTransaction(db, BLOBS_STORE, 'readwrite', tx => {
    tx.objectStore(BLOBS_STORE).put(blob, key);
  }, 'Asset write failed.'));
}

export async function getAssetBlob(key: string): Promise<Blob | null> {
  const result = await withDb(db => readRequest(db, BLOBS_STORE, store => store.get(key), 'Asset read failed.'));
  // instanceof Blob is realm-sensitive (structured clone / other
  // realms produce a different Blob class); accept Blob-likes.
  if (result instanceof Blob) return result;
  if (result && typeof result === 'object' && typeof (result as Blob).arrayBuffer === 'function' && typeof (result as Blob).type === 'string') {
    return result as Blob;
  }
  return null;
}

export async function deleteAssetBlob(key: string): Promise<void> {
  await withDb(db => runTransaction(db, BLOBS_STORE, 'readwrite', tx => {
    tx.objectStore(BLOBS_STORE).delete(key);
  }, 'Asset deletion failed.'));
}

export async function deleteAssetBlobs(keys: string[]): Promise<void> {
  if (!keys.length) return;
  await withDb(db => runTransaction(db, BLOBS_STORE, 'readwrite', tx => {
    const store = tx.objectStore(BLOBS_STORE);
    for (const key of keys) store.delete(key);
  }, 'Asset cleanup failed.'));
}

export async function listAssetBlobKeys(): Promise<string[]> {
  const keys = await withDb(db => readRequest(db, BLOBS_STORE, store => store.getAllKeys(), 'Asset listing failed.'));
  return keys.filter((key): key is string => typeof key === 'string');
}

export async function countAssetBlobs(): Promise<number> {
  return withDb(db => readRequest(db, BLOBS_STORE, store => store.count(), 'Asset count failed.'));
}

export interface StoredBlobEntry { key: string; blob: Blob }

export async function getAllAssetBlobs(): Promise<StoredBlobEntry[]> {
  return withDb(async db => {
    const [keys, values] = await Promise.all([
      readRequest(db, BLOBS_STORE, store => store.getAllKeys(), 'Asset listing failed.'),
      readRequest(db, BLOBS_STORE, store => store.getAll(), 'Asset read failed.'),
    ]);
    const entries: StoredBlobEntry[] = [];
    keys.forEach((key, index) => {
      const value = values[index];
      if (typeof key === 'string' && value instanceof Blob) entries.push({ key, blob: value });
    });
    return entries;
  });
}

/* ------------------------------------------------------------------ */
/* Workbench sandbox files (M16 — moved out of localStorage)           */
/* ------------------------------------------------------------------ */

export async function putWorkbenchFiles(projectKey: string, filesJson: string): Promise<void> {
  await withDb(db => runTransaction(db, WORKBENCH_STORE, 'readwrite', tx => {
    tx.objectStore(WORKBENCH_STORE).put(filesJson, projectKey);
  }, 'Workbench save failed.'));
}

export async function getWorkbenchFiles(projectKey: string): Promise<string | null> {
  const result = await withDb(db => readRequest(db, WORKBENCH_STORE, store => store.get(projectKey), 'Workbench load failed.'));
  return typeof result === 'string' ? result : null;
}

export async function listWorkbenchKeys(): Promise<string[]> {
  const keys = await withDb(db => readRequest(db, WORKBENCH_STORE, store => store.getAllKeys(), 'Workbench listing failed.'));
  return keys.filter((key): key is string => typeof key === 'string');
}

/* ------------------------------------------------------------------ */
/* Pre-import snapshots (B6 — automatic safety copy before replace)    */
/* ------------------------------------------------------------------ */

export interface SnapshotMeta { key: string; createdAt: number }

const SNAPSHOT_PREFIX = 'snapshot-';

export async function putSnapshot(label: string, payloadJson: string): Promise<string> {
  const key = `${SNAPSHOT_PREFIX}${Date.now()}-${label}-${Math.random().toString(36).slice(2, 8)}`;
  await withDb(db => runTransaction(db, SNAPSHOTS_STORE, 'readwrite', tx => {
    tx.objectStore(SNAPSHOTS_STORE).put(payloadJson, key);
  }, 'Snapshot save failed.'));
  return key;
}

export async function listSnapshots(): Promise<SnapshotMeta[]> {
  const keys = await withDb(db => readRequest(db, SNAPSHOTS_STORE, store => store.getAllKeys(), 'Snapshot listing failed.'));
  return keys
    .filter((key): key is string => typeof key === 'string' && key.startsWith(SNAPSHOT_PREFIX))
    .map(key => ({ key, createdAt: Number(key.slice(SNAPSHOT_PREFIX.length).split('-')[0]) || 0 }))
    .sort((a, b) => b.createdAt - a.createdAt);
}

export async function pruneSnapshots(keep = 5): Promise<void> {
  const snapshots = await listSnapshots();
  const stale = snapshots.slice(keep).map(snapshot => snapshot.key);
  if (!stale.length) return;
  await withDb(db => runTransaction(db, SNAPSHOTS_STORE, 'readwrite', tx => {
    const store = tx.objectStore(SNAPSHOTS_STORE);
    for (const key of stale) store.delete(key);
  }, 'Snapshot cleanup failed.'));
}

/* ------------------------------------------------------------------ */
/* Restore points (Phase 4 — same store, richer access)                */
/* ------------------------------------------------------------------ */

export async function getSnapshot(key: string): Promise<string | null> {
  const result = await withDb(db => readRequest(db, SNAPSHOTS_STORE, store => store.get(key), 'Snapshot read failed.'));
  return typeof result === 'string' ? result : null;
}

export async function deleteSnapshot(key: string): Promise<void> {
  await withDb(db => runTransaction(db, SNAPSHOTS_STORE, 'readwrite', tx => {
    tx.objectStore(SNAPSHOTS_STORE).delete(key);
  }, 'Snapshot deletion failed.'));
}

/** Byte size of every stored snapshot payload (UTF-8 length). */
export async function snapshotSizes(): Promise<Array<{ key: string; bytes: number }>> {
  return withDb(async db => {
    const [keys, values] = await Promise.all([
      readRequest(db, SNAPSHOTS_STORE, store => store.getAllKeys(), 'Snapshot listing failed.'),
      readRequest(db, SNAPSHOTS_STORE, store => store.getAll(), 'Snapshot read failed.'),
    ]);
    const encoder = new TextEncoder();
    const sizes: Array<{ key: string; bytes: number }> = [];
    keys.forEach((key, index) => {
      const value = values[index];
      if (typeof key === 'string' && key.startsWith(SNAPSHOT_PREFIX)) {
        sizes.push({ key, bytes: typeof value === 'string' ? encoder.encode(value).length : 0 });
      }
    });
    return sizes;
  });
}

/* ------------------------------------------------------------------ */
/* Storage readout (M7)                                                */
/* ------------------------------------------------------------------ */

export interface StorageEstimate { usage: number; quota: number }

export async function storageEstimate(): Promise<StorageEstimate | null> {
  try {
    if (typeof navigator === 'undefined' || !navigator.storage?.estimate) return null;
    const estimate = await navigator.storage.estimate();
    if (typeof estimate.usage !== 'number' || typeof estimate.quota !== 'number') return null;
    return { usage: estimate.usage, quota: estimate.quota };
  } catch {
    return null;
  }
}

export function kindFromFile(file: File): 'image' | 'audio' | 'video' | 'document' | 'code' | 'other' {
  if (file.type.startsWith('image/')) return 'image';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('video/')) return 'video';
  if (/javascript|json|xml|css|html|typescript/.test(file.type) || /\.(js|jsx|ts|tsx|css|html|json|md|py|rb|go|rs|java|kt|swift)$/i.test(file.name)) return 'code';
  if (file.type || /\.(pdf|docx?|txt|rtf|csv|xlsx?|pptx?)$/i.test(file.name)) return 'document';
  return 'other';
}

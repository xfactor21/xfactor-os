/**
 * Studio session snapshots (Phase 3, M9).
 *
 * Design Lab editors autosave drafts to localStorage continuously
 * (debounced). Escape must never silently unmount Studio with work
 * in flight, so opening Studio captures every Studio-owned storage
 * key; exiting compares against the snapshot:
 * - unchanged → exit immediately,
 * - changed → prompt Save / Discard / Stay. Save flushes pending
 *   debounced autosaves and keeps them; Discard restores the
 *   snapshot byte-for-byte (keys added during the session are
 *   removed, changed keys revert).
 */

const STUDIO_KEY_PREFIXES = ['xos-studio-', 'xos-boards', 'xfactor-studio-'];
const STUDIO_KEYS = ['xos-studio-boards-v2', 'xos-studio-boards-v1', 'xos-studio-brush-presets-v1'];

function isStudioKey(key: string): boolean {
  return STUDIO_KEYS.includes(key) || STUDIO_KEY_PREFIXES.some(prefix => key.startsWith(prefix));
}

export type StudioSnapshot = Map<string, string>;

export function captureStudioSnapshot(storage: Storage = localStorage): StudioSnapshot {
  const snapshot: StudioSnapshot = new Map();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (!key || !isStudioKey(key)) continue;
    const value = storage.getItem(key);
    if (value !== null) snapshot.set(key, value);
  }
  return snapshot;
}

/** True when Studio storage differs from the snapshot (work happened). */
export function studioSnapshotDirty(snapshot: StudioSnapshot, storage: Storage = localStorage): boolean {
  const current = captureStudioSnapshot(storage);
  if (current.size !== snapshot.size) return true;
  for (const [key, value] of snapshot) {
    if (current.get(key) !== value) return true;
  }
  return false;
}

/** Restore the snapshot: revert changed keys, remove session-added keys. */
export function restoreStudioSnapshot(snapshot: StudioSnapshot, storage: Storage = localStorage): void {
  const current = captureStudioSnapshot(storage);
  for (const key of current.keys()) {
    if (!snapshot.has(key)) storage.removeItem(key);
  }
  for (const [key, value] of snapshot) {
    if (current.get(key) !== value) storage.setItem(key, value);
  }
}

/**
 * Ask editors with debounced autosaves to flush now, then wait out
 * the longest debounce window (DrawPaint autosaves at 500ms) so a
 * Save exit never races a pending write.
 */
export async function flushStudioAutosaves(waitMs = 550): Promise<void> {
  if (typeof window !== 'undefined') {
    window.dispatchEvent(new Event('xfactor:studio-flush'));
  }
  await new Promise(resolve => setTimeout(resolve, waitMs));
}

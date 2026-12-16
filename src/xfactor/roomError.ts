/**
 * Chunk-load failure handling (Phase 2, M15).
 *
 * After a deploy, a stale service worker can serve a shell that points
 * at room chunks which no longer exist. That failure must cost one
 * room a Retry button — not the whole app — and gets exactly one
 * automatic reload attempt (guarded by a sessionStorage once-flag so
 * a genuinely broken deploy cannot reload-loop).
 */

export const CHUNK_RELOAD_FLAG = 'xfactor-os-chunk-reload-attempted';

const CHUNK_ERROR_PATTERNS = [
  /ChunkLoadError/i,
  /Loading chunk [\w-]+ failed/i,
  /Failed to fetch dynamically imported module/i,
  /error loading dynamically imported module/i,
  /Importing a module script failed/i,
  /Unable to preload CSS/i,
];

export function isChunkLoadError(error: unknown): boolean {
  if (!error) return false;
  const name = error instanceof Error ? error.name : '';
  const message = error instanceof Error ? error.message : String(error);
  return CHUNK_ERROR_PATTERNS.some(pattern => pattern.test(name) || pattern.test(message));
}

export interface OnceFlagStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/**
 * Decide whether a chunk failure may auto-reload: only chunk errors,
 * and only once per browser session. Marks the flag when it allows.
 */
export function claimChunkAutoReload(error: unknown, storage: OnceFlagStorage | null): boolean {
  if (!isChunkLoadError(error)) return false;
  if (!storage) return false;
  try {
    if (storage.getItem(CHUNK_RELOAD_FLAG)) return false;
    storage.setItem(CHUNK_RELOAD_FLAG, '1');
    return true;
  } catch {
    return false;
  }
}

export function sessionStorageOrNull(): OnceFlagStorage | null {
  try {
    return typeof sessionStorage !== 'undefined' ? sessionStorage : null;
  } catch {
    return null;
  }
}

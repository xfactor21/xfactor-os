/**
 * safeStorage — one never-throwing localStorage write path for the whole app.
 *
 * Every persistence write that used to call `localStorage.setItem` directly
 * (settings, Studio boards, Workbench panes, DOM enhancers, spatial offsets)
 * goes through `safeSetItem` instead. Failures are classified so the UI can
 * say something useful ("Storage full — export a backup or remove Vault
 * files") instead of dying inside an effect with an uncaught QuotaExceededError.
 */

export type SafeSetResult =
  | { ok: true }
  | { ok: false; reason: 'quota' | 'unavailable'; error: unknown };

export const STORAGE_ERROR_EVENT = 'xfactor:storage-error';

export interface StorageErrorDetail {
  key: string;
  reason: 'quota' | 'unavailable';
}

function isQuotaError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const candidate = error as { name?: unknown; code?: unknown; message?: unknown };
  if (candidate.name === 'QuotaExceededError' || candidate.name === 'NS_ERROR_DOM_QUOTA_REACHED') return true;
  // Legacy DOMException codes: 22 (QUOTA_EXCEEDED_ERR), 1014 (Firefox).
  if (candidate.code === 22 || candidate.code === 1014) return true;
  return typeof candidate.message === 'string' && /quota/i.test(candidate.message);
}

export function classifyStorageError(error: unknown): 'quota' | 'unavailable' {
  return isQuotaError(error) ? 'quota' : 'unavailable';
}

function announce(detail: StorageErrorDetail): void {
  try {
    if (typeof window !== 'undefined' && typeof window.dispatchEvent === 'function') {
      window.dispatchEvent(new CustomEvent<StorageErrorDetail>(STORAGE_ERROR_EVENT, { detail }));
    }
  } catch { /* notification is best-effort; the return value is authoritative */ }
}

/** Write to localStorage without ever throwing. */
export function safeSetItem(key: string, value: string): SafeSetResult {
  try {
    localStorage.setItem(key, value);
    return { ok: true };
  } catch (error) {
    const reason = classifyStorageError(error);
    console.error(`xFactor.OS storage write failed (${reason}) for ${key}`, error);
    announce({ key, reason });
    return { ok: false, reason, error };
  }
}

/** Read from localStorage without ever throwing. */
export function safeGetItem(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

/** Remove from localStorage without ever throwing. */
export function safeRemoveItem(key: string): void {
  try {
    localStorage.removeItem(key);
  } catch { /* removal failure is non-fatal */ }
}

/** Human copy for a storage failure, shared by every surface. */
export function storageFailureMessage(reason: 'quota' | 'unavailable'): string {
  return reason === 'quota'
    ? 'STORAGE FULL — EXPORT A BACKUP OR REMOVE VAULT FILES, THEN TRY AGAIN.'
    : 'LOCAL STORAGE IS UNAVAILABLE — CHANGES MAY NOT SURVIVE A RELOAD.';
}

/** Pane widths: a corrupt stored value falls back to the default, never NaN. */
export function parsePaneWidth(raw: string | null, fallback: number, min: number, max: number): number {
  const value = raw === null || raw.trim() === '' ? NaN : Number(raw);
  return Number.isFinite(value) ? Math.max(min, Math.min(max, value)) : fallback;
}

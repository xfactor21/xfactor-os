/**
 * Analytics path privacy (Phase 2, M11).
 *
 * Tracked paths carry the pathname only. Query strings and hashes are
 * stripped unconditionally (the allowlist is empty by design: no query
 * parameter is ever forwarded), so a URL like `/?token=secret#x`
 * records `/` and nothing else. Referrers are reduced to
 * origin + pathname for the same reason.
 */

/** Query parameters allowed into analytics paths. Empty = strip all. */
export const ANALYTICS_QUERY_ALLOWLIST: readonly string[] = [];

export function stripAnalyticsPath(pathname: string, search = '', _hash = ''): string {
  const path = pathname && pathname.startsWith('/') ? pathname : `/${pathname ?? ''}`;
  if (!search || ANALYTICS_QUERY_ALLOWLIST.length === 0) return path;
  const params = new URLSearchParams(search);
  const kept = new URLSearchParams();
  for (const key of ANALYTICS_QUERY_ALLOWLIST) {
    const value = params.get(key);
    if (value !== null) kept.set(key, value);
  }
  const query = kept.toString();
  return query ? `${path}?${query}` : path;
}

export function sanitizeAnalyticsReferrer(referrer: string): string {
  if (!referrer) return '';
  try {
    const parsed = new URL(referrer);
    return `${parsed.origin}${parsed.pathname}`;
  } catch {
    return '';
  }
}

/** Random id that never throws: crypto.randomUUID when available, else a local fallback. */
export function safeRandomId(): string {
  try {
    if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  } catch { /* fall through */ }
  return `id-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffffffff).toString(36)}`;
}

export interface IdStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

/** Stored analytics id; storage failures degrade to an ephemeral id. */
export function storedAnalyticsId(storage: IdStorage | null, key: string): string {
  try {
    const existing = storage?.getItem(key);
    if (existing) return existing;
    const value = safeRandomId();
    storage?.setItem(key, value);
    return value;
  } catch {
    return safeRandomId();
  }
}

import { safeSetItem } from './safeStorage';
import type { SpatialMode } from './plasmaMode';
import type { SpatialRoom } from './TrueSpatial';

/**
 * Spatial drag offsets (Plasma/Matter positions), persisted per
 * room/mode/entity in localStorage. Kept out of TrueSpatial.tsx so the
 * backup module and the shell can collect/restore/GC them without
 * importing React components.
 */

const OFFSET_PREFIX = 'xfactor-spatial-offset-v1:';

export function offsetKey(room: SpatialRoom, mode: SpatialMode, id: string) {
  return `${OFFSET_PREFIX}${room}:${mode}:${id}`;
}

/** Parse an offset storage key back into its entity id (ids may contain ':'). */
function offsetKeyEntityId(key: string): string | null {
  if (!key.startsWith(OFFSET_PREFIX)) return null;
  const rest = key.slice(OFFSET_PREFIX.length);
  const first = rest.indexOf(':');
  const second = first === -1 ? -1 : rest.indexOf(':', first + 1);
  return second === -1 ? null : rest.slice(second + 1);
}

export function collectSpatialOffsets(): Record<string, string> {
  const offsets: Record<string, string> = {};
  try {
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && key.startsWith(OFFSET_PREFIX)) {
        const value = localStorage.getItem(key);
        if (value !== null) offsets[key] = value;
      }
    }
  } catch { /* offsets are an enhancement; backup proceeds without them */ }
  return offsets;
}

export function restoreSpatialOffsets(offsets: Record<string, string>): void {
  for (const [key, value] of Object.entries(offsets)) {
    if (key.startsWith(OFFSET_PREFIX)) safeSetItem(key, value);
  }
}

/** Remove every stored offset for one entity (called when it is deleted). */
export function removeSpatialOffsetsFor(entityId: string): void {
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (key && offsetKeyEntityId(key) === entityId) stale.push(key);
    }
    for (const key of stale) { try { localStorage.removeItem(key); } catch { /* best effort */ } }
  } catch { /* best effort */ }
}

/**
 * Garbage-collect offsets whose entity no longer exists. Workbench pane ids
 * (`workbench:<project>:<pane>`) are not workspace entities and are kept.
 */
export function gcSpatialOffsets(validEntityIds: ReadonlySet<string>): number {
  let removed = 0;
  try {
    const stale: string[] = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const key = localStorage.key(i);
      if (!key) continue;
      const entityId = offsetKeyEntityId(key);
      if (entityId === null || entityId.startsWith('workbench:')) continue;
      if (!validEntityIds.has(entityId)) stale.push(key);
    }
    for (const key of stale) { try { localStorage.removeItem(key); removed += 1; } catch { /* best effort */ } }
  } catch { /* best effort */ }
  return removed;
}

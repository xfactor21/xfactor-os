import { safeSetItem } from './safeStorage';

/**
 * Command Deck recents + frequent (Phase 4).
 *
 * Device-local history of executed commands (labels for palette
 * commands, normalized text for grammar commands). Recents are
 * most-recent-first distinct labels; frequent ranks by count,
 * then recency, then label — deterministic, no vibes.
 */

export const COMMAND_HISTORY_KEY = 'xfactor-command-history-v1';
export const COMMAND_HISTORY_CAP = 60;

export interface CommandHistoryEntry {
  label: string;
  count: number;
  lastUsedAt: number;
}

export function loadCommandHistory(storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage()): CommandHistoryEntry[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(COMMAND_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.flatMap((entry): CommandHistoryEntry[] => {
      if (!entry || typeof entry !== 'object') return [];
      const candidate = entry as Partial<CommandHistoryEntry>;
      if (typeof candidate.label !== 'string' || !candidate.label) return [];
      return [{
        label: candidate.label.slice(0, 160),
        count: typeof candidate.count === 'number' && candidate.count > 0 ? Math.floor(candidate.count) : 1,
        lastUsedAt: typeof candidate.lastUsedAt === 'number' ? candidate.lastUsedAt : 0,
      }];
    }).slice(0, COMMAND_HISTORY_CAP);
  } catch {
    return [];
  }
}

/** Record one execution; returns the updated history (persisted best-effort). */
export function recordCommandUse(
  label: string,
  at: number = Date.now(),
  storage: Pick<Storage, 'getItem' | 'setItem'> | undefined = safeLocalStorage(),
): CommandHistoryEntry[] {
  const clean = label.trim().slice(0, 160);
  if (!clean) return loadCommandHistory(storage);
  const history = loadCommandHistory(storage);
  const existing = history.find(entry => entry.label === clean);
  const next = existing
    ? history.map(entry => (entry.label === clean ? { ...entry, count: entry.count + 1, lastUsedAt: at } : entry))
    : [...history, { label: clean, count: 1, lastUsedAt: at }];
  const capped = next
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt)
    .slice(0, COMMAND_HISTORY_CAP);
  if (storage) {
    try {
      storage.setItem(COMMAND_HISTORY_KEY, JSON.stringify(capped));
    } catch {
      safeSetItem(COMMAND_HISTORY_KEY, JSON.stringify(capped));
    }
  }
  return capped;
}

/** Most recent distinct labels, newest first. */
export function recentCommands(history: CommandHistoryEntry[], limit = 5): string[] {
  return [...history]
    .sort((a, b) => b.lastUsedAt - a.lastUsedAt || (a.label < b.label ? -1 : 1))
    .slice(0, limit)
    .map(entry => entry.label);
}

/** Most used labels: count desc, then recency desc, then label asc. */
export function frequentCommands(history: CommandHistoryEntry[], limit = 5): string[] {
  return [...history]
    .sort((a, b) => b.count - a.count || b.lastUsedAt - a.lastUsedAt || (a.label < b.label ? -1 : a.label > b.label ? 1 : 0))
    .slice(0, limit)
    .map(entry => entry.label);
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

import { safeGetItem, safeSetItem } from './safeStorage';

/**
 * What's New (Phase 5). On the first load after a version change, show a
 * plain-language summary of what changed — once per version. A fresh
 * install never sees it (there is nothing "new" to compare against);
 * dismissal is stored per version so it cannot reappear.
 */

export const WHATS_NEW_SEEN_KEY = 'xfactor-os-whats-new-seen';

export interface WhatsNewEntry {
  version: string;
  headline: string;
  changes: string[];
}

export const WHATS_NEW: WhatsNewEntry[] = [
  {
    version: '0.9.0',
    headline: "What's new in xFactor.OS 0.9.0",
    changes: [
      'Backups now include your files — Vault files, Floor layout, and Design Lab work all travel with the backup, and importing shows you what is inside before anything changes.',
      'Deletes can be undone — deleted incidents, files, piles, and signals wait in the Trash for 30 days, and Ctrl+Z brings back the last delete.',
      'Cloud sync asks before overwriting — if another device changed your workspace, you choose what to keep instead of losing work silently.',
      'A damaged workspace is preserved, not wiped — xFactor.OS keeps a recoverable copy and offers to export or restore it.',
      'Restore points — automatic snapshots before imports and merges, plus a daily snapshot, with one-click rollback in Settings.',
      'Windowed mode — open the Blackbox or a room as a floating window over the Floor.',
      'Command Deck 2.0 — fuzzy search, recent commands, and plain commands like "task call supplier due friday".',
      'Real Signal numbers — coverage, stale incidents, and a daily digest, each computed from your workspace with the formula shown.',
      'Keyboard-first Floor — arrow keys move between cards, Space selects, number keys switch rooms, ? opens help.',
      'Themes — accent colors, a Vault image as your Floor wallpaper, and card density.',
    ],
  },
];

export function whatsNewFor(version: string): WhatsNewEntry | undefined {
  return WHATS_NEW.find((entry) => entry.version === version);
}

export interface WhatsNewDecisionInput {
  /** Did a workspace already exist on this device before this load? */
  hadWorkspace: boolean;
  /** Version whose What's New was last dismissed, if any. */
  seenVersion: string | null;
  currentVersion: string;
}

/**
 * Show What's New only to an upgrading user: a workspace existed, the
 * current version has an entry, and it was not already dismissed.
 */
export function shouldShowWhatsNew({ hadWorkspace, seenVersion, currentVersion }: WhatsNewDecisionInput): boolean {
  if (!hadWorkspace) return false;
  if (seenVersion === currentVersion) return false;
  return whatsNewFor(currentVersion) !== undefined;
}

export function loadSeenWhatsNewVersion(): string | null {
  return safeGetItem(WHATS_NEW_SEEN_KEY);
}

export function markWhatsNewSeen(version: string): void {
  safeSetItem(WHATS_NEW_SEEN_KEY, version);
}

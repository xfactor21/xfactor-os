import { safeSetItem } from './safeStorage';

/**
 * PWA premium touches (Phase 4).
 *
 * - Install prompt: capture `beforeinstallprompt`, show a
 *   dismissible in-app prompt; dismissal persists so it never
 *   nags. The browser decides when the event fires — no event,
 *   no prompt.
 * - Offline indicator: `navigator.onLine` + online/offline events
 *   drive a topbar badge. Local-first means offline is a status,
 *   not an error.
 * - Web Share Target: the manifest routes shares to
 *   `/?share-title=…&share-text=…&share-url=…`; on load the shell
 *   turns them into a Hotwire capture and cleans the URL.
 * - File handler: the manifest registers `.json` backups; the
 *   Launch Queue API hands the file to the running app, which
 *   opens the B6 import preview (never a silent replace).
 */

export const INSTALL_DISMISSED_KEY = 'xfactor-install-prompt-dismissed';

export interface BeforeInstallPromptEventLike {
  preventDefault: () => void;
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

export function installPromptDismissed(storage: Pick<Storage, 'getItem'> | undefined = safeLocalStorage()): boolean {
  if (!storage) return true;
  try {
    return storage.getItem(INSTALL_DISMISSED_KEY) === '1';
  } catch {
    return true;
  }
}

export function dismissInstallPrompt(): void {
  safeSetItem(INSTALL_DISMISSED_KEY, '1');
}

/** Show the install prompt only with a captured event, undismissed, and not already installed. */
export function shouldShowInstallPrompt(input: {
  hasPromptEvent: boolean;
  dismissed: boolean;
  standalone: boolean;
}): boolean {
  return input.hasPromptEvent && !input.dismissed && !input.standalone;
}

export function isStandaloneDisplay(win: { matchMedia?: (query: string) => { matches: boolean } } | undefined = safeWindow()): boolean {
  try {
    return Boolean(win?.matchMedia?.('(display-mode: standalone)').matches);
  } catch {
    return false;
  }
}

/* ---------------- Web Share Target ---------------- */

export interface ShareCapture {
  text: string;
  url?: string;
}

/** Parse share-target params; null when this load is not a share. */
export function parseShareParams(search: string): ShareCapture | null {
  let params: URLSearchParams;
  try {
    params = new URLSearchParams(search);
  } catch {
    return null;
  }
  const title = params.get('share-title')?.trim() ?? '';
  const text = params.get('share-text')?.trim() ?? '';
  const url = params.get('share-url')?.trim() ?? '';
  if (!title && !text && !url) return null;
  const parts = [title, text].filter(Boolean);
  const combined = parts.join(' — ');
  return {
    text: combined || url,
    url: url || undefined,
  };
}

/** Hotwire text for a share: shared text plus its URL when both exist. */
export function shareCaptureText(share: ShareCapture): string {
  if (share.url && share.text !== share.url) return `${share.text} ${share.url}`.trim();
  return share.text;
}

/* ---------------- File handler (Launch Queue) ---------------- */

export interface LaunchParamsLike {
  files?: Array<{ getFile: () => Promise<File> }>;
}

/** Extract the first launched file, or null. Never throws. */
export async function fileFromLaunchParams(params: LaunchParamsLike | null | undefined): Promise<File | null> {
  try {
    const handle = params?.files?.[0];
    if (!handle) return null;
    return await handle.getFile();
  } catch {
    return null;
  }
}

/** True for files the backup import preview should open. */
export function isBackupFileName(name: string): boolean {
  return /\.json$/i.test(name);
}

/* ---------------- Offline state ---------------- */

export function initialOnlineState(nav: { onLine?: boolean } | undefined = safeNavigator()): boolean {
  return nav?.onLine !== false;
}

function safeLocalStorage(): Storage | undefined {
  try {
    return typeof localStorage !== 'undefined' ? localStorage : undefined;
  } catch {
    return undefined;
  }
}

function safeWindow(): Window | undefined {
  return typeof window !== 'undefined' ? window : undefined;
}

function safeNavigator(): Navigator | undefined {
  return typeof navigator !== 'undefined' ? navigator : undefined;
}

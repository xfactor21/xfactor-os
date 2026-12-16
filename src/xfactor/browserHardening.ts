/**
 * Browser room hardening helpers (Phase 2, M10).
 *
 * Pure decisions the room renders: URL parsing with honest errors (no
 * silent fallback), iframe sandbox policy per origin, embed-blocked
 * classification, and differentiated capture-failure copy (CORS vs
 * HTTP vs size cap each get their own next step).
 */

export type ParsedBrowserUrl = { ok: true; url: string } | { ok: false; error: string };

/** Parse user input into an http(s) URL, or explain why not. */
export function parseBrowserUrl(raw: string): ParsedBrowserUrl {
  const value = raw.trim();
  if (!value) return { ok: false, error: 'Enter a URL to navigate.' };
  if (/^(javascript|data|vbscript|file):/i.test(value)) {
    return { ok: false, error: 'That URL scheme is not allowed in the Browser room.' };
  }
  const candidate = /^https?:\/\//i.test(value) ? value : `https://${value}`;
  let parsed: URL;
  try {
    parsed = new URL(candidate);
  } catch {
    return { ok: false, error: `"${value.slice(0, 80)}" is not a valid URL.` };
  }
  if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
    return { ok: false, error: 'Only http and https URLs can open in the Browser room.' };
  }
  if (!parsed.hostname || (!parsed.hostname.includes('.') && parsed.hostname !== 'localhost')) {
    return { ok: false, error: `"${parsed.hostname || value.slice(0, 80)}" does not look like a reachable host.` };
  }
  return { ok: true, url: parsed.toString() };
}

/**
 * Iframe sandbox policy. `allow-same-origin` combined with
 * `allow-scripts` lets a same-origin framed document strip its own
 * sandboxing, so cross-origin embeds never receive it.
 */
export function sandboxFor(url: string, appOrigin: string): string {
  let sameOrigin = false;
  try {
    sameOrigin = new URL(url).origin === appOrigin;
  } catch {
    sameOrigin = false;
  }
  return sameOrigin
    ? 'allow-scripts allow-forms allow-same-origin allow-popups allow-downloads'
    : 'allow-scripts allow-forms allow-popups allow-downloads';
}

export type EmbedState = 'loading' | 'loaded' | 'blocked';

/**
 * Classify an iframe embed attempt. A frame that never fires load
 * within the timeout, or loads an empty about:blank document, is
 * treated as embed-blocked (X-Frame-Options / frame-ancestors / COEP).
 */
export function classifyEmbed(input: {
  loadFired: boolean;
  timedOut: boolean;
  documentUrl?: string | null;
  bodyChildCount?: number | null;
}): EmbedState {
  if (input.loadFired) {
    if (input.documentUrl === 'about:blank' && (input.bodyChildCount ?? 0) === 0) return 'blocked';
    return 'loaded';
  }
  return input.timedOut ? 'blocked' : 'loading';
}

export type CaptureFailureKind = 'cors' | 'http' | 'too-large' | 'not-html' | 'network' | 'unknown';

export class CaptureError extends Error {
  readonly kind: CaptureFailureKind;
  readonly status?: number;
  constructor(kind: CaptureFailureKind, message: string, status?: number) {
    super(message);
    this.name = 'CaptureError';
    this.kind = kind;
    this.status = status;
  }
}

/** Map a fetch failure to its capture kind. */
export function classifyCaptureError(error: unknown): CaptureFailureKind {
  if (error instanceof CaptureError) return error.kind;
  if (error instanceof TypeError) return 'cors';
  const message = error instanceof Error ? error.message : String(error);
  if (/HTTP \d{3}/.test(message)) return 'http';
  if (/exceeds|cap|too large/i.test(message)) return 'too-large';
  if (/Not HTML/i.test(message)) return 'not-html';
  if (/failed to fetch|network/i.test(message)) return 'cors';
  return 'unknown';
}

/** User-facing copy per capture failure, each with its own next step. */
export function captureFailureMessage(kind: CaptureFailureKind, detail?: string): string {
  switch (kind) {
    case 'cors':
      return 'CAPTURE BLOCKED BY CORS — this site does not allow cross-origin reads from the web app. Open it natively in the desktop Browser, or save it as a Vault reference instead.';
    case 'http':
      return `CAPTURE FAILED — the site answered with an error${detail ? ` (${detail})` : ''}. Check the URL, or open the page in a new tab to see what it returns.`;
    case 'too-large':
      return `CAPTURE STOPPED — the page is larger than the capture safety cap${detail ? ` (${detail})` : ''}. Save a component or a Vault reference instead of the whole page.`;
    case 'not-html':
      return `CAPTURE SKIPPED — that URL is not an HTML page${detail ? ` (${detail})` : ''}. Vault it as a reference or asset instead.`;
    case 'network':
      return 'CAPTURE FAILED — the network request did not complete. Check the connection and retry.';
    default:
      return `CAPTURE BLOCKED${detail ? `: ${detail}` : ''}. Try opening the page natively or in a new tab.`;
  }
}

export function captureErrorStatus(error: unknown): string {
  const kind = classifyCaptureError(error);
  const detail = error instanceof CaptureError
    ? (error.status ? `HTTP ${error.status}` : error.message)
    : error instanceof Error ? error.message : undefined;
  return captureFailureMessage(kind, kind === 'cors' || kind === 'network' ? undefined : detail);
}

import { describe, expect, it } from 'vitest';
import {
  CaptureError, captureErrorStatus, captureFailureMessage, classifyCaptureError,
  classifyEmbed, parseBrowserUrl, sandboxFor,
} from './browserHardening';

describe('parseBrowserUrl (M10)', () => {
  it('accepts full and bare URLs', () => {
    expect(parseBrowserUrl('https://example.com/page')).toEqual({ ok: true, url: 'https://example.com/page' });
    expect(parseBrowserUrl('example.com')).toEqual({ ok: true, url: 'https://example.com/' });
    expect(parseBrowserUrl('http://localhost:3000/x')).toEqual({ ok: true, url: 'http://localhost:3000/x' });
  });

  it('rejects invalid input with an error instead of a silent fallback', () => {
    for (const raw of ['', '   ', 'not a url', 'https://', 'javascript:alert(1)', 'data:text/html,hi']) {
      const parsed = parseBrowserUrl(raw);
      expect(parsed.ok).toBe(false);
      if (!parsed.ok) expect(parsed.error.length).toBeGreaterThan(0);
    }
    expect(parseBrowserUrl('ht!tp://%%%').ok).toBe(false);
  });
});

describe('sandboxFor (M10)', () => {
  it('drops allow-same-origin for cross-origin embeds', () => {
    const sandbox = sandboxFor('https://example.com/', 'https://xfactoros.planet-x.co');
    expect(sandbox).not.toContain('allow-same-origin');
    expect(sandbox).toContain('allow-scripts');
  });

  it('keeps allow-same-origin only for same-origin embeds', () => {
    const sandbox = sandboxFor('https://xfactoros.planet-x.co/widget', 'https://xfactoros.planet-x.co');
    expect(sandbox).toContain('allow-same-origin');
  });
});

describe('classifyEmbed (M10)', () => {
  it('loaded frames are loaded; empty about:blank frames are blocked', () => {
    expect(classifyEmbed({ loadFired: true, timedOut: false, documentUrl: null, bodyChildCount: null })).toBe('loaded');
    expect(classifyEmbed({ loadFired: true, timedOut: false, documentUrl: 'about:blank', bodyChildCount: 0 })).toBe('blocked');
    expect(classifyEmbed({ loadFired: true, timedOut: false, documentUrl: 'about:blank', bodyChildCount: 3 })).toBe('loaded');
  });

  it('frames that never load become blocked after the timeout', () => {
    expect(classifyEmbed({ loadFired: false, timedOut: false })).toBe('loading');
    expect(classifyEmbed({ loadFired: false, timedOut: true })).toBe('blocked');
  });
});

describe('capture failure differentiation (M10)', () => {
  it('classifies CORS, HTTP, size-cap, and not-html distinctly', () => {
    expect(classifyCaptureError(new TypeError('Failed to fetch'))).toBe('cors');
    expect(classifyCaptureError(new CaptureError('http', 'HTTP 404', 404))).toBe('http');
    expect(classifyCaptureError(new CaptureError('too-large', 'cap'))).toBe('too-large');
    expect(classifyCaptureError(new Error('Not HTML (application/pdf)'))).toBe('not-html');
  });

  it('each kind produces different, actionable copy', () => {
    const messages = (['cors', 'http', 'too-large', 'not-html', 'network'] as const).map(kind => captureFailureMessage(kind, 'detail'));
    expect(new Set(messages).size).toBe(messages.length);
    expect(captureFailureMessage('cors')).toContain('CORS');
    expect(captureFailureMessage('http', 'HTTP 500')).toContain('HTTP 500');
    expect(captureFailureMessage('too-large')).toContain('cap');
  });

  it('captureErrorStatus maps thrown errors to the right message', () => {
    expect(captureErrorStatus(new TypeError('Failed to fetch'))).toContain('CORS');
    expect(captureErrorStatus(new CaptureError('http', 'HTTP 503', 503))).toContain('HTTP 503');
    expect(captureErrorStatus(new CaptureError('too-large', '4 MB capture safety cap'))).toContain('cap');
  });
});

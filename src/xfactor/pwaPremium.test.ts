import { beforeEach, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import {
  dismissInstallPrompt, fileFromLaunchParams, initialOnlineState, installPromptDismissed,
  isBackupFileName, parseShareParams, shareCaptureText, shouldShowInstallPrompt,
} from './pwaPremium';
import { resetTestStorage } from '../test/setup';

beforeEach(() => resetTestStorage());

describe('install prompt', () => {
  it('shows only with a captured event, undismissed, not standalone', () => {
    expect(shouldShowInstallPrompt({ hasPromptEvent: true, dismissed: false, standalone: false })).toBe(true);
    expect(shouldShowInstallPrompt({ hasPromptEvent: false, dismissed: false, standalone: false })).toBe(false);
    expect(shouldShowInstallPrompt({ hasPromptEvent: true, dismissed: true, standalone: false })).toBe(false);
    expect(shouldShowInstallPrompt({ hasPromptEvent: true, dismissed: false, standalone: true })).toBe(false);
  });

  it('dismissal persists', () => {
    expect(installPromptDismissed()).toBe(false);
    dismissInstallPrompt();
    expect(installPromptDismissed()).toBe(true);
  });
});

describe('Web Share Target', () => {
  it('parses share params into a Hotwire capture', () => {
    const share = parseShareParams('?share-title=Cool%20Thing&share-text=Check%20this&share-url=https%3A%2F%2Fexample.com');
    expect(share).not.toBeNull();
    expect(share!.url).toBe('https://example.com');
    expect(shareCaptureText(share!)).toBe('Cool Thing — Check this https://example.com');
  });

  it('url-only and text-only shares work; non-share loads return null', () => {
    expect(parseShareParams('?share-url=https://example.com')?.text).toBe('https://example.com');
    expect(parseShareParams('?share-text=hello')?.text).toBe('hello');
    expect(parseShareParams('')).toBeNull();
    expect(parseShareParams('?source=pwa')).toBeNull();
  });
});

describe('file handler', () => {
  it('extracts the launched file and recognizes backup names', async () => {
    const file = new File(['{}'], 'backup.xfactor-backup.json', { type: 'application/json' });
    const extracted = await fileFromLaunchParams({ files: [{ getFile: async () => file }] });
    expect(extracted?.name).toBe('backup.xfactor-backup.json');
    expect(isBackupFileName('backup.xfactor-backup.json')).toBe(true);
    expect(isBackupFileName('notes.txt')).toBe(false);
    expect(await fileFromLaunchParams({ files: [] })).toBeNull();
    expect(await fileFromLaunchParams(null)).toBeNull();
    expect(await fileFromLaunchParams({ files: [{ getFile: async () => { throw new Error('no'); } }] })).toBeNull();
  });
});

describe('offline state', () => {
  it('defaults online unless the browser says otherwise', () => {
    expect(initialOnlineState({ onLine: true })).toBe(true);
    expect(initialOnlineState({ onLine: false })).toBe(false);
    expect(initialOnlineState(undefined)).toBe(true);
  });
});

describe('manifest premium entries', () => {
  const manifest = JSON.parse(readFileSync(new URL('../../public/manifest.webmanifest', import.meta.url), 'utf8'));

  it('declares a GET share target routed to Hotwire params', () => {
    expect(manifest.share_target.method).toBe('GET');
    expect(manifest.share_target.params).toEqual({ title: 'share-title', text: 'share-text', url: 'share-url' });
  });

  it('declares a .json file handler for backups', () => {
    const handler = manifest.file_handlers[0];
    expect(handler.accept['application/json']).toContain('.json');
    expect(handler.launch_type).toBe('single-client');
  });
});

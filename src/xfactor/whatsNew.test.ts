import { beforeEach, describe, expect, it } from 'vitest';
import { WHATS_NEW, WHATS_NEW_SEEN_KEY, loadSeenWhatsNewVersion, markWhatsNewSeen, shouldShowWhatsNew, whatsNewFor } from './whatsNew';
import { APP_VERSION } from './buildInfo';

describe("What's New", () => {
  beforeEach(() => {
    localStorage.removeItem(WHATS_NEW_SEEN_KEY);
  });

  it('ships a plain-language entry for the current version', () => {
    const entry = whatsNewFor(APP_VERSION);
    expect(entry).toBeDefined();
    expect(entry!.changes.length).toBeGreaterThan(3);
    expect(entry!.changes.join(' ')).toContain('Backups now include your files');
    expect(entry!.changes.join(' ')).toContain('Deletes can be undone');
  });

  it('never shows on a fresh install', () => {
    expect(shouldShowWhatsNew({ hadWorkspace: false, seenVersion: null, currentVersion: APP_VERSION })).toBe(false);
  });

  it('shows once to an upgrading user, then never again for that version', () => {
    expect(shouldShowWhatsNew({ hadWorkspace: true, seenVersion: null, currentVersion: APP_VERSION })).toBe(true);
    markWhatsNewSeen(APP_VERSION);
    expect(loadSeenWhatsNewVersion()).toBe(APP_VERSION);
    expect(shouldShowWhatsNew({ hadWorkspace: true, seenVersion: loadSeenWhatsNewVersion(), currentVersion: APP_VERSION })).toBe(false);
  });

  it('shows again when the version changes past the dismissed one', () => {
    markWhatsNewSeen('0.8.2');
    expect(shouldShowWhatsNew({ hadWorkspace: true, seenVersion: loadSeenWhatsNewVersion(), currentVersion: APP_VERSION })).toBe(true);
  });

  it('does not show for a version with no entry', () => {
    expect(shouldShowWhatsNew({ hadWorkspace: true, seenVersion: null, currentVersion: '9.9.9' })).toBe(false);
  });

  it('keeps entries unique per version', () => {
    const versions = WHATS_NEW.map((entry) => entry.version);
    expect(new Set(versions).size).toBe(versions.length);
  });
});

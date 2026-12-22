import { describe, expect, it } from 'vitest';
import {
  DEMO_COPY, DEMO_CROSS_PROMO, DEMO_CTA, DEMO_EMAIL_CAPTURE, DEMO_LOCKS, DEMO_USER_ITEM_LIMIT, IS_DEMO,
  canCreateDemoUserItems, canRestoreDemoUserItem, countDemoUserItems, demoLock,
  demoQuotaState, dismissDemoTip, isSurfaceLocked, loadDismissedDemoTips,
  primaryCta, resetDemoTips, shouldSeedDemoWorkspace,
} from './demo';
import { createDemoSeedWorkspace } from './demoSeed';
import { buildDemoSamplePreviewHtml } from './demoSample';
import type { WorkspaceState } from './domain';

describe('web demo mode', () => {
  it('is off in the test build (flag stamped false)', () => {
    expect(IS_DEMO).toBe(false);
  });

  it('locks exactly the desktop-only and premium surfaces in demo mode', () => {
    const locked = DEMO_LOCKS.map(lock => lock.id).sort();
    expect(locked).toEqual(['browser', 'cloud', 'fabrix', 'files', 'lab', 'terminal']);
    for (const lock of DEMO_LOCKS) {
      expect(isSurfaceLocked(lock.id, true)).toBe(true);
      expect(isSurfaceLocked(lock.id, false)).toBe(false);
      expect(demoLock(lock.id)).toBe(lock);
    }
  });

  it('gives every lock an honest reason and a desktop description', () => {
    for (const lock of DEMO_LOCKS) {
      expect(lock.label.length).toBeGreaterThan(0);
      expect(lock.reason.length).toBeGreaterThan(40);
      expect(lock.desktop.length).toBeGreaterThan(40);
    }
  });

  it('points the primary CTA at the live Payhip pre-release listing', () => {
    expect(DEMO_CTA.storeUrl).toBe('https://payhip.com/b/fgtjd');
    const cta = primaryCta();
    expect(cta.via).toBe('store');
    expect(cta.href).toBe(DEMO_CTA.storeUrl);
    expect(cta.label).toContain('$29.99');
  });

  it('states the pre-release price framing Chris set Dec 21, 2026', () => {
    expect(DEMO_CTA.priceLabel).toContain('$29.99');
    expect(DEMO_CTA.priceLabel).toContain('$59.99');
    expect(DEMO_COPY.trialLine).toContain(`${DEMO_CTA.trialDays}-day free trial`);
    expect(DEMO_COPY.trialLine).not.toMatch(/\$/);
  });

  it('discloses the demo plainly and reassures existing users', () => {
    expect(DEMO_COPY.banner).toMatch(/limited web demo/i);
    expect(DEMO_COPY.banner).toMatch(/locked/i);
    expect(DEMO_COPY.banner).toMatch(/stays in this browser/i);
    expect(DEMO_COPY.existingUser).toMatch(/untouched/i);
    expect(DEMO_COPY.existingUser).toMatch(/never deletes/i);
  });

  it('pins the limit-wall email capture to the public planet.X MailerLite form', () => {
    expect(DEMO_EMAIL_CAPTURE.formAction).toBe(
      'https://assets.mailerlite.com/jsonp/2708915/forms/206781377384809891/subscribe',
    );
    expect(DEMO_EMAIL_CAPTURE.source).toBe('xfactoros-demo-wall');
  });

  it('keeps capture copy honest: optional, no saved-workspace claim, no version or address', () => {
    const copy = [
      DEMO_COPY.captureTitle,
      DEMO_COPY.captureBody,
      DEMO_COPY.captureNote,
      DEMO_COPY.captureLabel,
      DEMO_COPY.captureButton,
      DEMO_COPY.captureSuccess,
    ].join(' ');
    expect(DEMO_COPY.captureBody).toMatch(/optional/i);
    expect(DEMO_COPY.captureBody).toMatch(/keep exploring/i);
    expect(DEMO_COPY.captureNote).toMatch(/does not save/i);
    expect(DEMO_COPY.captureNote).toMatch(/stays in this browser/i);
    expect(DEMO_COPY.captureNote).toMatch(/export a backup from Tape/i);
    expect(DEMO_COPY.captureSuccess).toMatch(/check your inbox to confirm/i);
    expect(copy).not.toMatch(/\bv?\d+\.\d+(\.\d+)?\b/);
    expect(copy).not.toMatch(/[\w.+-]+@[\w-]+\.[\w.]+/);
  });

  it('cross-promotes only verified planet.X URLs (or an honest unlinked entry)', () => {
    expect(DEMO_CROSS_PROMO.length).toBeGreaterThanOrEqual(10);
    for (const product of DEMO_CROSS_PROMO) {
      expect(product.name.length).toBeGreaterThan(0);
      expect(product.blurb.length).toBeGreaterThan(10);
      if (product.url !== null) {
        const url = new URL(product.url);
        expect(url.protocol).toBe('https:');
        expect(url.hostname.endsWith('planet-x.co')).toBe(true);
      }
    }
    const names = DEMO_CROSS_PROMO.map(product => product.name);
    for (const expected of ['Client Console', 'DispatchLoop', 'FormForge', 'RelayDesk', 'StatusPost', 'CrateKeys', 'Ledgerloop', 'Card eXchange', 'designX', 'project.X', 'Dreamworld']) {
      expect(names).toContain(expected);
    }
  });
});

function emptyWorkspace(): WorkspaceState {
  const seed = createDemoSeedWorkspace(1_700_000_000_000);
  return {
    ...seed,
    incidents: [],
    piles: [],
    signals: [],
    assets: [],
    activity: [],
    savedLayouts: [],
    spatialBundles: [],
    positions: {},
    selectedIncidentId: undefined,
    demoWorkspace: undefined,
    demoSeedVersion: undefined,
  };
}

function userSignal(workspace: WorkspaceState, id: string, deletedAt?: number) {
  const base = workspace.signals[0];
  return { ...base, id, text: `User item ${id}`, demoSeed: undefined, deletedAt };
}

describe('seeded demo workspace guards', () => {
  it('seeds only a genuinely first demo load', () => {
    const fresh = emptyWorkspace();
    expect(shouldSeedDemoWorkspace({
      demo: true,
      workspace: fresh,
      hadWorkspace: false,
      hasRecovery: false,
    })).toBe(true);

    const existing = emptyWorkspace();
    existing.incidents = [createDemoSeedWorkspace(1).incidents[0]];
    expect(shouldSeedDemoWorkspace({
      demo: true,
      workspace: existing,
      hadWorkspace: false,
      hasRecovery: false,
    })).toBe(false);

    expect(shouldSeedDemoWorkspace({
      demo: true,
      workspace: fresh,
      hadWorkspace: true,
      hasRecovery: false,
    })).toBe(false);
    expect(shouldSeedDemoWorkspace({
      demo: true,
      workspace: fresh,
      hadWorkspace: false,
      hasRecovery: true,
    })).toBe(false);
    expect(shouldSeedDemoWorkspace({
      demo: false,
      workspace: fresh,
      hadWorkspace: false,
      hasRecovery: false,
    })).toBe(false);
  });

  it('counts only active user-created incidents, signals, piles, and vault assets toward the quota', () => {
    const workspace = createDemoSeedWorkspace(1_700_000_000_000);
    expect(countDemoUserItems(workspace)).toBe(0);
    expect(demoQuotaState(workspace)).toMatchObject({ used: 0, limit: DEMO_USER_ITEM_LIMIT, remaining: 3 });

    workspace.signals = [
      userSignal(workspace, 'user-1'),
      userSignal(workspace, 'user-2'),
      userSignal(workspace, 'user-3'),
      ...workspace.signals,
    ];
    expect(countDemoUserItems(workspace)).toBe(3);
    expect(canCreateDemoUserItems(workspace, 1)).toBe(false);

    workspace.signals[0] = { ...workspace.signals[0], deletedAt: Date.now() };
    expect(countDemoUserItems(workspace)).toBe(2);
    expect(canCreateDemoUserItems(workspace, 1)).toBe(true);

    workspace.signals[1] = { ...workspace.signals[1], done: true };
    expect(countDemoUserItems(workspace)).toBe(2);
  });

  it('blocks restoring a user item when the quota is already full', () => {
    const workspace = createDemoSeedWorkspace(1_700_000_000_000);
    workspace.signals = [
      userSignal(workspace, 'user-1'),
      userSignal(workspace, 'user-2'),
      userSignal(workspace, 'user-3'),
      userSignal(workspace, 'user-trashed', Date.now()),
      ...workspace.signals,
    ];
    expect(canRestoreDemoUserItem(workspace, 'signal', 'user-trashed')).toBe(false);
    workspace.signals[2] = { ...workspace.signals[2], deletedAt: Date.now() };
    expect(canRestoreDemoUserItem(workspace, 'signal', 'user-trashed')).toBe(true);
    expect(canRestoreDemoUserItem(workspace, 'signal', workspace.signals.find(signal => signal.demoSeed)?.id ?? '')).toBe(true);
  });

  it('persists per-tip dismissal and can reset all tips', () => {
    resetDemoTips();
    expect(loadDismissedDemoTips()).toEqual([]);
    expect(dismissDemoTip('floor')).toContain('floor');
    expect(loadDismissedDemoTips()).toContain('floor');
    expect(dismissDemoTip('floor')).toEqual(['floor']);
    expect(resetDemoTips()).toEqual([]);
    expect(loadDismissedDemoTips()).toEqual([]);
  });

  it('builds a self-contained sample preview with inlined CSS and JS', () => {
    const html = buildDemoSamplePreviewHtml();
    expect(html).toContain('<canvas id="garden"');
    expect(html).toContain('Signal Garden');
    expect(html).toContain('function makeBloom');
    expect(html).toContain('.garden-shell');
    expect(html).not.toContain('src="src/garden.js"');
    expect(html).not.toContain('href="styles.css"');
  });
});

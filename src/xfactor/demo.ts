import { isTauri } from '../lib/platform';
import type { WorkspaceState } from './domain';

/**
 * Web demo mode (Dec 21, 2026).
 *
 * The deployed web build of xFactor.OS is an honest, feature-limited
 * demo of the desktop product. Demo mode is a build-time flag
 * (`VITE_XFACTOR_DEMO=1`, see `.env.demo` / `npm run build:demo`):
 * Vite stamps `__XFACTOR_DEMO__` at build time, and the Tauri desktop
 * build can never be a demo regardless of the flag.
 *
 * Everything Chris may want to adjust — which rooms are locked, the
 * purchase links, the trial length, the cross-promo list — lives in
 * this one file. Gating is render-level only: demo mode never deletes,
 * migrates, or rewrites workspace data, and cloud sync is fully
 * disabled so a demo session can never touch a real cloud workspace.
 */

declare const __XFACTOR_DEMO__: boolean;

/** True only in the demo web build. The desktop app is never a demo. */
export const IS_DEMO: boolean = __XFACTOR_DEMO__ && !isTauri();

/** Version of the seeded demo workspace content. Bump when the seed changes materially. */
export const DEMO_SEED_VERSION = 1;

/** Stable id of the seeded sample-project Incident. */
export const DEMO_SAMPLE_INCIDENT_ID = 'demo-incident-signal-garden';

/**
 * How many items a visitor may add to the seeded demo workspace.
 *
 * A countable demo item is one active (not in Trash) user-created
 * Incident, Signal, Pile, or Vault Asset. Archived user items still
 * count; deleting an item to Trash frees its slot, and restoring it
 * is blocked while the quota is full. Seeded demo content, saved
 * layouts, spatial bundles, settings, and Tape activity do not count.
 * The quota applies only to the seeded demo workspace — a returning
 * user's pre-existing real workspace is never seeded or quota'd.
 */
export const DEMO_USER_ITEM_LIMIT = 3;

export interface DemoSeededEntity {
  demoSeed?: boolean;
  deletedAt?: number;
}

export function isDemoSeedEntity(entity: DemoSeededEntity | undefined): boolean {
  return entity?.demoSeed === true;
}

export function countDemoUserItems(workspace: WorkspaceState): number {
  const activeUserItems = (items: readonly DemoSeededEntity[]) => items.filter(item => !item.demoSeed && item.deletedAt === undefined).length;
  return activeUserItems(workspace.incidents)
    + activeUserItems(workspace.signals)
    + activeUserItems(workspace.piles)
    + activeUserItems(workspace.assets);
}

export interface DemoQuotaState {
  used: number;
  limit: number;
  remaining: number;
  atCap: boolean;
}

export function demoQuotaState(workspace: WorkspaceState): DemoQuotaState {
  const used = countDemoUserItems(workspace);
  return {
    used,
    limit: DEMO_USER_ITEM_LIMIT,
    remaining: Math.max(0, DEMO_USER_ITEM_LIMIT - used),
    atCap: used >= DEMO_USER_ITEM_LIMIT,
  };
}

export function canCreateDemoUserItems(workspace: WorkspaceState, count = 1): boolean {
  return count > 0 && demoQuotaState(workspace).remaining >= count;
}

/** Whether restoring a trashed entity would stay inside the demo quota. */
export function canRestoreDemoUserItem(
  workspace: WorkspaceState,
  kind: 'incident' | 'signal' | 'pile' | 'asset' | 'layout',
  id: string,
): boolean {
  if (kind === 'layout') return true;
  const collections = {
    incident: workspace.incidents,
    signal: workspace.signals,
    pile: workspace.piles,
    asset: workspace.assets,
  } as const;
  const entity = collections[kind].find(item => item.id === id);
  if (!entity || entity.demoSeed || entity.deletedAt === undefined) return true;
  return canCreateDemoUserItems(workspace, 1);
}

/**
 * Seed only a genuinely first demo load. A stored workspace (even an
 * empty one saved by the full build), a legacy migration, or a
 * quarantined/corrupt payload must never be replaced by demo content.
 */
export function shouldSeedDemoWorkspace(options: {
  demo: boolean;
  hadWorkspace: boolean;
  hasRecovery: boolean;
  workspace: WorkspaceState;
}): boolean {
  const { demo, hadWorkspace, hasRecovery, workspace } = options;
  if (!demo || hadWorkspace || hasRecovery || workspace.demoWorkspace) return false;
  return workspace.incidents.length === 0
    && workspace.piles.length === 0
    && workspace.signals.length === 0
    && workspace.assets.length === 0
    && workspace.activity.length === 0
    && workspace.savedLayouts.length === 0
    && workspace.spatialBundles.length === 0
    && workspace.tombstones.length === 0
    && Object.keys(workspace.positions).length === 0
    && workspace.selectedIncidentId === undefined;
}

/** Surfaces that can be locked in demo mode. `lab` is the Design Lab overlay; `cloud` is account + Supabase sync. */
export type DemoSurfaceId = 'terminal' | 'browser' | 'files' | 'fabrix' | 'lab' | 'cloud';

export interface DemoLock {
  id: DemoSurfaceId;
  /** Rail / heading label. */
  label: string;
  /** Plain-language reason this surface cannot run in the web demo. */
  reason: string;
  /** What the desktop build does instead — stated as fact, no hype. */
  desktop: string;
}

/**
 * The demo lock list. Edit this array to change what the demo locks;
 * every gate in the UI reads from here.
 *
 * Locked = desktop-only capability (real processes, real files, native
 * browser, cross-app bridge) or a premium surface held for the desktop
 * build (Design Lab). The workspace core — Floor, Signal, Piles,
 * Vault, Tape, Trash, Settings — stays usable so visitors feel the
 * product instead of a brochure.
 */
export const DEMO_LOCKS: readonly DemoLock[] = [
  {
    id: 'terminal',
    label: 'BUILD // WORKBENCH + TERMINAL',
    reason: 'The Workbench runs real code, shells, and project tooling. A browser tab cannot run your machine’s processes, and this demo does not pretend otherwise.',
    desktop: 'In the desktop app, the Workbench opens your real project folder: editor, terminal, preview, Git, search, and problems in one place.',
  },
  {
    id: 'browser',
    label: 'BROWSER',
    reason: 'The xFactor.OS browser is a native desktop surface. Web pages routinely refuse to be framed inside another site, so an in-tab copy would be a broken imitation.',
    desktop: 'In the desktop app, the Browser opens real pages, keeps bookmarks, and captures material straight into the Vault.',
  },
  {
    id: 'files',
    label: 'FILES',
    reason: 'Files browses folders you approve on your own machine. A web page has no access to your filesystem, by design.',
    desktop: 'In the desktop app, Files scans an approved project folder and previews its contents without leaving xFactor.OS.',
  },
  {
    id: 'fabrix',
    label: 'fabriX SUITE',
    reason: 'The fabriX bridge talks to other planet.X desktop apps through a local hub on your machine. There is no local hub behind a web page.',
    desktop: 'In the desktop app, xFactor.OS registers with fabriX Hub and hands project context to the rest of the suite.',
  },
  {
    id: 'lab',
    label: 'DESIGN LAB',
    reason: 'Design Lab is the full creative suite — draw, vector, wireframe, presentation, moodboard, animation, icon, and diagram tools. It is part of the desktop build, so the demo locks it rather than shipping a cut-down copy.',
    desktop: 'In the desktop app, Design Lab work autosaves as drafts and can attach to the Incident that inspired it.',
  },
  {
    id: 'cloud',
    label: 'ACCOUNT + CLOUD SYNC',
    reason: 'Demo data stays in this browser. Sign-in and cloud sync are off in the demo so a demo session can never read or overwrite a real workspace.',
    desktop: 'In the desktop app, optional cloud sync mirrors workspace metadata across your devices. Local work stays authoritative.',
  },
];

const LOCK_BY_ID = new Map<DemoSurfaceId, DemoLock>(DEMO_LOCKS.map(lock => [lock.id, lock]));

export function demoLock(id: DemoSurfaceId): DemoLock | undefined {
  return LOCK_BY_ID.get(id);
}

/** Whether a surface is locked in the current build. Pure over the config so tests can pin the list. */
export function isSurfaceLocked(id: DemoSurfaceId, demo: boolean = IS_DEMO): boolean {
  return demo && LOCK_BY_ID.has(id);
}

/**
 * Purchase configuration — the single place to update when the
 * Microsoft Store listing goes live or Chris sets a price.
 */
export const DEMO_CTA = {
  /** Pre-release purchase URL (Payhip, live Dec 21, 2026). Microsoft Store listing later; planet.X handles purchases itself. */
  storeUrl: 'https://payhip.com/b/fgtjd' as string | null,
  /** Direct desktop download (Windows pre-release build, Drive). */
  downloadUrl: 'https://drive.google.com/file/d/1Wq6bJqvJCTlEmt2PDZdkmgLT8hDOzOI-/view?usp=drivesdk',
  /** Free-trial length on the desktop build, in days. */
  trialDays: 7,
  /** Price copy (Chris, Dec 21, 2026): pre-release $29.99, production release $59.99, lifetime updates. */
  priceLabel: 'Pre-release $29.99 with lifetime updates — $59.99 at production release.' as string | null,
} as const;

export interface DemoCtaTarget {
  href: string;
  label: string;
  via: 'store' | 'download';
}

/** Primary purchase CTA: the Store listing once it exists, the direct download until then. */
export function primaryCta(): DemoCtaTarget {
  if (DEMO_CTA.storeUrl) return { href: DEMO_CTA.storeUrl, label: 'GET THE PRE-RELEASE — $29.99', via: 'store' };
  return { href: DEMO_CTA.downloadUrl, label: 'DOWNLOAD THE DESKTOP APP', via: 'download' };
}

/**
 * Limit-wall email capture (Dec 21, 2026).
 *
 * Posts to the same public MailerLite form planet-x.co uses — no API
 * key, subscribers join the existing planet.X list and welcome
 * automation. The hidden `fields[source]` value is stored only once a
 * text field named `source` exists in MailerLite; until then
 * MailerLite drops the unknown key and the signup still lands.
 * Capture is optional and never gates the demo: signing up does not
 * save the demo workspace, which stays in the visitor's browser.
 */
export const DEMO_EMAIL_CAPTURE = {
  formAction: 'https://assets.mailerlite.com/jsonp/2708915/forms/206781377384809891/subscribe',
  source: 'xfactoros-demo-wall',
} as const;

export interface CrossPromo {
  name: string;
  blurb: string;
  /** Verified live URL, or null when the product has no public page yet (rendered unlinked, never a guessed link). */
  url: string | null;
  tag: string;
}

/**
 * Other planet.X software, cross-promoted from the demo. URLs verified
 * against the live sites on Dec 21, 2026 (software.planet-x.co hub,
 * planet-x.co store/App Lab pages, dreamworld.planet-x.co).
 */
export const DEMO_CROSS_PROMO: readonly CrossPromo[] = [
  { name: 'Client Console', blurb: 'Client projects from proposal to approval and milestone.', url: 'https://console.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'DispatchLoop', blurb: 'Field jobs, technician schedules, and job progress.', url: 'https://dispatchloop.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'Ledgerloop', blurb: 'Outstanding invoices and payment follow-up, without a full accounting suite.', url: 'https://ledgerloop.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'FormForge', blurb: 'Conditional forms with rule-based routing. Free plan available.', url: 'https://formforge.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'CrateKeys', blurb: 'Software license keys, activation seats, and revocations. Free plan available.', url: 'https://cratekeys.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'RelayDesk', blurb: 'Shared support queue with SLA clocks and a customer portal. Free plan available.', url: 'https://relaydesk.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'StatusPost', blurb: 'Endpoint monitoring and public status pages. Free Hobby plan available.', url: 'https://statuspost.planet-x.co', tag: 'BUSINESS SOFTWARE' },
  { name: 'Card eXchange', blurb: 'Digital business card and identity-exchange studio with shareable card links.', url: 'https://www.planet-x.co/store/software/card-exchange', tag: 'STORE' },
  { name: 'project.X', blurb: 'Windows command center for projects, repositories, deployments, and next actions.', url: 'https://www.planet-x.co/store/software/project-x', tag: 'STORE' },
  { name: 'designX', blurb: 'Desktop design studio with Easy and Expert modes. In development — no public page yet.', url: null, tag: 'IN DEVELOPMENT' },
  { name: 'Dreamworld', blurb: 'A planet.X world to explore in the browser.', url: 'https://dreamworld.planet-x.co', tag: 'WORLD' },
];

export type DemoTipId = 'welcome' | 'floor' | 'signal' | 'piles' | 'vault' | 'tape' | 'settings' | 'sample';

export interface DemoTip {
  id: DemoTipId;
  title: string;
  body: string;
  desktop: string;
}

/** Guided demo tips: what the page does, what is limited here, and what desktop adds. */
export const DEMO_TIPS: readonly DemoTip[] = [
  {
    id: 'welcome',
    title: 'WELCOME TO THE WEB DEMO',
    body: 'This is a seeded demo workspace, not your real work. Items marked DEMO are sample content. You can add up to 3 items of your own; seeded content can be explored and reset, but not edited or deleted.',
    desktop: 'The desktop app removes the demo quota and unlocks the Workbench, Browser, Files, Design Lab, fabriX, and optional cloud sync.',
  },
  {
    id: 'floor',
    title: 'THE FLOOR',
    body: 'Incidents are the projects, problems, and obsessions you are actively carrying. Drag the demo cards, open one to read its Blackbox, then try adding one of your own within the 3-item demo quota.',
    desktop: 'On desktop, an Incident can own a real project folder, terminal, preview, Git state, and Design Lab drafts.',
  },
  {
    id: 'signal',
    title: 'SIGNAL',
    body: 'Signal is the capture layer: sparks, tasks, notes, and links before they become organized work. Seeded tasks can be checked off as play state; your own captures count toward the demo quota.',
    desktop: 'The desktop app keeps the same capture flow and adds browser capture, richer project context, and optional sync across devices.',
  },
  {
    id: 'piles',
    title: 'PILES',
    body: 'Piles are overlapping collections. An Incident can sit in more than one Pile without being copied or moved out of its own context. Demo Piles are labeled and reset with the workspace.',
    desktop: 'Desktop Piles work the same way, with the full workspace behind them instead of the demo quota.',
  },
  {
    id: 'vault',
    title: 'VAULT',
    body: 'The Vault holds references and files attached to work. In this demo, seeded references are labeled DEMO, imported files count toward your 3-item quota, and everything stays in this browser.',
    desktop: 'The desktop app can browse approved local folders, capture from its Browser, and keep Vault material with real project files.',
  },
  {
    id: 'tape',
    title: 'TAPE',
    body: 'Tape is the append-only memory of the workspace. Seeded entries show how activity reads; your demo actions add their own entries. Backup export stays available.',
    desktop: 'The desktop app carries the same history into the full workspace, with restore points and optional cloud mirroring.',
  },
  {
    id: 'settings',
    title: 'SETTINGS',
    body: 'Settings here are local demo preferences. Account sign-in and cloud sync are off so this demo can never read or overwrite a real workspace.',
    desktop: 'The desktop app adds account-backed sync, restore points across devices, and the full local settings surface.',
  },
  {
    id: 'sample',
    title: 'SAMPLE PROJECT',
    body: 'Signal Garden is a real, self-contained sample project. Click through its files, then run the in-browser preview. The preview executes only this sample in a sandbox; it is not a terminal or a general code runner.',
    desktop: 'In the desktop Workbench, real projects open with editor, terminal, preview, Git, search, and problems against your actual files.',
  },
];

const TIP_BY_ID = new Map<DemoTipId, DemoTip>(DEMO_TIPS.map(tip => [tip.id, tip]));

export function demoTip(id: DemoTipId): DemoTip {
  return TIP_BY_ID.get(id) ?? DEMO_TIPS[0];
}

export function demoTipForView(view: string): DemoTip {
  if (view === 'deck') return demoTip('floor');
  if (view === 'signal' || view === 'piles' || view === 'vault' || view === 'tape' || view === 'settings' || view === 'sample') return demoTip(view);
  return demoTip('welcome');
}

export const DEMO_TIP_STORAGE_KEY = 'xfactor-os-demo-tips-v1';

type TipStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function tipStorage(storage?: TipStorage): TipStorage | null {
  if (storage) return storage;
  try { return localStorage; } catch { return null; }
}

export function loadDismissedDemoTips(storage?: TipStorage): DemoTipId[] {
  const store = tipStorage(storage);
  if (!store) return [];
  try {
    const parsed = JSON.parse(store.getItem(DEMO_TIP_STORAGE_KEY) ?? '[]') as unknown;
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((id): id is DemoTipId => typeof id === 'string' && TIP_BY_ID.has(id as DemoTipId));
  } catch {
    return [];
  }
}

export function dismissDemoTip(id: DemoTipId, storage?: TipStorage): DemoTipId[] {
  const next = [...new Set([...loadDismissedDemoTips(storage), id])];
  const store = tipStorage(storage);
  try { store?.setItem(DEMO_TIP_STORAGE_KEY, JSON.stringify(next)); } catch { /* tips remain session-only if storage is unavailable */ }
  return next;
}

export function resetDemoTips(storage?: TipStorage): DemoTipId[] {
  const store = tipStorage(storage);
  try { store?.removeItem(DEMO_TIP_STORAGE_KEY); } catch { /* no-op */ }
  return [];
}

/** Demo disclosure copy — one place, plain language, no hype. */
export const DEMO_COPY = {
  bannerTag: 'WEB DEMO',
  banner:
    'This is a limited web demo of xFactor.OS. Desktop-only features are locked, and demo data stays in this browser.',
  existingUser:
    'Already use xFactor.OS here? Your workspace is untouched — this demo reads the same local data and never deletes it. Export a backup anytime from Tape.',
  trialLine: `The desktop build includes a ${DEMO_CTA.trialDays}-day free trial.`,
  lockedKicker: 'DESKTOP FEATURE // LOCKED IN DEMO',
  promoTitle: 'MORE FROM planet.X',
  promoNote: 'Other software from the same studio. Each tool stands on its own — no bundle, no forced login.',
  seededWorkspace: 'DEMO WORKSPACE — SEEDED SAMPLE DATA',
  seededNote: 'Items marked DEMO are sample content. Their text and existence are reset-only; reversible play state (dragging, collapsing, checking tasks) resets with the demo.',
  quotaLabel: (used: number, limit: number) => `${used} OF ${limit} DEMO ITEMS USED`,
  quotaFullTitle: 'DEMO ITEM LIMIT REACHED',
  quotaFullBody: 'The web demo lets you add 3 items of your own. Delete one of your demo items to make room, reset the demo, or get the desktop app for the full workspace.',
  seededLocked: 'Seeded demo content is reset-only. Reset the demo to restore it, or add your own item within the demo quota.',
  captureTitle: 'NOT READY TO BUY?',
  captureBody: 'Get pre-release updates by email — what ships, what changes, and when the production release lands. Optional; you can keep exploring either way.',
  captureNote: 'Signing up does not save this demo workspace. Demo data stays in this browser — export a backup from Tape if you want to keep it.',
  captureLabel: 'Email address',
  captureButton: 'EMAIL ME UPDATES',
  captureSuccess: 'Sent — check your inbox to confirm.',
  sampleHonesty: 'In-browser preview of this sample only. Real project runs — terminal, builds, and processes — are desktop capabilities.',
} as const;

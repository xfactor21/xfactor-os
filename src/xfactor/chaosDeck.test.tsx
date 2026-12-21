// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { resetTestStorage } from '../test/setup';

// Plasma surfaces need WebGL; in tests they render as plain wrappers.
vi.mock('@cruxgarden/plasma-ui', async () => {
  const React = await import('react');
  return {
    Plasma: ({ children, as: As = 'div', className, ...rest }: Record<string, unknown> & { children?: React.ReactNode }) =>
      React.createElement(As as string, { className: className as string, ...rest }, children as React.ReactNode),
    PlasmaProvider: ({ children }: { children?: React.ReactNode }) => <>{children}</>,
  };
});

vi.mock('../stores/authStore', () => ({
  useAuthStore: (selector: (s: Record<string, unknown>) => unknown) => selector({
    user: null,
    status: 'signed-out',
    init: () => undefined,
    signInWithPassword: async () => ({ error: null }),
    signUpWithPassword: async () => ({ error: null, needsConfirmation: false }),
    sendMagicLink: async () => ({ error: null }),
    signOut: async () => undefined,
  }),
}));

import ChaosDeck from './ChaosDeck';
import { APP_VERSION } from './buildInfo';
import { markWhatsNewSeen } from './whatsNew';

function stubMatchMedia() {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => undefined,
      removeEventListener: () => undefined,
      addListener: () => undefined,
      removeListener: () => undefined,
      dispatchEvent: () => false,
      onchange: null,
    }),
  });
}

beforeEach(() => {
  resetTestStorage();
  sessionStorage.clear();
  stubMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  // Keep the first-run tutorial out of these tests.
  localStorage.setItem('xfactor-os-tutorial-v1', 'complete');
  // Seeded-workspace tests are upgrades; mark What's New seen so its
  // dialog does not trap focus over the surface under test.
  markWhatsNewSeen(APP_VERSION);
});

afterEach(() => cleanup());

describe('ChaosDeck Phase 3 integration', () => {
  it('topbar shows computed coverage, not a fake percentage', async () => {
    render(<ChaosDeck />);
    expect(await screen.findByText(/COVERED/)).toBeTruthy();
    expect(screen.queryByText(/SIGNAL \d+%/)).toBeNull();
  });

  it('Ctrl+K opens a modal palette; arrows move the active option; Escape returns focus', async () => {
    render(<ChaosDeck />);
    const commandButton = await screen.findByRole('button', { name: /COMMAND/ });
    commandButton.focus();

    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const dialog = await screen.findByRole('dialog', { name: 'Command Deck' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const input = screen.getByRole('combobox', { name: /Command Deck/ });
    await vi.waitFor(() => expect(document.activeElement).toBe(input));
    const firstActive = input.getAttribute('aria-activedescendant');
    expect(firstActive).toBeTruthy();

    fireEvent.keyDown(input, { key: 'ArrowDown' });
    const secondActive = input.getAttribute('aria-activedescendant');
    expect(secondActive).not.toBe(firstActive);
    const activeOption = document.getElementById(secondActive!);
    expect(activeOption?.getAttribute('aria-selected')).toBe('true');
    expect(activeOption?.getAttribute('role')).toBe('option');

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Command Deck' })).toBeNull();
    expect(document.activeElement).toBe(commandButton);
  });

  it('Ctrl+J does not fire while typing in the palette input', async () => {
    render(<ChaosDeck />);
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: /Command Deck/ });
    // Ctrl+J inside the input must not jump rooms (palette stays open,
    // Floor heading remains).
    fireEvent.keyDown(input, { key: 'j', ctrlKey: true });
    expect(screen.getByRole('dialog', { name: 'Command Deck' })).toBeTruthy();
    expect(screen.getByText('EVERYTHING, EVERYWHERE.')).toBeTruthy();
  });

  it('Ctrl+K toggles the palette from inside an input', async () => {
    render(<ChaosDeck />);
    const hotwire = await screen.findByPlaceholderText(/THROW A THOUGHT/);
    hotwire.focus();
    fireEvent.keyDown(hotwire, { key: 'k', ctrlKey: true });
    expect(await screen.findByRole('dialog', { name: 'Command Deck' })).toBeTruthy();
  });

  it('incident cards are keyboard-operable buttons; Enter opens the dossier', async () => {
    render(<ChaosDeck />);
    fireEvent.click(await screen.findByText(/THROW IN YOUR FIRST INCIDENT/));
    const card = await screen.findByRole('button', { name: /open incident dossier/ });
    expect(card.getAttribute('tabindex')).toBe('0');
    card.focus();
    fireEvent.keyDown(card, { key: 'Enter' });
    expect(await screen.findByText(/BLACKBOX \/\/ CURRENT INCIDENT/)).toBeTruthy();
  });

  it('Escape closes the topmost layer only (help above palette state)', async () => {
    render(<ChaosDeck />);
    fireEvent.click(await screen.findByRole('button', { name: 'Open command help' }));
    expect(await screen.findByRole('dialog', { name: 'Command Deck help' })).toBeTruthy();
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Command Deck help' })).toBeNull();
    // The shell is still on the Floor — Escape did not nuke anything else.
    expect(screen.getByText('EVERYTHING, EVERYWHERE.')).toBeTruthy();
  });

  it('all saved layouts are reachable and renameable (P2)', async () => {
    const layouts = Array.from({ length: 12 }, (_, i) => ({
      id: `layout-${i}`, name: `DAMAGE ${i + 1}`, positions: {}, createdAt: Date.now() - i * 1000,
    }));
    localStorage.setItem('xfactor-os-workspace-v2', JSON.stringify({
      schemaVersion: 2, updatedAt: Date.now(),
      incidents: [{ id: 'i1', name: 'MONSTER X', kind: 'TEST', tagline: '', description: '', nextMove: '', heat: 50, open: 0, done: 0, status: 'LIVE', priority: 'MEDIUM', tags: [], pileIds: [], relatedIncidentIds: [], archived: false, createdAt: Date.now(), updatedAt: Date.now() }],
      piles: [], signals: [], assets: [], activity: [], positions: { i1: { x: 20, y: 20, rotation: 0 } },
      savedLayouts: layouts, spatialBundles: [], tombstones: [], selectedIncidentId: 'i1',
    }));
    render(<ChaosDeck />);
    fireEvent.click(await screen.findByText(/ALL LAYOUTS/));
    const dialog = await screen.findByRole('dialog', { name: 'All saved layouts' });
    expect(dialog.querySelectorAll('.xf-layout-row').length).toBe(12);
    const rename = screen.getByLabelText('Rename layout DAMAGE 12');
    fireEvent.change(rename, { target: { value: 'FINAL DAMAGE' } });
    fireEvent.blur(rename);
    expect(await screen.findByLabelText('Rename layout FINAL DAMAGE')).toBeTruthy();
  });

  it('an incident ranked past 12 is relatable via search (P3)', async () => {
    const incidents = Array.from({ length: 15 }, (_, i) => ({
      id: `inc-${i}`, name: `INCIDENT ${i}`, kind: 'TEST', tagline: '', description: '', nextMove: '', heat: 50, open: 0, done: 0,
      status: 'LIVE', priority: 'MEDIUM', tags: [], pileIds: [], relatedIncidentIds: [], archived: false,
      createdAt: Date.now(), updatedAt: Date.now(),
    }));
    localStorage.setItem('xfactor-os-workspace-v2', JSON.stringify({
      schemaVersion: 2, updatedAt: Date.now(), incidents,
      piles: [], signals: [], assets: [], activity: [],
      positions: Object.fromEntries(incidents.map(i => [i.id, { x: 10, y: 10, rotation: 0 }])),
      savedLayouts: [], spatialBundles: [], tombstones: [], selectedIncidentId: 'inc-0',
    }));
    render(<ChaosDeck />);
    const search = await screen.findByLabelText('Search incidents to relate');
    fireEvent.change(search, { target: { value: 'INCIDENT 14' } });
    const relate = await vi.waitFor(() => {
      const button = [...document.querySelectorAll<HTMLButtonElement>('.blackbox-relations button[aria-pressed]')]
        .find(b => b.textContent?.includes('INCIDENT 14'));
      if (!button) throw new Error('relation button not found');
      return button;
    });
    fireEvent.click(relate);
    await vi.waitFor(() => expect(relate.getAttribute('aria-pressed')).toBe('true'));
  });

  it('account panel is a modal dialog with focus return', async () => {
    render(<ChaosDeck />);
    const accountButton = await screen.findByRole('button', { name: /LOCAL/ });
    accountButton.focus();
    fireEvent.click(accountButton);
    const dialog = await screen.findByRole('dialog', { name: 'Account and cloud sync' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    fireEvent.keyDown(window, { key: 'Escape' });
    expect(screen.queryByRole('dialog', { name: 'Account and cloud sync' })).toBeNull();
    expect(document.activeElement).toBe(accountButton);
  });
});

describe('ChaosDeck Phase 4 integration', () => {
  function seedTwoIncidents() {
    const now = Date.now();
    const incident = (id: string, name: string) => ({
      id, name, kind: 'TEST', tagline: '', description: '', nextMove: '', heat: 50, open: 0, done: 0,
      status: 'LIVE', priority: 'MEDIUM', tags: [], pileIds: [], relatedIncidentIds: [], archived: false,
      createdAt: now, updatedAt: now,
    });
    localStorage.setItem('xfactor-os-workspace-v2', JSON.stringify({
      schemaVersion: 2, updatedAt: now,
      incidents: [incident('inc-a', 'ALPHA ONE'), incident('inc-b', 'BETA TWO')],
      piles: [], signals: [], assets: [], activity: [],
      positions: { 'inc-a': { x: 5, y: 10, rotation: 0 }, 'inc-b': { x: 55, y: 12, rotation: 0 } },
      savedLayouts: [], spatialBundles: [], tombstones: [], selectedIncidentId: 'inc-a',
    }));
  }

  it('full keyboard loop: arrows focus, Space selects two, P piles them, 1 returns to Floor', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    const cardA = await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    cardA.focus();
    expect(document.activeElement).toBe(cardA);

    // ArrowRight moves focus spatially to BETA TWO.
    fireEvent.keyDown(cardA, { key: 'ArrowRight' });
    const cardB = screen.getByRole('button', { name: /BETA TWO — open incident dossier/ });
    await vi.waitFor(() => expect(document.activeElement).toBe(cardB));
    expect(cardB.className).toContain('kb-focused');

    // Space adds BETA to the selection (ALPHA starts selected).
    fireEvent.keyDown(cardB, { key: ' ' });
    expect(cardA.className).toContain('selected');
    expect(cardB.className).toContain('selected');
    // Space again toggles BETA back off; once more re-adds it.
    fireEvent.keyDown(cardB, { key: ' ' });
    expect(cardB.className).not.toContain('selected');
    fireEvent.keyDown(cardB, { key: ' ' });
    expect(cardB.className).toContain('selected');

    // P piles the selection; number key 1 returns to the Floor.
    fireEvent.keyDown(window, { key: 'p' });
    expect(await screen.findByText('ORGANIZED DISORGANIZATION.')).toBeTruthy();
    expect(screen.getByText('2 INCIDENTS')).toBeTruthy();
    fireEvent.keyDown(window, { key: '1' });
    expect(await screen.findByText('EVERYTHING, EVERYWHERE.')).toBeTruthy();

    // Enter opens the dossier.
    const cardAgain = screen.getByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    cardAgain.focus();
    fireEvent.keyDown(cardAgain, { key: 'Enter' });
    expect(await screen.findByText(/BLACKBOX \/\/ CURRENT INCIDENT/)).toBeTruthy();

    // Add a task from the Blackbox, then return to the Floor with 1.
    const loopInput = screen.getByPlaceholderText('ADD AN OPEN LOOP...');
    fireEvent.change(loopInput, { target: { value: 'keyboard loop task' } });
    fireEvent.keyDown(loopInput, { key: 'Enter' });
    expect((await screen.findAllByText(/keyboard loop task/)).length).toBeGreaterThan(0);
    (document.activeElement as HTMLElement)?.blur();
    fireEvent.keyDown(window, { key: '2' });
    expect(await screen.findByText('ORGANIZED DISORGANIZATION.')).toBeTruthy();
    fireEvent.keyDown(window, { key: '1' });
    expect(await screen.findByText('EVERYTHING, EVERYWHERE.')).toBeTruthy();
  });

  it('Alt+arrows nudge the focused card and persist the position', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    const cardA = await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    cardA.focus();
    fireEvent.keyDown(cardA, { key: 'ArrowRight', altKey: true });
    await vi.waitFor(() => {
      const raw = JSON.parse(localStorage.getItem('xfactor-os-workspace-v2')!);
      expect(raw.positions['inc-a'].x).toBe(6);
    });
    fireEvent.keyDown(cardA, { key: 'ArrowDown', altKey: true, shiftKey: true });
    await vi.waitFor(() => {
      const raw = JSON.parse(localStorage.getItem('xfactor-os-workspace-v2')!);
      expect(raw.positions['inc-a'].y).toBe(15);
    });
  });

  it('Ctrl+Z restores a delete beyond the toast, but never inside a text field', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.click(screen.getByRole('button', { name: 'Delete incident' }));
    fireEvent.click(await screen.findByRole('button', { name: 'MOVE TO TRASH' }));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeNull());

    // Inside Hotwire, Ctrl+Z is native text undo — the delete stands.
    const hotwire = screen.getByPlaceholderText(/THROW A THOUGHT/);
    hotwire.focus();
    fireEvent.keyDown(hotwire, { key: 'z', ctrlKey: true });
    expect(screen.queryByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeNull();

    // Outside editable fields, Ctrl+Z restores from Trash.
    (document.activeElement as HTMLElement)?.blur();
    fireEvent.keyDown(window, { key: 'z', ctrlKey: true });
    expect(await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeTruthy();
  });

  it('Trash view restores with days remaining; Delete forever is final', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.click(screen.getByRole('button', { name: 'Delete incident' }));
    fireEvent.click(await screen.findByRole('button', { name: 'MOVE TO TRASH' }));
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeNull());

    fireEvent.click(screen.getByRole('button', { name: /TRASH/ }));
    expect(await screen.findByText('DELETED, NOT GONE — YET.')).toBeTruthy();
    expect(screen.getByText(/30 DAYS LEFT/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /RESTORE/ }));
    fireEvent.keyDown(window, { key: '1' });
    expect(await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeTruthy();
  });

  it('windowed mode: Blackbox window minimizes to a chip and restores', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.click(screen.getByRole('button', { name: /WINDOWS/ }));
    const win = await screen.findByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ });
    expect(win).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Minimize BLACKBOX/ }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ })).toBeNull());
    fireEvent.click(screen.getByRole('button', { name: /BLACKBOX \/\/ ALPHA ONE/ }));
    expect(await screen.findByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /Close BLACKBOX/ }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ })).toBeNull());
    // Session persistence: the enabled flag + windows survive a reload.
    const session = JSON.parse(sessionStorage.getItem('xfactor-windows-session-v1')!);
    expect(session.enabled).toBe(true);
  });

  it('windowed mode off returns to single-window with no workspace loss', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.click(screen.getByRole('button', { name: /WINDOWS/ }));
    expect(await screen.findByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /WINDOWED/ }));
    await vi.waitFor(() => expect(screen.queryByRole('dialog', { name: /BLACKBOX \/\/ ALPHA ONE/ })).toBeNull());
    expect(screen.getByRole('button', { name: /ALPHA ONE — open incident dossier/ })).toBeTruthy();
    expect(screen.getByRole('button', { name: /BETA TWO — open incident dossier/ })).toBeTruthy();
  });

  it('theme wallpaper renders on the Floor from a Vault image', async () => {
    const { putAssetBlob } = await import('./assetStore');
    // jsdom's Blob does not survive fake-indexeddb's structured clone; Node's does.
    const { Blob: NodeBlob } = await import('node:buffer');
    await putAssetBlob('file-wall-1', new NodeBlob(['img'], { type: 'image/png' }) as unknown as Blob);
    const now = Date.now();
    localStorage.setItem('xfactor-os-workspace-v2', JSON.stringify({
      schemaVersion: 2, updatedAt: now,
      incidents: [{ id: 'inc-a', name: 'ALPHA ONE', kind: 'TEST', tagline: '', description: '', nextMove: '', heat: 50, open: 0, done: 0, status: 'LIVE', priority: 'MEDIUM', tags: [], pileIds: [], relatedIncidentIds: [], archived: false, createdAt: now, updatedAt: now }],
      piles: [], signals: [],
      assets: [{ id: 'asset-wall', name: 'wall.png', kind: 'image', source: 'file', blobKey: 'file-wall-1', mime: 'image/png', size: 3, tags: [], favorite: false, archived: false, createdAt: now, updatedAt: now }],
      activity: [], positions: { 'inc-a': { x: 5, y: 10, rotation: 0 } },
      savedLayouts: [], spatialBundles: [], tombstones: [], selectedIncidentId: 'inc-a',
    }));
    localStorage.setItem('xfactor-m6-settings-v1', JSON.stringify({
      uiScale: 1.14, iconScale: 1.12, spatialFx: 'balanced', reduceMotion: false, commandFab: true,
      confirmDeletes: true, browserCaptureDepth: 1, browserMaxPages: 12, workbenchView: 'cockpit',
      accent: 'cyan', customAccent: '#ff007f', wallpaperAssetId: 'asset-wall', wallpaperDim: 0.85, wallpaperBlur: 6, density: 'compact',
    }));
    URL.createObjectURL = vi.fn(() => 'blob:wallpaper');
    URL.revokeObjectURL = vi.fn();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    await vi.waitFor(() => expect(document.querySelector('.xf-wallpaper img')).toBeTruthy());
    expect(document.documentElement.dataset.xfDensity).toBe('compact');
    expect(document.documentElement.style.getPropertyValue('--xf-accent')).toBe('#00c2d8');
  });

  it('Command Deck: task … due friday lands on the focused incident with a due chip', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: /Command Deck/ });
    fireEvent.change(input, { target: { value: 'task call supplier due friday' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    // Signal room renders task text in an editable field; the due chip rides beside it.
    expect(await screen.findByDisplayValue('call supplier')).toBeTruthy();
    expect(document.querySelector('.xf-due-chip')?.textContent).toMatch(/DUE (TODAY|TOMORROW|FRIDAY|MONDAY|TUESDAY|WEDNESDAY|THURSDAY|SATURDAY|SUNDAY)/);
    // And it landed on the focused incident (ALPHA ONE owns it in storage).
    const raw = JSON.parse(localStorage.getItem('xfactor-os-workspace-v2')!);
    const task = raw.signals.find((s: { text: string }) => s.text === 'call supplier');
    expect(task?.incidentId).toBe('inc-a');
    expect(typeof task?.dueAt).toBe('number');
  });

  it('Command Deck: malformed pile explains itself and stays open', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: /Command Deck/ });
    fireEvent.change(input, { target: { value: 'pile ALPHA ONE' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByRole('alert')).toBeTruthy();
    expect(screen.getByRole('dialog', { name: 'Command Deck' })).toBeTruthy();
  });

  it('Command Deck: pile A with B piles fuzzily; recents remember it', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    const input = await screen.findByRole('combobox', { name: /Command Deck/ });
    fireEvent.change(input, { target: { value: 'pile alpha with beta' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    expect(await screen.findByText('ORGANIZED DISORGANIZATION.')).toBeTruthy();
    expect(screen.getByText('2 INCIDENTS')).toBeTruthy();
    // Recents: reopening the palette shows the pile command recently used.
    fireEvent.keyDown(window, { key: 'k', ctrlKey: true });
    await screen.findByRole('combobox', { name: /Command Deck/ });
    expect(screen.getByText('RECENT')).toBeTruthy();
  });

  it('number keys switch rooms and stay silent while typing', async () => {
    seedTwoIncidents();
    render(<ChaosDeck />);
    await screen.findByRole('button', { name: /ALPHA ONE — open incident dossier/ });
    fireEvent.keyDown(window, { key: '4' });
    expect(await screen.findByText('BURY IT WITH COORDINATES.')).toBeTruthy();
    const vaultSearch = screen.getByPlaceholderText(/SEARCH THE VAULT/);
    vaultSearch.focus();
    fireEvent.keyDown(vaultSearch, { key: '1' });
    expect(screen.getByText('BURY IT WITH COORDINATES.')).toBeTruthy();
  });
});


describe("What's New dialog (Phase 5)", () => {
  it('shows once to an upgrading user and dismisses permanently', async () => {
    const { freshWorkspace, saveWorkspace } = await import('./store');
    saveWorkspace(freshWorkspace());
    localStorage.removeItem('xfactor-os-whats-new-seen');
    const first = render(<ChaosDeck />);
    const dialog = await screen.findByRole('dialog', { name: /What's new/i });
    expect(dialog.textContent).toContain('Backups now include your files');
    fireEvent.click(screen.getByText('GOT IT'));
    expect(screen.queryByRole('dialog', { name: /What's new/i })).toBeNull();
    first.unmount();
    render(<ChaosDeck />);
    expect(screen.queryByRole('dialog', { name: /What's new/i })).toBeNull();
  });

  it('never shows on a fresh install', async () => {
    render(<ChaosDeck />);
    await screen.findByText(/CONTROLLED CHAOS SYSTEM/);
    expect(screen.queryByRole('dialog', { name: /What's new/i })).toBeNull();
  });
});

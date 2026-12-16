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
  stubMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  // Keep the first-run tutorial out of these tests.
  localStorage.setItem('xfactor-os-tutorial-v1', 'complete');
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

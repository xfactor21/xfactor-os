// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';
import { useState } from 'react';
import { Dialog } from './dialogs';
import TutorialOverlay from './TutorialOverlay';
import CardContextMenu from './CardContextMenu';
import { RollingNumber, ToastStack } from './motion';
import HelpOverlay from './HelpOverlay';
import { resetTestStorage } from '../test/setup';

function stubMatchMedia(reduced: boolean) {
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    value: (query: string) => ({
      matches: reduced && query.includes('prefers-reduced-motion'),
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
  stubMatchMedia(false);
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => cleanup());

describe('Dialog focus trap + return (M9)', () => {
  function Harness() {
    const [open, setOpen] = useState(false);
    return (
      <div>
        <button onClick={() => setOpen(true)}>OPEN DIALOG</button>
        {open && (
          <Dialog label="Test dialog" onBackdropMouseDown={() => setOpen(false)}>
            <button>FIRST</button>
            <button onClick={() => setOpen(false)}>CLOSE</button>
          </Dialog>
        )}
      </div>
    );
  }

  it('traps Tab, wraps, and returns focus to the invoker', async () => {
    render(<Harness />);
    const invoker = screen.getByText('OPEN DIALOG');
    invoker.focus();
    fireEvent.click(invoker);

    const dialog = await screen.findByRole('dialog', { name: 'Test dialog' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');

    const first = screen.getByText('FIRST');
    const close = screen.getByText('CLOSE');
    // Initial focus lands inside the dialog.
    await vi.waitFor(() => expect(document.activeElement).toBe(first));

    // Tab from the last element wraps to the first.
    close.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(first);

    // Shift+Tab from the first wraps to the last.
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(close);

    // Closing returns focus to the invoker.
    fireEvent.click(close);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(document.activeElement).toBe(invoker);
  });

  it('initial focus falls back when the selector matches nothing (final-audit fix)', async () => {
    function SelectorHarness() {
      const [open, setOpen] = useState(false);
      return (
        <div>
          <button onClick={() => setOpen(true)}>OPEN SELECTOR DIALOG</button>
          {open && (
            <Dialog label="Selector dialog" onBackdropMouseDown={() => setOpen(false)} initialFocusSelector="input[type='email']">
              <button>ONLY BUTTON</button>
            </Dialog>
          )}
        </div>
      );
    }
    render(<SelectorHarness />);
    fireEvent.click(screen.getByText('OPEN SELECTOR DIALOG'));
    const only = await screen.findByText('ONLY BUTTON');
    await vi.waitFor(() => expect(document.activeElement).toBe(only));
  });

  it('initial focus lands even when rAF never fires (final-audit fix)', async () => {
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation(() => 0);
    try {
      render(<Harness />);
      const invoker = screen.getByText('OPEN DIALOG');
      invoker.focus();
      fireEvent.click(invoker);
      const first = await screen.findByText('FIRST');
      expect(document.activeElement).toBe(first);
    } finally {
      rafSpy.mockRestore();
    }
  });
});

describe('TutorialOverlay (M8/P6)', () => {
  it('renders as a modal dialog, steps with buttons and arrows, survives missing targets', async () => {
    const onClose = vi.fn();
    render(<TutorialOverlay onClose={onClose} />);
    const dialog = screen.getByRole('dialog', { name: 'xFactor.OS quick start tutorial' });
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    expect(screen.getByText('THROW THE MESS SOMEWHERE.')).toBeTruthy();

    fireEvent.click(screen.getByText('NEXT'));
    expect(screen.getByText('ONE THING. ALL ITS CONTEXT.')).toBeTruthy();

    fireEvent.keyDown(dialog, { key: 'ArrowRight' });
    expect(screen.getByText('CAPTURE BEFORE YOU ORGANIZE.')).toBeTruthy();
    fireEvent.keyDown(dialog, { key: 'ArrowLeft' });
    expect(screen.getByText('ONE THING. ALL ITS CONTEXT.')).toBeTruthy();

    fireEvent.click(screen.getByText('SKIP TOUR'));
    expect(onClose).toHaveBeenCalled();
    expect(localStorage.getItem('xfactor-os-tutorial-v1')).toBe('complete');
  });

  it('scrollIntoView honors reduced motion', () => {
    stubMatchMedia(true);
    const floor = document.createElement('div');
    floor.className = 'xf-floor';
    document.body.appendChild(floor);
    render(<TutorialOverlay onClose={() => undefined} />);
    expect(Element.prototype.scrollIntoView).toHaveBeenCalledWith(expect.objectContaining({ behavior: 'auto' }));
    floor.remove();
  });
});

describe('CardContextMenu (M8)', () => {
  it('arrow keys move, Enter runs, focus starts in the menu', () => {
    const onOpen = vi.fn();
    const onDelete = vi.fn();
    render(
      <CardContextMenu
        menu={{ incidentId: 'i1', x: 10, y: 10 }}
        incidentName="MONSTER X"
        selectedCount={1}
        onOpen={onOpen}
        onArchive={() => undefined}
        onDelete={onDelete}
        onPileSelection={() => undefined}
        onClose={() => undefined}
      />,
    );
    const menu = screen.getByRole('menu', { name: 'Actions for MONSTER X' });
    expect(document.activeElement).toBe(screen.getByText(/OPEN DOSSIER/));
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'ArrowDown' });
    fireEvent.keyDown(menu, { key: 'Enter' });
    expect(onDelete).toHaveBeenCalled();
    expect(onOpen).not.toHaveBeenCalled();
  });
});

describe('HelpOverlay (M13-part)', () => {
  it('shows grammar, shortcuts, and spatial modes as accordions', () => {
    render(<HelpOverlay onClose={() => undefined} />);
    expect(screen.getByRole('dialog', { name: 'Command Deck help' })).toBeTruthy();
    expect(screen.getByText(/NEW PROJECT MONSTER X/)).toBeTruthy();
    const shortcuts = screen.getByText('KEYBOARD SHORTCUTS');
    expect(shortcuts.closest('button')?.getAttribute('aria-expanded')).toBe('false');
    fireEvent.click(shortcuts);
    expect(shortcuts.closest('button')?.getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText(/Ctrl\/Cmd \+ J/)).toBeTruthy();
    expect(screen.getByText('SPATIAL MODES')).toBeTruthy();
  });
});

describe('Motion primitives render honestly', () => {
  it('RollingNumber collapses to static text under reduced motion', () => {
    stubMatchMedia(true);
    const { container } = render(<RollingNumber value={75} suffix="%" />);
    expect(container.querySelector('.xf-rolling-static')).toBeTruthy();
    expect(container.textContent).toContain('75%');
    expect(container.querySelector('.xf-rolling-strip')).toBeNull();
  });

  it('RollingNumber renders digit drums with full motion', () => {
    stubMatchMedia(false);
    const { container } = render(<RollingNumber value={75} suffix="%" />);
    expect(container.querySelectorAll('.xf-rolling-mask').length).toBe(2);
    expect(container.querySelector('[role="img"]')?.getAttribute('aria-label')).toContain('75%');
  });

  it('toasts announce politely and older toasts recede', () => {
    render(
      <ToastStack
        toasts={[
          { id: '1', kind: 'info', label: 'FIRST' },
          { id: '2', kind: 'undo', label: 'DELETED X', onUndo: () => undefined },
        ]}
        onDismiss={() => undefined}
      />,
    );
    const statuses = screen.getAllByRole('status');
    expect(statuses.length).toBe(2);
    expect(statuses[0].className).toContain('is-receded');
    expect(statuses[0].getAttribute('aria-live')).toBe('polite');
    expect(screen.getByText('UNDO')).toBeTruthy();
  });

  it('toast live region stays mounted while empty (final-audit fix)', () => {
    const { container } = render(<ToastStack toasts={[]} onDismiss={() => undefined} />);
    const stack = container.querySelector('.xf-toast-stack');
    expect(stack).toBeTruthy();
    expect(stack?.getAttribute('aria-live')).toBe('polite');
  });
});

import { useState } from 'react';
import { ChevronDown } from 'lucide-react';
import { Dialog } from './dialogs';

/**
 * Command help overlay (Phase 3, M13-part).
 *
 * "Open command help" used to navigate to Settings with a toast.
 * This is the real surface: the command grammar with examples,
 * keyboard shortcuts, and spatial-mode explanations. Sections use
 * the Accordion primitive (180° chevron over 320ms, grid-rows
 * expansion). Fuzzy matching + recents are Phase 4.
 */

const GRAMMAR: Array<{ example: string; does: string }> = [
  { example: 'RIOT MODE  ·  SCATTER  ·  MAKE A MESS', does: 'Scatter the Floor into a new layout. Data never moves, only positions.' },
  { example: 'STACK IT  ·  ORGANIZE  ·  RESTORE ORDER', does: 'Restore the deterministic grid layout.' },
  { example: 'NEW PROJECT MONSTER X', does: 'Create an Incident named “MONSTER X”. NEW INCIDENT works too.' },
  { example: 'TASK SHIP THE BUILD', does: 'Capture a task. SPARK, NOTE, LINK, and CAPTURE route the same way.' },
  { example: 'OPEN VAULT', does: 'Jump to a room: FLOOR, SIGNAL, PILES, VAULT, TAPE, FILES, BROWSER, LAB, TERMINAL, SETTINGS.' },
  { example: 'FIND AUDIO', does: 'Search incidents, signals, and assets. SEARCH works too.' },
];

const SHORTCUTS: Array<{ keys: string; does: string }> = [
  { keys: 'Ctrl/Cmd + K', does: 'Open or close the Command Deck. Works while typing — it is the way out.' },
  { keys: 'Ctrl/Cmd + J', does: 'Jump to Signal. Silent while typing in any field or the code editor.' },
  { keys: '↑ / ↓ in the palette', does: 'Move through commands and results. Enter runs the highlighted one.' },
  { keys: 'Escape', does: 'Close the topmost layer only — palette, panel, menu, then Studio (with a save prompt when work is unsaved).' },
  { keys: '?', does: 'Open this help. Silent while typing.' },
  { keys: 'Enter / Space on a card', does: 'Open the Incident’s Blackbox dossier.' },
  { keys: 'Shift + click', does: 'Multi-select Incidents for piling.' },
  { keys: 'Right-click / long-press a card', does: 'Open the card menu: dossier, archive, delete, pile.' },
  { keys: 'Drag a card', does: 'Move it. The position commits once, on release.' },
];

const MODES: Array<{ name: string; does: string }> = [
  { name: 'NORMAL', does: 'Flat cards, deterministic layout. Looks and duration policies wait here, disabled with an explanation, until a spatial mode is on.' },
  { name: 'PLASMA', does: 'Surfaces become liquid: drag related cards together and surface tension fuses them into bundles. Looks: NEON X, PINK RIOT, AFTERGLOW.' },
  { name: 'MATTER', does: 'Surfaces take materials — tasks cut like metal, notes refract like crystal, sparks drift like cloud. Like matter fuses; unlike matter stays distinct.' },
  { name: 'DURATION', does: 'THIS SESSION ends spatial mode on reload; 30 MIN holds it for half an hour; UNTIL OFF remembers it across sessions.' },
];

function HelpSection({ title, defaultOpen, children }: { title: string; defaultOpen?: boolean; children: React.ReactNode }) {
  const [open, setOpen] = useState(Boolean(defaultOpen));
  return (
    <section className={`xf-help-section ${open ? 'is-open' : ''}`}>
      <button
        className="xf-help-section-head"
        aria-expanded={open}
        onClick={() => setOpen(v => !v)}
      >
        <span>{title}</span>
        <ChevronDown size={14} className="xf-accordion-chevron" aria-hidden="true" />
      </button>
      <div className="xf-accordion-body">
        <div className="xf-accordion-inner">{children}</div>
      </div>
    </section>
  );
}

export default function HelpOverlay({ onClose }: { onClose: () => void }) {
  return (
    <Dialog label="Command Deck help" onBackdropMouseDown={onClose} className="xf-palette xf-help">
      <div className="palette-divider">COMMAND DECK HELP // TYPE WHAT YOU WANT TO DO</div>
      <HelpSection title="COMMAND GRAMMAR" defaultOpen>
        <dl className="xf-help-list">
          {GRAMMAR.map(row => (
            <div key={row.example}>
              <dt><code>{row.example}</code></dt>
              <dd>{row.does}</dd>
            </div>
          ))}
        </dl>
        <p className="xf-help-note">Anything else you type searches incidents, signals, and assets by name. The palette lists every room and action — arrows move, Enter runs.</p>
      </HelpSection>
      <HelpSection title="KEYBOARD SHORTCUTS">
        <dl className="xf-help-list">
          {SHORTCUTS.map(row => (
            <div key={row.keys}>
              <dt><kbd>{row.keys}</kbd></dt>
              <dd>{row.does}</dd>
            </div>
          ))}
        </dl>
      </HelpSection>
      <HelpSection title="SPATIAL MODES">
        <dl className="xf-help-list">
          {MODES.map(row => (
            <div key={row.name}>
              <dt>{row.name}</dt>
              <dd>{row.does}</dd>
            </div>
          ))}
        </dl>
      </HelpSection>
      <div className="xf-help-foot">
        <button onClick={onClose}>CLOSE</button>
      </div>
    </Dialog>
  );
}

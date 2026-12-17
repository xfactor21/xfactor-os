/**
 * Layer stack for Escape handling (Phase 3, M9).
 *
 * Escape closes the topmost layer only — never everything at once,
 * and never the Studio silently. The shell reports which layers are
 * open; this module decides which one Escape acts on. Order is
 * topmost-first.
 */

export type LayerId =
  | 'studio-exit-prompt'
  | 'card-context-menu'
  | 'tutorial'
  | 'help'
  | 'confirm'
  | 'import-preview'
  | 'backup-over-cap'
  | 'layouts-popover'
  | 'account'
  | 'palette'
  | 'studio';

export interface LayerState {
  studioExitPrompt: boolean;
  cardContextMenu: boolean;
  tutorial: boolean;
  help: boolean;
  confirm: boolean;
  importPreview: boolean;
  backupOverCap: boolean;
  layoutsPopover: boolean;
  account: boolean;
  palette: boolean;
  studio: boolean;
}

export const NO_LAYERS: LayerState = {
  studioExitPrompt: false,
  cardContextMenu: false,
  tutorial: false,
  help: false,
  confirm: false,
  importPreview: false,
  backupOverCap: false,
  layoutsPopover: false,
  account: false,
  palette: false,
  studio: false,
};

const TOPMOST_FIRST: Array<[keyof LayerState, LayerId]> = [
  ['studioExitPrompt', 'studio-exit-prompt'],
  ['cardContextMenu', 'card-context-menu'],
  ['tutorial', 'tutorial'],
  ['help', 'help'],
  ['confirm', 'confirm'],
  ['importPreview', 'import-preview'],
  ['backupOverCap', 'backup-over-cap'],
  ['layoutsPopover', 'layouts-popover'],
  ['account', 'account'],
  ['palette', 'palette'],
  ['studio', 'studio'],
];

/** The layer Escape should act on, or null when nothing is open. */
export function topmostLayer(state: LayerState): LayerId | null {
  for (const [key, id] of TOPMOST_FIRST) {
    if (state[key]) return id;
  }
  return null;
}

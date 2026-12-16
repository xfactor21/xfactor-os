/**
 * Accessibility primitives (Phase 3, M9).
 *
 * One place owns the rules every dialog and shortcut obeys:
 * - what counts as an editable target (shortcuts must not hijack typing),
 * - how focus moves inside a trap,
 * - how the palette's active option moves.
 *
 * The pure helpers here are unit-tested directly; the React hook that
 * applies them lives in `dialogs.tsx`.
 */

/** Duck-typed view of an event target; real Elements satisfy this. */
export interface ClosestCapable {
  closest?: (selector: string) => unknown;
  tagName?: string;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
}

const EDITABLE_SELECTOR = [
  'input',
  'textarea',
  'select',
  '[contenteditable="true"]',
  '[contenteditable=""]',
  '[role="textbox"]',
  // CodeMirror 6 renders its editable surface inside `.cm-editor`; the
  // content element carries contenteditable, but the guard must also
  // cover clicks on editor chrome (gutters, panels) so app shortcuts
  // never fire while the user is working in the Workbench editor.
  '.cm-editor',
].join(', ');

/** True when the event target is a place the user types or edits. */
export function isEditableTarget(target: EventTarget | ClosestCapable | null | undefined): boolean {
  if (!target) return false;
  const el = target as ClosestCapable;
  if (el.isContentEditable) return true;
  const tag = typeof el.tagName === 'string' ? el.tagName.toUpperCase() : '';
  if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT') return true;
  if (typeof el.closest === 'function') {
    try {
      return Boolean(el.closest(EDITABLE_SELECTOR));
    } catch {
      return false;
    }
  }
  return false;
}

export type ShortcutKind = 'palette-toggle' | 'signal-jump' | 'help' | 'undo' | 'other';

/**
 * Shortcut guard matrix (plan default, Dec 15):
 * - Ctrl/Cmd+K (palette toggle) works from inputs — it is the way out
 *   of typing, and toggling is reversible.
 * - Every other app shortcut stays silent in editable targets,
 *   including CodeMirror, so typing is never hijacked.
 */
export function shortcutAllowed(kind: ShortcutKind, target: EventTarget | ClosestCapable | null | undefined): boolean {
  if (kind === 'palette-toggle') return true;
  return !isEditableTarget(target);
}

/** Selector for elements that can hold keyboard focus inside a dialog. */
export const FOCUSABLE_SELECTOR = [
  'a[href]',
  'button:not([disabled])',
  'input:not([disabled])',
  'select:not([disabled])',
  'textarea:not([disabled])',
  '[tabindex]:not([tabindex="-1"])',
  '[contenteditable="true"]',
].join(', ');

/** Visible, focusable descendants of a container, in DOM order. */
export function focusableElements(container: ParentNode): HTMLElement[] {
  const nodes = container.querySelectorAll<HTMLElement>(FOCUSABLE_SELECTOR);
  return [...nodes].filter(el => {
    if (el.hasAttribute('hidden')) return false;
    const style = typeof getComputedStyle === 'function' ? getComputedStyle(el) : null;
    if (style && (style.display === 'none' || style.visibility === 'hidden')) return false;
    return true;
  });
}

/**
 * Next focus index inside a trap. Returns -1 when there is nothing to
 * focus. Wraps at both ends; Shift+Tab from the first element lands on
 * the last.
 */
export function nextTrapIndex(count: number, currentIndex: number, backwards: boolean): number {
  if (count <= 0) return -1;
  if (currentIndex < 0) return backwards ? count - 1 : 0;
  if (backwards) return (currentIndex - 1 + count) % count;
  return (currentIndex + 1) % count;
}

/**
 * Handle a Tab keydown inside a focus trap. Returns true when the
 * trap consumed the key (focus was moved or pinned).
 */
export function trapTabKey(container: ParentNode, event: { shiftKey: boolean; preventDefault: () => void }): boolean {
  const items = focusableElements(container);
  if (!items.length) {
    event.preventDefault();
    return true;
  }
  const active = typeof document !== 'undefined' ? document.activeElement : null;
  const currentIndex = items.indexOf(active as HTMLElement);
  const next = nextTrapIndex(items.length, currentIndex, event.shiftKey);
  // Only intercept at the edges (or when focus escaped the trap) so
  // natural Tab order inside the dialog keeps working.
  const atEdge = currentIndex === -1
    || (!event.shiftKey && currentIndex === items.length - 1)
    || (event.shiftKey && currentIndex === 0);
  if (!atEdge) return false;
  event.preventDefault();
  items[next]?.focus();
  return true;
}

/** Palette listbox navigation: move the active option, wrapping. */
export function moveActiveIndex(current: number, count: number, key: 'ArrowDown' | 'ArrowUp' | 'Home' | 'End'): number {
  if (count <= 0) return -1;
  switch (key) {
    case 'Home': return 0;
    case 'End': return count - 1;
    case 'ArrowDown': return current < 0 ? 0 : (current + 1) % count;
    case 'ArrowUp': return current < 0 ? count - 1 : (current - 1 + count) % count;
  }
}

/** Reduced-motion truth: OS preference OR the in-app setting. */
export function prefersReducedMotion(inAppReduceMotion: boolean): boolean {
  if (inAppReduceMotion) return true;
  if (typeof window !== 'undefined' && typeof window.matchMedia === 'function') {
    return window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  }
  return false;
}

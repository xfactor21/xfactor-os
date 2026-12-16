import { useEffect, useRef, type ReactNode, type RefObject } from 'react';
import { focusableElements, trapTabKey } from './a11y';

/**
 * Dialog focus management (Phase 3, M9).
 *
 * `useFocusTrap` keeps Tab inside the dialog while it is open and
 * returns focus to the element that opened it on close. The trap
 * only intercepts Tab at the edges, so natural order inside the
 * dialog (including CodeMirror's own keymap in editor surfaces,
 * which never sit inside these dialogs) is preserved.
 */
export function useFocusTrap(
  active: boolean,
  containerRef: RefObject<HTMLElement | null>,
  options: { initialFocusSelector?: string } = {},
) {
  const invokerRef = useRef<HTMLElement | null>(null);

  useEffect(() => {
    if (!active) return;
    invokerRef.current = (document.activeElement as HTMLElement | null) ?? null;
    const container = containerRef.current;
    if (container) {
      const initial = options.initialFocusSelector
        ? container.querySelector<HTMLElement>(options.initialFocusSelector)
        : focusableElements(container)[0];
      // Defer one frame so the dialog is painted before focus lands.
      const raf = requestAnimationFrame(() => initial?.focus());
      const onKeyDown = (event: KeyboardEvent) => {
        if (event.key !== 'Tab') return;
        trapTabKey(container, event);
      };
      document.addEventListener('keydown', onKeyDown, true);
      return () => {
        cancelAnimationFrame(raf);
        document.removeEventListener('keydown', onKeyDown, true);
        const invoker = invokerRef.current;
        if (invoker && document.contains(invoker)) invoker.focus();
      };
    }
    return undefined;
    // options.initialFocusSelector is read once per activation by design.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, containerRef]);
}

/**
 * A modal dialog shell: backdrop + `role="dialog"` + `aria-modal`,
 * focus trap, and focus return. Escape is handled by the shell's
 * layer stack (topmost layer only), not here.
 */
export function Dialog({
  label,
  onBackdropMouseDown,
  children,
  className = 'xf-palette',
  backdropClassName = 'xf-palette-backdrop',
  role = 'dialog',
  initialFocusSelector,
}: {
  label: string;
  onBackdropMouseDown: () => void;
  children: ReactNode;
  className?: string;
  backdropClassName?: string;
  role?: 'dialog' | 'alertdialog';
  initialFocusSelector?: string;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useFocusTrap(true, ref, { initialFocusSelector });
  return (
    <div className={backdropClassName} onMouseDown={onBackdropMouseDown}>
      <div
        ref={ref}
        className={className}
        role={role}
        aria-modal="true"
        aria-label={label}
        onMouseDown={e => e.stopPropagation()}
      >
        {children}
      </div>
    </div>
  );
}

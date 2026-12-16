import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { prefersReducedMotion } from './a11y';
import { loadM6Settings } from './m6Settings';

/**
 * Motion primitives (Phase 3 motion pass).
 *
 * Timings and easings are the motion-design skill's reference values
 * verbatim (see motion.css for the CSS half). Every primitive honors
 * both `prefers-reduced-motion` and the in-app reduce-motion setting
 * by collapsing to its instant end state.
 */

export function useReducedMotion(): boolean {
  const [reduced, setReduced] = useState(() => prefersReducedMotion(loadM6Settings().reduceMotion));
  useEffect(() => {
    const sync = () => setReduced(prefersReducedMotion(loadM6Settings().reduceMotion));
    sync();
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    media.addEventListener?.('change', sync);
    window.addEventListener('xfactor:m6-settings', sync);
    return () => {
      media.removeEventListener?.('change', sync);
      window.removeEventListener('xfactor:m6-settings', sync);
    };
  }, []);
  return reduced;
}

/**
 * Rolling Number — staggered odometer digits.
 * 100ms stagger per digit column, 380–450ms drums,
 * cubic-bezier(0.22, 1, 0.36, 1), tabular numerals, 1.2em mask.
 */
export function RollingNumber({ value, suffix = '', label }: { value: number | null; suffix?: string; label?: string }) {
  const reduced = useReducedMotion();
  const text = value === null ? '—' : String(Math.round(value));
  if (reduced || value === null) {
    return <span className="xf-rolling xf-rolling-static" aria-label={label ?? `${text}${suffix}`}>{text}{suffix}</span>;
  }
  return (
    <span className="xf-rolling" role="img" aria-label={label ?? `${text}${suffix}`}>
      <span aria-hidden="true" className="xf-rolling-drums">
        {text.split('').map((digit, index) => {
          const n = Number(digit);
          if (!Number.isInteger(n)) return <span key={index} className="xf-rolling-sep">{digit}</span>;
          return (
            <span key={index} className="xf-rolling-mask">
              <span
                className="xf-rolling-strip"
                style={{
                  transform: `translateY(${-n * 1.2}em)`,
                  transitionDelay: `${index * 100}ms`,
                }}
              >
                {Array.from({ length: 10 }, (_, d) => <span key={d} className="xf-rolling-digit">{d}</span>)}
              </span>
            </span>
          );
        })}
        {suffix && <span className="xf-rolling-sep">{suffix}</span>}
      </span>
    </span>
  );
}

/**
 * Success Tick — two-stage stroke draw, 470ms total.
 * Circle 0→250ms cubic-bezier(0.65, 0, 0.35, 1);
 * check 230→470ms cubic-bezier(0.22, 1, 0.36, 1).
 */
export function SuccessTick() {
  return (
    <svg className="xf-success-tick" viewBox="0 0 48 48" aria-hidden="true" focusable="false">
      <circle className="xf-tick-circle" cx="24" cy="24" r="21" />
      <polyline className="xf-tick-check" points="14,25 21,32 34,16" />
    </svg>
  );
}

/**
 * Tooltip — arrow-anchored growth.
 * scale(0.65)→1 + translateY(6px)→0, 220ms cubic-bezier(0.34, 1.45, 0.64, 1);
 * exit 140ms ease-in. Transform origin locked to the arrow tip.
 */
export function Tooltip({ text, children }: { text: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <span
      className="xf-tooltip-anchor"
      onMouseEnter={() => setOpen(true)}
      onMouseLeave={() => setOpen(false)}
      onFocus={() => setOpen(true)}
      onBlur={() => setOpen(false)}
    >
      <span aria-describedby={open ? id : undefined}>{children}</span>
      {open && (
        <span className="xf-tooltip" role="tooltip" id={id}>
          {text}
          <span className="xf-tooltip-arrow" aria-hidden="true" />
        </span>
      )}
    </span>
  );
}

/**
 * Slider — 40% thumb growth + trailing value bubble.
 * Thumb scale(1.40) over 180ms cubic-bezier(0.34, 1.56, 0.64, 1);
 * bubble reveals scale(0.7)→1 and trails the thumb with a ~0.22
 * lerp per frame (120ms cubic-bezier(0.22, 1, 0.36, 1) fallback).
 */
export function MotionSlider({
  value,
  min,
  max,
  step,
  format,
  onChange,
  onCommit,
  ariaLabel,
}: {
  value: number;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
  onChange: (value: number) => void;
  onCommit?: () => void;
  ariaLabel: string;
}) {
  const reduced = useReducedMotion();
  const [active, setActive] = useState(false);
  const [bubblePct, setBubblePct] = useState(() => ((value - min) / (max - min)) * 100);
  const targetRef = useRef(bubblePct);
  const frameRef = useRef<number | null>(null);

  const pct = ((value - min) / (max - min)) * 100;
  targetRef.current = pct;

  useEffect(() => {
    if (reduced) {
      setBubblePct(targetRef.current);
      return;
    }
    const tick = () => {
      setBubblePct(current => {
        const next = current + (targetRef.current - current) * 0.22;
        return Math.abs(targetRef.current - next) < 0.05 ? targetRef.current : next;
      });
      frameRef.current = requestAnimationFrame(tick);
    };
    frameRef.current = requestAnimationFrame(tick);
    return () => { if (frameRef.current) cancelAnimationFrame(frameRef.current); };
  }, [reduced, pct]);

  return (
    <span className={`xf-motion-slider ${active ? 'is-active' : ''}`}>
      <input
        type="range"
        aria-label={ariaLabel}
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={e => onChange(Number(e.target.value))}
        onPointerDown={() => setActive(true)}
        onPointerUp={() => { setActive(false); onCommit?.(); }}
        onBlur={() => { setActive(false); onCommit?.(); }}
        onFocus={() => setActive(true)}
      />
      <span
        className="xf-slider-bubble"
        aria-hidden="true"
        style={{ left: `${bubblePct}%` }}
      >
        {format(value)}
      </span>
    </span>
  );
}

/* ---------------- Toast stack ---------------- */

export interface ToastItem {
  id: string;
  kind: 'info' | 'undo' | 'success';
  label: string;
  onUndo?: () => void;
}

/**
 * Toast stack — incoming toast slides up 64px over 340ms
 * cubic-bezier(0.16, 1, 0.3, 1); older toasts recede to
 * scale(0.92) / opacity 0.55 / translateY(-14px).
 * Info toasts announce politely; the fatal banner (rendered by the
 * shell) is the assertive surface.
 */
export function ToastStack({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: string) => void }) {
  // The stack container stays mounted (empty) so the polite live region
  // exists before the first toast arrives; screen readers announce
  // content added to an existing region more reliably than a region
  // inserted together with its content (final-audit fix).
  return (
    <div className="xf-toast-stack" aria-live="polite">
      {toasts.map((toast, index) => {
        const depth = toasts.length - 1 - index;
        return (
          <div
            key={toast.id}
            className={`xf-toast xf-toast-${toast.kind} ${depth > 0 ? 'is-receded' : ''}`}
            role="status"
            aria-live="polite"
            style={{ zIndex: 100 + index }}
          >
            {toast.kind === 'success' && <SuccessTick />}
            <span>{toast.label}</span>
            {toast.kind === 'undo' && toast.onUndo && (
              <button onClick={() => { const undo = toast.onUndo; onDismiss(toast.id); undo?.(); }}>UNDO</button>
            )}
            <button aria-label="Dismiss" onClick={() => onDismiss(toast.id)}>×</button>
          </div>
        );
      })}
    </div>
  );
}

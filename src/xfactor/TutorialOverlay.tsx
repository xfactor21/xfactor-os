import { useEffect, useRef, useState } from 'react';
import { useFocusTrap } from './dialogs';
import { useReducedMotion } from './motion';
import { TUTORIAL_STEPS, markTutorialComplete } from './tutorialSteps';

/**
 * Quick-start tutorial (Phase 3, M8 + P6) — rendered from React.
 *
 * Replaces the DOM-injected overlay: same seven steps, same copy,
 * but the overlay is a real dialog with a focus trap, guarded
 * highlight targets (a missing target skips the highlight, never
 * crashes), and scrollIntoView that honors reduce-motion.
 */

export default function TutorialOverlay({ onClose }: { onClose: () => void }) {
  const [current, setCurrent] = useState(0);
  const cardRef = useRef<HTMLElement>(null);
  const reducedMotion = useReducedMotion();
  useFocusTrap(true, cardRef, { initialFocusSelector: '[data-tour-next]' });

  const step = TUTORIAL_STEPS[current];
  const isLast = current === TUTORIAL_STEPS.length - 1;

  const close = () => {
    markTutorialComplete();
    onClose();
  };
  const next = () => { if (isLast) close(); else setCurrent(c => Math.min(TUTORIAL_STEPS.length - 1, c + 1)); };
  const back = () => setCurrent(c => Math.max(0, c - 1));

  // Highlight the step's target with guards: a missing target simply
  // shows the step without a highlight ring.
  useEffect(() => {
    const target = document.querySelector<HTMLElement>(step.target);
    if (!target) return;
    target.classList.add('xf-tour-target');
    if (step.target !== '.xf-rail' && step.target !== '.xf-hotwire' && step.target !== '.xf-command') {
      target.scrollIntoView({ behavior: reducedMotion ? 'auto' : 'smooth', block: 'center' });
    }
    return () => target.classList.remove('xf-tour-target');
  }, [step.target, reducedMotion]);

  useEffect(() => {
    document.body.classList.add('xf-tour-open');
    return () => document.body.classList.remove('xf-tour-open');
  }, []);

  return (
    <div
      className="xf-tour-backdrop"
      onKeyDown={event => {
        if (event.key === 'ArrowRight') { event.preventDefault(); next(); }
        if (event.key === 'ArrowLeft') { event.preventDefault(); back(); }
      }}
    >
      <section
        ref={cardRef}
        className="xf-tour-card"
        role="dialog"
        aria-modal="true"
        aria-label="xFactor.OS quick start tutorial"
      >
        <div className="xf-tour-brand">
          <img src="/xfactor-m6-icon.png" alt="" width={42} height={42} />
          <div><b>xFACTOR.OS</b><small>QUICK START // CONTROLLED CHAOS</small></div>
        </div>
        <div className="xf-tour-kicker">{step.kicker}</div>
        <h2>{step.title}</h2>
        <p>{step.body}</p>
        <div className="xf-tour-hint"><b>TRY THIS //</b><span>{step.hint}</span></div>
        <div className="xf-tour-foot">
          <button className="xf-tour-skip" onClick={close}>SKIP TOUR</button>
          <span aria-live="polite">{current + 1} / {TUTORIAL_STEPS.length}</span>
          <div>
            <button data-tour-back onClick={back} disabled={current === 0}>BACK</button>
            <button className="primary" data-tour-next onClick={next}>{isLast ? 'ENTER THE CHAOS' : 'NEXT'}</button>
          </div>
        </div>
      </section>
    </div>
  );
}

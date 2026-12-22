import { useId, useState } from 'react';
import { Download, ExternalLink, HelpCircle, Lock, MonitorDown, Play, RotateCcw, X } from 'lucide-react';
import { DEMO_COPY, DEMO_CROSS_PROMO, DEMO_CTA, DEMO_EMAIL_CAPTURE, demoLock, primaryCta, type DemoSurfaceId, type DemoTip } from './demo';
import './demo.css';

/**
 * Demo chrome: the persistent disclosure banner, the cross-promo
 * panel, and the locked-surface state. Rendered only in the demo
 * web build (see demo.ts). Copy lives in DEMO_COPY / DEMO_LOCKS.
 */

export function DemoCtaButtons({ compact = false }: { compact?: boolean }) {
  const primary = primaryCta();
  return (
    <div className={`xf-demo-cta${compact ? ' compact' : ''}`}>
      <a className="xf-demo-cta-primary" href={primary.href} target="_blank" rel="noopener noreferrer">
        <MonitorDown size={14} /> {primary.label}
      </a>
      {primary.via === 'store' && (
        <a className="xf-demo-cta-secondary" href={DEMO_CTA.downloadUrl} target="_blank" rel="noopener noreferrer">
          <Download size={13} /> DIRECT DOWNLOAD
        </a>
      )}
      <span className="xf-demo-cta-trial">
        {DEMO_COPY.trialLine}
        {DEMO_CTA.priceLabel ? ` ${DEMO_CTA.priceLabel}` : ''}
      </span>
    </div>
  );
}

export function DemoTag({ label = 'DEMO' }: { label?: string }) {
  return <span className="xf-demo-tag" title="Seeded demo content">{label}</span>;
}

export interface DemoBannerProps {
  demoWorkspace?: boolean;
  quotaUsed?: number;
  quotaLimit?: number;
  onOpenSample?: () => void;
  onOpenTips?: () => void;
  onResetDemo?: () => void;
}

export function DemoBanner({ demoWorkspace = false, quotaUsed, quotaLimit, onOpenSample, onOpenTips, onResetDemo }: DemoBannerProps) {
  const [promoOpen, setPromoOpen] = useState(false);
  return (
    <>
      <div className="xf-demo-banner" role="note" aria-label="Web demo disclosure">
        <span className="xf-demo-banner-tag">{DEMO_COPY.bannerTag}</span>
        <p className="xf-demo-banner-text">
          {DEMO_COPY.banner}
          {demoWorkspace && quotaUsed !== undefined && quotaLimit !== undefined && (
            <span className="xf-demo-quota-chip">{DEMO_COPY.quotaLabel(quotaUsed, quotaLimit)}</span>
          )}
        </p>
        <div className="xf-demo-banner-actions">
          {onOpenSample && (
            <button type="button" className="xf-demo-banner-promo" onClick={onOpenSample}>
              <Play size={11}/> SAMPLE PROJECT
            </button>
          )}
          {onOpenTips && (
            <button type="button" className="xf-demo-banner-promo" onClick={onOpenTips}>
              <HelpCircle size={11}/> TIPS
            </button>
          )}
          {demoWorkspace && onResetDemo && (
            <button type="button" className="xf-demo-banner-promo" onClick={onResetDemo}>
              <RotateCcw size={11}/> RESET DEMO
            </button>
          )}
          <a className="xf-demo-banner-cta" href={primaryCta().href} target="_blank" rel="noopener noreferrer">
            GET THE DESKTOP APP
          </a>
          <button type="button" className="xf-demo-banner-promo" aria-expanded={promoOpen} onClick={() => setPromoOpen(open => !open)}>
            {DEMO_COPY.promoTitle}
          </button>
        </div>
      </div>
      {promoOpen && <DemoPromoPanel onClose={() => setPromoOpen(false)} />}
    </>
  );
}

/**
 * Optional limit-wall email capture. Posts to the public MailerLite
 * form (see DEMO_EMAIL_CAPTURE) into a hidden iframe so the demo is
 * never navigated away. No dark patterns: the purchase CTA, reset,
 * and keep-exploring paths stay equally available, and the copy says
 * plainly that signing up does not save the demo workspace.
 */
export function DemoEmailCapture() {
  const [submitted, setSubmitted] = useState(false);
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const inputId = `xf-demo-capture-email-${uid}`;
  const frameName = `xf-demo-capture-frame-${uid}`;
  return (
    <section className="xf-demo-capture" aria-label="Get xFactor.OS pre-release updates by email">
      <h3>{DEMO_COPY.captureTitle}</h3>
      <p>{DEMO_COPY.captureBody}</p>
      {submitted ? (
        <p className="xf-demo-capture-success" role="status">{DEMO_COPY.captureSuccess}</p>
      ) : (
        <form
          className="xf-demo-capture-form"
          method="post"
          action={DEMO_EMAIL_CAPTURE.formAction}
          target={frameName}
          onSubmit={() => setSubmitted(true)}
        >
          <label htmlFor={inputId}>{DEMO_COPY.captureLabel}</label>
          <div className="xf-demo-capture-row">
            <input
              id={inputId}
              name="fields[email]"
              type="email"
              autoComplete="email"
              required
              placeholder="Your email"
            />
            <button type="submit">{DEMO_COPY.captureButton}</button>
          </div>
          <input type="hidden" name="ml-submit" value="1" />
          <input type="hidden" name="anticsrf" value="true" />
          <input type="hidden" name="fields[source]" value={DEMO_EMAIL_CAPTURE.source} />
        </form>
      )}
      <p className="xf-demo-capture-note">{DEMO_COPY.captureNote}</p>
      <iframe name={frameName} title="" aria-hidden="true" tabIndex={-1} hidden />
    </section>
  );
}

export interface DemoLimitPromptState {
  title: string;
  body: string;
}

export function DemoLimitPrompt({ prompt, quotaUsed, quotaLimit, onClose, onResetDemo }: {
  prompt: DemoLimitPromptState;
  quotaUsed?: number;
  quotaLimit?: number;
  onClose: () => void;
  onResetDemo?: () => void;
}) {
  return (
    <div className="xf-demo-limit-backdrop" role="presentation" onMouseDown={onClose}>
      <section className="xf-demo-limit" role="dialog" aria-modal="true" aria-label={prompt.title} onMouseDown={event => event.stopPropagation()}>
        <button type="button" className="xf-demo-limit-close" aria-label="Close demo limit message" onClick={onClose}><X size={15}/></button>
        <span className="kicker">WEB DEMO LIMIT //</span>
        <h2>{prompt.title}</h2>
        <p>{prompt.body}</p>
        {quotaUsed !== undefined && quotaLimit !== undefined && (
          <p className="xf-demo-limit-count">{DEMO_COPY.quotaLabel(quotaUsed, quotaLimit)}</p>
        )}
        <DemoCtaButtons/>
        <DemoEmailCapture/>
        <div className="xf-demo-limit-actions">
          {onResetDemo && <button type="button" onClick={onResetDemo}><RotateCcw size={13}/> RESET DEMO DATA</button>}
          <button type="button" onClick={onClose}>KEEP EXPLORING</button>
        </div>
      </section>
    </div>
  );
}

export function DemoTipPopup({ tip, onDismiss, onResetTips }: {
  tip: DemoTip;
  onDismiss: () => void;
  onResetTips: () => void;
}) {
  return (
    <aside className="xf-demo-tip" aria-label={`Demo tip: ${tip.title}`}>
      <button type="button" className="xf-demo-tip-close" aria-label="Dismiss this tip" onClick={onDismiss}><X size={14}/></button>
      <span className="kicker">DEMO TIP //</span>
      <h2>{tip.title}</h2>
      <p>{tip.body}</p>
      <p className="xf-demo-tip-desktop"><b>Desktop:</b> {tip.desktop}</p>
      <div className="xf-demo-tip-actions">
        <button type="button" className="primary" onClick={onDismiss}>GOT IT</button>
        <button type="button" onClick={onResetTips}>SHOW ALL TIPS AGAIN</button>
      </div>
    </aside>
  );
}

export function DemoPromoPanel({ onClose }: { onClose: () => void }) {
  return (
    <section className="xf-demo-promo" aria-label="More software from planet.X">
      <div className="xf-demo-promo-head">
        <div>
          <span className="kicker">planet.X //</span>
          <h2>{DEMO_COPY.promoTitle}</h2>
          <p>{DEMO_COPY.promoNote}</p>
        </div>
        <button type="button" className="xf-demo-promo-close" aria-label="Close planet.X panel" onClick={onClose}>
          <X size={15} />
        </button>
      </div>
      <div className="xf-demo-promo-grid">
        {DEMO_CROSS_PROMO.map(product => {
          const body = (
            <>
              <span className="xf-demo-promo-tag">{product.tag}</span>
              <h3>{product.name}</h3>
              <p>{product.blurb}</p>
              {product.url ? (
                <span className="xf-demo-promo-open">OPEN <ExternalLink size={11} /></span>
              ) : (
                <span className="xf-demo-promo-open muted">NO PUBLIC PAGE YET</span>
              )}
            </>
          );
          return product.url ? (
            <a key={product.name} className="xf-demo-promo-card" href={product.url} target="_blank" rel="noopener noreferrer">
              {body}
            </a>
          ) : (
            <div key={product.name} className="xf-demo-promo-card unlinked">
              {body}
            </div>
          );
        })}
      </div>
    </section>
  );
}

export function LockedRoom({ surface, onClose }: { surface: DemoSurfaceId; onClose?: () => void }) {
  const lock = demoLock(surface);
  if (!lock) return null;
  return (
    <section className="xf-page xf-demo-locked" aria-label={`${lock.label} — locked in the web demo`}>
      <div className="xf-section-head">
        <div>
          <span className="kicker">{DEMO_COPY.lockedKicker}</span>
          <h1>{lock.label}</h1>
        </div>
        {onClose && (
          <button type="button" className="xf-big-action" onClick={onClose}>
            <X size={15} /> BACK TO THE FLOOR
          </button>
        )}
      </div>
      <div className="xf-demo-locked-card">
        <Lock size={22} aria-hidden="true" />
        <p className="xf-demo-locked-reason">{lock.reason}</p>
        <p className="xf-demo-locked-desktop">{lock.desktop}</p>
        <DemoCtaButtons />
        <p className="xf-demo-locked-existing">{DEMO_COPY.existingUser}</p>
      </div>
    </section>
  );
}

export function DemoAccountNotice() {
  const lock = demoLock('cloud');
  return (
    <div className="xf-demo-account">
      <span>ACCOUNT // WEB DEMO</span>
      <h2>NO SIGN-IN IN THE DEMO.</h2>
      <p>{lock?.reason}</p>
      <p>{lock?.desktop}</p>
      <DemoCtaButtons compact />
    </div>
  );
}

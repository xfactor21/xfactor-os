import { sanitizeAnalyticsReferrer, storedAnalyticsId, stripAnalyticsPath } from './analyticsPath';

const SOURCE_PRODUCT = 'xfactor-os'
const SOURCE_SURFACE = 'web-app'
const SESSION_KEY = 'planetx_analytics_session'
const ANONYMOUS_KEY = 'planetx_analytics_anonymous'

const ACTION_RULES: ReadonlyArray<readonly [RegExp, string]> = [
  [/\b(new|create|add)\b.*\b(capture|note|memory)\b|\b(capture|note|memory)\b.*\b(new|create|add)\b/i, 'capture_create_clicked'],
  [/\b(new|create|add)\b.*\bproject\b|\bproject\b.*\b(new|create|add)\b/i, 'project_create_clicked'],
  [/\b(studio|board|canvas)\b/i, 'studio_opened'],
  [/\b(room|workspace)\b/i, 'room_opened'],
  [/\b(export|download|backup)\b/i, 'backup_export_clicked'],
]

function storageOrNull(storage: Storage): Storage | null {
  try {
    return storage;
  } catch {
    return null;
  }
}

/**
 * Track one event. Analytics must never throw into the idle callback it
 * shares with PWA registration (M11): every storage/crypto access is
 * guarded and the whole body is failure-contained.
 */
export function trackPlanetXEvent(event: string, properties: Record<string, unknown> = {}) {
  try {
    if (!/^https?:$/.test(window.location.protocol)) return
    const payload = {
      event,
      timestamp: new Date().toISOString(),
      source_product: SOURCE_PRODUCT,
      source_surface: SOURCE_SURFACE,
      session_id: storedAnalyticsId(storageOrNull(sessionStorage), SESSION_KEY),
      anonymous_user_id: storedAnalyticsId(storageOrNull(localStorage), ANONYMOUS_KEY),
      // Pathname only: query strings and hashes never leave the device.
      path: stripAnalyticsPath(window.location.pathname, window.location.search, window.location.hash),
      platform: (navigator as Navigator & { userAgentData?: { platform?: string } }).userAgentData?.platform || navigator.platform || 'web',
      properties: { referrer: sanitizeAnalyticsReferrer(document.referrer || ''), ...properties },
    }
    void fetch('/api/analytics', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
      keepalive: true,
    }).catch(() => undefined)
  } catch {
    // Analytics is noncritical; a tracking failure must never break the app.
  }
}

export function startPlanetXAnalytics() {
  try {
    const analyticsWindow = window as Window & { __planetXAnalyticsStarted?: boolean }
    if (analyticsWindow.__planetXAnalyticsStarted) return
    analyticsWindow.__planetXAnalyticsStarted = true
    trackPlanetXEvent('page_view')
    let lastUrl = window.location.href
    const trackNavigation = () => {
      if (window.location.href === lastUrl) return
      lastUrl = window.location.href
      trackPlanetXEvent('page_view')
    }
    window.addEventListener('popstate', trackNavigation)
    window.addEventListener('hashchange', trackNavigation)
    window.addEventListener('planetx:navigate', trackNavigation)
    for (const method of ['pushState', 'replaceState'] as const) {
      const original = history[method]
      history[method] = function (...args: Parameters<History[typeof method]>) {
        const result = original.apply(this, args)
        window.dispatchEvent(new Event('planetx:navigate'))
        return result
      }
    }

    document.addEventListener('click', (event) => {
      const control = (event.target as Element | null)?.closest<HTMLElement>('button,a,[role="button"],[data-analytics-event]')
      if (!control || control.hasAttribute('disabled') || control.getAttribute('aria-disabled') === 'true') return
      const explicit = control.dataset.analyticsEvent
      if (explicit && /^[a-z][a-z0-9_]{2,63}$/.test(explicit)) {
        trackPlanetXEvent(explicit, { control: control.tagName.toLowerCase() })
        return
      }
      const label = [control.getAttribute('aria-label'), control.getAttribute('title'), control.textContent]
        .filter(Boolean).join(' ').replace(/\s+/g, ' ').trim().slice(0, 120)
      const match = ACTION_RULES.find(([pattern]) => pattern.test(label))
      if (match) trackPlanetXEvent(match[1], { control: control.tagName.toLowerCase() })
    }, true)

    window.setTimeout(() => {
      if (document.visibilityState === 'visible') trackPlanetXEvent('session_engaged', { threshold_seconds: 10 })
    }, 10_000)
    window.addEventListener('appinstalled', () => trackPlanetXEvent('app_installed'))
    window.addEventListener('error', () => trackPlanetXEvent('app_error', { category: 'runtime' }))
    window.addEventListener('unhandledrejection', () => trackPlanetXEvent('app_error', { category: 'promise' }))
  } catch {
    // Analytics init must never throw into the shared idle callback.
  }
}

/**
 * PWA runtime (Phase 2, M5).
 *
 * Registration must not lose the idle-callback race: `registerPwaRuntime`
 * runs from an idle callback, by which time `window load` may already
 * have fired. Register immediately when the document is complete,
 * otherwise wait for load. Cache names derive from the app version at
 * build time (the Vite plugin stamps `__XFACTOR_VERSION__` into the
 * emitted sw.js). A waiting update surfaces as an in-app prompt via
 * the `xfactor:sw-update-ready` event — never a forced reload.
 */

export const SW_UPDATE_EVENT = 'xfactor:sw-update-ready';

export type RegistrationTiming = 'now' | 'on-load';

/** Pure timing decision: register now if load already happened. */
export function registrationTiming(readyState: string): RegistrationTiming {
  return readyState === 'complete' ? 'now' : 'on-load';
}

/** Version-derived cache names; must match the stamped sw.js template. */
export function swCacheNames(version: string): { shell: string; runtime: string } {
  return {
    shell: `xfactor-os-shell-v${version}`,
    runtime: `xfactor-os-runtime-v${version}`,
  };
}

export interface PwaRuntimeDeps {
  isProd: boolean;
  protocol: string;
  readyState: string;
  serviceWorker?: {
    register: (scriptURL: string, options?: { scope?: string }) => Promise<unknown>;
    controller?: unknown;
  };
  addLoadListener: (listener: () => void) => void;
  onUpdateReady: () => void;
  warn: (message: string, error?: unknown) => void;
}

interface RegistrationLike {
  installing?: { addEventListener?: (type: string, listener: () => void) => void; state?: string } | null;
  waiting?: unknown;
  addEventListener?: (type: string, listener: () => void) => void;
}

/** Watch a registration for a waiting update; prompt, never force-reload. */
export function watchForSwUpdate(registration: RegistrationLike, hasController: boolean, onUpdateReady: () => void): void {
  if (registration.waiting && hasController) onUpdateReady();
  registration.addEventListener?.('updatefound', () => {
    const installing = registration.installing;
    installing?.addEventListener?.('statechange', () => {
      if (installing.state === 'installed' && hasController) onUpdateReady();
    });
  });
}

export function registerPwaWithDeps(deps: PwaRuntimeDeps): void {
  if (!deps.isProd || !deps.serviceWorker) return;
  // Tauri is not a web install target. Register only on secure hosted web origins.
  if (deps.protocol !== 'https:') return;
  const register = () => {
    void deps.serviceWorker!.register('/sw.js', { scope: '/' })
      .then(registration => {
        watchForSwUpdate(registration as RegistrationLike, Boolean(deps.serviceWorker!.controller), deps.onUpdateReady);
      })
      .catch((error: unknown) => {
        deps.warn('xFactor.OS PWA runtime unavailable', error);
      });
  };
  if (registrationTiming(deps.readyState) === 'now') register();
  else deps.addLoadListener(register);
}

export function registerPwaRuntime() {
  if (typeof window === 'undefined') return;
  registerPwaWithDeps({
    isProd: import.meta.env.PROD,
    protocol: window.location.protocol,
    readyState: document.readyState,
    serviceWorker: 'serviceWorker' in navigator ? navigator.serviceWorker : undefined,
    addLoadListener: listener => window.addEventListener('load', listener, { once: true }),
    onUpdateReady: () => window.dispatchEvent(new CustomEvent(SW_UPDATE_EVENT)),
    warn: (message, error) => console.warn(message, error),
  });
}

/**
 * Apply a waiting update at the user's request (the "New version ready
 * — Reload" prompt): tell the waiting worker to take over, then reload
 * once it controls the page. Falls back to a plain reload.
 */
export function applySwUpdate() {
  if (typeof window === 'undefined' || !('serviceWorker' in navigator)) return;
  void navigator.serviceWorker.getRegistration('/').then(registration => {
    const waiting = registration?.waiting;
    if (!waiting) {
      window.location.reload();
      return;
    }
    let reloaded = false;
    const reloadOnce = () => {
      if (reloaded) return;
      reloaded = true;
      window.location.reload();
    };
    navigator.serviceWorker.addEventListener('controllerchange', reloadOnce, { once: true });
    window.setTimeout(reloadOnce, 1500);
    waiting.postMessage({ type: 'SKIP_WAITING' });
  }).catch(() => window.location.reload());
}

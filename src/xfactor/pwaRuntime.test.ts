import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import { registerPwaWithDeps, registrationTiming, swCacheNames, watchForSwUpdate, type PwaRuntimeDeps } from '../pwaRuntime';

function deps(overrides: Partial<PwaRuntimeDeps> = {}): PwaRuntimeDeps & { registered: string[]; loadListeners: Array<() => void> } {
  const registered: string[] = [];
  const loadListeners: Array<() => void> = [];
  return {
    isProd: true,
    protocol: 'https:',
    readyState: 'complete',
    serviceWorker: {
      register: async (url: string) => { registered.push(url); return {}; },
      controller: null,
    },
    addLoadListener: listener => { loadListeners.push(listener); },
    onUpdateReady: () => undefined,
    warn: () => undefined,
    registered,
    loadListeners,
    ...overrides,
  };
}

describe('SW registration race (M5)', () => {
  it('registers immediately when the document is already complete', async () => {
    const d = deps({ readyState: 'complete' });
    registerPwaWithDeps(d);
    await vi.waitFor(() => expect(d.registered).toEqual(['/sw.js']));
    expect(d.loadListeners).toEqual([]);
  });

  it('waits for load while the document is still loading', async () => {
    const d = deps({ readyState: 'loading' });
    registerPwaWithDeps(d);
    expect(d.registered).toEqual([]);
    expect(d.loadListeners).toHaveLength(1);
    d.loadListeners[0]();
    await vi.waitFor(() => expect(d.registered).toEqual(['/sw.js']));
  });

  it('registrationTiming maps readyState to the decision', () => {
    expect(registrationTiming('complete')).toBe('now');
    expect(registrationTiming('interactive')).toBe('on-load');
    expect(registrationTiming('loading')).toBe('on-load');
  });

  it('never registers outside production HTTPS with a service worker', () => {
    const http = deps({ protocol: 'http:' });
    registerPwaWithDeps(http);
    const dev = deps({ isProd: false });
    registerPwaWithDeps(dev);
    const none = deps({ serviceWorker: undefined });
    registerPwaWithDeps(none);
    expect(http.registered).toEqual([]);
    expect(dev.registered).toEqual([]);
    expect(none.registered).toEqual([]);
  });
});

describe('SW cache versioning + update prompt (M5)', () => {
  it('cache names derive from the app version', () => {
    expect(swCacheNames('0.9.0')).toEqual({
      shell: 'xfactor-os-shell-v0.9.0',
      runtime: 'xfactor-os-runtime-v0.9.0',
    });
    expect(swCacheNames('0.8.2').shell).not.toContain('0.7.0');
  });

  it('a waiting worker prompts immediately when a controller exists', () => {
    let prompted = 0;
    watchForSwUpdate({ waiting: {}, addEventListener: () => undefined }, true, () => { prompted += 1; });
    expect(prompted).toBe(1);
    watchForSwUpdate({ waiting: {}, addEventListener: () => undefined }, false, () => { prompted += 1; });
    expect(prompted).toBe(1);
  });

  it('updatefound → installed prompts only with an existing controller', () => {
    let prompted = 0;
    let updateFound: (() => void) | undefined;
    let stateChange: (() => void) | undefined;
    const installing = {
      state: 'installing',
      addEventListener: (_type: string, listener: () => void) => { stateChange = listener; },
    };
    const registration = {
      installing,
      addEventListener: (_type: string, listener: () => void) => { updateFound = listener; },
    };
    watchForSwUpdate(registration, true, () => { prompted += 1; });
    updateFound?.();
    installing.state = 'installed';
    stateChange?.();
    expect(prompted).toBe(1);
  });
});

describe('offline shell logic in sw.js (M5)', () => {
  const sw = readFileSync(new URL('../../public/sw.js', import.meta.url), 'utf8');

  it('derives cache names from the stamped app version', () => {
    expect(sw).toContain("const VERSION = '__XFACTOR_VERSION__'");
    expect(sw).toContain('xfactor-os-shell-v${VERSION}');
    expect(sw).toContain('xfactor-os-runtime-v${VERSION}');
    expect(sw).not.toContain('v0.7.0-premium');
  });

  it('serves the cached shell for navigations when the network fails', () => {
    expect(sw).toContain("request.mode === 'navigate'");
    expect(sw).toContain("caches.match('/')");
  });

  it('purges stale versioned caches on activate', () => {
    expect(sw).toContain("key.startsWith('xfactor-os-')");
    expect(sw).toContain('caches.delete(key)');
  });

  it('never skip-waits on install; takeover happens only via the prompt message', () => {
    const installBlock = sw.slice(sw.indexOf("addEventListener('install'"), sw.indexOf("addEventListener('message'"));
    expect(installBlock).not.toContain('skipWaiting()');
    expect(sw).toContain("event.data.type === 'SKIP_WAITING'");
  });

  it('keeps API and heavy WASM traffic out of the runtime cache', () => {
    expect(sw).toContain("url.pathname.startsWith('/api/')");
    expect(sw).toContain('wasm|zip');
  });
});

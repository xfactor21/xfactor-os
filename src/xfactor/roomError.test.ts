import { describe, expect, it } from 'vitest';
import { CHUNK_RELOAD_FLAG, claimChunkAutoReload, isChunkLoadError } from './roomError';

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    map,
  };
}

describe('chunk-load detection (M15)', () => {
  it('recognizes the real chunk failure shapes', () => {
    expect(isChunkLoadError(new Error('Failed to fetch dynamically imported module: https://x/assets/BrowserRoom-abc.js'))).toBe(true);
    expect(isChunkLoadError(Object.assign(new Error('Loading chunk 42 failed.'), { name: 'ChunkLoadError' }))).toBe(true);
    expect(isChunkLoadError(new Error('error loading dynamically imported module'))).toBe(true);
    expect(isChunkLoadError(new Error('Importing a module script failed'))).toBe(true);
  });

  it('does not misclassify ordinary render errors', () => {
    expect(isChunkLoadError(new Error('Cannot read properties of undefined'))).toBe(false);
    expect(isChunkLoadError(null)).toBe(false);
    expect(isChunkLoadError('boom')).toBe(false);
  });
});

describe('one-time auto-reload (M15)', () => {
  it('allows exactly one reload per session for chunk errors', () => {
    const storage = memoryStorage();
    const chunkError = new Error('Failed to fetch dynamically imported module');
    expect(claimChunkAutoReload(chunkError, storage)).toBe(true);
    expect(storage.map.get(CHUNK_RELOAD_FLAG)).toBe('1');
    expect(claimChunkAutoReload(chunkError, storage)).toBe(false);
  });

  it('never auto-reloads for non-chunk errors or without storage', () => {
    const storage = memoryStorage();
    expect(claimChunkAutoReload(new Error('render bug'), storage)).toBe(false);
    expect(claimChunkAutoReload(new Error('Failed to fetch dynamically imported module'), null)).toBe(false);
  });

  it('a throwing storage degrades to no-reload instead of crashing', () => {
    const hostile = {
      getItem: () => { throw new Error('denied'); },
      setItem: () => { throw new Error('denied'); },
    };
    expect(claimChunkAutoReload(new Error('Loading chunk 1 failed'), hostile)).toBe(false);
  });
});

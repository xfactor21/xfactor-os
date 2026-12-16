import 'fake-indexeddb/auto';

/**
 * Test environment: in-memory localStorage (with length/key semantics the
 * spatial-offset and Studio-doc scans rely on) plus fake IndexedDB.
 * Tests reset storage between cases via `resetTestStorage()`.
 */
class MemoryStorage implements Storage {
  private map = new Map<string, string>();
  failWith: unknown = null;

  get length(): number { return this.map.size; }
  clear(): void { this.map.clear(); this.failWith = null; }
  getItem(key: string): string | null { return this.map.has(key) ? this.map.get(key)! : null; }
  key(index: number): string | null { return [...this.map.keys()][index] ?? null; }
  removeItem(key: string): void { this.map.delete(key); }
  setItem(key: string, value: string): void {
    if (this.failWith) throw this.failWith;
    this.map.set(key, String(value));
  }
}

const storage = new MemoryStorage();
Object.defineProperty(globalThis, 'localStorage', { value: storage, configurable: true });

export function resetTestStorage(): void {
  storage.clear();
}

export function failStorageWritesWith(error: unknown): void {
  storage.failWith = error;
}

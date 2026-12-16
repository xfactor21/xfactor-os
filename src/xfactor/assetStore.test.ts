import { describe, expect, it } from 'vitest';
import {
  AssetStoreError, classifyIdbError, countAssetBlobs, deleteAssetBlob, deleteAssetBlobs,
  getAssetBlob, getWorkbenchFiles, listAssetBlobKeys, listSnapshots, pruneSnapshots,
  putAssetBlob, putSnapshot, putWorkbenchFiles,
} from './assetStore';

describe('assetStore blobs (M7)', () => {
  it('round-trips a blob byte-identically', async () => {
    await putAssetBlob('test-roundtrip', new Blob(['hello vault'], { type: 'text/plain' }));
    const blob = await getAssetBlob('test-roundtrip');
    expect(blob).not.toBeNull();
    expect(await blob!.text()).toBe('hello vault');
    expect(blob!.type).toBe('text/plain');
    await deleteAssetBlob('test-roundtrip');
    expect(await getAssetBlob('test-roundtrip')).toBeNull();
  });

  it('lists, counts, and bulk-deletes keys', async () => {
    await putAssetBlob('test-a', new Blob(['a']));
    await putAssetBlob('test-b', new Blob(['b']));
    const keys = await listAssetBlobKeys();
    expect(keys).toContain('test-a');
    expect(keys).toContain('test-b');
    expect(await countAssetBlobs()).toBeGreaterThanOrEqual(2);
    await deleteAssetBlobs(['test-a', 'test-b']);
    expect(await getAssetBlob('test-a')).toBeNull();
    expect(await getAssetBlob('test-b')).toBeNull();
  });

  it('missing keys read as null, not an error', async () => {
    expect(await getAssetBlob('test-definitely-missing')).toBeNull();
  });
});

describe('assetStore error typing (M7)', () => {
  it('classifies quota, abort, and unknown errors', () => {
    expect(classifyIdbError(new DOMException('full', 'QuotaExceededError'))).toBe('quota');
    expect(classifyIdbError(new DOMException('stopped', 'AbortError'))).toBe('aborted');
    expect(classifyIdbError(new Error('mystery'))).toBe('unknown');
    expect(classifyIdbError(null)).toBe('unknown');
  });

  it('AssetStoreError carries its kind through classification', () => {
    const error = new AssetStoreError('blocked', 'blocked by another tab');
    expect(error.kind).toBe('blocked');
    expect(classifyIdbError(error)).toBe('blocked');
  });
});

describe('workbench + snapshot stores', () => {
  it('round-trips workbench files', async () => {
    await putWorkbenchFiles('test-project', '[{"path":"index.html","content":"<h1>hi</h1>"}]');
    expect(await getWorkbenchFiles('test-project')).toContain('index.html');
    expect(await getWorkbenchFiles('test-missing-project')).toBeNull();
  });

  it('snapshots list newest-first and prune to the retention count', async () => {
    await putSnapshot('pre-import', '{"n":1}');
    await putSnapshot('pre-import', '{"n":2}');
    await putSnapshot('pre-import', '{"n":3}');
    const before = await listSnapshots();
    expect(before.length).toBeGreaterThanOrEqual(3);
    await pruneSnapshots(1);
    const after = await listSnapshots();
    expect(after).toHaveLength(1);
    expect(after[0].key).toBe(before[0].key);
  });
});

import { beforeEach, describe, expect, it } from 'vitest';
import { captureStudioSnapshot, restoreStudioSnapshot, studioSnapshotDirty } from './studioSnapshot';
import { resetTestStorage } from '../test/setup';

describe('studioSnapshot (M9 Studio exit prompt)', () => {
  beforeEach(() => resetTestStorage());

  it('captures only Studio-owned keys', () => {
    localStorage.setItem('xos-studio-draw-board-1', '{"a":1}');
    localStorage.setItem('xfactor-studio-boards-v1', '[]');
    localStorage.setItem('xfactor-os-workspace-v2', '{"ws":true}');
    const snapshot = captureStudioSnapshot();
    expect([...snapshot.keys()].sort()).toEqual(['xfactor-studio-boards-v1', 'xos-studio-draw-board-1']);
  });

  it('unchanged storage is not dirty; edits and additions are', () => {
    localStorage.setItem('xos-studio-draw-board-1', '{"a":1}');
    const snapshot = captureStudioSnapshot();
    expect(studioSnapshotDirty(snapshot)).toBe(false);
    localStorage.setItem('xos-studio-draw-board-1', '{"a":2}');
    expect(studioSnapshotDirty(snapshot)).toBe(true);
    localStorage.setItem('xos-studio-draw-board-1', '{"a":1}');
    expect(studioSnapshotDirty(snapshot)).toBe(false);
    localStorage.setItem('xos-studio-wf-board-2', '{"b":1}');
    expect(studioSnapshotDirty(snapshot)).toBe(true);
  });

  it('discard restores byte-for-byte and removes session keys', () => {
    localStorage.setItem('xos-studio-draw-board-1', '{"a":1}');
    localStorage.setItem('xfactor-os-workspace-v2', '{"ws":true}');
    const snapshot = captureStudioSnapshot();
    localStorage.setItem('xos-studio-draw-board-1', '{"a":99}');
    localStorage.setItem('xos-studio-anim-board-9', '{"new":true}');
    restoreStudioSnapshot(snapshot);
    expect(localStorage.getItem('xos-studio-draw-board-1')).toBe('{"a":1}');
    expect(localStorage.getItem('xos-studio-anim-board-9')).toBeNull();
    // Non-Studio keys are never touched.
    expect(localStorage.getItem('xfactor-os-workspace-v2')).toBe('{"ws":true}');
    expect(studioSnapshotDirty(snapshot)).toBe(false);
  });
});

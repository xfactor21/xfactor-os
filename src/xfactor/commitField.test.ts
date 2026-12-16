import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { COMMIT_DEBOUNCE_MS, createCommitController, flushOnPageHide } from './commitField';

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe('createCommitController (M2)', () => {
  it('typing 200 characters commits zero times until the debounce fires once', () => {
    const commits: string[] = [];
    const controller = createCommitController('', value => commits.push(value));
    let text = '';
    for (let i = 0; i < 200; i += 1) {
      text += 'x';
      controller.setValue(text);
      vi.advanceTimersByTime(10); // fast typing: never idle for 600ms
    }
    expect(commits).toEqual([]);
    vi.advanceTimersByTime(COMMIT_DEBOUNCE_MS);
    expect(commits).toEqual([text]);
  });

  it('commitNow (blur/Enter) commits immediately and cancels the debounce', () => {
    const commits: string[] = [];
    const controller = createCommitController('old', value => commits.push(value));
    controller.setValue('new');
    controller.commitNow();
    expect(commits).toEqual(['new']);
    vi.advanceTimersByTime(COMMIT_DEBOUNCE_MS * 2);
    expect(commits).toEqual(['new']);
  });

  it('flush commits pending edits on unmount / room switch', () => {
    const commits: string[] = [];
    const controller = createCommitController('old', value => commits.push(value));
    controller.setValue('typed but never blurred');
    controller.flush();
    expect(commits).toEqual(['typed but never blurred']);
    expect(controller.dirty).toBe(false);
  });

  it('clean fields never commit', () => {
    const commits: string[] = [];
    const controller = createCommitController('same', value => commits.push(value));
    controller.setValue('same');
    controller.commitNow();
    controller.flush();
    vi.advanceTimersByTime(COMMIT_DEBOUNCE_MS * 2);
    expect(commits).toEqual([]);
  });

  it('external values are adopted only while clean; typing wins while dirty', () => {
    const commits: string[] = [];
    const controller = createCommitController('v1', value => commits.push(value));
    controller.syncExternal('v2-from-other-tab');
    expect(controller.value).toBe('v2-from-other-tab');
    controller.setValue('my draft');
    controller.syncExternal('v3-from-other-tab');
    expect(controller.value).toBe('my draft');
    controller.flush();
    expect(commits).toEqual(['my draft']);
  });

  it('onDirty fires per keystroke so the cross-tab guard can protect the entity', () => {
    let dirtyCalls = 0;
    const controller = createCommitController('', () => undefined, { onDirty: () => { dirtyCalls += 1; } });
    controller.setValue('a');
    controller.setValue('ab');
    expect(dirtyCalls).toBe(2);
  });

  it('dispose cancels a pending debounce without committing', () => {
    const commits: string[] = [];
    const controller = createCommitController('', value => commits.push(value));
    controller.setValue('draft');
    controller.dispose();
    vi.advanceTimersByTime(COMMIT_DEBOUNCE_MS * 2);
    expect(commits).toEqual([]);
  });

  it('pagehide flushes an in-debounce edit so reload cannot lose it', () => {
    const commits: string[] = [];
    const controller = createCommitController('old', value => commits.push(value));
    const target = new EventTarget();
    const unsubscribe = flushOnPageHide(controller, target);
    controller.setValue('typed 150ms before reload');
    target.dispatchEvent(new Event('pagehide'));
    expect(commits).toEqual(['typed 150ms before reload']);
    // Unsubscribed listeners no longer flush.
    controller.setValue('after unsubscribe');
    unsubscribe();
    target.dispatchEvent(new Event('pagehide'));
    expect(commits).toEqual(['typed 150ms before reload']);
  });
});

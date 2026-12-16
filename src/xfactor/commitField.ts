import { useEffect, useRef, useState } from 'react';

/**
 * CommitField — Blackbox editing without per-keystroke writes (M2).
 *
 * Typing mutates local draft state only. The workspace is patched on
 * commit: blur, Enter (single-line fields), or a 600ms debounce after
 * the last keystroke. `flush()` commits immediately and is wired to
 * unmount and incident switch so an edit can never be lost by leaving
 * the room mid-sentence. Commits carry commit-time `updatedAt`
 * semantics for sync; keystrokes never touch storage.
 */

export const COMMIT_DEBOUNCE_MS = 600;

export interface CommitController {
  /** Current draft value. */
  readonly value: string;
  /** True while the draft differs from the last committed value. */
  readonly dirty: boolean;
  /** Record a keystroke-level change; schedules a debounced commit. */
  setValue(next: string): void;
  /** Commit now (blur / Enter). No-op when clean. */
  commitNow(): void;
  /** Commit now if dirty (unmount / room switch). */
  flush(): void;
  /** Accept an external value (another tab, restore) when not dirty. */
  syncExternal(next: string): void;
  /** Cancel timers without committing (component teardown after flush). */
  dispose(): void;
}

export function createCommitController(
  initial: string,
  onCommit: (value: string) => void,
  options: { debounceMs?: number; onDirty?: () => void } = {},
): CommitController {
  const debounceMs = options.debounceMs ?? COMMIT_DEBOUNCE_MS;
  let committed = initial;
  let draft = initial;
  let timer: ReturnType<typeof setTimeout> | null = null;

  const clearTimer = () => {
    if (timer !== null) {
      clearTimeout(timer);
      timer = null;
    }
  };
  const commit = () => {
    clearTimer();
    if (draft === committed) return;
    committed = draft;
    onCommit(draft);
  };

  return {
    get value() { return draft; },
    get dirty() { return draft !== committed; },
    setValue(next: string) {
      draft = next;
      options.onDirty?.();
      clearTimer();
      if (draft !== committed) timer = setTimeout(commit, debounceMs);
    },
    commitNow: commit,
    flush: commit,
    syncExternal(next: string) {
      if (draft !== committed) return; // in-progress typing wins this round
      committed = next;
      draft = next;
    },
    dispose: clearTimer,
  };
}

/**
 * Flush pending edits when the page is being torn down (reload, tab
 * close, navigation). React unmount cleanups do not run on page
 * teardown, so without this an edit typed inside the debounce window
 * would be lost on reload. Returns an unsubscribe function.
 */
export function flushOnPageHide(
  controller: CommitController,
  target: Pick<EventTarget, 'addEventListener' | 'removeEventListener'> | undefined =
    typeof window !== 'undefined' ? window : undefined,
): () => void {
  if (!target) return () => undefined;
  const flush = () => controller.flush();
  target.addEventListener('pagehide', flush);
  target.addEventListener('beforeunload', flush);
  return () => {
    target.removeEventListener('pagehide', flush);
    target.removeEventListener('beforeunload', flush);
  };
}

/**
 * React binding for CommitController. `identity` identifies the edited
 * entity (incident id): when it changes, pending edits flush to the old
 * entity (through the old entity's commit function) before the draft
 * rebinds. Unmount flushes too.
 */
export function useCommittedField(
  identity: string,
  externalValue: string,
  onCommit: (value: string) => void,
  options: { onDirty?: () => void } = {},
): {
  value: string;
  setValue: (next: string) => void;
  commitNow: () => void;
} {
  const dirtyRef = useRef(options.onDirty);
  dirtyRef.current = options.onDirty;
  const boundRef = useRef<{ identity: string; controller: CommitController; commit: (value: string) => void } | null>(null);
  if (boundRef.current === null) {
    const bound = { identity, commit: onCommit, controller: null as unknown as CommitController };
    bound.controller = createCommitController(externalValue, value => bound.commit(value), {
      onDirty: () => dirtyRef.current?.(),
    });
    boundRef.current = bound;
  }
  const [, setRenderTick] = useState(0);

  useEffect(() => {
    const bound = boundRef.current!;
    if (bound.identity !== identity) {
      // Flush pending edits through the OLD entity's commit first.
      bound.controller.flush();
      bound.controller.dispose();
      const next = { identity, commit: onCommit, controller: null as unknown as CommitController };
      next.controller = createCommitController(externalValue, value => next.commit(value), {
        onDirty: () => dirtyRef.current?.(),
      });
      boundRef.current = next;
      setRenderTick(tick => tick + 1);
      return;
    }
    bound.commit = onCommit;
    bound.controller.syncExternal(externalValue);
  }, [identity, externalValue, onCommit]);

  useEffect(() => () => {
    boundRef.current?.controller.flush();
    boundRef.current?.controller.dispose();
  }, []);

  // Page teardown (reload / tab close) skips React unmount cleanups;
  // flush the bound controller on pagehide so in-debounce edits survive.
  useEffect(() => flushOnPageHide(boundRef.current!.controller), [identity]);

  const controller = boundRef.current.controller;
  return {
    value: controller.value,
    setValue: (next: string) => {
      controller.setValue(next);
      setRenderTick(tick => tick + 1);
    },
    commitNow: () => controller.commitNow(),
  };
}

import { Component, Suspense, lazy, useMemo, useState } from 'react';
import type { ComponentType, ErrorInfo, ReactNode } from 'react';
import { claimChunkAutoReload, isChunkLoadError, sessionStorageOrNull } from '../xfactor/roomError';

/**
 * Per-room error boundary (Phase 2, M15). A room that throws — most
 * importantly a lazy chunk that 404s after a deploy — degrades to a
 * Retry panel inside that room while every other room keeps working.
 * Chunk failures get one automatic reload (sessionStorage once-flag);
 * after that, Retry re-attempts the import without a full reload.
 */

interface BoundaryProps {
  label: string;
  onRetry: () => void;
  children: ReactNode;
}

interface BoundaryState {
  error: Error | null;
}

export class RoomErrorBoundary extends Component<BoundaryProps, BoundaryState> {
  state: BoundaryState = { error: null };

  static getDerivedStateFromError(error: Error): BoundaryState {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`xFactor.OS room "${this.props.label}" failed:`, error, info.componentStack);
    if (claimChunkAutoReload(error, sessionStorageOrNull())) {
      window.location.reload();
    }
  }

  render() {
    if (this.state.error) {
      const chunk = isChunkLoadError(this.state.error);
      return (
        <div className="xf-room-error" role="alert">
          <b>{this.props.label} DID NOT LOAD</b>
          <p>
            {chunk
              ? 'This room\'s code could not be fetched — usually a stale cache after an update. Retry loads it again without restarting the app.'
              : 'This room hit an unexpected error. Your workspace data is untouched; retry the room or keep working elsewhere.'}
          </p>
          <button onClick={this.props.onRetry}>RETRY {this.props.label}</button>
        </div>
      );
    }
    return this.props.children;
  }
}

/**
 * Lazy room shell: owns the lazy component instance so Retry can mint
 * a fresh import (React.lazy caches a rejected import forever, so
 * resetting boundary state alone would re-throw the same rejection).
 */
export function LazyRoom<P extends object>({
  label,
  load,
  fallback,
  children,
}: {
  label: string;
  load: () => Promise<{ default: ComponentType<P> }>;
  fallback: ReactNode;
  children: (Room: ComponentType<P>) => ReactNode;
}) {
  const [attempt, setAttempt] = useState(0);
  // eslint-disable-next-line react-hooks/exhaustive-deps -- attempt is the retry key
  const Room = useMemo(() => lazy(load), [attempt]);
  return (
    <RoomErrorBoundary key={attempt} label={label} onRetry={() => setAttempt(value => value + 1)}>
      <Suspense fallback={fallback}>{children(Room)}</Suspense>
    </RoomErrorBoundary>
  );
}

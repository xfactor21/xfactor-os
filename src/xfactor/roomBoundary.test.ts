import { describe, expect, it, vi } from 'vitest';
import type { ReactElement } from 'react';
import { RoomErrorBoundary } from '../components/RoomErrorBoundary';

function findButton(element: unknown): ReactElement<{ onClick: () => void }> | null {
  if (!element || typeof element !== 'object') return null;
  const el = element as ReactElement<{ children?: unknown; onClick?: () => void }>;
  if (el.type === 'button' && typeof el.props?.onClick === 'function') return el as ReactElement<{ onClick: () => void }>;
  const children = el.props?.children;
  const list = Array.isArray(children) ? children : [children];
  for (const child of list) {
    const found = findButton(child);
    if (found) return found;
  }
  return null;
}

describe('RoomErrorBoundary retry behavior (M15)', () => {
  it('derives error state from a thrown room error', () => {
    const error = new Error('room exploded');
    expect(RoomErrorBoundary.getDerivedStateFromError(error)).toEqual({ error });
  });

  it('renders a Retry action that invokes onRetry (fresh lazy import)', () => {
    const onRetry = vi.fn();
    const boundary = new RoomErrorBoundary({ label: 'BROWSER', onRetry, children: null });
    boundary.state = { error: new Error('Failed to fetch dynamically imported module') };
    const rendered = boundary.render();
    const button = findButton(rendered);
    expect(button).not.toBeNull();
    button!.props.onClick();
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders children untouched when there is no error', () => {
    const boundary = new RoomErrorBoundary({ label: 'FILES', onRetry: () => undefined, children: 'room-content' });
    expect(boundary.render()).toBe('room-content');
  });

  it('componentDidCatch contains chunk errors without throwing in a non-browser env', () => {
    const boundary = new RoomErrorBoundary({ label: 'FILES', onRetry: () => undefined, children: null });
    const consoleSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => boundary.componentDidCatch(new Error('Loading chunk 9 failed'), { componentStack: '' })).not.toThrow();
    consoleSpy.mockRestore();
  });
});

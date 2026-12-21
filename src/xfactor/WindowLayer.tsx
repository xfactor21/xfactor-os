import { useRef, useState, type ReactNode } from 'react';
import { Minus, X } from 'lucide-react';
import type { WindowRect } from './domain';
import {
  moveWindowRect, resizeWindowRect, windowsByZ, type FloatingWindow,
} from './windowManager';

/**
 * Floating window layer (Phase 4 windowed mode).
 *
 * Windows render above the spatial surfaces (their own stacking
 * context, outside SpatialRoomProvider), so a Plasma/Matter
 * recast can never strand or duplicate them. Dragging reuses the
 * M3 transient-commit pattern: pointermove updates local preview
 * state only; the rect commits once on pointerup. While a recast
 * is in flight (`recasting`), drags pause — titlebars ignore
 * pointerdown until the material settles.
 *
 * Minimized windows collapse to chips above the Hotwire bar;
 * clicking a chip restores and focuses the window.
 */

interface DragState {
  id: string;
  mode: 'move' | 'resize';
  startX: number;
  startY: number;
  startRect: WindowRect;
  preview: WindowRect;
}

export default function WindowLayer({
  windows,
  recasting,
  bounds,
  onFocus,
  onMinimize,
  onRestore,
  onClose,
  onRectCommit,
  renderContent,
}: {
  windows: FloatingWindow[];
  recasting: boolean;
  bounds: { width: number; height: number };
  onFocus: (id: string) => void;
  onMinimize: (id: string) => void;
  onRestore: (id: string) => void;
  onClose: (id: string) => void;
  onRectCommit: (id: string, rect: WindowRect) => void;
  renderContent: (win: FloatingWindow) => ReactNode;
}) {
  const [drag, setDrag] = useState<DragState | null>(null);
  const dragRef = useRef<DragState | null>(null);

  function beginDrag(event: React.PointerEvent, win: FloatingWindow, mode: 'move' | 'resize') {
    if (recasting) return; // recast pauses window drag
    if ((event.target as HTMLElement).closest('button')) return;
    event.preventDefault();
    onFocus(win.id);
    const state: DragState = {
      id: win.id, mode,
      startX: event.clientX, startY: event.clientY,
      startRect: win.rect, preview: win.rect,
    };
    dragRef.current = state;
    setDrag(state);
    try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* pointer already released */ }
  }

  function moveDrag(event: React.PointerEvent) {
    const state = dragRef.current;
    if (!state) return;
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    const preview = state.mode === 'move'
      ? moveWindowRect(state.startRect, dx, dy, bounds)
      : resizeWindowRect(state.startRect, dx, dy, bounds);
    const next = { ...state, preview };
    dragRef.current = next;
    setDrag(next);
  }

  function endDrag(commit: boolean) {
    const state = dragRef.current;
    dragRef.current = null;
    setDrag(null);
    if (state && commit) onRectCommit(state.id, state.preview);
  }

  const visible = windowsByZ(windows.filter(w => !w.minimized));
  const minimized = windows.filter(w => w.minimized);
  const focusedId = visible.length ? visible[visible.length - 1].id : null;

  return <>
    <div className="xf-window-layer" aria-label="Floating windows">
      {visible.map(win => {
        const rect = drag?.id === win.id ? drag.preview : win.rect;
        return <section
          key={win.id}
          className={`xf-window ${win.id === focusedId ? 'is-focused' : ''} ${drag?.id === win.id ? 'is-dragging' : ''}`}
          role="dialog"
          aria-label={win.title}
          data-window-id={win.id}
          style={{ left: rect.x, top: rect.y, width: rect.w, height: rect.h, zIndex: 40 + win.z }}
          onPointerDown={() => onFocus(win.id)}
        >
          <div
            className="xf-window-titlebar"
            onPointerDown={event => beginDrag(event, win, 'move')}
            onPointerMove={moveDrag}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
          >
            <span className="xf-window-title">{win.title}</span>
            <span className="xf-window-kind">{win.kind.toUpperCase()}</span>
            <button aria-label={`Minimize ${win.title}`} title="Minimize to rail" onClick={() => onMinimize(win.id)}><Minus size={12}/></button>
            <button aria-label={`Close ${win.title}`} title="Close window" onClick={() => onClose(win.id)}><X size={12}/></button>
          </div>
          <div className="xf-window-body">{renderContent(win)}</div>
          <div
            className="xf-window-resize"
            role="separator"
            aria-label={`Resize ${win.title}`}
            onPointerDown={event => beginDrag(event, win, 'resize')}
            onPointerMove={moveDrag}
            onPointerUp={() => endDrag(true)}
            onPointerCancel={() => endDrag(false)}
          />
        </section>;
      })}
    </div>
    {minimized.length > 0 && <div className="xf-window-rail" aria-label="Minimized windows">
      {minimized.map(win => <button key={win.id} className="xf-window-chip" onClick={() => onRestore(win.id)} title={`Restore ${win.title}`}>
        <span>{win.title}</span><small>{win.kind.toUpperCase()}</small>
      </button>)}
    </div>}
  </>;
}

import type { Position } from './domain';

/**
 * Floor drag sessions (Phase 2, M3).
 *
 * A drag mutates transient preview state only: `move()` returns the
 * clamped preview position and never touches the workspace, so a
 * pointermove storm costs zero normalize/localStorage work. `end()`
 * commits exactly once. Clamping uses the measured card size (with the
 * rotated bounding box) against the floor bounds, so a card can never
 * be dragged past any edge — at any viewport width.
 */

export interface DragBounds {
  /** Card width as a percentage of floor width (rotated bounding box). */
  cardWidthPct: number;
  /** Card height as a percentage of floor height (rotated bounding box). */
  cardHeightPct: number;
}

/** Bounding-box percentages for a card of the given pixel size, rotated. */
export function rotatedCardBoundsPct(
  cardWidthPx: number,
  cardHeightPx: number,
  floorWidthPx: number,
  floorHeightPx: number,
  rotationDeg: number,
): DragBounds {
  const radians = Math.abs(rotationDeg) * Math.PI / 180;
  const cos = Math.cos(radians);
  const sin = Math.sin(radians);
  const boxWidthPx = cardWidthPx * cos + cardHeightPx * sin;
  const boxHeightPx = cardWidthPx * sin + cardHeightPx * cos;
  return {
    cardWidthPct: floorWidthPx > 0 ? (boxWidthPx / floorWidthPx) * 100 : 100,
    cardHeightPct: floorHeightPx > 0 ? (boxHeightPx / floorHeightPx) * 100 : 100,
  };
}

/** Clamp a candidate top-left position so the whole card stays on the floor. */
export function clampDragPosition(candidate: Pick<Position, 'x' | 'y'>, bounds: DragBounds): Pick<Position, 'x' | 'y'> {
  const maxX = Math.max(0, 100 - bounds.cardWidthPct);
  const maxY = Math.max(0, 100 - bounds.cardHeightPct);
  return {
    x: Math.min(maxX, Math.max(0, candidate.x)),
    y: Math.min(maxY, Math.max(0, candidate.y)),
  };
}

export interface DragSession {
  readonly id: string;
  /** Current transient preview position (never committed until end()). */
  readonly preview: Pick<Position, 'x' | 'y'>;
  readonly moved: boolean;
  /** Pointer moved: returns the new clamped preview. Commits nothing. */
  move(clientX: number, clientY: number): Pick<Position, 'x' | 'y'>;
  /** Pointer released: commits the final position exactly once. */
  end(): Pick<Position, 'x' | 'y'>;
  /** Pointer cancelled: abandons the drag without committing. */
  cancel(): void;
}

export function createDragSession(options: {
  id: string;
  startClientX: number;
  startClientY: number;
  startPosition: Pick<Position, 'x' | 'y'>;
  floorWidthPx: number;
  floorHeightPx: number;
  bounds: DragBounds;
  onCommit: (id: string, position: Pick<Position, 'x' | 'y'>) => void;
}): DragSession {
  let preview = clampDragPosition(options.startPosition, options.bounds);
  let moved = false;
  let finished = false;
  return {
    id: options.id,
    get preview() { return preview; },
    get moved() { return moved; },
    move(clientX: number, clientY: number) {
      if (finished) return preview;
      const dxPct = options.floorWidthPx > 0 ? ((clientX - options.startClientX) / options.floorWidthPx) * 100 : 0;
      const dyPct = options.floorHeightPx > 0 ? ((clientY - options.startClientY) / options.floorHeightPx) * 100 : 0;
      preview = clampDragPosition({ x: options.startPosition.x + dxPct, y: options.startPosition.y + dyPct }, options.bounds);
      moved = moved || preview.x !== options.startPosition.x || preview.y !== options.startPosition.y;
      return preview;
    },
    end() {
      if (!finished) {
        finished = true;
        if (moved) options.onCommit(options.id, preview);
      }
      return preview;
    },
    cancel() {
      finished = true;
    },
  };
}

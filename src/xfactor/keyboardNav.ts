import type { Position } from './domain';
import { clampDragPosition, type DragBounds } from './drag';

/**
 * Keyboard-first navigation (Phase 4).
 *
 * Pure geometry + key mapping for the Floor keyboard loop:
 * arrows move card focus spatially, Enter opens, Space toggles
 * multi-select, Alt+arrows nudge the focused card (Shift = coarse
 * 5% steps), P piles the selection, number keys 1–0 switch rooms,
 * `?` opens help, Ctrl+Z undoes. The shell applies the M9
 * editable guards before any of this fires.
 */

export type ArrowDirection = 'up' | 'down' | 'left' | 'right';

export const NUDGE_STEP_PCT = 1;
export const NUDGE_COARSE_PCT = 5;

/** Room order for number keys 1–0 (0 = tenth room). */
export const ROOM_NUMBER_KEYS = [
  'deck', 'piles', 'signal', 'vault', 'tape',
  'trash', 'fabrix', 'files', 'browser', 'terminal',
] as const;

export type NumberRoom = (typeof ROOM_NUMBER_KEYS)[number];

/** Map a digit key ('1'–'9', '0') to its room, or null. */
export function roomForNumberKey(key: string): NumberRoom | null {
  if (!/^[0-9]$/.test(key)) return null;
  const index = key === '0' ? 9 : Number(key) - 1;
  return ROOM_NUMBER_KEYS[index] ?? null;
}

/**
 * Spatial focus movement: from the current card, pick the nearest
 * card in the arrow direction. Score = primary-axis distance +
 * 2× perpendicular distance, so mostly-aligned cards win; ties
 * break by id for determinism. Returns null when nothing lies in
 * that direction (focus stays).
 */
export function nextFocusId(
  currentId: string,
  direction: ArrowDirection,
  positions: Record<string, Position>,
  candidateIds: string[],
): string | null {
  const current = positions[currentId];
  if (!current) return candidateIds[0] ?? null;
  let best: { id: string; score: number } | null = null;
  for (const id of candidateIds) {
    if (id === currentId) continue;
    const pos = positions[id];
    if (!pos) continue;
    const dx = pos.x - current.x;
    const dy = pos.y - current.y;
    let primary: number;
    let perpendicular: number;
    switch (direction) {
      case 'right': primary = dx; perpendicular = Math.abs(dy); break;
      case 'left': primary = -dx; perpendicular = Math.abs(dy); break;
      case 'down': primary = dy; perpendicular = Math.abs(dx); break;
      case 'up': primary = -dy; perpendicular = Math.abs(dx); break;
    }
    if (primary <= 0) continue;
    const score = primary + 2 * perpendicular;
    if (!best || score < best.score || (score === best.score && id < best.id)) {
      best = { id, score };
    }
  }
  return best?.id ?? null;
}

/** First focus target when entering the Floor: topmost-leftmost card. */
export function initialFocusId(positions: Record<string, Position>, candidateIds: string[]): string | null {
  let best: { id: string; y: number; x: number } | null = null;
  for (const id of candidateIds) {
    const pos = positions[id];
    if (!pos) continue;
    if (!best || pos.y < best.y || (pos.y === best.y && (pos.x < best.x || (pos.x === best.x && id < best.id)))) {
      best = { id, y: pos.y, x: pos.x };
    }
  }
  return best?.id ?? candidateIds[0] ?? null;
}

/** Nudge a card position by one step in a direction, clamped to the floor. */
export function nudgePosition(
  position: Position,
  direction: ArrowDirection,
  coarse: boolean,
  bounds: DragBounds,
): Position {
  const step = coarse ? NUDGE_COARSE_PCT : NUDGE_STEP_PCT;
  const delta = {
    right: { x: step, y: 0 },
    left: { x: -step, y: 0 },
    down: { x: 0, y: step },
    up: { x: 0, y: -step },
  }[direction];
  const clamped = clampDragPosition({ x: position.x + delta.x, y: position.y + delta.y }, bounds);
  return { ...position, ...clamped };
}

export function arrowDirection(key: string): ArrowDirection | null {
  switch (key) {
    case 'ArrowRight': return 'right';
    case 'ArrowLeft': return 'left';
    case 'ArrowDown': return 'down';
    case 'ArrowUp': return 'up';
    default: return null;
  }
}

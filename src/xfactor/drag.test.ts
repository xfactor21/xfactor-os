import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { clampDragPosition, createDragSession, rotatedCardBoundsPct } from './drag';

const CARD = { width: 220, height: 150 };
const FLOOR_HEIGHT = 560;

describe('drag sessions (M3)', () => {
  it('pointermove commits nothing; release commits exactly once', () => {
    const commits: Array<{ id: string; x: number; y: number }> = [];
    const bounds = rotatedCardBoundsPct(CARD.width, CARD.height, 1600, FLOOR_HEIGHT, 0);
    const session = createDragSession({
      id: 'i1', startClientX: 100, startClientY: 100,
      startPosition: { x: 20, y: 20 }, floorWidthPx: 1600, floorHeightPx: FLOOR_HEIGHT, bounds,
      onCommit: (id, position) => commits.push({ id, ...position }),
    });
    for (let step = 1; step <= 50; step += 1) {
      session.move(100 + step * 8, 100 + step * 4);
    }
    expect(commits).toEqual([]);
    const final = session.end();
    expect(commits).toHaveLength(1);
    expect(commits[0]).toMatchObject({ id: 'i1', x: final.x, y: final.y });
    // A second end() is a no-op: still exactly one commit.
    session.end();
    expect(commits).toHaveLength(1);
  });

  it('a drag that never moves does not commit; cancel never commits', () => {
    const commits: unknown[] = [];
    const bounds = rotatedCardBoundsPct(CARD.width, CARD.height, 1600, FLOOR_HEIGHT, 0);
    const still = createDragSession({
      id: 'i1', startClientX: 0, startClientY: 0, startPosition: { x: 20, y: 20 },
      floorWidthPx: 1600, floorHeightPx: FLOOR_HEIGHT, bounds, onCommit: () => commits.push(1),
    });
    still.end();
    const cancelled = createDragSession({
      id: 'i1', startClientX: 0, startClientY: 0, startPosition: { x: 20, y: 20 },
      floorWidthPx: 1600, floorHeightPx: FLOOR_HEIGHT, bounds, onCommit: () => commits.push(1),
    });
    cancelled.move(500, 300);
    cancelled.cancel();
    cancelled.end();
    expect(commits).toEqual([]);
  });

  it('cards cannot be dragged past any floor edge at 900px and 1600px widths', () => {
    for (const floorWidth of [900, 1600]) {
      const bounds = rotatedCardBoundsPct(CARD.width, CARD.height, floorWidth, FLOOR_HEIGHT, 0);
      const session = createDragSession({
        id: 'i1', startClientX: 0, startClientY: 0, startPosition: { x: 50, y: 50 },
        floorWidthPx: floorWidth, floorHeightPx: FLOOR_HEIGHT, bounds, onCommit: () => undefined,
      });
      const farRight = session.move(floorWidth * 3, FLOOR_HEIGHT * 3);
      expect(farRight.x + bounds.cardWidthPct).toBeLessThanOrEqual(100);
      expect(farRight.y + bounds.cardHeightPct).toBeLessThanOrEqual(100);
      const farLeft = session.move(-floorWidth * 3, -FLOOR_HEIGHT * 3);
      expect(farLeft.x).toBe(0);
      expect(farLeft.y).toBe(0);
    }
  });

  it('rotated cards clamp by their bounding box, not their layout size', () => {
    const straight = rotatedCardBoundsPct(CARD.width, CARD.height, 1600, FLOOR_HEIGHT, 0);
    const rotated = rotatedCardBoundsPct(CARD.width, CARD.height, 1600, FLOOR_HEIGHT, 45);
    expect(rotated.cardWidthPct).toBeGreaterThan(straight.cardWidthPct);
    expect(rotated.cardHeightPct).toBeGreaterThan(straight.cardHeightPct);
    const clamped = clampDragPosition({ x: 100, y: 100 }, rotated);
    expect(clamped.x).toBeCloseTo(100 - rotated.cardWidthPct);
    expect(clamped.y).toBeCloseTo(100 - rotated.cardHeightPct);
  });

  it('floor cards disable touch scrolling so touch drags move cards', () => {
    const css = readFileSync(new URL('./xfactor.css', import.meta.url), 'utf8');
    const shardRule = css.match(/\.xf-shard\{[^}]*\}/)?.[0] ?? '';
    expect(shardRule).toContain('touch-action:none');
  });
});

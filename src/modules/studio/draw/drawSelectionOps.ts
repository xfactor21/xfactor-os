import type { DrawEngine } from './DrawEngine';

/**
 * Draw selection/layer transforms (Phase 3, M8).
 *
 * These operations used to live in a DOM enhancer that patched
 * DrawEngine constructors and injected toolbar buttons. They are
 * now plain functions over the engine instance DrawPaint already
 * owns, called from React buttons and a React-scoped keyboard
 * handler. Behavior is unchanged: nudge (1px, Shift = 10px), flip,
 * selection-to-layer, clear selection, duplicate layer, merge down.
 */

type Selection = NonNullable<DrawEngine['selection']>;
type InternalLayer = { meta: { id: string; name: string; opacity: number; blendMode: string; locked: boolean }; canvas: HTMLCanvasElement };
type InternalEngine = {
  width: number;
  height: number;
  layers: InternalLayer[];
  activeLayerId: string;
  selection: Selection | null;
  activeLayer: () => InternalLayer | null;
  addLayer: (name?: string, snapshot?: boolean) => string;
  duplicateLayer: (id: string) => void;
  composite: () => void;
  pushHistory: () => void;
  onLayersChange: (() => void) | null;
  onHistoryChange: (() => void) | null;
};

function internal(engine: DrawEngine): InternalEngine {
  return engine as unknown as InternalEngine;
}

function clippedPixels(engine: InternalEngine, selection: Selection, layer: InternalLayer) {
  const temp = document.createElement('canvas');
  temp.width = engine.width;
  temp.height = engine.height;
  const ctx = temp.getContext('2d')!;
  ctx.drawImage(layer.canvas, 0, 0);
  ctx.globalCompositeOperation = 'destination-in';
  ctx.drawImage(selection.maskCanvas, 0, 0);
  return temp;
}

function eraseSelection(layer: InternalLayer, selection: Selection) {
  const ctx = layer.canvas.getContext('2d')!;
  ctx.save();
  ctx.globalCompositeOperation = 'destination-out';
  ctx.drawImage(selection.maskCanvas, 0, 0);
  ctx.restore();
}

function shiftedMask(engine: InternalEngine, selection: Selection, dx: number, dy: number) {
  const mask = document.createElement('canvas');
  mask.width = engine.width;
  mask.height = engine.height;
  mask.getContext('2d')!.drawImage(selection.maskCanvas, dx, dy);
  return mask;
}

export function nudgeSelection(engine: DrawEngine, dx: number, dy: number): boolean {
  const eng = internal(engine);
  const selection = eng.selection;
  const layer = eng.activeLayer();
  if (!selection || !layer || layer.meta.locked) return false;

  const b = selection.bounds;
  const safeDx = Math.max(-b.x, Math.min(eng.width - (b.x + b.w), dx));
  const safeDy = Math.max(-b.y, Math.min(eng.height - (b.y + b.h), dy));
  if (!safeDx && !safeDy) return true;

  eng.pushHistory();
  const pixels = clippedPixels(eng, selection, layer);
  eraseSelection(layer, selection);
  layer.canvas.getContext('2d')!.drawImage(pixels, safeDx, safeDy);
  eng.selection = {
    maskCanvas: shiftedMask(eng, selection, safeDx, safeDy),
    bounds: { x: b.x + safeDx, y: b.y + safeDy, w: b.w, h: b.h },
  };
  eng.composite();
  eng.onHistoryChange?.();
  return true;
}

export function flipSelection(engine: DrawEngine, axis: 'horizontal' | 'vertical'): void {
  const eng = internal(engine);
  const selection = eng.selection;
  const layer = eng.activeLayer();
  if (!selection || !layer || layer.meta.locked) return;

  eng.pushHistory();
  const pixels = clippedPixels(eng, selection, layer);
  eraseSelection(layer, selection);
  const b = selection.bounds;
  const ctx = layer.canvas.getContext('2d')!;
  ctx.save();
  if (axis === 'horizontal') {
    ctx.translate(2 * b.x + b.w, 0);
    ctx.scale(-1, 1);
  } else {
    ctx.translate(0, 2 * b.y + b.h);
    ctx.scale(1, -1);
  }
  ctx.drawImage(pixels, 0, 0);
  ctx.restore();

  const mask = document.createElement('canvas');
  mask.width = eng.width;
  mask.height = eng.height;
  const mctx = mask.getContext('2d')!;
  mctx.save();
  if (axis === 'horizontal') {
    mctx.translate(2 * b.x + b.w, 0);
    mctx.scale(-1, 1);
  } else {
    mctx.translate(0, 2 * b.y + b.h);
    mctx.scale(1, -1);
  }
  mctx.drawImage(selection.maskCanvas, 0, 0);
  mctx.restore();
  eng.selection = { maskCanvas: mask, bounds: { ...b } };
  eng.composite();
  eng.onHistoryChange?.();
}

export function selectionToLayer(engine: DrawEngine): void {
  const eng = internal(engine);
  const selection = eng.selection;
  const source = eng.activeLayer();
  if (!selection || !source) return;

  const pixels = clippedPixels(eng, selection, source);
  eng.addLayer(`${source.meta.name} selection`);
  const target = eng.activeLayer();
  if (!target) return;
  target.canvas.getContext('2d')!.drawImage(pixels, 0, 0);
  eng.composite();
  eng.onLayersChange?.();
}

export function clearSelectedPixels(engine: DrawEngine): void {
  const eng = internal(engine);
  const selection = eng.selection;
  const layer = eng.activeLayer();
  if (!selection || !layer || layer.meta.locked) return;
  eng.pushHistory();
  eraseSelection(layer, selection);
  eng.composite();
  eng.onHistoryChange?.();
}

export function mergeDown(engine: DrawEngine): void {
  const eng = internal(engine);
  const idx = eng.layers.findIndex((layer) => layer.meta.id === eng.activeLayerId);
  if (idx <= 0) return;
  const top = eng.layers[idx];
  const bottom = eng.layers[idx - 1];
  if (top.meta.locked || bottom.meta.locked) return;

  eng.pushHistory();
  const ctx = bottom.canvas.getContext('2d')!;
  ctx.save();
  ctx.globalAlpha = top.meta.opacity;
  ctx.globalCompositeOperation = (top.meta.blendMode === 'normal' ? 'source-over' : top.meta.blendMode) as GlobalCompositeOperation;
  ctx.drawImage(top.canvas, 0, 0);
  ctx.restore();
  eng.layers.splice(idx, 1);
  eng.activeLayerId = bottom.meta.id;
  eng.composite();
  eng.onLayersChange?.();
}

export function duplicateActiveLayer(engine: DrawEngine): void {
  const eng = internal(engine);
  eng.duplicateLayer(eng.activeLayerId);
}

export type DrawProAction =
  | 'left' | 'right' | 'up' | 'down'
  | 'flip-h' | 'flip-v' | 'selection-layer'
  | 'clear-selection' | 'duplicate-layer' | 'merge-down';

export function runDrawProAction(engine: DrawEngine, action: DrawProAction): void {
  switch (action) {
    case 'left': nudgeSelection(engine, -1, 0); break;
    case 'right': nudgeSelection(engine, 1, 0); break;
    case 'up': nudgeSelection(engine, 0, -1); break;
    case 'down': nudgeSelection(engine, 0, 1); break;
    case 'flip-h': flipSelection(engine, 'horizontal'); break;
    case 'flip-v': flipSelection(engine, 'vertical'); break;
    case 'selection-layer': selectionToLayer(engine); break;
    case 'clear-selection': clearSelectedPixels(engine); break;
    case 'duplicate-layer': duplicateActiveLayer(engine); break;
    case 'merge-down': mergeDown(engine); break;
  }
}

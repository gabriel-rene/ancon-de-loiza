import { afterEach, describe, expect, it, vi } from 'vitest';
import { paintConcreteHeight } from './textures';

/** A stand-in 2D canvas that only records the rectangles painted on it (node has no canvas). */
function stubCanvas() {
  const rects: { w: number; h: number }[] = [];
  const ctx = { fillStyle: '', fillRect: (_x: number, _y: number, w: number, h: number) => rects.push({ w, h }) };
  vi.stubGlobal('document', { createElement: () => ({ width: 0, height: 0, getContext: () => ctx }) });
  return rects;
}

afterEach(() => vi.unstubAllGlobals());

describe('concrete relief', () => {
  it('has no form-board lines: the ramp is poured in 1 m boxes, and a line across the tile breaks at every box (pavers)', () => {
    const rects = stubCanvas();
    const c = paintConcreteHeight();
    const full = rects.filter((r) => r.w >= c.width && r.h < c.height);   // a strip across the whole tile
    expect(full).toEqual([]);
  });

  it('keeps the fine pits, so the slab is not dead flat', () => {
    const rects = stubCanvas();
    paintConcreteHeight();
    expect(rects.filter((r) => r.w <= 2 && r.h <= 2).length).toBeGreaterThan(1000);
  });
});

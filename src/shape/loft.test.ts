import { describe, expect, it } from 'vitest';
import { loft, type Ring } from './loft';
import { place, roundRect, superRing } from './rings';
import { flippedEdges, hasNaN, openEdges, signedVolume, splitNormalShare, tris } from './testing';

const N = 16;
const ring = (i: number, crease = false): Ring => ({ pts: place(superRing(0.3, 0.2, 2.5, N), [i * 0.1, 0, 0], [0, 1, 0], [0, 0, 1]), crease });
const rings = (crease?: number) => Array.from({ length: 9 }, (_, i) => ring(i, i === crease));

describe('loft', () => {
  it('lofts a closed, outward-facing, smooth solid with flat caps', () => {
    const cap = loft(rings(), { capStart: 'flat', capEnd: 'flat' });
    expect(cap.index).not.toBeNull(); expect(hasNaN(cap)).toBe(false);
    expect(openEdges(cap)).toBe(0); expect(flippedEdges(cap)).toBe(0); expect(signedVolume(cap)).toBeGreaterThan(0);
    expect(splitNormalShare(cap)).toBeLessThan(0.3);                  // only the two cap rims
    expect(cap.getAttribute('uv')).toBeUndefined();
  });

  it('normals face out', () => {
    const g = loft(rings(), { capStart: 'flat', capEnd: 'flat' }), p = g.getAttribute('position'), n = g.getAttribute('normal');
    for (let i = 0; i < p.count; i++) {
      const out = n.getY(i) * p.getY(i) + n.getZ(i) * p.getZ(i), end = Math.abs(n.getX(i));
      if (end < 0.99) expect(out).toBeGreaterThan(0);
    }
  });

  it('a crease ring raises splitNormalShare and stays closed', () => {
    const smooth = loft(rings(), { capStart: 'flat', capEnd: 'flat' }), creased = loft(rings(4), { capStart: 'flat', capEnd: 'flat' });
    expect(splitNormalShare(creased)).toBeGreaterThan(splitNormalShare(smooth));
    expect(openEdges(creased)).toBe(0); expect(flippedEdges(creased)).toBe(0);
    expect(tris(creased)).toBe(tris(smooth));
  });

  it("'open' ends leave exactly two open loops", () => {
    const g = loft(rings());
    expect(tris(g)).toBe(8 * N * 2);
    expect(openEdges(g)).toBe(2 * N);
    const p = g.getAttribute('position'), ends = new Set<number>();
    for (let i = 0; i < p.count; i++) ends.add(Math.round(p.getX(i) * 100));
    expect(flippedEdges(g)).toBe(0);
    expect(ends.size).toBe(9);
  });

  it("'point' closes with one vertex", () => {
    const open = loft(rings(), { capStart: 'open', capEnd: 'open' }), g = loft(rings(), { capStart: 'point', capEnd: 'point' });
    expect(g.getAttribute('position').count).toBe(open.getAttribute('position').count + 2);
    expect(tris(g)).toBe(tris(open) + 2 * N);
    expect(openEdges(g)).toBe(0); expect(flippedEdges(g)).toBe(0); expect(signedVolume(g)).toBeGreaterThan(0);
    expect(splitNormalShare(g)).toBe(0);
    expect(hasNaN(g)).toBe(false);
  });
});

describe('ring makers', () => {
  it('roundRect and superRing return n centred points on the right outline', () => {
    const r = roundRect(1, 0.5, 0.1, 16);
    expect(r).toHaveLength(16);
    for (const [x, y] of r) { expect(Math.abs(x)).toBeLessThanOrEqual(0.5 + 1e-9); expect(Math.abs(y)).toBeLessThanOrEqual(0.25 + 1e-9); }
    expect(Math.max(...r.map((q) => q[0]))).toBeCloseTo(0.5); expect(Math.max(...r.map((q) => q[1]))).toBeCloseTo(0.25);
    const s = superRing(0.3, 0.2, 2.5, 16);
    expect(s).toHaveLength(16);
    for (const [x, y] of s) expect(Math.abs(x / 0.3) ** 2.5 + Math.abs(y / 0.2) ** 2.5).toBeCloseTo(1);
    expect(roundRect(1, 1, 5, 12).every(([x, y]) => Number.isFinite(x) && Number.isFinite(y))).toBe(true);   // radius clamped
  });
  it('place maps ring coordinates onto u and v from the origin', () => {
    expect(place([[1, 2]], [1, 1, 1], [1, 0, 0], [0, 0, 2])).toEqual([[2, 1, 5]]);
  });
});

import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { flippedEdges, hasNaN, openEdges, signedVolume, splitNormalShare, tris } from '../shape/testing';
import { CAR_PARTS, CAR_TRIS, SILHOUETTES, type Detail } from './carKit';
import { buildVintage, vintageFenders } from './carVintage';
import { DIMS, rearOverhang } from './models';
import { buildWheel, WHEEL_TRIS } from './wheels';

const MODELS = ['modelT', 'modelA'] as const;
const TIERS: Detail[] = ['hi', 'lo'];
const ends = (m: (typeof MODELS)[number]) => { const d = DIMS[m], wb2 = d.wheelbase / 2; return { xn: wb2 + d.front, xt: -(wb2 + rearOverhang(d)) }; };

describe('buildVintage (Look §8: Model T and Model A)', () => {
  for (const m of MODELS) for (const detail of TIERS) test(`${m} ${detail}: budget, paint bounds, smooth paint, dust`, () => {
    const g = buildVintage(m, detail), d = DIMS[m], s = SILHOUETTES[m], { xn, xt } = ends(m), paint = g.paint;
    expect(CAR_PARTS.reduce((n, p) => n + tris(g[p]), 0)).toBeLessThanOrEqual(CAR_TRIS[detail]);
    for (const p of CAR_PARTS) expect(hasNaN(g[p]), p).toBe(false);

    // the paint fills the model's size: length, width, height ± 0.03
    paint.computeBoundingBox();
    const b = paint.boundingBox!;
    expect(Math.abs(b.max.x - xn)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(b.min.x - xt)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(b.max.z - b.min.z - d.width)).toBeLessThanOrEqual(0.03);
    expect(Math.abs(b.max.y - d.height)).toBeLessThanOrEqual(0.03);

    // indexed with smooth normals (Look normals rule)
    expect(paint.index).not.toBeNull();
    expect(splitNormalShare(paint)).toBeLessThan(0.25);

    // the dust: white paint, falling to dust at the sill over 0.25 m
    const pos = paint.getAttribute('position'), col = paint.getAttribute('color');
    expect(col.count).toBe(pos.count);
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - s.sill) / 0.25));
      expect(col.getX(i)).toBeCloseTo(0.8 + 0.2 * t, 4); expect(col.getY(i)).toBeCloseTo(0.76 + 0.24 * t, 4); expect(col.getZ(i)).toBeCloseTo(0.68 + 0.32 * t, 4);
    }
  });

  for (const m of MODELS) for (const detail of TIERS) test(`${m} ${detail}: four closed fenders, clear above the wheels`, () => {
    const d = DIMS[m], f = vintageFenders(m, detail), wb2 = d.wheelbase / 2;
    expect(f.length).toBe(4);
    for (const g of f) {
      expect(openEdges(g)).toBe(0);
      expect(flippedEdges(g)).toBe(0);
      expect(signedVolume(g)).toBeGreaterThan(0);   // faces out
      const p = g.getAttribute('position');
      let near = Infinity;
      for (let i = 0; i < p.count; i++) for (const cx of [-wb2, wb2]) near = Math.min(near, Math.hypot(p.getX(i) - cx, p.getY(i) - d.wheelR) - d.wheelR);
      expect(near).toBeGreaterThanOrEqual(0.03);
    }
  });

  test('hi has more triangles than lo; the spoked wheels stay in the wheel budget', () => {
    const n = (m: (typeof MODELS)[number], dt: Detail) => { const g = buildVintage(m, dt); return CAR_PARTS.reduce((a, p) => a + tris(g[p]), 0); };
    for (const m of MODELS) expect(n(m, 'hi'), m).toBeGreaterThan(n(m, 'lo'));
    for (const k of ['wood', 'wire'] as const) expect(tris(buildWheel('hi', k)), k).toBeLessThanOrEqual(WHEEL_TRIS.hi);
  });

  test('the body clears the wheels: nothing of the paint stands in a tyre', () => {
    for (const m of MODELS) {
      const d = DIMS[m], p = buildVintage(m, 'hi').paint.getAttribute('position'), wb2 = d.wheelbase / 2, v = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        for (const cx of [-wb2, wb2]) {
          const inTyre = Math.hypot(v.x - cx, v.y - d.wheelR) < d.wheelR && Math.abs(Math.abs(v.z) - d.track) < 0.06;
          expect(inTyre, `${m} ${v.toArray().map((x) => x.toFixed(3))}`).toBe(false);
        }
      }
    }
  });
});

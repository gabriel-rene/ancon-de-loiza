import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import type { CarModel } from '../data/eras';
import { flippedEdges, hasNaN, openEdges, signedVolume, splitNormalShare, tris } from '../shape/testing';
import { bodyTop, buildShell, roofLine, shape3d } from './carBody';
import { buildCar, CAR_PARTS, CAR_TRIS, SILHOUETTES, UNDER_Y, type Detail } from './carKit';
import { DIMS, rearOverhang } from './models';

const MODERN: CarModel[] = ['sedan50', 'publico', 'sedan70', 'wagon70', 'tvVan', 'sedan80', 'compact80', 'suv20', 'hatch20'];
const TIERS: Detail[] = ['hi', 'lo'];
const ends = (m: CarModel) => { const d = DIMS[m], wb2 = d.wheelbase / 2; return { xn: wb2 + d.front, xt: -(wb2 + rearOverhang(d)) }; };
const bounds = (g: THREE.BufferGeometry) => { g.computeBoundingBox(); return g.boundingBox!; };

/** Groups of triangles that share a welded vertex. */
function islands(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position'), ix = g.index!, id = new Map<string, number>(), parent: number[] = [];
  const find = (a: number): number => { while (parent[a] !== a) a = parent[a] = parent[parent[a]]; return a; };
  const at = (i: number) => {
    const k = `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;
    let v = id.get(k);
    if (v === undefined) { v = parent.length; parent.push(v); id.set(k, v); }
    return v;
  };
  for (let t = 0; t < ix.count; t += 3) { const a = find(at(ix.getX(t))); parent[find(at(ix.getX(t + 1)))] = a; parent[find(at(ix.getX(t + 2)))] = a; }
  return new Set(parent.map((_, i) => find(i))).size;
}

describe('the side profile in three dimensions', () => {
  test('shape3d fills every number; the 1950s are round, the 1980s crisp', () => {
    for (const m of MODERN) for (const v of Object.values(shape3d(SILHOUETTES[m]))) expect(Number.isFinite(v), m).toBe(true);
    expect(shape3d(SILHOUETTES.sedan50)).toEqual({ noseTaper: 0.82, tailTaper: 0.86, taperLen: 0.7, corner: 0.16, tumble: 0.06, crown: 0.05, lean: 0.1, pinch: 0 });
    expect(shape3d(SILHOUETTES.publico)).toEqual(shape3d(SILHOUETTES.sedan50));
    expect(shape3d(SILHOUETTES.sedan70)).toEqual({ noseTaper: 0.93, tailTaper: 0.93, taperLen: 0.45, corner: 0.06, tumble: 0.04, crown: 0.02, lean: 0.12, pinch: 0.025 });
    expect(shape3d(SILHOUETTES.wagon70)).toEqual(shape3d(SILHOUETTES.sedan70));
    expect(shape3d(SILHOUETTES.tvVan)).toEqual({ noseTaper: 0.9, tailTaper: 0.98, taperLen: 0.4, corner: 0.07, tumble: 0.02, crown: 0.03, lean: 0.04, pinch: 0 });
    expect(shape3d(SILHOUETTES.sedan80)).toEqual({ noseTaper: 0.92, tailTaper: 0.94, taperLen: 0.45, corner: 0.04, tumble: 0.05, crown: 0.015, lean: 0.14, pinch: 0 });
    expect(shape3d(SILHOUETTES.compact80)).toEqual(shape3d(SILHOUETTES.sedan80));
    expect(shape3d(SILHOUETTES.suv20)).toEqual({ noseTaper: 0.86, tailTaper: 0.9, taperLen: 0.6, corner: 0.1, tumble: 0.07, crown: 0.03, lean: 0.13, pinch: 0 });
    expect(shape3d(SILHOUETTES.hatch20)).toEqual(shape3d(SILHOUETTES.suv20));
  });
  test('bodyTop runs tail, deck, belt, hood, nose; roofLine exists only over the cabin', () => {
    for (const m of MODERN) {
      const d = DIMS[m], s = SILHOUETTES[m], { xn, xt } = ends(m);
      expect(bodyTop(s, d, xn), m).toBeCloseTo(s.noseY, 6);
      expect(bodyTop(s, d, xn - 0.14), m).toBeCloseTo(s.hoodY, 6);
      expect(bodyTop(s, d, (s.c0 + s.c1) / 2), m).toBe(s.belt);
      if (s.c0 - s.bw > xt + 0.01) expect(bodyTop(s, d, xt), m).toBeCloseTo(s.tailY, 6);
      expect(roofLine(s, (s.c0 + s.c1) / 2), m).toBe(s.roof);
      expect(roofLine(s, s.c1 + s.ws / 2), m).toBeCloseTo((s.roof + s.belt) / 2, 6);
      expect(roofLine(s, s.c1 + s.ws + 0.01), m).toBeNull();
      expect(roofLine(s, s.c0 - s.bw - 0.01), m).toBeNull();
    }
  });
});

describe('lofted modern cars (buildCar)', () => {
  for (const m of MODERN) for (const detail of TIERS) test(`${m} ${detail}: budget, smooth paint, bounds, profile, arches, glass`, () => {
    const g = buildCar(m, detail), d = DIMS[m], s = SILHOUETTES[m], k = shape3d(s), { xn, xt } = ends(m), paint = g.paint;
    expect(CAR_PARTS.reduce((n, p) => n + tris(g[p]), 0)).toBeLessThanOrEqual(CAR_TRIS[detail]);
    expect(paint.index).not.toBeNull(); expect(hasNaN(paint)).toBe(false); expect(splitNormalShare(paint)).toBeLessThan(0.2);

    // paint bounds
    const b = bounds(paint), pos = paint.getAttribute('position'), nor = paint.getAttribute('normal');
    expect(Math.abs(b.min.x - xt)).toBeLessThanOrEqual(0.02); expect(Math.abs(b.max.x - xn)).toBeLessThanOrEqual(0.02);
    expect(Math.abs(b.max.y - (s.roof + k.crown))).toBeLessThanOrEqual(0.02);
    expect(Math.abs(Math.max(b.max.z, -b.min.z) - d.width / 2)).toBeLessThanOrEqual(0.02);
    expect(b.min.y).toBeGreaterThanOrEqual(UNDER_Y - 0.01);

    // profile kept: the centre line of every upward face lies on the deck / hood line or on the cabin's line, plus the crown
    let top = 0;
    for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i)) >= 0.05 || nor.getY(i) <= 0.5) continue;
      const x = pos.getX(i), y = pos.getY(i), roof = roofLine(s, x);
      const off = Math.min(Math.abs(y - (bodyTop(s, d, x) + k.crown)), roof === null ? Infinity : Math.abs(y - (roof + k.crown)));
      expect(off, `x ${x.toFixed(3)} y ${y.toFixed(3)}`).toBeLessThanOrEqual(0.04);
      top++;
    }
    expect(top).toBeGreaterThanOrEqual(detail === 'hi' ? 30 : 10);

    // the dust: white paint, falling to dust at the sill over 0.25 m
    const col = paint.getAttribute('color');
    expect(col).toBeDefined();
    for (let i = 0; i < pos.count; i++) {
      const t = Math.min(1, Math.max(0, (pos.getY(i) - s.sill) / 0.25));
      expect(col.getX(i)).toBeCloseTo(0.8 + 0.2 * t, 4); expect(col.getY(i)).toBeCloseTo(0.76 + 0.24 * t, 4); expect(col.getZ(i)).toBeCloseTo(0.68 + 0.32 * t, 4);
    }

    // every glass vertex is inside the paint's bounds
    const gb = bounds(g.glass);
    expect(b.clone().expandByScalar(1e-4).containsBox(gb)).toBe(true);
    if (detail === 'lo') return;

    // hi: the wheel arches are open
    for (const sx of [-1, 1]) for (let i = 0; i < pos.count; i++) {
      if (Math.abs(pos.getZ(i)) <= d.width / 2 - 0.2) continue;
      expect(Math.hypot(pos.getX(i) - sx * d.wheelbase / 2, pos.getY(i) - d.wheelR)).toBeGreaterThanOrEqual(d.wheelR + 0.04);
    }
    // hi: windshield, back window and two sides (a van: windshield and two cab doors)
    expect(islands(g.glass)).toBeGreaterThanOrEqual(s.glass0 !== undefined ? 3 : 4);
  });
});

describe('buildShell', () => {
  test('lists of indexed pieces per part; the body and the cabin are sound shells', () => {
    for (const m of MODERN) for (const detail of TIERS) {
      const shell = buildShell(DIMS[m], SILHOUETTES[m], detail), id = `${m} ${detail}`;
      for (const p of CAR_PARTS) for (const g of shell[p]) { expect(g.index, id).not.toBeNull(); expect(hasNaN(g), id).toBe(false); }
      expect(shell.paint.length, id).toBeGreaterThanOrEqual(2);
      expect(shell.glass.length, id).toBeGreaterThanOrEqual(1);
      const [body, cabin] = shell.paint;                                   // the two lofts come first
      expect(flippedEdges(body), id).toBe(0); expect(flippedEdges(cabin), id).toBe(0);
      expect(signedVolume(body), id).toBeGreaterThan(1);                   // faces out
      if (detail === 'lo') expect(openEdges(body), id).toBe(0);            // no cut-outs on the far tier
      else expect(openEdges(body), id).toBeGreaterThan(0);
    }
  });
  test('the far tier takes far fewer triangles than the near one', () => {
    const n = (m: CarModel, dt: Detail) => { const sh = buildShell(DIMS[m], SILHOUETTES[m], dt); return CAR_PARTS.reduce((a, p) => a + sh[p].reduce((x, g) => x + tris(g), 0), 0); };
    for (const m of MODERN) expect(n(m, 'lo') * 3, m).toBeLessThan(n(m, 'hi'));
  });
});

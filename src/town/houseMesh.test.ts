import { describe, expect, test } from 'vitest';
import { finish, FRAME_INSET, makeBuilders, triangleCount, type Footprint } from '../infrastructure/parts';
import { buildHouse, HOUSE, HOUSE_TRIANGLES } from './houseMesh';
import { toLocal } from './layout';
import type { House, HouseLook } from './town';

const fp: Footprint = { c: [10, -4], yaw: 0.7, hx: 4, hz: 3 };
const slope = (x: number) => 1 + 0.05 * x;
const one = (look: HouseLook) => { const b = makeBuilders(); buildHouse(b, { id: 'x', look, fp, paint: 0x6f9f98 } as House, slope); return finish(b); };

describe('house', () => {
  test('materials per look', () => {
    expect(Object.keys(one('hut')).sort()).toEqual(['thatch', 'wood']);
    expect(Object.keys(one('wood')).sort()).toEqual(['wood', 'zinc']);
    expect(Object.keys(one('concrete')).sort()).toEqual(['concrete', 'iron']);
  });
  test(`at most ${HOUSE_TRIANGLES} triangles`, () => {
    for (const look of ['hut', 'wood', 'concrete'] as const) {
      const n = Object.values(one(look)).reduce((s, g) => s + triangleCount(g!), 0);
      expect(n, look).toBeLessThanOrEqual(HOUSE_TRIANGLES);
    }
  });
  test('stays inside its footprint plus the eaves; reaches into the ground; roof above the walls', () => {
    for (const look of ['hut', 'wood', 'concrete'] as const) {
      let yMin = Infinity, yMax = -Infinity;
      for (const g of Object.values(one(look))) {
        const p = g!.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const [lx, lz] = toLocal(fp, p.getX(i), p.getZ(i));
          expect(Math.abs(lx), look).toBeLessThanOrEqual(fp.hx + 1);
          expect(Math.abs(lz), look).toBeLessThanOrEqual(fp.hz + 1);
          yMin = Math.min(yMin, p.getY(i)); yMax = Math.max(yMax, p.getY(i));
        }
      }
      const low = Math.min(...[[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([sx, sz]) =>
        slope(fp.c[0] + Math.cos(fp.yaw) * sx * fp.hx + Math.sin(fp.yaw) * sz * fp.hz)));   // ground at the lowest corner
      expect(yMin, look).toBeLessThan(low);
      expect(yMax - yMin, look).toBeGreaterThan(HOUSE.wall[look]);
    }
  });
  const shape = (look: HouseLook, mat: 'zinc' | 'thatch', f: Footprint) => {
    const b = makeBuilders(); buildHouse(b, { id: 'x', look, fp: f, paint: 0x6f9f98 } as House, () => 0);
    const p = finish(b)[mat]!.attributes.position, v: { lx: number; lz: number; y: number }[] = [];
    for (let i = 0; i < p.count; i++) { const [lx, lz] = toLocal(f, p.getX(i), p.getZ(i)); v.push({ lx, lz, y: p.getY(i) }); }
    const yMax = Math.max(...v.map((q) => q.y)), yMin = Math.min(...v.map((q) => q.y));
    return { v, yMax, yMin, top: v.filter((q) => q.y > yMax - 0.05), low: v.filter((q) => q.y < yMin + 0.05),
      ext: (k: 'lx' | 'lz') => Math.max(...v.map((q) => q[k])) - Math.min(...v.map((q) => q[k])) };
  };
  const fp2: Footprint = { c: [3, 8], yaw: -0.4, hx: 5, hz: 3 };
  test('wood roof: ridge along the long side, sloping down to the eaves', () => {
    const r = shape('wood', 'zinc', fp2);
    expect(r.ext('lx')).toBeCloseTo(2 * fp2.hx + 2 * HOUSE.eave, 0);
    expect(r.ext('lz')).toBeCloseTo(2 * fp2.hz + 2 * HOUSE.eave, 0);
    for (const q of r.top) expect(Math.abs(q.lz)).toBeLessThan(0.3);
    for (const q of r.low) expect(Math.abs(q.lz)).toBeGreaterThan(fp2.hz + HOUSE.eave - 0.3);
    expect(r.yMin + HOUSE.wall.wood + HOUSE.zoco.wood).toBeLessThan(r.yMax + HOUSE.wall.wood + HOUSE.zoco.wood);   // sanity
    expect(r.yMin).toBeLessThan(HOUSE.zoco.wood + HOUSE.wall.wood);   // eave dips below the wall top
    expect(r.yMax).toBeGreaterThan(HOUSE.zoco.wood + HOUSE.wall.wood);
  });
  test('hut roof: apex over the centre above the walls, lowest at the overhang corners', () => {
    const r = shape('hut', 'thatch', fp2);
    for (const q of r.top) { expect(Math.abs(q.lx)).toBeLessThan(0.1); expect(Math.abs(q.lz)).toBeLessThan(0.1); }
    expect(r.yMax).toBeGreaterThan(HOUSE.zoco.hut + HOUSE.wall.hut);
    const rim = r.low.filter((q) => Math.abs(q.lx) > 0.1 || Math.abs(q.lz) > 0.1);   // the cone's base-cap centre sits at the base level too
    expect(rim.length).toBeGreaterThan(0);
    for (const q of rim) { expect(Math.abs(q.lx)).toBeGreaterThan(fp2.hx); expect(Math.abs(q.lz)).toBeGreaterThan(fp2.hz); }
  });
  test('Look 4b §10: 320 triangles per look, and each look carries fascia, frames and round stilts', () => {
    expect(HOUSE_TRIANGLES).toBe(320);
    const tri = (look: HouseLook) => Object.values(one(look)).reduce((n, g) => n + triangleCount(g!), 0);
    expect(tri('hut')).toBeGreaterThan(160); expect(tri('wood')).toBeGreaterThan(160); expect(tri('concrete')).toBeGreaterThan(100);
  });
  const local = (look: HouseLook, mat: 'wood' | 'thatch' | 'concrete') => {
    const p = one(look)[mat]!.attributes.position, v: { lx: number; lz: number; y: number }[] = [];
    for (let i = 0; i < p.count; i++) { const [lx, lz] = toLocal(fp, p.getX(i), p.getZ(i)); v.push({ lx, lz, y: p.getY(i) }); }
    return v;
  };
  test('stilts are round (six sides), not square posts', () => {
    for (const look of ['hut', 'wood'] as const) {
      const b = makeBuilders(); buildHouse(b, { id: 'x', look, fp, paint: 0x6f9f98 } as House, () => 0);   // flat ground: all four feet at one height
      const p = finish(b).wood!.attributes.position, v: { lx: number; lz: number; y: number }[] = [];
      for (let i = 0; i < p.count; i++) { const [lx, lz] = toLocal(fp, p.getX(i), p.getZ(i)); v.push({ lx, lz, y: p.getY(i) }); }
      const yMin = Math.min(...v.map((q) => q.y));
      const feet = new Set(v.filter((q) => q.y < yMin + 0.01).map((q) => `${q.lx.toFixed(3)},${q.lz.toFixed(3)}`));
      expect(feet.size, look).toBeGreaterThanOrEqual(24);   // 4 stilts x 6 rim points (a box post has 4)
    }
  });
  test('the door frame stands 5 cm proud of the leaf (the leaf is set into it)', () => {
    for (const [look, mat] of [['hut', 'wood'], ['wood', 'wood'], ['concrete', 'concrete']] as const) {
      const v = local(look, mat), front = -fp.hx - 0.055 - FRAME_INSET;   // the leaf's face is 5.5 cm out from the wall
      expect(v.some((q) => Math.abs(q.lx - front) < 0.005), look).toBe(true);
    }
  });
  test('wood house: a fascia board hangs under each eave edge', () => {
    const v = local('wood', 'wood');
    expect(Math.max(...v.map((q) => Math.abs(q.lz)))).toBeGreaterThan(fp.hz + HOUSE.eave - 0.1);
  });
  test('hut: a thicker thatch edge hangs below the roof rim', () => {
    const r = shape('hut', 'thatch', fp2);   // flat ground: the wall top is at zoco + wall; the cone's rim sits 0.15 m below it
    expect(r.yMin).toBeLessThan(HOUSE.zoco.hut + HOUSE.wall.hut - 0.2);
  });
});

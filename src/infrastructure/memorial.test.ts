import { Box3, Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { PAD, padFrame, type LandingPad } from '../terrain/landingPads';
import { rectsOverlap, toLocal } from '../town/layout';
import { buildMemorial, MEMORIAL, memorialFootprint } from './memorial';
import { corners, finish, makeBuilders, toWorld, triangleCount } from './parts';
import { stationLayout } from './station';

const pad: LandingPad = { side: 'east', shore: [0, 0], inland: [1, 0], lateral: [0, 1], hInland: 1.2, shoreY: PAD.shoreY };
const dry: (x: number, z: number) => boolean = () => true;

describe('the memorial at the landing', () => {
  test('lean: the bulbs are the only glow, ≤ 2500 triangles in all', () => {
    const b = makeBuilders(); buildMemorial(b, memorialFootprint(pad, 1), 0, () => 0.4); const parts = finish(b);
    expect(triangleCount(parts.glow!)).toBe(MEMORIAL.bulbs * 8);
    const all = Object.values(parts).reduce((n, g) => n + triangleCount(g!), 0);
    expect(all).toBeLessThanOrEqual(2500);
  });
  for (const up of [1, -1] as const) test(`up = ${up}: hull under water, posts ≤ 3.8 m, within 6 m of the footprint centre`, () => {
    const f = memorialFootprint(pad, up), b = makeBuilders(); buildMemorial(b, f, 0, () => 0.4); const parts = finish(b);
    const box = new Box3();
    for (const g of Object.values(parts)) { g!.computeBoundingBox(); box.union(g!.boundingBox!); }
    expect(box.min.y).toBeGreaterThanOrEqual(-0.6);
    expect(box.max.y).toBeLessThanOrEqual(3.8);
    for (const [x, z] of [[box.min.x, box.min.z], [box.max.x, box.max.z]]) {
      expect(Math.abs(x - f.c[0])).toBeLessThanOrEqual(6);
      expect(Math.abs(z - f.c[1])).toBeLessThanOrEqual(6);
    }
  });
  for (const up of [1, -1] as const) test(`up = ${up}: downstream of the ramp, clear of the pad and of the museum house and yard`, () => {
    const f = memorialFootprint(pad, up);
    expect(Math.sign(padFrame(pad, ...f.c)[1])).toBe(-up);
    for (const [x, z] of corners(f)) expect(Math.abs(padFrame(pad, x, z)[1])).toBeGreaterThan(PAD.halfWidth);
    const l = stationLayout(pad, 'museum', true, up, dry), y = l.yard!;
    for (const o of [l.house!, y.buren, y.vivero, y.container, y.curb]) expect(rectsOverlap(f, o, 0.5)).toBe(false);
  });
  test('a dark car: above the wheels, every car colour but the red tail lights is near-black (the glass too)', () => {
    // At golden hour a lighter glass band (0x36414c) caught the sun and read as a pickup's box (Task 11 art pass).
    // The car's box in footprint-local space (memorial.ts car(): lx 0.15, 1.62 wide, 3.6 long, wheels r 0.29, on the deck at MEMORIAL.deck).
    const f = memorialFootprint(pad, 1), b = makeBuilders(); buildMemorial(b, f, 0, () => 0.4);
    const iron = finish(b).iron!, p = iron.attributes.position, c = iron.attributes.color;
    let lightest = 0, tail = 0, n = 0;
    for (let k = 0; k < p.count; k++) {
      const [lx, lz] = toLocal(f, p.getX(k), p.getZ(k));
      if (p.getY(k) <= MEMORIAL.deck + 2 * 0.29 + 0.01 || Math.abs(lx - 0.15) > 0.82 || Math.abs(lz) > 1.85) continue;   // the car above its wheels only
      const r = c.getX(k), g = c.getY(k), bl = c.getZ(k);
      if (r > 3 * Math.max(g, bl) && r > 0.05) {   // red: must be a tail light, on the car's rear face
        expect(lz, 'red only on the rear face').toBeLessThan(-1.75); tail++; continue;
      }
      n++; lightest = Math.max(lightest, r, g, bl);
    }
    expect(tail).toBeGreaterThan(0);
    expect(n).toBeGreaterThan(50);
    expect(lightest).toBeGreaterThan(0);
    expect(lightest).toBeLessThan(0.03);
  });
  test('the walkway\'s legs reach sloping ground at its inland end', () => {
    // Ground rising 0.3 m per metre inland (a = x on this pad): the walkway's far end is well above the deck.
    const f = memorialFootprint(pad, 1), g = (x: number) => 0.3 * x, b = makeBuilders(); buildMemorial(b, f, 0, g);
    const wood = finish(b).wood!, p = wood.attributes.position, v = new Vector3();
    const [ex] = toWorld(f, f.hx + 2.8, 0);
    let lowest = Infinity;
    for (let k = 0; k < p.count; k++) { v.fromBufferAttribute(p, k); if (v.x > ex - 0.3) lowest = Math.min(lowest, v.y); }
    expect(lowest).toBeLessThanOrEqual(g(ex));
  });
});

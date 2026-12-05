import { describe, expect, test } from 'vitest';
import { CLEAR_INLAND } from '../ancon/geometry';
import { PAD, padFrame, padPoint, type LandingPad } from '../terrain/landingPads';
import { rectsOverlap } from '../town/layout';
import { LANDING_CLEARING } from '../vegetation/masks';
import { buildMuseumYard, museumYard } from './museum';
import { corners, finish, makeBuilders, triangleCount, type Footprint } from './parts';
import { stationLayout } from './station';

const pad: LandingPad = { side: 'east', shore: [0, 0], inland: [1, 0], lateral: [0, 1], hInland: 1.2, shoreY: PAD.shoreY };
const dry: (x: number, z: number) => boolean = () => true;

describe('museum yard', () => {
  for (const up of [1, -1] as const) test(`up = ${up}: on dry ground, inside the clearing, nothing overlaps`, () => {
    const house = stationLayout(pad, 'museum', true, up, dry).house!, y = museumYard(pad, up, house, dry);
    const items = [y.buren, y.vivero, y.container];
    const [cx, cz] = padPoint(pad, CLEAR_INLAND, 0);
    for (const f of items) {
      expect(corners(f).every(([x, z]) => dry(x, z))).toBe(true);
      for (const [x, z] of corners(f)) {
        expect(Math.hypot(x - cx, z - cz)).toBeLessThanOrEqual(LANDING_CLEARING[0]);
        const [a, v] = padFrame(pad, x, z);
        expect(Math.abs(v) > PAD.halfWidth + 1 || a > PAD.length + 1).toBe(true);
      }
      expect(Math.sign(padFrame(pad, ...f.c)[1])).toBe(up);
      expect(rectsOverlap(f, house)).toBe(false);
    }
    for (let i = 0; i < items.length; i++) for (let j = i + 1; j < items.length; j++) expect(rectsOverlap(items[i], items[j], 0.25)).toBe(false);
  });
  test('the yard slides inland off wet ground with the rest', () => {
    const house = stationLayout(pad, 'museum', true, 1, dry).house!, wet: (x: number, z: number) => boolean = (x) => x > -1;
    const y = museumYard(pad, 1, house, wet);
    for (const f of [y.buren, y.vivero, y.container] as Footprint[]) for (const [x, z] of corners(f)) expect(wet(x, z)).toBe(true);
  });
  test('the curb runs the yard wall\'s length on the street side', () => {
    const house = stationLayout(pad, 'museum', true, 1, dry).house!, { curb } = museumYard(pad, 1, house, dry);
    expect(curb.hx).toBeCloseTo(house.hx);
    expect(curb.yaw).toBeCloseTo(house.yaw);
    // The street lies on the ramp side (−up) of the house: the curb is nearer the pad axis than the house's front edge.
    expect(Math.abs(padFrame(pad, ...curb.c)[1])).toBeLessThan(Math.abs(padFrame(pad, ...house.c)[1]) - house.hz + 0.2);
  });
  test('lean geometry; the candle flame is the only glow', () => {
    const house = stationLayout(pad, 'museum', true, 1, dry).house!;
    const b = makeBuilders(); buildMuseumYard(b, museumYard(pad, 1, house, dry), () => 1); const parts = finish(b);
    expect(parts.glow).toBeDefined(); expect(triangleCount(parts.glow!)).toBeLessThanOrEqual(8);
    expect(parts.sign).toBeUndefined(); expect(parts.thatch).toBeUndefined();
    const tris = Object.values(parts).reduce((n, g) => n + triangleCount(g!), 0);
    expect(tris).toBeLessThanOrEqual(3500);
  });
});

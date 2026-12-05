import { describe, expect, test } from 'vitest';
import { ERAS } from '../data/eras';
import { PAD, padFrame, type LandingPad } from '../terrain/landingPads';
import { toLocal } from '../town/layout';
import { memorialFootprint } from '../infrastructure/memorial';
import { type Footprint } from '../infrastructure/parts';
import { stationLayout } from '../infrastructure/station';
import { neighbourSpots, WEIGHT_SHIFT } from './neighbours';

const pad: LandingPad = { side: 'east', shore: [0, 0], inland: [1, 0], lateral: [0, 1], hInland: 1.2, shoreY: PAD.shoreY };
const dry: (x: number, z: number) => boolean = () => true;
const ups = [1, -1] as const;
/** Is the world point (x, z) inside `f` grown by `m` metres? */
const inside = (f: Footprint, x: number, z: number, m = 0) => { const [lx, lz] = toLocal(f, x, z); return Math.abs(lx) <= f.hx + m && Math.abs(lz) <= f.hz + m; };

describe('neighbourSpots', () => {
  for (const up of ups) {
    const zs = -up as 1 | -1, layout = stationLayout(pad, 'museum', true, up, dry), house = layout.house!;
    const ns = neighbourSpots(house, zs, 8, 7);

    test(`up = ${up}: eight spots, nobody within 0.7 m of another`, () => {
      expect(ns).toHaveLength(8);
      for (let i = 0; i < 8; i++) for (let j = i + 1; j < 8; j++) expect(Math.hypot(ns[i].x - ns[j].x, ns[i].z - ns[j].z)).toBeGreaterThanOrEqual(0.7);
    });
    test(`up = ${up}: a figure with no spot found throws a clear error instead of standing at an undefined spot`, () => {
      expect(() => neighbourSpots(house, zs, 8, 7, 0)).toThrow(/neighbours: no spot on the street for figure 0/);
    });
    test(`up = ${up}: on the street, 1.2–4 m out from the yard wall and within 3 m of the gate`, () => {
      for (const n of ns) {
        const [lx, lz] = toLocal(house, n.x, n.z), out = zs * lz - house.hz;
        expect(out).toBeGreaterThanOrEqual(1.2 - 0.02); expect(out).toBeLessThanOrEqual(4.02);
        expect(Math.abs(lx - (house.hx - 1.2))).toBeLessThanOrEqual(3.01);
      }
    });
    test(`up = ${up}: nobody inside the house, the yard wall, the curb, the yard items or the memorial; none on the ramp`, () => {
      const y = layout.yard!, solids = [house, y.curb, y.buren, y.vivero, y.container, memorialFootprint(pad, up)];
      for (const seed of [1, 7, 31, 902]) for (const n of neighbourSpots(house, zs, 8, seed)) {
        for (const f of solids) expect(inside(f, n.x, n.z, 0.3)).toBe(false);
        const [a, v] = padFrame(pad, n.x, n.z);
        expect(Math.abs(v) > PAD.halfWidth + 1 || a > PAD.length + 1).toBe(true);
      }
    });
    test(`up = ${up}: most face the house, two or three face each other`, () => {
      const cx = house.c[0], cz = house.c[1];
      const toHouse = ns.filter((n) => { const dx = cx - n.x, dz = cz - n.z; return (Math.sin(n.yaw) * dx + Math.cos(n.yaw) * dz) / Math.hypot(dx, dz) > Math.cos(1.2); });
      expect(toHouse.length).toBeGreaterThanOrEqual(5);
      const facing = (a: number, b: number) => {
        const dx = ns[b].x - ns[a].x, dz = ns[b].z - ns[a].z;
        return (Math.sin(ns[a].yaw) * dx + Math.cos(ns[a].yaw) * dz) / Math.hypot(dx, dz) > Math.cos(0.4);
      };
      const mutual = new Set<number>();
      for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) if (a !== b && facing(a, b) && facing(b, a)) { mutual.add(a); mutual.add(b); }
      expect(mutual.size).toBeGreaterThanOrEqual(2); expect(mutual.size).toBeLessThanOrEqual(3);
    });
    test(`up = ${up}: deterministic; lower tiers show a prefix of the same eight`, () => {
      expect(neighbourSpots(house, zs, 8, 7)).toEqual(ns);
      expect(neighbourSpots(house, zs, 4, 7)).toEqual(ns.slice(0, 4));
      expect(neighbourSpots(house, zs, 6, 7)).toEqual(ns.slice(0, 6));
      expect(neighbourSpots(house, zs, 8, 8)).not.toEqual(ns);
    });
  }
  test('generic figures in modern dress, about half women, each with a phase in [0, 1)', () => {
    const house = stationLayout(pad, 'museum', true, 1, dry).house!, ns = neighbourSpots(house, -1, 8, 7);
    expect(ns.filter((n) => n.look.female).length).toBeGreaterThanOrEqual(3);
    expect(ns.filter((n) => n.look.female).length).toBeLessThanOrEqual(5);
    expect(new Set(ns.map((n) => n.look.colors.torso)).size).toBeGreaterThan(3);
    for (const n of ns) { expect(n.phase).toBeGreaterThanOrEqual(0); expect(n.phase).toBeLessThan(1); }
  });
  test('the weight shift has a period of 5–8 s and stays small', () => {
    const house = stationLayout(pad, 'museum', true, 1, dry).house!;
    for (const n of neighbourSpots(house, -1, 8, 7)) {
      const s = WEIGHT_SHIFT(n.phase);
      expect(s.period).toBeGreaterThanOrEqual(5); expect(s.period).toBeLessThanOrEqual(8);
      expect(s.yaw).toBeLessThanOrEqual(0.08);
    }
  });
  test('only the 2024 era has the museum station, so World mounts the neighbours nowhere else', () => {
    expect(ERAS.filter((e) => e.infrastructure.station.value === 'museum').map((e) => e.id)).toEqual(['2024']);
  });
});

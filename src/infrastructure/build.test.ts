import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { crossingGeometry, landingClearings, waterAt } from '../ancon/geometry';
import { ERAS, getEra } from '../data/eras';
import geo from '../data/geo/loiza.json';
import type { GeoBundle } from '../data/geo/types';
import { sampleField, WATER } from '../terrain/fields';
import { landingPadsFor, placementFields } from '../terrain/placementFields';
import { rectsOverlap } from '../town/layout';
import { LANDING_CLEARING } from '../vegetation/masks';
import { buildInfrastructure, drawCalls, LIMITS, triangles } from './build';
import { MEMORIAL, memorialFootprint } from './memorial';
import { corners, triangleCount } from './parts';
import { bridgeWay, eraRoads } from './roads';
import { upstreamSign } from './station';

const G = geo as unknown as GeoBundle;
const input = (e: (typeof ERAS)[number]) => {
  const bank = e.river.bankOffset.value, f = placementFields(bank);
  return {
    infra: e.infrastructure, pads: landingPadsFor(bank), roads: eraRoads(G, e), bridgeWay: bridgeWay(G),
    groundAt: (x: number, z: number) => sampleField(f, f.height, x, z),
    landAt: (x: number, z: number) => waterAt(f, x, z) === WATER.LAND,
    dryAt: (x: number, z: number) => waterAt(f, x, z) === WATER.LAND && sampleField(f, f.shore, x, z) >= 2,
    waterAt: (x: number, z: number) => waterAt(f, x, z),
  };
};

describe('one era of infrastructure', () => {
  test('LIMITS: 12 draw calls, 70000 triangles (Look §4)', () => expect(LIMITS).toEqual({ drawCalls: 12, triangles: 70000 }));
  for (const e of ERAS) test(`${e.id}: within budget; buildings inside the plant-free clearing`, () => {
    const i = input(e), o = buildInfrastructure(i);
    expect(drawCalls(o)).toBeLessThanOrEqual(LIMITS.drawCalls);
    expect(triangles(o)).toBeLessThanOrEqual(LIMITS.triangles);
    expect(o.roads.length).toBeGreaterThan(0);
    expect(o.roads.map((r) => r.surface).sort()).toEqual([...new Set(i.roads.story.map((r) => r.surface))].sort());
    const f = placementFields(e.river.bankOffset.value), [clear] = landingClearings(crossingGeometry(f));
    const s = o.station, fps = [s.house, s.bar, s.canopy, s.shelter, e.infrastructure.neighbourHouse.value ? s.neighbour : null];
    for (const fp of fps) if (fp) for (const [x, z] of corners(fp)) {
      expect(Math.hypot(x - clear[0], z - clear[1]), `${e.id}`).toBeLessThanOrEqual(LANDING_CLEARING[0]);
      expect(i.dryAt(x, z), `${e.id} corner on dry ground`).toBe(true);
    }
  });
  test('2024: the museum without the bar, canopy or lettering; yard on dry ground in the clearing', () => {
    const e = getEra('2024'), i = input(e), o = buildInfrastructure(i);
    expect(o.parts.thatch).toBeUndefined();
    expect(o.parts.sign).toBeUndefined();
    expect(o.parts.glow).toBeDefined();
    const f = placementFields(e.river.bankOffset.value), [clear] = landingClearings(crossingGeometry(f)), y = o.station.yard!;
    for (const fp of [y.buren, y.vivero, y.container]) for (const [x, z] of corners(fp)) {
      expect(Math.hypot(x - clear[0], z - clear[1])).toBeLessThanOrEqual(LANDING_CLEARING[0]);
      expect(i.dryAt(x, z)).toBe(true);
    }
  });
  test('2024: the memorial (its bulbs in the glow part) within LIMITS, clear of the station; no glow in 1986', () => {
    const e = getEra('2024'), i = input(e), o = buildInfrastructure(i);
    expect(triangleCount(o.parts.glow!)).toBeGreaterThanOrEqual(MEMORIAL.bulbs * 8);
    expect(drawCalls(o)).toBeLessThanOrEqual(LIMITS.drawCalls);
    expect(triangles(o)).toBeLessThanOrEqual(LIMITS.triangles);
    const m = memorialFootprint(i.pads[0], upstreamSign(i.pads[0], i.bridgeWay)), s = o.station, y = s.yard!;
    for (const fp of [s.house!, y.buren, y.vivero, y.container, y.curb]) expect(rectsOverlap(m, fp, 0.5)).toBe(false);
    expect(buildInfrastructure(input(getEra('1986'))).parts.glow).toBeUndefined();
  });
  test('the museum house walls are painted lighter than the 1980s ones', () => {
    // Area-weighted mean luminance of the concrete triangles on the house's walls: centroid on the house footprint and
    // between the yard wall's top (≈ 1.45 m over the ground) and the fascia (≈ 3.04 m). Non-indexed: 3 vertices a triangle.
    const mean = (id: '1986' | '2024') => {
      const i = input(getEra(id)), o = buildInfrastructure(i), g = o.parts.concrete!, p = g.attributes.position, c = g.attributes.color;
      const h = o.station.house!, gmax = Math.max(...[...corners(h), h.c].map(([x, z]) => i.groundAt(x, z)));
      const a = new Vector3(), b = new Vector3(), d = new Vector3(), m = new Vector3();
      let l = 0, w = 0;
      for (let k = 0; k < p.count; k += 3) {
        a.fromBufferAttribute(p, k); b.fromBufferAttribute(p, k + 1); d.fromBufferAttribute(p, k + 2);
        m.copy(a).add(b).add(d).divideScalar(3).sub(new Vector3(h.c[0], gmax, h.c[1]));
        const lx = m.x * Math.cos(h.yaw) - m.z * Math.sin(h.yaw), lz = m.x * Math.sin(h.yaw) + m.z * Math.cos(h.yaw);
        if (Math.abs(lx) > h.hx + 0.4 || Math.abs(lz) > h.hz + 0.4 || m.y < 1.6 || m.y > 2.9) continue;
        b.sub(a); d.sub(a);
        const area = b.cross(d).length() / 2;
        l += area * (0.2126 * c.getX(k) + 0.7152 * c.getY(k) + 0.0722 * c.getZ(k)); w += area;
      }
      expect(w).toBeGreaterThan(20);   // the walls, not a stray piece
      return l / w;
    };
    expect(mean('2024')).toBeGreaterThan(mean('1986') + 0.03);
  });
  test('deterministic', () => {
    const a = buildInfrastructure(input(getEra('1975'))), b = buildInfrastructure(input(getEra('1975')));
    expect(triangles(a)).toBe(triangles(b));
    expect(Array.from(a.parts.concrete!.attributes.position.array)).toEqual(Array.from(b.parts.concrete!.attributes.position.array));
  });
});

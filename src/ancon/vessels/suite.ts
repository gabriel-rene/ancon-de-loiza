import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { ERAS, type VesselKind } from '../../data/eras';
import { deckLayout, vesselSpec } from '../spec';
import { hasNaN } from '../../shape/testing';
import { BUILD_STATS, type VesselPart } from './common';
import { buildVessel, TRI_BUDGET } from './index';
import { tris } from '../testing';
export const bounds = (parts: VesselPart[]) => {
  const b = new THREE.Box3();
  for (const p of parts) { p.geometry.computeBoundingBox(); b.union(p.geometry.boundingBox!); }
  return b;
};
const hasVertexNear = (parts: VesselPart[], q: [number, number, number], r: number) => parts.some((p) => {
  const a = p.geometry.attributes.position.array as Float32Array;
  for (let i = 0; i < a.length; i += 3) if (Math.hypot(a[i] - q[0], a[i + 1] - q[1], a[i + 2] - q[2]) < r) return true;
  return false;
});

/**
 * Top faces of the deck planks (or plates): triangles facing up (geometric normal y > 0.98) whose centroid lies from
 * 1 cm below to 2 cm above deckY (the steel core's top, hidden 12 mm under the plates, stays out) and inside the rails (|z| < halfBeam − 0.15). Returns each one's highest vertex y. Non-indexed (PartBuilder).
 * Each triangle of a plank's top quad holds a vertex of both long edges, so its highest vertex is the plank's highest point.
 */
export const deckTops = (parts: VesselPart[], L: { deckY: number; halfBeam: number }) => {
  const out: number[] = [], a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (const p of parts) {
    const pos = p.geometry.attributes.position;
    for (let t = 0; t < pos.count; t += 3) {
      a.fromBufferAttribute(pos, t); b.fromBufferAttribute(pos, t + 1); c.fromBufferAttribute(pos, t + 2);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a)).normalize();
      const cy = (a.y + b.y + c.y) / 3, cz = (a.z + b.z + c.z) / 3;
      if (n.y < 0.98 || cy < L.deckY - 0.01 || cy > L.deckY + 0.02 || Math.abs(cz) > L.halfBeam - 0.15) continue;
      out.push(Math.max(a.y, b.y, c.y));
    }
  }
  return out;
};

/** Size, budget, determinism, aprons and rope-guide checks for every era whose vessel is one of `kinds`. */
export function vesselSuite(kinds: VesselKind[]) {
  for (const era of ERAS.filter((e) => kinds.includes(e.ancon.kind.value))) describe(`${era.id} ${era.ancon.kind.value}`, () => {
    const spec = vesselSpec(era), L = deckLayout(spec), parts = buildVessel(spec, L, 1);
    test('geometry carries position, normal, uv, colour — no NaN', () => {
      expect(parts.length).toBeGreaterThan(0);
      for (const p of parts) {
        for (const a of ['position', 'normal', 'uv', 'color']) expect(p.geometry.getAttribute(a), a).toBeDefined();
        expect((p.geometry.attributes.position.array as Float32Array).every(Number.isFinite)).toBe(true);
      }
    });
    test('size matches the era: length incl. aprons, beam, draft, height', () => {
      const b = bounds(parts);
      expect(b.max.x - b.min.x).toBeGreaterThan(2 * L.reach - 0.3); expect(b.max.x - b.min.x).toBeLessThan(2 * L.reach + 0.6);
      expect(b.max.z - b.min.z).toBeGreaterThan(spec.beam - 0.2); expect(b.max.z - b.min.z).toBeLessThan(spec.beam + 0.5);
      expect(b.min.y).toBeLessThan(-0.15); expect(b.min.y).toBeGreaterThan(-1.0);
      expect(b.max.y).toBeLessThan(L.deckY + 1.6);
    });
    test('triangle budget', () => {
      expect(TRI_BUDGET[spec.kind]).toBe(20000);
      expect(parts.reduce((n, p) => n + tris(p.geometry), 0)).toBeLessThan(TRI_BUDGET[spec.kind]);
    });
    test('no part has NaN', () => {
      for (const p of parts) expect(hasNaN(p.geometry)).toBe(false);
    });
    test('the highest point of every deck plank is within 4 mm of deckY; wooden decks are not a sheet', () => {
      const tops = deckTops(parts, L);
      expect(tops.length).toBeGreaterThan(20);
      for (const y of tops) expect(Math.abs(y - L.deckY)).toBeLessThanOrEqual(0.004);
      if (spec.kind !== 'steelPontoon') expect(Math.max(...tops) - Math.min(...tops)).toBeGreaterThan(0.002);
    });
    test('at least half of its boxes are bevelled', () => {
      BUILD_STATS.boxes = 0; BUILD_STATS.bevelled = 0;
      buildVessel(spec, L, 1);
      expect(BUILD_STATS.boxes).toBeGreaterThan(0);
      expect(BUILD_STATS.bevelled / BUILD_STATS.boxes).toBeGreaterThanOrEqual(0.5);
    });
    test('deterministic by seed', () => {
      const again = buildVessel(spec, L, 1);
      expect(again.map((p) => p.geometry.attributes.position.array)).toEqual(parts.map((p) => p.geometry.attributes.position.array));
    });
    test('two hinged aprons when the kind has aprons, none otherwise', () => {
      const ends = parts.filter((p) => p.apron).map((p) => p.apron!.end).sort();
      expect(ends).toEqual(L.apron > 0 ? [-1, 1] : []);
      for (const p of parts) if (p.apron) expect(Math.abs(p.apron.hinge[0])).toBeCloseTo(L.halfLength, 1);
    });
    test('rope eras carry four deck guides where the ropes run', () => {
      if (spec.propulsion !== 'ropes') return;
      for (const sx of [-1, 1]) for (const sz of [-1, 1])
        expect(hasVertexNear(parts, [sx * (L.halfLength - 0.3), L.guideY, sz * L.ropeZ], 0.25)).toBe(true);
    });
  });
}

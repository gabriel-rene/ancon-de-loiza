import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { tris } from '../ancon/testing';
import { splitNormalShare } from '../shape/testing';
import { skinNormal, skinPoint } from '../shape/skin';
import { ANATOMY, ANIMAL_BONES, ANIMAL_TRIS, HOOF_Y, animalRest, buildAnimal, buildBicycle, buildCart, buildCartWheel, legMatrices, oxenCentreX, OXEN_Z, type Species } from './animals';
import { DIMS } from './models';

const feet = (sp: Species, dist: number, moving: boolean) => {
  const out = Array.from({ length: 8 }, () => new THREE.Matrix4()), p = new THREE.Vector3();
  legMatrices(sp, dist, moving, new THREE.Matrix4(), out);
  return out.slice(4).map((m) => p.set(0, -1, 0).applyMatrix4(m).clone());
};
const SPECIES: Species[] = ['ox', 'horse'];
const MANE = 4, HOOF = 2;

/** Bone row (ANIMAL_BONES × 16) of an animal at `dist` along its walk with gait amplitude `amp`, body at the identity. */
function row(sp: Species, dist: number, amp: number): Float32Array {
  const out = Array.from({ length: 8 }, () => new THREE.Matrix4()), r = new Float32Array(ANIMAL_BONES * 16);
  new THREE.Matrix4().toArray(r, 0);
  legMatrices(sp, dist, amp, new THREE.Matrix4(), out);
  out.forEach((m, i) => m.toArray(r, (i + 1) * 16));
  return r;
}
/** Skinned positions of every vertex for a bone row. */
function posed(g: THREE.BufferGeometry, r: Float32Array): Float32Array {
  const n = g.getAttribute('position').count, out = new Float32Array(n * 3), p = new THREE.Vector3();
  for (let i = 0; i < n; i++) skinPoint(g, i, r, 0, p).toArray(out, i * 3);
  return out;
}
const geo = { ox: buildAnimal('ox'), horse: buildAnimal('horse') };

describe('animals', () => {
  test('standing, all four hooves are on the ground; walking, none goes below it', () => {
    for (const sp of SPECIES) {
      for (const f of feet(sp, 0, false)) expect(f.y).toBeCloseTo(0, 2);
      for (let d = 0; d < 3; d += 0.1) for (const f of feet(sp, d, true)) expect(f.y).toBeGreaterThanOrEqual(-0.02);
      // walking lifts at least one hoof at some point of the stride
      let lifted = false; for (let d = 0; d < ANATOMY[sp].stride; d += 0.05) if (feet(sp, d, true).some((f) => f.y > 0.05)) lifted = true;
      expect(lifted).toBe(true);
    }
  });
  test('oxen fit the cart mover: front hooves on its front contact, within its width', () => {
    for (const k of ['oxCart', 'caneCart'] as const) {
      const x = oxenCentreX(k) + ANATOMY.ox.shoulder[0];
      expect(x).toBeCloseTo(DIMS[k].wheelbase / 2, 2);
      expect(OXEN_Z + 0.3).toBeLessThanOrEqual(DIMS[k].width / 2 + 1e-9);
    }
  });
  test('budgets', () => {
    expect(tris(geo.ox)).toBeLessThanOrEqual(ANIMAL_TRIS.ox);
    expect(tris(geo.horse)).toBeLessThanOrEqual(ANIMAL_TRIS.horse);
    for (const k of ['oxCart', 'caneCart'] as const) expect(tris(buildCart(k))).toBeLessThanOrEqual(ANIMAL_TRIS.cart);
    expect(tris(buildCartWheel())).toBeLessThanOrEqual(ANIMAL_TRIS.cartWheel);
    expect(tris(buildBicycle())).toBeLessThanOrEqual(ANIMAL_TRIS.bicycle);
  });
  test('one skinned, indexed mesh on the nine bones and five colour slots', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], sb = g.getAttribute('skinBones');
      expect(g.index, sp).not.toBeNull();
      const bones = new Set<number>(), slots = new Set<number>();
      for (let i = 0; i < sb.count; i++) { bones.add(sb.getX(i)); bones.add(sb.getY(i)); slots.add(sb.getZ(i)); expect(sb.getW(i)).toBe(0); }
      expect([...bones].sort((a, b) => a - b), sp).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8]);
      expect([...slots].sort(), sp).toEqual(sp === 'ox' ? [0, 1, 2, 3, 4] : [0, 2, 3, 4]);   // the horse has no horns
    }
  });
  test('standing rest pose: hooves on y = 0, muzzle 0.93 m ahead of the front hooves (DIMS), length and leg height as ANATOMY', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], A = ANATOMY[sp], P = posed(g, animalRest(sp)), sb = g.getAttribute('skinBones'), n = sb.count;
      let lo = Infinity, x0 = Infinity, x1 = -Infinity;
      for (let i = 0; i < n; i++) {
        lo = Math.min(lo, P[i * 3 + 1]); x1 = Math.max(x1, P[i * 3]);
        if (sb.getZ(i) !== MANE) x0 = Math.min(x0, P[i * 3]);   // tail and mane hair aside
      }
      expect(lo, sp).toBeGreaterThanOrEqual(-0.01); expect(lo, sp).toBeLessThanOrEqual(0.01);
      expect(x1 - A.shoulder[0], `${sp} muzzle`).toBeGreaterThanOrEqual(0.93 - 0.05); expect(x1 - A.shoulder[0], `${sp} muzzle`).toBeLessThanOrEqual(0.93 + 0.05);
      expect(Math.abs(x1 - x0 - A.length), `${sp} length ${(x1 - x0).toFixed(3)}`).toBeLessThanOrEqual(0.05);
      // Height: each leg's skin rises from the sole to its joint (the point the upper bone turns about).
      for (let leg = 0; leg < 4; leg++) {
        const J = (leg < 2 ? A.shoulder : A.hip)[1];
        let top = -Infinity, bottom = Infinity;
        for (let i = 0; i < n; i++) if ([1 + leg, 5 + leg].includes(sb.getX(i)) || ([1 + leg, 5 + leg].includes(sb.getY(i)) && g.getAttribute('skinBlend').getX(i) > 0)) {
          top = Math.max(top, P[i * 3 + 1]); bottom = Math.min(bottom, P[i * 3 + 1]);
        }
        expect(Math.abs(top - J), `${sp} leg ${leg} top ${top.toFixed(3)}`).toBeLessThanOrEqual(0.05);
        expect(Math.abs(bottom), `${sp} leg ${leg} sole`).toBeLessThanOrEqual(0.01);
      }
    }
  });
  test('distinct hooves: every point below the hoof line of the lower leg is hoof-coloured, the leg above it is not', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], P = posed(g, animalRest(sp)), sb = g.getAttribute('skinBones'), line = ANATOMY[sp].lower * (1 + HOOF_Y);
      let hoof = 0;
      for (let i = 0; i < sb.count; i++) {
        if (sb.getX(i) < 5 || sb.getY(i) < 5) continue;   // lower legs only
        const y = P[i * 3 + 1];
        if (y < line - 1e-4) { expect(sb.getZ(i), `${sp} @${y.toFixed(3)}`).toBe(HOOF); hoof++; }
        if (y > line + 1e-4) expect(sb.getZ(i), `${sp} @${y.toFixed(3)}`).not.toBe(HOOF);
      }
      expect(hoof, sp).toBeGreaterThan(0);
    }
  });
  test('smooth hide: in the rest pose fewer than 15 % of the points carry a hard edge', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], r = animalRest(sp), n = g.getAttribute('position').count, P = new Float32Array(n * 3), N = new Float32Array(n * 3), v = new THREE.Vector3();
      for (let i = 0; i < n; i++) { skinPoint(g, i, r, 0, v).toArray(P, i * 3); skinNormal(g, i, r, 0, v).toArray(N, i * 3); }
      const rest = new THREE.BufferGeometry();
      rest.setAttribute('position', new THREE.BufferAttribute(P, 3)); rest.setAttribute('normal', new THREE.BufferAttribute(N, 3));
      expect(splitNormalShare(rest), sp).toBeLessThan(0.15);
    }
  });
  test('the legs leave the barrel underneath: above the belly no leg stands wider than where it leaves it, standing or walking (no plate on the flank)', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], sb = g.getAttribute('skinBones'), R = posed(g, animalRest(sp)), n = sb.count;
      const body: number[] = [];   // coat vertices on the body bone alone
      for (let i = 0; i < n; i++) if (sb.getX(i) === 0 && sb.getY(i) === 0 && sb.getZ(i) === 0) body.push(i);
      const low = new Map<number, number>();   // the barrel's rings (x) and their undersides
      for (const i of body) { const x = Math.round(R[i * 3] * 1e3) / 1e3; low.set(x, Math.min(low.get(x) ?? Infinity, R[i * 3 + 1])); }
      const ring = [...low.entries()].sort((p, q) => p[0] - q[0]);
      const belly = (x: number) => {   // the underside at x, between rings; none outside the barrel
        const k = ring.findIndex(([rx]) => rx >= x);
        if (k <= 0) return Infinity;
        const [x0, y0] = ring[k - 1], [x1, y1] = ring[k];
        return y0 + ((x - x0) / (x1 - x0)) * (y1 - y0);
      };
      const leg = (i: number) => { const k = Math.max(sb.getX(i), sb.getY(i)); return k === 0 ? -1 : (k - 1) % 4; };
      for (let l = 0; l < 4; l++) {
        const A = ANATOMY[sp], jx = (l < 2 ? A.shoulder : A.hip)[0], yb = belly(jx), mine = [...Array(n).keys()].filter((i) => leg(i) === l);
        const exit = Math.max(...mine.filter((i) => R[i * 3 + 1] <= yb && R[i * 3 + 1] > yb - 0.04).map((i) => Math.abs(R[i * 3 + 2])));
        for (let d = -1; d < A.stride; d += A.stride / 12) {   // d < 0: standing
          const P = d < 0 ? R : posed(g, row(sp, d, 1));
          for (const i of mine) if (P[i * 3 + 1] > belly(P[i * 3]) + 0.005) expect(Math.abs(P[i * 3 + 2]), `${sp} leg ${l} d ${d.toFixed(2)}`).toBeLessThanOrEqual(exit + 0.002);
        }
      }
    }
  });
  test('over a full gait cycle no triangle edge grows past 1.5 × its rest length (knees and hocks bend, no spike)', () => {
    for (const sp of SPECIES) {
      const g = geo[sp], idx = g.index!, R = posed(g, animalRest(sp)), len = (P: Float32Array, a: number, b: number) => Math.hypot(P[a * 3] - P[b * 3], P[a * 3 + 1] - P[b * 3 + 1], P[a * 3 + 2] - P[b * 3 + 2]);
      let worst = 0;
      for (let d = 0; d < ANATOMY[sp].stride; d += ANATOMY[sp].stride / 24) {
        const P = posed(g, row(sp, d, 1));
        for (let t = 0; t < idx.count; t += 3) for (let e = 0; e < 3; e++) {
          const a = idx.getX(t + e), b = idx.getX(t + ((e + 1) % 3)), r0 = len(R, a, b);
          if (r0 > 1e-4) worst = Math.max(worst, len(P, a, b) / r0);
        }
      }
      expect(worst, sp).toBeLessThanOrEqual(1.5);
    }
  });
  test('gait amplitude scales the swing: 0.5 gives about half of 1', () => {
    const knee = (moving: boolean | number) => {
      const out = Array.from({ length: 8 }, () => new THREE.Matrix4());
      legMatrices('ox', 0, moving, new THREE.Matrix4(), out);
      return new THREE.Vector3(0, -1, 0).applyMatrix4(out[0]).x - ANATOMY.ox.shoulder[0];
    };
    expect(knee(1)).toBeGreaterThan(0.1);
    expect(knee(0.5) / knee(1)).toBeCloseTo(0.5, 1);
    expect(knee(true)).toBeCloseTo(knee(1), 6);
    expect(knee(false)).toBeCloseTo(0, 6);
  });
});

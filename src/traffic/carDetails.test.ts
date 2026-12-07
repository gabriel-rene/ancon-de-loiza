import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import type { CarModel } from '../data/eras';
import { hasNaN, openEdges, tris } from '../shape/testing';
import { buildDetails } from './carDetails';
import { buildCar, CAR_PARTS, CAR_TRIS, SILHOUETTES } from './carKit';
import { DIMS, rearOverhang } from './models';

const MODERN: CarModel[] = ['sedan50', 'publico', 'sedan70', 'wagon70', 'tvVan', 'sedan80', 'compact80', 'suv20', 'hatch20'];
const lin = (hex: number) => new THREE.Color(hex);
const CHROME = lin(0xd8d8d4), BLACK = lin(0x1c1c1c);

describe('buildDetails (Look §8, hi only)', () => {
  test('every piece stays inside the car: x within 3 cm of the tips, |z| within half the width + 0.12 (mirrors)', () => {
    for (const m of MODERN) {
      const d = DIMS[m], s = SILHOUETTES[m], xn = d.wheelbase / 2 + d.front, xt = -(d.wheelbase / 2 + rearOverhang(d));
      const det = buildDetails(m, d, s);
      expect(det.trim.length + det.dark.length, m).toBeGreaterThan(10);
      for (const g of [...det.trim, ...det.dark]) {
        for (const a of ['position', 'normal', 'color']) expect(g.getAttribute(a), `${m} ${a}`).toBeDefined();
        expect(hasNaN(g), m).toBe(false);
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) {
          expect(p.getX(i), m).toBeGreaterThanOrEqual(xt - 0.03);
          expect(p.getX(i), m).toBeLessThanOrEqual(xn + 0.03);
          expect(Math.abs(p.getZ(i)), m).toBeLessThanOrEqual(d.width / 2 + 0.12);
        }
      }
    }
  });
  test('bumpers (the first two pieces of their list, front then rear) are chrome on chrome cars, black on the others', () => {
    for (const m of MODERN) {
      const d = DIMS[m], s = SILHOUETTES[m], det = buildDetails(m, d, s), list = s.chrome ? det.trim : det.dark, want = s.chrome ? CHROME : BLACK;
      const xn = d.wheelbase / 2 + d.front, xt = -(d.wheelbase / 2 + rearOverhang(d));
      for (const [k, g] of [list[0], list[1]].entries()) {
        const c = g.getAttribute('color'), p = g.getAttribute('position');
        for (let i = 0; i < c.count; i++) { expect(c.getX(i), m).toBeCloseTo(want.r, 4); expect(c.getY(i), m).toBeCloseTo(want.g, 4); expect(c.getZ(i), m).toBeCloseTo(want.b, 4); }
        g.computeBoundingBox();
        if (k === 0) expect(g.boundingBox!.max.x, `${m} front bumper`).toBeGreaterThan(xn - 0.05);
        else expect(g.boundingBox!.min.x, `${m} rear bumper`).toBeLessThan(xt + 0.05);
        expect(g.boundingBox!.max.z - g.boundingBox!.min.z, `${m} bumper wraps the corners`).toBeGreaterThan(d.width * 0.85);
        expect(p.count).toBeGreaterThan(0);
      }
    }
  });
  test('one mirror on the driver side (−z), two on the 2024 cars', () => {
    for (const m of MODERN) {
      const d = DIMS[m], det = buildDetails(m, d, SILHOUETTES[m]);
      let left = false, right = false;
      for (const g of [...det.trim, ...det.dark]) {
        const p = g.getAttribute('position');
        for (let i = 0; i < p.count; i++) { if (p.getZ(i) < -d.width / 2 - 0.04) left = true; if (p.getZ(i) > d.width / 2 + 0.04) right = true; }
      }
      expect(left, m).toBe(true);
      expect(right, m).toBe(m === 'suv20' || m === 'hatch20');
    }
  });
  test('winding agrees with the normals; the open sheets on an end (lenses, the grille backing) face out of it', () => {
    for (const m of MODERN) {
      const d = DIMS[m], det = buildDetails(m, d, SILHOUETTES[m]), xn = d.wheelbase / 2 + d.front, xt = -(d.wheelbase / 2 + rearOverhang(d));
      for (const g of [...det.trim, ...det.dark]) {
        g.computeBoundingBox();
        const b = g.boundingBox!, e = b.min.x > xn - 0.03 ? 1 : b.max.x < xt + 0.03 ? -1 : 0;
        if (!e) continue;
        const p = g.getAttribute('position'), n = g.getAttribute('normal'), ix = g.index, at = (k: number) => (ix ? ix.getX(k) : k), cnt = ix ? ix.count : p.count;
        let sum = 0;
        const v = [0, 1, 2].map(() => new THREE.Vector3()), f = new THREE.Vector3(), nm = new THREE.Vector3();
        for (let t = 0; t < cnt; t += 3) {
          for (let k = 0; k < 3; k++) v[k].fromBufferAttribute(p, at(t + k));
          f.subVectors(v[1], v[0]).cross(nm.subVectors(v[2], v[0]));
          nm.set(0, 0, 0); for (let k = 0; k < 3; k++) nm.add(new THREE.Vector3().fromBufferAttribute(n, at(t + k)));
          if (f.lengthSq() > 1e-14) expect(f.dot(nm), `${m} winding`).toBeGreaterThan(0);
          sum += f.x * e;
        }
        if (det.dark.includes(g) && openEdges(g) > 0) expect(sum, `${m} sheet at ${e > 0 ? 'nose' : 'tail'} faces out`).toBeGreaterThan(0);
      }
    }
  });
  test('the whole car stays within CAR_TRIS.hi', () => {
    for (const m of MODERN) {
      const g = buildCar(m, 'hi');
      expect(CAR_PARTS.reduce((n, p) => n + tris(g[p]), 0), m).toBeLessThanOrEqual(CAR_TRIS.hi);
    }
  });
});

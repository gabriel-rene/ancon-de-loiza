import * as THREE from 'three';
import type { P3 } from './rings';

export interface Ring { pts: P3[]; crease?: boolean }          // crease: the ring is doubled, the normal breaks there
export type Cap = 'flat' | 'point' | 'open';

/**
 * Indexed, position + normal only, smooth normals. Every ring has the same point count. Ring points run so that, with
 * place(r, o, u, v), u × v points along the loft (first ring → last): then normals face out.
 * 'flat' ends get their own rim vertices and a face normal; 'point' fans to one extra vertex (smooth); 'open' leaves the loop.
 */
export function loft(rings: Ring[], opts: { capStart?: Cap; capEnd?: Cap } = {}): THREE.BufferGeometry {
  const { capStart = 'open', capEnd = 'open' } = opts;
  const m = rings.length, n = rings[0].pts.length;
  if (m < 2 || n < 3) throw new Error('loft: needs at least 2 rings of 3 points');
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  const push = (p: P3) => { pos.push(p[0], p[1], p[2]); nor.push(0, 0, 0); return pos.length / 3 - 1; };
  const add = (a: number, b: number, c: number) => {
    idx.push(a, b, c);
    const ux = pos[b * 3] - pos[a * 3], uy = pos[b * 3 + 1] - pos[a * 3 + 1], uz = pos[b * 3 + 2] - pos[a * 3 + 2];
    const vx = pos[c * 3] - pos[a * 3], vy = pos[c * 3 + 1] - pos[a * 3 + 1], vz = pos[c * 3 + 2] - pos[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;   // area-weighted
    for (const i of [a, b, c]) { nor[i * 3] += fx; nor[i * 3 + 1] += fy; nor[i * 3 + 2] += fz; }
  };
  const set = (r: Ring) => r.pts.map(push);
  // A crease ring is two vertex sets: `lo` closes the segment before it, `hi` opens the segment after it.
  const lo: number[][] = [], hi: number[][] = [];
  rings.forEach((r, i) => {
    lo[i] = set(r);
    hi[i] = r.crease && i > 0 && i < m - 1 ? set(r) : lo[i];
  });
  for (let i = 0; i < m - 1; i++) {
    const a = hi[i], b = lo[i + 1];
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      add(a[j], a[j1], b[j]); add(a[j1], b[j1], b[j]);
    }
  }
  const centroid = (r: Ring): P3 => {
    const c: P3 = [0, 0, 0];
    for (const p of r.pts) { c[0] += p[0] / n; c[1] += p[1] / n; c[2] += p[2] / n; }
    return c;
  };
  const end = (cap: Cap, r: Ring, ids: number[], start: boolean) => {
    if (cap === 'open') return;
    const rim = cap === 'flat' ? set(r) : ids, c = push(centroid(r));
    for (let j = 0; j < n; j++) {
      const j1 = (j + 1) % n;
      if (start) add(c, rim[j1], rim[j]); else add(c, rim[j], rim[j1]);
    }
  };
  end(capStart, rings[0], hi[0], true);
  end(capEnd, rings[m - 1], lo[m - 1], false);
  for (let i = 0; i < nor.length; i += 3) {
    const l = Math.hypot(nor[i], nor[i + 1], nor[i + 2]);
    if (l > 0) { nor[i] /= l; nor[i + 1] /= l; nor[i + 2] /= l; }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

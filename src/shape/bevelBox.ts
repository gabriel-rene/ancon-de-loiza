import * as THREE from 'three';
import type { P3 } from './rings';

/**
 * A box with chamfered edges and corners: 6 faces + 12 edge strips + 8 corner triangles = 44 triangles, non-indexed.
 * Every vertex carries the normal of the face it lies on, so a chamfer shades from one face normal to the next.
 * `bevel` is clamped to a quarter of the smallest side; the bounds stay exactly ±size / 2.
 */
export function bevelBox(size: P3, bevel: number): THREE.BufferGeometry {
  const h = size.map((s) => s / 2) as P3, b = Math.max(0, Math.min(bevel, Math.min(...size) / 4));
  const pos: number[] = [], nor: number[] = [];
  const axisN = (a: number, s: number): P3 => { const v: P3 = [0, 0, 0]; v[a] = s; return v; };
  // Triangle whose winding is flipped, if need be, so that it faces the mean of its vertex normals.
  const tri = (p: [P3, P3, P3], n: [P3, P3, P3]) => {
    const u = [p[1][0] - p[0][0], p[1][1] - p[0][1], p[1][2] - p[0][2]], v = [p[2][0] - p[0][0], p[2][1] - p[0][1], p[2][2] - p[0][2]];
    const f = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
    const d = f[0] * (n[0][0] + n[1][0] + n[2][0]) + f[1] * (n[0][1] + n[1][1] + n[2][1]) + f[2] * (n[0][2] + n[1][2] + n[2][2]);
    for (const k of d >= 0 ? [0, 1, 2] : [0, 2, 1]) { pos.push(...p[k]); nor.push(...n[k]); }
  };
  const quad = (p: [P3, P3, P3, P3], n: [P3, P3, P3, P3]) => { tri([p[0], p[1], p[2]], [n[0], n[1], n[2]]); tri([p[0], p[2], p[3]], [n[0], n[2], n[3]]); };
  const set = (v: P3, axis: number, value: number): P3 => { v[axis] = value; return v; };
  // faces: the rectangle inset by b on the plane i = si·h[i]
  for (let i = 0; i < 3; i++) for (const si of [-1, 1]) {
    const j = (i + 1) % 3, k = (i + 2) % 3, ni = axisN(i, si);
    const c = (sj: number, sk: number): P3 => set(set(set([0, 0, 0], i, si * h[i]), j, sj * (h[j] - b)), k, sk * (h[k] - b));
    quad([c(-1, -1), c(1, -1), c(1, 1), c(-1, 1)], [ni, ni, ni, ni]);
  }
  // strips: one per box edge, between face (i, si) and face (j, sj), running along the third axis k
  for (const [i, j, k] of [[0, 1, 2], [1, 2, 0], [0, 2, 1]]) for (const si of [-1, 1]) for (const sj of [-1, 1]) {
    const ni = axisN(i, si), nj = axisN(j, sj);
    const onI = (t: number): P3 => set(set(set([0, 0, 0], i, si * h[i]), j, sj * (h[j] - b)), k, t * (h[k] - b));
    const onJ = (t: number): P3 => set(set(set([0, 0, 0], i, si * (h[i] - b)), j, sj * h[j]), k, t * (h[k] - b));
    quad([onI(-1), onI(1), onJ(1), onJ(-1)], [ni, ni, nj, nj]);
  }
  for (const sx of [-1, 1]) for (const sy of [-1, 1]) for (const sz of [-1, 1]) {
    tri([[sx * h[0], sy * (h[1] - b), sz * (h[2] - b)], [sx * (h[0] - b), sy * h[1], sz * (h[2] - b)], [sx * (h[0] - b), sy * (h[1] - b), sz * h[2]]],
      [axisN(0, sx), axisN(1, sy), axisN(2, sz)]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

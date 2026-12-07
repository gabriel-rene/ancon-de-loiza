import type * as THREE from 'three';

/** Test helpers for generated meshes. Positions are welded at 1e-5 first, so split vertices count as one point. */
const WELD = 1e-5;

interface Welded { ids: Int32Array; tris: number; count: number }

function weld(g: THREE.BufferGeometry): Welded {
  const p = g.getAttribute('position'), index = g.index;
  const n = index ? index.count : p.count;
  const map = new Map<string, number>();
  const idOf = new Int32Array(p.count);
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) / WELD)},${Math.round(p.getY(i) / WELD)},${Math.round(p.getZ(i) / WELD)}`;
    let id = map.get(k);
    if (id === undefined) { id = map.size; map.set(k, id); }
    idOf[i] = id;
  }
  const ids = new Int32Array(n);
  for (let i = 0; i < n; i++) ids[i] = idOf[index ? index.getX(i) : i];
  return { ids, tris: n / 3, count: map.size };
}

export const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;

/** Per undirected edge: how many triangles use it, and how many of them run low→high. Degenerate triangles are skipped. */
function edgeUse(g: THREE.BufferGeometry): Map<number, { n: number; fwd: number }> {
  const w = weld(g), use = new Map<number, { n: number; fwd: number }>(), M = w.count + 1;
  for (let t = 0; t < w.tris; t++) {
    const v = [w.ids[t * 3], w.ids[t * 3 + 1], w.ids[t * 3 + 2]];
    if (v[0] === v[1] || v[1] === v[2] || v[0] === v[2]) continue;
    for (let e = 0; e < 3; e++) {
      const a = v[e], b = v[(e + 1) % 3], lo = Math.min(a, b), hi = Math.max(a, b), key = lo * M + hi;
      const u = use.get(key) ?? { n: 0, fwd: 0 };
      u.n++; if (a === lo) u.fwd++;
      use.set(key, u);
    }
  }
  return use;
}

/** Edges used by one triangle only. */
export function openEdges(g: THREE.BufferGeometry): number {
  let c = 0;
  for (const u of edgeUse(g).values()) if (u.n === 1) c++;
  return c;
}

/** Edges whose two triangles run the same way (inconsistent winding). */
export function flippedEdges(g: THREE.BufferGeometry): number {
  let c = 0;
  for (const u of edgeUse(g).values()) if (u.n === 2 && u.fwd !== 1) c++;
  return c;
}

export function signedVolume(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position'), index = g.index, n = index ? index.count : p.count;
  const at = (i: number) => (index ? index.getX(i) : i);
  let v = 0;
  for (let i = 0; i < n; i += 3) {
    const a = at(i), b = at(i + 1), c = at(i + 2);
    const ax = p.getX(a), ay = p.getY(a), az = p.getZ(a), bx = p.getX(b), by = p.getY(b), bz = p.getZ(b), cx = p.getX(c), cy = p.getY(c), cz = p.getZ(c);
    v += ax * (by * cz - bz * cy) + ay * (bz * cx - bx * cz) + az * (bx * cy - by * cx);
  }
  return v / 6;
}

export function hasNaN(g: THREE.BufferGeometry): boolean {
  for (const name of ['position', 'normal']) {
    const a = g.getAttribute(name);
    if (!a) continue;
    for (let i = 0; i < a.array.length; i++) if (Number.isNaN(a.array[i])) return true;
  }
  return false;
}

/** Share of welded positions that store more than one distinct normal (hard edges). */
export function splitNormalShare(g: THREE.BufferGeometry): number {
  const p = g.getAttribute('position'), nr = g.getAttribute('normal'), map = new Map<string, Set<string>>();
  for (let i = 0; i < p.count; i++) {
    const k = `${Math.round(p.getX(i) / WELD)},${Math.round(p.getY(i) / WELD)},${Math.round(p.getZ(i) / WELD)}`;
    const nk = `${Math.round(nr.getX(i) * 1000)},${Math.round(nr.getY(i) * 1000)},${Math.round(nr.getZ(i) * 1000)}`;
    let s = map.get(k);
    if (!s) { s = new Set(); map.set(k, s); }
    s.add(nk);
  }
  let split = 0;
  for (const s of map.values()) if (s.size > 1) split++;
  return map.size ? split / map.size : 0;
}

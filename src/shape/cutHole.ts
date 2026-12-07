import * as THREE from 'three';

export interface Hole {
  inside(p: THREE.Vector3): boolean;
  /** The nearest point on the hole's edge. */
  snap(p: THREE.Vector3, out: THREE.Vector3): THREE.Vector3;
}

const EDGE_EPS = 1e-6;     // a point this close to the edge counts as inside, so vertices that sit on it are cut cleanly
const MIN_AREA = 1e-9;     // a triangle thinner than this after snapping is dropped

/**
 * Indexed mesh in, two indexed meshes out. A triangle with all three vertices inside goes to `removed`. An inside vertex
 * that also belongs to a triangle that stays is snapped to the edge (in both meshes). Zero-area triangles are dropped.
 * `loops`: the new boundary of `geometry`, as ordered vertex indices, one closed ring per opening.
 * `arcs`: where the hole meets the input's own border, the cut edge is an open chain, border end to border end. Edges the input
 * already had on its border are not cut edges. Throws if the cut edge touches itself at a vertex.
 * Both outputs are compacted (only used vertices) and keep every attribute. Normals of snapped vertices are recomputed from
 * the output's own triangles (area-weighted), so no vertex keeps a normal from before the move; other normals are carried.
 */
export function cutHole(g: THREE.BufferGeometry, hole: Hole): { geometry: THREE.BufferGeometry; removed: THREE.BufferGeometry; loops: number[][]; arcs: number[][] } {
  const index = g.index;
  if (!index) throw new Error('cutHole needs an indexed geometry');
  const src = g.getAttribute('position'), count = src.count, ia = index.array;
  const pos = new Float32Array(count * 3), v = new THREE.Vector3(), s = new THREE.Vector3();
  const inside = new Uint8Array(count);
  for (let i = 0; i < count; i++) {
    pos[i * 3] = src.getX(i); pos[i * 3 + 1] = src.getY(i); pos[i * 3 + 2] = src.getZ(i);
    inside[i] = hole.inside(v.fromBufferAttribute(src, i)) ? 1 : 0;
  }
  const removedTris: number[] = [], keptTris: number[] = [], snapped = new Uint8Array(count);
  for (let t = 0; t < ia.length; t += 3) {
    const a = ia[t], b = ia[t + 1], c = ia[t + 2];
    if (inside[a] && inside[b] && inside[c]) removedTris.push(a, b, c);
    else { keptTris.push(a, b, c); for (const k of [a, b, c]) if (inside[k]) snapped[k] = 1; }
  }
  for (let i = 0; i < count; i++) {
    if (!snapped[i]) continue;
    v.set(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]); hole.snap(v, s);
    pos[i * 3] = s.x; pos[i * 3 + 1] = s.y; pos[i * 3 + 2] = s.z;
  }
  // Snapped vertices that landed on the same point become one vertex, so the triangle between them collapses cleanly.
  const canon = new Int32Array(count), at = new Map<string, number>();
  for (let i = 0; i < count; i++) {
    canon[i] = i;
    if (!snapped[i]) continue;
    const k = `${Math.round(pos[i * 3] * 1e6)},${Math.round(pos[i * 3 + 1] * 1e6)},${Math.round(pos[i * 3 + 2] * 1e6)}`;
    const first = at.get(k);
    if (first === undefined) at.set(k, i); else canon[i] = first;
  }
  const solid = (tr: number[]): number[] => {
    const out: number[] = [];
    for (let t = 0; t < tr.length; t += 3) {
      tr[t] = canon[tr[t]]; tr[t + 1] = canon[tr[t + 1]]; tr[t + 2] = canon[tr[t + 2]];
      const a = tr[t] * 3, b = tr[t + 1] * 3, c = tr[t + 2] * 3;
      const ux = pos[b] - pos[a], uy = pos[b + 1] - pos[a + 1], uz = pos[b + 2] - pos[a + 2];
      const wx = pos[c] - pos[a], wy = pos[c + 1] - pos[a + 1], wz = pos[c + 2] - pos[a + 2];
      const area = Math.hypot(uy * wz - uz * wy, uz * wx - ux * wz, ux * wy - uy * wx) / 2;
      if (area >= MIN_AREA) out.push(tr[t], tr[t + 1], tr[t + 2]);
    }
    return out;
  };
  const kept = solid(keptTris), gone = solid(removedTris);

  // The new boundary: edges used once by the kept triangles that the cut made (an edge already on the input's border is not one),
  // with both ends snapped. They run with the material on their left.
  const M = count + 1, edgeKey = (a: number, b: number) => Math.min(a, b) * M + Math.max(a, b);
  const inputUses = new Map<number, number>(), uses = new Map<number, number>();
  for (let t = 0; t < ia.length; t += 3) for (let e = 0; e < 3; e++) { const k = edgeKey(ia[t + e], ia[t + (e + 1) % 3]); inputUses.set(k, (inputUses.get(k) ?? 0) + 1); }
  const border = new Set<number>();
  for (let t = 0; t < ia.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = ia[t + e], b = ia[t + (e + 1) % 3];
    if (inputUses.get(edgeKey(a, b)) === 1) border.add(edgeKey(canon[a], canon[b]));
  }
  for (let t = 0; t < kept.length; t += 3) for (let e = 0; e < 3; e++) { const k = edgeKey(kept[t + e], kept[t + (e + 1) % 3]); uses.set(k, (uses.get(k) ?? 0) + 1); }
  const next = new Map<number, number>(), hasIn = new Set<number>();
  for (let t = 0; t < kept.length; t += 3) for (let e = 0; e < 3; e++) {
    const a = kept[t + e], b = kept[t + (e + 1) % 3], k = edgeKey(a, b);
    if (!snapped[a] || !snapped[b] || uses.get(k) !== 1 || border.has(k)) continue;
    if (next.has(a) || hasIn.has(b)) throw new Error('cutHole: the cut edge meets itself at a vertex (two holes touch, or a `where` leaves a one-vertex bridge)');
    next.set(a, b); hasIn.add(b);
  }
  // Chains with no edge into their first vertex run border to border (arcs); what is left is closed rings.
  const rawLoops: number[][] = [], rawArcs: number[][] = [];
  const walk = (start: number): number[] => {
    const chain = [start];
    for (let cur = next.get(start); cur !== undefined; cur = next.get(cur)) {
      next.delete(chain[chain.length - 1]);
      if (cur === start) return chain;
      chain.push(cur);
    }
    next.delete(chain[chain.length - 1]);
    return chain;
  };
  for (const a of [...next.keys()]) if (next.has(a) && !hasIn.has(a)) rawArcs.push(walk(a));
  while (next.size) rawLoops.push(walk(next.keys().next().value as number));

  const geometry = compact(g, pos, kept, snapped), removed = compact(g, pos, gone, snapped);
  return { geometry: geometry.geometry, removed: removed.geometry, loops: rawLoops.map((l) => l.map((i) => geometry.remap.get(i)!)), arcs: rawArcs.map((l) => l.map((i) => geometry.remap.get(i)!)) };
}

/** A geometry of just these triangles: used vertices only, every attribute carried, positions taken from `pos`. */
function compact(g: THREE.BufferGeometry, pos: Float32Array, tr: number[], snapped: Uint8Array): { geometry: THREE.BufferGeometry; remap: Map<number, number> } {
  const remap = new Map<number, number>(), order: number[] = [];
  for (const i of tr) if (!remap.has(i)) { remap.set(i, order.length); order.push(i); }
  const out = new THREE.BufferGeometry();
  for (const [name, attr] of Object.entries(g.attributes)) {
    const a = attr as THREE.BufferAttribute, size = a.itemSize, arr = new (a.array.constructor as new (n: number) => THREE.TypedArray)(order.length * size);
    for (let k = 0; k < order.length; k++) for (let c = 0; c < size; c++) arr[k * size + c] = name === 'position' ? pos[order[k] * 3 + c] : a.array[order[k] * size + c];
    out.setAttribute(name, new THREE.BufferAttribute(arr, size, a.normalized));
  }
  out.setIndex(tr.map((i) => remap.get(i)!));
  const nor = out.getAttribute('normal') as THREE.BufferAttribute | undefined;
  if (nor) renormal(out, nor, order.map((i, k) => (snapped[i] ? k : -1)).filter((k) => k >= 0));
  return { geometry: out, remap };
}

/** Area-weighted normals of `verts`, from the triangles that use them. */
function renormal(g: THREE.BufferGeometry, nor: THREE.BufferAttribute, verts: number[]): void {
  if (!verts.length) return;
  const p = g.getAttribute('position'), ix = g.index!, want = new Map<number, number>(), acc = new Float64Array(verts.length * 3);
  verts.forEach((v, k) => want.set(v, k));
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < ix.count; t += 3) {
    const t3 = [ix.getX(t), ix.getX(t + 1), ix.getX(t + 2)];
    if (!t3.some((v) => want.has(v))) continue;
    a.fromBufferAttribute(p, t3[0]); b.fromBufferAttribute(p, t3[1]); c.fromBufferAttribute(p, t3[2]);
    const n = b.sub(a).cross(c.sub(a));
    for (const v of t3) { const k = want.get(v); if (k !== undefined) { acc[k * 3] += n.x; acc[k * 3 + 1] += n.y; acc[k * 3 + 2] += n.z; } }
  }
  verts.forEach((v, k) => {
    const l = Math.hypot(acc[k * 3], acc[k * 3 + 1], acc[k * 3 + 2]);
    if (l > 1e-20) nor.setXYZ(v, acc[k * 3] / l, acc[k * 3 + 1] / l, acc[k * 3 + 2] / l);
  });
}

/**
 * A band from a boundary loop to its offset copy (own vertices, so the lip edge is a crease); `cap` closes the far end with a fan; `open` leaves the
 * gap between the last and first vertex (for an arc). For an offset that points behind the surface, the band faces the hole's axis and the cap faces
 * back out through the hole (a recess seen from the front: a wheel well, a window reveal).
 */
export function extrudeLoop(g: THREE.BufferGeometry, loop: number[], offset: (p: THREE.Vector3, out: THREE.Vector3) => THREE.Vector3, opts?: { cap?: boolean; open?: boolean }): THREE.BufferGeometry {
  if (opts?.cap && opts.open) throw new Error('extrudeLoop: cap needs a closed loop');
  const n = loop.length, src = g.getAttribute('position'), p = new THREE.Vector3(), q = new THREE.Vector3();
  const pos: number[] = [], idx: number[] = [];
  for (const i of loop) pos.push(src.getX(i), src.getY(i), src.getZ(i));                                   // 0..n-1: the loop
  for (const i of loop) { offset(p.fromBufferAttribute(src, i), q); pos.push(q.x, q.y, q.z); }              // n..2n-1: the offset ring
  // Loops run with the material on their left, so (a, a', b) faces into the hole.
  for (let k = 0; k < (opts?.open ? n - 1 : n); k++) { const a = k, b = (k + 1) % n; idx.push(a, n + a, b, b, n + a, n + b); }
  if (opts?.cap) {
    const base = 2 * n;                                                                // own ring + centre, so the cap edge is a crease
    let cx = 0, cy = 0, cz = 0;
    for (let k = 0; k < n; k++) { cx += pos[(n + k) * 3]; cy += pos[(n + k) * 3 + 1]; cz += pos[(n + k) * 3 + 2]; pos.push(pos[(n + k) * 3], pos[(n + k) * 3 + 1], pos[(n + k) * 3 + 2]); }
    pos.push(cx / n, cy / n, cz / n);
    for (let k = 0; k < n; k++) idx.push(base + n, base + (k + 1) % n, base + k);          // the floor of the recess faces its mouth, like the band's inside
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setIndex(idx);
  out.computeVertexNormals();
  return out;
}

const insideFn = (where?: (p: THREE.Vector3) => boolean) => (p: THREE.Vector3) => (where ? where(p) : true);

/** A round hole in a cylinder along z, centred (cx, cy), radius r. */
export const circleHole = (cx: number, cy: number, r: number, where?: (p: THREE.Vector3) => boolean): Hole => {
  const ok = insideFn(where);
  return {
    inside: (p) => Math.hypot(p.x - cx, p.y - cy) <= r + EDGE_EPS && ok(p),
    snap: (p, out) => {
      const dx = p.x - cx, dy = p.y - cy, d = Math.hypot(dx, dy), ux = d > 1e-12 ? dx / d : 1, uy = d > 1e-12 ? dy / d : 0;
      return out.set(cx + ux * r, cy + uy * r, p.z);
    },
  };
};

/** A rectangular hole in a prism along z. */
export const boxHole = (x0: number, x1: number, y0: number, y1: number, where?: (p: THREE.Vector3) => boolean): Hole => {
  const ok = insideFn(where);
  return {
    inside: (p) => p.x >= x0 - EDGE_EPS && p.x <= x1 + EDGE_EPS && p.y >= y0 - EDGE_EPS && p.y <= y1 + EDGE_EPS && ok(p),
    snap: (p, out) => {
      const px = Math.min(Math.max(p.x, x0), x1), py = Math.min(Math.max(p.y, y0), y1);
      const dl = px - x0, dr = x1 - px, db = py - y0, dt = y1 - py, m = Math.min(dl, dr, db, dt);
      if (m === dl) return out.set(x0, py, p.z);
      if (m === dr) return out.set(x1, py, p.z);
      return m === db ? out.set(px, y0, p.z) : out.set(px, y1, p.z);
    },
  };
};

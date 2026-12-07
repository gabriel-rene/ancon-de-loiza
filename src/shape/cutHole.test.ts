import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { boxHole, circleHole, cutHole, extrudeLoop } from './cutHole';
import { flippedEdges, hasNaN, openEdges, tris } from './testing';

/** An n × n indexed grid on z = 0, side `size`, centred, normal +z, with smooth normals. */
function grid(n: number, size: number): THREE.BufferGeometry {
  const pos: number[] = [], nor: number[] = [], idx: number[] = [];
  for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) { pos.push((i / n - 0.5) * size, (j / n - 0.5) * size, 0); nor.push(0, 0, 1); }
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
    const a = j * (n + 1) + i, b = a + 1, c = a + n + 1, d = c + 1;
    idx.push(a, b, d, a, d, c);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

/** Per triangle: area and the z of its face normal. */
function triStats(g: THREE.BufferGeometry): { area: number; nz: number }[] {
  const p = g.getAttribute('position'), ix = g.index!, out: { area: number; nz: number }[] = [];
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3();
  for (let t = 0; t < ix.count; t += 3) {
    a.fromBufferAttribute(p, ix.getX(t)); b.fromBufferAttribute(p, ix.getX(t + 1)); c.fromBufferAttribute(p, ix.getX(t + 2));
    const n = b.sub(a).cross(c.sub(a));
    out.push({ area: n.length() / 2, nz: n.z });
  }
  return out;
}
const area = (g: THREE.BufferGeometry) => triStats(g).reduce((s, t) => s + t.area, 0);
const key = (p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute, i: number) => `${Math.round(p.getX(i) * 1e4)},${Math.round(p.getY(i) * 1e4)},${Math.round(p.getZ(i) * 1e4)}`;

describe('cutHole', () => {
  const plane = grid(20, 2);
  const cut = cutHole(plane, circleHole(0, 0, 0.5));

  it('makes one loop, on the circle', () => {
    expect(cut.loops).toHaveLength(1);
    const p = cut.geometry.getAttribute('position');
    expect(cut.loops[0].length).toBeGreaterThan(8);
    for (const v of cut.loops[0]) expect(Math.abs(Math.hypot(p.getX(v), p.getY(v)) - 0.5)).toBeLessThan(1e-4);
  });
  it('leaves nothing strictly inside, no sliver, no flipped triangle', () => {
    const p = cut.geometry.getAttribute('position');
    for (let i = 0; i < p.count; i++) expect(Math.hypot(p.getX(i), p.getY(i))).toBeGreaterThanOrEqual(0.5 - 1e-4);
    for (const g of [cut.geometry, cut.removed]) for (const t of triStats(g)) { expect(t.area).toBeGreaterThanOrEqual(1e-8); expect(t.nz).toBeGreaterThan(0); }
  });
  it('splits the area without loss', () => {
    expect(Math.abs(area(cut.geometry) + area(cut.removed) - 4)).toBeLessThan(1e-6);
    expect(area(cut.removed)).toBeGreaterThan(Math.PI * 0.25 * 0.9);   // ≈ the disc
  });
  it('shares the loop positions between the two meshes, and snapped normals are still +z', () => {
    const rp = cut.removed.getAttribute('position'), gp = cut.geometry.getAttribute('position');
    const removedKeys = new Set(Array.from({ length: rp.count }, (_, i) => key(rp, i)));
    for (const v of cut.loops[0]) expect(removedKeys.has(key(gp, v))).toBe(true);
    for (const g of [cut.geometry, cut.removed]) {
      const n = g.getAttribute('normal');
      for (let i = 0; i < n.count; i++) { expect(n.getZ(i)).toBeGreaterThan(0.999); expect(Math.hypot(n.getX(i), n.getY(i), n.getZ(i))).toBeCloseTo(1, 5); }
      expect(g.index).not.toBeNull(); expect(hasNaN(g)).toBe(false);
    }
  });
  it('the cut mesh is open along the loop and the outer border only', () => {
    expect(openEdges(cut.geometry)).toBe(80 + cut.loops[0].length);
    expect(openEdges(cut.removed)).toBe(cut.loops[0].length);
  });
  it('honours `where`', () => {
    const far = cutHole(plane, circleHole(0, 0, 0.5, (p) => p.x > 10));
    expect(far.loops).toHaveLength(0); expect(tris(far.removed)).toBe(0); expect(tris(far.geometry)).toBe(800);
  });
});

describe('extrudeLoop', () => {
  const cut = cutHole(grid(20, 2), circleHole(0, 0, 0.5));
  const down = (p: THREE.Vector3, out: THREE.Vector3) => out.set(p.x, p.y, p.z - 0.1);
  it('is open along the two loops only', () => {
    const band = extrudeLoop(cut.geometry, cut.loops[0], down);
    expect(openEdges(band)).toBe(2 * cut.loops[0].length);
    expect(band.index).not.toBeNull(); expect(hasNaN(band)).toBe(false);
    expect(Math.abs(area(band) - 2 * Math.PI * 0.5 * 0.1)).toBeLessThan(0.02);
  });
  it('with cap the far end is closed', () => {
    const band = extrudeLoop(cut.geometry, cut.loops[0], down, { cap: true });
    expect(openEdges(band)).toBe(cut.loops[0].length);
  });
  it('is a recess seen from the front: the band faces the hole axis, the cap faces back out, one winding', () => {
    const band = extrudeLoop(cut.geometry, cut.loops[0], down, { cap: true });
    const p = band.getAttribute('position'), n = band.getAttribute('normal'), ix = band.index!;
    let inward = 0, side = 0, capOut = 0, cap = 0;
    for (let i = 0; i < p.count; i++) {
      if (p.getZ(i) < -0.05 && Math.abs(n.getZ(i)) > 0.99) { cap++; capOut += n.getZ(i) > 0 ? 1 : 0; continue; }
      side++; if (-(n.getX(i) * p.getX(i) + n.getY(i) * p.getY(i)) > 0) inward++;
    }
    expect(side).toBeGreaterThan(0); expect(inward).toBe(side);
    expect(cap).toBe(cut.loops[0].length + 1); expect(capOut).toBe(cap);   // the plane the hole was cut from faces +z; so does the floor of the recess
    expect(flippedEdges(band)).toBe(0);                                    // band and cap run the same way (welded at the cap's rim)
    for (const t of triStats(band)) expect(t.area).toBeGreaterThan(0);
    expect(ix.count % 3).toBe(0);
  });
});

describe('boxHole', () => {
  it('removes exactly the cells inside a box whose edges lie on grid lines', () => {
    const g = grid(20, 2), cut = cutHole(g, boxHole(-0.3, 0.3, -0.2, 0.4));
    expect(tris(cut.removed)).toBe(2 * 6 * 6);
    expect(tris(cut.geometry)).toBe(800 - 72);
    expect(cut.loops).toHaveLength(1); expect(cut.loops[0]).toHaveLength(24);
    const p = cut.geometry.getAttribute('position');
    for (const v of cut.loops[0]) {
      const x = p.getX(v), y = p.getY(v);
      expect(Math.abs(Math.abs(x) - 0.3) < 1e-6 || Math.abs(y + 0.2) < 1e-6 || Math.abs(y - 0.4) < 1e-6).toBe(true);
    }
    expect(Math.abs(area(cut.removed) - 0.6 * 0.6)).toBeLessThan(1e-6);
  });
});

describe('holes that meet the border', () => {
  const edge = cutHole(grid(20, 2), circleHole(1, 0, 0.5));   // centred on the right border
  const down = (p: THREE.Vector3, out: THREE.Vector3) => out.set(p.x, p.y, p.z - 0.1);
  it('gives one arc, no ring, from border to border', () => {
    expect(edge.loops).toHaveLength(0); expect(edge.arcs).toHaveLength(1);
    const p = edge.geometry.getAttribute('position'), arc = edge.arcs[0];
    for (const v of arc) expect(Math.abs(Math.hypot(p.getX(v) - 1, p.getY(v)) - 0.5)).toBeLessThan(1e-4);
    for (const v of [arc[0], arc[arc.length - 1]]) expect(Math.abs(p.getX(v) - 1)).toBeLessThan(1e-4);
    expect(Math.abs(area(edge.geometry) + area(edge.removed) - 4)).toBeLessThan(1e-6);
  });
  it('an open extrusion has no band across the gap', () => {
    const arc = edge.arcs[0], band = extrudeLoop(edge.geometry, arc, down, { open: true });
    expect(tris(band)).toBe(2 * (arc.length - 1));
    expect(openEdges(band)).toBe(2 * (arc.length - 1) + 2);
  });
  it('throws where the cut edge touches itself', () => {
    // two square holes that meet at the origin vertex
    const q = (x: number, y: number, left: boolean) => (left ? x <= 1e-6 && y >= -1e-6 && x >= -0.3 && y <= 0.3 : x >= -1e-6 && y <= 1e-6 && x <= 0.3 && y >= -0.3);
    const bowtie = { inside: (p: THREE.Vector3) => q(p.x, p.y, true) || q(p.x, p.y, false), snap: (p: THREE.Vector3, out: THREE.Vector3) => out.copy(p) };
    expect(() => cutHole(grid(20, 2), bowtie)).toThrow(/meets itself/);
  });
  it('cap and open together throw', () => {
    expect(() => extrudeLoop(edge.geometry, edge.arcs[0], down, { cap: true, open: true })).toThrow();
  });
});

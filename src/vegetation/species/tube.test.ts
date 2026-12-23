import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { mergeWithLo, tube, tubeLoIndex } from './tube';

const straight = (len: number) => (t: number, o: THREE.Vector3) => o.set(0, t * len, 0);
const mk = (radial: number, segs: number) => tube(straight(2), () => 0.1, radial, segs, (t) => t, { under: 0 });

describe('tubeLoIndex', () => {
  it('keeps the first and the last ring and stays inside the tube', () => {
    for (const [radial, segs] of [[6, 10], [6, 5], [5, 5], [4, 4], [4, 1], [8, 6], [3, 2]] as const) {
      const idx = tubeLoIndex(radial, segs), verts = (radial + 1) * (segs + 1);
      expect(idx.length % 3).toBe(0);
      expect(Math.max(...idx)).toBeLessThan(verts);
      expect(Math.min(...idx)).toBe(0);
      expect(idx.some((i) => i >= segs * (radial + 1))).toBe(true);
      // No degenerate triangle.
      for (let k = 0; k < idx.length; k += 3) expect(new Set([idx[k], idx[k + 1], idx[k + 2]]).size).toBe(3);
    }
  });
  it('is about a quarter of a 6 × 10 tube', () => {
    expect(tubeLoIndex(6, 10).length).toBe(3 * 5 * 6);
    expect(mk(6, 10).index!.count).toBe(6 * 10 * 6);
  });
  it('faces outward like the full tube', () => {
    const g = mk(6, 10), pos = g.getAttribute('position') as THREE.BufferAttribute, idx = tubeLoIndex(6, 10);
    const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3(), mid = new THREE.Vector3();
    for (let k = 0; k < idx.length; k += 3) {
      a.fromBufferAttribute(pos, idx[k]); b.fromBufferAttribute(pos, idx[k + 1]); c.fromBufferAttribute(pos, idx[k + 2]);
      n.crossVectors(b.clone().sub(a), c.clone().sub(a));
      mid.copy(a).add(b).add(c).multiplyScalar(1 / 3).setY(0);
      expect(n.dot(mid)).toBeGreaterThan(0);
    }
  });
});

describe('mergeWithLo', () => {
  it('offsets each tube and passes other pieces through unchanged', () => {
    const quad = new THREE.PlaneGeometry(1, 1);
    quad.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(12), 3));
    quad.setAttribute('aFlex', new THREE.Float32BufferAttribute(new Float32Array(4), 1));
    const a = mk(6, 10), b = mk(4, 4);
    const { geometry, lo } = mergeWithLo([a, quad, b]);
    expect(geometry.index!.count).toBe(a.index!.count + 6 + b.index!.count);
    expect(lo.index!.count).toBe(tubeLoIndex(6, 10).length + 6 + tubeLoIndex(4, 4).length);
    expect(lo.getAttribute('position')).toBe(geometry.getAttribute('position'));
    const n = geometry.getAttribute('position').count;
    for (const i of lo.index!.array) expect(i).toBeLessThan(n);
    // The second tube's triangles start after the first tube's and the quad's vertices.
    const tail = Array.from(lo.index!.array).slice(-tubeLoIndex(4, 4).length);
    expect(Math.min(...tail)).toBe(a.getAttribute('position').count + 4);
  });
});

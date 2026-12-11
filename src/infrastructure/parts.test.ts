import { Vector3 } from 'three';
import { describe, expect, test } from 'vitest';
import { BUILD_STATS } from '../ancon/vessels/common';
import { box, corners, finish, FRAME_INSET, frame, makeBuilders, toWorld, triangleCount, wall, type Footprint } from './parts';

const F: Footprint = { c: [0, 0], yaw: 0, hx: 3, hz: 2 };

describe('parts', () => {
  test('toWorld follows the three.js yaw convention; corners are the rectangle', () => {
    const fp = { c: [10, 20] as [number, number], yaw: Math.PI / 2, hx: 2, hz: 1 };
    const [x, z] = toWorld(fp, 1, 0);   // local +X → (cos, −sin) = (0, −1)
    expect(x).toBeCloseTo(10); expect(z).toBeCloseTo(19);
    expect(corners(fp).length).toBe(4);
    for (const [cx, cz] of corners(fp)) expect(Math.hypot(cx - 10, cz - 20)).toBeCloseTo(Math.hypot(2, 1));
  });
  test('finish returns only the materials that got pieces', () => {
    const b = makeBuilders();
    b.wood.box([1, 1, 1], [0, 0, 0], 0xffffff);
    const out = finish(b);
    expect(Object.keys(out)).toEqual(['wood']);
    expect(triangleCount(out.wood!)).toBe(12);
  });
  test('box passes its bevel (in metres) to the PartBuilder; 0 keeps the plain 12-triangle box', () => {
    const b = makeBuilders(), n = BUILD_STATS.bevelled;
    box(b.concrete, F, [1, 1, 1], 0, 0, 0, 0xffffff);
    box(b.concrete, F, [1, 1, 1], 2, 0, 0, 0xffffff, 0, undefined, 0.02);
    expect(BUILD_STATS.bevelled).toBe(n + 1);
    expect(triangleCount(finish(b).concrete!)).toBe(12 + 44);
  });
  test('frame: members and a sill from FRAME_INSET behind the wall face to a little in front of it; counted', () => {
    expect(FRAME_INSET).toBe(0.05);
    for (const face of ['x+', 'x-', 'z+', 'z-'] as const) {
      const b = makeBuilders(), n = BUILD_STATS.frames, s = face[1] === '+' ? 1 : -1, onX = face[0] === 'x';
      frame(b.wood, F, 0.9, 1.2, onX ? s * 1 : 0.4, 1.5, onX ? 0.4 : s * 1, face, 0xffffff);
      expect(BUILD_STATS.frames).toBe(n + 1);
      const p = finish(b).wood!.attributes.position, v = new Vector3();
      let behind = Infinity, front = -Infinity, low = Infinity, high = -Infinity;
      for (let i = 0; i < p.count; i++) {
        v.fromBufferAttribute(p, i);
        const out = s * ((onX ? v.x : v.z) - s * 1);   // outward distance from the wall face
        behind = Math.min(behind, out); front = Math.max(front, out); low = Math.min(low, v.y); high = Math.max(high, v.y);
      }
      expect(behind, face).toBeCloseTo(-FRAME_INSET, 5);
      expect(front, face).toBeGreaterThan(0.01); expect(front, face).toBeLessThanOrEqual(0.06);
      expect(low).toBeLessThan(1.5 - 0.6); expect(high).toBeGreaterThan(1.5 + 0.6);   // sill below, head above the opening
    }
  });
  test('wall: openings are true holes (a window) or notches (a door); the face keeps the rest', () => {
    for (const run of ['x', 'z'] as const) {
      const b = makeBuilders();
      wall(b.concrete, F, run, 1, -2, 2, 0, 3, 3, 0.2, [{ u: -0.8, y: 1.5, w: 1, h: 1.2 }, { u: 1, y: 1, w: 0.9, h: 2 }], 0xffffff);
      const g = finish(b).concrete!, p = g.attributes.position, a = new Vector3(), c = new Vector3(), d = new Vector3();
      let area = 0;
      for (let i = 0; i < p.count; i += 3) {
        a.fromBufferAttribute(p, i); c.fromBufferAttribute(p, i + 1).sub(a); d.fromBufferAttribute(p, i + 2).sub(a);
        const n = c.clone().cross(d), out = run === 'x' ? n.z : n.x;   // the outer face: normal along +z (+x), at 1.1
        if (out > 0.99 * n.length() && (run === 'x' ? a.z : a.x) > 1) area += n.length() / 2;
      }
      expect(area, run).toBeCloseTo(4 * 3 - 1 * 1.2 - 0.9 * 2, 4);
    }
  });
});

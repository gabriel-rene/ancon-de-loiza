import { describe, expect, test } from 'vitest';
import * as THREE from 'three';
import { flippedEdges, hasNaN, openEdges, signedVolume, tris } from '../shape/testing';
import { buildWheel as fromKit } from './carKit';
import { applyTintMask } from './materials';
import { buildWheel, WHEEL_TRIS, WHITE_WALL, type WheelKind } from './wheels';

const KINDS: WheelKind[] = ['disc', 'wood', 'wire'];

describe('buildWheel (Look §8; ruling R1: disc, wood and wire)', () => {
  for (const kind of KINDS) for (const detail of ['hi', 'lo'] as const) {
    test(`${kind} ${detail}: in budget, a unit wheel 0.56 wide on the z axis, closed, tintable 0 or 1`, () => {
      const g = buildWheel(detail, kind);
      expect(tris(g)).toBeLessThanOrEqual(WHEEL_TRIS[detail]);
      g.computeBoundingBox();
      const b = g.boundingBox!;
      for (const v of [b.max.x, b.max.y, -b.min.x, -b.min.y]) expect(Math.abs(v - 1)).toBeLessThanOrEqual(0.01);
      for (const v of [b.max.z, -b.min.z]) expect(Math.abs(v - 0.28)).toBeLessThanOrEqual(0.02);
      for (const a of ['position', 'normal', 'color', 'tintable']) expect(g.getAttribute(a), a).toBeDefined();
      const t = g.getAttribute('tintable');
      expect(t.count).toBe(g.getAttribute('position').count);
      for (let i = 0; i < t.count; i++) expect([0, 1]).toContain(t.getX(i));
      expect(openEdges(g)).toBe(0);
      expect(flippedEdges(g)).toBe(0);
      expect(signedVolume(g)).toBeGreaterThan(0);
      expect(hasNaN(g)).toBe(false);
      g.dispose();
    });
  }
  test('the default kind is the disc, and carKit re-exports it', () => {
    expect(tris(buildWheel('hi'))).toBe(tris(buildWheel('hi', 'disc')));
    expect(fromKit).toBe(buildWheel);
  });
  test('hi has 20 sides and lo 12 (the tread reaches ±1 at the quarter turns); the disc wheel tints only its sidewall band', () => {
    for (const [detail, sides] of [['hi', 20], ['lo', 12]] as const) {
      const g = buildWheel(detail), p = g.getAttribute('position'), t = g.getAttribute('tintable'), at = new Set<string>();
      let tinted = 0;
      for (let i = 0; i < p.count; i++) {
        const r = Math.hypot(p.getX(i), p.getY(i));
        if (r > 0.999) at.add(Math.atan2(p.getY(i), p.getX(i)).toFixed(3));
        if (t.getX(i) === 1) {
          tinted++;
          expect(r).toBeGreaterThan(0.55); expect(r).toBeLessThan(0.97);    // sidewall, not the tread or the hub
          expect(Math.abs(p.getZ(i))).toBeGreaterThan(0.2);
        }
      }
      expect(at.size).toBe(sides);
      expect(tinted).toBeGreaterThan(0);
    }
  });
  test('hi spoked wheels have spokes across the open middle (edges crossing r = 0.5 near the mid-plane); the disc has none', () => {
    const crossing = (g: THREE.BufferGeometry) => {
      const p = g.getAttribute('position'), ix = g.index!, r = (i: number) => Math.hypot(p.getX(i), p.getY(i));
      let n = 0;
      for (let t = 0; t < ix.count; t += 3) for (let e = 0; e < 3; e++) {
        const a = ix.getX(t + e), b = ix.getX(t + ((e + 1) % 3));
        if ((r(a) - 0.5) * (r(b) - 0.5) < 0 && Math.abs(p.getZ(a)) < 0.15 && Math.abs(p.getZ(b)) < 0.15) n++;
      }
      return n;
    };
    expect(crossing(buildWheel('hi', 'disc'))).toBe(0);
    expect(crossing(buildWheel('hi', 'wood'))).toBeGreaterThanOrEqual(12 * 4);
    expect(crossing(buildWheel('hi', 'wire'))).toBeGreaterThanOrEqual(16 * 3);
  });
});

test('white walls only on the 1950s cars (L)', () => {
  expect([...WHITE_WALL].sort()).toEqual(['publico', 'sedan50']);
});

test('applyTintMask: the instance colour reaches only where `tintable` is 1', () => {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true });
  applyTintMask(m);
  const sh = { vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms;
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  expect(sh.vertexShader).toContain('attribute float tintable');
  expect(sh.vertexShader).toContain('mix( color.rgb, instanceColor.rgb, tintable )');
  expect(m.customProgramCacheKey()).toBe('ancon-tint-mask');
  m.dispose();
});

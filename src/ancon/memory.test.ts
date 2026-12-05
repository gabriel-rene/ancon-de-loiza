// src/ancon/memory.test.ts
import * as THREE from 'three';
import { describe, expect, test } from 'vitest';
import { getEra } from '../data/eras';
import { eraTimings } from '../traffic/schedule';
import { createCrossingState, crossingState, legDuration } from './crossing';
import { applyMemoryLook, MEMORY, memoryFade } from './memory';

const T = eraTimings(getEra('2024'));
const at = (clock: number) => crossingState(clock, createCrossingState(), T);
const UNLOAD = T.load + T.castOff + T.cross + T.dock, MID = T.load + T.castOff + T.cross / 2;

describe('memoryFade', () => {
  test('1 under way; gone at the bank in Shore, the ride floor in Ride, steady with reduced motion', () => {
    expect(memoryFade(at(MID), T, false, false)).toBe(1);
    const docked = at(UNLOAD + MEMORY.fadeS + 0.1);
    expect(memoryFade(docked, T, false, false)).toBe(0);
    expect(memoryFade(docked, T, true, false)).toBe(MEMORY.rideFloor);
    expect(memoryFade(docked, T, false, true)).toBe(1);
    expect(memoryFade(at(T.load - MEMORY.fadeS - 0.1), T, false, false)).toBe(0);   // the next leg's load, before its ramp
  });
  test('fades out over the first fadeS of unload and back in over the last fadeS of load, monotonically', () => {
    const out = Array.from({ length: 11 }, (_, k) => memoryFade(at(UNLOAD + (k / 10) * MEMORY.fadeS), T, false, false));
    expect(out[0]).toBe(1); expect(out[10]).toBe(0);
    for (let k = 1; k <= 10; k++) expect(out[k]).toBeLessThanOrEqual(out[k - 1]);
    const L = legDuration(T), inn = Array.from({ length: 11 }, (_, k) => memoryFade(at(L + T.load - MEMORY.fadeS + (k / 10) * MEMORY.fadeS - 1e-9), T, false, false));
    expect(inn[0]).toBeCloseTo(0, 6); expect(inn[10]).toBeCloseTo(1, 6);
    for (let k = 1; k <= 10; k++) expect(inn[k]).toBeGreaterThanOrEqual(inn[k - 1]);
    expect(memoryFade(at(L + T.load), T, false, false)).toBe(1);   // cast-off: fully back
  });
  test('continuous over a round trip (no jumps at phase edges), in Shore and in Ride', () => {
    for (const riding of [false, true]) {
      let prev = memoryFade(at(0), T, riding, false);
      for (let c = 0.05; c <= 2 * legDuration(T); c += 0.05) {
        const f = memoryFade(at(c), T, riding, false);
        expect(Math.abs(f - prev), `${riding} @${c.toFixed(2)}`).toBeLessThan(0.05);
        expect(f).toBeGreaterThanOrEqual(riding ? MEMORY.rideFloor : 0);
        prev = f;
      }
    }
  });
});

describe('applyMemoryLook', () => {
  test('alpha-hashed gold, opacity = fade × MEMORY.opacity, hidden at fade 0', () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x808080 }), look = applyMemoryLook([m]);
    expect([m.alphaHash, m.transparent, m.emissive.getHex()]).toEqual([true, false, MEMORY.gold]);
    expect(m.emissiveIntensity).toBeCloseTo(MEMORY.glow);
    look.setFade(1); expect(m.opacity).toBeCloseTo(MEMORY.opacity); expect(m.visible).toBe(true);
    look.setFade(0.5); expect(m.opacity).toBeCloseTo(0.5 * MEMORY.opacity); expect(m.visible).toBe(true);
    look.setFade(0); expect(m.visible).toBe(false);
  });
  test('dispose puts every material back as it was', () => {
    const m = new THREE.MeshStandardMaterial({ color: 0x808080, emissive: 0x112233 }), v0 = m.version, look = applyMemoryLook([m]);
    expect(m.version).toBeGreaterThan(v0);   // needsUpdate: alphaHash changes the program
    look.setFade(0.3); look.dispose();
    expect([m.alphaHash, m.transparent, m.opacity, m.visible, m.emissive.getHex(), m.emissiveIntensity, m.color.getHex()])
      .toEqual([false, false, 1, true, 0x112233, 1, 0x808080]);
  });
  test('dispose restores colours exactly (not through 8-bit hex)', () => {
    const m = new THREE.MeshStandardMaterial(), c = new THREE.Color(0.123456, 0.654321, 0.333333), e = new THREE.Color(0.01, 0.002, 0.0003);
    m.color.copy(c); m.emissive.copy(e);
    const look = applyMemoryLook([m]); look.dispose();
    expect(m.color.toArray()).toEqual(c.toArray());
    expect(m.emissive.toArray()).toEqual(e.toArray());
  });
});

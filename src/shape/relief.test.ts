import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { addRelief, heightToNormal, setRelief } from './relief';

describe('heightToNormal', () => {
  it('a flat field is straight up everywhere', () => {
    const w = 16, h = 8, n = heightToNormal(new Uint8ClampedArray(w * h).fill(90), w, h, 4);
    expect(n.length).toBe(w * h * 4);
    for (let i = 0; i < w * h; i++) {
      expect(Math.abs(n[i * 4] - 128)).toBeLessThanOrEqual(1);
      expect(Math.abs(n[i * 4 + 1] - 128)).toBeLessThanOrEqual(1);
      expect(n[i * 4 + 2]).toBe(255);
      expect(n[i * 4 + 3]).toBe(255);
    }
  });
  it('a sine across u gives one wave in red, nothing in green, and tiles', () => {
    const w = 64, h = 8, hgt = new Uint8ClampedArray(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) hgt[y * w + x] = 127.5 + 127.5 * Math.sin((2 * Math.PI * x) / w);
    const n = heightToNormal(hgt, w, h, 20);
    let lo = 255, hi = 0;
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const r = n[(y * w + x) * 4];
      expect(Math.abs(n[(y * w + x) * 4 + 1] - 128)).toBeLessThanOrEqual(1);
      lo = Math.min(lo, r); hi = Math.max(hi, r);
    }
    expect(hi - lo).toBeGreaterThan(100);
    // slope follows cos: steepest rise (x = 0) and fall (x = w / 2) are opposite, the crests are level
    expect(Math.abs(n[(w / 4) * 4] - 128)).toBeLessThanOrEqual(2);
    expect(n[0]).not.toBe(n[(w / 2) * 4]);
    for (let y = 0; y < h; y++) expect(Math.abs(n[y * w * 4] - n[(y * w + w - 1) * 4])).toBeLessThanOrEqual(4);
  });
});

describe('addRelief / setRelief', () => {
  it('takes the map off and puts it back, bumping the material version', () => {
    const m = new THREE.MeshStandardMaterial(), tex = new THREE.Texture();
    addRelief(m, tex, 0.7);
    expect(m.normalMap).toBe(tex);
    expect(m.normalScale.x).toBeCloseTo(0.7);
    const v0 = m.version;
    setRelief(false);
    expect(m.normalMap).toBeNull();
    expect(m.version).toBeGreaterThan(v0);
    const v1 = m.version;
    setRelief(true);
    expect(m.normalMap).toBe(tex);
    expect(m.version).toBeGreaterThan(v1);
  });
  it('a material added while relief is off stays bare until it is turned on', () => {
    setRelief(false);
    const m = new THREE.MeshStandardMaterial(), tex = new THREE.Texture();
    addRelief(m, tex);
    expect(m.normalMap).toBeNull();
    setRelief(true);
    expect(m.normalMap).toBe(tex);
  });
  it('with relief off, a clone of a registered material has no normalMap (the memory ferry clones the shared materials)', () => {
    const m = new THREE.MeshStandardMaterial(), tex = new THREE.Texture();
    addRelief(m, tex);
    setRelief(false);
    expect(m.clone().normalMap).toBeNull();
    setRelief(true);
    expect(m.clone().normalMap).toBe(tex);
  });
});

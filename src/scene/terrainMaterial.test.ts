import { describe, expect, test } from 'vitest';
import { SHORE, shoreEdge, shoreUniforms, terrainFragment, updateShoreTime, updateShoreWater } from './terrainMaterial';
import { waterFragment } from './water/waterShader';

describe('the shore (Look §11)', () => {
  test('the fragment carries both uniforms and still has the wet band untouched', () => {
    expect(terrainFragment).toContain('uniform float uShoreTime;');
    expect(terrainFragment).toContain('uniform vec3 uShoreWater;');
    expect(terrainFragment).toContain('uniform vec3 uShoreSea;');
    expect(terrainFragment).toContain('float wet = 1.0 - smoothstep(0.05, 0.7, vW.y);');
    expect(terrainFragment).toContain('c *= mix(1.0, 0.5, wet);');
    expect(terrainFragment).toContain('csm_Roughness = mix(0.95, 0.3, wet);');
  });
  test('the constants are the brief\'s and are injected, not typed twice', () => {
    expect(SHORE).toMatchObject({ wash: 0.035, lap: 0.02, foam: 0.012, periods: [5.3, 3.1] });
    expect(terrainFragment).toContain('0.035');
    expect(terrainFragment).toContain('5.3');
    expect(terrainFragment).toContain('3.1');
    expect(terrainFragment).not.toMatch(/\$\{/);
  });
  test('the wash never gets mirror-glossy: roughness floor 0.3 or more, injected from SHORE', () => {
    expect(SHORE.glossFloor).toBeGreaterThanOrEqual(0.3);
    expect(terrainFragment).not.toContain('0.08, ');
    expect(terrainFragment).toContain('csm_Roughness = mix(csm_Roughness, 0.35,');
  });
  test('shoreEdge stays within wash ± lap for any time and phase', () => {
    for (let t = 0; t < 120; t += 0.37) {
      for (let phi = -12; phi <= 12; phi += 0.7) {
        const e = shoreEdge(t, phi);
        expect(e).toBeGreaterThanOrEqual(SHORE.wash - SHORE.lap - 1e-9);
        expect(e).toBeLessThanOrEqual(SHORE.wash + SHORE.lap + 1e-9);
      }
    }
  });
  test('shoreEdge is the brief\'s formula', () => {
    const t = 2.2, phi = 0.9, TAU = Math.PI * 2;
    const want = 0.035 + 0.02 * (0.6 * Math.sin((TAU * t) / 5.3 + phi) + 0.4 * Math.sin((TAU * t) / 3.1 + 1.7 * phi));
    expect(shoreEdge(t, phi)).toBeCloseTo(want, 12);
  });
  test('the feeder writes 0 every frame when frozen or under reduced motion, the clock otherwise', () => {
    shoreUniforms.uShoreTime.value = 7;
    updateShoreTime(true, 12.5);
    expect(shoreUniforms.uShoreTime.value).toBe(0);
    shoreUniforms.uShoreTime.value = 7;
    updateShoreTime(true, 13);
    expect(shoreUniforms.uShoreTime.value).toBe(0);
    updateShoreTime(false, 12.5);
    expect(shoreUniforms.uShoreTime.value).toBe(12.5);
  });
  test('the wash colour is the water body colour at zero depth, and darkens with the sun', () => {
    // Same constants as riverBody's shallow end in the water shader.
    expect(waterFragment).toContain('vec3(0.11, 0.09, 0.05)');
    expect(waterFragment).toContain('vec3(0.06, 0.30, 0.28)');
    updateShoreWater(1, [1, 1, 1]);
    const noon = shoreUniforms.uShoreWater.value.clone();
    expect(noon.r).toBeCloseTo(0.11, 6);
    expect(shoreUniforms.uShoreSea.value.g).toBeCloseTo(0.30, 6);
    updateShoreWater(-0.5, [1, 1, 1]);
    expect(shoreUniforms.uShoreWater.value.r).toBeCloseTo(0.11 * 0.12, 6);
  });
});

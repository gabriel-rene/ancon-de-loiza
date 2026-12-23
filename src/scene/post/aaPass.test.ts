import * as THREE from 'three';
import { expect, test } from 'vitest';
import { AA_LOOK, makeAAPass } from './aaPass';

test('the last pass smooths edges first, then lays the vignette and the grain over the smoothed picture', () => {
  const pass = makeAAPass(new THREE.PerspectiveCamera());
  const effects = (pass as unknown as { effects: { name: string; blendMode: { opacity: { value: number } } }[] }).effects;
  expect(effects.map((e) => e.name)).toEqual(['SMAAEffect', 'VignetteEffect', 'NoiseEffect']);
  expect(effects[2].blendMode.opacity.value).toBe(AA_LOOK.grain);
  pass.dispose();
});

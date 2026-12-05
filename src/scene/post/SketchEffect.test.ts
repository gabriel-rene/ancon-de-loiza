import { EffectAttribute } from 'postprocessing';
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { SketchEffect } from './SketchEffect';

test('setAmount drives the uAmount uniform', () => {
  const e = new SketchEffect(new THREE.PerspectiveCamera(), true); e.setAmount(0.4);
  expect(e.uniforms.get('uAmount')!.value).toBe(0.4);
  e.setAmount(2); expect(e.uniforms.get('uAmount')!.value).toBe(1);
  e.setAmount(-1); expect(e.uniforms.get('uAmount')!.value).toBe(0);
  e.dispose();
});

test('never a convolution effect; reads depth only with lines (without, it merges in place: no DEPTH sort)', () => {
  for (const lines of [true, false]) {
    const e = new SketchEffect(new THREE.PerspectiveCamera(), lines);
    expect(e.getAttributes() & EffectAttribute.DEPTH).toBe(lines ? EffectAttribute.DEPTH : 0);
    expect(/mainImage\([^)]*depth/.test(e.getFragmentShader()!)).toBe(lines);
    expect(e.getAttributes() & EffectAttribute.CONVOLUTION).toBe(0);
    expect(e.getFragmentShader()).not.toMatch(/mainUv|inputBuffer/);   // never samples the input at other texels
    expect(e.defines.has('LINES')).toBe(lines);                        // no lines: no edge samples compiled in
    e.dispose();
  }
});

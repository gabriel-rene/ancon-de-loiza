// src/people/material.test.ts
import * as THREE from 'three';
import { expect, test } from 'vitest';
import { applySkin, BoneTexture } from '../shape/skin';
import { createFigureMaterial } from './material';

const standard = () => ({ vertexShader: THREE.ShaderLib.standard.vertexShader, fragmentShader: THREE.ShaderLib.standard.fragmentShader, uniforms: {} } as unknown as THREE.WebGLProgramParametersWithUniforms);

test('the figure material patches the standard shader at chunks that exist in this three.js', () => {
  const m = createFigureMaterial();
  expect(m.roughness).toBeCloseTo(0.85); expect(m.side).toBe(THREE.DoubleSide);
  const sh = standard();
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  expect(sh.vertexShader).toContain('attribute float occlusion');
  expect(sh.vertexShader).toContain('vFigLocal = ');
  expect(sh.fragmentShader).toContain('diffuseColor.rgb *= figAo * figFabric(vFigLocal)');
  expect(sh.fragmentShader).toContain('figFr');
  expect(m.customProgramCacheKey()).toBe('ancon-figure-v3');
  m.dispose();
});

test('skinned (FigureBatch): fabric is in part metres — position × the scale of bone a (bone b when a is hidden) — after the skin, and the key names both hooks', () => {
  const m = createFigureMaterial(), tex = new BoneTexture(2, { bones: 17, colors: 19 });
  applySkin(m, tex);
  const sh = standard();
  m.onBeforeCompile(sh, {} as THREE.WebGLRenderer);
  const v = sh.vertexShader;
  expect(v).toMatch(/skinBone\(\w+, skinBones\.x\)/);
  expect(v).toMatch(/skinBone\(\w+, skinBones\.y\)/);
  expect(v).toContain('positionB');
  // Declarations first (the skin's helpers, then the figure's varyings), then main: the skin, then the fabric coordinates.
  const at = (s: string) => { const i = v.indexOf(s); expect(i, s).toBeGreaterThanOrEqual(0); return i; };
  expect(at('mat4 skinBone(')).toBeLessThan(at('void main()'));
  expect(at('varying vec3 vFigLocal')).toBeLessThan(at('void main()'));
  expect(at('transformed = skinPos')).toBeLessThan(at('vFigLocal = '));
  expect(v).not.toContain('instanceMatrix[0]');   // instance matrices are identity: the old per-part scale is gone
  expect(sh.fragmentShader).toContain('diffuseColor.rgb *= vSkinColor');
  expect(m.customProgramCacheKey()).toBe('ancon-figure-v3|ancon-skin-v1');
  m.dispose(); tex.dispose();
});

import * as THREE from 'three';
import { afterEach, expect, test, vi } from 'vitest';

afterEach(() => vi.unstubAllGlobals());

// Spec §6: relief is off on Low. The flag must be right before the first material is built (the memory ferry clones the
// shared vessel materials during the first render, long before any effect runs), so the store sets it where it is created.
test('with the start quality Low, the relief flag is off before the first material is made', async () => {
  vi.stubGlobal('window', { location: { search: '?q=low' }, localStorage: { getItem: () => null, setItem: () => {} } });
  vi.resetModules();
  const { useStore } = await import('./store');
  const { addRelief } = await import('../shape/relief');
  expect(useStore.getState().quality).toBe('low');
  const m = new THREE.MeshStandardMaterial(), tex = new THREE.Texture();
  addRelief(m, tex);
  expect(m.normalMap).toBeNull();
  expect(m.clone().normalMap).toBeNull();
});

test('a tier change reaches the relief flag at once, without waiting for a render or an effect', async () => {
  vi.stubGlobal('window', { location: { search: '?q=high' }, localStorage: { getItem: () => null, setItem: () => {} } });
  vi.resetModules();
  const { useStore } = await import('./store');
  const { addRelief } = await import('../shape/relief');
  const m = new THREE.MeshStandardMaterial(), tex = new THREE.Texture();
  addRelief(m, tex);
  expect(m.normalMap).toBe(tex);
  useStore.getState().setQuality('low');
  expect(m.normalMap).toBeNull();
  useStore.getState().setQuality('medium');
  expect(m.normalMap).toBe(tex);
});

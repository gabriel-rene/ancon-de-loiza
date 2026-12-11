import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { WorldFields } from '../terrain/fields';
import { sunUniforms } from './sunUniforms';
import { makeTerrainMaterial, updateShoreTime, updateShoreWater } from './terrainMaterial';
import { useStore } from '../state/store';
import { prefersReducedMotion } from '../ui/motion';
import type { Sun } from './useSun';
import { makeInfoTexture } from './useWorldFields';

function buildGeometry(f: WorldFields, holeHalf = 0) {
  const { size, cell, minX, minZ } = f.grid;
  const span = cell * (size - 1);
  const geom = new THREE.PlaneGeometry(span, span, size - 1, size - 1);
  geom.rotateX(-Math.PI / 2);
  geom.translate(minX + cell / 2 + span / 2, 0, minZ + cell / 2 + span / 2);
  const pos = geom.attributes.position as THREE.BufferAttribute;
  for (let k = 0; k < pos.count; k++) {
    let y = f.height[k];
    const x = pos.getX(k), z = pos.getZ(k);
    if (holeHalf > 0 && Math.abs(x) < holeHalf && Math.abs(z) < holeHalf) y -= 40; // hidden under near terrain
    pos.setY(k, y);
  }
  geom.computeVertexNormals();
  return geom;
}

function TerrainMesh({ f, holeHalf = 0, shadows }: { f: WorldFields; holeHalf?: number; shadows: boolean }) {
  const { geom, mat, tex, wtex } = useMemo(() => {
    const extent = f.grid.cell * f.grid.size;
    const tex = makeInfoTexture(f.info, f.grid.size);
    const wtex = makeInfoTexture(f.waterInfo, f.grid.size);   // the water's own river flag, for the shore's colour
    return { geom: buildGeometry(f, holeHalf), mat: makeTerrainMaterial(tex, new THREE.Vector4(f.grid.minX, f.grid.minZ, extent, 0), wtex), tex, wtex };
  }, [f, holeHalf]);
  useEffect(() => () => { geom.dispose(); mat.dispose(); tex.dispose(); wtex.dispose(); }, [geom, mat, tex, wtex]);
  return <mesh geometry={geom} material={mat} receiveShadow={shadows} castShadow={false} />;
}

export function Terrain({ near, far, shadows, sun }: { near: WorldFields; far: WorldFields; shadows: boolean; sun: Sun }) {
  useEffect(() => {
    sunUniforms.uSunDir.value.copy(sun.dir);
    sunUniforms.uSunColor.value.setRGB(...sun.atm.sunColor);
    sunUniforms.uSunI.value = sun.atm.sunIntensity;
    updateShoreWater(sun.dir.y, sun.atm.sunColor);
  }, [sun]);
  // The shore's lap clock (Look §11): still when frozen or when the visitor asked for less motion.
  const frozen = useStore((s) => s.frozen);
  const reduced = useRef(prefersReducedMotion());
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const on = () => { reduced.current = mq.matches; };
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, []);
  useFrame((state) => updateShoreTime(frozen || reduced.current, state.clock.elapsedTime));
  const holeHalf = (near.grid.cell * near.grid.size) / 2 - 20;
  return (
    <group>
      <TerrainMesh f={near} shadows={shadows} />
      <TerrainMesh f={far} holeHalf={holeHalf} shadows={false} />
    </group>
  );
}

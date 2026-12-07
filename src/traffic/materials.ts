import * as THREE from 'three';
import { vesselMaterials } from '../ancon/materials';

export type TrafficMaterialId = 'paint' | 'glass' | 'trim' | 'dark' | 'wheel' | 'hide' | 'wood' | 'bike';
let mats: Record<TrafficMaterialId, THREE.Material> | null = null;
const tinted = (m: THREE.MeshStandardMaterial) => { applyTintMask(m); return m; };
/**
 * One set for the app's life (never disposed, like infraMaterials). Paint: clear-coated, colour per instance; the vertex colour is road dust
 * toward the sills (white = clean; carBody).
 * Glass: dark, tinted and glossy so it takes the sky, see-through (the 'hi' cabins are hollow; drivers show, spec §5);
 * no depth write, drawn after the opaque meshes (TrafficSet sets its renderOrder); both sides in one pass (forceSinglePass:
 * the panes share one tint, so their order hardly shows, and each glass mesh is one draw call, not two).
 * Trim: chrome (vertex colours pick chrome, lamps).
 * Dark: rough vertex-coloured parts (grille, tail lights, seams, plates, undercarriage). Hide: animal coat × instance tint.
 * Wheel: vertex-coloured tyre, rim and hubcap; the sidewall band takes the instance colour (applyTintMask: white wall or black).
 */
export function trafficMaterials(): Record<TrafficMaterialId, THREE.Material> {
  return (mats ??= {
    paint: new THREE.MeshPhysicalMaterial({ color: 0xffffff, vertexColors: true, roughness: 0.42, metalness: 0.05, clearcoat: 0.7, clearcoatRoughness: 0.22 }),
    glass: new THREE.MeshStandardMaterial({ color: 0x1a2226, roughness: 0.06, metalness: 0.35, transparent: true, opacity: 0.34, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    trim: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.85 }),
    dark: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, metalness: 0 }),
    wheel: tinted(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.25 })),
    hide: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, metalness: 0 }),
    wood: vesselMaterials().wood,
    bike: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5, metalness: 0.3 }),
  });
}

/**
 * Instance colour applies only where the `tintable` attribute is 1 (the rest keeps its vertex colour). Every geometry drawn
 * with `m` needs the attribute (src/traffic/wheels.ts). Without an instance colour the vertex colour shows everywhere.
 */
export function applyTintMask(m: THREE.MeshStandardMaterial): void {
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float tintable;')
      .replace('#include <color_vertex>', `#include <color_vertex>
#if defined( USE_INSTANCING_COLOR ) && defined( USE_COLOR )
  vColor.rgb = mix( color.rgb, instanceColor.rgb, tintable );
#endif`);
  };
  m.customProgramCacheKey = () => 'ancon-tint-mask';
}

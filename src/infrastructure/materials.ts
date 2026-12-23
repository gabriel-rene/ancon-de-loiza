import * as THREE from 'three';
import { canvasTexture, vesselMaterials } from '../ancon/materials';
import { addRelief, reliefTexture } from '../shape/relief';
import type { RoadSurface } from '../data/eras';
import type { InfraMaterialId } from './parts';
import { paintConcrete, paintConcreteHeight, paintRoad, paintSigns, paintThatch, paintZinc, paintZincHeight } from './textures';

let cache: Record<InfraMaterialId, THREE.Material> | null = null;
/**
 * Built once for the app's life. Wood and iron are the vessel's own (weathered plank map, dark iron); `sign` is the
 * lettering atlas; `glow` is unlit, for flames and bulbs (their tint is the vertex colour; setGlow sets the strength).
 */
export function infraMaterials() {
  const v = vesselMaterials();
  if (cache) return cache;
  const signs = paintSigns(), signMap = canvasTexture(signs.canvas);
  signMap.wrapS = signMap.wrapT = THREE.ClampToEdgeWrapping;
  signs.ready.then(() => { signMap.needsUpdate = true; });
  cache = {
    wood: v.wood, iron: v.iron,
    // Lettering lies 2–12 mm in front of its wall or board. Past ~150 m that is less than one step of the depth
    // buffer, so the wall showed through in patches that came and went. The polygon offset keeps it in front at
    // any distance (it counts in depth-buffer steps, not in metres). Both sides: the awning is seen from below.
    sign: new THREE.MeshStandardMaterial({ map: signMap, vertexColors: true, roughness: 0.8, side: THREE.DoubleSide,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -4 }),
    concrete: new THREE.MeshStandardMaterial({ map: canvasTexture(paintConcrete()), vertexColors: true, roughness: 0.92 }),
    zinc: new THREE.MeshStandardMaterial({ map: canvasTexture(paintZinc()), vertexColors: true, roughness: 0.55, metalness: 0.4 }),
    thatch: new THREE.MeshStandardMaterial({ map: canvasTexture(paintThatch()), vertexColors: true, roughness: 1 }),
    glow: new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, side: THREE.DoubleSide }),
  };
  addRelief(cache.concrete as THREE.MeshStandardMaterial, reliefTexture(paintConcreteHeight(), 5));
  addRelief(cache.zinc as THREE.MeshStandardMaterial, reliefTexture(paintZincHeight(), 3));
  setGlow(glowLevel);
  return cache;
}

/** Glow strength: a lit flame by day is a pale dab (DAY); at night it passes the bloom threshold (NIGHT ≈ 1.6, Post.tsx). */
const GLOW = { day: 0.6, night: 2.4 };
let glowLevel = 0;
/** 0 (midday) … 1 (dusk and night): scales every `glow` piece (the candle; later the festoon bulbs) at once. */
export function setGlow(level: number) {
  glowLevel = THREE.MathUtils.clamp(level, 0, 1);
  if (cache) (cache.glow as THREE.MeshBasicMaterial).color.setScalar(GLOW.day + (GLOW.night - GLOW.day) * glowLevel);
}

const roads = new Map<RoadSurface, THREE.MeshStandardMaterial>();
/** Story-road strip material per surface; the polygon offset keeps it above the terrain it lies on. */
export function roadMaterial(s: RoadSurface) {
  let m = roads.get(s);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ map: canvasTexture(paintRoad(s)), roughness: s === 'asphalt' ? 0.85 : 0.97,
      polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    roads.set(s, m);
  }
  return m;
}

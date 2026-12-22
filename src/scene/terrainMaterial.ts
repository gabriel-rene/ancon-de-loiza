import * as THREE from 'three';
import CustomShaderMaterial from 'three-custom-shader-material/vanilla';
import { keyed } from './glsl/shaderKey';
import { SNOISE_GLSL } from './glsl/noise';
import { groundUniforms } from './groundUniforms';
import { sunUniforms } from './sunUniforms';
import { glslFloat } from '../ancon/wakeConstants';

/** Look §11, the shore (m, m, m, s; glossFloor: roughness of the wash, kept well above the brief's 0.08, which drew a mirror-bright strip at the waterline — Fix round 1): the wash's mean height above the water plane, how far its upper edge laps, the foam line's thickness, the two lap periods. */
export const SHORE = { wash: 0.035, lap: 0.02, foam: 0.012, periods: [5.3, 3.1], glossFloor: 0.35 } as const;
const TAU = Math.PI * 2;
/** The wash's upper edge (m above the water plane) at time t (s) and lap phase phi (rad). Same formula as the shader's. */
export function shoreEdge(t: number, phi: number): number {
  return SHORE.wash + SHORE.lap * (0.6 * Math.sin((TAU * t) / SHORE.periods[0] + phi) + 0.4 * Math.sin((TAU * t) / SHORE.periods[1] + 1.7 * phi));
}

/** Shared by every terrain material (like the sun's), so an era change needs no re-feeding. */
export const shoreUniforms = {
  uShoreTime: { value: 0 },
  /** The water's base colour at the shore where the water is river (brown), and where it is sea or pond (teal). */
  uShoreWater: { value: new THREE.Color(0.11, 0.09, 0.05) },
  uShoreSea: { value: new THREE.Color(0.06, 0.30, 0.28) },
};
/** Per frame, from <Terrain>: the lap clock, held at 0 when frozen or under reduced motion. No allocation. */
export function updateShoreTime(still: boolean, seconds: number) {
  shoreUniforms.uShoreTime.value = still ? 0 : seconds;
}
/**
 * The water's base colour at the shore, written when the sun changes: the shallow ends of the water shader's
 * `riverBody` and `seaBody` (waterShader.ts, depth 0), dimmed by the sun the same way
 * (`body = ... * (0.12 + 0.88 * sunUp) * mix(1, uSunColor, 0.5)`). The test keeps the constants in step with the water shader.
 * The terrain picks between the two with the water's own river flag (see `uWaterInfo`).
 */
export function updateShoreWater(sunDirY: number, sunColor: readonly [number, number, number]) {
  const sunUp = Math.min(Math.max(sunDirY * 4, 0), 1);
  const k = 0.12 + 0.88 * sunUp;
  const r = k * (0.5 + 0.5 * sunColor[0]), gr = k * (0.5 + 0.5 * sunColor[1]), b = k * (0.5 + 0.5 * sunColor[2]);
  shoreUniforms.uShoreWater.value.setRGB(0.11 * r, 0.09 * gr, 0.05 * b);
  shoreUniforms.uShoreSea.value.setRGB(0.06 * r, 0.30 * gr, 0.28 * b);
}

const g = glslFloat;
export const terrainFragment = /* glsl */ `
      uniform sampler2D uInfo; uniform vec4 uRect;
      uniform sampler2D uLitter; uniform vec4 uLitterRect;
      uniform sampler2D uCover; uniform vec4 uCoverRect;
      uniform sampler2D uGround; uniform vec4 uGroundRect; uniform float uRoadSurface;
      uniform vec3 uSunDir; uniform vec3 uSunColor; uniform float uSunI;
      uniform float uShoreTime; uniform vec3 uShoreWater; uniform vec3 uShoreSea; uniform sampler2D uWaterInfo;
      varying vec3 vW; varying vec3 vNw;
      ${SNOISE_GLSL}
      void main(){
        // Land-class weights (sand, mud, forest) come from rasterised OSM polygons with straight edges and
        // one flat value inside. Warp the lookup by ~±22 m of low-frequency noise so the edges wander
        // like real field margins, whatever the cell size (6a open items 2 and 5).
        // One noise call (snoise is the shader's main cost at 2× DPR): its value and its negation push the
        // lookup along the two diagonals, enough to break every straight edge.
        float w = snoise(vW.xz * 0.022 + 3.0);
        vec2 warp = vec2(w, w * (0.4 - 0.6 * sign(w))) * 22.0;
        vec4 m = texture2D(uInfo, (vW.xz + warp - uRect.xy) / uRect.z);
        float n0 = snoise(vW.xz * 0.006 + 11.0) * 0.5 + 0.5;   // ~170 m patches: lush vs dry pasture
        float n = snoise(vW.xz * 0.06) * 0.5 + 0.5;
        float n2 = snoise(vW.xz * 0.7) * 0.5 + 0.5;
        float n3 = snoise(vW.xz * 3.1) * 0.5 + 0.5;
        // Woodland floor is not one flat dark tint: the dry-pasture patches (n0) thin it to glades (item 2).
        float glade = smoothstep(0.55, 0.85, n0 + 0.15 * (n - 0.5));
        m.b *= 1.0 - 0.5 * glade;
        vec3 lush = mix(vec3(0.07,0.17,0.03), vec3(0.13,0.24,0.05), n);
        vec3 dry = mix(vec3(0.21,0.22,0.07), vec3(0.30,0.27,0.10), n);
        vec3 grass = mix(lush, dry, 0.2 + 0.45 * smoothstep(0.3, 0.85, n0)) * mix(0.85, 1.1, n3);
        vec3 forest = vec3(0.035,0.085,0.025) * mix(0.8, 1.2, n2);
        vec3 sand = mix(vec3(0.70,0.57,0.38), vec3(0.82,0.70,0.50), n2) * mix(0.92, 1.05, n3);
        vec3 mud = mix(vec3(0.15,0.10,0.06), vec3(0.24,0.17,0.10), n2);
        vec3 c = grass;
        c = mix(c, forest, m.b);
        c = mix(c, sand, m.r);
        c = mix(c, mud, m.g);
        // Casuarina needle litter: a brown, fibrous floor under the belts (weight from <Vegetation>).
        vec2 lu = (vW.xz - uLitterRect.xy) / uLitterRect.z;
        float inL = step(0.0, lu.x) * step(lu.x, 1.0) * step(0.0, lu.y) * step(lu.y, 1.0);
        float litter = texture2D(uLitter, lu).r * inL * (1.0 - m.g);
        // Lighter and thinner than the first cut: from the Sky view a belt read as one dark blob (item 4).
        vec3 needles = mix(vec3(0.20,0.12,0.06), vec3(0.28,0.18,0.09), n2) * mix(0.85, 1.1, n3);
        c = mix(c, needles, 0.6 * litter);
        // Far ground cover: same habitat weights as the near clumps, tinted in past their radius.
        vec2 cu = (vW.xz - uCoverRect.xy) / uCoverRect.z;
        float inC = step(0.0, cu.x) * step(cu.x, 1.0) * step(0.0, cu.y) * step(cu.y, 1.0);
        vec4 cov = texture2D(uCover, cu) * inC;
        vec3 vine = mix(vec3(0.10,0.20,0.05), vec3(0.16,0.27,0.07), n3);
        float vineP = cov.b * smoothstep(0.45, 0.7, snoise(vW.xz * 0.35) * 0.5 + 0.5);   // patches on the sand
        c = mix(c, vine, 0.8 * vineP);
        vec3 reed = mix(vec3(0.12,0.17,0.05), vec3(0.20,0.22,0.09), n2);
        c = mix(c, reed, 0.6 * cov.g * (1.0 - m.r));
        c *= mix(1.0, mix(0.92, 1.06, n3), cov.r);                                        // grass: slight tuft mottling
        // Phase 4a: main roads and paths (R) and trodden dirt (G), painted from <Infrastructure>.
        vec2 gu = (vW.xz - uGroundRect.xy) / uGroundRect.z;
        float inG = step(0.0, gu.x) * step(gu.x, 1.0) * step(0.0, gu.y) * step(gu.y, 1.0);
        vec4 gm = texture2D(uGround, gu) * inG;
        vec3 roadSand = mix(vec3(0.50,0.41,0.27), vec3(0.62,0.51,0.35), n2) * mix(0.9, 1.05, n3);
        vec3 roadGravel = mix(vec3(0.33,0.31,0.27), vec3(0.44,0.41,0.36), n3);
        vec3 roadAsphalt = mix(vec3(0.085,0.085,0.09), vec3(0.14,0.14,0.14), n2);
        vec3 roadC = uRoadSurface < 0.5 ? roadSand : uRoadSurface < 1.5 ? roadGravel : roadAsphalt;
        vec3 dirt = mix(vec3(0.22,0.16,0.10), vec3(0.32,0.25,0.16), n2) * mix(0.9, 1.05, n3);
        c = mix(c, dirt, 0.85 * gm.g);
        c = mix(c, roadC, gm.r);
        float wet = 1.0 - smoothstep(0.05, 0.7, vW.y);
        c *= mix(1.0, 0.5, wet);
        float slope = 1.0 - clamp(vNw.y, 0.0, 1.0);
        c = mix(c, mud * 1.2, smoothstep(0.2, 0.55, slope) * (1.0 - m.r));
        csm_DiffuseColor = vec4(c, 1.0);
        csm_Roughness = mix(0.95, 0.3, wet);
        // Grass sheen: vertical blades catch a low sun far better than the flat ground
        // plane (irradiance ~ cos(elevation), not sin), which is what makes pasture glow
        // at golden hour. Rather than an unshadowed emissive add, tilt the shading normal
        // toward the horizontal sun direction so the effect goes through the normal
        // (shadowed) lighting loop and disappears inside shadows (e.g. under trees).
        float grassy = (1.0 - m.r) * (1.0 - m.g) * (1.0 - m.b) * (1.0 - wet) * (1.0 - litter) * (1.0 - gm.r) * (1.0 - gm.g);
        vec3 sunH = normalize(vec3(uSunDir.x, 0.0, uSunDir.z) + vec3(1e-4));
        float lowSun = 1.0 - smoothstep(0.15, 0.6, uSunDir.y);          // only near golden hour
        lowSun *= smoothstep(-0.035, 0.035, uSunDir.y);                 // 0 below horizon (matches atmosphereFor's day ramp)
        vec3 bladeN = normalize(mix(vNw, normalize(vNw * 0.55 + sunH * 0.45), grassy * lowSun));
        csm_FragNormal = normalize((viewMatrix * vec4(bladeN, 0.0)).xyz);
        // Look §11, the shore: a thin wash in the water's colour and gloss in the first centimetres above the
        // plane, its upper edge lapping on two slow sines, with a broken foam line at the edge. Only fragments
        // near the water pay; the wet band above is untouched. No new noise: phase and break-up reuse n, n2, n3.
        if (vW.y > 0.0 && vW.y < ${g(SHORE.wash + SHORE.lap + SHORE.foam)}) {
          float phi = n * 9.0;
          float lap = 0.6 * sin(6.2831853 * uShoreTime / ${g(SHORE.periods[0])} + phi) + 0.4 * sin(6.2831853 * uShoreTime / ${g(SHORE.periods[1])} + 1.7 * phi);
          float edge = ${g(SHORE.wash)} + ${g(SHORE.lap)} * lap;
          float d = vW.y - edge;
          float wash = 1.0 - smoothstep(-0.03, 0.006, d);
          float line = smoothstep(-${g(SHORE.foam)}, -${g(SHORE.foam * 0.55)}, d) * (1.0 - smoothstep(-${g(SHORE.foam * 0.3)}, ${g(SHORE.foam * 0.15)}, d));
          // broken: patches from the ground's own n2/n3, thinned and thickened by the lap itself so the line pulses in pieces
          float broken = smoothstep(0.46, 0.62, n2 + 0.8 * (n3 - 0.5) + 0.15 * sin(vW.x * 2.3 + vW.z * 1.7)) * smoothstep(-0.8, 0.5, lap);
          float sunUp = clamp(uSunDir.y * 4.0, 0.0, 1.0);
          vec3 foamC = vec3(0.8) * (0.15 + 0.85 * sunUp) * mix(vec3(1.0), uSunColor, 0.3);
          // the water's own river flag (G of its info grid, same rect as this terrain): river brown or sea teal
          vec3 body = mix(uShoreSea, uShoreWater, smoothstep(0.55, 0.85, texture2D(uWaterInfo, (vW.xz - uRect.xy) / uRect.z).g));
          vec3 shore = mix(body, foamC, 0.9 * line * broken);
          csm_DiffuseColor = vec4(mix(c, shore, wash), 1.0);
          csm_Roughness = mix(csm_Roughness, ${g(SHORE.glossFloor)}, wash * (1.0 - line * broken));
        }
      }`;

export function makeTerrainMaterial(info: THREE.Texture, rect: THREE.Vector4, waterInfo: THREE.Texture) {
  return new CustomShaderMaterial(keyed({
    baseMaterial: THREE.MeshStandardMaterial,
    uniforms: { uInfo: { value: info }, uRect: { value: rect }, uWaterInfo: { value: waterInfo }, ...sunUniforms, ...groundUniforms, ...shoreUniforms },
    vertexShader: /* glsl */ `
      varying vec3 vW; varying vec3 vNw;
      void main(){ vW = (modelMatrix * vec4(position,1.0)).xyz; vNw = normalize(mat3(modelMatrix) * normal); }`,
    fragmentShader: terrainFragment,
  }));
}

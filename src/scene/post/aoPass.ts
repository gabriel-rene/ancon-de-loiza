import { N8AOPostPass } from 'n8ao';
import type { Camera, Scene } from 'three';
import { opaqueAO } from './opaqueAO';

/** The ambient-occlusion look (6a): radius and falloff in metres, half-resolution AO with a depth-aware upsample. */
export const AO_LOOK = { aoRadius: 3, distanceFalloff: 1.5, intensity: 2.2, halfRes: true, aoSamples: 16, denoiseSamples: 4, denoiseRadius: 12 };

/**
 * The scene's ambient-occlusion pass, made by hand and mounted as a <primitive>. @react-three/postprocessing's <N8AO>
 * makes the same pass, but marks it so the composer appends a CopyPass: one more full-screen draw of a half-float
 * buffer, about 1 ms a frame on a 4K window. As a plain pass, the last EffectPass draws to the screen itself.
 * `opaqueAO` keeps it on the opaque-only path.
 */
export function makeAOPass(scene: Scene, camera: Camera): N8AOPostPass {
  const pass = new N8AOPostPass(scene, camera);
  Object.assign(pass.configuration, AO_LOOK);
  opaqueAO(pass);
  return pass;
}

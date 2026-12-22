import { BlendFunction, EffectPass, NoiseEffect, SMAAEffect, VignetteEffect } from 'postprocessing';
import type { Camera } from 'three';

/** The frame's last touches: vignette offset and darkness, film grain opacity. */
export const AA_LOOK = { offset: 0.3, darkness: 0.5, grain: 0.025 };

/**
 * The last pass: edge smoothing (SMAA), then the vignette and the grain. A pass of its own, after the pass that ends
 * on the tone mapping. SMAA reads its pass's input picture, whatever effects stand before it in that pass. Merged
 * with fog, bloom and tone mapping it smoothed the raw high-range picture: a half-covered pixel between a bright sky
 * and a dark tree stayed almost as bright as the sky after tone mapping, so tree lines and roofs kept hard steps that
 * crawled when the camera moved. Here it works on the picture as the screen shows it. Made by hand, not as an
 * <EffectGroup>: a group makes the composer end on a full-screen copy (see aoPass.ts).
 */
export function makeAAPass(camera: Camera): EffectPass {
  const noise = new NoiseEffect({ premultiply: true, blendFunction: BlendFunction.COLOR_DODGE });
  noise.blendMode.opacity.value = AA_LOOK.grain;
  return new EffectPass(camera, new SMAAEffect(), new VignetteEffect({ offset: AA_LOOK.offset, darkness: AA_LOOK.darkness }), noise);
}

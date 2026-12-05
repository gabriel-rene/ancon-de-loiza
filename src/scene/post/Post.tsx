import { useFrame, useThree } from '@react-three/fiber';
import { Bloom, EffectComposer, EffectGroup, N8AO, Noise, SMAA, ToneMapping, Vignette } from '@react-three/postprocessing';
import { ToneMappingMode, type EffectPass } from 'postprocessing';
import { useEffect, useMemo, useRef, type ReactElement, type RefObject } from 'react';
import { useStore } from '../../state/store';
import { eraDip } from '../../ui/dipController';
import { prefersReducedMotion } from '../../ui/motion';
import type { Sun } from '../useSun';
import { GradeEffect } from './GradeEffect';
import { HeightFogEffect } from './HeightFogEffect';
import { opaqueAO } from './opaqueAO';
import { SketchEffect } from './SketchEffect';
import { sketchClock } from './sketchClock';

declare global {
  interface Window {
    /** ?debug=1, 1821 only: the sketch's live amount and whether its own pass (lines variant) is on; null = no own pass. */
    __ANCON_SKETCH__?: { amount: number; pass: boolean | null };
  }
}

/**
 * The 1821 sketch opening's driver (spec §6.3): arms the clock when the era becomes 1821 (not frozen, not reduced
 * motion), ticks it while the dip or the loading still covers the scene, cancels it on leaving 1821 or unmount, and
 * feeds the effect `?sketch=` or the clock's amount. `pass`: the lines variant's own EffectPass, switched off while
 * the amount is 0 so the settled chapter pays no full-screen draw for it (the composer skips disabled passes).
 */
function useSketch(fx: SketchEffect | null, sketch: boolean, pass: RefObject<EffectPass | null>) {
  useEffect(() => {
    if (!sketch) return;
    if (!useStore.getState().frozen && !prefersReducedMotion()) sketchClock.arm();
    if (useStore.getState().debug) window.__ANCON_SKETCH__ = { amount: sketchClock.amount, pass: null };
    return () => { sketchClock.cancel(); delete window.__ANCON_SKETCH__; };
  }, [sketch]);
  useFrame((_, dt) => {
    if (!fx) return;
    // Hitch guard: the first frames after the swap can be long; the hold must not be skipped by one of them.
    sketchClock.tick(Math.min(dt, 0.1), eraDip.opacity() > 0 || !window.__ANCON_READY__);
    const amount = useStore.getState().sketch ?? sketchClock.amount;
    fx.setAmount(amount);
    // EffectGroup re-enables a freshly built pass for one frame; this corrects it in the next useFrame.
    if (pass.current) pass.current.enabled = amount > 0;
    const dbg = window.__ANCON_SKETCH__;
    if (dbg) { dbg.amount = amount; dbg.pass = pass.current ? pass.current.enabled : null; }
  });
}

/**
 * `sketch`: the era is 1821; only then is a SketchEffect in the chain. It stays mounted for the whole chapter, so
 * adding and removing it (an EffectPass rebuild, a shader compile) happens under the dip, not as a hitch when the
 * opening ends. With `sketchLines` it reads depth, which postprocessing's EffectPass would sort ahead of Bloom and
 * ToneMapping in the merged pass, so it gets its own pass (disabled at amount 0); without lines it merges in place
 * and idles on one uniform branch.
 */
export function Post({ sun, ao, sketch, sketchLines }: { sun: Sun; ao: boolean; sketch: boolean; sketchLines: boolean }) {
  const camera = useThree((s) => s.camera);
  const fog = useMemo(() => new HeightFogEffect(camera), [camera]);
  const grade = useMemo(() => new GradeEffect(), []);
  const sketchFx = useMemo(() => (sketch ? new SketchEffect(sketchLines) : null), [sketch, sketchLines]);
  useEffect(() => fog.setAtmosphere(sun), [fog, sun]);
  useEffect(() => grade.set(sun.atm.exposure, sun.atm.balance, sun.atm.saturation), [grade, sun]);
  useEffect(() => () => { fog.dispose(); grade.dispose(); }, [fog, grade]);
  useEffect(() => () => sketchFx?.dispose(), [sketchFx]);
  const sketchPass = useRef<EffectPass | null>(null);
  useSketch(sketchFx, sketch, sketchPass);
  return (
    <EffectComposer multisampling={0}>
      {(
        [
          ao ? <N8AO key="ao" ref={opaqueAO} aoRadius={3} distanceFalloff={1.5} intensity={2.2} halfRes /> : null,
          <primitive key="fog" object={fog} />,
          // Threshold ~1 (HDR, pre-tonemap): the sun disc, the glow around it and the water
          // glint bloom softly; the lit landscape (well under 1) does not.
          <Bloom key="bloom" mipmapBlur intensity={0.3} luminanceThreshold={1.6} luminanceSmoothing={0.4} radius={0.6} />,
          <primitive key="grade" object={grade} />,
          <ToneMapping key="tonemap" mode={ToneMappingMode.ACES_FILMIC} />,
          // 1821 only: after the tonemap (display-range colour, so the paper is the paper), before the vignette.
          sketchFx && sketchLines ? <EffectGroup key="sketch" ref={sketchPass}><primitive object={sketchFx} /></EffectGroup> : null,
          sketchFx && !sketchLines ? <primitive key="sketch-wash" object={sketchFx} /> : null,
          <Vignette key="vignette" offset={0.3} darkness={0.5} />,
          // postprocessing sorts convolution effects (SMAA) to the front of their merged pass, so SMAA runs first in it and never sees the grain.
          <SMAA key="smaa" />,
          <Noise key="noise" opacity={0.025} premultiply />,
        ] as (ReactElement | null)[]
      ).filter(Boolean)}
    </EffectComposer>
  );
}

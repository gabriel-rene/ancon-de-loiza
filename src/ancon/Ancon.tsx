import { useFrame } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import type { Era } from '../data/eras';
import type { QualitySettings } from '../quality';
import { useStore } from '../state/store';
import { prefersReducedMotion } from '../ui/motion';
import { sampleField, type WorldFields } from '../terrain/fields';
import { landingPadsFor, placementFields } from '../terrain/placementFields';
import { advanceClock, defaultCrossingStart } from './crossing';
import { castActors } from './crew';
import { CrewSet } from './CrewSet';
import { apronRests, restLift } from './docking';
import { crossingGeometry } from './geometry';
import { vesselMaterials } from './materials';
import { applyMemoryLook, memoryFade, type MemoryLook } from './memory';
import { apronLift, computeVesselPose, makePoseContext } from './pose';
import { RopeSet } from './RopeSet';
import { seatAnchors } from './seats';
import { vesselSpec } from './spec';
import { dockEnv } from '../traffic/env';
import { eraTimings, LegCache } from '../traffic/schedule';
import { TrafficSet, trafficLooks } from '../traffic/TrafficSet';
import { anconTiming } from './stats';
import { emitVesselPose, sharedVesselPose } from './vesselPose';
import { buildVessel } from './vessels';
import { clearWakeUniforms, updateWakeUniforms } from './wakeUniforms';

/**
 * Ancon's useFrame priority. Negative so it runs before every priority-0 frame callback: the ride
 * camera is moved from this callback (via onVesselPose), and vegetation culling, ground cover and
 * the shadow focus (all priority 0, some mounted earlier) must see this frame's camera, not last
 * frame's — otherwise a fast turn shows a one-frame hole at the leading edge. Must stay < 0:
 * a positive priority would take over rendering in R3F.
 */
export const ANCON_FRAME_PRIORITY = -1;

/**
 * The ferry for the current era. One useFrame drives everything, in order: crossing clock →
 * vessel pose (shared, see useVesselPose) → hull + apron transforms → ropes → crew → wake →
 * timing → pose listeners (the ride camera). Nothing else computes the live pose.
 */
export function Ancon({ near, era, q, frozen, castShadow }: {
  near: WorldFields; era: Era; q: QualitySettings; frozen: boolean; castShadow: boolean;
}) {
  const start = useStore((s) => s.crossingStart), speed = useStore((s) => s.crossingSpeed);
  const bank = era.river.bankOffset.value;
  // Crossing geometry always comes from the fixed 512 placement fields (never the tier's grid).
  const place = useMemo(() => placementFields(bank, near), [bank, near]);
  const spec = useMemo(() => vesselSpec(era, eraTimings(era, place)), [era, place]);
  const ctx = useMemo(() => makePoseContext(crossingGeometry(place), spec, era.river.flow.value,
    (x: number, z: number) => sampleField(near, near.height, x, z)), [place, spec, era, near]);
  const layout = ctx.layout;
  const parts = useMemo(() => buildVessel(spec, layout, 1), [spec, layout]);
  useEffect(() => () => parts.forEach((p) => p.geometry.dispose()), [parts]);
  // Docked, each apron's tip lies on its landing (pad level per bank, ramp on concrete), following the hull's motion.
  const look = era.infrastructure.landing.value;
  const rests = useMemo(() => apronRests(parts, landingPadsFor(bank), look), [parts, bank, look]);
  // Posts sit on the same 512 placement fields as the crossing; only tessellation follows the tier.
  const ropes = useMemo(() => new RopeSet({ spec, layout, geom: ctx.geom, fields: place, segments: q.ancon.ropeSegments, radial: q.ancon.ropeRadial }),
    [spec, layout, ctx, place, q.ancon.ropeSegments, q.ancon.ropeRadial]);
  useEffect(() => () => ropes.dispose(), [ropes]);
  const seats = useMemo(() => seatAnchors(spec, layout), [spec, layout]);
  // Phase 4c: the load (movers on roads, landings and deck) and its people in the crew's figure batch.
  const env = useMemo(() => dockEnv(era, ctx, ctx.groundAt!), [era, ctx]);
  const legs = useMemo(() => new LegCache(env), [env]);
  const loadAt = useMemo(() => (leg: number) => legs.get(leg).load, [legs]);
  // The crew's context: the crossing's, plus the main camera's place (set each frame) for the people's near / far switch.
  const crewCtx = useMemo(() => ({ spec: ctx.spec, layout: ctx.layout, groundAt: ctx.groundAt, eye: undefined as THREE.Vector3 | undefined }), [ctx]);
  const crew = useMemo(() => new CrewSet(castActors(spec, seats, Number(era.id), q.ancon.passengers), trafficLooks(env)), [spec, seats, era.id, q.ancon.passengers, env]);
  useEffect(() => () => crew.dispose(), [crew]);
  const traffic = useMemo(() => new TrafficSet(env, legs, crew, castShadow), [env, legs, crew, castShadow]);
  useEffect(() => () => traffic.dispose(), [traffic]);
  useEffect(() => () => clearWakeUniforms(), []);
  // 2024 (spec §7.5): the memory ferry. The hull draws with its own clones of the shared vessel materials; the look
  // (memory.ts) goes on those and on the crew's and ropes' own materials, and comes off again on unmount. A clone copies
  // the shared material's relief as it is then, so the clones are re-made when the tier turns relief on or off (the store
  // has already switched the shared ones); the old clones are disposed by the clean-up below.
  const memory = spec.memory;
  const shared = vesselMaterials();
  const clones = useMemo(() => memory ? { wood: shared.wood.clone(), steel: shared.steel.clone(), iron: shared.iron.clone() } : null,
    [memory, shared, q.relief]);   // eslint-disable-line react-hooks/exhaustive-deps -- q.relief marks when the shared maps changed
  useEffect(() => clones ? () => { clones.wood.dispose(); clones.steel.dispose(); clones.iron.dispose(); } : undefined, [clones]);
  const mats = clones ?? shared;
  const memLook = useRef<MemoryLook | null>(null), reduced = useRef(false);
  useLayoutEffect(() => {
    if (!clones) return;
    const l = applyMemoryLook([clones.wood, clones.steel, clones.iron, ...crew.materials, ...ropes.materials]);
    for (const g of [crew.group, ropes.group]) g.traverse((o) => { o.castShadow = false; });
    memLook.current = l; reduced.current = prefersReducedMotion();
    return () => { memLook.current = null; l.dispose(); };
  }, [clones, crew, ropes]);
  const hull = useRef<THREE.Group>(null);
  const aprons = useRef<(THREE.Group | null)[]>([]);
  const clock = useRef(start ?? defaultCrossingStart(spec.timings));
  useEffect(() => { clock.current = start ?? defaultCrossingStart(spec.timings); }, [start]);   // era switches keep the running clock (as before)

  useFrame((state, dt) => {
    const t0 = performance.now();
    clock.current = advanceClock(clock.current, Math.min(dt, 0.1), frozen, speed);
    const pose = computeVesselPose(clock.current, ctx, sharedVesselPose);
    const g = hull.current;
    if (g) { g.matrix.copy(pose.matrix); g.matrixWorldNeedsUpdate = true; }
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i], a = aprons.current[i], r = rests[i];
      if (p.apron && a && r) a.rotation.z = p.apron.end * apronLift(pose.state, p.apron.end, restLift(r, pose.heave, pose.pitch));
    }
    const cam = state.camera as THREE.PerspectiveCamera;
    ropes.update(pose, (2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2))) / state.size.height);
    traffic.update(pose, cam.position);   // near / far from the main camera (last frame's place); writes the load's people into the crew batch, which crew.update commits
    crewCtx.eye = cam.position;   // the same eye: people switch near / far like the cars
    crew.update(pose, crewCtx, loadAt);
    if (memory) {   // no wake behind a memory; one fade value for every memory material
      memLook.current?.setFade(memoryFade(pose.state, spec.timings, useStore.getState().camera === 'ride', reduced.current));
      clearWakeUniforms();
    } else updateWakeUniforms(pose, ctx);
    anconTiming.add(performance.now() - t0);
    emitVesselPose(ctx);
  }, ANCON_FRAME_PRIORITY);

  return (
    <>
    <group ref={hull} matrixAutoUpdate={false}>
      {parts.map((p, i) => p.apron ? (
        <group key={i} ref={(el) => { aprons.current[i] = el; }} position={[p.apron.hinge[0], p.apron.hinge[1], 0]}>
          <mesh geometry={p.geometry} material={mats[p.material]} position={[-p.apron.hinge[0], -p.apron.hinge[1], 0]} castShadow={castShadow && !memory} receiveShadow />
        </group>
      ) : (
        <mesh key={i} geometry={p.geometry} material={mats[p.material]} castShadow={castShadow && !memory} receiveShadow />
      ))}
    </group>
    {/* Ropes and posts live in world space, outside the hull transform. */}
    <primitive object={ropes.group} />
    {/* Crew and passengers: world space too (deck-local × the vessel pose, computed per figure). */}
    <primitive object={crew.group} />
    <primitive object={traffic.group} />
    </>
  );
}

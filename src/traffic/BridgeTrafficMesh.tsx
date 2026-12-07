import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import * as THREE from 'three';
import { waterAt } from '../ancon/geometry';
import { advanceClock } from '../ancon/crossing';
import type { CarModel, Era } from '../data/eras';
import geo from '../data/geo/loiza.json';
import type { GeoBundle } from '../data/geo/types';
import { bridgePlan } from '../infrastructure/bridge';
import { bridgeWay } from '../infrastructure/roads';
import { BRIDGE_CAP, soundTaps } from '../sound/taps';
import { useStore } from '../state/store';
import { sampleField, type WorldFields } from '../terrain/fields';
import { placementFields } from '../terrain/placementFields';
import { BRIDGE_SPEED, bridgeCarAt, bridgeCarCount, bridgeCars, bridgeLanes, bridgeModels } from './bridgeTraffic';
import { buildCar, buildWheel, CAR_PARTS, mergeCarLo, wheelMatrix } from './carKit';
import { trafficMaterials } from './materials';
import { DIMS } from './models';
import { bodyMatrix } from './motion';

const G = geo as unknown as GeoBundle, UP = new THREE.Vector3(0, 1, 0);
const _f = new THREE.Vector3(), _r = new THREE.Vector3(), _m = new THREE.Matrix4(), _p = new THREE.Matrix4(), _c = new THREE.Color();

/**
 * Phase 4c, 1986 and 2024 (present-day models in 2024): cars cross the open bridge both ways (lo detail, ≥ 150 m from the ferry); about `n` on the
 * bridge at once. One merged far mesh per model (carKit mergeCarLo, as TrafficSet's far cars) and one wheel mesh: 3 draw calls (two models). Allocation-free per frame. (Named apart from bridgeTraffic.ts: on a
 * case-insensitive disk `./BridgeTraffic` would resolve to that module.)
 */
export function BridgeTrafficMesh({ near, era, n, castShadow }: { near: WorldFields; era: Era; n: number; castShadow: boolean }) {
  const bank = era.river.bankOffset.value, place = useMemo(() => placementFields(bank, near), [bank, near]);
  const groundAt = useMemo(() => (x: number, z: number) => sampleField(near, near.height, x, z), [near]);
  const plan = useMemo(() => bridgePlan(bridgeWay(G), 'open', (x, z) => waterAt(place, x, z), groundAt)!, [place, groundAt]);
  const lanes = useMemo(() => bridgeLanes(G, plan, groundAt), [plan, groundAt]);
  const year = Number(era.id), models = bridgeModels(year);
  const cars = useMemo(() => bridgeCars(bridgeCarCount(n, lanes, plan), year), [n, lanes, plan, year]);
  const set = useMemo(() => {
    const mats = trafficMaterials(), group = new THREE.Group();
    const body = {} as Record<CarModel, THREE.InstancedMesh>, used = {} as Record<CarModel, number>;
    for (const model of models) {
      const g = buildCar(model, 'lo'), cap = Math.max(1, cars.filter((c) => c.model === model).length);
      body[model] = new THREE.InstancedMesh(mergeCarLo(g), mats.carLo, cap); used[model] = 0;
      for (const p of CAR_PARTS) g[p].dispose();
    }
    const wheel = new THREE.InstancedMesh(buildWheel('lo'), mats.wheel, 4 * cars.length);
    const all = [...models.map((m) => body[m]), wheel];
    for (const m of all) { m.castShadow = castShadow; m.receiveShadow = true; m.frustumCulled = false; group.add(m); }
    return { group, body, used, wheel, all };
  }, [cars, castShadow, models]);
  useEffect(() => () => { soundTaps.bridge.n = 0; for (const m of set.all) { m.dispose(); m.geometry.dispose(); } }, [set]);
  const start = useStore((s) => s.crossingStart), frozen = useStore((s) => s.frozen), speed = useStore((s) => s.crossingSpeed);
  const clock = useRef(start ?? 0);
  useEffect(() => { clock.current = start ?? 0; }, [start]);
  useFrame((_, dt) => {
    clock.current = advanceClock(clock.current, Math.min(dt, 0.1), frozen, speed);
    const { body, used, wheel } = set;
    for (let i = 0; i < models.length; i++) used[models[i]] = 0;
    let wi = 0;
    const tb = soundTaps.bridge; let bn = 0;
    for (let k = 0; k < cars.length; k++) {
      const car = cars[k];
      if (!bridgeCarAt(lanes[car.lane], car, clock.current, _f, _r)) continue;
      bodyMatrix(_f, _r, UP, _m);
      if (bn < BRIDGE_CAP) { tb.pos[bn * 3] = _f.x; tb.pos[bn * 3 + 1] = _f.y; tb.pos[bn * 3 + 2] = _f.z; tb.lane[bn] = car.lane; bn++; }
      const mesh = body[car.model], i = used[car.model]++;
      mesh.setMatrixAt(i, _m); mesh.setColorAt(i, _c.setHex(car.paint));   // the paint (tintable) takes the instance colour
      const d = DIMS[car.model], dist = BRIDGE_SPEED * clock.current;
      for (let w = 0; w < 4; w++) wheel.setMatrixAt(wi++, wheelMatrix(d, w, dist, _m, _p));
    }
    tb.n = bn;
    for (let i = 0; i < models.length; i++) {
      const m = body[models[i]], u = used[models[i]];
      m.count = u; m.visible = u > 0; m.instanceMatrix.needsUpdate = true;
      if (m.instanceColor) m.instanceColor.needsUpdate = true;
    }
    wheel.count = wi; wheel.visible = wi > 0; wheel.instanceMatrix.needsUpdate = true;
  });
  return <primitive object={set.group} />;
}

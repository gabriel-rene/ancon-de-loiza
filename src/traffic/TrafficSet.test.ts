import { describe, expect, test, vi } from 'vitest';
import * as THREE from 'three';
import { castActors } from '../ancon/crew';
import { CrewSet } from '../ancon/CrewSet';
import { legDuration } from '../ancon/crossing';
import { clampForRender, rideView, rideYaw } from '../ancon/rideCamera';
import { tris } from '../ancon/testing';
import { ERAS, type CarModel, type EraId } from '../data/eras';
import { isFar, LOD_BAND, LOD_NEAR } from '../shape/lod';
import { createFigurePose, sitHipHeight, type PoseInput } from '../people/rig';
import { buildCar, buildWheel, CAR_PARTS, CAR_TRIS, GLASS_TINT, mergeCarLo, ROOF_CLEAR, SILHOUETTES, STEER_REACH, STEER_UP, UNDER_Y } from './carKit';
import type { DockEnv } from './env';
import { isCar } from './models';
import { CAR_MOVING, soundTaps } from '../sound/taps';
import { LegCache } from './schedule';
import { DRAWS_BEFORE, envFor, poseFor } from './testing';
import { DRIVER_LEGS, seatDriver, TrafficSet, trafficLooks } from './TrafficSet';

// The wood material paints a canvas texture (no DOM in node); the meshes and their triangles do not depend on it.
vi.mock('./materials', async () => {
  const T = await import('three');
  const m = new T.MeshBasicMaterial();
  return { trafficMaterials: () => ({ paint: m, glass: m, trim: m, dark: m, wheel: m, hide: m, wood: m, bike: m, carLo: m }) };
});
const quietCrew = () => ({ setExtra() {}, hideExtra() {} } as unknown as CrewSet);
/**
 * Worst triangles drawn at once from the Ride camera: cars, wheels, carts, animals, bicycles, plus every person the crew's
 * figure batch draws (crew, passengers, drivers and attendants: count × triangles of the near `hi` and far `lo` bodies),
 * far cars and far people `lo`. Measured (Task 14: the near body has a face and a fist with fingers): 1821 27 538, 1840 60 430, 1900 74 238,
 * 1925 54 876, 1935 55 212, 1959 95 606, 1975 135 814, 1984 189 242, 1986 0, 2024 59 420 (Task 13: 1984 175 608). The bound is the worst + about 3 %. It is far above
 * Spec 4c's 80 000: 17 people on the 1984 deck are `hi` (5942 triangles each). Task 20's frame-rate runs decide.
 */
const TRIS_RIDE = 195_000;
const eraModels = (set: TrafficSet) => set.group.children.filter((o) => o.name.endsWith(':lo')).length;
const instancedOf = (set: TrafficSet) => set.group.children.filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh);
/** A TrafficSet and the crew's figure batch wired as in <Ancon>: the load's people go into the crew batch, which crew.update commits. */
function wired(id: EraId) {
  const env = envFor(id), legs = new LegCache(env), crew = new CrewSet(castActors(env.spec, env.seats, Number(id)), trafficLooks(env));
  const set = new TrafficSet(env, legs, crew, false), loadAt = (leg: number) => legs.get(leg).load;
  const figures = crew.group.children.flatMap((g) => g.children).filter((o): o is THREE.InstancedMesh => (o as THREE.InstancedMesh).isInstancedMesh);
  const update = (c: number, eye: THREE.Vector3) => {
    const pose = poseFor(env, c);
    set.update(pose, eye);
    crew.update(pose, { ...env.ctx, eye }, loadAt);
  };
  return { env, set, crew, figures, update };
}
/** The main camera's place in the Ride view at `clock` (rideCamera: RideRig at rest, clamped for render). */
const rideEye = (env: DockEnv, clock: number) => {
  const pose = poseFor(env, clock), eye = new THREE.Vector3(), tgt = new THREE.Vector3();
  rideView(pose, env.ctx.layout, rideYaw(clock, env.ctx.spec.moored, env.ctx.spec.timings), eye, tgt);
  return clampForRender(eye, eye, env.groundAt);
};
const _t = new THREE.Matrix4();
/** Car body positions drawn by the `hi` paint meshes and by the far `:lo` meshes. */
function carsDrawn(set: TrafficSet) {
  const hi: THREE.Vector3[] = [], lo: THREE.Vector3[] = [];
  for (const m of instancedOf(set)) {
    const out = m.name.endsWith(':paint') ? hi : m.name.endsWith(':lo') ? lo : null;
    if (out && m.visible) for (let i = 0; i < m.count; i++) { m.getMatrixAt(i, _t); out.push(new THREE.Vector3().setFromMatrixPosition(_t)); }
  }
  return { hi, lo };
}
const hiCount = (set: TrafficSet) => instancedOf(set).reduce((n, m) => n + (m.visible && !m.name.endsWith(':lo') && m.name !== 'wheelLo' && (m.name.includes(':') && !m.name.startsWith('cart:') || m.name === 'wheel' || m.name === 'wheelSpoke') ? m.count : 0), 0);

describe('budget (spec 4c §7), measured on a real TrafficSet per era', () => {
  test('at most 14 near meshes (draw calls, shadow twins aside) plus one far twin per car model and one far wheel', () => {
    for (const e of ERAS) {
      const env = envFor(e.id), set = new TrafficSet(env, new LegCache(env), quietCrew(), false), meshes = instancedOf(set);
      expect(meshes.length, e.id).toBe(set.group.children.length);
      const far = meshes.filter((m) => m.name.endsWith(':lo') || m.name === 'wheelLo').length;
      expect(meshes.length - far, e.id).toBeLessThanOrEqual(14);
      expect(far, e.id).toBe(eraModels(set) ? eraModels(set) + 1 : 0);
      set.dispose();
    }
  });
  test(`seen from the Ride camera, every era draws at most ${TRIS_RIDE} triangles at once, people included`, () => {
    const out: string[] = [];
    for (const e of ERAS) {
      const { set, crew, env, figures, update } = wired(e.id), meshes = [...instancedOf(set), ...figures];
      const Lg = legDuration(env.spec.timings);
      let worst = 0;
      for (let c = 2 * Lg; c < 4 * Lg; c += 0.5) {
        update(c, rideEye(env, c));
        worst = Math.max(worst, meshes.reduce((n, m) => n + (m.visible ? m.count * tris(m.geometry) : 0), 0));
      }
      out.push(`${e.id} ${worst}`);
      expect(worst, e.id).toBeLessThanOrEqual(TRIS_RIDE);
      set.dispose(); crew.dispose();
    }
    if (process.env.LOOK_REPORT) console.log(out.join(', '));   // LOOK_REPORT=1 prints the per-era worst
  });
  test('every era draws no more meshes than before (Look §4): TrafficSet + crew figure batch ≤ the baseline\'s traffic + people, from the Ride camera and from 500 m', () => {
    const out: string[] = [];
    for (const e of ERAS) {
      const { set, crew, env, figures, update } = wired(e.id), meshes = [...instancedOf(set), ...figures];
      const Lg = legDuration(env.spec.timings);
      let worst = 0;
      for (let c = 2 * Lg; c < 4 * Lg; c += 0.5) for (const eye of [rideEye(env, c), poseFor(env, c).position.clone().add(new THREE.Vector3(500, 20, 0))]) {
        update(c, eye);
        worst = Math.max(worst, meshes.filter((m) => m.visible && m.count > 0).length);
      }
      out.push(`${e.id} ${worst}/${DRAWS_BEFORE[e.id].traffic + DRAWS_BEFORE[e.id].people}`);
      expect(worst, e.id).toBeLessThanOrEqual(DRAWS_BEFORE[e.id].traffic + DRAWS_BEFORE[e.id].people);
      set.dispose(); crew.dispose();
    }
    if (process.env.LOOK_REPORT) console.log(out.join(', '));
  });
  test('the carts eras draw fewer traffic meshes than before (Look §8: one skinned mesh per species, not a body and two leg meshes)', () => {
    for (const id of ['1900', '1925'] as const) {
      const env = envFor(id), set = new TrafficSet(env, new LegCache(env), quietCrew(), false), meshes = instancedOf(set);
      const Lg = legDuration(env.spec.timings);
      let worst = 0;
      for (let c = 2 * Lg; c < 4 * Lg; c += 0.5) {
        set.update(poseFor(env, c), rideEye(env, c));
        worst = Math.max(worst, meshes.filter((m) => m.visible && m.count > 0).length);
      }
      expect(worst, id).toBeLessThan(DRAWS_BEFORE[id].traffic);
      set.dispose();
    }
  });
  test('animals: one skinned mesh per species, a bone-texture row per animal, the coat tint in slot 0; disposed with the set', () => {
    const env = envFor('1925'), set = new TrafficSet(env, new LegCache(env), quietCrew(), false), Lg = legDuration(env.spec.timings);
    const names = instancedOf(set).map((m) => m.name);
    expect(names).toContain('ox'); expect(names).toContain('horse');
    expect(names.filter((n) => /Body|Leg/.test(n))).toEqual([]);
    let seen = 0;
    for (let c = 0; c < 4 * Lg; c += 1) {
      set.update(poseFor(env, c));
      for (const sp of ['ox', 'horse']) {
        const m = set.group.getObjectByName(sp) as THREE.InstancedMesh;
        expect(m.customDepthMaterial, sp).toBeDefined();
        if (m.visible) seen += m.count;
      }
    }
    expect(seen).toBeGreaterThan(0);
    const depth = (set.group.getObjectByName('ox') as THREE.InstancedMesh).customDepthMaterial!, spy = vi.fn();
    depth.addEventListener('dispose', spy);
    set.dispose();
    expect(spy).toHaveBeenCalled();
  });
});

test('mergeCarLo: one indexed far mesh per model, the paint white and tintable, the rest baked in, in the lo budget', () => {
  const glass = new THREE.Color(GLASS_TINT);
  for (const m of Object.keys(SILHOUETTES) as CarModel[]) {
    const parts = buildCar(m, 'lo'), g = mergeCarLo(parts), col = g.getAttribute('color'), tin = g.getAttribute('tintable');
    expect(g.index, m).not.toBeNull(); expect(g.getAttribute('normal'), m).toBeDefined();
    expect(tris(g), m).toBe(CAR_PARTS.reduce((n, p) => n + tris(parts[p]), 0)); expect(tris(g), m).toBeLessThanOrEqual(CAR_TRIS.lo);
    let v = 0;
    for (const p of CAR_PARTS) for (let i = 0; i < parts[p].attributes.position.count; i++, v++) {
      expect(tin.getX(v), `${m} ${p}`).toBe(p === 'paint' ? 1 : 0);
      if (p === 'paint') expect([col.getX(v), col.getY(v), col.getZ(v)]).toEqual([1, 1, 1]);
      if (p === 'glass') expect(col.getX(v)).toBeCloseTo(glass.r, 6);
    }
    expect(v, m).toBe(g.attributes.position.count);
    g.dispose(); for (const p of CAR_PARTS) parts[p].dispose();
  }
});

test('mergeCarLo: a trim or dark part without a colour throws (it would silently take the glass colour)', () => {
  const parts = buildCar(Object.keys(SILHOUETTES)[0] as CarModel, 'lo');
  parts.trim.deleteAttribute('color');
  expect(() => mergeCarLo(parts)).toThrow(/trim/);
  for (const p of CAR_PARTS) parts[p].dispose();
});

test('a leg with more movers than the per-leg slots throws when its block is taken (it would write into the next leg\'s far flags)', () => {
  const env = envFor('1975'), legs = new LegCache(env), set = new TrafficSet(env, legs, quietCrew(), false), real = legs.get.bind(legs);
  const Lg = legDuration(env.spec.timings), perLeg = (set as unknown as { perLeg: number }).perLeg;
  legs.get = (leg: number) => { const p = real(leg); return { ...p, movers: Array.from({ length: perLeg + 1 }, (_, i) => p.movers[i % p.movers.length]) }; };
  expect(() => set.update(poseFor(env, 2 * Lg + 30))).toThrow(/movers/);
  set.dispose();
});

describe('near and far (Look §4: hi within 30 m of the camera, lo beyond, 3 m hysteresis)', () => {
  const env = envFor('1975'), Lg = legDuration(env.spec.timings), clocks = Array.from({ length: 24 }, (_, i) => 2 * Lg + (i * 2 * Lg) / 24);
  test('isFar: lo only past 33 m, hi again only under 30 m', () => {
    expect([LOD_NEAR, LOD_BAND]).toEqual([30, 3]);
    expect(isFar(33.01, false)).toBe(true); expect(isFar(33, false)).toBe(false); expect(isFar(31.5, false)).toBe(false);
    expect(isFar(29.99, true)).toBe(false); expect(isFar(30, true)).toBe(true); expect(isFar(31.5, true)).toBe(true);
  });
  test('no eye: every car hi', () => {
    const set = new TrafficSet(env, new LegCache(env), quietCrew(), false);
    for (const c of clocks) { set.update(poseFor(env, c)); expect(carsDrawn(set).lo.length).toBe(0); }
    set.dispose();
  });
  test('eye 500 m away: every car drawn once, in a `:lo` mesh with four far wheels, no hi mesh drawn', () => {
    const set = new TrafficSet(env, new LegCache(env), quietCrew(), false), wheelLo = () => set.group.getObjectByName('wheelLo') as THREE.InstancedMesh;
    let seen = 0;
    for (const c of clocks) {
      const pose = poseFor(env, c);
      set.update(pose);
      const visible = carsDrawn(set).hi.length;
      set.update(pose, pose.position.clone().add(new THREE.Vector3(500, 20, 0)));
      const { hi, lo } = carsDrawn(set);
      expect(hi.length, `@${c}`).toBe(0); expect(hiCount(set), `@${c}`).toBe(0);
      expect(lo.length, `@${c}`).toBe(visible);
      expect(wheelLo().visible ? wheelLo().count : 0, `@${c}`).toBe(4 * visible);
      seen = Math.max(seen, visible);
    }
    expect(seen).toBeGreaterThan(0);
    set.dispose();
  });
  test('eye on the deck (Ride view): the deck cars are hi, nothing within 30 m is lo, nothing past 33 m is hi', () => {
    const set = new TrafficSet(env, new LegCache(env), quietCrew(), false);
    let deck = 0;
    for (const c of clocks) {
      const eye = rideEye(env, c), pose = poseFor(env, c);
      set.update(pose, eye);
      const { hi, lo } = carsDrawn(set);
      for (const p of hi) expect(p.distanceTo(eye), `@${c}`).toBeLessThanOrEqual(LOD_NEAR + LOD_BAND);
      for (const p of lo) expect(p.distanceTo(eye), `@${c}`).toBeGreaterThanOrEqual(LOD_NEAR);
      deck += hi.filter((p) => p.distanceTo(pose.position) < env.layout.reach).length;
      expect(lo.filter((p) => p.distanceTo(pose.position) < env.layout.reach).length, `@${c} deck car drawn lo`).toBe(0);
    }
    expect(deck).toBeGreaterThan(0);
    set.dispose();
  });
  test('at 31.5 m a car keeps the state it had, coming from near or from far', () => {
    const set = new TrafficSet(env, new LegCache(env), quietCrew(), false), c = clocks[6], pose = poseFor(env, c);
    set.update(pose);
    const car = carsDrawn(set).hi[0], up = (h: number) => car.clone().add(new THREE.Vector3(0, h, 0));
    const isLo = () => carsDrawn(set).lo.some((p) => p.distanceTo(car) < 1e-4);
    set.update(pose, up(20)); expect(isLo()).toBe(false);
    set.update(pose, up(31.5)); expect(isLo(), 'from near').toBe(false);
    set.update(pose, up(50)); expect(isLo()).toBe(true);
    set.update(pose, up(31.5)); expect(isLo(), 'from far').toBe(true);
    set.update(pose, up(29.9)); expect(isLo()).toBe(false);
    set.dispose();
  });
  test('after a seek (the clock jumps a whole leg) one update leaves every car as a fresh set draws it', () => {
    const a = new TrafficSet(env, new LegCache(env), quietCrew(), false), key = (v: THREE.Vector3) => v.toArray().map((x) => x.toFixed(3)).join();
    for (const c of clocks) {
      for (let t = c - Lg - 3; t <= c - Lg; t += 0.5) a.update(poseFor(env, t), rideEye(env, t));   // playing, a leg earlier
      const b = new TrafficSet(env, new LegCache(env), quietCrew(), false), eye = rideEye(env, c);
      a.update(poseFor(env, c), eye); b.update(poseFor(env, c), eye);
      expect(carsDrawn(a).lo.map(key).sort(), `@${c}`).toEqual(carsDrawn(b).lo.map(key).sort());
      b.dispose();
    }
    a.dispose();
  });
});

describe('drivers (spec 4c §5: the upper body shows through the glass)', () => {
  test('every planned driver sits on the seat, head under the roof lining, hands on the wheel', () => {
    for (const e of ERAS) {
      const env = envFor(e.id), cache = new LegCache(env), looks = trafficLooks(env), rules = e.ancon.load.value;
      const input: PoseInput = { kind: 'sit', phase: 0 }, fp = createFigurePose();
      for (let leg = 0; leg < 2 * Math.max(1, rules.length); leg++) for (const s of cache.get(leg).movers) {
        if (!isCar(s.m.kind)) continue;
        const kind = s.m.kind as CarModel, at = s.m.people[0].at, sil = SILHOUETTES[kind];
        expect(s.m.people[0].role).toBe('driver');
        for (const look of looks) {
          const body = { height: look.height, build: look.build, dress: look.dress }, hip = sitHipHeight(body, DRIVER_LEGS);
          const y = seatDriver(kind, at, body, input, fp), id = `${e.id} ${kind} h${look.height.toFixed(2)}`;
          expect(y + fp.headTop, `${id} head`).toBeLessThanOrEqual(sil.roof - ROOF_CLEAR + 1e-9);
          expect(y + hip, `${id} hip on the seat`).toBeLessThanOrEqual(at[1] + 1e-9);
          expect(y + hip, `${id} hip sunk at most 10 cm`).toBeGreaterThanOrEqual(at[1] - 0.1);
          expect(y, `${id} feet above the undercarriage's bottom (hidden in the body)`).toBeGreaterThanOrEqual(UNDER_Y);
          expect(y + hip, `${id} hip below the belt`).toBeLessThan(sil.belt);
          expect(y + fp.headTop, `${id} head above the belt`).toBeGreaterThan(sil.belt + 0.35);
          // Hands on the rim: figure-local grips ±0.17 m across, STEER_REACH ahead, at the wheel's height.
          for (const [h, x] of [[fp.handL, 0.17], [fp.handR, -0.17]] as const)
            expect(Math.hypot(h[0] - x, h[1] - (at[1] + STEER_UP - y), h[2] - STEER_REACH), `${id} hand`).toBeLessThan(0.03);
        }
      }
    }
  });
});

test('the vintage eras draw one spoked wheel mesh (wire with a Model A, else wood) and no disc wheel; later eras none', () => {
  const crew = { setExtra() {}, hideExtra() {} } as unknown as CrewSet;
  const meshOf = (id: '1925' | '1935' | '1975', key: string) => {
    const env = envFor(id), set = new TrafficSet(env, new LegCache(env), crew, false), mesh = set.group.getObjectByName(key) as THREE.InstancedMesh | undefined;
    const n = mesh ? tris(mesh.geometry) : 0;
    set.dispose();
    return { has: mesh !== undefined, n };
  };
  for (const [id, kind] of [['1925', 'wood'], ['1935', 'wire']] as const) {
    const spoke = meshOf(id, 'wheelSpoke');
    expect(spoke.has, id).toBe(true);
    expect(spoke.n, id).toBe(tris(buildWheel('hi', kind)));
    expect(meshOf(id, 'wheel').has, id).toBe(false);
  }
  expect(meshOf('1975', 'wheelSpoke').has).toBe(false);
  expect(meshOf('1975', 'wheel').has).toBe(true);
});

test('sound taps (spec 6b §4): moving ferry cars only, never more than the cap', () => {
  const crew = { setExtra() {}, hideExtra() {} } as unknown as CrewSet;
  const env = envFor('1984'), set = new TrafficSet(env, new LegCache(env), crew, false), c = soundTaps.cars;
  let seen = 0;
  for (let t = 0; t < 2 * legDuration(env.spec.timings); t += 0.5) {
    set.update(poseFor(env, t));
    expect(c.n).toBeLessThanOrEqual(16);
    for (let i = 0; i < c.n; i++) expect(c.speed[i]).toBeGreaterThan(CAR_MOVING);
    seen = Math.max(seen, c.n);
  }
  expect(seen).toBeGreaterThan(0);
  set.dispose();
  expect(c.n).toBe(0);
});

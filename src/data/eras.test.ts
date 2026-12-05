import { describe, expect, test } from 'vitest';
import { ERAS, ERA_IDS, getEra, type EraId, type Sourced } from './eras';
import { SOURCES } from './sources';

const sourcedFields = (e: (typeof ERAS)[number]): Sourced<unknown>[] => [
  e.summary,
  e.river.bankOffset,
  e.river.flow,
  ...(Object.values(e.vegetation) as Sourced<unknown>[]),
  ...(Object.values(e.landscape) as Sourced<unknown>[]),
  // `memory` / `memorial` are plain flags: off (H, no source) in every era but 2024, so the "off" ones carry no claim to source.
  // Where they are on (2024), they are checked like every other field.
  ...(Object.entries(e.ancon).filter(([k, v]) => !(k === 'memory' && (v as Sourced<unknown>).value === false)).map(([, v]) => v) as Sourced<unknown>[]),
  ...(Object.entries(e.infrastructure).filter(([k, v]) => !(k === 'memorial' && (v as Sourced<unknown>).value === false)).map(([, v]) => v) as Sourced<unknown>[]),
  ...(Object.values(e.town) as Sourced<unknown>[]),
];

describe('eras', () => {
  test('ids are unique and chronological', () => {
    expect(ERA_IDS).toEqual(['1821', '1840', '1900', '1925', '1935', '1959', '1975', '1984', '1986', '2024']);
    expect(new Set(ERAS.map((e) => e.id)).size).toBe(ERAS.length);
  });
  test('every fact is sourced or explicitly inferred', () => {
    for (const e of ERAS) for (const f of sourcedFields(e)) {
      expect(f.sources.length > 0 || f.inferred === true, `${e.id}`).toBe(true);
      for (const s of f.sources) expect(SOURCES[s], `${e.id} → ${s}`).toBeDefined();
    }
  });
  test('vegetation densities are in [0, 1.5]', () => {
    for (const e of ERAS) for (const v of Object.values(e.vegetation)) {
      expect(v.value).toBeGreaterThanOrEqual(0);
      expect(v.value).toBeLessThanOrEqual(1.5);
    }
  });
  test('every species has an era density; almendro grows in from 1925 (research §5, S1)', () => {
    const ids = ['redMangrove', 'coconut', 'casuarina', 'blackMangrove', 'whiteMangrove', 'buttonwood', 'almendro', 'seaGrape', 'grass', 'reeds', 'morningGlory'];
    for (const e of ERAS) expect(Object.keys(e.vegetation).sort()).toEqual([...ids].sort());
    expect(getEra('1840').vegetation.almendro.value).toBeLessThan(getEra('1925').vegetation.almendro.value);
    expect(getEra('1925').vegetation.almendro.value).toBe(1);
    for (const e of ERAS) for (const id of ['grass', 'reeds'] as const) expect(e.vegetation[id].inferred).toBe(true);
  });
  test('dates parse', () => {
    for (const e of ERAS) expect(Number.isNaN(Date.parse(e.date))).toBe(false);
  });
  test('river is wider and faster before Carraízo dam (1953–54)', () => {
    expect(getEra('1935').river.bankOffset.value).toBeGreaterThan(getEra('1975').river.bankOffset.value);
    expect(getEra('1935').river.flow.value).toBeGreaterThan(getEra('1975').river.flow.value);
  });
  test('vessel kind and propulsion follow the decade table (research §9, spec §3)', () => {
    expect(ERAS.map((e) => e.ancon.kind.value)).toEqual([
      'timberBarge', 'timberBarge', 'timberBarge', 'plankPlatform', 'woodPlatform', 'woodPlatform', 'woodPlatform', 'steelPontoon', 'steelPontoon', 'woodPlatform',
    ]);
    expect(ERAS.map((e) => e.ancon.propulsion.value)).toEqual(['poles', 'poles', 'poles', 'poles', 'ropes', 'ropes', 'ropes', 'ropes', 'moored', 'ropes']);
  });
  test('the wooden platform grows 1 → 4 → 6 cars and the steel barge carries 8', () => {
    const [a, b, c] = (['1935', '1959', '1975'] as const).map((id) => getEra(id).ancon);
    expect([a.cars.value, b.cars.value, c.cars.value]).toEqual([1, 4, 6]);
    expect(a.length.value).toBeLessThan(b.length.value); expect(b.length.value).toBeLessThan(c.length.value);
    expect(getEra('1984').ancon.cars.value).toBe(8);
  });
  test('sizes stay inside research §2.2 (1-car ≈ 7–8 × 3–3.5 m; steel ≈ 20–22 × 7–8 m)', () => {
    const one = getEra('1935').ancon, steel = getEra('1984').ancon;
    expect(one.length.value).toBeGreaterThanOrEqual(7); expect(one.length.value).toBeLessThanOrEqual(8);
    expect(one.beam.value).toBeGreaterThanOrEqual(3); expect(one.beam.value).toBeLessThanOrEqual(3.5);
    expect(steel.length.value).toBeGreaterThanOrEqual(20); expect(steel.length.value).toBeLessThanOrEqual(22);
    expect(steel.beam.value).toBeGreaterThanOrEqual(7); expect(steel.beam.value).toBeLessThanOrEqual(8);
  });
  test('era details: Lombera shore rope, push + steer poles, anconera, idle 1986', () => {
    expect(getEra('1840').ancon.shoreRope.value).toBe(true);
    expect(ERAS.filter((e) => e.ancon.shoreRope.value).map((e) => e.id)).toEqual(['1840']);
    expect(getEra('1925').ancon.crew.value).toBe(1); expect(getEra('1925').ancon.helmsman.value).toBe(true);
    expect(getEra('1984').ancon.anconera.value).toBe(true);
    const idle = getEra('1986').ancon;
    expect([idle.crew.value, idle.passengers.value]).toEqual([0, 0]);
    for (const e of ERAS) if (e.ancon.propulsion.value === 'ropes') {
      // "two or three" [S1] haulers, except 1984: María Luisa Cortijo ran it alone (research §2.4, §9).
      if (e.id === '1984') { expect(e.ancon.crew.value).toBe(1); continue; }
      expect(e.ancon.crew.value).toBeGreaterThanOrEqual(2); expect(e.ancon.crew.value).toBeLessThanOrEqual(3);
    }
  });
  test('clothing style per era (research §7, inferred)', () => {
    expect(ERAS.map((e) => e.ancon.clothing.value)).toEqual([
      'colonial', 'colonial', 'earlyCentury', 'earlyCentury', 'earlyCentury', 'midCentury', 'modern', 'modern', 'modern', 'modern',
    ]);
    for (const e of ERAS) expect(e.ancon.clothing.inferred).toBe(true);
  });
  test('landscape per era follows spec 2c §2', () => {
    const col = (k: 'cane' | 'plantation' | 'palmAge') => ERAS.map((e) => e.landscape[k].value);
    expect(col('cane')).toEqual([0.4, 0.6, 1, 0.3, 0, 0, 0, 0, 0, 0]);
    expect(col('plantation')).toEqual([0, 0, 1, 1, 1, 1, 0.85, 0.85, 0.85, 0.85]);
    expect(col('palmAge')).toEqual([1, 1, 0, 0.5, 1, 1, 1, 1, 1, 1]);
    for (const e of ERAS) for (const v of Object.values(e.landscape)) {
      expect(v.inferred).toBe(true);
      expect(v.value).toBeGreaterThanOrEqual(0); expect(v.value).toBeLessThanOrEqual(1);
    }
    expect(getEra('1900').landscape.cane.confidence).toBe('M');
    expect(getEra('1900').landscape.cane.sources).toContain('S1');
    expect(getEra('1900').landscape.plantation.sources).toContain('S23');
  });
  test('infrastructure per era follows spec 4a §2', () => {
    const col = <K extends keyof (typeof ERAS)[number]['infrastructure']>(k: K) => ERAS.map((e) => e.infrastructure[k].value);
    expect(col('roadSurface')).toEqual(['sand', 'sand', 'sand', 'sand', 'gravel', 'asphalt', 'asphalt', 'asphalt', 'asphalt', 'asphalt']);
    expect(col('landing')).toEqual(['bank', 'bank', 'bank', 'bank', 'timber', 'timber', 'concrete', 'concrete', 'concrete', 'concrete']);
    expect(col('station')).toEqual(['none', 'shelter', 'shelter', 'woodThatch', 'woodZinc', 'woodZinc', 'concrete', 'concreteCanopy', 'concreteCanopy', 'museum']);
    expect(col('neighbourHouse')).toEqual([false, false, false, false, true, true, true, false, false, false]);
    expect(col('bridge')).toEqual(['none', 'none', 'none', 'none', 'none', 'none', 'none', 'building', 'open', 'open']);
    // Sourced facts (spec 4a §2, fact-checked): the 1960s house [S4], the demolition [S4], the bridge dates [S1][S3][S4].
    expect(getEra('1975').infrastructure.station.sources).toContain('S4');
    expect(getEra('1975').infrastructure.station.confidence).toBe('M');   // 1960s house [S4]; concrete inferred
    expect(getEra('1984').infrastructure.neighbourHouse.sources).toContain('S4');
    expect(getEra('1984').infrastructure.bridge.confidence).toBe('H');
    expect(getEra('1986').infrastructure.bridge.sources).toContain('S1');
    // Pure guesses are marked.
    for (const e of ERAS) expect(e.infrastructure.landing.inferred).toBe(true);
    expect(getEra('1935').infrastructure.roadSurface.inferred).toBe(true);
  });
  test('town shares per era follow spec 4b §2', () => {
    const col = (k: 'houseShare' | 'concreteShare' | 'thatchShare') => ERAS.map((e) => e.town[k].value);
    expect(col('houseShare')).toEqual([0.2, 0.25, 0.35, 0.45, 0.55, 0.7, 1, 1, 1, 1]);
    expect(col('concreteShare')).toEqual([0, 0, 0, 0, 0, 0.1, 0.5, 0.65, 0.65, 0.85]);
    expect(col('thatchShare')).toEqual([1, 1, 0.8, 0.5, 0.15, 0.05, 0, 0, 0, 0]);
    for (let k = 1; k < ERAS.length; k++) {   // the town only grows, and looks only move hut → wood → concrete
      expect(ERAS[k].town.houseShare.value).toBeGreaterThanOrEqual(ERAS[k - 1].town.houseShare.value);
      expect(ERAS[k].town.concreteShare.value).toBeGreaterThanOrEqual(ERAS[k - 1].town.concreteShare.value);
      expect(ERAS[k].town.thatchShare.value).toBeLessThanOrEqual(ERAS[k - 1].town.thatchShare.value);
    }
    for (const e of ERAS) for (const v of Object.values(e.town)) expect(v.inferred).toBe(true);
  });
  test('the story chapters: 1821 first drawing, 2024 living memory (spec §5.1, §6.2, §7.2)', () => {
    expect(ERAS.filter((e) => e.ancon.memory.value).map((e) => e.id)).toEqual(['2024']);
    expect(ERAS.filter((e) => e.infrastructure.memorial.value).map((e) => e.id)).toEqual(['2024']);
    expect(ERAS.filter((e) => e.note).map((e) => e.id)).toEqual(['2024']);
    const first = getEra('1821').ancon, today = getEra('2024');
    expect([first.kind.value, first.crew.value, first.helmsman.value, first.propulsion.value]).toEqual(['timberBarge', 1, false, 'poles']);
    expect(getEra('1821').infrastructure.station.value).toBe('none');
    expect(today.ancon.load.value).toEqual([]);
    expect([today.ancon.kind.value, today.ancon.length.value, today.ancon.crew.value]).toEqual(['woodPlatform', 17, 3]);
    expect([today.infrastructure.station.value, today.infrastructure.bridge.value]).toEqual(['museum', 'open']);
    expect(getEra('1840').years).toEqual({ es: '1824–década de 1890', en: '1824–1890s' });
    expect(ERAS.every((e) => Number.isInteger(Number(e.id)))).toBe(true);
  });
  test('the ferry load per era (spec 4c §2)', () => {
    const load = (id: EraId) => getEra(id).ancon.load.value;
    for (const e of ERAS) for (const r of e.ancon.load.value) {
      expect(r.cars, e.id).toBeLessThanOrEqual(e.ancon.cars.value);
      expect(r.fixed.length, e.id).toBeLessThanOrEqual(r.cars);
      if (r.cars > r.fixed.length) expect(r.pool.length, e.id).toBeGreaterThan(0);
      if (r.animal) expect(r.cars, e.id).toBe(0);
    }
    expect(load('1840').map((r) => r.animal)).toEqual(['oxCart', 'horse']);
    expect(load('1900').map((r) => r.animal)).toEqual(['caneCart', undefined]);
    expect(load('1925').map((r) => r.animal ?? r.fixed[0])).toEqual(['oxCart', 'modelT', 'horse']);
    expect(load('1935')).toEqual([{ cars: 1, fixed: [], pool: ['modelA'], bicycles: 0 }]);
    expect(load('1959')[0].fixed).toEqual(['publico']);
    expect(load('1975').length).toBe(4);
    expect(load('1975')[0].fixed).toEqual(['tvVan', 'tvVan']);
    expect(load('1975').slice(1).every((r) => r.fixed.length === 0 && r.cars === 6)).toBe(true);
    expect(load('1984')).toEqual([{ cars: 8, fixed: [], pool: ['sedan80', 'compact80'], bicycles: 2 }]);
    expect(load('1986')).toEqual([]);
    expect(load('1821').map((r) => r.animal)).toEqual([undefined, 'horse']);
    expect(load('2024')).toEqual([]);
    expect(getEra('1984').ancon.load.sources).toContain('S4');
    expect(getEra('1975').ancon.load.sources).toEqual(expect.arrayContaining(['S1', 'S4']));
  });
});

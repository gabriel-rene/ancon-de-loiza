import { expect, test } from 'vitest';
import type { EraId } from './eras';
import { ERA_IDS } from './eras';
import { FACTS } from './facts';
import { SOURCES } from './sources';

test('every era has 3–6 facts (2024 up to 9: the memory chapter carries the museum, the memorial and the news), plus the shown-faster line', () => {
  for (const id of ERA_IDS) {
    const extra = id === '1986' ? 0 : 1;   // Look §12 (P5): the trip is shown faster; 1986 is moored
    expect(FACTS[id].length, id).toBeGreaterThanOrEqual(3 + extra);
    expect(FACTS[id].length, id).toBeLessThanOrEqual((id === '2024' ? 9 : 6) + extra);
  }
});
test('every fact has Spanish and English text', () => {
  for (const id of ERA_IDS) FACTS[id].forEach((f, i) => {
    expect(f.text.es.trim().length, `${id}#${i} es`).toBeGreaterThan(0);
    expect(f.text.en.trim().length, `${id}#${i} en`).toBeGreaterThan(0);
  });
});
test('every fact cites at least one known source or is marked inferred, without repeats', () => {
  for (const id of ERA_IDS) FACTS[id].forEach((f, i) => {
    expect(f.sources.length > 0 || f.inferred === true, `${id}#${i}`).toBe(true);
    expect(new Set(f.sources).size, `${id}#${i} repeats`).toBe(f.sources.length);
    for (const s of f.sources) expect(SOURCES[s], `${id}#${i} → ${s}`).toBeDefined();
  });
});
test('phase 5 animal facts (spec 5 §6)', () => {
  const has = (id: EraId, word: string, src: string) =>
    FACTS[id].some((f) => f.text.en.includes(word) && f.sources.includes(src));
  expect(has('1900', 'brown pelican', 'S22')).toBe(true);
  expect(has('1984', 'shark', 'S4')).toBe(true);
  expect(has('1984', 'cocolía', 'S4')).toBe(true);
  expect(has('2024', 'manatees', 'S17')).toBe(true);
  expect(has('2024', 'manatees', 'S18')).toBe(true);
  expect(FACTS['1986'].some((f) => /manat/i.test(f.text.en))).toBe(false);
});
test('the Plée drawing is the 1821 chapter, not 1840', () => {
  expect(FACTS['1821'].some((f) => f.text.en.includes('Plée'))).toBe(true);
  expect(FACTS['1840'].some((f) => f.text.en.includes('Plée'))).toBe(false);
});
test('story chapter facts (spec §6.4, §7.6)', () => {
  const has = (id: EraId, word: string, src: string) =>
    FACTS[id].some((f) => f.text.en.includes(word) && f.sources.includes(src));
  expect(FACTS['1821'].length).toBeGreaterThanOrEqual(4);
  expect(FACTS['2024'].length).toBeGreaterThanOrEqual(7);
  expect(FACTS['2024'][0].inferred).toBe(true); // the memory disclosure is first
  expect(FACTS['2024'][0].sources).toEqual([]);
  expect(FACTS['2024'][0].text.en).toMatch(/memory/i);
  expect(FACTS['2024'][0].text.es).toMatch(/recuerdo/i);
  expect(FACTS['1821'].some((f) => f.inferred && /sketch/i.test(f.text.en))).toBe(true);
  expect(has('2024', 'burén', 'S6')).toBe(true);
  expect(FACTS['2024'].some((f) => f.sources.includes('S19'))).toBe(true);
  expect(FACTS['2024'].some((f) => f.sources.includes('S4b') && /Afrojuventudes/.test(f.text.en))).toBe(true);
  expect(FACTS['2024'].some((f) => f.sources.includes('S5') && /700,100/.test(f.text.en))).toBe(true);
  expect(has('1821', '1775', 'S3')).toBe(true);
  expect(has('1821', '1791', 'S3')).toBe(true);
});
test('the shown-faster disclosure is the last fact of every era but 1986 (moored), with no sources', () => {
  for (const id of ERA_IDS) {
    const last = FACTS[id][FACTS[id].length - 1], is = last.text.en.startsWith('The trip is shown faster than it was.');
    expect(is, id).toBe(id !== '1986');
    if (is) { expect(last.sources).toEqual([]); expect(last.inferred).toBe(true); expect(last.text.es).toMatch(/^El viaje se muestra más rápido/); }
  }
});

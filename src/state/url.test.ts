import { expect, test } from 'vitest';
import { canonicalSearch, parseUrlState, toSearch } from './url';

test('parses known params and ignores junk', () => {
  expect(parseUrlState('?era=1935&t=17.5&cam=ride&q=low&debug=1&freeze=1&x=9')).toEqual({
    eraId: '1935', timeOfDay: 17.5, camera: 'ride', quality: 'low', debug: true, frozen: true,
  });
});
test('rejects invalid values', () => {
  expect(parseUrlState('?era=1821').eraId).toBe('1821'); expect(parseUrlState('?era=2024').eraId).toBe('2024');
  expect(parseUrlState('?era=2025').eraId).toBeUndefined(); expect(parseUrlState('?era=1975').eraId).toBe('1975');
  expect(parseUrlState('?era=1999&t=99&cam=moon&q=ultra')).toEqual({});
});
test('round-trips', () => {
  const s = { eraId: '1984', timeOfDay: 7.25, camera: 'shore' } as const;
  expect(parseUrlState(toSearch(s))).toEqual(s);
});
test('parses ?view=water debug view', () => {
  expect(parseUrlState('?view=water')).toEqual({ debugView: 'water' });
});
test('rejects unknown ?view', () => {
  expect(parseUrlState('?view=nope')).toEqual({});
});
test('round-trips debugView', () => {
  const s = { debugView: 'water' } as const;
  expect(parseUrlState(toSearch(s))).toEqual(s);
});
test('parses the crossing clock start and the ancón toggle', () => {
  expect(parseUrlState('?c=95.5&ancon=0')).toEqual({ crossingStart: 95.5, showAncon: false });
  expect(parseUrlState('?c=-3&ancon=1')).toEqual({});
  expect(parseUrlState('?c=abc')).toEqual({});
});
test('round-trips crossingStart and showAncon', () => {
  const s = { crossingStart: 42, showAncon: false } as const;
  expect(parseUrlState(toSearch(s))).toEqual(s);
});
test('blank ?c= and ?t= are absent, not 0', () => {
  expect(parseUrlState('?c=&t=')).toEqual({});
  expect(parseUrlState('?c=%20')).toEqual({});
});
test('parses ?perf=1', () => {
  expect(parseUrlState('?perf=1')).toEqual({ perf: true });
  expect(parseUrlState(toSearch({ perf: true }))).toEqual({ perf: true });
});
test('parses ?lang and rejects unknown languages', () => {
  expect(parseUrlState('?lang=es')).toEqual({ lang: 'es' });
  expect(parseUrlState('?lang=en')).toEqual({ lang: 'en' });
  expect(parseUrlState('?lang=fr')).toEqual({});
});
test('round-trips lang', () => {
  expect(parseUrlState(toSearch({ lang: 'es' }))).toEqual({ lang: 'es' });
});

test('old view names load as the new ones', () => {
  expect(parseUrlState('?cam=bank')).toEqual({ camera: 'shore' });
  expect(parseUrlState('?cam=aerial')).toEqual({ camera: 'sky' });
  expect(parseUrlState('?cam=shore')).toEqual({ camera: 'shore' });
  expect(parseUrlState('?cam=sky')).toEqual({ camera: 'sky' });
  expect(parseUrlState('?cam=toString')).toEqual({});
});
test('dev views need ?debug=1 or ?freeze=1', () => {
  expect(parseUrlState('?cam=fields')).toEqual({});
  expect(parseUrlState('?cam=fields&debug=1')).toEqual({ camera: 'fields', debug: true });
  expect(parseUrlState('?cam=town&freeze=1')).toEqual({ camera: 'town', frozen: true });
});
test('canonicalSearch rewrites aliases, drops gated views, leaves good URLs alone', () => {
  expect(canonicalSearch('?era=1975&cam=bank&q=low')).toBe('?era=1975&cam=shore&q=low');
  expect(canonicalSearch('?cam=farm&era=1900')).toBe('?era=1900');
  expect(canonicalSearch('?cam=sky')).toBeNull();
  expect(canonicalSearch('?era=1840')).toBeNull();
  expect(canonicalSearch('?cam=farm&debug=1')).toBeNull();
});
test('?fps=1 turns on the fps readout and round-trips', () => {
  expect(parseUrlState('?fps=1').fps).toBe(true);
  expect(parseUrlState('?fps=0').fps).toBeUndefined();
  expect(toSearch({ fps: true })).toContain('fps=1');
});
test('?sketch= pins the sketch amount: a finite number in [0, 1] only, and never written back (Review Focus 5)', () => {
  expect(parseUrlState('?sketch=0.5').sketch).toBe(0.5); expect(parseUrlState('?sketch=1').sketch).toBe(1);
  expect(parseUrlState('?sketch=0').sketch).toBe(0);
  for (const bad of ['abc', '-1', '2', '', 'Infinity', 'NaN', '1e400']) expect(parseUrlState(`?sketch=${bad}`).sketch).toBeUndefined();
  expect(parseUrlState('?era=1840&sketch=1')).toEqual({ eraId: '1840', sketch: 1 });
  expect(toSearch({ sketch: 0.5, eraId: '1821' })).toBe('?era=1821');
});

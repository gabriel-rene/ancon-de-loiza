// src/people/geometry.test.ts
import { expect, test } from 'vitest';
import { FIGURE_TRI_BUDGET_HI, FIGURE_TRI_BUDGET_LO } from './geometry';

test('the figure triangle budgets (Look §4: person hi 6500, lo 1000; checked against the body in body.test.ts)', () => {
  expect(FIGURE_TRI_BUDGET_HI).toBe(6500);
  expect(FIGURE_TRI_BUDGET_LO).toBe(1000);
});

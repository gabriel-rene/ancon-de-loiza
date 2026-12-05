// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { useStore } from '../state/store';
import { InfoPanel } from './InfoPanel';

beforeEach(() => { window.history.replaceState(null, '', '/?era=1975'); });
afterEach(cleanup);

test('a fact with no sources shows only the Inferred tag, with no empty "Sources:" line', () => {
  act(() => { useStore.getState().setLang('en'); useStore.getState().setEra('2024'); });
  const { container } = render(<InfoPanel onClose={() => {}} />);
  const first = container.querySelector('.info-panel__fact')!;
  expect(first.querySelector('.info-panel__inferred')!.textContent).toBe('Inferred');
  expect(first.textContent).not.toMatch(/Sources/);
  // A sourced fact still lists its sources.
  const second = container.querySelectorAll('.info-panel__fact')[1];
  expect(second.textContent).toMatch(/Sources/);
});

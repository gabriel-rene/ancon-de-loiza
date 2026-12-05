// @vitest-environment jsdom
import { act, cleanup, render } from '@testing-library/react';
import { afterEach, beforeEach, expect, test } from 'vitest';
import { useStore } from '../state/store';
import { TitleCard } from './TitleCard';

beforeEach(() => { window.history.replaceState(null, '', '/?era=1975'); });
afterEach(cleanup);

test('2024 shows its note under the span, in the chosen language', () => {
  act(() => { useStore.getState().setLang('es'); useStore.getState().setEra('2024'); });
  const { container } = render(<TitleCard />);
  expect(container.querySelector('.title-card__note')!.textContent).toBe('La barcaza dorada es un recuerdo.');
  act(() => useStore.getState().setLang('en'));
  expect(container.querySelector('.title-card__note')!.textContent).toBe('The golden ferry is a memory.');
});
test('an era without a note has no note element', () => {
  act(() => { useStore.getState().setLang('es'); useStore.getState().setEra('1975'); });
  const { container } = render(<TitleCard />);
  expect(container.querySelector('.title-card__note')).toBeNull();
});

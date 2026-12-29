// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { SetpointInput } from '@/shared/floor-plan';

afterEach(cleanup);

const input = (value: number) => (
  <SetpointInput
    label="溫度設定"
    value={value}
    unit="°C"
    decimals={0}
    onSubmit={() => undefined}
  />
);
const field = () =>
  screen.getByLabelText<HTMLInputElement>('溫度設定設定值').value;
const send = () =>
  screen.getByLabelText<HTMLButtonElement>('送出溫度設定設定值');

it('沒有調整時跟著別處改變的目前設定，不會留下待送出的舊值', () => {
  const { rerender } = render(input(26));
  rerender(input(25));
  expect(field()).toBe('25');
  expect(send().disabled).toBe(true);
  expect(screen.getByText('目前設定 25 °C')).toBeTruthy();
});

it('正在調整時保留輸入的值，並顯示新的目前設定', () => {
  const { rerender } = render(input(26));
  fireEvent.change(screen.getByLabelText('溫度設定設定值'), {
    target: { value: '22' },
  });
  rerender(input(25));
  expect(field()).toBe('22');
  expect(screen.getByText('目前設定 25 °C → 將送出 22 °C')).toBeTruthy();
});

it('送出後又被別處改變：跟著新的目前設定，不再顯示已送出', () => {
  const { rerender } = render(input(26));
  fireEvent.change(screen.getByLabelText('溫度設定設定值'), {
    target: { value: '24' },
  });
  fireEvent.click(send());
  rerender(input(24));
  expect(screen.getByText('已送出 24 °C')).toBeTruthy();
  rerender(input(27));
  expect(field()).toBe('27');
  expect(screen.getByText('目前設定 27 °C')).toBeTruthy();
});

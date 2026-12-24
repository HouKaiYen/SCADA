// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { isNetwork, PublicViewSection } from './PublicViewSection';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it('只接受 /8 到 /32 的 IPv4 網段', () => {
  expect(
    ['192.168.1.0/24', '10.0.0.0/8', '192.168.1.20'].every(isNetwork),
  ).toBe(true);
  expect(
    ['192.168.1.300/24', '0.0.0.0/0', '192.168.1', 'abc'].some(isNetwork),
  ).toBe(false);
});

it('預設全部要登入；開放後列出可看與仍要登入的內容', () => {
  render(<PublicViewSection subsystems={[{ id: 'hvac', name: '空調' }]} />);
  const box = screen.getByLabelText<HTMLInputElement>('空調');
  expect(box.checked).toBe(false);
  expect(screen.queryByText('不登入可以看')).toBeNull();
  fireEvent.click(box);
  expect(screen.getByText(/空調的圖控與即時狀態/)).toBeTruthy();
  expect(screen.getByText(/控制設備、確認警報、攝影機畫面/)).toBeTruthy();
});

it('沒有內部網段時提示所有人都要登入', () => {
  render(<PublicViewSection subsystems={[{ id: 'hvac', name: '空調' }]} />);
  fireEvent.click(screen.getByLabelText('空調'));
  fireEvent.click(screen.getByRole('button', { name: '移除 192.168.1.0/24' }));
  expect(screen.getByText(/目前所有人都要登入/)).toBeTruthy();
});

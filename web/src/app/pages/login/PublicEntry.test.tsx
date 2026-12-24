// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, expect, it } from 'vitest';
import { PublicEntry } from './PublicEntry';

beforeEach(() => localStorage.clear());
afterEach(cleanup);

const allow = (...ids: string[]) =>
  localStorage.setItem(
    'scada-sample-public-view',
    JSON.stringify({ subsystems: ids }),
  );

it('沒有開放的子系統時不顯示入口', () => {
  expect(render(<PublicEntry />).container.textContent).toBe('');
});

it('一個按鈕進入監控總覽；警報通知可跳到圖控，但不能確認', () => {
  allow('hvac');
  render(<PublicEntry />);
  fireEvent.click(screen.getByRole('button', { name: '免登入查看' }));
  expect(screen.getByRole('status').textContent).toContain('監控總覽');
  expect(screen.queryByRole('button', { name: '空調' })).toBeNull();
  fireEvent.click(screen.getByText('試播警報（範例）'));
  expect(screen.getByText('空調設備異常')).toBeTruthy();
  expect(screen.getByText(/點此跳到警報畫面/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: '確認警報' })).toBeNull();
  expect(screen.getByRole('status').textContent).toContain('發生警報的圖控');
});

it('正在輸入帳號密碼時只通知，不自動切換', () => {
  allow('hvac');
  render(
    <>
      <input id="username" defaultValue="oper" />
      <PublicEntry />
    </>,
  );
  fireEvent.click(screen.getByText('試播警報（範例）'));
  expect(screen.getByText('空調設備異常')).toBeTruthy();
  expect(screen.queryByRole('status')).toBeNull();
});

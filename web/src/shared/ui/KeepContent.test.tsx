// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it } from 'vitest';
import { KeepContent } from './KeepContent';

afterEach(cleanup);

const view = (loading: boolean, text: string) => (
  <KeepContent loading={loading} placeholder={<p>讀取中</p>}>
    <p>{text}</p>
  </KeepContent>
);

it('第一次讀取顯示讀取中，之後重新讀取保留上一次的內容', () => {
  const { rerender } = render(view(true, ''));
  expect(screen.getByText('讀取中')).toBeTruthy();

  rerender(view(false, '十一月'));
  expect(screen.queryByText('讀取中')).toBeNull();
  rerender(view(true, ''));
  const kept = screen.getByText('十一月');
  expect(kept.parentElement?.getAttribute('aria-busy')).toBe('true');

  rerender(view(false, '十二月'));
  expect(screen.queryByText('十一月')).toBeNull();
  expect(
    screen.getByText('十二月').parentElement?.getAttribute('aria-busy'),
  ).toBe('false');
});

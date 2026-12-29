// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import { Toast } from './Toast';

afterEach(cleanup);

it('提示放在畫面右下角的提示區，不在原本的版面內', () => {
  const { container } = render(<Toast title="已送出" onClose={() => {}} />);
  expect(container.textContent).toBe('');
  expect(screen.getByRole('status').closest('.toast-area')?.parentElement).toBe(
    document.body,
  );
});

it('倒數結束自動關閉；需要看過的提示只能自行關閉', () => {
  const onClose = vi.fn();
  const { rerender } = render(<Toast title="已送出" onClose={onClose} />);
  // jsdom 沒有 AnimationEvent，React 改聽加前綴的事件
  fireEvent(
    document.querySelector('.toast__timer')!,
    new Event('webkitAnimationEnd', { bubbles: true }),
  );
  expect(onClose).toHaveBeenCalledTimes(1);
  rerender(<Toast title="失敗" tone="error" sticky onClose={onClose} />);
  expect(document.querySelector('.toast__timer')).toBeNull();
  expect(screen.getByRole('alert').textContent).toContain('失敗');
  fireEvent.click(screen.getByRole('button', { name: '關閉提示' }));
  expect(onClose).toHaveBeenCalledTimes(2);
});

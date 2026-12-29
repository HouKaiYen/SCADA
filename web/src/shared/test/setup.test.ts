// @vitest-environment jsdom
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import { confirmAction } from '@/shared/ui';

it('測試結束時確認視窗仍開著', async () => {
  void confirmAction({ action: '刪除', message: '沒有回答的確認' });
  expect(await screen.findByRole('alertdialog')).toBeTruthy();
});

it('下一個測試不會看到上一個測試留下的確認視窗', () => {
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

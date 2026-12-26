// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen } from '@testing-library/react';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, expect, it } from 'vitest';
import { answerConfirm } from '@/shared/test';
import { confirmAction } from './ConfirmDialog';

afterEach(cleanup);

async function ask() {
  let answer!: Promise<boolean>;
  await act(async () => {
    answer = confirmAction({
      action: '刪除',
      message: '確定刪除「A」？\n無法復原。',
      danger: true,
    });
  });
  return { answer, dialog: screen.getByRole('alertdialog', { name: '刪除' }) };
}

it('說明對象與影響，按下動作才算同意，之後移除視窗', async () => {
  const { answer } = await ask();
  expect(await answerConfirm(true)).toBe('確定刪除「A」？\n無法復原。');
  expect(await answer).toBe(true);
  expect(screen.queryByRole('alertdialog')).toBeNull();
});

it('取消、按 Esc 與點背景都不執行', async () => {
  const cancelled = await ask();
  await answerConfirm(false);
  expect(await cancelled.answer).toBe(false);

  const escaped = await ask();
  act(() => escaped.dialog.dispatchEvent(new Event('close')));
  expect(await escaped.answer).toBe(false);

  const outside = await ask();
  fireEvent.click(outside.dialog);
  expect(await outside.answer).toBe(false);
});

it('可聚焦的第一個按鈕是取消，直接按 Enter 不會執行', async () => {
  const { dialog } = await ask();
  expect(dialog.querySelector('button')?.textContent).toBe('取消');
  await answerConfirm(false);
});

it('全站不使用瀏覽器內建的確認與提示框', () => {
  const offenders = readdirSync('src', { recursive: true, encoding: 'utf8' })
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file))
    .filter((file) =>
      /window\.(confirm|alert|prompt)\b|(?<![\w.])(confirm|alert|prompt)\(/.test(
        readFileSync(join('src', file), 'utf8'),
      ),
    );
  expect(offenders).toEqual([]);
});

import { expect, it } from 'vitest';
import { nameOrUnnamed, shortDateTime } from './display-text';

it('空白或沒有名稱時顯示未命名', () => {
  expect(nameOrUnnamed('溫度')).toBe('溫度');
  expect(nameOrUnnamed('')).toBe('（未命名）');
  expect(nameOrUnnamed(undefined)).toBe('（未命名）');
});

it('清單時間只顯示月日與時分', () => {
  expect(shortDateTime(new Date(2026, 2, 5, 14, 7, 9).getTime())).toMatch(
    /^3\/5\s+14:07$/,
  );
});

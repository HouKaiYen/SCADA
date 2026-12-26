import { expect, it } from 'vitest';
import { fillHeight } from './use-fill-height';

it('高度填到視窗底部，扣掉外層下緣留白；太矮時保留最小高度', () => {
  expect(fillHeight(750, 400, 29, 260)).toBe(321);
  expect(fillHeight(500, 400, 29, 260)).toBe(260);
});

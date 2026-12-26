import { expect, it } from 'vitest';
import { parseDay, parseMonth, parseTime } from './date-text';

it('接受常見寫法，不存在的日期與時間不接受', () => {
  for (const text of ['2026/12/5', '2026-12-05', '2026.12.05', '20261205'])
    expect(parseDay(text)).toBe('2026-12-05');
  expect(parseDay('2026/2/30')).toBeUndefined();
  expect(parseDay('2026/12')).toBeUndefined();
  expect(parseMonth('2026/7')).toBe('2026-07');
  expect(parseMonth('2026/13')).toBeUndefined();
  expect(parseTime('8:05')).toBe('08:05');
  expect(parseTime('0805')).toBe('08:05');
  expect(parseTime('24:00')).toBeUndefined();
});

import { expect, it } from 'vitest';
import { exportSheet } from './table';

it('數字最多六位小數，其他型別照原樣', () => {
  const at = new Date();
  const sheet = exportSheet(
    '測試',
    [{ name: '值', value: (item: number | string | Date | null) => item }],
    [19233.400000000023, 1 / 3, '0.10000000000000003', at, null],
  );
  expect(sheet.rows.flat()).toEqual([
    19233.4,
    0.333333,
    '0.10000000000000003',
    at,
    null,
  ]);
});

it('欄名重複時不匯出', () => {
  const column = { name: '值', value: () => 1 };
  expect(() => exportSheet('測試', [column, column], [1])).toThrow('欄名重複');
});

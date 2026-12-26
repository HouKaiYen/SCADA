import { expect, it } from 'vitest';
import { trendData } from './value-trend';

const value = (at: string, average: number | null) => ({
  at,
  minimum: average === null ? null : average - 1,
  average,
  maximum: average === null ? null : average + 1,
});
const view = {
  from: '2026-12-25T16:00:00Z',
  to: '2026-12-26T16:00:00Z',
  minimum: 19,
  average: 20.04,
  maximum: 21,
  recordedFrom: '2026-12-01T00:00:00Z',
  points: [
    value('2026-12-25T16:00:00Z', 20.04),
    value('2026-12-25T16:05:00Z', null),
  ],
};

it('沒有有效讀值的區間保留為空，曲線在該處斷開', () => {
  const data = trendData(view);
  expect(data.points).toEqual([
    {
      time: Date.parse('2026-12-25T16:00:00Z'),
      min: 19.04,
      avg: 20.04,
      max: 21.04,
    },
    {
      time: Date.parse('2026-12-25T16:05:00Z'),
      min: null,
      avg: null,
      max: null,
    },
  ]);
  expect(data.summary).toEqual({ min: 19, avg: 20.04, max: 21 });
});

it.each([
  ['2026-12-30T04:00:00Z', '這個數值從 2026/12/30 才開始記錄。'],
  [null, '這個數值還沒有保存過紀錄。'],
  ['2026-12-01T00:00:00Z', '沒有收到有效的讀值。'],
])('整段沒有資料時說明原因（最早紀錄 %s）', (recordedFrom, reason) => {
  const data = trendData({
    ...view,
    minimum: null,
    average: null,
    maximum: null,
    recordedFrom,
    points: [],
  });
  expect(data.summary).toBeNull();
  expect(data.emptyReason).toBe(`這段期間沒有紀錄：${reason}`);
});

import { describe, expect, it } from 'vitest';
import {
  fromLegacy,
  nextRun,
  onlyTimesChanged,
  preview,
  validate,
  type ScheduleDefinition,
} from './schedule';

const security: ScheduleDefinition = {
  mode: 'weekly',
  days: [1, 2, 3, 4, 5],
  targets: [{ pointId: 'pir-a', arming: true }],
  entries: [
    { time: '18:00', values: [1] },
    { time: '08:00', values: [0] },
  ],
  holidays: [],
};

// 2026-12-15 為週二
const tuesday10 = new Date(2026, 11, 15, 10, 0);

describe('排程時間表', () => {
  it('週二 10:00 預覽未來 7 天：從週二 18:00 起共 10 個時間點，週末不執行', () => {
    const runs = preview(security, tuesday10);
    expect(runs).toHaveLength(10);
    expect(runs[0].at).toEqual(new Date(2026, 11, 15, 18, 0));
    expect(runs[0].entry.values).toEqual([1]);
    expect(runs.some(({ at }) => at.getDay() === 0 || at.getDay() === 6)).toBe(
      false,
    );
  });

  it('假日例外的時間點略過，下一次執行跳過該日', () => {
    const withHoliday = { ...security, holidays: ['2026-12-16'] };
    const runs = preview(withHoliday, tuesday10);
    expect(runs.filter(({ skipped }) => skipped)).toHaveLength(2);
    const next = nextRun(withHoliday, new Date(2026, 11, 15, 19, 0));
    expect(next?.at).toEqual(new Date(2026, 11, 17, 8, 0));
  });

  it('跨週：週五 19:00 的下一次是下週一 08:00', () => {
    expect(nextRun(security, new Date(2026, 11, 18, 19, 0))?.at).toEqual(
      new Date(2026, 11, 21, 8, 0),
    );
  });

  it('單次排程時間已過時不能發布', () => {
    const once: ScheduleDefinition = {
      ...security,
      mode: 'once',
      date: '2026-12-14',
    };
    expect(nextRun(once, tuesday10)).toBeUndefined();
    expect(validate(once, tuesday10).map(({ text }) => text)).toContain(
      '單次排程的時間已過',
    );
  });

  it('同一時間兩列或整列不動作時標示該列', () => {
    const problems = validate(
      {
        ...security,
        entries: [
          { time: '18:00', values: [1] },
          { time: '18:00', values: [null] },
        ],
      },
      tuesday10,
    );
    expect(problems).toContainEqual({ text: '18:00 重複', entry: 1 });
    expect(problems).toContainEqual({ text: '18:00 沒有任何動作', entry: 1 });
  });

  it('升級前的排程轉為等效的每週排程', () => {
    expect(
      fromLegacy({
        firstAt: new Date(2026, 11, 14, 18, 0).toISOString(),
        weekly: true,
        targets: [{ pointId: 'light', value: 1 }],
      }),
    ).toMatchObject({
      mode: 'weekly',
      days: [1],
      entries: [{ time: '18:00', values: [1] }],
    });
  });

  it('只改時間、星期、假日時視為只改時間表；改動作或對象則不是', () => {
    const timeOnly = {
      ...security,
      days: [1, 2, 3, 4, 5, 6],
      entries: [
        { time: '17:30', values: [1] },
        { time: '08:00', values: [0] },
      ],
      holidays: ['2026-12-25'],
    };
    expect(onlyTimesChanged(security, timeOnly)).toBe(true);
    const actionChanged = {
      ...security,
      entries: [
        { time: '18:00', values: [0] },
        { time: '08:00', values: [0] },
      ],
    };
    expect(onlyTimesChanged(security, actionChanged)).toBe(false);
    expect(
      onlyTimesChanged(security, {
        ...security,
        targets: [{ pointId: 'other', arming: true }],
      }),
    ).toBe(false);
  });
});

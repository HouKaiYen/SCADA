import { describe, expect, it } from 'vitest';
import type { EquipmentData } from './equipment';
import {
  changeProblem,
  cleanHistory,
  dailyRows,
  defaultSampling,
  effectiveSampling,
  formatPeriod,
  hasHistory,
  meterPoints,
  periodProblem,
} from './history-sampling';

describe('週期檢查', () => {
  it('須為不小於下限的整數秒，且不超過一天', () => {
    expect(periodProblem(60)).toBeUndefined();
    expect(periodProblem(5)).toBeUndefined();
    expect(periodProblem(4)).toContain('不可小於');
    expect(periodProblem(1.5)).toContain('整數');
    expect(periodProblem(86_401)).toContain('1 天');
    expect(periodProblem(Number.NaN)).toBeDefined();
  });

  it('變化門檻須為 0 或正數', () => {
    expect(changeProblem(0)).toBeUndefined();
    expect(changeProblem(0.5)).toBeUndefined();
    expect(changeProblem(-1)).toBeDefined();
    expect(changeProblem(Number.NaN)).toBeDefined();
  });
});

describe('點位採用的設定', () => {
  it('沒有自訂時沿用案場預設', () => {
    expect(effectiveSampling(defaultSampling, undefined)).toEqual({
      periodSec: 60,
      changeBy: 0,
      customPeriod: false,
      customChange: false,
    });
  });

  it('只自訂週期時，變化門檻仍沿用預設', () => {
    const value = effectiveSampling(
      { periodSec: 60, changeBy: 2 },
      { periodSec: 10 },
    );
    expect(value).toMatchObject({
      periodSec: 10,
      changeBy: 2,
      customPeriod: true,
      customChange: false,
    });
  });

  it('自訂變化門檻為 0 代表這個點位不依變化儲存', () => {
    const value = effectiveSampling(
      { periodSec: 60, changeBy: 2 },
      { changeBy: 0 },
    );
    expect(value.changeBy).toBe(0);
    expect(value.customChange).toBe(true);
  });

  it('清掉所有自訂值時整個設定移除', () => {
    expect(cleanHistory({})).toBeUndefined();
    expect(cleanHistory({ periodSec: undefined })).toBeUndefined();
    expect(cleanHistory({ periodSec: 30 })).toEqual({ periodSec: 30 });
  });
});

describe('資料量與格式', () => {
  it('每日筆數＝各點位 86,400 ÷ 週期 的總和，自訂週期優先', () => {
    const rows = dailyRows(
      [{ history: undefined }, { history: { periodSec: 10 } }],
      { periodSec: 60, changeBy: 0 },
    );
    expect(rows).toBe(1440 + 8640);
  });

  it('週期的顯示：整小時、整分鐘、其他用秒', () => {
    expect(formatPeriod(3600)).toBe('1 小時');
    expect(formatPeriod(300)).toBe('5 分鐘');
    expect(formatPeriod(90)).toBe('90 秒');
    expect(formatPeriod(30)).toBe('30 秒');
  });
});

describe('只保存水電表', () => {
  const data = {
    modules: [],
    addresses: [],
    equipment: [
      { id: 'm', name: '電表', subsystemId: 'energy', pageId: 'f' },
      { id: 'p', name: '風機', subsystemId: 'ventilation', pageId: 'f' },
    ],
    points: [
      { id: 'a', equipmentId: 'm' },
      { id: 'b', equipmentId: 'p' },
    ],
  } as unknown as EquipmentData;

  it('能源管理的點位才有歷史儲存設定', () => {
    expect(hasHistory(data, data.points[0])).toBe(true);
    expect(hasHistory(data, data.points[1])).toBe(false);
    expect(meterPoints(data).map(({ id }) => id)).toEqual(['a']);
  });
});

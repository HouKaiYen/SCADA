import { describe, expect, it } from 'vitest';
import type { Decoding, EquipmentData, Point } from './equipment';
import {
  applyRecording,
  draftProblem,
  historyOf,
  recordablePoints,
  recordingDraft,
  recordingRows,
  recordingText,
} from './point-recording';

const point = (id: string, equipmentId: string, decode: Decoding) =>
  ({ id, equipmentId, decode, unit: '°C' }) as Point;
const analog: Decoding = { kind: 'analog', decimals: 1 };
const field = (codes: { code: string; text: string }[]) =>
  ({ kind: 'bitField', startBit: 0, length: 4, codes }) as unknown as Decoding;

const data = {
  modules: [],
  addresses: [],
  equipment: [
    { id: 'ahu', subsystemId: 'hvac' },
    { id: 'meter', subsystemId: 'energy' },
  ],
  points: [
    point('temp', 'ahu', analog),
    point('level', 'ahu', field([])),
    point('mode', 'ahu', field([{ code: '1', text: '自動' }])),
    point('run', 'ahu', { kind: 'bit' }),
    point('kwh', 'meter', analog),
  ],
} as unknown as EquipmentData;

describe('可選擇記錄方式的點位', () => {
  it('只有能源管理以外的數值點位；狀態與水電表不列入', () => {
    expect(recordablePoints(data).map(({ id }) => id)).toEqual([
      'temp',
      'level',
    ]);
  });
});

describe('記錄方式', () => {
  it('設定與選項互相對應', () => {
    for (const history of [
      undefined,
      { periodSec: 300 },
      { changeBy: 0 },
      { periodSec: 30, changeBy: 0.5 },
    ])
      expect(historyOf(recordingDraft(history))).toEqual(history);
  });

  it('只檢查所選方式用到的欄位', () => {
    const draft = { mode: 'period', period: '3', change: '-1' } as const;
    expect(draftProblem(draft)).toContain('5 秒');
    expect(draftProblem({ ...draft, mode: 'change' })).toContain('門檻');
    expect(draftProblem({ ...draft, mode: 'none' })).toBeUndefined();
    expect(
      draftProblem({ mode: 'change', period: '', change: '' }),
    ).toBeDefined();
  });

  it('以文字說明', () => {
    expect(recordingText(undefined, '°C')).toBe('不記錄');
    expect(recordingText({ periodSec: 300 }, '°C')).toBe('每 5 分鐘');
    expect(recordingText({ changeBy: 0 }, '°C')).toBe('有變動就記錄');
    expect(recordingText({ periodSec: 30, changeBy: 0.5 }, '°C')).toBe(
      '每 30 秒，變動超過 0.5 °C 也記錄',
    );
    expect(recordingText({ changeBy: 2 }, '')).toBe('變動超過 2');
  });

  it('只套用到指定的點位，並估算固定時間的每日筆數', () => {
    const next = applyRecording(data, new Map([['temp', { periodSec: 60 }]]));
    expect(next.points.map(({ history }) => history)).toEqual([
      { periodSec: 60 },
      undefined,
      undefined,
      undefined,
      undefined,
    ]);
    expect(recordingRows(next.points)).toBe(1440);
    const cleared = applyRecording(next, new Map([['temp', undefined]]));
    expect(cleared.points[0]).not.toHaveProperty('history');
  });
});

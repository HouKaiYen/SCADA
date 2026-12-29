import { describe, expect, it } from 'vitest';
import type { RecordedPoint } from './value-records';
import { trendPick } from './value-trend';

const point = (
  id: string,
  equipmentId: string,
  recording: boolean,
): RecordedPoint => ({
  id,
  name: id,
  unit: '°C',
  equipmentId,
  equipmentName: equipmentId,
  subsystemId: 'hvac',
  recording,
});
const points = [
  point('old', 'a', false),
  point('a1', 'a', true),
  point('gone', 'b', false),
  point('c1', 'c', true),
];

describe('曲線預設點位', () => {
  it('預設的數值已停止記錄時改選第一個仍在記錄的', () => {
    expect(trendPick(points, {})).toEqual({ equipment: 'a', point: 'a1' });
  });

  it('使用者自己選過的不更換', () => {
    const picked = { equipment: 'a', point: 'old' };
    expect(trendPick(points, picked)).toBe(picked);
  });

  it('只選了設備時在該設備內找；找不到就維持原樣', () => {
    const picked = { equipment: 'b' };
    expect(trendPick(points, picked)).toBe(picked);
  });
});

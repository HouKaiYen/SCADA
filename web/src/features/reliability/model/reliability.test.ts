import { describe, expect, it } from 'vitest';
import { emptyAlarm, type Decoding, type Point } from '@/features/equipment';
import {
  bindingErrors,
  formatHours,
  hasSignal,
  reliabilityPercent,
  signalOptions,
  suggestBinding,
  timeShares,
} from './reliability';

function point(
  id: string,
  pointName: string,
  decode: Decoding = { kind: 'bit' },
  extra: Partial<Point> = {},
): Point {
  return {
    id,
    addressId: id,
    equipmentId: 'p-01',
    pointName,
    writable: false,
    decode,
    offText: '停止',
    onText: '成立',
    unit: '',
    alarm: emptyAlarm,
    ...extra,
  };
}

const pump = {
  id: 'p-01',
  name: '揚水泵',
  subsystemId: 'water',
  pageId: '3F',
};
const run = { pointId: 'run', value: '1' };
const overload = { pointId: 'ol', value: '1' };

describe('可靠度', () => {
  it('以運轉除以運轉加過載計算', () => {
    expect(reliabilityPercent({ runMinutes: 95, overloadMinutes: 5 })).toBe(95);
  });

  it('尚無累計時間時為 100%', () => {
    expect(reliabilityPercent({ runMinutes: 0, overloadMinutes: 0 })).toBe(100);
  });

  it('以時分顯示不足一小時的時間', () => {
    expect(formatHours(30)).toBe('0 小時 30 分');
    expect(formatHours(74_105)).toBe('1,235 小時 5 分');
    // 伺服器秒數換算後不足一分鐘的部分不顯示
    expect(formatHours(60.5)).toBe('1 小時 0 分');
  });
});

describe('點位選項', () => {
  it('只列出同設備唯讀的狀態點位', () => {
    const options = signalOptions('p-01', [
      point('run', '運轉'),
      point('cmd', '啟停', { kind: 'bit' }, { writable: true }),
      point('temp', '溫度', { kind: 'analog', decimals: 1 }),
      point('other', '運轉', { kind: 'bit' }, { equipmentId: 'p-02' }),
    ]);
    expect(options).toEqual([{ ...run, label: '運轉（成立）' }]);
  });

  it('多狀態點位逐一列出狀態', () => {
    const mode = point('mode', '模式', {
      kind: 'codeMap',
      codes: [
        { code: '0', text: '停止' },
        { code: '2', text: '過載' },
      ],
    });
    expect(signalOptions('p-01', [mode]).map(({ label }) => label)).toEqual([
      '模式（停止）',
      '模式（過載）',
    ]);
  });

  it('點位刪除後原選擇視為不存在', () => {
    expect(hasSignal([], run)).toBe(false);
  });
});

describe('預先帶入', () => {
  it('帶入設備的運轉點位與名稱含過載或跳脫的點位', () => {
    const points = [point('run', '運轉'), point('ol', '過載跳脫')];
    expect(suggestBinding({ ...pump, runPointId: 'run' }, points)).toEqual({
      run,
      overload,
    });
  });

  it('一般故障不當作過載', () => {
    const points = [point('run', '運轉'), point('flt', '故障')];
    expect(
      suggestBinding({ ...pump, runPointId: 'run' }, points).overload,
    ).toBeUndefined();
  });
});

describe('檢查', () => {
  const options = signalOptions('p-01', [
    point('run', '運轉'),
    point('ol', '過載'),
  ]);

  it('兩個點位都要選', () => {
    expect(bindingErrors({ run }, options)).toEqual({
      overload: '請選擇過載點位',
    });
  });

  it('運轉與過載不可相同', () => {
    expect(bindingErrors({ run, overload: run }, options)).toEqual({
      overload: '不可與運轉點位相同',
    });
  });

  it('選好兩個不同的點位即通過', () => {
    expect(bindingErrors({ run, overload }, options)).toEqual({});
  });
});

describe('時間分布', () => {
  it('依運轉、過載、離線順序列出各自的分鐘數', () => {
    expect(
      timeShares({
        runMinutes: 90,
        overloadMinutes: 10,
        offlineMinutes: 5,
      }).map(({ label, minutes }) => [label, minutes]),
    ).toEqual([
      ['運轉', 90],
      ['過載', 10],
      ['離線', 5],
    ]);
  });
});

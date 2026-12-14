import { describe, expect, it } from 'vitest';
import {
  demoPowerSeries,
  energySeries,
  formatHistoryTime,
  historyMeasures,
  historyRanges,
  measureSeries,
  sumSeries,
} from './meter-history';

const now = new Date(2026, 11, 14, 10, 30).getTime();

describe('示範歷史資料', () => {
  it('各區間的點數固定，時間遞增且以整點對齊', () => {
    for (const { key, count, stepHours } of historyRanges) {
      const series = demoPowerSeries('m1', 100, key, now);
      expect(series).toHaveLength(count);
      expect(series[1].time - series[0].time).toBe(stepHours * 3_600_000);
      expect(series.at(-1)?.time).toBe(new Date(2026, 11, 14, 10).getTime());
    }
  });

  it('同一電表同一區間每次產生相同資料，不同電表不同', () => {
    const a = demoPowerSeries('m1', 100, 'day', now);
    expect(demoPowerSeries('m1', 100, 'day', now)).toEqual(a);
    expect(demoPowerSeries('m2', 100, 'day', now)).not.toEqual(a);
  });

  it('功率不為負，且落在基準功率附近', () => {
    const values = demoPowerSeries('m1', 100, 'week', now).map(
      ({ value }) => value,
    );
    expect(Math.min(...values)).toBeGreaterThan(50);
    expect(Math.max(...values)).toBeLessThan(130);
  });
});

describe('用電量與虛擬電表', () => {
  it('每段用電量＝功率 × 區間小時數', () => {
    const power = [{ time: 1, value: 10 }];
    expect(energySeries(power, 'week')[0].value).toBe(40);
    expect(energySeries(power, 'month')[0].value).toBe(240);
  });

  it('虛擬電表逐點加總成員', () => {
    const a = demoPowerSeries('a', 50, 'day', now);
    const b = demoPowerSeries('b', 70, 'day', now);
    const sum = sumSeries([a, b]);
    expect(sum[3].value).toBeCloseTo(a[3].value + b[3].value, 1);
    expect(sumSeries([])).toEqual([]);
  });
});

describe('時間格式', () => {
  it('依區間顯示時、月日時或月日', () => {
    const time = new Date(2026, 11, 4, 9).getTime();
    expect(formatHistoryTime('day', time)).toBe('09:00');
    expect(formatHistoryTime('week', time)).toBe('12/4 09:00');
    expect(formatHistoryTime('month', time)).toBe('12/4');
  });
});

describe('量測項目', () => {
  const base = demoPowerSeries('m1', 100, 'day', now);

  it('電表七項、水表兩項，虛擬電表只有能相加的功率與用電量', () => {
    expect(historyMeasures('electric', false)).toHaveLength(7);
    expect(historyMeasures('water', false).map(({ key }) => key)).toEqual([
      'flow',
      'volume',
    ]);
    expect(historyMeasures('electric', true).map(({ key }) => key)).toEqual([
      'power',
      'energy',
    ]);
  });

  it('每個項目的資料與基準序列等長、時間一致，且可重現', () => {
    for (const { key } of historyMeasures('electric', false)) {
      const series = measureSeries(key, base, 'm1', 'day');
      expect(series).toHaveLength(base.length);
      expect(series.map(({ time }) => time)).toEqual(
        base.map(({ time }) => time),
      );
      expect(measureSeries(key, base, 'm1', 'day')).toEqual(series);
    }
  });

  it('各項目落在合理範圍：電壓在額定附近、頻率約 60、功率因數不超過 1、電流隨功率', () => {
    const values = (key: Parameters<typeof measureSeries>[0]) =>
      measureSeries(key, base, 'm1', 'day').map(({ value }) => value);
    expect(Math.min(...values('voltage'))).toBeGreaterThan(370);
    expect(Math.max(...values('voltage'))).toBeLessThan(390);
    expect(Math.abs(values('frequency')[0] - 60)).toBeLessThan(0.1);
    expect(Math.max(...values('powerFactor'))).toBeLessThanOrEqual(1);
    const current = values('current');
    const power = base.map(({ value }) => value);
    expect(current.indexOf(Math.max(...current))).toBe(
      power.indexOf(Math.max(...power)),
    );
  });
});

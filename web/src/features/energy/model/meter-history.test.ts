import { describe, expect, it } from 'vitest';
import { formatHistoryTime, historyMeasures } from './meter-history';

describe('時間格式', () => {
  it('依區間顯示時、月日時或月日', () => {
    const time = new Date(2026, 11, 4, 9).getTime();
    expect(formatHistoryTime('day', time)).toBe('09:00');
    expect(formatHistoryTime('week', time)).toBe('12/4 09:00');
    expect(formatHistoryTime('month', time)).toBe('12/4');
  });

  it('粒度小於預設時顯示到分或秒', () => {
    const time = new Date(2026, 11, 4, 9, 15, 30).getTime();
    expect(formatHistoryTime('day', time, 900)).toBe('09:15');
    expect(formatHistoryTime('day', time, 10)).toBe('09:15:30');
    expect(formatHistoryTime('week', time, 900)).toBe('12/4 09:15');
    expect(formatHistoryTime('month', time, 900)).toBe('12/4 09:15');
    expect(formatHistoryTime('month', time, 86_400)).toBe('12/4');
  });
});

describe('量測項目', () => {
  it('電表七項、水表兩項，虛擬電表沒有電壓、電流與頻率', () => {
    expect(historyMeasures('electric', false)).toHaveLength(7);
    expect(historyMeasures('water', false).map(({ key }) => key)).toEqual([
      'flow',
      'volume',
    ]);
    expect(historyMeasures('electric', true).map(({ key }) => key)).toEqual([
      'power',
      'reactivePower',
      'powerFactor',
      'energy',
    ]);
  });
});

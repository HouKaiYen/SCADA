import { describe, expect, it } from 'vitest';
import type { Alarm } from '../api/alarm-source';
import { pointAlarms } from './point-alarms';

const alarm = (id: string, extra: Partial<Alarm> = {}): Alarm => ({
  id,
  title: id,
  location: '',
  subsystemId: 'fire',
  raisedAt: '2026-12-24T01:00:00Z',
  pointIds: ['p1'],
  ...extra,
});

describe('點位的警報狀態取自伺服器的警報事件', () => {
  it('群組事件的每個觸發點位都標示，確認針對同一事件', () => {
    const map = pointAlarms([alarm('g', { pointIds: ['p1', 'p2'] })]);
    expect(map.get('p1')).toEqual({ level: undefined, unacknowledged: ['g'] });
    expect(map.get('p2')).toEqual({ level: undefined, unacknowledged: ['g'] });
    expect(map.has('p3')).toBe(false);
  });

  it('同一點位有多則警報時取最高等級，並列出全部未確認的事件', () => {
    const map = pointAlarms([
      alarm('a', { level: '提示' }),
      alarm('b', { level: '重大' }),
      alarm('c', { level: '一般', acknowledgedAt: '2026-12-24T01:01:00Z' }),
    ]);
    expect(map.get('p1')).toEqual({
      level: '重大',
      unacknowledged: ['a', 'b'],
    });
  });

  it('已復歸的警報不再標示，即使尚未確認', () => {
    expect(
      pointAlarms([alarm('a', { recoveredAt: '2026-12-24T01:02:00Z' })]).size,
    ).toBe(0);
  });
});

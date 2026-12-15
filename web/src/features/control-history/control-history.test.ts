import { describe, expect, it } from 'vitest';
import type { Schedule } from '@/features/schedules/schedule-store';
import { nextScheduled, summarize, type ControlEntry } from './control-history';

const entry = (time: string, rest: Partial<ControlEntry>): ControlEntry => ({
  time: new Date(`2026-12-15T${time}`).toISOString(),
  source: 'manual',
  actor: '王小明',
  value: 1,
  result: '成功',
  ...rest,
});

describe('控制摘要', () => {
  it('最後一次變更為最新的一筆，被覆蓋的手動 60 秒內被連動改掉時提示', () => {
    const data = summarize([
      entry('09:00:00', {}),
      entry('09:00:20', {
        source: 'rule',
        actor: '火警停空調',
        value: 0,
        note: '成立時',
      }),
    ]);
    expect(data.last).toMatchObject({
      source: 'rule',
      actor: '火警停空調',
      value: 0,
    });
    expect(data.overriddenManual).toMatchObject({ actor: '王小明' });
    expect(data.recent[1].overriddenBy?.actor).toBe('火警停空調');
  });

  it('沒有紀錄時沒有最後變更', () => {
    expect(summarize([]).last).toBeUndefined();
  });

  it('最多列出最近 20 筆，由新到舊', () => {
    const many = Array.from({ length: 25 }, (_, index) =>
      entry(`10:${String(index).padStart(2, '0')}:00`, { value: index % 2 }),
    );
    const { recent } = summarize(many);
    expect(recent).toHaveLength(20);
    expect(recent[0].at).toBeGreaterThan(recent[19].at);
  });

  it('下次排程只看已發布、啟用且此對象有動作的時間列', () => {
    const schedule = (enabled: boolean): Schedule => ({
      id: 's',
      name: '辦公區空調',
      enabled,
      draft: {} as Schedule['draft'],
      published: {
        mode: 'weekly',
        days: [1, 2, 3, 4, 5],
        targets: [
          { pointId: 'ahu', arming: false },
          { pointId: 'set', arming: false },
        ],
        entries: [
          { time: '08:00', values: [1, 24] },
          { time: '18:00', values: [0, null] },
        ],
        holidays: [],
      },
    });
    const tuesday10 = new Date(2026, 11, 15, 10, 0);
    expect(
      nextScheduled([schedule(true)], 'set', false, tuesday10),
    ).toMatchObject({
      schedule: '辦公區空調',
      value: 24,
    });
    expect(
      nextScheduled([schedule(true)], 'set', false, tuesday10)?.run.at,
    ).toEqual(new Date(2026, 11, 16, 8, 0));
    expect(
      nextScheduled([schedule(false)], 'ahu', false, tuesday10),
    ).toBeUndefined();
  });
});

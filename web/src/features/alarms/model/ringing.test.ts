import { describe, expect, it } from 'vitest';
import { defaultReactions } from '../api/alarm-store';
import type { AlarmEvent } from './alarm-event';
import {
  alarmSound,
  applyAlarmEvent,
  catchUp,
  repeatingSound,
  waitingCount,
  withoutClosed,
} from './ringing';

const event = (
  id: string,
  level: AlarmEvent['level'],
  raisedAt: string,
  change: AlarmEvent['change'] = 'raised',
): AlarmEvent => ({
  id,
  change,
  level,
  text: id,
  subsystemId: 'hvac',
  pageName: null,
  equipmentName: null,
  raisedAt,
  href: null,
  acknowledgedBy: null,
  acknowledgedAt: null,
});

const apply = (...events: AlarmEvent[]) =>
  events.reduce<readonly AlarmEvent[]>(
    (ringing, next) => applyAlarmEvent(ringing, next, defaultReactions),
    [],
  );
const ids = (list: readonly AlarmEvent[]) => list.map(({ id }) => id);

describe('提醒中的警報', () => {
  it('等級高者優先，同等級時間新者優先', () => {
    expect(
      ids(
        apply(
          event('minor', '一般', '2026-12-24T09:30:00Z'),
          event('old', '重大', '2026-12-24T09:00:00Z'),
          event('new', '重大', '2026-12-24T09:10:00Z'),
        ),
      ),
    ).toEqual(['new', 'old', 'minor']);
  });

  it('不彈窗也不重複發聲的等級不列入', () => {
    expect(apply(event('hint', '提示', '2026-12-24T09:00:00Z'))).toEqual([]);
  });

  it('沒有分級的警報比照一般等級提醒', () => {
    expect(ids(apply(event('plain', null, '2026-12-24T09:00:00Z')))).toEqual([
      'plain',
    ]);
  });

  it('他人確認後停止提醒與重複聲音', () => {
    const ringing = apply(event('a', '重大', '2026-12-24T09:00:00Z'));
    expect(repeatingSound(ringing, defaultReactions)).toBe('repeat');
    const after = applyAlarmEvent(
      ringing,
      event('a', '重大', '2026-12-24T09:00:00Z', 'acknowledged'),
      defaultReactions,
    );
    expect(after).toEqual([]);
    expect(repeatingSound(after, defaultReactions)).toBe('none');
  });

  it('復歸但未確認仍繼續提醒', () => {
    expect(
      ids(
        apply(
          event('a', '重大', '2026-12-24T09:00:00Z'),
          event('a', '重大', '2026-12-24T09:00:00Z', 'recovered'),
        ),
      ),
    ).toEqual(['a']);
  });

  it('重新連線後移除斷線期間已確認的提醒，補上斷線期間發生的警報', () => {
    const ringing = apply(
      event('gone', '重大', '2026-12-24T09:00:00Z'),
      event('acked', '重大', '2026-12-24T09:01:00Z'),
      event('waiting', '重大', '2026-12-24T09:02:00Z'),
    );
    const listed = (id: string, raisedAt: string, acknowledgedAt?: string) => ({
      id,
      level: '重大' as const,
      title: id,
      location: '空調／3F',
      subsystemId: 'hvac',
      raisedAt,
      acknowledgedAt,
      pointIds: [],
    });
    const active = [
      listed('acked', '2026-12-24T09:01:00Z', '2026-12-24T09:03:00Z'),
      listed('waiting', '2026-12-24T09:02:00Z'),
      listed('missed', '2026-12-24T09:04:00Z'),
      listed('closed', '2026-12-24T09:04:30Z'),
    ];
    expect(
      ids(
        catchUp(ringing, active, {
          reactions: defaultReactions,
          handled: new Set(['closed']),
          known: new Set(['gone', 'acked', 'waiting']),
        }),
      ),
    ).toEqual(['missed', 'waiting']);
  });

  it('讀取清單途中才發生的警報不會被移除', () => {
    const ringing = apply(event('fresh', '重大', '2026-12-24T09:05:00Z'));
    expect(
      ids(
        catchUp(ringing, [], {
          reactions: defaultReactions,
          handled: new Set(),
          known: new Set(),
        }),
      ),
    ).toEqual(['fresh']);
  });
});

const counts = {
  through: null,
  levels: [{ level: '重大' as const, active: 2, unacknowledged: 2 }],
};

it('仍要提醒的則數扣掉已關閉的；補齊前算 0', () => {
  const closed = new Map([['a1', '重大' as const]]);
  expect(waitingCount(counts, undefined, () => true)).toBe(0);
  expect(waitingCount(counts, closed, () => true)).toBe(1);
  expect(waitingCount(counts, withoutClosed(closed, 'a1'), () => true)).toBe(2);
});

it('本機沒有內容的未確認重大警報仍持續發聲', () => {
  expect(alarmSound([], defaultReactions, counts, new Map())).toBe('repeat');
  expect(alarmSound([], defaultReactions, counts, undefined)).toBe('none');
});

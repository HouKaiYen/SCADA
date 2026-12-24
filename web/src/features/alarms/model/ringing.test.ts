import { describe, expect, it } from 'vitest';
import { defaultReactions } from '../api/alarm-store';
import type { AlarmEvent } from './alarm-event';
import { applyAlarmEvent, keepUnacknowledged, repeatingSound } from './ringing';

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

  it('重新連線後移除斷線期間已確認或不在即時清單的提醒', () => {
    const ringing = apply(
      event('gone', '重大', '2026-12-24T09:00:00Z'),
      event('acked', '重大', '2026-12-24T09:01:00Z'),
      event('waiting', '重大', '2026-12-24T09:02:00Z'),
    );
    expect(
      ids(
        keepUnacknowledged(ringing, [
          { id: 'acked', acknowledgedAt: '2026-12-24T09:03:00Z' },
          { id: 'waiting' },
        ]),
      ),
    ).toEqual(['waiting']);
  });
});

import { reactionLevel, type AlarmEvent } from './alarm-event';
import { byUrgency } from './urgency';
import type { AlarmReactions, AlarmSound } from '../api/alarm-store';

/**
 * 仍在提醒中的警報：要彈窗或重複發聲、且尚未被任何人確認的發生事件，依急迫順序排列。
 * 復歸不停止提醒，仍需有人確認。
 */
export function applyAlarmEvent(
  ringing: readonly AlarmEvent[],
  event: AlarmEvent,
  reactions: AlarmReactions,
): readonly AlarmEvent[] {
  if (event.change === 'recovered') return ringing;
  const others = ringing.filter(({ id }) => id !== event.id);
  if (event.change === 'acknowledged')
    return others.length === ringing.length ? ringing : others;
  const { popup, sound } = reactions[reactionLevel(event.level)];
  return popup || sound === 'repeat' ? byUrgency([...others, event]) : ringing;
}

/** 重新連線後依即時清單移除斷線期間已被確認（或已消失）的提醒。 */
export function keepUnacknowledged(
  ringing: readonly AlarmEvent[],
  active: readonly {
    readonly id: string;
    readonly acknowledgedAt?: string;
  }[],
): readonly AlarmEvent[] {
  const waiting = new Set(
    active.filter((item) => !item.acknowledgedAt).map(({ id }) => id),
  );
  const kept = ringing.filter(({ id }) => waiting.has(id));
  return kept.length === ringing.length ? ringing : kept;
}

/** 提醒中的警報要持續播放的聲音。 */
export const repeatingSound = (
  ringing: readonly AlarmEvent[],
  reactions: AlarmReactions,
): AlarmSound =>
  ringing.some(
    ({ level }) => reactions[reactionLevel(level)].sound === 'repeat',
  )
    ? 'repeat'
    : 'none';

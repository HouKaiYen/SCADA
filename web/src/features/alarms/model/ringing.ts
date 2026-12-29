import type { AlarmLevel } from '@/features/equipment';
import { unacknowledgedCount, type AlarmCounts } from './alarm-counts';
import { reactionLevel, type AlarmEvent } from './alarm-event';
import type { Alarm } from '../api/alarm-source';
import { byUrgency } from './urgency';
import type { AlarmReactions, AlarmSound } from '../api/alarm-store';

/**
 * 仍在提醒中的警報：要通知或重複發聲、且尚未被任何人確認的發生事件，依急迫順序排列。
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

const toEvent = (alarm: Alarm): AlarmEvent => ({
  id: alarm.id,
  change: 'raised',
  level: alarm.level ?? null,
  text: alarm.title,
  subsystemId: alarm.subsystemId,
  // 清單只提供合併後的位置文字
  pageName: alarm.location,
  equipmentName: null,
  raisedAt: alarm.raisedAt,
  href: alarm.href ?? null,
  rule: alarm.rule,
  acknowledgedBy: null,
  acknowledgedAt: null,
});

/**
 * 開啟頁面或重新連線後依即時清單補齊：加入錯過的未確認警報，移除期間已被確認（或已消失）的提醒。
 * `known` 是讀取清單前就在提醒的警報；讀取途中才發生的不在清單上，不可移除。
 */
export function catchUp(
  ringing: readonly AlarmEvent[],
  active: readonly Alarm[],
  {
    reactions,
    handled,
    known,
  }: {
    readonly reactions: AlarmReactions;
    /** 已關閉通知或已確認 */
    readonly handled: ReadonlySet<string>;
    readonly known: ReadonlySet<string>;
  },
): readonly AlarmEvent[] {
  const waiting = active.filter((item) => !item.acknowledgedAt);
  const waitingIds = new Set(waiting.map(({ id }) => id));
  const kept = ringing.filter(({ id }) => waitingIds.has(id) || !known.has(id));
  const present = new Set(kept.map(({ id }) => id));
  return waiting
    .filter(({ id }) => !present.has(id) && !handled.has(id))
    .reduce(
      (list, alarm) => applyAlarmEvent(list, toEvent(alarm), reactions),
      kept as readonly AlarmEvent[],
    );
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

/** 這個分頁已關閉通知但仍未確認的警報與其等級。 */
export type ClosedAlarms = ReadonlyMap<string, AlarmLevel>;

/**
 * 依即時清單找出已關閉通知、仍在等待確認的警報。
 * `acknowledged` 是讀取清單途中才收到確認的警報，清單上可能還是舊狀態。
 */
export const closedWaiting = (
  waiting: readonly Alarm[],
  handled: ReadonlySet<string>,
  acknowledged: ReadonlySet<string>,
): ClosedAlarms =>
  new Map(
    waiting
      .filter(({ id }) => handled.has(id) && !acknowledged.has(id))
      .map(({ id, level }) => [id, reactionLevel(level)]),
  );

export const withoutClosed = (closed: ClosedAlarms | undefined, id: string) =>
  closed && new Map([...closed].filter(([key]) => key !== id));

/** 指定等級中仍要提醒的則數，包含內容尚未讀取的；補齊前不知道哪些已關閉，先算 0。 */
export const waitingCount = (
  counts: AlarmCounts | undefined,
  closed: ClosedAlarms | undefined,
  included: (level: AlarmLevel) => boolean,
) =>
  counts && closed
    ? unacknowledgedCount(counts, included) -
      [...closed.values()].filter(included).length
    : 0;

/** 目前要持續播放的聲音；未確認的警報內容不在本機時，依伺服器的則數判斷。 */
export const alarmSound = (
  ringing: readonly AlarmEvent[],
  reactions: AlarmReactions,
  counts: AlarmCounts | undefined,
  closed: ClosedAlarms | undefined,
): AlarmSound =>
  waitingCount(counts, closed, (level) => reactions[level].sound === 'repeat') >
  0
    ? 'repeat'
    : repeatingSound(ringing, reactions);

import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import type { AlarmLevel } from '@/features/equipment';
import { useRealtime } from '@/shared/realtime';
import { alarmCountsQuery, refreshAlarms } from '../api/alarm-queries';
import { latestReactions } from '../api/alarm-reactions';
import { loadLiveAlarms } from '../api/alarm-source';
import type { AlarmReactions } from '../api/alarm-store';
import { reactionLevel, type AlarmEvent } from '../model/alarm-event';
import { alarmLevels } from '../model/alarm-rows';
import { playAlarmSound } from '../model/alarm-sound';
import { loadHandled, markHandled } from '../model/handled-alarms';
import {
  alarmSound,
  applyAlarmEvent,
  catchUp,
  closedWaiting,
  waitingCount,
  withoutClosed,
} from '../model/ringing';
import { useAlarmEvents } from './use-alarm-events';
import { useAlarmRefresh } from './use-alarm-refresh';
import {
  useAlarmReactions,
  useAlarmReactionsSync,
} from './use-alarm-reactions';

/** 需要通知或重複發聲的等級中，各等級最新的未確認警報。 */
async function waitingAlarms(settings: Promise<AlarmReactions>) {
  const reactions = await settings;
  const levels = alarmLevels.filter(
    (level) => reactions[level].popup || reactions[level].sound === 'repeat',
  );
  const found = await Promise.all(
    levels.map((level) =>
      loadLiveAlarms({ level, acknowledged: false, order: 'newest' }),
    ),
  );
  return [found.flat(), reactions] as const;
}

/**
 * 仍在提醒中的警報：收到事件、斷線恢復與他人全部確認後和伺服器同步，並播放警報聲。
 */
export function useRingingAlarms() {
  const client = useQueryClient();
  const connection = useRealtime();
  const [ringing, setRinging] = useState<readonly AlarmEvent[]>([]);
  const [flash, setFlash] = useState<AlarmLevel>();
  /** 這個分頁已關閉通知但仍未確認的警報，不再提醒；補齊前還不知道有哪些 */
  const [closed, setClosed] = useState<ReadonlyMap<string, AlarmLevel>>();
  const acknowledged = useRef(new Set<string>());
  const { data: counts } = useQuery(alarmCountsQuery());
  useAlarmReactionsSync();
  const reactions = useAlarmReactions();
  const latest = useRef(ringing);
  useEffect(() => {
    latest.current = ringing;
  });
  const refresh = useAlarmRefresh();

  const remind = (alarm: AlarmEvent, current: AlarmReactions) => {
    const level = reactionLevel(alarm.level);
    const { popup, sound } = current[level];
    // 閃爍中再發生警報時不重新開始，避免連續警報造成不停閃爍
    if (popup) setFlash((current) => current ?? level);
    if (sound === 'once') playAlarmSound('once');
  };

  useAlarmEvents((event) => {
    // 通知、閃爍與聲音直接用推送的內容，不等清單重讀
    refresh();
    setRinging((current) => applyAlarmEvent(current, event, reactions));
    if (event.change === 'acknowledged') {
      markHandled(event.id);
      acknowledged.current.add(event.id);
      setClosed((current) => withoutClosed(current, event.id));
    }
    if (event.change === 'raised') remind(event, reactions);
  });

  const synchronize = useRef(() => {});
  useEffect(() => {
    synchronize.current = () => {
      const known = new Set(latest.current.map(({ id }) => id));
      acknowledged.current.clear();
      waitingAlarms(latestReactions(client))
        .then(([waiting, current]) => {
          const handled = loadHandled();
          const next = catchUp(latest.current, waiting, {
            reactions: current,
            handled,
            known,
          });
          setClosed(closedWaiting(waiting, handled, acknowledged.current));
          const present = new Set(latest.current.map(({ id }) => id));
          setRinging(next);
          // 錯過的警報依最急迫的一則提醒一次
          const missed = next.find(({ id }) => !present.has(id));
          if (missed) remind(missed, current);
        })
        // 讀取失敗由 AlarmStateNotice 提示
        .catch(() => undefined);
    };
  });

  useEffect(() => {
    synchronize.current();
    if (!connection) return;
    const cleanups = [
      connection.on('AlarmsChanged', refresh),
      connection.on('AlarmsAcknowledged', () => {
        void refreshAlarms(client);
        synchronize.current();
      }),
      connection.onReconnected(() => {
        void refreshAlarms(client);
        synchronize.current();
      }),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection, refresh]);

  const sound = alarmSound(ringing, reactions, counts, closed);
  useEffect(() => playAlarmSound(sound), [sound]);

  const shown = ringing.filter(
    ({ level }) => reactions[reactionLevel(level)].popup,
  );
  const drop = ({ id }: AlarmEvent) => {
    markHandled(id);
    setRinging((current) => current.filter((item) => item.id !== id));
  };
  const close = (alarm: AlarmEvent) => {
    drop(alarm);
    setClosed((current) =>
      new Map(current).set(alarm.id, reactionLevel(alarm.level)),
    );
  };
  return {
    shown,
    /** 要通知的總則數，包含內容尚未讀取的 */
    total: Math.max(
      shown.length,
      waitingCount(counts, closed, (level) => reactions[level].popup),
    ),
    flash,
    endFlash: () => setFlash(undefined),
    drop,
    close,
  };
}

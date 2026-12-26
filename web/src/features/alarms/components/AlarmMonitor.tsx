import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import type { AlarmLevel } from '@/features/equipment';
import { useRealtime } from '@/shared/realtime';
import { alarmCountsQuery, refreshAlarms } from '../api/alarm-queries';
import { latestReactions } from '../api/alarm-reactions';
import { loadLiveAlarms } from '../api/alarm-source';
import type { AlarmReactions } from '../api/alarm-store';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { useAlarmEvents } from '../hooks/use-alarm-events';
import { useAlarmRefresh } from '../hooks/use-alarm-refresh';
import {
  useAlarmReactions,
  useAlarmReactionsSync,
} from '../hooks/use-alarm-reactions';
import { unacknowledgedCount } from '../model/alarm-counts';
import { reactionLevel, type AlarmEvent } from '../model/alarm-event';
import { alarmLevels } from '../model/alarm-rows';
import { playAlarmSound } from '../model/alarm-sound';
import { jumpHref } from '../model/auto-jump';
import { loadHandled, markHandled } from '../model/handled-alarms';
import { applyAlarmEvent, catchUp, repeatingSound } from '../model/ringing';
import { timeText } from './AlarmLine';
import { AlarmFlash, AlarmToast, AlarmToasts } from './AlarmToast';
import './alarms.css';

/** 同時最多顯示幾則通知，其餘以連結列出則數 */
const visibleToasts = 3;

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

const without = (
  closed: ReadonlyMap<string, AlarmLevel> | undefined,
  id: string,
) => closed && new Map([...closed].filter(([key]) => key !== id));

/**
 * 監控區常駐：收到警報事件時依等級閃爍畫面四周、在右下角通知並播放警報聲，並讓警報清單重新讀取。
 * 任何人確認後停止該警報的通知與聲音；開啟頁面、斷線恢復與他人全部確認後，向伺服器補齊未確認的警報。
 * 大量警報只收到最急迫的內容，其餘的則數與重複發聲依伺服器的未確認則數。
 */
export function AlarmMonitor() {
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
      setClosed((current) => without(current, event.id));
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
          setClosed(
            new Map(
              waiting
                .filter(
                  ({ id }) => handled.has(id) && !acknowledged.current.has(id),
                )
                .map(({ id, level }) => [id, reactionLevel(level)]),
            ),
          );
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

  /** 指定等級中仍要提醒的則數，包含內容尚未讀取的 */
  const waitingCount = (included: (level: AlarmLevel) => boolean) =>
    counts && closed
      ? unacknowledgedCount(counts, included) -
        [...closed.values()].filter(included).length
      : 0;
  const repeats = (level: AlarmLevel) => reactions[level].sound === 'repeat';
  const sound =
    waitingCount(repeats) > 0 ? 'repeat' : repeatingSound(ringing, reactions);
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
  const waiting =
    Math.max(
      shown.length,
      waitingCount((level) => reactions[level].popup),
    ) - visibleToasts;
  return (
    <>
      {flash && <AlarmFlash level={flash} onDone={() => setFlash(undefined)} />}
      {shown.length > 0 && (
        <AlarmToasts>
          {shown.slice(0, visibleToasts).map((alarm) => (
            <EventToast
              key={alarm.id}
              alarm={alarm}
              onClose={() => close(alarm)}
              onAcknowledged={() => drop(alarm)}
            />
          ))}
          {waiting > 0 && (
            <Link className="alarm-toasts__more" to="/monitoring/alarms">
              另有 {waiting} 則，查看即時警報
            </Link>
          )}
        </AlarmToasts>
      )}
    </>
  );
}

function EventToast({
  alarm,
  onClose,
  onAcknowledged,
}: {
  alarm: AlarmEvent;
  onClose: () => void;
  onAcknowledged: () => void;
}) {
  const { data: session } = useQuery(sessionQuery);
  const acknowledge = useAcknowledgeAlarm(onAcknowledged);
  const place = [alarm.pageName, alarm.equipmentName].filter(Boolean);
  return (
    <AlarmToast
      level={alarm.level}
      title={alarm.text}
      href={alarm.href ? jumpHref(alarm.href) : '/monitoring/alarms'}
      onClose={onClose}
      actions={
        session?.canControl && (
          <>
            <button
              type="button"
              className="primary"
              aria-label="確認警報"
              disabled={acknowledge.isPending}
              onClick={() => acknowledge.mutate(alarm.id)}
            >
              確認
            </button>
            {acknowledge.isError && (
              <span className="field-error" role="alert">
                確認失敗，請再試一次。
              </span>
            )}
          </>
        )
      }
    >
      <span>
        {[place.join('／'), timeText(alarm.raisedAt)]
          .filter(Boolean)
          .join(' · ')}
      </span>
      {session?.visitor && <span>確認警報需要登入</span>}
    </AlarmToast>
  );
}

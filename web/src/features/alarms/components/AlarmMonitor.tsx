import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import type { AlarmLevel } from '@/features/equipment';
import { useRealtime } from '@/shared/realtime';
import { activeAlarmsQuery, alarmsKey } from '../api/alarm-queries';
import { loadReactions } from '../api/alarm-store';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { useAlarmEvents } from '../hooks/use-alarm-events';
import { reactionLevel, type AlarmEvent } from '../model/alarm-event';
import { playAlarmSound } from '../model/alarm-sound';
import { jumpHref } from '../model/auto-jump';
import { loadHandled, markHandled } from '../model/handled-alarms';
import { applyAlarmEvent, catchUp, repeatingSound } from '../model/ringing';
import { AlarmFlash, AlarmToast, AlarmToasts } from './AlarmToast';
import './preview-alarms.css';

/** 同時最多顯示幾則通知，其餘以連結列出則數 */
const visibleToasts = 3;

/**
 * 監控區常駐：收到警報事件時依等級閃爍畫面四周、在右下角通知並播放警報聲，並讓警報清單重新讀取。
 * 任何人確認後停止該警報的通知與聲音；開啟頁面與斷線恢復後以即時警報清單補齊錯過的警報。
 */
export function AlarmMonitor() {
  const client = useQueryClient();
  const connection = useRealtime();
  const [ringing, setRinging] = useState<readonly AlarmEvent[]>([]);
  const [flash, setFlash] = useState<AlarmLevel>();
  const latest = useRef(ringing);
  useEffect(() => {
    latest.current = ringing;
  });
  const refresh = () => void client.invalidateQueries({ queryKey: alarmsKey });

  const remind = (alarm: AlarmEvent) => {
    const level = reactionLevel(alarm.level);
    const { popup, sound } = loadReactions()[level];
    // 閃爍中再發生警報時不重新開始，避免連續警報造成不停閃爍
    if (popup) setFlash((current) => current ?? level);
    if (sound === 'once') playAlarmSound('once');
  };

  useAlarmEvents((event) => {
    refresh();
    const reactions = loadReactions();
    setRinging((current) => applyAlarmEvent(current, event, reactions));
    if (event.change === 'acknowledged') markHandled(event.id);
    if (event.change === 'raised') remind(event);
  });

  const synchronize = useRef(() => {});
  useEffect(() => {
    synchronize.current = () => {
      const known = new Set(latest.current.map(({ id }) => id));
      client
        .fetchQuery({ ...activeAlarmsQuery, staleTime: 0 })
        .then((active) => {
          const next = catchUp(latest.current, active, {
            reactions: loadReactions(),
            handled: loadHandled(),
            known,
          });
          const present = new Set(latest.current.map(({ id }) => id));
          setRinging(next);
          // 錯過的警報依最急迫的一則提醒一次
          const missed = next.find(({ id }) => !present.has(id));
          if (missed) remind(missed);
        })
        // 讀取失敗由 AlarmStateNotice 提示
        .catch(() => undefined);
    };
  });

  useEffect(() => {
    synchronize.current();
    if (!connection) return;
    const cleanups = [
      connection.on(
        'AlarmsChanged',
        () => void client.invalidateQueries({ queryKey: alarmsKey }),
      ),
      connection.onReconnected(() => {
        void client.invalidateQueries({ queryKey: alarmsKey });
        synchronize.current();
      }),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection]);

  const sound = repeatingSound(ringing, loadReactions());
  useEffect(() => playAlarmSound(sound), [sound]);

  const shown = ringing.filter(
    ({ level }) => loadReactions()[reactionLevel(level)].popup,
  );
  const drop = (id: string) => {
    markHandled(id);
    setRinging((current) => current.filter((item) => item.id !== id));
  };
  const waiting = shown.length - visibleToasts;
  return (
    <>
      {flash && <AlarmFlash level={flash} onDone={() => setFlash(undefined)} />}
      {shown.length > 0 && (
        <AlarmToasts>
          {shown.slice(0, visibleToasts).map((alarm) => (
            <EventToast
              key={alarm.id}
              alarm={alarm}
              onDone={() => drop(alarm.id)}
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
  onDone,
}: {
  alarm: AlarmEvent;
  onDone: () => void;
}) {
  const { data: session } = useQuery(sessionQuery);
  const acknowledge = useAcknowledgeAlarm(onDone);
  const level = reactionLevel(alarm.level);
  const place = [alarm.pageName, alarm.equipmentName].filter(Boolean);
  return (
    <AlarmToast
      level={level}
      badge={alarm.level ?? '未分級'}
      title={alarm.text}
      href={alarm.href ? jumpHref(alarm.href) : '/monitoring/alarms'}
      onClose={onDone}
      actions={
        session?.canControl && (
          <>
            <button
              type="button"
              className="primary"
              disabled={acknowledge.isPending}
              onClick={() => acknowledge.mutate(alarm.id)}
            >
              確認警報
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
        {new Date(alarm.raisedAt).toLocaleString('zh-TW')}
        {place.length > 0 && ` · ${place.join('／')}`}
      </span>
      {alarm.rule && <span>由連動觸發：{alarm.rule}</span>}
    </AlarmToast>
  );
}

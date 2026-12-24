import { useEffect, useRef, useState } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { sessionQuery } from '@/features/auth';
import { useRealtime } from '@/shared/realtime';
import { activeAlarmsQuery, alarmsKey } from '../api/alarm-queries';
import { loadReactions } from '../api/alarm-store';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { useAlarmEvents } from '../hooks/use-alarm-events';
import { reactionLevel, type AlarmEvent } from '../model/alarm-event';
import { playAlarmSound } from '../model/alarm-sound';
import {
  applyAlarmEvent,
  keepUnacknowledged,
  repeatingSound,
} from '../model/ringing';
import './preview-alarms.css';

/**
 * 監控區常駐：收到警報事件時依等級彈窗、播放警報聲，並讓警報清單重新讀取。
 * 任何人確認後停止該警報的彈窗與聲音；斷線恢復後以即時警報清單收斂。
 */
export function AlarmMonitor() {
  const client = useQueryClient();
  const connection = useRealtime();
  const [ringing, setRinging] = useState<readonly AlarmEvent[]>([]);
  const refresh = () => void client.invalidateQueries({ queryKey: alarmsKey });

  useAlarmEvents((event) => {
    refresh();
    const reactions = loadReactions();
    setRinging((current) => applyAlarmEvent(current, event, reactions));
    if (
      event.change === 'raised' &&
      reactions[reactionLevel(event.level)].sound === 'once'
    )
      playAlarmSound('once');
  });

  useEffect(() => {
    if (!connection) return;
    const cleanups = [
      connection.on(
        'AlarmsChanged',
        () => void client.invalidateQueries({ queryKey: alarmsKey }),
      ),
      connection.onReconnected(() => {
        void client.invalidateQueries({ queryKey: alarmsKey });
        void client
          .fetchQuery({ ...activeAlarmsQuery, staleTime: 0 })
          .then((active) =>
            setRinging((current) => keepUnacknowledged(current, active)),
          )
          .catch(() => undefined);
      }),
    ];
    return () => cleanups.forEach((cleanup) => cleanup());
  }, [client, connection]);

  const sound = repeatingSound(ringing, loadReactions());
  useEffect(() => playAlarmSound(sound), [sound]);

  const shown = ringing.filter(
    ({ level }) => loadReactions()[reactionLevel(level)].popup,
  );
  const drop = (id: string) =>
    setRinging((current) => current.filter((item) => item.id !== id));
  return shown[0] ? (
    <AlarmPopup
      key={shown[0].id}
      alarm={shown[0]}
      waiting={shown.length - 1}
      onDone={() => drop(shown[0].id)}
    />
  ) : null;
}

function AlarmPopup({
  alarm,
  waiting,
  onDone,
}: {
  alarm: AlarmEvent;
  waiting: number;
  onDone: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const { data: session } = useQuery(sessionQuery);
  const acknowledge = useAcknowledgeAlarm(onDone);
  useEffect(() => {
    dialog.current?.showModal?.();
  }, []);
  const level = reactionLevel(alarm.level);
  const place = [alarm.pageName, alarm.equipmentName].filter(Boolean);
  return (
    <dialog
      ref={dialog}
      className="alarm-popup"
      data-level={level}
      aria-labelledby="alarm-event-title"
      onCancel={(event) => {
        event.preventDefault();
        onDone();
      }}
    >
      <p className="alarm-popup__level">
        <span className="alarm-badge" data-level={level}>
          {alarm.level ?? '未分級'}
        </span>
        警報發生{waiting > 0 && `（另有 ${waiting} 則）`}
      </p>
      <h3 id="alarm-event-title">{alarm.text}</h3>
      <p>
        {new Date(alarm.raisedAt).toLocaleString('zh-TW')}
        {place.length > 0 && ` · ${place.join('／')}`}
      </p>
      {alarm.rule && <p>由連動觸發：{alarm.rule}</p>}
      {acknowledge.isError && (
        <p className="field-error" role="alert">
          確認失敗，請再試一次。
        </p>
      )}
      <div className="actions">
        {session?.canControl && (
          <button
            type="button"
            className="primary"
            disabled={acknowledge.isPending}
            onClick={() => acknowledge.mutate(alarm.id)}
          >
            確認警報
          </button>
        )}
        <button type="button" onClick={onDone}>
          關閉
        </button>
      </div>
    </dialog>
  );
}

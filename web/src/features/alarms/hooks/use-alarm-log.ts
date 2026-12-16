import { useEffect, useState } from 'react';
import {
  acknowledgeAlarm,
  alarmChannelName,
  loadAlarmLog,
} from '../model/auto-jump';

/** 即時警報清單：依時間由新到舊；其他分頁送出警報或確認時更新。 */
export function useAlarmLog() {
  const [log, setLog] = useState(loadAlarmLog);
  useEffect(() => {
    const refresh = () => setLog(loadAlarmLog());
    const channel = new BroadcastChannel(alarmChannelName);
    channel.onmessage = refresh;
    window.addEventListener('storage', refresh);
    return () => {
      channel.close();
      window.removeEventListener('storage', refresh);
    };
  }, []);
  return [
    [...log].sort((a, b) => b.time.localeCompare(a.time)),
    (id: string) => {
      acknowledgeAlarm(id);
      setLog(loadAlarmLog());
    },
  ] as const;
}

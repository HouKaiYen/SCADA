import type { AlarmLevel } from '@/features/equipment';
import { alarmLevels } from './alarm-rows';
import type { AlarmReactions } from '../api/alarm-store';

/** 一則發生的警報：等級與目標畫面網址（沒有目標時不切換） */
export type AlarmEvent = {
  readonly level: AlarmLevel;
  readonly href?: string;
  readonly title?: string;
  /** 發生位置，例如設備名稱 */
  readonly location?: string;
  /** 由連動規則產生時的規則名稱 */
  readonly rule?: string;
};

/** 使用者開啟自動跳頁、目前在監控總覽，且該等級由工程人員勾選自動切到圖控時才跳。 */
export function shouldJump(
  alarm: AlarmEvent,
  viewer: { readonly enabled: boolean; readonly onOverview: boolean },
  reactions: AlarmReactions,
): boolean {
  return (
    viewer.enabled &&
    viewer.onOverview &&
    !!alarm.href &&
    reactions[alarm.level].jump
  );
}

/** 標示由警報自動切換，目標畫面據此顯示返回監控總覽。 */
export const jumpHref = (href: string) =>
  `${href}${href.includes('?') ? '&' : '?'}from=alarm`;

/** 已發生的警報：時間與是否已確認 */
export type LoggedAlarm = AlarmEvent & {
  readonly id: string;
  /** ISO 時間 */
  readonly time: string;
  readonly acknowledged: boolean;
  /** ISO 時間 */
  readonly acknowledgedAt?: string;
};

/** 等級較高者優先；同等級時間較新者優先。 */
const outranks = (alarm: LoggedAlarm, other: LoggedAlarm) =>
  alarmLevels.indexOf(alarm.level) !== alarmLevels.indexOf(other.level)
    ? alarmLevels.indexOf(alarm.level) < alarmLevels.indexOf(other.level)
    : alarm.time > other.time;

/** 打開開關時要跳去的警報：等級可自動切換、尚未確認者中，等級最高、同等級時間最新的一則。 */
export function latestToJump(
  log: readonly LoggedAlarm[],
  reactions: AlarmReactions,
): LoggedAlarm | undefined {
  return log
    .filter(
      (alarm) =>
        !alarm.acknowledged && !!alarm.href && reactions[alarm.level].jump,
    )
    .reduce<LoggedAlarm | undefined>(
      (best, alarm) => (!best || outranks(alarm, best) ? alarm : best),
      undefined,
    );
}

/**
 * 預覽用的警報來源：其他分頁（例如「警報」的試播）送出的模擬警報，並保留最近的紀錄。
 * 正式版改由即時警報推送與即時警報清單。
 */
/** 同一台電腦各分頁之間廣播警報與確認 */
export const alarmChannelName = 'scada-preview-alarm-events';
const logKey = 'scada-preview-alarm-log';

/** 今天某個時刻的 ISO 時間 */
const today = (hours: number, minutes: number) => {
  const time = new Date();
  time.setHours(hours, minutes, 0, 0);
  return time.toISOString();
};

/** 尚未有紀錄時的示範警報；只有重大預設會自動跳頁 */
function demoAlarms(): LoggedAlarm[] {
  // 沿用舊版示範的確認狀態
  const confirmed = localStorage.getItem('scada-preview-acknowledged');
  return [
    {
      id: 'demo-rule-night',
      level: '提示',
      title: '3F 下班時段偵測到人員',
      location: '3F 保全區',
      rule: '下班有人開走廊燈',
      href: '/monitoring/subsystems/safety?page=3F',
      time: today(7, 40),
      acknowledged: false,
    },
    {
      id: 'demo-lighting',
      level: '一般',
      title: '公共照明通訊中斷',
      location: '公共照明 L-01',
      href: '/monitoring/subsystems/lighting?page=3F',
      time: today(9, 28),
      acknowledged: false,
    },
    {
      id: 'demo-intercom',
      level: '重大',
      title: '梯廳對講機求救',
      location: '梯廳對講機 IC-01',
      href: '/monitoring/subsystems/intercom?page=3F',
      time: today(9, 35),
      acknowledged: false,
    },
    {
      id: 'demo-ahu',
      level: '一般',
      title: '空調箱送風溫度偏高',
      location: '空調箱 AHU-01',
      href: '/monitoring/subsystems/hvac?page=3F',
      time: today(9, 42),
      acknowledged: !!confirmed,
      acknowledgedAt: confirmed ?? undefined,
    },
  ];
}

export function loadAlarmLog(): LoggedAlarm[] {
  try {
    const stored = localStorage.getItem(logKey);
    if (stored === null) return demoAlarms();
    const value: unknown = JSON.parse(stored);
    return Array.isArray(value) ? (value as LoggedAlarm[]) : [];
  } catch {
    return [];
  }
}

const saveAlarmLog = (log: readonly LoggedAlarm[]) =>
  localStorage.setItem(logKey, JSON.stringify(log.slice(-50)));

/** 送出一則警報並記錄；回傳紀錄 id，確認時使用。 */
export function emitAlarm(alarm: AlarmEvent): string {
  const logged: LoggedAlarm = {
    ...alarm,
    id: crypto.randomUUID(),
    time: new Date().toISOString(),
    acknowledged: false,
  };
  saveAlarmLog([...loadAlarmLog(), logged]);
  const channel = new BroadcastChannel(alarmChannelName);
  channel.postMessage(logged);
  channel.close();
  return logged.id;
}

export function acknowledgeAlarm(id: string) {
  saveAlarmLog(
    loadAlarmLog().map((alarm) =>
      alarm.id === id
        ? {
            ...alarm,
            acknowledged: true,
            acknowledgedAt: new Date().toISOString(),
          }
        : alarm,
    ),
  );
}

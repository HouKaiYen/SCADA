import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import type { Alarm } from '../api/alarm-source';
import { jumpHref } from '../model/auto-jump';
import './alarm-step.css';
import './alarms.css';

/** 今日的警報顯示「今日 09:42」，其他日期加上日期 */
export function timeText(iso: string) {
  const time = new Date(iso);
  const clock = time.toLocaleTimeString('zh-TW', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  return time.toDateString() === new Date().toDateString()
    ? `今日 ${clock}`
    : `${time.toLocaleDateString('zh-TW')} ${clock}`;
}

export const dateText = (iso: string) => new Date(iso).toLocaleString('zh-TW');

export const confirmedText = ({ acknowledgedAt, acknowledgedBy }: Alarm) =>
  acknowledgedAt
    ? ['已確認', acknowledgedBy, dateText(acknowledgedAt)]
        .filter(Boolean)
        .join(' · ')
    : '尚未確認';

/** 狀態欄：是否確認，已復歸時一併標示。 */
function AlarmStatus({ alarm }: { alarm: Alarm }) {
  const state = !alarm.acknowledgedAt
    ? '異常'
    : alarm.recoveredAt
      ? '正常'
      : '已確認';
  return (
    <span
      className="status"
      data-state={state}
      title={
        [
          alarm.acknowledgedAt && confirmedText(alarm),
          alarm.recoveredAt && `復歸 · ${dateText(alarm.recoveredAt)}`,
        ]
          .filter(Boolean)
          .join('\n') || undefined
      }
    >
      {alarm.recoveredAt && '已復歸・'}
      {alarm.acknowledgedAt ? '已確認' : '尚未確認'}
    </span>
  );
}

/** 一則警報一行：時間、等級、名稱與位置、狀態，以及確認與跳到圖控。 */
export function AlarmLine({
  item,
  onAcknowledge,
}: {
  item: Alarm;
  /** 提供時可在這一行確認警報 */
  onAcknowledge?: () => void;
}) {
  const { data: session } = useQuery(sessionQuery);
  const jumpable = !!item.href && canViewSubsystem(session, item.subsystemId);
  return (
    <li className="alarm-line">
      <time className="alarm-line__time" dateTime={item.raisedAt}>
        {timeText(item.raisedAt)}
      </time>
      <span className="alarm-badge" data-level={item.level}>
        {item.level ?? '未分級'}
      </span>
      <span
        className="alarm-line__title"
        title={item.location ? `${item.title}｜${item.location}` : item.title}
      >
        <strong>{item.title}</strong>
        {item.location && <small>{item.location}</small>}
        {item.rule && (
          <small className="alarm-line__rule">由連動觸發：{item.rule}</small>
        )}
      </span>
      <AlarmStatus alarm={item} />
      <span className="alarm-line__actions">
        {onAcknowledge && !item.acknowledgedAt && (
          <button
            type="button"
            className="alarm-line__button"
            onClick={onAcknowledge}
          >
            確認
          </button>
        )}
        {jumpable && item.href && (
          <Link
            className="alarm-line__button alarm-line__jump"
            to={jumpHref(item.href)}
          >
            跳到圖控
          </Link>
        )}
      </span>
    </li>
  );
}

/** 清單尚未讀到時的提示；有資料時回傳 null。 */
export function Pending({ failed }: { failed: boolean }) {
  return failed ? (
    <p className="field-error" role="alert">
      無法讀取警報。
    </p>
  ) : (
    <p>讀取中…</p>
  );
}

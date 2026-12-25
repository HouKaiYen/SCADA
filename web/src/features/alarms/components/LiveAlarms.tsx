import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { activeAlarmsQuery, alarmHistoryQuery } from '../api/alarm-queries';
import type { Alarm } from '../api/alarm-source';
import { useAcknowledgeAlarm } from '../hooks/use-acknowledge-alarm';
import { jumpHref } from '../model/auto-jump';
import './alarm-step.css';
import './preview-alarms.css';

/** 今日的警報顯示「今日 09:42」，其他日期加上日期 */
function timeText(iso: string) {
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

const dateText = (iso: string) => new Date(iso).toLocaleString('zh-TW');

const confirmedText = ({ acknowledgedAt, acknowledgedBy }: Alarm) =>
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
function AlarmLine({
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
function Pending({ failed }: { failed: boolean }) {
  return failed ? (
    <p className="field-error" role="alert">
      無法讀取警報。
    </p>
  ) : (
    <p>讀取中…</p>
  );
}

export function AlarmHistory() {
  const { data: alarms, isError } = useQuery(alarmHistoryQuery);
  return (
    <section className="panel">
      <div className="alarm-section-heading">
        <h2>警報歷史</h2>
        <Link to="/monitoring/alarms/event">查看最新事件</Link>
      </div>
      {!alarms ? (
        <Pending failed={isError} />
      ) : alarms.length === 0 ? (
        <p>目前沒有警報紀錄。</p>
      ) : (
        <ul className="alarm-lines" aria-label="最近 100 筆警報紀錄">
          {alarms.map((item) => (
            <AlarmLine key={item.id} item={item} />
          ))}
        </ul>
      )}
    </section>
  );
}

/** 監控總覽與即時警報：伺服器上仍在觸發或未確認的警報。 */
export function LiveAlarms({ view }: { view: 'summary' | 'live' | 'event' }) {
  const { data: session } = useQuery(sessionQuery);
  const { data: alarms, isError } = useQuery(
    view === 'event' ? alarmHistoryQuery : activeAlarmsQuery,
  );
  const acknowledge = useAcknowledgeAlarm();
  const onAcknowledge = (id: string) =>
    session?.canControl ? () => acknowledge.mutate(id) : undefined;
  const failure = acknowledge.isError && (
    <p className="field-error" role="alert">
      確認失敗，請再試一次。
    </p>
  );

  if (view === 'event') {
    if (!alarms)
      return (
        <section className="panel">
          <Pending failed={isError} />
        </section>
      );
    const latest = alarms[0];
    if (!latest) return <p className="panel">目前沒有警報。</p>;
    const confirm = onAcknowledge(latest.id);
    return (
      <section className="panel">
        <h2>警報事件詳情</h2>
        <p>
          <span className="alarm-badge" data-level={latest.level}>
            {latest.level ?? '未分級'}
          </span>
        </p>
        <strong>{latest.title}</strong>
        <p>
          {timeText(latest.raisedAt)} · {latest.location}
        </p>
        {latest.rule && <p>由連動觸發：{latest.rule}</p>}
        {latest.recoveredAt && <p>已復歸 · {dateText(latest.recoveredAt)}</p>}
        <p>{confirmedText(latest)}</p>
        {failure}
        <div className="actions">
          {latest.href && canViewSubsystem(session, latest.subsystemId) && (
            <Link to={jumpHref(latest.href)}>開啟對應圖控</Link>
          )}
          {!latest.acknowledgedAt && confirm && (
            <button className="primary" onClick={confirm}>
              確認警報
            </button>
          )}
        </div>
      </section>
    );
  }

  const summary = view === 'summary';
  return (
    <section className={summary ? 'panel wide' : 'panel'}>
      {summary ? (
        <div className="alarm-section-heading">
          <h2>即時警報</h2>
          <Link to="/monitoring/alarms">
            查看即時警報{alarms && alarms.length > 5 && `（${alarms.length}）`}
          </Link>
        </div>
      ) : (
        <h2>即時警報</h2>
      )}
      {failure}
      {!alarms ? (
        <Pending failed={isError} />
      ) : (
        alarms.length === 0 && <p>目前沒有警報。</p>
      )}
      <ul className="alarm-lines">
        {(summary ? alarms?.slice(0, 5) : alarms)?.map((item) => (
          <AlarmLine
            key={item.id}
            item={item}
            onAcknowledge={summary ? undefined : onAcknowledge(item.id)}
          />
        ))}
      </ul>
    </section>
  );
}

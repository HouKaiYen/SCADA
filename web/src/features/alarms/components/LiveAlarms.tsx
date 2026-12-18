import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router';
import { canViewSubsystem, sessionQuery } from '@/features/auth';
import { jumpHref, type LoggedAlarm } from '../model/auto-jump';
import { useAlarmLog } from '../hooks/use-alarm-log';
import './alarm-step.css';
import './preview-alarms.css';

const alarm = {
  title: '空調箱送風溫度偏高',
  location: '空調箱 AHU-01',
  time: '今日 09:42',
};

const liveAlarms = [
  alarm,
  { title: '梯廳對講機求救', location: '梯廳對講機 IC-01', time: '今日 09:35' },
  { title: '公共照明通訊中斷', location: '公共照明 L-01', time: '今日 09:28' },
];

const historyEvents = [
  ...liveAlarms.map(({ time, title }) => ({ time, title, recovered: false })),
  { time: '今日 08:16', title: '照明控制器通訊暫停', recovered: true },
  { time: '今日 08:12', title: '照明控制器通訊暫停', recovered: false },
  { time: '今日 07:58', title: '主配電盤電壓偏低', recovered: true },
  { time: '今日 07:51', title: '主配電盤電壓偏低', recovered: false },
  { time: '昨日 18:42', title: '空調箱濾網壓差偏高', recovered: true },
  { time: '昨日 18:29', title: '空調箱濾網壓差偏高', recovered: false },
  { time: '昨日 17:53', title: '梯廳對講機通訊逾時', recovered: true },
];

export function AlarmHistory() {
  return (
    <section className="panel">
      <div className="alarm-section-heading">
        <h2>警報歷史</h2>
        <Link to="/monitoring/alarms/event">查看最新事件</Link>
      </div>
      <ol className="alarm-history" aria-label="最近 10 筆警報紀錄">
        {historyEvents.map(({ time, title, recovered }) => (
          <li key={time}>
            <div>
              <strong>{title}</strong>
              <small>{time}</small>
            </div>
            <span className="status" data-state={recovered ? '正常' : '異常'}>
              {recovered ? '復歸' : '觸發'}
            </span>
          </li>
        ))}
      </ol>
    </section>
  );
}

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

const confirmedText = ({ acknowledgedAt }: LoggedAlarm) =>
  acknowledgedAt
    ? `已確認 · ${new Date(acknowledgedAt).toLocaleString('zh-TW')}`
    : '已確認';

/** 警報連結的子系統若無查看授權，就不顯示跳轉；不屬於子系統的連結不受限。 */
function canJump(
  session: Parameters<typeof canViewSubsystem>[0],
  href: string,
) {
  const id = /^\/monitoring\/subsystems\/([^/?]+)/.exec(href)?.[1];
  return id === undefined || canViewSubsystem(session, id);
}

/** 一則警報一行：時間、等級、名稱與位置、確認狀態，以及確認與跳到圖控。 */
function AlarmLine({
  item,
  onAcknowledge,
}: {
  item: LoggedAlarm;
  /** 提供時可在這一行確認警報 */
  onAcknowledge?: () => void;
}) {
  const { data: session } = useQuery(sessionQuery);
  const jumpable = !!item.href && canJump(session, item.href);
  return (
    <li className="alarm-line">
      <time className="alarm-line__time" dateTime={item.time}>
        {timeText(item.time)}
      </time>
      <span className="alarm-badge" data-level={item.level}>
        {item.level}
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
      <span
        className="status"
        data-state={item.acknowledged ? '已確認' : '異常'}
        title={item.acknowledged ? confirmedText(item) : undefined}
      >
        {item.acknowledged ? '已確認' : '尚未確認'}
      </span>
      <span className="alarm-line__actions">
        {onAcknowledge && !item.acknowledged && (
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

/** 監控總覽與即時警報：與自動跳頁使用同一份警報紀錄（預覽為示範與試播送出的模擬警報）。 */
export function LiveAlarms({ view }: { view: 'summary' | 'live' | 'event' }) {
  const [alarms, acknowledge] = useAlarmLog();
  const [latest] = alarms;
  const { data: session } = useQuery(sessionQuery);

  if (view === 'summary') {
    return (
      <section className="panel wide">
        <div className="alarm-section-heading">
          <h2>即時警報</h2>
          <Link to="/monitoring/alarms">查看即時警報</Link>
        </div>
        <ul className="alarm-lines">
          {alarms.slice(0, 5).map((item) => (
            <AlarmLine key={item.id} item={item} />
          ))}
        </ul>
      </section>
    );
  }

  if (view === 'event') {
    if (!latest) return <p className="panel">目前沒有警報。</p>;
    return (
      <section className="panel">
        <h2>警報事件詳情</h2>
        <p>
          <span className="alarm-badge" data-level={latest.level}>
            {latest.level}
          </span>
        </p>
        <strong>{latest.title}</strong>
        <p>
          {timeText(latest.time)} · {latest.location}
        </p>
        {latest.rule && <p>由連動觸發：{latest.rule}</p>}
        <p>{latest.acknowledged ? confirmedText(latest) : '尚未確認'}</p>
        <div className="actions">
          {latest.href && canJump(session, latest.href) && (
            <Link to={jumpHref(latest.href)}>開啟對應圖控</Link>
          )}
          {!latest.acknowledged && (
            <button className="primary" onClick={() => acknowledge(latest.id)}>
              確認警報
            </button>
          )}
        </div>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>即時警報</h2>
      {alarms.length === 0 && <p>目前沒有警報。</p>}
      <ul className="alarm-lines">
        {alarms.map((item) => (
          <AlarmLine
            key={item.id}
            item={item}
            onAcknowledge={() => acknowledge(item.id)}
          />
        ))}
      </ul>
    </section>
  );
}

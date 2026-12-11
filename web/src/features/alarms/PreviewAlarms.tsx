import { useAlarmLog, type LoggedAlarm } from './auto-jump';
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

export function PreviewAlarmHistory() {
  return (
    <section className="panel">
      <div className="alarm-section-heading">
        <h2>警報歷史</h2>
        <a href="/monitoring/alarms/event">查看最新事件</a>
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

/** 監控總覽與即時警報：與自動跳頁使用同一份警報紀錄（預覽為示範與試播送出的模擬警報）。 */
export function PreviewAlarms({
  view,
}: {
  view: 'summary' | 'live' | 'event';
}) {
  const [alarms, acknowledge] = useAlarmLog();
  const [latest] = alarms;

  if (view === 'summary') {
    return (
      <section className="panel wide">
        <div className="alarm-section-heading">
          <h2>即時警報</h2>
          <a href="/monitoring/alarms">查看即時警報</a>
        </div>
        <ul className="alarm-cards">
          {alarms.slice(0, 5).map((item) => (
            <li className="alarm-card" key={item.id}>
              <small className="alarm-card-time">{timeText(item.time)}</small>
              <div>
                <strong>
                  <span className="alarm-badge" data-level={item.level}>
                    {item.level}
                  </span>{' '}
                  {item.title}
                </strong>
                <small>{item.location}</small>
              </div>
              <span
                className="status"
                data-state={item.acknowledged ? '已確認' : '異常'}
              >
                {item.acknowledged ? '已確認' : '尚未恢復'}
              </span>
              <small>
                {item.acknowledged ? confirmedText(item) : '尚未確認'}
              </small>
            </li>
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
        <p>{latest.acknowledged ? confirmedText(latest) : '尚未確認'}</p>
        <div className="actions">
          {latest.href && <a href={latest.href}>開啟對應圖控</a>}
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
      <ul className="alarm-cards">
        {alarms.map((item) => (
          <li className="alarm-card" key={item.id}>
            <small className="alarm-card-time">{timeText(item.time)}</small>
            <div>
              <strong>
                <span className="alarm-badge" data-level={item.level}>
                  {item.level}
                </span>{' '}
                {item.title}
              </strong>
              <small>{item.location}</small>
            </div>
            <span className="actions">
              {item.href && <a href={item.href}>開啟對應圖控</a>}
              {item.acknowledged ? (
                <small>{confirmedText(item)}</small>
              ) : (
                <button
                  className="primary"
                  onClick={() => acknowledge(item.id)}
                >
                  確認警報
                </button>
              )}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}

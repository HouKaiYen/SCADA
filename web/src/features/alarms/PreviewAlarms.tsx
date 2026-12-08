import { useState } from 'react';
import './preview-alarms.css';

const alarm = {
  title: '空調箱送風溫度偏高',
  location: '空調箱 AHU-01',
  time: '今日 09:42',
};
const confirmKey = 'scada-preview-acknowledged';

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

export function PreviewAlarms({
  view,
}: {
  view: 'summary' | 'live' | 'event';
}) {
  const [confirmed, setConfirmed] = useState(() =>
    localStorage.getItem(confirmKey),
  );
  const confirmationTime = confirmed
    ? new Date(confirmed).toLocaleString('zh-TW')
    : null;

  if (view === 'summary') {
    return (
      <section className="panel wide">
        <div className="alarm-section-heading">
          <h2>即時警報</h2>
          <a href="/monitoring/alarms">查看即時警報</a>
        </div>
        <ul className="alarm-cards">
          {liveAlarms.map((item) => {
            const acknowledgedAt = item === alarm ? confirmed : null;
            return (
              <li className="alarm-card" key={item.title}>
                <small className="alarm-card-time">{item.time}</small>
                <div>
                  <strong>{item.title}</strong>
                  <small>{item.location}</small>
                </div>
                <span
                  className="status"
                  data-state={acknowledgedAt ? '已確認' : '異常'}
                >
                  {acknowledgedAt ? '已確認' : '尚未恢復'}
                </span>
                <small>
                  {acknowledgedAt ? (
                    <time dateTime={acknowledgedAt}>{confirmationTime}</time>
                  ) : (
                    '尚未確認'
                  )}
                </small>
              </li>
            );
          })}
        </ul>
      </section>
    );
  }

  return (
    <section className="panel">
      <h2>{view === 'event' ? '警報事件詳情' : '即時警報'}</h2>
      <p>
        <span className="status" data-state="異常">
          尚未恢復
        </span>
      </p>
      <strong>{alarm.title}</strong>
      <p>
        {alarm.time} · {alarm.location}
      </p>
      <p>
        {confirmationTime ? `demo 已確認 · ${confirmationTime}` : '尚未確認'}
      </p>
      <div className="actions">
        {view !== 'event' && <a href="/monitoring/alarms/event">查看事件</a>}
        {view === 'event' && (
          <a href="/monitoring/subsystems/hvac">開啟對應圖控</a>
        )}
        {!confirmed && (
          <button
            className="primary"
            onClick={() => {
              const timestamp = new Date().toISOString();
              localStorage.setItem(confirmKey, timestamp);
              setConfirmed(timestamp);
            }}
          >
            確認警報
          </button>
        )}
      </div>
    </section>
  );
}

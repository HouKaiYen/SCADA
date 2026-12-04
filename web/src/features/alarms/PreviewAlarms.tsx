import { useState } from 'react';
import './preview-alarms.css';

const alarm = {
  title: '空調箱送風溫度偏高',
  location: '空調箱 AHU-01',
  time: '今日 09:42',
};
const confirmKey = 'scada-preview-acknowledged';

export function PreviewAlarms({
  view,
}: {
  view: 'summary' | 'live' | 'history' | 'event';
}) {
  const [confirmed, setConfirmed] = useState(() =>
    localStorage.getItem(confirmKey),
  );
  const history = view === 'history';

  return (
    <section className="panel">
      <h2>
        {history ? '警報歷史' : view === 'event' ? '警報事件詳情' : '即時警報'}
      </h2>
      {history && (
        <p className="history-item">今日 08:16 · 照明控制器通訊暫停 · 已恢復</p>
      )}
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
        {confirmed
          ? `demo 已確認 · ${new Date(confirmed).toLocaleString('zh-TW')}`
          : '尚未確認'}
      </p>
      <div className="actions">
        {view === 'summary' && <a href="/monitoring/alarms">查看即時警報</a>}
        {view !== 'event' && view !== 'summary' && (
          <a href="/monitoring/alarms/event">查看事件</a>
        )}
        {view === 'event' && (
          <a href="/monitoring/subsystems/hvac">開啟對應圖控</a>
        )}
        {(view === 'live' || view === 'event') && !confirmed && (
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

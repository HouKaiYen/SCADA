import { Link } from 'react-router';
import { useState } from 'react';

export function PreviewSchedules({
  detail,
  editing = false,
}: {
  detail: boolean;
  editing?: boolean;
}) {
  const key = 'scada-preview-lighting-time';
  const [time, setTime] = useState(() => localStorage.getItem(key) ?? '18:00');
  const [saved, setSaved] = useState(false);
  return (
    <section className="panel">
      <h2>{detail ? '公共區照明排程' : '排程設定'}</h2>
      <p>平日 {time} · 公共區照明 · 已啟用</p>
      {detail ? (
        <dl>
          <dt>執行動作</dt>
          <dd>開啟公共區照明</dd>
          <dt>執行週期</dt>
          <dd>週一至週五</dd>
        </dl>
      ) : (
        <Link to="/monitoring/schedules/lighting">查看排程詳情</Link>
      )}
      {editing && (
        <form
          onSubmit={(event) => {
            event.preventDefault();
            const value = new FormData(event.currentTarget).get('time');
            if (typeof value !== 'string' || !value) return;
            localStorage.setItem(key, value);
            setTime(value);
            setSaved(true);
          }}
        >
          <label htmlFor="schedule-time">執行時間</label>
          <input
            id="schedule-time"
            name="time"
            type="time"
            defaultValue={time}
            required
            onChange={() => setSaved(false)}
          />
          <button className="primary">儲存示範排程</button>
          <output aria-live="polite">{saved ? '已儲存示範排程。' : ''}</output>
        </form>
      )}
    </section>
  );
}

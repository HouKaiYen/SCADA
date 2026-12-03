import { useEffect, useState } from 'react';
import { request } from './alarm-api';

type Summary = { id: string; createdAt: string; stageCount: number };
type Event = {
  at: string;
  kilowatts: number;
  stage: number;
  direction: 'shed' | 'restore';
  devices: string[];
};
type Replay = {
  stages: { shedAbove: number; restoreAtOrBelow: number }[];
  readings: { at: string; kilowatts: number | null }[];
  events: Event[];
};
const path = '/api/energy/demand/simulation/runs';
const date = (value: string) => new Date(value).toLocaleString('zh-TW');

export function DemandHistory() {
  const [runs, setRuns] = useState<Summary[]>();
  const [id, setId] = useState('');
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<Summary[]>(path, { signal: controller.signal })
      .then((items) => {
        setRuns(items);
        setId(items[0]?.id ?? '');
      })
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, []);
  return (
    <div>
      <header className="top">
        <h1>需量卸載紀錄</h1>
        <a href="/">警報中心</a>
      </header>
      <main className="workspace">
        {error ? (
          <p role="alert">無法載入模擬批次，請重新整理。</p>
        ) : !runs ? (
          <p role="status">正在載入批次…</p>
        ) : runs.length === 0 ? (
          <p>目前沒有已儲存的模擬批次。</p>
        ) : (
          <section className="panel">
            <label>
              模擬批次{' '}
              <select
                value={id}
                onChange={(event) => setId(event.target.value)}
              >
                {runs.map((run) => (
                  <option key={run.id} value={run.id}>
                    {date(run.createdAt)} · {run.stageCount} 階段
                  </option>
                ))}
              </select>
            </label>
            <DemandBatch key={id} id={id} />
          </section>
        )}
      </main>
    </div>
  );
}

function DemandBatch({ id }: { id: string }) {
  const [replay, setReplay] = useState<Replay>();
  const [error, setError] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void request<{ replay: Replay }>(path + '/' + encodeURIComponent(id), {
      signal: controller.signal,
    })
      .then((result) => setReplay(result.replay))
      .catch(() => {
        if (!controller.signal.aborted) setError(true);
      });
    return () => controller.abort();
  }, [id]);
  if (error) return <p role="alert">無法載入此批次，請重新整理。</p>;
  if (!replay) return <p role="status">正在載入需量紀錄…</p>;
  return <DemandChart replay={replay} />;
}

export function DemandChart({ replay }: { replay: Replay }) {
  const [selected, select] = useState<Event>();
  const first = replay.readings[0].at;
  const last = replay.readings[replay.readings.length - 1].at;
  const start = Date.parse(first);
  const duration = Date.parse(last) - start;
  const maximum = Math.max(
    1,
    ...replay.stages.map((stage) => stage.shedAbove),
    ...replay.readings.map((r) => r.kilowatts ?? 0),
  );
  const x = (at: string) =>
    duration ? 40 + ((Date.parse(at) - start) / duration) * 520 : 300;
  const y = (value: number) => 232 - (value / maximum) * 212;
  const line = replay.readings
    .map((reading, index) => {
      if (reading.kilowatts === null) return '';
      const command = replay.readings[index - 1]?.kilowatts == null ? 'M' : 'L';
      return command + x(reading.at) + ' ' + y(reading.kilowatts);
    })
    .join(' ');
  return (
    <>
      <h2>需量與階段事件</h2>
      <svg
        viewBox="0 0 600 255"
        width="100%"
        role="group"
        aria-label="需量折線圖，橫軸為時間，縱軸為 kW"
      >
        <path d="M40 20 V232 H560" fill="none" stroke="currentColor" />
        <text x="0" y="20" fill="currentColor">
          kW
        </text>
        <text x="0" y="232" fill="currentColor">
          0
        </text>
        {replay.stages.map((stage, index) => (
          <g key={index}>
            <line
              x1="40"
              x2="560"
              y1={y(stage.shedAbove)}
              y2={y(stage.shedAbove)}
              stroke="#b45309"
              strokeDasharray="6 3"
            />
            <line
              x1="40"
              x2="560"
              y1={y(stage.restoreAtOrBelow)}
              y2={y(stage.restoreAtOrBelow)}
              stroke="#047857"
              strokeDasharray="2 3"
            />
          </g>
        ))}
        <path d={line} fill="none" stroke="#2563eb" strokeWidth="2" />
        {replay.events.map((event, index) => (
          <circle
            key={index}
            cx={x(event.at)}
            cy={y(event.kilowatts)}
            r={event === selected ? 7 : 5}
            fill={event.direction === 'shed' ? '#b45309' : '#047857'}
            role="button"
            tabIndex={0}
            aria-label={eventName(event)}
            aria-pressed={event === selected}
            onClick={() => select(event)}
            onKeyDown={(key) => {
              if (key.key === 'Enter' || key.key === ' ') {
                key.preventDefault();
                select(event);
              }
            }}
          />
        ))}
      </svg>
      <p>
        時間 · {date(first)} 至 {date(last)}
      </p>
      <ul>
        {replay.stages.map((stage, index) => (
          <li key={index}>
            第 {index + 1} 階段 · 卸載 {stage.shedAbove} kW · 復歸{' '}
            {stage.restoreAtOrBelow} kW
          </li>
        ))}
      </ul>
      {replay.events.length > 0 && (
        <label>
          事件{' '}
          <select
            value={selected ? replay.events.indexOf(selected) : ''}
            onChange={(event) =>
              select(
                event.target.value === ''
                  ? undefined
                  : replay.events[Number(event.target.value)],
              )
            }
          >
            <option value="">選擇卸載或復歸事件</option>
            {replay.events.map((event, index) => (
              <option key={index} value={index}>
                {eventName(event)} · {date(event.at)}
              </option>
            ))}
          </select>
        </label>
      )}
      {selected && (
        <div aria-live="polite">
          <h3>{eventName(selected)}</h3>
          <p>
            {date(selected.at)} · {selected.kilowatts} kW
          </p>
          <p>設備群組</p>
          <ul>
            {selected.devices.map((device) => (
              <li key={device}>{device}</li>
            ))}
          </ul>
        </div>
      )}
    </>
  );
}

function eventName(event: Event) {
  return (
    '第 ' +
    event.stage +
    ' 階段' +
    (event.direction === 'shed' ? '卸載' : '復歸')
  );
}

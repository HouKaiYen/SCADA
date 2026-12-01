import { useEffect, useState, type CSSProperties, type FormEvent } from 'react';
import { request, RequestError, type Point } from './alarm-api';
import {
  describeReliability,
  reliabilityState,
} from './reliability-presentation';

type Device = { id: string; name: string; categoryCode: string };
type Binding = {
  operatingPointId: string;
  faultPointId: string;
  operatingValue: number;
  faultValue: number;
  validForSeconds: number;
  effectiveAt: string;
};
type Report = {
  from: string;
  to: string;
  operatingSeconds: number;
  faultOrMissingSeconds: number;
  percent: number;
  intervals: {
    from: string;
    to: string;
    state: string;
    bindingEffectiveAt: string;
  }[];
};
const localDate = (value: string) => new Date(value).toLocaleString('zh-TW');
const inputDate = (date: Date) =>
  new Date(date.getTime() - date.getTimezoneOffset() * 60000)
    .toISOString()
    .slice(0, 16);

export function Reliability({ mayEdit }: { mayEdit: boolean }) {
  const [devices, setDevices] = useState<Device[]>([]);
  const [points, setPoints] = useState<Point[]>([]);
  const [selected, setSelected] = useState('');
  const [message, setMessage] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    const options = { signal: controller.signal };
    void Promise.all([
      request<Device[]>('/api/reliability/devices', options),
      mayEdit
        ? request<Point[]>('/api/alarms/points', options)
        : Promise.resolve([]),
    ])
      .then(([deviceList, pointList]) => {
        if (!controller.signal.aborted) {
          setDevices(deviceList);
          setPoints(pointList);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setMessage('無法載入設備清單。');
      });
    return () => controller.abort();
  }, [mayEdit]);

  return (
    <>
      <header className="top">
        <div>
          <span>SCADA</span>
          <h1>可靠度分析</h1>
        </div>
        <a className="event-back" href="/">
          警報中心
        </a>
      </header>
      <main className="workspace reliability">
        <section className="panel">
          <label>
            設備
            <select
              value={selected}
              onChange={(event) => setSelected(event.target.value)}
            >
              <option value="">選擇設備</option>
              {devices.map((device) => (
                <option key={device.id} value={device.id}>
                  {device.name} · {device.categoryCode}
                </option>
              ))}
            </select>
          </label>
          {message && (
            <p role="alert" className="warning">
              {message}
            </p>
          )}
        </section>
        {selected && (
          <DeviceReliability
            key={selected}
            deviceId={selected}
            points={points}
            mayEdit={mayEdit}
          />
        )}
      </main>
    </>
  );
}

function DeviceReliability({
  deviceId,
  points,
  mayEdit,
}: {
  deviceId: string;
  points: Point[];
  mayEdit: boolean;
}) {
  const path = '/api/reliability/devices/' + deviceId;
  const [binding, setBinding] = useState<Binding | null>();
  const [report, setReport] = useState<Report | null>(null);
  const [message, setMessage] = useState('');
  const [saving, setSaving] = useState(false);
  const [searching, setSearching] = useState(false);
  const [initialRange] = useState(() => {
    const now = Date.now();
    return {
      from: inputDate(new Date(now - 3600000)),
      to: inputDate(new Date(now)),
    };
  });

  useEffect(() => {
    const controller = new AbortController();
    void request<Binding>(path + '/binding', { signal: controller.signal })
      .then(setBinding)
      .catch((error) => {
        if (controller.signal.aborted) return;
        if (error instanceof RequestError && error.status === 404)
          setBinding(null);
        else setMessage('無法讀取設備綁定。');
      });
    return () => controller.abort();
  }, [path]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setSaving(true);
    setMessage('');
    try {
      const next = await request<Binding>(path + '/binding', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          operatingPointId: input.get('operatingPointId'),
          faultPointId: input.get('faultPointId'),
          operatingValue: Number(input.get('operatingValue')),
          faultValue: Number(input.get('faultValue')),
          validForSeconds: Number(input.get('validForSeconds')),
        }),
      });
      setBinding(next);
      setMessage('設備綁定已儲存。');
    } catch {
      setMessage(
        '無法儲存綁定。請確認運轉與故障使用不同點位，且數值與期限有效。',
      );
    } finally {
      setSaving(false);
    }
  }

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const input = new FormData(event.currentTarget);
    setSearching(true);
    setMessage('');
    setReport(null);
    try {
      const range = new URLSearchParams({
        from: new Date(String(input.get('from'))).toISOString(),
        to: new Date(String(input.get('to'))).toISOString(),
      });
      setReport(await request<Report>(path + '/report?' + range));
    } catch {
      setMessage('無法查詢，請確認設備已設定且起訖時間有效。');
    } finally {
      setSearching(false);
    }
  }

  return (
    <>
      {message && <p role="status">{message}</p>}
      {binding === null && <p>此設備尚未設定運轉與故障點位。</p>}
      {mayEdit && binding !== undefined && (
        <section className="panel">
          <h2>運轉與故障訊號</h2>
          <form
            key={binding?.effectiveAt ?? 'new'}
            className="fields"
            onSubmit={(event) => void save(event)}
          >
            <label>
              運轉點位
              <select
                name="operatingPointId"
                required
                defaultValue={binding?.operatingPointId ?? ''}
              >
                <option value="">選擇點位</option>
                {points.map((point) => (
                  <option key={point.pointId} value={point.pointId}>
                    {point.deviceName} / {point.pointName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              運轉成立值
              <input
                name="operatingValue"
                type="number"
                step="any"
                defaultValue={binding?.operatingValue ?? 1}
                required
              />
            </label>
            <label>
              故障點位
              <select
                name="faultPointId"
                required
                defaultValue={binding?.faultPointId ?? ''}
              >
                <option value="">選擇點位</option>
                {points.map((point) => (
                  <option key={point.pointId} value={point.pointId}>
                    {point.deviceName} / {point.pointName}
                  </option>
                ))}
              </select>
            </label>
            <label>
              故障成立值
              <input
                name="faultValue"
                type="number"
                step="any"
                defaultValue={binding?.faultValue ?? 1}
                required
              />
            </label>
            <label>
              資料有效秒數
              <input
                name="validForSeconds"
                type="number"
                min="1"
                max="86400"
                defaultValue={binding?.validForSeconds ?? 10}
                required
              />
            </label>
            <button className="primary" disabled={saving}>
              儲存綁定
            </button>
          </form>
          {binding && <p>設定生效時間 {localDate(binding.effectiveAt)}</p>}
        </section>
      )}
      {binding && (
        <section className="panel">
          <h2>查詢運轉時數</h2>
          <form className="fields" onSubmit={(event) => void search(event)}>
            <label>
              起始時間
              <input
                name="from"
                type="datetime-local"
                defaultValue={initialRange.from}
                required
              />
            </label>
            <label>
              結束時間
              <input
                name="to"
                type="datetime-local"
                defaultValue={initialRange.to}
                required
              />
            </label>
            <button className="primary" disabled={searching}>
              查詢
            </button>
          </form>
        </section>
      )}
      {report && <ReliabilityResult report={report} />}
    </>
  );
}

function ReliabilityResult({ report }: { report: Report }) {
  const details = describeReliability(
    report.operatingSeconds,
    report.faultOrMissingSeconds,
    report.percent,
  );
  return (
    <section className="panel">
      <h2>可靠度</h2>
      <p>
        {localDate(report.from)} 至 {localDate(report.to)}
      </p>
      <div className="reliability-summary">
        <div
          className="reliability-chart"
          style={{ '--reliability': report.percent + '%' } as CSSProperties}
          aria-label={'可靠度 ' + details.percent}
          role="img"
        >
          <strong>{details.percent}</strong>
        </div>
        <div>
          <p>A ÷（A＋B）× 100%</p>
          <p>
            A 運轉累計 {details.operatingHours} 小時（
            {details.operatingSeconds} 秒）
          </p>
          <p>
            B 故障或缺資料 {details.faultHours} 小時（{details.faultSeconds}{' '}
            秒）
          </p>
          {details.noAccumulation ? (
            <p>尚無累計時間，顯示 100%。</p>
          ) : (
            <p>
              {details.operatingSeconds} ÷（{details.operatingSeconds}＋
              {details.faultSeconds}）× 100% ＝ {details.percent}
            </p>
          )}
        </div>
      </div>
      <div className="table-wrap">
        <table>
          <thead>
            <tr>
              <th>起始</th>
              <th>結束</th>
              <th>狀態</th>
              <th>設定生效</th>
            </tr>
          </thead>
          <tbody>
            {report.intervals.map((interval) => (
              <tr key={interval.from}>
                <td>{localDate(interval.from)}</td>
                <td>{localDate(interval.to)}</td>
                <td>{reliabilityState(interval.state)}</td>
                <td>{localDate(interval.bindingEffectiveAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}

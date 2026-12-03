import { useEffect, useState, type FormEvent } from 'react';
import { createRoot } from 'react-dom/client';
import { AlarmRules } from './AlarmRules';
import { CameraEvent } from './CameraEvent';
import { DemandHistory } from './DemandHistory';
import { destinationForAlarm } from './alarm-navigation';
import { useAutomaticAlarmNavigation } from './automatic-alarm-navigation';
import { Graphics } from './Graphics';
import { Reliability } from './Reliability';
import {
  jsonPost,
  request,
  RequestError,
  type Alarm,
  type Permissions,
  type Point,
} from './alarm-api';
import './styles.css';

type View = 'live' | 'history' | 'rules';
const date = (value: string | null) =>
  value ? new Date(value).toLocaleString('zh-TW') : '—';

function SignIn({
  onSignedIn,
  changePassword = false,
}: {
  onSignedIn: (permissions: Permissions) => void;
  changePassword?: boolean;
}) {
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = event.currentTarget;
    const data = new FormData(form);
    setBusy(true);
    setMessage('');
    try {
      if (changePassword) {
        await request(
          '/api/auth/initial-password',
          jsonPost({
            currentPassword: data.get('password'),
            newPassword: data.get('newPassword'),
          }),
        );
        window.location.replace('/');
        return;
      }
      await request(
        '/api/auth/login',
        jsonPost({
          username: data.get('username'),
          password: data.get('password'),
        }),
      );
      onSignedIn(await request<Permissions>('/api/auth/permissions'));
    } catch (error) {
      if (error instanceof RequestError && error.status === 429) {
        setMessage('登入嘗試過於頻繁，請稍後再試。');
      } else if (
        changePassword &&
        error instanceof RequestError &&
        error.status === 403
      ) {
        setMessage('請在 SCADA 主機本機更換初始密碼。');
      } else {
        setMessage(
          error instanceof RequestError && error.status === 401
            ? '帳號或密碼不正確。'
            : '操作未完成，請再試一次。',
        );
      }
    } finally {
      setBusy(false);
    }
  }
  return (
    <main className="sign-in">
      <form className="panel" onSubmit={(event) => void submit(event)}>
        <h1>SCADA</h1>
        <h2>{changePassword ? '設定管理員密碼' : '登入警報中心'}</h2>
        {!changePassword && (
          <label>
            帳號
            <input name="username" autoComplete="username" required />
          </label>
        )}
        <label>
          {changePassword ? '目前密碼' : '密碼'}
          <input
            name="password"
            type="password"
            autoComplete="current-password"
            required
          />
        </label>
        {changePassword && (
          <label>
            新密碼
            <input
              name="newPassword"
              type="password"
              autoComplete="new-password"
              required
            />
          </label>
        )}
        <button className="primary" disabled={busy}>
          {changePassword ? '變更密碼' : '登入'}
        </button>
        {changePassword && <a href="/">稍後再說</a>}
        <p role="status">{message}</p>
      </form>
    </main>
  );
}

function AlarmTable({
  alarms,
  canConfirm,
  onConfirm,
}: {
  alarms: Alarm[];
  canConfirm: boolean;
  onConfirm: (alarm: Alarm) => Promise<void>;
}) {
  if (!alarms.length) return <p className="empty">目前沒有符合條件的警報。</p>;
  return (
    <div className="table-wrap">
      <table>
        <thead>
          <tr>
            <th>警報</th>
            <th>優先級</th>
            <th>狀態</th>
            <th>發生</th>
            <th>恢復</th>
            <th>確認</th>
          </tr>
        </thead>
        <tbody>
          {alarms.map((alarm) => (
            <tr key={alarm.id}>
              <td>
                <strong>{alarm.name}</strong>
                <p className="muted">{alarm.category}</p>
                {alarm.triggeredSources.length > 0 && (
                  <details>
                    <summary>
                      觸發來源（{alarm.triggeredSources.length}）
                    </summary>
                    <ul>
                      {alarm.triggeredSources.map((source) => (
                        <li key={source.pointId}>
                          {source.deviceName} / {source.pointName}
                        </li>
                      ))}
                    </ul>
                  </details>
                )}
                {destinationForAlarm(alarm) && (
                  <a href={destinationForAlarm(alarm) ?? undefined}>
                    {alarm.pagePath?.startsWith('/events/')
                      ? '開啟攝影機事件'
                      : '開啟圖控'}
                  </a>
                )}
              </td>
              <td>
                <span
                  className={
                    alarm.priority >= 4 ? 'priority urgent' : 'priority'
                  }
                >
                  {alarm.priority}
                </span>
              </td>
              <td>
                {alarm.recoveredAt ? '已恢復' : '警報中'}
                {alarm.incomplete && <p className="warning">資料不完整</p>}
              </td>
              <td>{date(alarm.raisedAt)}</td>
              <td>{date(alarm.recoveredAt)}</td>
              <td>
                {alarm.acknowledgedAt ? (
                  <>
                    {date(alarm.acknowledgedAt)}
                    <p className="muted">{alarm.acknowledgedBy}</p>
                  </>
                ) : canConfirm ? (
                  <button onClick={() => void onConfirm(alarm)}>
                    確認警報
                  </button>
                ) : (
                  '未確認'
                )}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function AlarmCenter({
  permissions,
  automatic,
}: {
  permissions: Permissions;
  automatic: { enabled: boolean; change: (value: boolean) => void };
}) {
  const [view, setView] = useState<View>('live');
  const [live, setLive] = useState<Alarm[]>([]);
  const [history, setHistory] = useState<Alarm[]>([]);
  const [historyQuery, setHistoryQuery] = useState<string | null>(null);
  const [historyOffset, setHistoryOffset] = useState(0);
  const [points, setPoints] = useState<Point[]>([]);
  const [message, setMessage] = useState('');
  const [connected, setConnected] = useState(false);

  useEffect(() => {
    const controller = new AbortController();
    void request<Point[]>('/api/alarms/points', { signal: controller.signal })
      .then(setPoints)
      .catch(() => {
        if (!controller.signal.aborted) setMessage('無法載入點位清單。');
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function poll() {
      try {
        const data = await request<Alarm[]>('/api/alarms/live', {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          setLive(data);
          setConnected(true);
        }
      } catch {
        if (!controller.signal.aborted) setConnected(false);
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void poll(), 2500);
      }
    }
    void poll();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, []);

  async function loadHistory(query: string, offset: number) {
    setMessage('');
    const parameters = new URLSearchParams(query);
    parameters.set('offset', String(offset));
    try {
      setHistory(await request<Alarm[]>('/api/alarms/history?' + parameters));
      setHistoryOffset(offset);
    } catch {
      setMessage('無法查詢歷史警報。');
    }
  }

  function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const query = new URLSearchParams();
    for (const [field, value] of new FormData(event.currentTarget)) {
      if (typeof value !== 'string' || !value.trim()) continue;
      query.set(
        field,
        field === 'from' || field === 'to'
          ? new Date(value).toISOString()
          : value.trim(),
      );
    }
    const value = query.toString();
    setHistoryQuery(value);
    void loadHistory(value, 0);
  }

  async function confirm(alarm: Alarm) {
    setMessage('');
    try {
      await request('/api/alarms/' + alarm.id + '/acknowledge', {
        method: 'POST',
      });
      if (view === 'history' && historyQuery !== null)
        await loadHistory(historyQuery, historyOffset);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : '無法確認警報。');
    }
  }

  async function logout() {
    try {
      await request('/api/auth/logout', { method: 'POST' });
      window.location.reload();
    } catch (error) {
      if (error instanceof RequestError && error.status === 401)
        window.location.reload();
      else setMessage('無法登出，請再試一次。');
    }
  }

  const devices = [
    ...new Map(
      points.map((point) => [point.deviceId, point.deviceName]),
    ).entries(),
  ];
  return (
    <>
      <header className="top">
        <div>
          <span>SCADA</span>
          <h1>警報中心</h1>
        </div>
        <button onClick={() => void logout()}>登出</button>
      </header>
      <main className="workspace">
        <nav aria-label="警報功能">
          <a href="/graphics">圖控頁面</a>
          <a href="/reliability">可靠度分析</a>
          <a href="/energy/demand">需量卸載紀錄</a>
          {permissions.control && (
            <label className="check">
              <input
                type="checkbox"
                checked={automatic.enabled}
                onChange={(event) => automatic.change(event.target.checked)}
              />
              啟用自動跳圖
            </label>
          )}
          <button
            aria-pressed={view === 'live'}
            onClick={() => setView('live')}
          >
            即時警報
          </button>
          <button
            aria-pressed={view === 'history'}
            onClick={() => setView('history')}
          >
            歷史紀錄
          </button>
          {permissions.import && (
            <button
              aria-pressed={view === 'rules'}
              onClick={() => setView('rules')}
            >
              建立規則
            </button>
          )}
        </nav>
        {message && (
          <p role="alert" className="warning">
            {message}
          </p>
        )}
        {view === 'live' && (
          <section className="panel">
            <div className="section-head">
              <h2>即時警報</h2>
              <span className={connected ? 'connected' : 'warning'}>
                {connected ? '持續更新' : '等待連線'}
              </span>
            </div>
            <AlarmTable
              alarms={live}
              canConfirm={permissions.control}
              onConfirm={confirm}
            />
          </section>
        )}
        {view === 'history' && (
          <section className="panel">
            <h2>歷史紀錄</h2>
            <form className="fields filter" onSubmit={search}>
              <label>
                開始時間
                <input name="from" type="datetime-local" />
              </label>
              <label>
                結束時間
                <input name="to" type="datetime-local" />
              </label>
              <label>
                系統分類
                <input name="category" />
              </label>
              <label>
                優先級
                <select name="priority">
                  <option value="">全部</option>
                  {[5, 4, 3, 2, 1].map((value) => (
                    <option key={value}>{value}</option>
                  ))}
                </select>
              </label>
              <label>
                設備
                <select name="deviceId">
                  <option value="">全部</option>
                  {devices.map(([id, name]) => (
                    <option key={id} value={id}>
                      {name}
                    </option>
                  ))}
                </select>
              </label>
              <label>
                點位
                <select name="pointId">
                  <option value="">全部</option>
                  {points.map((point) => (
                    <option key={point.pointId} value={point.pointId}>
                      {point.deviceName} / {point.pointName}
                    </option>
                  ))}
                </select>
              </label>
              <button className="primary">查詢</button>
            </form>
            {historyQuery !== null && (
              <>
                <AlarmTable
                  alarms={history}
                  canConfirm={permissions.control}
                  onConfirm={confirm}
                />
                <div className="pagination">
                  <button
                    disabled={historyOffset === 0}
                    onClick={() =>
                      void loadHistory(historyQuery, historyOffset - 100)
                    }
                  >
                    上一頁
                  </button>
                  <button
                    disabled={history.length < 100}
                    onClick={() =>
                      void loadHistory(historyQuery, historyOffset + 100)
                    }
                  >
                    下一頁
                  </button>
                </div>
              </>
            )}
          </section>
        )}
        {view === 'rules' && permissions.import && (
          <AlarmRules points={points} />
        )}
      </main>
    </>
  );
}

function App() {
  const [permissions, setPermissions] = useState<Permissions | null>();
  const changingPassword =
    new URLSearchParams(window.location.search).get('change-password') === '1';
  const automatic = useAutomaticAlarmNavigation(
    permissions?.control === true && !changingPassword,
  );
  useEffect(() => {
    const controller = new AbortController();
    void request<Permissions>('/api/auth/permissions', {
      signal: controller.signal,
    })
      .then(setPermissions)
      .catch(() => {
        if (!controller.signal.aborted) setPermissions(null);
      });
    return () => controller.abort();
  }, []);
  if (permissions === undefined)
    return (
      <main className="workspace" role="status">
        正在連線…
      </main>
    );
  if (!permissions) return <SignIn onSignedIn={setPermissions} />;
  if (permissions.passwordChangeRecommended && changingPassword) {
    return <SignIn onSignedIn={setPermissions} changePassword />;
  }
  return (
    <>
      {permissions.passwordChangeRecommended && (
        <aside className="password-reminder" role="status">
          目前使用初始管理員密碼，建議更換。{' '}
          <a href="/?change-password=1">更換密碼</a>
        </aside>
      )}
      <AuthenticatedView permissions={permissions} automatic={automatic} />
    </>
  );
}

function AuthenticatedView({
  permissions,
  automatic,
}: {
  permissions: Permissions;
  automatic: ReturnType<typeof useAutomaticAlarmNavigation>;
}) {
  if (
    window.location.pathname === '/reliability' ||
    window.location.pathname === '/reliability/'
  ) {
    return <Reliability mayEdit={permissions.import} />;
  }
  if (/^\/energy\/demand\/?$/.test(window.location.pathname)) {
    return <DemandHistory />;
  }
  const cameraEvent = window.location.pathname.match(
    /^\/events\/([0-9a-f-]{36})\/?$/i,
  );
  if (cameraEvent)
    return <CameraEvent id={cameraEvent[1]} canConfirm={permissions.control} />;
  const graphicalPage = window.location.pathname.match(
    /^\/graphics(?:\/([a-z0-9][a-z0-9-]{0,63}))?\/?$/,
  );
  if (graphicalPage) {
    return (
      <>
        <header className="top">
          <div>
            <span>SCADA</span>
            <h1>圖控</h1>
          </div>
        </header>
        <main className="workspace">
          <nav aria-label="圖控導覽">
            <a href="/">警報中心</a>
            <a href="/graphics">圖控頁面</a>
          </nav>
          <Graphics
            slug={graphicalPage[1] ?? null}
            mayEdit={permissions.import}
          />
        </main>
      </>
    );
  }
  return <AlarmCenter permissions={permissions} automatic={automatic} />;
}

const root = document.getElementById('root');
if (!root) throw new Error('SCADA root element is missing.');
createRoot(root).render(<App />);

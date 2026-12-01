import { useEffect, useRef, useState } from 'react';
import { request, type Alarm } from './alarm-api';

type EventDetails = { alarm: Alarm; playlistPath: string | null };

function CameraVideo({ playlist }: { playlist: string }) {
  const video = useRef<HTMLVideoElement>(null);
  const [unavailable, setUnavailable] = useState(false);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let active = true;
    let dispose: (() => void) | undefined;
    const fail = () => {
      if (active) setUnavailable(true);
    };
    const watchdog = setTimeout(fail, 12000);
    const ready = () => {
      clearTimeout(watchdog);
      if (active) setUnavailable(false);
    };
    element.addEventListener('error', fail);
    element.addEventListener('loadeddata', ready);
    if (element.canPlayType('application/vnd.apple.mpegurl')) {
      element.src = playlist;
    } else {
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (!active) return;
          if (!Hls.isSupported()) {
            fail();
            return;
          }
          const player = new Hls({ lowLatencyMode: false });
          dispose = () => player.destroy();
          player.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) fail();
          });
          player.loadSource(playlist);
          player.attachMedia(element);
        })
        .catch(fail);
    }
    return () => {
      active = false;
      clearTimeout(watchdog);
      dispose?.();
      element.removeEventListener('error', fail);
      element.removeEventListener('loadeddata', ready);
      element.removeAttribute('src');
      element.load();
    };
  }, [playlist, attempt]);

  return (
    <>
      <video
        ref={video}
        controls
        muted
        playsInline
        autoPlay
        className="event-video"
        aria-label="攝影機即時影像"
      />
      {unavailable && (
        <div role="status">
          <p className="warning">影像目前無法播放。</p>
          <button
            onClick={() => {
              setUnavailable(false);
              setAttempt((previous) => previous + 1);
            }}
          >
            重新連線
          </button>
        </div>
      )}
    </>
  );
}

export function CameraEvent({
  id,
  canConfirm,
}: {
  id: string;
  canConfirm: boolean;
}) {
  const [event, setEvent] = useState<EventDetails | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const path = '/api/alarms/' + id + '/event';

  useEffect(() => {
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    async function refresh() {
      try {
        const details = await request<EventDetails>(path, {
          signal: controller.signal,
        });
        if (!controller.signal.aborted) setEvent(details);
      } catch {
        if (!controller.signal.aborted) setMessage('無法讀取事件資料。');
      } finally {
        if (!controller.signal.aborted)
          timer = setTimeout(() => void refresh(), 2500);
      }
    }
    void refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [path]);

  async function confirm() {
    setBusy(true);
    setMessage('');
    try {
      await request('/api/alarms/' + id + '/acknowledge', { method: 'POST' });
      setEvent(await request<EventDetails>(path));
    } catch {
      setMessage('無法確認警報。');
    } finally {
      setBusy(false);
    }
  }

  const alarm = event?.alarm;
  return (
    <>
      <header className="top">
        <div>
          <span>SCADA</span>
          <h1>攝影機事件</h1>
        </div>
        <a className="event-back" href="/">
          警報中心
        </a>
      </header>
      <main className="workspace">
        {message && <p role="alert">{message}</p>}
        {alarm ? (
          <div className="event-grid">
            <section className="panel">
              <h2>{alarm.name}</h2>
              <p>
                {alarm.category} · 優先級 {alarm.priority}
              </p>
              <p>{alarm.recoveredAt ? '已恢復' : '警報中'}</p>
              {alarm.incomplete && <p className="warning">來源資料不完整</p>}
              <dl>
                <dt>發生</dt>
                <dd>{new Date(alarm.raisedAt).toLocaleString('zh-TW')}</dd>
                <dt>恢復</dt>
                <dd>
                  {alarm.recoveredAt
                    ? new Date(alarm.recoveredAt).toLocaleString('zh-TW')
                    : '—'}
                </dd>
                <dt>確認</dt>
                <dd>
                  {alarm.acknowledgedAt
                    ? new Date(alarm.acknowledgedAt).toLocaleString('zh-TW') +
                      ' · ' +
                      (alarm.acknowledgedBy ?? '')
                    : '未確認'}
                </dd>
              </dl>
              <ul>
                {alarm.triggeredSources.map((source) => (
                  <li key={source.pointId}>
                    {source.deviceName} / {source.pointName}
                  </li>
                ))}
              </ul>
              {canConfirm && !alarm.acknowledgedAt && (
                <button
                  className="primary"
                  disabled={busy}
                  onClick={() => void confirm()}
                >
                  確認警報
                </button>
              )}
            </section>
            <section className="panel">
              <h2>即時影像</h2>
              {event?.playlistPath ? (
                <CameraVideo playlist={event.playlistPath} />
              ) : (
                <p>此事件沒有可查看的影像。</p>
              )}
            </section>
          </div>
        ) : (
          !message && <p role="status">正在載入事件…</p>
        )}
      </main>
    </>
  );
}

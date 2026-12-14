import { useEffect, useState } from 'react';

/** 預覽的即時更新週期（毫秒）；正式版改由 SignalR 推送或輪詢最新樣本。 */
export const liveIntervalMs = 5000;

/**
 * 每隔一段時間更新「現在時間」，讓圖表重新取得資料。
 * 分頁在背景時不更新，回到前景立即補一次；可暫停。
 */
export function useLiveNow(intervalMs = liveIntervalMs) {
  const [now, setNow] = useState(Date.now);
  const [paused, setPaused] = useState(false);

  useEffect(() => {
    if (paused) return;
    const tick = () => {
      if (!document.hidden) setNow(Date.now());
    };
    const timer = window.setInterval(tick, intervalMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [intervalMs, paused]);

  return {
    now,
    paused,
    togglePause: () => setPaused((value) => !value),
  };
}

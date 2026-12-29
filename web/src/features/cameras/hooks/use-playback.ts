import { useEffect, useRef, useState } from 'react';

export type PlaybackState = 'loading' | 'playing' | 'failed';

const retryAfter = 10_000;
/** 攝影機沒有人看時才連線，第一個畫面需要一些時間 */
const startLimit = 20_000;

/**
 * 播放 SCADA 轉發的 HLS 影像。中斷後每 10 秒自動重試，恢復時不必操作。
 * Safari 使用內建播放，其他瀏覽器使用隨網頁封裝的 hls.js。
 */
export function usePlayback(src: string) {
  const video = useRef<HTMLVideoElement>(null);
  const [state, setState] = useState<PlaybackState>('loading');

  useEffect(() => {
    const element = video.current;
    if (!element) return;
    let active = true;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let stop: (() => void) | undefined;

    const fail = () => {
      if (!active) return;
      setState('failed');
      stop?.();
      stop = undefined;
      clearTimeout(timer);
      timer = setTimeout(() => void start(), retryAfter);
    };
    const playing = () => {
      clearTimeout(timer);
      setState('playing');
    };

    async function start() {
      clearTimeout(timer);
      timer = setTimeout(fail, startLimit);
      const { default: Hls } = await import('hls.js');
      // 載入套件期間可能已經關閉畫面
      if (!active || !element) return;
      if (!Hls.isSupported()) {
        element.src = src;
        stop = () => {
          element.removeAttribute('src');
          element.load();
        };
        return;
      }
      const player = new Hls({ liveDurationInfinity: true });
      stop = () => player.destroy();
      player.on(Hls.Events.ERROR, (_event, { fatal }) => {
        if (fatal) fail();
      });
      player.loadSource(src);
      player.attachMedia(element);
    }

    element.addEventListener('playing', playing);
    element.addEventListener('error', fail);
    start().catch(fail);
    return () => {
      active = false;
      clearTimeout(timer);
      element.removeEventListener('playing', playing);
      element.removeEventListener('error', fail);
      stop?.();
    };
  }, [src]);

  return { video, state };
}

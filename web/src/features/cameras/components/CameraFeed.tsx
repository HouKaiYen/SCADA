import { useEffect, useEffectEvent, useRef } from 'react';
import { usePlayback, type PlaybackState } from '../hooks/use-playback';
import { playlistOf, type VideoSource } from '../model/cameras';
import './cameras.css';

/** 播放一路影像；載入中與中斷時以文字說明，恢復後自動繼續。 */
export function CameraVideo({
  src,
  label,
  failure = '影像中斷，正在重新連線。',
  onState,
}: {
  src: string;
  label: string;
  failure?: string;
  onState?: (state: PlaybackState) => void;
}) {
  const { video, state } = usePlayback(src);
  const report = useEffectEvent((next: PlaybackState) => onState?.(next));
  useEffect(() => report(state), [state]);
  return (
    <div className="camera-feed" data-state={state}>
      <video ref={video} aria-label={label} autoPlay muted playsInline />
      {state === 'playing' ? (
        <span className="camera-feed__name">{label}</span>
      ) : (
        <div className="camera-feed__message" role="status">
          <strong>{state === 'loading' ? '影像載入中…' : failure}</strong>
          <span>{label}</span>
        </div>
      )}
    </div>
  );
}

/** 攝影機影像；由 SCADA 轉發，用戶端不會知道攝影機的位址。 */
export function CameraFeed({
  camera,
  onState,
}: {
  camera: VideoSource;
  /** 播放狀態改變時通知，切換攝影機時從載入中開始 */
  onState?: (state: PlaybackState) => void;
}) {
  const label = `${camera.code} ${camera.name}`;
  if (!camera.configured)
    return (
      <div className="camera-feed camera-feed--offline" role="status">
        <strong>尚未設定影像來源</strong>
        <span>{label}</span>
      </div>
    );
  const src = playlistOf(camera);
  return <CameraVideo key={src} src={src} label={label} onState={onState} />;
}

export function CameraFeedDialog({
  camera,
  onClose,
}: {
  camera: VideoSource;
  onClose: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    dialog.current?.showModal();
  }, []);
  return (
    <dialog
      ref={dialog}
      className="camera-dialog"
      aria-labelledby="camera-dialog-title"
      onClose={onClose}
      onClick={(event) => {
        if (event.target === event.currentTarget) event.currentTarget.close();
      }}
    >
      <div className="camera-dialog__body">
        <header>
          <h2 id="camera-dialog-title">
            {camera.name} <small>{camera.code}</small>
          </h2>
          <button type="button" onClick={() => dialog.current?.close()}>
            關閉
          </button>
        </header>
        <CameraFeed camera={camera} />
      </div>
    </dialog>
  );
}

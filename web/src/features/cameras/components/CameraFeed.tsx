import { useEffect, useRef, useState } from 'react';
import { cameraStatus, type VideoSource } from '../model/cameras';
import './cameras.css';

function useClock() {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(timer);
  }, []);
  return now.toLocaleString('zh-TW', { hour12: false });
}

/** 模擬影像；正式版改為播放後端轉發的串流。 */
export function CameraFeed({ camera }: { camera: VideoSource }) {
  const time = useClock();
  const status = cameraStatus(camera);
  if (status !== 'online')
    return (
      <div className="camera-feed camera-feed--offline" role="status">
        <strong>{status === 'unset' ? '尚未設定影像來源' : '影像中斷'}</strong>
        <span>{camera.id}</span>
      </div>
    );
  return (
    <div className="camera-feed">
      <svg
        viewBox="0 0 320 180"
        role="img"
        aria-label={`${camera.name} ${camera.id} 模擬影像`}
      >
        <rect width="320" height="180" fill="#46525f" />
        <path d="M0 0h320L200 70h-80z" fill="#66727f" />
        <path d="M0 180h320L200 110h-80z" fill="#2d3742" />
        <path d="M120 70h80v40h-80z" fill="#8995a1" />
        <path
          d="M0 0l120 70v40L0 180M320 0L200 70v40l120 70"
          fill="none"
          stroke="#9aa6b2"
        />
      </svg>
      <span className="camera-feed__name">
        {camera.id} {camera.name}
      </span>
      <span className="camera-feed__time">{time}</span>
      <span className="camera-feed__demo">模擬影像</span>
    </div>
  );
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
            {camera.name} <small>{camera.id}</small>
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

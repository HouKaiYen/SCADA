import { useEffect, useRef } from 'react';
import type { VideoSource } from '../model/cameras';
import './cameras.css';

/** 攝影機影像；播放由伺服器轉發後才會有畫面。 */
export function CameraFeed({ camera }: { camera: VideoSource }) {
  return (
    <div className="camera-feed camera-feed--offline" role="status">
      <strong>
        {camera.configured ? '影像播放尚未啟用' : '尚未設定影像來源'}
      </strong>
      <span>
        {camera.code} {camera.name}
      </span>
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

import { useEffect, useRef, useState } from 'react';
import { saveFailure } from '@/shared/api';
import { closePreview, openPreview, type Preview } from '../api/previews';
import type { VideoSource } from '../model/cameras';
import { CameraVideo } from './CameraFeed';

/** 儲存前以目前輸入的來源看影像；來源改變或離開時關閉。 */
export function SourcePreview({
  camera,
  disabled,
}: {
  camera: VideoSource;
  disabled: boolean;
}) {
  const { url, username, password } = camera;
  const entered = JSON.stringify([url, username, password]);
  const [shown, setShown] = useState<Preview & { entered: string }>();
  const [status, setStatus] = useState('');
  const opened = useRef<Preview>(undefined);
  const current = shown?.entered === entered ? shown : undefined;

  function close() {
    if (opened.current) void closePreview(opened.current);
    opened.current = undefined;
    setShown(undefined);
  }
  useEffect(
    () => () => {
      if (opened.current) void closePreview(opened.current);
    },
    [],
  );

  async function open() {
    close();
    setStatus('正在連線…');
    try {
      const preview = await openPreview(camera);
      opened.current = preview;
      setShown({ ...preview, entered });
      setStatus('');
    } catch (error) {
      setStatus(`無法預覽：${saveFailure(error)}`);
    }
  }

  return (
    <>
      <button
        type="button"
        aria-expanded={current !== undefined}
        disabled={disabled}
        onClick={() => (current ? close() : void open())}
      >
        {current ? '關閉預覽' : '預覽影像'}
      </button>
      {current && (
        <CameraVideo
          key={current.id}
          src={current.playlistPath}
          label={`${camera.name} 預覽`}
          failure="連不上影像來源，請確認連結、帳號密碼與網路。"
        />
      )}
      <output aria-live="polite">{status}</output>
    </>
  );
}

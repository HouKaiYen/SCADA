import { useState } from 'react';
import { CameraFeed } from './CameraFeed';
import type { VideoSource } from '../model/cameras';
import {
  protocolOf,
  splitCredentials,
  streamProtocols,
  streamUrlError,
  withProtocol,
} from '../model/stream-source';

/** 攝影機或 NVR 的影像連結與登入帳密。 */
export function StreamSourceFields({
  legend = '影像來源',
  camera,
  onChange,
}: {
  legend?: string;
  camera: VideoSource;
  onChange: (change: Partial<VideoSource>) => void;
}) {
  const [password, setPassword] = useState('');
  /** 預覽中的連結；連結變更後自動關閉，避免看到舊畫面 */
  const [previewUrl, setPreviewUrl] = useState<string>();
  const previewing = previewUrl !== undefined && previewUrl === camera.url;
  const protocol = protocolOf(camera.url) ?? streamProtocols[0];
  const error = camera.url ? streamUrlError(camera.url) : undefined;

  function changePassword(value: string) {
    setPassword(value);
    onChange({ hasPassword: value !== '' });
  }

  function changeUrl(text: string) {
    const parts = splitCredentials(text);
    onChange({
      url: parts.url,
      ...(parts.username !== undefined && { username: parts.username }),
      ...(parts.password !== undefined && {
        hasPassword: parts.password !== '',
      }),
    });
    if (parts.password !== undefined) setPassword(parts.password);
  }

  return (
    <fieldset>
      <legend>{legend}</legend>
      <label>
        協定
        <select
          value={protocol.scheme}
          onChange={(event) =>
            onChange({ url: withProtocol(camera.url, event.target.value) })
          }
        >
          {streamProtocols.map(({ scheme, label }) => (
            <option key={scheme} value={scheme}>
              {label}
            </option>
          ))}
        </select>
      </label>
      <label>
        連結
        <input
          value={camera.url}
          placeholder={protocol.example}
          spellCheck={false}
          autoComplete="off"
          aria-invalid={error !== undefined}
          onChange={(event) => onChange({ url: event.target.value })}
          onBlur={(event) => changeUrl(event.target.value)}
        />
      </label>
      {error ? (
        <p className="camera-fields__error">{error}</p>
      ) : (
        <small>例如 {protocol.example}</small>
      )}
      <div className="camera-fields__login">
        <label>
          帳號
          <input
            value={camera.username}
            autoComplete="off"
            onChange={(event) => onChange({ username: event.target.value })}
          />
        </label>
        <label>
          密碼
          <input
            type="password"
            value={password}
            placeholder={camera.hasPassword ? '已設定' : ''}
            autoComplete="new-password"
            onChange={(event) => changePassword(event.target.value)}
          />
        </label>
      </div>
      <small>貼上含帳密的連結會自動拆開。範例不會儲存密碼。</small>
      <button
        type="button"
        aria-expanded={previewing}
        disabled={!camera.url || error !== undefined}
        onClick={() => setPreviewUrl(previewing ? undefined : camera.url)}
      >
        {previewing ? '關閉預覽' : '預覽影像'}
      </button>
      {previewing && (
        <>
          <CameraFeed camera={camera} />
          <small>範例顯示模擬影像，尚未連線到這個連結。</small>
        </>
      )}
    </fieldset>
  );
}

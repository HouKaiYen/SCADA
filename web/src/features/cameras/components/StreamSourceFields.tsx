import { SourcePreview } from './SourcePreview';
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
  const keeps = camera.hasPassword && camera.password === undefined;
  const protocol = protocolOf(camera.url) ?? streamProtocols[0];
  const error = camera.url ? streamUrlError(camera.url) : undefined;

  const changeUrl = (url: string) => onChange({ url, configured: url !== '' });

  /** 離開欄位時把連結中的帳號密碼移到各自的欄位。 */
  function splitUrl(text: string) {
    const { url, username, password } = splitCredentials(text);
    if (username === undefined && url === camera.url) return;
    onChange({
      url,
      configured: url !== '',
      ...(username !== undefined && { username }),
      ...(password !== undefined && { password }),
    });
  }

  return (
    <fieldset>
      <legend>{legend}</legend>
      <label>
        協定
        <select
          value={protocol.scheme}
          onChange={(event) =>
            changeUrl(withProtocol(camera.url, event.target.value))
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
          onChange={(event) => changeUrl(event.target.value)}
          onBlur={(event) => splitUrl(event.target.value)}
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
            value={camera.password ?? ''}
            placeholder={
              camera.password === '' ? '儲存後清除' : keeps ? '已設定' : ''
            }
            autoComplete="new-password"
            onChange={(event) =>
              onChange({ password: event.target.value || undefined })
            }
          />
        </label>
      </div>
      {keeps && (
        <button type="button" onClick={() => onChange({ password: '' })}>
          清除密碼
        </button>
      )}
      <SourcePreview
        camera={camera}
        disabled={!camera.url || error !== undefined}
      />
      <small>
        貼上含帳密的連結會自動拆開。密碼加密保存在伺服器，不會再顯示。
      </small>
    </fieldset>
  );
}

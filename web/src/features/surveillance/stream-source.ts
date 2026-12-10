import type { VideoSource } from './cameras';

export type StreamProtocol = {
  readonly scheme: string;
  readonly label: string;
  readonly example: string;
};

/** 後端 MediaMTX 可直接讀取的來源。 */
export const streamProtocols: readonly StreamProtocol[] = [
  {
    scheme: 'rtsp',
    label: 'RTSP',
    example: 'rtsp://192.168.1.10:554/stream1',
  },
  {
    scheme: 'rtsps',
    label: 'RTSPS（加密）',
    example: 'rtsps://192.168.1.10:322/stream1',
  },
  {
    scheme: 'rtmp',
    label: 'RTMP',
    example: 'rtmp://192.168.1.10:1935/live/stream1',
  },
  {
    scheme: 'srt',
    label: 'SRT',
    example: 'srt://192.168.1.10:8890?streamid=read:stream1',
  },
  {
    scheme: 'http',
    label: 'HLS',
    example: 'http://192.168.1.10/live/index.m3u8',
  },
];

const schemeOf = (url: string) =>
  /^([a-z]+):\/\//i.exec(url.trim())?.[1].toLowerCase();

export function protocolOf(url: string): StreamProtocol | undefined {
  const scheme = schemeOf(url);
  return streamProtocols.find(
    (item) => item.scheme === (scheme === 'https' ? 'http' : scheme),
  );
}

export const withProtocol = (url: string, scheme: string) =>
  `${scheme}://${url.trim().replace(/^[a-z]+:\/\//i, '')}`;

function decode(text: string) {
  try {
    return decodeURIComponent(text);
  } catch {
    return text;
  }
}

/** 拆出連結中的帳號密碼，避免密碼留在連結裡。 */
export function splitCredentials(text: string): {
  url: string;
  username?: string;
  password?: string;
} {
  const url = text.trim();
  const match = /^([a-z]+:\/\/)([^/]*)@([^/@]*)(\/.*)?$/i.exec(url);
  if (!match) return { url };
  const [, scheme, credentials, host, path = ''] = match;
  const colon = credentials.indexOf(':');
  return {
    url: `${scheme}${host}${path}`,
    username: decode(colon < 0 ? credentials : credentials.slice(0, colon)),
    ...(colon >= 0 && { password: decode(credentials.slice(colon + 1)) }),
  };
}

/** 儲存前移除連結中的帳密；按 Enter 儲存時連結欄位可能尚未拆開。 */
export function cleanSource<T extends VideoSource>(source: T): T {
  const { url, username, password } = splitCredentials(source.url);
  return {
    ...source,
    url,
    username: username ?? source.username,
    hasPassword: source.hasPassword || Boolean(password),
  };
}

/** 連結格式錯誤的說明；正確時為 undefined。 */
export function streamUrlError(text: string): string | undefined {
  const { url } = splitCredentials(text);
  if (!protocolOf(url))
    return '連結須以 rtsp://、rtsps://、rtmp://、srt://、http:// 或 https:// 開頭';
  const [, authority, rest = ''] =
    /^[a-z]+:\/\/([^/?#]*)(.*)$/i.exec(url) ?? [];
  const [, host, port] = /^(\[[\da-f:]+\]|[^:]*)(?::(.*))?$/i.exec(
    authority ?? '',
  ) ?? [undefined, ''];
  if (!host) return '請填寫攝影機或 NVR 的 IP 或主機名稱';
  if (/^[\d.]+$/.test(host)) {
    const parts = host.split('.');
    if (parts.length !== 4 || parts.some((part) => !part || Number(part) > 255))
      return 'IP 位址不正確';
  } else if (!/^(\[.+\]|[a-z\d]([a-z\d.-]*[a-z\d])?)$/i.test(host))
    return '主機名稱不正確';
  if (
    port !== undefined &&
    (!/^\d+$/.test(port) || Number(port) < 1 || Number(port) > 65535)
  )
    return '連接埠須為 1–65535';
  if (
    protocolOf(url)?.label === 'HLS' &&
    !/\.m3u8$/i.test(rest.split(/[?#]/)[0])
  )
    return 'HLS 連結須指向 .m3u8 播放清單';
  return undefined;
}

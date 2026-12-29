import { describe, expect, it } from 'vitest';
import { externalUrl, formatUptime, internalUrls } from './host';

describe('連線網址', () => {
  it('https 443 省略連接埠', () => {
    expect(
      internalUrls({
        scheme: 'https',
        port: 443,
        internalAddresses: ['192.168.1.10', '10.0.0.5'],
      }),
    ).toEqual(['https://192.168.1.10', 'https://10.0.0.5']);
  });

  it('其他連接埠寫在網址上', () => {
    expect(
      internalUrls({
        scheme: 'https',
        port: 8443,
        internalAddresses: ['192.168.1.10'],
      }),
    ).toEqual(['https://192.168.1.10:8443']);
    expect(
      internalUrls({
        scheme: 'http',
        port: 443,
        internalAddresses: ['192.168.1.10'],
      }),
    ).toEqual(['http://192.168.1.10:443']);
  });

  it('對外一律 https 且不寫連接埠；沒有設定時沒有網址', () => {
    expect(externalUrl('203.0.113.10')).toBe('https://203.0.113.10');
    expect(externalUrl(null)).toBeUndefined();
    expect(externalUrl('')).toBeUndefined();
  });
});

describe('已執行時間', () => {
  it.each([
    [59, '0 分'],
    [600, '10 分'],
    [3 * 3600 + 120, '3 小時 2 分'],
    [2 * 86400 + 5 * 3600, '2 天 5 小時'],
    [-5, '0 分'],
  ])('%i 秒', (seconds, expected) => {
    expect(formatUptime(seconds)).toBe(expected);
  });
});

import { describe, expect, it } from 'vitest';
import {
  protocolOf,
  splitCredentials,
  streamUrlError,
  withProtocol,
} from './stream-source';

describe('影像來源', () => {
  it.each([
    'rtsp://192.168.30.11:554/stream1',
    'rtsp://192.168.30.11/cam/realmonitor?channel=1&subtype=0',
    'rtsps://nvr.local:322/ch1',
    'rtmp://192.168.30.12/live/cam',
    'srt://192.168.30.13:8890?streamid=read:cam',
    'http://192.168.30.14/live/index.m3u8',
  ])('接受 %s', (url) => {
    expect(streamUrlError(url)).toBeUndefined();
  });

  it.each([
    ['192.168.30.11/stream1', '連結須以'],
    ['ftp://192.168.30.11/a', '連結須以'],
    ['rtsp://', '請填寫'],
    ['rtsp://192.168.30.999/stream1', 'IP'],
    ['rtsp://192.168.30.11:99999/stream1', '連接埠'],
    ['http://192.168.30.14/', '.m3u8'],
  ])('拒絕 %s', (url, message) => {
    expect(streamUrlError(url)).toContain(message);
  });

  it('將連結中的帳號密碼拆出，密碼可含 @ 與編碼字元', () => {
    expect(
      splitCredentials('rtsp://admin:p@ss%23@192.168.30.11:554/s1'),
    ).toEqual({
      url: 'rtsp://192.168.30.11:554/s1',
      username: 'admin',
      password: 'p@ss#',
    });
    expect(splitCredentials('rtsp://192.168.30.11/s1')).toEqual({
      url: 'rtsp://192.168.30.11/s1',
    });
  });

  it('依連結判斷協定，切換協定時保留位址與路徑', () => {
    expect(protocolOf('RTSP://a/b')?.label).toBe('RTSP');
    expect(protocolOf('https://a/b.m3u8')?.label).toBe('HLS');
    expect(withProtocol('rtsp://192.168.30.11/s1', 'rtmp')).toBe(
      'rtmp://192.168.30.11/s1',
    );
    expect(withProtocol('', 'srt')).toBe('srt://');
  });
});

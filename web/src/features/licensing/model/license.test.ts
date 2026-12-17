import { describe, expect, it } from 'vitest';
import {
  invalidLicense,
  readLicenseFile,
  requestFile,
  usageOf,
} from './license';

const host = 'a'.repeat(64);

describe('申請檔', () => {
  it('格式與後端一致：version 1 與主機識別碼', () => {
    expect(JSON.parse(requestFile(host))).toEqual({ version: 1, hostId: host });
  });
});

describe('讀取授權檔', () => {
  it('有 payload 與 signature 的檔案可送交伺服器驗證', () => {
    const file = JSON.stringify({ payload: 'eA==', signature: 'c2ln' });
    expect(readLicenseFile(file)).toEqual({
      ok: true,
      document: { payload: 'eA==', signature: 'c2ln' },
    });
  });

  it('格式錯誤或缺欄位回同一個錯誤', () => {
    const bad = [
      'not json',
      '{}',
      JSON.stringify({ payload: 'x', signature: '' }),
      JSON.stringify({ payload: 1, signature: 'c2ln' }),
      JSON.stringify({ payload: 'a'.repeat(2049), signature: 'c2ln' }),
    ];
    for (const text of bad)
      expect(readLicenseFile(text)).toEqual({
        ok: false,
        reason: invalidLicense,
      });
  });
});

describe('額度使用', () => {
  it('未授權、正常、接近上限、超過', () => {
    const grant = { version: 1, hostId: host, pointLimit: 100 };
    expect(usageOf(10, undefined).level).toBe('none');
    expect(usageOf(50, grant)).toMatchObject({ level: 'ok', percent: 50 });
    expect(usageOf(90, grant).level).toBe('near');
    expect(usageOf(101, grant).level).toBe('over');
  });
});

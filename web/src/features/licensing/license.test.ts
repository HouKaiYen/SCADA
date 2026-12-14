import { describe, expect, it } from 'vitest';
import {
  demoLicenseFile,
  invalidLicense,
  readLicenseFile,
  requestFile,
  usageOf,
} from './license';

const host = 'a'.repeat(64);
const other = 'b'.repeat(64);

describe('申請檔', () => {
  it('格式與後端一致：version 1 與主機識別碼', () => {
    expect(JSON.parse(requestFile(host))).toEqual({ version: 1, hostId: host });
  });
});

describe('讀取授權檔', () => {
  it('為這台主機簽發的授權檔可讀出點位額度', () => {
    const result = readLicenseFile(demoLicenseFile(host, 500), host);
    expect(result).toEqual({
      ok: true,
      grant: { version: 1, hostId: host, pointLimit: 500 },
    });
  });

  it('別台主機的授權檔被拒（換機需重新發證）', () => {
    expect(readLicenseFile(demoLicenseFile(other, 500), host)).toEqual({
      ok: false,
      reason: invalidLicense,
    });
  });

  it('格式錯誤、缺欄位、額度不合法都回同一個錯誤', () => {
    const bad = [
      'not json',
      '{}',
      JSON.stringify({ payload: 'x', signature: '' }),
      JSON.stringify({ payload: '!!!', signature: 'c2ln' }),
      demoLicenseFile(host, 0),
      JSON.stringify({ payload: 'a'.repeat(2049), signature: 'c2ln' }),
    ];
    for (const text of bad)
      expect(readLicenseFile(text, host)).toEqual({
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

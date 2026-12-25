import { describe, expect, it } from 'vitest';
import {
  daysToExpiry,
  describeTerms,
  formatRemaining,
  invalidLicense,
  readLicenseFile,
  usageOf,
} from './license';

const file = (content: object, signature = 'c2ln') =>
  JSON.stringify({ payload: btoa(JSON.stringify(content)), signature });

describe('讀取授權檔', () => {
  it('讀出額度與期限，供匯入前確認', () => {
    expect(readLicenseFile(file({ pointLimit: 500 }))).toMatchObject({
      ok: true,
      terms: { pointLimit: 500, expiresOn: null },
    });
    const result = readLicenseFile(
      file({ pointLimit: 1500, expiresOn: '2027-06-30' }),
    );
    expect(result.ok && describeTerms(result.terms)).toBe(
      '1,500 點、到 2027/06/30',
    );
  });

  it('格式錯誤、缺欄位或過長都說明不是授權檔', () => {
    for (const text of [
      'not json',
      '{}',
      file({ pointLimit: 10 }, ''),
      file({}),
      JSON.stringify({ payload: 1, signature: 'c2ln' }),
      JSON.stringify({ payload: 'a'.repeat(2049), signature: 'c2ln' }),
    ])
      expect(readLicenseFile(text)).toEqual({
        ok: false,
        reason: invalidLicense,
      });
  });
});

it('額度使用：未授權、正常、接近上限、超過', () => {
  expect(usageOf(10, null).level).toBe('none');
  expect(usageOf(50, 100)).toEqual({ level: 'ok', percent: 50 });
  expect(usageOf(92, 100).level).toBe('near');
  expect(usageOf(100, 100).level).toBe('near');
  expect(usageOf(101, 100).level).toBe('over');
});

it('到期前 30 天起提醒，永久授權不提醒', () => {
  const today = new Date(2027, 5, 1, 23, 59);
  expect(daysToExpiry('2027-07-01', today)).toBe(30);
  expect(daysToExpiry('2027-07-02', today)).toBeUndefined();
  expect(daysToExpiry('2027-06-01', today)).toBe(0);
  expect(daysToExpiry('2027-05-31', today)).toBeUndefined();
  expect(daysToExpiry(null, today)).toBeUndefined();
});

it('剩餘時間以小時與分顯示', () => {
  expect(formatRemaining(62 * 3600 + 300)).toBe('62 小時 5 分');
  expect(formatRemaining(599)).toBe('10 分');
  expect(formatRemaining(0)).toBe('1 分');
});

import { describe, expect, it } from 'vitest';
import { type LicenseStatus } from './license';
import { licenseNotices, licenseStateText } from './license-status';

const licensed = {
  pointLimit: 100,
  usedPoints: 10,
  expiresOn: null,
  expired: false,
  drivePresent: true,
  graceSeconds: null,
  trial: false,
  trialSeconds: null,
  foreignLicense: false,
} as unknown as LicenseStatus;
const today = new Date(2026, 0, 1);

describe('授權狀態與提醒', () => {
  it('正常授權沒有提醒', () => {
    expect(licenseStateText(licensed)).toBe('已授權');
    expect(licenseNotices(licensed, today)).toEqual([]);
  });

  it('超過額度時提醒要減少的點數', () => {
    expect(licenseNotices({ ...licensed, usedPoints: 103 }, today)).toEqual([
      '已啟用的點數超過授權，請減少 3 點或增加額度。',
    ]);
  });

  it('試用結束', () => {
    const ended = {
      ...licensed,
      pointLimit: null,
      trial: true,
      trialSeconds: 0,
    };
    expect(licenseStateText(ended)).toBe('試用已結束');
    expect(licenseNotices(ended, today)).toHaveLength(1);
  });
});

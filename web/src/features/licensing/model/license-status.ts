import {
  daysToExpiry,
  formatPoints,
  formatRemaining,
  type LicenseStatus,
  type Usage,
} from './license';

export const usageLevelText = {
  none: '未授權',
  ok: '正常',
  near: '接近上限',
  over: '超過額度',
} as const satisfies Record<Usage['level'], string>;

/** 需要處理的狀況與做法；沒有時為空。 */
export function licenseNotices(status: LicenseStatus, today: Date): string[] {
  const { pointLimit, usedPoints, expiresOn } = status;
  const found: string[] = [];
  if (status.trialSeconds === 0)
    found.push(
      '試用已結束，監控與控制已停止；可再次啟用試用，或插上授權隨身碟。工程設定仍可編輯。',
    );
  if (pointLimit === null) {
    if (status.foreignLicense)
      found.push('讀到的授權檔不屬於目前插著的隨身碟。');
    return found;
  }
  if (!status.drivePresent)
    found.push(
      `授權隨身碟已移除，還可正常使用 ${formatRemaining(status.graceSeconds)}，請插回隨身碟。`,
    );
  const days = daysToExpiry(expiresOn, today);
  if (status.expired)
    found.push('授權已到期，不能再啟用新的點位；已啟用的點位繼續運作。');
  else if (days !== undefined)
    found.push(
      days === 0
        ? '授權今天到期。'
        : `授權將在 ${days} 天後到期，請聯絡供應商。`,
    );
  if (usedPoints > pointLimit)
    found.push(
      `已啟用的點數超過授權，請減少 ${formatPoints(usedPoints - pointLimit)} 點或增加額度。`,
    );
  return found;
}

/** 授權狀態的簡短文字。 */
export function licenseStateText({
  trial,
  trialSeconds,
  pointLimit,
  expired,
}: LicenseStatus) {
  if (trial && trialSeconds === 0) return '試用已結束';
  if (trial && trialSeconds !== null) return '試用中';
  if (pointLimit === null) return '未授權';
  return expired ? '已到期' : '已授權';
}

import { daysToExpiry, formatRemaining } from './license';

/** 執行狀態：試用、授權隨身碟移除與到期；不適用的時間為 null。 */
export type RunStatus = {
  readonly running: boolean;
  readonly trialSeconds: number | null;
  readonly graceSeconds: number | null;
  /** 只提供給工程人員 */
  readonly expiresOn: string | null;
};

export type RunNotice = { readonly text: string; readonly urgent: boolean };

const soonSeconds = 600;

/** 全站提醒的內容；一切正常時為 undefined。只顯示最需要處理的一項。 */
export function runNotice(
  status: RunStatus,
  today: Date,
): RunNotice | undefined {
  const { trialSeconds, graceSeconds, expiresOn } = status;
  if (!status.running)
    return {
      text: '試用已結束，監控與控制已停止；請重新啟動軟體或插上授權隨身碟',
      urgent: true,
    };
  if (trialSeconds !== null)
    return trialSeconds <= soonSeconds
      ? {
          text: `試用即將結束，剩餘 ${formatRemaining(trialSeconds)}`,
          urgent: true,
        }
      : {
          text: `試用中，剩餘 ${formatRemaining(trialSeconds)}`,
          urgent: false,
        };
  if (graceSeconds !== null)
    return {
      text: `授權隨身碟已移除，還可使用 ${formatRemaining(graceSeconds)}`,
      urgent: true,
    };
  const days = daysToExpiry(expiresOn, today);
  if (days !== undefined)
    return {
      text: days === 0 ? '授權今天到期' : `授權將在 ${days} 天後到期`,
      urgent: false,
    };
  return undefined;
}

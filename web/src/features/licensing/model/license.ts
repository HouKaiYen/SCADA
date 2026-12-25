/**
 * 離線 USB 授權，格式與後端 /api/licensing 一致：
 * - 申請檔：{ version: 2, driveId }
 * - 授權檔：{ payload, signature }，payload 為 base64 的授權內容，signature 由伺服器以公鑰驗證，前端不驗。
 */
export type LicenseDocument = {
  readonly payload: string;
  readonly signature: string;
};

/** 插著的隨身碟；沒有自身序號、不能用來授權時 id 為 null。 */
export type LicenseDrive = {
  readonly id: string | null;
  readonly name: string;
};

export type LicenseStatus = {
  readonly usedPoints: number;
  /** null 表示沒有有效授權 */
  readonly pointLimit: number | null;
  /** 最後可用的日期（YYYY-MM-DD）；null 為永久 */
  readonly expiresOn: string | null;
  readonly expired: boolean;
  readonly driveId: string | null;
  readonly drivePresent: boolean;
  /** 授權隨身碟移除後，還能維持授權的秒數 */
  readonly graceSeconds: number;
  /** 讀到授權檔，但它綁定的隨身碟沒有插著 */
  readonly foreignLicense: boolean;
  readonly drives: readonly LicenseDrive[];
  /** 試用模式：沒有有效授權，或點數超過授權 */
  readonly trial: boolean;
  /** 試用剩餘秒數；開發版本不限制時為 null */
  readonly trialSeconds: number | null;
};

export type Terms = Pick<LicenseStatus, 'pointLimit' | 'expiresOn'>;

export type ReadResult =
  | {
      readonly ok: true;
      readonly document: LicenseDocument;
      readonly terms: Terms;
    }
  | { readonly ok: false; readonly reason: string };

export const invalidLicense =
  '這不是授權檔，或內容已損壞，請向供應商索取新的授權檔。';

const maxField = 2048;

/** 讀取授權檔與其中的額度、期限（供匯入前確認）；簽章與隨身碟由伺服器判斷。 */
export function readLicenseFile(text: string): ReadResult {
  try {
    const { payload, signature } = JSON.parse(text) as Partial<LicenseDocument>;
    if (
      typeof payload !== 'string' ||
      typeof signature !== 'string' ||
      !payload ||
      !signature ||
      payload.length > maxField ||
      signature.length > maxField
    )
      return { ok: false, reason: invalidLicense };
    const { pointLimit, expiresOn } = JSON.parse(atob(payload)) as Terms;
    if (typeof pointLimit !== 'number')
      return { ok: false, reason: invalidLicense };
    return {
      ok: true,
      document: { payload, signature },
      terms: { pointLimit, expiresOn: expiresOn ?? null },
    };
  } catch {
    return { ok: false, reason: invalidLicense };
  }
}

export const formatPoints = (points: number) => points.toLocaleString('en-US');

export const formatExpiry = (expiresOn: string | null) =>
  expiresOn === null ? '永久有效' : `到 ${expiresOn.replaceAll('-', '/')}`;

/** 例如「200 點、永久有效」。 */
export const describeTerms = ({ pointLimit, expiresOn }: Terms) =>
  `${formatPoints(pointLimit ?? 0)} 點、${formatExpiry(expiresOn)}`;

/** 剩餘時間，例如「62 小時 5 分」；不足 1 分鐘以 1 分計。 */
export function formatRemaining(seconds: number) {
  const minutes = Math.max(1, Math.ceil(seconds / 60));
  const hours = Math.floor(minutes / 60);
  return hours > 0 ? `${hours} 小時 ${minutes % 60} 分` : `${minutes} 分`;
}

const dayMs = 86_400_000;

/** 到期提醒：30 天內為剩餘天數（當天為 0），不需提醒時為 undefined。 */
export function daysToExpiry(expiresOn: string | null, today: Date) {
  if (expiresOn === null) return undefined;
  const [year, month, day] = expiresOn.split('-').map(Number);
  const days = Math.round(
    (Date.UTC(year!, month! - 1, day) -
      Date.UTC(today.getFullYear(), today.getMonth(), today.getDate())) /
      dayMs,
  );
  return days >= 0 && days <= 30 ? days : undefined;
}

export type Usage = {
  readonly percent: number;
  /** 'none' 沒有授權、'over' 超過、'near' 達 90%、'ok' 正常 */
  readonly level: 'none' | 'over' | 'near' | 'ok';
};

export function usageOf(used: number, limit: number | null): Usage {
  if (limit === null) return { percent: 0, level: 'none' };
  const percent = (used / limit) * 100;
  return {
    percent,
    level: used > limit ? 'over' : percent >= 90 ? 'near' : 'ok',
  };
}

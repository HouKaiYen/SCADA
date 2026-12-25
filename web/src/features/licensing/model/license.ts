import {
  pointsOnAddress,
  sourceUsers,
  type EquipmentData,
} from '@/features/equipment';

/**
 * 離線綁機授權，格式與後端 /api/licensing 一致：
 * - 申請檔：{ version: 1, hostId }
 * - 授權檔：{ payload, signature }，payload 為 base64 的 { version, hostId, pointLimit }，
 *   signature 為發證端對 payload 的 RSA-PSS 簽章（由伺服器以公鑰驗證，前端不驗）。
 */
export type LicenseGrant = {
  readonly version: number;
  readonly hostId: string;
  readonly pointLimit: number;
};

export type LicenseDocument = {
  readonly payload: string;
  readonly signature: string;
};

export type ReadResult =
  | { readonly ok: true; readonly document: LicenseDocument }
  | { readonly ok: false; readonly reason: string };

/** 後端只回一種錯誤，前端維持同一訊息，不透露是哪一項不符。 */
export const invalidLicense =
  '授權檔的簽章、內容或主機不符，請確認是為這台主機簽發的授權檔。';

const maxField = 2048;

/** 申請檔內容（交給發證端簽發授權）。 */
export const requestFile = (hostId: string) =>
  JSON.stringify({ version: 1, hostId }, null, 2);

/** 讀取授權檔並做前端可做的格式檢查；簽章、主機與額度由伺服器判斷。 */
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
    return { ok: true, document: { payload, signature } };
  } catch {
    return { ok: false, reason: invalidLicense };
  }
}

/**
 * 目前計入額度的數量：有點位使用（或作為小數位、倍率來源）的通訊位址，每個計 1 點。
 * 計算方式待販售方案確定，這裡只顯示。
 */
export const usedPoints = (data: EquipmentData) =>
  data.addresses.filter(
    (address) =>
      pointsOnAddress(address.id, data).length > 0 ||
      sourceUsers(address.id, data).length > 0,
  ).length;

export type Usage = {
  readonly used: number;
  readonly limit: number;
  readonly percent: number;
  /** 'none' 未授權、'over' 超過、'near' 達 90%、'ok' 正常 */
  readonly level: 'none' | 'over' | 'near' | 'ok';
};

export function usageOf(used: number, grant: LicenseGrant | undefined): Usage {
  const limit = grant?.pointLimit ?? 0;
  const percent = limit > 0 ? (used / limit) * 100 : 0;
  return {
    used,
    limit,
    percent,
    level: !grant
      ? 'none'
      : used > limit
        ? 'over'
        : percent >= 90
          ? 'near'
          : 'ok',
  };
}

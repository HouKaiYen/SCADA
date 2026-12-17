import { api, send, ServerError, ValidationError } from '@/shared/api';
import {
  invalidLicense,
  type LicenseDocument,
  type LicenseGrant,
} from '../model/license';

type Client = typeof api;

/** 後端未設定驗證公鑰（503）時的提示。 */
export const notConfigured =
  '伺服器尚未設定授權驗證公鑰，無法匯入授權檔，請聯絡供應商。';

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};

function toGrant(value: unknown): LicenseGrant {
  const body = record(value);
  return {
    version: Number(body.version),
    hostId: String(body.hostId),
    pointLimit: Number(body.pointLimit),
  };
}

/** 這台主機的識別碼（由伺服器計算，申請授權時交給發證端）。 */
export async function loadHostId(client: Client = api): Promise<string> {
  const body = record(await send(client.GET('/api/licensing/request')));
  if (typeof body.hostId !== 'string') throw new ServerError(500);
  return body.hostId;
}

/** 目前授權；尚未授權或授權已失效時為 undefined。 */
export async function loadGrant(
  client: Client = api,
): Promise<LicenseGrant | undefined> {
  const body = record(await send(client.GET('/api/licensing/status')));
  return body.active === false ? undefined : toGrant(body);
}

/** 匯入授權檔，回傳啟用後的授權；簽章、內容或主機不符時丟出 InvalidLicenseError。 */
export async function importLicense(
  document: LicenseDocument,
  client: Client = api,
): Promise<LicenseGrant> {
  try {
    return toGrant(
      await send(client.POST('/api/licensing/import', { body: document })),
    );
  } catch (error) {
    if (error instanceof ValidationError)
      throw new InvalidLicenseError(invalidLicense);
    if (error instanceof ServerError && error.status === 503)
      throw new InvalidLicenseError(notConfigured);
    throw error;
  }
}

/** 授權檔被拒或伺服器無法驗證；message 可直接顯示。 */
export class InvalidLicenseError extends Error {}

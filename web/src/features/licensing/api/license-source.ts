import { api, send } from '@/shared/api';
import type { LicenseDocument, LicenseStatus } from '../model/license';
import type { RunStatus } from '../model/run-status';

type Client = typeof api;

const fetchStatus = (client: Client) =>
  send(client.GET('/api/licensing/status'));

const seconds = (value: number | string | null) =>
  value === null ? null : Number(value);

const toStatus = (
  view: Awaited<ReturnType<typeof fetchStatus>>,
): LicenseStatus => ({
  usedPoints: Number(view.usedPoints),
  pointLimit: view.pointLimit === null ? null : Number(view.pointLimit),
  expiresOn: view.expiresOn,
  expired: view.expired,
  driveId: view.driveId,
  drivePresent: view.drivePresent,
  graceSeconds: Number(view.graceSeconds),
  foreignLicense: view.foreignLicense,
  drives: view.drives.map(({ id, name }) => ({ id, name })),
  trial: view.trial,
  trialSeconds: seconds(view.trialSeconds),
});

export async function loadLicenseStatus(client: Client = api) {
  return toStatus(await fetchStatus(client));
}

/** 全站提醒用的執行狀態。 */
export async function loadRunStatus(client: Client = api): Promise<RunStatus> {
  const view = await send(client.GET('/api/run-status'));
  return {
    running: view.running,
    trialSeconds: seconds(view.trialSeconds),
    graceSeconds: seconds(view.graceSeconds),
    expiresOn: view.expiresOn,
  };
}

/** 申請檔的下載位址；內容只有格式版本與隨身碟識別碼。 */
export const requestFileUrl = (driveId: string) =>
  `/api/licensing/request?driveId=${encodeURIComponent(driveId)}`;

/** 匯入授權檔，回傳啟用後的狀態；不符時伺服器說明原因，原授權不變。 */
export async function importLicense(
  document: LicenseDocument,
  client: Client = api,
) {
  return toStatus(
    await send(client.PUT('/api/licensing/license', { body: document })),
  );
}

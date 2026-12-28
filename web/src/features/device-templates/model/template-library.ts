import type { DeviceTemplate } from './device-template';

/** 存在系統裡的自製設定檔。 */
export type OwnTemplate = DeviceTemplate & {
  /** 修訂號，儲存與刪除時比對是否已被他人更新 */
  readonly revision: number;
};

/** 不與現有設定檔重複的名稱：重名時加上「(2)」「(3)」。 */
export function freeTemplateName(
  name: string,
  existing: readonly Pick<DeviceTemplate, 'name'>[],
): string {
  const taken = new Set(existing.map((item) => item.name));
  const base = name.trim();
  let result = base;
  for (let index = 2; taken.has(result); index++) result = `${base} (${index})`;
  return result;
}

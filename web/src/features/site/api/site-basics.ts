import { api, send } from '@/shared/api';

/** 歷史讀值的保存年數；有自己的修訂版本。 */
export type HistoryRetention = {
  readonly revision: number;
  readonly pointYears: number;
  /** 能源管理設備（電表與水表）的點位 */
  readonly energyYears: number;
};

export async function saveSiteName(name: string) {
  await send(api.PUT('/api/site/configuration/name', { body: { name } }));
}

export async function loadHistoryRetention() {
  return (await send(
    api.GET('/api/history-retention'),
  )) as unknown as HistoryRetention;
}

/** 縮短期限會永久刪除讀值，必須帶 confirmRemoval 才會儲存。 */
export async function saveHistoryRetention(
  value: HistoryRetention & { readonly confirmRemoval: boolean },
) {
  return (await send(
    api.PUT('/api/history-retention', { body: value }),
  )) as unknown as HistoryRetention;
}

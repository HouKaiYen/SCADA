import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';

export type ConfigVersion = {
  readonly id: string;
  readonly name: string;
  readonly note: string | null;
  /** auto 為退回前自動儲存 */
  readonly kind: 'manual' | 'auto';
  readonly savedBy: string;
  readonly savedAt: string;
  /** 是否能套用在目前的軟體 */
  readonly compatible: boolean;
};

/** 全部版本，由新到舊。 */
export const configVersionsQuery = queryOptions({
  queryKey: ['config-versions'],
  queryFn: async () => {
    const body: unknown = await send(api.GET('/api/config/versions'));
    return body as readonly ConfigVersion[];
  },
});

export const saveConfigVersion = (name: string, note: string) =>
  send(api.POST('/api/config/versions', { body: { name, note } }));

export const deleteConfigVersion = (id: string) =>
  send(api.DELETE('/api/config/versions/{id}', { params: { path: { id } } }));

/** 專案檔的下載位址：版本連同平面圖，供另一台主機匯入。 */
export const projectFileUrl = (id: string) => `/api/config/versions/${id}/file`;

/** 下載含攝影機密碼的專案檔，攝影機密碼以專案檔密碼加密。 */
export async function downloadProjectFile(
  version: ConfigVersion,
  password: string,
) {
  const content = await send(
    api.POST('/api/config/versions/{id}/file-exports', {
      params: { path: { id: version.id } },
      body: { password },
      parseAs: 'blob',
    }),
  );
  const link = document.createElement('a');
  link.href = URL.createObjectURL(content as Blob);
  link.download = `SCADA專案-${version.name.replace(/[\\/:*?"<>|]/g, '_')}.zip`;
  link.click();
  URL.revokeObjectURL(link.href);
}

export type ImportPasswords = {
  /** 匯出時設定的專案檔密碼 */
  readonly password?: string;
  /** 不帶攝影機密碼匯入其他設定 */
  readonly withoutPasswords?: boolean;
};

/** 把專案檔匯入成一個版本，不影響目前的設定；回傳版本名稱。 */
export async function importProjectFile(
  file: File,
  passwords: ImportPasswords = {},
): Promise<string> {
  const body: unknown = await send(
    api.POST('/api/config/version-imports', {
      // 檔案由 bodySerializer 以 multipart 送出，型別文件只描述了表單欄位
      body: { file } as never,
      bodySerializer: () => {
        const form = new FormData();
        form.append('file', file);
        if (passwords.password) form.append('password', passwords.password);
        if (passwords.withoutPasswords) form.append('withoutPasswords', 'true');
        return form;
      },
    }),
  );
  return (body as { name: string }).name;
}

/** 整份退回；伺服器會先自動存下目前狀態。 */
export const restoreConfigVersion = (versionId: string) =>
  send(api.POST('/api/config/restorations', { body: { versionId } }));

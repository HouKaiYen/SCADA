import { api, send } from '@/shared/api';

/** 目前全部設備點位的點表（Excel），也是匯入的填寫格式。 */
export const pointTableUrl = '/api/equipment/point-table';

export type PointTableChange = {
  readonly point: string;
  readonly added: boolean;
  /** 不同的欄位名稱；新增時為空 */
  readonly changes: readonly string[];
};

export type PointTablePreview = {
  readonly id: string;
  /** row 為檔案列號；與特定列無關時為 null */
  readonly problems: readonly {
    readonly row: number | null;
    readonly message: string;
  }[];
  readonly equipment: readonly {
    readonly name: string;
    readonly subsystem: string;
    readonly page: string | null;
    readonly added: boolean;
    readonly points: readonly PointTableChange[];
  }[];
  readonly newAddresses: number;
};

/** 上傳點表試跑：列出將新增與修改的內容與全部問題，不寫入資料。 */
export async function previewPointTable(
  file: File,
): Promise<PointTablePreview> {
  const body: unknown = await send(
    api.POST('/api/equipment/point-table-imports', {
      // 檔案由 bodySerializer 以 multipart 送出，型別文件只描述了表單欄位
      body: { file } as never,
      bodySerializer: () => {
        const form = new FormData();
        form.append('file', file);
        return form;
      },
    }),
  );
  return body as PointTablePreview;
}

/** 整批套用預覽過的點表。 */
export const applyPointTable = (id: string) =>
  send(
    api.PATCH('/api/equipment/point-table-imports/{id}', {
      params: { path: { id } },
      body: { status: 'applied' },
    }),
  );

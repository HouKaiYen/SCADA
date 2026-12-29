import { api, send, ServerError, ValidationError } from '@/shared/api';
import { hasPages, subsystems } from '@/features/subsystems';
import type { FloorPlan } from '../model/floor-plan';
import type { SitePage, SubsystemPages } from '../model/site-pages';

type Client = typeof api;

export type SiteConfig = {
  readonly pages: readonly SitePage[];
  readonly subsystemPages: SubsystemPages;
};

/** 伺服器上的案場配置：頁面、平面圖、子系統配置、啟用與順序，以及版本。 */
export type SiteSettings = SiteConfig & {
  /** 儲存時帶回伺服器，版本已被他人更新時被拒絕（409） */
  readonly revision: number;
  /** 案場名稱；未設定時為空字串 */
  readonly name?: string;
  readonly enabled: Readonly<Record<string, boolean>>;
  /** 子系統 id，依顯示順序 */
  readonly order: readonly string[];
};

const record = (value: unknown): Record<string, unknown> =>
  typeof value === 'object' && value !== null
    ? (value as Record<string, unknown>)
    : {};
const list = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);

/** 把伺服器回傳的內容轉成前端使用的樣子；格式不符視為伺服器錯誤。 */
export function toSiteSettings(body: unknown): SiteSettings {
  const data = record(body);
  if (typeof data.revision !== 'number') throw new ServerError(500);
  const plans = new Map<string, FloorPlan>(
    list(data.plans).map((item) => {
      const { id, name, width, height } = record(item);
      const plan = {
        id: String(id),
        name: String(name),
        width: Number(width),
        height: Number(height),
      };
      return [plan.id, plan];
    }),
  );
  const pages: SitePage[] = list(data.pages).map((item) => {
    const { id, name, planId, kind } = record(item);
    return {
      ...(kind === 'board' && { kind: 'board' as const }),
      id: String(id),
      name: String(name),
      plan: typeof planId === 'string' ? (plans.get(planId) ?? null) : null,
    };
  });
  const rows = list(data.subsystems).map(record);
  const known = new Set<string>(subsystems.map(({ id }) => id));
  const used = rows.filter((row) => known.has(String(row.id)));
  return {
    revision: data.revision,
    name: typeof data.name === 'string' ? data.name : '',
    pages,
    order: used.map((row) => String(row.id)),
    enabled: Object.fromEntries(
      used.map((row) => [String(row.id), row.enabled === true]),
    ),
    subsystemPages: Object.fromEntries(
      used.map((row) => [String(row.id), list(row.pageIds).map(String)]),
    ),
  };
}

/** 讀取案場配置。 */
export async function loadSiteSettings(
  client: Client = api,
): Promise<SiteSettings> {
  return toSiteSettings(await send(client.GET('/api/site/configuration')));
}

/**
 * 儲存整份案場配置（頁面名稱去除前後空白）；回傳伺服器儲存後的內容。
 * 取消使用已有圖控版面的頁面時，使用者確認後才帶 `removeLayouts`。
 */
export async function saveSiteSettings(
  draft: SiteSettings,
  client: Client = api,
  removeLayouts = false,
): Promise<SiteSettings> {
  const body = {
    ...(removeLayouts && { removeLayouts }),
    revision: draft.revision,
    pages: draft.pages.map((page) => ({
      id: page.id,
      name: page.name.trim(),
      planId: page.plan?.id ?? null,
      kind: page.kind ?? 'plan',
    })),
    subsystems: draft.order.map((id) => ({
      id,
      enabled: draft.enabled[id] === true,
      pageIds: hasPages(id) ? [...(draft.subsystemPages[id] ?? [])] : [],
    })),
  };
  return toSiteSettings(
    await send(client.PUT('/api/site/configuration', { body })),
  );
}

/** 圖檔網址；圖檔以識別碼為鍵、內容不變，瀏覽器可長期快取。 */
export const planSrc = (planId: string) => `/api/site/plans/${planId}`;

const maxPlanBytes = 20 * 1024 * 1024;
const planTypes = ['image/png', 'image/jpeg'];
export const planAccept = planTypes.join(',');

/** 上傳平面圖；先在前端擋下明顯不符的檔案，伺服器依檔案內容再檢查一次。 */
export async function uploadPlan(
  file: File,
  client: Client = api,
): Promise<{ ok: true; plan: FloorPlan } | { ok: false; error: string }> {
  if (!planTypes.includes(file.type))
    return {
      ok: false,
      error: '只支援 PNG、JPG 圖檔，CAD 圖或 PDF 請先轉成圖片。',
    };
  if (file.size > maxPlanBytes)
    return { ok: false, error: '圖檔超過 20 MB，請先縮小。' };
  try {
    const body = record(
      await send(
        client.POST('/api/site/plans', {
          // 圖檔由 bodySerializer 以 multipart 送出，型別文件只描述了表單欄位
          body: { file } as never,
          bodySerializer: () => {
            const form = new FormData();
            form.append('file', file);
            return form;
          },
        }),
      ),
    );
    return {
      ok: true,
      plan: {
        id: String(body.id),
        name: String(body.name),
        width: Number(body.width),
        height: Number(body.height),
      },
    };
  } catch (error) {
    if (error instanceof ValidationError)
      return {
        ok: false,
        error:
          error.fieldErrors.file?.[0] ?? '無法讀取這個圖檔，檔案可能已損壞。',
      };
    throw error;
  }
}

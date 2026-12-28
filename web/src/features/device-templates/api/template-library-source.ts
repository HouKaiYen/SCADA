import { queryOptions } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { DeviceTemplate, TemplatePoint } from '../model/device-template';
import type { OwnTemplate } from '../model/template-library';
import { fromSettingsBody, toSettingsBody } from '../model/template-settings';

type Client = typeof api;
type Nullable<T> = { readonly [K in keyof T]: T[K] | null };
type ApiPoint = Nullable<Omit<TemplatePoint, 'offset' | 'settings'>> & {
  readonly settings?: unknown;
  readonly address: number;
};
type ApiTemplate = Nullable<Omit<OwnTemplate, 'points'>> & {
  readonly points: readonly ApiPoint[];
};

/** 伺服器以 null 表示未填；畫面與設定檔以省略表示。 */
const present = <T extends object>(value: T) =>
  Object.fromEntries(
    Object.entries(value).filter(([, item]) => item !== null && item !== false),
  );

const toOwn = ({ points, ...item }: ApiTemplate): OwnTemplate =>
  ({
    ...present(item),
    points: points.map(({ address, settings, ...point }) => ({
      ...present(point),
      offset: address,
      ...(settings != null && { settings: fromSettingsBody(settings) }),
    })),
  }) as unknown as OwnTemplate;

export async function loadOwnTemplates(client: Client = api) {
  const body: unknown = await send(client.GET('/api/device-templates'));
  return (body as ApiTemplate[]).map(toOwn);
}

export const ownTemplatesQuery = queryOptions({
  queryKey: ['device-templates'],
  queryFn: () => loadOwnTemplates(),
});

/** 新增（修訂號 0）或修改自製設定檔。 */
export async function saveOwnTemplate(
  { id, points, ...template }: DeviceTemplate & { readonly revision: number },
  client: Client = api,
): Promise<OwnTemplate> {
  const body: unknown = await send(
    client.PUT('/api/device-templates/{id}', {
      params: { path: { id } },
      body: {
        ...template,
        points: points.map(({ offset, settings, ...point }) => ({
          ...point,
          address: offset,
          ...(settings && { settings: toSettingsBody(settings) }),
        })),
      } as never,
    }),
  );
  return toOwn(body as ApiTemplate);
}

export const deleteOwnTemplate = (
  { id, revision }: Pick<OwnTemplate, 'id' | 'revision'>,
  client: Client = api,
) =>
  send(
    client.DELETE('/api/device-templates/{id}', {
      params: { path: { id }, query: { revision } },
    }),
  );

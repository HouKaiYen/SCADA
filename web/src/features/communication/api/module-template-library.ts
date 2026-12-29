import { queryOptions, useQuery, useQueryClient } from '@tanstack/react-query';
import { api, send } from '@/shared/api';
import type { Area } from '../model/address';
import type { ModuleTemplate } from '../model/module-template-file';

export type StoredModuleTemplate = ModuleTemplate & {
  id: string;
  revision: number;
};
const list = () => send(api.GET('/api/communication-module-templates'));
type View = Awaited<ReturnType<typeof list>>[number];

function fromView(view: View): StoredModuleTemplate {
  const base = {
    id: view.id!,
    revision: Number(view.revision),
    name: view.name!,
    addresses: view.addresses!.map((item) => ({
      area: item.area as Area,
      offset: Number(item.offset),
      note: item.note!,
    })),
  };
  return view.protocol === 'bacnet'
    ? { ...base, protocol: 'bacnet', roundPauseMs: Number(view.roundPauseMs) }
    : {
        ...base,
        protocol: 'modbus',
        registerBlock: Number(view.registerBlock),
        coilBlock: Number(view.coilBlock),
      };
}

export const moduleTemplateQuery = queryOptions({
  queryKey: ['communication-module-templates'],
  queryFn: async () => (await list()).map(fromView),
});

const empty: StoredModuleTemplate[] = [];

export function useModuleTemplateLibrary() {
  const query = useQuery(moduleTemplateQuery);
  const client = useQueryClient();
  const items = query.data ?? empty;

  async function save({ id, ...body }: StoredModuleTemplate) {
    const view = await send(
      api.PUT('/api/communication-module-templates/{id}', {
        params: { path: { id } },
        body: {
          ...body,
          registerBlock: body.protocol === 'modbus' ? body.registerBlock : null,
          coilBlock: body.protocol === 'modbus' ? body.coilBlock : null,
          roundPauseMs: body.protocol === 'bacnet' ? body.roundPauseMs : null,
          addresses: [...body.addresses],
        },
      }),
    );
    const saved = fromView(view);
    client.setQueryData(moduleTemplateQuery.queryKey, (current) =>
      [...(current ?? []).filter((item) => item.id !== id), saved].sort(
        (a, b) => a.name.localeCompare(b.name, 'zh-Hant'),
      ),
    );
    return saved;
  }

  async function remove({ id, revision }: StoredModuleTemplate) {
    await send(
      api.DELETE('/api/communication-module-templates/{id}', {
        params: { path: { id }, query: { revision } },
      }),
    );
    client.setQueryData(moduleTemplateQuery.queryKey, (current) =>
      (current ?? []).filter((item) => item.id !== id),
    );
  }

  return { query, items, save, remove };
}

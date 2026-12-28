import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  deleteOwnTemplate,
  ownTemplatesQuery,
  saveOwnTemplate,
} from '../api/template-library-source';
import { builtInTemplates } from '../model/built-in-templates';
import type { DeviceTemplate } from '../model/device-template';
import { parseTemplateFile } from '../model/device-template-file';
import { freeTemplateName, type OwnTemplate } from '../model/template-library';

const none: readonly OwnTemplate[] = [];

/** 內建與自製的設定檔，以及自製設定檔的儲存、匯入與刪除。 */
export function useTemplateLibrary() {
  const queryClient = useQueryClient();
  const query = useQuery(ownTemplatesQuery);
  const own = query.data ?? none;
  const replace = (change: (items: readonly OwnTemplate[]) => OwnTemplate[]) =>
    queryClient.setQueryData(ownTemplatesQuery.queryKey, (items) =>
      change(items ?? none),
    );

  async function save(template: DeviceTemplate & { revision: number }) {
    const saved = await saveOwnTemplate(template);
    replace((items) =>
      [...items.filter(({ id }) => id !== saved.id), saved].sort((a, b) =>
        a.name.localeCompare(b.name, 'zh-Hant'),
      ),
    );
    return saved;
  }

  return {
    own,
    query,
    /** 名稱已被使用時加上編號 */
    freeName: (name: string) =>
      freeTemplateName(name, [...builtInTemplates, ...own]),
    save,
    /** 讀取設定檔並存進系統；檔案有問題或伺服器拒絕時丟出原因。 */
    async importFile(file: File) {
      const parsed = parseTemplateFile(await file.text(), () =>
        crypto.randomUUID(),
      );
      if (!parsed.ok)
        throw new Error(`${file.name}：${parsed.problems.join('；')}`);
      // 以最新的清單避開重名
      const items = await queryClient.fetchQuery(ownTemplatesQuery);
      return save({
        ...parsed.template,
        name: freeTemplateName(parsed.template.name, [
          ...builtInTemplates,
          ...items,
        ]),
        revision: 0,
      });
    },
    async remove(template: OwnTemplate) {
      await deleteOwnTemplate(template);
      replace((items) => items.filter(({ id }) => id !== template.id));
    },
  };
}

export type TemplateLibrary = ReturnType<typeof useTemplateLibrary>;

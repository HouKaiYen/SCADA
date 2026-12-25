import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useRef, useState } from 'react';
import { deleteGroup, groupsQuery, saveGroup } from '../api/virtual-button-api';
import type { ControlGroup } from '../model/virtual-button';

type GroupWrite = { readonly group: ControlGroup; readonly remove?: true };

/**
 * 讀取與儲存群組，修改立即生效。連續修改依序送出，每次接在自己上一次的修訂號之後；
 * 他人已修改時停下並重新讀取。
 */
export function useGroups() {
  const client = useQueryClient();
  const list = useQuery(groupsQuery);
  // 還沒存完的內容先顯示在畫面上
  const [drafts, setDrafts] = useState<readonly ControlGroup[]>([]);
  const saved = useRef(new Map<string, number>());
  const write = useMutation({
    scope: { id: groupsQuery.queryKey[0] },
    mutationFn: async ({ group, remove }: GroupWrite) => {
      let revision = group.revision;
      for (
        let next = saved.current.get(`${group.id}:${revision}`);
        next !== undefined;
        next = saved.current.get(`${group.id}:${revision}`)
      )
        revision = next;
      if (remove) return deleteGroup(group.id, revision);
      const stored = await saveGroup({ ...group, revision });
      saved.current.set(`${group.id}:${revision}`, stored.revision);
      return stored;
    },
    onSettled: async (_result, _error, { group }) => {
      await client.invalidateQueries({ queryKey: groupsQuery.queryKey });
      setDrafts((items) => items.filter((item) => item !== group));
    },
  });
  const stored = list.data ?? [];
  const groups = [
    ...stored.map((item) => drafts.find(({ id }) => id === item.id) ?? item),
    ...drafts.filter(({ id }) => !stored.some((item) => item.id === id)),
  ];
  return {
    list,
    groups,
    write,
    change(group: ControlGroup) {
      setDrafts((items) => [
        ...items.filter(({ id }) => id !== group.id),
        group,
      ]);
      write.mutate({ group });
    },
  };
}

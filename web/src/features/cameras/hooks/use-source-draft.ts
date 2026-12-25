import { useQueryClient, type QueryKey } from '@tanstack/react-query';
import { useState } from 'react';
import { ConflictError, NotFoundError, saveFailure } from '@/shared/api';
import { adoptLatest, type SaveResult } from '../api/save-each';
import type { VideoSource } from '../model/cameras';
import { streamUrlError } from '../model/stream-source';

type Draft<T> = Pick<SaveResult<T>, 'base' | 'items'>;

/** 一組影像來源的編輯草稿：未編輯時跟著伺服器，編輯後保留到儲存成功。 */
export function useSourceDraft<T extends VideoSource>({
  saved,
  queryKey,
  read,
  save,
  onDirtyChange,
}: {
  saved: readonly T[];
  queryKey: QueryKey;
  /** 重新讀取伺服器最新內容 */
  read: () => Promise<readonly T[]>;
  save: (base: readonly T[], items: readonly T[]) => Promise<SaveResult<T>>;
  onDirtyChange: (dirty: boolean) => void;
}) {
  const client = useQueryClient();
  const [draft, setDraft] = useState<Draft<T>>();
  const [saving, setSaving] = useState(false);
  const items = draft?.items ?? saved;

  function update(change: (current: readonly T[]) => readonly T[]) {
    setDraft((current) => ({
      base: current?.base ?? saved,
      items: change(current?.items ?? saved),
    }));
    onDirtyChange(true);
  }

  /** 儲存成功回傳 undefined，否則回傳說明與要選取的項目。 */
  async function submit(): Promise<
    { message: string; id?: string } | undefined
  > {
    const invalid = items.filter(({ url }) => url && streamUrlError(url));
    if (invalid.length)
      return {
        id: invalid[0].id,
        message: `尚未儲存，請修正影像連結：${invalid.map(({ name }) => name).join('、')}。`,
      };
    if (!draft) return undefined;
    setSaving(true);
    try {
      const result = await save(draft.base, draft.items);
      client.setQueryData(queryKey, result.base);
      if (!result.failed) {
        setDraft(undefined);
        onDirtyChange(false);
        return undefined;
      }
      const { item, error } = result.failed;
      setDraft(result);
      // 他人持有編輯登記：保留修改，不換成伺服器內容
      if (
        !(error instanceof ConflictError || error instanceof NotFoundError) ||
        (error instanceof ConflictError && error.code === 'lockedByOther')
      )
        return {
          id: item.id,
          message: `「${item.name}」尚未儲存：${saveFailure(error)}`,
        };
      // 新項目的編號剛好被別人用掉，重送就會取得下一個編號
      if (item.revision === 0 && error instanceof ConflictError)
        return {
          id: item.id,
          message: `「${item.name}」尚未儲存，請再按一次儲存。`,
        };
      const latest = await read();
      const found = latest.find(({ id }) => id === item.id);
      setDraft(adoptLatest(result, item.id, found));
      return {
        id: found?.id,
        message: found
          ? `「${item.name}」已被其他人修改，已換成最新內容，請確認後再儲存。`
          : `「${item.name}」已被其他人刪除，請確認後再儲存。`,
      };
    } catch (error) {
      return { message: `尚未儲存：${saveFailure(error)}` };
    } finally {
      setSaving(false);
    }
  }

  return { items, update, submit, saving };
}

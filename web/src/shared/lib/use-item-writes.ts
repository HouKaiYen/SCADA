import {
  useMutation,
  useQueryClient,
  type QueryKey,
} from '@tanstack/react-query';
import { useState } from 'react';
import { isStale } from '@/shared/api';

/**
 * 有版次的清單項目（排程、連動規則）寫入流程：尚未存到伺服器的新項目、失敗原因、
 * 結果提示，以及他人改過後的重新讀取。
 */
export function useItemWrites<T extends { readonly id: string }>({
  invalidates,
  savedKey,
  describeFailure,
}: {
  /** 每次寫入後要重新讀取的查詢 */
  invalidates: readonly QueryKey[];
  /** 伺服器已保存項目清單的查詢 */
  savedKey: QueryKey;
  describeFailure: (error: unknown) => string;
}) {
  const client = useQueryClient();
  const [pending, setPending] = useState<readonly T[]>([]);
  const [notice, setNotice] = useState('');
  const [failure, setFailure] = useState<{ id: string; text: string }>();
  // 他人改過的項目重新讀取後，編輯畫面整個換成伺服器的內容
  const [reloads, setReloads] = useState(0);
  const write = useMutation({
    mutationFn: (action: () => Promise<unknown>) => action(),
    onSettled: () =>
      Promise.all(
        invalidates.map((queryKey) => client.invalidateQueries({ queryKey })),
      ),
  });
  const discard = (id: string) =>
    setPending((items) => items.filter((item) => item.id !== id));

  /** 送出寫入；失敗時在該項目旁顯示原因，並回傳錯誤 */
  async function send(id: string, action: () => Promise<unknown>) {
    setFailure(undefined);
    setNotice('');
    try {
      await write.mutateAsync(action);
      return undefined;
    } catch (error) {
      setFailure({ id, text: describeFailure(error) });
      if (isStale(error)) {
        discard(id);
        setReloads((count) => count + 1);
      }
      return { error };
    } finally {
      // 已存到伺服器的新項目改由清單提供
      const saved = client.getQueryData<readonly T[]>(savedKey) ?? [];
      setPending((items) =>
        items.filter(({ id }) => !saved.some((item) => item.id === id)),
      );
    }
  }

  /** 移除項目；尚未存到伺服器的不需要 `erase`。刪除失敗時回傳 false。 */
  async function remove(id: string, erase?: () => Promise<unknown>) {
    if (erase && (await send(id, erase))) return false;
    discard(id);
    return true;
  }

  return {
    pending,
    add: (next: T) => setPending((items) => [...items, next]),
    notice,
    setNotice,
    failure,
    clearFailure: () => setFailure(undefined),
    reloads,
    busy: write.isPending,
    send,
    remove,
  };
}

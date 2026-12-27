type Item = { readonly id: string; readonly name: string };

export type SaveResult<T> = {
  /** 已存到伺服器的內容 */
  readonly base: readonly T[];
  /** 畫面上的內容；失敗與還沒送出的仍是使用者的修改 */
  readonly items: readonly T[];
  readonly failed?: { readonly item: T; readonly error: unknown };
};

export type Draft<T> = Pick<SaveResult<T>, 'base' | 'items'>;

/**
 * 逐一儲存有變更的項目，先刪除再新增修改，讓空出的編號可以重用。
 * 中途失敗就停下；已成功的部分更新修訂號，再按一次儲存只會送出剩下的。
 */
export async function saveEach<T extends Item>(
  base: readonly T[],
  items: readonly T[],
  {
    put,
    remove,
  }: {
    put: (item: T) => Promise<T>;
    remove?: (item: T) => Promise<void>;
  },
): Promise<SaveResult<T>> {
  let saved = base;
  let shown = items;
  const removed = base.filter(
    ({ id }) => !items.some((item) => item.id === id),
  );
  const changed = items.filter((item) => !base.includes(item));
  for (const item of [...removed, ...changed]) {
    try {
      if (removed.includes(item)) {
        await remove?.(item);
        saved = saved.filter(({ id }) => id !== item.id);
      } else {
        const result = await put(item);
        shown = shown.map((other) => (other.id === item.id ? result : other));
        saved = saved.some(({ id }) => id === item.id)
          ? saved.map((other) => (other.id === item.id ? result : other))
          : [...saved, result];
      }
    } catch (error) {
      return { base: saved, items: shown, failed: { item, error } };
    }
  }
  return { base: saved, items: shown };
}

/** 儲存途中又修改的項目保留使用者的內容，只接上新的修訂號；其他換成已存好的。 */
export function carryEdits<T extends Item & { readonly revision: number }>(
  { base, items }: SaveResult<T>,
  sent: readonly T[],
  current: readonly T[],
): Draft<T> {
  const stored = new Map(items.map((item) => [item.id, item]));
  return {
    base,
    items: current.map((item) => {
      const result = stored.get(item.id);
      if (!result) return item;
      return sent.includes(item)
        ? result
        : { ...item, revision: result.revision };
    }),
  };
}

/** 項目被別人改過時換成伺服器最新的內容，其他項目的修改保留。 */
export function adoptLatest<T extends Item>(
  { base, items }: Draft<T>,
  id: string,
  latest: T | undefined,
): Draft<T> {
  const adopt = (list: readonly T[]) =>
    latest === undefined
      ? list.filter((item) => item.id !== id)
      : list.some((item) => item.id === id)
        ? list.map((item) => (item.id === id ? latest : item))
        : [...list, latest];
  return { base: adopt(base), items: adopt(items) };
}

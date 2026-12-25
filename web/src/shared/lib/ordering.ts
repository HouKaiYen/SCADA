/** 依儲存的順序排列；未列在其中的項目維持原順序排在最後。 */
export function sortByOrder<T>(
  items: readonly T[],
  order: readonly string[],
  idOf: (item: T) => string,
): T[] {
  const rank = (item: T) => {
    const index = order.indexOf(idOf(item));
    return index < 0 ? order.length : index;
  };
  return [...items].sort((a, b) => rank(a) - rank(b));
}

/** 將 id 移到 index 的位置，其餘順序不變。 */
export function moveTo(
  ids: readonly string[],
  id: string,
  index: number,
): string[] {
  const rest = ids.filter((item) => item !== id);
  return [...rest.slice(0, index), id, ...rest.slice(index)];
}

/** 圖控頁面一個點位的最新讀值；version 為固定六位小數的 UTC 字串，可用字串順序比較。 */
export type PageSample = {
  readonly pointId: string;
  readonly value: number | null;
  readonly quality: string;
  readonly sampledAt: string;
  readonly version: string | null;
  /** 多位元組合未定義時的組合位元（例如 0110）；此時品質為不可判定、沒有數值。 */
  readonly bits?: string | null;
};

/** 伺服器推送的 PagePointSamplesChanged 內容。 */
export type PageChanges = {
  readonly page: string;
  readonly changes: readonly PageSample[];
};

const isNewer = (incoming: string | null, current: string | null) =>
  incoming !== null && (current === null || incoming > current);

/**
 * 把推送的變更合併進頁面快照：只套用同一頁、快照中有的點位、版本嚴格較新的變更，
 * 避免較舊的資料覆蓋較新的資料。沒有任何變更時回傳原陣列。
 */
export function mergePageChanges(
  snapshot: readonly PageSample[],
  page: string,
  update: PageChanges,
): readonly PageSample[] {
  if (update.page !== page) return snapshot;
  const latest = new Map<string, PageSample>();
  for (const change of update.changes) {
    const previous = latest.get(change.pointId);
    if (!previous || isNewer(change.version, previous.version))
      latest.set(change.pointId, change);
  }

  let changed = false;
  const merged = snapshot.map((current) => {
    const change = latest.get(current.pointId);
    if (!change || !isNewer(change.version, current.version)) return current;
    changed = true;
    return change;
  });
  return changed ? merged : snapshot;
}

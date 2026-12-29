/** 單次匯出的筆數上限；超過時不產生不完整的檔案。 */
export const exportLimit = 100_000;

export class ExportLimitError extends Error {
  constructor() {
    super('超過匯出上限');
    this.name = 'ExportLimitError';
  }
}

export type ExportBatch<T, C> = {
  readonly items: readonly T[];
  /** 下一批的游標；沒有下一批時省略或為 null */
  readonly next?: C | null;
};

/**
 * 以分批 API 依序讀到底。任何一批失敗、取消或超過上限都整個失敗，不回傳部分結果。
 * `key` 用來去除相鄰批次的重複紀錄。
 */
export async function collectRecords<T, C>({
  load,
  key,
  signal,
  onProgress,
  limit = exportLimit,
}: {
  load: (
    cursor: C | undefined,
    signal: AbortSignal,
  ) => Promise<ExportBatch<T, C>>;
  key?: (item: T) => string;
  signal: AbortSignal;
  onProgress?: (count: number) => void;
  limit?: number;
}): Promise<T[]> {
  const found: T[] = [];
  const seen = new Set<string>();
  let cursor: C | undefined;
  for (;;) {
    signal.throwIfAborted();
    const page = await load(cursor, signal);
    signal.throwIfAborted();
    let added = 0;
    for (const item of page.items) {
      if (key) {
        const id = key(item);
        if (seen.has(id)) continue;
        seen.add(id);
      }
      found.push(item);
      added += 1;
    }
    if (found.length > limit) throw new ExportLimitError();
    onProgress?.(found.length);
    if (page.next === undefined || page.next === null) return found;
    if (!added && page.next === cursor)
      throw new Error('分批讀取沒有前進，無法取得完整結果');
    cursor = page.next;
  }
}

/** 匯出的時間範圍：固定以按下匯出的時間為上限，讀取期間的新紀錄不會混入。 */
export function exportRange(at: Date, from?: string, to?: string) {
  const end = to && Date.parse(to) < at.getTime() ? to : at.toISOString();
  return { to: end, empty: !!from && Date.parse(from) >= Date.parse(end) };
}

/**
 * ISO 時間加 1 微秒（資料庫的最小單位）。用於只支援「早於某時間」的 API：
 * 以上一批最舊的時間加 1 微秒再查，同一時刻的其他紀錄不會遺漏。
 */
export function addMicrosecond(iso: string) {
  const match = /^([^.]*?T\d\d:\d\d:\d\d)(?:\.(\d+))?(Z|[+-]\d\d:\d\d)$/.exec(
    iso,
  );
  if (!match) throw new Error('無法解析時間：' + iso);
  const [, seconds, fraction = '', zone] = match;
  const micro = Number(fraction.padEnd(6, '0').slice(0, 6)) + 1;
  const whole = new Date(
    Date.parse(`${seconds}${zone}`) + Math.floor(micro / 1_000_000) * 1000,
  );
  return `${whole.toISOString().slice(0, 19)}.${String(micro % 1_000_000).padStart(6, '0')}+00:00`;
}

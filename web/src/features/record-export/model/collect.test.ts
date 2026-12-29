import { describe, expect, it, vi } from 'vitest';
import {
  addMicrosecond,
  collectRecords,
  exportLimit,
  exportRange,
  ExportLimitError,
} from './collect';

const pages = (sizes: number[]) => {
  const load = vi.fn((cursor: number | undefined) => {
    const page = cursor ?? 0;
    const start = sizes.slice(0, page).reduce((sum, size) => sum + size, 0);
    return Promise.resolve({
      items: Array.from({ length: sizes[page]! }, (_, i) => start + i),
      next: page + 1 < sizes.length ? page + 1 : null,
    });
  });
  return load;
};
const signal = new AbortController().signal;

describe('逐批讀取全部結果', () => {
  it('依序讀到沒有下一批，並回報已讀筆數', async () => {
    const load = pages([200, 150]);
    const progress = vi.fn();
    const items = await collectRecords({ load, signal, onProgress: progress });
    expect(items).toEqual(Array.from({ length: 350 }, (_, i) => i));
    expect(progress.mock.calls).toEqual([[200], [350]]);
  });

  it('相鄰批次重複的紀錄只留一筆', async () => {
    const items = await collectRecords({
      load: (cursor: number | undefined) =>
        Promise.resolve(
          cursor ? { items: ['b', 'c'] } : { items: ['a', 'b'], next: 1 },
        ),
      key: (item) => item,
      signal,
    });
    expect(items).toEqual(['a', 'b', 'c']);
  });

  it('超過上限時停止讀取並回報', async () => {
    expect(exportLimit).toBe(100_000);
    const load = pages([2, 2, 2]);
    await expect(
      collectRecords({ load, signal, limit: 3 }),
    ).rejects.toBeInstanceOf(ExportLimitError);
    expect(load).toHaveBeenCalledTimes(2);
  });

  it('剛好等於上限可以匯出', async () => {
    await expect(
      collectRecords({ load: pages([2, 1]), signal, limit: 3 }),
    ).resolves.toHaveLength(3);
  });

  it('取消後不再讀下一批', async () => {
    const abort = new AbortController();
    const load = pages([2, 2, 2]);
    await expect(
      collectRecords({
        load,
        signal: abort.signal,
        onProgress: () => abort.abort(),
      }),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('中途失敗時整個失敗，不回傳部分結果', async () => {
    await expect(
      collectRecords({
        load: (cursor: number | undefined) =>
          cursor
            ? Promise.reject(new Error('中斷'))
            : Promise.resolve({ items: [1], next: 1 }),
        signal,
      }),
    ).rejects.toThrow('中斷');
  });

  it('游標沒有前進時失敗，避免無窮迴圈或漏資料', async () => {
    await expect(
      collectRecords({
        load: () => Promise.resolve({ items: [1], next: 'same' }),
        key: String,
        signal,
      }),
    ).rejects.toThrow();
  });
});

describe('固定匯出範圍', () => {
  const at = new Date('2026-12-27T02:00:00.000Z');

  it('沒有結束時間或結束時間在之後時，以按下匯出的時間為上限', () => {
    expect(exportRange(at)).toEqual({ to: at.toISOString(), empty: false });
    expect(exportRange(at, undefined, '2027-01-01T00:00:00Z').to).toBe(
      at.toISOString(),
    );
  });

  it('較早的結束時間維持不變；開始時間在上限之後時沒有資料', () => {
    expect(exportRange(at, undefined, '2026-12-01T00:00:00Z').to).toBe(
      '2026-12-01T00:00:00Z',
    );
    expect(exportRange(at, '2026-12-28T00:00:00Z').empty).toBe(true);
  });

  it('時間字串加 1 微秒不遺失精度', () => {
    expect(addMicrosecond('2026-12-27T02:00:00.123456+00:00')).toBe(
      '2026-12-27T02:00:00.123457+00:00',
    );
    expect(addMicrosecond('2026-12-27T10:00:00.999999+08:00')).toBe(
      '2026-12-27T02:00:01.000000+00:00',
    );
    expect(addMicrosecond('2026-12-27T02:00:00Z')).toBe(
      '2026-12-27T02:00:00.000001+00:00',
    );
  });
});

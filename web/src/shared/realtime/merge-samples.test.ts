import { describe, expect, it } from 'vitest';
import { mergePageChanges, type PageSample } from './merge-samples';

const sample = (
  pointId: string,
  value: number | null,
  version: string | null,
): PageSample => ({
  pointId,
  value,
  quality: 'good',
  sampledAt: version ?? '',
  version,
});

describe('mergePageChanges', () => {
  const snapshot = [
    sample('a', 1, '2026-12-17T01:00:00.000001Z'),
    sample('b', 5, null),
  ];

  it('只套用版本較新的變更，較舊與重複的忽略', () => {
    const merged = mergePageChanges(snapshot, 'lighting-3f', {
      page: 'lighting-3f',
      changes: [
        sample('a', 0, '2026-12-17T01:00:00.000000Z'),
        sample('a', 1, '2026-12-17T01:00:00.000001Z'),
        sample('b', 7, '2026-12-17T01:00:05.000000Z'),
      ],
    });
    expect(merged).toEqual([
      sample('a', 1, '2026-12-17T01:00:00.000001Z'),
      sample('b', 7, '2026-12-17T01:00:05.000000Z'),
    ]);
  });

  it('微秒差異以字串比較，不因日期轉換遺失', () => {
    const merged = mergePageChanges(snapshot, 'lighting-3f', {
      page: 'lighting-3f',
      changes: [sample('a', 9, '2026-12-17T01:00:00.000002Z')],
    });
    expect(merged[0].value).toBe(9);
  });

  it('其他頁面的事件與快照沒有的點位不處理', () => {
    expect(
      mergePageChanges(snapshot, 'lighting-3f', {
        page: 'lighting-4f',
        changes: [sample('a', 9, '2026-12-17T02:00:00.000000Z')],
      }),
    ).toBe(snapshot);
    expect(
      mergePageChanges(snapshot, 'lighting-3f', {
        page: 'lighting-3f',
        changes: [sample('z', 9, '2026-12-17T02:00:00.000000Z')],
      }),
    ).toBe(snapshot);
  });
});

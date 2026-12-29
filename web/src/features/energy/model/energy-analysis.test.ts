import { describe, expect, it } from 'vitest';
import { shareOf, type Subject } from './energy-analysis';

const subject = (
  id: string,
  usage: number | null,
  members?: string[],
): Subject => ({
  id,
  name: id,
  virtual: members !== undefined,
  members,
  live: null,
  usage,
});
const usage = (item: Subject) => item.usage;
const all = subject('全部', 100, ['a', 'b', 'c']);
const a = subject('a', 30);
const b = subject('b', 45);

describe('佔比', () => {
  it('總表為虛擬電表時依成員判斷，未勾選的部分算「其他」', () => {
    const share = shareOf([a, subject('空調', 45, ['b', 'c'])], all, usage);
    expect(share.slices).toEqual([
      { id: 'a', label: 'a', value: 30 },
      { id: '空調', label: '空調', value: 45 },
      { label: '其他', value: 25 },
    ]);
    expect(share.total).toBe(100);
  });

  it('不屬於總表的對象只列在長條圖', () => {
    const share = shareOf([a, subject('電梯', 9)], all, usage);
    expect(share.outside.map(({ id }) => id)).toEqual(['電梯']);
    expect(share.slices.map(({ label }) => label)).toEqual(['a', '其他']);
  });

  it('總表為實體表時，其他勾選的表都視為在它底下', () => {
    const share = shareOf([a, b], subject('總表', 100), usage);
    expect(share.outside).toEqual([]);
    expect(share.slices.at(-1)).toEqual({ label: '其他', value: 25 });
  });

  it('加總超過總表時提示重疊，沒有「其他」', () => {
    const share = shareOf([a, subject('空調', 90, ['a', 'b'])], all, usage);
    expect(share.overlap).toBe(true);
    expect(share.slices).toHaveLength(2);
  });

  it('未指定總表時以勾選加總為 100%', () => {
    const share = shareOf([a, b], undefined, usage);
    expect(share.total).toBe(75);
    expect(share.slices).toHaveLength(2);
  });

  it('沒有資料的對象不算進圓餅並列出；總表沒有資料時算不出佔比', () => {
    const empty = subject('b', null);
    const share = shareOf([a, empty], all, usage);
    expect(share.missing.map(({ id }) => id)).toEqual(['b']);
    expect(share.slices.map(({ label }) => label)).toEqual(['a', '其他']);
    expect(shareOf([a], { ...all, usage: null }, usage).total).toBeUndefined();
  });
});

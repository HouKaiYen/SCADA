import { describe, expect, it } from 'vitest';
import { moveTo, sortByOrder } from './ordering';

const sorted = (order: string[]) =>
  sortByOrder(['a', 'b', 'c', 'd'], order, (id) => id).join('');

describe('自訂順序', () => {
  it('依儲存的順序排列，之後新增的項目排在最後', () => {
    expect(sorted(['c', 'a'])).toBe('cabd');
  });

  it('略過已不存在的項目', () => {
    expect(sorted(['gone', 'd'])).toBe('dabc');
  });

  it('往前或往後拖曳都放到目標的位置', () => {
    expect(moveTo(['a', 'b', 'c', 'd'], 'a', 2).join('')).toBe('bcad');
    expect(moveTo(['a', 'b', 'c', 'd'], 'd', 1).join('')).toBe('adbc');
  });
});

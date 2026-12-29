import { expect, it } from 'vitest';
import type { Address } from '@/features/communication';
import { addressAfter, indexById, pointsOf } from './equipment-index';

it('同一份清單只建立一次索引，換了清單才重建', () => {
  const items = [{ id: 'a', name: '一' }];
  const index = indexById(items);
  expect(index.get('a')).toBe(items[0]);
  expect(indexById(items)).toBe(index);
  expect(indexById([...items])).not.toBe(index);
});

it('識別碼重複時以第一筆為準', () => {
  const items = [
    { id: 'a', name: '一' },
    { id: 'a', name: '二' },
  ];
  expect(indexById(items).get('a')?.name).toBe('一');
});

it('依設備列出點位，保留清單順序；沒有點位時為空', () => {
  const points = [
    { id: '1', equipmentId: 'a' },
    { id: '2', equipmentId: 'b' },
    { id: '3', equipmentId: 'a' },
  ];
  expect(pointsOf(points, 'a').map(({ id }) => id)).toEqual(['1', '3']);
  expect(pointsOf(points, 'none')).toEqual([]);
});

it('依模組與區域找到往後的位址，缺少時為 undefined', () => {
  const address = (id: string, moduleId: string, offset: number) =>
    ({ id, moduleId, area: 'holding', offset, note: '' }) as unknown as Address;
  const addresses = [address('1', 'm', 5), address('2', 'n', 6)];
  expect(addressAfter(addresses, addresses[0], 1)).toBeUndefined();
  const added = [...addresses, address('3', 'm', 6)];
  expect(addressAfter(added, added[0], 1)?.id).toBe('3');
});

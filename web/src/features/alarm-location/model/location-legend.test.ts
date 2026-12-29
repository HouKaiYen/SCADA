import { expect, it } from 'vitest';
import { locationLegend } from './location-legend';

it('警報位置的圖例說明設備各種狀態與攝影機', () => {
  const items = locationLegend({ kind: 'fan', state: 'stopped' });
  expect(items.map(({ label }) => label)).toEqual([
    '設備正常（含已復歸未確認）',
    '警報未確認',
    '警報已確認',
    '攝影機，藍色扇形為朝向與視角',
  ]);
  expect(items.map(({ kind }) => kind)).toEqual([
    'fan',
    'fan',
    'fan',
    'camera',
  ]);
});

it('設備圖示正處於警報外觀時，圖例的「正常」仍顯示平時的圖示', () => {
  const [normal] = locationLegend({ kind: 'fan', state: 'fault' });
  expect(normal).toMatchObject({ kind: 'fan', state: 'stopped' });
});

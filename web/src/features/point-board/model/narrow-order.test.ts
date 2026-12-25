import { expect, it } from 'vitest';
import { narrowOrder } from './narrow-order';

it('窄螢幕由上到下、同一列由左到右排列，未指定位置的排在最後', () => {
  const places = {
    second: { x: 13, y: 1 },
    last: { w: 4, h: 2 },
    third: { x: 1, y: 3 },
    first: { x: 1, y: 1 },
  };
  expect(
    Object.entries(places)
      .sort(([, a], [, b]) => narrowOrder(a) - narrowOrder(b))
      .map(([name]) => name),
  ).toEqual(['first', 'second', 'third', 'last']);
});

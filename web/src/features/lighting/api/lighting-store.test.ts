import { expect, test } from 'vitest';
import { withoutNulls } from './lighting-store';

test('伺服器回傳的 null 欄位視為沒有，點燈不會帶 holes', () => {
  const point = withoutNulls({
    id: 'l2',
    kind: 'point',
    name: '點燈',
    switchId: 's',
    x: 10,
    y: 20,
    points: null,
    holes: null,
  });
  expect(point).toEqual({
    id: 'l2',
    kind: 'point',
    name: '點燈',
    switchId: 's',
    x: 10,
    y: 20,
  });
  expect('holes' in point).toBe(false);
});

test('區域的輪廓與空洞原樣保留', () => {
  const ring = [
    { x: 0, y: 0 },
    { x: 5, y: 0 },
    { x: 5, y: 5 },
  ];
  expect(
    withoutNulls({
      id: 'a',
      kind: 'area',
      points: ring,
      holes: [ring],
      x: null,
    }),
  ).toEqual({ id: 'a', kind: 'area', points: ring, holes: [ring] });
});

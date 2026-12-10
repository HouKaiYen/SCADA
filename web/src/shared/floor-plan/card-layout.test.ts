import { describe, expect, it } from 'vitest';
import { arrangeRows, dropSide, placePoint, stepPoint } from './card-layout';
import type { FloorPoint } from './types';

const point = (id: string, display?: 'value'): FloorPoint => ({
  id,
  code: id,
  label: id,
  value: '',
  level: 'normal',
  kind: 'normal',
  display,
});
const points = [
  point('run'),
  point('temp', 'value'),
  point('fault'),
  point('amp', 'value'),
];
const ids = (rows: readonly (readonly FloorPoint[])[]) =>
  rows.map((row) => row.map(({ id }) => id));

describe('卡片排列', () => {
  it('未調整時圖示磚排成一列，數值各一列在下方', () => {
    expect(ids(arrangeRows(points))).toEqual([
      ['run', 'fault'],
      ['temp'],
      ['amp'],
    ]);
  });

  it('依儲存的排列顯示，之後新增的點位排在最後，已移除的略過', () => {
    expect(ids(arrangeRows(points, [['temp'], ['gone'], ['fault']]))).toEqual([
      ['temp'],
      ['fault'],
      ['run'],
      ['amp'],
    ]);
  });

  it('點位改為數值後自成一列，不與圖示磚同列', () => {
    expect(ids(arrangeRows(points, [['run', 'temp', 'fault']]))).toEqual([
      ['run'],
      ['temp'],
      ['fault'],
      ['amp'],
    ]);
  });
});

describe('拖曳放置', () => {
  const rows = [['a', 'b', 'c'], ['v']];

  it('放到左右側時併入該列', () => {
    expect(placePoint(rows, 'c', 'a', 'left')).toEqual([
      ['c', 'a', 'b'],
      ['v'],
    ]);
    expect(placePoint([['a'], ['b']], 'b', 'a', 'right')).toEqual([['a', 'b']]);
  });

  it('放到上下方時自成一列', () => {
    expect(placePoint(rows, 'b', 'a', 'above')).toEqual([
      ['b'],
      ['a', 'c'],
      ['v'],
    ]);
    expect(placePoint(rows, 'a', 'v', 'below')).toEqual([
      ['b', 'c'],
      ['v'],
      ['a'],
    ]);
  });

  it('放到自己身上不變', () => {
    expect(placePoint(rows, 'a', 'a', 'left')).toEqual(rows);
  });

  it('圖示磚可放在四個方向，含數值時只分上下', () => {
    expect(dropSide(0.1, 0.5, true)).toBe('left');
    expect(dropSide(0.9, 0.5, true)).toBe('right');
    expect(dropSide(0.5, 0.1, true)).toBe('above');
    expect(dropSide(0.5, 0.9, true)).toBe('below');
    expect(dropSide(0.05, 0.4, false)).toBe('above');
  });
});

describe('鍵盤移動', () => {
  const isTile = (id: string) => id !== 'v';

  it('左右鍵在列內交換，到列的邊緣時併入相鄰的圖示磚列', () => {
    expect(stepPoint([['a', 'b']], 'a', 'ArrowRight', isTile)).toEqual([
      ['b', 'a'],
    ]);
    expect(stepPoint([['a'], ['b']], 'b', 'ArrowLeft', isTile)).toEqual([
      ['a', 'b'],
    ]);
    expect(stepPoint([['v'], ['b']], 'b', 'ArrowLeft', isTile)).toEqual([
      ['v'],
      ['b'],
    ]);
  });

  it('上下鍵先離開共用的列，再與相鄰的列交換', () => {
    const own = stepPoint([['v'], ['a', 'b']], 'b', 'ArrowUp', isTile);
    expect(own).toEqual([['v'], ['b'], ['a']]);
    expect(stepPoint(own, 'b', 'ArrowUp', isTile)).toEqual([
      ['b'],
      ['v'],
      ['a'],
    ]);
  });
});

import { describe, expect, it } from 'vitest';
import { moveMarker } from './marker-position';

const plan = { width: 1000, height: 500 };

describe('moveMarker', () => {
  it('將像素位移換算為圖面百分比', () => {
    expect(
      moveMarker({ x: 50, y: 50 }, { dx: 100, dy: -50 }, plan, 40),
    ).toEqual({ x: 60, y: 40 });
  });

  it('拖出圖面時整個標記停在邊緣內', () => {
    expect(
      moveMarker({ x: 50, y: 50 }, { dx: 9999, dy: -9999 }, plan, 40),
    ).toEqual({ x: 98, y: 4 });
  });

  it('圖面尚未量得尺寸時維持原位', () => {
    const start = { x: 50, y: 50 };
    expect(
      moveMarker(start, { dx: 10, dy: 10 }, { width: 0, height: 0 }, 40),
    ).toBe(start);
  });
});

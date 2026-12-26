import { describe, expect, it } from 'vitest';
import {
  autoRange,
  fitRange,
  hitTest,
  niceCeil,
  panRange,
  panelRects,
  sameRange,
  zoomRange,
} from './axis';

describe('縮放', () => {
  it('放大時以錨點為中心縮小範圍', () => {
    expect(zoomRange({ min: 0, max: 100 }, 0.5, 0.5, 5, 300)).toEqual({
      min: 25,
      max: 75,
    });
  });

  it('錨點在邊緣時，該邊不動', () => {
    expect(zoomRange({ min: 0, max: 100 }, 1, 0.5, 5, 300)).toEqual({
      min: 50,
      max: 100,
    });
    expect(zoomRange({ min: 0, max: 100 }, 0, 0.5, 5, 300)).toEqual({
      min: 0,
      max: 50,
    });
  });

  it('寬度限制在最小與最大之間', () => {
    let range = { min: 0, max: 100 };
    for (let i = 0; i < 50; i += 1) range = zoomRange(range, 0.5, 0.5, 5, 300);
    expect(range.max - range.min).toBeCloseTo(5);
    for (let i = 0; i < 50; i += 1) range = zoomRange(range, 0.5, 2, 5, 300);
    expect(range.max - range.min).toBeCloseTo(300);
  });
});

describe('平移', () => {
  it('不設邊界時可以任意移動，包含拖出資料範圍', () => {
    expect(panRange({ min: 0, max: 100 }, 40)).toEqual({ min: 40, max: 140 });
    expect(panRange({ min: 0, max: 100 }, -250)).toEqual({
      min: -250,
      max: -150,
    });
  });

  it('設邊界時維持寬度並限制在邊界內', () => {
    const bounds = { min: -100, max: 300 };
    const range = { min: 0, max: 100 };
    expect(panRange(range, 500, bounds)).toEqual({ min: 200, max: 300 });
    expect(panRange(range, -500, bounds)).toEqual({ min: -100, max: 0 });
  });

  it('範圍比邊界還寬時不限制', () => {
    expect(panRange({ min: 0, max: 500 }, 40, { min: 0, max: 100 })).toEqual({
      min: 40,
      max: 540,
    });
  });
});

describe('Y 軸自動範圍', () => {
  it('從 0 起，上限取整並留邊距', () => {
    expect(niceCeil(107.7)).toBe(120);
    expect(niceCeil(0)).toBe(1);
    expect(autoRange([20, 95]).min).toBe(0);
    expect(autoRange([20, 95]).max).toBeGreaterThanOrEqual(95);
    expect(autoRange([]).max).toBe(1);
    expect(autoRange([0.95]).max).toBe(1);
  });

  it('比較兩個範圍是否相同', () => {
    expect(sameRange({ min: 0, max: 1 }, { min: 0, max: 1 })).toBe(true);
    expect(sameRange({ min: 0, max: 1 }, { min: 0, max: 2 })).toBe(false);
  });
});

describe('圖層與滑鼠區域', () => {
  it('圖層等高由上到下排列，間距固定', () => {
    const rects = panelRects(400, 2);
    expect(rects).toHaveLength(2);
    expect(rects[0].height).toBeCloseTo(rects[1].height);
    expect(rects[1].top).toBeGreaterThan(rects[0].top + rects[0].height);
  });

  // 寬 400 高 300，單一圖層
  it('單一圖層：分為繪圖區、Y 軸數字區與 X 軸數字區', () => {
    expect(hitTest(200, 150, 400, 300, 1)).toEqual({ zone: 'plot', panel: 0 });
    expect(hitTest(20, 150, 400, 300, 1)).toEqual({ zone: 'yAxis', panel: 0 });
    expect(hitTest(200, 290, 400, 300, 1).zone).toBe('xAxis');
    expect(hitTest(20, 290, 400, 300, 1).zone).toBe('outside');
    expect(hitTest(-1, 150, 400, 300, 1).zone).toBe('outside');
  });

  it('多個圖層：依位置判斷在哪一層，層間空隙不算繪圖區', () => {
    const [first, second] = panelRects(500, 2);
    expect(hitTest(200, first.top + 5, 400, 500, 2).panel).toBe(0);
    expect(hitTest(20, second.top + 5, 400, 500, 2)).toEqual({
      zone: 'yAxis',
      panel: 1,
    });
    expect(hitTest(200, first.top + first.height + 5, 400, 500, 2).zone).toBe(
      'outside',
    );
  });
});

describe('貼近資料的 Y 範圍', () => {
  it('上下留邊距並取整齊的刻度', () => {
    expect(fitRange([21.3, 27.8])).toEqual({ min: 20, max: 30 });
    expect(fitRange([1002, 1018])).toEqual({ min: 1000, max: 1020 });
  });

  it('數值固定不變時仍有高度；非負資料不跌到 0 以下', () => {
    const flat = fitRange([5, 5]);
    expect(flat.min).toBeLessThan(5);
    expect(flat.max).toBeGreaterThan(5);
    expect(fitRange([0, 40]).min).toBe(0);
    expect(fitRange([-8, -2]).max).toBeLessThanOrEqual(0);
    expect(fitRange([])).toEqual({ min: 0, max: 1 });
  });
});

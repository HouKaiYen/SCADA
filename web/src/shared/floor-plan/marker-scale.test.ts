import { describe, expect, it } from 'vitest';
import { markerSize, minimumMarkerSize } from './marker-scale';

describe('markerSize', () => {
  it('依顯示寬度與原始寬度的比例縮放基準大小', () => {
    expect(
      markerSize({ displayWidth: 757.5, nativeWidth: 1515, baseSize: 60 }),
    ).toBe(30);
  });

  it('圖面寬度減半時標記約減為一半', () => {
    const wide = markerSize({
      displayWidth: 1280,
      nativeWidth: 1515,
      baseSize: 60,
    });
    const narrow = markerSize({
      displayWidth: 640,
      nativeWidth: 1515,
      baseSize: 60,
    });
    expect(narrow).toBeCloseTo(wide / 2);
  });

  it('按比例小於最小可操作尺寸時維持 24 像素', () => {
    expect(
      markerSize({ displayWidth: 300, nativeWidth: 1515, baseSize: 60 }),
    ).toBe(minimumMarkerSize);
    expect(minimumMarkerSize).toBe(24);
  });

  it('沒有上限，圖面放大時標記跟著放大', () => {
    expect(
      markerSize({ displayWidth: 3030, nativeWidth: 1515, baseSize: 60 }),
    ).toBe(120);
  });

  it('尚未量到圖面寬度時使用基準大小', () => {
    expect(
      markerSize({ displayWidth: 0, nativeWidth: 1515, baseSize: 60 }),
    ).toBe(60);
    expect(
      markerSize({ displayWidth: 800, nativeWidth: 0, baseSize: 60 }),
    ).toBe(60);
  });
});

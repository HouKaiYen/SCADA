import { describe, expect, it } from 'vitest';
import { covers, listedCameras, toggleCamera } from './camera-coverage';

// 1000×500 的平面圖：扇形長度為圖寬 13%，即 130px
const plan = { width: 1000, height: 500 };
// 朝東、視角 70°
const camera = { id: 'west', x: 20, y: 50, bearing: 90, fieldOfView: 70 };

describe('攝影機是否照得到', () => {
  it('在扇形內', () => {
    // 往東 100px
    expect(covers(camera, { x: 30, y: 50 }, plan)).toBe(true);
  });

  it('超出扇形長度', () => {
    // 往東 150px
    expect(covers(camera, { x: 35, y: 50 }, plan)).toBe(false);
  });

  it('在視角之外', () => {
    // 往北 100px（偏離朝向 90°）
    expect(covers(camera, { x: 20, y: 30 }, plan)).toBe(false);
    // 東偏北 30°，仍在 ±35° 內
    expect(covers(camera, { x: 20 + 8.66, y: 50 - 10 }, plan)).toBe(true);
  });

  it('跨過 0° 的朝向也能判斷', () => {
    const north = { ...camera, bearing: 350 };
    // 正北方 100px，與朝向差 10°
    expect(covers(north, { x: 20, y: 30 }, plan)).toBe(true);
  });

  it('與攝影機同一點', () => {
    expect(covers(camera, { x: 20, y: 50 }, plan)).toBe(true);
  });
});

describe('列出的攝影機', () => {
  const cameras = [
    camera,
    { id: 'east', x: 80, y: 50, bearing: 270, fieldOfView: 70 },
    { id: 'far', x: 90, y: 90, bearing: 0, fieldOfView: 60 },
  ];
  const target = { x: 30, y: 50 };

  it('自動判斷照得到的', () => {
    expect(listedCameras(cameras, target, plan).map(({ id }) => id)).toEqual([
      'west',
    ]);
  });

  it('加上手動加入、扣除手動排除', () => {
    expect(
      listedCameras(cameras, target, plan, {
        include: ['far'],
        exclude: ['west'],
      }).map(({ id }) => id),
    ).toEqual(['far']);
  });
});

describe('勾選或取消列出的攝影機', () => {
  const none = { include: [], exclude: [] };

  it('取消自動判斷到的攝影機時排除，再勾回時取消排除', () => {
    const excluded = toggleCamera(none, 'west', true, false);
    expect(excluded).toEqual({ include: [], exclude: ['west'] });
    expect(toggleCamera(excluded, 'west', true, true)).toEqual(none);
  });

  it('勾選未自動判斷到的攝影機時加入，再取消時移除', () => {
    const included = toggleCamera(none, 'far', false, true);
    expect(included).toEqual({ include: ['far'], exclude: [] });
    expect(toggleCamera(included, 'far', false, false)).toEqual(none);
  });
});

import { describe, expect, it } from 'vitest';
import {
  bearingTo,
  cameraStatus,
  coveragePath,
  demoCameras,
  newCamera,
  snapAngle,
  viewAngle,
} from './cameras';

const floor = { id: '3F', name: '3F' };

describe('攝影機', () => {
  it('新增時使用下一個未用編號，尚無影像來源', () => {
    const cameras = demoCameras(floor);
    const added = newCamera(floor, cameras);
    expect(added.id).toBe('3F-CAM-05');
    expect(cameraStatus(added)).toBe('unset');
    expect(newCamera(floor, cameras.slice(1)).id).toBe('3F-CAM-01');
  });

  it('0° 朝北、90° 朝東，扇形左右各半個視角', () => {
    const start = (bearing: number) =>
      (
        coveragePath({ x: 100, y: 100 }, 50, {
          bearing,
          fieldOfView: 180,
        }).match(/-?\d+(\.\d+)?/g) ?? []
      )
        .slice(2, 4)
        .map(Number);
    expect(start(0)).toEqual([50, 100]);
    expect(start(90)).toEqual([100, 50]);
  });

  it('由滑鼠位置取得朝向', () => {
    const center = { x: 100, y: 100 };
    expect(bearingTo(center, { x: 100, y: 20 })).toBe(0);
    expect(bearingTo(center, { x: 180, y: 100 })).toBe(90);
    expect(bearingTo(center, { x: 20, y: 100 })).toBe(270);
  });

  it('角度以 1° 為單位，按住 Shift 以 15° 為單位，並維持在 0–359', () => {
    expect(snapAngle(44.6, false)).toBe(45);
    expect(snapAngle(52, true)).toBe(45);
    expect(snapAngle(359.7, false)).toBe(0);
    expect(snapAngle(-10, false)).toBe(350);
  });

  it('拖曳扇形邊線時兩側對稱開合，限制在 15–150°', () => {
    expect(viewAngle(350, 20, false)).toBe(60);
    expect(viewAngle(90, 92, false)).toBe(15);
    expect(viewAngle(90, 270, false)).toBe(150);
  });
});

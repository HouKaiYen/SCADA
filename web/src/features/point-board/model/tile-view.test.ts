import { describe, expect, it } from 'vitest';
import type { Point } from '@/features/equipment';
import type { FloorDevice } from '@/shared/floor-plan';
import { equipmentTile, pointTile } from './tile-view';

const device: FloorDevice = {
  id: 'e1',
  label: '泵',
  kind: 'pump',
  points: [],
  x: 0,
  y: 0,
};
const point = {
  id: 'p1',
  name: '運轉',
  decode: { mode: 'direct', kind: 'bit' },
  onText: '運轉中',
} as unknown as Point;
const quiet = { count: 0, pending: [] };

describe('pointTile', () => {
  const tile = (offline: boolean, disabled: boolean) =>
    pointTile({
      alarms: quiet,
      point,
      offline,
      disabled,
      value: 1,
      own: device,
      device,
    });

  it('依序以停用、離線、讀值作為狀態文字', () => {
    expect(tile(true, true).status).toBe('已停用');
    expect(tile(true, false)).toMatchObject({
      status: '離線',
      tone: 'offline',
    });
    expect(tile(false, false)).toMatchObject({
      status: '運轉中',
      tone: 'normal',
    });
  });
});

describe('equipmentTile', () => {
  const tile = (count: number) =>
    equipmentTile({
      alarms: { count, pending: [] },
      device,
      points: [],
      valueOf: () => 0,
    });

  it('沒有點位時不以正常呈現；有警報時以則數與等級呈現', () => {
    expect(tile(0)).toMatchObject({ status: '無點位', tone: 'offline' });
    expect(tile(2)).toMatchObject({ status: '2 則警報', tone: '一般' });
  });
});

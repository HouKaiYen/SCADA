import { describe, expect, it } from 'vitest';
import type { EquipmentData, Point } from '@/features/equipment';
import {
  groupCandidates,
  groupMembers,
  shownOn,
  type VirtualButton,
} from './virtual-button';

const point = (id: string, extra: Partial<Point> = {}): Point =>
  ({
    id,
    equipmentId: 'lamp',
    addressId: id,
    pointName: id,
    writable: true,
    unit: '',
    decode: { kind: 'bit' },
    alarm: { enabled: false },
    ...extra,
  }) as unknown as Point;

const data = {
  modules: [],
  addresses: [],
  equipment: [
    {
      id: 'lamp',
      name: '111',
      subsystemId: 'lighting',
      pageId: 'b1',
      lighting: {
        switchPointId: 'sw',
        dimmer: { mode: 'stepless', pointId: 'dim', min: 0, max: 255 },
        colorTemp: {
          mode: 'stepless',
          pointId: 'ct',
          min: 0,
          max: 100,
          kelvinMin: 2700,
          kelvinMax: 6500,
        },
      },
    },
  ],
  points: [
    point('sw'),
    point('dim', { decode: { kind: 'number' } as Point['decode'] }),
    point('ct', { decode: { kind: 'number' } as Point['decode'] }),
    point('setpoint', {
      decode: { kind: 'number' } as Point['decode'],
      unit: '°C',
    }),
    point('status', { writable: false }),
  ],
} as unknown as EquipmentData;

describe('控制群組可加入的點位', () => {
  it('所有可控制點位都可加入，並依種類決定值的輸入方式；唯讀點位不列入', () => {
    expect(
      groupCandidates(data).map(({ point, kind }) => [point.id, kind]),
    ).toEqual([
      ['sw', 'onoff'],
      ['dim', 'dimmer'],
      ['ct', 'colorTemp'],
      ['setpoint', 'value'],
    ]);
  });
});

describe('群組成員', () => {
  const member = (pointId: string | null, position: number, valid = true) => ({
    pointId,
    position,
    value: 1,
    equipmentName: '111',
    pointName: '原本的名稱',
    valid,
  });

  it('有效成員對應目前的設備點位；已刪除或不能控制的保留在清單中但沒有對應', () => {
    const members = groupMembers(data, {
      id: 'g',
      revision: 1,
      name: '會議',
      members: [
        member('sw', 0),
        member(null, 1, false),
        member('dim', 2, false),
      ],
    });
    expect(
      members.map(({ setting, candidate }) => [
        setting.position,
        candidate?.point.id,
      ]),
    ).toEqual([
      [0, 'sw'],
      [1, undefined],
      [2, undefined],
    ]);
  });
});

describe('虛擬按鍵的顯示位置', () => {
  const button = (placement: VirtualButton['placement']): VirtualButton => ({
    id: 'b',
    revision: 1,
    state: 0,
    canPress: true,
    name: '全開',
    kind: 'button',
    subsystemId: 'lighting',
    placement,
  });

  it('只在某頁的按鍵只出現在該頁，共用的出現在子系統所有頁面', () => {
    const page = button({ scope: 'page', pageId: 'b1' });
    expect(shownOn(page, 'lighting', 'b1')).toBe(true);
    expect(shownOn(page, 'lighting', '1f')).toBe(false);
    const shared = button({ scope: 'subsystem' });
    expect(shownOn(shared, 'lighting', '1f')).toBe(true);
    expect(shownOn(shared, 'hvac', '1f')).toBe(false);
  });
});

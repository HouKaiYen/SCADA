import { describe, expect, it } from 'vitest';
import type { BoardPageRef } from '@/features/site';
import type { EquipmentData } from './equipment';
import {
  type BoardItemRef,
  equipmentAppears,
  hasEquipmentPlan,
  isPrimary,
  placedOn,
  setPlaced,
} from './equipment-pages';

const pump = {
  subsystemId: 'fire',
  pageId: '3F',
  placements: [{ subsystemId: 'water', pageId: '3F' }],
};
const at = (subsystemId: string, pageId: string) => ({ subsystemId, pageId });

describe('設備出現的頁面', () => {
  it('所在頁面固定出現，其他子系統的頁面依另外勾選', () => {
    expect(isPrimary(pump, at('fire', '3F'))).toBe(true);
    expect(isPrimary(pump, at('water', '3F'))).toBe(false);
    expect(
      [at('fire', '3F'), at('water', '3F'), at('fire', '4F')].map((target) =>
        placedOn(pump, target),
      ),
    ).toEqual([true, true, false]);
  });

  it('點位沒有所在頁面，只依另外勾選', () => {
    const point = { placements: [at('safety', '5F')] };
    expect(placedOn(point, at('safety', '5F'))).toBe(true);
    expect(placedOn({}, at('safety', '5F'))).toBe(false);
  });
});

describe('勾選與取消', () => {
  it('加入不重複，取消只移除該頁', () => {
    expect(setPlaced(pump.placements, at('hvac', '4F'), true)).toEqual([
      at('water', '3F'),
      at('hvac', '4F'),
    ]);
    expect(setPlaced(pump.placements, at('water', '3F'), true)).toEqual([
      at('water', '3F'),
    ]);
    expect(setPlaced(pump.placements, at('water', '3F'), false)).toEqual([]);
    expect(setPlaced(undefined, at('water', '3F'), true)).toEqual([
      at('water', '3F'),
    ]);
  });
});

it('照明、監視、能源管理與電梯有各自的畫面，不放設備標記', () => {
  expect(
    ['fire', 'water', 'lighting', 'surveillance', 'energy', 'elevator'].map(
      hasEquipmentPlan,
    ),
  ).toEqual([true, true, false, false, false, false]);
});

describe('設備目前出現的頁面（含點位總表）', () => {
  const board = (subsystemId: string, id: string) => ({
    subsystemId,
    subsystemName: subsystemId,
    page: { id, name: id, kind: 'board' as const },
  });
  const equipment = {
    id: 'e',
    name: '泵浦',
    subsystemId: 'fire',
    pageId: '3F',
    placements: [at('water', '3F')],
  };
  const data = {
    modules: [],
    addresses: [],
    equipment: [equipment],
    points: [
      {
        id: 'p',
        equipmentId: 'e',
        placements: [at('safety', '5F'), at('water', '3F')],
      },
      { id: 'other', equipmentId: 'x', placements: [at('hvac', '1F')] },
    ],
  } as unknown as EquipmentData;

  it('依序列出所在頁面、另外放置的頁、點位放置的頁與顯示設備或其點位的點位總表，不重複', () => {
    const shown = new Set(['fire/B1:equipment:e', 'hvac/B2:point:p']);
    const shows = (ref: BoardPageRef, item: BoardItemRef) =>
      shown.has(`${ref.subsystemId}/${ref.page.id}:${item.kind}:${item.id}`);
    expect(
      equipmentAppears(
        equipment,
        data,
        [board('fire', 'B1'), board('hvac', 'B2'), board('water', 'B3')],
        shows,
      ),
    ).toEqual([
      at('fire', '3F'),
      at('water', '3F'),
      at('safety', '5F'),
      at('fire', 'B1'),
      at('hvac', 'B2'),
    ]);
  });
});

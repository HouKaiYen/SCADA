import { describe, expect, it } from 'vitest';
import { demoPlan, planSizeOf, type FloorPlan } from './floor-plan';
import { assignPlan, reshapedFloors } from './site-pages';
import { loadSiteConfig, saveSiteConfig } from '../api/site-config-store';

const plan = (id: string, width: number, height: number): FloorPlan => ({
  id,
  name: `${id}.png`,
  width,
  height,
});

function memoryStorage() {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => void data.set(key, value),
  };
}

describe('頁面平面圖', () => {
  const floors = [
    { id: 'a', name: 'B1' },
    { id: 'b', name: '1F', plan: plan('old', 1000, 500) },
    { id: 'c', name: '2F', plan: plan('old', 1000, 500) },
  ];

  it('同一張圖套用到多個頁面，其他頁面不變', () => {
    const next = plan('new', 800, 600);
    expect(
      assignPlan(floors, ['a', 'b'], next).map((item) => item.plan?.id),
    ).toEqual(['new', 'new', 'old']);
  });

  it('只提醒已有圖面且比例不同的頁面', () => {
    const ids = ['a', 'b'];
    const changed = reshapedFloors(floors, ids, plan('new', 800, 600));
    expect(changed.map(({ id }) => id)).toEqual(['b']);
    expect(reshapedFloors(floors, ids, plan('new', 4000, 2000))).toEqual([]);
  });

  it('座標寬度固定，高度依原圖比例', () => {
    expect(planSizeOf(demoPlan)).toEqual({ width: 1515, height: 1080 });
    expect(planSizeOf({ width: 3030, height: 1000 })).toEqual({
      width: 1515,
      height: 500,
    });
  });
});

describe('平面圖的保存', () => {
  const load = (floors: unknown) => {
    const storage = memoryStorage();
    storage.setItem('scada-preview-site-floors', JSON.stringify(floors));
    return loadSiteConfig([], storage).floors.map((item) => item.plan);
  };

  it('先前儲存的預設樓層沿用示範圖，自建頁面沒有圖面', () => {
    expect(
      load([
        { id: '3F', name: '三樓' },
        { id: 'x', name: '冰水系統圖' },
      ]),
    ).toEqual([demoPlan, undefined]);
  });

  it('移除圖面後重新載入不會恢復示範圖', () => {
    const storage = memoryStorage();
    const config = loadSiteConfig([], storage);
    const floors = assignPlan(config.floors, ['3F'], null);
    saveSiteConfig({ ...config, floors }, storage);
    expect(loadSiteConfig([], storage).floors[0].plan).toBeNull();
    expect(loadSiteConfig([], storage).floors[1].plan).toEqual(demoPlan);
  });

  it('圖面資料損壞時視為沒有圖面', () => {
    expect(load([{ id: 'x', name: 'B1', plan: { id: 1 } }])).toEqual([null]);
  });
});

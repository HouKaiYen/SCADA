import { describe, expect, it } from 'vitest';
import { planSizeOf, type FloorPlan } from './floor-plan';
import { assignPlan, reshapedPages } from './site-pages';

const plan = (id: string, width: number, height: number): FloorPlan => ({
  id,
  name: `${id}.png`,
  width,
  height,
});

describe('頁面平面圖', () => {
  const pages = [
    { id: 'a', name: 'B1' },
    { id: 'b', name: '1F', plan: plan('old', 1000, 500) },
    { id: 'c', name: '2F', plan: plan('old', 1000, 500) },
  ];

  it('同一張圖套用到多個頁面，其他頁面不變', () => {
    const next = plan('new', 800, 600);
    expect(
      assignPlan(pages, ['a', 'b'], next).map((item) => item.plan?.id),
    ).toEqual(['new', 'new', 'old']);
  });

  it('只提醒已有圖面且比例不同的頁面', () => {
    const ids = ['a', 'b'];
    const changed = reshapedPages(pages, ids, plan('new', 800, 600));
    expect(changed.map(({ id }) => id)).toEqual(['b']);
    expect(reshapedPages(pages, ids, plan('new', 4000, 2000))).toEqual([]);
  });

  it('座標寬度固定，高度依原圖比例', () => {
    expect(planSizeOf({ width: 1515, height: 1080 })).toEqual({
      width: 1515,
      height: 1080,
    });
    expect(planSizeOf({ width: 3030, height: 1000 })).toEqual({
      width: 1515,
      height: 500,
    });
  });
});

import type { Address } from '@/features/communication';

/** 依清單與用途記住建好的索引；清單被丟棄時一併釋放。 */
function cachedIndex<T extends object, V>(
  build: (items: readonly T[]) => ReadonlyMap<string, V>,
) {
  const built = new WeakMap<readonly T[], ReadonlyMap<string, V>>();
  return (items: readonly T[]) => {
    const known = built.get(items);
    if (known) return known;
    const index = build(items);
    built.set(items, index);
    return index;
  };
}

/** 鍵值重複時以第一筆為準，與逐筆搜尋相同。 */
function firstBy<T>(items: readonly T[], keyOf: (item: T) => string) {
  const index = new Map<string, T>();
  for (const item of items) {
    const key = keyOf(item);
    if (!index.has(key)) index.set(key, item);
  }
  return index;
}

type Identified = { readonly id: string };
const byId = cachedIndex((items: readonly Identified[]) =>
  firstBy(items, ({ id }) => id),
);

/**
 * 以識別碼查找清單的索引；同一份清單只建立一次，每次即時推送重新繪製時不必逐筆搜尋。
 * 設備、點位與位址清單一律以新陣列取代、不就地修改，換了內容就會重建。
 */
export const indexById = <T extends Identified>(items: readonly T[]) =>
  byId(items) as ReadonlyMap<string, T>;

const positionKey = (moduleId: string, area: string, offset: number) =>
  `${moduleId}|${area}|${offset}`;
const byPosition = cachedIndex((addresses: readonly Address[]) =>
  firstBy(addresses, ({ moduleId, area, offset }) =>
    positionKey(moduleId, area, offset),
  ),
);

/** 與指定位址同模組、同區域，往後第 index 個位址。 */
export const addressAfter = (
  addresses: readonly Address[],
  { moduleId, area, offset }: Address,
  index: number,
) => byPosition(addresses).get(positionKey(moduleId, area, offset + index));

type Owned = { readonly equipmentId: string };
const byEquipment = cachedIndex((points: readonly Owned[]) => {
  const groups = new Map<string, Owned[]>();
  for (const point of points) {
    const group = groups.get(point.equipmentId);
    if (group) group.push(point);
    else groups.set(point.equipmentId, [point]);
  }
  return groups;
});

/** 一台設備的點位，依清單順序。 */
export const pointsOf = <T extends Owned>(
  points: readonly T[],
  equipmentId: string,
) =>
  (byEquipment(points).get(equipmentId) ??
    []) as readonly Owned[] as readonly T[];

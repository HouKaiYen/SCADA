import type { SitePage, SubsystemPages } from '../model/site-pages';
import { demoPlan, isFloorPlan } from '../model/floor-plan';
import { hasPages } from '@/features/subsystems';

export type SiteConfig = {
  readonly pages: readonly SitePage[];
  readonly subsystemPages: SubsystemPages;
};

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const sitePagesKey = 'scada-preview-site-floors';
export const subsystemPagesKey = 'scada-preview-subsystem-floors';

/** 預設 3F–12F；id 與名稱相同，沿用既有 `…-{n}F` 圖控位置鍵。 */
const defaultFloors: readonly SitePage[] = Array.from(
  { length: 10 },
  (_, index) => ({
    id: `${index + 3}F`,
    name: `${index + 3}F`,
    plan: demoPlan,
  }),
);

/** 帶有示範圖與示範設備的預設樓層 */
export const isDemoFloor = (id: string) =>
  defaultFloors.some((floor) => floor.id === id);

/** 加入平面圖之前儲存的預設樓層沿用示範圖。 */
function withPlan(floor: SitePage): SitePage {
  if (floor.plan === undefined)
    return isDemoFloor(floor.id) ? { ...floor, plan: demoPlan } : floor;
  return isFloorPlan(floor.plan) ? floor : { ...floor, plan: null };
}

export function defaultSiteConfig(subsystemIds: readonly string[]): SiteConfig {
  return {
    pages: defaultFloors,
    subsystemPages: allFloors(subsystemIds, defaultFloors),
  };
}

function allFloors(
  subsystemIds: readonly string[],
  pages: readonly SitePage[],
) {
  return Object.fromEntries(
    subsystemIds.map((id) => [
      id,
      hasPages(id) ? pages.map((item) => item.id) : [],
    ]),
  );
}

function readJson(storage: KeyValueStorage, key: string): unknown {
  try {
    const value = storage.getItem(key);
    return value === null ? undefined : JSON.parse(value);
  } catch {
    return undefined;
  }
}

function isFloorList(value: unknown): value is SitePage[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SitePage).id === 'string' &&
        typeof (item as SitePage).name === 'string' &&
        (item as SitePage).name.trim() !== '',
    ) &&
    new Set(value.map((item: SitePage) => item.id)).size === value.length
  );
}

/** 讀取案場樓層設定；資料不存在或損壞時使用預設值。 */
export function loadSiteConfig(
  subsystemIds: readonly string[],
  storage: KeyValueStorage = localStorage,
): SiteConfig {
  const saved = readJson(storage, sitePagesKey);
  if (!isFloorList(saved)) return defaultSiteConfig(subsystemIds);
  const pages = saved.map(withPlan);
  const stored = readJson(storage, subsystemPagesKey);
  const record =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  const subsystemPages = allFloors(subsystemIds, pages);
  for (const id of subsystemIds) {
    const ids = record[id];
    if (!Array.isArray(ids) || !hasPages(id)) continue;
    subsystemPages[id] = pages
      .map((item) => item.id)
      .filter((pageId) => ids.includes(pageId));
  }
  return { pages, subsystemPages };
}

export function saveSiteConfig(
  config: SiteConfig,
  storage: KeyValueStorage = localStorage,
) {
  storage.setItem(sitePagesKey, JSON.stringify(config.pages));
  storage.setItem(subsystemPagesKey, JSON.stringify(config.subsystemPages));
}

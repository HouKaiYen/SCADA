import type { SiteFloor, SubsystemFloors } from './site-floors';
import { demoPlan, isSitePlan } from './site-plan';
import { hasPages } from '@/features/subsystems/preview-subsystems';

export type SiteConfig = {
  readonly floors: readonly SiteFloor[];
  readonly subsystemFloors: SubsystemFloors;
};

export type KeyValueStorage = Pick<Storage, 'getItem' | 'setItem'>;

export const siteFloorsKey = 'scada-preview-site-floors';
export const subsystemFloorsKey = 'scada-preview-subsystem-floors';

/** 預設 3F–12F；id 與名稱相同，沿用既有 `…-{n}F` 圖控位置鍵。 */
const defaultFloors: readonly SiteFloor[] = Array.from(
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
function withPlan(floor: SiteFloor): SiteFloor {
  if (floor.plan === undefined)
    return isDemoFloor(floor.id) ? { ...floor, plan: demoPlan } : floor;
  return isSitePlan(floor.plan) ? floor : { ...floor, plan: null };
}

export function defaultSiteConfig(subsystemIds: readonly string[]): SiteConfig {
  return {
    floors: defaultFloors,
    subsystemFloors: allFloors(subsystemIds, defaultFloors),
  };
}

function allFloors(
  subsystemIds: readonly string[],
  floors: readonly SiteFloor[],
) {
  return Object.fromEntries(
    subsystemIds.map((id) => [
      id,
      hasPages(id) ? floors.map((item) => item.id) : [],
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

function isFloorList(value: unknown): value is SiteFloor[] {
  return (
    Array.isArray(value) &&
    value.length > 0 &&
    value.every(
      (item: unknown) =>
        typeof item === 'object' &&
        item !== null &&
        typeof (item as SiteFloor).id === 'string' &&
        typeof (item as SiteFloor).name === 'string' &&
        (item as SiteFloor).name.trim() !== '',
    ) &&
    new Set(value.map((item: SiteFloor) => item.id)).size === value.length
  );
}

/** 讀取案場樓層設定；資料不存在或損壞時使用預設值。 */
export function loadSiteConfig(
  subsystemIds: readonly string[],
  storage: KeyValueStorage = localStorage,
): SiteConfig {
  const saved = readJson(storage, siteFloorsKey);
  if (!isFloorList(saved)) return defaultSiteConfig(subsystemIds);
  const floors = saved.map(withPlan);
  const stored = readJson(storage, subsystemFloorsKey);
  const record =
    typeof stored === 'object' && stored !== null && !Array.isArray(stored)
      ? (stored as Record<string, unknown>)
      : {};
  const subsystemFloors = allFloors(subsystemIds, floors);
  for (const id of subsystemIds) {
    const ids = record[id];
    if (!Array.isArray(ids) || !hasPages(id)) continue;
    subsystemFloors[id] = floors
      .map((item) => item.id)
      .filter((floorId) => ids.includes(floorId));
  }
  return { floors, subsystemFloors };
}

export function saveSiteConfig(
  config: SiteConfig,
  storage: KeyValueStorage = localStorage,
) {
  storage.setItem(siteFloorsKey, JSON.stringify(config.floors));
  storage.setItem(subsystemFloorsKey, JSON.stringify(config.subsystemFloors));
}

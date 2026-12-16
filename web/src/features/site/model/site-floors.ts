import type { SitePlan } from './site-plan';

/** 案場頁面（樓層、棟別樓層、機房或系統圖）。id 不隨改名變動，配置與圖控資料以 id 對應。 */
export type SiteFloor = {
  readonly id: string;
  readonly name: string;
  /** 所有子系統共用的平面圖；null 為已移除 */
  readonly plan?: SitePlan | null;
  /** board：點位總表，不用平面圖，也不放設備 */
  readonly kind?: 'board';
};

/** 點位總表：在圖控挑選要列出的點位與警報群組。 */
export const isBoardPage = (page: Pick<SiteFloor, 'kind'>) =>
  page.kind === 'board';

/** 子系統 id → 配置的頁面 id（依案場頁面清單由下到上排序）。 */
export type SubsystemFloors = Readonly<Record<string, readonly string[]>>;

export const maxFloorRange = 200;

type RangeResult = { ok: true; names: string[] } | { ok: false; error: string };

/** 將 `B{n}` 解析為 -n、`{n}F` 解析為 n；其他名稱無法辨識高低。 */
export function parseFloorLevel(name: string): number | undefined {
  const match = /^(?:B(\d+)|(\d+)F)$/i.exec(name.trim());
  if (!match) return undefined;
  const level = match[1] ? -Number(match[1]) : Number(match[2]);
  return level === 0 ? undefined : level;
}

function levelName(level: number) {
  return level < 0 ? `B${-level}` : `${level}F`;
}

/** 產生起訖之間的樓層名稱，由低到高並跳過 0 樓。 */
export function expandFloorRange(from: string, to: string): RangeResult {
  const start = parseFloorLevel(from);
  const end = parseFloorLevel(to);
  if (start === undefined || end === undefined)
    return { ok: false, error: '起訖樓層須為 B1、2F 這類格式' };
  const low = Math.min(start, end);
  const high = Math.max(start, end);
  const count = high - low + 1 - (low < 0 && high > 0 ? 1 : 0);
  if (count > maxFloorRange)
    return { ok: false, error: `單次最多新增 ${maxFloorRange} 頁` };
  const names: string[] = [];
  for (let level = low; level <= high; level++)
    if (level !== 0) names.push(levelName(level));
  return { ok: true, names };
}

/** 依樓層高低插入新樓層；無法辨識高低的既有樓層位置不變。 */
export function insertFloors(
  floors: readonly SiteFloor[],
  added: readonly SiteFloor[],
): SiteFloor[] {
  const result = [...floors];
  for (const item of added) {
    const level = parseFloorLevel(item.name);
    let index = 0;
    if (level !== undefined)
      result.forEach((existing, position) => {
        const existingLevel = parseFloorLevel(existing.name);
        if (existingLevel !== undefined && existingLevel < level)
          index = position + 1;
      });
    result.splice(index, 0, item);
  }
  return result;
}

const nameKey = (name: string) => name.trim().toLowerCase();

/** 批次新增一段樓層，略過已存在的名稱。 */
export function addFloorRange(
  floors: readonly SiteFloor[],
  from: string,
  to: string,
  createId: () => string,
):
  | { ok: true; floors: SiteFloor[]; added: number }
  | { ok: false; error: string } {
  const expanded = expandFloorRange(from, to);
  if (!expanded.ok) return expanded;
  const existing = new Set(floors.map((item) => nameKey(item.name)));
  const added = expanded.names
    .filter((name) => !existing.has(nameKey(name)))
    .map((name) => ({ id: createId(), name }));
  return { ok: true, floors: insertFloors(floors, added), added: added.length };
}

/** 將樓層往上（1）或往下（-1）移一格；陣列由低到高。 */
export function moveFloor(
  floors: readonly SiteFloor[],
  id: string,
  direction: 1 | -1,
): readonly SiteFloor[] {
  const index = floors.findIndex((item) => item.id === id);
  const target = index + direction;
  if (index < 0 || target < 0 || target >= floors.length) return floors;
  const result = [...floors];
  [result[index], result[target]] = [result[target], result[index]];
  return result;
}

/** 回傳樓層 id → 錯誤訊息；名稱合法時為空物件。 */
export function validateFloorNames(
  floors: readonly SiteFloor[],
): Record<string, string> {
  const errors: Record<string, string> = {};
  const counts = new Map<string, number>();
  for (const item of floors)
    counts.set(nameKey(item.name), (counts.get(nameKey(item.name)) ?? 0) + 1);
  for (const item of floors) {
    const key = nameKey(item.name);
    if (key === '') errors[item.id] = '名稱不可空白';
    else if ((counts.get(key) ?? 0) > 1) errors[item.id] = '名稱重複';
  }
  return errors;
}

/** 列出配置該樓層的子系統 id。 */
export function floorUsers(
  floorId: string,
  subsystemFloors: SubsystemFloors,
): string[] {
  return Object.entries(subsystemFloors)
    .filter(([, ids]) => ids.includes(floorId))
    .map(([id]) => id);
}

function ordered(ids: Iterable<string>, floors: readonly SiteFloor[]) {
  const selected = new Set(ids);
  return floors.filter((item) => selected.has(item.id)).map((item) => item.id);
}

/** 切換已啟用子系統的某一層：全部已勾時全部取消，否則全部勾選。 */
export function toggleFloorColumn(
  subsystemFloors: SubsystemFloors,
  floorId: string,
  enabledIds: readonly string[],
  floors: readonly SiteFloor[],
): Record<string, readonly string[]> {
  const allChecked = enabledIds.every((id) =>
    (subsystemFloors[id] ?? []).includes(floorId),
  );
  const result: Record<string, readonly string[]> = { ...subsystemFloors };
  for (const id of enabledIds) {
    const current = (subsystemFloors[id] ?? []).filter(
      (item) => item !== floorId,
    );
    result[id] = allChecked ? current : ordered([...current, floorId], floors);
  }
  return result;
}

/** 切換子系統的所有樓層：全部已勾時全部取消，否則全部勾選。 */
export function toggleSubsystemRow(
  subsystemFloors: SubsystemFloors,
  subsystemId: string,
  floors: readonly SiteFloor[],
): Record<string, readonly string[]> {
  const current = subsystemFloors[subsystemId] ?? [];
  const allChecked = floors.every((item) => current.includes(item.id));
  return {
    ...subsystemFloors,
    [subsystemId]: allChecked ? [] : floors.map((item) => item.id),
  };
}

/** 切換子系統的單一樓層。 */
export function toggleSubsystemFloor(
  subsystemFloors: SubsystemFloors,
  subsystemId: string,
  floorId: string,
  floors: readonly SiteFloor[],
): Record<string, readonly string[]> {
  const current = subsystemFloors[subsystemId] ?? [];
  return {
    ...subsystemFloors,
    [subsystemId]: current.includes(floorId)
      ? current.filter((item) => item !== floorId)
      : ordered([...current, floorId], floors),
  };
}

/** 將多個子系統的多個頁面一次設為選取或取消（拖曳塗選）。 */
export function setFloorBlock(
  subsystemFloors: SubsystemFloors,
  subsystemIds: readonly string[],
  floorIds: readonly string[],
  selected: boolean,
  floors: readonly SiteFloor[],
): Record<string, readonly string[]> {
  const result: Record<string, readonly string[]> = { ...subsystemFloors };
  for (const id of subsystemIds) {
    const current = subsystemFloors[id] ?? [];
    result[id] = selected
      ? ordered([...current, ...floorIds], floors)
      : current.filter((item) => !floorIds.includes(item));
  }
  return result;
}

/** 啟用子系統時的預設：尚未配置任何頁面則選取全部，已有配置則沿用。 */
export function selectAllWhenEmpty(
  subsystemFloors: SubsystemFloors,
  subsystemId: string,
  floors: readonly SiteFloor[],
): SubsystemFloors {
  return (subsystemFloors[subsystemId] ?? []).length > 0
    ? subsystemFloors
    : { ...subsystemFloors, [subsystemId]: floors.map((item) => item.id) };
}

/** 將圖面套用到選取的頁面；plan 為 null 時移除圖面。 */
export const assignPlan = (
  floors: readonly SiteFloor[],
  floorIds: readonly string[],
  plan: SitePlan | null,
): SiteFloor[] =>
  floors.map((floor) =>
    floorIds.includes(floor.id) ? { ...floor, plan } : floor,
  );

/** 換圖後長寬比例不同的頁面，標記可能不在原本的位置上。 */
export const reshapedFloors = (
  floors: readonly SiteFloor[],
  floorIds: readonly string[],
  plan: SitePlan,
): SiteFloor[] =>
  floors.filter((floor) => {
    if (!floorIds.includes(floor.id) || !floor.plan) return false;
    const ratio = floor.plan.width / floor.plan.height;
    return Math.abs(plan.width / plan.height / ratio - 1) > 0.01;
  });

import type { IconKind } from '@/shared/floor-plan/types';
import type { AlarmLevel } from '@/features/io/io';
import type { SiteFloor } from '@/features/site/site-floors';
import { alarmLevels, type AlarmRow } from './alarm-rows';

/** 多個點位合併為一則警報；任一成員觸發即發生，全部恢復才恢復。 */
export type AlarmGroup = {
  readonly id: string;
  readonly name: string;
  readonly level: AlarmLevel;
  /** 所在頁面，例如火警總點的樓層；可不指定 */
  readonly floorId?: string;
  /** 自由分類，例如火警、故障、灑水 */
  readonly category?: string;
  /** 成員警報的 key */
  readonly members: readonly string[];
  /** 在點位總表上的圖示；未選時依分類預設 */
  readonly icon?: IconKind;
};

/** 群組圖示：選過的圖示，否則故障類為故障圖示，其他為警報器。 */
export const groupIcon = ({ icon, category }: AlarmGroup): IconKind =>
  icon ?? (category === '故障' ? 'fault' : 'alarmHorn');

export const groupOf = (groups: readonly AlarmGroup[], key: string) =>
  groups.find(({ members }) => members.includes(key));

export const groupRows = (group: AlarmGroup, rows: readonly AlarmRow[]) =>
  rows.filter((row) => row.level && group.members.includes(row.key));

/** 成員中最高的等級。 */
export const highestLevel = (rows: readonly AlarmRow[]): AlarmLevel =>
  alarmLevels.find((level) => rows.some((row) => row.level === level)) ??
  '一般';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** 點位名稱中的頁面，例如「3F 偵煙」；沒有時為設備所在頁面。「13F」不會誤判為 3F。 */
export function floorOfRow(row: AlarmRow, floors: readonly SiteFloor[]) {
  const named = [...floors]
    .sort((a, b) => b.name.length - a.name.length)
    .find(({ name }) =>
      new RegExp(`(?<![A-Za-z0-9])${escape(name)}(?![A-Za-z0-9])`, 'i').test(
        row.point.pointName,
      ),
    );
  return named?.id ?? row.equipment.floorId;
}

/** 依觸發狀態歸類；無法判斷時為 undefined。 */
export function categoryOfRow({ condition }: AlarmRow) {
  if (/故障|斷線|異常|停用|短路/.test(condition)) return '故障';
  if (/火警|動作/.test(condition)) return '火警';
  return undefined;
}

const shared = (values: readonly (string | undefined)[]) =>
  new Set(values).size === 1 ? values[0] : undefined;

type Context = {
  readonly floors: readonly SiteFloor[];
  readonly createId: (name: string) => string;
};

function makeGroup(
  rows: readonly AlarmRow[],
  { floors, createId }: Context,
  category = shared(rows.map(categoryOfRow)),
): AlarmGroup {
  const floorId = shared(rows.map((row) => floorOfRow(row, floors)));
  const floorName = floors.find(({ id }) => id === floorId)?.name;
  const name =
    [
      floorName,
      category ??
        shared(rows.map(({ condition }) => condition)) ??
        shared(rows.map(({ equipment }) => equipment.name)),
    ]
      .filter(Boolean)
      .join(' ') || '警報群組';
  return {
    id: createId(name),
    name,
    level: highestLevel(rows),
    floorId,
    category,
    members: rows.map(({ key }) => key),
  };
}

const free = (groups: readonly AlarmGroup[], rows: readonly AlarmRow[]) =>
  rows.filter((row) => row.level && !groupOf(groups, row.key));

/** 將選取的警報建立為一個群組；已在其他群組的略過。 */
export function addGroup(
  groups: readonly AlarmGroup[],
  rows: readonly AlarmRow[],
  context: Context,
): AlarmGroup[] {
  const members = free(groups, rows);
  return members.length
    ? [...groups, makeGroup(members, context)]
    : [...groups];
}

/**
 * 依樓層與分類批次建立群組；相同頁面與分類的群組已存在時加入該群組。
 * 無法判斷分類的警報不處理，由 skipped 回報。
 */
export function addFloorGroups(
  groups: readonly AlarmGroup[],
  rows: readonly AlarmRow[],
  context: Context,
): { groups: AlarmGroup[]; skipped: number } {
  let result = [...groups];
  const targets = free(groups, rows);
  const known = targets.filter(categoryOfRow);
  const batches = new Map<string, AlarmRow[]>();
  for (const floor of context.floors)
    for (const category of ['火警', '故障']) {
      const batch = known.filter(
        (row) =>
          floorOfRow(row, context.floors) === floor.id &&
          categoryOfRow(row) === category,
      );
      if (batch.length)
        batches.set(JSON.stringify([floor.id, category]), batch);
    }
  for (const [key, batch] of batches) {
    const [floorId, category] = JSON.parse(key) as [string, string];
    const existing = result.find(
      (group) => group.floorId === floorId && group.category === category,
    );
    result = existing
      ? addMembers(result, existing.id, batch)
      : [...result, makeGroup(batch, context, category)];
  }
  const placed = [...batches.values()].flat().length;
  return { groups: result, skipped: targets.length - placed };
}

/** 將警報加入既有群組；已在其他群組的略過。 */
export const addMembers = (
  groups: readonly AlarmGroup[],
  id: string,
  rows: readonly AlarmRow[],
): AlarmGroup[] =>
  groups.map((group) =>
    group.id === id
      ? {
          ...group,
          members: [
            ...group.members,
            ...free(groups, rows).map(({ key }) => key),
          ],
        }
      : group,
  );

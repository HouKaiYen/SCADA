import { groupRows, type AlarmGroup } from '@/features/alarms';
import { alarmRows, type AlarmRow } from '@/features/alarms';
import { currentAlarmGroups } from '@/features/alarms';
import {
  type Equipment,
  type EquipmentData,
  type Point,
  indexById,
  liveReadings,
  loadEquipmentData,
  multiStates,
  placeOf,
  pointOnline,
  siteInfo,
  isAlarm,
  simValue,
} from '@/features/equipment';
import { nameOrUnnamed } from '@/shared/lib';
import {
  defaultBoard,
  defaultBoardSubsystem,
  itemKey,
  type BoardItem,
  type PointBoard,
} from './point-board';
import type { StoredBoard } from '../api/point-board-api';

/** 點位總表需要的案場資料：設備點位、警報與群組。 */
export type BoardContext = {
  readonly data: EquipmentData;
  readonly site: ReturnType<typeof siteInfo>;
  readonly rows: readonly AlarmRow[];
  readonly groups: readonly AlarmGroup[];
};

export function loadBoardContext(
  data: EquipmentData = loadEquipmentData(),
): BoardContext {
  const site = siteInfo();
  const rows = alarmRows(data, placeOf(data, site));
  return { data, site, rows, groups: currentAlarmGroups() };
}

export type BoardEntry = {
  readonly item: BoardItem;
  readonly key: string;
  readonly name: string;
  /** 次要說明：點位與設備為子系統與頁面，群組為分類與等級 */
  readonly detail: string;
} & (
  | {
      readonly kind: 'equipment';
      readonly equipment: Equipment;
      /** 設備所有點位的警報條件 */
      readonly alarms: readonly AlarmRow[];
    }
  | {
      readonly kind: 'point';
      readonly point: Point;
      readonly equipment: Equipment;
      /** 此點位的警報條件 */
      readonly alarms: readonly AlarmRow[];
    }
  | {
      readonly kind: 'group';
      readonly group: AlarmGroup;
      readonly alarms: readonly AlarmRow[];
    }
);

/** 點位、設備或群組已被刪除時為 undefined。 */
export function resolveItem(
  { data, site, rows, groups }: BoardContext,
  item: BoardItem,
): BoardEntry | undefined {
  const base = { item, key: itemKey(item) };
  if (item.kind === 'group') {
    const group = groups.find(({ id }) => id === item.id);
    return (
      group && {
        ...base,
        kind: 'group',
        group,
        name: group.name,
        detail: `${group.category ?? '警報群組'}・${group.level}`,
        alarms: groupRows(group, rows),
      }
    );
  }
  const placeOf = (equipment: Equipment) =>
    `${site.subsystemName(equipment.subsystemId)}｜${site.pageName(equipment.pageId)}`;
  if (item.kind === 'equipment') {
    const equipment = indexById(data.equipment).get(item.id);
    return (
      equipment && {
        ...base,
        kind: 'equipment',
        equipment,
        name: equipment.name,
        detail: placeOf(equipment),
        alarms: rows.filter(
          (row) => row.level && row.equipment.id === equipment.id,
        ),
      }
    );
  }
  const point = indexById(data.points).get(item.id);
  const equipment = point && indexById(data.equipment).get(point.equipmentId);
  return (
    point &&
    equipment && {
      ...base,
      kind: 'point',
      point,
      equipment,
      name: `${equipment.name} ${nameOrUnnamed(point.pointName)}`,
      detail: placeOf(equipment),
      alarms: rows.filter((row) => row.level && row.point.id === point.id),
    }
  );
}

const isUnsaved = ({ version, sections }: StoredBoard) =>
  version === 0 && sections.length === 0;

/**
 * 內容取決於整個子系統的設備，需要各頁的快照：消防尚未儲存過的總表列出受信總機的警報群組，
 * 成員可能在其他頁。儲存過的總表由伺服器在該頁快照帶出所有格子的內容。
 */
export const needsWholeSubsystem = (subsystemId: string, stored: StoredBoard) =>
  subsystemId === defaultBoardSubsystem && isUnsaved(stored);

/**
 * 尚未儲存過時用預設內容。刪除的點位與設備由伺服器略過；
 * 已解散的群組解析不到，格子照樣保留，只是不顯示。
 */
export const boardContent = (
  context: BoardContext,
  subsystemId: string,
  stored: StoredBoard,
): PointBoard =>
  isUnsaved(stored)
    ? defaultBoard(subsystemId, context.groups, context.rows)
    : stored.sections;

/**
 * 一則警報目前是否發生；所在模組離線時無法判斷。
 * alarmed 為伺服器上該點位是否有警報；工程預覽不提供，改依讀值判斷。
 */
export function rowState(
  { point, code }: AlarmRow,
  data: EquipmentData,
  alarmed?: boolean,
): 'normal' | 'active' | 'offline' {
  if (!pointOnline(point, data)) return 'offline';
  const value = simValue(point, {}, liveReadings);
  const current = String(value);
  if (alarmed === undefined)
    return isAlarm(point, value) && (code === undefined || current === code)
      ? 'active'
      : 'normal';
  // 多狀態點位一個代碼一列：標在目前代碼那一列；目前代碼不是警報代碼時每列都標示
  const otherRow =
    code !== undefined &&
    code !== current &&
    multiStates(point)?.some(
      (state) => state.code === current && state.level !== undefined,
    );
  return alarmed && !otherRow ? 'active' : 'normal';
}

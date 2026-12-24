import type { AlarmGroup } from '@/features/alarms';
import { alarmRows } from '@/features/alarms';
import {
  multiStates,
  type EquipmentData,
  type Point,
  placeOf,
  siteInfo,
} from '@/features/equipment';

export type CompareOp = 'eq' | 'ne' | 'gt' | 'ge' | 'lt' | 'le' | 'between';

/** 點位的可選狀態；數值點位為 undefined。 */
export type StateOption = { readonly value: number; readonly text: string };

export type ControlTarget = {
  readonly id: string;
  /** 「設備－點位」 */
  readonly label: string;
  readonly states?: readonly StateOption[];
  readonly unit: string;
  readonly writable: boolean;
  readonly arming: boolean;
  /** 按鈕式點位：動作只有送出（排程目錄使用） */
  readonly pulse?: boolean;
  /** 所屬設備的子系統與所在頁面 */
  readonly subsystemId: string;
  readonly pageId: string;
};

export type AlarmSource = {
  readonly source: 'group' | 'point';
  readonly id: string;
  readonly label: string;
};

/** 連動可引用的點位、警報與控制對象。 */
export type ControlTargetCatalog = {
  readonly points: readonly ControlTarget[];
  readonly alarms: readonly AlarmSource[];
  readonly point: (id: string) => ControlTarget | undefined;
};

function statesOf(point: Point): StateOption[] | undefined {
  const { decode } = point;
  if (decode.kind === 'bit' || decode.kind === 'registerBit')
    return [
      { value: 0, text: point.offText || '0' },
      { value: 1, text: point.onText || '1' },
    ];
  const codes = multiStates(point);
  if (!codes) return undefined;
  return codes.map(({ code, text }) => ({
    value: decode.kind === 'bitCombo' ? parseInt(code, 2) : Number(code),
    text: text || code,
  }));
}

export function buildCatalog(
  data: EquipmentData,
  groups: readonly AlarmGroup[],
  site = siteInfo(),
): ControlTargetCatalog {
  const equipmentName = (id: string) =>
    data.equipment.find((item) => item.id === id)?.name ?? '未指定設備';
  const equipmentOf = (id: string) =>
    data.equipment.find((item) => item.id === id);
  const points = data.points.map((point): ControlTarget => ({
    subsystemId: equipmentOf(point.equipmentId)?.subsystemId ?? '',
    pageId: equipmentOf(point.equipmentId)?.pageId ?? '',
    id: point.id,
    label: `${equipmentName(point.equipmentId)}－${point.pointName}`,
    states: statesOf(point),
    unit: point.unit,
    writable: point.writable,
    arming: Boolean(point.alarm.armingSwitch),
  }));
  const rows = alarmRows(data, placeOf(data, site)).filter(
    ({ level }) => level,
  );
  const alarms: AlarmSource[] = [
    ...groups.map(({ id, name }) => ({
      source: 'group' as const,
      id,
      label: `群組：${name}`,
    })),
    ...rows.map((row) => ({
      source: 'point' as const,
      id: row.key,
      label: `${row.equipment.name}－${row.point.pointName}${row.condition && row.condition !== row.point.pointName ? `（${row.condition}）` : ''}`,
    })),
  ];
  const byId = new Map(points.map((point) => [point.id, point]));
  return { points, alarms, point: (id) => byId.get(id) };
}

export const compareOps: readonly { op: CompareOp; text: string }[] = [
  { op: 'eq', text: '＝' },
  { op: 'ne', text: '≠' },
  { op: 'gt', text: '＞' },
  { op: 'ge', text: '≧' },
  { op: 'lt', text: '＜' },
  { op: 'le', text: '≦' },
  { op: 'between', text: '在範圍內' },
];

export const dayNames = ['日', '一', '二', '三', '四', '五', '六'];

/** 星期的顯示文字：常見組合以簡稱顯示。 */
export function daysText(days: readonly number[]) {
  const sorted = [...days].sort();
  if (sorted.join() === '1,2,3,4,5') return '週一至週五';
  if (sorted.length === 7) return '每天';
  if (sorted.join() === '0,6') return '週末';
  return sorted.map((day) => `週${dayNames[day]}`).join('、') || '未選星期';
}

/** 寫入值的顯示文字：狀態文字、警報開關或數值加單位。 */
export function valueText(
  catalog: ControlTargetCatalog,
  pointId: string,
  value: number | null | undefined,
  arming = false,
) {
  if (value === null || value === undefined) return '不動作';
  if (arming) return value ? '警報開啟' : '警報關閉';
  const point = catalog.point(pointId);
  const state = point?.states?.find((item) => item.value === value);
  if (state) return state.text;
  return `${value}${point?.unit ? ` ${point.unit}` : ''}`;
}

/** 控制對象仍有效：點位存在，且仍可控制（或仍提供警報開關）。 */
export function targetValid(
  catalog: ControlTargetCatalog,
  pointId: string,
  arming: boolean,
) {
  const point = catalog.point(pointId);
  return !!point && (arming ? point.arming : point.writable);
}

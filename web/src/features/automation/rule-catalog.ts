import type { AlarmGroup } from '@/features/alarms/alarm-groups';
import { alarmRows } from '@/features/alarms/alarm-rows';
import { loadGroups } from '@/features/alarms/alarm-store';
import { multiStates, type IoData, type IoPoint } from '@/features/io/io';
import { loadIo } from '@/features/io/io-store';
import { placeOf, siteInfo } from '@/features/io/point-shared';
import {
  inputsOf,
  isActionKind,
  nodeById,
  type CompareOp,
  type NodeConfig,
  type NodeKind,
  type RuleGraph,
} from './rule-graph';

/** 點位的可選狀態；數值點位為 undefined。 */
export type StateOption = { readonly value: number; readonly text: string };

export type CatalogPoint = {
  readonly id: string;
  /** 「設備－點位」 */
  readonly label: string;
  readonly states?: readonly StateOption[];
  readonly unit: string;
  readonly writable: boolean;
  readonly arming: boolean;
  /** 所屬設備的子系統與所在頁面 */
  readonly subsystemId: string;
  readonly floorId: string;
};

export type AlarmSource = {
  readonly source: 'group' | 'point';
  readonly id: string;
  readonly label: string;
};

/** 連動可引用的點位、警報與控制對象。 */
export type Catalog = {
  readonly points: readonly CatalogPoint[];
  readonly alarms: readonly AlarmSource[];
  readonly point: (id: string) => CatalogPoint | undefined;
};

function statesOf(point: IoPoint): StateOption[] | undefined {
  const { decode } = point;
  if (decode.kind === 'bit' || decode.kind === 'registerBit')
    return [
      { value: 0, text: point.offText || '0' },
      { value: 1, text: point.onText || '1' },
    ];
  const codes = multiStates(point);
  if (!codes) return undefined;
  return codes.map(({ code, text }) => ({
    value: decode.kind === 'bitPair' ? parseInt(code, 2) : Number(code),
    text: text || code,
  }));
}

export function buildCatalog(
  data: IoData,
  groups: readonly AlarmGroup[],
  site = siteInfo(),
): Catalog {
  const equipmentName = (id: string) =>
    data.equipment.find((item) => item.id === id)?.name ?? '未指定設備';
  const equipmentOf = (id: string) =>
    data.equipment.find((item) => item.id === id);
  const points = data.points.map((point): CatalogPoint => ({
    subsystemId: equipmentOf(point.equipmentId)?.subsystemId ?? '',
    floorId: equipmentOf(point.equipmentId)?.floorId ?? '',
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

export function loadCatalog(): Catalog {
  const data = loadIo();
  const site = siteInfo();
  const groups = loadGroups(alarmRows(data, placeOf(data, site)), site.floors);
  return buildCatalog(data, groups, site);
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

export const kindNames: Record<NodeKind, string> = {
  point: '點位',
  alarm: '警報',
  time: '時段',
  compare: '比較',
  and: '且（全部成立）',
  or: '或（任一成立）',
  not: '反向',
  sustain: '持續',
  offDelay: '延後解除',
  action: '控制',
  notify: '警報／紀錄',
};

export type NodeGroup = 'input' | 'logic' | 'action';

export const groupOfKind = (kind: NodeKind): NodeGroup =>
  kind === 'point' || kind === 'alarm' || kind === 'time'
    ? 'input'
    : isActionKind(kind)
      ? 'action'
      : 'logic';

/** 寫入值的顯示文字：狀態文字、警報開關或數值加單位。 */
export function valueText(
  catalog: Catalog,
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

export function daysText(days: readonly number[]) {
  const sorted = [...days].sort();
  if (sorted.join() === '1,2,3,4,5') return '週一至週五';
  if (sorted.length === 7) return '每天';
  if (sorted.join() === '0,6') return '週末';
  return sorted.map((day) => `週${dayNames[day]}`).join('、') || '未選星期';
}

/** 節點的一行說明。 */
export function describe(catalog: Catalog, config: NodeConfig): string {
  switch (config.kind) {
    case 'point':
      return catalog.point(config.pointId)?.label ?? '未選擇點位';
    case 'alarm':
      return (
        (catalog.alarms.find(
          (item) => item.source === config.source && item.id === config.id,
        )?.label ?? '未選擇警報') + ' 發生中'
      );
    case 'time':
      return `${daysText(config.days)} ${config.from}–${config.to}`;
    case 'compare': {
      const op = compareOps.find((item) => item.op === config.op)?.text;
      if (config.op === 'between')
        return `在 ${config.value ?? '？'}～${config.value2 ?? '？'} 之間`;
      return `${op} ${config.value ?? '？'}`;
    }
    case 'and':
      return '輸入全部成立';
    case 'or':
      return '任一輸入成立';
    case 'not':
      return '成立與不成立互換';
    case 'sustain':
      return `連續成立 ${config.seconds} 秒`;
    case 'offDelay':
      return `解除後再維持 ${config.seconds} 秒`;
    case 'notify':
      return `${config.level ? `${config.level}警報` : '只寫紀錄'}：${config.text || '未填寫說明'}`;
    case 'action': {
      const name = catalog.point(config.pointId)?.label ?? '未選擇對象';
      return `${name}${config.arming ? ' 警報開關' : ''}`;
    }
  }
}

/** 比較節點接上點位後，用點位狀態文字說明比較值。 */
export function describeCompare(
  catalog: Catalog,
  config: Extract<NodeConfig, { kind: 'compare' }>,
  pointId: string | undefined,
) {
  const point = pointId ? catalog.point(pointId) : undefined;
  if (!point?.states || config.op === 'between')
    return describe(catalog, config);
  const op = compareOps.find((item) => item.op === config.op)?.text;
  return `${op} ${valueText(catalog, point.id, config.value)}`;
}

/** 接上有狀態點位的比較只能是＝或≠，比較值須為其中一個狀態；不符時改為＝並清除比較值。 */
export function fitCompares(graph: RuleGraph, catalog: Catalog): RuleGraph {
  let changed = false;
  const nodes = graph.nodes.map((node) => {
    const { config } = node;
    if (config.kind !== 'compare') return node;
    const source = nodeById(graph, inputsOf(graph, node.id)[0] ?? '');
    if (source?.config.kind !== 'point') return node;
    const states = catalog.point(source.config.pointId)?.states;
    if (!states) return node;
    const opFits = config.op === 'eq' || config.op === 'ne';
    const valueFits =
      config.value === null ||
      states.some(({ value }) => value === config.value);
    if (opFits && valueFits) return node;
    changed = true;
    return {
      ...node,
      config: {
        ...config,
        op: opFits ? config.op : ('eq' as const),
        value: valueFits ? config.value : null,
        value2: undefined,
      },
    };
  });
  return changed ? { ...graph, nodes } : graph;
}

/** 控制對象仍有效：點位存在，且仍可控制（或仍提供警報開關）。 */
export function targetValid(
  catalog: Catalog,
  pointId: string,
  arming: boolean,
) {
  const point = catalog.point(pointId);
  return !!point && (arming ? point.arming : point.writable);
}

const shortName = (label: string) => label.slice(label.lastIndexOf('－') + 1);

/** 節點的公式：判斷節點以輸入名稱展開（較深的層以「…」表示），動作列出成立與解除時的值。 */
export function formulaOf(
  catalog: Catalog,
  graph: RuleGraph,
  id: string,
): string {
  const term = (nodeId: string | undefined, depth: number): string => {
    const node = nodeId ? nodeById(graph, nodeId) : undefined;
    if (!node) return '？';
    const { config } = node;
    const inputs = inputsOf(graph, node.id);
    const child = (index = 0) => term(inputs[index], depth + 1);
    switch (config.kind) {
      case 'point':
        return shortName(catalog.point(config.pointId)?.label ?? '點位');
      case 'alarm':
        return describe(catalog, config)
          .replace(/^群組：/, '')
          .replace(/^.*－/, '');
      case 'time':
        return `${daysText(config.days)} ${config.from}–${config.to}`;
      case 'compare': {
        const source = nodeById(graph, inputs[0] ?? '');
        const pointId =
          source?.config.kind === 'point' ? source.config.pointId : '';
        const value = (v: number | null | undefined) =>
          pointId
            ? valueText(catalog, pointId, v ?? undefined).replace(
                '不動作',
                '？',
              )
            : (v ?? '？');
        if (config.op === 'between')
          return `${value(config.value)} ≦ ${child()} ≦ ${value(config.value2)}`;
        const op = compareOps.find((item) => item.op === config.op)?.text;
        return `${child()} ${op} ${value(config.value)}`;
      }
      case 'and':
      case 'or': {
        if (depth > 1) return '…';
        const joined =
          inputs
            .map((_, index) => child(index))
            .join(config.kind === 'and' ? ' 且 ' : ' 或 ') || '？';
        return depth > 0 ? `(${joined})` : joined;
      }
      case 'not':
        return `非 ${depth > 1 ? '…' : `(${child()})`}`;
      case 'sustain':
        return `${depth > 0 ? '…' : child()} 連續 ${config.seconds} 秒`;
      case 'offDelay':
        return `${depth > 0 ? '…' : child()}，解除延後 ${config.seconds} 秒`;
      case 'notify':
        return config.level
          ? `成立→產生${config.level}警報／解除→恢復`
          : '成立／解除→寫入操作紀錄';
      case 'action':
        return `成立→${valueText(catalog, config.pointId, config.onTrue, config.arming)}／解除→${valueText(catalog, config.pointId, config.onFalse, config.arming)}`;
    }
  };
  return term(id, 0);
}

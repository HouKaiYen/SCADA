import {
  valueText,
  type ControlTargetCatalog,
} from '@/features/control-targets';
import type { PreviewState, previewRule } from '../api/rule-api';
import { isActionKind, type NodeResult, type RuleGraph } from './rule-graph';

type Preview = Awaited<ReturnType<typeof previewRule>>;

export type TrialLogEntry = { readonly time: string; readonly text: string };

/** 成立、不成立、未知（輸入資料不可用） */
type Truth = boolean | undefined;

export const unavailable = 'unavailable';

export type TrialInputs = {
  readonly points: Readonly<Record<string, number | typeof unavailable>>;
  readonly alarms: Readonly<Record<string, Truth>>;
  /** 時段節點：依目前時間、強制成立、強制不成立 */
  readonly windows: Readonly<Record<string, 'clock' | 'on' | 'off'>>;
};

export const alarmKey = (source: string, id: string) => `${source}:${id}`;

/** 試算預設值：有狀態的點位取第一個狀態，數值點位為 0，警報未發生。 */
export function demoInputs(
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
): TrialInputs {
  const points: Record<string, number> = {};
  for (const { config } of graph.nodes)
    if (config.kind === 'point' && config.pointId)
      points[config.pointId] =
        catalog.point(config.pointId)?.states?.[0]?.value ?? 0;
  return { points, alarms: {}, windows: {} };
}

/** 試算要送給伺服器的輸入：每個輸入節點都帶指定值，不沿用現場讀值。 */
export function requestInputs(graph: RuleGraph, inputs: TrialInputs) {
  const points: Record<string, number | null> = {};
  const alarms: Record<string, boolean | null> = {};
  const window: Record<string, boolean> = {};
  for (const { id, config } of graph.nodes) {
    if (config.kind === 'point' && config.pointId) {
      const value = inputs.points[config.pointId] ?? 0;
      points[config.pointId] = value === unavailable ? null : value;
    } else if (config.kind === 'alarm' && config.id) {
      const key = alarmKey(config.source, config.id);
      alarms[key] = key in inputs.alarms ? (inputs.alarms[key] ?? null) : false;
    } else if (config.kind === 'time') {
      const mode = inputs.windows[id];
      if (mode === 'on' || mode === 'off') window[id] = mode === 'on';
    }
  }
  return { points, alarms, window };
}

/** 下一次試算要帶回的狀態：只有動作節點的結果與計時。 */
export const nextState = (graph: RuleGraph, next: Preview): PreviewState => ({
  results: Object.fromEntries(
    graph.nodes
      .filter(({ config }) => isActionKind(config.kind))
      .map(({ id }) => [id, next.results[id] ?? null])
      .filter(([, value]) => typeof value !== 'number'),
  ),
  timers: next.timers,
});

/** 畫布上各節點的結果與剩餘秒數。 */
export const nodeResults = (
  next: Preview,
): Readonly<Record<string, NodeResult>> =>
  Object.fromEntries(
    Object.entries(next.results).map(([id, value]) => [
      id,
      { value: value ?? undefined, remaining: next.remaining[id] },
    ]),
  );

/** 這次判斷會送出的控制與通知，寫成紀錄文字。 */
export const trialLog = (
  next: Preview,
  catalog: ControlTargetCatalog,
  time: string,
): readonly TrialLogEntry[] => [
  ...next.dispatches.map((item) => ({
    time,
    text: `${item.onTrue ? '成立' : '解除'}：${
      catalog.point(item.pointId)?.label ?? item.pointId
    }${item.arming ? ' 警報開關' : ''} → ${valueText(catalog, item.pointId, item.value, item.arming)}`,
  })),
  ...next.notices.map((item) => ({
    time,
    text: item.level
      ? `${item.onTrue ? `產生${item.level}警報` : '警報恢復'}：${item.text}（由連動觸發）`
      : `寫入操作紀錄：${item.text}（${item.onTrue ? '成立' : '解除'}，由連動觸發）`,
  })),
];

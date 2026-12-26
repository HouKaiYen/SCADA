import type { ControlTargetCatalog } from '@/features/control-targets';
import type { RuleGraph } from './rule-graph';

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

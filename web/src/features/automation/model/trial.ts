import type { ControlTargetCatalog } from '@/features/control-targets';
import {
  evaluate,
  type Evaluation,
  type RuleGraph,
  type Timers,
  type Truth,
} from './rule-graph';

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

/** 瀏覽器內判斷一次（虛擬按鍵範例用；連動頁的試算由伺服器判斷）。 */
export function evaluateTrial(
  graph: RuleGraph,
  inputs: TrialInputs,
  timers: Timers,
  now = new Date(),
): Evaluation {
  return evaluate(
    graph,
    {
      point: (id) => {
        // 試算中才加入的點位先以 0 計算
        if (!(id in inputs.points)) return 0;
        const value = inputs.points[id];
        return value === unavailable ? undefined : value;
      },
      alarm: (source, id) => {
        const key = alarmKey(source, id);
        return key in inputs.alarms ? inputs.alarms[key] : false;
      },
      now,
      window: (nodeId) => {
        const mode = inputs.windows[nodeId];
        return mode === 'on' ? true : mode === 'off' ? false : undefined;
      },
    },
    timers,
  );
}

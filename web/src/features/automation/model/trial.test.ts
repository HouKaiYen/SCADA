import { describe, expect, it } from 'vitest';
import type { RuleGraph } from './rule-graph';
import { nextState, requestInputs, unavailable } from './trial';

const node = (id: string, config: object) =>
  ({ id, config, x: 0, y: 0 }) as RuleGraph['nodes'][number];
const graph: RuleGraph = {
  nodes: [
    node('p', { kind: 'point', pointId: 'temp' }),
    node('t', { kind: 'time' }),
    node('w', { kind: 'action' }),
    node('n', { kind: 'and' }),
  ],
  edges: [],
};

describe('試算的輸入與狀態', () => {
  it('每個輸入節點都帶指定值；資料不可用送 null，依目前時間的時段不送', () => {
    expect(
      requestInputs(graph, {
        points: { temp: unavailable },
        alarms: {},
        windows: { t: 'clock' },
      }),
    ).toEqual({ points: { temp: null }, alarms: {}, window: {} });
  });

  it('下一次只帶回動作節點的非數值結果與計時', () => {
    const next = {
      results: { w: true, n: false },
      timers: {},
      remaining: {},
      dispatches: [],
      notices: [],
    } as unknown as Parameters<typeof nextState>[1];
    expect(nextState(graph, next)).toEqual({
      results: { w: true },
      timers: {},
    });
  });
});

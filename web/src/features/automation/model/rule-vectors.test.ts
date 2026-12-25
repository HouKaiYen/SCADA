import { describe, expect, it } from 'vitest';
// 向量放在儲存庫的 tests/，後端測試讀同一份；@/ 別名只涵蓋 src
// eslint-disable-next-line no-restricted-imports
import shared from '../../../../../tests/rule-vectors.json';
import {
  dispatches,
  evaluate,
  notices,
  validate,
  type Evaluation,
  type RuleGraph,
} from './rule-graph';

/**
 * 前後端共用的測試向量：後端 RuleVectorTests 讀同一份檔案，兩邊結果必須相同。
 * 值為 null 代表未知。
 */
type Step = {
  at: string;
  points: Record<string, number | null>;
  alarms?: Record<string, boolean>;
  window?: Record<string, boolean>;
  results: Record<string, number | boolean | null>;
  remaining?: Record<string, number>;
  dispatches?: (string | number)[][];
  notices?: string[][];
};

describe('共用規則向量', () => {
  it.each(shared.vectors)('$name', (vector) => {
    const graph = vector.graph as unknown as RuleGraph;
    let previous: Evaluation = { results: {}, timers: {} };
    for (const step of vector.steps as unknown as Step[]) {
      const next = evaluate(
        graph,
        {
          point: (id) => step.points[id] ?? undefined,
          alarm: (source, id) => step.alarms?.[`${source}:${id}`],
          now: new Date(step.at),
          window: (id) => step.window?.[id],
        },
        previous.timers,
      );
      for (const [id, value] of Object.entries(step.results))
        expect([step.at, id, next.results[id].value ?? null]).toEqual([
          step.at,
          id,
          value,
        ]);
      expect(
        Object.fromEntries(
          Object.entries(next.results).flatMap(([id, result]) =>
            result.remaining === undefined ? [] : [[id, result.remaining]],
          ),
        ),
      ).toEqual(step.remaining ?? {});
      expect(
        dispatches(graph, previous.results, next.results).map((item) => [
          item.nodeId,
          item.value,
          item.when,
        ]),
      ).toEqual(step.dispatches ?? []);
      expect(
        notices(graph, previous.results, next.results).map((item) => [
          item.nodeId,
          item.when,
        ]),
      ).toEqual(step.notices ?? []);
      previous = next;
    }
  });

  it.each(shared.validations)('發布檢查：$name', ({ graph, problems }) => {
    expect(
      validate(graph as unknown as RuleGraph).map((item) => [
        item.nodeId ?? null,
        item.text,
      ]),
    ).toEqual(problems);
  });
});

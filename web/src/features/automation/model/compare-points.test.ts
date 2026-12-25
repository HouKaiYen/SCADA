import { describe, expect, it } from 'vitest';
import {
  connect,
  connectProblem,
  dispatches,
  evaluate,
  fromForm,
  toForm,
  validate,
  type RuleForm,
  type RuleGraph,
} from './rule-graph';
import { formulaOf } from './rule-catalog';

const ids = () => {
  let next = 0;
  return () => `n${++next}`;
};

// 規格「比較兩個點位」：回風溫度 ＞ 溫度設定值，成立時排風機啟動、解除時停止
const form: RuleForm = {
  when: {
    type: 'group',
    op: 'and',
    items: [
      {
        type: 'point',
        pointId: 'ret',
        op: 'gt',
        value: null,
        valuePointId: 'set',
      },
    ],
  },
  sustain: 0,
  offDelay: 0,
  actions: [{ pointId: 'fan', arming: false, onTrue: 1, onFalse: 0 }],
};

const graph = fromForm(form, ids());
const compareId = graph.nodes.find(
  ({ config }) => config.kind === 'compare',
)!.id;
const now = new Date(2026, 11, 15, 10, 0);

const at = (values: Record<string, number | undefined>, g = graph) =>
  evaluate(g, {
    point: (id) => values[id],
    alarm: () => undefined,
    now,
  }).results;

const sent = (
  before: Record<string, number | undefined>,
  after: Record<string, number | undefined>,
) =>
  dispatches(graph, at(before), at(after)).map(
    ({ pointId, value }) => `${pointId}=${value}`,
  );

const pointOf = (g: RuleGraph, id: string) => {
  const config = g.nodes.find((node) => node.id === id)!.config;
  return config.kind === 'point' ? config.pointId : '';
};

describe('比較兩個點位', () => {
  it('回風溫度超過設定值時排風機啟動；設定值改為 28 後停止', () => {
    expect(sent({ ret: 25, set: 26 }, { ret: 27, set: 26 })).toEqual(['fan=1']);
    expect(sent({ ret: 27, set: 26 }, { ret: 27, set: 28 })).toEqual(['fan=0']);
  });

  it('任一點位資料不可用時結果為未知，不送出動作', () => {
    expect(at({ ret: undefined, set: 26 })[compareId].value).toBeUndefined();
    expect(at({ ret: 27, set: undefined })[compareId].value).toBeUndefined();
    expect(sent({ ret: 25, set: 26 }, { ret: 27, set: undefined })).toEqual([]);
  });

  it('連線帶埠：回風溫度接 a、設定值接 b', () => {
    const into = graph.edges.filter(({ to }) => to === compareId);
    const b = into.find(({ toPort }) => toPort === 'b')!;
    const a = into.find(({ toPort }) => toPort !== 'b')!;
    expect(pointOf(graph, b.from)).toBe('set');
    expect(pointOf(graph, a.from)).toBe('ret');
  });

  it('省略埠的舊資料視為接到 a，仍可評估', () => {
    const legacy: RuleGraph = {
      nodes: [
        { id: 'p', config: { kind: 'point', pointId: 'ret' }, x: 0, y: 0 },
        {
          id: 'c',
          config: { kind: 'compare', op: 'gt', value: 26 },
          x: 0,
          y: 0,
        },
      ],
      edges: [{ from: 'p', to: 'c' }],
    };
    expect(at({ ret: 27 }, legacy).c.value).toBe(true);
    expect(at({ ret: 25 }, legacy).c.value).toBe(false);
  });

  it('只接 a 時用固定值，與舊行為相同', () => {
    const fixed = fromForm(
      {
        ...form,
        when: {
          ...form.when,
          items: [{ type: 'point', pointId: 'ret', op: 'gt', value: 26 }],
        },
      },
      ids(),
    );
    const id = fixed.nodes.find(({ config }) => config.kind === 'compare')!.id;
    expect(at({ ret: 27 }, fixed)[id].value).toBe(true);
    expect(toForm(fixed)?.when.items[0]).not.toHaveProperty('valuePointId');
  });

  it('公式顯示「回風溫度 ＞ 溫度設定值」', () => {
    const catalog = {
      points: [],
      alarms: [],
      point: (id: string) => ({
        id,
        label: id === 'ret' ? '空調箱－回風溫度' : '空調箱－溫度設定值',
        unit: '℃',
        writable: false,
        arming: false,
        subsystemId: 'hvac',
        pageId: '3F',
      }),
    };
    expect(formulaOf(catalog, graph, compareId)).toBe('回風溫度 ＞ 溫度設定值');
  });

  it('b 只接數值：布林輸出被拒絕並說明原因，也不能接同一個節點兩次', () => {
    const withAlarm: RuleGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        {
          id: 'al',
          config: { kind: 'alarm', source: 'group', id: 'x' },
          x: 0,
          y: 0,
        },
      ],
    };
    expect(connectProblem(withAlarm, 'al', compareId, 'b')).toMatch('比較');
    const aSource = graph.edges.find(
      ({ to, toPort }) => to === compareId && toPort !== 'b',
    )!.from;
    expect(connectProblem(graph, aSource, compareId, 'b')).toBeTruthy();
  });

  it('連到 b 取代原本的 b，不影響 a', () => {
    const extra: RuleGraph = {
      ...graph,
      nodes: [
        ...graph.nodes,
        { id: 'p3', config: { kind: 'point', pointId: 'x' }, x: 0, y: 0 },
      ],
    };
    const into = connect(extra, 'p3', compareId, 'b').edges.filter(
      ({ to }) => to === compareId,
    );
    expect(into).toHaveLength(2);
    expect(into.find(({ toPort }) => toPort === 'b')?.from).toBe('p3');
  });

  it('接了 b 就不需要固定值；範圍比較接 b 或缺 a 要提示', () => {
    expect(validate(graph).map(({ text }) => text)).not.toContain('缺少比較值');
    const between: RuleGraph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.id === compareId
          ? {
              ...node,
              config: { kind: 'compare', op: 'between', value: 1, value2: 2 },
            }
          : node,
      ),
    };
    expect(validate(between).map(({ text }) => text)).toContain(
      '範圍比較不能再接點位',
    );
    const onlyB: RuleGraph = {
      ...graph,
      edges: graph.edges.filter(({ toPort }) => toPort === 'b'),
    };
    expect(validate(onlyB).map(({ text }) => text)).toContain('輸入未接上');
  });

  it('表單與節點圖互轉保留比較對象為點位', () => {
    expect(toForm(graph)?.when.items[0]).toMatchObject({
      type: 'point',
      pointId: 'ret',
      valuePointId: 'set',
    });
  });

  it('b 接到不是點位的節點時不能以表單表示', () => {
    const odd: RuleGraph = {
      ...graph,
      nodes: graph.nodes.map((node) =>
        node.config.kind === 'point' && node.config.pointId === 'set'
          ? { ...node, config: { kind: 'and' } }
          : node,
      ),
    };
    expect(toForm(odd)).toBeUndefined();
  });
});

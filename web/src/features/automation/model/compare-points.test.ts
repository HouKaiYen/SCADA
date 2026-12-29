import { describe, expect, it } from 'vitest';
import {
  connect,
  connectProblem,
  validate,
  type RuleGraph,
} from './rule-graph';
import { fromForm, toForm, type RuleForm } from './rule-form';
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
const pointOf = (g: RuleGraph, id: string) => {
  const config = g.nodes.find((node) => node.id === id)!.config;
  return config.kind === 'point' ? config.pointId : '';
};

describe('比較兩個點位', () => {
  it('連線帶埠：回風溫度接 a、設定值接 b', () => {
    const into = graph.edges.filter(({ to }) => to === compareId);
    const b = into.find(({ toPort }) => toPort === 'b')!;
    const a = into.find(({ toPort }) => toPort !== 'b')!;
    expect(pointOf(graph, b.from)).toBe('set');
    expect(pointOf(graph, a.from)).toBe('ret');
  });

  it('只接 a 時用固定值', () => {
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
    expect(fixed.edges.filter(({ to }) => to === id)).toHaveLength(1);
    expect(validate(fixed)).toEqual([]);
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

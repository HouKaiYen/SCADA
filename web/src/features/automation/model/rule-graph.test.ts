import { describe, expect, it } from 'vitest';
import {
  connect,
  connectProblem,
  defaultInputPort,
  disconnect,
  disconnectPort,
  validate,
  type RuleGraph,
} from './rule-graph';
import { fromForm, toForm, type RuleForm } from './rule-form';

const ids = () => {
  let next = 0;
  return () => `n${++next}`;
};

const fireStopsAhu: RuleForm = {
  when: {
    type: 'group',
    op: 'and',
    items: [{ type: 'alarm', source: 'group', id: 'fire-3f' }],
  },
  sustain: 0,
  offDelay: 0,
  actions: [{ pointId: 'ahu-run', arming: false, onTrue: 0, onFalse: null }],
};

const nightLight: RuleForm = {
  when: {
    type: 'group',
    op: 'and',
    items: [
      { type: 'time', days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' },
      { type: 'point', pointId: 'pir', op: 'eq', value: 1 },
    ],
  },
  sustain: 5,
  offDelay: 0,
  actions: [{ pointId: 'light', arming: false, onTrue: 1, onFalse: 0 }],
};

describe('連線與檢查', () => {
  const graph: RuleGraph = {
    nodes: [
      { id: 'p', config: { kind: 'point', pointId: 'tt' }, x: 0, y: 0 },
      { id: 'c', config: { kind: 'compare', op: 'gt', value: 28 }, x: 0, y: 0 },
      { id: 'a', config: { kind: 'and' }, x: 0, y: 0 },
      { id: 'n', config: { kind: 'not' }, x: 0, y: 0 },
      {
        id: 'act',
        config: {
          kind: 'action',
          pointId: 'ef',
          arming: false,
          onTrue: 1,
          onFalse: null,
        },
        x: 0,
        y: 0,
      },
    ],
    edges: [
      { from: 'p', to: 'c' },
      { from: 'c', to: 'a' },
      { from: 'a', to: 'n' },
    ],
  };

  it('型別不符的連線被拒絕並說明原因', () => {
    expect(connectProblem(graph, 'p', 'a')).toMatch('比較');
    expect(connectProblem(graph, 'c', 'c')).toBeTruthy();
    expect(connectProblem(graph, 'act', 'a')).toBe('動作沒有輸出');
  });

  it('會形成循環的連線被拒絕', () => {
    expect(connectProblem(graph, 'n', 'a')).toBe('會形成循環');
  });

  it('只接一條的輸入會被新連線取代', () => {
    const next = connect(connect(graph, 'a', 'act'), 'n', 'act');
    expect(next.edges.filter(({ to }) => to === 'act')).toEqual([
      { from: 'n', to: 'act' },
    ]);
  });

  it('發布檢查標示未接上的節點與只接一個輸入的且', () => {
    const problems = validate(graph);
    expect(problems).toContainEqual({ nodeId: 'a', text: '至少要接兩個輸入' });
    expect(problems).toContainEqual({ nodeId: 'act', text: '輸入未接上' });
    expect(problems).toContainEqual({
      nodeId: 'n',
      text: '輸出未接到任何節點',
    });
  });
});

describe('表單投影', () => {
  it('表單產生的圖可以轉回相同的表單', () => {
    expect(toForm(fromForm(nightLight, ids()))).toEqual({
      ...nightLight,
      when: {
        ...nightLight.when,
        items: [
          { ...nightLight.when.items[0], negate: false },
          { ...nightLight.when.items[1], value2: undefined, negate: false },
        ],
      },
    });
  });

  it('單一條件的表單產生的圖沒有多餘的且', () => {
    const graph = fromForm(fireStopsAhu, ids());
    expect(graph.nodes.map(({ config }) => config.kind)).toEqual([
      'alarm',
      'action',
    ]);
    expect(toForm(graph)?.when.items).toHaveLength(1);
  });

  it('同一個判斷接到兩組動作時不能以表單表示', () => {
    const base = fromForm(fireStopsAhu, ids());
    const alarm = base.nodes[0];
    const shared: RuleGraph = {
      nodes: [
        ...base.nodes,
        { id: 'not', config: { kind: 'not' }, x: 0, y: 0 },
        {
          id: 'act2',
          config: {
            kind: 'action',
            pointId: 'ef',
            arming: false,
            onTrue: 1,
            onFalse: null,
          },
          x: 0,
          y: 0,
        },
      ],
      edges: [
        ...base.edges,
        { from: alarm.id, to: 'not' },
        { from: 'not', to: 'act2' },
      ],
    };
    expect(toForm(shared)).toBeUndefined();
  });
});

describe('節點公式與比較修正', async () => {
  const { formulaOf, fitCompares } = await import('./rule-catalog');
  const catalog = {
    points: [],
    alarms: [],
    point: (id: string) =>
      id === 'tt'
        ? {
            id,
            label: '空調箱－回風溫度',
            unit: '℃',
            writable: false,
            arming: false,
            subsystemId: 'hvac',
            pageId: '3F',
          }
        : id === 'fire'
          ? {
              id,
              label: '受信總機－火警',
              unit: '',
              writable: false,
              arming: false,
              subsystemId: 'hvac',
              pageId: '3F',
              states: [
                { value: 0, text: '正常' },
                { value: 1, text: '火警' },
              ],
            }
          : undefined,
  };
  const graph: RuleGraph = {
    nodes: [
      { id: 'p', config: { kind: 'point', pointId: 'tt' }, x: 0, y: 0 },
      { id: 'c', config: { kind: 'compare', op: 'gt', value: 28 }, x: 0, y: 0 },
      { id: 'f', config: { kind: 'point', pointId: 'fire' }, x: 0, y: 0 },
      { id: 'cf', config: { kind: 'compare', op: 'gt', value: 1 }, x: 0, y: 0 },
      { id: 'a', config: { kind: 'and' }, x: 0, y: 0 },
    ],
    edges: [
      { from: 'p', to: 'c' },
      { from: 'f', to: 'cf' },
      { from: 'c', to: 'a' },
      { from: 'cf', to: 'a' },
    ],
  };

  it('比較與且以輸入名稱寫出公式', () => {
    expect(formulaOf(catalog, graph, 'c')).toBe('回風溫度 ＞ 28 ℃');
    expect(formulaOf(catalog, graph, 'a')).toBe(
      '回風溫度 ＞ 28 ℃ 且 火警 ＞ 火警',
    );
  });

  it('接上有狀態的點位時，比較改為＝，與畫面一致', () => {
    const fixed = fitCompares(graph, catalog);
    expect(fixed.nodes.find(({ id }) => id === 'cf')?.config).toMatchObject({
      op: 'eq',
      value: 1,
    });
    expect(fixed.nodes.find(({ id }) => id === 'c')?.config).toMatchObject({
      op: 'gt',
    });
    expect(formulaOf(catalog, fixed, 'a')).toBe(
      '回風溫度 ＞ 28 ℃ 且 火警 ＝ 火警',
    );
  });
});

describe('警報／紀錄', () => {
  const form: RuleForm = {
    ...fireStopsAhu,
    notices: [{ level: '重大', text: '3F 火警，空調已停止' }],
  };

  it('表單與規則圖互轉時保留警報／紀錄', () => {
    expect(toForm(fromForm(form, ids()))?.notices).toEqual(form.notices);
  });

  it('沒有說明的警報／紀錄不能發布', () => {
    const graph = fromForm(
      { ...form, notices: [{ level: null, text: ' ' }] },
      ids(),
    );
    expect(validate(graph).map(({ text }) => text)).toContain('未填寫說明');
  });
});

describe('還沒加動作的規則', () => {
  it('只有條件、沒有動作時仍可用表單檢視，條件保留', () => {
    const form: RuleForm = { ...nightLight, actions: [] };
    const back = toForm(fromForm(form, ids()));
    expect(back?.when).toMatchObject(nightLight.when);
    expect(back?.actions).toEqual([]);
    expect(back?.sustain).toBe(nightLight.sustain);
  });
});

describe('自動排列', () => {
  // 連線由來源右側水平接到目標左側；中間欄位在同一列有節點時會被蓋住
  const covered = ({ nodes, edges }: RuleGraph) => {
    const at = new Map(nodes.map((node) => [node.id, node]));
    return edges.flatMap(({ from, to }) => {
      const [start, end] = [at.get(from)!, at.get(to)!];
      return nodes
        .filter(
          (node) =>
            node.x > start.x &&
            node.x < end.x &&
            node.y === start.y &&
            node.y === end.y,
        )
        .map((node) => `${from}→${to} 經過 ${node.id}`);
    });
  };

  it('跨欄的連線不會被中間的節點蓋住', () => {
    expect(covered(fromForm(nightLight, ids()))).toEqual([]);
  });

  it('同一欄的節點不重疊，動作在最右欄', () => {
    const { nodes } = fromForm(
      {
        ...nightLight,
        actions: [
          ...nightLight.actions,
          { pointId: 'fan', arming: false, onTrue: 1, onFalse: null },
        ],
      },
      ids(),
    );
    const places = nodes.map(({ x, y }) => `${x},${y}`);
    expect(new Set(places).size).toBe(nodes.length);
    const right = Math.max(...nodes.map(({ x }) => x));
    expect(
      nodes
        .filter(({ config }) => config.kind === 'action')
        .every(({ x }) => x === right),
    ).toBe(true);
  });
});

describe('接點與拔線', () => {
  const compare = (op: 'gt' | 'between'): RuleGraph => ({
    nodes: [
      {
        id: 'c',
        config: { kind: 'compare', op } as RuleGraph['nodes'][number]['config'],
        x: 0,
        y: 0,
      },
    ],
    edges: [{ from: 'p', to: 'c', toPort: 'a' }],
  });

  it('比較節點 a 已接時預設接 b，區間比較仍接 a', () => {
    expect(defaultInputPort(compare('gt'), 'c')).toBe('b');
    expect(defaultInputPort({ ...compare('gt'), edges: [] }, 'c')).toBe('a');
    expect(defaultInputPort(compare('between'), 'c')).toBe('a');
  });

  it('拔線只移除指定的接點或節點間的線', () => {
    const graph: RuleGraph = {
      nodes: [],
      edges: [
        { from: 'p', to: 'c' },
        { from: 'q', to: 'c', toPort: 'b' },
      ],
    };
    expect(disconnectPort(graph, 'c', 'a').edges).toEqual([graph.edges[1]]);
    expect(disconnect(graph, 'q', 'c').edges).toEqual([graph.edges[0]]);
    expect(graph.edges).toHaveLength(2);
  });
});

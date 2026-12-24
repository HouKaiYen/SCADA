import { describe, expect, it } from 'vitest';
import {
  connect,
  connectProblem,
  dispatches,
  evaluate,
  fromForm,
  inWindow,
  toForm,
  validate,
  type Inputs,
  type RuleForm,
  type RuleGraph,
} from './rule-graph';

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

const inputs = (
  values: Record<string, number | undefined>,
  now: Date,
  alarms: Record<string, boolean | undefined> = {},
): Inputs => ({
  point: (id) => values[id],
  alarm: (_source, id) => alarms[id],
  now,
});

// 2026-12-15 為週二
const tuesday = (time: string, seconds = 0) => {
  const [h, m] = time.split(':').map(Number);
  return new Date(2026, 11, 15, h, m, seconds);
};

describe('規則觸發', () => {
  it('3F 火警群組發生時對 AHU-01 送出關，只送一次', () => {
    const graph = fromForm(fireStopsAhu, ids());
    const now = tuesday('09:00');
    const quiet = evaluate(graph, inputs({}, now, { 'fire-3f': false }));
    const fire = evaluate(graph, inputs({}, now, { 'fire-3f': true }));
    expect(dispatches(graph, quiet.results, fire.results)).toEqual([
      expect.objectContaining({ pointId: 'ahu-run', value: 0, when: 'onTrue' }),
    ]);
    expect(dispatches(graph, fire.results, fire.results)).toEqual([]);
  });

  it('下班時段有人持續 5 秒才開燈，無人時關燈；白天不動作', () => {
    const graph = fromForm(nightLight, ids());
    const idle = evaluate(graph, inputs({ pir: 0 }, tuesday('20:00')));
    const seen = evaluate(
      graph,
      inputs({ pir: 1 }, tuesday('20:00', 1)),
      idle.timers,
    );
    expect(dispatches(graph, idle.results, seen.results)).toEqual([]);
    const held = evaluate(
      graph,
      inputs({ pir: 1 }, tuesday('20:00', 6)),
      seen.timers,
    );
    expect(dispatches(graph, seen.results, held.results)).toEqual([
      expect.objectContaining({ pointId: 'light', value: 1 }),
    ]);
    const gone = evaluate(
      graph,
      inputs({ pir: 0 }, tuesday('20:01')),
      held.timers,
    );
    expect(dispatches(graph, held.results, gone.results)).toEqual([
      expect.objectContaining({ pointId: 'light', value: 0, when: 'onFalse' }),
    ]);

    const day = evaluate(graph, inputs({ pir: 0 }, tuesday('10:00')));
    const dayHeld = evaluate(
      graph,
      inputs({ pir: 1 }, tuesday('10:00', 9)),
      evaluate(graph, inputs({ pir: 1 }, tuesday('10:00')), day.timers).timers,
    );
    expect(dispatches(graph, day.results, dayHeld.results)).toEqual([]);
  });

  it('持續期間中斷就重新計時', () => {
    const graph = fromForm(nightLight, ids());
    const a = evaluate(graph, inputs({ pir: 1 }, tuesday('20:00', 0)));
    const b = evaluate(
      graph,
      inputs({ pir: 0 }, tuesday('20:00', 3)),
      a.timers,
    );
    const c = evaluate(
      graph,
      inputs({ pir: 1 }, tuesday('20:00', 4)),
      b.timers,
    );
    const d = evaluate(
      graph,
      inputs({ pir: 1 }, tuesday('20:00', 7)),
      c.timers,
    );
    const action = graph.nodes.find(({ config }) => config.kind === 'action')!;
    expect(d.results[action.id].value).toBe(false);
  });

  it('延後解除：條件解除後維持 N 秒才送出解除動作', () => {
    const graph = fromForm({ ...nightLight, sustain: 0, offDelay: 60 }, ids());
    const action = graph.nodes.find(({ config }) => config.kind === 'action')!;
    const on = evaluate(graph, inputs({ pir: 1 }, tuesday('20:00')));
    const off = evaluate(
      graph,
      inputs({ pir: 0 }, tuesday('20:00', 30)),
      on.timers,
    );
    expect(off.results[action.id].value).toBe(true);
    const later = evaluate(
      graph,
      inputs({ pir: 0 }, tuesday('20:01', 31)),
      off.timers,
    );
    expect(later.results[action.id].value).toBe(false);
  });

  it('輸入資料不可用時結果未知，不送出任何動作', () => {
    const graph = fromForm(nightLight, ids());
    const held = evaluate(graph, inputs({ pir: 1 }, tuesday('20:00')));
    const lost = evaluate(
      graph,
      inputs({ pir: undefined }, tuesday('20:00', 10)),
      held.timers,
    );
    const action = graph.nodes.find(({ config }) => config.kind === 'action')!;
    expect(lost.results[action.id].value).toBeUndefined();
    expect(dispatches(graph, held.results, lost.results)).toEqual([]);
  });

  it('且遇到不成立即不成立，即使另一個輸入未知', () => {
    const graph = fromForm(nightLight, ids());
    const result = evaluate(
      graph,
      inputs({ pir: undefined }, tuesday('10:00')),
    );
    const and = graph.nodes.find(({ config }) => config.kind === 'and')!;
    expect(result.results[and.id].value).toBe(false);
  });
});

describe('時段', () => {
  const window = { days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' };
  it('跨午夜時，凌晨算前一天', () => {
    expect(inWindow(window, new Date(2026, 11, 16, 2, 0))).toBe(true); // 週三凌晨（週二晚）
    expect(inWindow(window, new Date(2026, 11, 14, 2, 0))).toBe(false); // 週一凌晨（週日晚）
    expect(inWindow(window, new Date(2026, 11, 19, 20, 0))).toBe(false); // 週六晚
  });
});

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

  it('成立時產生警報、解除時恢復，未知時不產生', async () => {
    const { notices } = await import('./rule-graph');
    const graph = fromForm(form, ids());
    const now = tuesday('09:00');
    const quiet = evaluate(graph, inputs({}, now, { 'fire-3f': false }));
    const fire = evaluate(graph, inputs({}, now, { 'fire-3f': true }));
    const lost = evaluate(graph, inputs({}, now, { 'fire-3f': undefined }));
    expect(notices(graph, quiet.results, fire.results)).toEqual([
      expect.objectContaining({
        level: '重大',
        text: '3F 火警，空調已停止',
        when: 'onTrue',
      }),
    ]);
    expect(notices(graph, fire.results, quiet.results)).toEqual([
      expect.objectContaining({ when: 'onFalse' }),
    ]);
    expect(notices(graph, fire.results, lost.results)).toEqual([]);
  });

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

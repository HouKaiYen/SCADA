import type { AlarmLevel } from '@/features/equipment';

/**
 * 連動規則：輸入、判斷與動作節點組成的有向無環圖。
 * 表單檢視是這份圖的投影，兩種檢視編輯同一份規則。
 */

import type { CompareOp } from '@/features/control-targets';

export type { CompareOp };

export type NodeConfig =
  /** 點位的數值或狀態（數位以邏輯值、代碼以代碼值） */
  | { readonly kind: 'point'; readonly pointId: string }
  /** 警報群組或點位警報發生中 */
  | {
      readonly kind: 'alarm';
      readonly source: 'group' | 'point';
      readonly id: string;
    }
  /** 每週時段，可跨午夜 */
  | {
      readonly kind: 'time';
      /** 0＝週日 … 6＝週六 */
      readonly days: readonly number[];
      readonly from: string;
      readonly to: string;
    }
  | {
      readonly kind: 'compare';
      readonly op: CompareOp;
      readonly value: number | null;
      readonly value2?: number | null;
    }
  | { readonly kind: 'and' }
  | { readonly kind: 'or' }
  | { readonly kind: 'not' }
  /** 輸入連續成立滿 N 秒才成立 */
  | { readonly kind: 'sustain'; readonly seconds: number }
  /** 輸入解除後再維持成立 N 秒 */
  | { readonly kind: 'offDelay'; readonly seconds: number }
  /** 控制點位或點位警報開關；null 為不動作 */
  | {
      readonly kind: 'action';
      readonly pointId: string;
      readonly arming: boolean;
      readonly onTrue: number | null;
      readonly onFalse: number | null;
    }
  /** 產生警報或只寫操作紀錄；level 為 null 時只記錄，不產生警報 */
  | {
      readonly kind: 'notify';
      readonly level: AlarmLevel | null;
      readonly text: string;
    };

export type NodeKind = NodeConfig['kind'];

/** 動作類節點：控制點位、警報開關，以及警報／紀錄。 */
export const isActionKind = (kind: NodeKind) =>
  kind === 'action' || kind === 'notify';

export type RuleNode = {
  readonly id: string;
  readonly config: NodeConfig;
  readonly x: number;
  readonly y: number;
};

/** 比較節點的輸入埠：a 為被比較的點位，b 為比較對象（不接時用固定值）。 */
export type InputPort = 'a' | 'b';

/** 連線；toPort 只用於比較節點，省略時視為 a（舊資料沒有埠）。 */
export type RuleEdge = {
  readonly from: string;
  readonly to: string;
  readonly toPort?: InputPort;
};

export type RuleGraph = {
  readonly nodes: readonly RuleNode[];
  readonly edges: readonly RuleEdge[];
};

export type PortType = 'number' | 'bool';

/** 節點輸出的型別；動作沒有輸出。 */
export function outputType(kind: NodeKind): PortType | undefined {
  if (kind === 'point') return 'number';
  if (isActionKind(kind)) return undefined;
  return 'bool';
}

/** 節點輸入的型別；輸入節點沒有輸入。 */
export function inputType(kind: NodeKind): PortType | undefined {
  if (kind === 'point' || kind === 'alarm' || kind === 'time') return undefined;
  if (kind === 'compare') return 'number';
  return 'bool';
}

/** 且、或可接多條；其他只接一條。 */
export const multiInput = (kind: NodeKind) => kind === 'and' || kind === 'or';

export const nodeById = (graph: RuleGraph, id: string) =>
  graph.nodes.find((node) => node.id === id);

export const inputsOf = (graph: RuleGraph, id: string) =>
  graph.edges.filter(({ to }) => to === id).map(({ from }) => from);

/** 接到指定輸入埠的節點；省略埠的連線算在 a。 */
export const inputAt = (graph: RuleGraph, id: string, port: InputPort) =>
  graph.edges.find((edge) => edge.to === id && (edge.toPort ?? 'a') === port)
    ?.from;

export const outputsOf = (graph: RuleGraph, id: string) =>
  graph.edges.filter(({ from }) => from === id).map(({ to }) => to);

function reaches(graph: RuleGraph, from: string, target: string): boolean {
  const seen = new Set<string>();
  const stack = [from];
  while (stack.length) {
    const id = stack.pop()!;
    if (id === target) return true;
    if (seen.has(id)) continue;
    seen.add(id);
    stack.push(...outputsOf(graph, id));
  }
  return false;
}

/** 檢查能否從 from 的輸出接到 to 的輸入；不行時回傳原因。 */
const acceptingKinds: readonly NodeKind[] = [
  'compare',
  'and',
  'or',
  'not',
  'sustain',
  'offDelay',
  'action',
  'notify',
];

/** 這種節點的輸出後面接得上的節點種類。 */
export function followingKinds(kind: NodeKind): readonly NodeKind[] {
  const out = outputType(kind);
  return acceptingKinds.filter((next) => out && inputType(next) === out);
}

export function connectProblem(
  graph: RuleGraph,
  from: string,
  to: string,
  port: InputPort = 'a',
): string | undefined {
  const source = nodeById(graph, from);
  const target = nodeById(graph, to);
  if (!source || !target || from === to) return '無法連接';
  const out = outputType(source.config.kind);
  const input = inputType(target.config.kind);
  if (!out) return '動作沒有輸出';
  if (!input) return '輸入節點不能再接入';
  if (out !== input)
    return out === 'number'
      ? '點位數值要先接「比較」才能變成成立／不成立'
      : '「比較」只接點位數值';
  if (target.config.kind === 'compare') {
    if (port === 'b' && target.config.op === 'between')
      return '範圍比較不能再接點位';
    if (inputAt(graph, to, port === 'a' ? 'b' : 'a') === from)
      return '比較的兩個輸入不能是同一個點位';
    if (inputAt(graph, to, port) === from) return '已經連接';
  } else if (graph.edges.some((edge) => edge.from === from && edge.to === to))
    return '已經連接';
  if (reaches(graph, to, from)) return '會形成循環';
  return undefined;
}

/** 連接兩個節點；只接一條的輸入會取代原本的連線。 */
export function connect(
  graph: RuleGraph,
  from: string,
  to: string,
  port: InputPort = 'a',
): RuleGraph {
  if (connectProblem(graph, from, to, port)) return graph;
  const target = nodeById(graph, to)!;
  if (target.config.kind === 'compare')
    return {
      ...graph,
      edges: [
        ...graph.edges.filter(
          (edge) => !(edge.to === to && (edge.toPort ?? 'a') === port),
        ),
        { from, to, toPort: port },
      ],
    };
  const kept = multiInput(target.config.kind)
    ? graph.edges
    : graph.edges.filter((edge) => edge.to !== to);
  return { ...graph, edges: [...kept, { from, to }] };
}

export function removeNode(graph: RuleGraph, id: string): RuleGraph {
  return {
    nodes: graph.nodes.filter((node) => node.id !== id),
    edges: graph.edges.filter(({ from, to }) => from !== id && to !== id),
  };
}

export type GraphProblem = { readonly nodeId?: string; readonly text: string };

/** 發布前的檢查：未接上的節點、缺少比較值、沒有動作。 */
export function validate(
  graph: RuleGraph,
  pointExists: (id: string) => boolean = () => true,
  /** 動作對象仍可控制（點位可控制，或有警報開關） */
  targetValid: (pointId: string, arming: boolean) => boolean = () => true,
): GraphProblem[] {
  const problems: GraphProblem[] = [];
  const actions = graph.nodes.filter(({ config }) => isActionKind(config.kind));
  if (actions.length === 0) problems.push({ text: '至少要有一個動作' });
  for (const node of graph.nodes) {
    const { config } = node;
    const inputs = inputsOf(graph, node.id).length;
    const add = (text: string) => problems.push({ nodeId: node.id, text });
    if (
      config.kind === 'compare'
        ? !inputAt(graph, node.id, 'a')
        : inputType(config.kind) && inputs === 0
    )
      add('輸入未接上');
    if (multiInput(config.kind) && inputs === 1) add('至少要接兩個輸入');
    if (outputType(config.kind) && outputsOf(graph, node.id).length === 0)
      add('輸出未接到任何節點');
    if (config.kind === 'compare') {
      const other = inputAt(graph, node.id, 'b');
      if (config.value === null && !other) add('缺少比較值');
      if (other && config.op === 'between') add('範圍比較不能再接點位');
      if (config.op === 'between' && (config.value2 ?? null) === null)
        add('缺少範圍上限');
    }
    if (config.kind === 'point' || config.kind === 'action') {
      if (!config.pointId)
        add(config.kind === 'point' ? '未選擇點位' : '未選擇控制對象');
      else if (!pointExists(config.pointId)) add('對象無效');
      else if (
        config.kind === 'action' &&
        !targetValid(config.pointId, config.arming)
      )
        add(
          config.arming ? '對象無效：已不提供警報開關' : '對象無效：已不可控制',
        );
    }
    if (config.kind === 'alarm' && !config.id) add('未選擇警報');
    if (
      config.kind === 'action' &&
      config.pointId &&
      config.onTrue === null &&
      config.onFalse === null
    )
      add('成立時與解除時都沒有動作');
    if (config.kind === 'notify' && !config.text.trim()) add('未填寫說明');
    if (config.kind === 'time' && config.days.length === 0) add('未勾選星期');
  }
  return problems;
}

/* ───────────── 評估 ───────────── */

/** 成立、不成立、未知（輸入資料不可用） */
export type Truth = boolean | undefined;

export type Inputs = {
  /** 點位值；undefined 為資料不可用 */
  readonly point: (id: string) => number | undefined;
  readonly alarm: (source: 'group' | 'point', id: string) => Truth;
  /** 現在時間（案場時區） */
  readonly now: Date;
  /** 試算時指定時段節點的結果；undefined 依時間計算 */
  readonly window?: (nodeId: string) => boolean | undefined;
};

/** 持續與延後解除的計時狀態：節點 id → 起點（毫秒） */
export type Timers = Readonly<Record<string, number>>;

export type NodeResult = {
  readonly value: number | boolean | undefined;
  /** 持續或延後解除尚餘的秒數 */
  readonly remaining?: number;
};

export type Evaluation = {
  readonly results: Readonly<Record<string, NodeResult>>;
  readonly timers: Timers;
};

const minutes = (text: string) => {
  const [h, m] = text.split(':').map(Number);
  return h * 60 + m;
};

/** 時段是否包含此刻；跨午夜的時段，凌晨部分算前一天的星期。 */
export function inWindow(
  config: { days: readonly number[]; from: string; to: string },
  now: Date,
): boolean {
  const at = now.getHours() * 60 + now.getMinutes();
  const from = minutes(config.from);
  const to = minutes(config.to);
  const today = now.getDay();
  if (from <= to) return config.days.includes(today) && at >= from && at < to;
  if (at >= from) return config.days.includes(today);
  return at < to && config.days.includes((today + 6) % 7);
}

function compare(
  op: CompareOp,
  a: number,
  b: number,
  c: number | null | undefined,
) {
  switch (op) {
    case 'eq':
      return a === b;
    case 'ne':
      return a !== b;
    case 'gt':
      return a > b;
    case 'ge':
      return a >= b;
    case 'lt':
      return a < b;
    case 'le':
      return a <= b;
    case 'between':
      return (
        c !== null &&
        c !== undefined &&
        a >= Math.min(b, c) &&
        a <= Math.max(b, c)
      );
  }
}

/** 三值邏輯的且：有不成立即不成立，否則有未知即未知。 */
function and(values: Truth[]): Truth {
  if (values.includes(false)) return false;
  return values.includes(undefined) ? undefined : true;
}

function or(values: Truth[]): Truth {
  if (values.includes(true)) return true;
  return values.includes(undefined) ? undefined : false;
}

/** 依目前輸入計算每個節點；計時節點依上一輪的 timers 延續。 */
export function evaluate(
  graph: RuleGraph,
  inputs: Inputs,
  previous: Timers = {},
): Evaluation {
  const results: Record<string, NodeResult> = {};
  const timers: Record<string, number> = {};
  const now = inputs.now.getTime();
  const visit = (id: string): NodeResult => {
    if (results[id]) return results[id];
    const node = nodeById(graph, id);
    if (!node) return { value: undefined };
    const ins = inputsOf(graph, id).map((from) => visit(from).value);
    const first = ins[0];
    const truth = (value: unknown): Truth =>
      typeof value === 'boolean' ? value : undefined;
    const { config } = node;
    let result: NodeResult;
    switch (config.kind) {
      case 'point':
        result = { value: inputs.point(config.pointId) };
        break;
      case 'alarm':
        result = { value: inputs.alarm(config.source, config.id) };
        break;
      case 'time':
        result = { value: inputs.window?.(id) ?? inWindow(config, inputs.now) };
        break;
      case 'compare': {
        const left = results[inputAt(graph, id, 'a') ?? '']?.value;
        const otherId = inputAt(graph, id, 'b');
        // 比較對象接了點位就用點位的值；任一邊不可用為未知
        const right = otherId ? results[otherId]?.value : config.value;
        result = {
          value:
            typeof left === 'number' && typeof right === 'number'
              ? compare(config.op, left, right, config.value2)
              : undefined,
        };
        break;
      }
      case 'and':
        result = { value: ins.length ? and(ins.map(truth)) : undefined };
        break;
      case 'or':
        result = { value: ins.length ? or(ins.map(truth)) : undefined };
        break;
      case 'not': {
        const value = truth(first);
        result = { value: value === undefined ? undefined : !value };
        break;
      }
      case 'sustain': {
        const value = truth(first);
        if (value !== true) {
          result = { value };
          break;
        }
        const since = previous[id] ?? now;
        timers[id] = since;
        const left = config.seconds - (now - since) / 1000;
        result =
          left > 0
            ? { value: false, remaining: Math.ceil(left) }
            : { value: true };
        break;
      }
      case 'offDelay': {
        const value = truth(first);
        if (value !== false) {
          result = { value };
          break;
        }
        // 上一輪仍成立（或在延後中）才開始計時
        const since = previous[id] ?? (previous[`${id}:on`] ? now : undefined);
        if (since === undefined) {
          result = { value: false };
          break;
        }
        timers[id] = since;
        const left = config.seconds - (now - since) / 1000;
        result =
          left > 0
            ? { value: true, remaining: Math.ceil(left) }
            : { value: false };
        if (left <= 0) delete timers[id];
        break;
      }
      case 'action':
      case 'notify':
        result = { value: truth(first) };
        break;
    }
    if (
      config.kind === 'offDelay' &&
      result.value === true &&
      truth(first) === true
    )
      timers[`${id}:on`] = 1;
    results[id] = result;
    return result;
  };
  for (const node of graph.nodes) visit(node.id);
  return { results, timers };
}

export type Dispatch = {
  readonly nodeId: string;
  readonly pointId: string;
  readonly arming: boolean;
  readonly value: number;
  readonly when: 'onTrue' | 'onFalse';
};

/** 動作節點的結果由不成立變成立（或反之）時送出的指令；未知時不送。 */
export function dispatches(
  graph: RuleGraph,
  before: Evaluation['results'],
  after: Evaluation['results'],
): Dispatch[] {
  return graph.nodes.flatMap((node) => {
    const { config } = node;
    if (config.kind !== 'action') return [];
    const was = before[node.id]?.value;
    const now = after[node.id]?.value;
    if (typeof now !== 'boolean' || was === now || was === undefined) return [];
    const value = now ? config.onTrue : config.onFalse;
    if (value === null) return [];
    return [
      {
        nodeId: node.id,
        pointId: config.pointId,
        arming: config.arming,
        value,
        when: now ? 'onTrue' : 'onFalse',
      },
    ];
  });
}

export type Notice = {
  readonly nodeId: string;
  readonly level: AlarmLevel | null;
  readonly text: string;
  /** 成立時產生（或記錄），解除時恢復（或記錄解除） */
  readonly when: 'onTrue' | 'onFalse';
};

/** 警報／紀錄節點的結果改變時產生的警報或操作紀錄；未知時不產生。 */
export function notices(
  graph: RuleGraph,
  before: Evaluation['results'],
  after: Evaluation['results'],
): Notice[] {
  return graph.nodes.flatMap((node) => {
    const { config } = node;
    if (config.kind !== 'notify') return [];
    const was = before[node.id]?.value;
    const now = after[node.id]?.value;
    if (typeof now !== 'boolean' || was === now || was === undefined) return [];
    return [
      {
        nodeId: node.id,
        level: config.level,
        text: config.text,
        when: now ? 'onTrue' : 'onFalse',
      },
    ];
  });
}

/* ───────────── 表單投影 ───────────── */

export type FormCondition =
  | {
      readonly type: 'point';
      readonly pointId: string;
      readonly op: CompareOp;
      readonly value: number | null;
      readonly value2?: number | null;
      /** 比較對象為另一個點位；有值時不用 value */
      readonly valuePointId?: string;
      readonly negate?: boolean;
    }
  | {
      readonly type: 'alarm';
      readonly source: 'group' | 'point';
      readonly id: string;
      readonly negate?: boolean;
    }
  | {
      readonly type: 'time';
      readonly days: readonly number[];
      readonly from: string;
      readonly to: string;
      readonly negate?: boolean;
    }
  | FormGroup;

export type FormGroup = {
  readonly type: 'group';
  readonly op: 'and' | 'or';
  readonly items: readonly FormCondition[];
};

export type FormAction = {
  readonly pointId: string;
  readonly arming: boolean;
  readonly onTrue: number | null;
  readonly onFalse: number | null;
};

export type FormNotice = {
  readonly level: AlarmLevel | null;
  readonly text: string;
};

export type RuleForm = {
  readonly when: FormGroup;
  readonly sustain: number;
  readonly offDelay: number;
  readonly actions: readonly FormAction[];
  /** 產生警報或只寫操作紀錄 */
  readonly notices?: readonly FormNotice[];
};

/** 規則圖能否以表單表示；不行時回傳 undefined。 */
export function toForm(graph: RuleGraph): RuleForm | undefined {
  const actions = graph.nodes.filter(({ config }) => isActionKind(config.kind));
  const formActions = actions.flatMap(({ config }) =>
    config.kind === 'action'
      ? [
          {
            pointId: config.pointId,
            arming: config.arming,
            onTrue: config.onTrue,
            onFalse: config.onFalse,
          },
        ]
      : [],
  );
  const formNotices = actions.flatMap(({ config }) =>
    config.kind === 'notify'
      ? [{ level: config.level, text: config.text }]
      : [],
  );
  const extra = formNotices.length ? { notices: formNotices } : {};
  // 還沒有條件的規則（只有動作或全空）
  if (actions.length === graph.nodes.length && graph.edges.length === 0)
    return {
      when: { type: 'group', op: 'and', items: [] },
      sustain: 0,
      offDelay: 0,
      actions: formActions,
      ...extra,
    };
  // 已有條件但還沒加動作：唯一沒有輸出的節點就是條件的終點
  const sinks = graph.nodes.filter(
    ({ id }) => outputsOf(graph, id).length === 0,
  );
  const heads = new Set(
    actions.length
      ? actions.map(({ id }) => inputsOf(graph, id)[0])
      : sinks.length === 1
        ? [sinks[0].id]
        : [],
  );
  if (heads.size !== 1) return undefined;
  let head = [...heads][0];
  if (!head) return undefined;
  const used = new Set(actions.map(({ id }) => id));
  const take = (id: string) => {
    if (used.has(id)) throw new Error('shared');
    used.add(id);
    return nodeById(graph, id)!;
  };
  try {
    let offDelay = 0;
    let sustain = 0;
    let node = take(head);
    if (node.config.kind === 'offDelay') {
      offDelay = node.config.seconds;
      head = inputsOf(graph, node.id)[0];
      node = take(head);
    }
    if (node.config.kind === 'sustain') {
      sustain = node.config.seconds;
      head = inputsOf(graph, node.id)[0];
      node = take(head);
    }
    const condition = (current: RuleNode, negate = false): FormCondition => {
      const { config } = current;
      const ins = inputsOf(graph, current.id);
      switch (config.kind) {
        case 'not':
          if (negate || ins.length !== 1) throw new Error('not');
          return condition(take(ins[0]), true);
        case 'and':
        case 'or':
          if (negate) throw new Error('negated group');
          return {
            type: 'group',
            op: config.kind,
            items: ins.map((id) => condition(take(id))),
          };
        case 'compare': {
          const aId = inputAt(graph, current.id, 'a');
          const bId = inputAt(graph, current.id, 'b');
          const source = aId && take(aId);
          if (!source || source.config.kind !== 'point')
            throw new Error('compare');
          const other = bId ? take(bId) : undefined;
          if (other && other.config.kind !== 'point')
            throw new Error('compare');
          return {
            type: 'point',
            pointId: source.config.pointId,
            op: config.op,
            value: config.value,
            value2: config.value2,
            ...(other?.config.kind === 'point'
              ? { valuePointId: other.config.pointId }
              : {}),
            negate,
          };
        }
        case 'alarm':
          return {
            type: 'alarm',
            source: config.source,
            id: config.id,
            negate,
          };
        case 'time':
          return {
            type: 'time',
            days: config.days,
            from: config.from,
            to: config.to,
            negate,
          };
        default:
          throw new Error('kind');
      }
    };
    const root = condition(node);
    if (used.size !== graph.nodes.length) return undefined;
    return {
      when:
        root.type === 'group'
          ? root
          : { type: 'group', op: 'and', items: [root] },
      sustain,
      offDelay,
      actions: formActions,
      ...extra,
    };
  } catch {
    return undefined;
  }
}

/** 由表單產生規則圖，並自動排列。 */
export function fromForm(form: RuleForm, createId: () => string): RuleGraph {
  const nodes: RuleNode[] = [];
  const edges: RuleEdge[] = [];
  const add = (config: NodeConfig) => {
    const id = createId();
    nodes.push({ id, config, x: 0, y: 0 });
    return id;
  };
  const build = (item: FormCondition): string => {
    let id: string;
    switch (item.type) {
      case 'group': {
        if (item.items.length === 1) return build(item.items[0]);
        id = add({ kind: item.op });
        for (const child of item.items)
          edges.push({ from: build(child), to: id });
        return id;
      }
      case 'point': {
        const point = add({ kind: 'point', pointId: item.pointId });
        id = add({
          kind: 'compare',
          op: item.op,
          value: item.value,
          value2: item.value2,
        });
        edges.push({ from: point, to: id });
        if (item.valuePointId !== undefined) {
          const other = add({ kind: 'point', pointId: item.valuePointId });
          edges.push({ from: other, to: id, toPort: 'b' });
        }
        break;
      }
      case 'alarm':
        id = add({ kind: 'alarm', source: item.source, id: item.id });
        break;
      case 'time':
        id = add({
          kind: 'time',
          days: item.days,
          from: item.from,
          to: item.to,
        });
        break;
    }
    if (!item.negate) return id;
    const not = add({ kind: 'not' });
    edges.push({ from: id, to: not });
    return not;
  };
  let head = form.when.items.length ? build(form.when) : undefined;
  if (head && form.sustain > 0) {
    const id = add({ kind: 'sustain', seconds: form.sustain });
    edges.push({ from: head, to: id });
    head = id;
  }
  if (head && form.offDelay > 0) {
    const id = add({ kind: 'offDelay', seconds: form.offDelay });
    edges.push({ from: head, to: id });
    head = id;
  }
  for (const action of form.actions) {
    const id = add({ kind: 'action', ...action });
    if (head) edges.push({ from: head, to: id });
  }
  for (const notice of form.notices ?? []) {
    const id = add({ kind: 'notify', ...notice });
    if (head) edges.push({ from: head, to: id });
  }
  return autoLayout({ nodes, edges });
}

export const nodeWidth = 176;
export const nodeHeight = 58;
const columnGap = 44;
const rowGap = 14;

/** 依連線深度由左到右分欄排列：輸入在左、動作在右。 */
export function autoLayout(graph: RuleGraph): RuleGraph {
  const depth = new Map<string, number>();
  const depthOf = (id: string, trail = new Set<string>()): number => {
    if (depth.has(id)) return depth.get(id)!;
    if (trail.has(id)) return 0;
    trail.add(id);
    const ins = inputsOf(graph, id);
    const value = ins.length
      ? Math.max(...ins.map((from) => depthOf(from, trail) + 1))
      : 0;
    depth.set(id, value);
    return value;
  };
  graph.nodes.forEach(({ id }) => depthOf(id));
  // 動作一律在最右欄
  const last = Math.max(0, ...depth.values());
  for (const node of graph.nodes)
    if (isActionKind(node.config.kind)) depth.set(node.id, last);
  // 每個輸入各占一列，之後的節點沿用第一個輸入的列，跨欄的連線才不會被中間的節點蓋住
  const rows = new Map<string, number>();
  const nextRow = new Map<number, number>();
  let inputRow = 0;
  const placeRow = (id: string, trail = new Set<string>()): number => {
    if (rows.has(id)) return rows.get(id)!;
    if (trail.has(id)) return 0;
    trail.add(id);
    const ins = inputsOf(graph, id).map((from) => placeRow(from, trail));
    const column = depth.get(id)!;
    const row = Math.max(
      ins.length ? Math.min(...ins) : inputRow,
      nextRow.get(column) ?? 0,
    );
    if (!ins.length) inputRow = row + 1;
    rows.set(id, row);
    nextRow.set(column, row + 1);
    return row;
  };
  const sources = new Set(graph.edges.map(({ from }) => from));
  // 由沒有後續的節點往回排，同一個判斷的輸入才會相鄰
  for (const { id } of graph.nodes) if (!sources.has(id)) placeRow(id);
  for (const { id } of graph.nodes) placeRow(id);
  return {
    ...graph,
    nodes: graph.nodes.map((node) => ({
      ...node,
      x: 16 + depth.get(node.id)! * (nodeWidth + columnGap),
      y: 16 + rows.get(node.id)! * (nodeHeight + rowGap),
    })),
  };
}

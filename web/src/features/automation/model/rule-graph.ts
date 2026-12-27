import type { CompareOp } from '@/features/control-targets';
import type { AlarmLevel } from '@/features/equipment';

export type { CompareOp };

/**
 * 連動規則：輸入、判斷與動作節點組成的有向無環圖。
 * 表單檢視是這份圖的投影，兩種檢視編輯同一份規則。
 */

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

/** 放到節點上沒有指定接點時接哪一個：比較節點 a 已接、b 空著且不是區間比較時接 b，其餘接 a。 */
export function defaultInputPort(graph: RuleGraph, to: string): InputPort {
  const target = nodeById(graph, to);
  return target?.config.kind === 'compare' &&
    inputAt(graph, to, 'a') &&
    !inputAt(graph, to, 'b') &&
    target.config.op !== 'between'
    ? 'b'
    : 'a';
}

/** 拔掉某個輸入接點的線。 */
export const disconnectPort = (
  graph: RuleGraph,
  to: string,
  port: InputPort,
): RuleGraph => ({
  ...graph,
  edges: graph.edges.filter(
    (edge) => !(edge.to === to && (edge.toPort ?? 'a') === port),
  ),
});

/** 拔掉兩個節點之間的線。 */
export const disconnect = (
  graph: RuleGraph,
  from: string,
  to: string,
): RuleGraph => ({
  ...graph,
  edges: graph.edges.filter((edge) => !(edge.from === from && edge.to === to)),
});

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

/** 試算時各節點的結果，由伺服器判斷。 */
export type NodeResult = {
  readonly value: number | boolean | undefined;
  /** 持續或延後解除尚餘的秒數 */
  readonly remaining?: number;
};

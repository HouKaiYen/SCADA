import type { CompareOp } from '@/features/control-targets';
import type { AlarmLevel } from '@/features/equipment';
import {
  type RuleGraph,
  isActionKind,
  outputsOf,
  inputsOf,
  nodeById,
  type RuleNode,
  inputAt,
  type RuleEdge,
  type NodeConfig,
} from './rule-graph';
import { autoLayout } from './rule-layout';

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

import { type ControlTargetCatalog } from '@/features/control-targets';
import { describe, describeCompare } from './rule-catalog';
import {
  inputAt,
  nodeById,
  type InputPort,
  type NodeResult,
  type RuleGraph,
  type RuleNode,
} from './rule-graph';

type Results = Readonly<Record<string, NodeResult>> | undefined;

/** 節點上的一行說明。 */
export const nodeSummary = (
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
  node: RuleNode,
) => {
  if (node.config.kind !== 'compare') return describe(catalog, node.config);
  const pointOf = (port: InputPort) => {
    const source = nodeById(graph, inputAt(graph, node.id, port) ?? '');
    return source?.config.kind === 'point' ? source.config.pointId : undefined;
  };
  return describeCompare(catalog, node.config, pointOf('a'), pointOf('b'));
};

/** 節點與連線的 data-state。 */
export const nodeState = (results: Results, id: string) => {
  const value = results?.[id]?.value;
  if (!results) return undefined;
  if (value === undefined) return 'unknown';
  if (typeof value === 'number') return 'value';
  return value ? 'true' : 'false';
};

export const nodeValueText = (
  catalog: ControlTargetCatalog,
  results: Results,
  node: RuleNode,
) => {
  const value = results?.[node.id]?.value;
  if (typeof value === 'number' && node.config.kind === 'point') {
    const point = catalog.point(node.config.pointId);
    const state = point?.states?.find((item) => item.value === value);
    return state
      ? state.text
      : `${value}${point?.unit ? ` ${point.unit}` : ''}`;
  }
  if (value === undefined) return results ? '資料不可用' : undefined;
  return value ? '成立' : '不成立';
};

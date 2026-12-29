import { type RuleGraph, inputsOf, isActionKind } from './rule-graph';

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

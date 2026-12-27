import { nodeHeight, nodeWidth } from './rule-layout';
import { type InputPort, type RuleNode } from './rule-graph';

export type NodeSizes = Readonly<
  Record<string, { width: number; height: number }>
>;

export const snap = (value: number) => Math.max(0, Math.round(value / 8) * 8);

export const curve = (
  a: { x: number; y: number },
  b: { x: number; y: number },
) => {
  const bend = Math.max(40, Math.abs(b.x - a.x) / 2);
  return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`;
};

export const portPosition = (
  sizes: NodeSizes,
  node: RuleNode,
  side: 'in' | 'out',
  inPort?: InputPort,
) => {
  const size = sizes[node.id];
  // 比較節點有上下兩個輸入接點：a 在上、b 在下
  const share =
    side === 'in' && node.config.kind === 'compare'
      ? inPort === 'b'
        ? 0.72
        : 0.28
      : 0.5;
  return {
    x: node.x + (side === 'out' ? (size?.width ?? nodeWidth) : 0),
    y: node.y + (size?.height ?? nodeHeight) * share,
  };
};

export const boardSize = (sizes: NodeSizes, nodes: readonly RuleNode[]) => ({
  width: Math.max(
    720,
    ...nodes.map(({ id, x }) => x + (sizes[id]?.width ?? nodeWidth) + 60),
  ),
  height: Math.max(
    300,
    ...nodes.map(({ id, y }) => y + (sizes[id]?.height ?? nodeHeight) + 40),
  ),
});

/** 方向鍵移動節點的位移；按住 Shift 走大步。 */
export const arrowOffset = (key: string, shift: boolean) => {
  const step = shift ? 40 : 8;
  return {
    dx: key === 'ArrowLeft' ? -step : key === 'ArrowRight' ? step : 0,
    dy: key === 'ArrowUp' ? -step : key === 'ArrowDown' ? step : 0,
  };
};

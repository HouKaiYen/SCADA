import { curve, portPosition, type NodeSizes } from '../model/canvas-geometry';
import { nodeState } from '../model/node-display';
import { nodeById, type NodeResult, type RuleGraph } from '../model/rule-graph';

/** 節點間的連線，以及拉線中的暫時線段。 */
export function CanvasWires({
  graph,
  sizes,
  size,
  results,
  selectedEdge,
  wire,
  onSelect,
}: {
  graph: RuleGraph;
  sizes: NodeSizes;
  size: { width: number; height: number };
  results?: Readonly<Record<string, NodeResult>>;
  selectedEdge?: number;
  wire?: { from: string; x: number; y: number };
  onSelect: (index: number) => void;
}) {
  const wireFrom = wire && nodeById(graph, wire.from);
  return (
    <svg className="rule-canvas__wires" width={size.width} height={size.height}>
      {graph.edges.map((edge, index) => {
        const from = nodeById(graph, edge.from);
        const to = nodeById(graph, edge.to);
        if (!from || !to) return null;
        const d = curve(
          portPosition(sizes, from, 'out'),
          portPosition(sizes, to, 'in', edge.toPort ?? 'a'),
        );
        return (
          <g
            key={`${edge.from}-${edge.to}-${edge.toPort ?? 'a'}`}
            data-selected={selectedEdge === index || undefined}
            data-state={nodeState(results, edge.from)}
            onPointerDown={(event) => {
              event.stopPropagation();
              onSelect(index);
            }}
          >
            <path className="rule-wire__hit" d={d} />
            <path className="rule-wire" d={d} />
          </g>
        );
      })}
      {wire && wireFrom && (
        <path
          className="rule-wire rule-wire--pending"
          d={curve(portPosition(sizes, wireFrom, 'out'), wire)}
        />
      )}
    </svg>
  );
}

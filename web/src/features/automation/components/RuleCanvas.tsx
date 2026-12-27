import { useRef, useState } from 'react';
import { type ControlTargetCatalog } from '@/features/control-targets';
import { useHistory } from '@/shared/lib';
import { useCanvasDrag } from '../hooks/use-canvas-drag';
import { useNodeSizes } from '../hooks/use-node-sizes';
import { boardSize, snap } from '../model/canvas-geometry';
import { defaultConfig } from '../model/default-config';
import { createNodeId } from '../model/rule';
import { autoLayout, nodeHeight, nodeWidth } from '../model/rule-layout';
import {
  followingKinds,
  nodeById,
  removeNode,
  type GraphProblem,
  type NodeKind,
  type NodeResult,
  type RuleGraph,
} from '../model/rule-graph';
import { CanvasNode } from './CanvasNode';
import { CanvasToolbar } from './CanvasToolbar';
import { CanvasWires } from './CanvasWires';
import { NodeInspector } from './NodeInspector';
import { WireMenu } from './WireMenu';

/** 節點檢視：拖曳節點、由輸出拉線到輸入；選取節點在側欄編輯。 */
export function RuleCanvas({
  catalog,
  graph,
  onChange,
  readOnly,
  results,
  problems,
}: {
  catalog: ControlTargetCatalog;
  graph: RuleGraph;
  onChange: (next: RuleGraph) => void;
  readOnly: boolean;
  /** 試算或即時狀態 */
  results?: Readonly<Record<string, NodeResult>>;
  problems: readonly GraphProblem[];
}) {
  const board = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [selectedEdge, setSelectedEdge] = useState<number>();
  const { commit, record } = useHistory({
    value: graph,
    onChange,
    readOnly,
    onRestore: () => setSelectedEdge(undefined),
  });
  const { nodeSizes, setNodeElement } = useNodeSizes(
    graph.nodes,
    results,
    problems,
  );
  const {
    wire,
    message,
    pending,
    closeMenu,
    startMove,
    startWire,
    onPointerMove,
    finishDrag,
    dropOnBoard,
    addFollowing,
    dropOnNode,
  } = useCanvasDrag({
    board,
    zoom,
    graph,
    onChange,
    commit,
    record,
    onAdded: selectNode,
  });

  const { width, height } = boardSize(nodeSizes, graph.nodes);

  function selectNode(id: string) {
    setSelected(id);
    setSelectedEdge(undefined);
  }

  function selectEdge(index: number) {
    if (readOnly) return;
    setSelectedEdge(index);
    setSelected(undefined);
    board.current?.parentElement?.focus();
  }

  function moveBy(id: string, dx: number, dy: number) {
    commit({
      ...graph,
      nodes: graph.nodes.map((item) =>
        item.id === id
          ? { ...item, x: snap(item.x + dx), y: snap(item.y + dy) }
          : item,
      ),
    });
  }

  function add(kind: NodeKind) {
    const scroller = board.current?.parentElement;
    const id = createNodeId();
    const base = {
      x: snap((scroller?.scrollLeft ?? 0) / zoom + 40),
      y: snap((scroller?.scrollTop ?? 0) / zoom + 40),
    };
    // 避開已有節點
    let y = base.y;
    while (
      graph.nodes.some(
        (node) =>
          Math.abs(node.x - base.x) < nodeWidth &&
          Math.abs(node.y - y) < nodeHeight + 8,
      )
    )
      y += nodeHeight + 16;
    commit({
      ...graph,
      nodes: [
        ...graph.nodes,
        { id, config: defaultConfig(kind), x: base.x, y },
      ],
    });
    selectNode(id);
  }

  function remove() {
    if (readOnly) return;
    if (selected) {
      commit(removeNode(graph, selected));
      setSelected(undefined);
    } else if (selectedEdge !== undefined) {
      commit({
        ...graph,
        edges: graph.edges.filter((_, i) => i !== selectedEdge),
      });
      setSelectedEdge(undefined);
    }
  }

  const problemText = (id: string) =>
    problems
      .filter((problem) => problem.nodeId === id)
      .map(({ text }) => text)
      .join('、');

  const selectedNode = selected ? nodeById(graph, selected) : undefined;
  const wireFrom = wire && nodeById(graph, wire.from);

  return (
    <div className="rule-canvas-layout">
      <div className="rule-canvas-wrap">
        <CanvasToolbar
          readOnly={readOnly}
          zoom={zoom}
          onZoom={setZoom}
          onAdd={add}
          onArrange={() => commit(autoLayout(graph))}
        />
        <output className="rule-canvas-message" aria-live="polite">
          {message}
        </output>
        <div
          className="rule-canvas"
          tabIndex={-1}
          onKeyDown={(event) => {
            if (event.key === 'Delete' || event.key === 'Backspace') {
              if ((event.target as HTMLElement).closest('input, select'))
                return;
              event.preventDefault();
              remove();
            }
          }}
        >
          <div
            ref={board}
            className="rule-canvas__board"
            style={{ width: width * zoom, height: height * zoom }}
            onPointerMove={onPointerMove}
            onPointerUp={dropOnBoard}
            onPointerLeave={finishDrag}
            onPointerDown={(event) => {
              if (event.target === event.currentTarget) {
                setSelected(undefined);
                setSelectedEdge(undefined);
              }
            }}
          >
            <div
              className="rule-canvas__scale"
              style={{ width, height, scale: String(zoom) }}
            >
              <CanvasWires
                graph={graph}
                sizes={nodeSizes}
                size={{ width, height }}
                results={results}
                selectedEdge={selectedEdge}
                wire={wire}
                onSelect={selectEdge}
              />
              {graph.nodes.map((node) => (
                <CanvasNode
                  key={node.id}
                  catalog={catalog}
                  graph={graph}
                  node={node}
                  results={results}
                  problem={problemText(node.id)}
                  selected={selected === node.id}
                  readOnly={readOnly}
                  elementRef={(el) => setNodeElement(node.id, el)}
                  onFocus={() => selectNode(node.id)}
                  onMove={(dx, dy) => moveBy(node.id, dx, dy)}
                  onPointerDown={(event) => {
                    event.stopPropagation();
                    selectNode(node.id);
                    if (
                      readOnly ||
                      (event.target as HTMLElement).closest('.rule-port')
                    )
                      return;
                    startMove(node, event);
                  }}
                  onPointerUp={(event) => dropOnNode(node.id, event)}
                  onWireStart={(event) => {
                    event.stopPropagation();
                    if (readOnly) return;
                    setSelected(node.id);
                    startWire(node.id, event);
                  }}
                />
              ))}
            </div>
            {pending && wireFrom && (
              <WireMenu
                x={pending.x * zoom}
                y={pending.y * zoom}
                boardWidth={pending.boardWidth}
                boardHeight={pending.boardHeight}
                kinds={followingKinds(wireFrom.config.kind)}
                onPick={addFollowing}
                onClose={closeMenu}
              />
            )}
          </div>
        </div>
        <p className="hint rule-canvas-hint">
          右側圓點拖到另一節點即連線，拖到空白處可選要接的節點；點位（方形接點）要先接「比較」；比較有
          a、b 兩個接點，b 可接另一個點位當比較對象。Delete
          刪除，方向鍵移動，Ctrl+Z 復原，Ctrl+Y 重做。
        </p>
      </div>
      <aside className="rule-inspector" aria-label="節點設定">
        {selectedNode ? (
          <NodeInspector
            key={selectedNode.id}
            catalog={catalog}
            graph={graph}
            node={selectedNode}
            readOnly={readOnly}
            onChange={commit}
            onRemove={remove}
          />
        ) : selectedEdge !== undefined && !readOnly ? (
          <>
            <h4>連線</h4>
            <button type="button" onClick={remove}>
              刪除連線
            </button>
          </>
        ) : (
          <p className="hint">選取節點以設定內容與連線。</p>
        )}
      </aside>
    </div>
  );
}

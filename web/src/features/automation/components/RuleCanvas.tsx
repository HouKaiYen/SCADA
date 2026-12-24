import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  describe,
  describeCompare,
  formulaOf,
  groupOfKind,
  kindNames,
  nodePalette,
  shortKindName,
} from '../model/rule-catalog';
import { type ControlTargetCatalog } from '@/features/control-targets';
import {
  autoLayout,
  connect,
  connectProblem,
  followingKinds,
  inputType,
  inputAt,
  multiInput,
  nodeById,
  nodeHeight,
  nodeWidth,
  outputType,
  removeNode,
  type GraphProblem,
  type InputPort,
  type NodeConfig,
  type NodeKind,
  type NodeResult,
  type RuleGraph,
  type RuleNode,
} from '../model/rule-graph';
import { createNodeId } from '../api/rule-store';
import { NodeInspector } from './NodeInspector';
import { WireMenu } from './WireMenu';

export function defaultConfig(kind: NodeKind): NodeConfig {
  switch (kind) {
    case 'point':
      return { kind, pointId: '' };
    case 'alarm':
      return { kind, source: 'group', id: '' };
    case 'time':
      return { kind, days: [1, 2, 3, 4, 5], from: '18:00', to: '08:00' };
    case 'compare':
      return { kind, op: 'gt', value: null };
    case 'sustain':
    case 'offDelay':
      return { kind, seconds: 10 };
    case 'notify':
      return { kind, level: '一般', text: '' };
    case 'action':
      return { kind, pointId: '', arming: false, onTrue: null, onFalse: null };
    default:
      return { kind };
  }
}

const snap = (value: number) => Math.max(0, Math.round(value / 8) * 8);

const curve = (a: { x: number; y: number }, b: { x: number; y: number }) => {
  const bend = Math.max(40, Math.abs(b.x - a.x) / 2);
  return `M${a.x},${a.y} C${a.x + bend},${a.y} ${b.x - bend},${b.y} ${b.x},${b.y}`;
};

type Drag =
  | {
      type: 'move';
      id: string;
      dx: number;
      dy: number;
      startGraph: RuleGraph;
    }
  | { type: 'wire'; from: string; x: number; y: number };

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
  const nodeElements = useRef<Map<string, HTMLDivElement>>(new Map());
  const historyRef = useRef<{ past: RuleGraph[]; future: RuleGraph[] }>({
    past: [],
    future: [],
  });
  const latestRef = useRef({ graph, onChange });
  const [nodeSizes, setNodeSizes] = useState<
    Record<string, { width: number; height: number }>
  >({});
  const [zoom, setZoom] = useState(1);
  const [selected, setSelected] = useState<string>();
  const [selectedEdge, setSelectedEdge] = useState<number>();
  const [drag, setDrag] = useState<Drag>();
  const [message, setMessage] = useState('');
  /** 拉線到空白處放開後，等待選擇要接的節點 */
  const [pending, setPending] = useState<{
    from: string;
    x: number;
    y: number;
    boardWidth: number;
    boardHeight: number;
  }>();

  useLayoutEffect(() => {
    latestRef.current = { graph, onChange };
  });

  function commit(next: RuleGraph) {
    historyRef.current = {
      past: [...historyRef.current.past, graph],
      future: [],
    };
    onChange(next);
  }

  useEffect(() => {
    if (readOnly) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (!(event.ctrlKey || event.metaKey) || event.altKey) return;
      const target = event.target instanceof Element ? event.target : null;
      if (target?.closest('input, textarea, select, [contenteditable="true"]'))
        return;
      const key = event.key.toLowerCase();
      if (key === 'z' && !event.shiftKey) {
        const { past, future } = historyRef.current;
        if (!past.length) return;
        event.preventDefault();
        const prev = past[past.length - 1];
        historyRef.current = {
          past: past.slice(0, -1),
          future: [latestRef.current.graph, ...future],
        };
        setSelectedEdge(undefined);
        latestRef.current.onChange(prev);
      } else if (
        (key === 'y' && !event.shiftKey) ||
        (key === 'z' && event.shiftKey)
      ) {
        const { past, future } = historyRef.current;
        if (!future.length) return;
        event.preventDefault();
        const next = future[0];
        historyRef.current = {
          past: [...past, latestRef.current.graph],
          future: future.slice(1),
        };
        setSelectedEdge(undefined);
        latestRef.current.onChange(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly]);

  useLayoutEffect(() => {
    const measure = () => {
      setNodeSizes((prev) => {
        let changed = false;
        const next: Record<string, { width: number; height: number }> = {};
        for (const [id, el] of nodeElements.current) {
          const width = el.offsetWidth || nodeWidth;
          const height = el.offsetHeight || nodeHeight;
          next[id] = { width, height };
          if (prev[id]?.width !== width || prev[id]?.height !== height)
            changed = true;
        }
        if (!changed && Object.keys(prev).length === Object.keys(next).length)
          return prev;
        return next;
      });
    };

    measure();
    if (typeof ResizeObserver === 'undefined') return;
    const observer = new ResizeObserver(measure);
    for (const el of nodeElements.current.values()) observer.observe(el);
    return () => observer.disconnect();
  }, [graph.nodes, results, problems]);

  const port = (node: RuleNode, side: 'in' | 'out', inPort?: InputPort) => {
    const size = nodeSizes[node.id];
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

  const width = Math.max(
    720,
    ...graph.nodes.map(
      ({ id, x }) => x + (nodeSizes[id]?.width ?? nodeWidth) + 60,
    ),
  );
  const height = Math.max(
    300,
    ...graph.nodes.map(
      ({ id, y }) => y + (nodeSizes[id]?.height ?? nodeHeight) + 40,
    ),
  );

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = board.current!.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / zoom,
      y: (event.clientY - rect.top) / zoom,
    };
  };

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
    setSelected(id);
    setSelectedEdge(undefined);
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

  function onPointerMove(event: ReactPointerEvent) {
    if (!drag) return;
    const at = local(event);
    if (drag.type === 'move') {
      const target = nodeById(graph, drag.id);
      if (!target) return;
      const x = snap(at.x - drag.dx);
      const y = snap(at.y - drag.dy);
      if (x === target.x && y === target.y) return;
      onChange({
        ...graph,
        nodes: graph.nodes.map((node) =>
          node.id === drag.id ? { ...node, x, y } : node,
        ),
      });
    } else setDrag({ ...drag, ...at });
  }

  function finishDrag() {
    if (drag?.type === 'move' && drag.startGraph !== graph) {
      historyRef.current = {
        past: [...historyRef.current.past, drag.startGraph],
        future: [],
      };
    }
    setDrag(undefined);
  }

  /** 在畫布空白處放開：拉線時跳出選單，拖曳節點時結束移動。 */
  function dropOnBoard() {
    if (drag?.type === 'wire') {
      setPending({
        from: drag.from,
        x: drag.x,
        y: drag.y,
        boardWidth: board.current?.offsetWidth ?? 0,
        boardHeight: board.current?.offsetHeight ?? 0,
      });
      setMessage('');
    }
    finishDrag();
  }

  /** 在放開的位置加上選擇的節點並接好線，兩者為同一步。 */
  function addFollowing(kind: NodeKind) {
    if (!pending) return;
    const id = createNodeId();
    const node: RuleNode = {
      id,
      config: defaultConfig(kind),
      x: snap(pending.x),
      y: snap(pending.y - nodeHeight / 2),
    };
    commit(
      connect({ ...graph, nodes: [...graph.nodes, node] }, pending.from, id),
    );
    setPending(undefined);
    setSelected(id);
    setSelectedEdge(undefined);
    board.current?.parentElement?.focus();
  }

  function finishWire(to: string, inPort?: InputPort) {
    if (drag?.type !== 'wire') return;
    // 比較節點沒有指定接點時：a 空著接 a，否則 b 空著接 b，都有則取代 a
    const target = nodeById(graph, to);
    const wanted: InputPort =
      inPort ??
      (target?.config.kind === 'compare' &&
      inputAt(graph, to, 'a') &&
      !inputAt(graph, to, 'b') &&
      target.config.op !== 'between'
        ? 'b'
        : 'a');
    const problem = connectProblem(graph, drag.from, to, wanted);
    if (problem) setMessage(`無法連接：${problem}`);
    else {
      commit(connect(graph, drag.from, to, wanted));
      setMessage('');
    }
    setDrag(undefined);
  }

  const problemText = (id: string) =>
    problems
      .filter((problem) => problem.nodeId === id)
      .map(({ text }) => text)
      .join('、');

  const summary = (node: RuleNode) => {
    if (node.config.kind !== 'compare') return describe(catalog, node.config);
    const pointOf = (port: InputPort) => {
      const source = nodeById(graph, inputAt(graph, node.id, port) ?? '');
      return source?.config.kind === 'point'
        ? source.config.pointId
        : undefined;
    };
    return describeCompare(catalog, node.config, pointOf('a'), pointOf('b'));
  };

  const stateOf = (id: string) => {
    const value = results?.[id]?.value;
    if (!results) return undefined;
    if (value === undefined) return 'unknown';
    if (typeof value === 'number') return 'value';
    return value ? 'true' : 'false';
  };

  const valueOf = (node: RuleNode) => {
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

  const selectedNode = selected ? nodeById(graph, selected) : undefined;
  const wire = drag?.type === 'wire' ? drag : pending;
  const wireFrom = wire && nodeById(graph, wire.from);

  return (
    <div className="rule-canvas-layout">
      <div className="rule-canvas-wrap">
        <div className="rule-canvas-toolbar">
          {!readOnly &&
            nodePalette.map((group) => (
              <span
                key={group.label}
                className="rule-palette"
                data-group={groupOfKind(group.kinds[0])}
              >
                <small>{group.label}</small>
                {group.kinds.map((kind) => (
                  <button key={kind} type="button" onClick={() => add(kind)}>
                    ＋{shortKindName(kind)}
                  </button>
                ))}
              </span>
            ))}
          <span className="rule-canvas-toolbar__view">
            {!readOnly && (
              <button type="button" onClick={() => commit(autoLayout(graph))}>
                自動排列
              </button>
            )}
            <button
              type="button"
              aria-label="縮小"
              onClick={() =>
                setZoom((value) => Math.max(0.5, +(value - 0.1).toFixed(1)))
              }
            >
              −
            </button>
            <button type="button" onClick={() => setZoom(1)}>
              {Math.round(zoom * 100)}%
            </button>
            <button
              type="button"
              aria-label="放大"
              onClick={() =>
                setZoom((value) => Math.min(1.5, +(value + 0.1).toFixed(1)))
              }
            >
              ＋
            </button>
          </span>
        </div>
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
              <svg className="rule-canvas__wires" width={width} height={height}>
                {graph.edges.map((edge, index) => {
                  const from = nodeById(graph, edge.from);
                  const to = nodeById(graph, edge.to);
                  if (!from || !to) return null;
                  const d = curve(
                    port(from, 'out'),
                    port(to, 'in', edge.toPort ?? 'a'),
                  );
                  return (
                    <g
                      key={`${edge.from}-${edge.to}-${edge.toPort ?? 'a'}`}
                      data-selected={selectedEdge === index || undefined}
                      data-state={stateOf(edge.from)}
                      onPointerDown={(event) => {
                        event.stopPropagation();
                        if (readOnly) return;
                        setSelectedEdge(index);
                        setSelected(undefined);
                        board.current?.parentElement?.focus();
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
                    d={curve(port(wireFrom, 'out'), wire)}
                  />
                )}
              </svg>
              {graph.nodes.map((node) => {
                const kind = node.config.kind;
                const problem = problemText(node.id);
                const remaining = results?.[node.id]?.remaining;
                const value = valueOf(node);
                return (
                  <div
                    key={node.id}
                    ref={(el) => {
                      if (el) nodeElements.current.set(node.id, el);
                      else nodeElements.current.delete(node.id);
                    }}
                    className="rule-node"
                    data-group={groupOfKind(kind)}
                    data-selected={selected === node.id || undefined}
                    data-state={stateOf(node.id)}
                    data-problem={problem ? true : undefined}
                    style={{
                      left: node.x,
                      top: node.y,
                      width: nodeWidth,
                      minHeight: nodeHeight,
                    }}
                    tabIndex={0}
                    aria-label={`${kindNames[kind]}：${summary(node)}${problem ? `（${problem}）` : ''}`}
                    onFocus={() => {
                      setSelected(node.id);
                      setSelectedEdge(undefined);
                    }}
                    onKeyDown={(event) => {
                      if (readOnly || !event.key.startsWith('Arrow')) return;
                      event.preventDefault();
                      const step = event.shiftKey ? 40 : 8;
                      const dx =
                        event.key === 'ArrowLeft'
                          ? -step
                          : event.key === 'ArrowRight'
                            ? step
                            : 0;
                      const dy =
                        event.key === 'ArrowUp'
                          ? -step
                          : event.key === 'ArrowDown'
                            ? step
                            : 0;
                      commit({
                        ...graph,
                        nodes: graph.nodes.map((item) =>
                          item.id === node.id
                            ? {
                                ...item,
                                x: snap(item.x + dx),
                                y: snap(item.y + dy),
                              }
                            : item,
                        ),
                      });
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      setSelected(node.id);
                      setSelectedEdge(undefined);
                      if (
                        readOnly ||
                        (event.target as HTMLElement).closest('.rule-port')
                      )
                        return;
                      const at = local(event);
                      setDrag({
                        type: 'move',
                        id: node.id,
                        dx: at.x - node.x,
                        dy: at.y - node.y,
                        startGraph: graph,
                      });
                    }}
                    onPointerUp={(event) => {
                      if (drag?.type === 'wire') {
                        event.stopPropagation();
                        const hit = (
                          event.target as HTMLElement
                        ).closest<HTMLElement>('[data-port]');
                        finishWire(
                          node.id,
                          (hit?.dataset.port as InputPort | undefined) ??
                            undefined,
                        );
                      }
                    }}
                  >
                    {kind === 'compare' &&
                      (['a', 'b'] as const).map((name) => (
                        <span
                          key={name}
                          className="rule-port rule-port--in rule-port--compare"
                          data-type="number"
                          data-port={name}
                          title={
                            name === 'a'
                              ? '輸入 a：被比較的點位'
                              : '輸入 b：比較對象點位（不接則用固定值）'
                          }
                          style={{ top: name === 'a' ? '28%' : '72%' }}
                        >
                          <i>{name}</i>
                        </span>
                      ))}
                    {kind !== 'compare' && inputType(kind) && (
                      <span
                        className="rule-port rule-port--in"
                        data-type={inputType(kind)}
                        data-multi={multiInput(kind) || undefined}
                        title={multiInput(kind) ? '可接多條' : '輸入'}
                      />
                    )}
                    <span className="rule-node__head">
                      <strong className="rule-node__kind">
                        {shortKindName(kind)}
                      </strong>
                      {groupOfKind(kind) !== 'logic' && (
                        <span className="rule-node__text" title={summary(node)}>
                          {summary(node)}
                        </span>
                      )}
                    </span>
                    {groupOfKind(kind) !== 'input' && (
                      <code
                        className="rule-node__formula"
                        title={formulaOf(catalog, graph, node.id)}
                      >
                        {formulaOf(catalog, graph, node.id)}
                      </code>
                    )}
                    {value !== undefined && (
                      <small className="rule-node__value">
                        {value}
                        {remaining !== undefined && `（還有 ${remaining} 秒）`}
                      </small>
                    )}
                    {problem && (
                      <small className="rule-node__problem">{problem}</small>
                    )}
                    {outputType(kind) && (
                      <span
                        className="rule-port rule-port--out"
                        data-type={outputType(kind)}
                        title="拖曳到其他節點的輸入"
                        onPointerDown={(event) => {
                          event.stopPropagation();
                          if (readOnly) return;
                          setSelected(node.id);
                          setDrag({
                            type: 'wire',
                            from: node.id,
                            ...local(event),
                          });
                        }}
                      />
                    )}
                  </div>
                );
              })}
            </div>
            {pending && wireFrom && (
              <WireMenu
                x={pending.x * zoom}
                y={pending.y * zoom}
                boardWidth={pending.boardWidth}
                boardHeight={pending.boardHeight}
                kinds={followingKinds(wireFrom.config.kind)}
                onPick={addFollowing}
                onClose={() => setPending(undefined)}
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

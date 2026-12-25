import {
  useState,
  type PointerEvent as ReactPointerEvent,
  type RefObject,
} from 'react';
import { snap } from '../model/canvas-geometry';
import { defaultConfig } from '../model/default-config';
import { createNodeId } from '../model/rule';
import {
  connect,
  connectProblem,
  inputAt,
  nodeById,
  nodeHeight,
  type InputPort,
  type NodeKind,
  type RuleGraph,
  type RuleNode,
} from '../model/rule-graph';

type Drag =
  | {
      type: 'move';
      id: string;
      dx: number;
      dy: number;
      startGraph: RuleGraph;
    }
  | { type: 'wire'; from: string; x: number; y: number };

/** 畫布上的指標操作：拖曳節點、拉線，以及拉到空白處後接新節點。 */
export function useCanvasDrag({
  board,
  zoom,
  graph,
  onChange,
  commit,
  record,
  onAdded,
}: {
  board: RefObject<HTMLDivElement | null>;
  zoom: number;
  graph: RuleGraph;
  onChange: (next: RuleGraph) => void;
  commit: (next: RuleGraph) => void;
  record: (previous: RuleGraph) => void;
  /** 選單接上新節點後 */
  onAdded: (id: string) => void;
}) {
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

  const local = (event: { clientX: number; clientY: number }) => {
    const rect = board.current!.getBoundingClientRect();
    return {
      x: (event.clientX - rect.left) / zoom,
      y: (event.clientY - rect.top) / zoom,
    };
  };

  function startMove(node: RuleNode, event: ReactPointerEvent) {
    const at = local(event);
    setDrag({
      type: 'move',
      id: node.id,
      dx: at.x - node.x,
      dy: at.y - node.y,
      startGraph: graph,
    });
  }

  function startWire(from: string, event: ReactPointerEvent) {
    setDrag({ type: 'wire', from, ...local(event) });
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
      record(drag.startGraph);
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
    onAdded(id);
    board.current?.parentElement?.focus();
  }

  /** 在節點上放開：拉線中才接線。 */
  function dropOnNode(to: string, event: ReactPointerEvent) {
    if (drag?.type !== 'wire') return;
    event.stopPropagation();
    const hit = (event.target as HTMLElement).closest<HTMLElement>(
      '[data-port]',
    );
    const inPort = (hit?.dataset.port as InputPort | undefined) ?? undefined;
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

  return {
    wire: drag?.type === 'wire' ? drag : pending,
    message,
    pending,
    closeMenu: () => setPending(undefined),
    startMove,
    startWire,
    onPointerMove,
    finishDrag,
    dropOnBoard,
    addFollowing,
    dropOnNode,
  };
}

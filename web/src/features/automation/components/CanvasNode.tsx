import type { PointerEvent as ReactPointerEvent } from 'react';
import { type ControlTargetCatalog } from '@/features/control-targets';
import { arrowOffset } from '../model/canvas-geometry';
import { nodeState, nodeSummary, nodeValueText } from '../model/node-display';
import {
  formulaOf,
  groupOfKind,
  kindNames,
  shortKindName,
} from '../model/rule-catalog';
import {
  inputType,
  multiInput,
  outputType,
  type NodeResult,
  type RuleGraph,
  type RuleNode,
} from '../model/rule-graph';
import { nodeHeight, nodeWidth } from '../model/rule-layout';

/** 畫布上的一個節點與其接點。 */
export function CanvasNode({
  catalog,
  graph,
  node,
  results,
  problem,
  selected,
  readOnly,
  elementRef,
  onFocus,
  onMove,
  onPointerDown,
  onPointerUp,
  onWireStart,
}: {
  catalog: ControlTargetCatalog;
  graph: RuleGraph;
  node: RuleNode;
  results?: Readonly<Record<string, NodeResult>>;
  problem: string;
  selected: boolean;
  readOnly: boolean;
  elementRef: (el: HTMLDivElement | null) => void;
  onFocus: () => void;
  /** 方向鍵移動 */
  onMove: (dx: number, dy: number) => void;
  onPointerDown: (event: ReactPointerEvent) => void;
  onPointerUp: (event: ReactPointerEvent) => void;
  /** 由輸出接點開始拉線 */
  onWireStart: (event: ReactPointerEvent) => void;
}) {
  const kind = node.config.kind;
  const remaining = results?.[node.id]?.remaining;
  const value = nodeValueText(catalog, results, node);
  const summary = nodeSummary(catalog, graph, node);
  return (
    <div
      ref={elementRef}
      className="rule-node"
      data-group={groupOfKind(kind)}
      data-selected={selected || undefined}
      data-state={nodeState(results, node.id)}
      data-problem={problem ? true : undefined}
      style={{
        left: node.x,
        top: node.y,
        width: nodeWidth,
        minHeight: nodeHeight,
      }}
      tabIndex={0}
      aria-label={`${kindNames[kind]}：${summary}${problem ? `（${problem}）` : ''}`}
      onFocus={onFocus}
      onKeyDown={(event) => {
        if (readOnly || !event.key.startsWith('Arrow')) return;
        event.preventDefault();
        const { dx, dy } = arrowOffset(event.key, event.shiftKey);
        onMove(dx, dy);
      }}
      onPointerDown={onPointerDown}
      onPointerUp={onPointerUp}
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
        <strong className="rule-node__kind">{shortKindName(kind)}</strong>
        {groupOfKind(kind) !== 'logic' && (
          <span className="rule-node__text" title={summary}>
            {summary}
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
      {/* 沒有目前值時也保留這一行，節點高度與接點位置不變 */}
      <small className="rule-node__value">
        {value}
        {value !== undefined &&
          remaining !== undefined &&
          `（還有 ${remaining} 秒）`}
      </small>
      {problem && <small className="rule-node__problem">{problem}</small>}
      {outputType(kind) && (
        <span
          className="rule-port rule-port--out"
          data-type={outputType(kind)}
          title="拖曳到其他節點的輸入"
          onPointerDown={onWireStart}
        />
      )}
    </div>
  );
}

import { useLayoutEffect, useRef, useState } from 'react';
import type { NodeSizes } from '../model/canvas-geometry';
import { nodeHeight, nodeWidth } from '../model/rule-layout';
import {
  type GraphProblem,
  type NodeResult,
  type RuleNode,
} from '../model/rule-graph';

/** 量測畫布上節點的實際大小，供接點與畫布尺寸使用。 */
export function useNodeSizes(
  nodes: readonly RuleNode[],
  results: Readonly<Record<string, NodeResult>> | undefined,
  problems: readonly GraphProblem[],
) {
  const nodeElements = useRef<Map<string, HTMLDivElement>>(new Map());
  const [nodeSizes, setNodeSizes] = useState<NodeSizes>({});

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
  }, [nodes, results, problems]);

  function setNodeElement(id: string, el: HTMLDivElement | null) {
    if (el) nodeElements.current.set(id, el);
    else nodeElements.current.delete(id);
  }

  return { nodeSizes, setNodeElement };
}

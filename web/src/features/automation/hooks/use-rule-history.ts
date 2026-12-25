import { useEffect, useLayoutEffect, useRef } from 'react';
import type { RuleGraph } from '../model/rule-graph';

/** 畫布的復原／重做堆疊與 Ctrl+Z、Ctrl+Y 快捷鍵。 */
export function useRuleHistory({
  graph,
  onChange,
  readOnly,
  onRestore,
}: {
  graph: RuleGraph;
  onChange: (next: RuleGraph) => void;
  readOnly: boolean;
  /** 復原或重做前呼叫 */
  onRestore: () => void;
}) {
  const historyRef = useRef<{ past: RuleGraph[]; future: RuleGraph[] }>({
    past: [],
    future: [],
  });
  const latestRef = useRef({ graph, onChange, onRestore });

  useLayoutEffect(() => {
    latestRef.current = { graph, onChange, onRestore };
  });

  /** 把指定的圖記為上一步。 */
  function record(previous: RuleGraph) {
    historyRef.current = {
      past: [...historyRef.current.past, previous],
      future: [],
    };
  }

  function commit(next: RuleGraph) {
    record(graph);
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
        latestRef.current.onRestore();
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
        latestRef.current.onRestore();
        latestRef.current.onChange(next);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [readOnly]);

  return { commit, record };
}

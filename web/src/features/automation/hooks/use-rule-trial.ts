import { useEffect, useRef, useState } from 'react';
import type { ControlTargetCatalog } from '@/features/control-targets';
import { previewRule, ruleFailure, type PreviewState } from '../api/rule-api';
import type { NodeResult, RuleGraph } from '../model/rule-graph';
import {
  demoInputs,
  nextState,
  nodeResults,
  requestInputs,
  trialLog,
  type TrialLogEntry,
} from '../model/trial';

/** 試算：依指定輸入每秒由伺服器重新判斷，記下會送出的動作；不送出任何控制。 */
export function useRuleTrial(
  ruleId: string,
  catalog: ControlTargetCatalog,
  graph: RuleGraph,
  onResults: (results: Readonly<Record<string, NodeResult>>) => void,
) {
  const [inputs, setInputs] = useState(() => demoInputs(catalog, graph));
  const [log, setLog] = useState<readonly TrialLogEntry[]>([]);
  const [failure, setFailure] = useState('');
  const last = useRef<PreviewState | undefined>(undefined);

  useEffect(() => {
    let stopped = false;
    let busy = false;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        const previous = last.current;
        const next = await previewRule(ruleId, {
          definition: graph,
          ...requestInputs(graph, inputs),
          ...(previous && { previous }),
        });
        if (stopped) return;
        setFailure('');
        last.current = nextState(graph, next);
        onResults(nodeResults(next));
        // 第一次只建立起始狀態，不算觸發
        if (!previous) return;
        const time = new Date().toLocaleTimeString('zh-TW', { hour12: false });
        const added = trialLog(next, catalog, time);
        if (added.length === 0) return;
        setLog((entries) => [...added, ...entries].slice(0, 20));
      } catch (error) {
        if (!stopped) setFailure(ruleFailure(error));
      } finally {
        busy = false;
      }
    };
    void tick();
    const timer = window.setInterval(() => void tick(), 1000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [ruleId, catalog, graph, inputs, onResults]);

  return { inputs, setInputs, log, failure };
}

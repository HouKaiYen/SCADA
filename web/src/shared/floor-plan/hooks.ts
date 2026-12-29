import { useEffect, useRef, useState } from 'react';
import { feedbackStatus } from './command-feedback';
import type { AlarmAcknowledgement, FloorPoint } from './types';

type SimulatedCommand = {
  initial: boolean;
  canRun: boolean;
  hasFeedback: boolean;
};

/** 模擬多台設備的指令送出後，回授在延遲後跟上（設備無法運轉時回授不會跟上）。 */
export function useSimulatedCommands(
  devices: Readonly<Record<string, SimulatedCommand>>,
  delayMs = 1500,
) {
  const [states, setStates] = useState(() =>
    Object.fromEntries(
      Object.entries(devices).map(([id, { initial, canRun }]) => [
        id,
        { command: initial, feedback: initial && canRun, waiting: false },
      ]),
    ),
  );
  const timers = useRef(new Map<string, number>());

  useEffect(() => {
    const pending = timers.current;
    return () => pending.forEach((timer) => window.clearTimeout(timer));
  }, []);

  function update(
    id: string,
    change: Partial<{ command: boolean; feedback: boolean; waiting: boolean }>,
  ) {
    setStates((current) => ({
      ...current,
      [id]: { ...current[id], ...change },
    }));
  }

  function toggle(id: string) {
    const next = !states[id].command;
    update(id, { command: next, waiting: true });
    window.clearTimeout(timers.current.get(id));
    timers.current.set(
      id,
      window.setTimeout(() => {
        update(id, { waiting: false, feedback: next && devices[id].canRun });
      }, delayMs),
    );
  }

  function get(id: string) {
    const { command, feedback, waiting } = states[id];
    const status = feedbackStatus({
      hasFeedback: devices[id].hasFeedback,
      command,
      feedback,
      waiting,
    });
    return { command, feedback, status };
  }

  return { get, toggle };
}

/** 示範用的警報確認狀態，切換範圍時重設。 */
export function useAcknowledgements(
  scope?: string,
  initial: readonly string[] = [],
) {
  const [state, setState] = useState(() => ({
    scope,
    keys: new Set(initial),
  }));
  const keys = state.scope === scope ? state.keys : new Set<string>();
  if (state.scope !== scope) setState({ scope, keys });

  function acknowledge(key: string) {
    setState((current) => ({
      scope,
      keys: new Set([...current.keys, key]),
    }));
  }

  function reset() {
    setState({ scope, keys: new Set() });
  }

  function apply(points: FloorPoint[], prefix = ''): FloorPoint[] {
    return points.map((point) =>
      point.level === 'alarm'
        ? {
            ...point,
            ack: (keys.has(prefix + point.id)
              ? 'acknowledged'
              : 'unacknowledged') satisfies AlarmAcknowledgement,
          }
        : point,
    );
  }

  return {
    acknowledge,
    reset,
    apply,
    isAcknowledged: (key: string) => keys.has(key),
  };
}
